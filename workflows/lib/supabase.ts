// Workflow-side Supabase admin client.
//
// Workflows run outside the request lifecycle (no cookies / no RLS session),
// so they use the service-role key. NEVER expose this client to the browser.
// Credentials are passed INTO the workflow as plain string args (see
// example-pipeline.ts) so the durable engine can serialize each step's inputs.

import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export function createWorkflowSupabase(url: string, serviceRoleKey: string): SupabaseClient {
	return createClient(url, serviceRoleKey, {
		auth: { autoRefreshToken: false, persistSession: false }
	});
}
