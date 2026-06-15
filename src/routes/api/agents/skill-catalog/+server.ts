import type { RequestHandler } from './$types';
import { json } from '@sveltejs/kit';
import { SKILL_CATALOG } from '$lib/server/skill-catalog';

/**
 * GET /api/agents/skill-catalog — Unified skill catalog
 *
 * Returns both:
 *   - Executable skills (hardcoded in SKILL_CATALOG)
 *   - Knowledge skills (stored in agent_skill_definitions table)
 *
 * Each entry has a `skill_type` field: 'executable' or 'knowledge'.
 */
export const GET: RequestHandler = async ({ locals }) => {
	// 1. Executable skills from hardcoded catalog
	const executableSkills = SKILL_CATALOG.map(({ key, name, description, category, icon }) => ({
		key,
		name,
		description,
		category,
		icon,
		skill_type: 'executable' as const,
		definition_id: null
	}));

	// 2. Knowledge skills from DB
	let knowledgeSkills: Array<{
		key: string;
		name: string;
		description: string;
		category: string;
		icon: string;
		skill_type: 'knowledge';
		definition_id: string;
	}> = [];

	try {
		const { data } = await locals.supabase
			.from('agent_skill_definitions')
			.select('id, slug, name, description, category, icon')
			.eq('is_public', true)
			.order('name');

		if (data) {
			knowledgeSkills = data.map((d) => ({
				key: d.slug,
				name: d.name,
				description: d.description,
				category: d.category,
				icon: d.icon ?? 'Sparkles',
				skill_type: 'knowledge' as const,
				definition_id: d.id
			}));
		}
	} catch {
		// Table may not exist yet — return executable skills only
	}

	return json([...executableSkills, ...knowledgeSkills]);
};
