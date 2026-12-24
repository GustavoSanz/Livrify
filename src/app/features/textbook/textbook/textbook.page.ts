import { Component, computed, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonFab,
  IonFabButton,
  IonIcon,
  IonProgressBar,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addOutline,
  bookOutline,
  brushOutline,
  chevronForwardOutline,
  cloudOfflineOutline,
  createOutline,
  pencilOutline,
  playOutline,
  serverOutline,
  timeOutline,
  trashOutline,
} from 'ionicons/icons';
import { Livro } from '../../../core/models/livro.model';
import { NotaLeitura } from '../../../core/models/textbook.model';
import { AudiolivroService } from '../../../core/services/audiolivro.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';

type AbaTextbook = 'destaques' | 'notes' | 'estatisticas' | 'espaco';

const TEXT_ENCODER = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;

function medirBytesJson(valor: unknown): number {
  const raw = JSON.stringify(valor) ?? '';
  return TEXT_ENCODER ? TEXT_ENCODER.encode(raw).length : raw.length * 2;
}

@Component({
  selector: 'app-textbook',
  templateUrl: 'textbook.page.html',
  styleUrl: 'textbook.page.scss',
  imports: [RouterLink, IonButton, IonContent, IonFab, IonFabButton, IonIcon, IonProgressBar],
})
export class TextbookPage {
  private readonly textbookService = inject(TextbookService);
  private readonly livrosService = inject(LivrosService);
  private readonly feedback = inject(FeedbackService);
  protected readonly audiolivro = inject(AudiolivroService);

  readonly abaAtiva = signal<AbaTextbook>('destaques');

  readonly segundosHoje = this.livrosService.segundosHoje;
  readonly tempoHojeFormatado = this.livrosService.tempoLeituraHojeFormatado;
  readonly livrosEmProgresso = this.livrosService.livrosEmProgresso;
  readonly livros = this.livrosService.livros;
  readonly totalNotas = this.textbookService.total;
  readonly metaDiariaMinutos = 20;
  readonly progressoMetaDiaria = computed(() =>
    Math.min(1, this.segundosHoje() / (this.metaDiariaMinutos * 60)),
  );
  readonly segundosSessao = this.livrosService.segundosSessao;
  readonly espacoNavegadorBytes = signal<number | null>(null);

  readonly livroParaContinuar = computed(() => {
    const lista = [...this.livros()].sort((a, b) => {
      const aIniciado = a.paginaAtual > 1 ? 1 : 0;
      const bIniciado = b.paginaAtual > 1 ? 1 : 0;
      if (bIniciado !== aIniciado) return bIniciado - aIniciado;
      const aDesc = a.descarregado ? 1 : 0;
      const bDesc = b.descarregado ? 1 : 0;
      if (bDesc !== aDesc) return bDesc - aDesc;
      return (b.ultimaLeituraEm ?? '').localeCompare(a.ultimaLeituraEm ?? '');
    });
    return lista[0] ?? null;
  });

  readonly livrosOrdenadosProgresso = computed(() =>
    [...this.livros()].sort((a, b) => {
      const progA = a.paginaAtual / Math.max(1, a.totalPaginas);
      const progB = b.paginaAtual / Math.max(1, b.totalPaginas);
      return progB - progA || (b.ultimaLeituraEm ?? '').localeCompare(a.ultimaLeituraEm ?? '');
    }),
  );

  readonly resumoArmazenamento = computed(() => {
    const porLivro = this.livros()
      .map((livro) => {
        const bytesCapitulos = medirBytesJson(livro.capitulos);
        const bytesTotal = medirBytesJson(livro);
        return {
          livro,
          bytesCapitulos,
          bytesTotal,
        };
      })
      .sort((a, b) => b.bytesTotal - a.bytesTotal);

    const bytesLivros = porLivro.reduce((acc, item) => acc + item.bytesTotal, 0);
    const bytesNotas = medirBytesJson(this.textbookService.todas());
    const bytesAudioCache = this.audiolivro.cacheAudioInfo().bytes;
    const totalAppBytes = Math.max(bytesLivros + bytesNotas + bytesAudioCache, this.espacoNavegadorBytes() ?? 0);
    const bytesExtrasApp = Math.max(0, totalAppBytes - bytesLivros - bytesNotas - bytesAudioCache);
    const totalFinal = Math.max(1, bytesLivros + bytesNotas + bytesAudioCache + bytesExtrasApp);

    return {
      porLivro,
      bytesLivros,
      bytesNotas,
      bytesAudioCache,
      bytesExtrasApp,
      totalBytes: bytesLivros + bytesNotas + bytesAudioCache + bytesExtrasApp,
      pctLivros: (bytesLivros / totalFinal) * 100,
      pctNotas: (bytesNotas / totalFinal) * 100,
      pctAudio: ((bytesAudioCache + bytesExtrasApp) / totalFinal) * 100,
      totalDescarregados: porLivro.filter((x) => x.livro.descarregado).length,
    };
  });

  readonly itensVisiveis = computed(() => {
    const aba = this.abaAtiva();
    if (aba === 'destaques') {
      return this.textbookService.destaques();
    }
    if (aba === 'notes') {
      return this.textbookService.notas();
    }
    return this.textbookService.todas();
  });

  constructor() {
    addIcons({
      timeOutline,
      bookOutline,
      brushOutline,
      pencilOutline,
      createOutline,
      trashOutline,
      addOutline,
      playOutline,
      chevronForwardOutline,
      serverOutline,
      cloudOfflineOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
    void this.textbookService.carregar();
    void this.estimarArmazenamentoNavegador();
  }

  formatarTamanho(bytes: number): string {
    if (bytes < 1024) return `${bytes} B`;
    const kb = bytes / 1024;
    if (kb < 1024) return `${kb.toFixed(1)} KB`;
    return `${(kb / 1024).toFixed(2)} MB`;
  }

  formatarTempoDetalhado(segundos: number): string {
    const s = Math.max(0, Math.floor(segundos));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const seg = s % 60;
    if (h > 0) return `${h}h ${String(m).padStart(2, '0')}m`;
    if (m > 0) return `${m}m ${String(seg).padStart(2, '0')}s`;
    return `${seg}s`;
  }

  private async estimarArmazenamentoNavegador(): Promise<void> {
    if (typeof navigator !== 'undefined' && navigator.storage?.estimate) {
      try {
        const est = await navigator.storage.estimate();
        if (typeof est.usage === 'number' && est.usage > 0) {
          this.espacoNavegadorBytes.set(est.usage);
        }
      } catch {
        // Ignora caso WebView bloqueie storage.estimate
      }
    }
  }

  async libertarLivro(livro: Livro): Promise<void> {
    const confirmou = await this.feedback.confirmar(
      `Queres remover o texto offline de "${livro.titulo}" para libertar espaço? (O livro continua na tua biblioteca.)`,
      'Libertar espaço',
      'Limpar texto offline',
    );
    if (!confirmou) return;
    await this.livrosService.libertarOfflineLivro(livro.id);
    await this.feedback.sucesso(`Espaço de "${livro.titulo}" libertado!`);
  }

  async limparCacheAudio(): Promise<void> {
    this.audiolivro.limparCacheAudio();
    await this.feedback.sucesso('Cache temporária de áudio limpa.');
  }

  async eliminar(item: NotaLeitura): Promise<void> {
    const confirmou = await this.feedback.confirmar(
      `Queres eliminar esta anotação de "${item.livroTitulo}"?`,
      'Eliminar',
    );
    if (!confirmou) {
      return;
    }
    await this.textbookService.eliminar(item.id);
    await this.feedback.sucesso('Anotação eliminada.');
  }
}
