// Scope — user/tags/extras context'i. Hub global scope tutar, withScope()
// ile geçici override yapılabilir (Sentry pattern).

import type { UserContext } from './types';

export class Scope {
	user?: UserContext;
	tags: Record<string, string> = {};
	extras: Record<string, unknown> = {};
	contexts: Record<string, unknown> = {};

	setUser(user: UserContext | undefined): void {
		this.user = user;
	}

	setTag(key: string, value: string): void {
		this.tags[key] = value;
	}

	setExtra(key: string, value: unknown): void {
		this.extras[key] = value;
	}

	setContext(name: string, ctx: unknown): void {
		this.contexts[name] = ctx;
	}

	clone(): Scope {
		const s = new Scope();
		s.user = this.user ? { ...this.user } : undefined;
		s.tags = { ...this.tags };
		s.extras = { ...this.extras };
		s.contexts = { ...this.contexts };
		return s;
	}
}

export const globalScope = new Scope();
