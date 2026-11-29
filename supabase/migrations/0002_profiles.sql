-- SISMNV: perfil do usuário (nome e foto) guardado no servidor,
-- para a foto aparecer em qualquer aparelho e já na tela de login.

create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  name text,
  avatar text check (avatar is null or length(avatar) < 400000),
  updated_at timestamptz not null default now()
);
alter table public.profiles enable row level security;

-- o e-mail do perfil é sempre o da conta (ninguém consegue "assumir" o e-mail de outra pessoa)
create or replace function public.profiles_sync_email()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.email := (select u.email from auth.users u where u.id = new.user_id);
  new.updated_at := now();
  return new;
end;
$$;

create trigger profiles_sync_email
  before insert or update on public.profiles
  for each row execute function public.profiles_sync_email();

create policy "membros leem perfis" on public.profiles
  for select to authenticated using ((select public.is_sismnv_member()));
create policy "usuario cria o proprio perfil" on public.profiles
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "usuario edita o proprio perfil" on public.profiles
  for update to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

revoke all on public.profiles from anon;
grant select, insert, update on public.profiles to authenticated;

-- foto na tela de login: devolve SÓ a foto de um membro autorizado, a partir do e-mail digitado
create or replace function public.login_avatar(p_email text)
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select p.avatar
  from public.profiles p
  join public.sismnv_members m on m.user_id = p.user_id
  where lower(p.email) = lower(trim(p_email))
  limit 1;
$$;
revoke all on function public.login_avatar(text) from public;
grant execute on function public.login_avatar(text) to anon, authenticated;
