-- Drop de Ofertas — dashboard com login, equipe e financeiro
-- Rode no SQL Editor do Supabase (depois do schema.sql)

create table if not exists public.perfis (
  user_id uuid primary key references auth.users(id) on delete cascade,
  nome text not null,
  email text not null default '',
  papel text not null default 'membro' check (papel in ('admin','membro')),
  aprovado boolean not null default false,
  percentual numeric(5,2) not null default 100 check (percentual >= 0 and percentual <= 100),
  criado_em timestamptz not null default now()
);

create table if not exists public.lancamentos (
  id bigint generated always as identity primary key,
  quem text not null,
  oferta_id text not null default '',
  descricao text not null default '',
  valor_venda numeric(12,2) not null default 0,
  comissao numeric(12,2) not null default 0,
  percentual_aplicado numeric(5,2) not null default 100,
  valor_admin numeric(12,2) generated always as (round(comissao * percentual_aplicado / 100, 2)) stored,
  pago boolean not null default false,
  data date not null default current_date,
  criado_em timestamptz not null default now()
);

create or replace function public.eh_admin()
returns boolean language sql security definer set search_path = public as $$
  select exists (select 1 from public.perfis p where p.user_id = auth.uid() and p.papel = 'admin' and p.aprovado);
$$;

create or replace function public.meu_nome()
returns text language sql security definer set search_path = public as $$
  select nome from public.perfis where user_id = auth.uid() and aprovado;
$$;

-- Ao criar conta, nasce um perfil pendente. O primeiro usuário vira admin aprovado.
create or replace function public.criar_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
declare primeiro boolean;
begin
  select not exists (select 1 from public.perfis) into primeiro;
  insert into public.perfis (user_id, nome, email, papel, aprovado)
  values (new.id,
          coalesce(new.raw_user_meta_data->>'nome', split_part(new.email, '@', 1)),
          coalesce(new.email, ''),
          case when primeiro then 'admin' else 'membro' end,
          primeiro)
  on conflict (user_id) do nothing;
  return new;
end $$;

drop trigger if exists ao_criar_usuario on auth.users;
create trigger ao_criar_usuario after insert on auth.users
  for each row execute function public.criar_perfil();

alter table public.perfis enable row level security;
alter table public.lancamentos enable row level security;

drop policy if exists "perfil proprio ou admin" on public.perfis;
create policy "perfil proprio ou admin" on public.perfis
  for select to authenticated using (user_id = auth.uid() or public.eh_admin());

drop policy if exists "admin edita perfis" on public.perfis;
create policy "admin edita perfis" on public.perfis
  for update to authenticated using (public.eh_admin()) with check (public.eh_admin());

drop policy if exists "lancamentos admin ou dono" on public.lancamentos;
create policy "lancamentos admin ou dono" on public.lancamentos
  for select to authenticated using (public.eh_admin() or quem = public.meu_nome());

drop policy if exists "admin gerencia lancamentos" on public.lancamentos;
create policy "admin gerencia lancamentos" on public.lancamentos
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Admin também cadastra/edita anúncios pelo dashboard
drop policy if exists "admin gerencia anuncios" on public.anuncios;
create policy "admin gerencia anuncios" on public.anuncios
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

-- Admin gerencia a equipe que aparece no tracker público
drop policy if exists "admin gerencia equipe" on public.equipe;
create policy "admin gerencia equipe" on public.equipe
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());

grant select, update on public.perfis to authenticated;
grant select, insert, update, delete on public.lancamentos to authenticated;
grant insert, update, delete on public.anuncios to authenticated;
grant insert, update, delete on public.equipe to authenticated;
grant usage, select on sequence public.lancamentos_id_seq to authenticated;
grant usage, select on sequence public.anuncios_id_seq to authenticated;

-- Admin lê os cliques dos anúncios no dashboard
drop policy if exists "admin le cliques" on public.anuncio_cliques;
create policy "admin le cliques" on public.anuncio_cliques
  for select to authenticated using (public.eh_admin());
grant select on public.anuncio_cliques to authenticated;

-- Missão da equipe no tracker: categorias de cada pessoa (vazio = todas)
alter table public.perfis add column if not exists categorias text[] not null default '{}';
update public.perfis set categorias = array['Monitores','Periféricos','Áudio','PC Gamer','Celulares','Games']
  where nome = 'Cristian' and categorias = '{}';

-- Quem copia no tracker registra com o próprio nome do perfil aprovado
drop policy if exists "postagens registro da equipe" on public.postagens;
create policy "postagens registro da equipe" on public.postagens
  for insert to anon, authenticated
  with check (
    exists (select 1 from public.equipe e where e.nome = quem)
    or quem = public.meu_nome()
  );

-- Correção 2026-12-23: confirmar envio no tracker não movia pra "já enviados".
-- O nome do perfil pode não existir em equipe e a FK barrava o registro.
insert into public.equipe (nome, categorias)
  select nome, coalesce(categorias, '{}') from public.perfis
  on conflict (nome) do nothing;
alter table public.postagens drop constraint if exists postagens_quem_fkey;

-- Ofertas coladas pelo dashboard (colar link de afiliado + Enter)
create table if not exists public.ofertas_site (
  id text primary key,
  titulo text not null,
  preco numeric,
  preco_antigo numeric,
  imagem text default '',
  imagens jsonb default '[]'::jsonb,
  video text default '',
  link text not null unique,
  categoria text not null default 'Outros',
  loja text not null default 'mercadolivre',
  cupom jsonb,
  frete_gratis boolean not null default false,
  avaliacao numeric,
  avaliacoes integer,
  parcelas text default '',
  obs text default '',
  status text not null default 'valida',
  responsavel text default '',
  criado_em timestamptz not null default now()
);
alter table public.ofertas_site enable row level security;
drop policy if exists "ofertas leitura publica" on public.ofertas_site;
create policy "ofertas leitura publica" on public.ofertas_site
  for select to anon, authenticated using (true);
drop policy if exists "admin gerencia ofertas" on public.ofertas_site;
create policy "admin gerencia ofertas" on public.ofertas_site
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
grant select on public.ofertas_site to anon, authenticated;
grant insert, update, delete on public.ofertas_site to authenticated;

-- Gerenciamento pelo dashboard (2026-12-23): apagar produtos e registros
create table if not exists public.ofertas_ocultas (
  link text primary key,
  criado_em timestamptz not null default now()
);
alter table public.ofertas_ocultas enable row level security;
drop policy if exists "ocultas leitura publica" on public.ofertas_ocultas;
create policy "ocultas leitura publica" on public.ofertas_ocultas
  for select to anon, authenticated using (true);
drop policy if exists "admin gerencia ocultas" on public.ofertas_ocultas;
create policy "admin gerencia ocultas" on public.ofertas_ocultas
  for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
grant select on public.ofertas_ocultas to anon, authenticated;
grant insert, update, delete on public.ofertas_ocultas to authenticated;

drop policy if exists "admin apaga postagens" on public.postagens;
create policy "admin apaga postagens" on public.postagens
  for delete to authenticated using (public.eh_admin());
grant delete on public.postagens to authenticated;

drop policy if exists "admin apaga lancamentos" on public.lancamentos;
create policy "admin apaga lancamentos" on public.lancamentos
  for delete to authenticated using (public.eh_admin());
grant delete on public.lancamentos to authenticated;

-- Categorias criadas pelo admin: hoje guardadas na linha __categorias__ da
-- ofertas_site (leitura pública, escrita admin). Tabela própria opcional:
create table if not exists public.categorias (
  nome text primary key,
  criado_em timestamptz not null default now()
);
alter table public.categorias enable row level security;
drop policy if exists "categorias leitura publica" on public.categorias;
create policy "categorias leitura publica" on public.categorias for select to anon, authenticated using (true);
drop policy if exists "admin gerencia categorias" on public.categorias;
create policy "admin gerencia categorias" on public.categorias for all to authenticated using (public.eh_admin()) with check (public.eh_admin());
grant select on public.categorias to anon, authenticated;
grant insert, update, delete on public.categorias to authenticated;

-- Galeria (links originais da loja): rodar se a tabela ja existia
-- alter table public.ofertas_site add column if not exists imagens jsonb default '[]'::jsonb;
-- alter table public.ofertas_site add column if not exists video text default '';

-- Relatorios do site: eventos anonimos (busca, categoria, clique em produto).
-- Sem dado pessoal: so o termo/categoria/produto e a data.
create table if not exists public.eventos_site (
  id bigint generated always as identity primary key,
  tipo text not null check (tipo in ('busca','categoria','clique_produto')),
  termo text check (termo is null or char_length(termo) <= 120),
  categoria text check (categoria is null or char_length(categoria) <= 80),
  produto text check (produto is null or char_length(produto) <= 200),
  criado_em timestamptz not null default now()
);
alter table public.eventos_site enable row level security;
drop policy if exists "eventos registro publico" on public.eventos_site;
create policy "eventos registro publico" on public.eventos_site
  for insert to anon, authenticated with check (true);
drop policy if exists "eventos leitura admin" on public.eventos_site;
create policy "eventos leitura admin" on public.eventos_site
  for select to authenticated using (public.eh_admin());
grant insert on public.eventos_site to anon, authenticated;
grant select on public.eventos_site to authenticated;
grant usage, select on sequence public.eventos_site_id_seq to anon, authenticated;
