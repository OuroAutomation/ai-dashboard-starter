// ─── Skill Executor Types ───────────────────────────────────────────────────

import type { SupabaseClient } from '@supabase/supabase-js';

export type SkillContext = {
	supabase: SupabaseClient;
	agentId: string;
	config: Record<string, unknown>;
};

export type SkillExecutor = (input: unknown, ctx: SkillContext) => Promise<unknown>;
