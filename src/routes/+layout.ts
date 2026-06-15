import { createBrowserClient } from '@supabase/ssr';
import { env as publicEnv } from '$env/dynamic/public';
import type { LayoutLoad } from './$types';

export const load: LayoutLoad = async ({ data, depends, fetch }) => {
	depends('supabase:auth');

	const supabase = createBrowserClient(
		publicEnv.PUBLIC_SUPABASE_URL ?? '',
		publicEnv.PUBLIC_SUPABASE_ANON_KEY ?? '',
		{ global: { fetch } }
	);

	return {
		session: data.session,
		supabase,
		user: data.user,
		role: data.role,
		features: data.features,
		capabilities: data.capabilities
	};
};
