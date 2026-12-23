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
