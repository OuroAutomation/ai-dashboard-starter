// Shared Bearer CRON_SECRET verifier for Vercel cron endpoints.
//
// Uses node:crypto.timingSafeEqual so random Bearer probes don't leak
// the secret byte-by-byte via === early-exit. Network jitter usually
// hides this in practice, but the constant-time compare is trivial
// and removes the class of risk entirely.
//
// Usage:
//   if (!isValidCronAuth(request.headers.get('authorization'))) {
//     return json({ error: 'Unauthorized' }, { status: 401 });
//   }

import { timingSafeEqual } from 'node:crypto';
import { env } from '$env/dynamic/private';

export function isValidCronAuth(authHeader: string | null): boolean {
	const secret = env.CRON_SECRET;
	if (!secret) return false;

	const expected = `Bearer ${secret}`;
	if (!authHeader) return false;

	const a = Buffer.from(authHeader);
	const b = Buffer.from(expected);
	if (a.length !== b.length) return false;

	return timingSafeEqual(a, b);
}
