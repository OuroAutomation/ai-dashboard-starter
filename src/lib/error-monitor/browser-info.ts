// User agent + runtime context. Hata aldığı anda kullanıcının ortamı:
// hangi browser/OS, hangi network (4g/3g/wifi), session ne kadar açık,
// tab arka planda mı, memory ne durumda (Chrome).

export type BrowserInfo = {
	browser?: string; // "Chrome 125"
	os?: string; // "macOS 14.5"
	viewport?: string; // "1440x900"
	network?: string; // "4g" | "wifi" | "slow-2g" | "offline"
	tab_visible?: boolean; // false → arka planda iken hata oldu
	session_age_ms?: number; // sayfa açılışından bu yana ms
	memory_mb?: number; // Chrome: heap usage (memory leak detect)
};

// Sayfa açılış zamanı — module-level, sayfa yaşadığı sürece sabit.
const SESSION_START = typeof window !== 'undefined' ? Date.now() : 0;

export function getBrowserInfo(): BrowserInfo {
	if (typeof window === 'undefined' || typeof navigator === 'undefined') {
		return {};
	}
	const ua = navigator.userAgent;
	return {
		browser: parseBrowser(ua),
		os: parseOS(ua),
		viewport: `${window.innerWidth}x${window.innerHeight}`,
		network: getNetworkInfo(),
		tab_visible:
			typeof document !== 'undefined' ? document.visibilityState === 'visible' : undefined,
		session_age_ms: Date.now() - SESSION_START,
		memory_mb: getMemoryMB()
	};
}

function parseBrowser(ua: string): string {
	const matchers: Array<[RegExp, string]> = [
		[/Edg\/([\d.]+)/, 'Edge'],
		[/OPR\/([\d.]+)/, 'Opera'],
		[/Firefox\/([\d.]+)/, 'Firefox'],
		[/Chrome\/([\d.]+)/, 'Chrome'],
		[/Version\/([\d.]+).*Safari/, 'Safari'],
		[/Safari\/([\d.]+)/, 'Safari']
	];
	for (const [re, name] of matchers) {
		const m = ua.match(re);
		if (m) return `${name} ${m[1].split('.')[0]}`;
	}
	return 'Unknown';
}

function parseOS(ua: string): string {
	if (/Windows NT 10/.test(ua)) return 'Windows 10/11';
	if (/Windows NT (\d+\.\d+)/.test(ua)) return 'Windows ' + RegExp.$1;
	const macMatch = ua.match(/Mac OS X (\d+[._]\d+(?:[._]\d+)?)/);
	if (macMatch) return 'macOS ' + macMatch[1].replace(/_/g, '.');
	const iosMatch = ua.match(/iPhone OS (\d+[_.]\d+(?:[_.]\d+)?)/);
	if (iosMatch) return 'iOS ' + iosMatch[1].replace(/_/g, '.');
	const androidMatch = ua.match(/Android (\d+(?:\.\d+)?)/);
	if (androidMatch) return 'Android ' + androidMatch[1];
	if (/Linux/.test(ua)) return 'Linux';
	return 'Unknown';
}

// navigator.connection — Chrome/Edge/Opera destekli, Safari/Firefox YOK.
// onLine: tüm browser'lar. Offline ise effectiveType undefined → 'offline'.
function getNetworkInfo(): string | undefined {
	if (typeof navigator === 'undefined') return undefined;
	if ('onLine' in navigator && !navigator.onLine) return 'offline';
	type ConnLike = { effectiveType?: string; type?: string };
	const conn = (navigator as unknown as { connection?: ConnLike }).connection;
	if (!conn) return undefined;
	return conn.effectiveType ?? conn.type;
}

// performance.memory — sadece Chrome (Performance.memory deprecated ama
// hala çalışıyor). MB cinsinden heap kullanımı; memory leak detection için.
function getMemoryMB(): number | undefined {
	if (typeof performance === 'undefined') return undefined;
	const perfWithMemory = performance as unknown as {
		memory?: { usedJSHeapSize: number };
	};
	const used = perfWithMemory.memory?.usedJSHeapSize;
	if (typeof used !== 'number') return undefined;
	return Math.round(used / (1024 * 1024));
}
