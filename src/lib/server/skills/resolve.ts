// ─── Skill + MCP Tools Resolver ─────────────────────────────────────────────
//
// Three skill/tool sources merged for each agent:
//
//   1. Executable skills (agent_skills where skill_type='executable')
//      → SKILL_CATALOG executors (web_search, supabase_query)
//      → Become Vercel AI SDK tool() objects
//
//   2. Knowledge skills (agent_skills where skill_type='knowledge')
//      → Markdown instructions from agent_skill_definitions table
//      → Injected into agent's system prompt (NOT as tools)
//
//   3. MCP connectors (agent_connectors type=mcp_server)
//      → Auto-discovered tools from MCP servers
//      → Become Vercel AI SDK tool objects
//
// Executable + MCP → generateText({ tools })
// Knowledge → prepended to system prompt as context

import type { SupabaseClient } from '@supabase/supabase-js';
import { tool, type Tool } from 'ai';
import { getSkillByKey } from '$lib/server/skill-catalog';
import { getSkillExecutor } from './executors';
import { resolveMCPTools } from '$lib/server/connectors/resolve';

/**
 * Resolve ALL available tools for an agent — executable skills + MCP tools.
 * Knowledge skills are NOT included here (use resolveKnowledgeSkills instead).
 */
export async function resolveSkillTools(
	supabase: SupabaseClient,
	agentId: string
): Promise<Record<string, Tool>> {
	const [skillTools, mcpTools] = await Promise.all([
		resolveExecutableSkills(supabase, agentId),
		resolveMCPTools(supabase, agentId)
	]);

	return { ...mcpTools, ...skillTools };
}

/**
 * Resolve knowledge skills for an agent — returns markdown content
 * to be injected into the agent's system prompt.
 *
 * Knowledge skills teach the agent HOW to use MCP tools (the "recipe"),
 * while the MCP tools themselves are the "instruments".
 */
export async function resolveKnowledgeSkills(
	supabase: SupabaseClient,
	agentId: string
): Promise<string | null> {
	const { data: skills } = await supabase
		.from('agent_skills')
		.select('skill_definition_id')
		.eq('agent_id', agentId)
		.eq('is_enabled', true)
		.eq('skill_type', 'knowledge')
		.not('skill_definition_id', 'is', null);

	if (!skills || skills.length === 0) return null;

	const defIds = skills.map((s) => s.skill_definition_id).filter((id): id is string => id !== null);

	if (defIds.length === 0) return null;

	const { data: definitions } = await supabase
		.from('agent_skill_definitions')
		.select('name, content')
		.in('id', defIds);

	if (!definitions || definitions.length === 0) return null;

	const sections = definitions.map((d) => `## Skill: ${d.name}\n\n${d.content}`);

	return `\n\n# Agent Skills (Knowledge & Instructions)\n\n${sections.join('\n\n---\n\n')}`;
}

/**
 * Resolve executable skills from the agent_skills table into Vercel AI SDK Tool objects.
 */
async function resolveExecutableSkills(
	supabase: SupabaseClient,
	agentId: string
): Promise<Record<string, Tool>> {
	const { data: skills } = await supabase
		.from('agent_skills')
		.select('skill_key, config, is_enabled')
		.eq('agent_id', agentId)
		.eq('is_enabled', true)
		.eq('skill_type', 'executable');

	if (!skills || skills.length === 0) return {};

	const tools: Record<string, Tool> = {};

	for (const skill of skills) {
		if (!skill.skill_key) continue;
		const definition = getSkillByKey(skill.skill_key);
		if (!definition) continue;

		const executor = getSkillExecutor(skill.skill_key);
		if (!executor) continue;

		tools[skill.skill_key] = tool({
			description: definition.description,
			inputSchema: definition.inputSchema,
			execute: async (input) => {
				return executor(input, {
					supabase,
					agentId,
					config: (skill.config as Record<string, unknown>) ?? {}
				});
			}
		});
	}

	return tools;
}
