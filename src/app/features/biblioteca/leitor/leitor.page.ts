import { Component, DestroyRef, ElementRef, computed, effect, inject, input, signal, viewChild } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import {
  IonButton,
  IonContent,
  IonIcon,
  IonInput,
  IonSpinner,
  IonToggle,
} from '@ionic/angular';
import { addIcons } from 'ionicons';
import {
  arrowForwardOutline,
  bookmarkOutline,
  bookOutline,
  brushOutline,
  bulbOutline,
  chatbubbleEllipsesOutline,
  checkmarkOutline,
  closeOutline,
  colorPaletteOutline,
  createOutline,
  documentTextOutline,
  headsetOutline,
  journalOutline,
  keyOutline,
  languageOutline,
  listOutline,
  moonOutline,
  optionsOutline,
  pauseOutline,
  playBackOutline,
  playForwardOutline,
  playOutline,
  playSkipBackOutline,
  playSkipForwardOutline,
  sendOutline,
  sparklesOutline,
  stopOutline,
  textOutline,
  timeOutline,
  trashOutline,
  volumeHighOutline,
} from 'ionicons/icons';
import {
  CORES_CANETA_DESENHO,
  PadDesenhoComponent,
} from '../../../core/components/pad-desenho/pad-desenho.component';
import { CorDestaqueNota, NotaLeitura, TipoNotaLeitura } from '../../../core/models/textbook.model';
import {
  AudiolivroService,
  SleepTimerOpcao,
  VOZES_LISTENING,
} from '../../../core/services/audiolivro.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { AcaoAssistenteFrase, IaService } from '../../../core/services/ia.service';
import { LivrosService } from '../../../core/services/livros.service';
import { StorageService } from '../../../core/services/storage.service';
import { TextbookService } from '../../../core/services/textbook.service';
import { ehTextoComErrosOcr } from '../../../core/utils/importador-livro';
import {
  SegmentoParagrafoDestacado,
  estimarMinutosCapitulo,
  formatarCronometroSessao,
  segmentarParagrafoComNotas,
} from '../../../core/utils/leitor-texto.util';

const VELOCIDADES_LISTENING = [0.8, 1, 1.25, 1.5, 2];
const SLEEP_TIMERS: SleepTimerOpcao[] = [0, 15, 30, 45];
const CHAVE_PREFS_LEITOR = 'livrify-leitor-prefs-v1';

type TemaPapelLeitor = 'creme' | 'sepia' | 'noite';
type FonteLeitor = 'literaria' | 'moderna' | 'classica';
type EspacamentoLeitor = 'compacto' | 'normal' | 'amplo';

interface PreferenciasLeitor {
  tema: TemaPapelLeitor;
  tamanhoFonte: number;
  fonte: FonteLeitor;
  espacamento: EspacamentoLeitor;
}

const PREFS_LEITOR_PADRAO: PreferenciasLeitor = {
  tema: 'creme',
  tamanhoFonte: 17,
  fonte: 'literaria',
  espacamento: 'normal',
};

const TAGS_SUGERIDAS_NOTA = ['#favorita', '#citação', '#ideia', '#personagem', '#dúvida'];

@Component({
  selector: 'app-leitor',
  templateUrl: 'leitor.page.html',
  styleUrl: 'leitor.page.scss',
  imports: [
    FormsModule,
    RouterLink,
    PadDesenhoComponent,
    IonButton,
    IonContent,
    IonIcon,
    IonInput,
    IonSpinner,
    IonToggle,
  ],
})
export class LeitorPage {
  private readonly livrosService = inject(LivrosService);
  private readonly textbookService = inject(TextbookService);
  private readonly feedback = inject(FeedbackService);
  protected readonly iaService = inject(IaService);
  private readonly storage = inject(StorageService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly audiolivro = inject(AudiolivroService);

  private readonly miniNotaDialogRef = viewChild<ElementRef<HTMLDialogElement>>('miniNotaDialog');
  private selecaoTimer: ReturnType<typeof setTimeout> | null = null;
  private leitorAtivoTimer: ReturnType<typeof setInterval> | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;
  private segundosTicksDesdeSync = 0;

  readonly id = input.required<string>();
  readonly continuar = input<string>();
  readonly livro = computed(() => this.livrosService.obterPorId(this.id()));

  private abriuPorContinuar = false;

  readonly mostrarCapa = signal(true);
  readonly indiceCapitulo = signal(0);
  readonly paragrafoReferencia = signal<number | null>(null);
  readonly textoSelecionado = signal('');

  readonly aDescarregarLivro = signal(false);
  readonly mostrarListening = signal(false);
  readonly mostrarIndiceCapitulos = signal(false);
  readonly mostrarEstudioTexto = signal(false);
  readonly toastLeitor = signal('');

  // Preferências visuais (Estúdio Aa)
  readonly prefsLeitor = signal<PreferenciasLeitor>(PREFS_LEITOR_PADRAO);
  readonly estiloFonteCss = computed(() => {
    const f = this.prefsLeitor().fonte;
    if (f === 'moderna') return "'Krub', system-ui, sans-serif";
    if (f === 'classica') return "'Brygada 1918', Georgia, serif";
    return "'Goudy Bookletter 1911', 'Brygada 1918', Georgia, serif";
  });
  readonly alturaLinhaCss = computed(() => {
    const e = this.prefsLeitor().espacamento;
    if (e === 'compacto') return '1.46';
    if (e === 'amplo') return '1.86';
    return '1.66';
  });

  // Mini-janela de anotação
  readonly miniNotaAberta = signal(false);
  readonly miniNotaIdEdicao = signal<string | null>(null);
  readonly miniNotaModo = signal<'type' | 'draw'>('type');
  readonly miniNotaCitacao = signal('');
  readonly miniNotaComentario = signal('');
  readonly miniNotaDesenho = signal<string | undefined>(undefined);
  readonly miniNotaCorCaneta = signal<string>(CORES_CANETA_DESENHO[0].hex);
  readonly mostrarPaletaCorNota = signal(false);
  readonly miniNotaTags = signal('#anotação');
  readonly miniNotaTipo = signal<TipoNotaLeitura>('nota');
  readonly miniNotaCor = signal<CorDestaqueNota>('amarelo');
  readonly coresDisponiveis: CorDestaqueNota[] = ['amarelo', 'menta', 'rosa', 'ambar'];
  protected readonly coresCaneta = CORES_CANETA_DESENHO;
  readonly tagsSugeridas = TAGS_SUGERIDAS_NOTA;
  readonly corBotaoCirculoNota = computed(() => {
    if (this.miniNotaModo() === 'draw') {
      return this.miniNotaCorCaneta();
    }
    const mapa: Record<CorDestaqueNota, string> = {
      amarelo: '#f9f39e',
      menta: '#ccebce',
      rosa: '#fbd3dc',
      ambar: '#fce0b6',
    };
    return mapa[this.miniNotaCor()];
  });

  readonly aConsultarIa = signal(false);
  readonly acaoIaAtual = signal<AcaoAssistenteFrase | null>(null);
  readonly respostaIa = signal('');
  readonly motorIaResposta = signal<'ollama' | 'gemini' | 'local' | null>(null);
  readonly origemIaResposta = signal<'pc-gpu' | 'bina-cpu' | null>(null);
  readonly mostrarPerguntaIa = signal(false);
  readonly perguntaIaTexto = signal('');

  protected readonly velocidadesListening = VELOCIDADES_LISTENING;

  readonly capituloAtual = computed(() => {
    const item = this.livro();
    if (!item || item.capitulos.length === 0) {
      return null;
    }
    return item.capitulos[this.indiceCapitulo()] ?? item.capitulos[0];
  });

  readonly notasDoLivro = computed(() => {
    const item = this.livro();
    if (!item) return [];
    return this.textbookService.todas().filter((n) => n.livroId === item.id);
  });

  readonly cronometroSessao = computed(() =>
    formatarCronometroSessao(this.livrosService.segundosSessao()),
  );

  readonly minutosEstimadosCapitulo = computed(() => {
    const cap = this.capituloAtual();
    return cap ? estimarMinutosCapitulo(cap.paragrafos) : 1;
  });

  readonly progressoLivroRatio = computed(() => {
    const item = this.livro();
    if (!item || item.capitulos.length === 0) return 0;
    return Math.min(1, (this.indiceCapitulo() + 1) / item.capitulos.length);
  });

  readonly progressoLivroPercent = computed(() => Math.round(this.progressoLivroRatio() * 100));

  readonly idiomaCapitulo = computed<'pt' | 'en'>(() => {
    const cap = this.capituloAtual();
    const item = this.livro();
    const amostra = `${item?.titulo ?? ''} ${cap?.titulo ?? ''} ${(cap?.paragrafos ?? []).slice(0, 3).join(' ')}`;
    return this.audiolivro.detectarIdiomaTexto(amostra);
  });

  readonly vozesNaturaisVisiveis = computed(() => {
    const lang = this.idiomaCapitulo();
    const filtradas = VOZES_LISTENING.filter((v) =>
      lang === 'pt' ? v.idiomaPreferido.startsWith('pt') : !v.idiomaPreferido.startsWith('pt'),
    );
    return filtradas.length > 0 ? filtradas : VOZES_LISTENING;
  });

  readonly vozesTelemovelVisiveis = computed(() => {
    const lang = this.idiomaCapitulo();
    const todas = this.audiolivro.vozesNativas();
    const doIdioma = todas.filter((v) => v.language?.toLowerCase().startsWith(lang));
    return doIdioma.length > 0 ? doIdioma : todas;
  });

  readonly progressoAudio = computed(() => {
    const total = this.audiolivro.totalSegmentos();
    if (total <= 0) return 0;
    return Math.min(1, (this.audiolivro.indiceSegmento() + 1) / total);
  });

  readonly vozAtivaNome = computed(() => {
    const cfg = this.audiolivro.config();
    if (!cfg.usarVozesNaturais) {
      const nativa = this.vozesTelemovelVisiveis().find((v) => v.id === cfg.vozNativaId);
      if (nativa) {
        return nativa.name.split(/\s+/)[0].slice(0, 11);
      }
      return 'Telemóvel';
    }
    const visiveis = this.vozesNaturaisVisiveis();
    const encontrada = visiveis.find((v) => v.id === cfg.vozNarrador);
    return (encontrada ?? visiveis[0])?.nome ?? 'Tugão';
  });

  readonly rotuloSleepTimer = computed(() => {
    const restante = this.audiolivro.sleepRestanteSegundos();
    if (restante !== null && restante > 0) {
      const m = Math.floor(restante / 60);
      const s = restante % 60;
      return `${m}:${String(s).padStart(2, '0')}`;
    }
    const opt = this.audiolivro.sleepTimerOpcao();
    return opt > 0 ? `${opt} min` : 'Off';
  });

  constructor() {
    addIcons({
      closeOutline,
      bookmarkOutline,
      bookOutline,
      brushOutline,
      listOutline,
      headsetOutline,
      playBackOutline,
      playForwardOutline,
      playOutline,
      pauseOutline,
      stopOutline,
      playSkipBackOutline,
      playSkipForwardOutline,
      sparklesOutline,
      optionsOutline,
      volumeHighOutline,
      checkmarkOutline,
      keyOutline,
      bulbOutline,
      documentTextOutline,
      languageOutline,
      chatbubbleEllipsesOutline,
      sendOutline,
      moonOutline,
      arrowForwardOutline,
      journalOutline,
      createOutline,
      trashOutline,
      timeOutline,
      colorPaletteOutline,
      textOutline,
    });

    effect(() => {
      const idx = this.audiolivro.paragrafoAtivo();
      if (idx === null || this.mostrarCapa()) return;
      requestAnimationFrame(() => {
        document.getElementById(`paragrafo-${idx}`)?.scrollIntoView({
          behavior: 'smooth',
          block: 'center',
        });
      });
    });

    if (typeof document !== 'undefined') {
      const agendarLeituraSelecao = () => {
        if (this.mostrarCapa() || this.miniNotaAberta()) return;
        if (this.selecaoTimer) clearTimeout(this.selecaoTimer);
        this.selecaoTimer = setTimeout(() => {
          this.processarSelecaoNativa();
        }, 210);
      };

      const aoMudarVisibilidade = () => {
        if (document.visibilityState === 'hidden') {
          void this.livrosService.adicionarSegundosLeituraAtiva(0, true);
        }
      };

      document.addEventListener('selectionchange', agendarLeituraSelecao);
      document.addEventListener('mouseup', agendarLeituraSelecao);
      document.addEventListener('touchend', agendarLeituraSelecao);
      document.addEventListener('visibilitychange', aoMudarVisibilidade);

      this.destroyRef.onDestroy(() => {
        document.removeEventListener('selectionchange', agendarLeituraSelecao);
        document.removeEventListener('mouseup', agendarLeituraSelecao);
        document.removeEventListener('touchend', agendarLeituraSelecao);
        document.removeEventListener('visibilitychange', aoMudarVisibilidade);
        if (this.selecaoTimer) clearTimeout(this.selecaoTimer);
        if (this.toastTimer) clearTimeout(this.toastTimer);
        this.pararCronometroAtivo();
      });
    }
  }

  ionViewWillLeave(): void {
    this.pararCronometroAtivo();
    void this.livrosService.adicionarSegundosLeituraAtiva(0, true);
    void this.audiolivro.parar();
  }

  async ionViewWillEnter(): Promise<void> {
    const [, , , prefsGuardadas] = await Promise.all([
      this.livrosService.carregar(),
      this.textbookService.carregar(),
      this.audiolivro.carregarConfig(),
      this.storage.obter<PreferenciasLeitor>(CHAVE_PREFS_LEITOR, PREFS_LEITOR_PADRAO),
    ]);
    this.prefsLeitor.set({ ...PREFS_LEITOR_PADRAO, ...prefsGuardadas });
    this.livrosService.reiniciarSessaoLeitura();
    this.iniciarCronometroAtivo();

    const item = this.livro();
    if (
      item &&
      item.livroCompleto &&
      item.textoUrl &&
      (!item.descarregado || item.capitulos.length <= 2 || ehTextoComErrosOcr(item.capitulos))
    ) {
      this.aDescarregarLivro.set(true);
      try {
        await this.livrosService.descarregarLivro(item.id);
      } catch {
        // Mantém capítulos em cache se offline
      } finally {
        this.aDescarregarLivro.set(false);
      }
    }

    const atualizado = this.livro();
    if (atualizado && this.continuar() === '1' && !this.abriuPorContinuar) {
      this.abriuPorContinuar = true;
      const capGuardado =
        typeof atualizado.ultimoCapitulo === 'number'
          ? atualizado.ultimoCapitulo
          : Math.max(0, Math.floor((atualizado.paginaAtual - 1) / 10));
      this.indiceCapitulo.set(Math.min(capGuardado, Math.max(0, atualizado.capitulos.length - 1)));
      this.mostrarCapa.set(false);
    }
  }

  segmentarParagrafo(paragrafo: string): SegmentoParagrafoDestacado[] {
    return segmentarParagrafoComNotas(paragrafo, this.notasDoLivro());
  }

  alternarVista(): void {
    const proximoMostrarCapa = !this.mostrarCapa();
    this.mostrarCapa.set(proximoMostrarCapa);
    const item = this.livro();
    if (proximoMostrarCapa) {
      this.fecharPainelFrase();
      void this.livrosService.adicionarSegundosLeituraAtiva(0, true);
    } else if (item) {
      void this.livrosService.registarLeitura(
        item.id,
        Math.max(item.paginaAtual, this.indiceCapitulo() * 10 + 1),
        0,
        this.indiceCapitulo(),
      );
    }
  }

  async irParaCapitulo(indice: number): Promise<void> {
    const item = this.livro();
    if (!item) return;
    await this.audiolivro.parar();
    const idx = Math.max(0, Math.min(indice, item.capitulos.length - 1));
    this.indiceCapitulo.set(idx);
    this.fecharPainelFrase();
    this.mostrarCapa.set(false);
    this.mostrarIndiceCapitulos.set(false);
    await this.livrosService.registarLeitura(
      item.id,
      Math.min(item.totalPaginas, idx * 12 + 1),
      0,
      idx,
    );
  }

  async mudarCapitulo(delta: number): Promise<void> {
    const item = this.livro();
    if (!item) return;
    await this.irParaCapitulo(this.indiceCapitulo() + delta);
  }

  iniciarAudioDoParagrafo(indice: number): void {
    this.paragrafoReferencia.set(indice);
    void this.alternarAudio(indice);
  }

  fecharPainelFrase(): void {
    this.paragrafoReferencia.set(null);
    this.textoSelecionado.set('');
    this.respostaIa.set('');
    this.acaoIaAtual.set(null);
    this.mostrarPerguntaIa.set(false);
    this.perguntaIaTexto.set('');
    if (typeof window !== 'undefined') {
      window.getSelection()?.removeAllRanges();
    }
  }

  async destacarRapido(cor: CorDestaqueNota): Promise<void> {
    const item = this.livro();
    const frase = this.textoSelecionado().trim();
    if (!item || !frase) return;

    await this.textbookService.criarDestaqueRapido(item, frase, cor);
    await this.livrosService.registarLeitura(item.id, Math.max(1, item.paginaAtual), 0);
    this.fecharPainelFrase();
    this.mostrarToastLeitor('Trecho destacado e guardado no TextBook!');
  }

  abrirMiniNota(
    trechoInicial?: string,
    corInicial: CorDestaqueNota = 'amarelo',
    modoInicial: 'type' | 'draw' = 'type',
  ): void {
    const trecho = (trechoInicial ?? this.textoSelecionado()).trim();
    this.miniNotaIdEdicao.set(null);
    this.miniNotaModo.set(modoInicial);
    this.miniNotaCitacao.set(trecho);
    this.miniNotaComentario.set('');
    this.miniNotaDesenho.set(undefined);
    this.mostrarPaletaCorNota.set(false);
    this.miniNotaTags.set(modoInicial === 'draw' ? '#desenho' : '#anotação');
    this.miniNotaTipo.set('nota');
    this.miniNotaCor.set(corInicial);
    this.abrirDialogMiniNota();
  }

  abrirNotaExistente(nota: NotaLeitura, evento?: Event): void {
    evento?.stopPropagation();
    this.miniNotaIdEdicao.set(nota.id);
    this.miniNotaModo.set(nota.desenhoDataUrl && !nota.comentario.trim() ? 'draw' : 'type');
    this.miniNotaCitacao.set(nota.citacao);
    this.miniNotaComentario.set(nota.comentario);
    this.miniNotaDesenho.set(nota.desenhoDataUrl);
    this.mostrarPaletaCorNota.set(false);
    this.miniNotaTags.set(nota.tags.join(', '));
    this.miniNotaTipo.set(nota.tipo);
    this.miniNotaCor.set(nota.cor ?? (nota.tipo === 'destaque' ? 'amarelo' : 'ambar'));
    this.abrirDialogMiniNota();
  }

  alternarModoNota(modo: 'type' | 'draw'): void {
    this.miniNotaModo.set(modo);
    this.mostrarPaletaCorNota.set(false);
  }

  selecionarCorSwatchesSheet(hexOuCor: string): void {
    if (this.miniNotaModo() === 'draw') {
      this.miniNotaCorCaneta.set(hexOuCor);
    } else {
      this.miniNotaCor.set(hexOuCor as CorDestaqueNota);
    }
    this.mostrarPaletaCorNota.set(false);
  }

  alternarTagSugerida(tag: string): void {
    const atuais = this.miniNotaTags()
      .split(/[\s,]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .map((t) => (t.startsWith('#') ? t : `#${t}`));
    const existe = atuais.some((t) => t.toLowerCase() === tag.toLowerCase());
    const atualizadas = existe
      ? atuais.filter((t) => t.toLowerCase() !== tag.toLowerCase())
      : [...atuais.slice(0, 4), tag];
    this.miniNotaTags.set(atualizadas.join(', '));
  }

  tagAtivaNaNota(tag: string): boolean {
    return this.miniNotaTags().toLowerCase().includes(tag.toLowerCase());
  }

  async guardarMiniNota(): Promise<void> {
    const item = this.livro();
    const desenho = this.miniNotaDesenho();
    let citacao = this.miniNotaCitacao().trim();
    if (!item || (citacao.length < 2 && !desenho)) return;

    if (citacao.length < 2 && desenho) {
      const cap = this.capituloAtual();
      citacao = cap ? `Desenho livre · Chapter ${cap.numero}` : `Desenho livre · ${item.titulo}`;
    }

    const tagsBrutas = this.miniNotaTags().trim();
    const tagsTexto =
      desenho && (!tagsBrutas || tagsBrutas === '#anotação')
        ? '#desenho, #anotação'
        : tagsBrutas || '#anotação';

    const dados = {
      livroId: item.id,
      citacao,
      comentario: this.miniNotaComentario().trim(),
      desenhoDataUrl: desenho,
      tagsTexto,
      tipo: desenho ? ('nota' as TipoNotaLeitura) : this.miniNotaTipo(),
      cor: this.miniNotaCor(),
    };

    const idEdicao = this.miniNotaIdEdicao();
    if (idEdicao) {
      await this.textbookService.atualizar(idEdicao, dados, item);
      this.mostrarToastLeitor('Anotação atualizada no TextBook!');
    } else {
      await this.textbookService.criar(dados, item);
      this.mostrarToastLeitor('Anotação guardada no livro e no TextBook!');
    }

    this.fecharDialogMiniNota();
    this.fecharPainelFrase();
  }

  async eliminarNotaDoDialog(): Promise<void> {
    const idEdicao = this.miniNotaIdEdicao();
    if (!idEdicao) return;
    await this.textbookService.eliminar(idEdicao);
    this.fecharDialogMiniNota();
    this.mostrarToastLeitor('Marcação removida do texto.');
  }

  fecharDialogMiniNota(): void {
    const dlg = this.miniNotaDialogRef()?.nativeElement;
    if (dlg?.open) {
      dlg.close();
    }
    this.miniNotaAberta.set(false);
  }

  aoFecharDialogNota(): void {
    const dlg = this.miniNotaDialogRef()?.nativeElement;
    if (dlg) {
      dlg.returnValue = '';
    }
    this.miniNotaAberta.set(false);
  }

  private dialogPointerDownFora = false;

  aoPointerDownDialog(ev: PointerEvent): void {
    const dlg = this.miniNotaDialogRef()?.nativeElement;
    if (!dlg || ev.target !== dlg) {
      this.dialogPointerDownFora = false;
      return;
    }
    const rect = dlg.getBoundingClientRect();
    this.dialogPointerDownFora =
      ev.clientX < rect.left ||
      ev.clientX > rect.right ||
      ev.clientY < rect.top ||
      ev.clientY > rect.bottom;
  }

  aoClicarDialogBackdrop(ev: MouseEvent): void {
    const dlg = this.miniNotaDialogRef()?.nativeElement;
    if (!dlg || !this.dialogPointerDownFora || ev.target !== dlg) return;
    const rect = dlg.getBoundingClientRect();
    const fora =
      ev.clientX < rect.left ||
      ev.clientX > rect.right ||
      ev.clientY < rect.top ||
      ev.clientY > rect.bottom;
    this.dialogPointerDownFora = false;
    if (fora) {
      dlg.close();
    }
  }

  async atualizarPrefsLeitor(parcial: Partial<PreferenciasLeitor>): Promise<void> {
    const atual = this.prefsLeitor();
    const proximo: PreferenciasLeitor = {
      ...atual,
      ...parcial,
      tamanhoFonte: Math.max(14, Math.min(23, parcial.tamanhoFonte ?? atual.tamanhoFonte)),
    };
    this.prefsLeitor.set(proximo);
    await this.storage.guardar(CHAVE_PREFS_LEITOR, proximo);
  }

  async consultarIaFrase(acao: AcaoAssistenteFrase): Promise<void> {
    const frase = this.textoSelecionado().trim();
    const item = this.livro();
    if (!frase) return;

    if (acao === 'perguntar' && !this.perguntaIaTexto().trim()) {
      this.mostrarPerguntaIa.set(true);
      return;
    }

    this.aConsultarIa.set(true);
    this.acaoIaAtual.set(acao);
    this.respostaIa.set('');
    this.origemIaResposta.set(null);
    try {
      const res = await this.iaService.assistirFrase({
        frase,
        acao,
        pergunta: acao === 'perguntar' ? this.perguntaIaTexto().trim() : undefined,
        tituloLivro: item?.titulo,
      });
      this.respostaIa.set(res.texto);
      this.motorIaResposta.set(res.motor);
      this.origemIaResposta.set(res.origemOllama ?? null);
    } catch {
      this.respostaIa.set('Não foi possível contactar a IA neste momento.');
      this.motorIaResposta.set('local');
      this.origemIaResposta.set(null);
    } finally {
      this.aConsultarIa.set(false);
    }
  }

  async guardarExplicacaoIaNoTextBook(): Promise<void> {
    const item = this.livro();
    const frase = this.textoSelecionado().trim();
    const explicacao = this.respostaIa().trim();
    if (!item || !frase || !explicacao) return;

    await this.textbookService.criar(
      {
        livroId: item.id,
        citacao: frase,
        comentario: explicacao,
        tagsTexto: '#ia, #explicação',
        tipo: 'nota',
        cor: 'ambar',
      },
      item,
    );
    this.mostrarToastLeitor('Explicação da IA guardada no TextBook!');
  }

  async alternarAudio(paragrafoInicial = 0): Promise<void> {
    const est = this.audiolivro.estado();
    if (est === 'a_reproduzir' || est === 'a_gerar') {
      await this.audiolivro.pausar();
      return;
    }
    if (est === 'pausado' && paragrafoInicial === 0) {
      await this.audiolivro.retomar();
      return;
    }

    const cap = this.capituloAtual();
    const item = this.livro();
    if (!cap || !item) return;

    await this.livrosService.registarLeitura(item.id, item.paginaAtual, 0);
    const prefixoCap = this.idiomaCapitulo() === 'pt' ? `Capítulo ${cap.numero}.` : `Chapter ${cap.numero}.`;
    const titulo = paragrafoInicial === 0 ? `${prefixoCap} ${cap.titulo}` : '';

    try {
      await this.audiolivro.reproduzirCapitulo(titulo, cap.paragrafos, paragrafoInicial);
    } catch {
      await this.feedback.erro('Não foi possível iniciar a leitura em voz alta.');
    }
  }

  async ouvirDoParagrafoSelecionado(): Promise<void> {
    const idx = this.paragrafoReferencia() ?? 0;
    await this.alternarAudio(idx);
  }

  async pararAudio(): Promise<void> {
    await this.audiolivro.parar();
  }

  async definirVelocidade(v: number): Promise<void> {
    await this.audiolivro.atualizarConfig({ velocidade: v });
  }

  async alternarVelocidade(): Promise<void> {
    const atual = this.audiolivro.config().velocidade;
    const pos = VELOCIDADES_LISTENING.indexOf(atual);
    const proxima = VELOCIDADES_LISTENING[(pos + 1) % VELOCIDADES_LISTENING.length];
    await this.definirVelocidade(proxima);
  }

  alternarSleepTimer(): void {
    const atual = this.audiolivro.sleepTimerOpcao();
    const idx = SLEEP_TIMERS.indexOf(atual);
    const proximo = SLEEP_TIMERS[(idx + 1) % SLEEP_TIMERS.length];
    this.audiolivro.definirSleepTimer(proximo);
  }

  definirSleepTimerLigado(ligado: boolean): void {
    this.audiolivro.definirSleepTimer(ligado ? 15 : 0);
  }

  async selecionarVozNarrador(vozId: string): Promise<void> {
    if (this.audiolivro.config().usarVozesNaturais) {
      await this.audiolivro.atualizarConfig({ vozNarrador: vozId });
    } else {
      await this.audiolivro.atualizarConfig({ vozNativaId: vozId });
    }
    if (this.audiolivro.estado() === 'a_reproduzir') {
      await this.audiolivro.saltarSegmento(0);
    }
  }

  async comecarListeningDoInicio(): Promise<void> {
    const inicio = this.paragrafoReferencia() ?? this.audiolivro.paragrafoAtivo() ?? 0;
    this.mostrarListening.set(false);
    await this.alternarAudio(inicio);
  }

  async definirModoVoz(usarNatural: boolean): Promise<void> {
    if (this.audiolivro.config().usarVozesNaturais === usarNatural) {
      return;
    }
    const padraoPt = this.idiomaCapitulo() === 'pt' ? 'Tugao' : 'Heart';
    await this.audiolivro.atualizarConfig({
      usarVozesNaturais: usarNatural,
      ...(usarNatural ? { vozNarrador: padraoPt } : {}),
    });
    if (this.audiolivro.estado() === 'a_reproduzir') {
      await this.audiolivro.saltarSegmento(0);
    }
  }

  async ouvirAmostra(vozId?: string, evento?: Event): Promise<void> {
    evento?.stopPropagation();
    try {
      await this.audiolivro.ouvirAmostra(vozId);
    } catch {
      await this.feedback.erro('Não foi possível reproduzir a amostra de voz.');
    }
  }

  async criarNotaManual(): Promise<void> {
    const sel = this.textoSelecionado().trim();
    if (sel) {
      this.abrirMiniNota(sel);
      return;
    }
    const item = this.livro();
    if (!item) return;
    this.abrirMiniNota('');
  }

  private processarSelecaoNativa(): void {
    const sel = window.getSelection();
    if (!sel || sel.isCollapsed) {
      const ativo = document.activeElement;
      if (
        !ativo?.closest('.painel-frase-ia') &&
        !this.aConsultarIa() &&
        !this.respostaIa() &&
        !this.mostrarPerguntaIa()
      ) {
        if (this.textoSelecionado()) {
          this.paragrafoReferencia.set(null);
          this.textoSelecionado.set('');
        }
      }
      return;
    }

    const trecho = sel.toString().replace(/\s+/g, ' ').trim().slice(0, 1200);
    if (trecho.length < 2) return;

    const anchor = sel.anchorNode;
    const focus = sel.focusNode;
    const elAnchor = anchor instanceof Element ? anchor : anchor?.parentElement;
    const elFocus = focus instanceof Element ? focus : focus?.parentElement;
    const pEl =
      elAnchor?.closest<HTMLElement>('[data-paragrafo-idx]') ??
      elFocus?.closest<HTMLElement>('[data-paragrafo-idx]');
    if (!pEl) return;

    const idx = Number.parseInt(pEl.dataset['paragrafoIdx'] ?? '', 10);
    if (!Number.isFinite(idx)) return;

    if (this.textoSelecionado() !== trecho) {
      this.respostaIa.set('');
      this.acaoIaAtual.set(null);
      this.mostrarPerguntaIa.set(false);
    }

    this.paragrafoReferencia.set(idx);
    this.textoSelecionado.set(trecho);
    this.mostrarListening.set(false);
    this.mostrarIndiceCapitulos.set(false);
    this.mostrarEstudioTexto.set(false);
  }

  private abrirDialogMiniNota(): void {
    this.miniNotaAberta.set(true);
    requestAnimationFrame(() => {
      const dlg = this.miniNotaDialogRef()?.nativeElement;
      if (dlg && !dlg.open) {
        dlg.showModal();
      }
    });
  }

  private iniciarCronometroAtivo(): void {
    this.pararCronometroAtivo();
    this.segundosTicksDesdeSync = 0;
    this.leitorAtivoTimer = setInterval(() => {
      if (this.mostrarCapa() || this.aDescarregarLivro()) return;
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      this.segundosTicksDesdeSync += 1;
      const deveSync = this.segundosTicksDesdeSync >= 15;
      if (deveSync) {
        this.segundosTicksDesdeSync = 0;
      }
      void this.livrosService.adicionarSegundosLeituraAtiva(1, deveSync);
    }, 1000);
  }

  private pararCronometroAtivo(): void {
    if (this.leitorAtivoTimer) {
      clearInterval(this.leitorAtivoTimer);
      this.leitorAtivoTimer = null;
    }
  }

  private mostrarToastLeitor(msg: string): void {
    this.toastLeitor.set(msg);
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toastLeitor.set('');
    }, 2600);
  }
}
