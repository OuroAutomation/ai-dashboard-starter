import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { env as publicEnv } from '$env/dynamic/public';
import { start } from 'workflow/api';
import { examplePipeline } from '../../../../../workflows/example-pipeline';
import { isValidCronAuth } from '$lib/server/cron-auth';

// Vercel cron hits this on the schedule in vercel.json. The hook-level guard
// (hooks.server.ts) already enforces the Bearer CRON_SECRET; we re-check here
// as defense-in-depth. Private secrets come from $env/dynamic/private so Vercel
// keeps them "sensitive" (static imports would inline them into the bundle).
export const GET: RequestHandler = async ({ request }) => {
	if (!isValidCronAuth(request.headers.get('authorization'))) {
		return json({ error: 'Unauthorized' }, { status: 401 });
	}

	const run = await start(examplePipeline, [
		publicEnv.PUBLIC_SUPABASE_URL ?? '',
		env.SUPABASE_SERVICE_ROLE_KEY ?? ''
	]);

	console.log(`[cron] example pipeline started: ${run.runId}`);
	return json({ data: { workflow_run_id: run.runId, status: 'started' } });
};
