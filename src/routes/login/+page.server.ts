import { fail } from '@sveltejs/kit';
import { z } from 'zod';
import type { Actions, PageServerLoad } from './$types';

const emailSchema = z.string().email();

export const load: PageServerLoad = async ({ url }) => {
	const error = url.searchParams.get('error');
	return { error };
};

export const actions: Actions = {
	// Sadece email format'ını doğrular — gerçek OTP browser client'tan gönderilir
	// (PKCE flow tarayıcı gerektirir). Domain/whitelist kısıtı eklemek istersen
	// burada kontrol et (ör. allowed_external_emails tablosu).
	validate: async ({ request }) => {
		const formData = await request.formData();
		const email = formData.get('email')?.toString().trim().toLowerCase() ?? '';

		const parsed = emailSchema.safeParse(email);
		if (!parsed.success) {
			return fail(400, { error: 'Geçerli bir e-posta adresi girin.' });
		}

		return { validated: true, email };
	}
};
