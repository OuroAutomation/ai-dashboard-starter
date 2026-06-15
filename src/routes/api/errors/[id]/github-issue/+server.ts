// POST /api/errors/[id]/github-issue — error_logs row'undan GitHub issue
// oluşturur, issue URL+number'ı error_logs'a yazar.
// Idempotent: gh_issue_url zaten set ise mevcut url'i döner (yeniden açmaz).
//
// Erişim: capability `page:admin:errors` (full). error_logs RLS is_admin()
// ile kısıtlı; guard zaten yetkilendirdiği için service-role admin client
// kullanılır.

import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { env } from '$env/dynamic/private';
import { createGitHubIssueForError } from '$lib/server/gh-issues';
import { requireCapability } from '$lib/rbac';
import { createSupabaseAdminClient } from '$lib/server/supabase';

export const POST: RequestHandler = async ({ params, locals, request }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'page:admin:errors', 'full');

	const id = params.id;
	if (!id) throw error(400, 'id missing');

	const supabase = createSupabaseAdminClient();
	const appUrl = request.headers.get('origin') ?? env.PUBLIC_APP_URL ?? undefined;

	const result = await createGitHubIssueForError(supabase, id, { appUrl });

	if (!result.ok) {
		if (result.reason === 'not_found') {
			return json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
		}
		return json(
			{ error: 'GitHub issue create failed', code: 'GH_ERROR', reason: result.reason },
			{ status: 502 }
		);
	}

	return json({
		ok: true,
		already: result.already ?? false,
		url: result.url,
		number: result.number
	});
};
