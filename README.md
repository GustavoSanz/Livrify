# Starter SMINT — projeto base para o trabalho prático final

**CTeSP · Sistemas Móveis Interativos · 2026/2027**

Este projeto (**Ionic + Angular + Capacitor**) é o ponto de partida do TP2. Já traz
a estrutura da aplicação, o início de sessão, o armazenamento no dispositivo, **uma
funcionalidade completa de referência** (*Editar nome*) e o comando que gera a aplicação
para Android e iOS. Vocês **implementam os ecrãs e fluxos que desenharam no Figma (TP1)
por cima desta base**, seguindo as regras da secção 3.

> **Como usar:** trabalha sempre a partir desta pasta: não crias um projeto novo.
> Apaga ou substitui livremente o código de exemplo que não precisares.

## 1. Arrancar

Precisas de **Node.js 24 LTS** (`node --version`). Depois, na pasta do projeto:

```bash
npm install
npm start
```

O `npm install` descarrega as dependências e pode atualizar o `package-lock.json`: é normal.

Abre **http://localhost:4200**. No navegador, abre as ferramentas de programador
(F12) e ativa o **modo de dispositivo móvel** para veres a aplicação como num telemóvel.

**Conta demo:** `demo@ctesp.pt` / `demo1234`. Também podes criar uma conta nova.

Para parar, usa **Ctrl+C**. Se `npm install` falhar com erro de versão, confirma a versão do Node.js.

## 2. O que já funciona

| Funcionalidade | Onde está |
| --- | --- |
| Criar conta, entrar e terminar sessão (**só local**, sem servidor) | `features/auth/`, `core/services/auth.service.ts` |
| Bloquear páginas a quem não iniciou sessão | `core/guards/auth.guard.ts`, `app.routes.ts` |
| Barra de separadores (Início, Notas, Perfil) | `shell/tabs.page.*` |
| **Referência 1 — formulário simples: Editar nome** (validação, guardar, mensagem) | `features/perfil/editar-nome/` |
| **Referência 2 — lista completa: Notas** (criar, ver detalhe, editar, eliminar com confirmação, filtro, estado vazio) | `features/notas/`, `core/services/notas.service.ts` |
| Guardar dados que continuam lá depois de fechar a app | `core/services/storage.service.ts` |
| Mensagens ao utilizador (toast de sucesso, alerta de erro) | `core/services/feedback.service.ts` |
| Mensagens de erro de formulários em português | `core/utils/mensagens-validacao.ts` |
| Cores e tipo de letra da aplicação | `theme/variables.scss` |

> **Aviso:** as palavras-passe ficam guardadas em texto simples no dispositivo. O foco desta
> UC é o **desenvolvimento web** da aplicação. A persistência de dados em profundidade e a
> segurança (autenticação, cifragem, servidores) são outros assuntos e **não fazem parte desta
> UC**. Numa aplicação a sério, o início de sessão é feito por um servidor.

## 3. Regras do projeto (obrigatórias)

Estas regras mantêm todos os trabalhos com a mesma arquitetura e facilitam a avaliação.

1. **Trabalha sobre esta base.** Mantém a estrutura `core/`, `features/` e `shell/`.
2. **Uma pasta por funcionalidade** em `features/`. As páginas são *standalone* e registadas em
   `app.routes.ts` com carregamento por rota (`loadComponent`), como nos exemplos.
3. **Páginas e serviços separados.** A página mostra dados e reage aos cliques; os dados e a lógica
   ficam num serviço em `core/services/`.
4. **Os dados são guardados através do `StorageService`**, nunca diretamente no `localStorage`.
5. **Modelos como interfaces** em `core/models/`. Evita `any`.
6. **Formulários reativos** com `Validators`, e mensagens de erro pela função `mensagemErro` (acrescenta-lhe os teus casos).
7. **Feedback ao utilizador pelo `FeedbackService`** (toast de sucesso, alerta de erro) e mensagem quando uma lista está vazia.
8. **Cores e tipo de letra em `theme/variables.scss`**, em vez de valores repetidos pelas páginas.
9. **Componentes Ionic** (`ion-*`), e **nada que só funcione no navegador** (por exemplo `window.alert`):
   a aplicação tem de funcionar também como app nativa (ver secção 9).
10. **Todos os ecrãs do teu Figma** (dos fluxos do TP1 escolhidos) têm de existir na aplicação, ligados como no Figma.

## 4. Estrutura

```text
src/app/
├── core/                 ← partilhado por toda a app
│   ├── models/           ← o formato dos dados (interfaces)
│   ├── services/         ← lógica e dados (guardar, ler, autenticação, mensagens)
│   ├── guards/           ← regras de acesso às páginas
│   └── utils/            ← funções de apoio
├── features/             ← uma pasta por funcionalidade — AQUI é que trabalhas
│   ├── auth/             ← login e registo
│   ├── inicio/           ← página inicial (exemplo; substitui-a)
│   ├── notas/            ← lista de notas: criar, ver, editar, eliminar (referência para listas)
│   └── perfil/           ← perfil + editar nome (referência para um formulário simples)
├── shell/                ← barra de separadores
├── app.routes.ts         ← lista de páginas e os seus endereços
└── app.component.*       ← raiz da aplicação
```

**A regra principal:** a **página** mostra dados e reage aos cliques; o **serviço**
guarda e calcula. A página `editar-nome` não sabe como o nome é gravado: pede-o ao `AuthService`.
Se mantiveres esta separação, o código fica mais simples de testar e de explicar na defesa.

## 5. Seguir o exemplo: do ecrã aos dados guardados

Abre `features/perfil/editar-nome/editar-nome.page.ts` e segue o caminho:

1. O **formulário** tem regras (`Validators.required`, `minLength`, `maxLength`).
2. Se for inválido, `erro()` devolve a mensagem que aparece por baixo do campo.
3. Se for válido, `guardar()` chama `auth.atualizarNome(...)`.
4. O serviço grava no `StorageService` e atualiza o estado da aplicação.
5. Aparece um **toast** de sucesso e volta-se ao perfil. Se algo falhar, aparece um **alerta**.
6. Fecha e volta a abrir a aplicação: o nome alterado continua lá.

Estes seis passos são o padrão para **todas** as funcionalidades que vais criar.

### A lista de Notas: o que aprender com ela

Abre o separador **Notas** na aplicação e experimenta tudo. Depois lê o código pela ordem seguinte.

| Ficheiro | O que mostra |
| --- | --- |
| `core/models/nota.model.ts` | Uma **interface** TypeScript descreve os dados. `NotaDados` são só os campos que o utilizador preenche. |
| `core/services/notas.service.ts` | **Signals e `async`**: o estado vive num `signal`; `computed` ordena as notas; cada função `async` grava no `StorageService` e atualiza o signal, e os ecrãs atualizam-se sozinhos. A chave inclui o `id` do utilizador: cada conta tem as suas notas. |
| `features/notas/notas/` | **Lista**: `@for` desenha as notas; `computed` aplica o filtro (Todas / Importantes); `@if` mostra o **estado vazio**; `ionViewWillEnter` recarrega os dados sempre que o ecrã aparece. |
| `features/notas/nota-detalhe/` | **Rota com parâmetro** (`/notas/:id`): o `id` do endereço chega à página por `input()`. Eliminar pede **confirmação** (`feedback.confirmar`). Se a nota não existir, mostra uma mensagem. |
| `features/notas/nota-form/` | **Um formulário, dois modos**: criar (`/notas/nova`) ou editar (`/notas/:id/editar`). Em modo de edição, o formulário é preenchido com a nota. |
| `app.routes.ts` | As rotas fixas (`notas/nova`) vêm **antes** das rotas com parâmetro (`notas/:id`). |

Conceitos que vais encontrar:

- **`signal`**: uma caixa com um valor que o Angular vigia. Lê-se com `()`, por exemplo `notas()`. Quando muda, tudo o que o lê atualiza.
- **`computed`**: um valor calculado a partir de signals; recalcula sozinho.
- **`async` / `await`**: guardar e ler no dispositivo leva algum tempo. `await` espera pelo resultado sem bloquear a aplicação.
- **`try / catch`**: se algo falhar, mostra-se um alerta ao utilizador em vez de deixar a app a «não fazer nada».

## 6. Acrescentar a tua funcionalidade

**Copia o padrão das Notas.** Quase todas as aplicações têm uma lista de «coisas» (receitas, treinos, locais, cartas
de estudo…): o que muda é o **nome** e os **campos**. Passo a passo, para uma aplicação de receitas:

1. **Modelo** — copia `core/models/nota.model.ts` para `receita.model.ts` e muda os campos
   (`titulo`, `porcoes`, `ingredientes`…).
2. **Serviço** — copia `core/services/notas.service.ts` para `receitas.service.ts`. Muda os nomes e a chave
   de armazenamento (`` `receitas-${utilizador.id}` ``).
3. **Páginas** — copia a pasta `features/notas/` para `features/receitas/` e adapta os campos dos formulários,
   as validações e os textos.
4. **Rotas** — em `app.routes.ts`, copia as rotas das notas e muda os nomes e os `path`.
5. **Separador** — se a lista for um separador, acrescenta um `ion-tab-button` em `shell/tabs.page.html`
   (o valor de `tab` é igual ao `path` da rota) e regista o ícone em `tabs.page.ts`
   (ícones em [ionic.io/ionicons](https://ionic.io/ionicons)).
6. **Apaga o que não usas** (as Notas, se não fizerem parte da tua aplicação).

Copiar não é fazer batota: é o objetivo da base. Mas tens de **perceber** o que copiaste e de o explicar na defesa.
O que torna o teu trabalho teu são os **ecrãs do teu Figma**, a **funcionalidade específica** e a **complexidade** que acrescentares.

Não precisas de seguir esta estrutura à letra. Precisas de manter o código organizado e de o saberes explicar.

## 7. Adaptar o design do Figma

1. Em `theme/variables.scss`, troca a **cor principal** e o **tipo de letra** pelos do teu Figma.
   Há uma ligação para um gerador que calcula as variações da cor.
2. Para estilos de uma só página, usa o `.scss` dessa página. Para estilos de toda a app, `global.scss`.
3. Usa os componentes Ionic ([ionicframework.com/docs/components](https://ionicframework.com/docs/components))
   antes de criares os teus: já têm o comportamento certo para telemóvel.
4. O modo escuro já funciona com o do sistema. Testa os teus ecrãs nos dois modos.
5. Os tamanhos dos campos e dos botões, e o espaço entre eles, vêm de classes em `global.scss`:
   `.conteudo-estreito` (largura máxima do conteúdo), `.campo` (um campo de formulário com a sua mensagem de erro)
   e `.acoes` (botões lado a lado, com espaço). Usa-as nas tuas páginas, como nos exemplos, e ajusta os valores ao teu Figma.

## 8. Guardar dados e ver o que está guardado

`StorageService` usa o **Capacitor Preferences**: no navegador grava no *localStorage* e, no
Android/iOS, no armazenamento nativo. Serve para listas pequenas (dezenas de registos).

Para ver os dados no navegador: **F12 → Application → Local Storage → localhost:4200**.
As chaves começam por `CapacitorStorage.`. Para recomeçar do zero, apaga-as ou
usa uma janela anónima.

## 9. Correr no telemóvel (Android e iOS)

A mesma aplicação corre no **navegador** e como **app nativa**, graças ao [Capacitor](https://capacitorjs.com/docs).
Já está configurado (`capacitor.config.ts`) e há um comando que faz tudo por ti:

| Quero... | Comando | Precisas de |
| --- | --- | --- |
| Gerar a app **Android** | `npm run mobile:android` | [Android Studio](https://developer.android.com/studio) |
| Gerar a app **iOS** | `npm run mobile:ios` | Um Mac com Xcode |

O comando compila a aplicação, cria a pasta nativa (`android/` ou `ios/`, só da primeira vez), sincroniza o
código e abre o Android Studio ou o Xcode. **Sempre que mudares o código, volta a executar o mesmo comando.**

> Sem Android Studio nem Mac? **Não faz mal:** a aplicação é sempre demonstrada no navegador.
> Mesmo assim, o código tem de respeitar a regra 9 para poder correr no telemóvel.

### 9.1 Instalar as ferramentas (uma só vez)

- **Android (Windows, macOS ou Linux):** instala o [Android Studio](https://developer.android.com/studio) e abre-o uma vez
  para completar o assistente inicial (descarrega o SDK do Android). Já inclui o Java necessário.
- **iOS (só macOS):** instala o **Xcode** pela App Store (o Capacitor 8 pede o Xcode 26 ou mais recente) e executa
  `xcode-select --install` no terminal.
- Lista completa e atualizada de requisitos: [Capacitor — Environment Setup](https://capacitorjs.com/docs/getting-started/environment-setup).
- Se algo falhar, executa `npx cap doctor`: diagnostica o que falta no teu computador.

### 9.2 Testar num telemóvel Android (com cabo)

1. No telemóvel, ativa as **Opções de programador** e a **Depuração USB**
   ([como fazer](https://developer.android.com/studio/debug/dev-options)).
2. Liga o telemóvel ao computador por cabo e aceita o pedido «Permitir depuração USB».
3. Executa `npm run mobile:android`. O Android Studio abre: **espera que o Gradle termine de sincronizar** (barra de progresso em baixo).
4. Escolhe o teu telemóvel na barra superior e carrega em **Run ▶**. A app instala-se e abre no telemóvel
   ([guia oficial](https://developer.android.com/studio/run/device)).

### 9.3 Testar num telemóvel Android (sem cabo, com ficheiro .apk)

1. No Android Studio: **Build → Generate App Bundles or APKs → Generate APKs**
   (em versões mais antigas: *Build → Build Bundle(s) / APK(s) → Build APK(s)*).
2. Quando terminar, carrega em **locate** para abrir a pasta com o ficheiro `app-debug.apk`.
3. Envia o `.apk` para o telemóvel (email, Drive, cabo…), abre-o e permite a instalação de «fontes desconhecidas» quando pedido.

### 9.4 Não tenho telemóvel Android: usar o emulador

No Android Studio, abre o **Device Manager**, cria um telemóvel virtual e carrega em **Run ▶**
([guia oficial](https://developer.android.com/studio/run/managing-avds)). Num Mac, o Xcode tem o seu simulador de iPhone.

### 9.5 Testar num iPhone (só com Mac)

1. Executa `npm run mobile:ios`. O Xcode abre.
2. Em **Xcode → Settings → Accounts**, adiciona a tua **conta Apple** (a gratuita chega).
3. Seleciona o projeto **App** → separador **Signing & Capabilities** → escolhe a tua conta em **Team**.
   Se o Xcode se queixar, muda o *Bundle Identifier* para um nome único (por exemplo `pt.ctesp.teunome.app`).
4. Liga o iPhone ao Mac por cabo e ativa o **Modo de programador** no iPhone (*Definições → Privacidade e segurança → Modo de programador*).
5. Escolhe o teu iPhone na barra superior do Xcode e carrega em **Run ▶**
   ([guia oficial](https://developer.apple.com/documentation/xcode/running-your-app-in-simulator-or-on-a-device)).
6. Na primeira vez, no iPhone: *Definições → Geral → VPN e gestão de dispositivos* → confia no teu perfil.

Com a conta gratuita, a app deixa de abrir ao fim de **7 dias**: basta voltar a carregar em Run.

### 9.6 Notas

- Altera o `appId` e o `appName` em `capacitor.config.ts` **antes** de gerares a app nativa pela primeira vez.
- As pastas `android/` e `ios/` são geradas: não precisas de editar o código nativo.
- Se mudares o código e a app nativa não mostrar a alteração, volta a executar `npm run mobile:android` (ou `mobile:ios`).
- Documentação: [Capacitor Android](https://capacitorjs.com/docs/android) · [Capacitor iOS](https://capacitorjs.com/docs/ios) ·
  [Capacitor — fluxo de trabalho](https://capacitorjs.com/docs/basics/workflow).

## 10. Entrega

- Entrega o projeto num `.zip`, **sem** `node_modules/`, `www/` e `.angular/`.
- As pastas `android/` e `ios/` também podem ser omitidas: são geradas pelo comando da secção 9.
- Se usares Git (recomendado), faz *commits* pequenos e com mensagens claras
  (`Adiciona formulário de receita`). Usar o GitHub é opcional.
- Antes de entregar, numa pasta limpa, confirma que `npm install` e `npm start` funcionam.

## 11.Autores
- Sara Andrade (36265)
- Gustavo Sanz (36640)
## 12. Documentação para consultar

- [Ionic com Angular](https://ionicframework.com/docs/angular/overview) e [componentes](https://ionicframework.com/docs/components)
- [Formulários reativos (Angular)](https://angular.dev/guide/forms/reactive-forms)
- [Rotas (Angular)](https://angular.dev/guide/routing)
- [Capacitor Preferences](https://capacitorjs.com/docs/apis/preferences)
- [Capacitor — primeiros passos](https://capacitorjs.com/docs/getting-started)
