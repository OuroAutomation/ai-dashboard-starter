<script module lang="ts">
	// Promise-based confirm dialog. Call `askConfirm(options)` from anywhere
	// and await the boolean; the modal mounts lazily on first call. Replaces
	// window.confirm() so the prompt looks like the rest of the app instead
	// of "localhost:5173 says" with OS buttons.
	//
	// One modal is shared across the page — multiple concurrent calls queue
	// behind the current one (each resolves in FIFO order).

	export type ConfirmOptions = {
		title?: string;
		body: string;
		confirmLabel?: string;
		cancelLabel?: string;
		danger?: boolean; // red confirm button for destructive actions
	};

	type Pending = ConfirmOptions & { resolve: (ok: boolean) => void };

	// Svelte 5: plain module-scoped state works for a UI singleton.
	let queue = $state<Pending[]>([]);
	const current = $derived(queue[0] ?? null);

	export function askConfirm(opts: ConfirmOptions): Promise<boolean> {
		return new Promise<boolean>((resolve) => {
			queue = [...queue, { ...opts, resolve }];
		});
	}

	function answer(ok: boolean): void {
		const head = queue[0];
		if (!head) return;
		head.resolve(ok);
		queue = queue.slice(1);
	}
</script>

<script lang="ts">
	import { X, AlertTriangle } from 'lucide-svelte';

	function onKey(e: KeyboardEvent) {
		if (!current) return;
		if (e.key === 'Escape') answer(false);
		else if (e.key === 'Enter') answer(true);
	}
</script>

<svelte:window onkeydown={onKey} />

{#if current}
	<!-- Konteyner — yüksek z, mevcut popover'ların (ürün/dil seçici) üstünde durur.
		 Backdrop artık AYRI bir kardeş katman: dialog onun DESCENDANT'ı değil, böylece
		 'aria-hidden ataya odaklı buton' a11y uyarısı çözülür (inert/odak çakışması yok). -->
	<div class="fixed inset-0 z-[100] flex items-center justify-center p-6">
		<!-- Backdrop overlay — tıklama = iptal. aria-hidden güvenli: odaklanabilir çocuğu YOK. -->
		<div
			class="absolute inset-0"
			style="background: rgba(10, 10, 26, 0.55); backdrop-filter: blur(4px);"
			onclick={() => answer(false)}
			aria-hidden="true"
		></div>
		<div
			class="relative w-full max-w-sm rounded-2xl shadow-2xl"
			style="background: light-dark(#ffffff, #14142b); border: 1px solid var(--border-subtle); color: var(--text-base-content);"
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
		>
			<!-- Header -->
			<div class="flex items-start gap-3 px-5 pt-5 pb-3">
				<div
					class="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl"
					style="background: {current.danger
						? 'var(--accent-red-bg)'
						: 'var(--accent-pink-bg)'}; color: {current.danger
						? 'var(--accent-red-text)'
						: 'var(--accent-pink-text)'};"
				>
					<AlertTriangle size={16} />
				</div>
				<div class="min-w-0 flex-1">
					<p class="text-sm font-bold" style="color: var(--text-base-content);">
						{current.title ?? 'Emin misin?'}
					</p>
				</div>
				<button
					type="button"
					onclick={() => answer(false)}
					class="flex h-7 w-7 items-center justify-center rounded-lg transition-colors hover:bg-base-content/10"
					style="color: var(--text-muted);"
					aria-label="Close"
				>
					<X size={14} />
				</button>
			</div>

			<!-- Body — preserve whitespace so callers can include A → B lines -->
			<div
				class="px-5 pb-4 text-xs leading-relaxed whitespace-pre-line"
				style="color: var(--text-muted);"
			>
				{current.body}
			</div>

			<!-- Actions -->
			<div
				class="flex items-center justify-end gap-2 border-t px-5 py-3"
				style="border-color: var(--border-subtle);"
			>
				<button
					type="button"
					onclick={() => answer(false)}
					class="rounded-lg px-3 py-1.5 text-xs font-bold transition-colors hover:bg-base-content/10"
					style="color: var(--text-muted); border: 1px solid var(--border-subtle);"
				>
					{current.cancelLabel ?? 'İptal'}
				</button>
				<!-- svelte-ignore a11y_autofocus -->
				<button
					type="button"
					onclick={() => answer(true)}
					autofocus
					class="rounded-lg px-3 py-1.5 text-xs font-bold transition-colors"
					style="background: {current.danger
						? 'var(--accent-red-text)'
						: 'var(--accent-pink-solid)'}; color: white;"
				>
					{current.confirmLabel ?? 'Onayla'}
				</button>
			</div>
		</div>
	</div>
{/if}
