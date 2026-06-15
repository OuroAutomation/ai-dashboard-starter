// error_logs filtre enum'ları — CLIENT-SAFE. Hem server query katmanı
// ($lib/server/error-logs/query) hem de tarayıcıdaki +page.svelte buradan
// okur. (server/ altına koyulamaz: .svelte import edemez → "leak" guard.)

export const ERROR_SEVERITIES = ['fatal', 'error', 'warning', 'info'] as const;
export const ERROR_SOURCES = [
	'client',
	'server',
	'unhandled',
	'toast',
	'manual',
	'workflow'
] as const;
export const ERROR_ENVIRONMENTS = ['production', 'preview', 'development'] as const;
export const ERROR_STATUSES = ['unresolved', 'resolved', 'ignored'] as const;
export const ERROR_SORTS = ['last_seen', 'occurrence', 'affected', 'first_seen'] as const;
export const ERROR_RANGES = ['24h', '7d', '30d', 'all', 'custom'] as const;

export type ErrorSeverity = (typeof ERROR_SEVERITIES)[number];
export type ErrorSource = (typeof ERROR_SOURCES)[number];
export type ErrorStatus = (typeof ERROR_STATUSES)[number];
export type ErrorSort = (typeof ERROR_SORTS)[number];
export type ErrorRange = (typeof ERROR_RANGES)[number];
