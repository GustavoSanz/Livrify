import { Component, DestroyRef, computed, effect, inject, input, signal, untracked } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonBadge,
  IonButton,
  IonChip,
  IonContent,
  IonHeader,
  IonIcon,
  IonLabel,
  IonSearchbar,
  IonSpinner,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  addCircleOutline,
  arrowForwardOutline,
  checkmarkCircleOutline,
  cloudDownloadOutline,
  eyeOutline,
  globeOutline,
  peopleOutline,
  personOutline,
  sparklesOutline,
} from 'ionicons/icons';
import { RecomendacaoLivro } from '../../../core/models/ai.model';
import { CategoriaLivro, ResultadoApiLivro } from '../../../core/models/livro.model';
import { FeedbackService } from '../../../core/services/feedback.service';
import { IaService } from '../../../core/services/ia.service';
import { LivrosService } from '../../../core/services/livros.service';
import { pontuarLivroLocal } from '../../../core/utils/pesquisa-livros.util';

@Component({
  selector: 'app-library',
  templateUrl: 'library.page.html',
  styleUrl: 'library.page.scss',
  imports: [
    FormsModule,
    RouterLink,
    IonBadge,
    IonButton,
    IonChip,
    IonContent,
    IonHeader,
    IonIcon,
    IonLabel,
    IonSearchbar,
    IonSpinner,
  ],
})
export class LibraryPage {
  private readonly livrosService = inject(LivrosService);
  private readonly feedback = inject(FeedbackService);
  protected readonly iaService = inject(IaService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);

  readonly q = input<string>();
  readonly auto = input<string>();
  readonly categoria = input<string>();
  readonly browse = input<string>();

  private timerPesquisaAuto: ReturnType<typeof setTimeout> | null = null;
  private pesquisaSeq = 0;
  private ultimoAutoProcessado = '';

  readonly categorias: CategoriaLivro[] = ['All', 'Romance', 'Action', 'Contemporâneo', 'Classics'];
  readonly categoriaAtiva = signal<CategoriaLivro>('All');
  readonly modoPesquisaOnline = signal<'todos' | 'contemporaneos' | 'completos'>('contemporaneos');
  readonly filtroTag = signal('');
  readonly filtroSerie = signal('');
  readonly filtroFormato = signal('');
  readonly pesquisa = signal('');
  readonly aImportarFicheiro = signal(false);

  readonly resultadosApi = signal<ResultadoApiLivro[]>([]);
  readonly aPesquisarApi = signal(false);
  readonly erroApi = signal('');
  readonly recomendacoes = signal<RecomendacaoLivro[]>([]);
  readonly aRecomendar = signal(false);

  readonly paraTi = this.livrosService.paraTi;
  readonly forYouExpandida = signal(false);
  readonly paraTiVisiveis = computed(() =>
    this.forYouExpandida() ? this.paraTi() : this.paraTi().slice(0, 6),
  );
  readonly tagsUnicas = this.livrosService.tagsUnicas;
  readonly seriesUnicas = this.livrosService.seriesUnicas;

  readonly livrosFiltrados = computed(() => {
    const cat = this.categoriaAtiva();
    const tag = this.filtroTag();
    const serie = this.filtroSerie();
    const formato = this.filtroFormato();
    const termo = this.pesquisa().trim();

    const filtrados = this.livrosService
      .livros()
      .filter((livro) => {
        const bateCategoria = cat === 'All' || livro.categoria === cat;
        const bateTag = !tag || (livro.tags ?? [livro.categoria]).includes(tag);
        const bateSerie = !serie || livro.serie === serie;
        const bateFormato = !formato || livro.formato.toUpperCase() === formato.toUpperCase();
        return bateCategoria && bateTag && bateSerie && bateFormato;
      })
      .map((livro) => ({
        livro,
        pontos: pontuarLivroLocal(livro, termo),
      }))
      .filter((entrada) => entrada.pontos > 0);

    if (!termo) {
      return filtrados.map((entrada) => entrada.livro);
    }

    return filtrados
      .sort((a, b) => b.pontos - a.pontos || a.livro.titulo.localeCompare(b.livro.titulo))
      .map((entrada) => entrada.livro);
  });

  constructor() {
    addIcons({
      personOutline,
      peopleOutline,
      globeOutline,
      addCircleOutline,
      arrowForwardOutline,
      checkmarkCircleOutline,
      cloudDownloadOutline,
      sparklesOutline,
      eyeOutline,
      documentAttachOutline: addCircleOutline,
    });

    this.destroyRef.onDestroy(() => this.cancelarTimerAuto());

    effect(() => {
      const termoUrl = this.q();
      const autoUrl = this.auto() ?? '';
      const catUrl = this.categoria();

      untracked(() => {
        if (catUrl && this.categorias.includes(catUrl as CategoriaLivro)) {
          this.categoriaAtiva.set(catUrl as CategoriaLivro);
        }

        if (termoUrl !== undefined) {
          const limpo = termoUrl.trim();
          this.pesquisa.set(limpo);
          if (autoUrl && autoUrl !== this.ultimoAutoProcessado && limpo) {
            this.ultimoAutoProcessado = autoUrl;
            this.categoriaAtiva.set('All');
            this.filtroTag.set('');
            this.filtroSerie.set('');
            this.filtroFormato.set('');
            this.cancelarTimerAuto();
            void this.pesquisarNaApi(true);
          }
        }
      });
    });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();
  }

  private cancelarTimerAuto(): void {
    if (this.timerPesquisaAuto) {
      clearTimeout(this.timerPesquisaAuto);
      this.timerPesquisaAuto = null;
    }
  }

  selecionarCategoria(cat: CategoriaLivro): void {
    this.categoriaAtiva.set(cat);
  }

  limparFiltros(): void {
    this.cancelarTimerAuto();
    this.pesquisaSeq++;
    this.categoriaAtiva.set('All');
    this.filtroTag.set('');
    this.filtroSerie.set('');
    this.filtroFormato.set('');
    this.pesquisa.set('');
    this.resultadosApi.set([]);
    this.erroApi.set('');
    this.aPesquisarApi.set(false);
  }

  aoDigitarNativo(evento: Event): void {
    const target = evento.target as HTMLInputElement | null;
    if (typeof target?.value === 'string') {
      this.processarValorPesquisa(target.value);
    }
  }

  aoAlterarPesquisa(evento: Event): void {
    const ev = evento as CustomEvent<{ value?: string | null }>;
    if (!ev.detail || ev.detail.value === undefined) return;
    this.processarValorPesquisa(String(ev.detail.value ?? ''));
  }

  private processarValorPesquisa(valor: string): void {
    this.pesquisa.set(valor);
    this.erroApi.set('');
    this.cancelarTimerAuto();

    const termo = valor.trim();
    if (!termo) {
      this.pesquisaSeq++;
      this.resultadosApi.set([]);
      this.aPesquisarApi.set(false);
      return;
    }

    if (termo.length >= 3 && this.livrosFiltrados().length === 0) {
      this.timerPesquisaAuto = setTimeout(() => {
        if (this.pesquisa().trim() === termo && this.livrosFiltrados().length === 0) {
          void this.pesquisarNaApi(true);
        }
      }, 500);
    }
  }

  aoLimparPesquisa(): void {
    this.cancelarTimerAuto();
    this.pesquisaSeq++;
    this.pesquisa.set('');
    this.resultadosApi.set([]);
    this.erroApi.set('');
    this.aPesquisarApi.set(false);
  }

  alterarModoOnline(modo: 'todos' | 'contemporaneos' | 'completos'): void {
    if (this.modoPesquisaOnline() === modo) return;
    this.modoPesquisaOnline.set(modo);
    if (this.pesquisa().trim() && (this.resultadosApi().length > 0 || this.erroApi())) {
      void this.pesquisarNaApi(true);
    }
  }

  aoFalharCapa(evento: Event): void {
    const img = evento.target as HTMLImageElement | null;
    if (!img || img.dataset['fallbackAplicado']) return;
    img.dataset['fallbackAplicado'] = '1';
    img.src = 'assets/images/capa-padrao.svg';
  }

  async aoSelecionarFicheiro(evento: Event): Promise<void> {
    const inputEl = evento.target as HTMLInputElement;
    const ficheiro = inputEl.files?.[0];
    inputEl.value = '';
    if (!ficheiro) return;

    this.aImportarFicheiro.set(true);
    try {
      const livro = await this.livrosService.importarFicheiroLocal(ficheiro);
      await this.feedback.sucesso(`"${livro.titulo}" importado na íntegra (${livro.capitulos.length} capítulos)!`);
      await this.router.navigate(['/livro', livro.id]);
    } catch (e) {
      await this.feedback.erro(
        e instanceof Error ? e.message : 'Não foi possível importar este ficheiro.',
      );
    } finally {
      this.aImportarFicheiro.set(false);
    }
  }

  async pesquisarNaApi(silencioso = false, barraPesquisa?: IonSearchbar, evento?: Event): Promise<void> {
    evento?.preventDefault();
    this.cancelarTimerAuto();

    const inputEl = await barraPesquisa?.getInputElement().catch(() => null);
    const termo = String(inputEl?.value ?? barraPesquisa?.value ?? this.pesquisa()).trim();
    this.pesquisa.set(termo);

    if (!termo) {
      if (!silencioso) {
        await this.feedback.erro('Escreve o nome de um livro ou autor para procurar online.');
      }
      return;
    }

    const seq = ++this.pesquisaSeq;
    this.aPesquisarApi.set(true);
    this.erroApi.set('');
    try {
      const resultados = await this.livrosService.pesquisarOpenLibrary(
        termo,
        this.modoPesquisaOnline(),
      );
      if (seq !== this.pesquisaSeq) return;
      this.resultadosApi.set(resultados);
      if (resultados.length === 0) {
        this.erroApi.set('Nenhum livro encontrado online para essa pesquisa.');
      }
    } catch {
      if (seq !== this.pesquisaSeq) return;
      this.erroApi.set('Sem ligação ou erro ao consultar as APIs de livros.');
    } finally {
      if (seq === this.pesquisaSeq) {
        this.aPesquisarApi.set(false);
      }
    }
  }

  async importarLivro(item: ResultadoApiLivro, evento?: Event): Promise<void> {
    evento?.stopPropagation();
    const livro = await this.livrosService.importarDaApi(item);
    await this.feedback.sucesso(`"${livro.titulo}" adicionado à tua biblioteca!`);
  }

  async verLivroOnline(item: ResultadoApiLivro): Promise<void> {
    const livro = await this.livrosService.importarDaApi(item);
    await this.router.navigate(['/livro', livro.id]);
  }

  async pedirRecomendacoes(): Promise<void> {
    this.aRecomendar.set(true);
    try {
      const titulos = this.livrosService.livros().slice(0, 4).map((l) => l.titulo);
      const resultado = await this.iaService.recomendarLivros(titulos);
      this.recomendacoes.set(resultado.lista);

      if (resultado.motor === 'ollama') {
        await this.feedback.sucesso(
          resultado.origemOllama === 'bina-cpu'
            ? 'Recomendações geradas pelo Ollama (servidor CPU — modo mais lento sem o SSD externo).'
            : 'Recomendações geradas pelo Ollama!',
        );
      } else if (resultado.motor === 'gemini') {
        await this.feedback.sucesso('Recomendações geradas pela Gemini IA!');
      } else {
        await this.feedback.sucesso('IA offline: a mostrar sugestões locais.');
      }
    } finally {
      this.aRecomendar.set(false);
    }
  }

  async procurarRecomendado(titulo: string): Promise<void> {
    if (this.modoPesquisaOnline() === 'completos') {
      this.modoPesquisaOnline.set('todos');
    }
    this.pesquisa.set(titulo);
    await this.pesquisarNaApi();
  }
}
