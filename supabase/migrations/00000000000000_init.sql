-- ============================================================
-- ai-dashboard-starter — consolidated initial schema
-- ------------------------------------------------------------
-- Marketing OS'un çekirdek altyapısının generic, tek-dosya hali.
-- Yeni bir Supabase projesine `supabase db push` ile uygulanır.
--
-- İçerik:
--   1. set_updated_at() trigger fn
--   2. user_roles (4 rol) + is_admin/is_superadmin/is_role + new-user trigger
--   3. user_features (opt-out feature flag)
--   4. RBAC v2: capabilities + role_capabilities + user_capability_overrides
--      + has_capability() + has_any_capability()
--   5. error_logs (internal error monitoring + slack/github/ai tracking)
--   6. AI agent framework: agents, agent_memories, agent_skills,
--      agent_connectors, agent_skill_definitions
--   7. items (örnek uçtan-uca feature)
--   8. Seeds: capabilities + role_capabilities (member, viewer)
--
-- İlk superadmin: signup sonrası SQL ile elle ata:
--   update public.user_roles set role='superadmin' where email='sen@firma.com';
-- ============================================================

-- ============================================================
-- 1. set_updated_at()
-- ============================================================
create or replace function public.set_updated_at()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ============================================================
-- 2. user_roles + role helpers + auto-provision trigger
-- ============================================================
create table if not exists public.user_roles (
  user_id    uuid primary key references auth.users(id) on delete cascade,
  email      text not null,
  full_name  text,
  role       text not null default 'viewer'
               check (role in ('superadmin', 'admin', 'member', 'viewer')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger user_roles_updated_at
  before update on public.user_roles
  for each row execute function public.set_updated_at();

-- SECURITY DEFINER role helpers (RLS recursion'ı önler)
create or replace function public.is_admin()
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role in ('admin', 'superadmin')
  );
$$;

create or replace function public.is_superadmin()
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = 'superadmin'
  );
$$;

create or replace function public.is_role(check_role text)
returns boolean language sql security definer set search_path = public stable as $$
  select exists (
    select 1 from public.user_roles
    where user_id = auth.uid() and role = check_role
  );
$$;

-- Auto-create a user_roles row when a new auth user signs up (default viewer).
create or replace function public.handle_new_user()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.user_roles (user_id, email, full_name, role)
  values (
    new.id,
    new.email,
    coalesce(new.raw_user_meta_data->>'full_name', split_part(new.email, '@', 1)),
    'viewer'
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- RLS
alter table public.user_roles enable row level security;

create policy "users can read own role"
  on public.user_roles for select using (auth.uid() = user_id);
create policy "admins can read all roles"
  on public.user_roles for select using (public.is_admin());
create policy "admins can update roles"
  on public.user_roles for update using (public.is_admin());
create policy "admins can insert roles"
  on public.user_roles for insert with check (public.is_admin());

-- ============================================================
-- 3. user_features — per-user feature overrides (opt-out)
-- ============================================================
create table if not exists public.user_features (
  user_id      uuid        not null references auth.users(id) on delete cascade,
  feature_slug text        not null,
  enabled      boolean     not null default true,
  granted_by   uuid        references auth.users(id) on delete set null,
  granted_at   timestamptz not null default now(),
  primary key (user_id, feature_slug)
);

create index if not exists idx_user_features_user_id on public.user_features(user_id);

alter table public.user_features enable row level security;

create policy "user_features_admin_all"
  on public.user_features for all
  using (public.is_admin()) with check (public.is_admin());
create policy "user_features_self_read"
  on public.user_features for select using (user_id = auth.uid());

-- ============================================================
-- 4. RBAC v2 — capabilities + role_capabilities + overrides
-- ============================================================
create table if not exists public.capabilities (
  key          text primary key,
  category     text not null check (category in ('nav','page','section','component','action','data')),
  resource     text,
  sub_resource text,
  action       text,
  description  text,
  is_dynamic   boolean not null default false,
  created_at   timestamptz not null default now()
);
create index if not exists idx_capabilities_category on public.capabilities(category);
create index if not exists idx_capabilities_resource on public.capabilities(resource);

create table if not exists public.role_capabilities (
  role            text not null,
  capability_key  text not null references public.capabilities(key) on delete cascade,
  level           text not null check (level in ('full','view','partial','none')),
  updated_by      uuid references auth.users(id) on delete set null,
  updated_at      timestamptz not null default now(),
  primary key (role, capability_key)
);
create index if not exists idx_role_capabilities_role on public.role_capabilities(role);
create trigger role_capabilities_updated_at
  before update on public.role_capabilities
  for each row execute function public.set_updated_at();

create table if not exists public.user_capability_overrides (
  user_id         uuid not null references auth.users(id) on delete cascade,
  capability_key  text not null references public.capabilities(key) on delete cascade,
  level           text not null check (level in ('full','view','partial','none')),
  created_by      uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  primary key (user_id, capability_key)
);
create index if not exists idx_user_cap_overrides_user on public.user_capability_overrides(user_id);
create trigger user_capability_overrides_updated_at
  before update on public.user_capability_overrides
  for each row execute function public.set_updated_at();

-- has_capability() — RLS + server-side capability lookup
create or replace function public.has_capability(cap_key text, min_level text default 'view')
returns boolean language plpgsql security definer stable set search_path = public as $$
declare
  resolved_level text;
  actual_rank int;
  required_rank int;
  user_role text;
begin
  if auth.uid() is null then return false; end if;

  select role into user_role from public.user_roles where user_id = auth.uid();

  -- superadmin bypass + admin default-full (explicit deny korunur)
  if user_role = 'superadmin' then return true; end if;

  select level into resolved_level
  from public.user_capability_overrides
  where user_id = auth.uid() and capability_key = cap_key limit 1;

  if resolved_level is null then
    select level into resolved_level
    from public.role_capabilities
    where role = user_role and capability_key = cap_key limit 1;
  end if;

  if resolved_level is null then
    resolved_level := case when user_role = 'admin' then 'full' else 'none' end;
  end if;

  actual_rank   := case resolved_level when 'full' then 3 when 'view' then 2 when 'partial' then 1 else 0 end;
  required_rank := case min_level      when 'full' then 3 when 'view' then 2 when 'partial' then 1 else 0 end;
  return actual_rank >= required_rank;
end;
$$;
grant execute on function public.has_capability(text, text) to authenticated;

create or replace function public.has_any_capability(cap_keys text[], min_level text default 'view')
returns boolean language plpgsql security definer stable set search_path = public as $$
declare k text;
begin
  if auth.uid() is null then return false; end if;
  if exists (select 1 from public.user_roles where user_id = auth.uid() and role = 'superadmin') then
    return true;
  end if;
  foreach k in array cap_keys loop
    if public.has_capability(k, min_level) then return true; end if;
  end loop;
  return false;
end;
$$;
grant execute on function public.has_any_capability(text[], text) to authenticated;

-- RLS
alter table public.capabilities enable row level security;
alter table public.role_capabilities enable row level security;
alter table public.user_capability_overrides enable row level security;

create policy "capabilities_read_all" on public.capabilities
  for select to authenticated using (true);
create policy "capabilities_superadmin_write" on public.capabilities
  for all to authenticated
  using ((select public.is_superadmin())) with check ((select public.is_superadmin()));

create policy "role_capabilities_read_all" on public.role_capabilities
  for select to authenticated using (true);
create policy "role_capabilities_admin_write" on public.role_capabilities
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

create policy "user_cap_overrides_self_read" on public.user_capability_overrides
  for select to authenticated using (user_id = (select auth.uid()));
create policy "user_cap_overrides_admin_all" on public.user_capability_overrides
  for all to authenticated
  using ((select public.is_admin())) with check ((select public.is_admin()));

-- ============================================================
-- 5. error_logs — internal error monitoring
-- ============================================================
create table if not exists public.error_logs (
  id                 uuid primary key default gen_random_uuid(),
  fingerprint        text not null,
  occurrence_count   int  not null default 1,
  affected_users     int  not null default 1,
  first_seen_at      timestamptz not null default now(),
  last_seen_at       timestamptz not null default now(),
  user_id            uuid references auth.users(id) on delete set null,
  user_email         text,
  user_name          text,
  severity           text not null default 'error',
  error_name         text,
  message            text not null,
  code               text,
  stack              jsonb,
  source             text not null,
  url                text,
  route_id           text,
  referrer           text,
  user_agent         text,
  browser            text,
  os                 text,
  viewport           text,
  request            jsonb,
  breadcrumbs        jsonb not null default '[]'::jsonb,
  tags               jsonb not null default '{}'::jsonb,
  extras             jsonb not null default '{}'::jsonb,
  environment        text not null,
  release            text,
  resolved           boolean not null default false,
  resolved_at        timestamptz,
  resolved_by        uuid references auth.users(id) on delete set null,
  ignored            boolean not null default false,
  notes              text,
  -- slack/github tracking
  slack_message_ts   text,
  gh_issue_url       text,
  gh_issue_number    int,
  -- AI root-cause analysis cache { text, sections[], generated_at }
  ai_analysis        jsonb
);

create index if not exists error_logs_fingerprint_idx on public.error_logs (fingerprint);
create index if not exists error_logs_last_seen_idx    on public.error_logs (last_seen_at desc);
create index if not exists error_logs_severity_idx     on public.error_logs (severity, last_seen_at desc);
create index if not exists error_logs_user_idx         on public.error_logs (user_id, last_seen_at desc);
create index if not exists error_logs_env_idx          on public.error_logs (environment, last_seen_at desc);
create index if not exists error_logs_release_idx      on public.error_logs (release, last_seen_at desc) where release is not null;
create index if not exists error_logs_triage_idx       on public.error_logs (last_seen_at desc)
  where resolved = false and ignored = false;

alter table public.error_logs enable row level security;

create policy "error_logs admin all"
  on public.error_logs for all to authenticated
  using ((select is_admin())) with check ((select is_admin()));
create policy "error_logs self insert"
  on public.error_logs for insert to authenticated
  with check (user_id = (select auth.uid()) or user_id is null);

-- ============================================================
-- 6. AI agent framework
-- ============================================================
create table if not exists public.agents (
  id              uuid primary key default gen_random_uuid(),
  user_id         uuid not null references auth.users(id) on delete cascade,
  name            text not null,
  slug            text not null,
  description     text,
  type            text not null default 'custom'
                    check (type in ('analytics', 'optimization', 'research', 'custom')),
  avatar_emoji    text default '🤖',
  system_prompt   text not null,
  model_provider  text not null default 'openrouter',
  model_id        text not null default 'anthropic/claude-sonnet-4-6',
  max_tokens      int not null default 8192,
  temperature     numeric(3,2) not null default 0.70,
  output_schema   jsonb,
  is_public       boolean not null default false,
  is_archived     boolean not null default false,
  kind            text default 'custom'
                    check (kind in ('planner','custom','critic','recovery','analyzer')),
  tool_bindings   jsonb not null default '[]',
  metadata        jsonb not null default '{}',
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (user_id, slug),
  unique (slug)
);
create trigger agents_updated_at before update on public.agents
  for each row execute function public.set_updated_at();
create index if not exists idx_agents_user_id   on public.agents(user_id);
create index if not exists idx_agents_slug       on public.agents(slug);
create index if not exists idx_agents_is_public  on public.agents(is_public) where is_public = true;

-- agent_memories — GENERIC (marketing'in cp_* FK'ları kaldırıldı)
create table if not exists public.agent_memories (
  id          uuid primary key default gen_random_uuid(),
  agent_id    uuid not null references public.agents(id) on delete cascade,
  user_id     uuid references auth.users(id) on delete cascade,
  scope       text not null default 'episodic'
                check (scope in ('episodic', 'semantic', 'procedural')),
  memory_type text not null default 'general'
                check (memory_type in ('general','preference','performance','insight')),
  title       text not null check (length(title) between 1 and 200),
  content     text not null,
  keywords    text[] not null default array[]::text[],
  importance  int not null default 5 check (importance between 1 and 10),
  metadata    jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger agent_memories_updated_at before update on public.agent_memories
  for each row execute function public.set_updated_at();
create index if not exists idx_agent_memories_agent_id   on public.agent_memories(agent_id);
create index if not exists idx_agent_memories_user_id    on public.agent_memories(user_id);
create index if not exists idx_agent_memories_importance on public.agent_memories(importance desc);
create index if not exists idx_agent_memories_keywords_gin on public.agent_memories using gin (keywords);

create table if not exists public.agent_skill_definitions (
  id            uuid primary key default gen_random_uuid(),
  name          text not null,
  slug          text not null unique,
  description   text not null,
  category      text not null default 'general'
                  check (category in ('generation', 'analysis', 'search', 'data', 'general')),
  icon          text default 'Sparkles',
  content       text not null,
  is_system     boolean not null default false,
  is_public     boolean not null default true,
  created_by    uuid references auth.users(id) on delete set null,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index if not exists idx_skill_defs_category on public.agent_skill_definitions(category);
create index if not exists idx_skill_defs_slug     on public.agent_skill_definitions(slug);
create trigger trg_skill_defs_updated_at before update on public.agent_skill_definitions
  for each row execute function public.set_updated_at();

create table if not exists public.agent_skills (
  id                  uuid primary key default gen_random_uuid(),
  agent_id            uuid not null references public.agents(id) on delete cascade,
  skill_key           text,
  skill_type          text not null default 'executable'
                        check (skill_type in ('executable', 'knowledge')),
  skill_definition_id uuid references public.agent_skill_definitions(id) on delete cascade,
  config              jsonb not null default '{}',
  is_enabled          boolean not null default true,
  created_at          timestamptz not null default now()
);
create index if not exists idx_agent_skills_agent_id on public.agent_skills(agent_id);
create unique index if not exists uq_agent_skills_executable
  on public.agent_skills(agent_id, skill_key) where skill_type = 'executable';
create unique index if not exists uq_agent_skills_knowledge
  on public.agent_skills(agent_id, skill_definition_id) where skill_type = 'knowledge';

create table if not exists public.agent_connectors (
  id              uuid primary key default gen_random_uuid(),
  agent_id        uuid not null references public.agents(id) on delete cascade,
  connector_type  text not null check (connector_type in ('mcp_server', 'rest_api', 'webhook', 'oauth')),
  name            text not null,
  endpoint_url    text,
  auth_config     jsonb not null default '{}',
  is_enabled      boolean not null default true,
  health_status   text default 'unknown' check (health_status in ('healthy', 'degraded', 'down', 'unknown')),
  last_checked_at timestamptz,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);
create trigger agent_connectors_updated_at before update on public.agent_connectors
  for each row execute function public.set_updated_at();
create index if not exists idx_agent_connectors_agent_id on public.agent_connectors(agent_id);

-- RLS — owner-scoped + public-read for shared agents
alter table public.agents enable row level security;
alter table public.agent_memories enable row level security;
alter table public.agent_skills enable row level security;
alter table public.agent_connectors enable row level security;
alter table public.agent_skill_definitions enable row level security;

create policy "agents_select_owner_or_public" on public.agents
  for select to authenticated using (user_id = auth.uid() or is_public = true or public.is_admin());
create policy "agents_write_owner" on public.agents
  for all to authenticated using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

create policy "agent_memories_select" on public.agent_memories
  for select to authenticated using (
    user_id = auth.uid() or public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_memories.agent_id
        and (a.is_public = true or a.user_id = auth.uid())
    )
  );
create policy "agent_memories_write_owner" on public.agent_memories
  for all to authenticated using (
    public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_memories.agent_id and a.user_id = auth.uid()
    )
  ) with check (
    public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_memories.agent_id and a.user_id = auth.uid()
    )
  );

create policy "agent_skills_owner" on public.agent_skills
  for all to authenticated using (
    public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_skills.agent_id and a.user_id = auth.uid()
    )
  ) with check (
    public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_skills.agent_id and a.user_id = auth.uid()
    )
  );

create policy "agent_connectors_owner" on public.agent_connectors
  for all to authenticated using (
    public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_connectors.agent_id and a.user_id = auth.uid()
    )
  ) with check (
    public.is_admin() or exists (
      select 1 from public.agents a where a.id = agent_connectors.agent_id and a.user_id = auth.uid()
    )
  );

create policy "skill_defs_read" on public.agent_skill_definitions
  for select to authenticated using (is_public = true or auth.uid() = created_by or public.is_admin());
create policy "skill_defs_insert" on public.agent_skill_definitions
  for insert to authenticated with check (true);
create policy "skill_defs_update" on public.agent_skill_definitions
  for update to authenticated using (auth.uid() = created_by and is_system = false);
create policy "skill_defs_delete" on public.agent_skill_definitions
  for delete to authenticated using (auth.uid() = created_by and is_system = false);

-- ============================================================
-- 7. items — örnek uçtan-uca feature (kopyalanacak referans)
-- ============================================================
create table if not exists public.items (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid not null references auth.users(id) on delete cascade,
  title       text not null,
  description text,
  status      text not null default 'active' check (status in ('active', 'archived')),
  metadata    jsonb not null default '{}',
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create trigger items_updated_at before update on public.items
  for each row execute function public.set_updated_at();
create index if not exists idx_items_user_id on public.items(user_id);
create index if not exists idx_items_status  on public.items(status, created_at desc);

alter table public.items enable row level security;
create policy "items_select" on public.items
  for select to authenticated using (user_id = auth.uid() or public.is_admin());
create policy "items_write_owner" on public.items
  for all to authenticated using (user_id = auth.uid() or public.is_admin())
  with check (user_id = auth.uid() or public.is_admin());

-- ============================================================
-- 8. SEED — capabilities (src/lib/capabilities.ts ile birebir)
-- ============================================================
insert into public.capabilities (key, category, resource, sub_resource, action, description) values
  -- NAV
  ('nav:dashboard',   'nav', 'dashboard', null, null, 'Sidebar: Dashboard'),
  ('nav:items',       'nav', 'items',     null, null, 'Sidebar: Items'),
  ('nav:agents',      'nav', 'agents',    null, null, 'Sidebar: Agents'),
  ('nav:admin',       'nav', 'admin',     null, null, 'Sidebar: Admin Panel'),
  ('nav:group:genel', 'nav', 'group', 'genel',  null, 'Sidebar group: Genel'),
  ('nav:group:sistem','nav', 'group', 'sistem', null, 'Sidebar group: Sistem'),
  -- PAGE
  ('page:dashboard',     'page', 'dashboard', null,     null, 'Sayfa: Dashboard'),
  ('page:items',         'page', 'items',     null,     null, 'Sayfa: Items list'),
  ('page:items:detail',  'page', 'items',     'detail', null, 'Sayfa: Item detay'),
  ('page:agents',        'page', 'agents',    null,     null, 'Sayfa: Agent hub'),
  ('page:agents:detail', 'page', 'agents',    'detail', null, 'Sayfa: Agent editor'),
  ('page:admin',         'page', 'admin',     null,     null, 'Sayfa: Admin Panel'),
  ('page:admin:users',   'page', 'admin',     'users',  null, 'Sayfa: User Management'),
  ('page:admin:errors',  'page', 'admin',     'errors', null, 'Sayfa: /admin/errors'),
  -- SECTION
  ('section:agents:tab-agents',          'section', 'agents', 'tab-agents',          null, 'Tab: Agents'),
  ('section:agents:tab-connectors',      'section', 'agents', 'tab-connectors',      null, 'Tab: Connectors'),
  ('section:agents:tab-skills',          'section', 'agents', 'tab-skills',          null, 'Tab: Skills'),
  ('section:agents:tab-memory',          'section', 'agents', 'tab-memory',          null, 'Tab: Memory'),
  ('section:admin:users-tab',            'section', 'admin',  'users-tab',           null, 'Tab: Users'),
  ('section:admin:feature-toggle-grid',  'section', 'admin',  'feature-toggle-grid', null, 'Section: Feature toggles'),
  -- COMPONENT
  ('component:items:create-button',         'component', 'items',  'create-button',       null, 'Button: Create item'),
  ('component:items:edit-button',           'component', 'items',  'edit-button',         null, 'Button: Edit item'),
  ('component:items:delete-button',         'component', 'items',  'delete-button',       null, 'Button: Delete item'),
  ('component:agents:create-button',        'component', 'agents', 'create-button',       null, 'Button: New agent'),
  ('component:agents:test-run-button',      'component', 'agents', 'test-run-button',     null, 'Button: Test run'),
  ('component:agents:edit-button',          'component', 'agents', 'edit-button',         null, 'Button: Edit agent'),
  ('component:agents:add-connector-button', 'component', 'agents', 'add-connector-button',null, 'Button: Add connector'),
  ('component:admin:role-dropdown',         'component', 'admin',  'role-dropdown',       null, 'Dropdown: Role'),
  ('component:admin:feature-toggle-grid',   'component', 'admin',  'feature-toggle-grid', null, 'Grid: Features'),
  -- ACTION
  ('action:items:create',                  'action', 'items',            null, 'create',        'POST /api/items'),
  ('action:items:edit',                    'action', 'items',            null, 'edit',          'PATCH /api/items/[id]'),
  ('action:items:delete',                  'action', 'items',            null, 'delete',        'DELETE /api/items/[id]'),
  ('action:agents:create',                 'action', 'agents',           null, 'create',        'POST agent'),
  ('action:agents:edit',                   'action', 'agents',           null, 'edit',          'PUT agent'),
  ('action:agents:test_run',               'action', 'agents',           null, 'test_run',      'POST agent test run'),
  ('action:agents:consolidate',            'action', 'agents',           null, 'consolidate',   'POST agent consolidate'),
  ('action:agent_skills:edit',             'action', 'agent-skills',     null, 'edit',          'PUT skill'),
  ('action:agent_connectors:edit',         'action', 'agent-connectors', null, 'edit',          'PUT connector'),
  ('action:agent_connectors:health_check', 'action', 'agent-connectors', null, 'health_check',  'POST connector health'),
  ('action:agent_memories:delete',         'action', 'agent-memories',   null, 'delete',        'DELETE memory'),
  ('action:issues:create',                 'action', 'issues',           null, 'create',        'POST issue (error → GitHub)'),
  ('action:admin:change_role',             'action', 'admin',            null, 'change_role',   'Rol değiştir'),
  ('action:admin:manage_features',         'action', 'admin',            null, 'manage_features','Feature toggle'),
  ('action:admin:view_errors',             'action', 'admin',            null, 'view_errors',   '/admin/errors view'),
  ('action:admin:resolve_error',           'action', 'admin',            null, 'resolve_error', 'Error resolve/ignore')
on conflict (key) do update set
  category = excluded.category, resource = excluded.resource,
  sub_resource = excluded.sub_resource, action = excluded.action,
  description = excluded.description;

-- ============================================================
-- 9. SEED — role_capabilities
-- ------------------------------------------------------------
-- superadmin → app-layer + has_capability() bypass eder (seed gerekmez).
-- admin      → effectiveCapLevel/has_capability default'u 'full' (seed gerekmez).
-- member     → çekirdek feature'lara view + write; admin yok.
-- viewer     → read-only; admin yok.
-- ============================================================

-- member: nav/page/section view (admin hariç)
insert into public.role_capabilities (role, capability_key, level)
select 'member', key, 'view' from public.capabilities
where category in ('nav','page','section') and resource <> 'admin' and key <> 'nav:admin'
on conflict (role, capability_key) do update set level = excluded.level;

-- member: component/action full (admin hariç)
insert into public.role_capabilities (role, capability_key, level)
select 'member', key, 'full' from public.capabilities
where category in ('component','action') and resource <> 'admin'
on conflict (role, capability_key) do update set level = excluded.level;

-- viewer: nav/page/section view (admin hariç), no write
insert into public.role_capabilities (role, capability_key, level)
select 'viewer', key, 'view' from public.capabilities
where category in ('nav','page','section') and resource <> 'admin' and key <> 'nav:admin'
on conflict (role, capability_key) do update set level = excluded.level;
