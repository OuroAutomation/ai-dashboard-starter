// console.error / console.warn → breadcrumb (capture etmiyoruz, sadece
// timeline'a ekliyoruz). console.log breadcrumb'a girmez (spam).

import { addBreadcrumb } from '../hub';

let installed = false;

export function installConsoleIntegration(): void {
	if (installed || typeof console === 'undefined') return;
	installed = true;

	const origError = console.error;
	const origWarn = console.warn;

	console.error = function (...args: unknown[]): void {
		try {
			addBreadcrumb({
				category: 'console',
				message: stringifyArgs(args),
				severity: 'error'
			});
		} catch {
			/* best-effort, ignore */
		}
		return origError.apply(console, args);
	};

	console.warn = function (...args: unknown[]): void {
		try {
			addBreadcrumb({
				category: 'console',
				message: stringifyArgs(args),
				severity: 'warning'
			});
		} catch {
			/* best-effort, ignore */
		}
		return origWarn.apply(console, args);
	};
}

function stringifyArgs(args: unknown[]): string {
	return args
		.map((a) => {
			if (typeof a === 'string') return a;
			if (a instanceof Error) return `${a.name}: ${a.message}`;
			try {
				const s = JSON.stringify(a);
				return s.length > 200 ? s.slice(0, 200) + '…' : s;
			} catch {
				return String(a);
			}
		})
		.join(' ')
		.slice(0, 500);
}
