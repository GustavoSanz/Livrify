import { Injectable, computed, inject, signal } from '@angular/core';
import { Utilizador } from '../models/utilizador.model';
import { ApiServidorService } from './api-servidor.service';
import { StorageService } from './storage.service';

const CHAVE_UTILIZADORES = 'utilizadores';
const CHAVE_SESSAO = 'sessao';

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
    await this.api.iniciar();

    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    if (utilizadores.length === 0) {
      await this.storage.guardar(CHAVE_UTILIZADORES, [CONTA_DEMO]);
    }

    if (this.api.token()) {
      try {
        const res = await this.api.pedido<RespostaAuth>('/api/auth/sessao');
        this.utilizadorSignal.set({
          id: res.utilizador.id,
          nome: res.utilizador.nome,
          email: res.utilizador.email,
          password: '',
        });
        this.modoServidorSignal.set(true);
        return;
      } catch {
        // Se falhar por token inválido/expirado ou servidor offline, tenta sessão local
      }
    }

    const listaAtual =
      utilizadores.length > 0 ? utilizadores : await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    const idSessao = await this.storage.obter<string | null>(CHAVE_SESSAO, null);
    const atual = listaAtual.find((u) => u.id === idSessao) ?? null;
    this.utilizadorSignal.set(atual);
    this.modoServidorSignal.set(false);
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
      await this.storage.remover(CHAVE_SESSAO);
      this.utilizadorSignal.set({
        id: res.utilizador.id,
        nome: res.utilizador.nome,
        email: res.utilizador.email,
        password: '',
      });
      this.modoServidorSignal.set(true);
      return;
    }

    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    if (utilizadores.some((u) => u.email === emailNormalizado)) {
      throw new Error('Já existe uma conta com este email.');
    }

    const novo: Utilizador = {
      id: crypto.randomUUID(),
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
      await this.storage.remover(CHAVE_SESSAO);
      this.utilizadorSignal.set({
        id: res.utilizador.id,
        nome: res.utilizador.nome,
        email: res.utilizador.email,
        password: '',
      });
      this.modoServidorSignal.set(true);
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

  async sair(): Promise<void> {
    await Promise.all([this.api.guardarToken(null), this.storage.remover(CHAVE_SESSAO)]);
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
      this.utilizadorSignal.set({
        ...atual,
        nome: res.utilizador.nome,
      });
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
}
