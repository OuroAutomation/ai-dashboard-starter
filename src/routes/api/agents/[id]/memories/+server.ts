import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';
import type { AgentMemoryScope, AgentMemoryType } from '$lib/types/agent';

/** GET /api/agents/[id]/memories — List agent memories */
export const GET: RequestHandler = async ({ params, url, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const { data: agent, error: agentError } = await locals.supabase
		.from('agents')
		.select('id, user_id, is_public')
		.eq('id', params.id)
		.single();

	if (agentError || !agent) throw error(404, 'Agent not found');
	if (agent.user_id !== session.user.id && !agent.is_public) throw error(403, 'Forbidden');

	const scope = url.searchParams.get('scope');
	const memoryType = url.searchParams.get('type');
	const limit = Math.min(Number(url.searchParams.get('limit')) || 50, 200);

	let query = locals.supabase
		.from('agent_memories')
		.select('*')
		.eq('agent_id', params.id)
		.order('importance', { ascending: false })
		.order('created_at', { ascending: false })
		.limit(limit);

	if (scope) {
		query = query.eq('scope', scope as AgentMemoryScope);
	}
	if (memoryType) {
		query = query.eq('memory_type', memoryType as AgentMemoryType);
	}

	const { data, error: dbError } = await query;

	if (dbError) {
		console.error('[agents/memories] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data);
};

/** POST /api/agents/[id]/memories — Add memory manually (owner-only) */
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

	if (!body.title || typeof body.title !== 'string') {
		throw error(400, 'title is required');
	}
	if (!body.content || typeof body.content !== 'string') {
		throw error(400, 'content is required');
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_memories')
		.insert({
			agent_id: params.id,
			user_id: session.user.id,
			scope: (body.scope as AgentMemoryScope) ?? 'semantic',
			memory_type: (body.memory_type as AgentMemoryType) ?? 'general',
			title: String(body.title).slice(0, 200),
			content: String(body.content).slice(0, 8000),
			keywords: Array.isArray(body.keywords) ? body.keywords : [],
			importance: body.importance ?? 5,
			metadata: body.metadata ?? {}
		})
		.select()
		.single();

	if (dbError) {
		console.error('[agents/memories] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data, { status: 201 });
};

/** DELETE /api/agents/[id]/memories — Clear ALL memories for this agent (owner-only) */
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
		.from('agent_memories')
		.delete()
		.eq('agent_id', params.id);

	if (dbError) {
		console.error('[agents/memories] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json({ success: true });
};
