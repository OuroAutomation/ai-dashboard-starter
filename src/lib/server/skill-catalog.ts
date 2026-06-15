import { z } from 'zod';

export type SkillDefinition = {
	key: string;
	name: string;
	description: string;
	category: 'search' | 'data' | 'vision' | 'generation';
	icon: string;
	inputSchema: z.ZodType<unknown>;
	configSchema: z.ZodType<unknown>; // what agent_skills.config stores
};

export const SKILL_CATALOG: SkillDefinition[] = [
	{
		key: 'web_search',
		name: 'Web Search',
		description:
			'Search the web for current information via the Tavily Search API. Returns structured results with an AI-generated summary.',
		category: 'search',
		icon: 'Search',
		inputSchema: z.object({
			query: z.string().describe('Search query'),
			num_results: z.number().optional().default(5).describe('Number of results to return')
		}),
		configSchema: z.object({
			search_depth: z.enum(['basic', 'advanced']).default('basic')
		})
	},
	{
		key: 'supabase_query',
		name: 'Supabase Query',
		description:
			'Query internal application data. Read-only, sandboxed to an allow-list of safe tables.',
		category: 'data',
		icon: 'Database',
		inputSchema: z.object({
			table: z.enum(['items', 'agents']).describe('Table to query'),
			filters: z
				.record(z.string(), z.unknown())
				.optional()
				.describe('PostgREST-style equality filters'),
			select: z.string().optional().default('*').describe('Column selection'),
			limit: z.number().optional().default(10).describe('Max rows')
		}),
		configSchema: z.object({
			allowed_tables: z.array(z.string()).optional()
		})
	}
];

export function getSkillByKey(key: string): SkillDefinition | undefined {
	return SKILL_CATALOG.find((s) => s.key === key);
}
