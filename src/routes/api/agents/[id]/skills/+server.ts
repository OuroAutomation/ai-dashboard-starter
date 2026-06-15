import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';
import { getSkillByKey } from '$lib/server/skill-catalog';

/** GET /api/agents/[id]/skills — List agent's skills */
export const GET: RequestHandler = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	// Verify agent access (owner or public) — read scope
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
		.from('agent_skills')
		.select('*')
		.eq('agent_id', params.id)
		.order('created_at', { ascending: true });

	if (dbError) {
		console.error('[agents/skills] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data);
};

/** POST /api/agents/[id]/skills — Attach skill to agent (owner-only) */
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:edit', 'full');

	// Verify ownership — writes are owner-only. Public agents are visible
	// but external users can't attach skills (RLS would block → 500).
	const { data: agent, error: agentError } = await locals.supabase
		.from('agents')
		.select('id, user_id')
		.eq('id', params.id)
		.single();

	if (agentError || !agent) throw error(404, 'Agent not found');
	if (agent.user_id !== session.user.id) {
		throw error(403, 'You do not own this agent, so you cannot add skills.');
	}

	const body = await request.json().catch(() => null);
	if (!body) throw error(400, 'Invalid request body');

	if (!body.skill_key || typeof body.skill_key !== 'string') {
		throw error(400, 'skill_key is required');
	}

	const skillType = body.skill_type ?? 'executable';

	// Validate based on skill type
	if (skillType === 'executable') {
		const skill = getSkillByKey(body.skill_key);
		if (!skill) {
			throw error(400, `Invalid skill_key: ${body.skill_key}`);
		}
	} else if (skillType === 'knowledge') {
		if (!body.definition_id) {
			throw error(400, 'definition_id is required for knowledge skills');
		}
		// Validate definition exists
		const { data: def } = await locals.supabase
			.from('agent_skill_definitions')
			.select('id')
			.eq('id', body.definition_id)
			.maybeSingle();
		if (!def) {
			throw error(400, 'Skill definition not found');
		}
	} else {
		throw error(400, 'skill_type must be "executable" or "knowledge"');
	}

	// Check if skill already attached
	const { data: existing } = await locals.supabase
		.from('agent_skills')
		.select('id')
		.eq('agent_id', params.id)
		.eq('skill_key', body.skill_key)
		.maybeSingle();

	if (existing) {
		throw error(409, 'Skill already attached to this agent');
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_skills')
		.insert({
			agent_id: params.id,
			skill_key: body.skill_key,
			skill_type: skillType,
			skill_definition_id: body.definition_id ?? null,
			config: body.config ?? {}
		})
		.select()
		.single();

	if (dbError) {
		console.error('[agents/skills] DB error:', dbError.message, dbError.code);
		if (dbError.code === '42501' || /row-level security|policy/i.test(dbError.message)) {
			throw error(403, 'Database permission denied (RLS). Make sure you own this agent.');
		}
		throw error(500, `Could not add skill: ${dbError.message}`);
	}

	return json(data, { status: 201 });
};
