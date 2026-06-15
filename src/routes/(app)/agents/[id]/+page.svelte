<script lang="ts">
	import type { PageData } from './$types';
	import {
		ArrowLeft,
		Save,
		Plus,
		Trash2,
		X,
		Play,
		ToggleLeft,
		ToggleRight,
		Search,
		Database,
		Eye,
		Table,
		TrendingUp,
		Users
	} from 'lucide-svelte';
	import type { AgentType, ConnectorType } from '$lib/types/agent';
	import { AGENT_TYPE_LABELS } from '$lib/types/agent';
	import { askConfirm } from '$lib/components/ui/ConfirmModal.svelte';
	import { toast } from '$lib/utils/toast';

	const SKILL_ICONS: Record<string, typeof Search> = {
		Search,
		Database,
		Eye,
		Table,
		TrendingUp,
		Users
	};

	// OpenRouter model IDs (model_provider is always 'openrouter' in the starter).
	const MODELS = [
		'anthropic/claude-sonnet-4-6',
		'anthropic/claude-haiku-4.5',
		'anthropic/claude-opus-4-6',
		'google/gemini-2.5-pro',
		'openai/gpt-4o-mini'
	] as const;

	let { data }: { data: PageData } = $props();

	type TabId = 'overview' | 'skills' | 'connectors' | 'memory' | 'testrun';

	const TABS: { id: TabId; label: string }[] = [
		{ id: 'overview', label: 'Overview' },
		{ id: 'skills', label: 'Skills' },
		{ id: 'connectors', label: 'Connectors' },
		{ id: 'memory', label: 'Memory' },
		{ id: 'testrun', label: 'Run' }
	];

	const agentTypes: { value: AgentType; label: string }[] = [
		{ value: 'analytics', label: 'Analytics' },
		{ value: 'optimization', label: 'Optimization' },
		{ value: 'research', label: 'Research' },
		{ value: 'custom', label: 'Custom' }
	];

	const connectorTypes: ConnectorType[] = ['mcp_server', 'rest_api', 'webhook', 'oauth'];

	const memoryScopeOptions: { value: string; label: string }[] = [
		{ value: 'all', label: 'All' },
		{ value: 'episodic', label: 'Episodic' },
		{ value: 'semantic', label: 'Semantic' },
		{ value: 'procedural', label: 'Procedural' }
	];

	const healthColorMap: Record<string, string> = {
		healthy: 'bg-success',
		degraded: 'bg-warning',
		down: 'bg-error',
		unknown: 'bg-base-content/30'
	};

	const memoryScopeBadge: Record<string, string> = {
		episodic: 'badge-info',
		semantic: 'badge-success',
		procedural: 'badge-warning'
	};

	const memoryScopeLabels: Record<string, string> = {
		episodic: 'Episodic',
		semantic: 'Semantic',
		procedural: 'Procedural'
	};

	const connectorTypeHelp: Record<string, string> = {
		mcp_server: 'Model Context Protocol server — exposes tools/resources',
		rest_api: 'HTTP REST endpoint — for JSON fetch/post',
		webhook: 'Inbound webhook — for triggers from external systems',
		oauth: 'For services requiring an OAuth 2.0 flow'
	};

	// ── Active tab ────────────────────────────────────────────────────────────
	let activeTab = $state<TabId>('overview');

	function showToast(msg: string, type: 'success' | 'error' = 'success'): void {
		if (type === 'error') toast.error(msg);
		else toast.success(msg);
	}

	// ── Tab 1: Overview ───────────────────────────────────────────────────────
	let agentName = $derived(data.agent.name);
	let agentEmoji = $derived(data.agent.avatar_emoji);
	let agentType = $derived(data.agent.type as AgentType);
	let agentDescription = $derived(data.agent.description ?? '');
	let agentSystemPrompt = $derived(data.agent.system_prompt);
	let agentModelId = $derived(data.agent.model_id);
	let agentMaxTokens = $derived(data.agent.max_tokens);
	let agentTemperature = $derived(data.agent.temperature);
	let isSavingOverview = $state(false);

	async function saveOverview() {
		isSavingOverview = true;
		try {
			const res = await fetch(`/api/agents/${data.agent.id}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: agentName,
					avatar_emoji: agentEmoji,
					type: agentType,
					description: agentDescription || null,
					system_prompt: agentSystemPrompt,
					model_provider: 'openrouter',
					model_id: agentModelId,
					max_tokens: agentMaxTokens,
					temperature: agentTemperature
				})
			});
			if (!res.ok) throw new Error(await res.text());
			showToast('Agent saved.');
		} catch (err) {
			showToast('Save failed: ' + (err instanceof Error ? err.message : 'Error'), 'error');
		} finally {
			isSavingOverview = false;
		}
	}

	// ── Tab 2: Skills ─────────────────────────────────────────────────────────
	let skills = $derived([...(data.agent.skills ?? [])]);
	type CatalogEntry = {
		key: string;
		name: string;
		description: string;
		category: string;
		icon: string;
		skill_type: string;
		definition_id: string | null;
	};
	let skillCatalog = $state<CatalogEntry[]>([]);
	let showSkillDropdown = $state(false);
	let loadingCatalog = $state(false);

	// SvelteKit error response { message: '...' } parse for a clear message.
	async function parseErrorBody(res: Response): Promise<string> {
		try {
			const body = (await res.json()) as { message?: string };
			return body.message ?? `HTTP ${res.status}`;
		} catch {
			return `HTTP ${res.status}`;
		}
	}

	async function loadSkillCatalog() {
		if (skillCatalog.length > 0) {
			showSkillDropdown = !showSkillDropdown;
			return;
		}
		loadingCatalog = true;
		try {
			const res = await fetch('/api/agents/skill-catalog');
			if (!res.ok) throw new Error(await parseErrorBody(res));
			skillCatalog = await res.json();
			showSkillDropdown = true;
		} catch (err) {
			showToast(
				'Could not load skill catalog: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		} finally {
			loadingCatalog = false;
		}
	}

	const availableSkills = $derived(
		skillCatalog.filter((s) => !skills.some((sk) => sk.skill_key === s.key))
	);

	async function addSkill(catalogEntry: {
		key: string;
		skill_type: string;
		definition_id?: string | null;
	}) {
		showSkillDropdown = false;
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/skills`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					skill_key: catalogEntry.key,
					skill_type: catalogEntry.skill_type,
					definition_id: catalogEntry.definition_id ?? undefined
				})
			});
			if (!res.ok) throw new Error(await parseErrorBody(res));
			const newSkill = await res.json();
			skills = [...skills, newSkill];
			showToast('Skill added.');
		} catch (err) {
			showToast('Could not add skill: ' + (err instanceof Error ? err.message : 'Error'), 'error');
		}
	}

	async function toggleSkill(skillId: string, currentState: boolean) {
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/skills/${skillId}`, {
				method: 'PUT',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ is_enabled: !currentState })
			});
			if (!res.ok) throw new Error(await parseErrorBody(res));
			skills = skills.map((s) => (s.id === skillId ? { ...s, is_enabled: !currentState } : s));
		} catch (err) {
			showToast(
				'Could not update skill: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		}
	}

	async function removeSkill(skillId: string) {
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/skills/${skillId}`, {
				method: 'DELETE'
			});
			if (!res.ok) throw new Error(await parseErrorBody(res));
			skills = skills.filter((s) => s.id !== skillId);
			showToast('Skill removed.');
		} catch (err) {
			showToast(
				'Could not remove skill: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		}
	}

	// ── Tab 3: Connectors ─────────────────────────────────────────────────────
	let connectors = $derived([...(data.agent.connectors ?? [])]);
	let newConnectorType = $state<ConnectorType>('rest_api');
	let newConnectorName = $state('');
	let newConnectorEndpoint = $state('');
	let isAddingConnector = $state(false);

	async function addConnector() {
		if (!newConnectorName.trim()) {
			showToast('Connector name is required.', 'error');
			return;
		}
		isAddingConnector = true;
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/connectors`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					connector_type: newConnectorType,
					name: newConnectorName.trim(),
					endpoint_url: newConnectorEndpoint.trim() || null
				})
			});
			if (!res.ok) throw new Error(await res.text());
			const newConn = await res.json();
			connectors = [...connectors, newConn];
			newConnectorName = '';
			newConnectorEndpoint = '';
			showToast('Connector added.');
		} catch (err) {
			showToast(
				'Could not add connector: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		} finally {
			isAddingConnector = false;
		}
	}

	async function removeConnector(connectorId: string) {
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/connectors/${connectorId}`, {
				method: 'DELETE'
			});
			if (!res.ok) throw new Error(await res.text());
			connectors = connectors.filter((c) => c.id !== connectorId);
			showToast('Connector removed.');
		} catch (err) {
			showToast(
				'Could not remove connector: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		}
	}

	// ── Tab 3: Connectors — health check ──────────────────────────────────────
	let connectorHealthLoading = $state<Record<string, boolean>>({});

	async function runHealthCheck(connectorId: string) {
		connectorHealthLoading = { ...connectorHealthLoading, [connectorId]: true };
		try {
			const res = await fetch(
				`/api/agents/${data.agent.id}/connectors/${connectorId}/health-check`,
				{ method: 'POST' }
			);
			const result = await res.json();
			connectors = connectors.map((c) =>
				c.id === connectorId
					? { ...c, health_status: result.health_status, last_checked_at: result.last_checked_at }
					: c
			);
			if (result.health_status === 'healthy') {
				showToast('Connector healthy!');
			} else if (result.health_status === 'degraded') {
				showToast('Connector responds but is degraded.', 'error');
			} else {
				showToast('Connector unreachable: ' + (result.error ?? 'unknown error'), 'error');
			}
		} catch (err) {
			showToast('Health check failed: ' + (err instanceof Error ? err.message : 'Error'), 'error');
		} finally {
			connectorHealthLoading = { ...connectorHealthLoading, [connectorId]: false };
		}
	}

	// ── Tab 4: Memory ─────────────────────────────────────────────────────────
	let memories = $derived([...data.memories]);
	let memoryFilter = $state<string>('all');
	let isDeletingAllMemories = $state(false);

	const filteredMemories = $derived(
		memoryFilter === 'all' ? memories : memories.filter((m) => m.scope === memoryFilter)
	);

	function relativeTime(iso: string | null): string {
		if (!iso) return 'Never';
		const diffMs = Date.now() - new Date(iso).getTime();
		const diffMin = Math.floor(diffMs / 60_000);
		if (diffMin < 1) return 'Just now';
		if (diffMin < 60) return `${diffMin} min ago`;
		const diffH = Math.floor(diffMin / 60);
		if (diffH < 24) return `${diffH} h ago`;
		const diffD = Math.floor(diffH / 24);
		return `${diffD} d ago`;
	}

	async function deleteMemory(memoryId: string) {
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/memories/${memoryId}`, {
				method: 'DELETE'
			});
			if (!res.ok) throw new Error(await res.text());
			memories = memories.filter((m) => m.id !== memoryId);
			showToast('Memory deleted.');
		} catch (err) {
			showToast(
				'Could not delete memory: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		}
	}

	async function deleteAllMemories() {
		const ok = await askConfirm({
			title: 'Delete all memories?',
			body: "All of this agent's memory records will be permanently deleted. This cannot be undone.",
			confirmLabel: 'Delete all',
			danger: true
		});
		if (!ok) return;
		isDeletingAllMemories = true;
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/memories`, {
				method: 'DELETE'
			});
			if (!res.ok) throw new Error(await res.text());
			memories = [];
			showToast('All memory cleared.');
		} catch (err) {
			showToast(
				'Could not clear memory: ' + (err instanceof Error ? err.message : 'Error'),
				'error'
			);
		} finally {
			isDeletingAllMemories = false;
		}
	}

	// ── Tab 5: Run ────────────────────────────────────────────────────────────
	let testInput = $state('');
	let isRunning = $state(false);
	let testOutput = $state('');
	let testStats = $state<{
		token_usage?: { input_tokens?: number; output_tokens?: number };
		duration_ms?: number;
		model?: string;
	} | null>(null);
	let testError = $state('');

	async function runTest() {
		if (!testInput.trim()) return;
		isRunning = true;
		testOutput = '';
		testStats = null;
		testError = '';
		try {
			const res = await fetch(`/api/agents/${data.agent.id}/test-run`, {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({ input: testInput.trim() })
			});
			if (!res.ok) {
				const text = await res.text();
				throw new Error(text || 'Run failed');
			}
			const result = await res.json();
			testOutput =
				typeof result.output === 'string' ? result.output : JSON.stringify(result.output, null, 2);
			testStats = {
				token_usage: result.token_usage,
				duration_ms: result.duration_ms,
				model: result.model
			};
		} catch (err) {
			testError = err instanceof Error ? err.message : 'An unknown error occurred.';
		} finally {
			isRunning = false;
		}
	}
</script>

<svelte:head>
	<title>{data.agent.name} — Agent</title>
</svelte:head>

<div class="flex min-h-full flex-col gap-6 font-['Inter']">
	<!-- Header -->
	<header class="flex flex-wrap items-center justify-between gap-4 py-2">
		<div class="flex items-center gap-3">
			<a href="/agents" class="btn btn-circle btn-ghost btn-sm" aria-label="Back to agent list">
				<ArrowLeft size={16} />
			</a>
			<div class="flex items-center gap-3">
				<span class="text-4xl leading-none" role="img" aria-label="Agent avatar">
					{data.agent.avatar_emoji}
				</span>
				<div>
					<h1 class="text-3xl font-black tracking-tighter text-base-content">
						{data.agent.name}
					</h1>
					<p class="text-sm font-medium" style="color: var(--text-muted);">
						{AGENT_TYPE_LABELS[data.agent.type as AgentType] ?? data.agent.type}
					</p>
				</div>
			</div>
		</div>
	</header>

	<!-- Tabs -->
	<div
		class="glass-panel inline-flex w-fit gap-1 rounded-2xl p-1"
		style="background: var(--surface-card);"
		role="tablist"
		aria-label="Agent tabs"
	>
		{#each TABS as tab (tab.id)}
			<button
				role="tab"
				aria-selected={activeTab === tab.id}
				class="rounded-xl px-4 py-2 text-sm font-semibold transition-all duration-150 {activeTab ===
				tab.id
					? 'active-tab'
					: ''}"
				onclick={() => (activeTab = tab.id)}
			>
				{tab.label}
			</button>
		{/each}
	</div>

	<!-- ── Tab: Overview ─────────────────────────────────────────────────────── -->
	{#if activeTab === 'overview'}
		<div
			class="glass-panel flex flex-col gap-5 rounded-3xl p-6"
			style="background: var(--surface-card);"
		>
			<!-- Name + Emoji row -->
			<div class="grid grid-cols-2 gap-4">
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="ov-name"
					>
						Agent Name
					</label>
					<input
						id="ov-name"
						type="text"
						class="input-bordered input w-full"
						bind:value={agentName}
						aria-label="Agent name"
					/>
				</div>
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="ov-emoji"
					>
						Avatar Emoji
					</label>
					<input
						id="ov-emoji"
						type="text"
						class="input-bordered input w-full text-2xl"
						bind:value={agentEmoji}
						maxlength="8"
						aria-label="Avatar emoji"
					/>
				</div>
			</div>

			<!-- Type -->
			<div class="flex flex-col gap-1.5">
				<label
					class="text-[10px] font-bold tracking-widest uppercase"
					style="color: var(--text-label);"
					for="ov-type"
				>
					Type
				</label>
				<select
					id="ov-type"
					class="select-bordered select w-full max-w-xs"
					bind:value={agentType}
					aria-label="Agent type"
				>
					{#each agentTypes as t (t.value)}
						<option value={t.value}>{t.label}</option>
					{/each}
				</select>
			</div>

			<!-- Description -->
			<div class="flex flex-col gap-1.5">
				<label
					class="text-[10px] font-bold tracking-widest uppercase"
					style="color: var(--text-label);"
					for="ov-description"
				>
					Description
				</label>
				<textarea
					id="ov-description"
					class="textarea-bordered textarea h-20 w-full resize-y"
					bind:value={agentDescription}
					placeholder="Describe what this agent does..."
					aria-label="Agent description"
				></textarea>
			</div>

			<!-- System Prompt -->
			<div class="flex flex-col gap-1.5">
				<label
					class="text-[10px] font-bold tracking-widest uppercase"
					style="color: var(--text-label);"
					for="ov-system-prompt"
				>
					System Prompt
				</label>
				<textarea
					id="ov-system-prompt"
					class="textarea-bordered textarea h-48 w-full resize-y font-mono text-xs leading-relaxed"
					bind:value={agentSystemPrompt}
					placeholder="System prompt..."
					aria-label="System prompt"
				></textarea>
			</div>

			<!-- Model -->
			<div class="flex flex-col gap-1.5">
				<label
					class="text-[10px] font-bold tracking-widest uppercase"
					style="color: var(--text-label);"
					for="ov-model"
				>
					Model <span class="font-normal opacity-60">(via OpenRouter)</span>
				</label>
				<select
					id="ov-model"
					class="select-bordered select w-full max-w-md font-mono text-xs"
					bind:value={agentModelId}
					aria-label="Model"
				>
					{#each MODELS as m (m)}
						<option value={m}>{m}</option>
					{/each}
					{#if !MODELS.includes(agentModelId as (typeof MODELS)[number])}
						<option value={agentModelId}>{agentModelId}</option>
					{/if}
				</select>
			</div>

			<!-- Max tokens + Temperature -->
			<div class="grid grid-cols-2 gap-4">
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="ov-max-tokens"
					>
						Max Tokens
					</label>
					<input
						id="ov-max-tokens"
						type="number"
						class="input-bordered input w-full"
						bind:value={agentMaxTokens}
						min="256"
						max="32000"
						step="256"
						aria-label="Maximum tokens"
					/>
				</div>
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="ov-temperature"
					>
						Temperature: {agentTemperature.toFixed(1)}
					</label>
					<input
						id="ov-temperature"
						type="range"
						class="range mt-3 range-xs"
						min="0"
						max="2"
						step="0.1"
						bind:value={agentTemperature}
						aria-label="Temperature"
					/>
					<div
						class="flex justify-between text-[9px]"
						style="color: var(--text-label);"
						aria-hidden="true"
					>
						<span>0</span>
						<span>1</span>
						<span>2</span>
					</div>
				</div>
			</div>

			<!-- Save -->
			<div class="flex">
				<button
					class="btn gap-2 rounded-xl btn-primary"
					onclick={saveOverview}
					disabled={isSavingOverview}
				>
					{#if isSavingOverview}
						<span class="loading loading-xs loading-spinner"></span>
					{:else}
						<Save size={16} />
					{/if}
					Save
				</button>
			</div>
		</div>
	{/if}

	<!-- ── Tab: Skills ───────────────────────────────────────────────────────── -->
	{#if activeTab === 'skills'}
		<div class="flex flex-col gap-4">
			<!-- Add skill button / Read-only badge -->
			<div class="relative flex items-center justify-end gap-2">
				{#if !data.isOwner}
					<span
						class="inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-semibold"
						style="background: var(--accent-amber-bg); color: var(--accent-amber-text); border: 1px solid var(--accent-amber-border);"
						title="This agent is not yours — view only."
					>
						👁 Read-only (not owner)
					</span>
				{/if}
				<button
					class="btn gap-1.5 rounded-xl btn-sm"
					style="background: var(--color-primary); color: white;"
					onclick={loadSkillCatalog}
					disabled={loadingCatalog || !data.isOwner}
					aria-label="Add skill"
					title={data.isOwner ? 'Add skill' : 'Only the agent owner can add skills'}
				>
					{#if loadingCatalog}
						<span class="loading loading-xs loading-spinner"></span>
					{:else}
						<Plus size={14} />
					{/if}
					Add Skill
				</button>

				{#if showSkillDropdown && availableSkills.length > 0}
					<div
						class="glass-panel absolute top-10 right-0 z-20 w-72 rounded-2xl p-2 shadow-2xl shadow-black/30"
						style="background: var(--surface-popup);"
						role="menu"
					>
						{#each availableSkills as skill (skill.key)}
							<button
								class="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-base-content/8"
								onclick={() => addSkill(skill)}
								role="menuitem"
							>
								{#if SKILL_ICONS[skill.icon]}{@const Icon = SKILL_ICONS[skill.icon]}<Icon
										size={18}
									/>{:else}<span class="text-lg leading-none">{skill.icon}</span>{/if}
								<div class="min-w-0 flex-1">
									<div class="flex items-center gap-1.5">
										<p class="text-sm font-semibold text-base-content">{skill.name}</p>
										{#if skill.skill_type === 'knowledge'}
											<span class="badge badge-xs badge-info">Knowledge</span>
										{/if}
									</div>
									<p class="text-xs font-medium" style="color: var(--text-muted);">
										{skill.description}
									</p>
								</div>
							</button>
						{/each}
					</div>
				{:else if showSkillDropdown && availableSkills.length === 0}
					<div
						class="glass-panel absolute top-10 right-0 z-20 w-64 rounded-2xl p-4 shadow-2xl shadow-black/30"
						style="background: var(--surface-popup);"
					>
						<p class="text-sm font-medium" style="color: var(--text-muted);">
							All skills are already attached.
						</p>
					</div>
				{/if}
			</div>

			<!-- Skills list -->
			{#if skills.length === 0}
				<div
					class="glass-panel rounded-3xl p-10 text-center"
					style="background: var(--surface-card);"
				>
					<p class="text-sm font-medium" style="color: var(--text-muted);">
						No skills attached yet. Click "Add Skill".
					</p>
				</div>
			{:else}
				<div class="flex flex-col gap-3">
					{#each skills as skill (skill.id)}
						{@const def = skill.definition}
						{@const catalogEntry = skillCatalog.find((s) => s.key === skill.skill_key)}
						<div
							class="glass-panel flex items-center gap-4 rounded-2xl p-4"
							style="background: var(--surface-card);"
						>
							<div class="flex-1">
								<div class="flex items-center gap-2">
									<p class="text-sm font-bold text-base-content">
										{def?.name ?? catalogEntry?.name ?? skill.skill_key}
									</p>
									{#if skill.skill_type === 'knowledge'}
										<span class="badge badge-xs badge-info">Knowledge</span>
									{:else}
										<span class="badge badge-xs badge-accent">Executable</span>
									{/if}
									{#if skill.is_enabled}
										<span class="badge badge-sm badge-success">Active</span>
									{:else}
										<span class="badge badge-ghost badge-sm">Inactive</span>
									{/if}
								</div>
								{#if def?.description || catalogEntry?.description}
									<p class="mt-0.5 text-xs" style="color: var(--text-muted);">
										{def?.description ?? catalogEntry?.description}
									</p>
								{/if}
								{#if def?.category}
									<span
										class="mt-1 inline-block rounded-full border px-1.5 py-0.5 text-[9px] font-bold uppercase"
										style="color: var(--text-label); border-color: var(--border-subtle);"
									>
										{def.category}
									</span>
								{/if}
							</div>

							<!-- Toggle -->
							<button
								class="flex-shrink-0 text-base-content/60 transition-colors hover:text-base-content"
								onclick={() => toggleSkill(skill.id, skill.is_enabled)}
								aria-label={skill.is_enabled ? 'Disable skill' : 'Enable skill'}
							>
								{#if skill.is_enabled}
									<ToggleRight size={24} class="text-success" />
								{:else}
									<ToggleLeft size={24} />
								{/if}
							</button>

							<!-- Remove -->
							<button
								class="btn btn-circle text-error btn-ghost btn-xs hover:bg-error/10"
								onclick={() => removeSkill(skill.id)}
								aria-label="Remove skill"
							>
								<X size={13} />
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	<!-- ── Tab: Connectors ───────────────────────────────────────────────────── -->
	{#if activeTab === 'connectors'}
		<div class="flex flex-col gap-6">
			<!-- Connector list -->
			{#if connectors.length === 0}
				<div
					class="glass-panel rounded-3xl p-10 text-center"
					style="background: var(--surface-card);"
				>
					<p class="text-sm font-medium" style="color: var(--text-muted);">
						No connectors attached yet.
					</p>
				</div>
			{:else}
				<div class="flex flex-col gap-3">
					{#each connectors as connector (connector.id)}
						<div
							class="glass-panel flex items-center gap-4 rounded-2xl p-4"
							style="background: var(--surface-card);"
						>
							<div class="min-w-0 flex-1">
								<div class="flex flex-wrap items-center gap-2">
									<p class="text-sm font-bold text-base-content">{connector.name}</p>
									<span class="badge badge-outline badge-sm font-semibold"
										>{connector.connector_type}</span
									>
								</div>
								{#if connector.endpoint_url}
									<p class="mt-1 truncate font-mono text-xs" style="color: var(--text-muted);">
										{connector.endpoint_url}
									</p>
								{/if}
								<p class="mt-1 text-[10px]" style="color: var(--text-label);">
									Last check: {relativeTime(connector.last_checked_at)}
								</p>
							</div>

							<!-- Health dot + check button -->
							<div class="flex flex-shrink-0 items-center gap-2">
								<div class="flex items-center gap-1.5">
									<span
										class="h-2 w-2 rounded-full {healthColorMap[connector.health_status] ??
											'bg-base-content/30'}"
										title="Status: {connector.health_status}"
									></span>
									<span class="text-[10px] font-bold uppercase" style="color: var(--text-label);">
										{connector.health_status}
									</span>
								</div>
								<button
									class="btn rounded-lg btn-xs"
									style="background: var(--surface-popup); color: var(--text-muted);"
									onclick={() => runHealthCheck(connector.id)}
									disabled={connectorHealthLoading[connector.id]}
									aria-label="Run health check"
								>
									{#if connectorHealthLoading[connector.id]}
										<span class="loading loading-xs loading-spinner"></span>
									{:else}
										Check
									{/if}
								</button>
							</div>

							<!-- Remove -->
							<button
								class="btn btn-circle flex-shrink-0 text-error btn-ghost btn-xs hover:bg-error/10"
								onclick={() => removeConnector(connector.id)}
								aria-label="Remove connector"
							>
								<Trash2 size={13} />
							</button>
						</div>
					{/each}
				</div>
			{/if}

			<!-- Add Connector Form -->
			<div
				class="glass-panel flex flex-col gap-4 rounded-3xl p-5"
				style="background: var(--surface-card);"
			>
				<p
					class="text-[10px] font-bold tracking-widest uppercase"
					style="color: var(--text-label);"
				>
					Add Connector
				</p>
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="conn-type"
						>
							Type
						</label>
						<select
							id="conn-type"
							class="select-bordered select w-full select-sm"
							bind:value={newConnectorType}
							aria-label="Connector type"
						>
							{#each connectorTypes as ct (ct)}
								<option value={ct}>{ct}</option>
							{/each}
						</select>
						{#if connectorTypeHelp[newConnectorType]}
							<p class="text-[10px]" style="color: var(--text-muted);">
								{connectorTypeHelp[newConnectorType]}
							</p>
						{/if}
					</div>
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="conn-name"
						>
							Name
						</label>
						<input
							id="conn-name"
							type="text"
							class="input-bordered input input-sm w-full"
							placeholder="Connector name"
							bind:value={newConnectorName}
							aria-label="Connector name"
						/>
					</div>
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="conn-endpoint"
						>
							Endpoint URL
						</label>
						<input
							id="conn-endpoint"
							type="url"
							class="input-bordered input input-sm w-full"
							placeholder="https://..."
							bind:value={newConnectorEndpoint}
							aria-label="Endpoint URL"
						/>
					</div>
				</div>
				<div class="flex">
					<button
						class="btn gap-1.5 rounded-xl btn-sm"
						style="background: var(--color-primary); color: white;"
						onclick={addConnector}
						disabled={isAddingConnector}
					>
						{#if isAddingConnector}
							<span class="loading loading-xs loading-spinner"></span>
						{:else}
							<Plus size={14} />
						{/if}
						Add
					</button>
				</div>
			</div>
		</div>
	{/if}

	<!-- ── Tab: Memory ───────────────────────────────────────────────────────── -->
	{#if activeTab === 'memory'}
		<div class="flex flex-col gap-4">
			<!-- Controls -->
			<div class="flex items-center justify-between gap-3">
				<select
					class="select-bordered select select-sm"
					bind:value={memoryFilter}
					aria-label="Filter by memory scope"
				>
					{#each memoryScopeOptions as opt (opt.value)}
						<option value={opt.value}>{opt.label}</option>
					{/each}
				</select>

				{#if memories.length > 0}
					<button
						class="btn gap-1.5 rounded-xl btn-outline btn-sm btn-error"
						onclick={deleteAllMemories}
						disabled={isDeletingAllMemories}
						aria-label="Delete all memories"
					>
						{#if isDeletingAllMemories}
							<span class="loading loading-xs loading-spinner"></span>
						{:else}
							<Trash2 size={13} />
						{/if}
						Clear All Memory
					</button>
				{/if}
			</div>

			<!-- Memory list -->
			{#if filteredMemories.length === 0}
				<div
					class="glass-panel rounded-3xl p-10 text-center"
					style="background: var(--surface-card);"
				>
					<p class="text-sm font-medium" style="color: var(--text-muted);">
						{memoryFilter === 'all' ? 'No memory yet.' : 'No memory in this scope.'}
					</p>
				</div>
			{:else}
				<div class="flex flex-col gap-3">
					{#each filteredMemories as memory (memory.id)}
						<div
							class="glass-panel flex items-start gap-4 rounded-2xl p-4"
							style="background: var(--surface-card);"
						>
							<div class="flex min-w-0 flex-1 flex-col gap-2">
								<!-- Badges row -->
								<div class="flex flex-wrap items-center gap-2">
									<span
										class="badge badge-sm {memoryScopeBadge[memory.scope] ??
											'badge-neutral'} font-semibold"
									>
										{memoryScopeLabels[memory.scope] ?? memory.scope}
									</span>
									<span
										class="rounded-md px-1.5 py-0.5 text-[10px] font-bold"
										style="background: var(--surface-popup); color: var(--text-label);"
										aria-label="Importance: {memory.importance}"
									>
										{memory.importance}
									</span>
									<span class="text-[10px]" style="color: var(--text-label);">
										{relativeTime(memory.created_at)}
									</span>
								</div>

								<!-- Title -->
								{#if memory.title}
									<p class="text-sm font-bold text-base-content">{memory.title}</p>
								{/if}

								<!-- Content -->
								<p class="text-sm leading-relaxed" style="color: var(--text-muted);">
									{memory.content}
								</p>

								<!-- Keywords -->
								{#if memory.keywords && memory.keywords.length > 0}
									<div class="flex flex-wrap gap-1">
										{#each memory.keywords as kw (kw)}
											<span
												class="rounded-full px-2 py-0.5 text-[10px] font-medium"
												style="background: var(--surface-popup); color: var(--text-muted);"
											>
												{kw}
											</span>
										{/each}
									</div>
								{/if}
							</div>

							<!-- Delete -->
							<button
								class="btn btn-circle shrink-0 text-error btn-ghost btn-xs hover:bg-error/10"
								onclick={() => deleteMemory(memory.id)}
								aria-label="Delete memory"
							>
								<Trash2 size={13} />
							</button>
						</div>
					{/each}
				</div>
			{/if}
		</div>
	{/if}

	<!-- ── Tab: Run ──────────────────────────────────────────────────────────── -->
	{#if activeTab === 'testrun'}
		<div class="flex flex-col gap-5">
			<div
				class="glass-panel flex flex-col gap-4 rounded-3xl p-6"
				style="background: var(--surface-card);"
			>
				<div class="flex flex-col gap-1.5">
					<label
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
						for="test-input"
					>
						Message to send to the agent
					</label>
					<textarea
						id="test-input"
						class="textarea-bordered textarea h-32 w-full resize-y"
						placeholder="Write your test message here..."
						bind:value={testInput}
						disabled={isRunning}
						aria-label="Test input"
					></textarea>
				</div>

				<div class="flex">
					<button
						class="btn gap-2 rounded-xl"
						style="background: var(--color-primary); color: white;"
						onclick={runTest}
						disabled={isRunning || !testInput.trim()}
						aria-label="Run agent"
					>
						{#if isRunning}
							<span class="loading loading-sm loading-spinner"></span>
							Running...
						{:else}
							<Play size={16} />
							Run
						{/if}
					</button>
				</div>
			</div>

			<!-- Error -->
			{#if testError}
				<div class="alert alert-error">
					<span class="text-sm font-medium">{testError}</span>
				</div>
			{/if}

			<!-- Output -->
			{#if testOutput}
				<div
					class="glass-panel flex flex-col gap-3 rounded-3xl p-6"
					style="background: var(--surface-card);"
				>
					<p
						class="text-[10px] font-bold tracking-widest uppercase"
						style="color: var(--text-label);"
					>
						Output
					</p>
					<pre
						class="overflow-x-auto rounded-2xl bg-base-content/5 p-4 font-mono text-xs leading-relaxed whitespace-pre-wrap text-base-content">{testOutput}</pre>

					<!-- Stats -->
					{#if testStats}
						<div
							class="flex flex-wrap items-center gap-4 border-t pt-3"
							style="border-color: var(--border-subtle);"
						>
							{#if testStats.model}
								<div class="flex flex-col gap-0.5">
									<span
										class="text-[10px] font-bold tracking-widest uppercase"
										style="color: var(--text-label);">Model</span
									>
									<span class="font-mono text-xs font-semibold text-base-content"
										>{testStats.model}</span
									>
								</div>
							{/if}
							{#if testStats.duration_ms !== undefined}
								<div class="flex flex-col gap-0.5">
									<span
										class="text-[10px] font-bold tracking-widest uppercase"
										style="color: var(--text-label);">Duration</span
									>
									<span class="text-xs font-semibold text-base-content"
										>{testStats.duration_ms} ms</span
									>
								</div>
							{/if}
							{#if testStats.token_usage}
								<div class="flex flex-col gap-0.5">
									<span
										class="text-[10px] font-bold tracking-widest uppercase"
										style="color: var(--text-label);">Token Usage</span
									>
									<span class="text-xs font-semibold text-base-content">
										In: {testStats.token_usage.input_tokens ?? '—'} / Out: {testStats.token_usage
											.output_tokens ?? '—'}
									</span>
								</div>
							{/if}
						</div>
					{/if}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.active-tab {
		background: var(--active-nav-bg);
		color: var(--active-nav-color);
	}
</style>
