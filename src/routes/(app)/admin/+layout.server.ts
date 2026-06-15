import type { LayoutServerLoad } from './$types';
import { requireRole } from '$lib/rbac';

// Whole /admin section is superadmin/admin only.
export const load: LayoutServerLoad = async ({ locals }) => {
	requireRole(locals, ['superadmin', 'admin']);
	return { role: locals.role ?? null };
};
