export type TipoNotaLeitura = 'destaque' | 'nota';

export interface NotaLeitura {
  id: string;
  livroId: string;
  livroTitulo: string;
  livroAutor: string;
  livroCapa: string;
  citacao: string;
  comentario: string;
  tags: string[];
  tipo: TipoNotaLeitura;
  criadaEm: string;
  atualizadaEm: string;
}

export interface NotaLeituraDados {
  livroId: string;
  citacao: string;
  comentario: string;
  tagsTexto: string;
  tipo: TipoNotaLeitura;
}
