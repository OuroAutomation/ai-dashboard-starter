<script lang="ts">
	import { Pencil, Check, X, Loader2, ChevronDown } from 'lucide-svelte';
	import { invalidateAll } from '$app/navigation';
	import { applyAction, deserialize } from '$app/forms';
	import type { ActionResult } from '@sveltejs/kit';

	type Option = { value: string; label: string };
	type FieldType = 'text' | 'number' | 'select' | 'textarea';

	type Props = {
		/** Display value (server-side current). When null/empty, shows placeholder. */
		value: string | number | null | undefined;
		/** Action endpoint (form action). Default: `?/updateField`. */
		action?: string;
		/** Hidden field name in the POST. */
		field: string;
		/** Input type. */
		type?: FieldType;
		/** Options for `select`. */
		options?: Option[];
		/** Placeholder when empty. */
		placeholder?: string;
		/** Display formatter (e.g. money). Falls back to String(value). */
		format?: (v: string | number | null | undefined) => string;
		/** Auto-open edit mode on mount (used by `?focus=` query). */
		autoOpen?: boolean;
		/** Compact (no padding) — for inline header use. */
		compact?: boolean;
		/** Optional extra class for the display element. */
		displayClass?: string;
		/** Custom rendered display (slot). */
		children?: import('svelte').Snippet;
	};

	let {
		value,
		action = '?/updateField',
		field,
		type = 'text',
		options = [],
		placeholder = '—',
		format,
		autoOpen = false,
		compact = false,
		displayClass = '',
		children
	}: Props = $props();

	let editing = $state(autoOpen);
	// Draft is intentionally `string | number` — Svelte 5 `<input type="number">`
	// bind:value coerces the bound state to a number on input events, even if
	// initialized as string. Coercing it back to string here would cause Svelte
	// to re-coerce on the next render → infinite loop. So we accept both and
	// normalize on read (`draftStr`).
	let draft = $state<string | number>(value == null ? '' : String(value));
	let saving = $state(false);
	let errorMsg = $state<string | null>(null);
	let inputEl: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement | null = null;
	let editWrapperEl: HTMLSpanElement | null = null;

	// Helper: read draft as a normalized string so `.trim()` and equality
	// comparisons work whether the bind handed us a string or a number.
	const draftStr = $derived(typeof draft === 'number' ? String(draft) : draft);

	// Original value as string — `isDirty` compares against this so that
	// the save/cancel buttons only appear after the user actually changed
	// something. Eski davranış: edit moduna girer girmez butonlar görünürdü;
	// yeni davranış: input + (Esc to cancel hint), değişiklik yapılınca
	// Save + Cancel butonları belirir.
	const originalString = $derived(value == null ? '' : String(value));
	const isDirty = $derived(draftStr.trim() !== originalString.trim());

	$effect(() => {
		// Server'dan gelen yeni value'yu draft'a yansıt (sadece edit mode kapalıyken)
		if (!editing) {
			draft = value == null ? '' : String(value);
		}
	});

	$effect(() => {
		if (editing && inputEl) {
			inputEl.focus();
			if ('select' in inputEl && typeof inputEl.select === 'function') {
				try {
					inputEl.select();
				} catch {
					/* select may not exist on <select> */
				}
			}
		}
	});

	// Auto-save/cancel when focus leaves the edit wrapper. relatedTarget
	// kontrolü ile save/cancel button click'leri (wrapper içi focus geçişi)
	// yanlışlıkla tetiklemez. Native <select> dropdown açıkken focus
	// dışına çıkmaz, bu yüzden select için ekstra outside-click handler
	// gerekmiyor — browser kendi yönetir.
	function handleFocusOut(e: FocusEvent) {
		if (!editing) return;
		const next = e.relatedTarget as Node | null;
		// Focus hâlâ wrapper içinde (input → save button vs) → bekle
		if (next && editWrapperEl?.contains(next)) return;
		// Saving devam ediyorsa karışma
		if (saving) return;
		if (isDirty) {
			save();
		} else {
			cancel();
		}
	}

	function display(): string {
		if (format) return format(value);
		if (value == null || value === '') return placeholder;
		return String(value);
	}

	async function save() {
		const trimmed = draftStr.trim();
		const current = value == null ? '' : String(value);
		if (trimmed === current.trim()) {
			editing = false;
			return;
		}
		saving = true;
		errorMsg = null;

		const fd = new FormData();
		fd.set('field', field);
		fd.set('value', trimmed);

		try {
			const res = await fetch(action, {
				method: 'POST',
				body: fd,
				headers: { 'x-sveltekit-action': 'true' }
			});
			const result: ActionResult = deserialize(await res.text());
			if (result.type === 'failure') {
				const data = result.data as { error?: string } | undefined;
				errorMsg = data?.error ?? `Hata (${result.status})`;
				saving = false;
				return;
			}
			if (result.type === 'error') {
				errorMsg = result.error?.message ?? 'Bilinmeyen hata';
				saving = false;
				return;
			}
			// success / redirect
			await applyAction(result);
			editing = false;
			saving = false;
			await invalidateAll();
		} catch (e) {
			errorMsg = e instanceof Error ? e.message : 'Bilinmeyen hata';
			saving = false;
		}
	}

	function cancel() {
		draft = value == null ? '' : String(value);
		editing = false;
		errorMsg = null;
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape') {
			e.preventDefault();
			cancel();
		} else if (e.key === 'Enter' && type !== 'textarea') {
			e.preventDefault();
			if (isDirty) save();
			else cancel();
		} else if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) {
			e.preventDefault();
			if (isDirty) save();
		}
	}
</script>

{#if editing}
	<!-- Native select + text/textarea — wrapper'a focusout: focus dışa
		 çıkınca dirty ise save, değilse cancel. Save/cancel button click'leri
		 wrapper içi olduğu için tetiklenmez. Native <select>'in browser
		 dropdown'u + chevron'u standart davranır, layout problemi yok. -->
	<span
		class="inline-flex flex-wrap items-center gap-1.5"
		bind:this={editWrapperEl}
		onfocusout={handleFocusOut}
	>
		{#if type === 'select'}
			<select
				bind:value={draft}
				bind:this={inputEl as HTMLSelectElement}
				disabled={saving}
				onkeydown={handleKeydown}
				class="w-full rounded-md border px-2 py-1.5 text-sm font-medium focus:ring-2 focus:outline-none"
				style="background: light-dark(#ffffff, #1e1e32); color: var(--text-base-content); border-color: var(--accent-pink-border, var(--border-subtle)); --tw-ring-color: var(--accent-pink-solid); min-width: 180px;"
			>
				<option value="">— seç —</option>
				{#each options as opt (opt.value)}
					<option value={opt.value}>{opt.label}</option>
				{/each}
			</select>
		{:else if type === 'textarea'}
			<textarea
				bind:value={draft}
				bind:this={inputEl as HTMLTextAreaElement}
				disabled={saving}
				onkeydown={handleKeydown}
				rows="3"
				class="rounded-md border px-2 py-1 text-sm focus:ring-2 focus:outline-none"
				style="background: light-dark(#ffffff, #1e1e32); color: var(--text-primary, inherit); border-color: var(--accent-pink-border, var(--border-subtle)); --tw-ring-color: var(--accent-pink-solid); min-width: 260px;"
				{placeholder}
			></textarea>
		{:else}
			<input
				bind:value={draft}
				bind:this={inputEl as HTMLInputElement}
				disabled={saving}
				onkeydown={handleKeydown}
				type={type === 'number' ? 'number' : 'text'}
				class="rounded-md border px-2 py-1 text-sm focus:ring-2 focus:outline-none {compact
					? 'h-7'
					: ''}"
				style="background: light-dark(#ffffff, #1e1e32); color: var(--text-primary, inherit); border-color: var(--accent-pink-border, var(--border-subtle)); --tw-ring-color: var(--accent-pink-solid); min-width: 140px;"
				{placeholder}
			/>
		{/if}

		{#if isDirty || saving}
			<!-- Save + cancel only after the user actually changed something. -->
			<button
				type="button"
				onclick={save}
				disabled={saving || !isDirty}
				class="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-90 disabled:opacity-50"
				style="background: var(--accent-green-bg); color: var(--accent-green-text); border: 1px solid var(--accent-green-border);"
				title="Kaydet (Enter)"
				aria-label="Kaydet"
			>
				{#if saving}
					<Loader2 size={13} class="animate-spin" />
				{:else}
					<Check size={13} />
				{/if}
			</button>
			<button
				type="button"
				onclick={cancel}
				disabled={saving}
				class="inline-flex h-7 w-7 items-center justify-center rounded-md transition-colors hover:opacity-90 disabled:opacity-50"
				style="background: var(--border-subtle); color: var(--text-muted); border: 1px solid var(--border-subtle);"
				title="İptal (Esc)"
				aria-label="İptal"
			>
				<X size={13} />
			</button>
		{:else}
			<!-- Pre-dirty state — only ghost cancel button (hint metni
				 dar stat-card'larda layout taşırıyordu, kaldırıldı). -->
			<button
				type="button"
				onclick={cancel}
				disabled={saving}
				class="inline-flex h-7 w-7 items-center justify-center rounded-md text-xs opacity-50 transition-colors hover:bg-base-content/10 hover:opacity-100"
				style="color: var(--text-muted);"
				title="İptal (Esc)"
				aria-label="İptal"
			>
				<X size={12} />
			</button>
		{/if}

		{#if errorMsg}
			<span class="text-xs" style="color: var(--accent-red-text);">{errorMsg}</span>
		{/if}
	</span>
{:else}
	<button
		type="button"
		onclick={() => (editing = true)}
		class="group inline-flex items-center gap-1.5 rounded-md px-1.5 py-0.5 text-left transition-colors hover:bg-base-content/[0.06] {displayClass}"
		title={type === 'select' ? 'Listeden seç' : 'Düzenlemek için tıkla'}
	>
		{#if children}
			{@render children()}
		{:else}
			<span
				class:opacity-50={value == null || value === ''}
				style={value == null || value === '' ? 'color: var(--text-muted);' : ''}
			>
				{display()}
			</span>
		{/if}
		{#if type === 'select'}
			<!-- Persistent chevron — signals "this opens a list", not just hover-only pencil. -->
			<ChevronDown size={12} class="opacity-50 transition-opacity group-hover:opacity-90" />
		{:else}
			<Pencil size={11} class="opacity-0 transition-opacity group-hover:opacity-60" />
		{/if}
	</button>
{/if}
