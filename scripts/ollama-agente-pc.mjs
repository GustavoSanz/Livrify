import crypto from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFile, spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const PASTA_AGENTE = process.env.OLLAMA_AGENT_HOME || path.dirname(fileURLToPath(import.meta.url));
const PASTA_OLLAMA = process.env.OLLAMA_AGENT_DIR || 'E:\\Ollama';
const FICHEIRO_CONFIG = process.env.OLLAMA_AGENT_CONFIG || path.join(PASTA_AGENTE, '.bina-agente.json');
const FICHEIRO_LOG = path.join(PASTA_AGENTE, 'ollama-agente.log');

function carregarConfig() {
  let deFicheiro = {};
  try {
    if (fs.existsSync(FICHEIRO_CONFIG)) {
      const bruto = fs.readFileSync(FICHEIRO_CONFIG, 'utf8').replace(/^\uFEFF/, '');
      deFicheiro = JSON.parse(bruto);
    }
  } catch (erro) {
    registarLog(`Aviso ao ler ${FICHEIRO_CONFIG}: ${erro.message}`);
  }

  return {
    port: Number(process.env.OLLAMA_AGENT_PORT || deFicheiro.port || 11436),
    host: (process.env.OLLAMA_AGENT_HOST || deFicheiro.host || '0.0.0.0').trim(),
    ollamaExe: (process.env.OLLAMA_EXE || deFicheiro.ollamaExe || path.join(PASTA_OLLAMA, 'ollama.exe')).trim(),
    ollamaModels: (process.env.OLLAMA_MODELS || deFicheiro.ollamaModels || path.join(PASTA_OLLAMA, 'models')).trim(),
    ollamaPort: Number(process.env.OLLAMA_PORT || deFicheiro.ollamaPort || 11434),
    idleShutdownMs: Number(process.env.OLLAMA_IDLE_SHUTDOWN_MS || deFicheiro.idleShutdownMs || 5 * 60 * 1000),
    keepAlive: (process.env.OLLAMA_KEEP_ALIVE || deFicheiro.keepAlive || '3m').trim(),
    token: (process.env.OLLAMA_AGENT_TOKEN || deFicheiro.token || '').trim(),
    allowedIps: Array.isArray(deFicheiro.allowedIps) && deFicheiro.allowedIps.length > 0
      ? deFicheiro.allowedIps.map((ip) => normalizarIp(ip))
      : ['127.0.0.1', '::1', '100.101.74.106'],
  };
}

function normalizarIp(ip) {
  const limpo = String(ip || '').trim();
  return limpo.startsWith('::ffff:') ? limpo.slice(7) : limpo;
}

function registarLog(msg) {
  const linha = `[${new Date().toISOString()}] ${msg}\n`;
  try {
    if (fs.existsSync(FICHEIRO_LOG) && fs.statSync(FICHEIRO_LOG).size > 512 * 1024) {
      const cauda = fs.readFileSync(FICHEIRO_LOG, 'utf8').slice(-128 * 1024);
      fs.writeFileSync(FICHEIRO_LOG, cauda, 'utf8');
    }
    fs.appendFileSync(FICHEIRO_LOG, linha, 'utf8');
  } catch {
    // ignora falha de escrita de log
  }
}

const cfg = carregarConfig();

let processoGerido = null;
let promessaArranque = null;
let requisicoesAtivas = 0;
let ultimaAtividadeMs = 0;
let timerInatividade = null;

function tokenValido(cabecalho) {
  if (!cfg.token) return false;
  const recebido = Buffer.from(String(cabecalho || ''), 'utf8');
  const esperado = Buffer.from(cfg.token, 'utf8');
  if (recebido.length !== esperado.length) return false;
  return crypto.timingSafeEqual(recebido, esperado);
}

function ipAutorizado(remoteAddress) {
  const ip = normalizarIp(remoteAddress);
  return cfg.allowedIps.includes(ip);
}

async function estaOllamaPronto() {
  try {
    const res = await fetch(`http://127.0.0.1:${cfg.ollamaPort}/api/tags`, {
      signal: AbortSignal.timeout(1200),
    });
    return res.ok;
  } catch {
    return false;
  }
}

function encerrarProcessoArvore(pid) {
  return new Promise((resolve) => {
    if (!pid) {
      resolve();
      return;
    }
    execFile('taskkill.exe', ['/PID', String(pid), '/T', '/F'], { windowsHide: true }, () => {
      resolve();
    });
  });
}

function reagendarFechoOcioso() {
  if (timerInatividade) {
    clearTimeout(timerInatividade);
    timerInatividade = null;
  }
  if (!processoGerido || requisicoesAtivas > 0) {
    return;
  }
  const decorrido = Date.now() - ultimaAtividadeMs;
  const espera = Math.max(10000, cfg.idleShutdownMs - decorrido);

  timerInatividade = setTimeout(async () => {
    timerInatividade = null;
    if (!processoGerido || requisicoesAtivas > 0) {
      return;
    }
    if (Date.now() - ultimaAtividadeMs < cfg.idleShutdownMs - 1000) {
      reagendarFechoOcioso();
      return;
    }
    const alvoPid = processoGerido.pid;
    processoGerido = null;
    registarLog(`A encerrar ollama.exe (PID ${alvoPid}) após ${Math.round(cfg.idleShutdownMs / 1000)}s de inatividade.`);
    await encerrarProcessoArvore(alvoPid);
  }, espera);
}

async function garantirOllamaAtivo() {
  if (await estaOllamaPronto()) {
    return;
  }
  if (promessaArranque) {
    return promessaArranque;
  }

  promessaArranque = (async () => {
    if (!fs.existsSync(cfg.ollamaExe)) {
      throw new Error(`Executável Ollama não encontrado em ${cfg.ollamaExe}`);
    }

    registarLog(`A iniciar ${cfg.ollamaExe} serve sob demanda (modelos: ${cfg.ollamaModels})...`);
    const filho = spawn(cfg.ollamaExe, ['serve'], {
      windowsHide: true,
      detached: false,
      stdio: 'ignore',
      env: {
        ...process.env,
        OLLAMA_MODELS: cfg.ollamaModels,
        OLLAMA_HOST: `127.0.0.1:${cfg.ollamaPort}`,
        OLLAMA_ORIGINS: '*',
        OLLAMA_KEEP_ALIVE: cfg.keepAlive,
        OLLAMA_FLASH_ATTENTION: '1',
      },
    });

    processoGerido = filho;
    filho.once('exit', (codigo) => {
      if (processoGerido === filho) {
        processoGerido = null;
      }
      registarLog(`ollama.exe terminou (código ${codigo ?? 'desconhecido'}).`);
    });

    const limite = Date.now() + 45000;
    while (Date.now() < limite) {
      if (!processoGerido) {
        throw new Error('ollama.exe fechou durante o arranque.');
      }
      if (await estaOllamaPronto()) {
        registarLog(`ollama.exe pronto em 127.0.0.1:${cfg.ollamaPort} (PID ${filho.pid}).`);
        return;
      }
      await new Promise((r) => setTimeout(r, 250));
    }

    throw new Error('Timeout ao aguardar o arranque do ollama.exe.');
  })().finally(() => {
    promessaArranque = null;
  });

  return promessaArranque;
}

function lerCorpo(req, limiteBytes = 2 * 1024 * 1024) {
  return new Promise((resolve, reject) => {
    const blocos = [];
    let total = 0;
    req.on('data', (chunk) => {
      total += chunk.length;
      if (total > limiteBytes) {
        reject(new Error('Pedido demasiado grande.'));
        req.destroy();
        return;
      }
      blocos.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(blocos)));
    req.on('error', reject);
  });
}

function responderJson(res, status, dados) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(dados));
}

function ssdOllamaDisponivel() {
  return fs.existsSync(cfg.ollamaExe) && fs.existsSync(cfg.ollamaModels);
}

const servidor = http.createServer(async (req, res) => {
  const ip = normalizarIp(req.socket.remoteAddress);
  if (!ipAutorizado(ip)) {
    registarLog(`Ligação bloqueada de IP não autorizado: ${ip}`);
    responderJson(res, 403, { erro: 'IP não autorizado.' });
    return;
  }
  if (!tokenValido(req.headers['x-ollama-token'])) {
    registarLog(`Token inválido vindo de ${ip} para ${req.url}`);
    responderJson(res, 401, { erro: 'Token inválido.' });
    return;
  }

  const url = (req.url || '').split('?')[0];

  if (req.method === 'GET' && url === '/health') {
    const ssdLigado = ssdOllamaDisponivel();
    const ativo = ssdLigado ? await estaOllamaPronto() : false;
    responderJson(res, ssdLigado ? 200 : 503, {
      ok: ssdLigado,
      diskConnected: ssdLigado,
      gpuReady: ssdLigado,
      host: 'windows-gpu',
      ollamaAtivo: ativo,
      geridoPeloAgente: Boolean(processoGerido),
      requisicoesAtivas,
      ...(ssdLigado ? {} : { erro: `Disco externo (${cfg.ollamaExe}) desligado.` }),
    });
    return;
  }

  if (req.method === 'POST' && (url === '/api/chat' || url === '/api/generate')) {
    if (!ssdOllamaDisponivel()) {
      responderJson(res, 503, { erro: `Disco externo (${cfg.ollamaExe}) desligado neste momento.` });
      return;
    }
    requisicoesAtivas += 1;
    ultimaAtividadeMs = Date.now();
    if (timerInatividade) {
      clearTimeout(timerInatividade);
      timerInatividade = null;
    }

    try {
      const bruto = await lerCorpo(req);
      let payloadJson = null;
      try {
        payloadJson = JSON.parse(bruto.toString('utf8') || '{}');
      } catch {
        responderJson(res, 400, { erro: 'JSON inválido.' });
        return;
      }

      if (payloadJson && typeof payloadJson === 'object' && !payloadJson.keep_alive) {
        payloadJson.keep_alive = cfg.keepAlive;
      }

      await garantirOllamaAtivo();
      ultimaAtividadeMs = Date.now();

      const resposta = await fetch(`http://127.0.0.1:${cfg.ollamaPort}${url}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payloadJson),
        signal: AbortSignal.timeout(120000),
      });

      const corpoResp = Buffer.from(await resposta.arrayBuffer());
      res.writeHead(resposta.status, {
        'Content-Type': resposta.headers.get('content-type') || 'application/json; charset=utf-8',
      });
      res.end(corpoResp);
    } catch (erro) {
      registarLog(`Erro em ${url}: ${erro?.message || erro}`);
      if (!res.headersSent) {
        responderJson(res, 502, { erro: erro?.message || 'Falha ao executar Ollama no PC.' });
      }
    } finally {
      requisicoesAtivas = Math.max(0, requisicoesAtivas - 1);
      ultimaAtividadeMs = Date.now();
      reagendarFechoOcioso();
    }
    return;
  }

  responderJson(res, 404, { erro: 'Rota não encontrada.' });
});

async function limparAoSair() {
  if (timerInatividade) clearTimeout(timerInatividade);
  if (processoGerido?.pid) {
    await encerrarProcessoArvore(processoGerido.pid);
  }
  process.exit(0);
}

process.on('SIGINT', limparAoSair);
process.on('SIGTERM', limparAoSair);

servidor.listen(cfg.port, cfg.host, () => {
  registarLog(`Agente Ollama bina-server ativo em http://${cfg.host}:${cfg.port} (IPs: ${cfg.allowedIps.join(', ')})`);
});
