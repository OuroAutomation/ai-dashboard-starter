import adapter from '@sveltejs/adapter-vercel';
import { relative, sep } from 'node:path';

/** @type {import('@sveltejs/kit').Config} */
const config = {
	compilerOptions: {
		// defaults to rune mode for the project, except for `node_modules`. Can be removed in svelte 6.
		runes: ({ filename }) => {
			const relativePath = relative(import.meta.dirname, filename);
			const pathSegments = relativePath.toLowerCase().split(sep);
			const isExternalLibrary = pathSegments.includes('node_modules');

			return isExternalLibrary ? undefined : true;
		}
	},
	kit: {
		// adapter-auto only supports some environments, see https://svelte.dev/docs/kit/adapter-auto for a list.
		// If your environment is not supported, or you settled on a specific environment, switch out the adapter.
		// See https://svelte.dev/docs/kit/adapters for more information about adapters.
		adapter: adapter({
			runtime: 'nodejs22.x',
			// Brotli + gzip pre-compress static assets at build time.
			// Vercel already compresses at the edge, so this shaves a few ms
			// off the first response and costs nothing at runtime.
			precompress: true
		}),
		// Slack interactivity webhook'u application/x-www-form-urlencoded ile
		// cross-origin POST atıyor — SvelteKit'in default CSRF guard'ı bunu
		// 403 ile bloklar, Slack signing verify'ımıza ulaşamaz. Defense katmanları
		// CSRF'i gereksiz kılıyor:
		//   1) /api/slack/interactivity → HMAC signing verify (asıl auth)
		//   2) Diğer /api/* endpoint'leri → request.json() bekliyor, form-urlencoded body parse fail
		//   3) Auth gerekli endpoint'ler → session cookie + Supabase getUser() doğrulama
		csrf: { checkOrigin: false }
	}
};

export default config;
