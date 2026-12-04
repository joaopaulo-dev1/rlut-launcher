'use strict';
/**
 * RLUT Launcher — Esteira Local / CI (Quality Gate + Build dist + Deploy Local)
 *
 * Uso:
 *   node scripts/ci-local.js                 -> Roda toda a bateria de testes e validacoes (quality gate)
 *   node scripts/ci-local.js --build         -> Passa pela esteira e, se 100% verde, gera dist/app.asar + SHA256
 *   node scripts/ci-local.js --build --deploy -> Gera dist/app.asar e sincroniza em runtime/ e no app instalado
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));
const wantBuild = args.has('--build');
const wantDeploy = args.has('--deploy');

function runNode(scriptRel) {
  const full = path.join(ROOT, scriptRel);
  console.log(`\n>>> [CI] Executando ${scriptRel}`);
  const env = { ...process.env, ELECTRON_RUN_AS_NODE: '1', ELECTRON_NO_ASAR: '1' };
  const res = spawnSync(process.execPath, [full], { cwd: ROOT, env, stdio: 'inherit' });
  if (res.status !== 0) {
    throw new Error(`Falha na etapa ${scriptRel} (exit ${res.status})`);
  }
}

function checkPythonSyntax() {
  const pyFile = path.join(ROOT, 'app', 'src', 'rlbot', 'run_match.py');
  if (!fs.existsSync(pyFile)) return;
  const candidates = [
    'python3',
    'python',
    'C:\\Users\\minoo\\AppData\\Local\\Programs\\RL Career Hub\\resources\\python\\python.exe',
  ];
  for (const py of candidates) {
    const check = spawnSync(py, ['-m', 'py_compile', pyFile], { stdio: 'pipe' });
    if (!check.error && check.status === 0) {
      console.log(`>>> [CI] Python syntax OK (${py}): app/src/rlbot/run_match.py`);
      return;
    }
    if (!check.error && check.status !== 0) {
      throw new Error(`Erro de sintaxe Python em run_match.py:\n${String(check.stderr || check.stdout)}`);
    }
  }
  console.log('>>> [CI] Aviso: interpretador Python não encontrado no PATH; pulando py_compile.');
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toUpperCase();
}

function main() {
  const t0 = Date.now();
  console.log('==============================================================');
  console.log('  RLUT LAUNCHER — ESTEIRA DE QUALIDADE (FRONTEND CI/CD)');
  console.log('==============================================================');

  // 1. Quality Gate: Python syntax + todas as baterias de testes automatizados
  checkPythonSyntax();
  runNode('tests/stage2.test.js');
  runNode('tests/stage3.test.js');
  runNode('tests/stage4.test.js');
  runNode('tests/stage5_frontend_ci.test.js');

  console.log('\n>>> [CI] QUALITY GATE 100% VERDE!');

  // 2. Build de distribuição (dist/app.asar + SHA256 + manifest) — SOMENTE se a esteira passou verde!
  if (wantBuild) {
    runNode('scripts/build-asar.js');
    const distAsar = path.join(ROOT, 'dist', 'app.asar');
    const hash = sha256File(distAsar);
    const stat = fs.statSync(distAsar);

    fs.writeFileSync(path.join(ROOT, 'dist', 'app.asar.sha256'), `${hash}  app.asar\n`, 'utf8');
    let gitSha = 'local';
    try {
      gitSha = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: ROOT, stdio: 'pipe' }).toString('utf8').trim();
    } catch { /* not a git repo yet */ }

    const manifest = {
      name: 'rlut-launcher-frontend',
      builtAt: new Date().toISOString(),
      gitSha,
      bytes: stat.size,
      sha256: hash,
    };
    fs.writeFileSync(path.join(ROOT, 'dist', 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log('>>> [BUILD] dist/app.asar gerado com sucesso:', manifest);

    if (wantDeploy) {
      const targets = [
        path.join(ROOT, 'runtime', 'resources', 'app.asar'),
        path.join(process.env.LOCALAPPDATA || '', 'Programs', 'rlut-launcher', 'resources', 'app.asar'),
      ];
      for (const dst of targets) {
        if (!dst || !fs.existsSync(path.dirname(dst))) continue;
        fs.copyFileSync(distAsar, dst);
        const dstHash = sha256File(dst);
        if (dstHash !== hash) {
          throw new Error(`SHA256 divergente após cópia em ${dst}`);
        }
        console.log(`>>> [DEPLOY] Sincronizado & verificado: ${dst} (${dstHash})`);
      }
    }
  }

  console.log(`\n=== ESTEIRA CONCLUIDA COM SUCESSO em ${((Date.now() - t0) / 1000).toFixed(1)}s ===`);
}

try {
  main();
} catch (err) {
  console.error('\n[CI FAILED]', err.message || err);
  process.exit(1);
}
