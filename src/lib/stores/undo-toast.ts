// Undo toast — global store for "30 sn Geri Al" notifications.
//
// Bir aksiyon başarılı olduğunda UI bu store'a bir toast push'lar. UndoToast
// component'i bunu render eder: 30 sn countdown + "Geri Al" butonu. User
// tıklarsa revert endpoint çağrılır.
//
// Kullanım (action handler'da):
//   import { showUndoToast } from '$lib/stores/undo-toast';
//   showUndoToast({
//     id: row.id,
//     label: 'Kayıt silindi',
//     revertUrl: `/api/items/${row.id}/restore`,
//     revertBody: { audit_id },
//     onReverted: () => { /* UI state'i eski haline döndür */ }
//   });
//
// Toast tek seferde 1 tane gösterir (yeni gelirse eskiyi değiştirir).
// Sebep: undo butonu ekran köşesinde, çoklu toast yığılırsa karışır.

import { writable, get } from 'svelte/store';

export interface UndoToastEntry {
	/** Aksiyona konu olan kaydın id'si (UI tarafı için). */
	id: string;
	/** Toast'ta gösterilen mesaj. */
	label: string;
	/** "Geri Al" tıklanınca POST edilecek endpoint. */
	revertUrl: string;
	/** Revert isteğinin gövdesi (JSON). */
	revertBody?: Record<string, unknown>;
	/** Auto-dismiss zamanı (epoch ms). showUndoToast hesaplar. */
	expires_at: number;
	/** Revert başarılıysa çağrılır — UI'yı eski state'e döndür. */
	onReverted: () => void;
}

const TOAST_DURATION_MS = 30_000;

export const undoToast = writable<UndoToastEntry | null>(null);

export function showUndoToast(params: Omit<UndoToastEntry, 'expires_at'>): void {
	undoToast.set({
		...params,
		expires_at: Date.now() + TOAST_DURATION_MS
	});
}

export function dismissUndoToast(): void {
	undoToast.set(null);
}

/**
 * "Geri Al" tıklanınca: revert endpoint'i çağır, başarılıysa onReverted'i
 * tetikle ve toast'i kapat. Hata durumunda toast'i kapat ama onReverted
 * çağırma (UI eski state'e dönmesin, revert başarısız oldu).
 */
export async function triggerRevert(): Promise<{ ok: boolean; error?: string }> {
	const entry = get(undoToast);
	if (!entry) return { ok: false, error: 'no active toast' };

	try {
		const res = await fetch(entry.revertUrl, {
			method: 'POST',
			headers: { 'Content-Type': 'application/json' },
			body: JSON.stringify(entry.revertBody ?? {})
		});
		const json = (await res.json().catch(() => ({}))) as { message?: string };
		if (!res.ok) {
			return { ok: false, error: json.message ?? `HTTP ${res.status}` };
		}
		entry.onReverted();
		dismissUndoToast();
		return { ok: true };
	} catch (e) {
		return { ok: false, error: (e as Error).message ?? 'network error' };
	}
}
