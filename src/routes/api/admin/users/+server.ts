import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireRole } from '$lib/rbac';

// /api/admin/* is intentionally NOT in the feature map (hooks.server.ts) —
// admin endpoints protect themselves via role check.

/** GET /api/admin/users — list all users + their roles + feature overrides. */
export const GET: RequestHandler = async ({ locals }) => {
	requireRole(locals, ['superadmin', 'admin']);

	// RLS "admins can read all roles" policy lets the session client read every row.
	const { data, error: dbError } = await locals.supabase
		.from('user_roles')
		.select('user_id, email, full_name, role, created_at')
		.order('created_at', { ascending: true });

	if (dbError) {
		console.error('[admin/users] list error:', dbError.message);
		throw error(500, 'Kullanıcılar yüklenemedi');
	}
	return json(data ?? []);
};
