<script lang="ts">
	import { X } from 'lucide-svelte';
	import type { AgentType } from '$lib/types/agent';

	interface Props {
		open: boolean;
		onclose: () => void;
		oncreated: (agentId: string) => void;
	}

	let { open, onclose, oncreated }: Props = $props();

	const agentTypes: { value: AgentType; label: string }[] = [
		{ value: 'analytics', label: 'Analytics' },
		{ value: 'optimization', label: 'Optimization' },
		{ value: 'research', label: 'Research' },
		{ value: 'custom', label: 'Custom' }
	];

	// OpenRouter model IDs. The agents table stores model_provider='openrouter'
	// and an OpenRouter-style model_id (e.g. 'anthropic/claude-sonnet-4-6').
	const MODELS = [
		'anthropic/claude-sonnet-4-6',
		'anthropic/claude-haiku-4.5',
		'anthropic/claude-opus-4-6',
		'google/gemini-2.5-pro',
		'openai/gpt-4o-mini'
	] as const;

	let name = $state('');
	let type = $state<AgentType>('custom');
	let avatarEmoji = $state('🤖');
	let systemPrompt = $state('');
	let modelId = $state<string>(MODELS[0]);
	let description = $state('');

	let isSubmitting = $state(false);
	let errorMsg = $state('');

	function resetForm() {
		name = '';
		type = 'custom';
		avatarEmoji = '🤖';
		systemPrompt = '';
		modelId = MODELS[0];
		description = '';
		errorMsg = '';
	}

	function handleClose() {
		if (!isSubmitting) {
			resetForm();
			onclose();
		}
	}

	function handleKeydown(e: KeyboardEvent) {
		if (e.key === 'Escape' && open && !isSubmitting) {
			handleClose();
		}
	}

	async function handleSubmit(e: Event) {
		e.preventDefault();
		errorMsg = '';

		if (!name.trim()) {
			errorMsg = 'Agent name is required.';
			return;
		}
		if (!systemPrompt.trim()) {
			errorMsg = 'System prompt is required.';
			return;
		}

		isSubmitting = true;
		try {
			const res = await fetch('/api/agents', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: name.trim(),
					type,
					avatar_emoji: avatarEmoji || '🤖',
					system_prompt: systemPrompt.trim(),
					description: description.trim() || null,
					model_provider: 'openrouter',
					model_id: modelId
				})
			});

			if (!res.ok) {
				const text = await res.text();
				throw new Error(text || 'Creation failed');
			}

			const agent = await res.json();
			resetForm();
			oncreated(agent.id);
		} catch (err) {
			errorMsg = err instanceof Error ? err.message : 'An unknown error occurred.';
		} finally {
			isSubmitting = false;
		}
	}
</script>

<svelte:window onkeydown={handleKeydown} />

{#if open}
	<!-- Backdrop -->
	<div
		class="fixed inset-0 z-40 bg-black/60 backdrop-blur-sm"
		role="presentation"
		onclick={handleClose}
	></div>

	<!-- Modal -->
	<div
		class="fixed inset-0 z-50 flex items-center justify-center p-4"
		role="dialog"
		aria-modal="true"
		aria-label="Create New Agent"
	>
		<div
			class="glass-panel relative flex w-full max-w-lg flex-col gap-5 rounded-3xl p-6 shadow-2xl shadow-black/40"
			style="background: var(--surface-card);"
			role="presentation"
			onclick={(e) => e.stopPropagation()}
		>
			<!-- Header -->
			<div class="flex items-center justify-between">
				<h2 class="text-xl font-black tracking-tight text-base-content">New Agent</h2>
				<button
					type="button"
					class="btn btn-circle btn-ghost btn-sm"
					onclick={handleClose}
					aria-label="Close modal"
					disabled={isSubmitting}
				>
					<X size={16} />
				</button>
			</div>

			<!-- Form -->
			<form class="flex flex-col gap-4" onsubmit={handleSubmit} novalidate>
				<!-- Name -->
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="agent-name"
					>
						Agent Name <span class="text-error">*</span>
					</label>
					<input
						id="agent-name"
						type="text"
						class="input-bordered input w-full"
						placeholder="e.g. Research Assistant"
						bind:value={name}
						required
						disabled={isSubmitting}
						aria-required="true"
					/>
				</div>

				<!-- Type + Avatar row -->
				<div class="grid grid-cols-2 gap-3">
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="agent-type"
						>
							Type
						</label>
						<select
							id="agent-type"
							class="select-bordered select w-full"
							bind:value={type}
							disabled={isSubmitting}
							aria-label="Select agent type"
						>
							{#each agentTypes as t (t.value)}
								<option value={t.value}>{t.label}</option>
							{/each}
						</select>
					</div>
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="agent-emoji"
						>
							Avatar Emoji
						</label>
						<input
							id="agent-emoji"
							type="text"
							class="input-bordered input w-full text-2xl"
							placeholder="🤖"
							bind:value={avatarEmoji}
							maxlength="8"
							disabled={isSubmitting}
							aria-label="Avatar emoji"
						/>
					</div>
				</div>

				<!-- Description -->
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="agent-description"
					>
						Description
					</label>
					<input
						id="agent-description"
						type="text"
						class="input-bordered input w-full"
						placeholder="Briefly describe what this agent does..."
						bind:value={description}
						disabled={isSubmitting}
					/>
				</div>

				<!-- System Prompt -->
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="agent-system-prompt"
					>
						System Prompt <span class="text-error">*</span>
					</label>
					<textarea
						id="agent-system-prompt"
						class="textarea-bordered textarea h-28 w-full resize-y font-mono text-xs leading-relaxed"
						placeholder="You are a helpful assistant that..."
						bind:value={systemPrompt}
						required
						disabled={isSubmitting}
						aria-required="true"
					></textarea>
				</div>

				<!-- Model -->
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="agent-model"
					>
						Model <span class="font-normal opacity-60">(via OpenRouter)</span>
					</label>
					<select
						id="agent-model"
						class="select-bordered select w-full font-mono text-xs"
						bind:value={modelId}
						disabled={isSubmitting}
						aria-label="Select model"
					>
						{#each MODELS as model (model)}
							<option value={model}>{model}</option>
						{/each}
					</select>
				</div>

				<!-- Error -->
				{#if errorMsg}
					<div class="alert py-2 text-sm alert-error">
						<span>{errorMsg}</span>
					</div>
				{/if}

				<!-- Actions -->
				<div class="flex gap-2 pt-1">
					<button
						type="button"
						class="btn flex-1 rounded-xl btn-sm"
						style="background: var(--surface-card); border-color: var(--border-subtle);"
						onclick={handleClose}
						disabled={isSubmitting}
					>
						Cancel
					</button>
					<button
						type="submit"
						class="btn flex-1 rounded-xl btn-sm btn-primary"
						disabled={isSubmitting}
					>
						{#if isSubmitting}
							<span class="loading loading-xs loading-spinner"></span>
						{/if}
						Create
					</button>
				</div>
			</form>
		</div>
	</div>
{/if}
