import type { PageServerLoad } from './$types';
import { error } from '@sveltejs/kit';

type AgentMemoryRow = {
	id: string;
	scope: string;
	memory_type: string;
	title: string;
	content: string;
	keywords: string[];
	importance: number;
	metadata: Record<string, unknown>;
	created_at: string;
};

export const load: PageServerLoad = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const { data: agentRow, error: agentError } = await locals.supabase
		.from('agents')
		.select('*')
		.eq('id', params.id)
		.single();

	if (agentError || !agentRow) throw error(404, 'Agent not found');

	if (agentRow.user_id !== session.user.id && !agentRow.is_public) {
		throw error(404, 'Agent not found');
	}

	// Fetch skills, connectors, and memories from their dedicated tables.
	const [{ data: skills }, { data: connectors }, { data: memories }] = await Promise.all([
		locals.supabase
			.from('agent_skills')
			.select(
				'id, skill_key, skill_type, config, is_enabled, created_at, definition:agent_skill_definitions!skill_definition_id(name, description, icon, category)'
			)
			.eq('agent_id', params.id)
			.order('created_at'),
		locals.supabase
			.from('agent_connectors')
			.select(
				'id, connector_type, name, endpoint_url, auth_config, is_enabled, health_status, last_checked_at, created_at, updated_at'
			)
			.eq('agent_id', params.id)
			.order('created_at'),
		locals.supabase
			.from('agent_memories')
			.select('id, scope, memory_type, title, content, keywords, importance, metadata, created_at')
			.eq('agent_id', agentRow.id)
			.order('importance', { ascending: false })
			.order('created_at', { ascending: false })
			.limit(50)
	]);

	const agent = {
		...agentRow,
		skills: skills ?? [],
		connectors: connectors ?? []
	};

	// Owner? Public agents are viewable by non-owners — UI disables write
	// buttons + shows a "read-only" badge for them.
	const isOwner = agentRow.user_id === session.user.id;

	return {
		agent,
		memories: (memories ?? []) as AgentMemoryRow[],
		isOwner
	};
};
