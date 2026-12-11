import { Injectable } from '@angular/core';
import { Preferences } from '@capacitor/preferences';

/**
 * Guarda e lê dados que sobrevivem ao fecho da aplicação.
 *
 * No navegador usa o localStorage; no Android e no iOS usa o armazenamento nativo.
 * O código das páginas é igual nos dois casos. Os valores são guardados como JSON.
 */
@Injectable({ providedIn: 'root' })
export class StorageService {
  async obter<T>(chave: string, valorPorDefeito: T): Promise<T> {
    const { value } = await Preferences.get({ key: chave });
    if (value === null) {
      return valorPorDefeito;
    }
    try {
      return JSON.parse(value) as T;
    } catch {
      return valorPorDefeito;
    }
  }

  async guardar<T>(chave: string, valor: T): Promise<void> {
    await Preferences.set({ key: chave, value: JSON.stringify(valor) });
  }

  async remover(chave: string): Promise<void> {
    await Preferences.remove({ key: chave });
  }
}
