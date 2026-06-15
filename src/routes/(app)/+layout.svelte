<script lang="ts">
	import Sidebar from '$lib/components/Sidebar.svelte';
	import ThemeToggle from '$lib/components/ThemeToggle.svelte';
	import FloatingIssueButton from '$lib/components/FloatingIssueButton.svelte';
	import ConfirmModal from '$lib/components/ui/ConfirmModal.svelte';
	import PromptModal from '$lib/components/ui/PromptModal.svelte';
	import { navigating } from '$app/state';
	import { onMount } from 'svelte';
	import type { LayoutData } from './$types';
	import { Menu } from 'lucide-svelte';

	let { data, children }: { data: LayoutData; children: import('svelte').Snippet } = $props();

	let mobileMenuOpen = $state(false);
	// Sidebar collapse state — persisted to localStorage so the user's choice
	// survives navigation/refresh. Defaults to expanded (false).
	let sidebarCollapsed = $state(false);
	onMount(() => {
		try {
			sidebarCollapsed = localStorage.getItem('sidebar-collapsed') === '1';
		} catch {
			/* SSR / private mode — leave default */
		}
	});
	$effect(() => {
		try {
			localStorage.setItem('sidebar-collapsed', sidebarCollapsed ? '1' : '0');
		} catch {
			/* noop */
		}
	});
	// Becomes true the instant the user triggers a navigation; gives click
	// feedback while the new load resolves.
	const isNavigating = $derived(!!navigating.to);
</script>

<!-- --sidebar-w CSS değişkeni layout root'a yazılıyor; fixed-positioned
	 child'lar (modal backdrop'ları gibi) bu değeri okuyarak sidebar'a
	 yapışmadan content area'da merkezlenebilir. -->
<div
	class="relative flex h-screen overflow-hidden bg-[#03060f]"
	class:sidebar-collapsed={sidebarCollapsed}
>
	<!-- Background atmosphere -->
	<div class="liquid-gradient pointer-events-none fixed inset-0 z-0 opacity-50"></div>

	<Sidebar
		user={data.user}
		role={data.role}
		features={data.features ?? []}
		capabilities={data.capabilities ?? {}}
		mobileOpen={mobileMenuOpen}
		onClose={() => (mobileMenuOpen = false)}
		collapsed={sidebarCollapsed}
		onToggleCollapse={() => (sidebarCollapsed = !sidebarCollapsed)}
	/>
	<main class="relative z-10 flex-1 overflow-y-auto">
		<!-- Top bar -->
		<div class="flex items-center justify-between px-6 pt-4">
			<!-- Hamburger — mobile only -->
			<button
				type="button"
				aria-label="Open sidebar"
				onclick={() => (mobileMenuOpen = true)}
				class="flex h-9 w-9 items-center justify-center rounded-xl text-base-content/60 transition-colors hover:bg-base-content/10 hover:text-base-content md:hidden"
			>
				<Menu size={20} />
			</button>
			<div class="ml-auto">
				<ThemeToggle />
			</div>
		</div>
		<div
			class="page-content mx-auto max-w-7xl px-6 py-4"
			class:page-content--navigating={isNavigating}
		>
			{@render children()}
		</div>
	</main>
</div>

<FloatingIssueButton />

<!-- Global dialog singleton'ları — askConfirm() / askPrompt() helper'ları
	 modul-scoped queue paylaşıyor; tek mount sayfalar arasında stable kalır.
	 Sayfada ayrıca <ConfirmModal /> / <PromptModal /> EKLEME — duplicate render. -->
<ConfirmModal />
<PromptModal />

<style>
	.page-content {
		transition:
			opacity 200ms ease-out,
			filter 200ms ease-out;
	}
	.page-content--navigating {
		opacity: 0.55;
		filter: saturate(0.7);
		pointer-events: none;
	}
	/* Modal/overlay trap fix: nav-state pointer-events:none cascade'i açık
	   modal'ı tıklanamaz yapıyordu. Tüm modaller `fixed inset-0` kullandığından
	   .fixed descendantlara pointer-events'i geri açmak yeterli. */
	.page-content--navigating :global(.fixed) {
		pointer-events: auto;
	}

	/* Sidebar width CSS variable — mobile=0, desktop=16rem (full) / 4rem (collapsed). */
	div.relative.flex {
		--sidebar-w: 0;
	}
	@media (min-width: 768px) {
		div.relative.flex {
			--sidebar-w: 16rem;
		}
		div.relative.flex.sidebar-collapsed {
			--sidebar-w: 4rem;
		}
	}
</style>
