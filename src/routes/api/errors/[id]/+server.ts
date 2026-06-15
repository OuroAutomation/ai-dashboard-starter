// PATCH /api/errors/[id] — bir error_logs satırını triage et:
// resolved / ignored toggle + notes. Admin-only.
//
// Erişim: capability `action:admin:resolve_error` (full). error_logs RLS
// is_admin() ile kısıtlı; guard yetkilendirdiği için service-role admin
// client kullanılır.

import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireCapability } from '$lib/rbac';
import { createSupabaseAdminClient } from '$lib/server/supabase';

type PatchBody = {
	resolved?: boolean;
	ignored?: boolean;
	notes?: string | null;
};

export const PATCH: RequestHandler = async ({ params, locals, request }) => {
	const { session, user } = await locals.safeGetSession();
	if (!session || !user) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:admin:resolve_error', 'full');

	const id = params.id;
	if (!id) throw error(400, 'id missing');

	let body: PatchBody;
	try {
		body = (await request.json()) as PatchBody;
	} catch {
		throw error(400, 'bad json');
	}

	const update: Record<string, unknown> = {};
	if (typeof body.resolved === 'boolean') {
		update.resolved = body.resolved;
		update.resolved_at = body.resolved ? new Date().toISOString() : null;
		update.resolved_by = body.resolved ? user.id : null;
	}
	if (typeof body.ignored === 'boolean') {
		update.ignored = body.ignored;
	}
	if (body.notes !== undefined) {
		update.notes = body.notes;
	}

	if (Object.keys(update).length === 0) {
		throw error(400, 'nothing to update');
	}

	const supabase = createSupabaseAdminClient();
	const { data, error: upErr } = await supabase
		.from('error_logs')
		.update(update)
		.eq('id', id)
		.select('id, resolved, ignored, notes, resolved_at, resolved_by')
		.maybeSingle();

	if (upErr) {
		return json(
			{ error: 'update failed', code: 'DB_ERROR', reason: upErr.message },
			{ status: 500 }
		);
	}
	if (!data) {
		return json({ error: 'Not found', code: 'NOT_FOUND' }, { status: 404 });
	}

	return json({ ok: true, row: data });
};
