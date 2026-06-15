// ─── Skill Executor Registry ────────────────────────────────────────────────
//
// Maps skill keys to their executor functions.
// Each executor is a pure function: (input, ctx) => Promise<result>
// Executors never throw — they return error info in the result object.

export type { SkillContext, SkillExecutor } from './types';

import type { SkillExecutor } from './types';
import { executeWebSearch } from './web-search';
import { executeSupabaseQuery } from './supabase-query';

/**
 * Returns the executor function for a given skill key.
 * Returns null if the skill key is not recognized.
 */
export function getSkillExecutor(key: string): SkillExecutor | null {
	switch (key) {
		case 'web_search':
			return executeWebSearch;
		case 'supabase_query':
			return executeSupabaseQuery;
		default:
			return null;
	}
}
