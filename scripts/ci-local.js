'use strict';
/**
 * RLUT Launcher — Esteira Local / CI (Quality Gate + Build dist/ + Pacote Executavel + Deploy Local)
 *
 * Uso:
 *   node scripts/ci-local.js                              -> Roda toda a bateria de testes (quality gate)
 *   node scripts/ci-local.js --build                      -> Quality gate + gera dist/app.asar + SHA256 + manifest
 *   node scripts/ci-local.js --build --package            -> Quality gate + dist/app.asar + build executavel completo em dist/build/
 *   node scripts/ci-local.js --build --package --deploy   -> Tudo acima + sincroniza runtime/ e app instalado
 */
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { execFileSync, spawnSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const args = new Set(process.argv.slice(2));
const wantBuild = args.has('--build') || args.has('--package') || args.has('--deploy');
const wantPackage = args.has('--package');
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
  console.log('>>> [CI] Aviso: interpretador Python nao encontrado no PATH; pulando py_compile.');
}

function sha256File(filePath) {
  const hash = crypto.createHash('sha256');
  hash.update(fs.readFileSync(filePath));
  return hash.digest('hex').toUpperCase();
}

function copyDirRecursive(src, dst) {
  fs.mkdirSync(dst, { recursive: true });
  for (const ent of fs.readdirSync(src, { withFileTypes: true })) {
    const s = path.join(src, ent.name);
    const d = path.join(dst, ent.name);
    if (ent.isDirectory()) {
      copyDirRecursive(s, d);
    } else if (ent.isFile()) {
      fs.copyFileSync(s, d);
    }
  }
}

function main() {
  const t0 = Date.now();
  console.log('==============================================================');
  console.log('  RLUT LAUNCHER — ESTEIRA DE QUALIDADE & BUILD (LOCAL / CI)');
  console.log('==============================================================');

  // 1. Quality Gate (Bloqueante): Python syntax + JS syntax + Stages 2, 3, 4 e 5
  checkPythonSyntax();
  runNode('tests/stage2.test.js');
  runNode('tests/stage3.test.js');
  runNode('tests/stage4.test.js');
  runNode('tests/stage5_frontend_ci.test.js');

  console.log('\n>>> [CI] QUALITY GATE 100% VERDE! Liberado para gerar build.');

  // 2. Build dist/app.asar + SHA256 + manifest
  if (wantBuild) {
    runNode('scripts/build-asar.js');
    const distDir = path.join(ROOT, 'dist');
    const distAsar = path.join(distDir, 'app.asar');
    const hash = sha256File(distAsar);
    const stat = fs.statSync(distAsar);

    fs.writeFileSync(path.join(distDir, 'app.asar.sha256'), `${hash}  app.asar\n`, 'utf8');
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
      packagedBuildDir: wantPackage ? 'dist/build' : null,
    };
    fs.writeFileSync(path.join(distDir, 'build-manifest.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
    console.log('>>> [DIST] dist/app.asar gerado com sucesso:', manifest);

    // 3. Build executavel completo em dist/build/ (pronto para rodar ou distribuir)
    if (wantPackage) {
      const runtimeDir = path.join(ROOT, 'runtime');
      const buildDir = path.join(distDir, 'build');
      if (!fs.existsSync(path.join(runtimeDir, 'RLUT Launcher.exe'))) {
        throw new Error(`Runtime Electron nao encontrado em ${runtimeDir} para montar dist/build/.`);
      }
      console.log('\n>>> [BUILD] Montando build executavel completo em dist/build/...');
      if (fs.existsSync(buildDir)) {
        fs.rmSync(buildDir, { recursive: true, force: true });
      }
      copyDirRecursive(runtimeDir, buildDir);
      const buildAsar = path.join(buildDir, 'resources', 'app.asar');
      fs.copyFileSync(distAsar, buildAsar);
      const buildHash = sha256File(buildAsar);
      if (buildHash !== hash) {
        throw new Error(`SHA256 divergente no build executavel: ${buildHash} !== ${hash}`);
      }
      fs.copyFileSync(path.join(distDir, 'app.asar.sha256'), path.join(buildDir, 'app.asar.sha256'));
      fs.copyFileSync(path.join(distDir, 'build-manifest.json'), path.join(buildDir, 'build-manifest.json'));
      console.log(`>>> [BUILD] Build completo pronto: ${path.join(buildDir, 'RLUT Launcher.exe')} (SHA256: ${buildHash})`);
    }

    // 4. Sincronizacao local (runtime + app instalado)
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
          throw new Error(`SHA256 divergente apos copia em ${dst}`);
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
