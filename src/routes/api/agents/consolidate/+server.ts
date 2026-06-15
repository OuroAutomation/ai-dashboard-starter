import { json, error } from '@sveltejs/kit';
import type { RequestHandler } from './$types';
import { generateText } from 'ai';
import { createOpenRouter } from '@openrouter/ai-sdk-provider';
import { env } from '$env/dynamic/private';
import { requireCapability } from '$lib/rbac';

export const config = {
	maxDuration: 300
};

const MAX_EPISODIC_PER_AGENT = 5;
const CONSOLIDATOR_MODEL = 'anthropic/claude-haiku-4.5';

const CONSOLIDATOR_SYSTEM = `You are a memory consolidation agent. You receive a batch of an agent's
older episodic memories (individual run records) and distil them into durable
semantic knowledge. Extract recurring patterns, preferences, and lessons.
Respond with 2-4 concise bullet points in DO / DON'T / PATTERN format.
Be specific and actionable. Do not invent facts not present in the input.`;

type ConsolidationResult = {
	slug: string;
	name: string;
	episodic_before: number;
	consolidated: number;
	kept: number;
	semantic_created: boolean;
};

/**
 * POST /api/agents/consolidate — Memory consolidation.
 *
 * Genericized vs source: the source ran this as a Vercel Workflow that
 * required an admin user + a `cf-memory-consolidator` agent row. Here it
 * runs synchronously over the CALLER'S OWN agents using OpenRouter
 * directly. For each agent with > MAX_EPISODIC_PER_AGENT episodic
 * memories, the oldest overflow is summarised into one semantic memory
 * and then deleted. Degrades gracefully if OPENROUTER_API_KEY is missing.
 */
export const POST: RequestHandler = async ({ locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:consolidate', 'full');

	const apiKey = env.OPENROUTER_API_KEY;
	if (!apiKey) {
		throw error(503, 'OPENROUTER_API_KEY is not set — consolidation is unavailable.');
	}
	const openrouter = createOpenRouter({ apiKey });

	const supabase = locals.supabase;
	const userId = session.user.id;

	// Caller's own, non-archived agents.
	const { data: agents } = await supabase
		.from('agents')
		.select('id, slug, name')
		.eq('user_id', userId)
		.eq('is_archived', false);

	if (!agents || agents.length === 0) {
		return json({ data: { results: [], message: 'No agents to consolidate' } });
	}

	const results: ConsolidationResult[] = [];

	for (const agent of agents) {
		const { data: episodics } = await supabase
			.from('agent_memories')
			.select('id, title, content')
			.eq('agent_id', agent.id)
			.eq('scope', 'episodic')
			.order('created_at', { ascending: false });

		const before = episodics?.length ?? 0;

		if (!episodics || before <= MAX_EPISODIC_PER_AGENT) {
			results.push({
				slug: agent.slug,
				name: agent.name,
				episodic_before: before,
				consolidated: 0,
				kept: before,
				semantic_created: false
			});
			continue;
		}

		const toKeep = episodics.slice(0, MAX_EPISODIC_PER_AGENT);
		const toConsolidate = episodics.slice(MAX_EPISODIC_PER_AGENT);

		const summaryInput = toConsolidate
			.map((m) => `[${m.title}]: ${(m.content ?? '').slice(0, 300)}`)
			.join('\n');

		let summary = '';
		try {
			const llmResult = await generateText({
				model: openrouter.chat(CONSOLIDATOR_MODEL),
				system: CONSOLIDATOR_SYSTEM,
				prompt: `Target agent: ${agent.slug} (${agent.name})\nEpisodic memories to consolidate (${toConsolidate.length} entries):\n\n${summaryInput.slice(0, 4000)}\n\nRespond with 2-4 bullet points. DO/DON'T/PATTERN format.`,
				maxOutputTokens: 1024,
				temperature: 0.3
			});
			summary = llmResult.text.trim();
		} catch (err) {
			console.error(`[consolidate] LLM failed for ${agent.slug}:`, err);
		}

		if (summary.length < 10) {
			results.push({
				slug: agent.slug,
				name: agent.name,
				episodic_before: before,
				consolidated: 0,
				kept: toKeep.length,
				semantic_created: false
			});
			continue;
		}

		await supabase.from('agent_memories').insert({
			agent_id: agent.id,
			user_id: userId,
			scope: 'semantic',
			memory_type: 'insight',
			title: `Consolidated learnings (${toConsolidate.length} episodes)`.slice(0, 200),
			content: summary.slice(0, 8000),
			keywords: ['consolidated', agent.slug],
			importance: 7,
			metadata: {}
		});

		const idsToDelete = toConsolidate.map((m) => m.id);
		await supabase.from('agent_memories').delete().in('id', idsToDelete);

		results.push({
			slug: agent.slug,
			name: agent.name,
			episodic_before: before,
			consolidated: toConsolidate.length,
			kept: toKeep.length,
			semantic_created: true
		});
	}

	return json({ data: results });
};
