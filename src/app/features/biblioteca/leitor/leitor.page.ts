import { Component, computed, effect, inject, input, signal } from '@angular/core';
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
  ESTILOS_NARRACAO,
  EstiloNarracaoId,
  ModeloGeminiTts,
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
  private readonly iaService = inject(IaService);
  private readonly router = inject(Router);
  protected readonly audiolivro = inject(AudiolivroService);

  readonly id = input.required<string>();
  readonly livro = computed(() => this.livrosService.obterPorId(this.id()));

  readonly mostrarCapa = signal(false);
  readonly indiceCapitulo = signal(0);
  readonly paragrafoDestacado = signal<number | null>(null);
  readonly textoSelecionado = signal('');

  readonly mostrarListening = signal(false);
  readonly mostrarAvancadoTts = signal(false);
  readonly mostrarIndiceCapitulos = signal(false);
  readonly chaveApiRascunho = signal('');

  readonly aConsultarIa = signal(false);
  readonly acaoIaAtual = signal<AcaoAssistenteFrase | null>(null);
  readonly respostaIa = signal('');
  readonly motorIaResposta = signal<'ollama' | 'gemini' | 'local' | null>(null);
  readonly mostrarPerguntaIa = signal(false);
  readonly perguntaIaTexto = signal('');

  protected readonly vozesListening = VOZES_LISTENING;
  protected readonly estilosNarracao = ESTILOS_NARRACAO;
  protected readonly velocidadesListening = VELOCIDADES_LISTENING;

  readonly capituloAtual = computed(() => {
    const item = this.livro();
    if (!item || item.capitulos.length === 0) {
      return null;
    }
    return item.capitulos[this.indiceCapitulo()] ?? item.capitulos[0];
  });

  readonly progressoAudio = computed(() => {
    const total = this.audiolivro.totalSegmentos();
    if (total <= 0) return 0;
    return Math.min(1, (this.audiolivro.indiceSegmento() + 1) / total);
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
    this.chaveApiRascunho.set(this.audiolivro.config().geminiApiKey);
  }

  alternarVista(): void {
    this.mostrarCapa.update((v) => !v);
  }

  async irParaCapitulo(indice: number): Promise<void> {
    const item = this.livro();
    if (!item) return;
    await this.audiolivro.parar();
    this.indiceCapitulo.set(Math.max(0, Math.min(indice, item.capitulos.length - 1)));
    this.fecharPainelFrase();
    this.mostrarCapa.set(false);
    this.mostrarIndiceCapitulos.set(false);
    await this.livrosService.registarLeitura(item.id, Math.min(item.totalPaginas, indice * 12 + 1), 2);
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
      selecaoNativa && selecaoNativa.length >= 4 && selecaoNativa.length <= textoParagrafo.length + 120
        ? selecaoNativa
        : textoParagrafo;

    if (this.paragrafoDestacado() === indice && this.textoSelecionado() === trecho && !selecaoNativa) {
      this.fecharPainelFrase();
      return;
    }

    this.paragrafoDestacado.set(indice);
    this.textoSelecionado.set(trecho);
    this.respostaIa.set('');
    this.acaoIaAtual.set(null);
    this.mostrarPerguntaIa.set(false);
    this.mostrarListening.set(false);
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
    try {
      const res = await this.iaService.assistirFrase({
        frase,
        acao,
        pergunta: acao === 'perguntar' ? this.perguntaIaTexto().trim() : undefined,
        tituloLivro: item?.titulo,
      });
      this.respostaIa.set(res.texto);
      this.motorIaResposta.set(res.motor);
    } catch {
      this.respostaIa.set('Não foi possível contactar a IA neste momento.');
      this.motorIaResposta.set('local');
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
    const titulo = paragrafoInicial === 0 ? `Capítulo ${cap.numero}. ${cap.titulo}` : '';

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

  async selecionarVozNarrador(vozId: string): Promise<void> {
    await this.audiolivro.atualizarConfig({ vozNarrador: vozId });
  }

  async selecionarVozPersonagem(vozId: string): Promise<void> {
    await this.audiolivro.atualizarConfig({ vozPersonagem: vozId });
  }

  async selecionarEstilo(estiloId: EstiloNarracaoId): Promise<void> {
    await this.audiolivro.atualizarConfig({ estiloId });
  }

  async atualizarEstiloPersonalizado(texto: string): Promise<void> {
    await this.audiolivro.atualizarConfig({ estiloPersonalizado: texto });
  }

  async alternarModoTeatro(ativo: boolean): Promise<void> {
    await this.audiolivro.atualizarConfig({ modoTeatro: ativo });
  }

  async selecionarModeloGemini(modelo: ModeloGeminiTts): Promise<void> {
    await this.audiolivro.atualizarConfig({ modelo });
  }

  async guardarChaveGemini(): Promise<void> {
    const limpa = this.chaveApiRascunho().trim();
    await this.audiolivro.atualizarConfig({
      geminiApiKey: limpa,
      preferirGemini: true,
    });
    await this.feedback.sucesso(
      limpa ? 'Chave Gemini TTS guardada!' : 'Chave Gemini removida (usará modo dispositivo).',
    );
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
