import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';

export const load: PageServerLoad = async ({ locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const supabase = locals.supabase;

	// Agents — all public + own. Explicit columns skip the heavy JSONB
	// (system_prompt, metadata, tool_bindings) that the list UI never shows.
	const { data: agentsData, error: dbError } = await supabase
		.from('agents')
		.select(
			`id, slug, name, description, type, kind, model_id, model_provider,
			 avatar_emoji, is_public, is_archived, user_id, created_at`
		)
		.or(`user_id.eq.${session.user.id},is_public.eq.true`)
		.eq('is_archived', false)
		.order('type')
		.order('name');

	if (dbError) {
		console.error('[agents/page] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	const agentIds = (agentsData ?? []).map((a) => a.id);

	// Skill counts per agent
	const { data: skillCounts } =
		agentIds.length > 0
			? await supabase
					.from('agent_skills')
					.select('agent_id')
					.in('agent_id', agentIds)
					.eq('is_enabled', true)
			: { data: [] };

	const skillMap: Record<string, number> = {};
	for (const s of skillCounts ?? []) {
		skillMap[s.agent_id] = (skillMap[s.agent_id] ?? 0) + 1;
	}

	// Connector counts per agent
	const { data: connectorCounts } =
		agentIds.length > 0
			? await supabase
					.from('agent_connectors')
					.select('agent_id')
					.in('agent_id', agentIds)
					.eq('is_enabled', true)
			: { data: [] };

	const connectorMap: Record<string, number> = {};
	for (const c of connectorCounts ?? []) {
		connectorMap[c.agent_id] = (connectorMap[c.agent_id] ?? 0) + 1;
	}

	// Memory counts per agent (with scope breakdown)
	const { data: memoryCounts } =
		agentIds.length > 0
			? await supabase.from('agent_memories').select('agent_id, scope').in('agent_id', agentIds)
			: { data: [] };

	const memoryMap: Record<string, number> = {};
	const memoryBreakdown: Record<string, { episodic: number; semantic: number }> = {};
	for (const m of memoryCounts ?? []) {
		memoryMap[m.agent_id] = (memoryMap[m.agent_id] ?? 0) + 1;
		if (!memoryBreakdown[m.agent_id]) memoryBreakdown[m.agent_id] = { episodic: 0, semantic: 0 };
		if (m.scope === 'episodic') memoryBreakdown[m.agent_id].episodic++;
		else if (m.scope === 'semantic') memoryBreakdown[m.agent_id].semantic++;
	}

	// All connectors for the Connectors tab
	const { data: connectorsData } = await supabase
		.from('agent_connectors')
		.select(
			`
			id, agent_id, connector_type, name, endpoint_url, is_enabled, health_status, created_at,
			agent:agents!agent_id (slug, name)
		`
		)
		.order('name')
		.order('created_at', { ascending: false });

	// All skill definitions for the Skills tab
	const { data: skillDefsData } = await supabase
		.from('agent_skill_definitions')
		.select('id, slug, name, description, category, icon, is_system, is_public, created_at')
		.order('category')
		.order('name');

	const agents = (agentsData ?? []).map((a) => ({
		...a,
		skill_count: skillMap[a.id] ?? 0,
		connector_count: connectorMap[a.id] ?? 0,
		memory_count: memoryMap[a.id] ?? 0,
		memory_episodic: memoryBreakdown[a.id]?.episodic ?? 0,
		memory_semantic: memoryBreakdown[a.id]?.semantic ?? 0
	}));

	// Total memory stats for consolidation overview
	const totalEpisodic = Object.values(memoryBreakdown).reduce((s, b) => s + b.episodic, 0);
	const totalSemantic = Object.values(memoryBreakdown).reduce((s, b) => s + b.semantic, 0);

	return {
		agents,
		connectors: connectorsData ?? [],
		skillDefinitions: skillDefsData ?? [],
		memoryStats: { totalEpisodic, totalSemantic }
	};
};
