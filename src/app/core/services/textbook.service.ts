import { Injectable, computed, effect, inject, signal, untracked } from '@angular/core';
import { Livro } from '../models/livro.model';
import { NotaLeitura, NotaLeituraDados } from '../models/textbook.model';
import { ApiServidorService } from './api-servidor.service';
import { AuthService } from './auth.service';
import { StorageService } from './storage.service';
import { gerarIdSeguro } from '../utils/http-compat.util';

const NOTAS_INICIAIS: NotaLeitura[] = [
  {
    id: '00000000-0000-4000-8000-000000000001',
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
    id: '00000000-0000-4000-8000-000000000002',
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
  private readonly api = inject(ApiServidorService);

  private readonly notasSignal = signal<NotaLeitura[]>([]);
  private readonly carregadoPara = signal<string | null>(null);

  constructor() {
    effect(() => {
      const userId = this.auth.utilizador()?.id ?? null;
      const carregado = untracked(() => this.carregadoPara());
      if (carregado !== null && carregado !== (userId ?? 'anonimo')) {
        this.notasSignal.set([]);
        this.carregadoPara.set(null);
      }
    });
  }

  readonly todas = computed(() =>
    [...this.notasSignal()].sort((a, b) => b.atualizadaEm.localeCompare(a.atualizadaEm)),
  );
  readonly destaques = computed(() => this.todas().filter((n) => n.tipo === 'destaque'));
  readonly notas = computed(() => this.todas().filter((n) => n.tipo === 'nota'));
  readonly total = computed(() => this.notasSignal().length);

  async carregar(forcarServidor = false): Promise<void> {
    const userId = this.auth.utilizador()?.id ?? 'anonimo';
    if (!forcarServidor && this.carregadoPara() === userId && this.notasSignal().length > 0) {
      return;
    }
    if (this.carregadoPara() !== userId) {
      this.notasSignal.set([]);
      this.carregadoPara.set(null);
    }

    const chave = this.chave();
    let guardadas = await this.storage.obter<NotaLeitura[]>(chave, []);
    if (guardadas.length === 0) {
      guardadas = NOTAS_INICIAIS;
      await this.storage.guardar(chave, guardadas);
    }

    this.notasSignal.set(guardadas);
    this.carregadoPara.set(userId);

    if (this.auth.modoServidor()) {
      try {
        const res = await this.api.pedido<{ notas: NotaLeitura[] }>('/api/notas');
        if (res.notas.length > 0) {
          await this.storage.guardar(chave, res.notas);
          this.notasSignal.set(res.notas);
        } else if (guardadas.length > 0) {
          await this.api.pedido('/api/notas/lote', {
            metodo: 'POST',
            corpo: { notas: guardadas },
          });
        }
      } catch {
        // Mantém cache local se a rede falhar
      }
    }
  }

  obterPorId(id: string): NotaLeitura | undefined {
    return this.notasSignal().find((n) => n.id === id);
  }

  async criar(dados: NotaLeituraDados, livro: Livro): Promise<NotaLeitura> {
    await this.carregar();
    const agora = new Date().toISOString();
    const desenhoLimpo = dados.desenhoDataUrl?.trim() || undefined;
    const nova: NotaLeitura = {
      id: gerarIdSeguro(),
      livroId: livro.id,
      livroTitulo: livro.titulo,
      livroAutor: livro.autor,
      livroCapa: livro.capaUrl,
      citacao: dados.citacao.trim(),
      comentario: dados.comentario.trim(),
      ...(desenhoLimpo ? { desenhoDataUrl: desenhoLimpo } : {}),
      tags: this.normalizarTags(dados.tagsTexto),
      tipo: dados.tipo,
      cor: dados.cor ?? (dados.tipo === 'destaque' ? 'amarelo' : 'ambar'),
      criadaEm: agora,
      atualizadaEm: agora,
    };

    await this.guardar([nova, ...this.notasSignal()]);

    if (this.auth.modoServidor()) {
      try {
        await this.api.pedido(`/api/notas/${encodeURIComponent(nova.id)}`, {
          metodo: 'PUT',
          corpo: { nota: nova },
        });
      } catch {
        // Cache local já foi guardada
      }
    }

    return nova;
  }

  async criarDestaqueRapido(
    livro: Livro,
    citacao: string,
    cor: NotaLeitura['cor'] = 'amarelo',
  ): Promise<NotaLeitura> {
    return this.criar(
      {
        livroId: livro.id,
        citacao,
        comentario: 'Destacado durante a leitura.',
        tagsTexto: '#destaque, #' + livro.categoria.toLowerCase(),
        tipo: 'destaque',
        cor,
      },
      livro,
    );
  }

  async atualizar(id: string, dados: NotaLeituraDados, livro: Livro): Promise<void> {
    await this.carregar();
    const agora = new Date().toISOString();
    let notaAtualizada: NotaLeitura | null = null;

    const atualizadas = this.notasSignal().map((item) => {
      if (item.id !== id) return item;
      const temCampoDesenho = Object.prototype.hasOwnProperty.call(dados, 'desenhoDataUrl');
      const desenhoLimpo = temCampoDesenho
        ? dados.desenhoDataUrl?.trim() || undefined
        : item.desenhoDataUrl;
      const { desenhoDataUrl: _desenhoAnterior, ...semDesenho } = item;
      notaAtualizada = {
        ...semDesenho,
        livroId: livro.id,
        livroTitulo: livro.titulo,
        livroAutor: livro.autor,
        livroCapa: livro.capaUrl,
        citacao: dados.citacao.trim(),
        comentario: dados.comentario.trim(),
        ...(desenhoLimpo ? { desenhoDataUrl: desenhoLimpo } : {}),
        tags: this.normalizarTags(dados.tagsTexto),
        tipo: dados.tipo,
        cor: dados.cor ?? item.cor ?? 'amarelo',
        atualizadaEm: agora,
      };
      return notaAtualizada;
    });

    await this.guardar(atualizadas);

    if (this.auth.modoServidor() && notaAtualizada) {
      try {
        await this.api.pedido(`/api/notas/${encodeURIComponent(id)}`, {
          metodo: 'PUT',
          corpo: { nota: notaAtualizada },
        });
      } catch {
        // Cache local já foi guardada
      }
    }
  }

  async eliminar(id: string): Promise<void> {
    await this.carregar();
    await this.guardar(this.notasSignal().filter((n) => n.id !== id));

    if (this.auth.modoServidor()) {
      try {
        await this.api.pedido(`/api/notas/${encodeURIComponent(id)}`, {
          metodo: 'DELETE',
        });
      } catch {
        // Cache local já foi atualizada
      }
    }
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
