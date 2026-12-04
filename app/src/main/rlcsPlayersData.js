'use strict';

const { calibratePlayerOverall } = require('./overallCalibration');

// ============================================================================
// RLCS PRO PLAYERS + PLAYSTYLES (10 RLBOT BOTS) — DADOS REAIS DO RL CAREER HUB
// Fonte: RL Career Hub instalado localmente (rlcs-2027.json, rlcs.json,
// free-agents-2027.json, player-bots.json). Overall vai de 1 até 99.
// ============================================================================

const PLAYSTYLES = [
  {
    botCardId: 'bot-ripple-1-1',
    rlchKey: 'ripple-1.1',
    botName: 'Ripple 1.1',
    label: 'Trombador+ · Incansável',
    shortLabel: 'Trombador+',
    mainTrait: 'Trombador+',
    extraTraits: ['Incansável'],
    description: 'Pressão física constante, desafios agressivos no 50/50 e ritmo incansável de rotação.',
    bias: { atk: 2, def: -1, ctl: -1, pos: 0, con: 2, rct: 2 },
    accent: '#ffd147',
    secondary: '#2e2408',
  },
  {
    botCardId: 'bot-ripple-1-0',
    rlchKey: 'ripple-1.0',
    botName: 'Ripple 1.0',
    label: 'Trombador',
    shortLabel: 'Trombador',
    mainTrait: 'Trombador',
    extraTraits: [],
    description: 'Jogo físico direto, forte nas divididas e na presença ofensiva.',
    bias: { atk: 2, def: 0, ctl: -1, pos: -1, con: 1, rct: 1 },
    accent: '#b56bff',
    secondary: '#261248',
  },
  {
    botCardId: 'bot-galactusv2',
    rlchKey: 'galactus',
    botName: 'GalactusV2',
    label: 'Malabarista+ · Técnico',
    shortLabel: 'Malabarista+',
    mainTrait: 'Malabarista+',
    extraTraits: ['Técnico'],
    description: 'Mecânica aérea de elite, flip resets criativos e controle técnico refinado.',
    bias: { atk: 3, def: -2, ctl: 4, pos: -1, con: -1, rct: 1 },
    accent: '#ff4fd8',
    secondary: '#261458',
  },
  {
    botCardId: 'bot-lebot-fury',
    rlchKey: 'fury',
    botName: 'Fury',
    label: 'Antecipação+ · Técnico',
    shortLabel: 'Antecipação+',
    mainTrait: 'Antecipação+',
    extraTraits: ['Técnico'],
    description: 'Leitura rápida de jogadas, interceptações precisas e execução técnica limpa.',
    bias: { atk: 0, def: 2, ctl: 2, pos: 2, con: -1, rct: 1 },
    accent: '#ff7828',
    secondary: '#3d1208',
  },
  {
    botCardId: 'bot-megabyte',
    rlchKey: 'megabyte',
    botName: 'Megabyte',
    label: 'Tiki Taka · Técnico',
    shortLabel: 'Tiki Taka',
    mainTrait: 'Tiki Taka',
    extraTraits: ['Técnico'],
    description: 'Passes curtos triangulados, controle de posse e leitura coletiva inteligente.',
    bias: { atk: 0, def: 1, ctl: 3, pos: 2, con: 1, rct: -1 },
    accent: '#8c6bff',
    secondary: '#17123b',
  },
  {
    botCardId: 'bot-rain',
    rlchKey: 'rain',
    botName: 'Rain',
    label: 'Tiki Taka+',
    shortLabel: 'Tiki Taka+',
    mainTrait: 'Tiki Taka+',
    extraTraits: [],
    description: 'Mestre em rotação, posicionamento sólido de terceiro homem e passes clínicos.',
    bias: { atk: -1, def: 2, ctl: 1, pos: 3, con: 2, rct: -1 },
    accent: '#38c8ff',
    secondary: '#0c2c42',
  },
  {
    botCardId: 'bot-chronos',
    rlchKey: 'chronos',
    botName: 'ChronosV2',
    label: 'Técnico+ · Malabarista · Trombador',
    shortLabel: 'Técnico+',
    mainTrait: 'Técnico+',
    extraTraits: ['Malabarista', 'Trombador'],
    description: 'Estilo versátil que combina técnica apurada, jogadas individuais e impacto físico.',
    bias: { atk: 2, def: -1, ctl: 3, pos: -1, con: 0, rct: 1 },
    accent: '#4ea8ff',
    secondary: '#0f274a',
  },
  {
    botCardId: 'bot-dice',
    rlchKey: 'dice',
    botName: 'Dice',
    label: 'Trombador',
    shortLabel: 'Trombador',
    mainTrait: 'Trombador',
    extraTraits: [],
    description: 'Agressivo nas bolas divididas, foco em demos e velocidade de transição.',
    bias: { atk: 2, def: 0, ctl: -1, pos: -1, con: 0, rct: 2 },
    accent: '#d49a6a',
    secondary: '#2e1d10',
  },
  {
    botCardId: 'bot-ducky',
    rlchKey: 'ducky',
    botName: 'Ducky',
    label: 'Incansável+ · Antecipação',
    shortLabel: 'Incansável+',
    mainTrait: 'Incansável+',
    extraTraits: ['Antecipação'],
    description: 'Cobertura incansável de campo, recuperação rápida e antecipação defensiva.',
    bias: { atk: 0, def: 2, ctl: -1, pos: 2, con: 2, rct: 1 },
    accent: '#e0b050',
    secondary: '#33240d',
  },
  {
    botCardId: 'bot-seerv6-32400',
    rlchKey: 'seerv6',
    botName: 'SeerV6',
    label: 'Tiki Taka',
    shortLabel: 'Tiki Taka',
    mainTrait: 'Tiki Taka',
    extraTraits: [],
    description: 'Distribuição cadenciada, domínio de meio-campo e jogadas construídas em equipe.',
    bias: { atk: -1, def: 1, ctl: 1, pos: 2, con: 1, rct: 0 },
    accent: '#2fe0d2',
    secondary: '#0d3448',
  },
];

const PLAYSTYLE_MAP = Object.fromEntries(PLAYSTYLES.map(p => [p.botCardId, p]));

const NATION_PT = {
  Brazil: { label: 'Brasil', code: 'BRA' },
  Argentina: { label: 'Argentina', code: 'ARG' },
  Chile: { label: 'Chile', code: 'CHL' },
  'United States': { label: 'Estados Unidos', code: 'EUA' },
  Canada: { label: 'Canadá', code: 'CAN' },
  Mexico: { label: 'México', code: 'MEX' },
  France: { label: 'França', code: 'FRA' },
  Belgium: { label: 'Bélgica', code: 'BEL' },
  England: { label: 'Inglaterra', code: 'ING' },
  Spain: { label: 'Espanha', code: 'ESP' },
  Netherlands: { label: 'Holanda', code: 'HOL' },
  Morocco: { label: 'Marrocos', code: 'MAR' },
  Poland: { label: 'Polônia', code: 'POL' },
  Denmark: { label: 'Dinamarca', code: 'DIN' },
  Portugal: { label: 'Portugal', code: 'POR' },
  Hungary: { label: 'Hungria', code: 'HUN' },
  Switzerland: { label: 'Suíça', code: 'SUI' },
  Europe: { label: 'Europa', code: 'EUR' },
};

// Exatamente os 21 times cujas logos oficiais estão em app/web/assets/club-logos/*.png
const RLCS_TEAMS = [
  // ---- SAM (7 times) ----
  {
    id: 'furia', name: 'FURIA', short: 'FUR', region: 'SAM', league: 'RLCS SAM',
    colors: ['#111111', '#ffffff'],
    players: [
      { name: 'yANXNZ', overall: 82, nation: 'Brazil', pos: 'ATA', bot: 'bot-lebot-fury' },
      { name: 'swiftt.', overall: 82, nation: 'Brazil', pos: 'ARM', bot: 'bot-rain' },
      { name: 'Lostt.', overall: 82, nation: 'Brazil', pos: 'GOL', bot: 'bot-ripple-1-1' },
    ],
  },
  {
    id: 'team-secret', name: 'Team Secret', short: 'SEC', region: 'SAM', league: 'RLCS SAM',
    colors: ['#16181d', '#e5e7eb'],
    players: [
      { name: 'kv1', overall: 80, nation: 'Brazil', pos: 'ATA', bot: 'bot-lebot-fury' },
      { name: 'Motta', overall: 80, nation: 'Brazil', pos: 'ARM', bot: 'bot-seerv6-32400' },
      { name: 'DRUFINHO', overall: 80, nation: 'Brazil', pos: 'GOL', bot: 'bot-rain' },
    ],
  },
  {
    id: 'mibr', name: 'MIBR', short: 'MIBR', region: 'SAM', league: 'RLCS SAM',
    colors: ['#0f172a', '#22c55e'],
    players: [
      { name: 'Sad', overall: 79, nation: 'Brazil', pos: 'ATA', bot: 'bot-ripple-1-1' },
      { name: 'Reysbull', overall: 79, nation: 'Chile', pos: 'ARM', bot: 'bot-chronos' },
      { name: 'Aztrø', overall: 79, nation: 'Brazil', pos: 'GOL', bot: 'bot-seerv6-32400' },
    ],
  },
  {
    id: 'pain-gaming', name: 'paiN Gaming', short: 'PNG', region: 'SAM', league: 'RLCS SAM',
    colors: ['#b91c1c', '#111827'],
    players: [
      { name: 'wisty', overall: 82, nation: 'Brazil', pos: 'ATA', bot: 'bot-ducky' },
      { name: 'suco', overall: 82, nation: 'Brazil', pos: 'ARM', bot: 'bot-megabyte' },
      { name: 'droppz', overall: 74, nation: 'Brazil', pos: 'GOL', bot: 'bot-lebot-fury' },
    ],
  },
  {
    id: 'kru-esports', name: 'KRÜ Esports', short: 'KRU', region: 'SAM', league: 'RLCS SAM',
    colors: ['#ec4899', '#111827'],
    players: [
      { name: 'Kevinacho', overall: 79, nation: 'Argentina', pos: 'ATA', bot: 'bot-ripple-1-1' },
      { name: 'misery', overall: 79, nation: 'Argentina', pos: 'ARM', bot: 'bot-rain' },
      { name: 'shad', overall: 67, nation: 'Argentina', pos: 'GOL', bot: 'bot-megabyte' },
    ],
  },
  {
    id: 'w7m', name: 'w7m esports', short: 'W7M', region: 'SAM', league: 'RLCS SAM',
    colors: ['#dc2626', '#1e293b'],
    players: [
      { name: 'crn', overall: 82, nation: 'Brazil', pos: 'ATA', bot: 'bot-rain' },
      { name: 'KnS', overall: 79, nation: 'Brazil', pos: 'ARM', bot: 'bot-chronos' },
      { name: 'caard', overall: 66, nation: 'Brazil', pos: 'GOL', bot: 'bot-rain' },
    ],
  },
  {
    id: 'nip', name: 'Ninjas in Pyjamas', short: 'NIP', region: 'SAM', league: 'RLCS Global',
    colors: ['#d4ff00', '#18181b'],
    players: [
      { name: 'stizzy', overall: 90, nation: 'Spain', pos: 'ATA', bot: 'bot-ripple-1-1', altBot: 'bot-megabyte' },
      { name: 'crr', overall: 76, nation: 'Spain', pos: 'ARM', bot: 'bot-lebot-fury' },
      { name: 'prozy', overall: 49, nation: 'Switzerland', pos: 'GOL', bot: 'bot-galactusv2' },
    ],
  },

  // ---- NA (7 times) ----
  {
    id: 'g2-esports', name: 'G2 Esports', short: 'G2', region: 'NA', league: 'RLCS NA',
    colors: ['#ef4444', '#111827'],
    players: [
      { name: 'Lj', overall: 87, nation: 'United States', pos: 'ATA', bot: 'bot-galactusv2' },
      { name: 'jstn.', overall: 86, nation: 'United States', pos: 'ARM', bot: 'bot-lebot-fury' },
      { name: 'MaJicBear', overall: 86, nation: 'United States', pos: 'GOL', bot: 'bot-galactusv2' },
    ],
  },
  {
    id: 'nrg', name: 'NRG', short: 'NRG', region: 'NA', league: 'RLCS NA',
    colors: ['#111827', '#f97316'],
    players: [
      { name: 'Wahvey', overall: 81, nation: 'United States', pos: 'ATA', bot: 'bot-ripple-1-0' },
      { name: '2Piece', overall: 81, nation: 'United States', pos: 'ARM', bot: 'bot-megabyte' },
      { name: 'frosty', overall: 78, nation: 'United States', pos: 'GOL', bot: 'bot-galactusv2' },
    ],
  },
  {
    id: 'geng', name: 'Gen.G Mobil1', short: 'GENG', region: 'NA', league: 'RLCS NA',
    colors: ['#f59e0b', '#111827'],
    players: [
      { name: 'Chronic', overall: 88, nation: 'United States', pos: 'ATA', bot: 'bot-megabyte' },
      { name: 'BeastMode', overall: 83, nation: 'United States', pos: 'ARM', bot: 'bot-galactusv2' },
      { name: 'Tawk', overall: 81, nation: 'Canada', pos: 'GOL', bot: 'bot-ripple-1-1' },
    ],
  },
  {
    id: 'spacestation', name: 'Spacestation', short: 'SSG', region: 'NA', league: 'RLCS NA',
    colors: ['#eab308', '#111827'],
    players: [
      { name: 'reveal', overall: 88, nation: 'United States', pos: 'ATA', bot: 'bot-ripple-1-0' },
      { name: 'zach', overall: 76, nation: 'United States', pos: 'ARM', bot: 'bot-rain' },
      { name: 'solar', overall: 48, nation: 'United States', pos: 'GOL', bot: 'bot-galactusv2' },
    ],
  },
  {
    id: 'complexity', name: 'Complexity', short: 'COL', region: 'NA', league: 'RLCS NA',
    colors: ['#2563eb', '#0f172a'],
    players: [
      { name: 'kofyr', overall: 87, nation: 'Mexico', pos: 'ATA', bot: 'bot-ripple-1-1' },
      { name: 'CHEESE.', overall: 78, nation: 'United States', pos: 'ARM', bot: 'bot-ripple-1-1' },
      { name: 'sosa', overall: 78, nation: 'Canada', pos: 'GOL', bot: 'bot-ripple-1-0' },
    ],
  },
  {
    id: 'cloud9', name: 'Cloud9', short: 'C9', region: 'NA', league: 'RLCS NA',
    colors: ['#38bdf8', '#0c4a6e'],
    players: [
      { name: 'GarrettG', overall: 77, nation: 'United States', pos: 'ATA', bot: 'bot-lebot-fury' },
      { name: 'SquishyMuffinz', overall: 77, nation: 'Canada', pos: 'ARM', bot: 'bot-rain' },
      { name: 'Comm', overall: 75, nation: 'United States', pos: 'GOL', bot: 'bot-ripple-1-1' },
    ],
  },
  {
    id: 'shopify-rebellion', name: 'Shopify Rebellion', short: 'SR', region: 'NA', league: 'RLCS NA',
    colors: ['#22c55e', '#111827'],
    players: [
      { name: 'Firstkiller', overall: 87, nation: 'United States', pos: 'ATA', bot: 'bot-ripple-1-1' },
      { name: 'Atomic', overall: 83, nation: 'United States', pos: 'ARM', bot: 'bot-lebot-fury' },
      { name: 'Daniel', overall: 83, nation: 'United States', pos: 'GOL', bot: 'bot-megabyte' },
    ],
  },

  // ---- EU (7 times) ----
  {
    id: 'gentle-mates', name: 'Gentle Mates', short: 'M8', region: 'EU', league: 'RLCS EU',
    colors: ['#a855f7', '#18181b'],
    players: [
      { name: 'Vatira', overall: 94, nation: 'France', pos: 'ATA', bot: 'bot-megabyte' },
      { name: 'Atow.', overall: 94, nation: 'Belgium', pos: 'ARM', bot: 'bot-ripple-1-1' },
      { name: 'zen', overall: 90, nation: 'France', pos: 'GOL', bot: 'bot-galactusv2' },
    ],
  },
  {
    id: 'vitality', name: 'Team Vitality', short: 'VIT', region: 'EU', league: 'RLCS EU',
    colors: ['#facc15', '#18181b'],
    players: [
      { name: 'diaz', overall: 88, nation: 'Brazil', pos: 'ATA', bot: 'bot-galactusv2' },
      { name: 'nass', overall: 88, nation: 'Morocco', pos: 'ARM', bot: 'bot-galactusv2' },
      { name: 'Oski', overall: 88, nation: 'Poland', pos: 'GOL', bot: 'bot-megabyte' },
    ],
  },
  {
    id: 'karmine-corp', name: 'Karmine Corp', short: 'KC', region: 'EU', league: 'RLCS EU',
    colors: ['#3b82f6', '#0f172a'],
    players: [
      { name: 'M0nkey M00n', overall: 84, nation: 'France', pos: 'ATA', bot: 'bot-rain' },
      { name: 'bibbaba', overall: 67, nation: 'Hungary', pos: 'ARM', bot: 'bot-ripple-1-1' },
      { name: 'reyyn', overall: 62, nation: 'Europe', pos: 'GOL', bot: 'bot-ripple-1-1', altBot: 'bot-galactusv2' },
    ],
  },
  {
    id: 'team-bds', name: 'Team BDS', short: 'BDS', region: 'EU', league: 'RLCS EU',
    colors: ['#ec4899', '#1e1b4b'],
    players: [
      { name: 'juicy', overall: 94, nation: 'France', pos: 'ATA', bot: 'bot-ripple-1-1' },
      { name: 'ExoTiiK', overall: 90, nation: 'France', pos: 'ARM', bot: 'bot-lebot-fury' },
      { name: 'Seikoo', overall: 82, nation: 'France', pos: 'GOL', bot: 'bot-galactusv2' },
    ],
  },
  {
    id: 'team-liquid', name: 'Team Liquid', short: 'TL', region: 'EU', league: 'RLCS EU',
    colors: ['#2563eb', '#0c1c36'],
    players: [
      { name: 'Joreuz', overall: 76, nation: 'Netherlands', pos: 'ATA', bot: 'bot-megabyte' },
      { name: 'oaly.', overall: 76, nation: 'Netherlands', pos: 'ARM', bot: 'bot-lebot-fury' },
      { name: 'AcroniK', overall: 76, nation: 'Portugal', pos: 'GOL', bot: 'bot-lebot-fury' },
    ],
  },
  {
    id: 'dignitas', name: 'Dignitas', short: 'DIG', region: 'EU', league: 'RLCS EU',
    colors: ['#f59e0b', '#1c1917'],
    players: [
      { name: 'Archie', overall: 88, nation: 'England', pos: 'ATA', bot: 'bot-lebot-fury' },
      { name: 'ApparentlyJack', overall: 82, nation: 'England', pos: 'ARM', bot: 'bot-ripple-1-1' },
      { name: 'Nico', overall: 78, nation: 'Denmark', pos: 'GOL', bot: 'bot-dice' },
    ],
  },
  {
    id: 'moist', name: 'Moist Esports', short: 'MST', region: 'EU', league: 'RLCS EU',
    colors: ['#06b6d4', '#082f49'],
    players: [
      { name: 'Joyo', overall: 82, nation: 'England', pos: 'ATA', bot: 'bot-galactusv2' },
      { name: 'rise.', overall: 80, nation: 'England', pos: 'ARM', bot: 'bot-lebot-fury' },
      { name: 'ejby', overall: 82, nation: 'Denmark', pos: 'GOL', bot: 'bot-chronos' },
    ],
  },
];

function rarityForOverall(ovr) {
  const n = Math.max(1, Math.min(99, Math.round(Number(ovr) || 50)));
  if (n >= 90) return 'ultimate';
  if (n >= 86) return 'especial';
  if (n >= 82) return 'lendaria';
  if (n >= 78) return 'epica';
  if (n >= 71) return 'rara';
  return 'comum';
}

function clamp99(v) {
  return Math.max(1, Math.min(99, Math.round(v)));
}

function buildPlayerStats(overall, pos, playstyle) {
  const base = clamp99(overall);
  const pb = playstyle?.bias || { atk: 0, def: 0, ctl: 0, pos: 0, con: 0, rct: 0 };
  const roleBias = pos === 'ATA'
    ? { atk: 2, def: -2, ctl: 1, pos: 0, con: -1, rct: 0 }
    : pos === 'GOL'
      ? { atk: -2, def: 2, ctl: -1, pos: 1, con: 0, rct: 0 }
      : { atk: 0, def: 0, ctl: 1, pos: 1, con: 0, rct: -2 };

  const keys = ['atk', 'def', 'ctl', 'pos', 'con', 'rct'];
  const raw = {};
  for (const k of keys) {
    raw[k] = clamp99(base + (pb[k] || 0) + (roleBias[k] || 0));
  }
  // Ajusta sutilmente para que a média dos 6 atributos coincida exatamente com o Overall real do RL Career Hub
  const targetSum = base * 6;
  let curSum = keys.reduce((s, k) => s + raw[k], 0);
  let guard = 0;
  while (curSum !== targetSum && guard < 40) {
    const step = curSum < targetSum ? 1 : -1;
    for (const k of keys) {
      if (curSum === targetSum) break;
      const next = raw[k] + step;
      if (next >= 1 && next <= 99) {
        raw[k] = next;
        curSum += step;
      }
    }
    guard++;
  }
  return raw;
}

function slugId(str) {
  return String(str || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');
}

const RLCS_PRO_PLAYERS = [];
let seq = 1;
for (const team of RLCS_TEAMS) {
  for (const p of team.players) {
    const ps = PLAYSTYLE_MAP[p.bot] || PLAYSTYLES[0];
    const altPs = p.altBot ? (PLAYSTYLE_MAP[p.altBot] || null) : null;
    const nat = NATION_PT[p.nation] || { label: p.nation, code: 'INT' };
    const id = `plr-${team.id}-${slugId(p.name)}`;
    const overall = calibratePlayerOverall({
      id,
      name: p.name,
      rawOverall: p.overall,
      region: team.region,
      teamId: team.id,
      teamName: team.name,
    });
    const stats = buildPlayerStats(overall, p.pos, ps);
    const code = `RLCS-${String(seq++).padStart(3, '0')}`;
    const rarityId = rarityForOverall(overall);
    const combinedLabel = altPs ? `${ps.label} / ${altPs.label}` : ps.label;
    const combinedBotName = altPs ? `${ps.botName} / ${altPs.botName}` : ps.botName;
    RLCS_PRO_PLAYERS.push({
      id,
      code,
      name: p.name,
      version: team.short,
      rarity_id: rarityId,
      team_id: team.id,
      team_name: team.name,
      team_logo: `assets/club-logos/${team.id}.png`,
      region: team.region,
      nation: nat.label,
      nation_code: nat.code,
      position: p.pos,
      playstyle_bot_id: ps.botCardId,
      alt_playstyle_bot_id: altPs ? altPs.botCardId : null,
      playstyle_label: combinedLabel,
      playstyle_bot_name: combinedBotName,
      description: `Jogador profissional da ${team.name} (${team.region}) · Playstyle ${combinedLabel} (${combinedBotName}). Dados do RL Career Hub (dificuldade máxima 100%).`,
      art_theme: team.id,
      art_accent: ps.accent,
      art_secondary: ps.secondary,
      ...stats,
      overall,
    });
  }
}

const RLCS_CORE_PLAYER_COUNT = RLCS_PRO_PLAYERS.length;

// Importa todos os jogadores adicionais do RL Career Hub + jogadores do servidor SAM + base mundial Liquipedia (2.700+ jogadores reais, sem duplicar nenhum)
let RLCH_EXTRA_RAW = [];
try {
  RLCH_EXTRA_RAW = require('./rlchExtraPlayers.json');
} catch {
  RLCH_EXTRA_RAW = [];
}
let SAM_EXTRA_RAW = [];
try {
  SAM_EXTRA_RAW = require('./samExtraPlayers.json');
} catch {
  SAM_EXTRA_RAW = [];
}
let WORLD_EXTRA_DATA = { players: [], teamUpgrades: {} };
try {
  const loaded = require('./worldPlayers.json');
  if (loaded && Array.isArray(loaded.players)) WORLD_EXTRA_DATA = loaded;
} catch {
  WORLD_EXTRA_DATA = { players: [], teamUpgrades: {} };
}
let SAM_HIGH_RANK_RAW = [];
try {
  const loaded = require('./samHighRankPlayers.json');
  if (Array.isArray(loaded)) SAM_HIGH_RANK_RAW = loaded;
} catch {
  SAM_HIGH_RANK_RAW = [];
}
const WORLD_TEAM_UPGRADES = WORLD_EXTRA_DATA.teamUpgrades || {};
const ALL_EXTRA_RAW = [...RLCH_EXTRA_RAW, ...SAM_EXTRA_RAW, ...(WORLD_EXTRA_DATA.players || []), ...SAM_HIGH_RANK_RAW];

const EXTRA_NATION_PT = {
  ...NATION_PT,
  'Saudi Arabia': { label: 'Arábia Saudita', code: 'KSA' },
  Australia: { label: 'Austrália', code: 'AUS' },
  'New Zealand': { label: 'Nova Zelândia', code: 'NZL' },
  Germany: { label: 'Alemanha', code: 'ALE' },
  Italy: { label: 'Itália', code: 'ITA' },
  Sweden: { label: 'Suécia', code: 'SUE' },
  Norway: { label: 'Noruega', code: 'NOR' },
  Finland: { label: 'Finlândia', code: 'FIN' },
  Iceland: { label: 'Islândia', code: 'ISL' },
  Austria: { label: 'Áustria', code: 'AUT' },
  Ireland: { label: 'Irlanda', code: 'IRL' },
  'Northern Ireland': { label: 'Irlanda do Norte', code: 'NIR' },
  Scotland: { label: 'Escócia', code: 'ESC' },
  Wales: { label: 'País de Gales', code: 'GAL' },
  'United Kingdom': { label: 'Reino Unido', code: 'GBR' },
  Japan: { label: 'Japão', code: 'JPN' },
  'South Korea': { label: 'Coreia do Sul', code: 'KOR' },
  'South Africa': { label: 'África do Sul', code: 'RSA' },
  Singapore: { label: 'Singapura', code: 'SGP' },
  Thailand: { label: 'Tailândia', code: 'THA' },
  Malaysia: { label: 'Malásia', code: 'MYS' },
  India: { label: 'Índia', code: 'IND' },
  Kuwait: { label: 'Kuwait', code: 'KWT' },
  UAE: { label: 'Emirados Árabes', code: 'UAE' },
  'United Arab Emirates': { label: 'Emirados Árabes', code: 'UAE' },
  Egypt: { label: 'Egito', code: 'EGY' },
  Oman: { label: 'Omã', code: 'OMN' },
  Bahrain: { label: 'Bahrein', code: 'BHR' },
  Qatar: { label: 'Catar', code: 'QAT' },
  Jordan: { label: 'Jordânia', code: 'JOR' },
  Lebanon: { label: 'Líbano', code: 'LBN' },
  Iraq: { label: 'Iraque', code: 'IRQ' },
  Tunisia: { label: 'Tunísia', code: 'TUN' },
  Algeria: { label: 'Argélia', code: 'ALG' },
  Uruguay: { label: 'Uruguai', code: 'URU' },
  Colombia: { label: 'Colômbia', code: 'COL' },
  Peru: { label: 'Peru', code: 'PER' },
  Paraguay: { label: 'Paraguai', code: 'PAR' },
  Ecuador: { label: 'Equador', code: 'ECU' },
  Bolivia: { label: 'Bolívia', code: 'BOL' },
  Venezuela: { label: 'Venezuela', code: 'VEN' },
  'Puerto Rico': { label: 'Porto Rico', code: 'PRI' },
  'Czech Republic': { label: 'República Tcheca', code: 'CZE' },
  Czechia: { label: 'República Tcheca', code: 'CZE' },
  Slovakia: { label: 'Eslováquia', code: 'SVK' },
  Romania: { label: 'Romênia', code: 'ROU' },
  Bulgaria: { label: 'Bulgária', code: 'BGR' },
  Greece: { label: 'Grécia', code: 'GRC' },
  Croatia: { label: 'Croácia', code: 'HRV' },
  Serbia: { label: 'Sérvia', code: 'SRB' },
  Slovenia: { label: 'Eslovênia', code: 'SVN' },
  Estonia: { label: 'Estônia', code: 'EST' },
  Latvia: { label: 'Letônia', code: 'LVA' },
  Lithuania: { label: 'Lituânia', code: 'LTU' },
  Luxembourg: { label: 'Luxemburgo', code: 'LUX' },
  Malta: { label: 'Malta', code: 'MLT' },
  Cyprus: { label: 'Chipre', code: 'CYP' },
  Turkey: { label: 'Turquia', code: 'TUR' },
  Russia: { label: 'Rússia', code: 'RUS' },
  Ukraine: { label: 'Ucrânia', code: 'UKR' },
  Israel: { label: 'Israel', code: 'ISR' },
  China: { label: 'China', code: 'CHN' },
  Taiwan: { label: 'Taiwan', code: 'TWN' },
  'Hong Kong': { label: 'Hong Kong', code: 'HKG' },
  Indonesia: { label: 'Indonésia', code: 'IDN' },
  Philippines: { label: 'Filipinas', code: 'PHL' },
  Vietnam: { label: 'Vietnã', code: 'VNM' },
  Pakistan: { label: 'Paquistão', code: 'PAK' },
  Reunion: { label: 'Reunião', code: 'REU' },
  'Réunion': { label: 'Reunião', code: 'REU' },
  Namibia: { label: 'Namíbia', code: 'NAM' },
  Kenya: { label: 'Quênia', code: 'KEN' },
  Nigeria: { label: 'Nigéria', code: 'NGA' },
  International: { label: 'Internacional', code: 'INT' },
};

function loosePlayerKey(name) {
  return String(name || '')
    .replace(/ø/gi, 'o')
    .replace(/ł/gi, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/0/g, 'o');
}

const existingIdSet = new Set(RLCS_PRO_PLAYERS.map(p => p.id));
const existingLooseSet = new Set(RLCS_PRO_PLAYERS.map(p => loosePlayerKey(p.name)));
for (const p of ALL_EXTRA_RAW) {
  if (!p || !p.id || existingIdSet.has(p.id)) continue;
  const lk = loosePlayerKey(p.name);
  if (!lk || existingLooseSet.has(lk)) continue;
  existingIdSet.add(p.id);
  existingLooseSet.add(lk);
  const up = WORLD_TEAM_UPGRADES[p.id];
  const finalTeamId = (up && (!p.teamId || p.teamId === 'free-agent')) ? up.teamId : (p.teamId || 'free-agent');
  const finalTeamName = (up && (!p.teamId || p.teamId === 'free-agent')) ? up.teamName : (p.teamName || 'Agente Livre');
  const finalTeamShort = (up && (!p.teamId || p.teamId === 'free-agent')) ? up.teamShort : (p.teamShort || 'RLCS');
  const finalRegion = String((up && (!p.teamId || p.teamId === 'free-agent')) ? up.region : (p.region || 'FA')).toUpperCase();

  const ps = PLAYSTYLE_MAP[p.bot] || PLAYSTYLES[0];
  const altPs = p.altBot ? (PLAYSTYLE_MAP[p.altBot] || null) : null;
  const nat = EXTRA_NATION_PT[p.nation] || { label: p.nation || 'Internacional', code: String(p.nation || 'INT').slice(0, 3).toUpperCase() };
  const overall = calibratePlayerOverall({
    id: p.id,
    name: p.name,
    rawOverall: p.overall || 65,
    region: finalRegion,
    teamId: finalTeamId,
    teamName: finalTeamName,
    rankTier: p.rankTier || '',
  });
  const pos = ['ATA', 'ARM', 'GOL'].includes(p.pos) ? p.pos : 'ATA';
  const stats = buildPlayerStats(overall, pos, ps);
  const code = `RLCH-${String(seq++).padStart(4, '0')}`;
  const rarityId = rarityForOverall(overall);
  const combinedLabel = altPs ? `${ps.label} / ${altPs.label}` : ps.label;
  const combinedBotName = altPs ? `${ps.botName} / ${altPs.botName}` : ps.botName;
  const isWorld = String(p.id).startsWith('plr-wld-');
  const isSamHr = String(p.id).startsWith('plr-samhr-') || p.id === 'plr-sam-darkzera';
  const rankTag = p.rankTier ? ` [${p.rankTier}]` : '';
  const descSource = isSamHr
    ? `Rank SAM${rankTag} · Liquipedia RLCS/Torneios SAM.`
    : (isWorld ? 'Roster oficial Liquipedia RLCS.' : 'Dados reais do RL Career Hub.');
  RLCS_PRO_PLAYERS.push({
    id: p.id,
    code,
    name: p.name,
    version: String(finalTeamShort || 'RLCS').slice(0, 8),
    rarity_id: rarityId,
    team_id: finalTeamId,
    team_name: finalTeamName,
    team_logo: p.teamLogo || null,
    region: finalRegion,
    nation: nat.label,
    nation_code: nat.code,
    position: pos,
    playstyle_bot_id: ps.botCardId,
    alt_playstyle_bot_id: altPs ? altPs.botCardId : null,
    playstyle_label: combinedLabel,
    playstyle_bot_name: combinedBotName,
    description: `Jogador real${rankTag} · ${finalTeamName} (${finalRegion}) · Playstyle ${combinedLabel} (${combinedBotName}). ${descSource}`,
    art_theme: finalTeamId,
    art_accent: ps.accent,
    art_secondary: ps.secondary,
    ...stats,
    overall,
  });
}

// Consolida todos os clubes reais com 3+ jogadores em todas as regiões (21 orgs principais + clubes mundiais)
const CLUB_PALETTES = [
  ['#2563eb', '#0f172a'], ['#ef4444', '#18181b'], ['#22c55e', '#052e16'],
  ['#a855f7', '#1e1b4b'], ['#f59e0b', '#1c1917'], ['#06b6d4', '#083344'],
  ['#ec4899', '#27102a'], ['#eab308', '#171717'], ['#14b8a6', '#042f2e'],
  ['#f97316', '#1c1917'], ['#6366f1', '#0f172a'], ['#84cc16', '#1a2e05'],
];
const CORE_TEAM_MAP = Object.fromEntries(RLCS_TEAMS.map(t => [t.id, t]));
const clubAgg = new Map();
for (const p of RLCS_PRO_PLAYERS) {
  if (!p.team_id || p.team_id === 'free-agent') continue;
  if (!clubAgg.has(p.team_id)) {
    const core = CORE_TEAM_MAP[p.team_id];
    const hash = [...p.team_id].reduce((a, ch) => ((a * 31) + ch.charCodeAt(0)) >>> 0, 7);
    clubAgg.set(p.team_id, {
      id: p.team_id,
      name: core ? core.name : p.team_name,
      short: core ? core.short : p.version,
      region: core ? core.region : p.region,
      img: core ? `assets/club-logos/${core.id}.png` : (p.team_logo || null),
      colors: core ? core.colors : CLUB_PALETTES[hash % CLUB_PALETTES.length],
      isCore: Boolean(core),
      ovrSum: 0,
      count: 0,
    });
  }
  const c = clubAgg.get(p.team_id);
  c.ovrSum += Number(p.overall || 65);
  c.count++;
}
const WORLD_CLUBS = [...clubAgg.values()]
  .filter(c => c.count >= 3)
  .map(c => ({
    id: c.id,
    name: c.name,
    short: c.short,
    region: c.region,
    img: c.img,
    colors: c.colors,
    isCore: c.isCore,
    playerCount: c.count,
    avgOverall: Math.round(c.ovrSum / c.count),
  }))
  .sort((a, b) => (Number(b.isCore) - Number(a.isCore)) || (b.avgOverall - a.avgOverall) || a.name.localeCompare(b.name));

const RLCH_EXTRA_PLAYER_COUNT = RLCS_PRO_PLAYERS.length - RLCS_CORE_PLAYER_COUNT;
const RLCS_PLAYER_MAP = Object.fromEntries(RLCS_PRO_PLAYERS.map(p => [p.id, p]));

// 3 jogadores iniciais (Comuns/Raros verificados com playstyles 100% funcionais no RLBot v5)
const STARTER_PLAYER_IDS = [
  'plr-karmine-corp-reyyn', // 62 OVR · Ripple 1.1 (Trombador+ · Incansável)
  'plr-w7m-caard',          // 66 OVR · Rain (Tiki Taka+)
  'plr-kru-esports-shad',   // 67 OVR · Megabyte (Tiki Taka · Técnico)
];

module.exports = {
  PLAYSTYLES,
  PLAYSTYLE_MAP,
  RLCS_TEAMS,
  WORLD_CLUBS,
  WORLD_TEAM_UPGRADES,
  RLCS_PRO_PLAYERS,
  RLCS_CORE_PLAYER_COUNT,
  RLCH_EXTRA_PLAYER_COUNT,
  RLCS_PLAYER_MAP,
  STARTER_PLAYER_IDS,
  rarityForOverall,
  buildPlayerStats,
};
