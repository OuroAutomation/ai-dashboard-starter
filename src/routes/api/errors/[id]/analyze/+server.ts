// POST /api/errors/[id]/analyze — bir error_logs satırı için AI root-cause
// analizi (OpenRouter) üret, sonucu error_logs.ai_analysis kolonuna yaz.
// On-demand re-run (Slack thread'indeki otomatik analizden bağımsız).
//
// Erişim: capability `page:admin:errors` (full). Service-role admin client
// (error_logs RLS is_admin()). OPENROUTER_API_KEY yoksa 503 döner.

import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireCapability } from '$lib/rbac';
import { createSupabaseAdminClient } from '$lib/server/supabase';
import { generateErrorAnalysis } from '$lib/server/error-ai-analyzer';
import type { SlackErrorEvent } from '$lib/server/slack-error-format';

export const POST: RequestHandler = async ({ params, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'page:admin:errors', 'full');

	const id = params.id;
	if (!id) throw error(400, 'id missing');

	const supabase = createSupabaseAdminClient();
	const { data: row, error: dbErr } = await supabase
		.from('error_logs')
		.select('*')
		.eq('id', id)
		.maybeSingle();

	if (dbErr || !row) {
		return json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
	}

	const analysis = await generateErrorAnalysis(row as SlackErrorEvent);
	if (!analysis) {
		// OPENROUTER_API_KEY yok ya da model fail — 503 ile no-op bildir.
		return json({ error: 'AI analysis unavailable', code: 'AI_UNAVAILABLE' }, { status: 503 });
	}

	const stored = {
		text: analysis.text,
		blocks: analysis.attachments?.[0]?.blocks ?? [],
		generated_at: new Date().toISOString()
	};

	const { error: upErr } = await supabase
		.from('error_logs')
		.update({ ai_analysis: stored })
		.eq('id', id);

	if (upErr) console.warn('[errors/analyze] DB write-back failed:', upErr.message);

	return json({ ok: true, analysis: stored });
};
