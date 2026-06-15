import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireCapability } from '$lib/rbac';

/** PATCH /api/items/[id] — edit title/description/status. */
export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	requireCapability(locals, 'action:items:edit', 'full');

	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Geçersiz gövde');

	const patch: Record<string, unknown> = {};
	if (typeof body.title === 'string') patch.title = body.title.trim();
	if (typeof body.description === 'string') patch.description = body.description.trim();
	if (body.status === 'active' || body.status === 'archived') patch.status = body.status;
	if (Object.keys(patch).length === 0) throw error(400, 'Güncellenecek alan yok');

	const { data, error: dbError } = await locals.supabase
		.from('items')
		.update(patch)
		.eq('id', params.id)
		.select('id, title, description, status, created_at, updated_at')
		.single();

	if (dbError) {
		console.error('[items/API] update error:', dbError.message);
		throw error(500, 'Item güncellenemedi');
	}
	return json(data);
};

/** DELETE /api/items/[id] */
export const DELETE: RequestHandler = async ({ locals, params }) => {
	requireCapability(locals, 'action:items:delete', 'full');

	const { error: dbError } = await locals.supabase.from('items').delete().eq('id', params.id);
	if (dbError) {
		console.error('[items/API] delete error:', dbError.message);
		throw error(500, 'Item silinemedi');
	}
	return json({ ok: true });
};
