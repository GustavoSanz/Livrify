export type TipoNotaLeitura = 'destaque' | 'nota';
export type CorDestaqueNota = 'amarelo' | 'menta' | 'rosa' | 'ambar';

export interface NotaLeitura {
  id: string;
  livroId: string;
  livroTitulo: string;
  livroAutor: string;
  livroCapa: string;
  citacao: string;
  comentario: string;
  desenhoDataUrl?: string;
  tags: string[];
  tipo: TipoNotaLeitura;
  cor?: CorDestaqueNota;
  criadaEm: string;
  atualizadaEm: string;
}

export interface NotaLeituraDados {
  livroId: string;
  citacao: string;
  comentario: string;
  desenhoDataUrl?: string;
  tagsTexto: string;
  tipo: TipoNotaLeitura;
  cor?: CorDestaqueNota;
}
