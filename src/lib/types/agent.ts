// ── Agent Framework Types ──────────────────────────────────
//
// Genericized for the starter. The agents table type union is
// 'analytics' | 'optimization' | 'research' | 'custom' (no marketing
// 'creative_production'). agent_memories has scope + memory_type and
// NO cp_*/pipeline FK columns.

export type AgentType = 'analytics' | 'optimization' | 'research' | 'custom';

export type AgentKind = 'planner' | 'custom' | 'critic' | 'recovery' | 'analyzer';

export type AgentMemoryScope = 'episodic' | 'semantic' | 'procedural';
export type AgentMemoryType = 'general' | 'preference' | 'performance' | 'insight';

export type ConnectorType = 'mcp_server' | 'rest_api' | 'webhook' | 'oauth';
export type HealthStatus = 'healthy' | 'degraded' | 'down' | 'unknown';

export interface Agent {
	id: string;
	user_id: string;
	name: string;
	slug: string;
	description: string | null;
	type: AgentType;
	avatar_emoji: string;
	system_prompt: string;
	model_provider: string;
	model_id: string;
	max_tokens: number;
	temperature: number;
	output_schema: Record<string, unknown> | null;
	is_public: boolean;
	is_archived: boolean;
	kind: AgentKind;
	tool_bindings: unknown[];
	metadata: Record<string, unknown>;
	created_at: string;
	updated_at: string;
	// Joined relations (optional)
	skills?: AgentSkill[];
	connectors?: AgentConnector[];
	memories_count?: number;
}

export interface AgentMemory {
	id: string;
	agent_id: string;
	user_id: string | null;
	scope: AgentMemoryScope;
	memory_type: AgentMemoryType;
	title: string;
	content: string;
	keywords: string[];
	importance: number;
	metadata: Record<string, unknown>;
	created_at: string;
	updated_at: string;
}

export interface AgentSkill {
	id: string;
	agent_id: string;
	skill_key: string | null;
	skill_type: 'executable' | 'knowledge';
	skill_definition_id: string | null;
	config: Record<string, unknown>;
	is_enabled: boolean;
	created_at: string;
}

export interface AgentConnector {
	id: string;
	agent_id: string;
	connector_type: ConnectorType;
	name: string;
	endpoint_url: string | null;
	auth_config: Record<string, unknown>;
	is_enabled: boolean;
	health_status: HealthStatus;
	last_checked_at: string | null;
	created_at: string;
	updated_at: string;
}

export interface AgentSkillDefinition {
	id: string;
	name: string;
	slug: string;
	description: string;
	category: 'generation' | 'analysis' | 'search' | 'data' | 'general';
	icon: string;
	content: string;
	is_system: boolean;
	is_public: boolean;
	created_by: string | null;
	created_at: string;
	updated_at: string;
}

export interface SkillDefinition {
	key: string;
	name: string;
	description: string;
	category: 'search' | 'data' | 'vision' | 'generation';
	icon: string;
}

export const AGENT_TYPE_LABELS: Record<AgentType, string> = {
	analytics: 'Analytics',
	optimization: 'Optimization',
	research: 'Research',
	custom: 'Custom'
};

export const MEMORY_TYPE_LABELS: Record<AgentMemoryType, string> = {
	general: 'General',
	preference: 'Preference',
	performance: 'Performance',
	insight: 'Insight'
};
