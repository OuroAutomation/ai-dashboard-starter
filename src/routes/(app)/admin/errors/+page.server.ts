import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ locals, url }) => {
	// Parent admin layout already gated to superadmin/admin; RLS "error_logs
	// admin all" also enforces it at the DB level.
	const showResolved = url.searchParams.get('resolved') === '1';

	let query = locals.supabase
		.from('error_logs')
		.select(
			'id, fingerprint, occurrence_count, affected_users, severity, error_name, message, source, url, route_id, environment, first_seen_at, last_seen_at, resolved, ignored, gh_issue_url, ai_analysis'
		)
		.order('last_seen_at', { ascending: false })
		.limit(100);

	if (!showResolved) query = query.eq('resolved', false).eq('ignored', false);

	const { data } = await query;
	return { errors: data ?? [], showResolved };
};
