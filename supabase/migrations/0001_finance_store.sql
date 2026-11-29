-- SISMNV: armazenamento compartilhado do Financeiro
-- Cada linha guarda uma coleção inteira (contas, lançamentos, categorias...) em JSON.
-- Só usuários logados E cadastrados em public.sismnv_members leem ou gravam.

-- 1) Lista de usuários autorizados a usar o sistema
create table if not exists public.sismnv_members (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.sismnv_members enable row level security;

create or replace function public.is_sismnv_member()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.sismnv_members m where m.user_id = (select auth.uid()));
$$;
revoke all on function public.is_sismnv_member() from public, anon;
grant execute on function public.is_sismnv_member() to authenticated;

-- cada membro consegue ver só a própria linha (para o app saber se está autorizado)
create policy "membro ve a propria linha" on public.sismnv_members
  for select to authenticated using (user_id = (select auth.uid()));

-- 2) Dados do Financeiro
create table if not exists public.finance_store (
  key text primary key check (key in (
    'accounts', 'credit_cards', 'entities', 'categories',
    'transactions', 'transfers', 'fixed_assets'
  )),
  data jsonb not null,
  updated_at timestamptz not null default now(),
  updated_by uuid references auth.users(id) on delete set null
);
alter table public.finance_store enable row level security;

create policy "membros leem financeiro" on public.finance_store
  for select to authenticated using ((select public.is_sismnv_member()));
create policy "membros inserem financeiro" on public.finance_store
  for insert to authenticated with check ((select public.is_sismnv_member()));
create policy "membros atualizam financeiro" on public.finance_store
  for update to authenticated
  using ((select public.is_sismnv_member()))
  with check ((select public.is_sismnv_member()));

create or replace function public.finance_store_touch()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  new.updated_by := (select auth.uid());
  return new;
end;
$$;

create trigger finance_store_touch
  before insert or update on public.finance_store
  for each row execute function public.finance_store_touch();

-- 3) Acesso pela API: só usuários logados (as regras acima filtram quem é membro).
--    Necessário porque o projeto foi criado sem "Grant API access to new tables automatically".
revoke all on public.sismnv_members, public.finance_store from anon;
grant usage on schema public to authenticated;
grant select on public.sismnv_members to authenticated;
grant select, insert, update on public.finance_store to authenticated;

-- 4) Atualização em tempo real entre aparelhos
alter publication supabase_realtime add table public.finance_store;
