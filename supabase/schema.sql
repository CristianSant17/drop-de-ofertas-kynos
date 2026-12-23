-- Drop de Ofertas — banco de postagens (Supabase / Postgres)
-- Rode este arquivo inteiro no SQL Editor do seu projeto Supabase.

create table if not exists public.equipe (
  nome text primary key,
  categorias text[] not null default '{}',
  criado_em timestamptz not null default now()
);

create table if not exists public.postagens (
  id bigint generated always as identity primary key,
  oferta_id text not null check (char_length(oferta_id) between 1 and 200),
  quem text not null references public.equipe(nome),
  canal text not null default 'whatsapp' check (canal in ('whatsapp', 'discord')),
  acao text not null default 'postou' check (acao in ('copiou', 'postou')),
  quando timestamptz not null default now(),
  unique (oferta_id, quem, canal, acao)
);

insert into public.equipe (nome, categorias) values
  ('Cristian', array['Monitores','Periféricos','Áudio','PC Gamer','Celulares','Games']),
  ('Carioca', array['Casa Tech'])
on conflict (nome) do update set categorias = excluded.categorias;

alter table public.equipe enable row level security;
alter table public.postagens enable row level security;

drop policy if exists "equipe leitura publica" on public.equipe;
create policy "equipe leitura publica" on public.equipe
  for select to anon, authenticated using (true);

drop policy if exists "postagens leitura publica" on public.postagens;
create policy "postagens leitura publica" on public.postagens
  for select to anon, authenticated using (true);

drop policy if exists "postagens registro da equipe" on public.postagens;
create policy "postagens registro da equipe" on public.postagens
  for insert to anon, authenticated
  with check (exists (select 1 from public.equipe e where e.nome = quem));

grant select on public.equipe to anon, authenticated;
grant select, insert on public.postagens to anon, authenticated;
grant usage, select on sequence public.postagens_id_seq to anon, authenticated;

-- Sem policies de update/delete: ninguém apaga nem altera registro pela API pública.
-- Pra adicionar admin novo: insert into public.equipe values ('Nome', array['Categoria']);

-- Anúncios próprios / patrocinados (ex.: divulgar Instagram de alguém)
create table if not exists public.anuncios (
  id bigint generated always as identity primary key,
  titulo text not null check (char_length(titulo) between 1 and 120),
  descricao text not null default '' check (char_length(descricao) <= 300),
  imagem_url text not null default '',
  link text not null check (link like 'https://%'),
  tipo text not null default 'patrocinado' check (tipo in ('patrocinado','instagram','casa')),
  posicao text not null default 'feed' check (posicao in ('topo','feed')),
  prioridade int not null default 0,
  ativo boolean not null default true,
  inicio timestamptz,
  fim timestamptz,
  criado_em timestamptz not null default now()
);

create table if not exists public.anuncio_cliques (
  id bigint generated always as identity primary key,
  anuncio_id bigint not null references public.anuncios(id),
  quando timestamptz not null default now()
);

alter table public.anuncios enable row level security;
alter table public.anuncio_cliques enable row level security;

drop policy if exists "anuncios ativos leitura publica" on public.anuncios;
create policy "anuncios ativos leitura publica" on public.anuncios
  for select to anon, authenticated
  using (ativo and (inicio is null or inicio <= now()) and (fim is null or fim >= now()));

drop policy if exists "cliques registro publico" on public.anuncio_cliques;
create policy "cliques registro publico" on public.anuncio_cliques
  for insert to anon, authenticated with check (true);

grant select on public.anuncios to anon, authenticated;
grant insert on public.anuncio_cliques to anon, authenticated;
grant usage, select on sequence public.anuncio_cliques_id_seq to anon, authenticated;

-- Cadastro de anúncio é pelo painel do Supabase (Table Editor > anuncios),
-- nunca pela API pública. Exemplo:
-- insert into public.anuncios (titulo, descricao, link, tipo, posicao)
-- values ('@fulano no Instagram', 'Segue lá pra acompanhar', 'https://instagram.com/fulano', 'instagram', 'feed');
