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
  bookmarkOutline,
  checkmarkOutline,
  closeOutline,
  headsetOutline,
  keyOutline,
  listOutline,
  optionsOutline,
  pauseOutline,
  playBackOutline,
  playForwardOutline,
  playOutline,
  playSkipBackOutline,
  playSkipForwardOutline,
  sparklesOutline,
  stopOutline,
  volumeHighOutline,
} from 'ionicons/icons';
import {
  AudiolivroService,
  ESTILOS_NARRACAO,
  EstiloNarracaoId,
  ModeloGeminiTts,
  VOZES_GEMINI,
} from '../../../core/services/audiolivro.service';
import { FeedbackService } from '../../../core/services/feedback.service';
import { LivrosService } from '../../../core/services/livros.service';
import { TextbookService } from '../../../core/services/textbook.service';

const VELOCIDADES = [0.85, 1.0, 1.15, 1.3];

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
  private readonly router = inject(Router);
  protected readonly audiolivro = inject(AudiolivroService);

  readonly id = input.required<string>();
  readonly livro = computed(() => this.livrosService.obterPorId(this.id()));

  readonly mostrarCapa = signal(true);
  readonly indiceCapitulo = signal(0);
  readonly paragrafoDestacado = signal<number | null>(null);
  readonly mostrarEstudio = signal(false);
  readonly chaveApiRascunho = signal('');

  protected readonly vozesGemini = VOZES_GEMINI;
  protected readonly estilosNarracao = ESTILOS_NARRACAO;

  readonly capituloAtual = computed(() => {
    const item = this.livro();
    if (!item || item.capitulos.length === 0) {
      return null;
    }
    return item.capitulos[this.indiceCapitulo()] ?? item.capitulos[0];
  });

  readonly rotuloEstadoAudio = computed(() => {
    const est = this.audiolivro.estado();
    const cfg = this.audiolivro.config();
    if (est === 'a_gerar') return 'A sintetizar voz expressiva...';
    if (est === 'pausado') return 'Audiolivro em pausa';
    if (this.audiolivro.motorAtivo() === 'gemini') {
      return this.audiolivro.dialogoAtivo()
        ? `Gemini · ${cfg.vozNarrador} + ${cfg.vozPersonagem}`
        : `Gemini · ${cfg.vozNarrador}`;
    }
    return 'Voz do dispositivo';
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

  async mudarCapitulo(delta: number): Promise<void> {
    const item = this.livro();
    if (!item) {
      return;
    }
    await this.audiolivro.parar();
    const proximo = Math.max(0, Math.min(this.indiceCapitulo() + delta, item.capitulos.length - 1));
    this.indiceCapitulo.set(proximo);
    this.paragrafoDestacado.set(null);

    const novaPagina = Math.min(item.totalPaginas, item.paginaAtual + (delta > 0 ? 12 : -12));
    await this.livrosService.registarLeitura(item.id, novaPagina, 2);
  }

  async destacarParagrafo(indice: number, texto: string): Promise<void> {
    const item = this.livro();
    if (!item) {
      return;
    }
    this.paragrafoDestacado.set(indice);
    await this.textbookService.criarDestaqueRapido(item, texto);
    await this.livrosService.registarLeitura(item.id, item.paginaAtual + 1, 1);
    await this.feedback.sucesso('Frase destacada e guardada no TextBook!');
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

  async alternarVelocidade(): Promise<void> {
    const atual = this.audiolivro.config().velocidade;
    const pos = VELOCIDADES.indexOf(atual);
    const proxima = VELOCIDADES[(pos + 1) % VELOCIDADES.length];
    await this.audiolivro.atualizarConfig({ velocidade: proxima });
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

  async ouvirAmostra(): Promise<void> {
    try {
      await this.audiolivro.ouvirAmostra();
    } catch {
      await this.feedback.erro('Não foi possível reproduzir a amostra de voz.');
    }
  }

  async criarNotaManual(): Promise<void> {
    const item = this.livro();
    if (!item) {
      return;
    }
    await this.router.navigate(['/textbook/nova'], { queryParams: { livroId: item.id } });
  }
}
