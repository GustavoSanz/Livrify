import { Injectable, inject, signal } from '@angular/core';
import { Capacitor } from '@capacitor/core';
import { environment } from '../../../environments/environment';
import { resolverCandidatosServidor } from '../utils/proxy-urls.util';
import { fetchComTimeout } from '../utils/http-compat.util';
import { StorageService } from './storage.service';

const CHAVE_API_URL = 'livrify-api-url-v1';
const CHAVE_API_TOKEN = 'livrify-api-token-v1';

export type OrigemIaServidor = 'pc-gpu' | 'bina-cpu' | 'offline';

export interface EstadoIaServidor {
  disponivel?: boolean;
  modo?: OrigemIaServidor;
  modoLento?: boolean;
  discoExternoLigado?: boolean;
  origemOllama?: 'pc-gpu' | 'bina-cpu';
}

interface EstadoApiResposta {
  postgresLigado?: boolean;
  iaEstado?: EstadoIaServidor;
  erro?: string;
}

@Injectable({ providedIn: 'root' })
export class ApiServidorService {
  private readonly storage = inject(StorageService);

  private readonly urlPersonalizadoSignal = signal('');
  private readonly urlAtivoSignal = signal(
    Capacitor.isNativePlatform() ? environment.apiServidorFunnel : environment.apiServidorLocal,
  );
  private readonly postgresLigadoSignal = signal(false);
  private readonly erroLigacaoSignal = signal<string | null>(null);
  private readonly tokenSignal = signal<string | null>(null);
  private readonly iaDisponivelSignal = signal(false);
  private readonly iaModoLentoSignal = signal(false);
  private readonly iaOrigemSignal = signal<OrigemIaServidor>('offline');
  private readonly iaDiscoExternoLigadoSignal = signal(false);

  readonly urlPersonalizado = this.urlPersonalizadoSignal.asReadonly();
  readonly urlAtivo = this.urlAtivoSignal.asReadonly();
  readonly postgresLigado = this.postgresLigadoSignal.asReadonly();
  readonly erroLigacao = this.erroLigacaoSignal.asReadonly();
  readonly token = this.tokenSignal.asReadonly();
  readonly iaDisponivel = this.iaDisponivelSignal.asReadonly();
  readonly iaModoLento = this.iaModoLentoSignal.asReadonly();
  readonly iaOrigem = this.iaOrigemSignal.asReadonly();
  readonly iaDiscoExternoLigado = this.iaDiscoExternoLigadoSignal.asReadonly();

  private iniciado = false;

  async iniciar(aguardarEstado = true): Promise<void> {
    if (!this.iniciado) {
      const [urlGuardada, tokenGuardado] = await Promise.all([
        this.storage.obter<string>(CHAVE_API_URL, ''),
        this.storage.obter<string | null>(CHAVE_API_TOKEN, null),
      ]);
      const urlLimpa = urlGuardada.trim().replace(/\/+$/, '');
      const urlMigrada =
        urlLimpa === 'https://gustavosanz.taila8ef3d.ts.net/livros'
          ? environment.apiServidorFunnel
          : urlLimpa;
      if (urlMigrada !== urlLimpa) {
        await this.storage.guardar(CHAVE_API_URL, urlMigrada);
      }
      this.urlPersonalizadoSignal.set(urlMigrada);
      this.tokenSignal.set(tokenGuardado);
      this.iniciado = true;
    }

    if (aguardarEstado) {
      await this.verificarEstado();
    } else {
      void this.verificarEstado();
    }
  }

  async definirUrl(url: string): Promise<void> {
    const limpa = url.trim().replace(/\/+$/, '');
    this.urlPersonalizadoSignal.set(limpa);
    await this.storage.guardar(CHAVE_API_URL, limpa);
    await this.verificarEstado();
  }

  async guardarToken(token: string | null): Promise<void> {
    this.tokenSignal.set(token);
    if (token) {
      await this.storage.guardar(CHAVE_API_TOKEN, token);
    } else {
      await this.storage.remover(CHAVE_API_TOKEN);
    }
  }

  atualizarEstadoIa(estado?: EstadoIaServidor | null): void {
    if (!estado) return;
    if (estado.origemOllama) {
      const gpu = estado.origemOllama === 'pc-gpu';
      this.iaDisponivelSignal.set(true);
      this.iaOrigemSignal.set(estado.origemOllama);
      this.iaModoLentoSignal.set(!gpu);
      this.iaDiscoExternoLigadoSignal.set(gpu);
      return;
    }
    if (typeof estado.disponivel === 'boolean') {
      this.iaDisponivelSignal.set(estado.disponivel);
    }
    if (estado.modo) {
      this.iaOrigemSignal.set(estado.modo);
    }
    if (typeof estado.modoLento === 'boolean') {
      this.iaModoLentoSignal.set(estado.modoLento);
    }
    if (typeof estado.discoExternoLigado === 'boolean') {
      this.iaDiscoExternoLigadoSignal.set(estado.discoExternoLigado);
    }
  }

  async verificarEstado(): Promise<boolean> {
    let motivoLockdown: string | null = null;
    for (const base of this.candidatos()) {
      try {
        const res = await fetchComTimeout(`${base}/api/estado`, {}, 2500);
        if (res.status === 423) {
          const dadosLock = (await res.json().catch(() => ({}))) as { erro?: string };
          motivoLockdown = dadosLock?.erro || 'Servidor bloqueado pelo Guardião Kali A51.';
          this.urlAtivoSignal.set(base);
          continue;
        }
        if (!res.ok) continue;
        const dados = (await res.json()) as EstadoApiResposta;
        this.urlAtivoSignal.set(base);
        this.postgresLigadoSignal.set(Boolean(dados.postgresLigado));
        this.erroLigacaoSignal.set(dados.postgresLigado ? null : (dados.erro ?? null));
        this.atualizarEstadoIa(dados.iaEstado);
        return Boolean(dados.postgresLigado);
      } catch {
        // Tenta o próximo endereço disponível
      }
    }

    this.postgresLigadoSignal.set(false);
    this.erroLigacaoSignal.set(motivoLockdown ?? 'Servidor Livrify desligado.');
    return false;
  }

  async pedido<T>(
    rota: string,
    opcoes: {
      metodo?: 'GET' | 'POST' | 'PUT' | 'DELETE';
      corpo?: unknown;
      timeoutMs?: number;
    } = {},
  ): Promise<T> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    const token = this.tokenSignal();
    if (token) {
      headers['Authorization'] = `Bearer ${token}`;
    }

    let ultimoErro: Error | null = null;
    for (const base of this.candidatos()) {
      try {
        const res = await fetchComTimeout(
          `${base}${rota}`,
          {
            method: opcoes.metodo ?? 'GET',
            headers,
            body: opcoes.corpo !== undefined ? JSON.stringify(opcoes.corpo) : undefined,
          },
          opcoes.timeoutMs ?? 8000,
        );

        const dados = (await res.json().catch(() => ({}))) as T & { erro?: string; lockdown?: boolean };
        this.urlAtivoSignal.set(base);

        if (!res.ok) {
          const erro = new Error(dados?.erro || `Erro HTTP ${res.status}`) as Error & {
            status?: number;
            lockdown?: boolean;
          };
          erro.status = res.status;
          erro.lockdown = Boolean(dados?.lockdown);
          throw erro;
        }
        this.postgresLigadoSignal.set(true);
        this.erroLigacaoSignal.set(null);
        return dados;
      } catch (erro) {
        if (erro instanceof Error && !this.erroDeRede(erro)) {
          throw erro;
        }
        ultimoErro = erro instanceof Error ? erro : new Error('Servidor indisponível.');
      }
    }

    throw ultimoErro ?? new Error('Não foi possível contactar o servidor PostgreSQL.');
  }

  private erroDeRede(erro: Error): boolean {
    const msg = erro.message.toLowerCase();
    return (
      erro.name === 'TypeError' ||
      erro.name === 'TimeoutError' ||
      erro.name === 'AbortError' ||
      msg.includes('failed to fetch') ||
      msg.includes('network')
    );
  }

  obterCandidatos(): string[] {
    return resolverCandidatosServidor(
      environment.apiServidorFunnel,
      environment.apiServidorLocal,
      [this.urlPersonalizadoSignal()],
    );
  }

  private candidatos(): string[] {
    return this.obterCandidatos();
  }
}
