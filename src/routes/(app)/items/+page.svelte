<script lang="ts">
	// ── ÖRNEK uçtan-uca feature ───────────────────────────────────────────────
	// Bu sayfa starter'ın referans pattern'i: liste + create + edit + delete,
	// capability-gated butonlar, toast feedback, askConfirm/askPrompt.
	// Kendi modülünü yazarken bunu kopyala. RBAC akışı: CLAUDE.md → "Yeni feature".

	import type { PageData } from './$types';
	import { toast } from '$lib/utils/toast';
	import { askConfirm } from '$lib/components/ui/ConfirmModal.svelte';
	import { askPrompt } from '$lib/components/ui/PromptModal.svelte';
	import { effectiveCapLevel, meetsLevel } from '$lib/capabilities';

	type Item = {
		id: string;
		title: string;
		description: string | null;
		status: 'active' | 'archived';
		created_at: string;
		updated_at: string;
	};

	let { data }: { data: PageData } = $props();

	let items = $state<Item[]>(data.items as Item[]);
	let newTitle = $state('');
	let newDescription = $state('');
	let creating = $state(false);

	// Capability-gated UI. Server zaten enforce ediyor; bu sadece UX (buton gizle).
	const role = data.role ?? null;
	const caps = data.capabilities ?? {};
	const canCreate = $derived(
		meetsLevel(effectiveCapLevel(role, caps, 'action:items:create'), 'full')
	);
	const canEdit = $derived(meetsLevel(effectiveCapLevel(role, caps, 'action:items:edit'), 'full'));
	const canDelete = $derived(
		meetsLevel(effectiveCapLevel(role, caps, 'action:items:delete'), 'full')
	);

	async function createItem(e: SubmitEvent) {
		e.preventDefault();
		const title = newTitle.trim();
		if (!title) {
			toast.warning('Başlık zorunlu');
			return;
		}
		creating = true;
		try {
			const res = await fetch('/api/items', {
				method: 'POST',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify({ title, description: newDescription.trim() || undefined })
			});
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Hata');
			const created: Item = await res.json();
			items = [created, ...items];
			newTitle = '';
			newDescription = '';
			toast.success('Item oluşturuldu');
		} catch (err) {
			toast.fromError(err, 'Item oluşturulamadı');
		} finally {
			creating = false;
		}
	}

	async function renameItem(item: Item) {
		const next = await askPrompt({
			title: 'Başlığı düzenle',
			placeholder: 'Yeni başlık',
			defaultValue: item.title
		});
		if (next == null || next.trim() === '' || next.trim() === item.title) return;
		await patch(item.id, { title: next.trim() }, 'Başlık güncellendi');
	}

	async function toggleStatus(item: Item) {
		const status = item.status === 'active' ? 'archived' : 'active';
		await patch(item.id, { status }, status === 'archived' ? 'Arşivlendi' : 'Aktifleştirildi');
	}

	async function patch(id: string, body: Record<string, unknown>, okMsg: string) {
		try {
			const res = await fetch(`/api/items/${id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Hata');
			const updated: Item = await res.json();
			items = items.map((it) => (it.id === id ? updated : it));
			toast.success(okMsg);
		} catch (err) {
			toast.fromError(err, 'Güncellenemedi');
		}
	}

	async function removeItem(item: Item) {
		const ok = await askConfirm({
			title: 'Item sil',
			body: `"${item.title}" kalıcı olarak silinecek. Emin misin?`,
			confirmLabel: 'Sil',
			danger: true
		});
		if (!ok) return;
		try {
			const res = await fetch(`/api/items/${item.id}`, { method: 'DELETE' });
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Hata');
			items = items.filter((it) => it.id !== item.id);
			toast.success('Item silindi');
		} catch (err) {
			toast.fromError(err, 'Silinemedi');
		}
	}

	function fmtDate(iso: string): string {
		return new Date(iso).toLocaleDateString('tr-TR', {
			day: '2-digit',
			month: 'short',
			year: 'numeric'
		});
	}
</script>

<div class="mx-auto w-full max-w-4xl space-y-8 p-6">
	<header class="space-y-1">
		<h1 class="text-2xl font-bold" style="color: var(--text-primary);">Items</h1>
		<p class="text-sm" style="color: var(--text-muted);">
			Örnek uçtan-uca feature — kendi modüllerin için referans pattern.
		</p>
	</header>

	{#if canCreate}
		<form
			onsubmit={createItem}
			class="glass-panel space-y-3 rounded-3xl p-5"
			style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
		>
			<div class="flex flex-col gap-3 sm:flex-row">
				<input
					bind:value={newTitle}
					placeholder="Başlık"
					class="flex-1 rounded-xl px-4 py-2.5 text-sm outline-none"
					style="background: var(--surface-input, rgba(255,255,255,0.04)); border: 1px solid var(--border-subtle); color: var(--text-primary);"
				/>
				<input
					bind:value={newDescription}
					placeholder="Açıklama (opsiyonel)"
					class="flex-1 rounded-xl px-4 py-2.5 text-sm outline-none"
					style="background: var(--surface-input, rgba(255,255,255,0.04)); border: 1px solid var(--border-subtle); color: var(--text-primary);"
				/>
				<button
					type="submit"
					disabled={creating}
					class="rounded-xl px-5 py-2.5 text-sm font-semibold transition-opacity disabled:opacity-50"
					style="background: var(--accent-pink-solid, #e08dff); color: #1a1024;"
				>
					{creating ? 'Ekleniyor…' : 'Ekle'}
				</button>
			</div>
		</form>
	{/if}

	<div
		class="glass-panel overflow-hidden rounded-3xl"
		style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
	>
		<table class="w-full text-sm">
			<thead>
				<tr style="border-bottom: 1px solid var(--border-subtle);">
					<th
						class="px-4 py-3 text-left text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);">Başlık</th
					>
					<th
						class="px-4 py-3 text-left text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);">Durum</th
					>
					<th
						class="px-4 py-3 text-left text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);">Oluşturuldu</th
					>
					<th
						class="px-4 py-3 text-right text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);">İşlem</th
					>
				</tr>
			</thead>
			<tbody>
				{#each items as item (item.id)}
					<tr
						class="transition-colors hover:bg-white/[0.03]"
						style="border-bottom: 1px solid var(--border-subtle);"
					>
						<td class="px-4 py-3" style="color: var(--text-primary);">
							<div class="font-medium">{item.title}</div>
							{#if item.description}
								<div class="text-xs" style="color: var(--text-muted);">{item.description}</div>
							{/if}
						</td>
						<td class="px-4 py-3">
							<span
								class="rounded-full px-2.5 py-0.5 text-[11px] font-semibold"
								style={item.status === 'active'
									? 'background: rgba(109,221,255,0.12); color: #6dddff;'
									: 'background: rgba(255,255,255,0.06); color: var(--text-muted);'}
							>
								{item.status === 'active' ? 'Aktif' : 'Arşiv'}
							</span>
						</td>
						<td class="px-4 py-3" style="color: var(--text-muted);">{fmtDate(item.created_at)}</td>
						<td class="px-4 py-3">
							<div class="flex justify-end gap-2">
								{#if canEdit}
									<button
										onclick={() => renameItem(item)}
										class="rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-white/[0.06]"
										style="color: var(--text-muted);">Düzenle</button
									>
									<button
										onclick={() => toggleStatus(item)}
										class="rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-white/[0.06]"
										style="color: var(--text-muted);"
									>
										{item.status === 'active' ? 'Arşivle' : 'Aktifleştir'}
									</button>
								{/if}
								{#if canDelete}
									<button
										onclick={() => removeItem(item)}
										class="rounded-lg px-2.5 py-1 text-xs font-medium hover:bg-red-500/10"
										style="color: #ff6b6b;">Sil</button
									>
								{/if}
							</div>
						</td>
					</tr>
				{:else}
					<tr>
						<td
							colspan="4"
							class="py-16 text-center text-xs font-medium"
							style="color: var(--text-label);"
						>
							Henüz item yok{canCreate ? ' — yukarıdan ekle.' : '.'}
						</td>
					</tr>
				{/each}
			</tbody>
		</table>
	</div>
</div>
