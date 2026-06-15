// Body delegation click → breadcrumb. Sentry'nin "ui.click" breadcrumb'una
// denk gelir — hangi butona tıklandı, action'dan ÖNCE ne yaptı diye
// timeline'a yazar.
//
// Capture phase (true) — handler'ların stopPropagation()'undan etkilenmez.
// Sadece interactable element'leri yakala (button, a, role=button).

import { addBreadcrumb } from '../hub';

const INTERACTIVE = /^(BUTTON|A|INPUT)$/;
let installed = false;

export function installClickIntegration(): void {
	if (installed || typeof document === 'undefined') return;
	installed = true;

	document.addEventListener(
		'click',
		(e: MouseEvent) => {
			try {
				const target = e.target as Element | null;
				if (!target) return;
				const interactable = findInteractive(target);
				if (!interactable) return;

				const label = describeElement(interactable);
				addBreadcrumb({
					category: 'click',
					message: label,
					data: {
						tag: interactable.tagName.toLowerCase(),
						id: interactable.id || undefined,
						class:
							interactable.className && typeof interactable.className === 'string'
								? interactable.className.slice(0, 100)
								: undefined
					}
				});
			} catch {
				// Listener loop guard
			}
		},
		true
	);
}

function findInteractive(el: Element): Element | null {
	let cur: Element | null = el;
	let hops = 0;
	while (cur && hops < 5) {
		if (
			INTERACTIVE.test(cur.tagName) ||
			cur.getAttribute('role') === 'button' ||
			cur.getAttribute('role') === 'link'
		) {
			return cur;
		}
		cur = cur.parentElement;
		hops++;
	}
	return null;
}

function describeElement(el: Element): string {
	// Önce: aria-label > visible text > title > placeholder > generic
	const aria = el.getAttribute('aria-label');
	if (aria) return truncate(aria);
	const text = (el.textContent ?? '').trim();
	if (text) return truncate(text);
	const title = el.getAttribute('title');
	if (title) return truncate(title);
	const placeholder = el.getAttribute('placeholder');
	if (placeholder) return truncate(`[input: ${placeholder}]`);
	return `<${el.tagName.toLowerCase()}>`;
}

function truncate(s: string): string {
	const collapsed = s.replace(/\s+/g, ' ').trim();
	return collapsed.length > 60 ? collapsed.slice(0, 60) + '…' : collapsed;
}
