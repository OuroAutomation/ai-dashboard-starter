// window 'error' event listener — addEventListener pattern (additive).
// window.onerror = fn pattern OVERRIDE edilebilir (Vercel Speed Insights
// + Analytics scriptleri sayfa load sonrası bizim handler'ı eziyordu);
// addEventListener listener'lar additive olduğu için override yok.
//
// Resource load fail'leri (img/script 404) Event döner — ErrorEvent
// değil. Capture etmeyiz, sadece breadcrumb.

import { captureException, addBreadcrumb } from '../hub';

let installed = false;

export function installWindowErrorIntegration(): void {
	if (installed || typeof window === 'undefined') return;
	installed = true;

	window.addEventListener(
		'error',
		(event: ErrorEvent | Event) => {
			try {
				// Resource load fail (img/script 404) → Event tipinde, ErrorEvent değil.
				// `event.target` HTMLElement (img/script/link). Sadece breadcrumb.
				if (!(event instanceof ErrorEvent)) {
					const target = (event as Event).target as Element | null;
					addBreadcrumb({
						category: 'custom',
						message: 'Resource load failed',
						severity: 'warning',
						data: {
							type: (event as Event).type,
							tag: target?.tagName?.toLowerCase(),
							src: (target as HTMLImageElement | HTMLScriptElement | null)?.src
						}
					});
					return;
				}
				const err = event.error ?? new Error(event.message || 'Window error');
				void captureException(err, {
					source: 'unhandled',
					severity: 'error',
					extras: {
						source_file: event.filename,
						line: event.lineno,
						col: event.colno
					}
				});
			} catch {
				// Listener loop guard
			}
		},
		true // capture phase — diğer handler'ların stopPropagation'ından önce
	);
}
