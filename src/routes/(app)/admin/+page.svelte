<script lang="ts">
	const cards = [
		{
			href: '/admin/users',
			title: 'Kullanıcılar',
			desc: 'Rol atama + feature toggle',
			icon: 'Users'
		},
		{
			href: '/admin/errors',
			title: 'Hatalar',
			desc: 'Error monitoring — triage, AI analiz, GitHub issue',
			icon: 'Bug'
		}
	];
</script>

<div class="mx-auto w-full max-w-4xl space-y-6 p-6">
	<header class="space-y-1">
		<h1 class="text-2xl font-bold" style="color: var(--text-primary);">Admin</h1>
		<p class="text-sm" style="color: var(--text-muted);">
			Sistem yönetimi — sadece admin & superadmin.
		</p>
	</header>

	<div class="grid gap-4 sm:grid-cols-2">
		{#each cards as c (c.href)}
			<a
				href={c.href}
				class="glass-panel block rounded-3xl p-6 transition-transform hover:-translate-y-0.5"
				style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
			>
				<div class="text-lg font-semibold" style="color: var(--text-primary);">{c.title}</div>
				<div class="mt-1 text-sm" style="color: var(--text-muted);">{c.desc}</div>
			</a>
		{/each}
	</div>
</div>
