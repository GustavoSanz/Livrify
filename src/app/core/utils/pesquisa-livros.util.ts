import type { Livro, ResultadoApiLivro } from '../models/livro.model';

/**
 * Normaliza texto removendo acentos/diacríticos e passando para minúsculas.
 */
export function normalizarTextoPesquisa(texto: string): string {
  return (texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/**
 * Divide texto normalizado em palavras alfanuméricas para pesquisa sem falsos positivos
 * no meio de palavras (ex.: evitar que "ari" corresponda a "Ferrari" ou "Engenharia").
 */
export function tokenizarPalavrasPesquisa(texto: string): string[] {
  const norm = normalizarTextoPesquisa(texto);
  if (!norm) {
    return [];
  }
  return norm.split(/[^a-z0-9]+/i).filter(Boolean);
}

function termoBatePalavras(palavras: string[], textoNorm: string, termo: string): boolean {
  if (palavras.some((p) => p.startsWith(termo))) {
    return true;
  }
  return termo.length >= 4 && textoNorm.includes(termo);
}

/**
 * Calcula relevância de um livro local face à pesquisa (0 se não corresponder).
 */
export function pontuarLivroLocal(livro: Livro, query: string): number {
  const queryNorm = normalizarTextoPesquisa(query);
  if (!queryNorm) {
    return 1;
  }

  const termos = tokenizarPalavrasPesquisa(queryNorm);
  if (termos.length === 0) {
    return 1;
  }

  const tituloNorm = normalizarTextoPesquisa(livro.titulo);
  const autorNorm = normalizarTextoPesquisa(livro.autor);
  const extrasNorm = normalizarTextoPesquisa(
    [livro.categoria, livro.serie ?? '', ...(livro.tags ?? [])].join(' '),
  );

  const palavrasTitulo = tokenizarPalavrasPesquisa(tituloNorm);
  const palavrasAutor = tokenizarPalavrasPesquisa(autorNorm);
  const palavrasExtras = tokenizarPalavrasPesquisa(extrasNorm);
  const todasPalavras = [...palavrasTitulo, ...palavrasAutor, ...palavrasExtras];
  const tudoNorm = `${tituloNorm} ${autorNorm} ${extrasNorm}`;

  if (!termos.every((t) => termoBatePalavras(todasPalavras, tudoNorm, t))) {
    return 0;
  }

  let pontos = 10;
  if (tituloNorm === queryNorm) {
    pontos += 140;
  } else if (tituloNorm.startsWith(queryNorm)) {
    pontos += 95;
  } else if (termos.every((t) => termoBatePalavras(palavrasTitulo, tituloNorm, t))) {
    pontos += 70;
  }

  if (autorNorm.startsWith(queryNorm) || termos.every((t) => termoBatePalavras(palavrasAutor, autorNorm, t))) {
    pontos += 40;
  }

  if (termos.some((t) => palavrasTitulo.includes(t))) {
    pontos += 25;
  }

  return pontos;
}

/**
 * Filtra resultados do índice GitHub para exigir correspondência por início de palavra
 * no título/autor (ou substring >= 4 chars no título), evitando ruído irrelevante.
 */
export function correspondeGithubLivre(
  item: Pick<ResultadoApiLivro, 'titulo' | 'autor'>,
  query: string,
): boolean {
  const termos = tokenizarPalavrasPesquisa(query);
  if (termos.length === 0) {
    return true;
  }

  const tituloNorm = normalizarTextoPesquisa(item.titulo);
  const autorLimpo = normalizarTextoPesquisa(
    item.autor
      .replace(/•\s*github\s*\([^)]+\)/gi, '')
      .replace(/\((?:pdf|epub|txt|pt-pt|pt-br|en)\)/gi, ''),
  );

  const palavrasTitulo = tokenizarPalavrasPesquisa(tituloNorm);
  const palavrasAutor = tokenizarPalavrasPesquisa(autorLimpo);
  const palavrasCombinadas = [...palavrasTitulo, ...palavrasAutor];

  return termos.every((termo) => {
    if (palavrasCombinadas.some((p) => p.startsWith(termo))) {
      return true;
    }
    return termo.length >= 4 && tituloNorm.includes(termo);
  });
}

/**
 * Ordena resultados online por relevância real (título/autor primeiro) em vez de
 * deixar PDFs completos sem relação ficarem à frente de correspondências exatas.
 */
export function pontuarResultadoOnline(
  item: ResultadoApiLivro,
  query: string,
  modo: 'todos' | 'contemporaneos' | 'completos',
  indiceOriginal: number,
): number {
  const queryNorm = normalizarTextoPesquisa(query);
  const termos = tokenizarPalavrasPesquisa(queryNorm);

  const tituloNorm = normalizarTextoPesquisa(item.titulo);
  const autorNorm = normalizarTextoPesquisa(item.autor);
  const palavrasTitulo = tokenizarPalavrasPesquisa(tituloNorm);
  const palavrasAutor = tokenizarPalavrasPesquisa(autorNorm);

  let pontos = 0;

  if (queryNorm) {
    if (tituloNorm === queryNorm) {
      pontos += 220;
    } else if (tituloNorm.startsWith(queryNorm)) {
      pontos += 145;
    }

    if (termos.length > 0) {
      const hitsTitulo = termos.filter((t) => termoBatePalavras(palavrasTitulo, tituloNorm, t)).length;
      const hitsAutor = termos.filter((t) => termoBatePalavras(palavrasAutor, autorNorm, t)).length;

      if (hitsTitulo === termos.length) {
        pontos += 110;
      } else if (hitsTitulo > 0) {
        pontos += Math.round(55 * (hitsTitulo / termos.length));
      }

      if (autorNorm.startsWith(queryNorm) || hitsAutor === termos.length) {
        pontos += 70;
      } else if (hitsAutor > 0) {
        pontos += Math.round(35 * (hitsAutor / termos.length));
      }

      if (hitsTitulo === 0 && hitsAutor === 0) {
        pontos -= 90;
      }

      if (termos.some((t) => palavrasTitulo.includes(t))) {
        pontos += 28;
      }
      if (termos.some((t) => palavrasAutor.includes(t))) {
        pontos += 16;
      }
    }
  }

  pontos += Math.max(0, 20 - indiceOriginal * 1.4);

  if (item.capaUrl && !item.capaUrl.includes('shapes.svg') && !item.capaUrl.includes('capa-padrao')) {
    pontos += 6;
  }

  if (modo === 'contemporaneos') {
    const ano = Number.parseInt(item.anoPublicado, 10);
    if (!Number.isNaN(ano)) {
      if (ano >= 2000) pontos += 22;
      else if (ano >= 1980) pontos += 10;
      else if (ano < 1950) pontos -= 10;
    }
  }

  if (item.livroCompleto) {
    pontos += modo === 'completos' ? 35 : 8;
  }

  return pontos;
}
