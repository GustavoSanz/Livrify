import { Injectable, computed, inject, signal } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { SpeechSynthesis, VoiceInfo } from '@capgo/capacitor-speech-synthesis';
import { StorageService } from './storage.service';

const CHAVE_CONFIG_TTS = 'livrify-tts-config-v1';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';
const PROXY_FUNNEL_TTS = 'https://gustavosanz.taila8ef3d.ts.net/livros';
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
export type MotorAudiolivro = 'gemini' | 'nativo';

export interface VozGeminiOpcao {
  id: string;
  nome: string;
  timbre: string;
  descricao: string;
}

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
  temDialogo: boolean;
}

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
  vozNarrador: 'Sulafat',
  vozPersonagem: 'Puck',
  estiloId: 'audiolivro',
  estiloPersonalizado: '',
  modoTeatro: true,
  velocidade: 1.0,
  preferirGemini: true,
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

  readonly geminiConfigurado = computed(
    () => Boolean(this.configSignal().geminiApiKey.trim()) || this.proxyGeminiDisponivelSignal(),
  );

  readonly ativo = computed(() => this.estadoSignal() !== 'parado');

  private segmentos: SegmentoLeitura[] = [];
  private execucaoId = 0;
  private audioAtual: HTMLAudioElement | null = null;
  private cacheAudio = new Map<string, ItemAudioCache>();
  private pedidosEmCurso = new Map<string, Promise<ItemAudioCache>>();
  private configCarregada = false;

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

  async ouvirAmostra(): Promise<void> {
    await this.carregarConfig();
    this.pararInterno(false);

    const cfg = this.configSignal();
    const texto = cfg.modoTeatro
      ? 'Abriu o livro antigo junto à janela. "Esta história vai ganhar voz própria!", murmurou com um sorriso.'
      : 'Abriu o livro antigo junto à janela, deixando que cada palavra ganhasse vida e ritmo próprio.';

    this.segmentos = [{ indice: 0, paragrafoIndex: 0, texto }];
    this.totalSegmentosSignal.set(1);
    this.avisoMotorSignal.set(null);

    const token = ++this.execucaoId;
    await this.tocarApartirDe(0, token);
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
      this.segmentos = [];
      this.totalSegmentosSignal.set(0);
    }
  }

  private pararAudioECancelarNativo(): void {
    this.libertarAudioAtual();
    void SpeechSynthesis.cancel().catch(() => undefined);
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

      const usarGemini = this.configSignal().preferirGemini && this.geminiConfigurado();
      let tocouViaGemini = false;

      if (usarGemini) {
        try {
          this.estadoSignal.set('a_gerar');
          const itemAudio = await this.obterAudioGemini(seg.texto);
          if (token !== this.execucaoId) return;

          // Pré-carrega o segmento seguinte enquanto o atual é reproduzido
          const proximo = this.segmentos[i + 1];
          if (proximo) {
            void this.obterAudioGemini(proximo.texto).catch(() => undefined);
          }

          this.motorAtivoSignal.set('gemini');
          this.dialogoAtivoSignal.set(itemAudio.temDialogo);
          this.estadoSignal.set('a_reproduzir');
          await this.reproduzirBlobUrl(itemAudio.blobUrl, token);
          tocouViaGemini = true;
        } catch (erro) {
          if (token !== this.execucaoId) return;
          const msg = erro instanceof Error ? erro.message : 'Gemini TTS indisponível';
          this.avisoMotorSignal.set(`Voz Gemini indisponível (${msg}). A usar voz do dispositivo.`);
        }
      }

      if (!tocouViaGemini) {
        if (token !== this.execucaoId) return;
        this.motorAtivoSignal.set('nativo');
        this.dialogoAtivoSignal.set(false);
        this.estadoSignal.set('a_reproduzir');
        await this.reproduzirNativo(seg.texto);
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

  private async reproduzirNativo(texto: string): Promise<void> {
    const cfg = this.configSignal();
    const estilo = this.obterEstiloAtual();
    const idioma = this.detetarIdiomaSimples(texto);

    const vozEscolhida =
      cfg.vozNativaId || this.escolherMelhorVozNativa(idioma) || undefined;

    await SpeechSynthesis.speak({
      text: texto,
      language: idioma,
      voiceId: vozEscolhida,
      rate: Number(Math.max(0.6, Math.min(2.0, cfg.velocidade * estilo.rateMult)).toFixed(2)),
      pitch: estilo.pitch,
      volume: 1.0,
      queueStrategy: 'Flush',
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
    const blobUrl = this.base64ParaBlobUrl(audioBase64, mimeType);
    return { blobUrl, temDialogo };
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
        const res = await fetch(GEMINI_INTERACTIONS_URL, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal: AbortSignal.timeout(40000),
          body: JSON.stringify(payload),
        });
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

    const candidatos = Capacitor.isNativePlatform()
      ? [PROXY_FUNNEL_TTS, PROXY_LOCAL_TTS]
      : [PROXY_LOCAL_TTS, PROXY_FUNNEL_TTS];

    let ultimoErro: Error | null = null;
    for (const base of candidatos) {
      try {
        const headers: Record<string, string> = { 'Content-Type': 'application/json' };
        if (apiKey) {
          headers['x-goog-api-key'] = apiKey;
        }
        const res = await fetch(`${base}/tts`, {
          method: 'POST',
          headers,
          signal: AbortSignal.timeout(40000),
          body: JSON.stringify(payload),
        });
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

  private base64ParaBlobUrl(base64: string, mimeType: string): string {
    const binario = atob(base64);
    const bytes = new Uint8Array(binario.length);
    for (let i = 0; i < binario.length; i++) {
      bytes[i] = binario.charCodeAt(i);
    }
    const blob = new Blob([bytes], { type: mimeType || 'audio/wav' });
    return URL.createObjectURL(blob);
  }

  private guardarNaCache(chave: string, item: ItemAudioCache): void {
    if (this.cacheAudio.size >= 24) {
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
    const palavrasPt = [' que ', ' não ', ' uma ', ' para ', ' com ', ' dos ', ' das ', ' está ', ' coração '];
    const palavrasEn = [' the ', ' and ', ' that ', ' with ', ' was ', ' you ', ' this ', ' from '];
    const scorePt = palavrasPt.filter((p) => amostra.includes(p)).length;
    const scoreEn = palavrasEn.filter((p) => amostra.includes(p)).length;
    return scoreEn > scorePt ? 'en-US' : 'pt-PT';
  }

  private escolherMelhorVozNativa(idioma: string): string | null {
    const vozes = this.vozesNativasSignal();
    if (vozes.length === 0) return null;

    const prefixo = idioma.split('-')[0].toLowerCase();
    const doIdioma = vozes.filter((v) => v.language?.toLowerCase().startsWith(prefixo));
    const preferida =
      doIdioma.find((v) => v.language?.toLowerCase() === idioma.toLowerCase()) ?? doIdioma[0];
    return preferida?.id ?? null;
  }

  private async verificarProxyGemini(): Promise<void> {
    const candidatos = Capacitor.isNativePlatform()
      ? [PROXY_FUNNEL_TTS, PROXY_LOCAL_TTS]
      : [PROXY_LOCAL_TTS, PROXY_FUNNEL_TTS];

    for (const base of candidatos) {
      try {
        const res = await fetch(`${base}/tts-estado`, { signal: AbortSignal.timeout(2500) });
        if (!res.ok) continue;
        const dados = (await res.json()) as { geminiConfigurado?: boolean };
        if (dados.geminiConfigurado) {
          this.proxyGeminiDisponivelSignal.set(true);
          return;
        }
      } catch {
        // Tenta o próximo endpoint
      }
    }
    this.proxyGeminiDisponivelSignal.set(false);
  }

  private async carregarVozesNativas(): Promise<void> {
    try {
      const { voices } = await SpeechSynthesis.getVoices();
      const filtradas = (voices ?? []).filter((v) => {
        const lang = v.language?.toLowerCase() ?? '';
        return lang.startsWith('pt') || lang.startsWith('en');
      });
      this.vozesNativasSignal.set(filtradas.slice(0, 20));
    } catch {
      this.vozesNativasSignal.set([]);
    }
  }
}
