<script lang="ts">
	import { enhance } from '$app/forms';
	import { createBrowserClient } from '@supabase/ssr';
	import { env as publicEnv } from '$env/dynamic/public';
	import type { ActionData, PageData } from './$types';

	let { data, form }: { data: PageData; form: ActionData } = $props();

	let loading = $state(false);
	let sent = $state(false);
	let sentEmail = $state('');
	let clientError = $state('');
</script>

<svelte:head>
	<title>Giriş — ai-dashboard-starter</title>
</svelte:head>

<div class="flex min-h-screen items-center justify-center bg-base-200 p-4">
	<div class="w-full max-w-sm">
		<!-- Logo -->
		<div class="mb-8 flex flex-col items-center text-center">
			<div
				class="mb-3 flex h-13 w-13 items-center justify-center rounded-xl text-lg font-black text-[#1a0033] shadow-lg"
				style="background: linear-gradient(135deg, #e08dff, #8596ff); width: 52px; height: 52px;"
			>
				OS
			</div>
			<span class="text-3xl font-bold tracking-tight text-primary">
				Dashboard<span class="text-accent">Starter</span>
			</span>
			<p class="mt-2 text-sm text-base-content/50">AI Dashboard Starter Kit</p>
		</div>

		<div class="card border border-base-300 bg-base-100 shadow-xl">
			<div class="card-body gap-5">
				{#if sent}
					<!-- Success state -->
					<div class="py-4 text-center">
						<div class="mb-4 inline-block rounded-full border border-success/20 bg-success/10 p-4">
							<svg
								class="size-8 text-success"
								fill="none"
								viewBox="0 0 24 24"
								stroke="currentColor"
								stroke-width="1.5"
							>
								<path
									stroke-linecap="round"
									stroke-linejoin="round"
									d="M21.75 6.75v10.5a2.25 2.25 0 01-2.25 2.25h-15a2.25 2.25 0 01-2.25-2.25V6.75m19.5 0A2.25 2.25 0 0019.5 4.5h-15a2.25 2.25 0 00-2.25 2.25m19.5 0v.243a2.25 2.25 0 01-1.07 1.916l-7.5 4.615a2.25 2.25 0 01-2.36 0L3.32 8.91a2.25 2.25 0 01-1.07-1.916V6.75"
								/>
							</svg>
						</div>
						<h2 class="mb-1 font-semibold text-base-content">Giriş bağlantısı gönderildi</h2>
						<p class="text-sm text-base-content/60">
							<strong class="text-base-content/80">{sentEmail}</strong> adresine giriş bağlantısı gönderdik.
						</p>
						<p class="mt-3 text-xs text-base-content/40">Spam klasörünü de kontrol edin.</p>
					</div>
				{:else}
					<div>
						<h1 class="text-lg font-semibold text-base-content">Giriş Yap</h1>
						<p class="mt-1 text-sm text-base-content/50">
							E-posta adresinize giriş bağlantısı göndereceğiz.
						</p>
					</div>

					{#if data.error === 'auth_callback_failed'}
						<div role="alert" class="alert alert-soft py-2.5 alert-error">
							<span class="text-sm"
								>Giriş bağlantısı geçersiz veya süresi dolmuş. Lütfen yeni bağlantı isteyin.</span
							>
						</div>
					{/if}

					{#if form?.error || clientError}
						<div role="alert" class="alert alert-soft py-2.5 alert-error">
							<span class="text-sm">{form?.error ?? clientError}</span>
						</div>
					{/if}

					<form
						method="POST"
						action="?/validate"
						use:enhance={() => {
							loading = true;
							clientError = '';
							return async ({ result, update }) => {
								if (result.type === 'success' && result.data?.validated) {
									const email = result.data.email as string;
									const supabase = createBrowserClient(
										publicEnv.PUBLIC_SUPABASE_URL ?? '',
										publicEnv.PUBLIC_SUPABASE_ANON_KEY ?? ''
									);
									const { error } = await supabase.auth.signInWithOtp({
										email,
										options: {
											emailRedirectTo: `${window.location.origin}/auth/callback`
										}
									});
									if (error) {
										clientError = 'Giriş bağlantısı gönderilemedi. Lütfen tekrar deneyin.';
									} else {
										sent = true;
										sentEmail = email;
									}
									loading = false;
								} else {
									loading = false;
									await update();
								}
							};
						}}
						class="flex flex-col gap-4"
					>
						<div class="flex flex-col gap-1.5">
							<label class="text-sm font-medium text-base-content/70" for="email">E-posta</label>
							<input
								id="email"
								name="email"
								type="email"
								placeholder="ad.soyad@example.com"
								class="input w-full"
								required
								autocomplete="email"
								disabled={loading}
							/>
						</div>

						<button class="btn w-full btn-primary" type="submit" disabled={loading}>
							{#if loading}
								<span class="loading loading-sm loading-spinner"></span>
								Gönderiliyor…
							{:else}
								Giriş bağlantısı gönder
							{/if}
						</button>
					</form>
				{/if}
			</div>
		</div>
	</div>
</div>
