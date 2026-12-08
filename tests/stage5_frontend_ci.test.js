'use strict';
const assert = require('assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFileSync } = require('child_process');

const ROOT = path.resolve(__dirname, '..');
const { Logger } = require(path.join(ROOT, 'app', 'src', 'main', 'logger'));
const { ConfigStore } = require(path.join(ROOT, 'app', 'src', 'main', 'configStore'));
const { RlutDatabase } = require(path.join(ROOT, 'app', 'src', 'main', 'database'));
const { ClubService } = require(path.join(ROOT, 'app', 'src', 'main', 'clubService'));
const { CardPackService } = require(path.join(ROOT, 'app', 'src', 'main', 'cardPackService'));
const { RLCS_PRO_PLAYERS } = require(path.join(ROOT, 'app', 'src', 'main', 'rlcsPlayersData'));
const { resolvePlayerLivery } = require(path.join(ROOT, 'app', 'src', 'main', 'proPresetsService'));
const { BOT_TACTICS } = require(path.join(ROOT, 'app', 'src', 'main', 'rlbotManager'));
const { RlutApiClient } = require(path.join(ROOT, 'app', 'src', 'main', 'apiClient'));

function collectJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
    if (ent.name === 'node_modules' || ent.name.startsWith('.')) continue;
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) collectJsFiles(full, out);
    else if (ent.name.endsWith('.js')) out.push(full);
  }
  return out;
}

async function run() {
  let passed = 0;
  async function test(name, fn) {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  await test('1. Todos os arquivos JS de app/ e scripts/ passam na verificação de sintaxe', () => {
    const files = [
      ...collectJsFiles(path.join(ROOT, 'app')),
      ...collectJsFiles(path.join(ROOT, 'scripts')),
    ];
    assert.ok(files.length >= 15, `Esperava >= 15 arquivos JS, encontrou ${files.length}`);
    for (const f of files) {
      execFileSync(process.execPath, ['--check', f], { stdio: 'pipe' });
    }
  });

  await test('2. Catálogo de 3.763+ jogadores respeita GER mínimo 55, máximo 95, Darkzera Sem Time e 1000+ SAM High-Rank', () => {
    assert.ok(RLCS_PRO_PLAYERS.length >= 3760, `Catálogo abaixo do esperado: ${RLCS_PRO_PLAYERS.length}`);
    let minOvr = 99, maxOvr = 1, samHr = 0;
    for (const p of RLCS_PRO_PLAYERS) {
      if (p.overall < minOvr) minOvr = p.overall;
      if (p.overall > maxOvr) maxOvr = p.overall;
      if (String(p.id).startsWith('plr-samhr-')) samHr++;
    }
    assert.ok(minOvr >= 55, `Encontrado jogador com GER < 55: ${minOvr}`);
    assert.ok(maxOvr <= 95, `Encontrado jogador base com GER > 95: ${maxOvr}`);
    assert.ok(samHr >= 1000, `Esperava >= 1000 jogadores SAM High-Rank, obteve ${samHr}`);

    const dk = RLCS_PRO_PLAYERS.find(p => p.id === 'plr-sam-darkzera');
    assert.ok(dk, 'Darkzera (plr-sam-darkzera) não encontrado no catálogo');
    assert.strictEqual(dk.team_id, 'free-agent', 'Darkzera deve ser Sem Time (free-agent)');
  });

  await test('3. Presets de todos os 3.763+ jogadores são autênticos (0 carros inválidos, 0 chapéus/antenas, 0 fallback em GER>=76)', () => {
    let bad = 0, fallbackHigh = 0;
    for (const p of RLCS_PRO_PLAYERS) {
      const liv = resolvePlayerLivery({ playerName: p.name, teamId: p.team_id, teamName: p.team_name, team: 0 });
      if (![23, 403, 4284].includes(liv.carId) || liv.hatId !== 0 || liv.antennaId !== 0) bad++;
      if (p.overall >= 76 && liv.presetSource === 'rlcs_pro_meta') fallbackHigh++;
    }
    assert.strictEqual(bad, 0, `Encontrados ${bad} presets inválidos`);
    assert.strictEqual(fallbackHigh, 0, `Encontrados ${fallbackHigh} pros GER>=76 caindo no pool fallback`);
  });

  await test('4. Evoluções respeitam teto estilo FC 26 (nunca 99) e Mercado preserva baseOverall intacto', () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rlut-ci-evo-'));
    try {
      const logger = new Logger(path.join(tmp, 'logs'));
      const db = new RlutDatabase(path.join(tmp, 'data', 'rlut.db'), logger);
      const clubSvc = new ClubService(db, logger);
      const cardSvc = new CardPackService(db, clubSvc, logger);
      clubSvc.createUserAndClub({ displayName: 'CI', clubName: 'CI FC', shortTag: 'CIF' });
      const clubId = clubSvc.getActiveProfile().club.id;

      const target = cardSvc.getBotCatalog().find(c => c.overall >= 80 && c.overall <= 83);
      assert.ok(target, 'Jogador 80-83 GER não encontrado');
      const origBase = target.baseOverall;
      db.db.prepare('INSERT OR IGNORE INTO club_bot_inventory (club_id, bot_card_id, acquired_at, is_favorite, source) VALUES (?, ?, ?, 0, ?)')
        .run(clubId, target.id, Date.now(), 'ci_test');

      let threwCap = false;
      for (let i = 0; i < 6; i++) {
        try {
          const res = cardSvc.applyEvolutionBoost({
            botCardId: target.id,
            statDeltas: { atk: 3, ctl: 3, pos: 2 },
            overallDelta: 2,
            maxOverall: 86,
          });
          assert.ok(res.newOverall <= 86, `Ultrapassou teto 86: ${res.newOverall}`);
        } catch (err) {
          assert.match(err.message, /teto|limite/i);
          threwCap = true;
          break;
        }
      }
      assert.ok(threwCap, 'Esperava recusa ao atingir teto da evolução');

      const after = cardSvc.getBotCatalog().find(c => c.id === target.id);
      assert.strictEqual(after.baseOverall, origBase, 'baseOverall do mercado foi corrompido pela evolução');
      db.close();
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  await test('5. Posturas Táticas dos Bots expõem todos os 7 níveis (Goleiro Máx. até Ataque Total)', () => {
    const expected = ['goleiro_max', 'ultradefensivo', 'defensivo', 'equilibrado', 'ataque', 'agressivo', 'ataque_total'];
    for (const k of expected) {
      assert.ok(BOT_TACTICS[k], `Tática ausente: ${k}`);
    }
  });

  await test('6. Cliente HTTP do Backend Go (RlutApiClient) valida health, auth Bearer, Idempotency-Key e fallback hybrid', async () => {
    let lastReqHeaders = null;
    const srv = http.createServer((req, res) => {
      lastReqHeaders = req.headers;
      res.setHeader('Content-Type', 'application/json');
      if (req.url === '/api/v1/health') {
        res.end(JSON.stringify({ ok: true, service: 'rlut-backend-go', version: '0.1.0-mock' }));
        return;
      }
      if (req.url === '/api/v1/store/packs/pack-ouro/buy' && req.method === 'POST') {
        res.end(JSON.stringify({ inventoryPackId: 'inv-go-1', wallet: { coins: 9000, points: 0 } }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ error: 'not found' }));
    });
    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;

    try {
      const client = new RlutApiClient({
        baseUrl: `http://127.0.0.1:${port}`,
        mode: 'hybrid',
        token: 'dev-jwt-token',
      });
      const h = await client.health();
      assert.strictEqual(h.ok, true);
      assert.strictEqual(h.service, 'rlut-backend-go');

      const buyRes = await client.buyPack('pack-ouro', { currency: 'coins', operationId: 'op-ci-123' });
      assert.strictEqual(buyRes.inventoryPackId, 'inv-go-1');
      assert.strictEqual(lastReqHeaders.authorization, 'Bearer dev-jwt-token');
      assert.strictEqual(lastReqHeaders['idempotency-key'], 'op-ci-123');

      // Testa fallback automático no modo hybrid quando o backend está fora do ar
      const offlineClient = new RlutApiClient({ baseUrl: 'http://127.0.0.1:1', mode: 'hybrid', timeoutMs: 1000 });
      const fallbackVal = await offlineClient.withFallback(
        () => offlineClient.getStorePacks(),
        () => ({ source: 'local_sqlite' }),
      );
      assert.strictEqual(fallbackVal.source, 'local_sqlite');
    } finally {
      await new Promise(resolve => srv.close(resolve));
    }
  });

  await test('7. Auth JWT (Register, Login, Persistência ConfigStore, Auto-Refresh 401, Logout e Remote AUTH_REQUIRED)', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rlut-ci-auth-'));
    let refreshCount = 0;
    let logoutCalled = false;
    let currentValidAccess = 'jwt-access-v1';

    const srv = http.createServer((req, res) => {
      let bodyStr = '';
      req.on('data', chunk => { bodyStr += chunk; });
      req.on('end', () => {
        res.setHeader('Content-Type', 'application/json');
        let body = {};
        if (bodyStr) {
          try { body = JSON.parse(bodyStr); } catch { body = {}; }
        }
        if (req.url === '/api/v1/health') {
          res.end(JSON.stringify({ ok: true, service: 'rlut-backend-go', version: '0.2.0-ci' }));
          return;
        }
        if (req.url === '/api/v1/auth/register' && req.method === 'POST') {
          currentValidAccess = 'jwt-access-v1';
          res.statusCode = 201;
          res.end(JSON.stringify({
            accessToken: currentValidAccess,
            refreshToken: 'jwt-refresh-v1',
            user: { id: 'usr-go-1', email: body.email, displayName: body.displayName, clubName: body.clubName },
          }));
          return;
        }
        if (req.url === '/api/v1/auth/login' && req.method === 'POST') {
          if (body.password !== 'senha123') {
            res.statusCode = 401;
            res.end(JSON.stringify({ error: 'Credenciais inválidas' }));
            return;
          }
          currentValidAccess = 'jwt-access-login';
          res.end(JSON.stringify({
            accessToken: currentValidAccess,
            refreshToken: 'jwt-refresh-login',
            user: { id: 'usr-go-1', email: body.email, displayName: 'JoaoPro', clubName: 'Rocket United' },
          }));
          return;
        }
        if (req.url === '/api/v1/auth/refresh' && req.method === 'POST') {
          refreshCount++;
          currentValidAccess = `jwt-access-refreshed-${refreshCount}`;
          res.end(JSON.stringify({
            accessToken: currentValidAccess,
            refreshToken: `jwt-refresh-refreshed-${refreshCount}`,
          }));
          return;
        }
        if (req.url === '/api/v1/auth/me' && req.method === 'GET') {
          if (req.headers.authorization !== `Bearer ${currentValidAccess}`) {
            res.statusCode = 401;
            res.end(JSON.stringify({ error: 'token expirado' }));
            return;
          }
          res.end(JSON.stringify({
            user: { id: 'usr-go-1', email: 'joao@rlut.gg', displayName: 'JoaoPro', clubName: 'Rocket United' },
          }));
          return;
        }
        if (req.url === '/api/v1/auth/logout' && req.method === 'POST') {
          logoutCalled = true;
          res.end(JSON.stringify({ ok: true }));
          return;
        }
        res.statusCode = 404;
        res.end(JSON.stringify({ error: 'not found' }));
      });
    });

    await new Promise(resolve => srv.listen(0, '127.0.0.1', resolve));
    const port = srv.address().port;
    const baseUrl = `http://127.0.0.1:${port}`;

    try {
      const logger = new Logger(path.join(tmp, 'logs'));
      const configStore = new ConfigStore(tmp, logger);
      const client = new RlutApiClient({ configStore, logger });
      client.configure({ apiUrl: baseUrl, mode: 'hybrid' });

      // 1. Register persiste tokens + user no ConfigStore
      const reg = await client.register({
        displayName: 'JoaoPro',
        email: 'joao@rlut.gg',
        password: 'senha123',
        clubName: 'Rocket United',
        shortTag: 'RKU',
      });
      assert.strictEqual(reg.authenticated, true);
      assert.strictEqual(reg.user.displayName, 'JoaoPro');

      // 2. Nova instância (simulando reinício do launcher) restaura sessão do ConfigStore
      const clientReloaded = new RlutApiClient({ configStore: new ConfigStore(tmp, logger), logger });
      assert.strictEqual(clientReloaded.baseUrl, baseUrl);
      assert.strictEqual(clientReloaded.mode, 'hybrid');
      assert.strictEqual(clientReloaded.token, 'jwt-access-v1');
      assert.strictEqual(clientReloaded.user.email, 'joao@rlut.gg');

      // 3. Simula expiração de accessToken -> 401 dispara POST /api/v1/auth/refresh + retry automático
      currentValidAccess = 'force-expired-on-server';
      const me = await clientReloaded.getMe();
      assert.strictEqual(refreshCount, 1, 'Esperava 1 renovação automática de JWT após 401');
      assert.strictEqual(me.user.displayName, 'JoaoPro');
      assert.strictEqual(clientReloaded.token, 'jwt-access-refreshed-1');

      // 4. Logout limpa sessão no servidor e no ConfigStore
      const out = await clientReloaded.logout();
      assert.strictEqual(out.authenticated, false);
      assert.strictEqual(logoutCalled, true);
      assert.strictEqual(new ConfigStore(tmp, logger).getBackendConfig().accessToken, '');

      // 5. Modo 'remote' sem login exige autenticação (AUTH_REQUIRED), enquanto 'hybrid' cai no local
      clientReloaded.configure({ mode: 'remote' });
      let authErrCode = '';
      try {
        await clientReloaded.withFallback(() => clientReloaded.getClubBootstrap(), () => ({ source: 'local' }));
      } catch (err) {
        authErrCode = err.code;
      }
      assert.strictEqual(authErrCode, 'AUTH_REQUIRED');

      // 6. Login com senha certa funciona e senha errada falha
      let badLoginFailed = false;
      try {
        await clientReloaded.login({ email: 'joao@rlut.gg', password: 'errada' });
      } catch {
        badLoginFailed = true;
      }
      assert.strictEqual(badLoginFailed, true);
      const okLogin = await clientReloaded.login({ email: 'joao@rlut.gg', password: 'senha123' });
      assert.strictEqual(okLogin.authenticated, true);
      assert.strictEqual(clientReloaded.getConnectionSummary().state, 'online');
    } finally {
      await new Promise(resolve => srv.close(resolve));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  console.log(`\nALL ${passed} STAGE 5 FRONTEND CI & BACKEND CONTRACT TESTS PASSED.`);
}

run().catch(err => {
  console.error('STAGE 5 CI TEST FAILED:', err);
  process.exit(1);
});
