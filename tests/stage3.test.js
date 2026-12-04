'use strict';
const assert = require('assert');
const fs = require('fs');
const os = require('os');
const path = require('path');

const { Logger } = require('../app/src/main/logger');
const { RlutDatabase } = require('../app/src/main/database');
const { ClubService } = require('../app/src/main/clubService');
const {
  CardPackService,
  OFFICIAL_BOTS,
  PLAYSTYLES,
  RLCS_TEAMS,
  RLCS_PRO_PLAYERS,
  STARTER_PLAYER_IDS,
  computeOverall,
} = require('../app/src/main/cardPackService');

async function run() {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'rlut-stage3-test-'));
  const dbPath = path.join(tmp, 'data', 'rlut.db');
  const logger = new Logger(path.join(tmp, 'logs'));
  let passed = 0;

  function test(name, fn) {
    fn();
    passed++;
    console.log(`PASS: ${name}`);
  }

  let db = new RlutDatabase(dbPath, logger);
  let clubSvc = new ClubService(db, logger);
  let cardSvc = new CardPackService(db, clubSvc, logger);

  try {
    clubSvc.createUserAndClub({
      displayName: 'Testador',
      clubName: 'RLBot FC',
      shortTag: 'RBF',
      crestStyle: 'team:furia',
      primaryColor: '#2fe0d2',
      secondaryColor: '#142444',
    });
    db.db.prepare('UPDATE wallets SET coins = 60000 WHERE club_id = 1').run();

    test('1. Catálogo RLCS contém os 63 originais + todos os novos jogadores do RL Career Hub sem duplicatas e com Overall até 99', () => {
      const st = cardSvc.getFullState();
      assert.strictEqual(OFFICIAL_BOTS.length, 10);
      assert.strictEqual(PLAYSTYLES.length, 10);
      assert.strictEqual(RLCS_TEAMS.length, 21);
      assert.ok(RLCS_PRO_PLAYERS.length > 63, `Esperava mais de 63 jogadores após importar RL Career Hub, obteve ${RLCS_PRO_PLAYERS.length}`);
      assert.strictEqual(st.catalog.length, RLCS_PRO_PLAYERS.length);
      assert.strictEqual(st.playstyles.length, 10);
      assert.strictEqual(st.rlcsTeams.length, 21);

      // Todos os 21 times originais possuem pelo menos seus 3 jogadores originais intactos
      const validPsIds = new Set(PLAYSTYLES.map(p => p.botCardId));
      const seenLoose = new Set();
      for (const p of st.catalog) {
        assert.ok(validPsIds.has(p.playstyleBotId), `Playstyle inválido em ${p.name}: ${p.playstyleBotId}`);
        assert.ok(p.overall >= 1 && p.overall <= 99, `Overall fora da faixa 1-99 em ${p.name}: ${p.overall}`);
        assert.strictEqual(p.stats_source, 'rl_career_hub');
        const key = p.name.replace(/ø/gi, 'o').replace(/ł/gi, 'l').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '').replace(/0/g, 'o');
        assert.ok(!seenLoose.has(key), `Jogador duplicado encontrado no catálogo: ${p.name}`);
        seenLoose.add(key);
      }
      for (const t of RLCS_TEAMS) {
        const teamPlayers = st.catalog.filter(p => p.teamId === t.id);
        assert.ok(teamPlayers.length >= 3, `Time ${t.id} deveria ter ao menos 3 jogadores, tem ${teamPlayers.length}`);
      }
      // Starter automático: 3 jogadores iniciais escalados + 1 pacote básico
      assert.strictEqual(st.inventory.length, 3);
      assert.strictEqual(st.myPacks.length, 1);
      assert.ok(st.squadOverall >= 50 && st.squadOverall <= 99);
    });

    test('2. 6 raridades configuradas e sistema suporta adicionar novas raridades', () => {
      const rars = cardSvc.getRarities();
      assert.strictEqual(rars.length, 6);
      assert.deepStrictEqual(rars.map(r => r.id), ['comum', 'rara', 'epica', 'lendaria', 'especial', 'ultimate']);
      const added = cardSvc.addRarity({ id: 'icon', name: 'Ícone', accent_color: '#ffffff', duplicate_coins: 10000 });
      assert.strictEqual(added.id, 'icon');
      assert.strictEqual(cardSvc.getRarities().length, 7);
    });

    test('3. Sistema de Overall até 99 + edição de Playstyle (Bot) e pesos recalculam corretamente', () => {
      const vatiraId = 'plr-gentle-mates-vatira';
      const resMax = cardSvc.updateBotCard(vatiraId, {
        atk: 99, def: 99, ctl: 99, pos: 99, con: 99, rct: 99,
        playstyle_bot_id: 'bot-galactusv2',
      });
      const v99 = resMax.utCards.catalog.find(b => b.id === vatiraId);
      assert.strictEqual(v99.overall, 99);
      assert.strictEqual(v99.playstyleBotId, 'bot-galactusv2');
      assert.strictEqual(v99.playstyleLabel, 'Malabarista+ · Técnico');
      assert.strictEqual(v99.stats_source, 'admin_configured');

      const res1 = cardSvc.updateBotCard(vatiraId, {
        atk: 90, def: 80, ctl: 85, pos: 75, con: 80, rct: 90,
      });
      const g1 = res1.utCards.catalog.find(b => b.id === vatiraId);
      assert.strictEqual(g1.overall, 83);

      const res2 = cardSvc.updateOverallWeights({ w_atk: 4.0, w_def: 1.0, w_ctl: 1.0, w_pos: 1.0, w_con: 1.0, w_rct: 1.0 });
      const g2 = res2.utCards.catalog.find(b => b.id === vatiraId);
      const expected = computeOverall({ atk: 90, def: 80, ctl: 85, pos: 75, con: 80, rct: 90 }, { w_atk: 4, w_def: 1, w_ctl: 1, w_pos: 1, w_con: 1, w_rct: 1 });
      assert.strictEqual(g2.overall, expected);
      assert.strictEqual(g2.overall, 86);
    });

    let purchasedPackId;
    test('4. Pacotes têm probabilidades verificáveis (100%) e compra é idempotente contra duplo clique', () => {
      const packs = cardSvc.getPackDefinitions();
      assert.strictEqual(packs.length, 6);
      for (const p of packs) {
        const sum = Object.values(p.probabilities).reduce((a, b) => a + b, 0);
        assert.ok(Math.abs(sum - 100) < 0.2, `Probabilidades de ${p.id} somam ${sum}`);
      }

      const buy1 = cardSvc.buyPack({ packId: 'pack-especial', currency: 'coins', operationId: 'op-buy-unique-1' });
      assert.strictEqual(buy1.duplicateOperation, false);
      assert.strictEqual(buy1.profile.wallet.coins, 52500);
      purchasedPackId = buy1.clubPackId;

      const buyDup = cardSvc.buyPack({ packId: 'pack-especial', currency: 'coins', operationId: 'op-buy-unique-1' });
      assert.strictEqual(buyDup.duplicateOperation, true);
      assert.strictEqual(buyDup.clubPackId, purchasedPackId);
      assert.strictEqual(buyDup.profile.wallet.coins, 52500);
      assert.strictEqual(buyDup.utCards.myPacks.length, 2);
    });

    test('5. Abertura de pacote é transacional, respeita garantia, impede duplicação de recompensas e registra histórico', () => {
      const open1 = cardSvc.openPack({ clubPackId: purchasedPackId, operationId: 'op-open-unique-1' });
      assert.strictEqual(open1.duplicateOperation, false);
      assert.strictEqual(open1.cards.length, 4);
      assert.ok(open1.cards.some(c => c.rarityTier >= 2), 'Garantia mínima de Rara não atendida');
      assert.ok(open1.cards.every(c => c.playstyleBotId && c.teamId), 'Cartas abertas devem trazer time e playstyle');
      assert.strictEqual(open1.utCards.openings.length, 1);
      const coinsAfterOpen = open1.profile.wallet.coins;
      const invLenAfterOpen = open1.utCards.inventory.length;

      const openDup = cardSvc.openPack({ clubPackId: purchasedPackId, operationId: 'op-open-unique-1' });
      assert.strictEqual(openDup.duplicateOperation, true);
      assert.strictEqual(openDup.openingId, open1.openingId);
      assert.strictEqual(openDup.profile.wallet.coins, coinsAfterOpen);
      assert.strictEqual(openDup.utCards.inventory.length, invLenAfterOpen);
      assert.strictEqual(openDup.utCards.openings.length, 1);

      assert.throws(() => cardSvc.openPack({ clubPackId: purchasedPackId, operationId: 'op-open-another' }), /já foi aberto/);
    });

    test('6. Inventário: favoritar, adicionar/retirar do elenco e nunca duplicar item', () => {
      const starter0 = STARTER_PLAYER_IDS[0];
      const fav = cardSvc.toggleFavorite(starter0);
      assert.strictEqual(fav.isFavorite, true);
      const rem = cardSvc.removeBotFromSquad(starter0);
      assert.strictEqual(rem.utCards.inventory.find(b => b.id === starter0).inSquadSlot, null);
      const asg = cardSvc.assignBotToSquad(starter0, 0);
      assert.strictEqual(asg.utCards.inventory.find(b => b.id === starter0).inSquadSlot, 0);
      const ids = asg.utCards.inventory.map(b => b.id);
      assert.strictEqual(ids.length, new Set(ids).size);
    });

    test('7. Arquitetura extensível: adicionar novo jogador com Playstyle e OVR 99 + persistência após reabrir SQLite', () => {
      const addRes = cardSvc.addBotCard({
        name: 'Kaydop',
        team_id: 'vitality',
        playstyle_bot_id: 'bot-rain',
        rarity_id: 'ultimate',
        atk: 99, def: 99, ctl: 99, pos: 99, con: 99, rct: 99,
      });
      const expectedNext = RLCS_PRO_PLAYERS.length + 1;
      assert.strictEqual(addRes.code, `RLCS-${String(expectedNext).padStart(3, '0')}`);
      assert.strictEqual(addRes.utCards.catalog.length, expectedNext);
      const kaydop = addRes.utCards.catalog.find(b => b.id === addRes.botId);
      assert.strictEqual(kaydop.overall, 99);
      assert.strictEqual(kaydop.playstyleBotId, 'bot-rain');

      cardSvc.updatePackProbabilities('pack-treino', { comum: 50, rara: 30, epica: 15, lendaria: 5, especial: 0, ultimate: 0, icon: 0 });

      db.close();
      db = new RlutDatabase(dbPath, logger);
      clubSvc = new ClubService(db, logger);
      cardSvc = new CardPackService(db, clubSvc, logger);

      const reloaded = cardSvc.getFullState();
      assert.strictEqual(reloaded.catalog.length, expectedNext);
      assert.strictEqual(reloaded.catalog.find(b => b.id === 'plr-gentle-mates-vatira').overall, 86);
      assert.strictEqual(reloaded.weights.w_atk, 4);
      assert.strictEqual(reloaded.packs.find(p => p.id === 'pack-treino').probabilities.comum, 50);
      assert.strictEqual(reloaded.openings.length, 1);
      assert.strictEqual(reloaded.inventory.find(b => b.id === STARTER_PLAYER_IDS[0]).isFavorite, true);
    });

    console.log(`\nALL ${passed} STAGE 3 RLCS PLAYERS, PLAYSTYLES, PACKS & ADMIN TESTS PASSED.`);
  } finally {
    try { db.close(); } catch {}
    fs.rmSync(tmp, { recursive: true, force: true });
  }
}

run().catch(err => {
  console.error(err);
  process.exit(1);
});
