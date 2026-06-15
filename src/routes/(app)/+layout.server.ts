import { redirect } from '@sveltejs/kit';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = async ({ locals }) => {
	// Auth gate — hooks.server.ts zaten /login'e yönlendiriyor ama (app)
	// shell'i de defense-in-depth için kendi guard'ını koyar.
	if (!locals.session) {
		redirect(303, '/login');
	}

	// Role, features ve capabilities request başına 1 kez hooks'ta yüklenir.
	// Map → Record (PageData JSON serializable olmalı).
	const capabilities = locals.capabilities ? Object.fromEntries(locals.capabilities.entries()) : {};

	return {
		session: locals.session,
		user: locals.user,
		role: locals.role ?? null,
		features: locals.features ? [...locals.features] : [],
		capabilities
	};
};
