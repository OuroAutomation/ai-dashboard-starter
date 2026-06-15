// ─── Connector Health Check ─────────────────────────────────────────────────
//
// POST /api/agents/[id]/connectors/[connectorId]/health-check
// Pings the connector's endpoint and updates health_status + last_checked_at.

import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const POST: RequestHandler = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) return json({ error: 'Unauthorized' }, { status: 401 });

	// Verify agent ownership
	const { data: agent } = await locals.supabase
		.from('agents')
		.select('id, user_id, is_public')
		.eq('id', params.id)
		.single();

	if (!agent) return json({ error: 'Agent not found' }, { status: 404 });
	if (agent.user_id !== session.user.id && !agent.is_public)
		return json({ error: 'Forbidden' }, { status: 403 });

	// Fetch connector
	const { data: connector } = await locals.supabase
		.from('agent_connectors')
		.select('endpoint_url, auth_config')
		.eq('id', params.connectorId)
		.eq('agent_id', params.id)
		.single();

	if (!connector?.endpoint_url) {
		return json({ data: { status: 'down' }, error: { message: 'No endpoint URL configured' } });
	}

	try {
		const authConfig = (connector.auth_config ?? {}) as Record<string, unknown>;
		const headers: Record<string, string> = {};
		if (authConfig.api_key) {
			headers['Authorization'] = `Bearer ${authConfig.api_key as string}`;
		}

		// MCP servers use SSE and may not support HEAD — try HEAD first, fall back to GET
		let res: Response;
		try {
			res = await fetch(connector.endpoint_url, {
				method: 'HEAD',
				headers,
				signal: AbortSignal.timeout(10_000)
			});
		} catch {
			res = await fetch(connector.endpoint_url, {
				method: 'GET',
				headers,
				signal: AbortSignal.timeout(10_000)
			});
		}

		// Any non-5xx response means the server is reachable
		const health_status = res.status < 500 ? 'healthy' : 'degraded';
		const last_checked_at = new Date().toISOString();

		await locals.supabase
			.from('agent_connectors')
			.update({ health_status, last_checked_at })
			.eq('id', params.connectorId);

		return json({ health_status, last_checked_at, statusCode: res.status });
	} catch (err) {
		const last_checked_at = new Date().toISOString();

		await locals.supabase
			.from('agent_connectors')
			.update({ health_status: 'down', last_checked_at })
			.eq('id', params.connectorId);

		return json({
			health_status: 'down',
			last_checked_at,
			error: err instanceof Error ? err.message : 'Unknown error'
		});
	}
};
