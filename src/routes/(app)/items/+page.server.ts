import type { PageServerLoad } from './$types';
import { requireFeature } from '$lib/features';

export const load: PageServerLoad = async ({ locals }) => {
	// Page-level gate (the API is gated separately in hooks.server.ts).
	requireFeature(locals.features, 'items');

	const { data } = await locals.supabase
		.from('items')
		.select('id, title, description, status, created_at, updated_at')
		.order('created_at', { ascending: false })
		.limit(200);

	return { items: data ?? [] };
};
