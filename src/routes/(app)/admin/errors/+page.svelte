<script lang="ts">
	import type { PageData } from './$types';
	import { toast } from '$lib/utils/toast';
	import { askConfirm } from '$lib/components/ui/ConfirmModal.svelte';

	type ErrRow = {
		id: string;
		occurrence_count: number;
		affected_users: number;
		severity: string;
		error_name: string | null;
		message: string;
		source: string;
		url: string | null;
		route_id: string | null;
		environment: string;
		last_seen_at: string;
		resolved: boolean;
		ignored: boolean;
		gh_issue_url: string | null;
		ai_analysis: { text?: string } | null;
	};

	let { data }: { data: PageData } = $props();
	let errors = $state<ErrRow[]>(data.errors as ErrRow[]);
	let busy = $state<string | null>(null);

	const sevColor: Record<string, string> = {
		fatal: '#ff4d4d',
		error: '#ff6b6b',
		warning: '#ffce6d',
		info: '#6dddff'
	};

	async function patch(row: ErrRow, body: Record<string, unknown>, okMsg: string) {
		busy = row.id;
		try {
			const res = await fetch(`/api/errors/${row.id}`, {
				method: 'PATCH',
				headers: { 'content-type': 'application/json' },
				body: JSON.stringify(body)
			});
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Hata');
			errors = errors.map((e) => (e.id === row.id ? { ...e, ...body } : e));
			toast.success(okMsg);
		} catch (err) {
			toast.fromError(err, 'İşlem başarısız');
		} finally {
			busy = null;
		}
	}

	async function analyze(row: ErrRow) {
		busy = row.id;
		try {
			const res = await fetch(`/api/errors/${row.id}/analyze`, { method: 'POST' });
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'AI analiz yok');
			const out = await res.json();
			const text = out?.ai_analysis?.text ?? out?.text ?? 'Analiz tamamlandı';
			errors = errors.map((e) => (e.id === row.id ? { ...e, ai_analysis: { text } } : e));
			toast.success('AI analizi hazır');
		} catch (err) {
			toast.fromError(err, 'AI analiz başarısız (OPENROUTER_API_KEY?)');
		} finally {
			busy = null;
		}
	}

	async function openIssue(row: ErrRow) {
		const ok = await askConfirm({
			title: 'GitHub issue',
			body: 'Bu hata için GitHub issue açılsın mı?'
		});
		if (!ok) return;
		busy = row.id;
		try {
			const res = await fetch(`/api/errors/${row.id}/github-issue`, { method: 'POST' });
			if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error ?? 'Hata');
			const out = await res.json();
			const url = out?.gh_issue_url ?? out?.url ?? null;
			errors = errors.map((e) => (e.id === row.id ? { ...e, gh_issue_url: url } : e));
			toast.success('Issue açıldı');
		} catch (err) {
			toast.fromError(err, 'Issue açılamadı (GITHUB_TOKEN/REPO?)');
		} finally {
			busy = null;
		}
	}

	function fmt(iso: string): string {
		return new Date(iso).toLocaleString('tr-TR', { dateStyle: 'short', timeStyle: 'short' });
	}
</script>

<div class="mx-auto w-full max-w-5xl space-y-6 p-6">
	<header class="flex items-center justify-between">
		<div>
			<h1 class="text-2xl font-bold" style="color: var(--text-primary);">Hatalar</h1>
			<p class="text-sm" style="color: var(--text-muted);">
				Internal error monitoring — fingerprint dedupe.
			</p>
		</div>
		<div class="flex items-center gap-3 text-sm">
			<a
				href={data.showResolved ? '/admin/errors' : '/admin/errors?resolved=1'}
				style="color: var(--text-muted);"
			>
				{data.showResolved ? 'Sadece açık' : 'Çözülenleri göster'}
			</a>
			<a href="/admin" style="color: var(--text-muted);">← Admin</a>
		</div>
	</header>

	<div class="space-y-3">
		{#each errors as row (row.id)}
			<div
				class="glass-panel rounded-2xl p-4"
				style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
			>
				<div class="flex items-start justify-between gap-4">
					<div class="min-w-0 flex-1">
						<div class="flex items-center gap-2">
							<span
								class="rounded px-2 py-0.5 text-[10px] font-bold uppercase"
								style="background: {sevColor[row.severity] ?? '#888'}22; color: {sevColor[
									row.severity
								] ?? '#888'};">{row.severity}</span
							>
							<span class="text-xs" style="color: var(--text-muted);"
								>{row.source} · {row.environment} · ×{row.occurrence_count}</span
							>
						</div>
						<div class="mt-1 truncate font-medium" style="color: var(--text-primary);">
							{row.error_name ? `${row.error_name}: ` : ''}{row.message}
						</div>
						<div class="text-xs" style="color: var(--text-muted);">
							{row.route_id ?? row.url ?? '—'} · {fmt(row.last_seen_at)}
						</div>
						{#if row.ai_analysis?.text}
							<div
								class="mt-2 rounded-xl p-3 text-xs leading-relaxed"
								style="background: rgba(109,221,255,0.06); color: var(--text-muted); white-space: pre-wrap;"
							>
								{row.ai_analysis.text}
							</div>
						{/if}
					</div>
					<div class="flex shrink-0 flex-col items-end gap-1.5 text-xs">
						{#if !row.resolved}
							<button
								disabled={busy === row.id}
								onclick={() => patch(row, { resolved: true }, 'Çözüldü')}
								class="rounded-lg px-2.5 py-1 font-medium hover:bg-white/[0.06] disabled:opacity-40"
								style="color: #6dddff;">Çözüldü</button
							>
						{/if}
						{#if !row.ignored}
							<button
								disabled={busy === row.id}
								onclick={() => patch(row, { ignored: true }, 'Susturuldu')}
								class="rounded-lg px-2.5 py-1 font-medium hover:bg-white/[0.06] disabled:opacity-40"
								style="color: var(--text-muted);">Sustur</button
							>
						{/if}
						<button
							disabled={busy === row.id}
							onclick={() => analyze(row)}
							class="rounded-lg px-2.5 py-1 font-medium hover:bg-white/[0.06] disabled:opacity-40"
							style="color: var(--text-muted);">AI analiz</button
						>
						{#if row.gh_issue_url}
							<a
								href={row.gh_issue_url}
								target="_blank"
								rel="noreferrer"
								class="rounded-lg px-2.5 py-1 font-medium"
								style="color: #e08dff;">Issue ↗</a
							>
						{:else}
							<button
								disabled={busy === row.id}
								onclick={() => openIssue(row)}
								class="rounded-lg px-2.5 py-1 font-medium hover:bg-white/[0.06] disabled:opacity-40"
								style="color: var(--text-muted);">GitHub issue</button
							>
						{/if}
					</div>
				</div>
			</div>
		{:else}
			<div
				class="glass-panel rounded-2xl py-16 text-center text-sm"
				style="background: var(--surface-card); border: 1px solid var(--border-subtle); color: var(--text-label);"
			>
				{data.showResolved ? 'Kayıt yok.' : 'Açık hata yok 🎉'}
			</div>
		{/each}
	</div>
</div>
