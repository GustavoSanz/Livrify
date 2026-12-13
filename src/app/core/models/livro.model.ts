export type CategoriaLivro = 'All' | 'Romance' | 'Action' | 'Classics' | 'Contemporâneo';

export interface CapituloLivro {
  numero: number;
  titulo: string;
  subtitulo: string;
  paragrafos: string[];
}

export interface Livro {
  id: string;
  titulo: string;
  autor: string;
  categoria: Exclude<CategoriaLivro, 'All'>;
  anoPublicado: string;
  formato: string;
  tamanho: string;
  sinopse: string;
  capaUrl: string;
  totalPaginas: number;
  paginaAtual: number;
  descarregado: boolean;
  adicionadoEm: string;
  ultimaLeituraEm?: string;
  capitulos: CapituloLivro[];
  textoUrl?: string;
  linkLeituraExterna?: string;
  livroCompleto?: boolean;
  paraTi?: boolean;
  tags?: string[];
  serie?: string;
}

export interface AutorResumo {
  nome: string;
  totalLivros: number;
  capas: string[];
}

export interface ResultadoApiLivro {
  chaveApi: string;
  titulo: string;
  autor: string;
  anoPublicado: string;
  capaUrl: string;
  categoria: Exclude<CategoriaLivro, 'All'>;
  textoUrl?: string;
  linkLeituraExterna?: string;
  livroCompleto?: boolean;
  primeiraFrase?: string;
  totalPaginas?: number;
}
