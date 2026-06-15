// ─── Agent Memory — Server Helpers ───────────────────────────────────────────
//
// Read/write helpers for the agent_memories table.
// Modeled on Anthropic Claude Agent SDK memory tool patterns + A-MEM
// (Zettelkasten note structure) + LangMem 3-tier scope.
//
// Genericized for the starter: the source had pipeline_memories + cp_*
// FK columns (source_run_id / source_step_id / source_pipeline_id). Those
// are removed. Columns align to the starter agent_memories schema:
//   scope, memory_type, title, content, keywords[], importance, metadata, user_id
//
// Failure policy:
//   Memory writes are NEVER allowed to abort a run. Every helper
//   wraps DB errors and logs them; the caller continues regardless.
//   Memory is a learning loop, not a critical path.

import type { SupabaseClient } from '@supabase/supabase-js';

// ── Shared types ─────────────────────────────────────────────────────────────

export type AgentMemoryScope = 'episodic' | 'semantic' | 'procedural';
export type AgentMemoryType = 'general' | 'preference' | 'performance' | 'insight';

export type AgentMemoryRow = {
	id: string;
	agent_id: string;
	user_id: string | null;
	scope: AgentMemoryScope;
	memory_type: AgentMemoryType;
	title: string;
	content: string;
	keywords: string[];
	importance: number;
	metadata: Record<string, unknown>;
	created_at: string;
	updated_at: string;
};

// ── Write helpers ────────────────────────────────────────────────────────────

export type WriteAgentMemoryArgs = {
	supabase: SupabaseClient;
	agentId: string;
	userId: string;
	scope: AgentMemoryScope;
	title: string;
	content: string;
	memoryType?: AgentMemoryType;
	keywords?: string[];
	importance?: number;
	metadata?: Record<string, unknown>;
};

/**
 * Append a memory entry to an agent. Never throws — failures are logged
 * to the server console and the caller continues. Title is truncated
 * to 200 chars and content to 8000 chars to satisfy DB CHECK constraints.
 */
export async function writeAgentMemory(args: WriteAgentMemoryArgs): Promise<void> {
	try {
		const { error } = await args.supabase.from('agent_memories').insert({
			agent_id: args.agentId,
			user_id: args.userId,
			scope: args.scope,
			memory_type: args.memoryType ?? 'general',
			title: args.title.slice(0, 200),
			content: args.content.slice(0, 8000),
			keywords: args.keywords ?? [],
			importance: clampImportance(args.importance ?? 5),
			metadata: args.metadata ?? {}
		});
		if (error) {
			console.error(
				`[memory/agent] write failed for agent ${args.agentId} (${args.scope}): ${error.message}`
			);
		}
	} catch (err) {
		const m = err instanceof Error ? err.message : String(err);
		console.error(`[memory/agent] write threw for agent ${args.agentId}: ${m}`);
	}
}

function clampImportance(n: number): number {
	if (!Number.isFinite(n)) return 5;
	return Math.max(1, Math.min(10, Math.round(n)));
}

/**
 * Convenience wrapper: same as writeAgentMemory but accepts an agent SLUG
 * and looks up the id internally. Costs one extra round-trip; acceptable
 * because memory writes are off the critical path.
 */
export type WriteAgentMemoryBySlugArgs = Omit<WriteAgentMemoryArgs, 'agentId'> & {
	agentSlug: string;
};

export async function writeAgentMemoryBySlug(args: WriteAgentMemoryBySlugArgs): Promise<void> {
	try {
		const { data: agent, error: agentErr } = await args.supabase
			.from('agents')
			.select('id')
			.eq('slug', args.agentSlug)
			.maybeSingle();

		if (agentErr || !agent) {
			console.error(`[memory/agent] writeBySlug: agent not found for slug "${args.agentSlug}"`);
			return;
		}

		const { agentSlug: _slug, ...rest } = args;
		await writeAgentMemory({ ...rest, agentId: agent.id as string });
	} catch (err) {
		const m = err instanceof Error ? err.message : String(err);
		console.error(`[memory/agent] writeBySlug threw for slug ${args.agentSlug}: ${m}`);
	}
}

// ── Read helpers ─────────────────────────────────────────────────────────────

/**
 * Fetch the top N memories for an agent identified by ID.
 *
 * Ordering: importance DESC, then created_at DESC. This favours hand-
 * tagged "high importance" memories but falls back to recency.
 *
 * RLS will filter to memories the caller is allowed to see.
 */
export async function getAgentMemories(
	supabase: SupabaseClient,
	agentId: string,
	limit = 5
): Promise<AgentMemoryRow[]> {
	const { data, error } = await supabase
		.from('agent_memories')
		.select('*')
		.eq('agent_id', agentId)
		.order('importance', { ascending: false })
		.order('created_at', { ascending: false })
		.limit(limit);

	if (error) {
		console.error(`[memory/agent] read failed for agent ${agentId}: ${error.message}`);
		return [];
	}
	return (data ?? []) as AgentMemoryRow[];
}

/**
 * Fetch the top N memories for an agent identified by SLUG.
 */
export async function getAgentMemoriesBySlug(
	supabase: SupabaseClient,
	slug: string,
	limit = 5
): Promise<AgentMemoryRow[]> {
	const { data: agent, error: agentErr } = await supabase
		.from('agents')
		.select('id')
		.eq('slug', slug)
		.maybeSingle();

	if (agentErr || !agent) return [];
	return getAgentMemories(supabase, agent.id as string, limit);
}

// ── Prompt serialisation helpers ─────────────────────────────────────────────

/**
 * Render an agent's memories as a compact text block to inject into a prompt.
 * Format:
 *
 *   <prior_memory>
 *     [episodic, importance=7] Title here
 *       Content here
 *       keywords: a, b, c
 *     [semantic, importance=5] ...
 *   </prior_memory>
 */
export function serialiseAgentMemoriesForPrompt(memories: AgentMemoryRow[]): string {
	if (memories.length === 0) return '(no memories yet)';
	const lines: string[] = ['<prior_memory>'];
	for (const m of memories) {
		lines.push(`  [${m.scope}, importance=${m.importance}] ${m.title}`);
		lines.push(`    ${m.content}`);
		if (m.keywords.length > 0) {
			lines.push(`    keywords: ${m.keywords.join(', ')}`);
		}
	}
	lines.push('</prior_memory>');
	return lines.join('\n');
}
