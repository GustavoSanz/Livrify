import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { RecomendacaoLivro } from '../models/ai.model';
import { ApiServidorService } from './api-servidor.service';
import { AudiolivroService } from './audiolivro.service';
import { StorageService } from './storage.service';

const CHAVE_URL_OLLAMA = 'livrify-ollama-url';
const URL_LOCAL_OLLAMA = 'http://localhost:11434';
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

export type MotorRecomendacao = 'ollama' | 'gemini' | 'local';
export type AcaoAssistenteFrase = 'explicar' | 'resumir' | 'traduzir' | 'perguntar';

interface RespostaAssistenteFrase {
  resposta?: string;
  motor?: 'ollama' | 'gemini';
  origemOllama?: 'pc-gpu' | 'bina-cpu';
}

interface RespostaProxyIa {
  recomendacoes?: RecomendacaoLivro[];
  motor?: 'ollama' | 'gemini';
  origemOllama?: 'pc-gpu' | 'bina-cpu';
}

interface RespostaOllama {
  message?: {
    content?: string;
  };
}

@Injectable({ providedIn: 'root' })
export class IaService {
  private readonly storage = inject(StorageService);
  private readonly apiServidor = inject(ApiServidorService);
  private readonly audiolivro = inject(AudiolivroService);

  private readonly urlOllamaSignal = signal(URL_LOCAL_OLLAMA);
  readonly urlOllama = this.urlOllamaSignal.asReadonly();
  readonly iaDisponivel = this.apiServidor.iaDisponivel;
  readonly iaModoLento = this.apiServidor.iaModoLento;
  readonly iaOrigem = this.apiServidor.iaOrigem;

  async carregarConfig(): Promise<void> {
    await Promise.all([this.apiServidor.iniciar(), this.audiolivro.carregarConfig()]);
    const guardada = await this.storage.obter<string>(CHAVE_URL_OLLAMA, '');
    if (guardada.trim()) {
      this.urlOllamaSignal.set(guardada.trim().replace(/\/+$/, ''));
    }
  }

  async definirUrlOllama(url: string): Promise<void> {
    const limpa = url.trim().replace(/\/+$/, '');
    await this.storage.guardar(CHAVE_URL_OLLAMA, limpa || URL_LOCAL_OLLAMA);
    this.urlOllamaSignal.set(limpa || URL_LOCAL_OLLAMA);
  }

  async recomendarLivros(livrosBase: string[]): Promise<{
    lista: RecomendacaoLivro[];
    usouOllama: boolean;
    motor: MotorRecomendacao;
    origemOllama?: 'pc-gpu' | 'bina-cpu';
  }> {
    await this.carregarConfig();

    // 1) Via proxy Livrify (/ia-recomendar) — Ollama local / servidor
    const proxies = this.obterCandidatosProxy();
    for (const base of proxies) {
      try {
        const res = await this.postJson<RespostaProxyIa>(
          `${base}/ia-recomendar`,
          { livrosBase },
          undefined,
          90000,
        );
        if (Array.isArray(res.recomendacoes) && res.recomendacoes.length > 0) {
          const motor = res.motor === 'gemini' ? 'gemini' : 'ollama';
          if (res.origemOllama) {
            this.apiServidor.atualizarEstadoIa({ origemOllama: res.origemOllama });
          }
          return {
            lista: res.recomendacoes,
            usouOllama: motor === 'ollama',
            motor,
            origemOllama: res.origemOllama,
          };
        }
      } catch {
        // Tenta próximo proxy/motor
      }
    }

    // 2) Fallback direto ao Ollama local no PC (quando o proxy Node não estiver a correr no PC)
    if (!Capacitor.isNativePlatform()) {
      for (const base of [this.urlOllamaSignal(), URL_LOCAL_OLLAMA]) {
        try {
          const lista = await this.consultarOllamaDireto(base, livrosBase);
          if (lista.length > 0) {
            return { lista, usouOllama: true, motor: 'ollama' };
          }
        } catch {
          // Tenta próximo
        }
      }
    }

    // 3) Fallback local curado caso o servidor esteja offline
    return {
      usouOllama: false,
      motor: 'local',
      lista: this.sugestoesLocais(livrosBase),
    };
  }

  async assistirFrase(params: {
    frase: string;
    acao: AcaoAssistenteFrase;
    pergunta?: string;
    tituloLivro?: string;
  }): Promise<{ texto: string; motor: MotorRecomendacao; origemOllama?: 'pc-gpu' | 'bina-cpu' }> {
    await this.carregarConfig();

    const proxies = this.obterCandidatosProxy();
    for (const base of proxies) {
      try {
        const res = await this.postJson<RespostaAssistenteFrase>(
          `${base}/ia-frase`,
          params,
          undefined,
          90000,
        );
        if (res.resposta?.trim()) {
          if (res.origemOllama) {
            this.apiServidor.atualizarEstadoIa({ origemOllama: res.origemOllama });
          }
          return {
            texto: res.resposta.trim(),
            motor: res.motor === 'gemini' ? 'gemini' : 'ollama',
            origemOllama: res.origemOllama,
          };
        }
      } catch {
        // Tenta próximo proxy
      }
    }

    return {
      motor: 'local',
      texto:
        'A IA (Ollama no servidor bina-server ou fallback Windows) não está acessível neste momento. Verifica a ligação ou executa scripts/iniciar-ollama.bat como alternativa para explicações, resumos e traduções automáticas.',
    };
  }

  private obterCandidatosProxy(): string[] {
    return this.apiServidor.obterCandidatos();
  }

  private async consultarOllamaDireto(
    urlBase: string,
    livrosBase: string[],
  ): Promise<RecomendacaoLivro[]> {
    const dados = await this.postJson<RespostaOllama>(
      `${urlBase}/api/chat`,
      {
        model: 'llama3.2:3b',
        stream: false,
        format: {
          type: 'object',
          properties: {
            recomendacoes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  titulo: { type: 'string' },
                  autor: { type: 'string' },
                  motivo: { type: 'string' },
                },
                required: ['titulo', 'autor', 'motivo'],
              },
            },
          },
          required: ['recomendacoes'],
        },
        messages: [
          {
            role: 'user',
            content:
              `O leitor gosta destes livros: ${livrosBase.join(', ')}. ` +
              'Recomenda exatamente 3 livros FAMOSOS E REAIS diferentes destes, em português curto na propriedade recomendacoes.',
          },
        ],
      },
      undefined,
      45000,
    );

    const json = JSON.parse(dados.message?.content ?? '{}') as {
      recomendacoes?: RecomendacaoLivro[];
    };
    return json.recomendacoes ?? [];
  }

  private async consultarGeminiDireto(
    livrosBase: string[],
    apiKey: string,
  ): Promise<RecomendacaoLivro[]> {
    const dados = await this.postJson<Record<string, unknown>>(
      GEMINI_INTERACTIONS_URL,
      {
        model: 'gemini-4-hydrogen',
        input:
          `O leitor gosta destes livros: ${livrosBase.join(', ')}. ` +
          'Recomenda exatamente 3 livros FAMOSOS E REAIS diferentes destes, em português curto dentro de recomendacoes.',
        response_mime_type: 'application/json',
        response_format: {
          type: 'object',
          properties: {
            recomendacoes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  titulo: { type: 'string' },
                  autor: { type: 'string' },
                  motivo: { type: 'string' },
                },
                required: ['titulo', 'autor', 'motivo'],
              },
            },
          },
          required: ['recomendacoes'],
        },
      },
      { 'x-goog-api-key': apiKey },
      25000,
    );

    const blocos: Array<{ type?: string; text?: string }> = [];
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
    const texto = blocos.filter((b) => b?.type === 'text' && b.text).at(-1)?.text ?? '{}';
    const json = JSON.parse(texto) as { recomendacoes?: RecomendacaoLivro[] };
    return json.recomendacoes ?? [];
  }

  private async postJson<T>(
    url: string,
    body: unknown,
    headersExtra?: Record<string, string>,
    timeoutMs = 30000,
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...headersExtra,
    };

    if (Capacitor.isNativePlatform()) {
      const res = await CapacitorHttp.post({
        url,
        headers,
        data: body,
        connectTimeout: 10000,
        readTimeout: timeoutMs,
      });
      if (res.status < 200 || res.status >= 300) {
        throw new Error(`HTTP ${res.status}`);
      }
      return (typeof res.data === 'string' ? JSON.parse(res.data) : res.data) as T;
    }

    const controlador = new AbortController();
    const timer = setTimeout(() => controlador.abort(), timeoutMs);
    try {
      const resposta = await fetch(url, {
        method: 'POST',
        headers,
        signal: controlador.signal,
        body: JSON.stringify(body),
      });
      if (!resposta.ok) {
        throw new Error(`HTTP ${resposta.status}`);
      }
      return (await resposta.json()) as T;
    } finally {
      clearTimeout(timer);
    }
  }

  private sugestoesLocais(livrosBase: string[]): RecomendacaoLivro[] {
    const existentes = new Set(livrosBase.map((t) => t.toLowerCase()));
    const pool: RecomendacaoLivro[] = [
      {
        titulo: 'Pride and Prejudice',
        autor: 'Jane Austen',
        motivo: 'Clássico romântico irresistível com diálogos brilhantes e texto completo grátis.',
      },
      {
        titulo: 'Dracula',
        autor: 'Bram Stoker',
        motivo: 'Suspense gótico envolvente em forma de diários e cartas, ótimo para ler em áudio.',
      },
      {
        titulo: 'Frankenstein',
        autor: 'Mary Shelley',
        motivo: 'Obra-prima filosófica sobre ambição e humanidade, disponível na íntegra online.',
      },
      {
        titulo: 'Crime and Punishment',
        autor: 'Fyodor Dostoevsky',
        motivo: 'Drama psicológico intenso cheio de reflexões perfeitas para guardar no TextBook.',
      },
    ];

    return pool.filter((item) => !existentes.has(item.titulo.toLowerCase())).slice(0, 3);
  }
}
