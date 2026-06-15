import { dev } from '$app/environment';
import { createSupabaseServerClient } from '$lib/server/supabase';
import {
	apiFeatureFor,
	capabilityResourceForSlug,
	resolveFeatures,
	type FeatureSlug
} from '$lib/features';
import { type CapabilityLevel, effectiveCapLevel } from '$lib/capabilities';
import { isValidCronAuth } from '$lib/server/cron-auth';
import { redirect, json, type Handle, type HandleServerError } from '@sveltejs/kit';
import { sequence } from '@sveltejs/kit/hooks';

const PUBLIC_ROUTES = [
	'/login',
	'/auth/callback',
	'/.well-known/workflow',
	'/api/cron',
	// Vercel platform asset'leri — Speed Insights + Analytics script.js
	'/_vercel',
	// Slack interactivity callbacks — auth cookie'siz gelir; signing secret
	// verify endpoint içinde yapılır (request authenticity).
	'/api/slack/interactivity'
];

const supabaseHandle: Handle = async ({ event, resolve }) => {
	event.locals.supabase = createSupabaseServerClient(event.cookies);

	event.locals.safeGetSession = async () => {
		const {
			data: { session }
		} = await event.locals.supabase.auth.getSession();

		if (!session) return { session: null, user: null };

		// Revalidate the user server-side for security
		const {
			data: { user },
			error
		} = await event.locals.supabase.auth.getUser();

		if (error) return { session: null, user: null };

		return { session, user };
	};

	return resolve(event, {
		filterSerializedResponseHeaders(name) {
			return name === 'content-range' || name === 'x-supabase-api-version';
		}
	});
};

const authGuardHandle: Handle = async ({ event, resolve }) => {
	// Defense-in-depth: /api/cron/* is in PUBLIC_ROUTES so individual cron
	// handlers can self-authenticate with Bearer $CRON_SECRET. Enforce the
	// Bearer at the hook level too so the path cannot be hit without it.
	if (event.url.pathname.startsWith('/api/cron/')) {
		if (!isValidCronAuth(event.request.headers.get('authorization'))) {
			return json({ error: 'Unauthorized' }, { status: 401 });
		}
	}

	const { session, user } = await event.locals.safeGetSession();
	event.locals.session = session;
	event.locals.user = user;

	const isPublicRoute = PUBLIC_ROUTES.some(
		(route) => event.url.pathname === route || event.url.pathname.startsWith(route + '/')
	);

	if (!session && !isPublicRoute) {
		redirect(303, '/login');
	}

	if (session && event.url.pathname === '/login') {
		redirect(303, '/');
	}

	return resolve(event);
};

/**
 * Load the effective feature set + capability map for the current user once
 * per request. Stored on locals so API guards + +layout.server.ts can read
 * without another DB round-trip.
 *
 * Round-trip pattern:
 *   1. Paralel: user_roles + user_features + user_capability_overrides
 *   2. Role bilindikten sonra: role_capabilities (role-dependent)
 *   3. Merge: role defaults önce, user overrides üstüne
 *
 * Superadmin bypass: role='superadmin' → role_capabilities query atlanır,
 * locals.capabilities boş Map kalır, can() helper bypass eder.
 */
const featureLoadHandle: Handle = async ({ event, resolve }) => {
	if (!event.locals.user) return resolve(event);

	const { supabase, user } = event.locals;

	const [{ data: roleRow }, { data: featureOverrides }, { data: capabilityOverrides }] =
		await Promise.all([
			supabase.from('user_roles').select('role').eq('user_id', user.id).maybeSingle(),
			supabase.from('user_features').select('feature_slug, enabled').eq('user_id', user.id),
			supabase
				.from('user_capability_overrides')
				.select('capability_key, level')
				.eq('user_id', user.id)
		]);

	const role = roleRow?.role ?? 'viewer';
	event.locals.role = role;
	event.locals.features = resolveFeatures(role, featureOverrides);

	const capabilities = new Map<string, CapabilityLevel>();
	if (role !== 'superadmin') {
		const { data: roleCaps } = await supabase
			.from('role_capabilities')
			.select('capability_key, level')
			.eq('role', role);

		roleCaps?.forEach((r) => capabilities.set(r.capability_key, r.level as CapabilityLevel));
		capabilityOverrides?.forEach((o) =>
			capabilities.set(o.capability_key, o.level as CapabilityLevel)
		);
	}
	event.locals.capabilities = capabilities;

	return resolve(event);
};

/**
 * Enforce feature + capability access on every /api/* request.
 *
 * İki katmanlı kontrol (defense-in-depth):
 *   1. Feature flag (user_features opt-out modeli)
 *   2. Capability check (role_capabilities + user_capability_overrides)
 *
 * Pages are already gated by +layout.server.ts guards; this closes the
 * direct-API-call loophole. Admin (/api/admin/*) and cron endpoints are
 * intentionally not in the feature map — they protect themselves.
 */
const apiFeatureGuardHandle: Handle = async ({ event, resolve }) => {
	const needed: FeatureSlug | null = apiFeatureFor(event.url.pathname);
	if (!needed) return resolve(event);

	if (!event.locals.user || !event.locals.features) {
		return json({ error: 'Unauthorized', code: 'UNAUTHORIZED' }, { status: 401 });
	}

	// 1. Feature flag check (opt-out)
	if (!event.locals.features.has(needed)) {
		return json(
			{ error: 'Feature disabled', code: 'FEATURE_DISABLED', feature: needed },
			{ status: 403 }
		);
	}

	// 2. Capability check (role-bazlı, granular)
	if (event.locals.role !== 'superadmin') {
		const capKey = `page:${capabilityResourceForSlug(needed)}`;
		const level = effectiveCapLevel(event.locals.role, event.locals.capabilities, capKey);
		if (level === 'none') {
			return json(
				{
					error: 'Capability denied',
					code: 'CAPABILITY_DENIED',
					capability: capKey,
					role: event.locals.role
				},
				{ status: 403 }
			);
		}
	}

	return resolve(event);
};

// RBAC chain: supabase → authGuard → featureLoad → apiFeatureGuard.
export const handle = sequence(
	supabaseHandle,
	authGuardHandle,
	featureLoadHandle,
	apiFeatureGuardHandle
);

// `message` is the string SvelteKit derives from `error(status, message)`
// calls — always safe to show. Falling back to `error.message` in prod would
// leak internals (Supabase, Node errors), so in prod we return a generic string.
//
// Server-side error monitoring: fire-and-forget log to error_logs table
// (logServerError swallows its own errors so handleError never throws).
export const handleError: HandleServerError = ({ error, event, message }) => {
	const safeMessage =
		message ?? (dev && error instanceof Error ? error.message : 'Beklenmedik hata');
	const errorId = crypto.randomUUID();

	void import('$lib/server/error-log').then(({ logServerError }) => {
		const user = event?.locals?.user;
		if (!event || !user) return;
		logServerError({
			error,
			errorId,
			safeMessage,
			user: {
				id: user.id,
				email: user.email ?? null,
				name:
					(user.user_metadata?.full_name as string | undefined) ??
					(user.email ? user.email.split('@')[0] : null)
			},
			supabase: event.locals.supabase,
			url: event.url.pathname + event.url.search,
			routeId: event.route?.id ?? null,
			userAgent: event.request.headers.get('user-agent') ?? null,
			source: 'server'
		});
	});

	return {
		message: safeMessage,
		errorId
	};
};
