import { Injectable, computed, inject, signal } from '@angular/core';
import { Utilizador } from '../models/utilizador.model';
import { StorageService } from './storage.service';

const CHAVE_UTILIZADORES = 'utilizadores';
const CHAVE_SESSAO = 'sessao';

const CONTA_DEMO: Utilizador = {
  id: 'demo',
  nome: 'Utilizador Demo',
  email: 'demo@ctesp.pt',
  password: 'demo1234',
};

/**
 * Registo, início e fim de sessão, tudo guardado no próprio dispositivo (sem servidor).
 * Serve de exemplo de um serviço: as páginas pedem-lhe dados em vez de os guardarem elas mesmas.
 */
@Injectable({ providedIn: 'root' })
export class AuthService {
  private readonly storage = inject(StorageService);

  private readonly utilizadorSignal = signal<Utilizador | null>(null);
  readonly utilizador = this.utilizadorSignal.asReadonly();
  readonly autenticado = computed(() => this.utilizadorSignal() !== null);

  /** Chamado uma vez no arranque da aplicação: cria a conta demo e recupera a sessão anterior. */
  async iniciar(): Promise<void> {
    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    if (utilizadores.length === 0) {
      await this.storage.guardar(CHAVE_UTILIZADORES, [CONTA_DEMO]);
      return;
    }

    const idSessao = await this.storage.obter<string | null>(CHAVE_SESSAO, null);
    const atual = utilizadores.find((u) => u.id === idSessao) ?? null;
    this.utilizadorSignal.set(atual);
  }

  async registar(nome: string, email: string, password: string): Promise<void> {
    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    const emailNormalizado = email.trim().toLowerCase();

    if (utilizadores.some((u) => u.email === emailNormalizado)) {
      throw new Error('Já existe uma conta com este email.');
    }

    const novo: Utilizador = {
      id: crypto.randomUUID(),
      nome: nome.trim(),
      email: emailNormalizado,
      password,
    };
    await this.storage.guardar(CHAVE_UTILIZADORES, [...utilizadores, novo]);
    await this.abrirSessao(novo);
  }

  async entrar(email: string, password: string): Promise<void> {
    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    const emailNormalizado = email.trim().toLowerCase();
    const encontrado = utilizadores.find((u) => u.email === emailNormalizado && u.password === password);

    if (!encontrado) {
      throw new Error('Email ou palavra-passe incorretos.');
    }
    await this.abrirSessao(encontrado);
  }

  async sair(): Promise<void> {
    await this.storage.remover(CHAVE_SESSAO);
    this.utilizadorSignal.set(null);
  }

  /** Funcionalidade de referência: altera o nome, guarda-o e atualiza o ecrã. */
  async atualizarNome(nome: string): Promise<void> {
    const atual = this.utilizadorSignal();
    if (!atual) {
      throw new Error('Não existe sessão iniciada.');
    }

    const atualizado: Utilizador = { ...atual, nome: nome.trim() };
    const utilizadores = await this.storage.obter<Utilizador[]>(CHAVE_UTILIZADORES, []);
    await this.storage.guardar(
      CHAVE_UTILIZADORES,
      utilizadores.map((u) => (u.id === atualizado.id ? atualizado : u)),
    );
    this.utilizadorSignal.set(atualizado);
  }

  private async abrirSessao(utilizador: Utilizador): Promise<void> {
    await this.storage.guardar(CHAVE_SESSAO, utilizador.id);
    this.utilizadorSignal.set(utilizador);
  }
}
