// Public types — Sentry tip API'lerinin light versiyonu. Diğer modüller
// (hub, scope, transport, integrations) bunları import eder.

export type Severity = 'fatal' | 'error' | 'warning' | 'info';

export type EventSource = 'client' | 'server' | 'unhandled' | 'toast' | 'manual' | 'workflow';

export type StackFrame = {
	file?: string;
	line?: number;
	col?: number;
	function?: string;
	/** Proje kodu mu (vendor/node_modules değil) — fingerprint hesabında kullanılır. */
	in_app?: boolean;
};

export type BreadcrumbCategory =
	| 'navigation' // SvelteKit beforeNavigate
	| 'fetch' // fetch wrap
	| 'click' // body click delegation
	| 'console' // console.error/warn
	| 'toast' // toast.error / info / warning
	| 'custom'; // manual addBreadcrumb

export type Breadcrumb = {
	timestamp: number; // Date.now()
	category: BreadcrumbCategory;
	message: string;
	severity?: Severity;
	data?: Record<string, unknown>;
};

export type UserContext = {
	id?: string;
	email?: string;
	name?: string;
};

export type ErrorEvent = {
	fingerprint: string;
	severity: Severity;
	error_name?: string;
	message: string;
	code?: string;
	stack?: StackFrame[];
	source: EventSource;
	url?: string;
	route_id?: string;
	referrer?: string;
	user_agent?: string;
	browser?: string;
	os?: string;
	viewport?: string;
	request?: Record<string, unknown>;
	breadcrumbs: Breadcrumb[];
	tags: Record<string, string>;
	extras: Record<string, unknown>;
	environment: string;
	release?: string;
};

export type InitOptions = {
	/** production / preview / development — Vercel VERCEL_ENV. */
	environment: string;
	/** Commit SHA (Vercel VERCEL_GIT_COMMIT_SHA) — issue'yu deploy'a bağlar. */
	release?: string;
	/** Bu hostname/origin'in dışındaki stack frame'leri in_app=false. */
	appOrigin?: string;
	/** Tüm event'ler için global tag (örn { app: 'marketing-os' }). */
	tags?: Record<string, string>;
	/** Aktif mi? false → tüm capture call'ları no-op (test env için). */
	enabled?: boolean;
};

export type CaptureContext = {
	severity?: Severity;
	source?: EventSource;
	tags?: Record<string, string>;
	extras?: Record<string, unknown>;
	request?: Record<string, unknown>;
};
