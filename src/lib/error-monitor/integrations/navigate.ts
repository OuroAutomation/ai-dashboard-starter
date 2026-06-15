// SvelteKit beforeNavigate → breadcrumb + route_id global beacon. Hub
// readRouteId() bunu okur (peer dependency olmasın diye `$app/state`
// import etmiyoruz).

import { beforeNavigate } from '$app/navigation';
import { page } from '$app/state';
import { addBreadcrumb } from '../hub';

let installed = false;

export function installNavigateIntegration(): void {
	if (installed) return;
	installed = true;

	// Initial route — sayfa açıldığında window.__em_route_id'yi set et
	if (typeof window !== 'undefined') {
		(window as unknown as { __em_route_id?: string }).__em_route_id = page.route?.id ?? undefined;
	}

	beforeNavigate((nav) => {
		try {
			const fromPath = nav.from?.url?.pathname ?? '(initial)';
			const toPath = nav.to?.url?.pathname ?? '(unknown)';
			const newRouteId = nav.to?.route?.id ?? undefined;

			addBreadcrumb({
				category: 'navigation',
				message: `${fromPath} → ${toPath}`,
				data: {
					from: fromPath,
					to: toPath,
					to_route_id: newRouteId,
					type: nav.type
				}
			});

			// Hub'ın okuyabilmesi için global beacon
			if (typeof window !== 'undefined') {
				(window as unknown as { __em_route_id?: string }).__em_route_id = newRouteId;
			}
		} catch {
			// Listener loop guard
		}
	});
}
