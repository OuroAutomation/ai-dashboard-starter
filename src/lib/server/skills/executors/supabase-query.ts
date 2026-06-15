// ─── Supabase Query Skill Executor ──────────────────────────────────────────

import type { SkillContext } from './types';

type SupabaseQueryInput = {
	table: string;
	filters?: Record<string, unknown>;
	select?: string;
	limit?: number;
};

/**
 * Whitelisted tables that agents are allowed to query.
 * NEVER allow raw SQL or tables outside this list.
 *
 * NOTE: genericized for the starter — the source allow-listed marketing
 * tables (products, cp_runs, creatives, ...). Here it is the starter's
 * safe set: the example feature table `items` and `agents`. RLS still
 * applies on top of this (the request-scoped client is the user's).
 */
const ALLOWED_TABLES = new Set(['items', 'agents']);

/**
 * Queries Supabase tables in a sandboxed, read-only manner.
 * Only allows access to whitelisted tables. Applies simple .eq() filters.
 * Never throws — returns an error message on failure.
 */
export async function executeSupabaseQuery(
	input: unknown,
	ctx: SkillContext
): Promise<{ rows: unknown[]; count: number }> {
	const { table, filters, select = '*', limit = 10 } = input as SupabaseQueryInput;

	// Security: validate table against whitelist
	if (!ALLOWED_TABLES.has(table)) {
		return {
			rows: [],
			count: 0
		};
	}

	// Additional whitelist from agent config (if provided, intersect with global)
	const configAllowed = ctx.config.allowed_tables;
	if (Array.isArray(configAllowed) && configAllowed.length > 0) {
		if (!configAllowed.includes(table)) {
			return { rows: [], count: 0 };
		}
	}

	try {
		// Cap limit to prevent oversized responses
		const safeLimit = Math.min(Math.max(limit, 1), 100);

		let query = ctx.supabase.from(table).select(select, { count: 'exact' });

		// Apply simple equality filters
		if (filters && typeof filters === 'object') {
			for (const [key, value] of Object.entries(filters)) {
				// Only allow simple string/number/boolean values — no operators
				if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') {
					query = query.eq(key, value);
				}
			}
		}

		query = query.limit(safeLimit);

		const { data, count, error } = await query;

		if (error) {
			return {
				rows: [{ error: `Query failed: ${error.message}` }],
				count: 0
			};
		}

		return {
			rows: data ?? [],
			count: count ?? data?.length ?? 0
		};
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		return {
			rows: [{ error: `Supabase query error: ${message}` }],
			count: 0
		};
	}
}
