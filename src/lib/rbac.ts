// RBAC v2 — Runtime Helpers (starter)
//
// `can()` + `requireCapability()` + Role types.
// Pure logic — DB load is done by `hooks.server.ts` and the resulting
// `locals.capabilities` map is read here.
//
// Usage (server):
//   import { requireCapability } from '$lib/rbac';
//   export const POST: RequestHandler = async ({ locals }) => {
//     requireCapability(locals, 'action:items:create', 'full');
//     // ... handler logic
//   };
//
// Usage (page-level can() check):
//   import { can } from '$lib/rbac';
//   if (can(locals, 'nav:items', 'view')) { ... }

import { error } from '@sveltejs/kit';
import {
	LEVEL_RANK,
	meetsLevel,
	effectiveCapLevel,
	type CapabilityKey,
	type CapabilityLevel
} from './capabilities.ts';

// ============================================================
// Role taxonomy
// ============================================================

/**
 * 4-tier role hierarchy (starter). Genişletmek için: bu union'a ekle,
 * ROLE_TIER + ROLES + init migration role_capabilities seed'ini güncelle.
 *
 *   superadmin → her şeye full, herkesi yönetir (DB bypass)
 *   admin      → geniş erişim, kullanıcı yönetimi; error-monitoring hariç
 *   member     → çekirdek feature'larda full, admin yok
 *   viewer     → read-only
 */
export type Role = 'superadmin' | 'admin' | 'member' | 'viewer';

/** Tier rank — düşük numara = yüksek otorite. */
const ROLE_TIER: Record<Role, number> = {
	superadmin: 1,
	admin: 2,
	member: 3,
	viewer: 4
};

export const ROLES = ['superadmin', 'admin', 'member', 'viewer'] as const;

/** Davet flow'unun default rolü. */
export const DEFAULT_INVITE_ROLE = 'member' as const;

/** Hangi roller davet edilebilir? superadmin sadece manuel DB UPDATE ile atanır. */
export const INVITABLE_ROLES = ['admin', 'member', 'viewer'] as const;

const ROLE_SET = new Set<Role>(ROLES);

export function isNewRole(role: string): role is Role {
	return ROLE_SET.has(role as Role);
}

/**
 * Admin VEYA Superadmin — eski `is_admin()` semantik'i.
 * RLS policy'lerindeki is_admin() Postgres function ile uyumlu.
 */
export function isAdminLevel(role: string | null | undefined): boolean {
	return role === 'admin' || role === 'superadmin';
}

/** Bir rol başka bir rolü "manage" edebilir mi? Daha düşük tier numarası = daha yüksek otorite. */
export function canManageRole(actor: Role, target: Role): boolean {
	return ROLE_TIER[actor] < ROLE_TIER[target];
}

// ============================================================
// User context — what hooks.server.ts puts on locals
// ============================================================

export interface UserContext {
	role: Role;
	capabilities: Map<string, CapabilityLevel>;
}

// ============================================================
// can() — main capability check
// ============================================================

/**
 * User'ın bir capability key'i `min` seviyesinde karşılayıp karşılamadığını döner.
 *
 * Kurallar:
 *   1. Superadmin → her zaman true (bypass)
 *   2. capabilities map'inde key yok → admin için 'full', diğerleri 'none'
 *   3. Level hierarchy: none(0) < partial(1) < view(2) < full(3)
 */
export function can(
	ctx: Pick<UserContext, 'role' | 'capabilities'>,
	key: CapabilityKey | string,
	min: CapabilityLevel = 'view'
): boolean {
	if (ctx.role === 'superadmin') return true;
	const actual = effectiveCapLevel(ctx.role, ctx.capabilities, key);
	return meetsLevel(actual, min);
}

/**
 * `locals`'tan direkt çağrılan helper — `+server.ts` / `+page.server.ts`
 * içinde en sık kullanılan form.
 */
export function canFromLocals(
	locals: { role?: string | null; capabilities?: Map<string, CapabilityLevel> | undefined },
	key: CapabilityKey | string,
	min: CapabilityLevel = 'view'
): boolean {
	if (locals.role === 'superadmin') return true;
	const actual = effectiveCapLevel(locals.role, locals.capabilities, key);
	return meetsLevel(actual, min);
}

// ============================================================
// Server guards (throw 403)
// ============================================================

/**
 * `+server.ts` veya `+page.server.ts` içinde çağrılır.
 * Karşılanmazsa 403 ile request'i keser.
 */
export function requireCapability(
	locals: { role?: string | null; capabilities?: Map<string, CapabilityLevel> | undefined },
	key: CapabilityKey | string,
	min: CapabilityLevel = 'view'
): void {
	if (canFromLocals(locals, key, min)) return;
	const actual = effectiveCapLevel(locals.role, locals.capabilities, key);
	throw error(403, `Forbidden: capability '${key}' requires '${min}' (have '${actual}')`);
}

/** Specific role gate. Bypass-free. */
export function requireRole(locals: { role?: string | null }, expected: Role | Role[]): void {
	const allowed = Array.isArray(expected) ? expected : [expected];
	if (!locals.role || !allowed.includes(locals.role as Role)) {
		throw error(
			403,
			`Forbidden: role '${locals.role ?? 'unknown'}' not in [${allowed.join(', ')}]`
		);
	}
}

/** Re-export for ergonomic imports. */
export { type CapabilityKey, type CapabilityLevel, meetsLevel, LEVEL_RANK };
