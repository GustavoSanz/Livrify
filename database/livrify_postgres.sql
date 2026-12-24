-- ============================================================================
-- Base de dados PostgreSQL da Livrify (para correr no Query Tool do pgAdmin 4)
-- Passo 1: No pgAdmin, cria uma base de dados chamada: livrify
-- Passo 2: Abre o Query Tool dentro da base de dados "livrify" e executa este script.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS pgcrypto;

-- 1) Utilizadores e estatística diária de leitura
CREATE TABLE IF NOT EXISTS public.utilizadores (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  email text NOT NULL UNIQUE,
  password_hash text,
  google_sub text UNIQUE,
  avatar_url text,
  minutos_hoje integer NOT NULL DEFAULT 0,
  segundos_hoje integer NOT NULL DEFAULT 0,
  data_leitura text,
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now()
);

-- 2) Biblioteca e progresso de leitura por utilizador
CREATE TABLE IF NOT EXISTS public.livros_utilizador (
  user_id uuid NOT NULL REFERENCES public.utilizadores(id) ON DELETE CASCADE,
  id text NOT NULL,
  titulo text NOT NULL,
  autor text NOT NULL,
  categoria text NOT NULL DEFAULT 'Romance',
  ano_publicado text NOT NULL DEFAULT 'N/D',
  formato text NOT NULL DEFAULT 'EPUB',
  tamanho text NOT NULL DEFAULT 'Livro completo',
  sinopse text NOT NULL DEFAULT '',
  capa_url text NOT NULL DEFAULT 'assets/shapes.svg',
  total_paginas integer NOT NULL DEFAULT 120,
  pagina_atual integer NOT NULL DEFAULT 1,
  descarregado boolean NOT NULL DEFAULT false,
  adicionado_em text NOT NULL DEFAULT 'Hoje',
  ultima_leitura_em timestamptz,
  texto_url text,
  livro_completo boolean NOT NULL DEFAULT false,
  para_ti boolean NOT NULL DEFAULT false,
  capitulos jsonb NOT NULL DEFAULT '[]'::jsonb,
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (user_id, id)
);

CREATE INDEX IF NOT EXISTS idx_livros_ultima_leitura
  ON public.livros_utilizador (user_id, ultima_leitura_em DESC);

-- 3) Destaques e notas do TextBook por utilizador
CREATE TABLE IF NOT EXISTS public.notas_textbook (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES public.utilizadores(id) ON DELETE CASCADE,
  livro_id text NOT NULL,
  livro_titulo text NOT NULL,
  livro_autor text NOT NULL,
  livro_capa text NOT NULL DEFAULT 'assets/shapes.svg',
  citacao text NOT NULL,
  comentario text NOT NULL DEFAULT '',
  desenho_data_url text,
  tags text[] NOT NULL DEFAULT '{}',
  tipo text NOT NULL CHECK (tipo IN ('destaque', 'nota')),
  cor text,
  dados_cifrados boolean NOT NULL DEFAULT false,
  criada_em timestamptz NOT NULL DEFAULT now(),
  atualizada_em timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_notas_textbook_atualizada
  ON public.notas_textbook (user_id, atualizada_em DESC);

-- 4) Controlo de versões / Auto-Update da APK (em conjunto com a Stopp-Store)
CREATE TABLE IF NOT EXISTS public.app_versoes (
  version_code integer PRIMARY KEY,
  version_name text NOT NULL,
  apk_url text NOT NULL,
  changelog text[] NOT NULL DEFAULT '{}',
  obrigatoria boolean NOT NULL DEFAULT false,
  criado_em timestamptz NOT NULL DEFAULT now()
);
