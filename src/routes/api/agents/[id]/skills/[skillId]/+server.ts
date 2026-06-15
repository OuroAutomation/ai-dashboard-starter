import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';

/** PUT /api/agents/[id]/skills/[skillId] — Update skill config or toggle (owner-only) */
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
	if (agent.user_id !== session.user.id) {
		throw error(403, 'You do not own this agent, so you cannot update skills.');
	}

	const body = await request.json().catch(() => null);
	if (!body) throw error(400, 'Invalid request body');

	const updates: Record<string, unknown> = {};
	if (body.is_enabled !== undefined) updates.is_enabled = body.is_enabled;
	if (body.config !== undefined) updates.config = body.config;

	if (Object.keys(updates).length === 0) {
		throw error(400, 'No fields to update');
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_skills')
		.update(updates)
		.eq('id', params.skillId)
		.eq('agent_id', params.id)
		.select()
		.single();

	if (dbError) {
		console.error('[agents/skills] DB error:', dbError.message, dbError.code);
		if (dbError.code === '42501' || /row-level security|policy/i.test(dbError.message)) {
			throw error(403, 'Database permission denied (RLS). Make sure you own this agent.');
		}
		throw error(500, `Could not update skill: ${dbError.message}`);
	}

	return json(data);
};

/** DELETE /api/agents/[id]/skills/[skillId] — Remove skill from agent (owner-only) */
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
	if (agent.user_id !== session.user.id) {
		throw error(403, 'You do not own this agent, so you cannot remove skills.');
	}

	const { error: dbError } = await locals.supabase
		.from('agent_skills')
		.delete()
		.eq('id', params.skillId)
		.eq('agent_id', params.id);

	if (dbError) {
		console.error('[agents/skills] DB error:', dbError.message, dbError.code);
		if (dbError.code === '42501' || /row-level security|policy/i.test(dbError.message)) {
			throw error(403, 'Database permission denied (RLS). Make sure you own this agent.');
		}
		throw error(500, `Could not remove skill: ${dbError.message}`);
	}

	return json({ success: true });
};
