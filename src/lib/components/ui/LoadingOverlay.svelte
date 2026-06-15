<!--
  LoadingOverlay — refetch/yükleme sırasında içeriğin ÜSTÜNDE belirgin spinner.
  Parent'a `position: relative` gerekir. Sadece dim/blur değil; ortada net
  spinner + label gösterir (deep-space dark / glass uyumlu).
-->
<script lang="ts">
	import { Loader2 } from 'lucide-svelte';
	let { label = 'Yükleniyor…' }: { label?: string } = $props();
</script>

<div class="loading-overlay" role="status" aria-label={label}>
	<div class="lo-card">
		<Loader2 size={26} class="animate-spin" />
		<span>{label}</span>
	</div>
</div>

<style>
	.loading-overlay {
		position: absolute;
		inset: 0;
		z-index: 30;
		display: flex;
		align-items: center;
		justify-content: center;
		background: color-mix(in srgb, var(--surface-card, #14121f) 55%, transparent);
		backdrop-filter: blur(3px);
		border-radius: inherit;
		animation: lo-fade 120ms ease;
	}
	.lo-card {
		display: flex;
		flex-direction: column;
		align-items: center;
		gap: 10px;
		padding: 18px 26px;
		border-radius: 12px;
		border: 1px solid rgba(168, 85, 247, 0.28);
		background: color-mix(in srgb, var(--surface-card, #14121f) 88%, transparent);
		box-shadow: 0 8px 32px rgba(0, 0, 0, 0.35);
		color: var(--text-primary);
		font-size: 13px;
		font-weight: 600;
	}
	.lo-card :global(svg) {
		color: #c084fc;
	}
	@keyframes lo-fade {
		from {
			opacity: 0;
		}
		to {
			opacity: 1;
		}
	}
</style>
