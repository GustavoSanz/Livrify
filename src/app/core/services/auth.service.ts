import { Injectable, computed, inject, signal } from '@angular/core';
import { App } from '@capacitor/app';
import { Browser } from '@capacitor/browser';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Utilizador } from '../models/utilizador.model';
import { ApiServidorService } from './api-servidor.service';
import { StorageService } from './storage.service';
import { gerarIdSeguro } from '../utils/http-compat.util';

interface GoogleAuthLivrifyPlugin {
  entrar(opcoes: { clientId: string }): Promise<{
    idToken: string;
    email?: string;
    nome?: string;
  }>;
}

const GoogleAuthLivrify = registerPlugin<GoogleAuthLivrifyPlugin>('GoogleAuthLivrify');

const CHAVE_UTILIZADORES = 'utilizadores';
const CHAVE_SESSAO = 'sessao';
const CHAVE_CACHE_SERVIDOR = 'sessao-servidor-cache-v1';

const CONTA_DEMO: Utilizador = {
  id: 'demo',
  nome: 'Utilizador Demo',
  email: 'demo@ctesp.pt',
  password: 'demo1234',
};

interface RespostaAuth {
  token?: string;
  utilizador: {
    id: string;
    nome: string;
    email: string;
    minutosHoje?: number;
  };
}

interface RespostaGoogleAuth {
  token?: string;
  contaCriada?: boolean;
  precisaRegisto?: boolean;
  emailGoogle?: string;
  nomeGoogle?: string;
  registoToken?: string;
  utilizador?: RespostaAuth['utilizador'];
}

interface ResultadoOAuthUrl {
  token?: string;
  precisaRegisto?: boolean;
  registoToken?: string;
  emailGoogle?: string;
  nomeGoogle?: string;
}

export type ResultadoGoogleAuth = { status: 'autenticado' | 'criada' | 'cancelado' };

/**
 * Gere autenticação no servidor PostgreSQL (pgAdmin via API Node) com fallback
 * local para a conta demo e uso offline.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly storage = inject(StorageService);
  private readonly api = inject(ApiServidorService);

  private readonly utilizadorSignal = signal<Utilizador | null>(null);
  private readonly modoServidorSignal = signal(false);

  readonly utilizador = this.utilizadorSignal.asReadonly();
  readonly autenticado = computed(() => this.utilizadorSignal() !== null);
  readonly modoServidor = this.modoServidorSignal.asReadonly();

  async iniciar(): Promise<void> {
    await this.api.iniciar(false);

    const [utilizadores, cacheServidor, idSessaoLocal] = await Promise.all([
      this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []),
      this.storage.obter<Utilizador | null>(CHAVE_CACHE_SERVIDOR, null),
      this.storage.obter<string | null>(CHAVE_SESSAO, null),
    ]);

    if (utilizadores.length === 0) {
      await this.storage.guardar(CHAVE_UTILIZADORES, [CONTA_DEMO]);
    }

    if (this.api.token()) {
      if (cacheServidor) {
        // Restaura imediatamente sem bloquear o arranque à espera de rede
        this.utilizadorSignal.set(cacheServidor);
        this.modoServidorSignal.set(true);
        void this.revalidarSessaoServidor();
        return;
      }

      const validou = await Promise.race([
        this.revalidarSessaoServidor(),
        new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2500)),
      ]);
      if (validou) {
        return;
      }
    }

    const listaAtual =
      utilizadores.length > 0 ? utilizadores : await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    const atual = listaAtual.find((u) => u.id === idSessaoLocal) ?? null;
    this.utilizadorSignal.set(atual);
    this.modoServidorSignal.set(false);
  }

  private async revalidarSessaoServidor(): Promise<boolean> {
    try {
      const res = await this.api.pedido<RespostaAuth>('/api/auth/sessao', { timeoutMs: 4000 });
      await this.aplicarSessaoServidor(res.utilizador);
      return true;
    } catch (erro) {
      const status = (erro as { status?: number })?.status;
      if (status === 401) {
        await Promise.all([
          this.api.guardarToken(null),
          this.storage.remover(CHAVE_CACHE_SERVIDOR),
        ]);
        this.utilizadorSignal.set(null);
        this.modoServidorSignal.set(false);
      }
      return false;
    }
  }

  async registar(nome: string, email: string, password: string): Promise<void> {
    const emailNormalizado = email.trim().toLowerCase();
    const nomeLimpo = nome.trim();

    if (await this.api.verificarEstado()) {
      const res = await this.api.pedido<RespostaAuth>('/api/auth/registar', {
        metodo: 'POST',
        corpo: { nome: nomeLimpo, email: emailNormalizado, password },
      });
      if (res.token) {
        await this.api.guardarToken(res.token);
      }
      await this.aplicarSessaoServidor(res.utilizador);
      return;
    }

    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    if (utilizadores.some((u) => u.email === emailNormalizado)) {
      throw new Error('Já existe uma conta com este email.');
    }

    const novo: Utilizador = {
      id: gerarIdSeguro(),
      nome: nomeLimpo,
      email: emailNormalizado,
      password,
    };
    await this.storage.guardar(CHAVE_UTILIZADORES, [...utilizadores, novo]);
    await this.abrirSessaoLocal(novo);
  }

  async entrar(email: string, password: string): Promise<void> {
    const emailNormalizado = email.trim().toLowerCase();

    if (emailNormalizado === CONTA_DEMO.email && password === CONTA_DEMO.password) {
      const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, [CONTA_DEMO]);
      const demo = utilizadores.find((u) => u.id === CONTA_DEMO.id) ?? CONTA_DEMO;
      await this.api.guardarToken(null);
      await this.abrirSessaoLocal(demo);
      return;
    }

    if (await this.api.verificarEstado()) {
      const res = await this.api.pedido<RespostaAuth>('/api/auth/entrar', {
        metodo: 'POST',
        corpo: { email: emailNormalizado, password },
      });
      if (res.token) {
        await this.api.guardarToken(res.token);
      }
      await this.aplicarSessaoServidor(res.utilizador);
      return;
    }

    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    const encontrado = utilizadores.find(
      (u) => u.email === emailNormalizado && u.password === password,
    );

    if (!encontrado) {
      throw new Error('Email ou palavra-passe incorretos.');
    }
    await this.abrirSessaoLocal(encontrado);
  }

  async entrarComGoogle(
    confirmarCriacao?: (dados: { email: string; nome: string }) => Promise<boolean>,
  ): Promise<ResultadoGoogleAuth> {
    await this.api.verificarEstado();

    if (Capacitor.isNativePlatform()) {
      let idToken = '';
      try {
        const { clientId } = await this.api.pedido<{ clientId: string }>('/api/auth/google/config');
        const cred = await GoogleAuthLivrify.entrar({ clientId });
        idToken = cred.idToken;
      } catch (erro) {
        const msg = erro instanceof Error ? erro.message : '';
        if (msg.includes('CANCELADO')) {
          throw new Error('Autenticação Google cancelada.');
        }
        // Se Credential Manager não estiver disponível no dispositivo, cai para o fluxo Browser abaixo
      }

      if (idToken) {
        const res = await this.api.pedido<RespostaGoogleAuth>('/api/auth/google/token', {
          metodo: 'POST',
          corpo: { idToken },
        });
        return this.processarRespostaGoogle(res, confirmarCriacao);
      }
    }

    const origem = Capacitor.isNativePlatform() ? 'android' : 'web';
    const callbackBase = encodeURIComponent(this.api.urlAtivo());
    const { url } = await this.api.pedido<{ url: string }>(
      `/api/auth/google/iniciar?origem=${origem}&callbackBase=${callbackBase}`,
    );

    const oauth = Capacitor.isNativePlatform()
      ? await this.aguardarGoogleAndroid(url)
      : await this.aguardarGoogleWeb(url);

    if (oauth.precisaRegisto && oauth.registoToken) {
      return this.processarRespostaGoogle(
        {
          precisaRegisto: true,
          registoToken: oauth.registoToken,
          emailGoogle: oauth.emailGoogle,
          nomeGoogle: oauth.nomeGoogle,
        },
        confirmarCriacao,
      );
    }

    if (!oauth.token) {
      throw new Error('Autenticação Google cancelada.');
    }

    await this.api.guardarToken(oauth.token);
    const res = await this.api.pedido<RespostaAuth>('/api/auth/sessao');
    await this.finalizarSessaoServidor(res);
    return { status: 'autenticado' };
  }

  private async processarRespostaGoogle(
    res: RespostaGoogleAuth,
    confirmarCriacao?: (dados: { email: string; nome: string }) => Promise<boolean>,
  ): Promise<ResultadoGoogleAuth> {
    if (res.precisaRegisto && res.registoToken) {
      const aceitou = confirmarCriacao
        ? await confirmarCriacao({
            email: res.emailGoogle ?? '',
            nome: res.nomeGoogle ?? '',
          })
        : false;
      if (!aceitou) {
        return { status: 'cancelado' };
      }

      const criada = await this.api.pedido<RespostaGoogleAuth>('/api/auth/google/confirmar-registo', {
        metodo: 'POST',
        corpo: { registoToken: res.registoToken },
      });
      await this.finalizarSessaoServidor(criada);
      return { status: 'criada' };
    }

    await this.finalizarSessaoServidor(res);
    return { status: res.contaCriada ? 'criada' : 'autenticado' };
  }

  private async finalizarSessaoServidor(res: RespostaGoogleAuth): Promise<void> {
    if (!res.utilizador) {
      throw new Error('Resposta de autenticação inválida.');
    }
    if (res.token) {
      await this.api.guardarToken(res.token);
    }
    await this.aplicarSessaoServidor(res.utilizador);
  }

  private async aplicarSessaoServidor(u: { id: string; nome: string; email: string }): Promise<void> {
    const utilizador: Utilizador = {
      id: u.id,
      nome: u.nome,
      email: u.email,
      password: '',
    };
    await Promise.all([
      this.storage.remover(CHAVE_SESSAO),
      this.storage.guardar(CHAVE_CACHE_SERVIDOR, utilizador),
    ]);
    this.utilizadorSignal.set(utilizador);
    this.modoServidorSignal.set(true);
  }

  async sair(): Promise<void> {
    await Promise.all([
      this.api.guardarToken(null),
      this.storage.remover(CHAVE_SESSAO),
      this.storage.remover(CHAVE_CACHE_SERVIDOR),
    ]);
    this.modoServidorSignal.set(false);
    this.utilizadorSignal.set(null);
  }

  async atualizarNome(nome: string): Promise<void> {
    const atual = this.utilizadorSignal();
    if (!atual) {
      throw new Error('Não existe sessão iniciada.');
    }

    const nomeLimpo = nome.trim();
    if (this.modoServidorSignal()) {
      const res = await this.api.pedido<RespostaAuth>('/api/auth/nome', {
        metodo: 'PUT',
        corpo: { nome: nomeLimpo },
      });
      const atualizado: Utilizador = {
        ...atual,
        nome: res.utilizador.nome,
      };
      this.utilizadorSignal.set(atualizado);
      await this.storage.guardar(CHAVE_CACHE_SERVIDOR, atualizado);
      return;
    }

    const atualizado: Utilizador = { ...atual, nome: nomeLimpo };
    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    await this.storage.guardar(
      CHAVE_UTILIZADORES,
      utilizadores.map((u) => (u.id === atualizado.id ? atualizado : u)),
    );
    this.utilizadorSignal.set(atualizado);
  }

  private async abrirSessaoLocal(utilizador: Utilizador): Promise<void> {
    await this.storage.guardar(CHAVE_SESSAO, utilizador.id);
    this.modoServidorSignal.set(false);
    this.utilizadorSignal.set(utilizador);
  }

  private aguardarGoogleAndroid(url: string): Promise<ResultadoOAuthUrl> {
    return new Promise((resolve, reject) => {
      let concluido = false;
      const limpar = async () => {
        await Promise.allSettled([
          subUrl.then((h) => h.remove()),
          subFecho.then((h) => h.remove()),
        ]);
      };

      const subUrl = App.addListener('appUrlOpen', async (event) => {
        if (concluido || !event.url.startsWith('pt.livrify.virtualbooks.app://oauth-callback')) {
          return;
        }
        concluido = true;
        await limpar();
        void Browser.close().catch(() => undefined);

        try {
          const parsed = new URL(event.url);
          if (parsed.searchParams.get('precisaRegisto') === '1') {
            const registoToken = parsed.searchParams.get('registoToken') ?? '';
            if (!registoToken) {
              reject(new Error('Autenticação Google cancelada.'));
              return;
            }
            resolve({
              precisaRegisto: true,
              registoToken,
              emailGoogle: parsed.searchParams.get('email') ?? undefined,
              nomeGoogle: parsed.searchParams.get('nome') ?? undefined,
            });
            return;
          }

          const token = parsed.searchParams.get('token');
          if (!token) {
            reject(new Error('Autenticação Google cancelada.'));
            return;
          }
          resolve({ token });
        } catch {
          reject(new Error('Resposta inválida do Google OAuth.'));
        }
      });

      const subFecho = Browser.addListener('browserFinished', async () => {
        setTimeout(async () => {
          if (concluido) return;
          concluido = true;
          await limpar();
          reject(new Error('Autenticação Google cancelada.'));
        }, 500);
      });

      void Browser.open({ url }).catch(async (erro) => {
        if (concluido) return;
        concluido = true;
        await limpar();
        reject(erro instanceof Error ? erro : new Error('Não foi possível abrir o navegador.'));
      });
    });
  }

  private aguardarGoogleWeb(url: string): Promise<ResultadoOAuthUrl> {
    return new Promise((resolve, reject) => {
      const popup = window.open(url, 'livrify-google-oauth', 'width=520,height=640');
      if (!popup) {
        reject(new Error('O navegador bloqueou a janela do Google. Permite popups para continuar.'));
        return;
      }

      let concluido = false;
      const onMessage = (event: MessageEvent) => {
        if (concluido) return;
        const dados = event.data as
          | {
              tipo?: string;
              token?: string;
              precisaRegisto?: boolean;
              registoToken?: string;
              emailGoogle?: string;
              nomeGoogle?: string;
            }
          | null;
        if (dados?.tipo !== 'livrify-google-auth') {
          return;
        }
        if (dados.precisaRegisto && typeof dados.registoToken === 'string') {
          concluido = true;
          limpar();
          resolve({
            precisaRegisto: true,
            registoToken: dados.registoToken,
            emailGoogle: dados.emailGoogle,
            nomeGoogle: dados.nomeGoogle,
          });
          return;
        }
        if (typeof dados.token === 'string') {
          concluido = true;
          limpar();
          resolve({ token: dados.token });
        }
      };

      const checkFecho = setInterval(() => {
        if (!concluido && popup.closed) {
          concluido = true;
          limpar();
          reject(new Error('Janela de autenticação Google fechada.'));
        }
      }, 450);

      const limpar = () => {
        window.removeEventListener('message', onMessage);
        clearInterval(checkFecho);
      };

      window.addEventListener('message', onMessage);
    });
  }
}
