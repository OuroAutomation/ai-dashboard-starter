import type { LayoutServerLoad } from './$types';
import { requireFeature } from '$lib/features';
import { requireCapability } from '$lib/rbac';

export const load: LayoutServerLoad = async ({ locals }) => {
	requireFeature(locals.features, 'agents');
	requireCapability(locals, 'page:agents', 'view');
};
