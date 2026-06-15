// Feature catalog — the source of truth for what a user can access.
//
// A feature is roughly "one top-level page/module". If it's in this list,
// it shows up in the admin toggle UI and the sidebar.
//
// Default is ON for everyone: a user with no rows in user_features sees
// every feature. Admin disables by writing enabled=false for that user.
// Users with role='admin'/'superadmin' bypass the check entirely.

import { error } from '@sveltejs/kit';

export type FeatureSlug = 'dashboard' | 'items' | 'agents';

export type FeatureGroup = 'core' | 'system';

export interface Feature {
	slug: FeatureSlug;
	label: string;
	description: string;
	href: string;
	group: FeatureGroup;
	icon: string; // lucide-svelte icon name
	hidden?: boolean;
}

export const GROUPS: Record<FeatureGroup, { label: string; order: number }> = {
	core: { label: 'Genel', order: 1 },
	system: { label: 'Sistem', order: 2 }
};

export const FEATURES: readonly Feature[] = [
	{
		slug: 'dashboard',
		label: 'Dashboard',
		description: 'Ana özet sayfa',
		href: '/',
		group: 'core',
		icon: 'LayoutDashboard'
	},
	{
		slug: 'items',
		label: 'Items',
		description: 'Örnek uçtan-uca CRUD feature (kopyalanacak referans)',
		href: '/items',
		group: 'core',
		icon: 'List'
	},
	{
		slug: 'agents',
		label: 'Agents',
		description: 'AI agent yönetimi, skill ve connector',
		href: '/agents',
		group: 'system',
		icon: 'Bot'
	}
] as const;

const FEATURE_SLUGS = new Set(FEATURES.map((f) => f.slug));

export function isValidFeatureSlug(value: string): value is FeatureSlug {
	return FEATURE_SLUGS.has(value as FeatureSlug);
}

/**
 * API path → feature slug mapping. hooks.server.ts uses this to gate
 * every API request before it hits the +server.ts handler.
 *
 * Rules:
 *   - '/api/admin/*' is intentionally absent — admin endpoints protect
 *     themselves via role check, not via feature flag
 *   - '/api/cron/*' is a public route, CRON_SECRET-gated in each handler
 *
 * Matching is prefix-based, first match wins. Order matters for overlapping
 * prefixes — list the more specific ones first.
 */
export const API_FEATURE_PREFIXES: ReadonlyArray<readonly [string, FeatureSlug]> = [
	['/api/items', 'items'],
	['/api/agents', 'agents']
] as const;

/**
 * Returns the feature slug required for an API path, or null if the
 * path is either ungated (admin/cron/auth) or unknown (404 handles it).
 */
export function apiFeatureFor(pathname: string): FeatureSlug | null {
	if (!pathname.startsWith('/api/')) return null;
	for (const [prefix, feature] of API_FEATURE_PREFIXES) {
		if (pathname === prefix || pathname.startsWith(prefix + '/')) return feature;
		if (prefix.endsWith('-') && pathname.startsWith(prefix)) return feature;
	}
	return null;
}

/**
 * Resolve the effective feature set for a user.
 *
 * Rules:
 *   - admin/superadmin role → every feature is on, no DB read needed
 *   - otherwise → every feature in FEATURES is on by default,
 *     minus any slugs with an explicit enabled=false override.
 */
export function resolveFeatures(
	role: string | null,
	overrides: Array<{ feature_slug: string; enabled: boolean }> | null
): Set<FeatureSlug> {
	const all = new Set<FeatureSlug>(FEATURES.map((f) => f.slug));
	if (role === 'admin' || role === 'superadmin') return all;

	for (const row of overrides ?? []) {
		if (!isValidFeatureSlug(row.feature_slug)) continue;
		if (row.enabled === false) {
			all.delete(row.feature_slug);
		}
	}
	return all;
}

// feature.slug ≠ capability resource olabilir (örn slug='production' fakat
// capability key 'nav:creative-production'). Starter'da hepsi eşit ama alias
// noktası ileride lazım olur diye korunuyor.
const CAP_RESOURCE_BY_SLUG: Partial<Record<FeatureSlug, string>> = {};

export function capabilityResourceForSlug(slug: FeatureSlug): string {
	return CAP_RESOURCE_BY_SLUG[slug] ?? slug;
}

/**
 * Throw a 403 if the user doesn't have the given feature.
 * Use at the top of +page.server.ts and +server.ts load functions.
 */
export function requireFeature(
	features: Set<FeatureSlug> | string[] | undefined | null,
	needed: FeatureSlug
): void {
	const ok =
		features instanceof Set
			? features.has(needed)
			: Array.isArray(features)
				? features.includes(needed)
				: false;
	if (!ok) throw error(403, 'Bu özelliğe erişim yetkiniz yok.');
}
