import type { RequestHandler } from './$types';
import { json, error } from '@sveltejs/kit';

// Skill definition validasyon kuralları — RLS ile uyumlu.
// Insert: any authenticated user (RLS: with check (true)).
// Update/Delete: sadece creator + non-system (`auth.uid() = created_by and is_system = false`).

const ALLOWED_CATEGORIES = new Set(['generation', 'analysis', 'search', 'data', 'general']);

const SLUG_RE = /^[a-z0-9][a-z0-9-]{2,63}$/;

function normalizeSlug(input: string): string {
	return input
		.toLowerCase()
		.trim()
		.replace(/[^a-z0-9-]+/g, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 64);
}

/** POST /api/agents/skill-definitions — Create a new knowledge skill definition */
export const POST: RequestHandler = async ({ request, locals }) => {
	const { session } = await locals.safeGetSession();
	if (!session) throw error(401, 'Unauthorized');

	const body = await request.json().catch(() => null);
	if (!body || typeof body !== 'object') {
		throw error(400, 'Invalid request body');
	}

	const name = typeof body.name === 'string' ? body.name.trim() : '';
	const description = typeof body.description === 'string' ? body.description.trim() : '';
	const category = typeof body.category === 'string' ? body.category : 'general';
	const icon = typeof body.icon === 'string' && body.icon.length > 0 ? body.icon : 'Sparkles';
	const content = typeof body.content === 'string' ? body.content : '';
	const isPublic = body.is_public !== false; // default true
	const slugInput = typeof body.slug === 'string' && body.slug.length > 0 ? body.slug : name;
	const slug = normalizeSlug(slugInput);

	if (name.length < 2) throw error(400, 'Skill ismi en az 2 karakter olmalı.');
	if (name.length > 100) throw error(400, 'Skill ismi en fazla 100 karakter olabilir.');
	if (!SLUG_RE.test(slug)) {
		throw error(
			400,
			'Geçersiz slug. 3–64 karakter, küçük harf + rakam + tire içermeli, harf/rakamla başlamalı.'
		);
	}
	if (description.length < 5) throw error(400, 'Açıklama en az 5 karakter olmalı.');
	if (description.length > 500) throw error(400, 'Açıklama en fazla 500 karakter olabilir.');
	if (!ALLOWED_CATEGORIES.has(category)) {
		throw error(400, `Geçersiz kategori. İzinli: ${[...ALLOWED_CATEGORIES].join(', ')}`);
	}
	if (content.length < 10) {
		throw error(400, 'Skill içeriği (markdown) en az 10 karakter olmalı.');
	}
	if (content.length > 50_000) {
		throw error(400, 'Skill içeriği çok büyük (max 50KB).');
	}

	// Slug duplicate check — UNIQUE constraint zaten yakalar ama net hata mesajı
	// vermek için önce kontrol edelim (race yine olabilir, DB error handler düşer).
	const { data: existing } = await locals.supabase
		.from('agent_skill_definitions')
		.select('id')
		.eq('slug', slug)
		.maybeSingle();

	if (existing) {
		throw error(409, `"${slug}" slug'ı zaten kullanılıyor. Farklı bir isim/slug seç.`);
	}

	const { data, error: dbError } = await locals.supabase
		.from('agent_skill_definitions')
		.insert({
			name,
			slug,
			description,
			category,
			icon,
			content,
			is_public: isPublic,
			is_system: false, // user-created skill'ler asla system değil
			created_by: session.user.id
		})
		.select('id, slug, name, description, category, icon, is_system, is_public, created_at')
		.single();

	if (dbError) {
		console.error('[skill-definitions] DB error:', dbError.message, dbError.code);
		if (dbError.code === '23505') {
			throw error(409, `Bu slug zaten var: ${slug}`);
		}
		if (dbError.code === '42501' || /row-level security|policy/i.test(dbError.message)) {
			throw error(403, 'Veritabanı yetkisi reddedildi (RLS).');
		}
		throw error(500, `Skill oluşturulamadı: ${dbError.message}`);
	}

	return json(data, { status: 201 });
};
