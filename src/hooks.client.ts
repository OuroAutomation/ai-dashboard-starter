import type { HandleClientError } from '@sveltejs/kit';
import { init as initErrorMonitor, captureException } from '$lib/error-monitor';
import { installAllIntegrations } from '$lib/error-monitor/integrations';

// ─────────────────────────────────────────────────────────────────
// Error monitor — client init. hooks.client.ts modül gövdesi client
// startup'ta bir kez çalışır (browser-only context), bu yüzden init +
// global integration kurulumu için doğru yer. +layout.svelte'e bağımlı
// değil; layout sadece auth değiştikçe setUser() çağırır.
//
// init() içinde enabled default true; tüm env opsiyonel. Release SHA
// Vercel build env'inden (PUBLIC_VERCEL_GIT_COMMIT_SHA) alınır, yoksa
// undefined.
// ─────────────────────────────────────────────────────────────────
const release = import.meta.env.PUBLIC_VERCEL_GIT_COMMIT_SHA as string | undefined;

initErrorMonitor({
	environment: import.meta.env.MODE === 'production' ? 'production' : 'development',
	release,
	appOrigin: typeof window !== 'undefined' ? window.location.origin : undefined,
	tags: { app: (import.meta.env.PUBLIC_APP_NAME as string) ?? 'app' }
});
installAllIntegrations();

// Stale-deploy kurtarması: yeni deploy sonrası eski tab'daki kullanıcı
// hash'i değişmiş chunk'ı isteyince dynamic import 404 olur. Vite
// 'vite:preloadError' fırlatır → bir kez sayfayı yenile (guard ile döngü yok).
if (typeof window !== 'undefined') {
	window.addEventListener('vite:preloadError', (e) => {
		e.preventDefault();
		if (sessionStorage.getItem('vite-preload-reloaded')) return;
		sessionStorage.setItem('vite-preload-reloaded', '1');
		window.location.reload();
	});
}

// handleError contract — +error.svelte server-side ile aynı shape'i görsün
// diye {message, errorId} döner. Ayrıca client uncaught navigation/render
// hatalarını monitor'a yakalat (window.onerror dışındaki SvelteKit-internal
// hatalar bu hook'tan geçer).
export const handleError: HandleClientError = ({ error, message, status }) => {
	const errorId = crypto.randomUUID();

	// 404 vb. beklenen status'ları capture etme (gürültü).
	if (status !== 404) {
		void captureException(error, {
			source: 'unhandled',
			tags: { error_id: errorId, hook: 'handleError' }
		});
	}

	return {
		message: message ?? (error instanceof Error ? error.message : 'Beklenmedik hata'),
		errorId
	};
};
