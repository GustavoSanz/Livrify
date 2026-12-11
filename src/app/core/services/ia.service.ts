import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { RecomendacaoLivro } from '../models/ai.model';
import { StorageService } from './storage.service';

const CHAVE_URL_OLLAMA = 'livrify-ollama-url';
const URL_LOCAL = 'http://localhost:11434';
const URL_FUNNEL = 'https://gustavosanz.taila8ef3d.ts.net';

interface RespostaOllama {
  message?: {
    content?: string;
  };
}

@Injectable({ providedIn: 'root' })
export class IaService {
  private readonly storage = inject(StorageService);

  private readonly urlOllamaSignal = signal(
    Capacitor.isNativePlatform() ? URL_FUNNEL : URL_LOCAL,
  );
  readonly urlOllama = this.urlOllamaSignal.asReadonly();

  async carregarConfig(): Promise<void> {
    const guardada = await this.storage.obter<string>(CHAVE_URL_OLLAMA, '');
    if (guardada.trim()) {
      this.urlOllamaSignal.set(guardada.trim());
    }
  }

  async definirUrlOllama(url: string): Promise<void> {
    const limpa = url.trim().replace(/\/+$/, '');
    const padrao = Capacitor.isNativePlatform() ? URL_FUNNEL : URL_LOCAL;
    await this.storage.guardar(CHAVE_URL_OLLAMA, limpa || padrao);
    this.urlOllamaSignal.set(limpa || padrao);
  }

  async recomendarLivros(livrosBase: string[]): Promise<{
    lista: RecomendacaoLivro[];
    usouOllama: boolean;
  }> {
    await this.carregarConfig();

    const candidatos = Capacitor.isNativePlatform()
      ? [URL_FUNNEL, this.urlOllamaSignal(), URL_LOCAL]
      : [this.urlOllamaSignal(), URL_LOCAL, URL_FUNNEL];

    const urls = [...new Set(candidatos.filter(Boolean))];

    for (const urlBase of urls) {
      try {
        const lista = await this.consultarOllama(urlBase, livrosBase);
        if (lista.length > 0) {
          return { lista, usouOllama: true };
        }
      } catch {
        // Tenta o próximo endereço disponível antes de usar sugestões locais
      }
    }

    return {
      usouOllama: false,
      lista: [
        {
          titulo: 'Orgulho e Preconceito',
          autor: 'Jane Austen',
          motivo: 'Clássico envolvente com relações humanas marcantes.',
        },
        {
          titulo: 'O Pequeno Príncipe',
          autor: 'Antoine de Saint-Exupéry',
          motivo: 'Leitura curta, poética e cheia de citações para guardar no TextBook.',
        },
        {
          titulo: 'Grandes Esperanças',
          autor: 'Charles Dickens',
          motivo: 'Do mesmo autor de A Tale of Two Cities, com grande drama e crescimento pessoal.',
        },
      ],
    };
  }

  private async consultarOllama(
    urlBase: string,
    livrosBase: string[],
  ): Promise<RecomendacaoLivro[]> {
    const resposta = await fetch(`${urlBase}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(25000),
      body: JSON.stringify({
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
              `O utilizador lê estes livros: ${livrosBase.join(', ')}. ` +
              'Recomenda exatamente 3 livros parecidos em português curto dentro da propriedade recomendacoes.',
          },
        ],
      }),
    });

    if (!resposta.ok) {
      throw new Error('Ollama indisponível.');
    }

    const dados = (await resposta.json()) as RespostaOllama;
    const json = JSON.parse(dados.message?.content ?? '{}') as {
      recomendacoes?: RecomendacaoLivro[];
    };
    return json.recomendacoes ?? [];
  }
}
