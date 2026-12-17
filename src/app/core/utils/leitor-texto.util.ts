import { CorDestaqueNota, NotaLeitura } from '../models/textbook.model';

export interface SegmentoParagrafoDestacado {
  texto: string;
  nota?: NotaLeitura;
  cor?: CorDestaqueNota;
}

/**
 * Divide um parágrafo em segmentos planos e marcações exatas correspondentes às notas guardadas,
 * sem injetar HTML nem quebrar a seleção nativa de texto.
 */
export function segmentarParagrafoComNotas(
  paragrafo: string,
  notasLivro: readonly NotaLeitura[],
): SegmentoParagrafoDestacado[] {
  if (!paragrafo || notasLivro.length === 0) {
    return [{ texto: paragrafo }];
  }

  interface Intervalo {
    inicio: number;
    fim: number;
    nota: NotaLeitura;
  }

  const lower = paragrafo.toLowerCase();
  const intervalos: Intervalo[] = [];

  for (const nota of notasLivro) {
    const cit = nota.citacao?.trim();
    if (!cit || cit.length < 3 || cit.length > paragrafo.length) {
      continue;
    }
    const idx = lower.indexOf(cit.toLowerCase());
    if (idx === -1) continue;
    const fim = idx + cit.length;
    const sobrepoe = intervalos.some((ex) => idx < ex.fim && fim > ex.inicio);
    if (!sobrepoe) {
      intervalos.push({ inicio: idx, fim, nota });
    }
  }

  if (intervalos.length === 0) {
    return [{ texto: paragrafo }];
  }

  intervalos.sort((a, b) => a.inicio - b.inicio);
  const saida: SegmentoParagrafoDestacado[] = [];
  let cursor = 0;

  for (const item of intervalos) {
    if (item.inicio > cursor) {
      saida.push({ texto: paragrafo.slice(cursor, item.inicio) });
    }
    saida.push({
      texto: paragrafo.slice(item.inicio, item.fim),
      nota: item.nota,
      cor: item.nota.cor ?? (item.nota.tipo === 'destaque' ? 'amarelo' : 'ambar'),
    });
    cursor = item.fim;
  }

  if (cursor < paragrafo.length) {
    saida.push({ texto: paragrafo.slice(cursor) });
  }
  return saida;
}

export function formatarCronometroSessao(segundos: number): string {
  const s = Math.max(0, Math.floor(segundos));
  const mins = Math.floor(s / 60);
  const segs = s % 60;
  return `${String(mins).padStart(2, '0')}:${String(segs).padStart(2, '0')}`;
}

export function estimarMinutosCapitulo(paragrafos: readonly string[]): number {
  let palavras = 0;
  for (const p of paragrafos) {
    const limpo = p.trim();
    if (!limpo) continue;
    palavras += limpo.split(/\s+/).length;
  }
  return Math.max(1, Math.round(palavras / 200));
}
