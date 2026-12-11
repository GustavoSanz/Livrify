import { AbstractControl } from '@angular/forms';

/**
 * Devolve a mensagem de erro de um campo, ou uma string vazia se o campo for válido
 * ou ainda não tiver sido tocado. Acrescenta aqui os validadores que a tua app usar.
 */
export function mensagemErro(controlo: AbstractControl | null, nomeCampo: string): string {
  if (!controlo || !controlo.invalid || !(controlo.touched || controlo.dirty)) {
    return '';
  }

  const erros = controlo.errors ?? {};
  if (erros['required']) {
    return `${nomeCampo}: campo obrigatório.`;
  }
  if (erros['email']) {
    return 'Escreve um email válido.';
  }
  if (erros['minlength']) {
    return `${nomeCampo}: mínimo de ${erros['minlength'].requiredLength} caracteres.`;
  }
  if (erros['maxlength']) {
    return `${nomeCampo}: máximo de ${erros['maxlength'].requiredLength} caracteres.`;
  }
  if (erros['pattern']) {
    return `${nomeCampo}: não pode ficar só com espaços.`;
  }
  return `${nomeCampo}: valor inválido.`;
}
