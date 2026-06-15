import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { requireRole, isNewRole, type Role } from '$lib/rbac';
import { isValidFeatureSlug } from '$lib/features';

/**
 * PATCH /api/admin/users/[id]
 *   { role }                       → change a user's role
 *   { feature_slug, enabled }      → toggle a per-user feature override
 *
 * Guard: superadmin or admin. Only superadmin may grant superadmin/admin
 * (admin can manage member/viewer only).
 */
export const PATCH: RequestHandler = async ({ locals, params, request }) => {
	requireRole(locals, ['superadmin', 'admin']);
	const actorRole = locals.role as Role;

	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') throw error(400, 'Geçersiz gövde');

	// ── role change ──
	if ('role' in body) {
		const role = String(body.role);
		if (!isNewRole(role)) throw error(400, 'Geçersiz rol');
		// Only superadmin can mint privileged roles.
		if ((role === 'superadmin' || role === 'admin') && actorRole !== 'superadmin') {
			throw error(403, 'Bu rolü atamak için superadmin gerekir');
		}
		const { error: dbError } = await locals.supabase
			.from('user_roles')
			.update({ role })
			.eq('user_id', params.id);
		if (dbError) {
			console.error('[admin/users] role update error:', dbError.message);
			throw error(500, 'Rol güncellenemedi');
		}
		return json({ ok: true, role });
	}

	// ── feature toggle ──
	if ('feature_slug' in body) {
		const slug = String(body.feature_slug);
		if (!isValidFeatureSlug(slug)) throw error(400, 'Geçersiz feature');
		const enabled = body.enabled !== false;
		const { error: dbError } = await locals.supabase
			.from('user_features')
			.upsert(
				{ user_id: params.id, feature_slug: slug, enabled, granted_by: locals.user?.id ?? null },
				{ onConflict: 'user_id,feature_slug' }
			);
		if (dbError) {
			console.error('[admin/users] feature toggle error:', dbError.message);
			throw error(500, 'Feature güncellenemedi');
		}
		return json({ ok: true, feature_slug: slug, enabled });
	}

	throw error(400, 'role veya feature_slug bekleniyor');
};
