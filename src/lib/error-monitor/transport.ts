// Event transport — queue + retry + localStorage fallback.
//
// Tasarım:
//   - send(event): in-memory queue'ya ekle, flush() tetikle
//   - flush(): inflight değilse en eski event'i POST et, fail olursa
//     exponential backoff (1s, 2s, 4s, max 3 retry)
//   - 3 retry sonrası fail → localStorage'a backup, sayfa refresh'inde
//     boot sırasında drain edilir
//   - sendBeacon fallback: `pagehide`/`beforeunload` event'inde queue'da
//     event varsa navigator.sendBeacon ile fire-and-forget gönder
//
// Endpoint: POST /api/errors/log (Adım 2'de yazıldı)

import type { ErrorEvent } from './types';

const ENDPOINT = '/api/errors/log';
const LS_KEY = 'em:queue:v1';
const MAX_QUEUE = 30;
const MAX_RETRY = 3;
const RETRY_BACKOFF_MS = [1000, 2000, 4000];

// Modül load anında native fetch'i sakla. Vercel Speed Insights / Analytics
// scriptleri sayfa yüklendikten SONRA window.fetch'i kendi wrapper'ları ile
// override ediyor (CDz3DMf5.js). Bizim transport `window.fetch` çağırırsa
// Vercel'in wrap'inden geçer → bizim endpoint'e ulaşmaz veya farklı yere
// yönlendirilir. Native'i bind'leyip cache'leyince Vercel'in inject'i
// bizi etkilemez. Aynı zamanda error-monitor'un kendi /api/errors/log
// isteğinin fetch breadcrumb wrap'ine düşüp sonsuz döngüye girmesini
// önler (bizim integrations/fetch.ts skip list'i var ama belt+suspenders).
const nativeFetch: typeof fetch | null =
	typeof window !== 'undefined' && typeof window.fetch === 'function'
		? window.fetch.bind(window)
		: typeof globalThis !== 'undefined' && typeof globalThis.fetch === 'function'
			? globalThis.fetch.bind(globalThis)
			: null;

let queue: ErrorEvent[] = [];
let inflight = false;
let initialized = false;

// Circuit breaker — runaway hata döngüsüne (örn chunk-load loop, sonsuz
// rerender hatası) karşı. Dakikada MAX_SENDS_PER_MIN'i aşan event'ler sessizce
// düşer → /api/errors/log flood'u (23K çağrı vakası) engellenir. Server zaten
// fingerprint dedupe yapıyor; patholojik durumda birkaç event kaybı kabul.
const MAX_SENDS_PER_MIN = 100;
let sendWindowStart = 0;
let sendCount = 0;

export function send(event: ErrorEvent): void {
	const now = Date.now();
	if (now - sendWindowStart > 60_000) {
		sendWindowStart = now;
		sendCount = 0;
	}
	if (sendCount >= MAX_SENDS_PER_MIN) return; // devre açık — düş
	sendCount++;

	if (queue.length >= MAX_QUEUE) {
		// Buffer dolduysa en eski event'i at — son hataları kaybetmeyelim.
		queue.shift();
	}
	queue.push(event);
	void flush();
}

async function flush(): Promise<void> {
	if (inflight || queue.length === 0) return;
	if (!nativeFetch) return; // server-side import edildiyse no-op
	const event = queue[0];
	inflight = true;

	let attempt = 0;
	let success = false;
	while (attempt < MAX_RETRY && !success) {
		try {
			const res = await nativeFetch(ENDPOINT, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(event),
				// Kullanıcı sayfadan ayrılırsa request iptal olmasın
				keepalive: true
			});
			if (res.ok) {
				success = true;
				break;
			}
			// 429 / 5xx — retry
			if (res.status === 429 || res.status >= 500) {
				await delay(RETRY_BACKOFF_MS[attempt]);
				attempt++;
				continue;
			}
			// 4xx (bad request, unauthorized) — drop event
			success = true; // queue'dan at, retry yok
			break;
		} catch {
			await delay(RETRY_BACKOFF_MS[attempt]);
			attempt++;
		}
	}

	if (success) {
		queue.shift();
	} else {
		// 3 retry sonrası fail — localStorage'a backup, queue'dan at
		queue.shift();
		backupToLocalStorage(event);
	}

	inflight = false;

	// Bir sonraki event varsa devam
	if (queue.length > 0) {
		void flush();
	} else {
		// Tüm batch bitti — localStorage backup'ı temizle
		flushLocalStorageBackup();
	}
}

function delay(ms: number): Promise<void> {
	return new Promise((r) => setTimeout(r, ms));
}

function backupToLocalStorage(event: ErrorEvent): void {
	if (typeof localStorage === 'undefined') return;
	try {
		const raw = localStorage.getItem(LS_KEY);
		const stash = raw ? (JSON.parse(raw) as ErrorEvent[]) : [];
		stash.push(event);
		// Max 20 backup — disk'i şişirmesin
		if (stash.length > 20) stash.shift();
		localStorage.setItem(LS_KEY, JSON.stringify(stash));
	} catch {
		// Quota / parse fail — sessizce ignore
	}
}

function flushLocalStorageBackup(): void {
	if (typeof localStorage === 'undefined') return;
	try {
		const raw = localStorage.getItem(LS_KEY);
		if (!raw) return;
		const stash = JSON.parse(raw) as ErrorEvent[];
		if (!Array.isArray(stash) || stash.length === 0) {
			localStorage.removeItem(LS_KEY);
			return;
		}
		// Backup'ı queue'ya geri yükle ve LS'i temizle
		localStorage.removeItem(LS_KEY);
		for (const e of stash) queue.push(e);
		void flush();
	} catch {
		try {
			localStorage.removeItem(LS_KEY);
		} catch {
			/* best-effort, ignore */
		}
	}
}

/**
 * Sayfa kapanırken kalan event'leri navigator.sendBeacon ile fire-and-forget.
 * Browser request'i background'da göndermeyi garantiler (keepalive de yapar
 * ama beacon daha geniş destekli).
 */
export function flushSync(): void {
	if (typeof navigator === 'undefined' || !navigator.sendBeacon) return;
	if (queue.length === 0) return;
	for (const event of queue) {
		try {
			const blob = new Blob([JSON.stringify(event)], { type: 'application/json' });
			navigator.sendBeacon(ENDPOINT, blob);
		} catch {
			// sendBeacon fail — son çare, ignore
		}
	}
	queue = [];
}

/**
 * Boot — sayfa açılışında çağrılır. localStorage'da backup varsa drain
 * et + pagehide listener kur.
 */
export function initTransport(): void {
	if (initialized) return;
	initialized = true;
	if (typeof window === 'undefined') return;

	// LocalStorage backup'ı çek
	flushLocalStorageBackup();

	// Sayfa kapanırken kalan queue'yu beacon ile gönder
	window.addEventListener('pagehide', flushSync);
	// iOS Safari beforeunload pagehide'a ek olarak çağrılıyor
	window.addEventListener('beforeunload', flushSync);
}
