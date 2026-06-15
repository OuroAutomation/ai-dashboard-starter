import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';

/** GET /api/agents/[id] — Fetch agent with skills and connectors */
export const GET: RequestHandler = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const { data, error: dbError } = await locals.supabase
		.from('agents')
		.select('*, skills:agent_skills(*), connectors:agent_connectors(*)')
		.eq('id', params.id)
		.single();

	if (dbError || !data) throw error(404, 'Agent not found');

	// Must be owner or agent is public
	if (data.user_id !== session.user.id && !data.is_public) {
		throw error(404, 'Agent not found');
	}

	return json(data);
};

/** PUT /api/agents/[id] — Update agent fields */
export const PUT: RequestHandler = async ({ params, request, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:edit', 'full');

	// Verify ownership
	const { data: existing, error: fetchError } = await locals.supabase
		.from('agents')
		.select('id, user_id, is_public')
		.eq('id', params.id)
		.single();

	if (fetchError || !existing) throw error(404, 'Agent not found');
	if (existing.user_id !== session.user.id) throw error(403, 'Forbidden');

	const body = await request.json().catch(() => null);
	if (!body) throw error(400, 'Invalid request body');

	const allowedFields = [
		'name',
		'description',
		'type',
		'avatar_emoji',
		'system_prompt',
		'model_provider',
		'model_id',
		'max_tokens',
		'temperature',
		'output_schema',
		'is_public',
		'is_archived',
		'kind',
		'metadata'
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
		.from('agents')
		.update(updates)
		.eq('id', params.id)
		.select()
		.single();

	if (dbError) {
		console.error('[agents/API] PUT DB error:', dbError.message, dbError);
		// RLS row-violation or 0-row 'single()' fail → likely a permission problem.
		const isPermission =
			dbError.code === '42501' ||
			dbError.message?.includes('multiple (or no) rows') ||
			dbError.code === 'PGRST116';
		throw error(
			isPermission ? 403 : 500,
			isPermission
				? 'You are not allowed to edit this agent.'
				: 'Agent update failed: ' + dbError.message
		);
	}

	return json(data);
};

/** DELETE /api/agents/[id] — Delete agent */
export const DELETE: RequestHandler = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:edit', 'full');

	// Verify ownership
	const { data: existing, error: fetchError } = await locals.supabase
		.from('agents')
		.select('id, user_id')
		.eq('id', params.id)
		.single();

	if (fetchError || !existing) throw error(404, 'Agent not found');
	if (existing.user_id !== session.user.id) throw error(403, 'Forbidden');

	const { error: dbError } = await locals.supabase.from('agents').delete().eq('id', params.id);

	if (dbError) {
		console.error('[agents/API] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json({ success: true });
};
