import type { PageServerLoad } from './$types';
import { requireFeature } from '$lib/features';
import { requireCapability } from '$lib/rbac';

// Dashboard landing — generic özet sayfa. items + agents tablolarından
// basit sayımlar çeker (head:true → satır döndürmeden count). Tablolar
// henüz yoksa veya RLS engellerse count null kalır, UI '—' gösterir.
export const load: PageServerLoad = async ({ locals }) => {
	requireFeature(locals.features, 'dashboard');
	requireCapability(locals, 'page:dashboard', 'view');

	const { supabase } = locals;

	const [itemsRes, agentsRes] = await Promise.all([
		supabase.from('items').select('id', { count: 'exact', head: true }),
		supabase.from('agents').select('id', { count: 'exact', head: true })
	]);

	return {
		counts: {
			items: itemsRes.error ? null : (itemsRes.count ?? 0),
			agents: agentsRes.error ? null : (agentsRes.count ?? 0)
		}
	};
};
