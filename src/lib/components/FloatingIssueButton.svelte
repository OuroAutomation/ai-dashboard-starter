<!--
  FloatingIssueButton — sağ üst köşede sabit FAB. Tıklayınca <dialog>
  element açar (native top layer). Kullanıcı bug/özellik/temizlik/not
  seçip yapılandırılmış alanları doldurur → GitHub'da prefilled "new issue"
  sayfasını açar (kullanıcı kendi hesabıyla submit eder — backend gerekmez).

  Repo: PUBLIC_GITHUB_REPO env ("owner/repo"). Set değilse `repo` prop ile
  override edilebilir; ikisi de yoksa buton GitHub linkini açamaz (FAB gizli).
-->
<script lang="ts">
	import { Plus, X, AlertCircle, Sparkles, Wrench, FileText, ExternalLink } from 'lucide-svelte';
	import { env } from '$env/dynamic/public';

	let { repo = '' }: { repo?: string } = $props();

	// "owner/repo" — prop önce, sonra PUBLIC_GITHUB_REPO env.
	const REPO = repo || env.PUBLIC_GITHUB_REPO || '';

	type Priority = 'P0' | 'P1' | 'P2';

	type StructuredField = {
		key: string;
		label: string;
		heading: string;
		placeholder: string;
		multiline: boolean;
		rows?: number;
		min: number;
		autofill?: 'path';
	};

	type IssueType = {
		key: string;
		label: string;
		icon: typeof AlertCircle;
		labels: string[];
		titlePrefix: string;
		bodyTemplate: string;
		defaultPriority: Priority;
		fields?: StructuredField[];
	};

	const ISSUE_TYPES: IssueType[] = [
		{
			key: 'bug',
			label: 'Bug',
			icon: AlertCircle,
			labels: ['bug'],
			titlePrefix: '[bug] ',
			bodyTemplate: '',
			defaultPriority: 'P1',
			fields: [
				{
					key: 'screen',
					label: 'Hangi ekran / sayfa',
					heading: 'Hangi ekran / sayfa',
					placeholder: 'örn. /dashboard · Items tablosu',
					multiline: false,
					min: 3,
					autofill: 'path'
				},
				{
					key: 'steps',
					label: 'Ne yaptın? (adımlar)',
					heading: 'Ne yaptın (adımlar)',
					placeholder: '1. … \n2. … \n3. …',
					multiline: true,
					rows: 3,
					min: 15
				},
				{
					key: 'expected',
					label: 'Ne olmasını bekliyordun?',
					heading: 'Ne olmasını bekliyordun',
					placeholder: 'Beklenen sonuç…',
					multiline: true,
					rows: 2,
					min: 10
				},
				{
					key: 'actual',
					label: 'Ne oldu? (gerçekleşen)',
					heading: 'Ne oldu (gerçekleşen)',
					placeholder: 'Gördüğün hatalı sonuç / hata mesajı…',
					multiline: true,
					rows: 2,
					min: 10
				}
			]
		},
		{
			key: 'feature',
			label: 'Özellik',
			icon: Sparkles,
			labels: ['enhancement'],
			titlePrefix: '[feat] ',
			bodyTemplate: '',
			defaultPriority: 'P2',
			fields: [
				{
					key: 'what',
					label: 'Ne istiyoruz? (özellik)',
					heading: 'Ne istiyoruz',
					placeholder: 'İstediğin özelliği net tarif et…',
					multiline: true,
					rows: 3,
					min: 15
				},
				{
					key: 'why',
					label: 'Niye / kim için?',
					heading: 'Niye / kim için',
					placeholder: 'Hangi problemi çözüyor, kim kullanacak…',
					multiline: true,
					rows: 2,
					min: 12
				},
				{
					key: 'acceptance',
					label: 'Kabul kriteri (ne olursa biter?)',
					heading: 'Kabul kriteri',
					placeholder: '- [ ] …\n- [ ] …',
					multiline: true,
					rows: 2,
					min: 10
				}
			]
		},
		{
			key: 'chore',
			label: 'Temizlik',
			icon: Wrench,
			labels: ['chore'],
			titlePrefix: '[chore] ',
			bodyTemplate: '',
			defaultPriority: 'P2',
			fields: [
				{
					key: 'what',
					label: 'Ne yapılacak?',
					heading: 'Ne yapılacak',
					placeholder: 'Yapılacak işi net tarif et…',
					multiline: true,
					rows: 3,
					min: 15
				},
				{
					key: 'why',
					label: 'Niye? (gerekçe)',
					heading: 'Niye',
					placeholder: 'Niçin gerekli, dokunmazsak ne olur…',
					multiline: true,
					rows: 2,
					min: 10
				}
			]
		},
		{
			key: 'note',
			label: 'Not',
			icon: FileText,
			labels: [],
			titlePrefix: '',
			bodyTemplate: '',
			defaultPriority: 'P2'
		}
	];

	const PRIORITIES: Array<{ key: Priority; label: string; color: string; sub: string }> = [
		{ key: 'P0', label: 'P0 · Acil', color: '#f87171', sub: 'Blocker, hemen' },
		{ key: 'P1', label: 'P1 · Yüksek', color: '#fbbf24', sub: 'Bu sprint' },
		{ key: 'P2', label: 'P2 · Normal', color: '#94a3b8', sub: 'Sıraya gir' }
	];

	let dialogEl = $state<HTMLDialogElement | null>(null);
	let activeType = $state<IssueType>(ISSUE_TYPES[0]);
	let priority = $state<Priority>(ISSUE_TYPES[0].defaultPriority);
	let priorityTouched = $state(false);
	let title = $state('');
	let body = $state('');
	let customLabels = $state('');
	let fieldValues = $state<Record<string, string>>({});

	const fieldVal = (key: string) => (fieldValues[key] ?? '').trim();

	const structuredFields = $derived(activeType.fields ?? []);
	const isStructured = $derived(structuredFields.length > 0);

	const structuredValid = $derived(
		!isStructured || structuredFields.every((f) => fieldVal(f.key).length >= f.min)
	);
	const structuredMissing = $derived.by(() => {
		if (!isStructured) return [] as string[];
		return structuredFields
			.filter((f) => fieldVal(f.key).length < f.min)
			.map((f) => (f.min > 5 ? `${f.heading} (min ${f.min})` : f.heading));
	});

	function applyAutofill(t: IssueType) {
		for (const f of t.fields ?? []) {
			if (f.autofill === 'path' && !(fieldValues[f.key] ?? '').trim()) {
				fieldValues[f.key] = currentScreenHint();
			}
		}
	}

	function composeBody(): string {
		if (!isStructured) return body;
		return structuredFields.map((f) => `## ${f.heading}\n${fieldVal(f.key)}\n`).join('\n');
	}

	function selectType(t: IssueType) {
		const prev = activeType;
		activeType = t;
		if (!body || body === prev.bodyTemplate) {
			body = t.bodyTemplate;
		}
		applyAutofill(t);
		if (!priorityTouched) priority = t.defaultPriority;
	}

	function selectPriority(p: Priority) {
		priority = p;
		priorityTouched = true;
	}

	function currentScreenHint(): string {
		if (typeof window === 'undefined') return '';
		return window.location.pathname + window.location.search;
	}

	function openModal() {
		if (!body) body = activeType.bodyTemplate;
		applyAutofill(activeType);
		dialogEl?.showModal();
	}
	function closeModal() {
		dialogEl?.close();
	}
	function reset() {
		title = '';
		body = activeType.bodyTemplate;
		customLabels = '';
		priority = activeType.defaultPriority;
		priorityTouched = false;
		fieldValues = {};
		applyAutofill(activeType);
	}

	function collectLabels(): string[] {
		return [
			...activeType.labels,
			`priority: ${priority}`,
			...customLabels
				.split(',')
				.map((s) => s.trim())
				.filter(Boolean)
		];
	}

	function finalTitle(): string {
		const t = title.trim();
		if (!t) return '';
		if (!activeType.titlePrefix || t.startsWith(activeType.titlePrefix)) return t;
		return activeType.titlePrefix + t;
	}

	/** Otomatik bağlam — issue body'sine eklenen ortam bilgisi. */
	function contextFooter(): string {
		if (typeof window === 'undefined') return '';
		const ua = navigator.userAgent;
		return [
			'',
			'---',
			'',
			'<details><summary>Ortam</summary>',
			'',
			`- URL: ${window.location.href}`,
			`- Viewport: ${window.innerWidth}×${window.innerHeight}`,
			`- UA: ${ua}`,
			`- Time: ${new Date().toISOString()}`,
			'',
			'</details>'
		].join('\n');
	}

	function githubUrl(): string {
		// Plain (non-reactive) query builder for a one-shot link — no reactivity needed.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const params = new URLSearchParams();
		const ft = finalTitle();
		if (ft) params.set('title', ft);
		const composed = composeBody() + contextFooter();
		if (composed.trim()) params.set('body', composed);
		const labels = collectLabels();
		if (labels.length > 0) params.set('labels', labels.join(','));
		return `https://github.com/${REPO}/issues/new?${params.toString()}`;
	}

	function submit() {
		if (!REPO || !title.trim() || !structuredValid) return;
		window.open(githubUrl(), '_blank', 'noopener,noreferrer');
		closeModal();
	}

	function onClosed() {
		reset();
	}
</script>

{#if REPO}
	<!-- FAB -->
	<button
		type="button"
		class="fab"
		onclick={openModal}
		aria-label="Yeni issue oluştur"
		title="Yeni issue"
	>
		<Plus size={18} strokeWidth={2.5} />
	</button>

	<dialog
		bind:this={dialogEl}
		class="fab-dialog"
		onclose={onClosed}
		onclick={(e) => {
			if (e.target === e.currentTarget) closeModal();
		}}
	>
		<!-- svelte-ignore a11y_click_events_have_key_events -->
		<!-- svelte-ignore a11y_no_static_element_interactions -->
		<div class="dialog-inner" onclick={(e) => e.stopPropagation()}>
			<header class="modal-head">
				<div>
					<div class="modal-eyebrow">⚡ Hızlı issue</div>
					<div class="modal-title">GitHub'da yeni issue aç</div>
					<div class="modal-sub">{REPO}</div>
				</div>
				<button type="button" class="modal-close" onclick={closeModal} aria-label="Kapat">
					<X size={16} />
				</button>
			</header>

			<div class="type-row" role="radiogroup" aria-label="Issue tipi">
				{#each ISSUE_TYPES as t (t.key)}
					{@const active = activeType.key === t.key}
					<button
						type="button"
						class="type-chip"
						class:is-active={active}
						onclick={() => selectType(t)}
						role="radio"
						aria-checked={active}
					>
						<t.icon size={12} />
						<span>{t.label}</span>
					</button>
				{/each}
			</div>

			<div class="prio-row" role="radiogroup" aria-label="Priority">
				{#each PRIORITIES as p (p.key)}
					{@const active = priority === p.key}
					<button
						type="button"
						class="prio-chip"
						class:is-active={active}
						style={active
							? `background: ${p.color}22; color: ${p.color}; box-shadow: inset 0 0 0 1px ${p.color}88;`
							: ''}
						onclick={() => selectPriority(p.key)}
						role="radio"
						aria-checked={active}
						title={p.sub}
					>
						<span class="prio-dot" style="background: {p.color}"></span>
						<span class="prio-label">{p.label}</span>
					</button>
				{/each}
			</div>

			<div class="field">
				<label for="fab-title">Başlık</label>
				<input
					id="fab-title"
					type="text"
					bind:value={title}
					placeholder={activeType.titlePrefix + 'kısa, net başlık'}
					autocomplete="off"
				/>
			</div>

			{#if isStructured}
				{#each structuredFields as f (f.key)}
					{@const len = (fieldValues[f.key] ?? '').trim().length}
					<div class="field">
						<label for={`fab-sf-${f.key}`}>{f.label} <span class="req">*</span></label>
						{#if f.multiline}
							<textarea
								id={`fab-sf-${f.key}`}
								rows={f.rows ?? 3}
								bind:value={fieldValues[f.key]}
								placeholder={f.placeholder}
							></textarea>
						{:else}
							<input
								id={`fab-sf-${f.key}`}
								type="text"
								bind:value={fieldValues[f.key]}
								placeholder={f.placeholder}
								autocomplete="off"
							/>
						{/if}
						{#if f.min > 5}
							<div class="char-count" class:ok={len >= f.min}>
								{len} / {f.min} min
							</div>
						{/if}
					</div>
				{/each}
			{:else}
				<div class="field">
					<label for="fab-body">İçerik (Markdown)</label>
					<textarea
						id="fab-body"
						rows={8}
						bind:value={body}
						placeholder="Detay yaz, paste'le, link bırak…"
					></textarea>
				</div>
			{/if}

			<div class="field">
				<label for="fab-labels">Ek etiket (virgülle ayır)</label>
				<input
					id="fab-labels"
					type="text"
					bind:value={customLabels}
					placeholder="ui-polish, …"
					autocomplete="off"
				/>
				<div class="field-hint">
					Default: <code>{activeType.labels.join(', ') || '—'}</code>
				</div>
			</div>

			{#if isStructured && title.trim() && !structuredValid}
				<div class="hint-box">
					<AlertCircle size={14} />
					<span>
						{activeType.label} açmak için tüm alanlar zorunlu — eksik: {structuredMissing.join(
							', '
						)}
					</span>
				</div>
			{/if}

			<footer class="modal-foot">
				<div class="foot-actions">
					<button type="button" class="btn-ghost" onclick={closeModal}>Vazgeç</button>
					<button
						type="button"
						class="btn-primary"
						onclick={submit}
						disabled={!title.trim() || !structuredValid}
						title={!title.trim()
							? 'Başlık gerekli'
							: !structuredValid
								? `Eksik alan: ${structuredMissing.join(', ')}`
								: ''}
					>
						GitHub'da Aç <ExternalLink size={12} />
					</button>
				</div>
			</footer>
		</div>
	</dialog>
{/if}

<style>
	.fab {
		position: fixed;
		right: 22px;
		top: 64px;
		width: 40px;
		height: 40px;
		border-radius: 12px;
		background: linear-gradient(135deg, rgba(168, 85, 247, 0.95), rgba(132, 84, 234, 0.95));
		color: white;
		border: 0;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		cursor: pointer;
		box-shadow:
			0 12px 28px -8px rgba(168, 85, 247, 0.55),
			0 3px 8px -2px rgba(0, 0, 0, 0.4),
			inset 0 0 0 1px rgba(255, 255, 255, 0.18);
		transition:
			transform 160ms ease,
			box-shadow 160ms ease;
		z-index: 9000;
	}
	.fab:hover {
		transform: translateY(-2px) scale(1.04);
	}
	.fab:active {
		transform: translateY(0) scale(0.98);
	}

	.fab-dialog {
		padding: 0;
		border: 0;
		background: transparent;
		max-width: none;
		max-height: none;
		width: 100%;
		height: 100%;
		margin: 0;
		inset: 0;
	}
	.fab-dialog::backdrop {
		background: rgba(0, 0, 0, 0.6);
		backdrop-filter: blur(4px);
	}
	.dialog-inner {
		position: absolute;
		top: 50%;
		left: 50%;
		transform: translate(-50%, -50%);
		width: min(480px, calc(100vw - 44px));
		max-height: calc(100vh - 80px);
		overflow-y: auto;
		padding: 18px 20px 16px;
		border-radius: 16px;
		border: 1px solid var(--border-subtle, #2a2a40);
		background: var(--surface-popup, #1e1e32);
		box-shadow: 0 32px 64px -16px rgba(0, 0, 0, 0.75);
		display: flex;
		flex-direction: column;
		gap: 12px;
		animation: fab-pop 200ms cubic-bezier(0.16, 1, 0.3, 1);
	}
	@keyframes fab-pop {
		from {
			opacity: 0;
			transform: translate(-50%, -48%) scale(0.96);
		}
		to {
			opacity: 1;
			transform: translate(-50%, -50%) scale(1);
		}
	}

	.modal-head {
		display: flex;
		align-items: flex-start;
		justify-content: space-between;
		gap: 12px;
	}
	.modal-eyebrow {
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: #c084fc;
	}
	.modal-title {
		font-size: 14px;
		font-weight: 700;
		color: var(--text-primary, #f1f1f5);
		margin-top: 4px;
		line-height: 1.3;
	}
	.modal-sub {
		font-family: ui-monospace, monospace;
		font-size: 10px;
		color: var(--text-muted, #9a9ab0);
		margin-top: 2px;
	}
	.modal-close {
		flex-shrink: 0;
		padding: 4px;
		border-radius: 6px;
		background: var(--border-subtle, #2a2a40);
		color: var(--text-muted, #9a9ab0);
		border: 0;
		cursor: pointer;
	}
	.modal-close:hover {
		color: var(--text-primary, #f1f1f5);
		background: rgba(168, 85, 247, 0.15);
	}

	.type-row,
	.prio-row {
		display: flex;
		gap: 4px;
		padding: 3px;
		border-radius: 9px;
		background: var(--border-subtle, #2a2a40);
		border: 1px solid var(--border-subtle, #2a2a40);
	}
	.type-chip,
	.prio-chip {
		flex: 1;
		display: inline-flex;
		align-items: center;
		justify-content: center;
		gap: 5px;
		padding: 6px 8px;
		border-radius: 6px;
		font-size: 11px;
		font-weight: 700;
		color: var(--text-muted, #9a9ab0);
		background: transparent;
		border: 0;
		cursor: pointer;
	}
	.type-chip:hover,
	.prio-chip:hover {
		color: var(--text-primary, #f1f1f5);
	}
	.type-chip.is-active {
		background: rgba(168, 85, 247, 0.22);
		color: var(--text-primary, #f1f1f5);
		box-shadow: inset 0 0 0 1px rgba(168, 85, 247, 0.45);
	}
	.prio-dot {
		width: 7px;
		height: 7px;
		border-radius: 50%;
	}
	.prio-label {
		font-variant-numeric: tabular-nums;
	}

	.field {
		display: flex;
		flex-direction: column;
		gap: 5px;
	}
	.field label {
		font-size: 10px;
		font-weight: 700;
		letter-spacing: 0.08em;
		text-transform: uppercase;
		color: var(--text-label, #b9b9cc);
	}
	.field label .req {
		color: #f87171;
		margin-left: 2px;
	}
	.char-count {
		align-self: flex-end;
		font-size: 10px;
		font-weight: 600;
		font-variant-numeric: tabular-nums;
		color: #f59e0b;
		margin-top: 2px;
	}
	.char-count.ok {
		color: #10b981;
	}
	.field input,
	.field textarea {
		font: inherit;
		padding: 8px 10px;
		border-radius: 8px;
		border: 1px solid var(--border-subtle, #2a2a40);
		background: var(--surface-card, #16162a);
		color: var(--text-primary, #f1f1f5);
		font-size: 12px;
		outline: none;
	}
	.field textarea {
		resize: vertical;
		min-height: 80px;
		max-height: 320px;
		font-family: ui-monospace, monospace;
		line-height: 1.5;
	}
	.field input:focus,
	.field textarea:focus {
		border-color: rgba(168, 85, 247, 0.55);
	}
	.field-hint {
		font-size: 10px;
		color: var(--text-label, #b9b9cc);
	}
	.field-hint code {
		font-family: ui-monospace, monospace;
		font-size: 10px;
		color: #c4b5fd;
		padding: 1px 5px;
		border-radius: 3px;
		background: rgba(168, 85, 247, 0.1);
	}

	.hint-box {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 6px 10px;
		border-radius: 7px;
		font-size: 11px;
		color: #f59e0b;
		background: rgba(245, 158, 11, 0.08);
		border: 1px solid rgba(245, 158, 11, 0.25);
	}

	.modal-foot {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: 8px;
		padding-top: 8px;
		border-top: 1px solid var(--border-subtle, #2a2a40);
		flex-wrap: wrap;
	}
	.foot-actions {
		display: inline-flex;
		gap: 8px;
	}
	.btn-ghost {
		padding: 7px 12px;
		font-size: 12px;
		font-weight: 600;
		color: var(--text-muted, #9a9ab0);
		background: transparent;
		border: 1px solid var(--border-subtle, #2a2a40);
		border-radius: 8px;
		cursor: pointer;
	}
	.btn-ghost:hover {
		color: var(--text-primary, #f1f1f5);
	}
	.btn-primary {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		padding: 7px 14px;
		font-size: 12px;
		font-weight: 700;
		color: white;
		background: linear-gradient(135deg, rgba(168, 85, 247, 0.95), rgba(132, 84, 234, 0.95));
		border: 0;
		border-radius: 8px;
		cursor: pointer;
	}
	.btn-primary:hover:not(:disabled) {
		transform: translateY(-1px);
	}
	.btn-primary:disabled {
		opacity: 0.4;
		cursor: not-allowed;
	}
</style>
