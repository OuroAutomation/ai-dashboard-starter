<script lang="ts">
	import type { PageData } from './$types';
	import { toast } from '$lib/utils/toast';
	import { ROLES } from '$lib/rbac';

	type UserRow = {
		user_id: string;
		email: string;
		full_name: string | null;
		role: string;
		created_at: string;
	};

	let { data }: { data: PageData } = $props();
	let users = $state<UserRow[]>(data.users as UserRow[]);
	const actorRole = data.actorRole ?? null;

	// admin sadece member/viewer atayabilir; superadmin hepsini.
	const assignable = $derived(
		actorRole === 'superadmin' ? ROLES : ROLES.filter((r) => r === 'member' || r === 'viewer')
	);

	async function changeRole(u: UserRow, role: string) {
		if (role === u.role) return;
		try {
			const res = await fetch(`/api/admin/users/${u.user_id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ role })
			});
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Hata');
			users = users.map((x) => (x.user_id === u.user_id ? { ...x, role } : x));
			toast.success(`${u.email} → ${role}`);
		} catch (err) {
			toast.fromError(err, 'Rol değiştirilemedi');
		}
	}
</script>

<div class="mx-auto w-full max-w-4xl space-y-6 p-6">
	<header class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-bold" style="color: var(--text-primary);">Kullanıcılar</h1>
			<p class="text-sm" style="color: var(--text-muted);">
				Rol atama. Superadmin sadece manuel DB ile.
			</p>
		</div>
		<a href="/admin" class="text-sm" style="color: var(--text-muted);">← Admin</a>
	</header>

	<div
		class="glass-panel overflow-hidden rounded-3xl"
		style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
	>
		<table class="w-full text-sm">
			<thead>
				<tr style="border-bottom: 1px solid var(--border-subtle);">
					<th
						class="px-4 py-3 text-left text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);">Kullanıcı</th
					>
					<th
						class="px-4 py-3 text-left text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);">Rol</th
					>
				</tr>
			</thead>
			<tbody>
				{#each users as u (u.user_id)}
					<tr style="border-bottom: 1px solid var(--border-subtle);">
						<td class="px-4 py-3">
							<div class="font-medium" style="color: var(--text-primary);">
								{u.full_name ?? u.email}
							</div>
							<div class="text-xs" style="color: var(--text-muted);">{u.email}</div>
						</td>
						<td class="px-4 py-3">
							<select
								value={u.role}
								onchange={(e) => changeRole(u, e.currentTarget.value)}
								disabled={u.role === 'superadmin' && actorRole !== 'superadmin'}
								class="rounded-lg px-3 py-1.5 text-sm outline-none disabled:opacity-50"
								style="background: var(--surface-input, rgba(255,255,255,0.04)); border: 1px solid var(--border-subtle); color: var(--text-primary);"
							>
								{#each assignable as r (r)}
									<option value={r}>{r}</option>
								{/each}
								{#if !assignable.some((r) => r === u.role)}
									<option value={u.role} disabled>{u.role}</option>
								{/if}
							</select>
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
