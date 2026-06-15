// ─── Connector Resolution & Invocation Layer ────────────────────────────────
//
// Three connector types with real implementations:
//
//   rest_api    → HTTP POST/GET with auth headers (Tavily, SerpAPI, any API)
//   mcp_server  → MCP protocol via Vercel AI SDK's experimental_createMCPClient
//                 Auto-discovers tools from the server → injects into generateText
//   webhook     → Fire-and-forget HTTP POST (notifications, logging)
//   oauth       → Reserved for Meta/Google APIs (Sprint 2+, stored config only)
//
// Skill executors call resolveConnector() for simple HTTP needs.
// The MCP path is different: resolveMCPTools() returns AI SDK Tool objects
// that get merged with skill tools in resolveSkillTools.

import type { SupabaseClient } from '@supabase/supabase-js';
import type { Tool } from 'ai';

// ── Types ────────────────────────────────────────────────────────────────────

export type ConnectorResolution = {
	endpoint_url: string;
	headers: Record<string, string>;
	timeout_ms: number;
};

export type ConnectorRow = {
	id: string;
	connector_type: string;
	name: string;
	endpoint_url: string | null;
	auth_config: Record<string, unknown>;
	is_enabled: boolean;
};

// ── REST API connector ───────────────────────────────────────────────────────

/**
 * Resolve an agent's REST API connector by type and optional name hint.
 * Returns null if no matching connector found.
 */
export async function resolveConnector(
	supabase: SupabaseClient,
	agentId: string,
	connectorType: string,
	nameHint?: string
): Promise<ConnectorResolution | null> {
	let query = supabase
		.from('agent_connectors')
		.select('endpoint_url, auth_config')
		.eq('agent_id', agentId)
		.eq('connector_type', connectorType)
		.eq('is_enabled', true);

	if (nameHint) {
		query = query.ilike('name', `%${nameHint}%`);
	}

	const { data } = await query.limit(1).maybeSingle();
	if (!data || !data.endpoint_url) return null;

	const authConfig = (data.auth_config ?? {}) as Record<string, unknown>;
	const headers: Record<string, string> = {};

	if (authConfig.api_key) {
		headers['Authorization'] = `Bearer ${authConfig.api_key as string}`;
	}
	if (authConfig.headers && typeof authConfig.headers === 'object') {
		Object.assign(headers, authConfig.headers);
	}

	return {
		endpoint_url: data.endpoint_url,
		headers,
		timeout_ms: (authConfig.timeout_ms as number) ?? 30_000
	};
}

/**
 * HTTP POST through a resolved REST API connector.
 */
export async function callConnector(
	connector: ConnectorResolution,
	payload: Record<string, unknown>
): Promise<unknown> {
	const controller = new AbortController();
	const timeout = setTimeout(() => controller.abort(), connector.timeout_ms);

	try {
		const res = await fetch(connector.endpoint_url, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json', ...connector.headers },
			body: JSON.stringify(payload),
			signal: controller.signal
		});

		if (!res.ok) {
			const text = await res.text().catch(() => '');
			return { error: `Connector returned ${res.status}: ${text.slice(0, 200)}` };
		}

		return await res.json();
	} finally {
		clearTimeout(timeout);
	}
}

// ── MCP connector ────────────────────────────────────────────────────────────

// Cache MCP clients by connector id to avoid re-handshaking every call.
// The MCP handshake is expensive (~500ms) so we cache aggressively.
const mcpClientCache = new Map<string, { tools: Record<string, Tool>; cachedAt: number }>();
const MCP_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes

/**
 * Resolve ALL MCP server connectors for an agent and return their tools
 * as Vercel AI SDK Tool objects ready for generateText().
 *
 * Uses experimental_createMCPClient from the `ai` package. Tools are
 * auto-discovered from the MCP server — no manual registration needed.
 * Adding a new tool to the MCP server = agent automatically sees it.
 *
 * Returns empty record if agent has no MCP connectors or if all fail.
 * Failures are logged but never thrown — MCP tools are additive, not critical.
 */
export async function resolveMCPTools(
	supabase: SupabaseClient,
	agentId: string
): Promise<Record<string, Tool>> {
	const { data: connectors } = await supabase
		.from('agent_connectors')
		.select('id, name, endpoint_url, auth_config')
		.eq('agent_id', agentId)
		.eq('connector_type', 'mcp_server')
		.eq('is_enabled', true);

	if (!connectors || connectors.length === 0) return {};

	const allTools: Record<string, Tool> = {};

	for (const conn of connectors) {
		if (!conn.endpoint_url) continue;

		try {
			// Check cache first
			const cached = mcpClientCache.get(conn.id);
			if (cached && Date.now() - cached.cachedAt < MCP_CACHE_TTL_MS) {
				Object.assign(allTools, cached.tools);
				continue;
			}

			// @ai-sdk/mcp transport. The new Streamable HTTP transport (MCP
			// 2025-03-26 spec) is the standard for remote workers like fal.ai
			// MCP. Falls back to SSE if 'http' negotiation fails (legacy
			// servers). Endpoint shape is identical for both, just the
			// request/response framing differs.
			const { createMCPClient } = await import('@ai-sdk/mcp');
			const headers = buildMCPHeaders(conn.auth_config as Record<string, unknown>);
			let client;
			try {
				client = await createMCPClient({
					transport: { type: 'http' as const, url: conn.endpoint_url, headers }
				});
			} catch (httpErr) {
				console.warn(
					`[mcp] http transport failed for "${conn.name}", falling back to sse: ${(httpErr as Error).message}`
				);
				client = await createMCPClient({
					transport: { type: 'sse' as const, url: conn.endpoint_url, headers }
				});
			}

			const tools = await client.tools();

			// Namespace MCP tools with connector name prefix to avoid collisions
			// when multiple MCP servers expose tools with the same name.
			// McpToolSet is compatible with Record<string, Tool> from ai SDK.
			const namespacedTools: Record<string, Tool> = {};
			for (const [toolName, toolDef] of Object.entries(tools as Record<string, Tool>)) {
				const key = connectors.length > 1 ? `${sanitizeName(conn.name)}_${toolName}` : toolName;
				namespacedTools[key] = toolDef;
			}

			// Cache for 5 minutes
			mcpClientCache.set(conn.id, { tools: namespacedTools, cachedAt: Date.now() });
			Object.assign(allTools, namespacedTools);

			console.debug(
				`[mcp] Connected to "${conn.name}" (${conn.endpoint_url}) — ${Object.keys(namespacedTools).length} tools discovered`
			);
		} catch (err) {
			const msg = err instanceof Error ? err.message : String(err);
			console.error(`[mcp] Failed to connect to "${conn.name}" (${conn.endpoint_url}): ${msg}`);
			// Non-fatal — continue with other connectors
		}
	}

	return allTools;
}

function buildMCPHeaders(authConfig: Record<string, unknown>): Record<string, string> {
	const headers: Record<string, string> = {};
	if (authConfig.api_key) headers['Authorization'] = `Bearer ${authConfig.api_key as string}`;
	if (authConfig.headers && typeof authConfig.headers === 'object') {
		Object.assign(headers, authConfig.headers);
	}
	return headers;
}

function sanitizeName(name: string): string {
	return name
		.toLowerCase()
		.replace(/[^a-z0-9]/g, '_')
		.replace(/_+/g, '_')
		.replace(/^_|_$/g, '')
		.slice(0, 20);
}

// ── Webhook connector ────────────────────────────────────────────────────────

/**
 * Fire-and-forget HTTP POST to a webhook endpoint.
 * Used for notifications, audit logging, or triggering external workflows.
 * Does not wait for response body — returns immediately after status code check.
 */
export async function fireWebhook(
	supabase: SupabaseClient,
	agentId: string,
	eventType: string,
	payload: Record<string, unknown>
): Promise<{ fired: boolean; error?: string }> {
	const { data: connectors } = await supabase
		.from('agent_connectors')
		.select('endpoint_url, auth_config, name')
		.eq('agent_id', agentId)
		.eq('connector_type', 'webhook')
		.eq('is_enabled', true);

	if (!connectors || connectors.length === 0) return { fired: false };

	const results = await Promise.allSettled(
		connectors.map(async (conn) => {
			if (!conn.endpoint_url) return;
			const authConfig = (conn.auth_config ?? {}) as Record<string, unknown>;
			const headers: Record<string, string> = { 'Content-Type': 'application/json' };
			if (authConfig.api_key) headers['Authorization'] = `Bearer ${authConfig.api_key as string}`;

			await fetch(conn.endpoint_url, {
				method: 'POST',
				headers,
				body: JSON.stringify({ event: eventType, ...payload }),
				signal: AbortSignal.timeout(10_000)
			});
		})
	);

	const failures = results.filter((r) => r.status === 'rejected');
	if (failures.length > 0) {
		console.error(
			`[webhook] ${failures.length}/${connectors.length} webhook(s) failed for agent ${agentId}`
		);
		return { fired: true, error: `${failures.length} webhook(s) failed` };
	}

	return { fired: true };
}
