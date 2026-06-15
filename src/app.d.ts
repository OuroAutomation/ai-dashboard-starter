import type { Session, SupabaseClient, User } from '@supabase/supabase-js';
import type { FeatureSlug } from '$lib/features';
import type { CapabilityLevel } from '$lib/capabilities';

declare global {
	namespace App {
		interface Locals {
			supabase: SupabaseClient;
			safeGetSession: () => Promise<{ session: Session | null; user: User | null }>;
			session: Session | null;
			user: User | null;
			role?: string | null;
			features?: Set<FeatureSlug>;
			// RBAC v2 — capability map. Superadmin için boş (can() bypass eder).
			capabilities?: Map<string, CapabilityLevel>;
		}
		interface PageData {
			session: Session | null;
			user: User | null;
			supabase?: SupabaseClient;
			role?: string | null;
			features?: FeatureSlug[];
			// RBAC v2 — capability snapshot (Map → Record JSON serialize için).
			capabilities?: Record<string, CapabilityLevel>;
		}
		interface Error {
			message: string;
			errorId?: string;
		}
		// interface Platform {}
	}
}

export {};
