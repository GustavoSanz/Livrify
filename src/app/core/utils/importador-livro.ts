import JSZip from 'jszip';
import { CapituloLivro, Livro } from '../models/livro.model';
import { gerarIdSeguro } from './http-compat.util';

function limparCabecalhoEbook(bruto: string): string {
  let texto = bruto.replace(/\r\n/g, '\n');
  const inicio = texto.search(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (inicio !== -1) {
    const fimLinha = texto.indexOf('\n', inicio);
    texto = fimLinha !== -1 ? texto.slice(fimLinha + 1) : texto;
  }
  const fim = texto.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (fim !== -1) {
    texto = texto.slice(0, fim);
  }
  return texto.trim();
}

/**
 * Converte texto corrido num conjunto completo de capítulos sem truncar o livro.
 * Deteta cabeçalhos como "Chapter 1", "Capítulo I", "Part 1", etc., ou agrupa a cada ~24 parágrafos.
 */
export function converterTextoEmCapitulos(
  bruto: string,
  tituloLivro: string,
  autorLivro: string,
): CapituloLivro[] {
  const limpo = limparCabecalhoEbook(bruto);
  const linhasBloco = limpo
    .split(/\n\s*\n+/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter((p) => p.length > 8);

  if (linhasBloco.length === 0) {
    return [];
  }

  const regexTituloCap = /^(?:chapter|cap[íi]tulo|part|parte|book|livro|letter|carta|prologue|pr[óo]logo|epilogue|ep[íi]logo)\b/i;
  const capitulos: CapituloLivro[] = [];
  let tituloAtual = `${tituloLivro} — Parte 1`;
  let buffer: string[] = [];

  const fecharCapitulo = () => {
    const validos = buffer.filter((p) => p.length > 18);
    if (validos.length === 0) {
      buffer = [];
      return;
    }
    const porChunk = 28;
    for (let i = 0; i < validos.length; i += porChunk) {
      const numero = capitulos.length + 1;
      const sufixo = validos.length > porChunk ? ` (${Math.floor(i / porChunk) + 1})` : '';
      capitulos.push({
        numero,
        titulo: `${tituloAtual}${sufixo}`,
        subtitulo: autorLivro,
        paragrafos: validos.slice(i, i + porChunk),
      });
    }
    buffer = [];
  };

  for (const bloco of linhasBloco) {
    if (bloco.length <= 95 && regexTituloCap.test(bloco) && buffer.length > 0) {
      fecharCapitulo();
      tituloAtual = bloco;
      continue;
    }
    if (bloco.length <= 95 && regexTituloCap.test(bloco) && buffer.length === 0) {
      tituloAtual = bloco;
      continue;
    }
    buffer.push(bloco);
  }
  fecharCapitulo();

  if (capitulos.length === 0) {
    return [
      {
        numero: 1,
        titulo: tituloLivro,
        subtitulo: autorLivro,
        paragrafos: linhasBloco.slice(0, 40),
      },
    ];
  }
  return capitulos;
}

function resolverCaminhoZip(baseOpf: string, href: string): string {
  const limpo = decodeURIComponent(href.split('#')[0]).replace(/^\.\//, '');
  if (!baseOpf.includes('/')) {
    return limpo;
  }
  const pasta = baseOpf.slice(0, baseOpf.lastIndexOf('/') + 1);
  const partes = `${pasta}${limpo}`.split('/');
  const pilha: string[] = [];
  for (const p of partes) {
    if (!p || p === '.') continue;
    if (p === '..') {
      pilha.pop();
    } else {
      pilha.push(p);
    }
  }
  return pilha.join('/');
}

function extrairParagrafosDeXhtml(html: string): { titulo?: string; paragrafos: string[] } {
  const parser = new DOMParser();
  const doc = parser.parseFromString(html, 'text/html');
  const titulo =
    doc.querySelector('h1, h2, title')?.textContent?.replace(/\s+/g, ' ').trim() || undefined;

  const nos = [...doc.querySelectorAll('p, blockquote, h3, h4, li')];
  const brutos = (nos.length > 0 ? nos : [doc.body])
    .map((el) => el?.textContent?.replace(/\s+/g, ' ').trim() ?? '')
    .filter((t) => t.length > 15);

  // Evita duplicação caso o body tenha servido de fallback único
  const unicos: string[] = [];
  for (const t of brutos) {
    if (unicos[unicos.length - 1] !== t) {
      unicos.push(t);
    }
  }
  return { titulo, paragrafos: unicos };
}

function formatarTamanhoKb(bytes: number): string {
  if (bytes >= 1024 * 1024) {
    return `${(bytes / (1024 * 1024)).toFixed(1)} mb`;
  }
  return `${Math.max(1, Math.round(bytes / 1024))} kb`;
}

/**
 * Importa um livro completo (.epub ou .txt/.md) escolhido pelo utilizador no dispositivo.
 */
export async function importarLivroDeFicheiro(ficheiro: File): Promise<Livro> {
  const nome = ficheiro.name || 'Livro';
  const ext = nome.split('.').pop()?.toLowerCase() ?? '';
  const tituloPadrao = nome.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() || 'Livro Importado';

  if (ext === 'txt' || ext === 'md') {
    const texto = await ficheiro.text();
    const capitulos = converterTextoEmCapitulos(texto, tituloPadrao, 'Importado por ti');
    if (capitulos.length === 0) {
      throw new Error('O ficheiro de texto não tem conteúdo legível.');
    }
    return {
      id: `local-${gerarIdSeguro()}`,
      titulo: tituloPadrao,
      autor: 'Biblioteca Pessoal',
      categoria: 'Contemporâneo',
      anoPublicado: String(new Date().getFullYear()),
      formato: 'TXT',
      tamanho: formatarTamanhoKb(ficheiro.size),
      sinopse: `Livro completo importado a partir de ${nome} (${capitulos.length} capítulos prontos a ler e ouvir).`,
      capaUrl: 'assets/images/capa-lets-do.png',
      totalPaginas: Math.max(12, capitulos.reduce((acc, c) => acc + c.paragrafos.length, 0)),
      paginaAtual: 1,
      descarregado: true,
      adicionadoEm: 'Hoje',
      ultimaLeituraEm: new Date().toISOString(),
      livroCompleto: true,
      tags: ['Importado', 'Texto completo'],
      capitulos,
    };
  }

  if (ext === 'epub') {
    const buffer = await ficheiro.arrayBuffer();
    const zip = await JSZip.loadAsync(buffer);
    const parser = new DOMParser();

    const containerXml = await zip.file('META-INF/container.xml')?.async('text');
    let opfPath = '';
    if (containerXml) {
      const cDoc = parser.parseFromString(containerXml, 'application/xml');
      opfPath = cDoc.querySelector('rootfile')?.getAttribute('full-path') ?? '';
    }
    if (!opfPath) {
      opfPath = Object.keys(zip.files).find((k) => k.endsWith('.opf')) ?? '';
    }

    let titulo = tituloPadrao;
    let autor = 'Biblioteca Pessoal';
    let sinopse = `EPUB completo importado (${nome}).`;
    let capaUrl = 'assets/images/capa-home-home.png';
    const ficheirosCapitulos: string[] = [];

    if (opfPath && zip.file(opfPath)) {
      const opfXml = await zip.file(opfPath)!.async('text');
      const opfDoc = parser.parseFromString(opfXml, 'application/xml');

      const tMeta = opfDoc.querySelector('title, dc\\:title')?.textContent?.trim();
      const aMeta = opfDoc.querySelector('creator, dc\\:creator')?.textContent?.trim();
      const dMeta = opfDoc.querySelector('description, dc\\:description')?.textContent?.trim();
      if (tMeta) titulo = tMeta;
      if (aMeta) autor = aMeta;
      if (dMeta) sinopse = dMeta.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

      const manifest = new Map<string, { href: string; mediaType: string; properties: string }>();
      for (const item of [...opfDoc.querySelectorAll('manifest > item')]) {
        const id = item.getAttribute('id') ?? '';
        const href = item.getAttribute('href') ?? '';
        const mediaType = item.getAttribute('media-type') ?? '';
        const properties = item.getAttribute('properties') ?? '';
        if (id && href) {
          manifest.set(id, { href, mediaType, properties });
        }
      }

      // Tenta extrair capa (apenas se leve <= 600 KB para caber em storage)
      const metaCoverId = opfDoc.querySelector('meta[name="cover"]')?.getAttribute('content') ?? '';
      const itemCapa =
        (metaCoverId ? manifest.get(metaCoverId) : undefined) ??
        [...manifest.values()].find((m) => m.properties.includes('cover-image')) ??
        [...manifest.values()].find(
          (m) => m.mediaType.startsWith('image/') && /cover|capa/i.test(m.href),
        );

      if (itemCapa) {
        const caminhoCapa = resolverCaminhoZip(opfPath, itemCapa.href);
        const arqCapa = zip.file(caminhoCapa);
        if (arqCapa) {
          const bytes = await arqCapa.async('uint8array');
          if (bytes.byteLength > 0 && bytes.byteLength <= 650_000) {
            let bin = '';
            for (let i = 0; i < bytes.byteLength; i++) {
              bin += String.fromCharCode(bytes[i]);
            }
            capaUrl = `data:${itemCapa.mediaType || 'image/jpeg'};base64,${btoa(bin)}`;
          }
        }
      }

      for (const ref of [...opfDoc.querySelectorAll('spine > itemref')]) {
        const idref = ref.getAttribute('idref') ?? '';
        const entry = manifest.get(idref);
        if (entry && /html|xml/i.test(entry.mediaType || entry.href)) {
          ficheirosCapitulos.push(resolverCaminhoZip(opfPath, entry.href));
        }
      }
    }

    if (ficheirosCapitulos.length === 0) {
      ficheirosCapitulos.push(
        ...Object.keys(zip.files)
          .filter((k) => /\.(x?html?|htm)$/i.test(k) && !zip.files[k].dir)
          .sort(),
      );
    }

    const capitulos: CapituloLivro[] = [];
    for (const caminho of ficheirosCapitulos) {
      const arq = zip.file(caminho);
      if (!arq) continue;
      const html = await arq.async('text');
      const { titulo: titCap, paragrafos } = extrairParagrafosDeXhtml(html);
      if (paragrafos.length === 0) continue;

      const numero = capitulos.length + 1;
      capitulos.push({
        numero,
        titulo: titCap && titCap.length <= 90 ? titCap : `${titulo} — Capítulo ${numero}`,
        subtitulo: autor,
        paragrafos,
      });
    }

    if (capitulos.length === 0) {
      throw new Error('Não foi possível extrair texto legível deste EPUB.');
    }

    const totalParagrafos = capitulos.reduce((acc, c) => acc + c.paragrafos.length, 0);
    return {
      id: `epub-${gerarIdSeguro()}`,
      titulo,
      autor,
      categoria: 'Contemporâneo',
      anoPublicado: String(new Date().getFullYear()),
      formato: 'EPUB',
      tamanho: formatarTamanhoKb(ficheiro.size),
      sinopse,
      capaUrl,
      totalPaginas: Math.max(20, totalParagrafos),
      paginaAtual: 1,
      descarregado: true,
      adicionadoEm: 'Hoje',
      ultimaLeituraEm: new Date().toISOString(),
      livroCompleto: true,
      tags: ['EPUB', 'Importado', 'Texto completo'],
      capitulos,
    };
  }

  throw new Error('Formato não suportado ainda. Escolhe um ficheiro .epub ou .txt.');
}
