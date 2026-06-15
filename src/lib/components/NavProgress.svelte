<script lang="ts">
	import { navigating } from '$app/state';

	// Tiny top-of-page progress bar that shows the moment a navigation
	// starts. SvelteKit holds the old page until the new load() resolves,
	// which feels like a freeze on slow routes. This makes the intent
	// visible in <50ms so the click is acknowledged.
	//
	// The bar advances with a short easing so the user perceives motion;
	// it doesn't need to be an honest progress meter.

	let progress = $state(0);
	let visible = $state(false);
	let ticker: ReturnType<typeof setInterval> | null = null;

	$effect(() => {
		if (navigating.to) {
			visible = true;
			progress = 15;
			if (ticker) clearInterval(ticker);
			ticker = setInterval(() => {
				// Ease toward 90% — never completes until the real nav lands.
				progress = progress + (90 - progress) * 0.1;
			}, 120);
		} else if (visible) {
			progress = 100;
			if (ticker) {
				clearInterval(ticker);
				ticker = null;
			}
			// Let the full bar render for a frame, then fade out.
			setTimeout(() => {
				visible = false;
				progress = 0;
			}, 180);
		}
	});
</script>

{#if visible}
	<div class="nav-progress" aria-hidden="true">
		<div class="nav-progress__bar" style="width: {progress}%;"></div>
	</div>
{/if}

<style>
	.nav-progress {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 2px;
		z-index: 9999;
		pointer-events: none;
	}
	.nav-progress__bar {
		height: 100%;
		background: linear-gradient(90deg, #ff6ba8, #e08dff, #8596ff);
		box-shadow: 0 0 8px rgba(224, 141, 255, 0.6);
		transition: width 140ms ease-out;
	}
</style>
