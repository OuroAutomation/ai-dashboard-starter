// RBAC v2 — Capability Registry (starter)
//
// DB'deki `capabilities` tablosunun TypeScript karşılığı. Marketing OS'ta
// ~210 key vardı; bu starter sadece çekirdek + örnek feature'ları taşır.
// Yeni feature eklerken: (1) buraya capability ekle, (2) init migration'daki
// capabilities + role_capabilities seed'ine ekle, (3) src/lib/features.ts.
//
// Format:
//   nav:<feature>                   → sidebar item
//   nav:group:<group>               → sidebar group
//   page:<feature>[:<sub>]          → page access
//   section:<feature>:<section>     → page-içi section
//   component:<feature>:<component> → modal/drawer/button visibility
//   action:<feature>:<verb>         → write action (API endpoint)

export type CapabilityCategory = 'nav' | 'page' | 'section' | 'component' | 'action' | 'data';

export type CapabilityLevel = 'full' | 'view' | 'partial' | 'none';

/** Level hierarchy: none < partial < view < full */
export const LEVEL_RANK: Record<CapabilityLevel, number> = {
	none: 0,
	partial: 1,
	view: 2,
	full: 3
};

export interface CapabilityDef {
	key: string;
	category: CapabilityCategory;
	resource: string;
	sub_resource: string | null;
	action: string | null;
	description: string;
	is_dynamic?: boolean;
}

// ============================================================
// Capability Registry — init migration seed'i ile birebir aynı
// ============================================================

export const CAPABILITIES = [
	// === NAV ===
	{
		key: 'nav:dashboard',
		category: 'nav',
		resource: 'dashboard',
		sub_resource: null,
		action: null,
		description: 'Sidebar: Dashboard'
	},
	{
		key: 'nav:items',
		category: 'nav',
		resource: 'items',
		sub_resource: null,
		action: null,
		description: 'Sidebar: Items (örnek feature)'
	},
	{
		key: 'nav:agents',
		category: 'nav',
		resource: 'agents',
		sub_resource: null,
		action: null,
		description: 'Sidebar: Agents'
	},
	{
		key: 'nav:admin',
		category: 'nav',
		resource: 'admin',
		sub_resource: null,
		action: null,
		description: 'Sidebar: Admin Panel'
	},
	{
		key: 'nav:group:genel',
		category: 'nav',
		resource: 'group',
		sub_resource: 'genel',
		action: null,
		description: 'Sidebar group: Genel'
	},
	{
		key: 'nav:group:sistem',
		category: 'nav',
		resource: 'group',
		sub_resource: 'sistem',
		action: null,
		description: 'Sidebar group: Sistem'
	},

	// === PAGE ===
	{
		key: 'page:dashboard',
		category: 'page',
		resource: 'dashboard',
		sub_resource: null,
		action: null,
		description: 'Sayfa: Dashboard'
	},
	{
		key: 'page:items',
		category: 'page',
		resource: 'items',
		sub_resource: null,
		action: null,
		description: 'Sayfa: Items list'
	},
	{
		key: 'page:items:detail',
		category: 'page',
		resource: 'items',
		sub_resource: 'detail',
		action: null,
		description: 'Sayfa: Item detay'
	},
	{
		key: 'page:agents',
		category: 'page',
		resource: 'agents',
		sub_resource: null,
		action: null,
		description: 'Sayfa: Agent hub'
	},
	{
		key: 'page:agents:detail',
		category: 'page',
		resource: 'agents',
		sub_resource: 'detail',
		action: null,
		description: 'Sayfa: Agent editor'
	},
	{
		key: 'page:admin',
		category: 'page',
		resource: 'admin',
		sub_resource: null,
		action: null,
		description: 'Sayfa: Admin Panel'
	},
	{
		key: 'page:admin:users',
		category: 'page',
		resource: 'admin',
		sub_resource: 'users',
		action: null,
		description: 'Sayfa: User Management'
	},
	{
		key: 'page:admin:errors',
		category: 'page',
		resource: 'admin',
		sub_resource: 'errors',
		action: null,
		description: 'Sayfa: /admin/errors'
	},

	// === SECTION ===
	{
		key: 'section:agents:tab-agents',
		category: 'section',
		resource: 'agents',
		sub_resource: 'tab-agents',
		action: null,
		description: 'Tab: Agents'
	},
	{
		key: 'section:agents:tab-connectors',
		category: 'section',
		resource: 'agents',
		sub_resource: 'tab-connectors',
		action: null,
		description: 'Tab: Connectors'
	},
	{
		key: 'section:agents:tab-skills',
		category: 'section',
		resource: 'agents',
		sub_resource: 'tab-skills',
		action: null,
		description: 'Tab: Skills'
	},
	{
		key: 'section:agents:tab-memory',
		category: 'section',
		resource: 'agents',
		sub_resource: 'tab-memory',
		action: null,
		description: 'Tab: Memory'
	},
	{
		key: 'section:admin:users-tab',
		category: 'section',
		resource: 'admin',
		sub_resource: 'users-tab',
		action: null,
		description: 'Tab: Users'
	},
	{
		key: 'section:admin:feature-toggle-grid',
		category: 'section',
		resource: 'admin',
		sub_resource: 'feature-toggle-grid',
		action: null,
		description: 'Section: Feature toggles'
	},

	// === COMPONENT ===
	{
		key: 'component:items:create-button',
		category: 'component',
		resource: 'items',
		sub_resource: 'create-button',
		action: null,
		description: 'Button: Create item'
	},
	{
		key: 'component:items:edit-button',
		category: 'component',
		resource: 'items',
		sub_resource: 'edit-button',
		action: null,
		description: 'Button: Edit item'
	},
	{
		key: 'component:items:delete-button',
		category: 'component',
		resource: 'items',
		sub_resource: 'delete-button',
		action: null,
		description: 'Button: Delete item'
	},
	{
		key: 'component:agents:create-button',
		category: 'component',
		resource: 'agents',
		sub_resource: 'create-button',
		action: null,
		description: 'Button: New agent'
	},
	{
		key: 'component:agents:test-run-button',
		category: 'component',
		resource: 'agents',
		sub_resource: 'test-run-button',
		action: null,
		description: 'Button: Test run'
	},
	{
		key: 'component:agents:edit-button',
		category: 'component',
		resource: 'agents',
		sub_resource: 'edit-button',
		action: null,
		description: 'Button: Edit agent'
	},
	{
		key: 'component:agents:add-connector-button',
		category: 'component',
		resource: 'agents',
		sub_resource: 'add-connector-button',
		action: null,
		description: 'Button: Add connector'
	},
	{
		key: 'component:admin:role-dropdown',
		category: 'component',
		resource: 'admin',
		sub_resource: 'role-dropdown',
		action: null,
		description: 'Dropdown: Role'
	},
	{
		key: 'component:admin:feature-toggle-grid',
		category: 'component',
		resource: 'admin',
		sub_resource: 'feature-toggle-grid',
		action: null,
		description: 'Grid: Features'
	},

	// === ACTION ===
	{
		key: 'action:items:create',
		category: 'action',
		resource: 'items',
		sub_resource: null,
		action: 'create',
		description: 'POST /api/items'
	},
	{
		key: 'action:items:edit',
		category: 'action',
		resource: 'items',
		sub_resource: null,
		action: 'edit',
		description: 'PATCH /api/items/[id]'
	},
	{
		key: 'action:items:delete',
		category: 'action',
		resource: 'items',
		sub_resource: null,
		action: 'delete',
		description: 'DELETE /api/items/[id]'
	},
	{
		key: 'action:agents:create',
		category: 'action',
		resource: 'agents',
		sub_resource: null,
		action: 'create',
		description: 'POST agent'
	},
	{
		key: 'action:agents:edit',
		category: 'action',
		resource: 'agents',
		sub_resource: null,
		action: 'edit',
		description: 'PUT agent'
	},
	{
		key: 'action:agents:test_run',
		category: 'action',
		resource: 'agents',
		sub_resource: null,
		action: 'test_run',
		description: 'POST agent test run'
	},
	{
		key: 'action:agents:consolidate',
		category: 'action',
		resource: 'agents',
		sub_resource: null,
		action: 'consolidate',
		description: 'POST agent consolidate'
	},
	{
		key: 'action:agent_skills:edit',
		category: 'action',
		resource: 'agent-skills',
		sub_resource: null,
		action: 'edit',
		description: 'PUT skill'
	},
	{
		key: 'action:agent_connectors:edit',
		category: 'action',
		resource: 'agent-connectors',
		sub_resource: null,
		action: 'edit',
		description: 'PUT connector'
	},
	{
		key: 'action:agent_connectors:health_check',
		category: 'action',
		resource: 'agent-connectors',
		sub_resource: null,
		action: 'health_check',
		description: 'POST connector health'
	},
	{
		key: 'action:agent_memories:delete',
		category: 'action',
		resource: 'agent-memories',
		sub_resource: null,
		action: 'delete',
		description: 'DELETE memory'
	},
	{
		key: 'action:issues:create',
		category: 'action',
		resource: 'issues',
		sub_resource: null,
		action: 'create',
		description: 'POST issue (error → GitHub)'
	},
	{
		key: 'action:admin:change_role',
		category: 'action',
		resource: 'admin',
		sub_resource: null,
		action: 'change_role',
		description: 'Rol değiştir'
	},
	{
		key: 'action:admin:manage_features',
		category: 'action',
		resource: 'admin',
		sub_resource: null,
		action: 'manage_features',
		description: 'Feature toggle'
	},
	{
		key: 'action:admin:view_errors',
		category: 'action',
		resource: 'admin',
		sub_resource: null,
		action: 'view_errors',
		description: '/admin/errors view'
	},
	{
		key: 'action:admin:resolve_error',
		category: 'action',
		resource: 'admin',
		sub_resource: null,
		action: 'resolve_error',
		description: 'Error resolve/ignore'
	}
] as const satisfies readonly CapabilityDef[];

// Derived types — TypeScript autocomplete + type safety
export type CapabilityKey = (typeof CAPABILITIES)[number]['key'];

const CAPABILITY_BY_KEY = new Map<string, CapabilityDef>(
	CAPABILITIES.map((c) => [c.key, c as CapabilityDef])
);

// ============================================================
// Lookup helpers
// ============================================================

export function getCapability(key: string): CapabilityDef | undefined {
	return CAPABILITY_BY_KEY.get(key);
}

export function isValidCapabilityKey(key: string): key is CapabilityKey {
	return CAPABILITY_BY_KEY.has(key);
}

export function getCapabilitiesByCategory(category: CapabilityCategory): CapabilityDef[] {
	return CAPABILITIES.filter((c) => c.category === category);
}

export function getCapabilitiesByResource(resource: string): CapabilityDef[] {
	return CAPABILITIES.filter((c) => c.resource === resource);
}

// ============================================================
// Level hierarchy helpers
// ============================================================

/**
 * `actual` seviyesi `min` seviyesini karşılıyor mu?
 * Level rank: none(0) < partial(1) < view(2) < full(3)
 */
export function meetsLevel(actual: CapabilityLevel, min: CapabilityLevel): boolean {
	return LEVEL_RANK[actual] >= LEVEL_RANK[min];
}

/**
 * Bir capability'nin bir ROL için EFEKTİF seviyesi (explicit grant + admin default).
 *
 * - Explicit grant (role_capabilities satırı) varsa onu döndür.
 * - Satır YOKSA: `admin` için default `'full'`, diğer roller için `'none'`.
 *   Sebep: yeni bir feature'a capability seed'lenmediğinde admin 403 almasın.
 *   Explicit `'none'` denial'ları (error-monitoring vb.) korunur.
 *
 * NOT: superadmin çağrı katmanında (can/guard) bypass eder.
 */
export function effectiveCapLevel(
	role: string | null | undefined,
	capabilities: Map<string, CapabilityLevel> | Record<string, CapabilityLevel> | undefined,
	key: string
): CapabilityLevel {
	// Hem server (Map) hem client (page.data.capabilities Record) için çalışır.
	const explicit = capabilities instanceof Map ? capabilities.get(key) : capabilities?.[key];
	if (explicit) return explicit;
	return role === 'admin' ? 'full' : 'none';
}

// Server-side helpers (can, requireCapability, etc.) live in `./rbac.ts`.
