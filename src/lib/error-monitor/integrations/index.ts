// installAll() — root layout'ta tek satır çağırır, tüm integration'ları
// monte eder. Her integration kendi installed guard'ına sahip; tekrar
// çağırı no-op.

import { installWindowErrorIntegration } from './window-error';
import { installUnhandledRejectionIntegration } from './unhandled-rejection';
import { installConsoleIntegration } from './console';
import { installFetchIntegration } from './fetch';
import { installClickIntegration } from './click';
import { installNavigateIntegration } from './navigate';

export function installAllIntegrations(): void {
	// Sıralı kurulum — biri fail ederse diğerleri etkilenmez (her integration
	// kendi try/catch'i var).
	installWindowErrorIntegration();
	installUnhandledRejectionIntegration();
	installConsoleIntegration();
	installFetchIntegration();
	installClickIntegration();
	installNavigateIntegration();
}

export {
	installWindowErrorIntegration,
	installUnhandledRejectionIntegration,
	installConsoleIntegration,
	installFetchIntegration,
	installClickIntegration,
	installNavigateIntegration
};
