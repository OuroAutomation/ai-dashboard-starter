#!/usr/bin/env tsx
/**
 * drift-lint — RBAC route-coverage guard (deterministic, no DB).
 *
 * Every `src/routes/api/**\/+server.ts` endpoint must be EITHER:
 *   1. gated by `apiFeatureFor()` (i.e. matched by an API_FEATURE_PREFIXES
 *      entry in src/lib/features.ts — hooks.server.ts enforces the feature +
 *      capability check), OR
 *   2. listed in the ALLOWLIST below (a route that is intentionally NOT
 *      feature-gated: cron / slack callbacks, admin endpoints that self-gate
 *      via role check, and session-only-by-design endpoints).
 *
 * If a new endpoint is neither, it is **drift**: it shipped without a feature
 * prefix and without an explicit exception. The rbac-features skill calls this
 * out as a "silent security hole" — the endpoint would be session-only with no
 * feature/capability gate, and nobody decided that on purpose.
 *
 * This guard re-derives the gate decision the SAME way hooks.server.ts does:
 * it parses API_FEATURE_PREFIXES and PUBLIC_ROUTES out of the real source
 * files (no DB, no network) and replays the prefix-match logic. When someone
 * adds a prefix to features.ts, this stays green automatically.
 *
 * Run:  npm run drift-lint
 *       (node --experimental-strip-types scripts/drift-lint.ts)
 *
 * Exit 0 = no drift. Exit 1 = drift found (one or more ungated routes).
 */

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '..');
const API_DIR = join(ROOT, 'src', 'routes', 'api');
const FEATURES_FILE = join(ROOT, 'src', 'lib', 'features.ts');
const HOOKS_FILE = join(ROOT, 'src', 'hooks.server.ts');

// ──────────────────────────────────────────────────────────────────────────
// ALLOWLIST — routes intentionally NOT feature-gated.
//
// Each entry is a pathname PREFIX (matched the same way apiFeatureFor matches:
// exact, or `prefix + '/'`, or — if the prefix ends with '-' — plain
// startsWith). Add a route here only with a one-line reason; this list is the
// audit trail for "why isn't this behind a feature flag".
// ──────────────────────────────────────────────────────────────────────────
const ALLOWLIST: ReadonlyArray<readonly [string, string]> = [
	// Admin endpoints — protect themselves via role check (assertAdmin),
	// NOT via feature flag. Documented exception in rbac-features skill.
	['/api/admin', 'admin role check (assertAdmin) instead of feature flag'],

	// Error reporting — must work even when a feature is disabled or the
	// page itself errored, so it is session-only by design.
	['/api/errors', 'error reporting; session-only so it works when a feature is off']
];

// ──────────────────────────────────────────────────────────────────────────
// Parse API_FEATURE_PREFIXES out of src/lib/features.ts (no import → no DB).
// We read the prefixes from the real source so this guard cannot drift away
// from what hooks.server.ts actually enforces.
// ──────────────────────────────────────────────────────────────────────────
function parseFeaturePrefixes(src: string): string[] {
	const block = src.match(/API_FEATURE_PREFIXES[^=]*=\s*\[([\s\S]*?)\]\s*as const;/);
	if (!block) {
		console.error('✗ Could not locate API_FEATURE_PREFIXES in src/lib/features.ts');
		process.exit(1);
	}
	const prefixes: string[] = [];
	// Each tuple looks like:  ['/api/items', 'items'],
	const tupleRe = /\[\s*'([^']+)'\s*,\s*'[^']+'\s*\]/g;
	let m: RegExpExecArray | null;
	while ((m = tupleRe.exec(block[1])) !== null) {
		prefixes.push(m[1]);
	}
	return prefixes;
}

// Parse the string literals out of hooks.server.ts PUBLIC_ROUTES so the guard
// also honours auth-exempt routes (they need no feature gate by definition).
function parsePublicRoutes(src: string): string[] {
	const block = src.match(/const PUBLIC_ROUTES\s*=\s*\[([\s\S]*?)\];/);
	if (!block) return [];
	const routes: string[] = [];
	const strRe = /'([^']+)'/g;
	let m: RegExpExecArray | null;
	while ((m = strRe.exec(block[1])) !== null) {
		if (m[1].startsWith('/')) routes.push(m[1]);
	}
	return routes;
}

// Replays apiFeatureFor()'s matching rule for one prefix vs one pathname.
function prefixMatches(pathname: string, prefix: string): boolean {
	if (pathname === prefix) return true;
	if (pathname.startsWith(prefix + '/')) return true;
	// Trailing '-' prefixes (e.g. '/api/foo-') are namespaces.
	if (prefix.endsWith('-') && pathname.startsWith(prefix)) return true;
	return false;
}

// ──────────────────────────────────────────────────────────────────────────
// Walk src/routes/api for every +server.ts and turn it into a pathname.
//   src/routes/api/items/[id]/+server.ts  →  /api/items/[id]
// Dynamic segments stay bracketed; prefix matching only cares about the
// leading static segments, so '/api/items' still matches '/api/items/[id]'.
// ──────────────────────────────────────────────────────────────────────────
function findServerRoutes(dir: string): string[] {
	const out: string[] = [];
	for (const entry of readdirSync(dir)) {
		const full = join(dir, entry);
		if (statSync(full).isDirectory()) {
			out.push(...findServerRoutes(full));
		} else if (entry === '+server.ts') {
			const rel = relative(API_DIR, dir).split(/[/\\]/).filter(Boolean);
			out.push('/api' + (rel.length ? '/' + rel.join('/') : ''));
		}
	}
	return out;
}

// ──────────────────────────────────────────────────────────────────────────
// Run.
// ──────────────────────────────────────────────────────────────────────────
const featuresSrc = readFileSync(FEATURES_FILE, 'utf8');
const hooksSrc = readFileSync(HOOKS_FILE, 'utf8');

const featurePrefixes = parseFeaturePrefixes(featuresSrc);
const publicRoutes = parsePublicRoutes(hooksSrc);
const routes = findServerRoutes(API_DIR).sort();

if (featurePrefixes.length === 0) {
	console.error('✗ Parsed zero feature prefixes — refusing to run (parser likely broke).');
	process.exit(1);
}

type Verdict = 'feature' | 'public' | 'allow' | 'drift';
const results: Array<{ route: string; verdict: Verdict; via: string }> = [];

for (const route of routes) {
	// 1) feature-gated?
	const fp = featurePrefixes.find((p) => prefixMatches(route, p));
	if (fp) {
		results.push({ route, verdict: 'feature', via: fp });
		continue;
	}
	// 2) public route (auth-exempt)?
	const pub = publicRoutes.find((p) => route === p || route.startsWith(p + '/'));
	if (pub) {
		results.push({ route, verdict: 'public', via: pub });
		continue;
	}
	// 3) explicitly allowlisted?
	const al = ALLOWLIST.find(([p]) => prefixMatches(route, p));
	if (al) {
		results.push({ route, verdict: 'allow', via: al[0] });
		continue;
	}
	// 4) drift.
	results.push({ route, verdict: 'drift', via: '—' });
}

const drift = results.filter((r) => r.verdict === 'drift');
const counts = {
	feature: results.filter((r) => r.verdict === 'feature').length,
	public: results.filter((r) => r.verdict === 'public').length,
	allow: results.filter((r) => r.verdict === 'allow').length,
	drift: drift.length
};

console.log('');
console.log('  RBAC route-coverage drift-lint');
console.log('  ' + '─'.repeat(58));
console.log(
	`  scanned ${routes.length} API routes · ${featurePrefixes.length} feature prefixes · ${publicRoutes.length} public routes`
);
console.log('');

if (drift.length === 0) {
	console.log('  ✓ no drift — every /api route is feature-gated, public, or allowlisted');
} else {
	console.log(`  ✗ DRIFT — ${drift.length} route(s) are neither feature-gated nor allowlisted:`);
	console.log('');
	for (const d of drift) {
		console.log(`      ✗ ${d.route}`);
	}
	console.log('');
	console.log('  Fix: add an API_FEATURE_PREFIXES entry in src/lib/features.ts');
	console.log('       (see rbac-features skill) OR, if the route is intentionally');
	console.log('       not feature-gated, add it to ALLOWLIST in scripts/drift-lint.ts');
	console.log('       with a one-line reason.');
}

console.log('');
console.log('  ' + '─'.repeat(58));
console.log(
	`  feature-gated: ${counts.feature}   public: ${counts.public}   allowlisted: ${counts.allow}   drift: ${counts.drift}`
);
console.log('');

process.exit(drift.length === 0 ? 0 : 1);
