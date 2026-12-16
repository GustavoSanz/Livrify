import { Component, computed, inject, input, signal } from '@angular/core';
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

  readonly q = input<string>();
  readonly categoria = input<string>();
  readonly browse = input<string>();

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
    const termo = this.pesquisa().trim().toLowerCase();

    return this.livrosService.livros().filter((livro) => {
      const bateCategoria = cat === 'All' || livro.categoria === cat;
      const bateTag = !tag || (livro.tags ?? [livro.categoria]).includes(tag);
      const bateSerie = !serie || livro.serie === serie;
      const bateFormato = !formato || livro.formato.toUpperCase() === formato.toUpperCase();
      const batePesquisa =
        !termo ||
        livro.titulo.toLowerCase().includes(termo) ||
        livro.autor.toLowerCase().includes(termo);
      return bateCategoria && bateTag && bateSerie && bateFormato && batePesquisa;
    });
  });

  constructor() {
    addIcons({
      personOutline,
      peopleOutline,
      globeOutline,
      addCircleOutline,
      checkmarkCircleOutline,
      cloudDownloadOutline,
      sparklesOutline,
      eyeOutline,
      documentAttachOutline: addCircleOutline,
    });
  }

  ionViewWillEnter(): void {
    void this.livrosService.carregar();

    const termoUrl = this.q();
    if (termoUrl !== undefined) {
      this.pesquisa.set(termoUrl);
    }

    const catUrl = this.categoria();
    if (catUrl && this.categorias.includes(catUrl as CategoriaLivro)) {
      this.categoriaAtiva.set(catUrl as CategoriaLivro);
    }
  }

  selecionarCategoria(cat: CategoriaLivro): void {
    this.categoriaAtiva.set(cat);
  }

  limparFiltros(): void {
    this.categoriaAtiva.set('All');
    this.filtroTag.set('');
    this.filtroSerie.set('');
    this.filtroFormato.set('');
    this.pesquisa.set('');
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

  async pesquisarNaApi(): Promise<void> {
    const termo = this.pesquisa().trim();
    if (!termo) {
      await this.feedback.erro('Escreve o nome de um livro ou autor para procurar online.');
      return;
    }

    this.aPesquisarApi.set(true);
    this.erroApi.set('');
    try {
      const resultados = await this.livrosService.pesquisarOpenLibrary(
        termo,
        this.modoPesquisaOnline(),
      );
      this.resultadosApi.set(resultados);
      if (resultados.length === 0) {
        this.erroApi.set('Nenhum livro encontrado online para essa pesquisa.');
      }
    } catch {
      this.erroApi.set('Sem ligação ou erro ao consultar as APIs de livros.');
    } finally {
      this.aPesquisarApi.set(false);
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
    this.pesquisa.set(titulo);
    await this.pesquisarNaApi();
  }
}
