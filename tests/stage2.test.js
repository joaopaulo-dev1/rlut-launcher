'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Logger } = require('../app/src/main/logger');
const { RlutDatabase } = require('../app/src/main/database');
const { ClubService } = require('../app/src/main/clubService');

const SAMPLE_CARDS = Array.from({ length: 12 }, (_, i) => ({
  id: `p${i}`,
  name: `Pilot${i}`,
  role: ['ST', 'PL', 'GK'][i % 3],
  rating: 70 + i,
  quality: i >= 6 ? 'gold' : 'silver',
  rare: i % 2 === 0,
  region: 'América do Sul',
  league: 'Liga Pro',
  team: 'Nova Esports',
  car: 'Octane',
  hue: (i * 30) % 360,
  price: 500 + i * 250,
  s: { spd: 72, sho: 74, pas: 71, def: 69, aer: 75, bst: 73 },
}));

async function run() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rlut-stage2-test-'));
  const dbPath = path.join(tmp, 'data', 'rlut.db');
  const logger = new Logger(path.join(tmp, 'logs'));
  let passed = 0;

  function test(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  let rlutDb = new RlutDatabase(dbPath, logger);
  let svc = new ClubService(rlutDb, logger);

  try {
    test('1. Schema SQLite cria todas as tabelas relacionais e habilita foreign_keys', () => {
      const fk = rlutDb.db.prepare('PRAGMA foreign_keys').get();
      assert.strictEqual(fk.foreign_keys, 1);
      const tables = rlutDb.db.prepare("SELECT name FROM sqlite_master WHERE type='table'").all().map(r => r.name);
      for (const t of ['users', 'clubs', 'wallets', 'wallet_transactions', 'cards', 'inventory', 'squads', 'squad_slots', 'club_packs', 'pack_openings', 'match_history', 'club_stats', 'user_settings']) {
        assert.ok(tables.includes(t), `Tabela ausente: ${t}`);
      }
    });

    test('2. seedCards popula catálogo de cartas de forma idempotente', () => {
      const n1 = svc.seedCards(SAMPLE_CARDS);
      const n2 = svc.seedCards(SAMPLE_CARDS);
      assert.strictEqual(n1, 12);
      assert.strictEqual(n2, 12);
      const count = rlutDb.db.prepare('SELECT COUNT(*) AS c FROM cards').get().c;
      assert.strictEqual(count, 12);
    });

    let userAId;
    test('3. Criação de clube persiste usuário, clube, carteira, inventário sem duplicatas, elenco e pacotes', () => {
      const starterCards = [
        { id: 'p0', acquired: Date.now() },
        { id: 'p0', acquired: Date.now() }, // duplicata intencional para validar constraint UNIQUE
        { id: 'p1', acquired: Date.now() },
        { id: 'p2', acquired: Date.now() },
        { id: 'p3', acquired: Date.now() },
      ];
      const res = svc.createUserAndClub({
        displayName: 'Minoo',
        clubName: 'Supersonic United',
        shortTag: 'SSU',
        crestStyle: 'wing',
        primaryColor: '#ff8a1f',
        secondaryColor: '#142444',
        starterCards,
        starterLineup: ['p0', 'p1', 'p2'],
        starterPacks: ['gold', 'silver'],
      });
      assert.strictEqual(res.profile.club.name, 'Supersonic United');
      assert.strictEqual(res.profile.club.shortTag, 'SSU');
      assert.strictEqual(res.profile.club.crestStyle, 'wing');
      assert.strictEqual(res.profile.wallet.coins, 15000);
      assert.strictEqual(res.profile.inventory.length, 4, 'Duplicata deveria ser ignorada pela constraint UNIQUE');
      assert.deepStrictEqual(res.profile.activeSquad.lineup, ['p0', 'p1', 'p2']);
      assert.strictEqual(res.profile.club.squadOverall, 71); // avg(70,71,72) = 71
      assert.deepStrictEqual(res.profile.myPacks, ['gold', 'silver']);
      userAId = res.profile.user.id;
    });

    test('4. Atualização de moedas, inventário, elenco e pacote aberto persistem com transações', () => {
      const updated = svc.syncClubState({
        coins: 14250,
        points: 150,
        club: [
          { id: 'p0', acquired: Date.now() },
          { id: 'p1', acquired: Date.now() },
          { id: 'p2', acquired: Date.now() },
          { id: 'p3', acquired: Date.now() },
          { id: 'p8', acquired: Date.now() },
        ],
        lineup: ['p8', 'p1', 'p2'],
        myPacks: ['silver'],
        settings: { blur: 1, sfx: 2 },
        packOpenedEvent: { packCode: 'gold', cards: ['p8'], duplicateCoins: 0 },
      }, 'pack-opened');
      assert.strictEqual(updated.wallet.coins, 14250);
      assert.strictEqual(updated.inventory.length, 5);
      assert.deepStrictEqual(updated.activeSquad.lineup, ['p8', 'p1', 'p2']);
      assert.strictEqual(updated.club.squadOverall, 74); // avg(78,71,72) = 73.66 -> 74
      assert.strictEqual(updated.stats.packsOpened, 1);
      assert.strictEqual(updated.club.xp, 40);
      const txs = svc.getWalletTransactions(10);
      assert.ok(txs.some(tx => tx.currency === 'coins' && tx.delta === -750 && tx.balanceAfter === 14250));
    });

    let userBId;
    test('5. Segundo usuário/clube tem dados completamente isolados e troca de perfil funciona', () => {
      const resB = svc.createUserAndClub({
        displayName: 'Amigo RL',
        clubName: 'Nitro Titans',
        shortTag: 'NTR',
        crestStyle: 'crown',
        primaryColor: '#9d4ae6',
        secondaryColor: '#0f1b33',
        starterCards: [{ id: 'p4', acquired: Date.now() }, { id: 'p5', acquired: Date.now() }, { id: 'p6', acquired: Date.now() }],
        starterLineup: ['p4', 'p5', 'p6'],
        starterPacks: ['bronze'],
      });
      userBId = resB.profile.user.id;
      assert.strictEqual(resB.profile.club.name, 'Nitro Titans');
      assert.strictEqual(resB.profile.wallet.coins, 15000);
      assert.strictEqual(resB.profile.inventory.length, 3);
      assert.strictEqual(resB.users.length, 2);

      // Voltar para Usuário A
      const backA = svc.switchUser(userAId);
      assert.strictEqual(backA.profile.club.name, 'Supersonic United');
      assert.strictEqual(backA.profile.wallet.coins, 14250);
      assert.strictEqual(backA.profile.inventory.length, 5);
    });

    test('6. Edição de identidade visual do clube e registro de sessões/nível funcionam', () => {
      const edited = svc.updateClubIdentity({
        clubName: 'Supersonic Legends',
        shortTag: 'SSL',
        crestStyle: 'turbo',
        primaryColor: '#2fe0d2',
      });
      assert.strictEqual(edited.profile.club.name, 'Supersonic Legends');
      assert.strictEqual(edited.profile.club.shortTag, 'SSL');
      assert.strictEqual(edited.profile.club.crestStyle, 'turbo');

      // Registrar sessões para testar histórico e evolução de nível (40 XP inicial + 20 * 50 = 1040 -> Nível 2, 40 XP)
      for (let i = 0; i < 20; i++) {
        svc.recordGameSession({
          modeId: 'batalhas',
          modeName: 'Batalhas de Elenco',
          method: 'official_launcher',
          pid: 1000 + i,
          startedAt: Date.now() - 30000,
          endedAt: Date.now(),
          durationMs: 30000,
          unexpected: false,
        });
      }
      const p = svc.getActiveProfile();
      assert.strictEqual(p.stats.launchSessions, 20);
      assert.strictEqual(p.club.level, 2);
      assert.strictEqual(p.club.xp, 40);
      assert.strictEqual(svc.getMatchHistory(5).length, 5);
    });

    test('7. Persistência completa após fechar e reabrir o banco de dados SQLite', () => {
      rlutDb.close();
      rlutDb = new RlutDatabase(dbPath, logger);
      svc = new ClubService(rlutDb, logger);

      const reloaded = svc.getActiveProfile();
      assert.strictEqual(reloaded.user.id, userAId);
      assert.strictEqual(reloaded.club.name, 'Supersonic Legends');
      assert.strictEqual(reloaded.club.shortTag, 'SSL');
      assert.strictEqual(reloaded.club.level, 2);
      assert.strictEqual(reloaded.wallet.coins, 14250);
      assert.strictEqual(reloaded.inventory.length, 5);
      assert.deepStrictEqual(reloaded.activeSquad.lineup, ['p8', 'p1', 'p2']);
      assert.strictEqual(reloaded.personalState.settings.blur, 1);
      assert.strictEqual(reloaded.stats.launchSessions, 20);

      // Conferir que Usuário B também permanece intacto
      const swB = svc.switchUser(userBId);
      assert.strictEqual(swB.profile.club.name, 'Nitro Titans');
      assert.strictEqual(swB.profile.wallet.coins, 15000);
      assert.strictEqual(swB.profile.inventory.length, 3);
    });

    console.log(`\nALL ${passed} STAGE 2 DATABASE & CLUB TESTS PASSED.`);
  } finally {
    try { rlutDb.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
