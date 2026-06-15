import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';

/** DELETE /api/agents/[id]/memories/[memoryId] — Delete a specific memory */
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

	// Verify memory belongs to this agent
	const { data: memory, error: memError } = await locals.supabase
		.from('agent_memories')
		.select('id, agent_id')
		.eq('id', params.memoryId)
		.eq('agent_id', params.id)
		.single();

	if (memError || !memory) throw error(404, 'Memory not found');

	const { error: dbError } = await locals.supabase
		.from('agent_memories')
		.delete()
		.eq('id', params.memoryId);

	if (dbError) {
		console.error('[agents/memories] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json({ success: true });
};
