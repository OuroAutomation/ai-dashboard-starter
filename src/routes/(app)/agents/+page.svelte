<script lang="ts">
	import type { PageData } from './$types';
	import { goto, invalidateAll } from '$app/navigation';
	import {
		Plus,
		Bot,
		Plug,
		Brain,
		Eye,
		Sparkles,
		BarChart3,
		TrendingUp,
		Languages,
		ImagePlus,
		ChevronDown,
		Database,
		Zap
	} from 'lucide-svelte';
	import { toast } from '$lib/utils/toast';
	import type { AgentType, ConnectorType } from '$lib/types/agent';
	import AgentCreationModal from '$lib/components/agent/AgentCreationModal.svelte';

	const SKILL_ICON_MAP: Record<string, typeof Eye> = {
		Eye,
		Sparkles,
		BarChart3,
		TrendingUp,
		Languages,
		ImagePlus,
		Database,
		Brain
	};

	let { data }: { data: PageData } = $props();

	// Top tabs
	let topTab = $state<'agents' | 'connectors' | 'skills' | 'memory'>('agents');

	// Agent filter
	type FilterTab = 'all' | AgentType;
	const filterTabs: { id: FilterTab; label: string }[] = [
		{ id: 'all', label: 'All' },
		{ id: 'analytics', label: 'Analytics' },
		{ id: 'optimization', label: 'Optimization' },
		{ id: 'research', label: 'Research' },
		{ id: 'custom', label: 'Custom' }
	];

	let activeFilter = $state<FilterTab>('all');
	let modalOpen = $state(false);

	const filteredAgents = $derived(
		activeFilter === 'all' ? data.agents : data.agents.filter((a) => a.type === activeFilter)
	);

	function handleAgentCreated(agentId: string) {
		modalOpen = false;
		goto(`/agents/${agentId}`);
	}

	function modelLabel(modelId: string): string {
		if (modelId.includes('gemini')) return 'Gemini';
		if (modelId.includes('sonnet')) return 'Sonnet';
		if (modelId.includes('haiku')) return 'Haiku';
		if (modelId.includes('opus')) return 'Opus';
		if (modelId.includes('gpt')) return 'GPT';
		return modelId.split('/').pop() ?? modelId;
	}

	type GroupedConnector = {
		endpoint_url: string;
		connector_type: string;
		is_enabled: boolean;
		agents: { slug: string; name: string }[];
	};

	const groupedConnectors = $derived.by(() => {
		// Local grouping map inside a derived computation — not reactive state.
		// eslint-disable-next-line svelte/prefer-svelte-reactivity
		const map = new Map<string, GroupedConnector>();
		for (const conn of data.connectors) {
			const key = conn.endpoint_url;
			if (!map.has(key)) {
				map.set(key, {
					endpoint_url: conn.endpoint_url,
					connector_type: conn.connector_type,
					is_enabled: conn.is_enabled,
					agents: []
				});
			}
			const group = map.get(key)!;
			const a = conn.agent;
			let agentInfo = { slug: '', name: '—' };
			if (Array.isArray(a) && a[0])
				agentInfo = {
					slug: (a[0] as { slug?: string }).slug ?? '',
					name: (a[0] as { name?: string }).name ?? '—'
				};
			else if (a && typeof a === 'object')
				agentInfo = {
					slug: (a as { slug?: string }).slug ?? '',
					name: (a as { name?: string }).name ?? '—'
				};
			if (agentInfo.name !== '—' && !group.agents.some((g) => g.name === agentInfo.name)) {
				group.agents.push(agentInfo);
			}
			if (conn.is_enabled) group.is_enabled = true;
		}
		return [...map.values()];
	});

	// ── "Add New" dropdown ──────────────────────────────────────────────────
	let addMenuOpen = $state(false);

	function handleAddChoice(choice: 'agent' | 'connector' | 'skill') {
		addMenuOpen = false;
		if (choice === 'agent') {
			modalOpen = true;
		} else if (choice === 'connector') {
			topTab = 'connectors';
			showConnectorForm = true;
		} else {
			topTab = 'skills';
			showSkillForm = true;
		}
	}

	// ── Skill (knowledge) form ────────────────────────────────────────────────
	const SKILL_CATEGORIES: {
		value: 'generation' | 'analysis' | 'search' | 'data' | 'general';
		label: string;
	}[] = [
		{ value: 'general', label: 'General' },
		{ value: 'generation', label: 'Generation' },
		{ value: 'analysis', label: 'Analysis' },
		{ value: 'search', label: 'Search' },
		{ value: 'data', label: 'Data' }
	];
	const SKILL_ICONS_AVAILABLE = [
		'Sparkles',
		'Eye',
		'BarChart3',
		'TrendingUp',
		'Languages',
		'ImagePlus',
		'Brain',
		'Database'
	];

	let showSkillForm = $state(false);
	let newSkillName = $state('');
	let newSkillSlug = $state('');
	let newSkillDescription = $state('');
	let newSkillCategory = $state<'generation' | 'analysis' | 'search' | 'data' | 'general'>(
		'general'
	);
	let newSkillIcon = $state('Sparkles');
	let newSkillContent = $state('');
	const skillContentPlaceholder = `# Brand Voice Guide\n\n- Always use first-person plural ("we")\n- Tone: confident, warm, brief\n- Avoid corporate jargon\n\n## Examples\n...`;
	let isAddingSkill = $state(false);

	function slugifyName(value: string): string {
		return value
			.toLowerCase()
			.trim()
			.replace(/[^a-z0-9-]+/g, '-')
			.replace(/^-+|-+$/g, '')
			.slice(0, 64);
	}

	function onSkillNameInput(value: string) {
		newSkillName = value;
		// Auto-generate slug if user hasn't manually edited it.
		if (!newSkillSlug || newSkillSlug === slugifyName(newSkillName.slice(0, -1))) {
			newSkillSlug = slugifyName(value);
		}
	}

	function resetSkillForm() {
		newSkillName = '';
		newSkillSlug = '';
		newSkillDescription = '';
		newSkillCategory = 'general';
		newSkillIcon = 'Sparkles';
		newSkillContent = '';
	}

	async function addSkill() {
		if (!newSkillName.trim() || !newSkillDescription.trim() || !newSkillContent.trim()) return;
		isAddingSkill = true;
		try {
			const res = await fetch('/api/agents/skill-definitions', {
				method: 'POST',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify({
					name: newSkillName.trim(),
					slug: newSkillSlug.trim() || undefined,
					description: newSkillDescription.trim(),
					category: newSkillCategory,
					icon: newSkillIcon,
					content: newSkillContent,
					is_public: true
				})
			});
			if (!res.ok) {
				const body = (await res.json().catch(() => ({}))) as { message?: string };
				throw new Error(body.message ?? `HTTP ${res.status}`);
			}
			toast.success('Skill created', { description: newSkillName });
			resetSkillForm();
			showSkillForm = false;
			await invalidateAll();
		} catch (err) {
			toast.fromError(err, 'Could not create skill');
		} finally {
			isAddingSkill = false;
		}
	}

	// ── Connector form ────────────────────────────────────────────────────────
	const connectorTypes: { value: ConnectorType; label: string }[] = [
		{ value: 'mcp_server', label: 'MCP Server' },
		{ value: 'rest_api', label: 'REST API' },
		{ value: 'webhook', label: 'Webhook' },
		{ value: 'oauth', label: 'OAuth' }
	];

	let showConnectorForm = $state(false);
	let newConnType = $state<ConnectorType>('mcp_server');
	let newConnName = $state('');
	let newConnEndpoint = $state('');
	let isAddingConn = $state(false);

	// ── Memory consolidation ──────────────────────────────────────────────────
	let isConsolidating = $state(false);
	type ConsolidationResult = {
		slug: string;
		name: string;
		episodic_before: number;
		consolidated: number;
		kept: number;
		semantic_created: boolean;
	};
	let consolidationResults = $state<ConsolidationResult[]>([]);

	const agentsWithMemory = $derived(
		data.agents
			.filter((a) => a.memory_episodic > 0 || a.memory_semantic > 0)
			.sort(
				(a, b) => b.memory_episodic + b.memory_semantic - (a.memory_episodic + a.memory_semantic)
			)
	);

	async function runConsolidation() {
		isConsolidating = true;
		consolidationResults = [];
		try {
			const res = await fetch('/api/agents/consolidate', { method: 'POST' });
			if (!res.ok) throw new Error(await res.text());
			const { data: results } = await res.json();
			consolidationResults = results;
			toast.success('Memory consolidation complete', {
				description: `${results.length} agent(s) processed`
			});
			await invalidateAll();
		} catch (err) {
			toast.fromError(err, 'Consolidation failed');
		} finally {
			isConsolidating = false;
		}
	}

	async function addConnector() {
		if (!newConnName.trim()) return;
		isAddingConn = true;
		try {
			const body = {
				connector_type: newConnType,
				name: newConnName.trim(),
				endpoint_url: newConnEndpoint.trim() || null
			};
			const results = await Promise.allSettled(
				data.agents.map((a) =>
					fetch(`/api/agents/${a.id}/connectors`, {
						method: 'POST',
						headers: { 'Content-Type': 'application/json' },
						body: JSON.stringify(body)
					})
				)
			);
			const failed = results.filter((r) => r.status === 'rejected').length;
			const ok = data.agents.length - failed;
			if (failed > 0) {
				toast.warning(`Added to ${ok}/${data.agents.length} agent(s)`, {
					description: `${failed} failed`
				});
			} else {
				toast.success(`Connector added to ${ok} agent(s)`);
			}
			newConnName = '';
			newConnEndpoint = '';
			showConnectorForm = false;
			await invalidateAll();
		} catch (err) {
			toast.fromError(err, 'Could not add connector');
		} finally {
			isAddingConn = false;
		}
	}
</script>

<svelte:head>
	<title>Agents</title>
</svelte:head>

<div class="space-y-6 font-['Inter']">
	<!-- Header -->
	<header class="flex items-end justify-between py-2">
		<div>
			<h1 class="text-5xl font-black tracking-tighter text-base-content">Agents</h1>
			<p class="mt-2 font-medium" style="color: var(--text-muted);">
				Atomic agents, skills, and MCP connectors
			</p>
		</div>
		<div class="relative">
			<button
				class="btn gap-1.5 btn-sm"
				style="background: var(--color-primary); color: white;"
				onclick={() => {
					addMenuOpen = !addMenuOpen;
				}}
			>
				<Plus size={14} /> Add New <ChevronDown size={12} />
			</button>
			{#if addMenuOpen}
				<!-- svelte-ignore a11y_no_static_element_interactions -->
				<div
					class="fixed inset-0 z-40"
					onclick={() => {
						addMenuOpen = false;
					}}
					onkeydown={() => {}}
				></div>
				<div
					class="absolute top-full right-0 z-50 mt-1 flex w-48 flex-col overflow-hidden rounded-xl border shadow-xl"
					style="background: var(--surface-card); border-color: var(--border-subtle);"
				>
					<button
						class="flex items-center gap-2 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-purple-500/10"
						style="color: var(--text-muted);"
						onclick={() => handleAddChoice('agent')}
					>
						<Bot size={14} style="color: var(--color-primary);" /> Agent
					</button>
					<button
						class="flex items-center gap-2 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-cyan-500/10"
						style="color: var(--text-muted);"
						onclick={() => handleAddChoice('connector')}
					>
						<Plug size={14} style="color: #06b6d4;" /> Connector
					</button>
					<button
						class="flex items-center gap-2 px-4 py-2.5 text-left text-sm font-medium transition-colors hover:bg-green-500/10"
						style="color: var(--text-muted);"
						onclick={() => handleAddChoice('skill')}
					>
						<Brain size={14} style="color: #22c55e;" /> Skill
					</button>
				</div>
			{/if}
		</div>
	</header>

	<!-- Top Tabs: Agents | Connectors | Skills | Memory -->
	<div
		class="flex gap-1 rounded-2xl p-1"
		style="background: var(--surface-card); border: 1px solid var(--border-subtle); width: fit-content;"
	>
		<button
			class="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all"
			style="background: {topTab === 'agents'
				? 'rgba(147,51,234,0.15)'
				: 'transparent'}; color: {topTab === 'agents'
				? 'var(--color-primary)'
				: 'var(--text-muted)'};"
			onclick={() => (topTab = 'agents')}
		>
			<Bot size={14} /> Agents ({data.agents.length})
		</button>
		<button
			class="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all"
			style="background: {topTab === 'connectors'
				? 'rgba(6,182,212,0.15)'
				: 'transparent'}; color: {topTab === 'connectors' ? '#06b6d4' : 'var(--text-muted)'};"
			onclick={() => (topTab = 'connectors')}
		>
			<Plug size={14} /> Connectors ({groupedConnectors.length})
		</button>
		<button
			class="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all"
			style="background: {topTab === 'skills'
				? 'rgba(34,197,94,0.15)'
				: 'transparent'}; color: {topTab === 'skills' ? '#22c55e' : 'var(--text-muted)'};"
			onclick={() => (topTab = 'skills')}
		>
			<Brain size={14} /> Skills ({data.skillDefinitions.length})
		</button>
		<button
			class="flex items-center gap-2 rounded-xl px-4 py-2 text-sm font-bold transition-all"
			style="background: {topTab === 'memory'
				? 'rgba(251,191,36,0.15)'
				: 'transparent'}; color: {topTab === 'memory' ? '#f59e0b' : 'var(--text-muted)'};"
			onclick={() => (topTab = 'memory')}
		>
			<Database size={14} /> Memory ({data.memoryStats.totalEpisodic +
				data.memoryStats.totalSemantic})
		</button>
	</div>

	{#if topTab === 'agents'}
		<!-- Agent Filter -->
		<div class="flex gap-1.5">
			{#each filterTabs as tab (tab.id)}
				<button
					class="rounded-full border px-3 py-1 text-[10px] font-bold transition-all"
					style="border-color: {activeFilter === tab.id
						? 'rgba(147,51,234,0.5)'
						: 'var(--border-subtle)'}; background: {activeFilter === tab.id
						? 'rgba(147,51,234,0.12)'
						: 'transparent'}; color: {activeFilter === tab.id
						? 'var(--color-primary)'
						: 'var(--text-muted)'};"
					onclick={() => (activeFilter = tab.id)}
				>
					{tab.label}
				</button>
			{/each}
		</div>

		<!-- Agent Grid -->
		{#if filteredAgents.length === 0}
			<div
				class="glass-panel rounded-2xl p-12 text-center"
				style="background: var(--surface-card);"
			>
				<p class="text-4xl">🤖</p>
				<p class="mt-4 text-xs" style="color: var(--text-muted);">No agents in this category.</p>
			</div>
		{:else}
			<div class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
				{#each filteredAgents as agent (agent.id)}
					<a
						href="/agents/{agent.id}"
						class="glass-panel group relative flex flex-col gap-4 overflow-hidden rounded-2xl p-5 transition-all hover:-translate-y-0.5"
						style="background: var(--surface-card);"
					>
						<div class="flex items-start justify-between">
							<span class="text-3xl">{agent.avatar_emoji}</span>
							<span
								class="rounded-full border px-2 py-0.5 text-[9px] font-bold"
								style="background: rgba(6,182,212,0.08); border-color: rgba(6,182,212,0.25); color: #06b6d4;"
							>
								{modelLabel(agent.model_id)}
							</span>
						</div>

						<div class="flex-1">
							<h3 class="text-sm font-bold text-base-content">{agent.name}</h3>
							{#if agent.description}
								<p
									class="mt-1 line-clamp-2 text-[11px] leading-relaxed"
									style="color: var(--text-muted);"
								>
									{agent.description}
								</p>
							{/if}
						</div>

						<div
							class="flex items-center gap-3 border-t pt-3 text-[10px] font-bold"
							style="border-color: var(--border-subtle); color: var(--text-label);"
						>
							<span title="Skills">🧠 {agent.skill_count}</span>
							<span title="Connectors">🔌 {agent.connector_count}</span>
							<span title="Memory">💾 {agent.memory_count}</span>
						</div>
					</a>
				{/each}
			</div>
		{/if}
	{:else if topTab === 'connectors'}
		<!-- Connectors Tab -->
		{#if groupedConnectors.length === 0 && !showConnectorForm}
			<div
				class="glass-panel rounded-2xl p-12 text-center"
				style="background: var(--surface-card);"
			>
				<p class="text-4xl">🔌</p>
				<p class="mt-4 text-xs" style="color: var(--text-muted);">
					No connectors yet. Add one from the "Add New" button.
				</p>
			</div>
		{:else}
			<div class="flex flex-col gap-3">
				{#each groupedConnectors as group (group.endpoint_url)}
					<div
						class="glass-panel flex flex-col gap-3 rounded-2xl p-5"
						style="background: var(--surface-card);"
					>
						<div class="flex items-center gap-4">
							<div
								class="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl"
								style="background: rgba(6,182,212,0.12);"
							>
								<Plug size={16} style="color: #06b6d4;" />
							</div>
							<div class="min-w-0 flex-1">
								<div class="flex items-center gap-2">
									<span class="text-sm font-bold text-base-content"
										>{group.connector_type === 'mcp_server'
											? 'MCP Server'
											: group.connector_type}</span
									>
									<span
										class="rounded-full border px-1.5 py-0.5 text-[9px] font-bold"
										style="color: var(--text-label); border-color: var(--border-subtle);"
										>{group.connector_type}</span
									>
								</div>
								<p class="mt-0.5 truncate font-mono text-[10px]" style="color: var(--text-muted);">
									{group.endpoint_url}
								</p>
							</div>
							<span
								class="shrink-0 rounded-full border px-2.5 py-1 text-[10px] font-bold"
								style="color: {group.is_enabled
									? '#22c55e'
									: '#ef4444'}; background: {group.is_enabled
									? 'rgba(34,197,94,0.12)'
									: 'rgba(239,68,68,0.12)'}; border-color: {group.is_enabled
									? 'rgba(34,197,94,0.3)'
									: 'rgba(239,68,68,0.3)'};"
							>
								{group.is_enabled ? 'Active' : 'Disabled'}
							</span>
						</div>
						{#if group.agents.length > 0}
							<div
								class="flex flex-wrap gap-1.5 border-t pt-3"
								style="border-color: var(--border-subtle);"
							>
								<span class="text-[10px] font-bold" style="color: var(--text-label);"
									>Connected agents:</span
								>
								{#each group.agents as agent (agent.name)}
									<a
										href="/agents"
										class="rounded-full border px-2 py-0.5 text-[10px] font-bold transition-colors hover:border-purple-400/50"
										style="border-color: var(--border-subtle); color: var(--text-muted);"
									>
										{agent.name}
									</a>
								{/each}
							</div>
						{/if}
					</div>
				{/each}
			</div>
		{/if}

		<!-- Add Connector Form -->
		{#if showConnectorForm}
			<div
				class="glass-panel flex flex-col gap-4 rounded-2xl p-5"
				style="background: var(--surface-card);"
			>
				<p
					class="text-[10px] font-bold tracking-widest uppercase"
					style="color: var(--text-label);"
				>
					New Connector — attaches to all agents
				</p>
				<div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="gc-type">Type</label
						>
						<select
							id="gc-type"
							class="select-bordered select w-full select-sm"
							bind:value={newConnType}
						>
							{#each connectorTypes as ct (ct.value)}
								<option value={ct.value}>{ct.label}</option>
							{/each}
						</select>
					</div>
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="gc-name">Name</label
						>
						<input
							id="gc-name"
							type="text"
							class="input-bordered input input-sm w-full"
							placeholder="Connector name"
							bind:value={newConnName}
						/>
					</div>
					<div class="flex flex-col gap-1.5">
						<label
							class="text-[10px] font-bold tracking-widest uppercase"
							style="color: var(--text-label);"
							for="gc-url">Endpoint URL</label
						>
						<input
							id="gc-url"
							type="url"
							class="input-bordered input input-sm w-full"
							placeholder="https://..."
							bind:value={newConnEndpoint}
						/>
					</div>
				</div>
				<div class="flex gap-2">
					<button
						class="btn gap-1.5 btn-sm"
						style="background: var(--color-primary); color: white;"
						onclick={addConnector}
						disabled={isAddingConn || !newConnName.trim()}
					>
						{#if isAddingConn}
							<span class="loading loading-xs loading-spinner"></span>
						{:else}
							<Plus size={14} />
						{/if}
						Add
					</button>
					<button
						class="btn btn-ghost btn-sm"
						onclick={() => {
							showConnectorForm = false;
						}}
					>
						Cancel
					</button>
				</div>
			</div>
		{/if}
	{:else if topTab === 'skills'}
		<!-- Skill add form -->
		{#if showSkillForm}
			<div
				class="glass-panel mb-4 rounded-2xl p-5"
				style="background: var(--surface-card); border: 1px solid var(--border-subtle);"
			>
				<div class="mb-3 flex items-center justify-between">
					<div>
						<p class="text-sm font-bold text-base-content">New Skill (Knowledge)</p>
						<p class="text-[11px]" style="color: var(--text-muted);">
							A markdown skill definition. When attached to an agent it is injected into the system
							prompt.
						</p>
					</div>
					<button
						class="text-xs underline opacity-70 hover:opacity-100"
						style="color: var(--text-muted);"
						onclick={() => {
							showSkillForm = false;
							resetSkillForm();
						}}
					>
						Cancel
					</button>
				</div>

				<div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
					<label class="flex flex-col gap-1 text-xs">
						<span class="font-semibold" style="color: var(--text-muted);">Name *</span>
						<input
							type="text"
							class="input input-sm"
							placeholder="e.g. Brand Voice Guide"
							value={newSkillName}
							oninput={(e) => onSkillNameInput((e.currentTarget as HTMLInputElement).value)}
							maxlength="100"
						/>
					</label>

					<label class="flex flex-col gap-1 text-xs">
						<span class="font-semibold" style="color: var(--text-muted);">
							Slug <span class="font-normal opacity-60">(auto)</span>
						</span>
						<input
							type="text"
							class="input input-sm font-mono"
							placeholder="brand-voice-guide"
							bind:value={newSkillSlug}
							maxlength="64"
						/>
					</label>

					<label class="flex flex-col gap-1 text-xs sm:col-span-2">
						<span class="font-semibold" style="color: var(--text-muted);">Short description *</span>
						<input
							type="text"
							class="input input-sm"
							placeholder="What the skill does — one line."
							bind:value={newSkillDescription}
							maxlength="500"
						/>
					</label>

					<label class="flex flex-col gap-1 text-xs">
						<span class="font-semibold" style="color: var(--text-muted);">Category</span>
						<select class="select select-sm" bind:value={newSkillCategory}>
							{#each SKILL_CATEGORIES as cat (cat.value)}
								<option value={cat.value}>{cat.label}</option>
							{/each}
						</select>
					</label>

					<label class="flex flex-col gap-1 text-xs">
						<span class="font-semibold" style="color: var(--text-muted);">Icon (Lucide)</span>
						<select class="select select-sm" bind:value={newSkillIcon}>
							{#each SKILL_ICONS_AVAILABLE as ic (ic)}
								<option value={ic}>{ic}</option>
							{/each}
						</select>
					</label>

					<label class="flex flex-col gap-1 text-xs sm:col-span-2">
						<span class="font-semibold" style="color: var(--text-muted);">
							Content (Markdown) *
							<span class="font-normal opacity-60">— injected into the agent system prompt</span>
						</span>
						<textarea
							class="textarea font-mono textarea-sm"
							rows="8"
							placeholder={skillContentPlaceholder}
							bind:value={newSkillContent}
							maxlength="50000"
						></textarea>
						<span class="text-[10px] opacity-50">
							{newSkillContent.length} / 50,000 characters
						</span>
					</label>
				</div>

				<div class="mt-4 flex justify-end gap-2">
					<button
						class="btn gap-1.5 btn-sm"
						style="background: var(--color-primary); color: white;"
						onclick={addSkill}
						disabled={isAddingSkill ||
							!newSkillName.trim() ||
							!newSkillDescription.trim() ||
							!newSkillContent.trim()}
					>
						{#if isAddingSkill}
							<span class="loading loading-xs loading-spinner"></span> Creating…
						{:else}
							<Plus size={14} /> Create Skill
						{/if}
					</button>
				</div>
			</div>
		{/if}

		<!-- Skills Tab -->
		{#if data.skillDefinitions.length === 0 && !showSkillForm}
			<div
				class="glass-panel rounded-2xl p-12 text-center"
				style="background: var(--surface-card);"
			>
				<p class="text-4xl">🧠</p>
				<p class="mt-4 text-xs" style="color: var(--text-muted);">No skill definitions yet.</p>
				<button
					class="btn mt-3 gap-1.5 btn-sm"
					style="background: var(--color-primary); color: white;"
					onclick={() => {
						showSkillForm = true;
					}}
				>
					<Plus size={14} /> Create your first skill
				</button>
			</div>
		{:else if data.skillDefinitions.length > 0}
			<div class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
				{#each data.skillDefinitions as skill (skill.id)}
					{@const catColor =
						skill.category === 'generation'
							? '#a855f7'
							: skill.category === 'analysis'
								? '#06b6d4'
								: '#22c55e'}
					{@const IconComponent = skill.icon ? SKILL_ICON_MAP[skill.icon] : null}
					<div
						class="glass-panel flex flex-col gap-3 rounded-2xl p-5"
						style="background: var(--surface-card);"
					>
						<div class="flex items-start justify-between">
							<div
								class="flex h-10 w-10 items-center justify-center rounded-xl text-lg"
								style="background: rgba({catColor === '#a855f7'
									? '168,85,247'
									: catColor === '#06b6d4'
										? '6,182,212'
										: '34,197,94'},0.12);"
							>
								{#if IconComponent}
									<IconComponent size={18} style="color: {catColor};" />
								{:else}
									🧠
								{/if}
							</div>
							<span
								class="rounded-full border px-2 py-0.5 text-[9px] font-bold uppercase"
								style="color: {catColor}; border-color: {catColor}40; background: {catColor}15;"
							>
								{skill.category}
							</span>
						</div>
						<div>
							<h3 class="text-sm font-bold text-base-content">{skill.name}</h3>
							{#if skill.description}
								<p
									class="mt-1 line-clamp-2 text-[11px] leading-relaxed"
									style="color: var(--text-muted);"
								>
									{skill.description}
								</p>
							{/if}
						</div>
						<div
							class="flex items-center gap-2 border-t pt-2 text-[9px] font-bold tracking-wider uppercase"
							style="border-color: var(--border-subtle); color: var(--text-label);"
						>
							<span class="font-mono">{skill.slug}</span>
							{#if skill.is_system}
								<span style="color: var(--color-primary);">system</span>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{/if}
	{:else if topTab === 'memory'}
		<!-- Memory Tab -->
		<div class="flex flex-col gap-5">
			<!-- Stats row -->
			<div class="grid grid-cols-2 gap-3 sm:grid-cols-4">
				<div class="glass-panel rounded-2xl p-4" style="background: var(--surface-card);">
					<p
						class="text-[10px] font-bold tracking-wider uppercase"
						style="color: var(--text-label);"
					>
						Total Memory
					</p>
					<p class="mt-1 text-2xl font-black text-base-content">
						{data.memoryStats.totalEpisodic + data.memoryStats.totalSemantic}
					</p>
				</div>
				<div class="glass-panel rounded-2xl p-4" style="background: var(--surface-card);">
					<p class="text-[10px] font-bold tracking-wider uppercase" style="color: #f59e0b;">
						Episodic
					</p>
					<p class="mt-1 text-2xl font-black" style="color: #f59e0b;">
						{data.memoryStats.totalEpisodic}
					</p>
				</div>
				<div class="glass-panel rounded-2xl p-4" style="background: var(--surface-card);">
					<p class="text-[10px] font-bold tracking-wider uppercase" style="color: #22c55e;">
						Semantic
					</p>
					<p class="mt-1 text-2xl font-black" style="color: #22c55e;">
						{data.memoryStats.totalSemantic}
					</p>
				</div>
				<div
					class="glass-panel flex items-center justify-center rounded-2xl p-4"
					style="background: var(--surface-card);"
				>
					<button
						class="btn gap-1.5 btn-sm"
						style="background: #f59e0b; color: white;"
						onclick={runConsolidation}
						disabled={isConsolidating}
					>
						{#if isConsolidating}
							<span class="loading loading-xs loading-spinner"></span> Consolidating...
						{:else}
							<Zap size={14} /> Consolidate
						{/if}
					</button>
				</div>
			</div>

			<!-- Consolidation results -->
			{#if consolidationResults.length > 0}
				<div
					class="glass-panel flex flex-col gap-2 rounded-2xl p-4"
					style="background: var(--surface-card);"
				>
					<p
						class="text-[10px] font-bold tracking-wider uppercase"
						style="color: var(--text-label);"
					>
						Last consolidation result
					</p>
					{#each consolidationResults as r (r.slug)}
						<div
							class="flex items-center gap-3 rounded-xl px-3 py-2"
							style="background: var(--surface-popup);"
						>
							<span class="text-xs font-bold text-base-content">{r.name}</span>
							{#if r.semantic_created}
								<span
									class="rounded-full px-2 py-0.5 text-[9px] font-bold"
									style="background: rgba(34,197,94,0.12); color: #22c55e;"
								>
									{r.consolidated} episodic → 1 semantic
								</span>
							{:else}
								<span class="text-[10px]" style="color: var(--text-muted);">
									{r.episodic_before <= 5 ? 'Sufficient (≤5)' : 'Skipped'}
								</span>
							{/if}
							<span class="ml-auto text-[10px]" style="color: var(--text-label);"
								>{r.kept} kept</span
							>
						</div>
					{/each}
				</div>
			{/if}

			<!-- Per-agent memory breakdown -->
			{#if agentsWithMemory.length === 0}
				<div
					class="glass-panel rounded-2xl p-12 text-center"
					style="background: var(--surface-card);"
				>
					<p class="text-4xl">💾</p>
					<p class="mt-4 text-xs" style="color: var(--text-muted);">No memory records yet.</p>
				</div>
			{:else}
				<div class="flex flex-col gap-2">
					{#each agentsWithMemory as agent (agent.id)}
						<a
							href="/agents/{agent.id}"
							class="glass-panel flex items-center gap-4 rounded-2xl p-4 transition-all hover:-translate-y-0.5"
							style="background: var(--surface-card);"
						>
							<span class="text-2xl">{agent.avatar_emoji}</span>
							<div class="min-w-0 flex-1">
								<p class="text-sm font-bold text-base-content">{agent.name}</p>
								<p class="text-[10px]" style="color: var(--text-muted);">{agent.slug}</p>
							</div>
							<div class="flex items-center gap-3">
								{#if agent.memory_episodic > 0}
									<div class="flex flex-col items-center">
										<span class="text-lg font-black" style="color: #f59e0b;"
											>{agent.memory_episodic}</span
										>
										<span class="text-[8px] font-bold uppercase" style="color: var(--text-label);"
											>Episodic</span
										>
									</div>
								{/if}
								{#if agent.memory_semantic > 0}
									<div class="flex flex-col items-center">
										<span class="text-lg font-black" style="color: #22c55e;"
											>{agent.memory_semantic}</span
										>
										<span class="text-[8px] font-bold uppercase" style="color: var(--text-label);"
											>Semantic</span
										>
									</div>
								{/if}
								{#if agent.memory_episodic > 5}
									<span
										class="rounded-full px-2 py-0.5 text-[9px] font-bold"
										style="background: rgba(245,158,11,0.15); color: #f59e0b;"
									>
										Awaiting consolidation
									</span>
								{/if}
							</div>
						</a>
					{/each}
				</div>
			{/if}
		</div>
	{/if}
</div>

<AgentCreationModal
	open={modalOpen}
	onclose={() => {
		modalOpen = false;
	}}
	oncreated={handleAgentCreated}
/>
