import { createServerClient } from '@supabase/ssr';
// Dynamic (not static) public env so a fresh clone type-checks + builds even
// before `.env` exists. Values are resolved at runtime.
import { env as publicEnv } from '$env/dynamic/public';
// Service role key comes from dynamic private env so Vercel can keep it
// marked "sensitive" (only materialised at runtime, never inlined into build).
import { env } from '$env/dynamic/private';
import type { Cookies } from '@sveltejs/kit';
import { createClient } from '@supabase/supabase-js';
import { dev } from '$app/environment';

const SUPABASE_URL = publicEnv.PUBLIC_SUPABASE_URL ?? '';
const SUPABASE_ANON_KEY = publicEnv.PUBLIC_SUPABASE_ANON_KEY ?? '';

export function createSupabaseServerClient(cookies: Cookies) {
	return createServerClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
		cookies: {
			getAll: () => cookies.getAll(),
			setAll: (cookiesToSet) => {
				try {
					cookiesToSet.forEach(({ name, value, options }) => {
						cookies.set(name, value, {
							...options,
							path: '/',
							httpOnly: true,
							secure: !dev,
							sameSite: 'lax'
						});
					});
				} catch {
					// Ignore "Cannot set cookies after response" — happens when
					// Supabase auth refreshes tokens after streaming/long responses.
				}
			}
		}
	});
}

export function createSupabaseAdminClient() {
	return createClient(SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY ?? '', {
		auth: { autoRefreshToken: false, persistSession: false }
	});
}
