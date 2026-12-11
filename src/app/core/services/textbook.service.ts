import { Injectable, computed, inject, signal } from '@angular/core';
import { Livro } from '../models/livro.model';
import { NotaLeitura, NotaLeituraDados } from '../models/textbook.model';
import { AuthService } from './auth.service';
import { StorageService } from './storage.service';

const NOTAS_INICIAIS: NotaLeitura[] = [
  {
    id: 'nota-inicial-1',
    livroId: 'tale-of-two-cities',
    livroTitulo: 'A Tale of Two Cities',
    livroAutor: 'Charles Dickens',
    livroCapa: 'assets/images/capa-beautiful-country.png',
    citacao: 'Era o melhor dos tempos, era o pior dos tempos....',
    comentario: 'Início emblemático sobre a dualidade humana.',
    tags: ['#citação', '#clássico'],
    tipo: 'destaque',
    criadaEm: '2026-11-27T09:00:00.000Z',
    atualizadaEm: '2026-11-27T09:00:00.000Z',
  },
  {
    id: 'nota-inicial-2',
    livroId: 'lets-do-everything',
    livroTitulo: "Let's Do Everything and Nothing",
    livroAutor: 'Julia Kou',
    livroCapa: 'assets/images/capa-lets-do.png',
    citacao: 'Entre o fazer tudo e o não fazer nada, o tempo partilhado era o capítulo mais valioso.',
    comentario: 'Reflexão bonita sobre abrandar com quem gostamos.',
    tags: ['#família', '#favorito'],
    tipo: 'nota',
    criadaEm: '2026-11-27T09:30:00.000Z',
    atualizadaEm: '2026-11-27T09:30:00.000Z',
  },
];

@Injectable({ providedIn: 'root' })
export class TextbookService {
  private readonly storage = inject(StorageService);
  private readonly auth = inject(AuthService);

  private readonly notasSignal = signal<NotaLeitura[]>([]);
  private readonly carregadoPara = signal<string | null>(null);

  readonly todas = computed(() =>
    [...this.notasSignal()].sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm)),
  );
  readonly destaques = computed(() => this.todas().filter((n) => n.tipo === 'destaque'));
  readonly notas = computed(() => this.todas().filter((n) => n.tipo === 'nota'));
  readonly total = computed(() => this.notasSignal().length);

  async carregar(): Promise<void> {
    const userId = this.auth.utilizador()?.id ?? 'anonimo';
    if (this.carregadoPara() === userId && this.notasSignal().length > 0) {
      return;
    }

    const chave = this.chave();
    let guardadas = await this.storage.obter<NotaLeitura[]>(chave, []);
    if (guardadas.length === 0) {
      guardadas = NOTAS_INICIAIS;
      await this.storage.guardar(chave, guardadas);
    }

    this.notasSignal.set(guardadas);
    this.carregadoPara.set(userId);
  }

  obterPorId(id: string): NotaLeitura | undefined {
    return this.notasSignal().find((n) => n.id === id);
  }

  async criar(dados: NotaLeituraDados, livro: Livro): Promise<NotaLeitura> {
    await this.carregar();
    const agora = new Date().toISOString();
    const nova: NotaLeitura = {
      id: crypto.randomUUID(),
      livroId: livro.id,
      livroTitulo: livro.titulo,
      livroAutor: livro.autor,
      livroCapa: livro.capaUrl,
      citacao: dados.citacao.trim(),
      comentario: dados.comentario.trim(),
      tags: this.normalizarTags(dados.tagsTexto),
      tipo: dados.tipo,
      criadaEm: agora,
      atualizadaEm: agora,
    };

    await this.guardar([nova, ...this.notasSignal()]);
    return nova;
  }

  async criarDestaqueRapido(livro: Livro, citacao: string): Promise<NotaLeitura> {
    return this.criar(
      {
        livroId: livro.id,
        citacao,
        comentario: 'Destacado durante a leitura.',
        tagsTexto: '#destaque, #' + livro.categoria.toLowerCase(),
        tipo: 'destaque',
      },
      livro,
    );
  }

  async atualizar(id: string, dados: NotaLeituraDados, livro: Livro): Promise<void> {
    await this.carregar();
    const agora = new Date().toISOString();
    const atualizadas = this.notasSignal().map((item) =>
      item.id === id
        ? {
            ...item,
            livroId: livro.id,
            livroTitulo: livro.titulo,
            livroAutor: livro.autor,
            livroCapa: livro.capaUrl,
            citacao: dados.citacao.trim(),
            comentario: dados.comentario.trim(),
            tags: this.normalizarTags(dados.tagsTexto),
            tipo: dados.tipo,
            atualizadaEm: agora,
          }
        : item,
    );
    await this.guardar(atualizadas);
  }

  async eliminar(id: string): Promise<void> {
    await this.carregar();
    await this.guardar(this.notasSignal().filter((n) => n.id !== id));
  }

  private normalizarTags(tagsTexto: string): string[] {
    return tagsTexto
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`))
      .slice(0, 5);
  }

  private async guardar(lista: NotaLeitura[]): Promise<void> {
    await this.storage.guardar(this.chave(), lista);
    this.notasSignal.set(lista);
  }

  private chave(): string {
    const id = this.auth.utilizador()?.id ?? 'anonimo';
    return `livrify-textbook-${id}`;
  }
}
