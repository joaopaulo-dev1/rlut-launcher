'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Logger } = require('../app/src/main/logger');
const { RlutDatabase } = require('../app/src/main/database');
const { ClubService } = require('../app/src/main/clubService');
const { CardPackService, OFFICIAL_BOTS, RLCS_PRO_PLAYERS } = require('../app/src/main/cardPackService');
const { SquadService, FORMATIONS } = require('../app/src/main/squadService');
const { BOT_ADAPTERS, scanAllBots, inspectSingleBot } = require('../app/src/main/rlbotRegistry');

let passed = 0;
let failed = 0;

function test(name, fn) {
  try {
    fn();
    console.log(`  [PASS] ${name}`);
    passed++;
  } catch (err) {
    console.error(`  [FAIL] ${name}`);
    console.error(`         ${err.stack || err.message}`);
    failed++;
  }
}

console.log('=== TESTES AUTOMATIZADOS — ETAPA 4 (Elencos + Registro RLBot v5) ===');

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rlut-stage4-'));
const dbPath = path.join(tmpDir, 'rlut.db');
const logger = new Logger(path.join(tmpDir, 'logs'));

try {
  let db = new RlutDatabase(dbPath, logger);
  let clubSvc = new ClubService(db, logger);
  let cardSvc = new CardPackService(db, clubSvc, logger);
  let squadSvc = new SquadService(db, clubSvc, cardSvc, logger);

  clubSvc.createUserAndClub({
    displayName: 'Treinador E4',
    clubName: 'RLBot FC',
    shortTag: 'RLB',
    crestStyle: 'rlcs:furia',
    primaryColor: '#2fe0d2',
    secondaryColor: '#0c1c36',
  });

  // Garante 6 jogadores RLCS no inventário do clube para testar titulares + banco de reservas + swap
  const active = clubSvc.getActiveProfile();
  cardSvc.ensureClubStarterBots(active.club.id);
  const insInv = db.db.prepare('INSERT OR IGNORE INTO club_bot_inventory (club_id, bot_card_id, acquired_at, source) VALUES (?, ?, ?, ?)');
  for (const plr of RLCS_PRO_PLAYERS.slice(0, 3)) {
    insInv.run(active.club.id, plr.id, Date.now(), 'test_seed');
  }

  test('1. Elenco principal padrão é criado automaticamente com titulares + reservas', () => {
    const st = squadSvc.getSquadsState();
    assert.strictEqual(st.squads.length, 1);
    assert.strictEqual(st.squads[0].isPrimary, true);
    assert.strictEqual(st.squads[0].formation, '1-1-1');
    assert.strictEqual(st.squads[0].starterCount, 3);
    assert.strictEqual(st.squads[0].benchCount, 3);
    assert.strictEqual(st.formations.length, FORMATIONS.length);
  });

  let secondSquadId = null;
  test('2. Criação de múltiplos elencos, renomeação e seleção de principal', () => {
    const c = squadSvc.createSquad({ name: 'Elenco 2v2 Tático', formation: '2v2', copyFromSquadId: squadSvc.getSquadsState().primarySquadId });
    secondSquadId = c.squadId;
    assert.strictEqual(c.squadsState.squads.length, 2);
    const created = c.squadsState.squads.find(s => s.id === secondSquadId);
    assert.strictEqual(created.formation, '2v2');
    assert.strictEqual(created.maxStarters, 2);
    assert.strictEqual(created.starterCount, 2);

    const ren = squadSvc.renameSquad(secondSquadId, 'Dupla Turbo');
    assert.strictEqual(ren.squadsState.squads.find(s => s.id === secondSquadId).name, 'Dupla Turbo');

    const prim = squadSvc.setPrimarySquad(secondSquadId);
    assert.strictEqual(prim.squadsState.primarySquadId, secondSquadId);
    assert.strictEqual(prim.squadsState.squads.find(s => s.id === secondSquadId).isPrimary, true);
  });

  test('3. Mudança de formação move titulares excedentes para o banco sem perder cartas', () => {
    const before = squadSvc.getSquadsState().squads.find(s => s.id === secondSquadId);
    const prevStarter1 = before.starters[1].botId;
    const res = squadSvc.setFormation(secondSquadId, '1v1');
    const after = res.squadsState.squads.find(s => s.id === secondSquadId);
    assert.strictEqual(after.formation, '1v1');
    assert.strictEqual(after.maxStarters, 1);
    assert.strictEqual(after.starterCount, 1);
    assert.ok(after.bench.some(b => b.botId === prevStarter1), 'Titular excedente deveria ir para o banco');
  });

  test('4. Swap automático entre titular e reserva sem conflito de UNIQUE e limpeza de slot', () => {
    squadSvc.setFormation(secondSquadId, '1-1-1');
    const sqBefore = squadSvc.getSquadsState().squads.find(s => s.id === secondSquadId);
    const starter0 = sqBefore.starters[0].botId;
    const bench0 = sqBefore.bench.find(b => b.botId)?.botId;
    assert.ok(starter0 && bench0 && starter0 !== bench0);

    const swapped = squadSvc.setSquadSlot({ squadId: secondSquadId, roleType: 'starter', slotIndex: 0, botCardId: bench0 });
    const sqAfter = swapped.squadsState.squads.find(s => s.id === secondSquadId);
    assert.strictEqual(sqAfter.starters[0].botId, bench0);
    assert.ok(sqAfter.bench.some(b => b.botId === starter0), 'Bot anterior do titular deve ter trocado para o banco');

    // Recusa escalar jogador que o clube NÃO possui
    assert.throws(() => {
      squadSvc.setSquadSlot({ squadId: secondSquadId, roleType: 'starter', slotIndex: 0, botCardId: RLCS_PRO_PLAYERS[20].id });
    }, /inventário/i);

    const cleared = squadSvc.clearSquadSlot({ squadId: secondSquadId, roleType: 'bench', slotIndex: 0 });
    assert.strictEqual(cleared.squadsState.squads.find(s => s.id === secondSquadId).bench[0].botId, null);
  });

  test('5. Exclusão de elenco protege o último elenco restante e mantém cartas no inventário', () => {
    const listBefore = squadSvc.getSquadsState().squads;
    const del = squadSvc.deleteSquad(listBefore[1].id);
    assert.strictEqual(del.squadsState.squads.length, 1);
    assert.throws(() => squadSvc.deleteSquad(del.squadsState.squads[0].id), /pelo menos 1 elenco/i);
  });

  test('6. Persistência real no SQLite após fechar e reabrir banco', () => {
    const snap = squadSvc.getSquadsState();
    db.close();
    db = new RlutDatabase(dbPath, logger);
    clubSvc = new ClubService(db, logger);
    cardSvc = new CardPackService(db, clubSvc, logger);
    squadSvc = new SquadService(db, clubSvc, cardSvc, logger);
    const reloaded = squadSvc.getSquadsState();
    assert.strictEqual(reloaded.squads.length, snap.squads.length);
    assert.strictEqual(reloaded.squads[0].name, snap.squads[0].name);
    assert.strictEqual(reloaded.squads[0].starters[0].botId, snap.squads[0].starters[0].botId);
  });

  test('7. Registro modular RLBot v5 cobre os 10 bots oficiais com isolamento de falhas', () => {
    assert.strictEqual(BOT_ADAPTERS.length, 10);
    const officialIds = new Set(OFFICIAL_BOTS.map(b => b.id));
    for (const a of BOT_ADAPTERS) {
      assert.ok(officialIds.has(a.botCardId), `Adapter inesperado: ${a.botCardId}`);
    }

    // Isolamento: escanear contra pasta inexistente marca ausente sem lançar exceção
    const isolated = inspectSingleBot(BOT_ADAPTERS[0], [path.join(tmpDir, 'nao-existe')]);
    assert.strictEqual(isolated.compatible, false);
    assert.strictEqual(isolated.status, 'missing');
    assert.ok(isolated.issues.length > 0);

    // Scan real do ambiente local
    const realScan = scanAllBots();
    assert.strictEqual(realScan.totalCount, 10);
    assert.strictEqual(realScan.bots.length, 10);
    console.log(`         [INFO] Ambiente local: server=${realScan.infra.serverAvailable}, python=${realScan.infra.pythonAvailable}, bots compatíveis=${realScan.readyCount}/${realScan.totalCount}`);
  });

  db.close();
} finally {
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch { /* ignore */ }
}

console.log(`\nResumo Etapa 4: ${passed} passaram, ${failed} falharam.`);
process.exit(failed ? 1 : 0);
