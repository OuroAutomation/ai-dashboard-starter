<script lang="ts">
	import { Sun, Moon } from 'lucide-svelte';
	import { browser } from '$app/environment';

	function getInitialTheme(): boolean {
		if (browser) {
			const saved = localStorage.getItem('theme');
			return saved ? saved === 'midnight-exec' : true;
		}
		return true;
	}

	let isDark = $state(getInitialTheme());

	function applyTheme(dark: boolean) {
		const theme = dark ? 'midnight-exec' : 'midnight-exec-light';
		document.documentElement.setAttribute('data-theme', theme);
		localStorage.setItem('theme', theme);
	}

	$effect(() => {
		applyTheme(isDark);
	});

	function toggle() {
		isDark = !isDark;
	}
</script>

<button
	onclick={toggle}
	class="flex h-8 w-8 items-center justify-center rounded-xl transition-all hover:bg-white/10 active:scale-90"
	title={isDark ? 'Açık temaya geç' : 'Koyu temaya geç'}
>
	{#if isDark}
		<Sun size={15} class="text-[#a3aac4] hover:text-[#dee5ff]" />
	{:else}
		<Moon size={15} class="text-[#a3aac4] hover:text-[#dee5ff]" />
	{/if}
</button>
