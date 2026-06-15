// Ring buffer — son N user action. Hub her capture'ta event.breadcrumbs
// olarak bunun snapshot'ını ekler.

import type { Breadcrumb } from './types';

const MAX = 50;

class BreadcrumbBuffer {
	private buffer: Breadcrumb[] = [];

	add(b: Omit<Breadcrumb, 'timestamp'> & { timestamp?: number }): void {
		this.buffer.push({
			...b,
			timestamp: b.timestamp ?? Date.now()
		});
		if (this.buffer.length > MAX) this.buffer.shift();
	}

	getAll(): Breadcrumb[] {
		return [...this.buffer];
	}

	clear(): void {
		this.buffer = [];
	}
}

export const breadcrumbs = new BreadcrumbBuffer();
