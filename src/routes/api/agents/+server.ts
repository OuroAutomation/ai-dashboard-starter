import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';
import { requireCapability } from '$lib/rbac';
import type { AgentType } from '$lib/types/agent';

function slugify(name: string): string {
	return name
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9\s-]/g, '')
		.replace(/\s+/g, '-')
		.replace(/-+/g, '-');
}

/** GET /api/agents — List agents (user's own + public) */
export const GET: RequestHandler = async ({ locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const { data, error: dbError } = await locals.supabase
		.from('agents')
		.select('*, skills:agent_skills(count), connectors:agent_connectors(count)')
		.or(`user_id.eq.${session.user.id},is_public.eq.true`)
		.eq('is_archived', false)
		.order('created_at', { ascending: false });

	if (dbError) {
		console.error('[agents/API] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data);
};

/** POST /api/agents — Create agent */
export const POST: RequestHandler = async ({ request, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');
	requireCapability(locals, 'action:agents:create', 'full');

	const body = await request.json().catch(() => null);
	if (!body) throw error(400, 'Invalid request body');

	if (!body.name || typeof body.name !== 'string' || body.name.trim().length === 0) {
		throw error(400, 'name is required');
	}
	if (!body.system_prompt || typeof body.system_prompt !== 'string') {
		throw error(400, 'system_prompt is required');
	}

	const slug = slugify(body.name);
	if (!slug) throw error(400, 'name must contain at least one alphanumeric character');

	const { data, error: dbError } = await locals.supabase
		.from('agents')
		.insert({
			user_id: session.user.id,
			name: body.name.trim(),
			slug,
			description: body.description ?? null,
			type: (body.type as AgentType) ?? 'custom',
			avatar_emoji: body.avatar_emoji ?? '🤖',
			system_prompt: body.system_prompt,
			model_provider: body.model_provider ?? 'openrouter',
			model_id: body.model_id ?? 'anthropic/claude-sonnet-4-6',
			max_tokens: body.max_tokens ?? 8192,
			temperature: body.temperature ?? 0.7,
			output_schema: body.output_schema ?? null,
			kind: body.kind ?? 'custom',
			metadata: body.metadata ?? {}
		})
		.select()
		.single();

	if (dbError) {
		console.error('[agents/API] DB error:', dbError.message);
		throw error(500, 'Internal server error');
	}

	return json(data, { status: 201 });
};
