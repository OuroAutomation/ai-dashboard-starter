import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, locals: { supabase } }) => {
	const code = url.searchParams.get('code');

	if (code && /^[A-Za-z0-9_-]{10,512}$/.test(code)) {
		const { error } = await supabase.auth.exchangeCodeForSession(code);
		if (!error) {
			redirect(303, '/');
		}
	}

	redirect(303, '/login?error=auth_callback_failed');
};
