import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';
import type { ConnectorType } from '$lib/types/agent';

/** GET /api/agents/[id]/connectors — List agent's connectors */
export const GET: RequestHandler = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const { data: agent, error: agentError } = await locals.supabase
		.from('agents')
		.select('id, user_id, is_public')
		.eq('id', params.id)
		.single();

	if (agentError || !agent) throw error(404, 'Agent not found');
	if (agent.user_id !== session.user.id && !agent.is_public) {
		throw error(404, 'Agent not found');
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_connectors')
		.select('*')
		.eq('agent_id', params.id)
		.order('created_at', { ascending: true });

	if (dbError) {
		console.error('[agents/connectors] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data);
};

/** POST /api/agents/[id]/connectors — Add connector */
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:edit', 'full');

	const { data: agent, error: agentError } = await locals.supabase
		.from('agents')
		.select('id, user_id')
		.eq('id', params.id)
		.single();

	if (agentError || !agent) throw error(404, 'Agent not found');
	if (agent.user_id !== session.user.id) throw error(403, 'Forbidden');

	const body = await request.json().catch(() => null);
	if (!body) throw error(400, 'Invalid request body');

	if (!body.connector_type || typeof body.connector_type !== 'string') {
		throw error(400, 'connector_type is required');
	}
	if (!body.name || typeof body.name !== 'string') {
		throw error(400, 'name is required');
	}

	const validTypes: ConnectorType[] = ['mcp_server', 'rest_api', 'webhook', 'oauth'];
	if (!validTypes.includes(body.connector_type as ConnectorType)) {
		throw error(400, `Invalid connector_type. Must be one of: ${validTypes.join(', ')}`);
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_connectors')
		.insert({
			agent_id: params.id,
			connector_type: body.connector_type as ConnectorType,
			name: body.name.trim(),
			endpoint_url: body.endpoint_url ?? null,
			auth_config: body.auth_config ?? {}
		})
		.select()
		.single();

	if (dbError) {
		console.error('[agents/connectors] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data, { status: 201 });
};
