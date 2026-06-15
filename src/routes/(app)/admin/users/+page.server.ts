import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals }) => {
	// Parent (admin/+layout.server.ts) already gated to superadmin/admin.
	const { data } = await locals.supabase
		.from('user_roles')
		.select('user_id, email, full_name, role, created_at')
		.order('created_at', { ascending: true });

	return { users: data ?? [], actorRole: locals.role ?? null };
};
