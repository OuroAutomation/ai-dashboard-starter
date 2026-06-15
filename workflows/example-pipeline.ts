// ─── Example durable workflow ────────────────────────────────────────────────
//
// Demonstrates the Vercel Workflow SDK patterns this starter ships with:
//   - `'use workflow'` marks the durable orchestrator (resumable, retried)
//   - `'use step'` marks an individually-retried, checkpointed unit of work
//   - `sleep()` pauses durably (survives cold starts / redeploys)
//   - `FatalError` aborts without retry (vs. a thrown Error which retries)
//
// Inputs are passed as plain serializable args from the cron route so the
// engine can persist them. NEVER capture secrets from closure scope.
//
// Read `.claude/skills/vercel-workflow/SKILL.md` before editing — serialization
// rules and step boundaries are strict.

import { sleep, FatalError } from 'workflow';
import { createWorkflowSupabase } from './lib/supabase';

type ExampleResult = {
	scanned: number;
	archived: number;
};

/**
 * Example pipeline: archive `items` that have been inactive for > 90 days.
 * Replace the body with your own multi-step process.
 */
export async function examplePipeline(
	supabaseUrl: string,
	serviceRoleKey: string
): Promise<ExampleResult> {
	'use workflow';

	const stale = await findStaleItems(supabaseUrl, serviceRoleKey);
	if (!stale.length) return { scanned: 0, archived: 0 };

	let archived = 0;
	for (const id of stale) {
		await archiveItem(supabaseUrl, serviceRoleKey, id);
		archived++;
		// Durable pause — gentle on the DB, survives restarts.
		await sleep('200ms');
	}

	return { scanned: stale.length, archived };
}

/** Step: find item ids inactive for > 90 days. Retried independently on failure. */
async function findStaleItems(url: string, key: string): Promise<string[]> {
	'use step';

	const supabase = createWorkflowSupabase(url, key);
	const cutoff = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString();

	const { data, error } = await supabase
		.from('items')
		.select('id')
		.eq('status', 'active')
		.lt('updated_at', cutoff)
		.limit(500);

	// A plain throw → the engine retries this step. FatalError → no retry.
	if (error) throw new Error(`findStaleItems failed: ${error.message}`);
	return (data ?? []).map((r) => r.id as string);
}

/** Step: archive a single item. */
async function archiveItem(url: string, key: string, id: string): Promise<void> {
	'use step';

	const supabase = createWorkflowSupabase(url, key);
	const { error } = await supabase.from('items').update({ status: 'archived' }).eq('id', id);
	if (error) {
		// Bad row shouldn't kill the whole run forever — but a missing table is fatal.
		if (error.code === '42P01') throw new FatalError(`items table missing: ${error.message}`);
		throw new Error(`archiveItem ${id} failed: ${error.message}`);
	}
}
