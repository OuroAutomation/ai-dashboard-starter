<script lang="ts">
	import { List, Bot } from 'lucide-svelte';
	import type { PageData } from './$types';

	let { data }: { data: PageData } = $props();

	const displayName = $derived(
		data.user?.email
			?.split('@')[0]
			.split('.')
			.map((p) => p.charAt(0).toUpperCase() + p.slice(1))
			.join(' ') ?? 'there'
	);

	const cards = $derived([
		{
			label: 'Items',
			count: data.counts.items,
			href: '/items',
			icon: List,
			accent: 'var(--accent-pink-text)',
			bg: 'var(--accent-pink-bg)'
		},
		{
			label: 'Agents',
			count: data.counts.agents,
			href: '/agents',
			icon: Bot,
			accent: 'var(--accent-cyan-text)',
			bg: 'var(--accent-cyan-bg)'
		}
	]);
</script>

<svelte:head>
	<title>Dashboard — ai-dashboard-starter</title>
</svelte:head>

<!-- Welcome card -->
<div
	class="glass-panel relative mb-6 overflow-hidden rounded-3xl p-8"
	style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
>
	<div
		class="pointer-events-none absolute -top-20 -right-20 h-56 w-56 rounded-full bg-[#e08dff]/10 blur-3xl"
	></div>
	<div class="relative z-10">
		<p class="text-[11px] font-bold tracking-widest uppercase" style="color: var(--text-label);">
			Hoş geldin
		</p>
		<h1 class="mt-1 text-3xl font-black" style="color: var(--text-primary);">
			{displayName}
		</h1>
		<p class="mt-2 max-w-prose text-sm" style="color: var(--text-muted);">
			Bu, ai-dashboard-starter'ın boş kontrol panelidir. Aşağıdaki kartlar uygulamadaki referans
			feature'lara hızlı erişim sağlar.
		</p>
	</div>
</div>

<!-- Count cards -->
<div class="grid grid-cols-1 gap-4 sm:grid-cols-2">
	{#each cards as card (card.label)}
		{@const Icon = card.icon}
		<a
			href={card.href}
			class="glass-panel group relative overflow-hidden rounded-3xl p-6 transition-all hover:-translate-y-0.5"
			style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
		>
			<div class="flex items-center justify-between">
				<div>
					<p
						class="text-[11px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
					>
						{card.label}
					</p>
					<p class="mt-2 text-4xl font-black" style="color: var(--text-primary);">
						{card.count ?? '—'}
					</p>
				</div>
				<div
					class="flex h-12 w-12 items-center justify-center rounded-2xl"
					style="background: {card.bg}; color: {card.accent};"
				>
					<Icon size={22} />
				</div>
			</div>
		</a>
	{/each}
</div>
