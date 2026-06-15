<script module lang="ts">
	// Status → copy/icon/CTA map. Covers the codes thrown in this codebase
	// today (400/401/403/404/500) plus a few common neighbours (429/503).
	// Anything else falls back to the generic entry.

	import {
		FileWarning,
		Lock,
		ShieldOff,
		SearchX,
		Hourglass,
		AlertTriangle,
		WifiOff,
		CircleAlert
	} from 'lucide-svelte';

	export type ErrorTone = 'pink' | 'red' | 'amber';

	// lucide-svelte still ships legacy-typed class components, so we bypass
	// the strict Svelte 5 `Component` type here.
	type IconComponent = typeof Lock;

	export type ErrorPreset = {
		title: string;
		description: string;
		icon: IconComponent;
		tone: ErrorTone;
		// Whether the primary action should reload the page (true) or go home (false).
		primaryReload?: boolean;
		// 401 is the only case where we want a "login" button as the primary action.
		primaryLogin?: boolean;
	};

	const PRESETS: Record<number, ErrorPreset> = {
		400: {
			title: 'Geçersiz istek',
			description:
				'Gönderilen bilgiler beklenen formatta değil. Geri dönüp tekrar denemek en hızlı yol.',
			icon: FileWarning,
			tone: 'amber'
		},
		401: {
			title: 'Önce giriş yap',
			description: 'Bu sayfayı görmek için oturum açman gerekiyor.',
			icon: Lock,
			tone: 'pink',
			primaryLogin: true
		},
		403: {
			title: 'Erişimin yok',
			description: 'Bu alana erişim yetkin yok. Yetki gerekiyorsa yönetici ile iletişime geç.',
			icon: ShieldOff,
			tone: 'red'
		},
		404: {
			title: 'Sayfa yok',
			description: 'Aradığın sayfa taşınmış, silinmiş veya adresi yanlış yazılmış olabilir.',
			icon: SearchX,
			tone: 'pink'
		},
		429: {
			title: 'Yavaşla biraz',
			description: 'Kısa sürede çok fazla istek attın. Birkaç saniye bekleyip tekrar dene.',
			icon: Hourglass,
			tone: 'amber',
			primaryReload: true
		},
		500: {
			title: 'Sunucu hatası',
			description: 'Bir şeyler ters gitti. Ekip bilgilendirildi, yeniden deneyebilirsin.',
			icon: AlertTriangle,
			tone: 'red',
			primaryReload: true
		},
		503: {
			title: 'Servis geçici kapalı',
			description: 'Kısa süreli bakım veya aşırı yük. Birazdan tekrar dener misin?',
			icon: WifiOff,
			tone: 'amber',
			primaryReload: true
		}
	};

	const FALLBACK: ErrorPreset = {
		title: 'Beklenmedik hata',
		description: 'Tanımsız bir durum oluştu. Yeniden denemek çoğu zaman yeterli.',
		icon: CircleAlert,
		tone: 'pink',
		primaryReload: true
	};

	export function presetFor(status: number): ErrorPreset {
		return PRESETS[status] ?? FALLBACK;
	}
</script>

<script lang="ts">
	import { goto } from '$app/navigation';
	import { dev } from '$app/environment';
	import { ArrowLeft, Home, RotateCcw, LogIn } from 'lucide-svelte';

	type Props = {
		status: number;
		message?: string;
		errorId?: string;
		// Whether the page already sits inside the app shell (sidebar visible).
		// Controls outer sizing — in-shell uses constrained block, fullscreen
		// uses full-viewport centering with ambient gradient.
		variant?: 'fullscreen' | 'inline';
	};

	let { status, message, errorId, variant = 'inline' }: Props = $props();

	const preset = $derived(presetFor(status));
	const StatusIcon = $derived(preset.icon);
	const toneVars = $derived(
		{
			pink: {
				bg: 'var(--accent-pink-bg)',
				text: 'var(--accent-pink-text)',
				border: 'var(--accent-pink-border)'
			},
			red: {
				bg: 'var(--accent-red-bg)',
				text: 'var(--accent-red-text)',
				border: 'var(--accent-red-border)'
			},
			amber: {
				bg: 'var(--accent-amber-bg)',
				text: 'var(--accent-amber-text)',
				border: 'var(--accent-amber-border)'
			}
		}[preset.tone]
	);

	function onPrimary(): void {
		if (preset.primaryLogin) {
			goto('/login');
			return;
		}
		if (preset.primaryReload) {
			location.reload();
			return;
		}
		goto('/');
	}

	function onSecondary(): void {
		if (typeof history !== 'undefined' && history.length > 1) {
			history.back();
		} else {
			goto('/');
		}
	}

	const primaryLabel = $derived(
		preset.primaryLogin ? 'Giriş yap' : preset.primaryReload ? 'Yeniden dene' : 'Ana sayfa'
	);
	const PrimaryIcon = $derived(
		preset.primaryLogin ? LogIn : preset.primaryReload ? RotateCcw : Home
	);
</script>

<div
	class="error-state"
	class:error-state--fullscreen={variant === 'fullscreen'}
	role="alert"
	aria-live="assertive"
>
	<div class="error-card">
		<!-- Status chip -->
		<div
			class="status-chip"
			style="background: {toneVars.bg}; color: {toneVars.text}; border: 1px solid {toneVars.border};"
		>
			<StatusIcon size={14} />
			<span class="status-code">{status}</span>
		</div>

		<h1 class="title">{preset.title}</h1>
		<p class="description">{preset.description}</p>

		{#if message && message !== preset.title}
			<p class="source-message">{message}</p>
		{/if}

		<div class="actions">
			<button type="button" class="btn btn-primary" onclick={onPrimary}>
				<PrimaryIcon size={14} />
				<span>{primaryLabel}</span>
			</button>
			<button type="button" class="btn btn-secondary" onclick={onSecondary}>
				<ArrowLeft size={14} />
				<span>Geri dön</span>
			</button>
		</div>

		{#if errorId}
			<div class="error-id" title="Destek ekibiyle paylaşabileceğin referans numarası">
				<span class="error-id-label">Referans</span>
				<code>{errorId}</code>
			</div>
		{/if}

		{#if dev && message}
			<details class="dev-details">
				<summary>Dev detayları</summary>
				<pre>{message}</pre>
			</details>
		{/if}
	</div>
</div>

<style>
	.error-state {
		display: flex;
		align-items: center;
		justify-content: center;
		padding: 32px 20px;
	}

	.error-state--fullscreen {
		min-height: 100vh;
		position: relative;
		background: var(--body-bg);
	}

	.error-state--fullscreen::before {
		content: '';
		position: absolute;
		inset: 0;
		pointer-events: none;
		background:
			radial-gradient(ellipse at 20% 0%, rgba(224, 141, 255, 0.12) 0%, transparent 55%),
			radial-gradient(ellipse at 85% 95%, rgba(109, 221, 255, 0.08) 0%, transparent 55%);
	}

	:global([data-theme='midnight-exec-light']) .error-state--fullscreen::before {
		background:
			radial-gradient(ellipse at 20% 0%, rgba(101, 68, 198, 0.1) 0%, transparent 55%),
			radial-gradient(ellipse at 85% 95%, rgba(11, 122, 150, 0.08) 0%, transparent 55%);
	}

	.error-card {
		position: relative;
		z-index: 1;
		width: 100%;
		max-width: 520px;
		padding: 36px;
		border-radius: 20px;
		background: var(--surface-card);
		border: 1px solid var(--border-subtle);
		backdrop-filter: blur(24px) saturate(1.2);
		-webkit-backdrop-filter: blur(24px) saturate(1.2);
		box-shadow: 0 24px 60px rgba(0, 0, 0, 0.25);
	}

	.status-chip {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 6px 12px;
		border-radius: 999px;
		font-family: ui-monospace, 'SF Mono', Menlo, monospace;
		font-size: 12px;
		font-weight: 600;
		letter-spacing: 0.02em;
	}

	.status-code {
		font-variant-numeric: tabular-nums;
	}

	.title {
		margin: 20px 0 8px;
		font-size: 26px;
		font-weight: 700;
		letter-spacing: -0.01em;
		color: var(--text-primary);
	}

	.description {
		margin: 0;
		font-size: 14px;
		line-height: 1.55;
		color: var(--text-muted);
	}

	.source-message {
		margin: 14px 0 0;
		padding: 10px 12px;
		border-radius: 10px;
		background: rgba(127, 127, 127, 0.08);
		border: 1px solid var(--border-subtle);
		font-size: 12.5px;
		line-height: 1.5;
		color: var(--text-muted);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 10px;
		margin-top: 24px;
	}

	.btn {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		padding: 9px 16px;
		border-radius: 10px;
		font-size: 13px;
		font-weight: 600;
		transition:
			transform 120ms ease,
			opacity 120ms ease,
			background 120ms ease;
		cursor: pointer;
	}

	.btn:hover {
		transform: translateY(-1px);
	}
	.btn:active {
		transform: translateY(0);
	}
	.btn:focus-visible {
		outline: 2px solid var(--accent-pink-solid);
		outline-offset: 2px;
	}

	.btn-primary {
		background: var(--accent-pink-solid);
		color: white;
		border: 1px solid var(--accent-pink-solid);
	}
	.btn-primary:hover {
		opacity: 0.92;
	}

	.btn-secondary {
		background: transparent;
		color: var(--text-primary);
		border: 1px solid var(--border-subtle);
	}
	.btn-secondary:hover {
		background: rgba(127, 127, 127, 0.08);
	}

	.error-id {
		display: flex;
		align-items: center;
		gap: 10px;
		margin-top: 22px;
		padding-top: 16px;
		border-top: 1px dashed var(--border-subtle);
		font-size: 11.5px;
		color: var(--text-muted);
	}
	.error-id-label {
		text-transform: uppercase;
		letter-spacing: 0.08em;
		font-weight: 600;
		opacity: 0.75;
	}
	.error-id code {
		font-family: ui-monospace, 'SF Mono', Menlo, monospace;
		font-size: 11px;
		padding: 2px 6px;
		border-radius: 6px;
		background: rgba(127, 127, 127, 0.08);
		border: 1px solid var(--border-subtle);
		color: var(--text-primary);
	}

	.dev-details {
		margin-top: 16px;
		font-size: 12px;
		color: var(--text-muted);
	}
	.dev-details > summary {
		cursor: pointer;
		user-select: none;
		padding: 6px 0;
		font-weight: 600;
	}
	.dev-details pre {
		margin-top: 8px;
		padding: 12px;
		border-radius: 10px;
		background: rgba(0, 0, 0, 0.18);
		border: 1px solid var(--border-subtle);
		color: var(--text-primary);
		font-size: 11.5px;
		line-height: 1.5;
		overflow-x: auto;
		white-space: pre-wrap;
		word-break: break-word;
	}

	@media (max-width: 480px) {
		.error-card {
			padding: 24px;
			border-radius: 16px;
		}
		.title {
			font-size: 22px;
		}
	}
</style>
