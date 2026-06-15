<script lang="ts">
	import { page } from '$app/state';
	import ErrorState, { presetFor } from '$lib/components/ui/ErrorState.svelte';

	const preset = $derived(presetFor(page.status));
	const errorId = $derived(page.error?.errorId);
</script>

<svelte:head>
	<title>{page.status} — {preset.title}</title>
</svelte:head>

<ErrorState status={page.status} message={page.error?.message} {errorId} variant="fullscreen" />
