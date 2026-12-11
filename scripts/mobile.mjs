// Gera a aplicação nativa (Android ou iOS) a partir do código Angular.
// Uso: npm run mobile:android   |   npm run mobile:ios
// Passos: compilar a app -> criar a pasta da plataforma (só da primeira vez) -> sincronizar -> abrir o IDE.
import { existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';

const plataforma = process.argv[2];
const semAbrir = process.argv.includes('--sem-abrir');

if (!['android', 'ios'].includes(plataforma)) {
  console.error('Uso: npm run mobile:android  ou  npm run mobile:ios');
  process.exit(1);
}

if (plataforma === 'ios' && process.platform !== 'darwin') {
  console.error('O iOS só pode ser gerado num Mac com Xcode. Usa o Android (npm run mobile:android).');
  process.exit(1);
}

function executar(comando, argumentos) {
  console.log(`\n> ${comando} ${argumentos.join(' ')}`);
  const resultado = spawnSync(comando, argumentos, { stdio: 'inherit', shell: process.platform === 'win32' });
  if (resultado.status !== 0) {
    console.error(`\nO passo falhou: ${comando} ${argumentos.join(' ')}`);
    process.exit(resultado.status ?? 1);
  }
}

executar('npx', ['ng', 'build']);

if (!existsSync(plataforma)) {
  executar('npx', ['cap', 'add', plataforma]);
}

executar('npx', ['cap', 'sync', plataforma]);

if (semAbrir) {
  console.log(`\nProjeto ${plataforma} pronto. Abre-o com: npx cap open ${plataforma}`);
} else {
  executar('npx', ['cap', 'open', plataforma]);
}
