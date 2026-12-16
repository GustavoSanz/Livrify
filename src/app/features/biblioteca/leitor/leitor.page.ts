import { Component, DestroyRef, computed, effect, inject, input, signal } from '@angular/core';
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
  bulbOutline,
  chatbubbleEllipsesOutline,
  checkmarkOutline,
  closeOutline,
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
  volumeHighOutline,
} from 'ionicons/icons';
import {
  AudiolivroService,
  SleepTimerOpcao,
  VOZES_LISTENING,
} from '../../../core/services/audiolivro.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { AcaoAssistenteFrase, IaService } from '../../../core/services/ia.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';

const VELOCIDADES_LISTENING = [0.8, 1, 1.25, 1.5, 2];
const SLEEP_TIMERS: SleepTimerOpcao[] = [0, 15, 30, 45];

@Component({
  selector: 'app-leitor',
  templateUrl: 'leitor.page.html',
  styleUrl: 'leitor.page.scss',
  imports: [
    FormsModule,
    RouterLink,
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
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  protected readonly audiolivro = inject(AudiolivroService);

  private ultimoToqueParagrafoTs = 0;
  private selecaoTimer: ReturnType<typeof setTimeout> | null = null;

  readonly id = input.required<string>();
  readonly continuar = input<string>();
  readonly livro = computed(() => this.livrosService.obterPorId(this.id()));

  private abriuPorContinuar = false;

  readonly mostrarCapa = signal(true);
  readonly indiceCapitulo = signal(0);
  readonly paragrafoDestacado = signal<number | null>(null);
  readonly textoSelecionado = signal('');

  readonly mostrarListening = signal(false);
  readonly mostrarIndiceCapitulos = signal(false);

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
      const aoAlterarSelecao = () => {
        if (this.mostrarCapa()) return;
        if (this.selecaoTimer) clearTimeout(this.selecaoTimer);
        this.selecaoTimer = setTimeout(() => {
          const sel = window.getSelection();
          const trecho = sel?.toString().trim() ?? '';
          if (trecho.length < 3) return;
          const anchor = sel?.anchorNode;
          const el = anchor instanceof Element ? anchor : anchor?.parentElement;
          const pEl = el?.closest<HTMLElement>('[data-paragrafo-idx]');
          if (!pEl) return;
          const idx = Number.parseInt(pEl.dataset['paragrafoIdx'] ?? '', 10);
          if (!Number.isFinite(idx)) return;
          this.ultimoToqueParagrafoTs = Date.now();
          this.paragrafoDestacado.set(idx);
          this.textoSelecionado.set(trecho);
          this.mostrarListening.set(false);
          this.mostrarIndiceCapitulos.set(false);
        }, 240);
      };
      document.addEventListener('selectionchange', aoAlterarSelecao);
      this.destroyRef.onDestroy(() => {
        document.removeEventListener('selectionchange', aoAlterarSelecao);
        if (this.selecaoTimer) clearTimeout(this.selecaoTimer);
      });
    }
  }

  ionViewWillLeave(): void {
    void this.audiolivro.parar();
  }

  async ionViewWillEnter(): Promise<void> {
    await Promise.all([
      this.livrosService.carregar(),
      this.textbookService.carregar(),
      this.audiolivro.carregarConfig(),
    ]);

    const item = this.livro();
    if (item && this.continuar() === '1' && !this.abriuPorContinuar) {
      this.abriuPorContinuar = true;
      const capGuardado =
        typeof item.ultimoCapitulo === 'number'
          ? item.ultimoCapitulo
          : Math.max(0, Math.floor((item.paginaAtual - 1) / 10));
      this.indiceCapitulo.set(Math.min(capGuardado, Math.max(0, item.capitulos.length - 1)));
      this.mostrarCapa.set(false);
    }
  }

  alternarVista(): void {
    const proximoMostrarCapa = !this.mostrarCapa();
    this.mostrarCapa.set(proximoMostrarCapa);
    const item = this.livro();
    if (!proximoMostrarCapa && item) {
      void this.livrosService.registarLeitura(
        item.id,
        Math.max(item.paginaAtual, this.indiceCapitulo() * 10 + 1),
        1,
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
      2,
      idx,
    );
  }

  async mudarCapitulo(delta: number): Promise<void> {
    const item = this.livro();
    if (!item) return;
    await this.irParaCapitulo(this.indiceCapitulo() + delta);
  }

  selecionarParagrafo(indice: number, textoParagrafo: string): void {
    const selecaoNativa =
      typeof window !== 'undefined' ? window.getSelection()?.toString().trim() : '';

    const trecho =
      selecaoNativa && selecaoNativa.length >= 3 && selecaoNativa.length <= textoParagrafo.length + 140
        ? selecaoNativa
        : textoParagrafo;

    const agora = Date.now();
    if (
      this.paragrafoDestacado() === indice &&
      this.textoSelecionado() === trecho &&
      !selecaoNativa &&
      agora - this.ultimoToqueParagrafoTs > 450
    ) {
      this.fecharPainelFrase();
      return;
    }

    this.ultimoToqueParagrafoTs = agora;
    this.paragrafoDestacado.set(indice);
    this.textoSelecionado.set(trecho);
    this.respostaIa.set('');
    this.acaoIaAtual.set(null);
    this.mostrarPerguntaIa.set(false);
    this.mostrarListening.set(false);
    this.mostrarIndiceCapitulos.set(false);
  }

  fecharPainelFrase(): void {
    this.paragrafoDestacado.set(null);
    this.textoSelecionado.set('');
    this.respostaIa.set('');
    this.acaoIaAtual.set(null);
    this.mostrarPerguntaIa.set(false);
    this.perguntaIaTexto.set('');
    if (typeof window !== 'undefined') {
      window.getSelection()?.removeAllRanges();
    }
  }

  async guardarFraseNoTextBook(): Promise<void> {
    const item = this.livro();
    const frase = this.textoSelecionado().trim();
    if (!item || !frase) return;

    await this.textbookService.criarDestaqueRapido(item, frase);
    await this.livrosService.registarLeitura(item.id, item.paginaAtual + 1, 1);
    await this.feedback.sucesso('Frase destacada e guardada no TextBook!');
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
      },
      item,
    );
    await this.feedback.sucesso('Explicação da IA guardada no TextBook!');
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

    await this.livrosService.registarLeitura(item.id, item.paginaAtual, 2);
    const prefixoCap = this.idiomaCapitulo() === 'pt' ? `Capítulo ${cap.numero}.` : `Chapter ${cap.numero}.`;
    const titulo = paragrafoInicial === 0 ? `${prefixoCap} ${cap.titulo}` : '';

    try {
      await this.audiolivro.reproduzirCapitulo(titulo, cap.paragrafos, paragrafoInicial);
    } catch {
      await this.feedback.erro('Não foi possível iniciar a leitura em voz alta.');
    }
  }

  async ouvirDoParagrafoSelecionado(): Promise<void> {
    const idx = this.paragrafoDestacado();
    if (idx === null) return;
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
    const inicio = this.paragrafoDestacado() ?? this.audiolivro.paragrafoAtivo() ?? 0;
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
    const item = this.livro();
    if (!item) return;
    await this.router.navigate(['/textbook/nova'], { queryParams: { livroId: item.id } });
  }
}
