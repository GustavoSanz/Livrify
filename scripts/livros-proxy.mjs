// Servidor API + Proxy da Livrify (PostgreSQL via pgAdmin, livros completos e Gemini TTS).
import { execFile, spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';

const { Pool } = pg;
const PORTA = Number(process.env.PORT || 11435);
const HOST = process.env.HOST?.trim() || '127.0.0.1';
const PIPER_VOICES_DIR = process.env.PIPER_VOICES_DIR?.trim() || 'E:\\PiperVoices';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const STOPP_STORE_VERSION_URL = 'https://bina-server.taila8ef3d.ts.net/stopp-store/store-version.json';
const PACKAGE_NAME_LIVRIFY = 'pt.livrify.virtualbooks.app';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const RAIZ_PROJETO = path.resolve(__dirname, '..');

carregarEnvLocal(path.join(RAIZ_PROJETO, '.env'));

const OLLAMA_CHAT_URL = (process.env.OLLAMA_CHAT_URL || 'http://127.0.0.1:11434/api/chat').trim();
const OLLAMA_PRIMARY_CHAT_URL = (process.env.OLLAMA_PRIMARY_CHAT_URL || '').trim();
const OLLAMA_PRIMARY_TOKEN = (process.env.OLLAMA_PRIMARY_TOKEN || '').trim();
const OLLAMA_PRIMARY_PING_MS = Number(process.env.OLLAMA_PRIMARY_PING_MS || 2800);

const AUTH_SECRET =
  process.env.LIVRIFY_AUTH_SECRET?.trim() ||
  crypto
    .createHash('sha256')
    .update(`livrify-pg-${process.env.PGDATABASE || 'livrify'}-${process.env.PGPASSWORD || 'local'}`)
    .digest('hex');

const PREFIXO_CIFRA = 'enc:v1:';
const DATA_KEY = (() => {
  const bruto = process.env.LIVRIFY_DATA_KEY?.trim() || '';
  if (/^[0-9a-fA-F]{64}$/.test(bruto)) {
    return Buffer.from(bruto, 'hex');
  }
  if (bruto) {
    return crypto.createHash('sha256').update(`livrify-data-${bruto}`).digest();
  }
  return crypto.createHash('sha256').update(`livrify-data-v1-${AUTH_SECRET}`).digest();
})();
const BLIND_INDEX_KEY = crypto.createHmac('sha256', DATA_KEY).update('livrify-blind-index-v1').digest();

function estaCifrado(valor) {
  return typeof valor === 'string' && valor.startsWith(PREFIXO_CIFRA);
}

function cifrarTextoSensivel(valor) {
  if (valor === null || valor === undefined) {
    return valor;
  }
  const texto = String(valor);
  if (estaCifrado(texto)) {
    return texto;
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', DATA_KEY, iv);
  const cifrado = Buffer.concat([cipher.update(texto, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${PREFIXO_CIFRA}${iv.toString('base64url')}:${tag.toString('base64url')}:${cifrado.toString('base64url')}`;
}

function decifrarTextoSensivel(valor) {
  if (valor === null || valor === undefined) {
    return valor;
  }
  const texto = String(valor);
  if (!estaCifrado(texto)) {
    return texto;
  }
  try {
    const partes = texto.slice(PREFIXO_CIFRA.length).split(':');
    if (partes.length !== 3) {
      return '';
    }
    const [ivB64, tagB64, dadosB64] = partes;
    const iv = Buffer.from(ivB64, 'base64url');
    const tag = Buffer.from(tagB64, 'base64url');
    const dados = Buffer.from(dadosB64, 'base64url');
    const decipher = crypto.createDecipheriv('aes-256-gcm', DATA_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(dados), decipher.final()]).toString('utf8');
  } catch (erro) {
    console.error('[Crypto] Erro ao decifrar campo sensível:', erro.message);
    return '';
  }
}

function gerarIndiceCego(valor) {
  const texto = String(valor ?? '').trim();
  if (!texto) {
    return null;
  }
  return crypto.createHmac('sha256', BLIND_INDEX_KEY).update(texto).digest('hex');
}

function decifrarLinhaUtilizador(row) {
  if (!row) {
    return null;
  }
  return {
    ...row,
    nome: decifrarTextoSensivel(row.nome),
    email: decifrarTextoSensivel(row.email),
    ...(Object.prototype.hasOwnProperty.call(row, 'google_sub')
      ? { google_sub: row.google_sub ? decifrarTextoSensivel(row.google_sub) : null }
      : {}),
    ...(Object.prototype.hasOwnProperty.call(row, 'avatar_url')
      ? { avatar_url: row.avatar_url ? decifrarTextoSensivel(row.avatar_url) : null }
      : {}),
  };
}

const temConfigPg = Boolean(process.env.DATABASE_URL?.trim() || process.env.PGPASSWORD !== undefined);

const pool = temConfigPg
  ? new Pool(
      process.env.DATABASE_URL?.trim()
        ? { connectionString: process.env.DATABASE_URL.trim() }
        : {
            host: process.env.PGHOST || '127.0.0.1',
            port: Number(process.env.PGPORT || 5432),
            database: process.env.PGDATABASE || 'livrify',
            user: process.env.PGUSER || 'postgres',
            password: process.env.PGPASSWORD || '',
          },
    )
  : null;

if (pool) {
  pool.on('error', (erro) => {
    console.warn('[Postgres Pool aviso]:', erro instanceof Error ? erro.message : erro);
  });
}

function carregarEnvLocal(caminhoEnv) {
  if (!fs.existsSync(caminhoEnv)) return;
  const conteudo = fs.readFileSync(caminhoEnv, 'utf8');
  for (const linhaBruta of conteudo.split(/\r?\n/)) {
    const linha = linhaBruta.trim();
    if (!linha || linha.startsWith('#')) continue;
    const eq = linha.indexOf('=');
    if (eq === -1) continue;
    const chave = linha.slice(0, eq).trim();
    let valor = linha.slice(eq + 1).trim();
    if (
      (valor.startsWith('"') && valor.endsWith('"')) ||
      (valor.startsWith("'") && valor.endsWith("'"))
    ) {
      valor = valor.slice(1, -1);
    }
    if (process.env[chave] === undefined) {
      process.env[chave] = valor;
    }
  }
}

function cabecalhosCors(res, contentType = 'application/json; charset=utf-8') {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, x-goog-api-key');
  res.setHeader('Content-Type', contentType);
}

function responderJson(res, status, dados) {
  cabecalhosCors(res);
  res.writeHead(status);
  res.end(JSON.stringify(dados));
}

function lerCorpoJson(req, limiteBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let tamanho = 0;

    req.on('data', (chunk) => {
      tamanho += chunk.length;
      if (tamanho > limiteBytes) {
        reject(new Error('Pedido demasiado grande.'));
        req.destroy();
        return;
      }
      partes.push(chunk);
    });
    req.on('end', () => {
      try {
        const bruto = Buffer.concat(partes).toString('utf8') || '{}';
        resolve(JSON.parse(bruto));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function gerarHashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const hash = crypto.scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${hash}`;
}

function verificarPassword(password, guardado) {
  const [salt, hashHex] = String(guardado || '').split(':');
  if (!salt || !hashHex) return false;
  const calculado = crypto.scryptSync(password, salt, 64);
  const original = Buffer.from(hashHex, 'hex');
  if (calculado.length !== original.length) return false;
  return crypto.timingSafeEqual(calculado, original);
}

function assinarPayload(obj) {
  const payload = Buffer.from(JSON.stringify(obj)).toString('base64url');
  const assinatura = crypto.createHmac('sha256', AUTH_SECRET).update(payload).digest('base64url');
  return `${payload}.${assinatura}`;
}

function verificarPayloadAssinado(token) {
  if (!token) return null;
  const [payloadB64, assinatura] = String(token).split('.');
  if (!payloadB64 || !assinatura) return null;

  const esperada = crypto.createHmac('sha256', AUTH_SECRET).update(payloadB64).digest('base64url');
  const bufRecebida = Buffer.from(assinatura);
  const bufEsperada = Buffer.from(esperada);
  if (bufRecebida.length !== bufEsperada.length || !crypto.timingSafeEqual(bufRecebida, bufEsperada)) {
    return null;
  }

  try {
    const dados = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (typeof dados?.exp === 'number' && dados.exp < Date.now()) {
      return null;
    }
    return dados;
  } catch {
    return null;
  }
}

function criarToken(userId) {
  return assinarPayload({
    sub: userId,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  });
}

function validarToken(req) {
  const authHeader = req.headers.authorization || '';
  const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : '';
  const dados = verificarPayloadAssinado(token);
  return dados?.sub ? String(dados.sub) : null;
}

async function procurarUtilizadorGoogle(db, { subGoogle, emailGoogle, avatarGoogle }) {
  const subLimpo = String(subGoogle || '').trim();
  const emailLimpo = String(emailGoogle || '').trim().toLowerCase();
  const subHmac = gerarIndiceCego(subLimpo);
  const emailHmac = gerarIndiceCego(emailLimpo);

  const busca = await db.query(
    `SELECT id, nome, email, google_sub, avatar_url, minutos_hoje
     FROM public.utilizadores
     WHERE ($1::text IS NOT NULL AND google_sub_hmac = $1)
        OR ($2::text IS NOT NULL AND email_hmac = $2)
        OR google_sub = $3
        OR email = $4
     LIMIT 1`,
    [subHmac, emailHmac, subLimpo, emailLimpo],
  );

  const user = busca.rows[0];
  if (!user) {
    return null;
  }

  const nomeDecifrado = decifrarTextoSensivel(user.nome);
  const emailDecifrado = (decifrarTextoSensivel(user.email) || emailLimpo).trim().toLowerCase();
  const subDecifrado = (user.google_sub ? decifrarTextoSensivel(user.google_sub) : '') || subLimpo;
  const avatarDecifrado = avatarGoogle || (user.avatar_url ? decifrarTextoSensivel(user.avatar_url) : null);

  const nomeEnc = estaCifrado(user.nome) ? user.nome : cifrarTextoSensivel(nomeDecifrado);
  const emailEnc = estaCifrado(user.email) ? user.email : cifrarTextoSensivel(emailDecifrado);
  const emailHmacGuardado = gerarIndiceCego(emailDecifrado);
  const subEnc = user.google_sub && estaCifrado(user.google_sub) ? user.google_sub : cifrarTextoSensivel(subDecifrado);
  const subHmacGuardado = gerarIndiceCego(subDecifrado);
  const avatarEnc = avatarDecifrado ? cifrarTextoSensivel(avatarDecifrado) : null;

  const atualizado = await db.query(
    `UPDATE public.utilizadores
     SET nome = $1,
         email = $2,
         email_hmac = COALESCE(email_hmac, $3),
         google_sub = $4,
         google_sub_hmac = COALESCE(google_sub_hmac, $5),
         avatar_url = $6,
         dados_cifrados = true,
         atualizado_em = now()
     WHERE id = $7
     RETURNING id, nome, email, minutos_hoje`,
    [nomeEnc, emailEnc, emailHmacGuardado, subEnc, subHmacGuardado, avatarEnc, user.id],
  );
  return decifrarLinhaUtilizador(atualizado.rows[0]);
}

async function criarUtilizadorGoogle(db, { subGoogle, emailGoogle, nomeGoogle, avatarGoogle }) {
  const existente = await procurarUtilizadorGoogle(db, { subGoogle, emailGoogle, avatarGoogle });
  if (existente) {
    return { user: existente, criada: false };
  }

  const emailLimpo = String(emailGoogle || '').trim().toLowerCase();
  const subLimpo = String(subGoogle || '').trim();
  const nomeEnc = cifrarTextoSensivel(String(nomeGoogle || '').trim() || 'Leitor Livrify');
  const emailEnc = cifrarTextoSensivel(emailLimpo);
  const emailHmac = gerarIndiceCego(emailLimpo);
  const subEnc = cifrarTextoSensivel(subLimpo);
  const subHmac = gerarIndiceCego(subLimpo);
  const avatarEnc = avatarGoogle ? cifrarTextoSensivel(String(avatarGoogle)) : null;

  const inserido = await db.query(
    `INSERT INTO public.utilizadores (nome, email, email_hmac, google_sub, google_sub_hmac, avatar_url, dados_cifrados)
     VALUES ($1, $2, $3, $4, $5, $6, true)
     RETURNING id, nome, email, minutos_hoje`,
    [nomeEnc, emailEnc, emailHmac, subEnc, subHmac, avatarEnc],
  );
  return { user: decifrarLinhaUtilizador(inserido.rows[0]), criada: true };
}

function gerarRegistoTokenGoogle({ subGoogle, emailGoogle, nomeGoogle, avatarGoogle }) {
  return assinarPayload({
    tipo: 'google-registo',
    subGoogle,
    emailGoogle,
    nomeGoogle,
    avatarGoogle,
    exp: Date.now() + 10 * 60 * 1000,
  });
}

function responderHtml(res, status, html) {
  res.setHeader('Content-Type', 'text/html; charset=utf-8');
  res.writeHead(status);
  res.end(html);
}

function exigirPool(res) {
  if (!pool) {
    responderJson(res, 503, {
      erro: 'PostgreSQL não configurado. Cria o ficheiro .env com PGPASSWORD e corre database/livrify_postgres.sql no pgAdmin.',
    });
    return null;
  }
  return pool;
}

function exigirAuth(req, res) {
  const userId = validarToken(req);
  if (!userId) {
    responderJson(res, 401, { erro: 'Sessão inválida ou expirada.' });
    return null;
  }
  return userId;
}

async function upsertLivro(db, userId, livro) {
  await db.query(
    `INSERT INTO public.livros_utilizador (
      user_id, id, titulo, autor, categoria, ano_publicado, formato, tamanho,
      sinopse, capa_url, total_paginas, pagina_atual, descarregado,
      adicionado_em, ultima_leitura_em, texto_url, livro_completo, para_ti,
      capitulos, atualizado_em
    ) VALUES (
      $1, $2, $3, $4, $5, $6, $7, $8,
      $9, $10, $11, $12, $13,
      $14, $15, $16, $17, $18,
      $19::jsonb, now()
    )
    ON CONFLICT (user_id, id) DO UPDATE SET
      titulo = EXCLUDED.titulo,
      autor = EXCLUDED.autor,
      categoria = EXCLUDED.categoria,
      ano_publicado = EXCLUDED.ano_publicado,
      formato = EXCLUDED.formato,
      tamanho = EXCLUDED.tamanho,
      sinopse = EXCLUDED.sinopse,
      capa_url = EXCLUDED.capa_url,
      total_paginas = EXCLUDED.total_paginas,
      pagina_atual = EXCLUDED.pagina_atual,
      descarregado = EXCLUDED.descarregado,
      adicionado_em = EXCLUDED.adicionado_em,
      ultima_leitura_em = EXCLUDED.ultima_leitura_em,
      texto_url = EXCLUDED.texto_url,
      livro_completo = EXCLUDED.livro_completo,
      para_ti = EXCLUDED.para_ti,
      capitulos = EXCLUDED.capitulos,
      atualizado_em = now()`,
    [
      userId,
      String(livro.id),
      String(livro.titulo || 'Sem título'),
      String(livro.autor || 'Autor desconhecido'),
      String(livro.categoria || 'Romance'),
      String(livro.anoPublicado || 'N/D'),
      String(livro.formato || 'EPUB'),
      String(livro.tamanho || 'Livro completo'),
      String(livro.sinopse || ''),
      String(livro.capaUrl || 'assets/shapes.svg'),
      Number(livro.totalPaginas || 120),
      Number(livro.paginaAtual || 1),
      Boolean(livro.descarregado),
      String(livro.adicionadoEm || 'Hoje'),
      livro.ultimaLeituraEm ? new Date(livro.ultimaLeituraEm) : null,
      livro.textoUrl ? String(livro.textoUrl) : null,
      Boolean(livro.livroCompleto),
      Boolean(livro.paraTi),
      JSON.stringify(Array.isArray(livro.capitulos) ? livro.capitulos : []),
    ],
  );
}

function linhaParaLivro(row) {
  return {
    id: row.id,
    titulo: row.titulo,
    autor: row.autor,
    categoria: row.categoria,
    anoPublicado: row.ano_publicado,
    formato: row.formato,
    tamanho: row.tamanho,
    sinopse: row.sinopse,
    capaUrl: row.capa_url,
    totalPaginas: row.total_paginas,
    paginaAtual: row.pagina_atual,
    descarregado: row.descarregado,
    adicionadoEm: row.adicionado_em,
    ultimaLeituraEm: row.ultima_leitura_em ? new Date(row.ultima_leitura_em).toISOString() : undefined,
    textoUrl: row.texto_url ?? undefined,
    livroCompleto: row.livro_completo,
    paraTi: row.para_ti,
    capitulos: Array.isArray(row.capitulos) ? row.capitulos : [],
  };
}

async function upsertNota(db, userId, nota) {
  const desenho = nota.desenhoDataUrl ? String(nota.desenhoDataUrl).trim() : '';
  await db.query(
    `INSERT INTO public.notas_textbook (
      id, user_id, livro_id, livro_titulo, livro_autor, livro_capa,
      citacao, comentario, desenho_data_url, tags, tipo, cor, dados_cifrados, criada_em, atualizada_em
    ) VALUES (
      $1::uuid, $2::uuid, $3, $4, $5, $6,
      $7, $8, $9, $10::text[], $11, $12, true, $13::timestamptz, $14::timestamptz
    )
    ON CONFLICT (id) DO UPDATE SET
      livro_id = EXCLUDED.livro_id,
      livro_titulo = EXCLUDED.livro_titulo,
      livro_autor = EXCLUDED.livro_autor,
      livro_capa = EXCLUDED.livro_capa,
      citacao = EXCLUDED.citacao,
      comentario = EXCLUDED.comentario,
      desenho_data_url = EXCLUDED.desenho_data_url,
      tags = EXCLUDED.tags,
      tipo = EXCLUDED.tipo,
      cor = EXCLUDED.cor,
      dados_cifrados = true,
      atualizada_em = EXCLUDED.atualizada_em
    WHERE public.notas_textbook.user_id = EXCLUDED.user_id`,
    [
      String(nota.id),
      userId,
      String(nota.livroId),
      String(nota.livroTitulo),
      String(nota.livroAutor),
      String(nota.livroCapa || 'assets/shapes.svg'),
      cifrarTextoSensivel(String(nota.citacao || '')),
      cifrarTextoSensivel(String(nota.comentario || '')),
      desenho ? cifrarTextoSensivel(desenho) : null,
      Array.isArray(nota.tags) ? nota.tags.map(String) : [],
      nota.tipo === 'nota' ? 'nota' : 'destaque',
      nota.cor ? String(nota.cor) : 'amarelo',
      nota.criadaEm || new Date().toISOString(),
      nota.atualizadaEm || new Date().toISOString(),
    ],
  );
}

function linhaParaNota(row) {
  const desenhoDataUrl = row.desenho_data_url ? decifrarTextoSensivel(row.desenho_data_url) : '';
  return {
    id: row.id,
    livroId: row.livro_id,
    livroTitulo: row.livro_titulo,
    livroAutor: row.livro_autor,
    livroCapa: row.livro_capa,
    citacao: decifrarTextoSensivel(row.citacao),
    comentario: decifrarTextoSensivel(row.comentario),
    ...(desenhoDataUrl ? { desenhoDataUrl } : {}),
    tags: Array.isArray(row.tags) ? row.tags : [],
    tipo: row.tipo,
    ...(row.cor ? { cor: row.cor } : {}),
    criadaEm: new Date(row.criada_em).toISOString(),
    atualizadaEm: new Date(row.atualizada_em).toISOString(),
  };
}

const cacheCandidatosIa = {
  expiraEm: 0,
  itens: [],
};

function tituloLegivelLatino(texto = '') {
  const s = String(texto || '').trim();
  if (!s || s.length > 72) return false;
  return !/[\u0400-\u04FF\u4E00-\u9FFF\u0600-\u06FF\u0900-\u097F]/.test(s);
}

async function obterCandidatosReaisParaIa(livrosBase = []) {
  const agora = Date.now();
  if (agora > cacheCandidatosIa.expiraEm || cacheCandidatosIa.itens.length < 12) {
    const fontes = [
      fetch('https://openlibrary.org/search.json?q=ebook_access%3Apublic&sort=readinglog&limit=28&fields=title,author_name,ia,ebook_access', {
        signal: AbortSignal.timeout(8000),
      })
        .then((r) => (r.ok ? r.json() : {}))
        .then((d) =>
          (d.docs || [])
            .filter((w) => w.ebook_access === 'public' && Array.isArray(w.ia) && w.ia.length > 0 && tituloLegivelLatino(w.title))
            .map((w) => ({
              titulo: String(w.title || '').trim(),
              autor: String(w.author_name?.[0] || '').trim(),
              motivoBase: 'Livro completo em acesso público pronto para descarregar e ler na Livrify.',
            })),
        ),
      fetch('https://gutendex.com/books?page=1', {
        signal: AbortSignal.timeout(8000),
      })
        .then((r) => (r.ok ? r.json() : {}))
        .then((d) =>
          (d.results || [])
            .filter((b) => tituloLegivelLatino(b.title))
            .slice(0, 14)
            .map((b) => ({
              titulo: String(b.title || '').trim(),
              autor: String(b.authors?.[0]?.name || '').trim(),
              motivoBase: 'Obra integral em domínio público pronta para ler e ouvir.',
            })),
        ),
      fetch('https://gutendex.com/books?languages=pt', {
        signal: AbortSignal.timeout(8000),
      })
        .then((r) => (r.ok ? r.json() : {}))
        .then((d) =>
          (d.results || [])
            .filter((b) => tituloLegivelLatino(b.title))
            .slice(0, 10)
            .map((b) => ({
              titulo: String(b.title || '').trim(),
              autor: String(b.authors?.[0]?.name || '').trim(),
              motivoBase: 'Clássico integral em língua portuguesa disponível gratuitamente.',
            })),
        ),
    ];

    const res = await Promise.allSettled(fontes);
    const mapa = new Map();
    for (const r of res) {
      if (r.status !== 'fulfilled') continue;
      for (const item of r.value) {
        if (!item.titulo || !item.autor) continue;
        const chave = normalizarTextoPesquisa(item.titulo);
        if (!mapa.has(chave)) mapa.set(chave, item);
      }
    }
    if (mapa.size > 0) {
      cacheCandidatosIa.itens = [...mapa.values()];
      cacheCandidatosIa.expiraEm = agora + 30 * 60 * 1000;
    }
  }

  const excluir = new Set((livrosBase || []).map((t) => normalizarTextoPesquisa(t)));
  const filtrados = cacheCandidatosIa.itens.filter((c) => !excluir.has(normalizarTextoPesquisa(c.titulo)));
  const baralhados = [...filtrados];
  for (let i = baralhados.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [baralhados[i], baralhados[j]] = [baralhados[j], baralhados[i]];
  }
  return baralhados.slice(0, 16);
}

async function verificarLivroExisteOnline(titulo, autor = '') {
  const tituloNorm = normalizarTextoPesquisa(titulo);
  if (!tituloNorm || tituloNorm.length < 2) return null;

  const noPool = cacheCandidatosIa.itens.find((c) => normalizarTextoPesquisa(c.titulo) === tituloNorm);
  if (noPool) return noPool;

  const q = encodeURIComponent(`${titulo} ebook_access:public`.trim());
  const checks = await Promise.allSettled([
    fetch(`https://openlibrary.org/search.json?q=${q}&limit=5&fields=title,author_name,ebook_access,ia`, {
      signal: AbortSignal.timeout(4500),
    })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) =>
        (d.docs || []).find((doc) => {
          if (doc.ebook_access !== 'public' || !Array.isArray(doc.ia) || doc.ia.length === 0) return false;
          const t = normalizarTextoPesquisa(doc.title);
          return t === tituloNorm || (t.includes(tituloNorm) && tituloNorm.length >= 5);
        }),
      ),
    fetch(`https://gutendex.com/books?search=${encodeURIComponent(titulo)}`, {
      signal: AbortSignal.timeout(4500),
    })
      .then((r) => (r.ok ? r.json() : {}))
      .then((d) =>
        (d.results || []).find((b) => {
          const t = normalizarTextoPesquisa(b.title);
          return t === tituloNorm || (t.includes(tituloNorm) && tituloNorm.length >= 5);
        }),
      ),
  ]);

  for (const c of checks) {
    if (c.status === 'fulfilled' && c.value) {
      return {
        titulo: c.value.title || titulo,
        autor: c.value.author_name?.[0] || c.value.authors?.[0]?.name || autor,
      };
    }
  }
  return null;
}

async function validarECompletarRecomendacoes(listaBruta, livrosBase, candidatos) {
  const excluir = new Set((livrosBase || []).map((t) => normalizarTextoPesquisa(t)));
  const escolhidos = [];
  const usados = new Set();

  const verificados = await Promise.all(
    (listaBruta || []).slice(0, 5).map(async (rec) => {
      const titulo = String(rec?.titulo || '').trim();
      const autor = String(rec?.autor || '').trim();
      const motivo = String(rec?.motivo || '').trim();
      const norm = normalizarTextoPesquisa(titulo);
      if (!norm || excluir.has(norm)) return null;

      const candExato = candidatos.find((c) => normalizarTextoPesquisa(c.titulo) === norm);
      if (candExato) {
        return { titulo: candExato.titulo, autor: candExato.autor, motivo: motivo || candExato.motivoBase };
      }

      const real = await verificarLivroExisteOnline(titulo, autor);
      if (!real) return null;
      return {
        titulo: real.titulo,
        autor: real.autor || autor || 'Autor desconhecido',
        motivo: motivo || 'Recomendação verificada no catálogo online da Livrify.',
      };
    }),
  );

  for (const item of verificados) {
    if (!item) continue;
    const chave = normalizarTextoPesquisa(item.titulo);
    if (usados.has(chave)) continue;
    usados.add(chave);
    escolhidos.push(item);
    if (escolhidos.length >= 3) break;
  }

  for (const cand of candidatos) {
    if (escolhidos.length >= 3) break;
    const chave = normalizarTextoPesquisa(cand.titulo);
    if (usados.has(chave) || excluir.has(chave)) continue;
    usados.add(chave);
    escolhidos.push({
      titulo: cand.titulo,
      autor: cand.autor,
      motivo: cand.motivoBase || 'Sugestão popular verificada disponível para leitura e pesquisa.',
    });
  }

  return escolhidos.slice(0, 3);
}

function montarPromptRecomendacoes(livrosBase, candidatos = []) {
  const lista = Array.isArray(livrosBase) && livrosBase.length > 0
    ? livrosBase.map((t) => String(t)).join(', ')
    : "Let's Do Everything and Nothing, Home Home";

  if (Array.isArray(candidatos) && candidatos.length > 0) {
    const catalogoTexto = candidatos
      .map((c, idx) => `${idx + 1}. "${c.titulo}" — ${c.autor}`)
      .join('\n');
    return (
      `O leitor gosta destes livros: ${lista}.\n` +
      `Escolhe exatamente 3 livros REAIS da lista abaixo (mantém exatamente o título e autor originais sem traduzir nem inventar títulos novos) e escreve um motivo curto em português na propriedade "recomendacoes":\n` +
      catalogoTexto
    );
  }

  return (
    `O leitor gosta destes livros: ${lista}. ` +
    'Recomenda exatamente 3 livros REAIS E CONHECIDOS diferentes destes usando o título exato (sem inventar nem traduzir títulos). ' +
    'Escreve o motivo em português curto e cativante. Responde apenas em JSON na propriedade "recomendacoes".'
  );
}

function montarPromptAssistenteFrase({ frase, acao, pergunta, tituloLivro }) {
  const contexto = tituloLivro ? ` do livro "${tituloLivro}"` : '';
  const trecho = String(frase || '').trim().slice(0, 1800);

  if (acao === 'traduzir') {
    return (
      `Traduz para português natural e fluido (PT-PT) o seguinte excerto${contexto}, mantendo o tom literário:\n\n"${trecho}"`
    );
  }
  if (acao === 'resumir') {
    return (
      `Resume em português (PT-PT), em 2 ou 3 frases claras e diretas, a ideia principal deste excerto${contexto}:\n\n"${trecho}"`
    );
  }
  if (acao === 'perguntar' && pergunta) {
    return (
      `Com base neste excerto${contexto}:\n"${trecho}"\n\nResponde em português (PT-PT), de forma clara e útil, à pergunta do leitor: ${String(pergunta).trim()}`
    );
  }
  return (
    `Explica em português (PT-PT), de forma simples, clara e envolvente (como para um leitor jovem), o significado e o contexto desta frase/passagem${contexto}. Se houver palavras difíceis ou metáforas, explica-as brevemente:\n\n"${trecho}"`
  );
}

const _cacheEstadoOllama = {
  ts: 0,
  dados: null,
};

async function verificarEstadoOllama(forcar = false) {
  const agora = Date.now();
  if (!forcar && _cacheEstadoOllama.dados && agora - _cacheEstadoOllama.ts < 15000) {
    return _cacheEstadoOllama.dados;
  }

  let pcGpuPronto = false;
  if (OLLAMA_PRIMARY_CHAT_URL) {
    try {
      const headersToken = OLLAMA_PRIMARY_TOKEN ? { 'X-Ollama-Token': OLLAMA_PRIMARY_TOKEN } : {};
      const healthUrl = new URL('/health', OLLAMA_PRIMARY_CHAT_URL).toString();
      const resHealth = await fetch(healthUrl, {
        headers: headersToken,
        signal: AbortSignal.timeout(OLLAMA_PRIMARY_PING_MS),
      });
      pcGpuPronto = resHealth.ok;
    } catch {
      pcGpuPronto = false;
    }
  }

  let servidorCpuPronto = false;
  try {
    const tagsUrl = new URL('/api/tags', OLLAMA_CHAT_URL).toString();
    const resTags = await fetch(tagsUrl, { signal: AbortSignal.timeout(1500) });
    servidorCpuPronto = resTags.ok;
  } catch {
    servidorCpuPronto = false;
  }

  const estado = {
    disponivel: pcGpuPronto || servidorCpuPronto,
    modo: pcGpuPronto ? 'pc-gpu' : servidorCpuPronto ? 'bina-cpu' : 'offline',
    modoLento: !pcGpuPronto && servidorCpuPronto,
    discoExternoLigado: pcGpuPronto,
  };
  _cacheEstadoOllama.ts = agora;
  _cacheEstadoOllama.dados = estado;
  return estado;
}

async function tentarOllamaPrimarioPc(payload) {
  if (!OLLAMA_PRIMARY_CHAT_URL) {
    return null;
  }

  const headersToken = OLLAMA_PRIMARY_TOKEN ? { 'X-Ollama-Token': OLLAMA_PRIMARY_TOKEN } : {};
  const healthUrl = new URL('/health', OLLAMA_PRIMARY_CHAT_URL).toString();
  const resHealth = await fetch(healthUrl, {
    headers: headersToken,
    signal: AbortSignal.timeout(OLLAMA_PRIMARY_PING_MS),
  });
  if (!resHealth.ok) {
    throw new Error(`Agente PC respondeu HTTP ${resHealth.status}`);
  }

  const corpoPc = {
    ...payload,
    keep_alive: '3m',
  };
  if (corpoPc.options && typeof corpoPc.options.num_predict === 'number') {
    corpoPc.options = {
      ...corpoPc.options,
      num_predict: Math.max(corpoPc.options.num_predict, 420),
    };
  }

  const resposta = await fetch(OLLAMA_PRIMARY_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headersToken },
    signal: AbortSignal.timeout(70000),
    body: JSON.stringify(corpoPc),
  });
  if (!resposta.ok) {
    throw new Error(`Ollama PC devolveu ${resposta.status}`);
  }
  return resposta.json();
}

async function chamarOllamaChat(payload, timeoutMs = 90000) {
  if (OLLAMA_PRIMARY_CHAT_URL) {
    try {
      const dadosPc = await tentarOllamaPrimarioPc(payload);
      if (dadosPc) {
        _cacheEstadoOllama.ts = Date.now();
        _cacheEstadoOllama.dados = {
          disponivel: true,
          modo: 'pc-gpu',
          modoLento: false,
          discoExternoLigado: true,
        };
        return { dados: dadosPc, origem: 'pc-gpu' };
      }
    } catch (erroPc) {
      console.warn(
        `[IA] PC Windows indisponível (${erroPc instanceof Error ? erroPc.message : erroPc}); a usar bina-ollama.`,
      );
    }
  }

  const resposta = await fetch(OLLAMA_CHAT_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    signal: AbortSignal.timeout(timeoutMs),
    body: JSON.stringify({
      keep_alive: '30m',
      ...payload,
    }),
  });
  if (!resposta.ok) {
    throw new Error(`Ollama devolveu ${resposta.status}`);
  }
  _cacheEstadoOllama.ts = Date.now();
  _cacheEstadoOllama.dados = {
    disponivel: true,
    modo: 'bina-cpu',
    modoLento: true,
    discoExternoLigado: false,
  };
  return { dados: await resposta.json(), origem: 'bina-cpu' };
}

async function assistirFraseComOllama(params) {
  const { dados, origem } = await chamarOllamaChat({
    model: 'llama3.2:3b',
    stream: false,
    options: { num_predict: 300 },
    messages: [{ role: 'user', content: montarPromptAssistenteFrase(params) }],
  });
  const texto = String(dados?.message?.content || '').trim();
  if (!texto) {
    throw new Error('Ollama devolveu resposta vazia.');
  }
  return { texto, origem };
}

async function assistirFraseComGemini(params, apiKey) {
  const resposta = await fetch(GEMINI_INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: 'gemini-4-hydrogen',
      input: montarPromptAssistenteFrase(params),
    }),
  });
  if (!resposta.ok) {
    throw new Error(`Gemini devolveu ${resposta.status}`);
  }
  const dados = await resposta.json();
  const blocos = [];
  if (Array.isArray(dados?.steps)) {
    for (const passo of dados.steps) {
      if (Array.isArray(passo?.content)) blocos.push(...passo.content);
    }
  }
  if (Array.isArray(dados?.outputs)) blocos.push(...dados.outputs);
  const texto = String(blocos.filter((b) => b?.type === 'text' && b?.text).at(-1)?.text || '').trim();
  if (!texto) {
    throw new Error('Gemini devolveu resposta vazia.');
  }
  return texto;
}

async function recomendarComOllama(livrosBase) {
  const candidatos = await obterCandidatosReaisParaIa(livrosBase);
  const { dados, origem } = await chamarOllamaChat({
    model: 'llama3.2:3b',
    stream: false,
    options: { num_predict: 300 },
    format: {
      type: 'object',
      properties: {
        recomendacoes: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              titulo: { type: 'string' },
              autor: { type: 'string' },
              motivo: { type: 'string' },
            },
            required: ['titulo', 'autor', 'motivo'],
          },
        },
      },
      required: ['recomendacoes'],
    },
    messages: [{ role: 'user', content: montarPromptRecomendacoes(livrosBase, candidatos) }],
  });
  const parsed = JSON.parse(dados?.message?.content || '{}');
  const verificadas = await validarECompletarRecomendacoes(parsed?.recomendacoes || [], livrosBase, candidatos);
  if (verificadas.length === 0) {
    throw new Error('Ollama sem recomendações válidas.');
  }
  return { recomendacoes: verificadas, origem };
}

async function recomendarComGemini(livrosBase, apiKey) {
  const candidatos = await obterCandidatosReaisParaIa(livrosBase);
  const resposta = await fetch(GEMINI_INTERACTIONS_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-goog-api-key': apiKey,
    },
    signal: AbortSignal.timeout(25000),
    body: JSON.stringify({
      model: 'gemini-4-hydrogen',
      input: montarPromptRecomendacoes(livrosBase, candidatos),
      response_mime_type: 'application/json',
      response_format: {
        type: 'object',
        properties: {
          recomendacoes: {
            type: 'array',
            items: {
              type: 'object',
              properties: {
                titulo: { type: 'string' },
                autor: { type: 'string' },
                motivo: { type: 'string' },
              },
              required: ['titulo', 'autor', 'motivo'],
            },
          },
        },
        required: ['recomendacoes'],
      },
    }),
  });

  if (!resposta.ok) {
    throw new Error(`Gemini devolveu ${resposta.status}`);
  }
  const dados = await resposta.json();
  const blocos = [];
  if (Array.isArray(dados?.steps)) {
    for (const passo of dados.steps) {
      if (Array.isArray(passo?.content)) blocos.push(...passo.content);
    }
  }
  if (Array.isArray(dados?.outputs)) blocos.push(...dados.outputs);
  const texto = blocos.filter((b) => b?.type === 'text' && b?.text).at(-1)?.text || '{}';
  const parsed = JSON.parse(texto);
  const verificadas = await validarECompletarRecomendacoes(parsed?.recomendacoes || [], livrosBase, candidatos);
  if (verificadas.length === 0) {
    throw new Error('Gemini sem recomendações válidas.');
  }
  return verificadas;
}

const REGEX_SUFIXO_ENCLITICO = /^(me|te|se|lhe|lhes|nos|vos|lo|la|los|las|no|na|nos|nas|o|a|os|as)$/i;
const REGEX_PREFIXO_COMPOSTO =
  /^(ex|pre|pré|pos|pós|pro|pró|sub|vice|anti|super|auto|semi|contra|recem|recém|grao|grão|bem|mal)$/i;

function decodificarBufferTexto(buf) {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buf);
  } catch {
    try {
      return new TextDecoder('windows-1252').decode(buf);
    } catch {
      return buf.toString('utf8');
    }
  }
}

function limparTextoLivro(bruto) {
  let texto = String(bruto || '')
    .replace(/\uFEFF/g, '')
    .replace(/[\u200B-\u200D]/g, '')
    .replace(/\u00A0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n');

  const inicio = texto.search(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (inicio !== -1) {
    const fimLinha = texto.indexOf('\n', inicio);
    texto = fimLinha !== -1 ? texto.slice(fimLinha + 1) : texto;
  }

  const fim = texto.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (fim !== -1) {
    texto = texto.slice(0, fim);
  }

  texto = texto
    .replace(/ﬁ/g, 'fi')
    .replace(/ﬂ/g, 'fl')
    .replace(/ﬀ/g, 'ff')
    .replace(/ﬃ/g, 'ffi')
    .replace(/ﬄ/g, 'ffl')
    .replace(/\^a\b/g, 'ª')
    .replace(/\^o\b/g, 'º')
    .replace(/sr\.\s*ª/gi, 'Sr.ª');

  texto = texto
    .split('\n')
    .map((l) => l.replace(/[ \t]+/g, ' ').trimEnd())
    .filter((l) => {
      const s = l.trim();
      if (!s) return true;
      if (/^\d{1,4}$/.test(s)) return false;
      if (/^[\^~|\\_*#%+=]{2,}$/.test(s)) return false;
      if (/^(?:OS MAIAS|EÇA DE QUEIR[ÓO]S)\s*\d*$/i.test(s) && s.length <= 24) return false;
      return true;
    })
    .join('\n');

  texto = texto.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ]{2,})-\s*\n+\s*([A-Za-zÀ-ÖØ-öø-ÿ]{2,})/g,
    (m, antes, depois) =>
      REGEX_PREFIXO_COMPOSTO.test(antes) || REGEX_SUFIXO_ENCLITICO.test(depois)
        ? `${antes}-${depois}`
        : `${antes}${depois}`,
  );

  texto = texto.replace(
    /([A-Za-zÀ-ÖØ-öø-ÿ]{2,})-\s+([a-zà-öø-ÿ]{2,})/g,
    (m, antes, depois) =>
      REGEX_PREFIXO_COMPOSTO.test(antes) || REGEX_SUFIXO_ENCLITICO.test(depois)
        ? `${antes}-${depois}`
        : `${antes}${depois}`,
  );

  texto = texto
    .replace(/_([A-Za-zÀ-ÖØ-öø-ÿ0-9 ,.;:!?'-]{2,80})_/g, '$1')
    .replace(/—\s*—\s*/g, '— ')
    .replace(/\s+([,.;:!?»])/g, '$1')
    .replace(/\n{3,}/g, '\n\n');

  return texto.trim();
}

async function obterTextoInternetArchive(iaId) {
  const headers = {
    'User-Agent': 'Livrify/1.4 (Android; Ionic)',
    Accept: 'application/json, text/plain, */*',
  };
  const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(iaId)}`, {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!metaRes.ok) {
    throw new Error(`Archive metadata devolveu ${metaRes.status}`);
  }
  const meta = await metaRes.json();
  const ficheiros = (meta.files || []).filter(
    (f) => f.name && f.name.endsWith('.txt') && !f.private && f.private !== 'true',
  );
  if (ficheiros.length === 0) {
    throw new Error('Este livro não tem ficheiro de texto público aberto no Internet Archive.');
  }

  const escolhido = ficheiros.find((f) => !f.name.endsWith('_djvu.txt')) || ficheiros[0];
  const dlRes = await fetch(
    `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(escolhido.name)}`,
    { headers, redirect: 'follow', signal: AbortSignal.timeout(20000) },
  );
  if (!dlRes.ok) {
    throw new Error(`Archive download devolveu ${dlRes.status}`);
  }
  const buf = Buffer.from(await dlRes.arrayBuffer());
  return limparTextoLivro(decodificarBufferTexto(buf));
}

async function obterEpubInternetArchiveBuffer(iaId) {
  const headers = {
    'User-Agent': 'Livrify/1.4 (Android; Ionic)',
    Accept: 'application/epub+zip, application/octet-stream, */*',
  };
  const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(iaId)}`, {
    headers,
    signal: AbortSignal.timeout(12000),
  });
  if (!metaRes.ok) {
    throw new Error(`Archive metadata devolveu ${metaRes.status}`);
  }
  const meta = await metaRes.json();
  const epubs = (meta.files || []).filter(
    (f) => f.name && /\.epub$/i.test(f.name) && !f.private && f.private !== 'true',
  );
  if (epubs.length === 0) {
    return null;
  }
  const escolhido =
    epubs.find((f) => !/images/i.test(f.name) && !/hocr/i.test(f.name)) || epubs[0];
  const dlRes = await fetch(
    `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(escolhido.name)}`,
    { headers, redirect: 'follow', signal: AbortSignal.timeout(25000) },
  );
  if (!dlRes.ok) {
    return null;
  }
  return Buffer.from(await dlRes.arrayBuffer());
}

const PDF_ALLOWLIST_INICIAL = [
  'https://henriquedias.com/downloads/aprenda_a_programar.pdf',
  'https://do1.dr-chuck.com/pythonlearn/PT_br/pythonlearn.pdf',
  'https://www.ime.usp.br/~jef/apostila.pdf',
  'https://dicasdeprogramacao.com.br/download/ebook-logica-de-programacao-para-iniciantes.pdf',
];

const cacheCatalogoGithub = {
  expiraEm: 0,
  itens: [],
  urlsPermitidos: new Set(PDF_ALLOWLIST_INICIAL),
};

function ehUrlPublicaSegura(urlTexto) {
  try {
    const parsed = new URL(urlTexto);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false;
    const h = parsed.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '::1' ||
      h.startsWith('127.') ||
      h.startsWith('10.') ||
      h.startsWith('192.168.') ||
      h.startsWith('169.254.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

function normalizarUrlGithubParaRaw(url) {
  const m = url.match(/^https:\/\/github\.com\/([^/]+)\/([^/]+)\/blob\/([^/]+)\/(.+)$/i);
  if (m) {
    return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}/${m[4]}`;
  }
  return url;
}

function normalizarTextoPesquisa(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

function tokenizarPalavrasPesquisa(texto) {
  const norm = normalizarTextoPesquisa(texto);
  return norm ? norm.split(/[^a-z0-9]+/i).filter(Boolean) : [];
}

function pontuarItemGithub(item, termos, queryNorm) {
  const tituloNorm = normalizarTextoPesquisa(item.titulo);
  const autorLimpo = normalizarTextoPesquisa(
    String(item.autor || '')
      .replace(/•\s*github\s*\([^)]+\)/gi, '')
      .replace(/\((?:pdf|epub|txt|pt-pt|pt-br|en)\)/gi, ''),
  );
  const palavrasTitulo = tokenizarPalavrasPesquisa(tituloNorm);
  const palavrasAutor = tokenizarPalavrasPesquisa(autorLimpo);
  const todasPalavras = [...palavrasTitulo, ...palavrasAutor];

  const bateTodos = termos.every(
    (t) => todasPalavras.some((p) => p.startsWith(t)) || (t.length >= 4 && tituloNorm.includes(t)),
  );
  if (!bateTodos) return 0;

  let pontos = 10;
  if (tituloNorm === queryNorm) pontos += 120;
  else if (tituloNorm.startsWith(queryNorm)) pontos += 80;
  if (termos.every((t) => palavrasTitulo.some((p) => p.startsWith(t)) || (t.length >= 4 && tituloNorm.includes(t)))) {
    pontos += 50;
  }
  return pontos;
}

async function obterCatalogoGitHub(query = '') {
  const agora = Date.now();
  if (agora > cacheCatalogoGithub.expiraEm || cacheCatalogoGithub.itens.length === 0) {
    const fontes = [
      {
        idioma: 'PT-PT',
        url: 'https://raw.githubusercontent.com/EbookFoundation/free-programming-books/main/books/free-programming-books-pt_PT.md',
      },
      {
        idioma: 'PT-BR',
        url: 'https://raw.githubusercontent.com/EbookFoundation/free-programming-books/main/books/free-programming-books-pt_BR.md',
      },
      {
        idioma: 'EN',
        url: 'https://raw.githubusercontent.com/EbookFoundation/free-programming-books/main/books/free-programming-books-subjects.md',
      },
    ];

    const carregados = [];
    const vistos = new Set();

    await Promise.allSettled(
      fontes.map(async ({ idioma, url }) => {
        const res = await fetch(url, {
          headers: { 'User-Agent': 'Livrify/1.4' },
          signal: AbortSignal.timeout(12000),
        });
        if (!res.ok) return;
        const md = await res.text();
        let secao = idioma;

        for (const linha of md.split(/\r?\n/)) {
          const h = linha.match(/^#{2,4}\s+(.+)$/);
          if (h) {
            secao = h[1].replace(/\[[^\]]*\]/g, '').trim();
            continue;
          }
          const m = linha.match(/^\*\s+\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)(?:\s*-\s*(.+))?/);
          if (!m) continue;
          const titulo = m[1].trim();
          const urlOrig = m[2].trim();
          const meta = (m[3] || '').trim();
          const extMatch = urlOrig.match(/\.(pdf|epub|txt)(?:$|\?)/i);
          if (!extMatch) continue;
          const ext = extMatch[1].toLowerCase();
          const rawUrl = normalizarUrlGithubParaRaw(urlOrig);
          if (!ehUrlPublicaSegura(rawUrl)) continue;
          const chave = rawUrl.toLowerCase();
          if (vistos.has(chave)) continue;
          vistos.add(chave);

          cacheCatalogoGithub.urlsPermitidos.add(rawUrl);
          const capa = /python/i.test(titulo)
            ? 'assets/images/capa-python.svg'
            : /banco|sql|database|dados/i.test(titulo)
              ? 'assets/images/capa-bd.svg'
              : 'assets/images/capa-programacao.svg';

          carregados.push({
            chaveApi: `gh-${crypto.createHash('sha1').update(rawUrl).digest('hex').slice(0, 12)}`,
            titulo,
            autor: meta ? `${meta.slice(0, 48)} (${idioma})` : `${secao} • GitHub (${idioma})`,
            anoPublicado: 'Open GitHub',
            capaUrl: capa,
            categoria: 'Contemporâneo',
            textoUrl: ext === 'pdf' ? `pdf://${rawUrl}` : rawUrl,
            livroCompleto: true,
            primeiraFrase: `Livro aberto (${ext.toUpperCase()}) da coleção GitHub Free Books — secção ${secao}.`,
          });
        }
      }),
    );

    if (carregados.length > 0) {
      cacheCatalogoGithub.itens = carregados;
      cacheCatalogoGithub.expiraEm = agora + 60 * 60 * 1000;
    }
  }

  const queryNorm = normalizarTextoPesquisa(query);
  const brutos = tokenizarPalavrasPesquisa(queryNorm);
  const filtradosComDois = brutos.filter((t) => t.length >= 2);
  const termos = filtradosComDois.length > 0 ? filtradosComDois : brutos;
  if (termos.length === 0) {
    return cacheCatalogoGithub.itens.slice(0, 10);
  }

  return cacheCatalogoGithub.itens
    .map((item) => ({ item, pontos: pontuarItemGithub(item, termos, queryNorm) }))
    .filter((entry) => entry.pontos > 0)
    .sort((a, b) => b.pontos - a.pontos)
    .map((entry) => entry.item)
    .slice(0, 10);
}

async function extrairTextoPdfRemoto(pdfUrl) {
  const urlLimpa = String(pdfUrl || '').trim();
  if (!ehUrlPublicaSegura(urlLimpa)) {
    throw new Error('URL do PDF inválido ou bloqueado.');
  }
  await obterCatalogoGitHub().catch(() => []);
  if (!cacheCatalogoGithub.urlsPermitidos.has(urlLimpa) && !/\.pdf(?:$|\?)/i.test(urlLimpa)) {
    throw new Error('Fonte de PDF não autorizada.');
  }

  const dl = await fetch(urlLimpa, {
    headers: { 'User-Agent': 'Mozilla/5.0 Livrify/1.4' },
    redirect: 'follow',
    signal: AbortSignal.timeout(25000),
  });
  if (!dl.ok) {
    throw new Error(`PDF devolveu ${dl.status}`);
  }
  const buf = Buffer.from(await dl.arrayBuffer());
  if (buf.byteLength < 256 || buf.byteLength > 20 * 1024 * 1024) {
    throw new Error('Tamanho do PDF fora dos limites suportados (máx. 20 MB).');
  }

  const tmpPdf = path.join(os.tmpdir(), `livrify-pdf-${crypto.randomUUID()}.pdf`);
  fs.writeFileSync(tmpPdf, buf);
  const pythonExe = process.env.PYTHON_EXE?.trim() || 'python';

  try {
    const texto = await new Promise((resolve, reject) => {
      execFile(
        pythonExe,
        [
          '-c',
          'import sys, pypdf; r = pypdf.PdfReader(sys.argv[1]); print("\\n\\n".join((p.extract_text() or "").strip() for p in r.pages[:160]))',
          tmpPdf,
        ],
        { encoding: 'utf8', maxBuffer: 16 * 1024 * 1024, timeout: 40000, windowsHide: true },
        (err, stdout, stderr) => {
          if (err) {
            reject(new Error((stderr || err.message || 'Erro ao ler PDF').trim()));
            return;
          }
          resolve(stdout || '');
        },
      );
    });
    const limpo = texto.replace(/\r\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
    if (limpo.length < 200) {
      throw new Error('PDF sem camada de texto legível.');
    }
    return limpo;
  } finally {
    fs.rmSync(tmpPdf, { force: true });
  }
}

const PIPER_VOICE_MAP = {
  Tugao: 'pt_PT-tugao-medium',
  Faber: 'pt_BR-faber-medium',
  Heart: 'en_US-lessac-medium',
  Sulafat: 'en_US-lessac-medium',
  Bella: 'en_US-amy-medium',
  Vindemiatrix: 'en_US-amy-medium',
  Michael: 'en_US-ryan-medium',
  Gacrux: 'en_US-ryan-medium',
  Emma: 'en_GB-alba-medium',
  Kore: 'en_GB-alba-medium',
  George: 'en_GB-alan-medium',
  Algenib: 'en_GB-alan-medium',
};

function obterEstadoPiper() {
  if (!fs.existsSync(PIPER_VOICES_DIR)) {
    return { disponivel: false, vozes: [], tamanhoMb: 0 };
  }
  const ficheiros = fs.readdirSync(PIPER_VOICES_DIR).filter((f) => f.endsWith('.onnx'));
  let totalBytes = 0;
  for (const f of ficheiros) {
    try {
      totalBytes += fs.statSync(path.join(PIPER_VOICES_DIR, f)).size;
    } catch {
      // ignora erro de stat
    }
  }
  return {
    disponivel: ficheiros.length > 0,
    vozes: ficheiros.map((f) => f.replace(/\.onnx$/, '')),
    tamanhoMb: Math.round(totalBytes / (1024 * 1024)),
  };
}

function escolherModeloPiper(vozId, idioma) {
  const modeloSolicitado = PIPER_VOICE_MAP[String(vozId || '')];
  if (modeloSolicitado) {
    const caminhoDireto = path.join(PIPER_VOICES_DIR, `${modeloSolicitado}.onnx`);
    if (modeloSolicitado.startsWith('pt_') && fs.existsSync(caminhoDireto)) {
      return caminhoDireto;
    }
  }

  const lang = String(idioma || '').toLowerCase();
  if (lang.startsWith('pt')) {
    const ptPt = path.join(PIPER_VOICES_DIR, 'pt_PT-tugao-medium.onnx');
    if (fs.existsSync(ptPt)) return ptPt;
    const ptBr = path.join(PIPER_VOICES_DIR, 'pt_BR-faber-medium.onnx');
    if (fs.existsSync(ptBr)) return ptBr;
  }

  const modeloNome = modeloSolicitado || 'en_US-lessac-medium';
  const caminho = path.join(PIPER_VOICES_DIR, `${modeloNome}.onnx`);
  if (fs.existsSync(caminho)) return caminho;

  const estado = obterEstadoPiper();
  if (estado.vozes.length > 0) {
    return path.join(PIPER_VOICES_DIR, `${estado.vozes[0]}.onnx`);
  }
  return null;
}

let workerPiper = null;
let workerPiperBuffer = '';
let filaPiperPendente = new Map();
let sequenciaPiper = 0;

function encerrarWorkerPiper(motivo) {
  for (const [, pendente] of filaPiperPendente) {
    clearTimeout(pendente.timer);
    pendente.reject(new Error(motivo));
  }
  filaPiperPendente.clear();
  workerPiper = null;
  workerPiperBuffer = '';
}

function obterWorkerPiper() {
  if (workerPiper && !workerPiper.killed && workerPiper.exitCode === null) {
    return workerPiper;
  }

  const pythonExe = process.env.PYTHON_EXE?.trim() || 'python';
  const scriptWorker = path.join(__dirname, 'piper_worker.py');
  const proc = spawn(pythonExe, ['-u', scriptWorker], {
    stdio: ['pipe', 'pipe', 'pipe'],
    windowsHide: true,
    env: {
      ...process.env,
      PYTHONUTF8: '1',
      PYTHONIOENCODING: 'utf-8',
    },
  });

  workerPiperBuffer = '';
  proc.stdout.setEncoding('utf8');
  proc.stderr.setEncoding('utf8');

  proc.stdout.on('data', (chunk) => {
    workerPiperBuffer += chunk;
    let idx;
    while ((idx = workerPiperBuffer.indexOf('\n')) !== -1) {
      const linha = workerPiperBuffer.slice(0, idx).trim();
      workerPiperBuffer = workerPiperBuffer.slice(idx + 1);
      if (!linha) continue;
      try {
        const resp = JSON.parse(linha);
        const alvo = filaPiperPendente.get(resp.id);
        if (!alvo) continue;
        filaPiperPendente.delete(resp.id);
        clearTimeout(alvo.timer);
        if (resp.ok && resp.audioBase64) {
          alvo.resolve(resp.audioBase64);
        } else {
          alvo.reject(new Error(resp.error || 'Falha na síntese Piper.'));
        }
      } catch {
        // ignora linha inválida no stdout do worker
      }
    }
  });

  proc.on('error', (err) => {
    encerrarWorkerPiper(err.message || 'Erro ao iniciar worker Piper.');
  });

  proc.on('close', (code) => {
    encerrarWorkerPiper(`Worker Piper encerrou (${code ?? 'sinal'}).`);
  });

  workerPiper = proc;
  return proc;
}

function sintetizarComPiper({ texto, vozId, idioma, velocidade }) {
  return new Promise((resolve, reject) => {
    const modeloPath = escolherModeloPiper(vozId, idioma);
    if (!modeloPath) {
      reject(new Error('Modelos Piper não encontrados em E:\\PiperVoices.'));
      return;
    }

    const textoLimpo = String(texto || '').normalize('NFC').trim();
    if (!textoLimpo) {
      reject(new Error('Texto vazio para síntese.'));
      return;
    }

    const vel = Math.max(0.5, Math.min(2.2, Number(velocidade || 1)));
    const lengthScale = Number((1 / vel).toFixed(2));
    const reqId = `piper-${++sequenciaPiper}`;
    const proc = obterWorkerPiper();

    const timer = setTimeout(() => {
      filaPiperPendente.delete(reqId);
      reject(new Error('Timeout na síntese Piper.'));
    }, 30000);

    filaPiperPendente.set(reqId, {
      timer,
      resolve: (audioBase64) => {
        resolve({
          audioBase64,
          mimeType: 'audio/wav',
          motor: 'piper',
          modelo: path.basename(modeloPath, '.onnx'),
        });
      },
      reject,
    });

    const payload = JSON.stringify({
      id: reqId,
      model: modeloPath,
      text: textoLimpo,
      lengthScale,
    });
    proc.stdin.write(`${payload}\n`, 'utf8');
  });
}

function extrairAudioGemini(respostaJson) {
  const blocos = [];
  if (Array.isArray(respostaJson?.steps)) {
    for (const passo of respostaJson.steps) {
      if (Array.isArray(passo?.content)) {
        blocos.push(...passo.content);
      }
    }
  }
  if (Array.isArray(respostaJson?.outputs)) {
    blocos.push(...respostaJson.outputs);
  }
  const audios = blocos.filter((b) => b?.type === 'audio' && typeof b?.data === 'string' && b.data);
  const ultimo = audios.at(-1);
  if (!ultimo) return null;
  return {
    audioBase64: ultimo.data,
    mimeType: ultimo.mime_type || 'audio/wav',
  };
}

function extrairVersaoStoppStore(dados) {
  const porApps = dados?.apps?.[PACKAGE_NAME_LIVRIFY];
  const porCatalogo = Array.isArray(dados?.catalog)
    ? dados.catalog.find(
        (item) => item?.package_name === PACKAGE_NAME_LIVRIFY || item?.id === 'livrify',
      )
    : null;
  const app = porApps || porCatalogo;
  if (!app || !app.version_code) return null;
  const apkUrl = String(app.apk_url || app.download_url || '').trim();
  if (!apkUrl) return null;

  return {
    versionCode: Number(app.version_code),
    versionName: String(app.version_name || '1.0'),
    apkUrl,
    changelog: Array.isArray(app.changelog) ? app.changelog.map(String) : [],
    obrigatoria: Boolean(app.obrigatoria),
    origem: 'stopp-store',
  };
}

async function obterUltimaVersaoAtualizacao() {
  const candidatas = [];

  if (pool) {
    try {
      const resDb = await pool.query(
        'SELECT version_code, version_name, apk_url, changelog, obrigatoria FROM public.app_versoes ORDER BY version_code DESC LIMIT 1',
      );
      const row = resDb.rows[0];
      if (row?.apk_url) {
        candidatas.push({
          versionCode: Number(row.version_code),
          versionName: String(row.version_name),
          apkUrl: String(row.apk_url),
          changelog: Array.isArray(row.changelog) ? row.changelog : [],
          obrigatoria: Boolean(row.obrigatoria),
          origem: 'postgres',
        });
      }
    } catch {
      // Ignora se tabela ainda não existir
    }
  }

  try {
    const resStore = await fetch(STOPP_STORE_VERSION_URL, { signal: AbortSignal.timeout(5000) });
    if (resStore.ok) {
      const storeJson = await resStore.json();
      const versaoStore = extrairVersaoStoppStore(storeJson);
      if (versaoStore) {
        candidatas.push(versaoStore);
      }
    }
  } catch {
    // Ignora falha temporária na Stopp-Store
  }

  if (candidatas.length === 0) {
    return null;
  }

  candidatas.sort((a, b) => b.versionCode - a.versionCode);
  return candidatas[0];
}

async function tratarApiPostgres(req, res, rota, urlPedido) {
  if (rota === '/api/atualizacoes/ultima' && req.method === 'GET') {
    const ultima = await obterUltimaVersaoAtualizacao();
    responderJson(res, 200, ultima ? { disponivel: true, ...ultima } : { disponivel: false });
    return true;
  }

  if (rota === '/api/atualizacoes/apk' && req.method === 'GET') {
    const pastaReleases = path.join(RAIZ_PROJETO, 'releases');
    if (!fs.existsSync(pastaReleases)) {
      responderJson(res, 404, { erro: 'Nenhum APK encontrado em releases/.' });
      return true;
    }
    const apks = fs
      .readdirSync(pastaReleases)
      .filter((f) => f.toLowerCase().endsWith('.apk'))
      .map((f) => ({
        nome: f,
        caminho: path.join(pastaReleases, f),
        mtime: fs.statSync(path.join(pastaReleases, f)).mtimeMs,
      }))
      .sort((a, b) => b.mtime - a.mtime);

    if (apks.length === 0) {
      responderJson(res, 404, { erro: 'Nenhum APK encontrado em releases/.' });
      return true;
    }

    const escolhido = apks[0];
    const stat = fs.statSync(escolhido.caminho);
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Content-Type', 'application/vnd.android.package-archive');
    res.setHeader('Content-Length', String(stat.size));
    res.setHeader('Content-Disposition', `attachment; filename="${escolhido.nome}"`);
    res.writeHead(200);
    fs.createReadStream(escolhido.caminho).pipe(res);
    return true;
  }
  if (rota === '/api/estado' && req.method === 'GET') {
    const iaEstado = await verificarEstadoOllama();
    if (!pool) {
      responderJson(res, 200, {
        postgresLigado: false,
        iaEstado,
        erro: 'Variáveis PostgreSQL (.env) por configurar.',
      });
      return true;
    }
    try {
      await pool.query('SELECT 1 FROM public.utilizadores LIMIT 1');
      responderJson(res, 200, { postgresLigado: true, iaEstado });
    } catch (erro) {
      responderJson(res, 200, {
        postgresLigado: false,
        iaEstado,
        erro: erro instanceof Error ? erro.message : 'Erro de ligação ao PostgreSQL.',
      });
    }
    return true;
  }

  if (rota === '/api/auth/registar' && req.method === 'POST') {
    const db = exigirPool(res);
    if (!db) return true;

    const { nome, email, password } = await lerCorpoJson(req);
    const nomeLimpo = String(nome || '').trim();
    const emailLimpo = String(email || '').trim().toLowerCase();
    const pass = String(password || '');

    if (nomeLimpo.length < 2 || !emailLimpo.includes('@') || pass.length < 6) {
      responderJson(res, 400, { erro: 'Preenche nome (min 2), email válido e palavra-passe (min 6).' });
      return true;
    }

    const emailHmac = gerarIndiceCego(emailLimpo);
    const existe = await db.query(
      'SELECT id FROM public.utilizadores WHERE email_hmac = $1 OR email = $2 LIMIT 1',
      [emailHmac, emailLimpo],
    );
    if (existe.rowCount > 0) {
      responderJson(res, 409, { erro: 'Já existe uma conta com este email.' });
      return true;
    }

    const passwordHash = gerarHashPassword(pass);
    const inserido = await db.query(
      `INSERT INTO public.utilizadores (nome, email, email_hmac, password_hash, dados_cifrados)
       VALUES ($1, $2, $3, $4, true)
       RETURNING id, nome, email, minutos_hoje`,
      [cifrarTextoSensivel(nomeLimpo), cifrarTextoSensivel(emailLimpo), emailHmac, passwordHash],
    );
    const user = decifrarLinhaUtilizador(inserido.rows[0]);
    responderJson(res, 201, {
      token: criarToken(user.id),
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        minutosHoje: user.minutos_hoje,
      },
    });
    return true;
  }

  if (rota === '/api/auth/entrar' && req.method === 'POST') {
    const db = exigirPool(res);
    if (!db) return true;

    const { email, password } = await lerCorpoJson(req);
    const emailLimpo = String(email || '').trim().toLowerCase();
    const pass = String(password || '');

    const emailHmac = gerarIndiceCego(emailLimpo);
    const busca = await db.query(
      'SELECT id, nome, email, password_hash, minutos_hoje FROM public.utilizadores WHERE email_hmac = $1 OR email = $2 LIMIT 1',
      [emailHmac, emailLimpo],
    );
    const user = decifrarLinhaUtilizador(busca.rows[0]);
    if (user && !user.password_hash) {
      responderJson(res, 401, { erro: 'Esta conta usa início de sessão com Google.' });
      return true;
    }
    if (!user || !verificarPassword(pass, user.password_hash)) {
      responderJson(res, 401, { erro: 'Email ou palavra-passe incorretos.' });
      return true;
    }

    responderJson(res, 200, {
      token: criarToken(user.id),
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        minutosHoje: user.minutos_hoje,
      },
    });
    return true;
  }

  if (rota === '/api/auth/google/iniciar' && req.method === 'GET') {
    const db = exigirPool(res);
    if (!db) return true;

    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      responderJson(res, 503, {
        erro: 'Google OAuth ainda não configurado no .env (GOOGLE_CLIENT_ID e GOOGLE_CLIENT_SECRET).',
      });
      return true;
    }

    const origem = urlPedido.searchParams.get('origem') === 'android' ? 'android' : 'web';
    const callbackBaseParam = (urlPedido.searchParams.get('callbackBase') || '').trim().replace(/\/+$/, '');
    const callbackPermitido =
      /^https?:\/\/(localhost(:\d+)?|127\.0\.0\.1(:\d+)?|(?:bina-server|gustavosanz)\.taila8ef3d\.ts\.net\/livros|livrify\.bina\.local\/livros)$/i.test(
        callbackBaseParam,
      )
        ? `${callbackBaseParam}/api/auth/google/callback`
        : '';

    const redirectUri =
      (process.env.GOOGLE_REDIRECT_URI || '').trim() ||
      callbackPermitido ||
      'https://bina-server.taila8ef3d.ts.net/livros/api/auth/google/callback';

    const state = assinarPayload({
      origem,
      redirectUri,
      nonce: crypto.randomBytes(12).toString('hex'),
      exp: Date.now() + 10 * 60 * 1000,
    });

    const params = new URLSearchParams({
      client_id: clientId,
      redirect_uri: redirectUri,
      response_type: 'code',
      scope: 'openid email profile',
      prompt: 'select_account',
      state,
    });

    responderJson(res, 200, {
      url: `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
    });
    return true;
  }

  if (rota === '/api/auth/google/config' && req.method === 'GET') {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      responderJson(res, 503, { erro: 'GOOGLE_CLIENT_ID não configurado no .env.' });
      return true;
    }
    responderJson(res, 200, { clientId });
    return true;
  }

  if (rota === '/api/auth/google/token' && req.method === 'POST') {
    const db = exigirPool(res);
    if (!db) return true;

    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    if (!clientId) {
      responderJson(res, 503, { erro: 'GOOGLE_CLIENT_ID não configurado no .env.' });
      return true;
    }

    const { idToken, confirmarCriacao } = await lerCorpoJson(req);
    if (!idToken || typeof idToken !== 'string') {
      responderJson(res, 400, { erro: 'idToken em falta.' });
      return true;
    }

    const infoRes = await fetch(
      `https://oauth2.googleapis.com/tokeninfo?id_token=${encodeURIComponent(idToken)}`,
      { signal: AbortSignal.timeout(10000) },
    );
    const info = await infoRes.json().catch(() => ({}));
    if (!infoRes.ok || info?.aud !== clientId || info?.email_verified !== 'true') {
      responderJson(res, 401, { erro: 'Token Google inválido ou não corresponde a este projeto.' });
      return true;
    }

    const emailGoogle = String(info.email || '').trim().toLowerCase();
    const subGoogle = String(info.sub || '').trim();
    const nomeGoogle = String(info.name || emailGoogle.split('@')[0] || 'Leitor Livrify').trim();
    const avatarGoogle = typeof info.picture === 'string' ? info.picture : null;

    if (!emailGoogle || !subGoogle) {
      responderJson(res, 400, { erro: 'Perfil Google incompleto.' });
      return true;
    }

    const existente = await procurarUtilizadorGoogle(db, {
      subGoogle,
      emailGoogle,
      avatarGoogle,
    });

    if (!existente && confirmarCriacao !== true) {
      responderJson(res, 200, {
        precisaRegisto: true,
        emailGoogle,
        nomeGoogle,
        registoToken: gerarRegistoTokenGoogle({
          subGoogle,
          emailGoogle,
          nomeGoogle,
          avatarGoogle,
        }),
      });
      return true;
    }

    const { user, criada } = existente
      ? { user: existente, criada: false }
      : await criarUtilizadorGoogle(db, {
          subGoogle,
          emailGoogle,
          nomeGoogle,
          avatarGoogle,
        });

    responderJson(res, 200, {
      token: criarToken(user.id),
      contaCriada: criada,
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        minutosHoje: user.minutos_hoje,
      },
    });
    return true;
  }

  if (rota === '/api/auth/google/confirmar-registo' && req.method === 'POST') {
    const db = exigirPool(res);
    if (!db) return true;

    const { registoToken } = await lerCorpoJson(req);
    const dados = verificarPayloadAssinado(registoToken);
    if (
      !dados ||
      dados.tipo !== 'google-registo' ||
      !dados.emailGoogle ||
      !dados.subGoogle
    ) {
      responderJson(res, 401, {
        erro: 'Pedido de criação de conta expirado ou inválido. Tenta novamente.',
      });
      return true;
    }

    const { user, criada } = await criarUtilizadorGoogle(db, {
      subGoogle: String(dados.subGoogle),
      emailGoogle: String(dados.emailGoogle),
      nomeGoogle: String(dados.nomeGoogle || 'Leitor Livrify'),
      avatarGoogle: typeof dados.avatarGoogle === 'string' ? dados.avatarGoogle : null,
    });

    responderJson(res, 200, {
      token: criarToken(user.id),
      contaCriada: criada,
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        minutosHoje: user.minutos_hoje,
      },
    });
    return true;
  }

  if (rota === '/api/auth/google/callback' && req.method === 'GET') {
    const db = exigirPool(res);
    if (!db) return true;

    const erroGoogle = urlPedido.searchParams.get('error');
    const code = urlPedido.searchParams.get('code');
    const stateRaw = urlPedido.searchParams.get('state');
    const state = verificarPayloadAssinado(stateRaw);

    if (erroGoogle || !code || !state?.redirectUri) {
      responderHtml(
        res,
        400,
        '<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:3rem;background:#f7efe3;color:#382e21"><h2>Autenticação cancelada</h2><p>Podes fechar esta janela e tentar novamente na Livrify.</p></body>',
      );
      return true;
    }

    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      responderHtml(res, 503, '<p>Google OAuth não configurado.</p>');
      return true;
    }

    const tokenRes = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: String(state.redirectUri),
        grant_type: 'authorization_code',
      }),
    });
    const tokenDados = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenDados?.access_token) {
      responderHtml(
        res,
        400,
        '<!doctype html><meta charset="utf-8"><body style="font-family:sans-serif;text-align:center;padding:3rem;background:#f7efe3;color:#382e21"><h2>Falha ao validar conta Google</h2><p>Confirma o Redirect URI na Google Cloud Console.</p></body>',
      );
      return true;
    }

    const perfilRes = await fetch('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${tokenDados.access_token}` },
    });
    const perfil = await perfilRes.json().catch(() => ({}));
    const emailGoogle = String(perfil?.email || '').trim().toLowerCase();
    const subGoogle = String(perfil?.sub || '').trim();
    const nomeGoogle = String(perfil?.name || emailGoogle.split('@')[0] || 'Leitor Livrify').trim();
    const avatarGoogle = typeof perfil?.picture === 'string' ? perfil.picture : null;

    if (!emailGoogle || !subGoogle) {
      responderHtml(res, 400, '<p>Não foi possível obter o email da conta Google.</p>');
      return true;
    }

    const user = await procurarUtilizadorGoogle(db, {
      subGoogle,
      emailGoogle,
      avatarGoogle,
    });

    if (!user) {
      const registoToken = gerarRegistoTokenGoogle({
        subGoogle,
        emailGoogle,
        nomeGoogle,
        avatarGoogle,
      });

      if (state.origem === 'android') {
        const deepLink =
          `pt.livrify.virtualbooks.app://oauth-callback?precisaRegisto=1` +
          `&registoToken=${encodeURIComponent(registoToken)}` +
          `&email=${encodeURIComponent(emailGoogle)}` +
          `&nome=${encodeURIComponent(nomeGoogle)}`;
        responderHtml(
          res,
          200,
          `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Livrify — Conta Google</title></head>
<body style="font-family:sans-serif;text-align:center;padding:3rem 1.5rem;background:#f7efe3;color:#382e21;">
  <h1 style="font-family:serif;font-size:2.4rem;margin-bottom:.5rem;">livrify</h1>
  <p>A conta <strong>${emailGoogle.replace(/[<>&]/g, '')}</strong> ainda não tem registo.</p>
  <p><a href="${deepLink}" style="display:inline-block;margin-top:1rem;padding:.9rem 1.8rem;border-radius:999px;background:#382e21;color:#fff;text-decoration:none;font-weight:600;">Continuar na Livrify</a></p>
  <script>window.location.replace(${JSON.stringify(deepLink)});</script>
</body></html>`,
        );
        return true;
      }

      responderHtml(
        res,
        200,
        `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><title>Livrify — Google</title></head>
<body style="font-family:sans-serif;text-align:center;padding:3rem;background:#f7efe3;color:#382e21;">
  <p>A voltar à Livrify...</p>
  <script>
    if (window.opener) {
      window.opener.postMessage({
        tipo: 'livrify-google-auth',
        precisaRegisto: true,
        registoToken: ${JSON.stringify(registoToken)},
        emailGoogle: ${JSON.stringify(emailGoogle)},
        nomeGoogle: ${JSON.stringify(nomeGoogle)}
      }, '*');
      window.close();
    }
  </script>
</body></html>`,
      );
      return true;
    }

    const livrifyToken = criarToken(user.id);
    if (state.origem === 'android') {
      const deepLink = `pt.livrify.virtualbooks.app://oauth-callback?token=${encodeURIComponent(livrifyToken)}`;
      responderHtml(
        res,
        200,
        `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Livrify — Sessão Google</title></head>
<body style="font-family:sans-serif;text-align:center;padding:3rem 1.5rem;background:#f7efe3;color:#382e21;">
  <h1 style="font-family:serif;font-size:2.4rem;margin-bottom:.5rem;">livrify</h1>
  <p>Sessão iniciada como <strong>${nomeGoogle.replace(/[<>&]/g, '')}</strong>!</p>
  <p><a href="${deepLink}" style="display:inline-block;margin-top:1rem;padding:.9rem 1.8rem;border-radius:999px;background:#382e21;color:#fff;text-decoration:none;font-weight:600;">Voltar à Livrify</a></p>
  <script>window.location.replace(${JSON.stringify(deepLink)});</script>
</body></html>`,
      );
      return true;
    }

    responderHtml(
      res,
      200,
      `<!doctype html>
<html lang="pt"><head><meta charset="utf-8"><title>Livrify — Google</title></head>
<body style="font-family:sans-serif;text-align:center;padding:3rem;background:#f7efe3;color:#382e21;">
  <p>A concluir início de sessão...</p>
  <script>
    if (window.opener) {
      window.opener.postMessage({ tipo: 'livrify-google-auth', token: ${JSON.stringify(livrifyToken)} }, '*');
      window.close();
    }
  </script>
</body></html>`,
    );
    return true;
  }

  if (rota === '/api/auth/sessao' && req.method === 'GET') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const busca = await db.query(
      'SELECT id, nome, email, minutos_hoje FROM public.utilizadores WHERE id = $1',
      [userId],
    );
    const user = decifrarLinhaUtilizador(busca.rows[0]);
    if (!user) {
      responderJson(res, 401, { erro: 'Utilizador não encontrado.' });
      return true;
    }

    responderJson(res, 200, {
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        minutosHoje: user.minutos_hoje,
      },
    });
    return true;
  }

  if (rota === '/api/auth/nome' && req.method === 'PUT') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const { nome } = await lerCorpoJson(req);
    const nomeLimpo = String(nome || '').trim();
    if (nomeLimpo.length < 2) {
      responderJson(res, 400, { erro: 'O nome deve ter pelo menos 2 caracteres.' });
      return true;
    }

    const resDb = await db.query(
      `UPDATE public.utilizadores SET nome = $1, dados_cifrados = true, atualizado_em = now()
       WHERE id = $2
       RETURNING id, nome, email, minutos_hoje`,
      [cifrarTextoSensivel(nomeLimpo), userId],
    );
    const user = decifrarLinhaUtilizador(resDb.rows[0]);
    responderJson(res, 200, {
      utilizador: {
        id: user.id,
        nome: user.nome,
        email: user.email,
        minutosHoje: user.minutos_hoje,
      },
    });
    return true;
  }

  if (rota === '/api/livros' && req.method === 'GET') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const [livrosRes, perfilRes] = await Promise.all([
      db.query('SELECT * FROM public.livros_utilizador WHERE user_id = $1 ORDER BY atualizado_em DESC', [
        userId,
      ]),
      db.query('SELECT minutos_hoje, segundos_hoje, data_leitura FROM public.utilizadores WHERE id = $1', [userId]),
    ]);

    const hojeIso = new Date().toISOString().slice(0, 10);
    const perfil = perfilRes.rows[0];
    const mesmaData = perfil?.data_leitura === hojeIso;
    const segundosHoje = mesmaData ? Math.max(0, Number(perfil?.segundos_hoje || 0)) : 0;
    const minutosHoje = mesmaData
      ? Math.max(Math.floor(segundosHoje / 60), Number(perfil?.minutos_hoje || 0))
      : 0;

    responderJson(res, 200, {
      livros: livrosRes.rows.map(linhaParaLivro),
      minutosHoje,
      segundosHoje,
      dataLeitura: perfil?.data_leitura ?? null,
    });
    return true;
  }

  if (rota === '/api/livros/lote' && req.method === 'PUT') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const { livros } = await lerCorpoJson(req);
    if (Array.isArray(livros)) {
      for (const livro of livros) {
        if (livro?.id) {
          await upsertLivro(db, userId, livro);
        }
      }
    }
    responderJson(res, 200, { ok: true });
    return true;
  }

  if (rota.startsWith('/api/livros/') && req.method === 'PUT') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const livroId = decodeURIComponent(rota.slice('/api/livros/'.length));
    const { livro } = await lerCorpoJson(req);
    if (!livro || !livroId) {
      responderJson(res, 400, { erro: 'Dados do livro inválidos.' });
      return true;
    }
    await upsertLivro(db, userId, { ...livro, id: livroId });
    responderJson(res, 200, { ok: true });
    return true;
  }

  if (rota === '/api/perfil/minutos' && req.method === 'PUT') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const { minutosHoje, segundosHoje, dataLeitura } = await lerCorpoJson(req);
    const hojeIso = String(dataLeitura || new Date().toISOString().slice(0, 10)).slice(0, 10);
    const segs = Math.max(0, Math.round(Number(segundosHoje ?? Number(minutosHoje || 0) * 60)));
    const mins = Math.max(0, Math.floor(segs / 60));
    await db.query(
      'UPDATE public.utilizadores SET minutos_hoje = $1, segundos_hoje = $2, data_leitura = $3, atualizado_em = now() WHERE id = $4',
      [mins, segs, hojeIso, userId],
    );
    responderJson(res, 200, { ok: true, minutosHoje: mins, segundosHoje: segs, dataLeitura: hojeIso });
    return true;
  }

  if (rota === '/api/notas' && req.method === 'GET') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const resDb = await db.query(
      'SELECT * FROM public.notas_textbook WHERE user_id = $1 ORDER BY atualizada_em DESC',
      [userId],
    );
    responderJson(res, 200, { notas: resDb.rows.map(linhaParaNota) });
    return true;
  }

  if (rota === '/api/notas/lote' && req.method === 'POST') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const { notas } = await lerCorpoJson(req);
    if (Array.isArray(notas)) {
      for (const nota of notas) {
        if (nota?.id) {
          await upsertNota(db, userId, nota);
        }
      }
    }
    responderJson(res, 200, { ok: true });
    return true;
  }

  if (rota.startsWith('/api/notas/') && req.method === 'PUT') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const notaId = decodeURIComponent(rota.slice('/api/notas/'.length));
    const { nota } = await lerCorpoJson(req);
    if (!nota || !notaId) {
      responderJson(res, 400, { erro: 'Dados da nota inválidos.' });
      return true;
    }
    await upsertNota(db, userId, { ...nota, id: notaId });
    responderJson(res, 200, { ok: true });
    return true;
  }

  if (rota.startsWith('/api/notas/') && req.method === 'DELETE') {
    const db = exigirPool(res);
    if (!db) return true;
    const userId = exigirAuth(req, res);
    if (!userId) return true;

    const notaId = decodeURIComponent(rota.slice('/api/notas/'.length));
    await db.query('DELETE FROM public.notas_textbook WHERE id = $1::uuid AND user_id = $2::uuid', [
      notaId,
      userId,
    ]);
    responderJson(res, 200, { ok: true });
    return true;
  }

  return false;
}

const servidor = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    cabecalhosCors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPedido = new URL(req.url || '/', `http://127.0.0.1:${PORTA}`);
  const rota = urlPedido.pathname.replace(/^\/livros/, '') || '/';

  try {
    if (rota.startsWith('/api/')) {
      const tratada = await tratarApiPostgres(req, res, rota, urlPedido);
      if (tratada) return;
    }

    if (rota === '/pesquisar') {
      const q = (urlPedido.searchParams.get('q') || '').trim();
      if (!q) {
        responderJson(res, 200, { results: [] });
        return;
      }

      const resposta = await fetch(`https://gutendex.com/books?search=${encodeURIComponent(q)}`, {
        signal: AbortSignal.timeout(12000),
      });
      if (!resposta.ok) {
        throw new Error(`Gutendex devolveu ${resposta.status}`);
      }
      const dados = await resposta.text();
      cabecalhosCors(res);
      res.writeHead(200);
      res.end(dados);
      return;
    }

    if (rota === '/openlibrary' && req.method === 'GET') {
      const q = (urlPedido.searchParams.get('q') || '').trim();
      if (!q) {
        responderJson(res, 200, { docs: [] });
        return;
      }

      const olUrl =
        `https://openlibrary.org/search.json?q=${encodeURIComponent(q)}` +
        '&limit=18&fields=key,title,author_name,first_publish_year,cover_i,subject,first_sentence,number_of_pages_median,ia,ebook_access';
      const resposta = await fetch(olUrl, {
        headers: { 'User-Agent': 'Livrify/1.4 (Android; Ionic)', Accept: 'application/json' },
        signal: AbortSignal.timeout(12000),
      });
      if (!resposta.ok) {
        throw new Error(`OpenLibrary devolveu ${resposta.status}`);
      }
      const olJson = await resposta.json();
      const qNorm = normalizarTextoPesquisa(q);
      if (qNorm.includes('maias') || (qNorm.includes('eca') && qNorm.includes('queir'))) {
        const docsFiltrados = (olJson.docs || []).filter(
          (d) => !(Array.isArray(d.ia) && d.ia.includes('os-maias_lusolivros')),
        );
        olJson.docs = [
          {
            key: '/works/OL846545W',
            title: 'Os Maias (Edição Revista · Acordo Ortográfico)',
            author_name: ['Eça de Queirós'],
            first_publish_year: 1888,
            subject: ['Classics', 'Portuguese Fiction', 'Realism'],
            first_sentence: [
              'A casa que os Maias vieram habitar em Lisboa, no Outono de 1875, era conhecida na vizinhança da Rua de S. Francisco de Paula pela Casa do Ramalhete.',
            ],
            number_of_pages_median: 690,
            ia: ['os-maias_lusolivros'],
            ebook_access: 'public',
          },
          ...docsFiltrados,
        ];
      }
      responderJson(res, 200, olJson);
      return;
    }

    if (rota === '/github-livros' && req.method === 'GET') {
      const q = (urlPedido.searchParams.get('q') || '').trim();
      const resultados = await obterCatalogoGitHub(q);
      responderJson(res, 200, { results: resultados });
      return;
    }

    if (rota === '/pdf-texto' && req.method === 'GET') {
      const destino = urlPedido.searchParams.get('url') || '';
      const texto = await extrairTextoPdfRemoto(destino);
      cabecalhosCors(res, 'text/plain; charset=utf-8');
      res.writeHead(200);
      res.end(texto);
      return;
    }

    if (rota === '/ia-epub') {
      const iaId = (urlPedido.searchParams.get('id') || '').trim();
      if (!/^[a-zA-Z0-9._-]+$/.test(iaId)) {
        responderJson(res, 400, { erro: 'ID inválido.' });
        return;
      }
      const epubBuf = await obterEpubInternetArchiveBuffer(iaId);
      if (!epubBuf) {
        responderJson(res, 404, { erro: 'EPUB público não encontrado neste item.' });
        return;
      }
      cabecalhosCors(res, 'application/epub+zip');
      res.setHeader('Content-Length', String(epubBuf.byteLength));
      res.writeHead(200);
      res.end(epubBuf);
      return;
    }

    if (rota === '/ia-texto') {
      const iaId = (urlPedido.searchParams.get('id') || '').trim();
      if (!/^[a-zA-Z0-9._-]+$/.test(iaId)) {
        responderJson(res, 400, { erro: 'ID inválido.' });
        return;
      }
      const limpo = await obterTextoInternetArchive(iaId);
      cabecalhosCors(res, 'text/plain; charset=utf-8');
      res.writeHead(200);
      res.end(limpo);
      return;
    }

    if (rota === '/texto') {
      const destino = urlPedido.searchParams.get('url') || '';
      const permitido = /^https?:\/\/((www\.)?gutenberg\.org|archive\.org|standardebooks\.org)\//i.test(destino);
      if (!permitido) {
        responderJson(res, 400, { erro: 'URL não permitido.' });
        return;
      }

      const resposta = await fetch(destino, {
        headers: { 'User-Agent': 'Livrify/1.4 (Android; Ionic)', Accept: 'text/plain, */*' },
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      if (!resposta.ok) {
        throw new Error(`Origem devolveu ${resposta.status}`);
      }
      const buf = Buffer.from(await resposta.arrayBuffer());
      const limpo = limparTextoLivro(decodificarBufferTexto(buf));
      cabecalhosCors(res, 'text/plain; charset=utf-8');
      res.writeHead(200);
      res.end(limpo);
      return;
    }

    if (rota === '/ia-estado' && req.method === 'GET') {
      responderJson(res, 200, await verificarEstadoOllama(true));
      return;
    }

    if (rota === '/ia-frase' && req.method === 'POST') {
      const corpo = await lerCorpoJson(req);
      const frase = String(corpo?.frase || '').trim();
      if (!frase) {
        responderJson(res, 400, { erro: 'Seleciona uma frase primeiro.' });
        return;
      }

      const params = {
        frase,
        acao: String(corpo?.acao || 'explicar'),
        pergunta: String(corpo?.pergunta || ''),
        tituloLivro: String(corpo?.tituloLivro || ''),
      };
      const apiKey =
        (typeof req.headers['x-goog-api-key'] === 'string' ? req.headers['x-goog-api-key'].trim() : '') ||
        (process.env.GEMINI_API_KEY || '').trim();

      try {
        const resultado = await assistirFraseComOllama(params);
        responderJson(res, 200, {
          resposta: resultado.texto,
          motor: 'ollama',
          origemOllama: resultado.origem,
        });
        return;
      } catch (erroOllama) {
        if (apiKey) {
          try {
            const respostaTexto = await assistirFraseComGemini(params, apiKey);
            responderJson(res, 200, { resposta: respostaTexto, motor: 'gemini' });
            return;
          } catch {
            // Devolve erro abaixo
          }
        }
        responderJson(res, 502, {
          erro: erroOllama instanceof Error ? erroOllama.message : 'IA indisponível no momento.',
        });
        return;
      }
    }

    if (rota === '/ia-recomendar' && req.method === 'POST') {
      const corpo = await lerCorpoJson(req);
      const livrosBase = Array.isArray(corpo?.livrosBase) ? corpo.livrosBase : [];
      const apiKey =
        (typeof req.headers['x-goog-api-key'] === 'string' ? req.headers['x-goog-api-key'].trim() : '') ||
        (process.env.GEMINI_API_KEY || '').trim();

      try {
        const resultado = await recomendarComOllama(livrosBase);
        responderJson(res, 200, {
          recomendacoes: resultado.recomendacoes,
          motor: 'ollama',
          origemOllama: resultado.origem,
        });
        return;
      } catch (erroOllama) {
        if (apiKey) {
          try {
            const recomendacoes = await recomendarComGemini(livrosBase, apiKey);
            responderJson(res, 200, { recomendacoes, motor: 'gemini' });
            return;
          } catch {
            // Devolve erro detalhado abaixo
          }
        }
        responderJson(res, 502, {
          erro: erroOllama instanceof Error ? erroOllama.message : 'Ollama indisponível.',
        });
        return;
      }
    }

    if (rota === '/ollama/api/chat' && req.method === 'POST') {
      const corpo = await lerCorpoJson(req);
      try {
        const { dados } = await chamarOllamaChat(corpo);
        responderJson(res, 200, dados);
      } catch (erro) {
        responderJson(res, 502, {
          erro: erro instanceof Error ? erro.message : 'Ollama indisponível.',
        });
      }
      return;
    }

    if (rota === '/tts-piper/estado' && req.method === 'GET') {
      responderJson(res, 200, obterEstadoPiper());
      return;
    }

    if (rota === '/tts-piper' && req.method === 'POST') {
      const corpo = await lerCorpoJson(req);
      const texto = String(corpo?.texto || '').trim();
      if (!texto) {
        responderJson(res, 400, { erro: 'Texto vazio para síntese.' });
        return;
      }
      const audio = await sintetizarComPiper({
        texto: texto.slice(0, 1200),
        vozId: String(corpo?.vozId || 'Heart'),
        idioma: String(corpo?.idioma || 'en-US'),
        velocidade: Number(corpo?.velocidade || 1),
      });
      responderJson(res, 200, audio);
      return;
    }

    if (rota === '/tts-estado' && req.method === 'GET') {
      const piper = obterEstadoPiper();
      responderJson(res, 200, {
        piperDisponivel: piper.disponivel,
        tamanhoMb: piper.tamanhoMb,
        geminiConfigurado: Boolean(process.env.GEMINI_API_KEY?.trim()),
      });
      return;
    }

    if (rota === '/tts' && req.method === 'POST') {
      const apiKey =
        (typeof req.headers['x-goog-api-key'] === 'string' ? req.headers['x-goog-api-key'].trim() : '') ||
        (process.env.GEMINI_API_KEY || '').trim();

      if (!apiKey) {
        responderJson(res, 400, { erro: 'GEMINI_API_KEY não configurada.' });
        return;
      }

      const payload = await lerCorpoJson(req);
      const resposta = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      });

      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        responderJson(res, resposta.status, {
          erro: dados?.error?.message || `Gemini API devolveu ${resposta.status}`,
        });
        return;
      }

      const audio = extrairAudioGemini(dados);
      if (!audio) {
        responderJson(res, 502, { erro: 'Gemini não devolveu áudio.' });
        return;
      }

      responderJson(res, 200, audio);
      return;
    }

    responderJson(res, 404, { erro: 'Rota não encontrada.' });
  } catch (erro) {
    responderJson(res, 502, { erro: erro instanceof Error ? erro.message : 'Erro no servidor' });
  }
});

async function migrarDadosSensitivosPostgres(db) {
  const utilizadoresPendentes = await db.query(
    `SELECT id, nome, email, email_hmac, google_sub, google_sub_hmac, avatar_url, dados_cifrados
     FROM public.utilizadores
     WHERE dados_cifrados = false
        OR email_hmac IS NULL
        OR nome NOT LIKE 'enc:v1:%'
        OR email NOT LIKE 'enc:v1:%'
        OR (google_sub IS NOT NULL AND google_sub NOT LIKE 'enc:v1:%')
        OR (google_sub IS NOT NULL AND google_sub_hmac IS NULL)
        OR (avatar_url IS NOT NULL AND avatar_url <> '' AND avatar_url NOT LIKE 'enc:v1:%')`,
  );

  let utilizadoresMigrados = 0;
  for (const row of utilizadoresPendentes.rows) {
    const nomePlain = decifrarTextoSensivel(row.nome);
    const emailPlain = decifrarTextoSensivel(row.email).trim().toLowerCase();
    const subPlain = row.google_sub ? decifrarTextoSensivel(row.google_sub).trim() : null;
    const avatarPlain = row.avatar_url ? decifrarTextoSensivel(row.avatar_url).trim() : null;

    const nomeEnc = estaCifrado(row.nome) ? row.nome : cifrarTextoSensivel(nomePlain);
    const emailEnc = estaCifrado(row.email) ? row.email : cifrarTextoSensivel(emailPlain);
    const emailHmac = gerarIndiceCego(emailPlain);
    const subEnc = subPlain ? (estaCifrado(row.google_sub) ? row.google_sub : cifrarTextoSensivel(subPlain)) : null;
    const subHmac = subPlain ? gerarIndiceCego(subPlain) : null;
    const avatarEnc = avatarPlain
      ? estaCifrado(row.avatar_url)
        ? row.avatar_url
        : cifrarTextoSensivel(avatarPlain)
      : null;

    await db.query(
      `UPDATE public.utilizadores
       SET nome = $1,
           email = $2,
           email_hmac = $3,
           google_sub = $4,
           google_sub_hmac = $5,
           avatar_url = $6,
           dados_cifrados = true
       WHERE id = $7`,
      [nomeEnc, emailEnc, emailHmac, subEnc, subHmac, avatarEnc, row.id],
    );
    utilizadoresMigrados += 1;
  }

  const notasPendentes = await db.query(
    `SELECT id, citacao, comentario
     FROM public.notas_textbook
     WHERE dados_cifrados = false
        OR citacao NOT LIKE 'enc:v1:%'
        OR comentario NOT LIKE 'enc:v1:%'`,
  );

  let notasMigradas = 0;
  for (const row of notasPendentes.rows) {
    const citacaoEnc = estaCifrado(row.citacao) ? row.citacao : cifrarTextoSensivel(String(row.citacao || ''));
    const comentarioEnc = estaCifrado(row.comentario)
      ? row.comentario
      : cifrarTextoSensivel(String(row.comentario || ''));

    await db.query(
      `UPDATE public.notas_textbook
       SET citacao = $1,
           comentario = $2,
           dados_cifrados = true
       WHERE id = $3`,
      [citacaoEnc, comentarioEnc, row.id],
    );
    notasMigradas += 1;
  }

  if (utilizadoresMigrados > 0 || notasMigradas > 0) {
    console.log(
      `[Postgres/Crypto] AES-256-GCM aplicado a ${utilizadoresMigrados} utilizador(es) e ${notasMigradas} nota(s).`,
    );
  }
}

async function garantirMigracoesPostgres() {
  if (!pool) return;
  try {
    await pool.query(`
      ALTER TABLE IF EXISTS public.utilizadores
        ALTER COLUMN password_hash DROP NOT NULL,
        ALTER COLUMN minutos_hoje SET DEFAULT 0,
        ADD COLUMN IF NOT EXISTS google_sub text UNIQUE,
        ADD COLUMN IF NOT EXISTS avatar_url text,
        ADD COLUMN IF NOT EXISTS email_hmac text UNIQUE,
        ADD COLUMN IF NOT EXISTS google_sub_hmac text UNIQUE,
        ADD COLUMN IF NOT EXISTS dados_cifrados boolean NOT NULL DEFAULT false,
        ADD COLUMN IF NOT EXISTS segundos_hoje integer NOT NULL DEFAULT 0,
        ADD COLUMN IF NOT EXISTS data_leitura text;

      ALTER TABLE IF EXISTS public.notas_textbook
        ADD COLUMN IF NOT EXISTS cor text,
        ADD COLUMN IF NOT EXISTS desenho_data_url text,
        ADD COLUMN IF NOT EXISTS dados_cifrados boolean NOT NULL DEFAULT false;

      CREATE TABLE IF NOT EXISTS public.app_versoes (
        version_code integer PRIMARY KEY,
        version_name text NOT NULL,
        apk_url text NOT NULL,
        changelog text[] NOT NULL DEFAULT '{}',
        obrigatoria boolean NOT NULL DEFAULT false,
        criado_em timestamptz NOT NULL DEFAULT now()
      );
    `);
    await migrarDadosSensitivosPostgres(pool);
  } catch (erro) {
    console.warn('Aviso ao validar colunas PostgreSQL:', erro instanceof Error ? erro.message : erro);
  }
}

servidor.listen(PORTA, HOST, () => {
  console.log(`Servidor Livrify (PostgreSQL + Livros + TTS) ativo em http://${HOST}:${PORTA}`);
  void garantirMigracoesPostgres();
});
