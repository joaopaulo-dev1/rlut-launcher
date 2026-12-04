'use strict';
/* =========================================================================
   RLUT — Modos Rocket League no Hub Jogar:
     • Momentos RLCS (cenários com regras/mutators reais do Rocket League)
     • Divisão Rivals (Ranqueada Rocket League: Bronze → Lenda Supersônica SSL)
     • Champions (Estilo RLCS Major com Chaveamento / Brackets MD3 → MD5 → MD7)
     • RL Pro (Crie e evolua seu próprio piloto profissional até OVR 99)
   Todas as telas usam bordas brancas limpas e lançam partidas reais RLBot v5 offline.
   ========================================================================= */

const RL_MODE_CTX = {
  active: null, // { kind: 'momentos' | 'rivals' | 'champions' | 'rlpro', ... }
};

function getRlcsTeamById(id) {
  const list = typeof RLCS_TEAM_LOGOS !== 'undefined' ? RLCS_TEAM_LOGOS : [];
  return list.find(t => t.id === id) || null;
}

/* ---------- 1. MOMENTOS RLCS (Desafios com regras reais de Rocket League) ---------- */
const RL_MOMENTS = [
  {
    id: 'mom-sam-furia',
    chapter: 'Capítulo 1 · Clássico SAM',
    title: 'Choque Sul-Americano',
    desc: 'Enfrente a FURIA Esports no DFH Stadium em um 3v3 completo com seu elenco titular.',
    teamId: 'furia',
    format: 3,
    map: 'Stadium_P',
    arenaLabel: 'DFH Stadium',
    boost: 'NormalBoost',
    boostLabel: 'Boost Normal',
    matchLength: 'FiveMinutes',
    stars: 3,
    coins: 800,
    tag: '3v3 · SOCCAR',
  },
  {
    id: 'mom-1v1-vitality',
    chapter: 'Capítulo 1 · Duelo Solo',
    title: '1v1 contra a Vitality',
    desc: 'Sem companheiros: encare o principal atacante da Team Vitality mano a mano em Mannfield.',
    teamId: 'vitality',
    format: 1,
    map: 'EuroStadium_P',
    arenaLabel: 'Mannfield',
    boost: 'NormalBoost',
    boostLabel: 'Boost Normal',
    matchLength: 'FiveMinutes',
    stars: 4,
    coins: 1100,
    tag: '1v1 · DUELO PRO',
  },
  {
    id: 'mom-noboost-nrg',
    chapter: 'Capítulo 2 · Controle Total',
    title: 'Muralha Sem Boost',
    desc: 'Posicionamento puro! Vença a NRG Esports em Beckwith Park com boost totalmente desativado.',
    teamId: 'nrg',
    format: 3,
    map: 'Park_P',
    arenaLabel: 'Beckwith Park',
    boost: 'NoBoost',
    boostLabel: 'Sem Boost',
    matchLength: 'FiveMinutes',
    stars: 5,
    coins: 1400,
    tag: '3v3 · SEM BOOST',
  },
  {
    id: 'mom-unlim-kc',
    chapter: 'Capítulo 2 · Velocidade Máxima',
    title: 'Turbo Ilimitado vs Karmine Corp',
    desc: 'Jogo aéreo frenético sem parar: derrote a Karmine Corp em Neo Tokyo com turbo infinito.',
    teamId: 'karmine-corp',
    format: 3,
    map: 'NeoTokyo_Standard_P',
    arenaLabel: 'Neo Tokyo',
    boost: 'UnlimitedBoost',
    boostLabel: 'Boost Ilimitado',
    matchLength: 'FiveMinutes',
    stars: 4,
    coins: 1200,
    tag: '3v3 · TURBO INFINITO',
  },
  {
    id: 'mom-2v2-geng',
    chapter: 'Capítulo 3 · Duplas Elite',
    title: 'Dupla Letal em Utopia',
    desc: 'Entre em 2v2 ao lado do seu melhor bot titular para bater a Gen.G Mobil1 Racing.',
    teamId: 'geng',
    format: 2,
    map: 'UtopiaStadium_P',
    arenaLabel: 'Utopia Coliseum',
    boost: 'RapidRecharge',
    boostLabel: 'Recarga Rápida',
    matchLength: 'FiveMinutes',
    stars: 4,
    coins: 1250,
    tag: '2v2 · RECARGA RÁPIDA',
  },
  {
    id: 'mom-final-g2',
    chapter: 'Capítulo 3 · Grande Decisão',
    title: 'Noite de Major em Champions Field',
    desc: 'Série MD3 decisiva contra a G2 Esports no palco do Mundial. Vença 2 jogos para levantar a estrela máxima.',
    teamId: 'g2-esports',
    format: 3,
    map: 'cs_p',
    arenaLabel: 'Champions Field',
    boost: 'NormalBoost',
    boostLabel: 'Boost Normal',
    matchLength: 'FiveMinutes',
    seriesLength: 'ThreeGames',
    stars: 6,
    coins: 2200,
    tag: '3v3 · MD3 MAJOR',
  },
];

/* ---------- 2. DIVISÃO RIVALS (Ranqueada Rocket League: Bronze → SSL) ---------- */
const RL_RANKS = [
  { id: 'bronze1', name: 'Bronze I', min: 0, max: 249, color: '#cd8c52', tier: 'BRONZE', pool: ['kru-esports', 'w7m', 'pain-gaming'] },
  { id: 'bronze2', name: 'Bronze II', min: 250, max: 329, color: '#cd8c52', tier: 'BRONZE', pool: ['kru-esports', 'w7m', 'pain-gaming'] },
  { id: 'bronze3', name: 'Bronze III', min: 330, max: 409, color: '#d9985f', tier: 'BRONZE', pool: ['pain-gaming', 'shopify-rebellion', 'dignitas'] },
  { id: 'silver1', name: 'Prata I', min: 410, max: 479, color: '#c8d2de', tier: 'PRATA', pool: ['shopify-rebellion', 'dignitas', 'moist'] },
  { id: 'silver2', name: 'Prata II', min: 480, max: 549, color: '#d5dee8', tier: 'PRATA', pool: ['moist', 'complexity', 'dignitas'] },
  { id: 'silver3', name: 'Prata III', min: 550, max: 619, color: '#e6edf5', tier: 'PRATA', pool: ['complexity', 'cloud9', 'team-liquid'] },
  { id: 'gold1', name: 'Ouro I', min: 620, max: 689, color: '#f0c24b', tier: 'OURO', pool: ['cloud9', 'team-liquid', 'spacestation'] },
  { id: 'gold2', name: 'Ouro II', min: 690, max: 759, color: '#f5cc58', tier: 'OURO', pool: ['spacestation', 'nip', 'mibr'] },
  { id: 'gold3', name: 'Ouro III', min: 760, max: 829, color: '#ffd86b', tier: 'OURO', pool: ['mibr', 'nip', 'team-secret'] },
  { id: 'plat1', name: 'Platina I', min: 830, max: 899, color: '#58d2e8', tier: 'PLATINA', pool: ['team-secret', 'mibr', 'furia'] },
  { id: 'plat2', name: 'Platina II', min: 900, max: 969, color: '#6ee0f5', tier: 'PLATINA', pool: ['furia', 'team-secret', 'spacestation'] },
  { id: 'plat3', name: 'Platina III', min: 970, max: 1039, color: '#8aeaff', tier: 'PLATINA', pool: ['furia', 'gentle-mates', 'nrg'] },
  { id: 'dia1', name: 'Diamante I', min: 1040, max: 1119, color: '#4c92ff', tier: 'DIAMANTE', pool: ['furia', 'nrg', 'geng'] },
  { id: 'dia2', name: 'Diamante II', min: 1120, max: 1199, color: '#63a3ff', tier: 'DIAMANTE', pool: ['nrg', 'geng', 'team-bds'] },
  { id: 'dia3', name: 'Diamante III', min: 1200, max: 1279, color: '#82b7ff', tier: 'DIAMANTE', pool: ['team-bds', 'gentle-mates', 'nrg'] },
  { id: 'champ1', name: 'Campeão I', min: 1280, max: 1369, color: '#b06cff', tier: 'CAMPEÃO', pool: ['team-bds', 'geng', 'gentle-mates'] },
  { id: 'champ2', name: 'Campeão II', min: 1370, max: 1459, color: '#c185ff', tier: 'CAMPEÃO', pool: ['gentle-mates', 'vitality', 'g2-esports'] },
  { id: 'champ3', name: 'Campeão III', min: 1460, max: 1549, color: '#d4a6ff', tier: 'CAMPEÃO', pool: ['g2-esports', 'vitality', 'karmine-corp'] },
  { id: 'gc1', name: 'Grande Campeão I', min: 1550, max: 1659, color: '#ff4f6d', tier: 'GRANDE CAMPEÃO', pool: ['vitality', 'karmine-corp', 'g2-esports'] },
  { id: 'gc2', name: 'Grande Campeão II', min: 1660, max: 1769, color: '#ff6680', tier: 'GRANDE CAMPEÃO', pool: ['karmine-corp', 'vitality', 'g2-esports'] },
  { id: 'gc3', name: 'Grande Campeão III', min: 1770, max: 1879, color: '#ff7d93', tier: 'GRANDE CAMPEÃO', pool: ['vitality', 'karmine-corp', 'g2-esports'] },
  { id: 'ssl', name: 'Lenda Supersônica', min: 1880, max: 9999, color: '#ffffff', tier: 'SSL', pool: ['vitality', 'karmine-corp', 'g2-esports'] },
];

const RIVALS_WEEKLY_TIERS = [
  { id: 'w3', wins: 3, label: '3 Vitórias', rewardText: '2.500 Moedas', coins: 2500 },
  { id: 'w7', wins: 7, label: '7 Vitórias', rewardText: 'Pacote Especial RLCS', botPack: 'pack-especial' },
  { id: 'w12', wins: 12, label: '12 Vitórias', rewardText: 'Pacote Tático Elite', botPack: 'pack-tatico' },
];

function getRivalsState() {
  if (!S.rlRivals || typeof S.rlRivals !== 'object') {
    S.rlRivals = { mmr: 900, wins: 0, losses: 0, streak: 0, weeklyWins: 0, claimed: [], opponentId: 'furia' };
  }
  if (!Array.isArray(S.rlRivals.claimed)) S.rlRivals.claimed = [];
  return S.rlRivals;
}

function getRankForMmr(mmr) {
  const n = Math.max(0, Number(mmr) || 0);
  const idx = RL_RANKS.findIndex(r => n >= r.min && n <= r.max);
  const rank = RL_RANKS[idx >= 0 ? idx : RL_RANKS.length - 1];
  const next = RL_RANKS[Math.min(RL_RANKS.length - 1, (idx >= 0 ? idx : RL_RANKS.length - 1) + 1)];
  const span = Math.max(1, (rank.max - rank.min) + 1);
  const pct = rank.id === 'ssl' ? 100 : Math.min(100, Math.max(0, Math.round(((n - rank.min) / span) * 100)));
  return { rank, next, pct, idx };
}

function rankCrestSVG(rank) {
  const c = rank?.color || '#ffffff';
  const isSsl = rank?.id === 'ssl';
  return `<svg viewBox="0 0 100 110" class="rv-crest-svg">
    <polygon points="50,6 92,26 84,82 50,104 16,82 8,26" fill="rgba(255,255,255,.06)" stroke="${c}" stroke-width="3.5"/>
    <polygon points="50,18 80,33 74,74 50,92 26,74 20,33" fill="${c}" fill-opacity="${isSsl ? '.22' : '.16'}" stroke="${c}" stroke-width="1.8"/>
    <path d="M50 30 L57 46 L74 48 L61 59 L65 76 L50 67 L35 76 L39 59 L26 48 L43 46 Z" fill="${c}"/>
  </svg>`;
}

function pickRivalsOpponent(mmr) {
  const { rank } = getRankForMmr(mmr);
  const pool = rank.pool || ['furia', 'nrg', 'vitality'];
  return pool[Math.floor(Math.random() * pool.length)];
}

/* ---------- 3. CHAMPIONS (RLCS Major — Brackets 8 Times: Quartas MD3 → Semis MD5 → Final MD7) ---------- */
const RLCS_MAJOR_SEEDS = ['furia', 'nrg', 'vitality', 'karmine-corp', 'geng', 'g2-esports', 'gentle-mates'];

function buildFreshChampionsBracket() {
  const clubName = UT.profile?.club?.name || S.clubName || 'Meu Clube';
  const clubTag = UT.profile?.club?.shortTag || 'RLU';
  const seeds = [...RLCS_MAJOR_SEEDS].sort(() => Math.random() - 0.5).slice(0, 7);
  const toTeam = id => {
    const t = typeof getRlcsTeamById === 'function' ? getRlcsTeamById(id) : null;
    return { id, name: t?.name || id, tag: t?.tag || id.slice(0, 3).toUpperCase(), img: t?.img || '', isUser: false };
  };
  const userTeam = { id: '__user__', name: clubName, tag: clubTag, img: '', isUser: true };
  return {
    season: (S.rlChampions?.season || 0) + 1,
    titles: S.rlChampions?.titles || 0,
    round: 0, // 0 = Quartas (MD3), 1 = Semis (MD5), 2 = Grande Final (MD7), 3 = Campeão
    eliminated: false,
    qf: [
      { a: userTeam, b: toTeam(seeds[0]), sa: null, sb: null, winner: null },
      { a: toTeam(seeds[1]), b: toTeam(seeds[2]), sa: null, sb: null, winner: null },
      { a: toTeam(seeds[3]), b: toTeam(seeds[4]), sa: null, sb: null, winner: null },
      { a: toTeam(seeds[5]), b: toTeam(seeds[6]), sa: null, sb: null, winner: null },
    ],
    sf: [
      { a: null, b: null, sa: null, sb: null, winner: null },
      { a: null, b: null, sa: null, sb: null, winner: null },
    ],
    gf: { a: null, b: null, sa: null, sb: null, winner: null },
    champion: null,
  };
}

function getChampionsState() {
  if (!S.rlChampions || !Array.isArray(S.rlChampions.qf)) {
    S.rlChampions = buildFreshChampionsBracket();
  } else {
    // Mantém o nome atualizado do clube do usuário no bracket
    const clubName = UT.profile?.club?.name || S.clubName || 'Meu Clube';
    const clubTag = UT.profile?.club?.shortTag || 'RLU';
    const syncName = t => {
      if (!t) return;
      if (t.isUser) { t.name = clubName; t.tag = clubTag; return; }
      const real = getRlcsTeamById(t.id);
      if (real) { t.name = real.name; t.tag = real.tag || t.tag; t.img = real.img || t.img; }
    };
    S.rlChampions.qf.forEach(m => { syncName(m.a); syncName(m.b); syncName(m.winner); });
    S.rlChampions.sf.forEach(m => { syncName(m.a); syncName(m.b); syncName(m.winner); });
    syncName(S.rlChampions.gf?.a); syncName(S.rlChampions.gf?.b); syncName(S.rlChampions.gf?.winner);
    syncName(S.rlChampions.champion);
  }
  return S.rlChampions;
}

function getUserNextBracketMatch(ch) {
  if (!ch || ch.eliminated || ch.champion) return null;
  if (ch.round === 0) return { round: 0, label: 'Quartas de Final · MD3', seriesLength: 'ThreeGames', winsNeeded: 2, match: ch.qf[0], opp: ch.qf[0].b };
  if (ch.round === 1) return { round: 1, label: 'Semifinal RLCS · MD5', seriesLength: 'FiveGames', winsNeeded: 3, match: ch.sf[0], opp: ch.sf[0].b };
  if (ch.round === 2) return { round: 2, label: 'Grande Final RLCS · MD7', seriesLength: 'SevenGames', winsNeeded: 4, match: ch.gf, opp: ch.gf.b };
  return null;
}

function simSeriesScore(winsNeeded) {
  const loserWins = Math.floor(Math.random() * winsNeeded);
  return Math.random() < 0.5 ? [winsNeeded, loserWins] : [loserWins, winsNeeded];
}

function advanceChampionsBracket(userWon, blueWins, orangeWins) {
  const ch = getChampionsState();
  const next = getUserNextBracketMatch(ch);
  if (!next) return;
  const { round, winsNeeded, match } = next;
  const sa = userWon ? Math.max(winsNeeded, Number(blueWins) || winsNeeded) : Math.min(winsNeeded - 1, Number(blueWins) || 0);
  const sb = userWon ? Math.min(winsNeeded - 1, Number(orangeWins) || 0) : Math.max(winsNeeded, Number(orangeWins) || winsNeeded);
  match.sa = sa;
  match.sb = sb;
  match.winner = userWon ? match.a : match.b;

  if (round === 0) {
    // Simula as outras 3 quartas de final
    for (let i = 1; i < 4; i++) {
      const m = ch.qf[i];
      const [x, y] = simSeriesScore(2);
      m.sa = x; m.sb = y; m.winner = x > y ? m.a : m.b;
    }
    ch.sf[0].a = ch.qf[0].winner;
    ch.sf[0].b = ch.qf[1].winner;
    ch.sf[1].a = ch.qf[2].winner;
    ch.sf[1].b = ch.qf[3].winner;
    if (userWon) ch.round = 1;
    else ch.eliminated = true;
  } else if (round === 1) {
    const [x, y] = simSeriesScore(3);
    ch.sf[1].sa = x; ch.sf[1].sb = y; ch.sf[1].winner = x > y ? ch.sf[1].a : ch.sf[1].b;
    ch.gf.a = ch.sf[0].winner;
    ch.gf.b = ch.sf[1].winner;
    if (userWon) ch.round = 2;
    else ch.eliminated = true;
  } else if (round === 2) {
    ch.champion = match.winner;
    if (userWon) {
      ch.round = 3;
      ch.titles = (ch.titles || 0) + 1;
      // Recompensa de Campeão RLCS!
      if (window.rlutAPI?.cards?.grantReward) {
        window.rlutAPI.cards.grantReward({ coins: 15000, botPack: 'pack-premium', reason: 'rlcs_champions_title' }).catch(() => {});
      }
      toast('🏆 CAMPEÃO DO MAJOR RLCS! +15.000 Moedas + Pacote Premium Supersonic!');
    } else {
      ch.eliminated = true;
    }
  }
  save();
}

/* ---------- 4. RL PRO (Crie e evolua seu próprio piloto profissional) ---------- */
const RLPRO_ARCHETYPES = [
  { id: 'striker', name: 'Finalizador Aéreo', desc: 'Especialista em flip resets, double taps e finalizações no ângulo.', base: { atk: 80, def: 64, ctl: 76, pos: 70, con: 70, rct: 76 } },
  { id: 'playmaker', name: 'Maestro Tiki-Taka', desc: 'Domina passes rápidos, dribles controlados e visão de jogo de 3v3.', base: { atk: 72, def: 68, ctl: 80, pos: 78, con: 74, rct: 74 } },
  { id: 'guardian', name: 'Muralha Defensiva', desc: 'Shadow defense impecável, defesas na linha do gol e contra-ataques.', base: { atk: 66, def: 82, ctl: 72, pos: 78, con: 78, rct: 74 } },
  { id: 'demo', name: 'Demolidor Turbo', desc: 'Pressão constante no campo ofensivo, roubos de boost e demolições.', base: { atk: 76, def: 72, ctl: 70, pos: 74, con: 76, rct: 80 } },
];
const RLPRO_CARS = ['Octane', 'Fennec', 'Dominus', 'Breakout'];
const RLPRO_POSITIONS = [
  { id: 'ATA', label: 'Atacante (ATA)' },
  { id: 'ARM', label: 'Armador (ARM)' },
  { id: 'GOL', label: 'Goleiro (GOL)' },
];
const RLPRO_REGIONS = ['SAM', 'NA', 'EU', 'MENA'];

function getRlProState() {
  if (!S.rlPro || typeof S.rlPro !== 'object') {
    const defName = (UT.profile?.user?.displayName || S.clubName || 'Meu Piloto').slice(0, 18);
    S.rlPro = {
      name: defName,
      region: 'SAM',
      position: 'ATA',
      car: 'Fennec',
      archetype: 'striker',
      level: 1,
      xp: 0,
      matches: 0,
      wins: 0,
      skillPoints: 5,
      bonus: { atk: 0, def: 0, ctl: 0, pos: 0, con: 0, rct: 0 },
    };
  }
  if (!S.rlPro.bonus) S.rlPro.bonus = { atk: 0, def: 0, ctl: 0, pos: 0, con: 0, rct: 0 };
  return S.rlPro;
}

function computeRlProStats(pro) {
  const arch = RLPRO_ARCHETYPES.find(a => a.id === pro.archetype) || RLPRO_ARCHETYPES[0];
  const stats = {};
  for (const k of ['atk', 'def', 'ctl', 'pos', 'con', 'rct']) {
    stats[k] = Math.min(99, (arch.base[k] || 70) + Number(pro.bonus?.[k] || 0));
  }
  const overall = Math.min(99, Math.round((stats.atk + stats.def + stats.ctl + stats.pos + stats.con + stats.rct) / 6));
  return { arch, stats, overall };
}

/* ---------- Helper compartilhado: lança partida real RLBot v5 para qualquer modo ---------- */
async function launchDirectRlModeMatch({ modeId, modeName, teamId, format = 3, map = 'Stadium_P', boost = 'NormalBoost', matchLength = 'FiveMinutes', seriesLength = 'Unlimited', gameMode = 'Soccar', context = null }) {
  if (isAiMatchBusy()) {
    toast('Já existe uma partida RLBot em andamento.');
    return;
  }
  if (!UT_SQUADS.ready) await refreshSquadsState();
  if (!RLBOT_UI.report) await refreshRlbotState(false);

  const d = RLBOT_UI.draft;
  d.modeId = modeId;
  d.modeName = modeName;
  d.format = format;
  d.includeHuman = true;
  d.map = map;
  d.boost = boost;
  d.matchLength = matchLength;
  d.seriesLength = seriesLength;
  d.gameMode = gameMode;
  if (teamId) {
    d.awayCustomBots = false;
    applyAwayTeamPreset(teamId);
  }
  ensureAiDraftTeams(d.squadId);

  RL_MODE_CTX.active = context;
  await triggerStartAiMatch(false);
}

/* ---------- Hook pós-partida: aplica progressão real ao encerrar partida de qualquer modo ---------- */
function handleRlModeMatchEnded(state) {
  const ctx = RL_MODE_CTX.active;
  RL_MODE_CTX.active = null;
  if (!ctx || !state) return;

  const bo = Number(state.seriesBestOf || 1);
  const blue = bo > 1 ? Number(state.seriesBlueWins || 0) : Number(state.blueScore || 0);
  const orange = bo > 1 ? Number(state.seriesOrangeWins || 0) : Number(state.orangeScore || 0);
  const won = blue > orange;

  if (ctx.kind === 'momentos') {
    if (!S.rlMoments) S.rlMoments = { done: [], stars: 0 };
    const m = RL_MOMENTS.find(x => x.id === ctx.momentId);
    if (won && m) {
      if (!S.rlMoments.done.includes(m.id)) {
        S.rlMoments.done.push(m.id);
        S.rlMoments.stars = (S.rlMoments.stars || 0) + m.stars;
        if (window.rlutAPI?.cards?.grantReward) {
          window.rlutAPI.cards.grantReward({ coins: m.coins, reason: `momento:${m.id}` }).catch(() => {});
        }
        toast(`★ Momento "${m.title}" concluído! +${m.stars} Estrelas e +${fmt(m.coins)} Moedas!`);
      } else {
        toast(`Momento "${m.title}" vencido novamente!`);
      }
      save();
    }
  } else if (ctx.kind === 'rivals') {
    const rv = getRivalsState();
    const delta = won ? 28 + Math.min(12, rv.streak * 4) : -18;
    rv.mmr = Math.max(100, rv.mmr + delta);
    if (won) {
      rv.wins += 1;
      rv.weeklyWins += 1;
      rv.streak += 1;
    } else {
      rv.losses += 1;
      rv.streak = 0;
    }
    rv.opponentId = pickRivalsOpponent(rv.mmr);
    const { rank } = getRankForMmr(rv.mmr);
    save();
    toast(`Divisão Rivals: ${delta >= 0 ? `+${delta}` : delta} MMR → ${rank.name} (${rv.mmr} MMR)`);
  } else if (ctx.kind === 'champions') {
    advanceChampionsBracket(won, state.seriesBlueWins, state.seriesOrangeWins);
  } else if (ctx.kind === 'rlpro') {
    const pro = getRlProState();
    pro.matches += 1;
    if (won) pro.wins += 1;
    const gainXp = won ? 280 : 140;
    pro.xp += gainXp;
    let lvUps = 0;
    while (pro.xp >= 400) {
      pro.xp -= 400;
      pro.level += 1;
      pro.skillPoints += 2;
      lvUps += 1;
    }
    save();
    toast(lvUps > 0
      ? `RL Pro: ${pro.name} subiu para Nível ${pro.level}! (+${lvUps * 2} Pontos de Atributo)`
      : `RL Pro: +${gainXp} XP para ${pro.name}!`);
  }
}

/* =========================================================================
   REGISTRO DOS 4 NOVOS LAYOUTS (TODOS COM BORDAS BRANCAS LIMPAS)
   ========================================================================= */
function registerRocketModesLayouts(LAYOUTS) {
  /* ----- 1. MOMENTOS RLCS ----- */
  LAYOUTS.moments = {
    hints: () => [['A', 'Jogar Momento'], ['B', 'Voltar']],
    render() {
      if (!S.rlMoments) S.rlMoments = { done: [], stars: 0 };
      const doneSet = new Set(S.rlMoments.done || []);
      const totalStars = RL_MOMENTS.reduce((a, b) => a + b.stars, 0);
      const earnedStars = RL_MOMENTS.filter(m => doneSet.has(m.id)).reduce((a, b) => a + b.stars, 0);

      return `<div class="rlm-wrap">
        <div class="rlm-head stg">
          <div>
            <h2>MOMENTOS RLCS</h2>
            <p>Desafios reais no Rocket League (RLBot v5 offline) com regras especiais de arena, boost e formato.</p>
          </div>
          <div class="rlm-pill-stat">
            <span>★ ${earnedStars} / ${totalStars} Estrelas</span>
            <i>${doneSet.size} / ${RL_MOMENTS.length} concluídos</i>
          </div>
        </div>
        <div class="rlm-grid">
          ${RL_MOMENTS.map((m, idx) => {
            const done = doneSet.has(m.id);
            const opp = typeof getRlcsTeamById === 'function' ? getRlcsTeamById(m.teamId) : null;
            return `<div class="rlm-card nav stg ${done ? 'is-done' : ''}" data-id="mom:${m.id}" data-mom="${m.id}" ${idx === 0 ? 'data-default' : ''}>
              <div class="rlm-top">
                <span class="rlm-tag">${esc(m.tag)}</span>
                <span class="rlm-stars">${done ? '✓ CONCLUÍDO' : `★ +${m.stars} · +${fmt(m.coins)}`}</span>
              </div>
              <div class="rlm-mid">
                <div class="rlm-info">
                  <small>${esc(m.chapter)}</small>
                  <b>${esc(m.title)}</b>
                  <p>${esc(m.desc)}</p>
                </div>
                ${opp?.img ? `<img class="rlm-opp-logo" src="${esc(opp.img)}" alt="${esc(opp.name)}">` : ''}
              </div>
              <div class="rlm-foot">
                <span>${esc(m.arenaLabel)} · ${esc(m.boostLabel)}</span>
                <em>Jogar Agora ›</em>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    },
    async onSelect(el) {
      const m = RL_MOMENTS.find(x => x.id === el?.dataset?.mom);
      if (!m) return;
      await launchDirectRlModeMatch({
        modeId: 'momentos',
        modeName: `Momento: ${m.title}`,
        teamId: m.teamId,
        format: m.format,
        map: m.map,
        boost: m.boost,
        matchLength: m.matchLength,
        seriesLength: m.seriesLength || 'Unlimited',
        context: { kind: 'momentos', momentId: m.id },
      });
    },
  };

  /* ----- 2. DIVISÃO RIVALS (RANQUEADA ROCKET LEAGUE) ----- */
  LAYOUTS.rivals = {
    hints: () => [['A', 'Jogar / Resgatar'], ['X', 'Novo Adversário'], ['B', 'Voltar']],
    render() {
      const rv = getRivalsState();
      if (!rv.opponentId) rv.opponentId = pickRivalsOpponent(rv.mmr);
      const { rank, next, pct } = getRankForMmr(rv.mmr);
      const opp = typeof getRlcsTeamById === 'function' ? getRlcsTeamById(rv.opponentId) : null;
      const tierBadges = ['BRONZE', 'PRATA', 'OURO', 'PLATINA', 'DIAMANTE', 'CAMPEÃO', 'GRANDE CAMPEÃO', 'SSL'];

      return `<div class="rv-wrap">
        <div class="rv-left stg">
          <div class="rv-rank-card">
            <div class="rv-rank-top">
              <span class="rv-kicker">RANQUEADA ROCKET LEAGUE · 3v3 SOCCAR</span>
              <span class="rv-mmr-pill">${rv.mmr} MMR</span>
            </div>
            <div class="rv-rank-main">
              ${rankCrestSVG(rank)}
              <div>
                <h2 style="color:${esc(rank.color)}">${esc(rank.name)}</h2>
                <p>${rank.id === 'ssl' ? 'Topo absoluto do Rocket League Ultimate Team!' : `Próxima patente: ${esc(next.name)} (${next.min} MMR)`}</p>
                <div class="rv-bar"><i style="width:${pct}%"></i></div>
              </div>
            </div>
            <div class="rv-stats-row">
              <div><small>VITÓRIAS</small><b>${rv.wins}</b></div>
              <div><small>DERROTAS</small><b>${rv.losses}</b></div>
              <div><small>SEQUÊNCIA</small><b>${rv.streak} 🔥</b></div>
              <div><small>SEMANA</small><b>${rv.weeklyWins} V</b></div>
            </div>
          </div>

          <div class="rv-ladder">
            ${tierBadges.map(t => `<span class="${rank.tier === t ? 'on' : ''}">${esc(t)}</span>`).join('')}
          </div>

          <div class="rv-rewards">
            <div class="rv-rew-head">
              <b>Recompensas Semanais</b>
              <span>${rv.weeklyWins} / 12 vitórias na semana</span>
            </div>
            <div class="rv-rew-grid">
              ${RIVALS_WEEKLY_TIERS.map(t => {
                const reached = rv.weeklyWins >= t.wins;
                const claimed = rv.claimed.includes(t.id);
                return `<div class="rv-rew-card nav ${reached && !claimed ? 'can-claim' : ''} ${claimed ? 'is-claimed' : ''}" data-id="claim:${t.id}" data-claim="${t.id}">
                  <small>${esc(t.label)}</small>
                  <b>${esc(t.rewardText)}</b>
                  <em>${claimed ? '✓ Resgatado' : reached ? 'Resgatar Agora' : `Faltam ${t.wins - rv.weeklyWins}`}</em>
                </div>`;
              }).join('')}
            </div>
          </div>
        </div>

        <div class="rv-right stg">
          <div class="rv-match-card">
            <span class="rv-kicker">PRÓXIMO CONFRONTO RANQUEADO</span>
            ${opp?.img ? `<img class="rv-opp-img" src="${esc(opp.img)}" alt="${esc(opp.name)}">` : ''}
            <h3>${esc(opp?.name || 'FURIA Esports')}</h3>
            <p class="rv-opp-sub">Conferência ${esc(opp?.region || 'SAM')} · Escalado para ${esc(rank.name)}</p>
            <div class="rv-stake">
              <span>Vitória: <b>+${28 + Math.min(12, rv.streak * 4)} MMR</b></span>
              <span>Derrota: <b>-18 MMR</b></span>
            </div>
            <div class="btn nav primary rv-play-btn" data-id="play-rivals" data-default>JOGAR RANQUEADA (3v3 · MD1)</div>
            <div class="btn nav rv-reroll-btn" data-id="reroll-rivals">Buscar Outro Adversário</div>
          </div>
        </div>
      </div>`;
    },
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      const rv = getRivalsState();
      if (id === 'play-rivals') {
        const { rank } = getRankForMmr(rv.mmr);
        await launchDirectRlModeMatch({
          modeId: 'rivals',
          modeName: `Divisão Rivals (${rank.name})`,
          teamId: rv.opponentId || 'furia',
          format: 3,
          map: 'cs_p',
          boost: 'NormalBoost',
          seriesLength: 'Unlimited',
          context: { kind: 'rivals' },
        });
        return;
      }
      if (id === 'reroll-rivals') {
        rv.opponentId = pickRivalsOpponent(rv.mmr);
        sfx('move');
        save();
        refreshPage();
        return;
      }
      if (id && id.startsWith('claim:')) {
        const tier = RIVALS_WEEKLY_TIERS.find(t => t.id === el.dataset.claim);
        if (!tier) return;
        if (rv.claimed.includes(tier.id)) { toast('Recompensa já resgatada'); return; }
        if (rv.weeklyWins < tier.wins) { sfx('error'); toast(`Vença ${tier.wins} partidas na semana para liberar`); return; }
        rv.claimed.push(tier.id);
        save();
        if (window.rlutAPI?.cards?.grantReward) {
          const res = await window.rlutAPI.cards.grantReward({ coins: tier.coins || 0, botPack: tier.botPack || null, reason: `rivals_weekly:${tier.id}` });
          if (res?.profile && typeof hydrateStateFromProfile === 'function') hydrateStateFromProfile(res.profile);
          if (res?.utCards && typeof applyCardsState === 'function') applyCardsState(res.utCards);
        }
        sfx('snap');
        toast(`Recompensa resgatada: ${tier.rewardText}!`);
        refreshPage();
      }
    },
    onButton(b) {
      if (b === 'X') {
        const rv = getRivalsState();
        rv.opponentId = pickRivalsOpponent(rv.mmr);
        sfx('move');
        save();
        refreshPage();
      }
    },
  };

  /* ----- 3. CHAMPIONS (RLCS MAJOR — BRACKETS) ----- */
  LAYOUTS.champions = {
    hints: () => [['A', 'Jogar Série / Ação'], ['X', 'Novo Bracket'], ['B', 'Voltar']],
    render() {
      const ch = getChampionsState();
      const next = getUserNextBracketMatch(ch);

      const renderSlot = (t, score, isWin) => {
        if (!t) return `<div class="br-team is-tbd"><span>A definir</span><em>—</em></div>`;
        return `<div class="br-team ${t.isUser ? 'is-user' : ''} ${isWin ? 'is-win' : ''}">
          ${t.img ? `<img src="${esc(t.img)}" alt="">` : `<i class="br-u-dot">${esc((t.tag || 'RL').slice(0, 3))}</i>`}
          <span>${esc(t.name)}</span>
          <em>${score == null ? '—' : score}</em>
        </div>`;
      };
      const renderMatch = (m, active) => `<div class="br-match ${active ? 'is-active' : ''}">
        ${renderSlot(m?.a, m?.sa, m?.winner && m?.a && m.winner.id === m.a.id)}
        ${renderSlot(m?.b, m?.sb, m?.winner && m?.b && m.winner.id === m.b.id)}
      </div>`;

      const statusText = ch.champion?.isUser
        ? '🏆 VOCÊ É O CAMPEÃO DO MAJOR RLCS!'
        : ch.eliminated
          ? 'Você foi eliminado deste Major. Inicie um novo Bracket para tentar o título!'
          : `${next.label} · vs ${next.opp?.name || 'RLCS'}`;

      return `<div class="ch-wrap">
        <div class="ch-head stg">
          <div>
            <h2>RLCS CHAMPIONS · MAJOR #${ch.season}</h2>
            <p>${esc(statusText)}</p>
          </div>
          <div class="ch-head-right">
            <span class="ch-titles">🏆 ${ch.titles || 0} Título${(ch.titles || 0) === 1 ? '' : 's'}</span>
            ${next
              ? `<div class="btn nav primary ch-play-btn" data-id="play-bracket" data-default>JOGAR ${esc(next.label.toUpperCase())}</div>`
              : `<div class="btn nav primary ch-play-btn" data-id="reset-bracket" data-default>INICIAR NOVO BRACKET RLCS</div>`}
            ${next ? `<div class="btn nav ch-reset-btn" data-id="reset-bracket">Novo Bracket</div>` : ''}
          </div>
        </div>

        <div class="br-board stg">
          <div class="br-col">
            <div class="br-col-h">QUARTAS DE FINAL · MD3</div>
            <div class="br-col-list qf">
              ${ch.qf.map((m, i) => renderMatch(m, next && next.round === 0 && i === 0)).join('')}
            </div>
          </div>

          <div class="br-col">
            <div class="br-col-h">SEMIFINAIS · MD5</div>
            <div class="br-col-list sf">
              ${ch.sf.map((m, i) => renderMatch(m, next && next.round === 1 && i === 0)).join('')}
            </div>
          </div>

          <div class="br-col">
            <div class="br-col-h">GRANDE FINAL · MD7</div>
            <div class="br-col-list gf">
              ${renderMatch(ch.gf, next && next.round === 2)}
            </div>
          </div>

          <div class="br-col">
            <div class="br-col-h">CAMPEÃO RLCS</div>
            <div class="br-trophy-box ${ch.champion?.isUser ? 'is-champ' : ''}">
              <div class="br-cup">🏆</div>
              <b>${esc(ch.champion ? ch.champion.name : 'Troféu do Major')}</b>
              <small>${ch.champion ? 'Campeão da Temporada' : 'Prêmio: +15.000 Moedas + Pacote Premium'}</small>
            </div>
          </div>
        </div>
      </div>`;
    },
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      if (id === 'reset-bracket') {
        S.rlChampions = buildFreshChampionsBracket();
        save();
        sfx('snap');
        toast('Novo Bracket RLCS sorteado! Quartas de Final MD3 prontas.');
        refreshPage();
        return;
      }
      if (id === 'play-bracket') {
        const ch = getChampionsState();
        const next = getUserNextBracketMatch(ch);
        if (!next || !next.opp) return;
        await launchDirectRlModeMatch({
          modeId: 'champions',
          modeName: `RLCS ${next.label}`,
          teamId: next.opp.id,
          format: 3,
          map: next.round === 2 ? 'cs_p' : next.round === 1 ? 'EuroStadium_P' : 'Stadium_P',
          boost: 'NormalBoost',
          seriesLength: next.seriesLength,
          context: { kind: 'champions', round: next.round },
        });
      }
    },
    onButton(b) {
      if (b === 'X') {
        S.rlChampions = buildFreshChampionsBracket();
        save();
        sfx('snap');
        toast('Novo Bracket RLCS sorteado!');
        refreshPage();
      }
    },
  };

  /* ----- 4. RL PRO (CRIE SEU PRÓPRIO PILOTO) ----- */
  LAYOUTS.rlpro = {
    hints: () => [['A', 'Alterar / Evoluir'], ['B', 'Voltar']],
    render() {
      const pro = getRlProState();
      const { arch, stats, overall } = computeRlProStats(pro);
      const posObj = RLPRO_POSITIONS.find(p => p.id === pro.position) || RLPRO_POSITIONS[0];
      const xpPct = Math.min(100, Math.round((pro.xp / 400) * 100));
      const statDefs = [
        ['atk', 'ATAQUE (ATK)'],
        ['def', 'DEFESA (DEF)'],
        ['ctl', 'CONTROLE (CTL)'],
        ['pos', 'POSICIONAMENTO (POS)'],
        ['con', 'CONSISTÊNCIA (CON)'],
        ['rct', 'REAÇÃO (RCT)'],
      ];

      return `<div class="pr-wrap">
        <div class="pr-left stg">
          <div class="pr-card-preview">
            <div class="pr-card-top">
              <div class="pr-ovr"><b>${overall}</b><span>${esc(pro.position)}</span></div>
              <div class="pr-meta-tags">
                <span>${esc(pro.region)}</span>
                <span>${esc(pro.car)}</span>
              </div>
            </div>
            <div class="pr-avatar">${playerSVG()}</div>
            <div class="pr-name">${esc(pro.name)}</div>
            <div class="pr-arch">${esc(arch.name)} · Nv. ${pro.level}</div>
            <div class="pr-mini-stats">
              ${['atk', 'def', 'ctl', 'pos', 'con', 'rct'].map(k => `<div><b>${stats[k]}</b><span>${k.toUpperCase()}</span></div>`).join('')}
            </div>
          </div>

          <div class="pr-xp-box">
            <div class="pr-xp-top"><span>Nível Pro ${pro.level}</span><b>${pro.xp} / 400 XP</b></div>
            <div class="pr-xp-bar"><i style="width:${xpPct}%"></i></div>
            <small>${pro.matches} partidas · ${pro.wins} vitórias · <b>${pro.skillPoints} Pontos de Atributo</b></small>
          </div>

          <div class="btn nav primary pr-play-btn" data-id="play-pro" data-default>JOGAR PARTIDA CARREIRA PRO (3v3)</div>
        </div>

        <div class="pr-right stg">
          <div class="pr-sec-h">IDENTIDADE DO PILOTO</div>
          <div class="pr-list">
            <div class="set-row nav" data-id="pro-name"><span>Gamertag / Nome do Piloto</span><em><b>${esc(pro.name)}</b> ›</em></div>
            <div class="set-row nav" data-id="pro-region"><span>Conferência RLCS</span><em><i class="arr">‹</i><b>${esc(pro.region)}</b><i class="arr">›</i></em></div>
            <div class="set-row nav" data-id="pro-pos"><span>Posição em Quadra</span><em><i class="arr">‹</i><b>${esc(posObj.label)}</b><i class="arr">›</i></em></div>
            <div class="set-row nav" data-id="pro-car"><span>Carro Principal</span><em><i class="arr">‹</i><b>${esc(pro.car)}</b><i class="arr">›</i></em></div>
            <div class="set-row nav" data-id="pro-arch"><span>Arquétipo / PlayStyle</span><em><i class="arr">‹</i><b>${esc(arch.name)}</b><i class="arr">›</i></em></div>
          </div>

          <div class="pr-sec-h" style="margin-top:18px">EVOLUIR ATRIBUTOS (${pro.skillPoints} PONTOS DISPONÍVEIS)</div>
          <div class="pr-attr-grid">
            ${statDefs.map(([k, lbl]) => `<div class="pr-attr nav ${pro.skillPoints > 0 && stats[k] < 99 ? '' : 'disabled'}" data-id="up:${k}" data-stat="${k}">
              <span>${lbl}</span>
              <div><b>${stats[k]}</b><i>${pro.skillPoints > 0 && stats[k] < 99 ? '+1' : 'MAX'}</i></div>
            </div>`).join('')}
          </div>
        </div>
      </div>`;
    },
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right')) return false;
      const step = dir === 'left' ? -1 : 1;
      const pro = getRlProState();
      const id = el.dataset.id;
      if (id === 'pro-region') {
        pro.region = RLPRO_REGIONS[(RLPRO_REGIONS.indexOf(pro.region) + step + RLPRO_REGIONS.length) % RLPRO_REGIONS.length];
      } else if (id === 'pro-pos') {
        const ids = RLPRO_POSITIONS.map(p => p.id);
        pro.position = ids[(ids.indexOf(pro.position) + step + ids.length) % ids.length];
      } else if (id === 'pro-car') {
        pro.car = RLPRO_CARS[(RLPRO_CARS.indexOf(pro.car) + step + RLPRO_CARS.length) % RLPRO_CARS.length];
      } else if (id === 'pro-arch') {
        const ids = RLPRO_ARCHETYPES.map(a => a.id);
        pro.archetype = ids[(ids.indexOf(pro.archetype) + step + ids.length) % ids.length];
      } else return false;
      save(); sfx('tick'); refreshPage();
      return true;
    },
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      const pro = getRlProState();
      if (id === 'play-pro') {
        const opps = ['furia', 'nrg', 'vitality', 'karmine-corp', 'mibr', 'team-secret'];
        const pickOpp = opps[Math.floor(Math.random() * opps.length)];
        await launchDirectRlModeMatch({
          modeId: 'pro',
          modeName: `Carreira RL Pro · ${pro.name}`,
          teamId: pickOpp,
          format: 3,
          map: 'Stadium_P',
          boost: 'NormalBoost',
          seriesLength: 'Unlimited',
          context: { kind: 'rlpro' },
        });
        return;
      }
      if (id === 'pro-name') {
        openOverlay({
          cls: 'picker',
          hints: [['A', 'Salvar'], ['B', 'Cancelar']],
          html: `<div class="ov-title">Nome do seu Piloto RL Pro</div>
            <div class="ov-sub">Escolha sua gamertag profissional para a Carreira RLCS</div>
            <div class="ov-list">
              <div class="row nav inp" data-id="in" data-default>
                <span>Gamertag</span>
                <input id="rlpro-name-in" type="text" maxlength="18" value="${esc(pro.name)}" placeholder="Ex: ZenBR" spellcheck="false" autocomplete="off">
              </div>
            </div>
            <div class="ov-btns"><div class="btn nav primary" data-id="save">Salvar</div><div class="btn nav" data-id="cancel">Cancelar</div></div>`,
          onFocus(n) { const inp = $('#rlpro-name-in'); if (inp) { if (n?.dataset.id === 'in') inp.focus(); else inp.blur(); } },
          onSelect(n) {
            if (!n || n.dataset.id === 'cancel') { closeOverlay(); return; }
            const val = ($('#rlpro-name-in')?.value || '').trim();
            if (val.length < 2) { sfx('error'); toast('Digite pelo menos 2 caracteres'); return; }
            pro.name = val.slice(0, 18);
            save();
            closeOverlay();
            sfx('snap');
            refreshPage();
          },
        });
        return;
      }
      if (['pro-region', 'pro-pos', 'pro-car', 'pro-arch'].includes(id)) {
        this.onDir('right', el);
        return;
      }
      if (id && id.startsWith('up:')) {
        const k = el.dataset.stat;
        const { stats } = computeRlProStats(pro);
        if (pro.skillPoints <= 0 || stats[k] >= 99) return;
        pro.bonus[k] = Number(pro.bonus[k] || 0) + 1;
        pro.skillPoints -= 1;
        save();
        sfx('snap');
        refreshPage();
      }
    },
  };
}
