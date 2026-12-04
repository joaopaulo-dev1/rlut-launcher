'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Logger } = require('../app/src/main/logger');
const { ConfigStore } = require('../app/src/main/configStore');
const { validateInstallation, resolveInstallation } = require('../app/src/main/rlDetector');
const { RocketLeagueProcessManager, parseTasklistCsv } = require('../app/src/main/rlProcessManager');

async function runTests() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rlut-stage1-test-'));
  const results = [];

  async function test(name, fn) {
    try {
      await fn();
      results.push({ name, ok: true });
      console.log(`PASS: ${name}`);
    } catch (err) {
      results.push({ name, ok: false, error: err.message });
      console.error(`FAIL: ${name} -> ${err.message}`);
      throw err;
    }
  }

  try {
    await test('1. Logger grava em disco com data/hora e redige credenciais sensíveis', () => {
      const logDir = path.join(tmp, 'logs');
      const logger = new Logger(logDir);
      logger.info('TEST_OP', 'Iniciando com -AUTH_PASSWORD=segredo123 -epicuserid=abc999', {
        token: 'super-secret-token',
        safeField: 'ok',
      });
      const recent = logger.getRecent(5);
      assert.strictEqual(recent.length, 1);
      assert.ok(!recent[0].message.includes('segredo123'), 'AUTH_PASSWORD não deveria aparecer no log');
      assert.ok(!recent[0].message.includes('abc999'), 'epicuserid não deveria aparecer no log');
      assert.strictEqual(recent[0].details.token, '<REDACTED>');
      assert.strictEqual(recent[0].details.safeField, 'ok');
      const disk = fs.readFileSync(logger.getInfo().currentLogFile, 'utf8');
      assert.ok(disk.includes('[INFO] [TEST_OP]'));
      assert.ok(!disk.includes('segredo123'));
    });

    await test('2. ConfigStore persiste alterações atomicamente e recupera JSON corrompido', () => {
      const logger = new Logger(path.join(tmp, 'logs-cfg'));
      const store = new ConfigStore(tmp, logger);
      assert.strictEqual(store.getRocketLeagueConfig().launchMethod, 'auto');
      store.updateRocketLeagueConfig({ launchMethod: 'direct_exe', minimizeOnLaunch: true });
      const reloaded = new ConfigStore(tmp, logger);
      assert.strictEqual(reloaded.getRocketLeagueConfig().launchMethod, 'direct_exe');
      assert.strictEqual(reloaded.getRocketLeagueConfig().minimizeOnLaunch, true);

      // Corromper JSON e verificar recuperação
      fs.writeFileSync(path.join(tmp, 'rlut-config.json'), '{INVALID JSON', 'utf8');
      const recovered = new ConfigStore(tmp, logger);
      assert.strictEqual(recovered.getRocketLeagueConfig().launchMethod, 'auto');
    });

    await test('3. rlDetector detecta e valida a instalação real do Rocket League nesta máquina', () => {
      const val = validateInstallation({ launchMethod: 'auto', customExecutablePath: '' });
      assert.strictEqual(val.ok, true, `Erros inesperados: ${JSON.stringify(val.errors)}`);
      assert.ok(val.installation, 'Instalação deveria ser detectada');
      assert.strictEqual(val.installation.source, 'epic');
      assert.strictEqual(val.checks.peHeaderValid, true);
      assert.strictEqual(val.checks.architecture, 'x64');
      assert.strictEqual(val.checks.missingDependencies.length, 0);
      assert.strictEqual(val.checks.officialLauncherAvailable, true);
      assert.strictEqual(val.checks.effectiveMethod, 'official_launcher');
      assert.ok(val.installation.epicUri.startsWith('com.epicgames.launcher://apps/'));
    });

    await test('4. rlDetector reporta INVALID_INSTALL_PATH / EXECUTABLE_NOT_FOUND para caminho inexistente', () => {
      const val = validateInstallation({
        launchMethod: 'auto',
        customExecutablePath: 'C:\\CaminhoInexistente_RLUT\\Binaries\\Win64\\RocketLeague.exe',
      });
      assert.strictEqual(val.ok, false);
      const codes = val.errors.map(e => e.code);
      assert.ok(codes.includes('INVALID_INSTALL_PATH') || codes.includes('EXECUTABLE_NOT_FOUND'));
    });

    await test('5. rlDetector reporta arquivo não-PE inválido', () => {
      const fakeDir = path.join(tmp, 'fake-rl', 'Binaries', 'Win64');
      fs.mkdirSync(fakeDir, { recursive: true });
      const fakeExe = path.join(fakeDir, 'RocketLeague.exe');
      fs.writeFileSync(fakeExe, 'NOT A PE EXECUTABLE FILE AT ALL', 'utf8');
      const val = validateInstallation({ launchMethod: 'direct_exe', customExecutablePath: fakeExe });
      assert.strictEqual(val.ok, false);
      assert.ok(val.errors.some(e => e.code === 'INVALID_INSTALL_PATH'));
    });

    await test('6. rlDetector reporta MISSING_DEPENDENCY quando Epic URI é forçado sem manifesto correspondente', () => {
      const fakeDir = path.join(tmp, 'fake-rl-2', 'Binaries', 'Win64');
      fs.mkdirSync(fakeDir, { recursive: true });
      // Copiar um executável PE real do Windows (cmd.exe? não, apenas testar header PE de um exe pequeno como node ou validar o erro de epic_uri)
      const realRl = resolveInstallation({}).exePath;
      const fakeExe = path.join(fakeDir, 'RocketLeague.exe');
      // Escrever apenas um header PE mínimo válido (MZ + PE\0\0 + AMD64 + PE32+)
      const buf = Buffer.alloc(256, 0);
      buf[0] = 0x4d; buf[1] = 0x5a;
      buf.writeUInt32LE(0x80, 0x3c);
      buf.write('PE\0\0', 0x80, 'ascii');
      buf.writeUInt16LE(0x8664, 0x84);
      buf.writeUInt16LE(0x20b, 0x98);
      fs.writeFileSync(fakeExe, buf);
      assert.ok(fs.existsSync(realRl));
      const val = validateInstallation({ launchMethod: 'epic_uri', customExecutablePath: fakeExe });
      assert.strictEqual(val.ok, false);
      assert.ok(val.errors.some(e => e.code === 'MISSING_DEPENDENCY'));
    });

    await test('7. parseTasklistCsv interpreta CSV válido e ignora mensagens PT-BR sem tarefas', () => {
      const emptyPt = 'INFORMAÇÕES: Nenhuma tarefa está sendo executada com os critérios especificados.\r\n';
      assert.deepStrictEqual(parseTasklistCsv(emptyPt, 'RocketLeague.exe'), []);
      const valid = '"RocketLeague.exe","18432","Console","1","1.420.512 K"\r\n';
      const parsed = parseTasklistCsv(valid, 'RocketLeague.exe');
      assert.strictEqual(parsed.length, 1);
      assert.strictEqual(parsed[0].pid, 18432);
    });

    await test('8. ProcessManager trata LAUNCH_FAILED quando openExternal falha', async () => {
      const logger = new Logger(path.join(tmp, 'logs-pm1'));
      const store = new ConfigStore(path.join(tmp, 'cfg-pm1'), logger);
      store.updateRocketLeagueConfig({ launchMethod: 'epic_uri' });
      const pm = new RocketLeagueProcessManager({
        configStore: store,
        logger,
        openExternal: async () => { throw new Error('Simulated URI protocol failure'); },
      });
      const res = await pm.launch({ modeId: 'batalhas', modeName: 'Batalhas de Elenco' });
      assert.strictEqual(res.ok, false);
      assert.strictEqual(res.error.code, 'LAUNCH_FAILED');
      assert.strictEqual(pm.getState().status, 'idle');
      pm.dispose();
    });

    await test('9. ProcessManager trata LAUNCH_TIMEOUT quando processo não aparece no prazo', async () => {
      const logger = new Logger(path.join(tmp, 'logs-pm2'));
      const store = new ConfigStore(path.join(tmp, 'cfg-pm2'), logger);
      store.updateRocketLeagueConfig({ launchMethod: 'epic_uri' });
      const pm = new RocketLeagueProcessManager({
        configStore: store,
        logger,
        openExternal: async () => {},
      });
      // Forçar timeout curto apenas para o teste unitário
      store.data.rocketLeague.launchTimeoutMs = 1500;
      const events = [];
      pm.on('status', e => events.push(e));
      const res = await pm.launch({ modeId: 'rivals', modeName: 'Divisão Rivals' });
      assert.strictEqual(res.ok, true);
      await new Promise(r => setTimeout(r, 2600));
      assert.strictEqual(pm.getState().status, 'idle');
      assert.strictEqual(pm.getState().lastError.code, 'LAUNCH_TIMEOUT');
      assert.ok(events.some(e => e.eventType === 'error' && e.state.lastError?.code === 'LAUNCH_TIMEOUT'));
      pm.dispose();
    });

    await test('10. ProcessManager registra LAUNCHER_CLOSED_WHILE_GAME_RUNNING quando fechado com jogo ativo', () => {
      const logger = new Logger(path.join(tmp, 'logs-pm3'));
      const store = new ConfigStore(path.join(tmp, 'cfg-pm3'), logger);
      const pm = new RocketLeagueProcessManager({ configStore: store, logger, openExternal: async () => {} });
      pm.state.status = 'running';
      pm.state.pid = 99999;
      pm.state.modeName = 'Batalhas de Elenco';
      pm.state.detectedAt = Date.now() - 12000;
      const recorded = pm.recordLauncherClosedWhileGameRunning();
      assert.strictEqual(recorded, true);
      const entries = logger.getRecent(5);
      assert.ok(entries.some(e => e.operation === 'LAUNCHER_CLOSED_WHILE_GAME_RUNNING' && e.details.pid === 99999));
      pm.dispose();
    });

    console.log(`\nALL ${results.length} STAGE 1 AUTOMATED TESTS PASSED.`);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

runTests().catch(err => {
  console.error(err);
  process.exit(1);
});
