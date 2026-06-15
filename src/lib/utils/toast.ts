// Tek toast erişim noktası — tüm uygulama bunu import eder, asla doğrudan
// `svelte-sonner` import etme. Sonner'ın altyapısını saklarken proje-spesifik
// defaults (Türkçe metinler, error 6sn / success 3sn, retry button helper)
// burada merkezi.
//
// Tasarım kararı: success kısa (3sn), error uzun (6sn) çünkü kullanıcı hatayı
// okuyup karar vermek zorunda; başarı ise sadece confirmation. promise()
// helper'ı async fetch akışlarını tek satıra indirir.

import { toast as sonner, type ExternalToast } from 'svelte-sonner';
import { captureMessage } from '$lib/error-monitor';

const DEFAULTS = {
	successDuration: 3000,
	errorDuration: 6000,
	infoDuration: 4000,
	loadingDuration: Infinity // manual dismiss veya promise() ile değişir
} as const;

// toast.error / toast.warning otomatik error-monitor'a düşer. UI'da
// gözüken her hata için backend kaydı oluşur → /admin/errors'tan
// görünür. Opt-out: opts.silent = true (validation/quota gibi spammy
// kullanıcı hataları için).
function maybeReport(
	severity: 'error' | 'warning',
	message: string,
	description?: string,
	silent?: boolean
): void {
	if (silent) return;
	void captureMessage(description ? `${message} — ${description}` : message, severity, {
		source: 'toast'
	});
}

type SuccessOpts = Pick<ExternalToast, 'duration' | 'description' | 'id'>;
type ErrorOpts = Pick<ExternalToast, 'duration' | 'description' | 'id'> & {
	/** Hata transient ise (network drop, 5xx) kullanıcıya "Tekrar dene" butonu. */
	retry?: () => void | Promise<void>;
	/** true → error-monitor'a düşmesin (validation/quota gibi spammy). */
	silent?: boolean;
};
type WarningOpts = SuccessOpts & {
	/** true → error-monitor'a düşmesin. */
	silent?: boolean;
};
type PromiseMsgs<T> = {
	loading: string;
	success: string | ((data: T) => string);
	error: string | ((err: unknown) => string);
};

function extractMessage(err: unknown, fallback = 'Bilinmeyen hata'): string {
	if (err instanceof Error) return err.message || fallback;
	if (typeof err === 'string') return err;
	// ParsedApiError (api-error-client) ya da herhangi { message: string } shape'i.
	// fetchJson() helper'ı bunu throw ediyor → toast.fromError(err) tek satır
	// çalışır.
	if (err && typeof err === 'object' && 'message' in err && typeof err.message === 'string') {
		return err.message;
	}
	return fallback;
}

export const toast = {
	/** Başarılı işlem — yeşil, kısa (3sn). */
	success(message: string, opts: SuccessOpts = {}): string | number {
		return sonner.success(message, {
			duration: opts.duration ?? DEFAULTS.successDuration,
			description: opts.description,
			id: opts.id
		});
	},

	/** Hata — kırmızı, uzun (6sn). retry verirsen toast'a "Tekrar dene" butonu eklenir.
	 *  Otomatik error-monitor'a düşer (silent=true ile opt-out). */
	error(message: string, opts: ErrorOpts = {}): string | number {
		maybeReport(
			'error',
			message,
			typeof opts.description === 'string' ? opts.description : undefined,
			opts.silent
		);
		return sonner.error(message, {
			duration: opts.duration ?? DEFAULTS.errorDuration,
			description: opts.description,
			id: opts.id,
			action: opts.retry ? { label: 'Tekrar dene', onClick: () => void opts.retry?.() } : undefined
		});
	},

	/** Nötr bilgi — mavi, orta (4sn). Error-monitor'a düşmez. */
	info(message: string, opts: SuccessOpts = {}): string | number {
		return sonner.info(message, {
			duration: opts.duration ?? DEFAULTS.infoDuration,
			description: opts.description,
			id: opts.id
		});
	},

	/** Uyarı — sarı/turuncu, orta. Error-monitor'a düşer (silent=true ile opt-out). */
	warning(message: string, opts: WarningOpts = {}): string | number {
		maybeReport(
			'warning',
			message,
			typeof opts.description === 'string' ? opts.description : undefined,
			opts.silent
		);
		return sonner.warning(message, {
			duration: opts.duration ?? DEFAULTS.infoDuration,
			description: opts.description,
			id: opts.id
		});
	},

	/** Sonsuz spinner toast — manuel dismiss veya promise() ile takas için. */
	loading(message: string, opts: Pick<ExternalToast, 'description' | 'id'> = {}): string | number {
		return sonner.loading(message, {
			duration: DEFAULTS.loadingDuration,
			description: opts.description,
			id: opts.id
		});
	},

	/**
	 * Async fetch akışını tek satıra indirir — loading toast otomatik
	 * success/error toast'a takas olur. Hata mesajı için Error.message
	 * fallback'i var; özel mesaj istiyorsan `error` fn versiyonunu kullan.
	 *
	 * @example
	 *   await toast.promise(fetch('/api/x', { method: 'DELETE' }), {
	 *     loading: 'Siliniyor…',
	 *     success: 'Silindi',
	 *     error: 'Silinemedi'
	 *   });
	 */
	async promise<T>(promise: Promise<T>, msgs: PromiseMsgs<T>): Promise<T> {
		const id = sonner.loading(msgs.loading);
		try {
			const data = await promise;
			sonner.success(typeof msgs.success === 'function' ? msgs.success(data) : msgs.success, {
				id,
				duration: DEFAULTS.successDuration
			});
			return data;
		} catch (err) {
			sonner.error(typeof msgs.error === 'function' ? msgs.error(err) : msgs.error, {
				id,
				duration: DEFAULTS.errorDuration
			});
			throw err;
		}
	},

	/** Belirli toast'ı veya tümünü kapat. */
	dismiss(id?: string | number): void {
		sonner.dismiss(id);
	},

	/** Error nesnesinden mesaj çıkarıp toast.error gösterir — catch'lerde tek satır. */
	fromError(err: unknown, fallback = 'İşlem başarısız', opts: ErrorOpts = {}): string | number {
		return this.error(extractMessage(err, fallback), opts);
	}
};

export type Toast = typeof toast;
