import { Injectable, computed, inject, signal } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { SpeechSynthesis, VoiceInfo } from '@capgo/capacitor-speech-synthesis';
import { StorageService } from './storage.service';

const CHAVE_CONFIG_TTS = 'livrify-tts-config-v1';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
import { resolverCandidatosServidor } from '../utils/proxy-urls.util';
import { fetchComTimeout } from '../utils/http-compat.util';

const PROXY_FUNNEL_TTS = 'https://bina-server.taila8ef3d.ts.net/livros';
const PROXY_LOCAL_TTS = 'http://localhost:11435';

export type ModeloGeminiTts = 'gemini-3.8-flash-tts' | 'gemini-3.8-flash-lite-tts';
export type EstiloNarracaoId =
  | 'audiolivro'
  | 'dramatico'
  | 'calmo'
  | 'suspense'
  | 'vibrante'
  | 'personalizado';
export type EstadoAudiolivro = 'parado' | 'a_gerar' | 'a_reproduzir' | 'pausado';
export type MotorAudiolivro = 'piper' | 'nativo';

export interface VozGeminiOpcao {
  id: string;
  nome: string;
  timbre: string;
  descricao: string;
}

export interface VozListeningOpcao {
  id: string;
  nome: string;
  regiao: 'Português (PT)' | 'Português (BR)' | 'American' | 'British';
  geminiVoice: string;
  idiomaPreferido: 'pt-PT' | 'pt-BR' | 'en-US' | 'en-GB';
  genero: 'feminino' | 'masculino';
  pitchHint: number;
}

export type SleepTimerOpcao = 0 | 15 | 30 | 45 | -1;

export interface EstiloNarracaoOpcao {
  id: EstiloNarracaoId;
  rotulo: string;
  promptGemini: string;
  rateMult: number;
  pitch: number;
}

export interface ConfigAudiolivro {
  geminiApiKey: string;
  modelo: ModeloGeminiTts;
  vozNarrador: string;
  vozPersonagem: string;
  estiloId: EstiloNarracaoId;
  estiloPersonalizado: string;
  modoTeatro: boolean;
  velocidade: number;
  preferirGemini: boolean;
  usarVozesNaturais: boolean;
  vozNativaId: string;
}

export interface SegmentoLeitura {
  indice: number;
  paragrafoIndex: number;
  texto: string;
}

interface TurnoFala {
  speaker: 'Narrador' | 'Personagem';
  text: string;
}

interface ItemAudioCache {
  blobUrl: string;
  bytes: number;
  temDialogo: boolean;
}

export const VOZES_LISTENING: VozListeningOpcao[] = [
  {
    id: 'Tugao',
    nome: 'Tugão',
    regiao: 'Português (PT)',
    geminiVoice: 'Tugao',
    idiomaPreferido: 'pt-PT',
    genero: 'masculino',
    pitchHint: 1.0,
  },
  {
    id: 'Faber',
    nome: 'Faber',
    regiao: 'Português (BR)',
    geminiVoice: 'Faber',
    idiomaPreferido: 'pt-BR',
    genero: 'masculino',
    pitchHint: 0.98,
  },
  {
    id: 'Heart',
    nome: 'Heart',
    regiao: 'American',
    geminiVoice: 'Sulafat',
    idiomaPreferido: 'en-US',
    genero: 'feminino',
    pitchHint: 1.04,
  },
  {
    id: 'Bella',
    nome: 'Bella',
    regiao: 'American',
    geminiVoice: 'Vindemiatrix',
    idiomaPreferido: 'en-US',
    genero: 'feminino',
    pitchHint: 1.08,
  },
  {
    id: 'Michael',
    nome: 'Michael',
    regiao: 'American',
    geminiVoice: 'Gacrux',
    idiomaPreferido: 'en-US',
    genero: 'masculino',
    pitchHint: 0.92,
  },
  {
    id: 'Emma',
    nome: 'Emma',
    regiao: 'British',
    geminiVoice: 'Kore',
    idiomaPreferido: 'en-GB',
    genero: 'feminino',
    pitchHint: 1.03,
  },
  {
    id: 'George',
    nome: 'George',
    regiao: 'British',
    geminiVoice: 'Algenib',
    idiomaPreferido: 'en-GB',
    genero: 'masculino',
    pitchHint: 0.9,
  },
];

export const VOZES_GEMINI: VozGeminiOpcao[] = [
  { id: 'Sulafat', nome: 'Sulafat', timbre: 'Calorosa', descricao: 'Narradora envolvente' },
  { id: 'Gacrux', nome: 'Gacrux', timbre: 'Madura', descricao: 'Contador clássico' },
  { id: 'Vindemiatrix', nome: 'Vindemiatrix', timbre: 'Suave', descricao: 'Leitura poética' },
  { id: 'Kore', nome: 'Kore', timbre: 'Clara', descricao: 'Dicção nítida' },
  { id: 'Puck', nome: 'Puck', timbre: 'Expressiva', descricao: 'Diálogos vivos' },
  { id: 'Enceladus', nome: 'Enceladus', timbre: 'Íntima', descricao: 'Emoção próxima' },
  { id: 'Algenib', nome: 'Algenib', timbre: 'Grave', descricao: 'Tom profundo' },
  { id: 'Sadachbia', nome: 'Sadachbia', timbre: 'Vibrante', descricao: 'Ritmo dinâmico' },
];

export const ESTILOS_NARRACAO: EstiloNarracaoOpcao[] = [
  {
    id: 'audiolivro',
    rotulo: 'Audiolivro',
    promptGemini: 'warm, expressive audiobook narrator',
    rateMult: 1.0,
    pitch: 1.0,
  },
  {
    id: 'dramatico',
    rotulo: 'Dramático',
    promptGemini: 'dramatic theatrical storytelling',
    rateMult: 0.96,
    pitch: 1.06,
  },
  {
    id: 'calmo',
    rotulo: 'Calmo',
    promptGemini: 'calm, soft, soothing bedtime narration',
    rateMult: 0.9,
    pitch: 0.94,
  },
  {
    id: 'suspense',
    rotulo: 'Suspense',
    promptGemini: 'quiet, tense, mysterious storytelling',
    rateMult: 0.88,
    pitch: 0.88,
  },
  {
    id: 'vibrante',
    rotulo: 'Vibrante',
    promptGemini: 'lively, engaging, energetic narration',
    rateMult: 1.08,
    pitch: 1.06,
  },
  {
    id: 'personalizado',
    rotulo: 'Personalizado',
    promptGemini: '',
    rateMult: 1.0,
    pitch: 1.0,
  },
];

const CONFIG_PADRAO: ConfigAudiolivro = {
  geminiApiKey: '',
  modelo: 'gemini-3.8-flash-tts',
  vozNarrador: 'Heart',
  vozPersonagem: 'Michael',
  estiloId: 'audiolivro',
  estiloPersonalizado: '',
  modoTeatro: false,
  velocidade: 1.0,
  preferirGemini: false,
  usarVozesNaturais: true,
  vozNativaId: '',
};

@Injectable({ providedIn: 'root' })
export class AudiolivroService {
  private readonly storage = inject(StorageService);

  private readonly configSignal = signal<ConfigAudiolivro>({ ...CONFIG_PADRAO });
  readonly config = this.configSignal.asReadonly();

  private readonly estadoSignal = signal<EstadoAudiolivro>('parado');
  readonly estado = this.estadoSignal.asReadonly();

  private readonly motorAtivoSignal = signal<MotorAudiolivro>('nativo');
  readonly motorAtivo = this.motorAtivoSignal.asReadonly();

  private readonly paragrafoAtivoSignal = signal<number | null>(null);
  readonly paragrafoAtivo = this.paragrafoAtivoSignal.asReadonly();

  private readonly indiceSegmentoSignal = signal(0);
  readonly indiceSegmento = this.indiceSegmentoSignal.asReadonly();

  private readonly totalSegmentosSignal = signal(0);
  readonly totalSegmentos = this.totalSegmentosSignal.asReadonly();

  private readonly dialogoAtivoSignal = signal(false);
  readonly dialogoAtivo = this.dialogoAtivoSignal.asReadonly();

  private readonly avisoMotorSignal = signal<string | null>(null);
  readonly avisoMotor = this.avisoMotorSignal.asReadonly();

  private readonly vozesNativasSignal = signal<VoiceInfo[]>([]);
  readonly vozesNativas = this.vozesNativasSignal.asReadonly();

  private readonly proxyGeminiDisponivelSignal = signal(false);
  readonly proxyGeminiDisponivel = this.proxyGeminiDisponivelSignal.asReadonly();

  private readonly piperDisponivelSignal = signal(false);
  readonly piperDisponivel = this.piperDisponivelSignal.asReadonly();

  private readonly tamanhoPiperMbSignal = signal(0);
  readonly tamanhoPiperMb = this.tamanhoPiperMbSignal.asReadonly();

  private readonly cacheAudioInfoSignal = signal({ segmentos: 0, bytes: 0 });
  readonly cacheAudioInfo = this.cacheAudioInfoSignal.asReadonly();

  private readonly sleepTimerOpcaoSignal = signal<SleepTimerOpcao>(0);
  readonly sleepTimerOpcao = this.sleepTimerOpcaoSignal.asReadonly();

  private readonly sleepRestanteSegundosSignal = signal<number | null>(null);
  readonly sleepRestanteSegundos = this.sleepRestanteSegundosSignal.asReadonly();

  readonly geminiConfigurado = computed(() => this.piperDisponivelSignal());

  readonly ativo = computed(() => this.estadoSignal() !== 'parado');

  private segmentos: SegmentoLeitura[] = [];
  private execucaoId = 0;
  private audioAtual: HTMLAudioElement | null = null;
  private cacheAudio = new Map<string, ItemAudioCache>();
  private pedidosEmCurso = new Map<string, Promise<ItemAudioCache>>();
  private configCarregada = false;
  private timerSleepInterval?: ReturnType<typeof setInterval>;
  private cancelarFalaAtiva?: () => void;

  async carregarConfig(): Promise<void> {
    if (!this.configCarregada) {
      const guardada = await this.storage.obter<Partial<ConfigAudiolivro>>(CHAVE_CONFIG_TTS, {});
      this.configSignal.set({ ...CONFIG_PADRAO, ...guardada });
      this.configCarregada = true;
    }

    void this.verificarProxyGemini();
    void this.carregarVozesNativas();
  }

  async atualizarConfig(parcial: Partial<ConfigAudiolivro>): Promise<void> {
    await this.carregarConfig();
    const proxima: ConfigAudiolivro = { ...this.configSignal(), ...parcial };
    this.configSignal.set(proxima);
    await this.storage.guardar(CHAVE_CONFIG_TTS, proxima);

    if (this.audioAtual && typeof parcial.velocidade === 'number') {
      this.audioAtual.playbackRate = parcial.velocidade;
    }
  }

  async reproduzirCapitulo(
    titulo: string,
    paragrafos: string[],
    paragrafoInicial = 0,
  ): Promise<void> {
    await this.carregarConfig();
    this.pararInterno(false);

    const lista = this.construirSegmentos(titulo, paragrafos);
    if (lista.length === 0) {
      return;
    }

    const idxInicial = Math.max(
      0,
      lista.findIndex((s) => s.paragrafoIndex >= paragrafoInicial),
    );

    this.segmentos = lista;
    this.totalSegmentosSignal.set(lista.length);
    this.avisoMotorSignal.set(null);

    const token = ++this.execucaoId;
    await this.tocarApartirDe(idxInicial, token);
  }

  async retomarOuIniciar(
    titulo: string,
    paragrafos: string[],
    paragrafoInicial = 0,
  ): Promise<void> {
    if (this.estadoSignal() === 'pausado') {
      await this.retomar();
      return;
    }
    await this.reproduzirCapitulo(titulo, paragrafos, paragrafoInicial);
  }

  async pausar(): Promise<void> {
    if (this.estadoSignal() !== 'a_reproduzir' && this.estadoSignal() !== 'a_gerar') {
      return;
    }

    this.execucaoId++;

    if (this.audioAtual) {
      this.audioAtual.pause();
      this.estadoSignal.set('pausado');
      return;
    }

    try {
      await SpeechSynthesis.cancel();
    } catch {
      // Ignora erro ao cancelar fala nativa
    }
    this.estadoSignal.set('pausado');
  }

  async retomar(): Promise<void> {
    if (this.estadoSignal() !== 'pausado' || this.segmentos.length === 0) {
      return;
    }

    const token = ++this.execucaoId;
    if (this.audioAtual) {
      this.estadoSignal.set('a_reproduzir');
      this.audioAtual.playbackRate = this.configSignal().velocidade;
      try {
        await this.aguardarFimAudio(this.audioAtual, token, true);
        if (token !== this.execucaoId) return;
        this.libertarAudioAtual();
        await this.tocarApartirDe(this.indiceSegmentoSignal() + 1, token);
      } catch {
        if (token === this.execucaoId) {
          await this.parar();
        }
      }
      return;
    }

    await this.tocarApartirDe(this.indiceSegmentoSignal(), token);
  }

  async saltarSegmento(delta: number): Promise<void> {
    if (this.segmentos.length === 0) {
      return;
    }
    const atual = this.indiceSegmentoSignal();
    const alvo = Math.max(0, Math.min(atual + delta, this.segmentos.length - 1));
    this.pararAudioECancelarNativo();
    const token = ++this.execucaoId;
    await this.tocarApartirDe(alvo, token);
  }

  async ouvirAmostra(vozIdOpcional?: string): Promise<void> {
    await this.carregarConfig();
    if (vozIdOpcional) {
      if (this.configSignal().usarVozesNaturais) {
        await this.atualizarConfig({ vozNarrador: vozIdOpcional });
      } else {
        await this.atualizarConfig({ vozNativaId: vozIdOpcional });
      }
    }
    this.pararInterno(false);

    const cfg = this.configSignal();
    let ehPt = true;
    let nomeAmostra = 'Livrify';

    if (cfg.usarVozesNaturais) {
      const voz = VOZES_LISTENING.find((v) => v.id === cfg.vozNarrador || v.nome === cfg.vozNarrador);
      ehPt = !voz || voz.idiomaPreferido.startsWith('pt');
      nomeAmostra = voz?.nome ?? 'Tugão';
    } else {
      const nativa = this.vozesNativasSignal().find((v) => v.id === cfg.vozNativaId);
      if (nativa) {
        ehPt = nativa.language?.toLowerCase().startsWith('pt') ?? true;
        nomeAmostra = nativa.name || 'Telemóvel';
      }
    }

    const texto = ehPt
      ? `Olá! Sou ${nomeAmostra}. Espero que gostes de ouvir as tuas leituras na Livrify.`
      : `Hi, I am ${nomeAmostra}. Enjoy reading and listening to your favorite stories in Livrify.`;

    this.segmentos = [{ indice: 0, paragrafoIndex: 0, texto }];
    this.totalSegmentosSignal.set(1);
    this.avisoMotorSignal.set(null);

    const token = ++this.execucaoId;
    await this.tocarApartirDe(0, token);
  }

  limparCacheAudio(): void {
    for (const item of this.cacheAudio.values()) {
      URL.revokeObjectURL(item.blobUrl);
    }
    this.cacheAudio.clear();
    this.cacheAudioInfoSignal.set({ segmentos: 0, bytes: 0 });
  }

  detectarIdiomaTexto(texto: string): 'pt' | 'en' {
    return this.detetarIdiomaSimples(texto).startsWith('pt') ? 'pt' : 'en';
  }

  definirSleepTimer(minutos: SleepTimerOpcao): void {
    this.limparTimerSleep();
    this.sleepTimerOpcaoSignal.set(minutos);

    if (minutos <= 0) {
      this.sleepRestanteSegundosSignal.set(null);
      return;
    }

    this.sleepRestanteSegundosSignal.set(minutos * 60);
    this.timerSleepInterval = setInterval(() => {
      if (this.estadoSignal() !== 'a_reproduzir' && this.estadoSignal() !== 'a_gerar') {
        return;
      }
      const restante = (this.sleepRestanteSegundosSignal() ?? 0) - 1;
      if (restante <= 0) {
        this.limparTimerSleep();
        this.sleepTimerOpcaoSignal.set(0);
        this.sleepRestanteSegundosSignal.set(null);
        void this.pausar();
        this.avisoMotorSignal.set('Temporizador concluído — leitura em pausa.');
        return;
      }
      this.sleepRestanteSegundosSignal.set(restante);
    }, 1000);
  }

  private limparTimerSleep(): void {
    if (this.timerSleepInterval) {
      clearInterval(this.timerSleepInterval);
      this.timerSleepInterval = undefined;
    }
  }

  async parar(): Promise<void> {
    this.pararInterno(true);
  }

  private pararInterno(limparSegmentos: boolean): void {
    this.execucaoId++;
    this.pararAudioECancelarNativo();
    this.estadoSignal.set('parado');
    this.paragrafoAtivoSignal.set(null);
    this.dialogoAtivoSignal.set(false);
    this.indiceSegmentoSignal.set(0);

    if (limparSegmentos) {
      this.limparTimerSleep();
      this.sleepTimerOpcaoSignal.set(0);
      this.sleepRestanteSegundosSignal.set(null);
      this.segmentos = [];
      this.totalSegmentosSignal.set(0);
    }
  }

  private pararAudioECancelarNativo(): void {
    this.libertarAudioAtual();
    this.cancelarFalaAtiva?.();
    this.cancelarFalaAtiva = undefined;
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      try {
        window.speechSynthesis.cancel();
      } catch {
        // Ignora erro no browser
      }
    }
    if (Capacitor.isNativePlatform()) {
      void SpeechSynthesis.cancel().catch(() => undefined);
    }
  }

  private libertarAudioAtual(): void {
    if (this.audioAtual) {
      this.audioAtual.pause();
      this.audioAtual.onended = null;
      this.audioAtual.onerror = null;
      this.audioAtual.src = '';
      this.audioAtual = null;
    }
  }

  private async tocarApartirDe(inicio: number, token: number): Promise<void> {
    for (let i = inicio; i < this.segmentos.length; i++) {
      if (token !== this.execucaoId) {
        return;
      }

      const seg = this.segmentos[i];
      this.indiceSegmentoSignal.set(i);
      this.paragrafoAtivoSignal.set(seg.paragrafoIndex >= 0 ? seg.paragrafoIndex : null);

      const usarPiper = this.configSignal().usarVozesNaturais;
      let tocouViaPiper = false;

      if (usarPiper) {
        try {
          let timerSpinner: ReturnType<typeof setTimeout> | null = null;
          if (!this.temAudioPiperEmCache(seg.texto)) {
            // Evita piscar "loading" quando o verso já está em cache ou responde rápido (< 180ms)
            timerSpinner = setTimeout(() => {
              if (token === this.execucaoId && !this.temAudioPiperEmCache(seg.texto)) {
                this.estadoSignal.set('a_gerar');
              }
            }, 180);
          }

          const itemAudio = await this.obterAudioPiper(seg.texto);
          if (timerSpinner) clearTimeout(timerSpinner);
          if (token !== this.execucaoId) return;

          // Pré-carrega os próximos 2 versos em fila silenciosa enquanto este é reproduzido
          this.precarregarProximos(i, 2);

          this.motorAtivoSignal.set('piper');
          this.dialogoAtivoSignal.set(false);
          this.estadoSignal.set('a_reproduzir');
          await this.reproduzirBlobUrl(itemAudio.blobUrl, token);
          tocouViaPiper = true;
        } catch {
          if (token !== this.execucaoId) return;
        }
      }

      if (!tocouViaPiper) {
        if (token !== this.execucaoId) return;
        this.motorAtivoSignal.set('nativo');
        this.dialogoAtivoSignal.set(false);
        this.estadoSignal.set('a_reproduzir');
        try {
          await this.reproduzirNativo(seg.texto, token);
        } catch (erroNativo) {
          if (token !== this.execucaoId) return;
          const detalhe = erroNativo instanceof Error ? erroNativo.message : 'TTS indisponível';
          this.avisoMotorSignal.set(`Não foi possível ler em voz alta (${detalhe}).`);
          this.pararInterno(true);
          return;
        }
      }
    }

    if (token === this.execucaoId) {
      this.pararInterno(true);
    }
  }

  private reproduzirBlobUrl(blobUrl: string, token: number): Promise<void> {
    this.libertarAudioAtual();
    const audio = new Audio(blobUrl);
    audio.playbackRate = this.configSignal().velocidade;
    this.audioAtual = audio;
    return this.aguardarFimAudio(audio, token, false);
  }

  private aguardarFimAudio(
    audio: HTMLAudioElement,
    token: number,
    retomando: boolean,
  ): Promise<void> {
    return new Promise((resolve, reject) => {
      audio.onended = () => resolve();
      audio.onerror = () => reject(new Error('Falha ao reproduzir áudio WAV.'));

      const promessa = audio.play();
      if (promessa) {
        promessa.catch((erro) => {
          if (token !== this.execucaoId || retomando) {
            resolve();
            return;
          }
          reject(erro instanceof Error ? erro : new Error('Áudio bloqueado pelo navegador.'));
        });
      }
    });
  }

  private async reproduzirNativo(texto: string, token: number): Promise<void> {
    const cfg = this.configSignal();
    const estilo = this.obterEstiloAtual();
    const vozListening = VOZES_LISTENING.find(
      (v) => v.id === cfg.vozNarrador || v.nome === cfg.vozNarrador || v.geminiVoice === cfg.vozNarrador,
    );
    const idiomaTexto = this.detetarIdiomaSimples(texto);
    const idioma =
      idiomaTexto === 'en-US' && vozListening ? vozListening.idiomaPreferido : idiomaTexto;
    const rate = Number(Math.max(0.6, Math.min(2.0, cfg.velocidade * estilo.rateMult)).toFixed(2));
    const pitch = Number(
      Math.max(0.7, Math.min(1.4, estilo.pitch * (vozListening?.pitchHint ?? 1.0))).toFixed(2),
    );

    if (!Capacitor.isNativePlatform()) {
      await this.reproduzirWebSpeech(texto, idioma, rate, pitch, token);
      return;
    }

    const vozEscolhida =
      cfg.vozNativaId || this.escolherMelhorVozNativa(idioma, vozListening?.genero) || undefined;

    await this.falarComCapacitorAguardandoFim({
      text: texto,
      language: idioma,
      voiceId: vozEscolhida,
      rate,
      pitch,
      token,
    });
  }

  private async falarComCapacitorAguardandoFim(opcoes: {
    text: string;
    language: string;
    voiceId?: string;
    rate: number;
    pitch: number;
    token: number;
  }): Promise<void> {
    const executarUmaTentativa = (voiceId?: string, language = opcoes.language) =>
      new Promise<void>((resolve, reject) => {
        let concluido = false;
        let utteranceAlvo = '';
        let hEnd: { remove: () => Promise<void> } | undefined;
        let hErr: { remove: () => Promise<void> } | undefined;
        let timerSeguranca: ReturnType<typeof setTimeout> | undefined;

        const limpar = () => {
          if (timerSeguranca) {
            clearTimeout(timerSeguranca);
            timerSeguranca = undefined;
          }
          void hEnd?.remove().catch(() => undefined);
          void hErr?.remove().catch(() => undefined);
          if (this.cancelarFalaAtiva === cancelar) {
            this.cancelarFalaAtiva = undefined;
          }
        };

        const finalizar = (erro?: Error) => {
          if (concluido) return;
          concluido = true;
          limpar();
          if (erro && opcoes.token === this.execucaoId) {
            reject(erro);
          } else {
            resolve();
          }
        };

        const cancelar = () => finalizar();
        this.cancelarFalaAtiva = cancelar;

        const maxEsperaMs = Math.max(20000, Math.round((opcoes.text.length * 130) / opcoes.rate));
        timerSeguranca = setTimeout(() => finalizar(), maxEsperaMs);

        void (async () => {
          try {
            hEnd = await SpeechSynthesis.addListener('end', (ev) => {
              if (!utteranceAlvo || ev.utteranceId === utteranceAlvo) {
                finalizar();
              }
            });
            hErr = await SpeechSynthesis.addListener('error', (ev) => {
              if (!utteranceAlvo || ev.utteranceId === utteranceAlvo) {
                finalizar(new Error(ev.error || 'Erro no motor de voz'));
              }
            });

            if (opcoes.token !== this.execucaoId) {
              finalizar();
              return;
            }

            const res = await SpeechSynthesis.speak({
              text: opcoes.text,
              language,
              ...(voiceId ? { voiceId } : {}),
              rate: opcoes.rate,
              pitch: opcoes.pitch,
              volume: 1.0,
              queueStrategy: 'Flush',
            });
            utteranceAlvo = res?.utteranceId || '';
          } catch (erro) {
            finalizar(erro instanceof Error ? erro : new Error('Falha ao iniciar TTS nativo'));
          }
        })();
      });

    try {
      await executarUmaTentativa(opcoes.voiceId, opcoes.language);
    } catch {
      if (opcoes.token !== this.execucaoId) return;
      // Fallback sem voiceId (usa voz padrão do sistema) e tenta pt-BR caso pt-PT falhe
      try {
        await executarUmaTentativa(undefined, opcoes.language);
      } catch {
        if (opcoes.token !== this.execucaoId) return;
        const idiomaAlternativo = opcoes.language.startsWith('pt') ? 'pt-BR' : 'en-US';
        await executarUmaTentativa(undefined, idiomaAlternativo);
      }
    }
  }

  private async reproduzirWebSpeech(
    texto: string,
    idioma: string,
    rate: number,
    pitch: number,
    token: number,
  ): Promise<void> {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      throw new Error('Síntese de voz não suportada neste navegador.');
    }

    const synth = window.speechSynthesis;
    const partes = this.dividirTextoLongo(texto, 210);
    const vozes = await this.obterVozesWeb(synth);
    const cfg = this.configSignal();
    const prefixo = idioma.split('-')[0].toLowerCase();
    const vozCompat =
      (cfg.vozNativaId
        ? vozes.find((v) => v.voiceURI === cfg.vozNativaId || v.name === cfg.vozNativaId)
        : undefined) ??
      vozes.find((v) => v.lang.toLowerCase() === idioma.toLowerCase()) ??
      vozes.find((v) => v.lang.toLowerCase().startsWith(prefixo)) ??
      null;

    for (const parte of partes) {
      if (token !== this.execucaoId) return;
      await new Promise<void>((resolve, reject) => {
        let terminado = false;
        const ut = new SpeechSynthesisUtterance(parte);
        ut.lang = vozCompat?.lang || idioma;
        if (vozCompat) {
          ut.voice = vozCompat;
        }
        ut.rate = rate;
        ut.pitch = pitch;

        const cancelar = () => {
          if (terminado) return;
          terminado = true;
          resolve();
        };
        this.cancelarFalaAtiva = cancelar;

        ut.onend = () => {
          if (terminado) return;
          terminado = true;
          if (this.cancelarFalaAtiva === cancelar) {
            this.cancelarFalaAtiva = undefined;
          }
          resolve();
        };
        ut.onerror = (ev) => {
          if (terminado) return;
          terminado = true;
          if (this.cancelarFalaAtiva === cancelar) {
            this.cancelarFalaAtiva = undefined;
          }
          if (ev.error === 'canceled' || ev.error === 'interrupted' || token !== this.execucaoId) {
            resolve();
          } else {
            reject(new Error(`Web Speech: ${ev.error}`));
          }
        };

        synth.cancel();
        synth.speak(ut);
      });
    }
  }

  private obterVozesWeb(synth: SpeechSynthesis): Promise<SpeechSynthesisVoice[]> {
    const atuais = synth.getVoices();
    if (atuais.length > 0) {
      return Promise.resolve(atuais);
    }
    return new Promise((resolve) => {
      let resolvido = false;
      const timer = setTimeout(() => {
        if (resolvido) return;
        resolvido = true;
        resolve(synth.getVoices());
      }, 600);
      synth.onvoiceschanged = () => {
        if (resolvido) return;
        resolvido = true;
        clearTimeout(timer);
        resolve(synth.getVoices());
      };
    });
  }

  private obterAudioGemini(texto: string): Promise<ItemAudioCache> {
    const cfg = this.configSignal();
    const estiloPrompt = this.obterPromptEstilo();
    const chave = `${cfg.modelo}|${cfg.vozNarrador}|${cfg.vozPersonagem}|${estiloPrompt}|${cfg.modoTeatro}|${texto}`;

    const emCache = this.cacheAudio.get(chave);
    if (emCache) {
      return Promise.resolve(emCache);
    }

    const emCurso = this.pedidosEmCurso.get(chave);
    if (emCurso) {
      return emCurso;
    }

    const pedido = this.gerarAudioGemini(texto, estiloPrompt)
      .then((item) => {
        this.guardarNaCache(chave, item);
        return item;
      })
      .finally(() => {
        this.pedidosEmCurso.delete(chave);
      });

    this.pedidosEmCurso.set(chave, pedido);
    return pedido;
  }

  private async gerarAudioGemini(texto: string, estiloPrompt: string): Promise<ItemAudioCache> {
    const cfg = this.configSignal();
    const turnos = cfg.modoTeatro && cfg.vozNarrador !== cfg.vozPersonagem
      ? this.dividirEmFalas(texto)
      : [{ speaker: 'Narrador' as const, text: texto }];

    const temDialogo =
      turnos.some((t) => t.speaker === 'Personagem') && turnos.some((t) => t.speaker === 'Narrador');

    const payload = temDialogo
      ? {
          model: cfg.modelo,
          input: [
            {
              type: 'user_input',
              content: turnos.map((t) => ({
                type: 'text',
                text: t.text,
                annotations: [
                  {
                    type: 'speech_metadata',
                    speaker: t.speaker,
                    ...(t.speaker === 'Personagem'
                      ? { style: estiloPrompt ? `${estiloPrompt}, character dialogue` : 'expressive character dialogue' }
                      : estiloPrompt
                        ? { style: estiloPrompt }
                        : {}),
                  },
                ],
              })),
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: {
              speakers: [
                { speaker: 'Narrador', voice: cfg.vozNarrador },
                { speaker: 'Personagem', voice: cfg.vozPersonagem },
              ],
            },
          },
        }
      : {
          model: cfg.modelo,
          input: [
            {
              type: 'user_input',
              content: [
                {
                  type: 'text',
                  text: texto,
                  ...(estiloPrompt
                    ? {
                        annotations: [
                          {
                            type: 'speech_metadata',
                            style: estiloPrompt,
                          },
                        ],
                      }
                    : {}),
                },
              ],
            },
          ],
          response_format: { type: 'audio' },
          generation_config: {
            speech_config: [{ voice: cfg.vozNarrador }],
          },
        };

    const { audioBase64, mimeType } = await this.executarChamadaTts(payload);
    const { blobUrl, bytes } = this.base64ParaBlobUrl(audioBase64, mimeType);
    return { blobUrl, bytes, temDialogo };
  }

  private async executarChamadaTts(payload: unknown): Promise<{
    audioBase64: string;
    mimeType: string;
  }> {
    const apiKey = this.configSignal().geminiApiKey.trim();

    if (apiKey) {
      if (Capacitor.isNativePlatform()) {
        const res = await CapacitorHttp.post({
          url: GEMINI_INTERACTIONS_URL,
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          data: payload,
          connectTimeout: 25000,
          readTimeout: 45000,
        });
        if (res.status < 200 || res.status >= 300) {
          const msg = res.data?.error?.message || `Erro ${res.status}`;
          throw new Error(msg);
        }
        const extraido = this.extrairAudioDaResposta(res.data);
        if (!extraido) throw new Error('Resposta sem áudio.');
        return extraido;
      }

      try {
        const res = await fetchComTimeout(
          GEMINI_INTERACTIONS_URL,
          {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': apiKey,
            },
            body: JSON.stringify(payload),
          },
          40000,
        );
        const dados = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(dados?.error?.message || `Erro ${res.status}`);
        }
        const extraido = this.extrairAudioDaResposta(dados);
        if (!extraido) throw new Error('Resposta sem áudio.');
        return extraido;
      } catch (erroDireto) {
        // Se falhar por rede/CORS no browser, tenta via proxy local/Tailscale
        if (!this.proxyGeminiDisponivelSignal()) {
          throw erroDireto;
        }
      }
    }

    const candidatos = this.obterCandidatosProxy();

    let ultimoErro: Error | null = null;
    for (const base of candidatos) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (apiKey) {
          headers['x-goog-api-key'] = apiKey;
        }
        const res = await fetchComTimeout(
          `${base}/tts`,
          {
            method: 'POST',
            headers,
            body: JSON.stringify(payload),
          },
          40000,
        );
        const dados = await res.json().catch(() => ({}));
        if (!res.ok) {
          throw new Error(dados?.erro || `Proxy TTS ${res.status}`);
        }
        if (typeof dados?.audioBase64 === 'string' && dados.audioBase64) {
          return {
            audioBase64: dados.audioBase64,
            mimeType: dados.mimeType || 'audio/wav',
          };
        }
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro : new Error('Proxy indisponível');
      }
    }

    throw ultimoErro ?? new Error('Nenhuma chave Gemini configurada');
  }

  private extrairAudioDaResposta(dados: Record<string, unknown>): {
    audioBase64: string;
    mimeType: string;
  } | null {
    const blocos: Array<{ type?: string; data?: string; mime_type?: string }> = [];
    const steps = dados?.['steps'];
    if (Array.isArray(steps)) {
      for (const passo of steps as Array<{ content?: unknown }>) {
        if (Array.isArray(passo?.content)) {
          blocos.push(...(passo.content as typeof blocos));
        }
      }
    }
    const outputs = dados?.['outputs'];
    if (Array.isArray(outputs)) {
      blocos.push(...(outputs as typeof blocos));
    }
    const ultimo = blocos.filter((b) => b?.type === 'audio' && typeof b?.data === 'string' && b.data).at(-1);
    if (!ultimo?.data) {
      return null;
    }
    return {
      audioBase64: ultimo.data,
      mimeType: ultimo.mime_type || 'audio/wav',
    };
  }

  private base64ParaBlobUrl(base64: string, mimeType: string): { blobUrl: string; bytes: number } {
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) {
      bytes[i] = binario.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
    return { blobUrl: URL.createObjectURL(blob), bytes: bytes.byteLength };
  }

  private guardarNaCache(chave: string, item: ItemAudioCache): void {
    if (this.cacheAudio.size >= 48) {
      const primeiraChave = this.cacheAudio.keys().next().value;
      if (primeiraChave) {
        const antigo = this.cacheAudio.get(primeiraChave);
        if (antigo) {
          URL.revokeObjectURL(antigo.blobUrl);
        }
        this.cacheAudio.delete(primeiraChave);
      }
    }
    this.cacheAudio.set(chave, item);
    let totalBytes = 0;
    for (const val of this.cacheAudio.values()) {
      totalBytes += val.bytes;
    }
    this.cacheAudioInfoSignal.set({ segmentos: this.cacheAudio.size, bytes: totalBytes });
  }

  private dividirEmFalas(texto: string): TurnoFala[] {
    const limpo = texto.trim();
    if (!limpo) return [];

    // Caso clássico de diálogo em português iniciado por travessão (— ...)
    if (/^[—–-]\s+/.test(limpo)) {
      const partesTravessao = limpo.split(/(?=\s[—–]\s+)/g);
      if (partesTravessao.length >= 2) {
        return partesTravessao.map((parte, idx) => ({
          speaker: idx === 0 ? 'Personagem' : 'Narrador',
          text: parte.replace(/^[—–-]\s*/, '').trim(),
        }));
      }
      return [{ speaker: 'Personagem', text: limpo.replace(/^[—–-]\s*/, '').trim() }];
    }

    // Aspas curvas, retas ou angulares ("...", “...”, «...»)
    const regexAspas = /(«[^»]{2,}»|“[^”]{2,}”|"[^"]{2,}")/g;
    const turnos: TurnoFala[] = [];
    let ultimoIndice = 0;

    for (const match of limpo.matchAll(regexAspas)) {
      const pos = match.index ?? 0;
      if (pos > ultimoIndice) {
        const narracao = limpo.slice(ultimoIndice, pos).trim();
        if (narracao) {
          turnos.push({ speaker: 'Narrador', text: narracao });
        }
      }
      const fala = match[0].replace(/^[«“"]|[»”"]$/g, '').trim();
      if (fala) {
        turnos.push({ speaker: 'Personagem', text: fala });
      }
      ultimoIndice = pos + match[0].length;
    }

    if (ultimoIndice < limpo.length) {
      const resto = limpo.slice(ultimoIndice).trim();
      if (resto) {
        turnos.push({ speaker: 'Narrador', text: resto });
      }
    }

    return turnos.length > 0 ? turnos : [{ speaker: 'Narrador', text: limpo }];
  }

  private construirSegmentos(titulo: string, paragrafos: string[]): SegmentoLeitura[] {
    const resultado: SegmentoLeitura[] = [];
    let indice = 0;

    if (titulo.trim()) {
      resultado.push({ indice: indice++, paragrafoIndex: -1, texto: titulo.trim() });
    }

    paragrafos.forEach((p, pIdx) => {
      const partes = this.dividirTextoLongo(p.trim(), 420);
      for (const parte of partes) {
        resultado.push({ indice: indice++, paragrafoIndex: pIdx, texto: parte });
      }
    });

    return resultado;
  }

  private dividirTextoLongo(texto: string, limite: number): string[] {
    if (!texto) return [];
    if (texto.length <= limite) return [texto];

    const frases = texto.match(/[^.!?]+[.!?]+(?:\s+|$)|[^.!?]+$/g) ?? [texto];
    const blocos: string[] = [];
    let atual = '';

    for (const frase of frases) {
      const f = frase.trim();
      if (!f) continue;
      if (atual && atual.length + f.length + 1 > limite) {
        blocos.push(atual);
        atual = f;
      } else {
        atual = atual ? `${atual} ${f}` : f;
      }
    }

    if (atual) {
      blocos.push(atual);
    }
    return blocos;
  }

  private obterEstiloAtual(): EstiloNarracaoOpcao {
    const id = this.configSignal().estiloId;
    return ESTILOS_NARRACAO.find((e) => e.id === id) ?? ESTILOS_NARRACAO[0];
  }

  private obterPromptEstilo(): string {
    const cfg = this.configSignal();
    if (cfg.estiloId === 'personalizado') {
      return cfg.estiloPersonalizado.trim() || 'warm, expressive audiobook narrator';
    }
    return this.obterEstiloAtual().promptGemini;
  }

  private detetarIdiomaSimples(texto: string): string {
    const amostra = ` ${texto.toLowerCase()} `;
    const acentosPt = (texto.match(/[áàâãéêíóôõúç]/gi) ?? []).length;
    const palavrasPt = [
      ' que ',
      ' não ',
      ' uma ',
      ' para ',
      ' com ',
      ' dos ',
      ' das ',
      ' está ',
      ' coração ',
      ' são ',
      ' como ',
      ' mais ',
      ' por ',
      ' em ',
      ' do ',
      ' da ',
      ' os ',
      ' as ',
      ' ao ',
      ' no ',
      ' na ',
      ' se ',
    ];
    const palavrasEn = [' the ', ' and ', ' that ', ' with ', ' was ', ' you ', ' this ', ' from ', ' his ', ' her '];
    const scorePt = palavrasPt.filter((p) => amostra.includes(p)).length + acentosPt * 2;
    const scoreEn = palavrasEn.filter((p) => amostra.includes(p)).length;
    if (acentosPt >= 1 && scoreEn === 0) {
      return 'pt-PT';
    }
    return scoreEn > scorePt ? 'en-US' : 'pt-PT';
  }

  private escolherMelhorVozNativa(
    idioma: string,
    generoPreferido?: 'feminino' | 'masculino',
  ): string | null {
    const vozes = this.vozesNativasSignal();
    if (vozes.length === 0) return null;

    const prefixo = idioma.split('-')[0].toLowerCase();
    const doIdioma = vozes.filter((v) => v.language?.toLowerCase().startsWith(prefixo));
    const exatas = doIdioma.filter((v) => v.language?.toLowerCase() === idioma.toLowerCase());
    const candidatas = exatas.length > 0 ? exatas : doIdioma;
    if (candidatas.length === 0) return null;

    if (generoPreferido === 'masculino') {
      const masc = candidatas.find((v) => /male|iom|iol|tpd|gba|george|michael|david/i.test(v.name));
      if (masc) return masc.id;
    } else if (generoPreferido === 'feminino') {
      const fem = candidatas.find((v) => /female|sfg|iob|tpf|emma|bella|zira|samantha/i.test(v.name));
      if (fem) return fem.id;
    }
    return candidatas[0]?.id ?? null;
  }

  private construirChavePiper(texto: string): {
    chave: string;
    vozId: string;
    idioma: string;
    velocidade: number;
  } {
    const cfg = this.configSignal();
    const vozListening = VOZES_LISTENING.find(
      (v) => v.id === cfg.vozNarrador || v.nome === cfg.vozNarrador,
    );
    const vozId = vozListening?.nome ?? cfg.vozNarrador ?? 'Heart';
    const idioma = this.detetarIdiomaSimples(texto);
    return {
      chave: `piper|${vozId}|${idioma}|${cfg.velocidade}|${texto}`,
      vozId,
      idioma,
      velocidade: cfg.velocidade,
    };
  }

  private temAudioPiperEmCache(texto: string): boolean {
    return this.cacheAudio.has(this.construirChavePiper(texto).chave);
  }

  private precarregarProximos(indiceAtual: number, quantidade: number): void {
    for (let offset = 1; offset <= quantidade; offset++) {
      const seg = this.segmentos[indiceAtual + offset];
      if (!seg) break;
      if (!this.temAudioPiperEmCache(seg.texto)) {
        void this.obterAudioPiper(seg.texto).catch(() => undefined);
      }
    }
  }

  private obterAudioPiper(texto: string): Promise<ItemAudioCache> {
    const { chave, vozId, idioma, velocidade } = this.construirChavePiper(texto);

    const emCache = this.cacheAudio.get(chave);
    if (emCache) {
      return Promise.resolve(emCache);
    }

    const emCurso = this.pedidosEmCurso.get(chave);
    if (emCurso) {
      return emCurso;
    }

    const pedido = this.gerarAudioPiper(texto, vozId, idioma, velocidade)
      .then((item) => {
        this.guardarNaCache(chave, item);
        return item;
      })
      .finally(() => {
        this.pedidosEmCurso.delete(chave);
      });

    this.pedidosEmCurso.set(chave, pedido);
    return pedido;
  }

  private obterCandidatosProxy(): string[] {
    return resolverCandidatosServidor(PROXY_FUNNEL_TTS, PROXY_LOCAL_TTS);
  }

  private async gerarAudioPiper(
    texto: string,
    vozId: string,
    idioma: string,
    velocidade: number,
  ): Promise<ItemAudioCache> {
    const candidatos = this.obterCandidatosProxy();

    let ultimoErro: Error | null = null;
    for (const base of candidatos) {
      try {
        const res = await fetchComTimeout(
          `${base}/tts-piper`,
          {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ texto, vozId, idioma, velocidade }),
          },
          25000,
        );
        const dados = (await res.json().catch(() => ({}))) as {
          audioBase64?: string;
          mimeType?: string;
          erro?: string;
        };
        if (!res.ok) {
          throw new Error(dados?.erro || `Piper HTTP ${res.status}`);
        }
        if (dados.audioBase64) {
          this.piperDisponivelSignal.set(true);
          const { blobUrl, bytes } = this.base64ParaBlobUrl(dados.audioBase64, dados.mimeType || 'audio/wav');
          return {
            blobUrl,
            bytes,
            temDialogo: false,
          };
        }
      } catch (erro) {
        ultimoErro = erro instanceof Error ? erro : new Error('Piper indisponível');
      }
    }

    throw ultimoErro ?? new Error('Servidor Piper indisponível');
  }

  private async verificarProxyGemini(): Promise<void> {
    const candidatos = this.obterCandidatosProxy();

    for (const base of candidatos) {
      try {
        const res = await fetchComTimeout(`${base}/tts-piper/estado`, {}, 2500);
        if (!res.ok) continue;
        const dados = (await res.json()) as { disponivel?: boolean; tamanhoMb?: number };
        this.piperDisponivelSignal.set(Boolean(dados.disponivel));
        this.tamanhoPiperMbSignal.set(Number(dados.tamanhoMb || 0));
        return;
      } catch {
        // Tenta o próximo endpoint
      }
    }
    this.piperDisponivelSignal.set(false);
  }

  private async carregarVozesNativas(): Promise<void> {
    try {
      const { voices } = await SpeechSynthesis.getVoices();
      const filtradas = (voices ?? []).filter((v) => {
        const lang = v.language?.toLowerCase() ?? '';
        return lang.startsWith('pt') || lang.startsWith('en');
      });
      if (filtradas.length > 0) {
        this.vozesNativasSignal.set(filtradas.slice(0, 20));
        return;
      }
    } catch {
      // Fallback Web Speech API abaixo
    }

    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const webVozes = await this.obterVozesWeb(window.speechSynthesis);
      const mapeadas = webVozes
        .filter((v) => {
          const l = v.lang.toLowerCase();
          return l.startsWith('pt') || l.startsWith('en');
        })
        .slice(0, 20)
        .map((v, i) => ({
          id: v.voiceURI || v.name,
          name: v.name,
          language: v.lang,
          localService: v.localService,
          default: v.default,
          voiceURI: v.voiceURI || String(i),
        }));
      this.vozesNativasSignal.set(mapeadas);
    } else {
      this.vozesNativasSignal.set([]);
    }
  }
}
