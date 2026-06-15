// ─── Web Search Skill Executor ──────────────────────────────────────────────
//
// Uses Tavily Search API — purpose-built for AI agents. Returns structured
// results with title, url, content, and relevance score.
//
// Resolution order:
//   1. Agent connector of type rest_api matching "tavily" or "search" → use it
//   2. TAVILY_API_KEY env var → direct Tavily API call
//   3. If neither → return helpful error (no silent fallback to inferior APIs)

import type { SkillContext } from './types';
import { resolveConnector, callConnector } from '$lib/server/connectors/resolve';
import { env } from '$env/dynamic/private';

type WebSearchInput = {
	query: string;
	num_results?: number;
};

type SearchResult = {
	title: string;
	url: string;
	snippet: string;
	score?: number;
};

/**
 * Searches the web via Tavily Search API.
 * Never throws — returns an error message in the results array on failure.
 */
export async function executeWebSearch(
	input: unknown,
	ctx: SkillContext
): Promise<{ results: SearchResult[] }> {
	const { query, num_results = 5 } = input as WebSearchInput;

	try {
		// 1. Try connector-based search (agent may have a custom Tavily key or alt provider)
		const connector = await resolveConnector(ctx.supabase, ctx.agentId, 'rest_api', 'tavily');
		if (connector) {
			const raw = await callConnector(connector, {
				query,
				max_results: num_results,
				search_depth: 'basic',
				include_answer: true
			});
			if (raw && typeof raw === 'object' && !('error' in raw)) {
				return normalizeTavilyResponse(raw, num_results);
			}
		}

		// 2. Direct Tavily API call via env var
		const apiKey = env.TAVILY_API_KEY;
		if (!apiKey) {
			return {
				results: [
					{
						title: 'Web search unavailable',
						url: '',
						snippet:
							'TAVILY_API_KEY is not set and no search connector is configured for this agent. Add the env var or attach a rest_api connector named "tavily".'
					}
				]
			};
		}

		const res = await fetch('https://api.tavily.com/search', {
			method: 'POST',
			headers: {
				'Content-Type': 'application/json'
			},
			body: JSON.stringify({
				api_key: apiKey,
				query,
				max_results: num_results,
				search_depth: 'basic',
				include_answer: true,
				include_raw_content: false
			}),
			signal: AbortSignal.timeout(15_000)
		});

		if (!res.ok) {
			const text = await res.text().catch(() => '');
			return {
				results: [
					{
						title: 'Tavily search error',
						url: '',
						snippet: `HTTP ${res.status}: ${text.slice(0, 200)}`
					}
				]
			};
		}

		const data = (await res.json()) as Record<string, unknown>;
		return normalizeTavilyResponse(data, num_results);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		return { results: [{ title: 'Search failed', url: '', snippet: message }] };
	}
}

/**
 * Normalize Tavily API response into our SearchResult shape.
 *
 * Tavily response shape:
 * {
 *   answer: "string — AI-generated summary",
 *   results: [{ title, url, content, score, raw_content }],
 *   query: "original query"
 * }
 */
function normalizeTavilyResponse(raw: unknown, limit: number): { results: SearchResult[] } {
	const obj = raw as Record<string, unknown>;
	const results: SearchResult[] = [];

	// Include the AI-generated answer as the first result if available
	if (obj.answer && typeof obj.answer === 'string' && obj.answer.length > 0) {
		results.push({
			title: 'Tavily AI Summary',
			url: '',
			snippet: obj.answer,
			score: 1.0
		});
	}

	// Parse individual results
	const items = Array.isArray(obj.results) ? obj.results : [];
	for (const item of items) {
		if (results.length >= limit) break;
		if (item && typeof item === 'object') {
			const r = item as Record<string, unknown>;
			results.push({
				title: String(r.title ?? ''),
				url: String(r.url ?? ''),
				snippet: String(r.content ?? r.snippet ?? ''),
				score: typeof r.score === 'number' ? r.score : undefined
			});
		}
	}

	if (results.length === 0) {
		results.push({
			title: 'No results',
			url: '',
			snippet: `Tavily returned no results for the query.`
		});
	}

	return { results };
}
