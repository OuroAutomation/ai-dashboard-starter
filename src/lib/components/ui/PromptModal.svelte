<script module lang="ts">
	// Promise-based text/number input dialog. `askPrompt(opts)` çağırırsın,
	// kullanıcı yazıp Onayla'ya basınca string döner, iptal ederse null.
	// window.prompt() yerine — projeyle aynı stil, validation message,
	// minLength desteği, danger renkleri. ConfirmModal ile aynı module
	// singleton pattern.

	export type PromptOptions = {
		title?: string;
		body?: string;
		placeholder?: string;
		defaultValue?: string;
		confirmLabel?: string;
		cancelLabel?: string;
		danger?: boolean;
		/** Inline validation — kullanıcı yazarken hata mesajı update edilir. */
		minLength?: number;
		minLengthError?: string;
		/** Sayısal input (type=number) — döndürdüğü string yine. */
		numeric?: boolean;
		min?: number;
		max?: number;
		step?: number;
		/** Multi-line textarea (3 satır default). */
		multiline?: boolean;
	};

	type Pending = PromptOptions & { resolve: (value: string | null) => void };

	let queue = $state<Pending[]>([]);
	const current = $derived(queue[0] ?? null);
	let value = $state('');

	export function askPrompt(opts: PromptOptions): Promise<string | null> {
		return new Promise<string | null>((resolve) => {
			queue = [...queue, { ...opts, resolve }];
			value = opts.defaultValue ?? '';
		});
	}

	function answer(ok: boolean): void {
		const head = queue[0];
		if (!head) return;
		if (ok) {
			const trimmed = value.trim();
			if (head.minLength != null && trimmed.length < head.minLength) {
				// Inline validation — kullanıcıyı modal içinde tut, error message
				// göster (validationError reactive olarak render edilir).
				return;
			}
			head.resolve(trimmed);
		} else {
			head.resolve(null);
		}
		value = '';
		queue = queue.slice(1);
		// Bir sonraki kuyruktaki çağrının default value'sunu hazırla.
		const next = queue[0];
		if (next) value = next.defaultValue ?? '';
	}
</script>

<script lang="ts">
	import { X, AlertTriangle } from 'lucide-svelte';

	const validationError = $derived.by(() => {
		if (!current?.minLength) return null;
		if (value.trim().length === 0) return null; // henüz yazmadıysa errror gösterme
		if (value.trim().length >= current.minLength) return null;
		return current.minLengthError ?? `En az ${current.minLength} karakter olmalı`;
	});

	function onKey(e: KeyboardEvent) {
		if (!current) return;
		if (e.key === 'Escape') answer(false);
		// Enter onaylar ama multiline değilse; multiline'da Cmd/Ctrl+Enter onaylar
		else if (e.key === 'Enter' && !current.multiline) {
			e.preventDefault();
			answer(true);
		} else if (e.key === 'Enter' && current.multiline && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			answer(true);
		}
	}
</script>

<svelte:window onkeydown={onKey} />

{#if current}
	<div
		class="fixed inset-0 z-[100] flex items-center justify-center p-6"
		style="background: rgba(10, 10, 26, 0.55); backdrop-filter: blur(4px);"
		onclick={() => answer(false)}
		aria-hidden="true"
	>
		<div
			class="relative w-full max-w-md rounded-2xl shadow-2xl"
			style="background: light-dark(#ffffff, #14142b); border: 1px solid var(--border-subtle); color: var(--text-base-content);"
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			onclick={(e) => e.stopPropagation()}
			onkeydown={(e) => e.stopPropagation()}
		>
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
						{current.title ?? 'Bilgi gerekli'}
					</p>
					{#if current.body}
						<p class="mt-1 text-xs leading-relaxed" style="color: var(--text-muted);">
							{current.body}
						</p>
					{/if}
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

			<div class="px-5 pb-3">
				{#if current.multiline}
					<!-- svelte-ignore a11y_autofocus -->
					<textarea
						autofocus
						bind:value
						placeholder={current.placeholder ?? ''}
						rows="3"
						class="w-full resize-none rounded-lg px-3 py-2 text-sm transition-colors outline-none"
						style="background: var(--surface-input); border: 1px solid {validationError
							? 'rgba(239,68,68,0.5)'
							: 'var(--border-subtle)'}; color: var(--text-base-content);"
					></textarea>
				{:else}
					<!-- svelte-ignore a11y_autofocus -->
					<input
						autofocus
						bind:value
						type={current.numeric ? 'number' : 'text'}
						placeholder={current.placeholder ?? ''}
						min={current.min}
						max={current.max}
						step={current.step}
						class="w-full rounded-lg px-3 py-2 text-sm transition-colors outline-none"
						style="background: var(--surface-input); border: 1px solid {validationError
							? 'rgba(239,68,68,0.5)'
							: 'var(--border-subtle)'}; color: var(--text-base-content);"
					/>
				{/if}
				{#if validationError}
					<p class="mt-1.5 text-[11px]" style="color: var(--accent-red-text);">
						{validationError}
					</p>
				{/if}
			</div>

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
				<button
					type="button"
					onclick={() => answer(true)}
					disabled={!!validationError}
					class="rounded-lg px-3 py-1.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50"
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
