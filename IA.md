<p align="left">
  <a href="./README.md"><img src="https://img.shields.io/badge/-Vis%C3%A3o%20Geral-161b22?style=for-the-badge&logo=readme&logoColor=9aa4b2" alt="Aba Visão Geral" /></a>
  <a href="./IA.md"><img src="https://img.shields.io/badge/-IA-21262d?style=for-the-badge&logo=googlegemini&logoColor=c4b5fd" alt="Aba IA" /></a>
</p>

# Declaração e Registo de Utilização de Inteligência Artificial (IA)

**Unidade Curricular:** Sistemas Móveis Interativos (SMINT) - TP2 (2026/2027)
**Projeto:** Livrify (`pt.livrify.virtualbooks.app`)
**Autores:** Gustavo Sanz (`36640`) e Sara Andrade (`36265`)

---

## 1. Ferramentas e Modelos Utilizados

<p align="left">
  <img src="https://img.shields.io/badge/Google_Antigravity-Gemini%20(Pago)-8E75B2?style=for-the-badge&logo=googlegemini&logoColor=white&labelColor=1e1e2e" alt="Google Antigravity Gemini Pago" />
  <img src="https://img.shields.io/badge/Google_Gemini-Vers%C3%A3o%20Gratuita-4285F4?style=for-the-badge&logo=googlegemini&logoColor=white&labelColor=1e1e2e" alt="Google Gemini Gratuito" />
</p>

| Ferramenta / Plataforma | Plano / LLM | Elemento / Contexto de Utilização |
| :--- | :--- | :--- |
| **Google Antigravity** | **Google Gemini (Versão Paga)** | **Gustavo Sanz (`36640`)** - desenvolvimento assistido em Angular/Ionic, implementação do modo de desenho `Type \| Draw`, integração PostgreSQL/BinaOS (Piper TTS, Ollama), assinatura Android/Stopp-Store e verificação no navegador |
| **Google Gemini** | **Google Gemini (Versão Gratuita)** | **Sara Andrade (`36265`)** - design e prototipagem no Figma (`TP2_SMINT`), apoio na definição visual dos ecrãs/fluxos e revisão de textos usando a versão gratuita do Google Gemini |

*Nota: não foram utilizadas quaisquer outras ferramentas externas de IA além do Google Gemini.*

---

## 2. Registo do que Foi Pedido, Conteúdos Gerados e Aplicação

| Área do Projeto | O que foi pedido à IA | Conteúdo gerado e como foi usado / adaptado |
| :--- | :--- | :--- |
| **TextBook & Anotação em Tela (`Type \| Draw`)** | Adicionar uma segunda forma de anotar livros no leitor e no formulário de notas através de desenho à mão livre alinhado ao protótipo do Figma | Gerou o componente standalone `PadDesenhoComponent` (`src/app/core/components/pad-desenho/`) baseado em `PointerEvent`, paleta de 6 tintas, borracha, *Undo* e exportação PNG transparente (`desenhoDataUrl`), integrado em `leitor.page`, `textbook.page`, `nota-leitura-form.page` e `textbook.service`. |
| **Persistência PostgreSQL & Segurança** | Guardar também os desenhos Canvas na base de dados e cifrar o conteúdo no proxy Node | Atualizou `database/livrify_postgres.sql` (`desenho_data_url`) e `scripts/livros-proxy.mjs` (cifragem `AES-256-GCM` partilhada com o texto/comentário das notas). |
| **Leitor, TTS Neuronal e Recomendações IA** | Integrar o leitor contínuo de capítulos com controlo de tipografia, síntese de voz neuronal Piper TTS offline e recomendações reais de livros via Ollama / Gemini | Implementação do serviço `audiolivro.service.ts`, do worker `scripts/piper_worker.py` no contentor `bina-livrify-api` e de `ia.service.ts` para recomendações e explicação/resumo/tradução de excertos sem obras inventadas. |
| **Empacotamento Android APK & Stopp-Store** | Configurar assinatura Release e automatizar a publicação de APKs no servidor BinaOS | Configuração de assinatura Release em `android/app/build.gradle` + script `scripts/compilar_e_publicar.ps1` integrado na Stopp-Store. |
| **Documentação (`README.md` & `IA.md`)** | Estruturar o guia do projeto, capturas reais da app e transparência académica | Esqueleto modular no `README.md` com badges, tabelas da arquitetura/BD e este registo (`IA.md`). |

---

## 3. Verificação, Adaptações e Reflexão do Grupo (Defesa)

Todo o código produzido ou sugerido por IA foi revisto, adaptado às regras arquiteturais do **Starter SMINT** (`core/` separado de `features/`, `StorageService`, interfaces sem `any`, formulários reativos e compatibilidade Capacitor) e validado com:
- `npx tsc --noEmit` (zero erros de tipagem TypeScript);
- `npx ng build` (compilação limpa para produção);
- Testes interativos no navegador em modo mobile (`390×844` / `412×917`) e em dispositivo Android (APK Release), validando a persistência após recarregar/reabrir a aplicação.

> **Reflexão técnica do grupo:** Optámos por manter `core/` estritamente separado das páginas standalone em `features/`, usando `StorageService` (`Capacitor Preferences`) como base offline-first e sincronizando por camadas opcionais com PostgreSQL (`livros-proxy.mjs`). Numa próxima iteração, seria interessante guardar os traços do Canvas (`PadDesenhoComponent`) em formato vetorial além do PNG transparente (reduzindo o peso em base de dados e permitindo editar traços antigos após guardar) e acrescentar testes unitários automatizados para os serviços principais.
