// window.onunhandledrejection — `.catch()` ile yakalanmamış promise
// reject'leri. Browser console'da "Uncaught (in promise)" satırlarına denk gelir.

import { captureException } from '../hub';

let installed = false;

export function installUnhandledRejectionIntegration(): void {
	if (installed || typeof window === 'undefined') return;
	installed = true;

	window.addEventListener('unhandledrejection', (event: PromiseRejectionEvent) => {
		try {
			const reason = event.reason;
			const err =
				reason instanceof Error
					? reason
					: new Error(typeof reason === 'string' ? reason : safeStringify(reason));
			void captureException(err, {
				source: 'unhandled',
				severity: 'error',
				tags: { rejection: 'unhandled' }
			});
		} catch {
			// Catch loop guard
		}
	});
}

function safeStringify(value: unknown): string {
	try {
		const s = JSON.stringify(value);
		return s.length > 200 ? s.slice(0, 200) + '…' : s;
	} catch {
		return String(value);
	}
}
