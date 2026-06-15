// error.stack string → StackFrame[] — Sentry'nin stacktrace-parser pattern'i.
// Chrome/Firefox/Safari farklı format; üçünü de destekleriz.
//
// in_app heuristic: frame file URL'i appOrigin ile başlıyorsa (Vercel
// hostname veya localhost) ve `node_modules`/_app/immutable/ değilse =
// in_app. Aksi vendor.

import type { StackFrame } from './types';

// Chrome:  "    at functionName (https://app/file.js:10:5)"
// Chrome:  "    at https://app/file.js:10:5"  (anon)
// Firefox: "functionName@https://app/file.js:10:5"
// Safari:  "functionName@https://app/file.js:10:5"

const CHROME_FRAME = /^\s*at\s+(?:(.+?)\s+\()?(.+?):(\d+):(\d+)\)?$/;
const GECKO_FRAME = /^(.*?)@(.+?):(\d+):(\d+)$/;

export function parseStack(error: unknown, appOrigin?: string): StackFrame[] {
	if (!error || typeof error !== 'object') return [];
	const stack = (error as { stack?: string }).stack;
	if (typeof stack !== 'string') return [];

	const lines = stack.split('\n').slice(1, 30); // İlk satır mesaj; max 30 frame
	const frames: StackFrame[] = [];

	for (const raw of lines) {
		const trimmed = raw.trim();
		if (!trimmed) continue;

		let m = CHROME_FRAME.exec(trimmed);
		let fn: string | undefined;
		let file: string | undefined;
		let line: number | undefined;
		let col: number | undefined;

		if (m) {
			fn = m[1] || undefined;
			file = m[2];
			line = parseInt(m[3], 10);
			col = parseInt(m[4], 10);
		} else if ((m = GECKO_FRAME.exec(trimmed))) {
			fn = m[1] || undefined;
			file = m[2];
			line = parseInt(m[3], 10);
			col = parseInt(m[4], 10);
		} else {
			continue;
		}

		frames.push({
			file,
			line: Number.isFinite(line) ? line : undefined,
			col: Number.isFinite(col) ? col : undefined,
			function: fn,
			in_app: isInApp(file, appOrigin)
		});
	}
	return frames;
}

function isInApp(file: string | undefined, appOrigin?: string): boolean {
	if (!file) return false;
	// node_modules / vendor chunk → false
	if (/node_modules|_app\/immutable\/(chunks|nodes\/vendor)/.test(file)) return false;
	if (!appOrigin) return true;
	// Hostname match
	try {
		const url = new URL(file);
		return url.origin === appOrigin;
	} catch {
		// Relative path veya parse fail — varsay in_app
		return true;
	}
}

/** İlk in-app frame'i bul (fingerprint için en yararlı). */
export function firstInAppFrame(frames: StackFrame[]): StackFrame | undefined {
	return frames.find((f) => f.in_app) ?? frames[0];
}
