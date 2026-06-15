import tailwindcss from '@tailwindcss/vite';
import { sveltekit } from '@sveltejs/kit/vite';
import { workflowPlugin } from 'workflow/sveltekit';
import { defineConfig } from 'vite';
import { visualizer } from 'rollup-plugin-visualizer';

// `ANALYZE=1 npm run build` ile her build sonrası `dist/stats.html` (treemap)
// üretilir. Hangi chunk büyük + hangi dependency en pahalı net görünür.
const isAnalyze = process.env.ANALYZE === '1';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit(),
		workflowPlugin(),
		isAnalyze &&
			visualizer({
				filename: './bundle-stats.html',
				open: true,
				gzipSize: true,
				brotliSize: true,
				template: 'treemap'
			})
	].filter(Boolean),
	// SSR-ESM externalization tuzağı: svelte-sonner pkg `.svelte` dosyaları
	// expose ediyor (dist/Icon.svelte). Vite default'ta node_modules paketleri
	// SSR'da external bırakıyor → Node.js `.svelte` extension'ını resolve
	// edemediği için ERR_UNKNOWN_FILE_EXTENSION fırlatıyordu. noExternal ile
	// Vite bu paketi inline transform eder, .svelte dosyası Svelte plugin'i
	// tarafından compile edilir.
	ssr: {
		noExternal: ['svelte-sonner']
	}
	// Note: manualChunks removed — @supabase/ssr is externalized during SSR
	// build and rollup refuses to chunk external modules. Vite's default
	// vendor splitting is already reasonable; if we want to revisit, we'd
	// need an SSR-aware manualChunks function with external detection.
});
