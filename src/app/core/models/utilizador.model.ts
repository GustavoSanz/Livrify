export interface Utilizador {
  id: string;
  nome: string;
  email: string;
  // ATENÇÃO: guardar a palavra-passe em texto simples serve apenas para esta demonstração local.
  // Numa aplicação real, a autenticação é feita por um servidor e a palavra-passe nunca é guardada assim.
  password: string;
}
