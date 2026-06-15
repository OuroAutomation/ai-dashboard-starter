import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	// Role, features ve capabilities hooks.server.ts'te (featureLoadHandle)
	// request başına 1 kez yüklenir. Burada locals'tan okumak DB round-trip
	// tekrarını engeller.
	//
	// Capabilities Map → Record (PageData JSON serializable olmalı).
	// Client tarafında Sidebar bu Record'tan okuyup nav görünürlüğünü filtreler.
	const capabilities = locals.capabilities ? Object.fromEntries(locals.capabilities.entries()) : {};

	return {
		session: locals.session,
		user: locals.user,
		role: locals.role ?? null,
		features: locals.features ? [...locals.features] : [],
		capabilities
	};
};
