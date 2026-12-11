// Proxy CORS local para livros (Gutendex / Internet Archive) e ponte opcional para Gemini TTS.
import http from 'node:http';

const PORTA = 11435;
const GEMINI_INTERACTIONS_URL = 'https://generativelanguage.googleapis.com/v1beta/interactions';

function cabecalhosCors(res, contentType = 'application/json; charset=utf-8') {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, x-goog-api-key');
  res.setHeader('Content-Type', contentType);
}

function lerCorpoJson(req, limiteBytes = 256 * 1024) {
  return new Promise((resolve, reject) => {
    const partes = [];
    let tamanho = 0;

    req.on('data', (chunk) => {
      tamanho += chunk.length;
      if (tamanho > limiteBytes) {
        reject(new Error('Pedido demasiado grande.'));
        req.destroy();
        return;
      }
      partes.push(chunk);
    });
    req.on('end', () => {
      try {
        const bruto = Buffer.concat(partes).toString('utf8') || '{}';
        resolve(JSON.parse(bruto));
      } catch {
        reject(new Error('JSON inválido.'));
      }
    });
    req.on('error', reject);
  });
}

function extrairAudioGemini(respostaJson) {
  const blocos = [];
  if (Array.isArray(respostaJson?.steps)) {
    for (const passo of respostaJson.steps) {
      if (Array.isArray(passo?.content)) {
        blocos.push(...passo.content);
      }
    }
  }
  if (Array.isArray(respostaJson?.outputs)) {
    blocos.push(...respostaJson.outputs);
  }
  const audios = blocos.filter((b) => b?.type === 'audio' && typeof b?.data === 'string' && b.data);
  const ultimo = audios.at(-1);
  if (!ultimo) {
    return null;
  }
  return {
    audioBase64: ultimo.data,
    mimeType: ultimo.mime_type || 'audio/wav',
  };
}

function limparTextoLivro(bruto) {
  let texto = bruto.replace(/\r\n/g, '\n');
  const inicio = texto.search(/\*\*\*\s*START OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (inicio !== -1) {
    const fimLinha = texto.indexOf('\n', inicio);
    texto = fimLinha !== -1 ? texto.slice(fimLinha + 1) : texto;
  }

  const fim = texto.search(/\*\*\*\s*END OF (?:THE|THIS) PROJECT GUTENBERG EBOOK/i);
  if (fim !== -1) {
    texto = texto.slice(0, fim);
  }
  return texto.trim();
}

async function obterTextoInternetArchive(iaId) {
  const metaRes = await fetch(`https://archive.org/metadata/${encodeURIComponent(iaId)}`);
  if (!metaRes.ok) {
    throw new Error(`Archive metadata devolveu ${metaRes.status}`);
  }
  const meta = await metaRes.json();
  const ficheiros = (meta.files || []).filter((f) => f.name && f.name.endsWith('.txt'));
  if (ficheiros.length === 0) {
    throw new Error('Sem ficheiro .txt disponível no Internet Archive.');
  }

  // Prefere .txt normal (ex: Gutenberg espelhado) ao _djvu.txt de OCR
  const escolhido =
    ficheiros.find((f) => !f.name.endsWith('_djvu.txt')) || ficheiros[0];

  const dlRes = await fetch(
    `https://archive.org/download/${encodeURIComponent(iaId)}/${encodeURIComponent(escolhido.name)}`,
    { redirect: 'follow' },
  );
  if (!dlRes.ok) {
    throw new Error(`Archive download devolveu ${dlRes.status}`);
  }
  return limparTextoLivro(await dlRes.text());
}

const servidor = http.createServer(async (req, res) => {
  if (req.method === 'OPTIONS') {
    cabecalhosCors(res);
    res.writeHead(204);
    res.end();
    return;
  }

  const urlPedido = new URL(req.url || '/', `http://127.0.0.1:${PORTA}`);
  const rota = urlPedido.pathname.replace(/^\/livros/, '') || '/';

  try {
    if (rota === '/pesquisar') {
      const q = (urlPedido.searchParams.get('q') || '').trim();
      if (!q) {
        cabecalhosCors(res);
        res.writeHead(200);
        res.end(JSON.stringify({ results: [] }));
        return;
      }

      const resposta = await fetch(`https://gutendex.com/books?search=${encodeURIComponent(q)}`);
      if (!resposta.ok) {
        throw new Error(`Gutendex devolveu ${resposta.status}`);
      }
      const dados = await resposta.text();
      cabecalhosCors(res);
      res.writeHead(200);
      res.end(dados);
      return;
    }

    if (rota === '/ia-texto') {
      const iaId = (urlPedido.searchParams.get('id') || '').trim();
      if (!/^[a-zA-Z0-9._-]+$/.test(iaId)) {
        cabecalhosCors(res);
        res.writeHead(400);
        res.end(JSON.stringify({ erro: 'ID inválido.' }));
        return;
      }
      const limpo = await obterTextoInternetArchive(iaId);
      cabecalhosCors(res, 'text/plain; charset=utf-8');
      res.writeHead(200);
      res.end(limpo);
      return;
    }

    if (rota === '/texto') {
      const destino = urlPedido.searchParams.get('url') || '';
      const permitido = /^https?:\/\/((www\.)?gutenberg\.org|archive\.org)\//i.test(destino);
      if (!permitido) {
        cabecalhosCors(res);
        res.writeHead(400);
        res.end(JSON.stringify({ erro: 'URL não permitido.' }));
        return;
      }

      const resposta = await fetch(destino, { redirect: 'follow' });
      if (!resposta.ok) {
        throw new Error(`Origem devolveu ${resposta.status}`);
      }
      const limpo = limparTextoLivro(await resposta.text());
      cabecalhosCors(res, 'text/plain; charset=utf-8');
      res.writeHead(200);
      res.end(limpo);
      return;
    }

    if (rota === '/tts-estado' && req.method === 'GET') {
      cabecalhosCors(res);
      res.writeHead(200);
      res.end(JSON.stringify({ geminiConfigurado: Boolean(process.env.GEMINI_API_KEY?.trim()) }));
      return;
    }

    if (rota === '/tts' && req.method === 'POST') {
      const apiKey =
        (typeof req.headers['x-goog-api-key'] === 'string' ? req.headers['x-goog-api-key'].trim() : '') ||
        (process.env.GEMINI_API_KEY || '').trim();

      if (!apiKey) {
        cabecalhosCors(res);
        res.writeHead(400);
        res.end(JSON.stringify({ erro: 'GEMINI_API_KEY não configurada.' }));
        return;
      }

      const payload = await lerCorpoJson(req);
      const resposta = await fetch(GEMINI_INTERACTIONS_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(payload),
      });

      const dados = await resposta.json().catch(() => ({}));
      if (!resposta.ok) {
        const mensagem = dados?.error?.message || `Gemini API devolveu ${resposta.status}`;
        cabecalhosCors(res);
        res.writeHead(resposta.status);
        res.end(JSON.stringify({ erro: mensagem }));
        return;
      }

      const audio = extrairAudioGemini(dados);
      if (!audio) {
        cabecalhosCors(res);
        res.writeHead(502);
        res.end(JSON.stringify({ erro: 'Gemini não devolveu áudio.' }));
        return;
      }

      cabecalhosCors(res);
      res.writeHead(200);
      res.end(JSON.stringify(audio));
      return;
    }

    cabecalhosCors(res);
    res.writeHead(404);
    res.end(JSON.stringify({ erro: 'Rota não encontrada.' }));
  } catch (erro) {
    cabecalhosCors(res);
    res.writeHead(502);
    res.end(JSON.stringify({ erro: erro instanceof Error ? erro.message : 'Erro no proxy' }));
  }
});

servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`Proxy de livros ativo em http://127.0.0.1:${PORTA}`);
});
