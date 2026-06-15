<script lang="ts">
	import { enhance } from '$app/forms';
	import { page, navigating } from '$app/state';
	import type { User } from '@supabase/supabase-js';
	import {
		FEATURES,
		GROUPS,
		capabilityResourceForSlug,
		type FeatureSlug,
		type FeatureGroup
	} from '$lib/features';
	import {
		LEVEL_RANK,
		meetsLevel,
		effectiveCapLevel,
		type CapabilityLevel
	} from '$lib/capabilities';
	import { isAdminLevel } from '$lib/rbac';
	import {
		LayoutDashboard,
		List,
		Bot,
		Settings,
		ShieldCheck,
		LogOut,
		Loader2,
		X,
		ChevronLeft,
		ChevronRight
	} from 'lucide-svelte';

	let {
		user,
		role,
		features = [],
		capabilities = {},
		mobileOpen = false,
		onClose = () => {},
		collapsed = false,
		onToggleCollapse = () => {}
	}: {
		user: User | null;
		role: string | null;
		features?: FeatureSlug[];
		// Per-feature nav görünürlüğü için: capabilities['nav:<slug>'] !== 'none'.
		capabilities?: Record<string, CapabilityLevel>;
		mobileOpen?: boolean;
		onClose?: () => void;
		// Desktop-only sidebar collapse (mobile sidebar is full-screen drawer).
		collapsed?: boolean;
		onToggleCollapse?: () => void;
	} = $props();

	// Capability check — feature için sidebar nav linki görünmeli mi?
	// Superadmin bypass (capability map'i boş olabilir).
	function canSeeNav(slug: FeatureSlug | string): boolean {
		if (role === 'superadmin') return true;
		const resource = (FEATURES as readonly { slug: string }[]).some((f) => f.slug === slug)
			? capabilityResourceForSlug(slug as FeatureSlug)
			: slug;
		const level = effectiveCapLevel(role, capabilities, `nav:${resource}`);
		return meetsLevel(level, 'view');
	}

	// Group visibility — eğer hiç görünür item yoksa group header'ı da gizle.
	function canSeeGroup(group: FeatureGroup): boolean {
		if (role === 'superadmin') return true;
		const level = (capabilities[`nav:group:${group}`] ?? 'view') as CapabilityLevel;
		return LEVEL_RANK[level] >= LEVEL_RANK.view;
	}

	// Lucide icon lookup — feature catalog stores the name, resolve to component.
	type IconComponent = typeof LayoutDashboard;
	const ICONS: Record<string, IconComponent> = {
		LayoutDashboard,
		List,
		Bot,
		Settings,
		ShieldCheck
	};

	const featureSet = $derived(new Set(features));

	type NavSection = {
		group: FeatureGroup;
		label: string;
		order: number;
		items: (typeof FEATURES)[number][];
	};

	const sections: NavSection[] = $derived.by(() => {
		const byGroup: Partial<Record<FeatureGroup, NavSection>> = {};
		for (const feat of FEATURES) {
			if (!featureSet.has(feat.slug)) continue;
			if (feat.hidden) continue;
			if (!canSeeNav(feat.slug)) continue;
			if (!canSeeGroup(feat.group)) continue;
			if (!byGroup[feat.group]) {
				byGroup[feat.group] = {
					group: feat.group,
					label: GROUPS[feat.group].label,
					order: GROUPS[feat.group].order,
					items: []
				};
			}
			byGroup[feat.group]!.items.push(feat);
		}
		return Object.values(byGroup).sort((a, b) => a.order - b.order);
	});

	const displayName = $derived(
		user?.email
			?.split('@')[0]
			.split('.')
			.map((p) => p.charAt(0).toUpperCase() + p.slice(1))
			.join(' ') ?? 'Kullanıcı'
	);

	const initials = $derived(
		displayName
			.split(' ')
			.map((p: string) => p[0]?.toUpperCase())
			.join('')
			.slice(0, 2) ?? '?'
	);

	// Role badge palette — 4-tier starter roles.
	const roleColor: Record<string, string> = {
		superadmin: 'text-[#6dddff] bg-[#6dddff]/10 border border-[#6dddff]/20',
		admin: 'text-[#e08dff] bg-[#e08dff]/10 border border-[#e08dff]/20',
		member: 'text-[#6BBFC9] bg-[#6BBFC9]/10 border border-[#6BBFC9]/20',
		viewer: 'text-base-content/60 bg-base-content/8 border border-base-content/10'
	};

	let showPopup = $state(false);

	function togglePopup() {
		showPopup = !showPopup;
	}

	function handleKeydown(event: KeyboardEvent) {
		if (event.key === 'Escape' && showPopup) {
			showPopup = false;
		}
	}

	function isLinkActive(href: string): boolean {
		if (href === '/') return page.url.pathname === '/';
		return page.url.pathname.startsWith(href);
	}

	const navigatingTo = $derived(navigating.to?.url.pathname ?? null);

	function isLinkLoading(href: string): boolean {
		if (!navigatingTo) return false;
		if (href === '/') return navigatingTo === '/';
		return navigatingTo.startsWith(href);
	}

	const showAdmin = $derived(isAdminLevel(role));
	const adminActive = $derived(page.url.pathname.startsWith('/admin'));
	const adminLoading = $derived(isLinkLoading('/admin') && !adminActive);
</script>

<svelte:window onkeydown={handleKeydown} />

<!-- Mobile backdrop overlay -->
{#if mobileOpen}
	<div
		class="fixed inset-0 z-40 md:hidden"
		style="background: rgba(0,0,0,0.5); backdrop-filter: blur(4px);"
		role="button"
		tabindex="0"
		aria-label="Close sidebar"
		onclick={onClose}
		onkeydown={(e) => e.key === 'Enter' && onClose()}
	></div>
{/if}

<aside
	class="sidebar glass-panel fixed inset-y-0 left-0 z-50 flex h-screen flex-shrink-0 flex-col transition-[width] duration-300 md:relative"
	class:sidebar--open={mobileOpen}
	class:sidebar--collapsed={collapsed}
	style="background: var(--surface-sidebar); width: {collapsed ? '4rem' : '16rem'};"
>
	<!-- Logo -->
	<div
		class="flex items-center gap-3 border-b py-5 {collapsed ? 'justify-center px-2' : 'px-5'}"
		style="border-color: var(--border-subtle);"
	>
		<div
			class="logo-icon flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-xl text-sm font-black text-[#1a0033]"
			style="background: linear-gradient(135deg, #e08dff, #8596ff);"
		>
			OS
		</div>
		{#if !collapsed}
			<span
				class="logo-text font-['Inter'] text-base font-extrabold tracking-tight whitespace-nowrap"
			>
				Dashboard <span class="logo-system">Starter</span>
			</span>
		{/if}
		<!-- Close button — mobile only -->
		<button
			type="button"
			aria-label="Close sidebar"
			onclick={onClose}
			class="ml-auto flex h-7 w-7 flex-shrink-0 items-center justify-center rounded-lg text-base-content/50 transition-colors hover:bg-base-content/10 hover:text-base-content md:hidden"
		>
			<X size={15} />
		</button>
	</div>

	<!-- Desktop collapse toggle -->
	<button
		type="button"
		aria-label={collapsed ? "Sidebar'ı aç" : "Sidebar'ı daralt"}
		aria-pressed={collapsed}
		onclick={onToggleCollapse}
		class="sidebar-collapse-toggle hidden md:flex"
		title={collapsed ? 'Genişlet' : 'Daralt'}
	>
		{#if collapsed}
			<ChevronRight size={12} />
		{:else}
			<ChevronLeft size={12} />
		{/if}
	</button>

	<!-- Navigation -->
	<nav class="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 py-4">
		{#each sections as section, sIdx (section.group)}
			{#if sIdx > 0}
				<div class="my-2"></div>
			{/if}
			<p
				class="nav-section-label mb-1 px-3 text-[10px] font-bold tracking-widest uppercase"
				style="color: var(--text-label);"
			>
				{section.label}
			</p>
			{#each section.items as feat (feat.slug)}
				{@const Icon = ICONS[feat.icon]}
				{@const active = isLinkActive(feat.href)}
				{@const loading = isLinkLoading(feat.href) && !active}
				<a
					href={feat.href}
					class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-300
						{active ? 'translate-x-0.5' : 'hover:translate-x-1 hover:bg-base-content/8'}"
					style={active
						? `background: var(--active-nav-bg); color: var(--active-nav-color);`
						: `color: var(--inactive-nav-color);`}
				>
					{#if loading}
						<span class="nav-icon nav-icon--spinning" style="color: var(--inactive-nav-color);">
							<Loader2 size={17} />
						</span>
					{:else if Icon}
						<span class="nav-icon">
							<Icon
								size={17}
								style="color: {active
									? 'var(--active-nav-color)'
									: 'var(--inactive-nav-color)'}; opacity: {active ? 1 : 0.7};"
							/>
						</span>
					{/if}
					<span class="nav-label">{feat.label}</span>
					{#if active}
						<span
							class="nav-active-dot ml-auto h-1.5 w-1.5 rounded-full"
							style="background: var(--active-nav-color); opacity: 0.7;"
						></span>
					{/if}
				</a>
			{/each}
		{/each}

		<!-- Admin block — yalnızca admin/superadmin görür. -->
		{#if showAdmin}
			<div class="my-3 border-t" style="border-color: var(--border-subtle);"></div>
			<p
				class="nav-section-label mb-2 px-3 text-[10px] font-bold tracking-widest uppercase"
				style="color: var(--text-label);"
			>
				Yönetim
			</p>
			<a
				href="/admin"
				class="flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition-all duration-300
					{adminActive ? 'translate-x-0.5' : 'hover:translate-x-1 hover:bg-base-content/8'}"
				style={adminActive
					? `background: var(--active-nav-bg); color: var(--active-nav-color);`
					: `color: var(--inactive-nav-color);`}
			>
				{#if adminLoading}
					<span class="nav-icon nav-icon--spinning" style="color: var(--inactive-nav-color);">
						<Loader2 size={17} />
					</span>
				{:else}
					<span class="nav-icon">
						<ShieldCheck
							size={17}
							style="color: {adminActive
								? 'var(--active-nav-color)'
								: 'var(--inactive-nav-color)'}; opacity: {adminActive ? 1 : 0.7};"
						/>
					</span>
				{/if}
				<span class="nav-label">Admin</span>
			</a>
		{/if}
	</nav>

	<!-- User Bubble -->
	<div class="border-t p-3" style="border-color: var(--border-subtle);">
		<div class="group relative">
			<!-- Logout popup -->
			<div
				class="glass-panel absolute right-0 bottom-full left-0 mb-2 rounded-2xl p-2 shadow-2xl shadow-black/30 {showPopup
					? 'block'
					: 'hidden group-hover:block'}"
				style="background: var(--surface-popup);"
				role="menu"
			>
				<p class="truncate px-2 py-1.5 text-xs" style="color: var(--text-muted);">{user?.email}</p>
				<div class="my-1 border-t" style="border-color: var(--border-subtle);"></div>
				<form
					method="POST"
					action="/auth/logout"
					use:enhance={() => {
						return async ({ result }) => {
							if (result.type === 'redirect') {
								window.location.href = result.location;
							}
						};
					}}
				>
					<button
						type="submit"
						role="menuitem"
						class="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-sm text-[#ff6e84] transition-colors hover:bg-[#ff6e84]/10 active:scale-95"
					>
						<LogOut size={14} />
						Çıkış Yap
					</button>
				</form>
			</div>

			<!-- Bubble -->
			<button
				type="button"
				aria-label="User menu"
				aria-haspopup="true"
				aria-expanded={showPopup}
				onclick={togglePopup}
				class="glass-panel flex w-full cursor-pointer items-center rounded-2xl transition-all hover:brightness-110 active:scale-[0.98] {collapsed
					? 'justify-center px-1 py-2'
					: 'gap-3 px-3 py-3'}"
				style="background: var(--surface-card);"
			>
				<!-- Gradient avatar -->
				<div
					class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-[#e08dff] to-[#8596ff] text-xs font-black text-[#4f006c] shadow-lg shadow-[#e08dff]/20"
				>
					{initials}
				</div>

				<!-- Name + role -->
				<div class="nav-user-info min-w-0 flex-1 text-left">
					<p class="truncate text-sm leading-tight font-semibold text-base-content">
						{displayName}
					</p>
					{#if role}
						<span
							class="mt-0.5 inline-block rounded-full px-2 py-0.5 text-[10px] font-bold tracking-widest capitalize uppercase
								{roleColor[role] ?? 'border border-base-content/10 bg-base-content/5 text-base-content/50'}"
						>
							{role}
						</span>
					{/if}
				</div>

				{#if !collapsed}
					<Settings
						size={13}
						class="flex-shrink-0 text-base-content/30 transition-colors group-hover:text-base-content/60"
					/>
				{/if}
			</button>
		</div>
	</div>
</aside>

<style>
	/* Icon slot — fixed box so swapping to the spinner never shifts the label. */
	.nav-icon {
		display: inline-flex;
		align-items: center;
		justify-content: center;
		width: 17px;
		height: 17px;
		flex-shrink: 0;
	}
	.nav-icon--spinning {
		animation: nav-icon-rotate 0.75s linear infinite;
	}
	@keyframes nav-icon-rotate {
		to {
			transform: rotate(360deg);
		}
	}

	/* Mobile: hidden by default, shown when open */
	.sidebar {
		transform: translateX(-100%);
	}
	.sidebar--open {
		transform: translateX(0);
	}
	@media (min-width: 768px) {
		.sidebar {
			transform: translateX(0);
			position: relative;
		}
	}

	.logo-text {
		color: var(--bc, oklch(0.95 0 0));
	}
	:global([data-theme='midnight-exec-light']) .logo-text {
		color: #1a1a2e;
	}
	.logo-system {
		background: linear-gradient(135deg, #6366f1, #8b5cf6);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
	}
	:global([data-theme='midnight-exec-light']) .logo-system {
		background: linear-gradient(135deg, #3730a3, #6d28d9);
		-webkit-background-clip: text;
		-webkit-text-fill-color: transparent;
		background-clip: text;
	}

	/* Collapsed (desktop-only) */
	.sidebar--collapsed .nav-label,
	.sidebar--collapsed .nav-section-label,
	.sidebar--collapsed .nav-user-info,
	.sidebar--collapsed .nav-active-dot {
		display: none;
	}
	.sidebar--collapsed nav a {
		justify-content: center;
		padding-left: 0;
		padding-right: 0;
	}

	/* Sidebar collapse toggle */
	.sidebar-collapse-toggle {
		position: absolute;
		top: 50%;
		right: -10px;
		transform: translateY(-50%);
		z-index: 51;
		width: 20px;
		height: 28px;
		align-items: center;
		justify-content: center;
		border-radius: 0 6px 6px 0;
		border: 1px solid var(--border-subtle);
		border-left: none;
		background: var(--surface-card);
		color: var(--text-muted);
		cursor: pointer;
		transition:
			background 0.15s,
			color 0.15s,
			opacity 0.15s;
		opacity: 0.55;
	}
	.sidebar-collapse-toggle:hover {
		background: var(--accent-pink-bg);
		color: var(--accent-pink-text);
		border-color: var(--accent-pink-border);
		opacity: 1;
	}
	.sidebar-collapse-toggle:focus-visible {
		outline: 2px solid var(--accent-pink-text);
		outline-offset: 2px;
		opacity: 1;
	}
</style>
