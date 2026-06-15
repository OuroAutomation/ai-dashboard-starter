/// <reference types="vitest" />
import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

// Vitest config — Marketing OS unit + integration testleri.
// Skill referansı: .claude/skills/vitest/SKILL.md
//
// Node environment (server-side adapters); component testlerinde
// per-file `// @vitest-environment jsdom` kullanılır.
//
// sveltekit() plugin'i Node-only test'lerde ENV resolution sorununa
// yol açıyor; eklenmedi. Onun yerine `$lib` alias'ı elle tanımlı —
// payload-mapper gibi server modülleri `$lib/...` import edebilsin.

export default defineConfig({
	resolve: {
		alias: {
			$lib: fileURLToPath(new URL('./src/lib', import.meta.url)),
			// Node-only testlerde SvelteKit $env resolver'ı çalışmaz → process.env stub'u.
			'$env/dynamic/private': fileURLToPath(
				new URL('./src/test-utils/env-mock.ts', import.meta.url)
			)
		}
	},
	test: {
		environment: 'node',
		globals: false,
		include: ['src/**/*.test.ts'],
		exclude: ['node_modules', '.svelte-kit', '.workflow-data', 'build'],
		setupFiles: ['src/test-utils/setup.ts'],
		coverage: {
			provider: 'v8',
			reporter: ['text', 'json-summary'],
			include: [
				'src/lib/server/ad-platforms/tiktok/**/*.ts',
				'src/lib/ad-platforms/**/*.ts',
				'src/lib/server/error-logs/**/*.ts',
				'src/lib/error-logs/**/*.ts',
				'src/lib/products/**/*.ts',
				'src/lib/server/sensortower.ts',
				'src/lib/server/product-keywords.ts',
				'src/lib/server/product-keywords-refresh.ts',
				'src/lib/utils/creative-thumbnail.ts',
				'src/lib/utils/creative-media-type.ts'
			],
			exclude: ['**/*.test.ts', 'src/test-utils/**', '**/types.ts']
		}
	}
});
