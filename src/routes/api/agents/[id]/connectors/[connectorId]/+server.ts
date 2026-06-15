import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';

/** PUT /api/agents/[id]/connectors/[connectorId] — Update connector */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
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

	const allowedFields = [
		'name',
		'connector_type',
		'endpoint_url',
		'auth_config',
		'is_enabled'
	] as const;

	const updates: Record<string, unknown> = {};
	for (const field of allowedFields) {
		if (body[field] !== undefined) {
			updates[field] = body[field];
		}
	}

	if (Object.keys(updates).length === 0) {
		throw error(400, 'No fields to update');
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_connectors')
		.update(updates)
		.eq('id', params.connectorId)
		.eq('agent_id', params.id)
		.select()
		.single();

	if (dbError) {
		console.error('[agents/connectors] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data);
};

/** DELETE /api/agents/[id]/connectors/[connectorId] — Remove connector */
export const DELETE: RequestHandler = async ({ params, locals }) => {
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

	const { error: dbError } = await locals.supabase
		.from('agent_connectors')
		.delete()
		.eq('id', params.connectorId)
		.eq('agent_id', params.id);

	if (dbError) {
		console.error('[agents/connectors] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json({ success: true });
};
