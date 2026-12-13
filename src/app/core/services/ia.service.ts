import { Injectable, inject, signal } from '@angular/core';
import { Capacitor, CapacitorHttp } from '@capacitor/core';
import { environment } from '../../../environments/environment';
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
}

interface RespostaProxyIa {
  recomendacoes?: RecomendacaoLivro[];
  motor?: 'ollama' | 'gemini';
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
  }> {
    await this.carregarConfig();

    const apiKeyGemini = this.audiolivro.config().geminiApiKey.trim();

    // 1) Via proxy Livrify (/ia-recomendar) — resolve o erro 403 Forbidden do Ollama no Tailscale Funnel
    const proxies = this.obterCandidatosProxy();
    for (const base of proxies) {
      try {
        const res = await this.postJson<RespostaProxyIa>(
          `${base}/ia-recomendar`,
          { livrosBase },
          apiKeyGemini ? { 'x-goog-api-key': apiKeyGemini } : undefined,
          45000,
        );
        if (Array.isArray(res.recomendacoes) && res.recomendacoes.length > 0) {
          const motor = res.motor === 'gemini' ? 'gemini' : 'ollama';
          return {
            lista: res.recomendacoes,
            usouOllama: motor === 'ollama',
            motor,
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

    // 3) Fallback direto para Gemini caso exista API Key no telemóvel
    if (apiKeyGemini) {
      try {
        const lista = await this.consultarGeminiDireto(livrosBase, apiKeyGemini);
        if (lista.length > 0) {
          return { lista, usouOllama: false, motor: 'gemini' };
        }
      } catch {
        // Cai no fallback local abaixo
      }
    }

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
  }): Promise<{ texto: string; motor: MotorRecomendacao }> {
    await this.carregarConfig();
    const apiKeyGemini = this.audiolivro.config().geminiApiKey.trim();

    const proxies = this.obterCandidatosProxy();
    for (const base of proxies) {
      try {
        const res = await this.postJson<RespostaAssistenteFrase>(
          `${base}/ia-frase`,
          params,
          apiKeyGemini ? { 'x-goog-api-key': apiKeyGemini } : undefined,
          45000,
        );
        if (res.resposta?.trim()) {
          return {
            texto: res.resposta.trim(),
            motor: res.motor === 'gemini' ? 'gemini' : 'ollama',
          };
        }
      } catch {
        // Tenta próximo proxy
      }
    }

    if (apiKeyGemini) {
      try {
        const texto = await this.assistirFraseGeminiDireto(params, apiKeyGemini);
        if (texto) {
          return { texto, motor: 'gemini' };
        }
      } catch {
        // Fallback abaixo
      }
    }

    return {
      motor: 'local',
      texto:
        'A IA (Ollama / Gemini) não está ligada neste momento. Liga o servidor no PC (scripts/iniciar-ollama.bat) ou adiciona uma Gemini API Key para obter explicações, resumos e traduções automáticas desta frase.',
    };
  }

  private async assistirFraseGeminiDireto(
    params: { frase: string; acao: AcaoAssistenteFrase; pergunta?: string; tituloLivro?: string },
    apiKey: string,
  ): Promise<string> {
    const contexto = params.tituloLivro ? ` do livro "${params.tituloLivro}"` : '';
    const prompt =
      params.acao === 'traduzir'
        ? `Traduz para português (PT-PT) natural: "${params.frase}"`
        : params.acao === 'resumir'
          ? `Resume em 2 frases claras em português (PT-PT) este excerto${contexto}: "${params.frase}"`
          : params.acao === 'perguntar' && params.pergunta
            ? `Sobre o excerto${contexto} "${params.frase}", responde em português (PT-PT): ${params.pergunta}`
            : `Explica de forma simples e envolvente em português (PT-PT) esta passagem${contexto}: "${params.frase}"`;

    const dados = await this.postJson<Record<string, unknown>>(
      GEMINI_INTERACTIONS_URL,
      { model: 'gemini-4-hydrogen', input: prompt },
      { 'x-goog-api-key': apiKey },
      25000,
    );
    const blocos: Array<{ type?: string; text?: string }> = [];
    const steps = dados?.['steps'];
    if (Array.isArray(steps)) {
      for (const passo of steps as Array<{ content?: unknown }>) {
        if (Array.isArray(passo?.content)) blocos.push(...(passo.content as typeof blocos));
      }
    }
    const outputs = dados?.['outputs'];
    if (Array.isArray(outputs)) blocos.push(...(outputs as typeof blocos));
    return String(blocos.filter((b) => b?.type === 'text' && b.text).at(-1)?.text ?? '').trim();
  }

  private obterCandidatosProxy(): string[] {
    const padrao = Capacitor.isNativePlatform()
      ? [environment.apiServidorFunnel, environment.apiServidorLocal]
      : [environment.apiServidorLocal, environment.apiServidorFunnel];

    return [...new Set([this.apiServidor.urlPersonalizado(), ...padrao].filter(Boolean))];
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
