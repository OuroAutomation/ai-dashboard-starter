// Client-side PII scrubbing — server endpoint de aynı regex'i tekrar
// uygular (defense-in-depth). Burada öncelikle bandwidth tasarrufu +
// gizli bilgi network'e hiç gitmesin diye yapıyoruz.

const SENSITIVE_KEY = /pass(word)?|secret|token|api[_-]?key|auth|cookie|bearer|session/i;

export function scrub(value: unknown, depth = 0): unknown {
	if (depth > 6) return '[MaxDepth]';
	if (value === null || value === undefined) return value;
	if (typeof value === 'string') return scrubString(value);
	if (typeof value !== 'object') return value;
	if (Array.isArray(value)) return value.map((v) => scrub(v, depth + 1));
	const out: Record<string, unknown> = {};
	for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
		out[k] = SENSITIVE_KEY.test(k) ? '[Filtered]' : scrub(v, depth + 1);
	}
	return out;
}

function scrubString(s: string): string {
	if (s.length < 32) return s;
	return s.replace(/(Bearer\s+)[A-Za-z0-9._-]+/gi, '$1[Filtered]');
}
