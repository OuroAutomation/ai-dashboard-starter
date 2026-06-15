import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireCapability } from '$lib/rbac';

// NB: /api/items is feature- + capability-gated at the hook layer
// (hooks.server.ts → apiFeatureGuardHandle checks feature 'items' + page:items).
// Write actions additionally require the granular action capability below.

/** GET /api/items — list the caller's items (RLS-scoped). */
export const GET: RequestHandler = async ({ locals, url }) => {
	const status = url.searchParams.get('status'); // 'active' | 'archived' | null
	let query = locals.supabase
		.from('items')
		.select('id, title, description, status, created_at, updated_at')
		.order('created_at', { ascending: false })
		.limit(200);

	if (status === 'active' || status === 'archived') query = query.eq('status', status);

	const { data, error: dbError } = await query;
	if (dbError) {
		console.error('[items/API] list error:', dbError.message);
		throw error(500, 'Items yüklenemedi');
	}
	return json(data ?? []);
};

/** POST /api/items — create an item. */
export const POST: RequestHandler = async ({ locals, request }) => {
	requireCapability(locals, 'action:items:create', 'full');
	if (!locals.user) throw error(401, 'Unauthorized');

	const body = await request.json().catch(() => null);
	const title = typeof body?.title === 'string' ? body.title.trim() : '';
	if (!title) throw error(400, 'title zorunlu');

	const { data, error: dbError } = await locals.supabase
		.from('items')
		.insert({
			user_id: locals.user.id,
			title,
			description: typeof body?.description === 'string' ? body.description.trim() : null
		})
		.select('id, title, description, status, created_at, updated_at')
		.single();

	if (dbError) {
		console.error('[items/API] create error:', dbError.message);
		throw error(500, 'Item oluşturulamadı');
	}
	return json(data, { status: 201 });
};
