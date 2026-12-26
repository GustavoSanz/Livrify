<p align="left">
  <a href="./README.md"><img src="https://img.shields.io/badge/-Vis%C3%A3o%20Geral-21262d?style=for-the-badge&logo=readme&logoColor=f78166" alt="Aba Visão Geral" /></a>
  <a href="./IA.md"><img src="https://img.shields.io/badge/-IA-161b22?style=for-the-badge&logo=googlegemini&logoColor=9aa4b2" alt="Aba IA" /></a>
</p>

<div align="center">
  <img src="./src/assets/icon/favicon.png" width="110" alt="Livrify" />

  <h1>Livrify</h1>

  <a href="#autores"><img src="https://img.shields.io/badge/ESTG%20%7C%20IPVC-Sistemas%20M%C3%B3veis%20Interativos-8b1d3d?style=for-the-badge&labelColor=1e1e2e" alt="IPVC ESTG" /></a>
  <a href="#arranque"><img src="https://img.shields.io/badge/TP2-Ionic%20%2B%20Angular%20%2B%20Capacitor-6366f1?style=for-the-badge&labelColor=1e1e2e" alt="TP2 Mobile" /></a>

  <p>
    <strong>Biblioteca Digital Interativa com Leitura em Voz Alta, Assistente IA e TextBook Desenhável.</strong><br />
    <em>Lê livros gratuitos ou ficheiros EPUB/TXT em formato contínuo, destaca passagens, desenha anotações à mão livre no Canvas tátil e acompanha o teu progresso no telemóvel ou no browser.</em>
  </p>

  <p>
    <a href="#autores"><img src="https://img.shields.io/badge/-Autores-6366f1?style=for-the-badge" alt="Autores" /></a>
    <a href="#showcase"><img src="https://img.shields.io/badge/-Showcase%20%26%20Figma-F24E1E?style=for-the-badge&logo=figma&logoColor=white" alt="Showcase e Figma" /></a>
    <a href="#funcionalidades"><img src="https://img.shields.io/badge/-Funcionalidades-0f766e?style=for-the-badge" alt="Funcionalidades" /></a>
    <a href="#arquitetura"><img src="https://img.shields.io/badge/-Arquitetura-4169E1?style=for-the-badge" alt="Arquitetura" /></a>
    <a href="#servidor-binaos"><img src="https://img.shields.io/badge/-Servidor%20BinaOS-c81d4e?style=for-the-badge" alt="Servidor BinaOS" /></a>
    <a href="#arranque"><img src="https://img.shields.io/badge/-Execu%C3%A7%C3%A3o%20%26%20APK-339933?style=for-the-badge" alt="Execução e APK" /></a>
    <a href="#ia"><img src="https://img.shields.io/badge/-Declara%C3%A7%C3%A3o%20IA-8E75B2?style=for-the-badge" alt="Declaração IA" /></a>
  </p>

  <p>
    <img src="https://img.shields.io/badge/Ionic-9.0-3880FF?style=for-the-badge&logo=ionic&logoColor=white&labelColor=1e1e2e" alt="Ionic 9" />
    <img src="https://img.shields.io/badge/Angular-22.2-DD0031?style=for-the-badge&logo=angular&logoColor=white&labelColor=1e1e2e" alt="Angular 22" />
    <img src="https://img.shields.io/badge/Capacitor-8.6-119EFF?style=for-the-badge&logo=capacitor&logoColor=white&labelColor=1e1e2e" alt="Capacitor 8" />
    <img src="https://img.shields.io/badge/TypeScript-6.0-3178C6?style=for-the-badge&logo=typescript&logoColor=white&labelColor=1e1e2e" alt="TypeScript" />
    <img src="https://img.shields.io/badge/Node.js-24%20LTS-339933?style=for-the-badge&logo=nodedotjs&logoColor=white&labelColor=1e1e2e" alt="Node.js" />
    <img src="https://img.shields.io/badge/PostgreSQL-16-4169E1?style=for-the-badge&logo=postgresql&logoColor=white&labelColor=1e1e2e" alt="PostgreSQL" />
    <img src="https://img.shields.io/badge/Android-APK-3DDC84?style=for-the-badge&logo=android&logoColor=black&labelColor=1e1e2e" alt="Android APK" />
  </p>
</div>

---

> [!IMPORTANT]
> **Contexto Académico:** Trabalho Prático 2 (**TP2**) desenvolvido no âmbito da unidade curricular de **Sistemas Móveis Interativos (SMINT)** (CTeSP em Desenvolvimento Web e Multimédia - **ESTG / IPVC**, 2026/2027), sob orientação da docente **Valérie Duarte**.
>
> **Projeto Académico (TP2):** Evolução completa do protótipo desenhado no Figma (TP1) para uma aplicação híbrida Web e Android funcional sobre o *Starter SMINT* (Ionic + Angular + Capacitor), com persistência offline local e sincronização opcional em PostgreSQL.

---

<h2 id="autores">👥 Autores e Distribuição de Tarefas</h2>

<div align="center">
  <table>
    <tr>
      <th align="center">Autor</th>
      <th align="center">N.º Aluno</th>
      <th align="left">Principais Responsabilidades</th>
    </tr>
    <tr>
      <td align="center">
        <img src="./src/assets/images/avatar-gustavo-gitea.jpg" width="64" alt="Gustavo Sanz" /><br />
        <strong>Gustavo Sanz</strong>
      </td>
      <td align="center"><code>36640</code></td>
      <td><strong>Programação e Desenvolvimento Full Stack:</strong> implementação completa da aplicação em Angular / Ionic / Capacitor sobre o <em>Starter SMINT</em>, leitor contínuo e importação EPUB/TXT, TextBook com modo de desenho tátil <code>Type | Draw</code> (<code>pad-desenho.component</code>), modo Audiolivro TTS, integração com o servidor BinaOS (PostgreSQL cifrado AES-256-GCM, Piper TTS, Ollama/Gemini) e build Android / distribuição via Stopp-Store.</td>
    </tr>
    <tr>
      <td align="center">
        <img src="https://avatars.githubusercontent.com/u/336518541?v=4" width="64" alt="Sara Andrade" /><br />
        <strong>Sara Andrade</strong>
      </td>
      <td align="center"><code>36265</code></td>
      <td><strong>Design e Prototipagem no Figma:</strong> conceção completa do Design System e protótipo interativo no Figma (<code>TP2_SMINT</code>), definição da identidade visual, paleta de cores, tipografia, ecrãs e User Flows da aplicação.</td>
    </tr>
  </table>
</div>

---

<h2 id="showcase">📸 Showcase, Protótipo Figma e Heurísticas</h2>

<p align="center">
  <a href="https://www.figma.com/design/aUnl76Fw7m53P9C93Q6j3P/TP2_SMINT?node-id=0-1&t=oD9JK2y5cEAqBMlc-1">
    <img src="https://img.shields.io/badge/Figma-Abrir%20Prot%C3%B3tipo%20TP2__SMINT-F24E1E?style=for-the-badge&logo=figma&logoColor=white&labelColor=1e1e2e" alt="Protótipo Figma Livrify" />
  </a>
</p>

<p align="center">
  <img src="./docs/screenshots/inicio.png" width="23%" alt="Ecrã Início Livrify" />
  <img src="./docs/screenshots/biblioteca.png" width="23%" alt="Biblioteca Livrify" />
  <img src="./docs/screenshots/leitor-draw.png" width="23%" alt="Leitor com TextBook Type | Draw" />
  <img src="./docs/screenshots/textbook.png" width="23%" alt="Lista e Esboços no TextBook" />
</p>

> **Nota:** consulta a secção de IA em [`IA.md`](./IA.md) e garante que as capturas de ecrã em `docs/screenshots/` refletem a versão final antes de gerar o `.zip`.
> - **Heurísticas de Nielsen verificadas diretamente na aplicação:**
>   1. **Visibilidade do estado do sistema:** o leitor apresenta progresso contínuo (`tempo · ~min restantes · %`), a Biblioteca destaca os filtros e separadores ativos, o TextBook mostra contadores de minutos/livros/notas e todas as operações dão feedback imediato via `FeedbackService` (`toastRapido`, `sucesso`, `erro`) ou mensagens de estado vazio (ex. `Ainda não abriste nenhum livro.` em `inicio.page.html`).
>   2. **Controlo e liberdade do utilizador:** no painel `Note` (`Type | Draw`), o utilizador pode alternar livremente entre texto e desenho sem perder os traços já desenhados, contando ainda com **Caneta**, **Borracha**, **Desfazer (`Undo`)** e **Limpar** (`pad-desenho.component.html`), além de edição e remoção direta no TextBook.
>   3. **Prevenção de erros e ajuda no diagnóstico:** os formulários reativos (`login`, `registo`, `editar-nome`, `nota-leitura-form`) bloqueiam submissões inválidas com mensagens específicas em português (`mensagemErro` em `core/utils/mensagens-validacao.ts`), e ações destrutivas (eliminar anotação ou libertar espaço de livros em `textbook.page.ts`) exigem diálogo prévio `FeedbackService.confirmar()`.

---

<h2 id="funcionalidades">✨ Funcionalidades Implementadas</h2>

A Livrify reúne num só fluxo a descoberta de livros, leitura contínua personalizável, síntese de voz neuronal e apontamentos escritos ou desenhados à mão, adaptando-se automaticamente ao ecrã do telemóvel.

- **Onboarding e Autenticação (`features/onboarding/`, `features/auth/`):** ecrã inicial de boas-vindas, hub de entrada, login/registo com validação reativa (`Validators` + `mensagens-validacao.ts`), conta demo local via `StorageService` (`Capacitor Preferences`) e suporte opcional a autenticação JWT / Google OAuth no servidor BinaOS.
- **Início (`features/inicio/`):** acesso rápido aos livros lidos recentemente e navegação por autores, séries, etiquetas e formatos.
- **Biblioteca e Catálogo (`features/biblioteca/`):** pesquisa, filtros por estado (*Modernos*, *Completos*, *Todos*) e categorias, vista dedicada por autores (`/autores`, `/autores/:autor`), detalhe da obra (`/livro/:id`) e importação de ficheiros locais (`EPUB`/`TXT`) ou recomendações assistidas por IA (`ia.service.ts`).
- **Leitor Contínuo e Modo Audiolivro (`/ler/:id`):** leitura de capítulos com controlo de tipografia, tempo de leitura diário e reprodução em voz alta via `@capgo/capacitor-speech-synthesis` ou motor neuronal Piper no servidor (`audiolivro.service.ts`).
- **TextBook Interativo - `Type | Draw` (`pad-desenho.component.ts`, `features/textbook/`):** seleção direta de excertos para criar destaques ou apontamentos, alternância entre **nota escrita (`Type`)** e **desenho livre em Canvas tátil (`Draw`)** (`PointerEvent`, 6 cores, caneta/borracha, 3 espessuras, *Undo*, *Limpar* e exportação PNG transparente persistida entre sessões), pesquisa e separadores (`Destaques`, `Notes`, `Estatísticas`, `Espaço`).
- **Perfil e Preferências (`features/perfil/`):** edição de nome (`editar-nome`), estado da ligação ao servidor e verificação de atualizações nativas (`atualizacao.service.ts`).

---

<h2 id="arquitetura">🧩 Arquitetura do Projeto (<code>src/app/</code>)</h2>

O projeto mantém integralmente a separação obrigatória entre **páginas standalone** (`features/`), **estado/lógica reativa** com `signal`/`computed` (`core/services/`), **modelos tipados sem `any`** (`core/models/`) e **persistência multiplataforma** via `StorageService`.

```text
src/app/
├── core/
│   ├── components/
│   │   ├── pad-desenho/        # Canvas tátil Type | Draw (PointerEvent + exportação PNG)
│   │   └── splash-overlay/     # Ecrã de arranque animado
│   ├── guards/
│   │   └── auth.guard.ts       # Proteção de rotas privadas
│   ├── models/                 # livro.model.ts, textbook.model.ts, utilizador.model.ts, ai.model.ts
│   ├── services/               # auth, livros, textbook, audiolivro, ia, api-servidor, atualizacao, feedback, storage
│   └── utils/                  # importador-livro, leitor-texto, pesquisa-livros, mensagens-validacao, proxy-urls
├── features/
│   ├── onboarding/             # boas-vindas
│   ├── auth/                   # auth-hub, login, registo
│   ├── inicio/                 # painel inicial
│   ├── biblioteca/             # library, autores, autor-livros, livro-detalhe, leitor
│   ├── textbook/               # textbook (lista/notas/estatísticas) e nota-leitura-form
│   └── perfil/                 # perfil e editar-nome
├── shell/                      # tabs.page (Início | Biblioteca | TextBook)
└── app.routes.ts               # Rotas lazy standalone (rotas fixas antes das parametrizadas)
```

---

<h2 id="servidor-binaos">🖥️ Integração com Servidor BinaOS (Backend, TTS e Stopp-Store)</h2>

Além do funcionamento autónomo no dispositivo (`StorageService`), a Livrify liga-se opcionalmente ao servidor **`bina-server` (BinaOS)** através do proxy Node (`scripts/livros-proxy.mjs`, contentor `bina-livrify-api` na porta `:11435` / rota pública `/livros/*`) e da base de dados **PostgreSQL 16** (`database/livrify_postgres.sql`).

### Base de Dados PostgreSQL (`database/livrify_postgres.sql`)

| Tabela | Colunas principais | Finalidade |
| :--- | :--- | :--- |
| `utilizadores` | `id`, `nome`, `email`, `password_hash`, `google_sub`, `minutos_hoje`, `segundos_hoje` | Contas, login Google OAuth e contador diário de leitura |
| `livros_utilizador` | `PK (user_id, id)`, `titulo`, `autor`, `pagina_atual`, `capitulos (jsonb)`, `para_ti` | Sincronização da biblioteca e posição exata de leitura |
| `notas_textbook` | `id`, `user_id`, `livro_id`, `citacao`, `comentario`, `desenho_data_url`, `tipo`, `cor`, `dados_cifrados` | Destaques, notas e desenhos Canvas (com suporte a cifragem `AES-256-GCM`) |
| `app_versoes` | `version_code`, `version_name`, `apk_url`, `changelog`, `obrigatoria` | Controlo de versões OTA e catálogo Android |

### Endpoints Proxy (`scripts/livros-proxy.mjs`) e Serviços Integrados

| Área | Rotas / Módulos | Descrição |
| :--- | :--- | :--- |
| **Autenticação e Perfil** | `/api/auth/registar`, `/api/auth/entrar`, `/api/auth/google/*`, `/api/auth/sessao`, `/api/auth/nome`, `/api/perfil/minutos` | Registo/login JWT, Google OAuth e registo de minutos lidos |
| **Biblioteca e TextBook** | `/api/livros`, `/api/livros/lote`, `/api/livros/:id`, `/api/notas`, `/api/notas/lote`, `/api/notas/:id` | Persistência em lote e individual com cifra `AES-256-GCM` para conteúdo sensível |
| **Voz Neuronal (TTS) e IA** | `scripts/piper_worker.py`, `OLLAMA_CHAT_URL` / `OLLAMA_PRIMARY_CHAT_URL`, `ia.service.ts` | Síntese WAV offline via Piper (`bina-livrify-api`) e assistente/recomendações via Ollama / Gemini |
| **Releases APK & Web** | `/api/atualizacoes/ultima`, `/api/atualizacoes/apk`, `scripts/compilar_e_publicar.ps1` | Compilação Android assinada (Release Keystore), publicação automática na **Stopp-Store** e notificação no BinaOS |

<div align="center">
  <a href="https://bina-server.taila8ef3d.ts.net/livrify/"><img src="https://img.shields.io/badge/-Livrify%20Web%20(BinaOS)-c81d4e?style=for-the-badge" alt="Livrify Web" /></a>
  <a href="https://bina-server.taila8ef3d.ts.net/stopp-store/"><img src="https://img.shields.io/badge/-Stopp--Store%20APK-3DDC84?style=for-the-badge&logo=android&logoColor=black" alt="Stopp-Store" /></a>
</div>

---

<h2 id="arranque">🚀 Execução Local, App Android e Preparação da Entrega</h2>

### 1. Arrancar no Navegador (Modo Web / Mobile DevTools)

Requer **Node.js 24 LTS** (`node --version`). Numa cópia limpa do projeto:

```bash
npm install
npm start
```

Abrir **http://localhost:4200** e ativar o modo de dispositivo móvel nas Ferramentas de Programador (**F12**).
- **Conta demo local:** `demo@ctesp.pt` / `demo1234` (também é possível criar conta nova em `/registo`).

### 2. Gerar e Testar a App Android Nativa (Capacitor)

```bash
# Sincronizar www/ e abrir Android Studio
npm run mobile:android

# Build + publicação assinada para a Stopp-Store (ambiente Windows + Dell)
.\scripts\compilar_e_publicar.ps1 -BumpVersion -Changelog "Descrição da atualização"
```

### 3. Checklist Antes de Submeter o `.zip` no Moodle

- Confirmar o nome padrão do ficheiro: `TP2_SMINT_<NUMERO_ALUNO_1>_<NUMERO_ALUNO_2>[...].zip`
- Apagar `node_modules/`, `www/` e `.angular/` *(as pastas `android/` e `ios/` também podem ser omitidas)*
- Manter `package.json`, `package-lock.json`, `IA.md`, o código `src/` e as capturas do Figma
- Testar num diretório limpo que `npm install && npm start` arranca sem erros

---

<h2 id="ia">🤖 Declaração de Uso de Inteligência Artificial</h2>

Em conformidade com a secção *Utilização de Inteligência Artificial* do enunciado de **TP2 · SMINT**, todo o apoio de ferramentas de IA encontra-se detalhado em **[`IA.md`](./IA.md)**.

<p align="left">
  <img src="https://img.shields.io/badge/Google_Antigravity-Gemini%20(Pago)-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white&labelColor=1e1e2e" alt="Google Antigravity Gemini Pago" />
  <img src="https://img.shields.io/badge/Google_Gemini-Vers%C3%A3o%20Gratuita-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white&labelColor=1e1e2e" alt="Google Gemini Gratuito" />
</p>

- **Ferramentas utilizadas pelo grupo:** **Google Gemini** exclusivamente - conta paga/Antigravity (Gustavo Sanz) e versão gratuita do Gemini (Sara Andrade), sem recurso a outras plataformas de IA.
- **Resumo da utilização:** Todo o apoio foi usado na estruturação de componentes standalone e serviços reativos (`PadDesenhoComponent`, leitor contínuo e `LivrosService`), na integração do backend PostgreSQL cifrado com Piper TTS/Ollama, nos ajustes visuais alinhados ao Figma e na revisão da documentação técnica (`README.md` e `IA.md`), tendo todo o código sido compreendido, adaptado e validado pelos autores.

---

<div align="center">
  <p align="center">
    <a href="https://bina-server.taila8ef3d.ts.net/livrify/"><img src="./src/assets/images/logo-binaos.jpg" width="130" alt="BinaOS Logo" /></a>
    &nbsp;&nbsp;&nbsp;&nbsp;
    <img src="./src/assets/images/logo-kali-a51.jpg" width="130" alt="Kali A51 Logo" />
  </p>

  <p align="center">
    <strong>Infraestrutura BinaOS Core | Segurança e Perímetro Kali A51</strong><br />
    <sub>Servidor Dell | PostgreSQL 16 | Piper TTS | Stopp-Store | Sentinel Watchdog | Tailscale Funnel | Cifragem AES-256-GCM</sub>
  </p>

  <p align="center">
    <a href="https://bina-server.taila8ef3d.ts.net/livrify/"><img src="https://img.shields.io/badge/BinaOS-livrify--api-c81d4e?style=for-the-badge&labelColor=14080e" alt="BinaOS livrify-api" /></a>
    <img src="https://img.shields.io/badge/Kali%20A51-Protegido-0f766e?style=for-the-badge&labelColor=14080e" alt="Kali A51 Protegido" />
  </p>
</div>

