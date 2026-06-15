import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { generateText, stepCountIs } from 'ai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { env } from '$env/dynamic/private';
import { requireCapability } from '$lib/rbac';
import { resolveSkillTools, resolveKnowledgeSkills } from '$lib/server/skills/resolve';
import { writeAgentMemory } from '$lib/server/memory';

export const config = {
	maxDuration: 300
};

/**
 * POST /api/agents/[id]/test-run — Run the agent.
 *
 * Wires the agent's executable skills + MCP connector tools into a
 * Vercel AI SDK generateText() call, prepends knowledge-skill content
 * to the system prompt, then records an episodic memory of the run.
 *
 * Degrades gracefully: if OPENROUTER_API_KEY is missing, returns a 503
 * with a clear message instead of throwing an opaque 500.
 */
export const POST: RequestHandler = async ({ params, request, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:test_run', 'full');

	// Verify agent ownership
	const { data: agent, error: agentError } = await locals.supabase
		.from('agents')
		.select('*')
		.eq('id', params.id)
		.single();

	if (agentError || !agent) throw error(404, 'Agent not found');
	if (agent.user_id !== session.user.id && !agent.is_public) throw error(403, 'Forbidden');

	const body = await request.json().catch(() => null);
	if (!body) throw error(400, 'Invalid request body');

	if (!body.input || typeof body.input !== 'string') {
		throw error(400, 'input is required');
	}

	const apiKey = env.OPENROUTER_API_KEY;
	if (!apiKey) {
		throw error(503, 'OPENROUTER_API_KEY is not set — agent runs are unavailable.');
	}
	const openrouter = createOpenRouter({ apiKey });

	// Resolve tools (executable skills + MCP) and knowledge-skill content in parallel.
	const [tools, knowledge] = await Promise.all([
		resolveSkillTools(locals.supabase, agent.id),
		resolveKnowledgeSkills(locals.supabase, agent.id)
	]);

	const system = knowledge ? `${agent.system_prompt}${knowledge}` : agent.system_prompt;
	const hasTools = Object.keys(tools).length > 0;

	const startTime = Date.now();

	try {
		const result = await generateText({
			model: openrouter.chat(agent.model_id),
			system,
			prompt: body.input,
			maxOutputTokens: agent.max_tokens,
			temperature: agent.temperature,
			...(hasTools ? { tools, stopWhen: stepCountIs(6) } : {})
		});

		const duration_ms = Date.now() - startTime;
		const input_tokens = result.usage?.inputTokens ?? 0;
		const output_tokens = result.usage?.outputTokens ?? 0;

		// Record an episodic memory of the run. Never blocks the response.
		await writeAgentMemory({
			supabase: locals.supabase,
			agentId: agent.id,
			userId: session.user.id,
			scope: 'episodic',
			memoryType: 'general',
			title: body.input.slice(0, 120),
			content: result.text.slice(0, 8000),
			keywords: ['test-run'],
			importance: 4,
			metadata: { duration_ms, input_tokens, output_tokens, model: agent.model_id }
		});

		return json({
			output: result.text,
			token_usage: { input_tokens, output_tokens },
			duration_ms,
			model: agent.model_id
		});
	} catch (err) {
		const message = err instanceof Error ? err.message : 'Unknown error during generation';
		console.error('[agents/test-run] Generation failed:', message);
		throw error(500, 'Test run failed: ' + message);
	}
};
