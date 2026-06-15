// Slack request signing verification.
// Slack her interactivity / event request'ine 2 header ekler:
//   X-Slack-Request-Timestamp  — Unix seconds (5dk pencere, replay attack
//                                önlemi)
//   X-Slack-Signature          — v0=<HMAC_SHA256(signing_secret, "v0:" +
//                                timestamp + ":" + raw_body)>
//
// HMAC compare constant-time (timing attack önlemi).
// Docs: https://api.slack.com/authentication/verifying-requests-from-slack

import { createHmac, timingSafeEqual } from 'crypto';
import { env } from '$env/dynamic/private';

const SIGNATURE_VERSION = 'v0';
const MAX_AGE_SEC = 5 * 60; // Slack önerisi 5dk

export type VerifyResult = { ok: true } | { ok: false; reason: string };

/**
 * Slack request signature verify. rawBody mutlaka request.text() ile alınmış
 * orijinal body string olmalı (JSON.parse ile değil — re-stringify farklı çıkar).
 */
export function verifySlackSignature(opts: {
	rawBody: string;
	timestamp: string | null;
	signature: string | null;
}): VerifyResult {
	const secret = env.SLACK_SIGNING_SECRET;
	if (!secret) return { ok: false, reason: 'no_signing_secret' };
	if (!opts.timestamp || !opts.signature) return { ok: false, reason: 'missing_headers' };

	const ts = parseInt(opts.timestamp, 10);
	if (!Number.isFinite(ts)) return { ok: false, reason: 'bad_timestamp' };

	const ageSec = Math.abs(Math.floor(Date.now() / 1000) - ts);
	if (ageSec > MAX_AGE_SEC) return { ok: false, reason: 'stale_timestamp' };

	const baseString = `${SIGNATURE_VERSION}:${opts.timestamp}:${opts.rawBody}`;
	const expected =
		`${SIGNATURE_VERSION}=` + createHmac('sha256', secret).update(baseString).digest('hex');

	// Constant-time compare
	const expectedBuf = Buffer.from(expected);
	const providedBuf = Buffer.from(opts.signature);
	if (expectedBuf.length !== providedBuf.length) return { ok: false, reason: 'length_mismatch' };
	if (!timingSafeEqual(expectedBuf, providedBuf))
		return { ok: false, reason: 'signature_mismatch' };

	return { ok: true };
}
