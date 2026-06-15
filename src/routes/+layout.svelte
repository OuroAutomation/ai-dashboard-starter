<script lang="ts">
	import './layout.css';
	import { invalidate, goto } from '$app/navigation';
	import { browser } from '$app/environment';
	import { injectSpeedInsights } from '@vercel/speed-insights/sveltekit';
	import { injectAnalytics } from '@vercel/analytics/sveltekit';
	import { Toaster } from 'svelte-sonner';
	import { init as initErrorMonitor, setUser as emSetUser } from '$lib/error-monitor';
	import { installAllIntegrations } from '$lib/error-monitor/integrations';
	import NavProgress from '$lib/components/NavProgress.svelte';

	injectSpeedInsights();
	injectAnalytics();

	let { data, children } = $props();

	// Error monitor — sadece browser. SSR'de no-op (init enabled=false).
	if (browser) {
		const release = import.meta.env.PUBLIC_VERCEL_GIT_COMMIT_SHA as string | undefined;
		initErrorMonitor({
			environment: import.meta.env.MODE === 'production' ? 'production' : 'development',
			release,
			appOrigin: window.location.origin,
			tags: { app: 'ai-dashboard-starter' }
		});
		installAllIntegrations();

		// Stale-deploy kurtarması: yeni deploy sonrası eski tab'da hash'i
		// değişmiş chunk 404 olunca bir kez yenile (sessionStorage guard).
		window.addEventListener('vite:preloadError', (e) => {
			e.preventDefault();
			if (sessionStorage.getItem('vite-preload-reloaded')) return;
			sessionStorage.setItem('vite-preload-reloaded', '1');
			window.location.reload();
		});
	}

	$effect(() => {
		const {
			data: { subscription }
		} = data.supabase.auth.onAuthStateChange(async (event: string) => {
			if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
				invalidate('supabase:auth');
			}
			if (event === 'SIGNED_OUT') {
				await invalidate('supabase:auth');
				emSetUser(undefined);
				goto('/login');
			}
		});

		return () => subscription.unsubscribe();
	});

	// User context — auth session değiştikçe error monitor'a bildir.
	// Sadece UUID + display name; email göndermiyoruz (privacy).
	$effect(() => {
		const user = data.session?.user;
		if (browser && user) {
			emSetUser({
				id: user.id,
				name: (user.user_metadata?.full_name as string | undefined) ?? undefined
			});
		}
	});
</script>

<svelte:head><link rel="icon" href="/favicon.svg" /></svelte:head>

<NavProgress />
{@render children()}

<!--
	Global toast portal — tek instance, tüm uygulamayı kapsar (login dahil).
	Toast'lar $lib/utils/toast.ts üzerinden tetiklenir; doğrudan svelte-sonner
	import etme — wrapper API tutarlı.
-->
<Toaster
	position="top-right"
	theme="dark"
	richColors
	closeButton
	expand={false}
	visibleToasts={4}
	toastOptions={{
		duration: 3000,
		classes: { toast: 'font-sans' }
	}}
/>
