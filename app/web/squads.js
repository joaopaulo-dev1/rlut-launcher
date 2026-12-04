'use strict';
/* =========================================================================
   RLUT — Etapa 4: Montagem de Elenco (Múltiplos elencos, formações, reservas),
   Batalhas de Elenco estilo FC 26 (21 times RLCS SAM/NA/EU, máx. 5 estrelas,
   RLBot v5 offline sem EAC + BakkesMod opcional) e Painel de Bots RLBot.
   ========================================================================= */

const UT_SQUADS = {
  formations: [],
  maxBench: 5,
  squads: [],
  primarySquadId: null,
  activeSquadId: null,
  swapPick: null,       // { roleType: 'starter'|'bench', slotIndex, bot, roleLabel }
  benchOpen: false,     // true quando o banco de reservas desliza para cima (estilo FC 26)
  lastSwappedKeys: [],  // ['starter:0', 'bench:2'] para animação de encaixe pós-troca
  ready: false,
};

const AI_MODE_IDS = new Set(['batalhas', 'momentos', 'draft']);

// 7 Posturas Táticas dos Bots (estilo FIFA / FC 26 — do Goleiro Máximo até Ataque Total)
const BOT_TACTIC_KEY = 'rlut-bot-tactic-v1';
const BOT_TACTICS_UI = [
  { id: 'goleiro_max',    short: 'GOL MÁX',   name: 'Goleiro Máx. (Defesa Máxima)', color: '#38d9ff', desc: 'Defesa máxima com goleiro fixo plantado na meta e cobertura total contra contra-ataques.' },
  { id: 'ultradefensivo', short: 'ULTRA DEF', name: 'Ultradefensivo',               color: '#60a5fa', desc: 'Retranca fechada, prioridade total em bloqueios e saídas seguras.' },
  { id: 'defensivo',      short: 'DEFENSIVO', name: 'Defensivo',                    color: '#93c5fd', desc: 'Postura cautelosa com foco em antecipação, defesa e 3º homem disciplinado.' },
  { id: 'equilibrado',    short: 'EQUILIBR.', name: 'Equilibrado',                  color: '#ffffff', desc: 'Cada jogador usa seu PlayStyle natural da RLCS de forma equilibrada.' },
  { id: 'ataque',         short: 'ATAQUE',    name: 'Ataque',                       color: '#fbbf24', desc: 'Pressão ofensiva avançada, passes rápidos e finalizações aéreas.' },
  { id: 'agressivo',      short: 'AGRESSIVO', name: 'Agressivo',                    color: '#f97316', desc: 'Pressão física intensa, desafios imediatos no 50/50, bumps e demos.' },
  { id: 'ataque_total',   short: 'ATK TOTAL', name: 'Ataque Total (Máximo)',        color: '#ef4444', desc: 'Pressão ofensiva máxima de todos os bots o tempo inteiro no campo adversário.' },
];

function getActiveBotTactic() {
  let saved = 'equilibrado';
  try { saved = localStorage.getItem(BOT_TACTIC_KEY) || 'equilibrado'; } catch { /* ignore */ }
  return BOT_TACTICS_UI.find(t => t.id === saved) || BOT_TACTICS_UI[3];
}
function setActiveBotTactic(id) {
  const found = BOT_TACTICS_UI.find(t => t.id === id) || BOT_TACTICS_UI[3];
  try { localStorage.setItem(BOT_TACTIC_KEY, found.id); } catch { /* ignore */ }
  if (typeof RLBOT_UI !== 'undefined' && RLBOT_UI.draft) RLBOT_UI.draft.blueTactic = found.id;
  return found;
}
function renderTacticMiniBarHTML(curId) {
  const idx = BOT_TACTICS_UI.findIndex(t => t.id === curId);
  return `<div class="tac-bar">${BOT_TACTICS_UI.map((t, i) => `<i class="${i === idx ? 'on' : ''}" style="--tc:${t.color}" title="${esc(t.name)}"></i>`).join('')}</div>`;
}
function openBotTacticPickerModal(onAfter = null) {
  const cur = getActiveBotTactic();
  pickList({
    title: 'Postura Tática dos Bots (Seu Time)',
    sub: 'Escolha entre Goleiro Máximo (Defesa Máxima), Ultradefensivo, Defensivo, Equilibrado, Ataque, Agressivo ou Ataque Total',
    current: cur.id,
    options: BOT_TACTICS_UI.map(t => ({
      value: t.id,
      label: t.name,
      meta: t.short,
    })),
    onPick(val) {
      const next = setActiveBotTactic(val);
      sfx('snap');
      toast(`Tática dos bots: ${next.name}`);
      if (typeof onAfter === 'function') onAfter(next);
      else refreshPage();
    },
  });
}

// Coordenadas calibradas sobre o campo 3D de TELA INTEIRA (1920x1080) estilo FC 26
const PITCH_SLOT_COORDS = {
  '1-1-1': [[872, 168], [670, 398], [872, 608]],
  '2-1': [[680, 210], [1064, 210], [872, 602]],
  '1-2': [[872, 182], [675, 558], [1069, 558]],
  '2v2': [[700, 285], [1044, 520]],
  '1v1': [[872, 372]],
};

// Nomes legíveis das conferências RLCS
const REGION_LABELS = {
  ALL: 'RLCS Mundial (Todos os Clubes)',
  SAM: 'RLCS · América do Sul (SAM)',
  NA: 'RLCS · América do Norte (NA)',
  EU: 'RLCS · Europa (EU)',
  MENA: 'RLCS · Oriente Médio (MENA)',
  OCE: 'RLCS · Oceania (OCE)',
  APAC: 'RLCS · Ásia-Pacífico (APAC)',
  SSA: 'RLCS · África Subsaariana (SSA)',
};

// Elencos padrão de bots RLBot v5 verificados para cada um dos 21 times RLCS
// Usa exclusivamente os bots oficiais compatíveis (e valida dinamicamente contra RLBOT_UI.report).
const RLCS_TEAM_BOT_PRESETS = {
  furia:               { stars: 4.5, bots: ['bot-galactusv2', 'bot-ripple-1-1', 'bot-lebot-fury', 'bot-megabyte'] },
  'team-secret':       { stars: 4.0, bots: ['bot-ripple-1-1', 'bot-chronos', 'bot-ducky', 'bot-rain'] },
  mibr:                { stars: 4.0, bots: ['bot-megabyte', 'bot-ripple-1-0', 'bot-dice', 'bot-galactusv2'] },
  'pain-gaming':       { stars: 3.5, bots: ['bot-chronos', 'bot-rain', 'bot-ducky', 'bot-dice'] },
  'kru-esports':       { stars: 3.5, bots: ['bot-lebot-fury', 'bot-dice', 'bot-ripple-1-0', 'bot-rain'] },
  w7m:                 { stars: 3.5, bots: ['bot-rain', 'bot-ducky', 'bot-megabyte', 'bot-chronos'] },
  nip:                 { stars: 4.0, bots: ['bot-galactusv2', 'bot-chronos', 'bot-ripple-1-0', 'bot-ducky'] },

  'g2-esports':        { stars: 5.0, bots: ['bot-galactusv2', 'bot-ripple-1-1', 'bot-megabyte', 'bot-lebot-fury'] },
  nrg:                 { stars: 4.5, bots: ['bot-ripple-1-1', 'bot-lebot-fury', 'bot-chronos', 'bot-galactusv2'] },
  geng:                { stars: 4.5, bots: ['bot-megabyte', 'bot-galactusv2', 'bot-rain', 'bot-ripple-1-1'] },
  spacestation:        { stars: 4.0, bots: ['bot-chronos', 'bot-ducky', 'bot-ripple-1-0', 'bot-dice'] },
  complexity:          { stars: 4.0, bots: ['bot-rain', 'bot-lebot-fury', 'bot-dice', 'bot-megabyte'] },
  cloud9:              { stars: 4.0, bots: ['bot-ripple-1-0', 'bot-galactusv2', 'bot-ducky', 'bot-chronos'] },
  'shopify-rebellion': { stars: 3.5, bots: ['bot-dice', 'bot-rain', 'bot-ducky', 'bot-ripple-1-0'] },

  vitality:            { stars: 5.0, bots: ['bot-galactusv2', 'bot-ripple-1-1', 'bot-chronos', 'bot-megabyte'] },
  'karmine-corp':      { stars: 5.0, bots: ['bot-ripple-1-1', 'bot-megabyte', 'bot-lebot-fury', 'bot-galactusv2'] },
  'team-bds':          { stars: 4.5, bots: ['bot-galactusv2', 'bot-rain', 'bot-chronos', 'bot-ducky'] },
  'gentle-mates':      { stars: 4.5, bots: ['bot-lebot-fury', 'bot-ripple-1-1', 'bot-ducky', 'bot-dice'] },
  'team-liquid':       { stars: 4.0, bots: ['bot-megabyte', 'bot-ripple-1-0', 'bot-rain', 'bot-chronos'] },
  dignitas:            { stars: 4.0, bots: ['bot-chronos', 'bot-dice', 'bot-lebot-fury', 'bot-ducky'] },
  moist:               { stars: 4.0, bots: ['bot-ducky', 'bot-ripple-1-0', 'bot-rain', 'bot-megabyte'] },
};

const RLBOT_UI = {
  report: null,
  matchState: {
    status: 'idle',
    phaseMessage: '',
    arenaName: '',
    blueScore: 0,
    orangeScore: 0,
    bots: [],
    logs: [],
    lastError: null,
    arenas: [],
    matchLengths: [],
    boostModes: [],
    gameModes: [],
  },
  verifyingBotId: null,
  verifyingAll: false,
  pickStep: 'home', // 'home' -> 'away' -> 'series'
  draft: {
    modeId: 'batalhas',
    modeName: 'Batalhas de Elenco',
    format: 3, // 1..4 (1v1 .. 4v4)
    includeHuman: true,
    squadId: null,
    awayRegion: 'ALL', // 'ALL' | 'SAM' | 'NA' | 'EU'
    awayTeamId: 'furia',
    awayCustomBots: false,
    map: 'Stadium_P',
    matchLength: 'FiveMinutes',
    seriesLength: 'ThreeGames', // 'Unlimited' (1 JOGO) | 'ThreeGames' (MD3) | 'FiveGames' (MD5) | 'SevenGames' (MD7)
    boost: 'NormalBoost',
    gameMode: 'Soccar',
    skipReplays: false,
    instantStart: false,
    useBakkesMod: false,
    ultimateMode: false, // false = PlayStyles reais (máx 100%) | true = todos viram Ripple 1.1 (máx 100%)
    blueBots: [],   // [{ botCardId, variant }]
    orangeBots: [], // [{ botCardId, variant }]
  },
};

function isAiMatchBusy() {
  return ['validating', 'launching_rl', 'starting_server', 'waiting_agents', 'waiting_confirm', 'active', 'ending'].includes(RLBOT_UI.matchState?.status);
}

function getSelectedSquad() {
  if (!UT_SQUADS.squads.length) return null;
  const found = UT_SQUADS.squads.find(s => s.id === UT_SQUADS.activeSquadId);
  if (found) return found;
  const primary = UT_SQUADS.squads.find(s => s.isPrimary) || UT_SQUADS.squads[0];
  UT_SQUADS.activeSquadId = primary.id;
  return primary;
}

function getPlaystyleEngineId(cardOrBotId) {
  if (!cardOrBotId) return null;
  if (typeof cardOrBotId === 'object') {
    return cardOrBotId.playstyleBotId || cardOrBotId.playstyle_bot_id || cardOrBotId.botCardId || cardOrBotId.id;
  }
  const cat = typeof findCatalogBot === 'function' ? findCatalogBot(cardOrBotId) : null;
  if (cat) return cat.playstyleBotId || cat.playstyle_bot_id || cat.id;
  return cardOrBotId;
}

function getBotCompat(cardOrBotId) {
  const engineId = getPlaystyleEngineId(cardOrBotId);
  const repBots = RLBOT_UI.report?.bots || [];
  const exact = repBots.find(b => b.botCardId === engineId) || null;
  if (!exact) return null;
  // Para cartas de jogador com Playstyle Tiki Taka (SeerV6 indisponível localmente), o backend usa Rain (Tiki Taka+) automaticamente
  if (!exact.compatible && engineId === 'bot-seerv6-32400' && typeof cardOrBotId === 'string' && cardOrBotId.startsWith('plr-')) {
    const rain = repBots.find(b => b.botCardId === 'bot-rain');
    if (rain?.compatible) {
      return {
        ...rain,
        displayName: 'Tiki Taka (Rain fallback)',
        fallbackFrom: 'SeerV6',
        compatible: true,
      };
    }
  }
  return exact;
}

function getCompatibleBotIds() {
  const catalog = UT_CARDS.catalog || [];
  if (catalog.length) {
    const compatCards = catalog.filter(c => {
      const comp = getBotCompat(c.id);
      return comp ? comp.compatible : true;
    }).map(c => c.id);
    if (compatCards.length) return compatCards;
    return catalog.map(c => c.id);
  }
  const repBots = (RLBOT_UI.report?.bots || []).filter(b => b.compatible).map(b => b.botCardId);
  return repBots;
}

function getAllPlayableClubs() {
  const coreList = typeof RLCS_TEAM_LOGOS !== 'undefined' ? RLCS_TEAM_LOGOS : [];
  const coreIds = new Set(coreList.map(t => t.id));
  const world = (typeof UT_CARDS !== 'undefined' && Array.isArray(UT_CARDS.worldClubs)) ? UT_CARDS.worldClubs : [];
  const extra = world
    .filter(c => c && c.id && !coreIds.has(c.id) && (c.playerCount || 0) >= 3)
    .map(c => ({
      id: c.id,
      name: c.name,
      tag: c.short || c.name.slice(0, 3).toUpperCase(),
      region: c.region || 'EU',
      img: c.img || null,
      colors: Array.isArray(c.colors) && c.colors.length >= 2 ? c.colors : ['#2563eb', '#0f172a'],
      avgOverall: c.avgOverall || 72,
      playerCount: c.playerCount || 3,
      isWorldClub: true,
    }));
  return [...coreList, ...extra];
}

function renderAwayTeamLogoHTML(team) {
  if (team?.img) {
    return `<img src="${esc(team.img)}" alt="${esc(team.name || 'Clube')}" draggable="false">`;
  }
  const c1 = team?.colors?.[0] || '#2563eb';
  const c2 = team?.colors?.[1] || '#0f172a';
  const tag = String(team?.tag || team?.short || team?.name || 'RL').slice(0, 4).toUpperCase();
  const reg = String(team?.region || 'RLCS').slice(0, 4).toUpperCase();
  return `<svg class="sb-club-svg" viewBox="0 0 120 132" aria-label="${esc(team?.name || 'Clube')}">
    <defs><linearGradient id="cg-${esc(team?.id || 'x')}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${esc(c1)}"/><stop offset="100%" stop-color="${esc(c2)}"/></linearGradient></defs>
    <path d="M60 6 L110 24 L104 82 C100 104 82 118 60 126 C38 118 20 104 16 82 L10 24 Z" fill="url(#cg-${esc(team?.id || 'x')})" stroke="rgba(255,255,255,0.85)" stroke-width="3.5"/>
    <path d="M60 14 L102 29 L97 79 C94 97 78 109 60 116 C42 109 26 97 23 79 L18 29 Z" fill="none" stroke="rgba(255,255,255,0.22)" stroke-width="1.5"/>
    <text x="60" y="70" text-anchor="middle" fill="#ffffff" font-family="Barlow Condensed, sans-serif" font-weight="800" font-size="30" letter-spacing="1.5">${esc(tag)}</text>
    <text x="60" y="94" text-anchor="middle" fill="rgba(255,255,255,0.78)" font-family="Barlow, sans-serif" font-weight="700" font-size="11" letter-spacing="2">${esc(reg)}</text>
  </svg>`;
}

function getFilteredRlcsTeams(region = 'ALL') {
  const list = getAllPlayableClubs();
  if (!region || region === 'ALL') return list;
  return list.filter(t => t.region === region);
}

function getSelectedAwayTeam() {
  const filtered = getFilteredRlcsTeams(RLBOT_UI.draft.awayRegion);
  const found = filtered.find(t => t.id === RLBOT_UI.draft.awayTeamId);
  if (found) return found;
  const first = filtered[0] || getAllPlayableClubs()[0] || null;
  if (first) RLBOT_UI.draft.awayTeamId = first.id;
  return first;
}

function getRlcsTeamRoster(teamId) {
  const catalog = UT_CARDS.catalog || [];
  return catalog.filter(c => c.teamId === teamId);
}

function applyAwayTeamPreset(teamId) {
  const d = RLBOT_UI.draft;
  d.awayTeamId = teamId;
  d.awayCustomBots = false;
  const teamSize = Math.max(1, Math.min(4, Number(d.format || 3)));
  const roster = getRlcsTeamRoster(teamId);
  const teamRegion = roster[0]?.region || getAllPlayableClubs().find(t => t.id === teamId)?.region || null;
  const regionExtras = (UT_CARDS.catalog || []).filter(c => c.teamId !== teamId && (!teamRegion || c.region === teamRegion));
  const pool = [...roster, ...regionExtras, ...(UT_CARDS.catalog || [])];
  const picked = [];
  const seen = new Set();
  for (const p of pool) {
    if (picked.length >= teamSize) break;
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    picked.push({
      botCardId: p.id,
      playerName: p.name,
      playstyleBotId: p.playstyleBotId,
      variant: 'default',
    });
  }
  d.orangeBots = picked;
}

/* ---------- Cálculo de Estrelas (máximo 5) e Notas ATA / CTL / DEF ---------- */
function clampStars(val) {
  const n = Number(val);
  if (!Number.isFinite(n)) return 3;
  return Math.max(1, Math.min(5, Math.round(n * 2) / 2));
}

function starsForOverall(ovr) {
  const n = Number(ovr) || 60;
  if (n >= 91) return 5.0;
  if (n >= 86) return 4.5;
  if (n >= 81) return 4.0;
  if (n >= 76) return 3.5;
  if (n >= 70) return 3.0;
  if (n >= 62) return 2.5;
  if (n >= 54) return 2.0;
  return 1.5;
}

function computeTeamMetrics(botEntries, presetStars = null) {
  const cards = (botEntries || [])
    .map(e => findCatalogBot(typeof e === 'string' ? e : e.botCardId))
    .filter(Boolean);
  if (!cards.length) {
    return { atk: 60, ctl: 60, def: 60, ovr: 60, stars: clampStars(presetStars ?? 2.5) };
  }
  const avg = fn => Math.round(cards.reduce((a, b) => a + Number(fn(b) || 60), 0) / cards.length);
  const atk = avg(c => c.stats?.atk ?? c.atk ?? 60);
  const ctl = avg(c => Math.round(((c.stats?.ctl ?? c.ctl ?? 60) + (c.stats?.pos ?? c.pos ?? 60)) / 2));
  const def = avg(c => c.stats?.def ?? c.def ?? 60);
  const ovr = avg(c => c.overall ?? 60);
  const stars = clampStars(starsForOverall(ovr));
  return { atk, ctl, def, ovr, stars };
}

function renderStarsSVG(rating) {
  const clamped = clampStars(rating);
  let out = '';
  for (let i = 1; i <= 5; i++) {
    const full = clamped >= i;
    const half = !full && clamped >= i - 0.5;
    if (full) {
      out += `<svg class="sb-star is-full" viewBox="0 0 24 24"><path d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z" fill="#f5c94c"/></svg>`;
    } else if (half) {
      const gid = `hs_${i}_${Math.round(clamped * 10)}_${Math.random().toString(36).slice(2, 6)}`;
      out += `<svg class="sb-star is-half" viewBox="0 0 24 24"><defs><linearGradient id="${gid}"><stop offset="50%" stop-color="#f5c94c"/><stop offset="50%" stop-color="#606b7d"/></linearGradient></defs><path d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z" fill="url(#${gid})"/></svg>`;
    } else {
      out += `<svg class="sb-star is-empty" viewBox="0 0 24 24"><path d="M12 2.2l2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17l-5.9 3.2 1.2-6.5L2.5 9.1l6.6-.9z" fill="#606b7d"/></svg>`;
    }
  }
  return `<div class="sb-stars" title="${clamped.toFixed(1)} / 5 estrelas">${out}</div>`;
}

function applySquadsState(data) {
  if (!data) return;
  UT_SQUADS.formations = data.formations || [];
  UT_SQUADS.maxBench = Number(data.maxBench || 5);
  UT_SQUADS.squads = data.squads || [];
  UT_SQUADS.primarySquadId = data.primarySquadId || null;
  if (!UT_SQUADS.squads.some(s => s.id === UT_SQUADS.activeSquadId)) {
    UT_SQUADS.activeSquadId = UT_SQUADS.primarySquadId || UT_SQUADS.squads[0]?.id || null;
  }
  UT_SQUADS.ready = true;
}

async function refreshSquadsState() {
  if (!window.rlutAPI?.squads) return null;
  const res = await window.rlutAPI.squads.getState();
  if (res?.ok && res.data) {
    applySquadsState(res.data);
  }
  return res?.data || null;
}

async function refreshRlbotState(forceScan = false) {
  if (!window.rlutAPI?.rlbot) return null;
  const [repRes, stRes] = await Promise.all([
    forceScan ? window.rlutAPI.rlbot.scanBots() : window.rlutAPI.rlbot.getBotsReport(),
    window.rlutAPI.rlbot.getMatchState(),
  ]);
  if (repRes?.ok && repRes.report) RLBOT_UI.report = repRes.report;
  if (stRes?.ok && stRes.state) RLBOT_UI.matchState = stRes.state;
  return RLBOT_UI.report;
}

function ensureAiDraftTeams(preferredSquadId = null) {
  const d = RLBOT_UI.draft;
  const teamSize = Math.max(1, Math.min(4, Number(d.format || 3)));
  const blueSlotsNeeded = Math.max(0, teamSize - (d.includeHuman ? 1 : 0));
  const compatSet = new Set(getCompatibleBotIds());
  const compatPool = getCompatibleBotIds();
  const ownedCompat = (UT_CARDS.inventory || []).filter(b => compatSet.has(b.id));

  // Preenche o Time Azul a partir do elenco salvo (filtrando bots incompatíveis)
  if (preferredSquadId || d.blueBots.length === 0) {
    const sq = (preferredSquadId ? UT_SQUADS.squads.find(s => s.id === preferredSquadId) : null)
      || UT_SQUADS.squads.find(s => s.id === d.squadId)
      || getSelectedSquad();
    if (sq) {
      d.squadId = sq.id;
      const fromSq = sq.starters
        .filter(s => s.bot && compatSet.has(s.bot.id))
        .map(s => ({ botCardId: s.bot.id, variant: 'default' }));
      const fromBench = sq.bench
        .filter(b => b.bot && compatSet.has(b.bot.id))
        .map(b => ({ botCardId: b.bot.id, variant: 'default' }));
      d.blueBots = [...fromSq, ...fromBench].slice(0, blueSlotsNeeded);
    }
  }

  // Substitui qualquer bot azul que ficou incompatível
  d.blueBots = d.blueBots
    .filter(e => e && compatSet.has(e.botCardId))
    .slice(0, blueSlotsNeeded);
  while (d.blueBots.length < blueSlotsNeeded) {
    const usedIds = new Set(d.blueBots.map(b => b.botCardId));
    const cand = ownedCompat.find(b => !usedIds.has(b.id))
      || compatPool.find(id => !usedIds.has(id))
      || compatPool[d.blueBots.length % Math.max(1, compatPool.length)];
    if (!cand) break;
    d.blueBots.push({ botCardId: typeof cand === 'string' ? cand : cand.id, variant: 'default' });
  }

  // Time Laranja (Adversário RLCS)
  const awayTeam = getSelectedAwayTeam();
  if (!d.awayCustomBots && awayTeam) {
    applyAwayTeamPreset(awayTeam.id);
  } else {
    d.orangeBots = d.orangeBots
      .filter(e => e && compatSet.has(e.botCardId))
      .slice(0, teamSize);
    while (d.orangeBots.length < teamSize && compatPool.length) {
      const id = compatPool[(d.orangeBots.length + 2) % compatPool.length];
      d.orangeBots.push({ botCardId: id, variant: 'default' });
    }
  }
}

async function openAiMatchSetup({ modeId = 'batalhas', modeName = 'Batalhas de Elenco', squadId = null } = {}) {
  RLBOT_UI.draft.modeId = modeId;
  RLBOT_UI.draft.modeName = modeName;
  RLBOT_UI.pickStep = 'home';
  if (typeof RL_MODE_CTX !== 'undefined') RL_MODE_CTX.active = null;
  if (RL.diagnostics?.config) {
    RLBOT_UI.draft.useBakkesMod = Boolean(RL.diagnostics.config.launchBakkesMod);
  }
  if (!UT_SQUADS.ready) await refreshSquadsState();
  if (!RLBOT_UI.report) await refreshRlbotState(false);
  if (squadId) {
    const sq = UT_SQUADS.squads.find(s => s.id === squadId);
    if (sq) {
      RLBOT_UI.draft.squadId = sq.id;
      RLBOT_UI.draft.format = Math.max(1, Math.min(4, sq.maxStarters || 3));
    }
  }
  ensureAiDraftTeams(squadId || RLBOT_UI.draft.squadId);
  openSection('aimatch', 'config');
}

function compatPillHTML(botId) {
  const c = getBotCompat(botId);
  if (!c) return '<span class="compat-pill unk">Sem auditoria</span>';
  if (c.verification?.ok) return '<span class="compat-pill ok">Verificado ✓</span>';
  if (c.compatible) return '<span class="compat-pill ok">RLBot v5 OK</span>';
  return `<span class="compat-pill bad">${esc(c.status === 'missing' ? 'Não instalado' : 'Incompatível')}</span>`;
}

function botDisplayLabel(entry) {
  if (!entry) return 'Vazio';
  const cat = findCatalogBot(entry.botCardId);
  if (cat) {
    const ps = typeof getPlaystyleInfo === 'function' ? getPlaystyleInfo(cat) : null;
    return ps ? `${cat.name} (${ps.botName})` : cat.name;
  }
  return entry.playerName || entry.botCardId;
}

function botShortLineupName(entry) {
  if (!entry) return '';
  const cat = findCatalogBot(entry.botCardId);
  return cat ? `${cat.name} (${cat.overall})` : (entry.playerName || entry.botCardId);
}

/* =========================================================================
   MODAIS DE ELENCO (Etapa 4.1)
   ========================================================================= */
function openSquadSlotPicker(squad, roleType, slotIndex, roleLabel) {
  const currentSlot = roleType === 'starter' ? squad.starters[slotIndex] : squad.bench[slotIndex];
  const currentBot = currentSlot?.bot || null;
  const inv = UT_CARDS.inventory || [];

  const memberLookup = {};
  for (const s of squad.starters) if (s.bot) memberLookup[s.bot.id] = `Titular · ${s.roleLabel}`;
  for (const b of squad.bench) if (b.bot) memberLookup[b.bot.id] = `Reserva #${b.slotIndex + 1}`;

  const sortedInv = [...inv].sort((a, b) => Number(b.overall) - Number(a.overall) || a.name.localeCompare(b.name));

  openOverlay({
    cls: 'picker bsq-picker-ov',
    hints: [['A', 'Escalar / Trocar'], ['X', 'Detalhes'], ['B', 'Voltar']],
    html: `<div class="ov-title">${roleType === 'starter' ? `Titular · ${esc(roleLabel)}` : `Banco de Reservas · Slot ${slotIndex + 1}`}</div>
      <div class="ov-sub">Elenco: ${esc(squad.name)} (${esc(squad.formation)}) · ${sortedInv.length} bot(s) no inventário</div>
      <div class="ov-list bsq-pick-list">
        ${currentBot ? `<div class="row nav" data-id="details"><span>Ver detalhes da carta atual (${esc(currentBot.name)})</span><em>GER ${currentBot.overall}</em></div>
          <div class="row nav" data-id="clear"><span style="color:#ff8f8f">Remover ${esc(currentBot.name)} deste slot</span><em>Esvaziar</em></div>` : ''}
        ${sortedInv.map((b, i) => {
          const where = memberLookup[b.id];
          const isHere = currentBot && currentBot.id === b.id;
          const ps = typeof getPlaystyleInfo === 'function' ? getPlaystyleInfo(b) : null;
          return `<div class="row nav ${isHere ? 'cur' : ''}" data-id="pick:${esc(b.id)}" data-bot="${esc(b.id)}" ${i === 0 && !currentBot ? 'data-default' : ''}>
            <span>
              <b style="color:${esc(b.rarity_accent || '#2fe0d2')}">${b.overall}</b>
              &nbsp;${esc(b.name)}
              <small style="opacity:.74"> · ${esc(b.teamName || b.rarity_name || '')}${ps ? ` · ${esc(ps.label)} (${esc(ps.botName)})` : ''}</small>
            </span>
            <em>${isHere ? 'Atual' : where ? `Trocar (${where})` : 'Disponível'}</em>
          </div>`;
        }).join('')}
        ${!sortedInv.length ? '<div class="empty" style="padding:36px 0">Você ainda não possui cartas de bots no inventário. Abra pacotes na Loja!</div>' : ''}
      </div>`,
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      if (id === 'details' && currentBot) {
        closeOverlay();
        if (typeof openBotCardDetailModal === 'function') openBotCardDetailModal(currentBot.id);
        return;
      }
      if (id === 'clear') {
        const res = await window.rlutAPI.squads.clearSlot({ squadId: squad.id, roleType, slotIndex });
        closeOverlay();
        if (res?.ok) {
          applySquadsState(res.squadsState);
          if (res.utCards) applyCardsState(res.utCards);
          sfx('back');
          toast('Slot esvaziado');
          refreshPage();
        } else {
          sfx('error');
          toast(res?.error || 'Erro ao limpar slot');
        }
        return;
      }
      if (id && id.startsWith('pick:')) {
        const botCardId = el.dataset.bot;
        const res = await window.rlutAPI.squads.setSlot({ squadId: squad.id, roleType, slotIndex, botCardId });
        closeOverlay();
        if (res?.ok) {
          applySquadsState(res.squadsState);
          if (res.utCards) applyCardsState(res.utCards);
          sfx('snap');
          const picked = findOwnedBot(botCardId);
          toast(`${picked?.name || 'Bot'} escalado em ${roleType === 'starter' ? roleLabel : `Reserva ${slotIndex + 1}`}`);
          refreshPage();
        } else {
          sfx('error');
          toast(res?.error || 'Falha ao escalar bot');
        }
      }
    },
    onButton(b, el) {
      if (b === 'X' && el?.dataset.bot) {
        if (typeof openBotCardDetailModal === 'function') {
          closeOverlay();
          openBotCardDetailModal(el.dataset.bot);
        }
      }
    },
  });
}

function openCreateOrRenameSquadModal(mode = 'create', squad = null) {
  const isRename = mode === 'rename' && squad;
  let chosenForm = isRename ? squad.formation : '1-1-1';
  openOverlay({
    cls: 'picker',
    hints: [['A', 'Confirmar'], ['B', 'Cancelar']],
    html: `<div class="ov-title">${isRename ? 'Renomear Elenco' : 'Criar Novo Elenco'}</div>
      <div class="ov-sub">${isRename ? `Atualizando "${esc(squad.name)}"` : 'Salve múltiplos elencos para diferentes formações e estratégias'}</div>
      <div class="ov-list">
        <div class="row nav inp" data-id="name" data-default>
          <span>Nome do elenco</span>
          <input id="sq-name-in" type="text" maxlength="28" value="${esc(isRename ? squad.name : `Elenco ${UT_SQUADS.squads.length + 1}`)}" placeholder="Ex: Trio Competitivo" spellcheck="false" autocomplete="off">
        </div>
        ${!isRename ? `<div class="row nav" data-id="form"><span>Formação inicial</span><em id="sq-form-val">${esc(chosenForm)}</em></div>` : ''}
      </div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="save">${isRename ? 'Salvar Nome' : 'Criar Elenco'}</div>
        <div class="btn nav" data-id="cancel">Cancelar</div>
      </div>`,
    onFocus(el) {
      const inp = $('#sq-name-in');
      if (inp) {
        if (el?.dataset.id === 'name') inp.focus();
        else inp.blur();
      }
    },
    async onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'cancel') { closeOverlay(); return; }
      if (el.dataset.id === 'form') {
        const forms = UT_SQUADS.formations.map(f => f.id);
        chosenForm = forms[(forms.indexOf(chosenForm) + 1) % forms.length];
        const lbl = $('#sq-form-val');
        if (lbl) lbl.textContent = chosenForm;
        sfx('move');
        return;
      }
      if (el.dataset.id === 'save' || el.dataset.id === 'name') {
        const name = ($('#sq-name-in')?.value || '').trim();
        if (name.length < 2) { sfx('error'); toast('Digite pelo menos 2 caracteres'); return; }
        const res = isRename
          ? await window.rlutAPI.squads.rename(squad.id, name)
          : await window.rlutAPI.squads.create({ name, formation: chosenForm, copyFromSquadId: getSelectedSquad()?.id || null });
        if (res?.ok) {
          applySquadsState(res.squadsState);
          if (res.squadId) UT_SQUADS.activeSquadId = res.squadId;
          closeOverlay();
          sfx('snap');
          toast(isRename ? 'Elenco renomeado' : `Elenco "${name}" criado`);
          refreshPage();
        } else {
          sfx('error');
          toast(res?.error || 'Erro ao salvar elenco');
        }
      }
    },
  });
}

/* =========================================================================
   MODAIS DE ESCALAÇÃO DE BOTS & AJUSTES DA PARTIDA (Batalhas de Elenco)
   ========================================================================= */
function openTeamBotsEditorModal(side) {
  const d = RLBOT_UI.draft;
  const list = side === 'blue' ? d.blueBots : d.orangeBots;
  const isBlue = side === 'blue';
  const awayTeam = getSelectedAwayTeam();
  const title = isBlue
    ? `Bots da Equipe Casa (${UT.profile?.club?.name || S.clubName})`
    : `Bots da Equipe Fora (${awayTeam?.name || 'Adversário RLCS'})`;

  const renderRows = () => {
    const rows = [];
    if (isBlue && d.includeHuman) {
      rows.push(`<div class="row disabled"><span><b>VOCÊ (Humano)</b> · Controle no Rocket League</span><em style="color:#5ef0ad">Titular #1</em></div>`);
    }
    list.forEach((entry, idx) => {
      const cat = findCatalogBot(entry.botCardId);
      const ps = cat && typeof getPlaystyleInfo === 'function' ? getPlaystyleInfo(cat) : null;
      rows.push(`<div class="row nav" data-id="slot:${idx}" data-idx="${idx}" ${idx === 0 ? 'data-default' : ''}>
        <span><b style="color:${esc(cat?.rarity_accent || '#2fe0d2')}">${cat?.overall ?? 60}</b> · ${esc(cat?.name || entry.playerName || entry.botCardId)} <small style="opacity:.75">(${esc(cat?.teamName || 'RLCS')} · ${esc(ps ? `${ps.label} · ${ps.botName}` : 'RLBot v5')})</small></span>
        <em>Trocar jogador ›</em>
      </div>`);
    });
    if (!isBlue && d.awayCustomBots && awayTeam) {
      rows.push(`<div class="row nav" data-id="reset-preset"><span>Restaurar bots padrão de ${esc(awayTeam.name)}</span><em>Padrão</em></div>`);
    }
    return rows.join('') || '<div class="empty" style="padding:28px 0">Neste formato 1v1 com controle humano, apenas você entra no Time Casa.</div>';
  };

  openOverlay({
    cls: 'picker bsq-picker-ov',
    hints: [['A', 'Trocar bot'], ['B', 'Concluído']],
    html: `<div class="ov-title">${esc(title)}</div>
      <div class="ov-sub">Formato atual: ${d.format}v${d.format} · Apenas bots compatíveis com RLBot v5 offline podem iniciar</div>
      <div class="ov-list">${renderRows()}</div>
      <div class="ov-btns"><div class="btn nav primary" data-id="done">Concluído</div></div>`,
    onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'done') { closeOverlay(); refreshPage(); return; }
      if (el.dataset.id === 'reset-preset' && awayTeam) {
        applyAwayTeamPreset(awayTeam.id);
        closeOverlay();
        sfx('snap');
        refreshPage();
        return;
      }
      if (el.dataset.id?.startsWith('slot:')) {
        const idx = Number(el.dataset.idx);
        closeOverlay();
        openAiBotPickerModal(side, idx, () => openTeamBotsEditorModal(side));
      }
    },
  });
}

function openAiBotPickerModal(side, slotIndex, afterPick = null) {
  const d = RLBOT_UI.draft;
  const list = side === 'blue' ? d.blueBots : d.orangeBots;
  const current = list[slotIndex] || null;
  const bots = side === 'blue'
    ? (UT_CARDS.inventory.length ? UT_CARDS.inventory : UT_CARDS.catalog)
    : UT_CARDS.catalog;

  const options = [];
  for (const b of bots) {
    const compat = getBotCompat(b.id);
    const ps = typeof getPlaystyleInfo === 'function' ? getPlaystyleInfo(b) : null;
    options.push({
      botCardId: b.id,
      playerName: b.name,
      playstyleBotId: b.playstyleBotId,
      variant: 'default',
      label: `${b.name} (${b.teamName || 'RLCS'})`,
      sub: `OVR ${b.overall} · ${ps ? `${ps.label} · ${ps.botName}` : (compat?.tech || 'RLBot v5')}`,
      compatible: compat ? compat.compatible : true,
      statusText: compat ? (compat.verification?.ok ? 'Verificado ✓' : compat.compatible ? 'RLBot OK' : 'Indisponível') : 'OK',
      accent: b.rarity_accent || '#2fe0d2',
    });
  }

  openOverlay({
    cls: 'picker bsq-picker-ov',
    hints: [['A', 'Selecionar bot'], ['B', 'Voltar']],
    html: `<div class="ov-title">Selecionar Bot — ${side === 'blue' ? `Time Casa #${slotIndex + 1}` : `Time Fora #${slotIndex + 1}`}</div>
      <div class="ov-sub">${side === 'blue' ? 'Cartas de bots do seu clube' : 'Catálogo oficial de bots RLBot v5'}</div>
      <div class="ov-list bsq-pick-list">
        ${options.map((o, idx) => {
          const isCur = current && current.botCardId === o.botCardId;
          return `<div class="row nav ${isCur ? 'cur' : ''} ${o.compatible ? '' : 'disabled'}" data-id="${idx}" ${isCur || (!current && idx === 0) ? 'data-default' : ''}>
            <span><b style="color:${esc(o.accent)}">${esc(o.label)}</b><br><small style="opacity:.75">${esc(o.sub)}</small></span>
            <em style="color:${o.compatible ? '#4ee8a0' : '#ff8f8f'}">${esc(o.statusText)}</em>
          </div>`;
        }).join('')}
      </div>`,
    onSelect(el) {
      const o = options[+el?.dataset.id];
      if (!o || !o.compatible) return;
      list[slotIndex] = { botCardId: o.botCardId, playerName: o.playerName, playstyleBotId: o.playstyleBotId, variant: o.variant };
      if (side === 'orange') d.awayCustomBots = true;
      closeOverlay();
      sfx('snap');
      refreshPage();
      if (typeof afterPick === 'function') afterPick();
    },
  });
}

function openMatchSettingsModal() {
  const d = RLBOT_UI.draft;
  const st = RLBOT_UI.matchState || {};
  const arenas = st.arenas?.length ? st.arenas : [{ id: 'Stadium_P', name: 'DFH Stadium' }];
  const lengths = st.matchLengths?.length ? st.matchLengths : [{ id: 'FiveMinutes', name: '5 Minutos' }];
  const seriesList = st.seriesLengths?.length ? st.seriesLengths : [
    { id: 'Unlimited', short: '1 JOGO', name: 'Partida Única', sub: 'Jogo único rápido' },
    { id: 'ThreeGames', short: 'MD3', name: 'Melhor de 3', sub: 'Primeiro a 2 vitórias' },
    { id: 'FiveGames', short: 'MD5', name: 'Melhor de 5', sub: 'Primeiro a 3 vitórias' },
    { id: 'SevenGames', short: 'MD7', name: 'Melhor de 7', sub: 'Primeiro a 4 vitórias' },
  ];
  const boosts = st.boostModes?.length ? st.boostModes : [{ id: 'NormalBoost', name: 'Normal' }];
  const gmodes = st.gameModes?.length ? st.gameModes : [{ id: 'Soccar', name: 'Soccar (Padrão)' }];
  const hasBakkes = Boolean(RLBOT_UI.report?.infra?.bakkesModAvailable);

  const cycleById = (arr, cur, dir) => {
    const i = arr.findIndex(x => x.id === cur);
    return arr[(i + dir + arr.length) % arr.length]?.id || cur;
  };
  const labelOf = (arr, id) => (arr.find(x => x.id === id) || arr[0])?.name || id;
  const seriesLabelOf = id => {
    const s = seriesList.find(x => x.id === id) || seriesList[0];
    return `${s.short} · ${s.name}`;
  };

  const drawBody = () => `
    <div class="row nav" data-id="format" data-default><span>Formato da partida</span><em>‹ <b>${d.format}v${d.format} (${d.format * 2} carros)</b> ›</em></div>
    <div class="row nav" data-id="series"><span>Série (MD3 / MD5 / MD7)</span><em>‹ <b>${esc(seriesLabelOf(d.seriesLength))}</b> ›</em></div>
    <div class="row disabled"><span>Dificuldade dos Bots</span><em style="color:#5ef0ad"><b>Máxima (100% Stock · Sem nerfs)</b></em></div>
    <div class="row nav" data-id="ultimate"><span>Modo Ultimate (Todos = Ripple 1.1)</span><em>‹ <b>${d.ultimateMode ? 'Ativado (Todos Ripple 1.1)' : 'Desativado (PlayStyles reais)'}</b> ›</em></div>
    <div class="row nav" data-id="map"><span>Arena</span><em>‹ <b>${esc(labelOf(arenas, d.map))}</b> ›</em></div>
    <div class="row nav" data-id="len"><span>Duração de cada jogo</span><em>‹ <b>${esc(labelOf(lengths, d.matchLength))}</b> ›</em></div>
    <div class="row nav" data-id="boost"><span>Boost</span><em>‹ <b>${esc(labelOf(boosts, d.boost))}</b> ›</em></div>
    <div class="row nav" data-id="mode"><span>Modo de jogo</span><em>‹ <b>${esc(labelOf(gmodes, d.gameMode))}</b> ›</em></div>
    <div class="row nav" data-id="replays"><span>Replays de gol</span><em>‹ <b>${d.skipReplays ? 'Pular replays' : 'Normais'}</b> ›</em></div>
    <div class="row nav ${hasBakkes ? '' : 'disabled'}" data-id="bakkes"><span>BakkesMod (sessão offline)</span><em>‹ <b>${hasBakkes ? (d.useBakkesMod ? 'Ativado' : 'Desativado') : 'Não instalado'}</b> ›</em></div>
    <div class="row nav" data-id="bm"><span>Diagnóstico & Teste dos 10 Bots RLBot</span><em>Abrir ›</em></div>`;

  const applyChange = (id, dir) => {
    if (id === 'format') {
      d.format = ((d.format - 1 + dir + 4) % 4) + 1;
      ensureAiDraftTeams();
    } else if (id === 'series') d.seriesLength = cycleById(seriesList, d.seriesLength, dir);
    else if (id === 'ultimate') d.ultimateMode = !d.ultimateMode;
    else if (id === 'map') d.map = cycleById(arenas, d.map, dir);
    else if (id === 'len') d.matchLength = cycleById(lengths, d.matchLength, dir);
    else if (id === 'boost') d.boost = cycleById(boosts, d.boost, dir);
    else if (id === 'mode') d.gameMode = cycleById(gmodes, d.gameMode, dir);
    else if (id === 'replays') d.skipReplays = !d.skipReplays;
    else if (id === 'bakkes' && hasBakkes) {
      d.useBakkesMod = !d.useBakkesMod;
      window.rlutAPI?.setGameConfig?.({ launchBakkesMod: d.useBakkesMod });
    } else return false;
    sfx('tick');
    const listEl = $('#ms-list');
    if (listEl) {
      listEl.innerHTML = drawBody();
      const refoc = $(`[data-id="${id}"]`, listEl);
      if (refoc) setFocus(refoc);
    }
    refreshPage();
    return true;
  };

  openOverlay({
    cls: 'picker bsq-picker-ov',
    hints: [['A', 'Alterar'], ['B', 'Concluído']],
    html: `<div class="ov-title">Ajustes da Partida Offline (RLBot v5)</div>
      <div class="ov-sub">Rocket League abre em modo OFFLINE (-rlbot) sem EasyAntiCheat · Use ◄ / ► para alterar</div>
      <div class="ov-list" id="ms-list">${drawBody()}</div>
      <div class="ov-btns"><div class="btn nav primary" data-id="close">Concluído</div></div>`,
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right')) return false;
      return applyChange(el.dataset.id, dir === 'left' ? -1 : 1);
    },
    onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'close') { closeOverlay(); return; }
      if (el.dataset.id === 'bm') { closeOverlay(); openSection('opcoes', 'rlbot'); return; }
      applyChange(el.dataset.id, 1);
    },
  });
}

/* =========================================================================
   ATUALIZAÇÃO IN-PLACE DO PAINEL AO VIVO (SEM FLICKER / SEM PERDER FOCO)
   ========================================================================= */
function updateAiMatchLiveDock() {
  if (!UI.page || UI.v?.layout !== 'aimatch') return;
  const st = RLBOT_UI.matchState || {};
  const busy = isAiMatchBusy();
  const dock = $('[data-sb-live]', UI.page);
  if (!dock) return;

  const statusLabelMap = {
    idle: 'Pronto · Offline sem EAC',
    validating: 'Validando bots e modo offline…',
    launching_rl: 'Iniciando Rocket League OFFLINE (-rlbot · sem EAC)…',
    starting_server: 'Conectando RLBotServer v5 (porta 23233)…',
    waiting_agents: 'Sincronizando bots (aguardando agentes prontos)…',
    waiting_confirm: 'Aguardando confirmar "Pronto" no Rocket League…',
    active: 'PARTIDA ATIVA NA ARENA',
    ending: 'Encerrando bots e RLBotServer…',
    error: 'Erro na inicialização',
  };

  dock.classList.toggle('is-busy', busy);
  dock.classList.toggle('is-active', st.status === 'active');
  dock.classList.toggle('is-err', st.status === 'error');

  const stEl = $('[data-live-status]', dock);
  if (stEl) {
    stEl.textContent = statusLabelMap[st.status] || st.status || 'Pronto';
    stEl.className = `aim-st-dot st-${st.status || 'idle'}`;
  }
  const phEl = $('[data-live-phase]', dock);
  if (phEl) phEl.textContent = st.phaseMessage || (st.lastError ? `Erro: ${st.lastError}` : 'Rocket League abre em modo privado/offline (-rlbot) sem EasyAntiCheat.');

  const sbBlue = $('[data-sb-blue]', dock);
  const sbOrange = $('[data-sb-orange]', dock);
  if (sbBlue) sbBlue.textContent = String(st.blueScore ?? 0);
  if (sbOrange) sbOrange.textContent = String(st.orangeScore ?? 0);

  const logsEl = $('[data-live-logs]', dock);
  if (logsEl) {
    const items = (st.logs || []).slice(-6).reverse();
    logsEl.innerHTML = items.length
      ? items.map(l => `<div class="aim-log-line">${esc(l.text)}</div>`).join('')
      : '<div class="aim-log-empty">Nenhum evento ativo. Escolha seu time e o adversário RLCS e clique em Iniciar Partida.</div>';
  }
}

/* =========================================================================
   PRÉVIA PRÉ-PARTIDA ESTILO FIFA / FC 26 (Mapa + Cartas + Overall dos 2 Times)
   Exibida automaticamente antes de entrar na arena no Rocket League!
   ========================================================================= */
function buildHumanPreviewCard() {
  const club = UT.profile?.club || { name: S.clubName || 'Seu Clube', shortTag: 'RLU' };
  const userName = UT.profile?.user?.displayName || 'VOCÊ';
  let pro = null;
  try { pro = JSON.parse(localStorage.getItem('rlut-rlpro-v1') || 'null'); } catch { /* ignore */ }
  const ovr = pro?.overall || 85;
  const st = pro?.stats || { atk: 86, def: 84, ctl: 88, pos: 85, con: 84, rct: 87 };
  return {
    id: 'human-pilot',
    name: pro?.name || userName,
    version: club.shortTag || 'YOU',
    rarity_id: ovr >= 90 ? 'ultimate' : ovr >= 86 ? 'especial' : 'lendaria',
    rarity_accent: '#ffffff',
    rarity_glow: 'rgba(255,255,255,0.65)',
    position: pro?.position || 'CAP',
    teamName: club.name,
    overall: ovr,
    stats: st,
    ...st,
    playstyleLabel: pro?.archetype ? `${pro.archetype} · Piloto Humano` : 'Controle Humano · Capitão',
    playstyleShort: 'VOCÊ',
  };
}

function showPreMatchBroadcastPreview({ arenaName, modeName, seriesShort, format, tactic, homeClub, homeMetrics, awayTeam, awayMetrics, blueCards, orangeCards, durationMs = 5400 } = {}) {
  return new Promise(resolve => {
    const el = $('#fc-prematch');
    if (!el) { resolve(); return; }
    let done = false;
    let timer = null;
    const finish = () => {
      if (done) return;
      done = true;
      if (timer) { clearTimeout(timer); timer = null; }
      el.classList.remove('is-open');
      setTimeout(() => {
        el.hidden = true;
        el.innerHTML = '';
        resolve();
      }, 280);
    };

    const renderTeamCards = (cards, sideCls) => cards.map((c, idx) => `
      <div class="pm-card-slot ${sideCls}" style="--ci:${idx}">
        ${typeof botCardHTML === 'function' ? botCardHTML(c, 152, { owned: true }) : ''}
        <div class="pm-card-meta">
          <b>${esc(c.name)}</b>
          <span>${esc(c.playstyleShort || c.playstyleLabel || 'RLBot v5')}</span>
        </div>
      </div>
    `).join('');

    const homeAvg = blueCards.length ? Math.round(blueCards.reduce((a, b) => a + Number(b.overall || 75), 0) / blueCards.length) : 80;
    const awayAvg = orangeCards.length ? Math.round(orangeCards.reduce((a, b) => a + Number(b.overall || 75), 0) / orangeCards.length) : 80;

    el.innerHTML = `
      <canvas class="pm-bg-cv" data-pm-arena></canvas>
      <div class="pm-scrim"></div>
      <div class="pm-shell">
        <div class="pm-top">
          <div class="pm-kicker">${esc(modeName || 'BATALHAS DE ELENCO')} · ${format || 3}v${format || 3} · ${esc(seriesShort || 'MD3')}</div>
          <div class="pm-arena-pill">🏟️ ${esc(arenaName || 'DFH Stadium')}</div>
          <div class="pm-tactic-pill" style="--tc:${esc(tactic?.color || '#ffffff')}">TÁTICA: <b>${esc(tactic?.name || 'Equilibrado')}</b></div>
        </div>

        <div class="pm-stage">
          <!-- CASA -->
          <div class="pm-side pm-home">
            <div class="pm-team-hd">
              <div class="pm-crest">${typeof clubCrestSVG === 'function' ? clubCrestSVG(homeClub) : ''}</div>
              <div>
                <div class="pm-team-tag">CASA · SEU ELENCO</div>
                <h2>${esc(homeClub?.name || 'Seu Clube')}</h2>
                <div class="pm-ovr-row">
                  <span class="pm-ovr-badge">GER ${homeAvg}</span>
                  ${typeof renderStarsSVG === 'function' ? renderStarsSVG(homeMetrics?.stars || 4.0) : ''}
                </div>
              </div>
            </div>
            <div class="pm-cards-row">${renderTeamCards(blueCards, 'from-l')}</div>
          </div>

          <!-- VS -->
          <div class="pm-vs-col">
            <div class="pm-vs">VS</div>
            <div class="pm-vs-sub">ESCALAÇÕES OFICIAIS</div>
          </div>

          <!-- FORA -->
          <div class="pm-side pm-away">
            <div class="pm-team-hd right">
              <div>
                <div class="pm-team-tag">FORA · ${esc(awayTeam?.region || 'RLCS')}</div>
                <h2>${esc(awayTeam?.name || 'Adversário')}</h2>
                <div class="pm-ovr-row right">
                  ${typeof renderStarsSVG === 'function' ? renderStarsSVG(awayMetrics?.stars || 4.0) : ''}
                  <span class="pm-ovr-badge">GER ${awayAvg}</span>
                </div>
              </div>
              <div class="pm-crest">${typeof renderAwayTeamLogoHTML === 'function' ? renderAwayTeamLogoHTML(awayTeam) : ''}</div>
            </div>
            <div class="pm-cards-row">${renderTeamCards(orangeCards, 'from-r')}</div>
          </div>
        </div>

        <div class="pm-foot">
          <div class="pm-prog"><i style="animation-duration:${durationMs}ms"></i></div>
          <div class="pm-foot-row">
            <span>Entrando na arena · ${esc(arenaName || 'DFH Stadium')}…</span>
            <button type="button" class="pm-skip" data-pm-skip>Pular Prévia ›</button>
          </div>
        </div>
      </div>`;

    el.hidden = false;
    const cv = $('[data-pm-arena]', el);
    if (cv && typeof drawFullScreenSquadArena === 'function') drawFullScreenSquadArena(cv);
    const skipBtn = $('[data-pm-skip]', el);
    if (skipBtn) skipBtn.addEventListener('click', () => { sfx('select'); finish(); });

    requestAnimationFrame(() => el.classList.add('is-open'));
    sfx('level');
    setTimeout(() => { if (!done) sfx('snap'); }, 450);
    setTimeout(() => { if (!done) sfx('snap'); }, 900);
    timer = setTimeout(finish, durationMs);
  });
}

async function triggerStartAiMatch(closeExistingOnlineRl = false) {
  if (isAiMatchBusy()) return;
  const d = RLBOT_UI.draft;
  const awayTeam = getSelectedAwayTeam();
  const tactic = getActiveBotTactic();
  d.blueTactic = tactic.id;
  const seriesLabels = { Unlimited: '1 JOGO', ThreeGames: 'MD3', FiveGames: 'MD5', SevenGames: 'MD7' };
  const sShort = seriesLabels[d.seriesLength] || '1 JOGO';
  const arenas = RLBOT_UI.matchState?.arenas?.length ? RLBOT_UI.matchState.arenas : [{ id: 'Stadium_P', name: 'DFH Stadium' }];
  const arenaName = (arenas.find(a => a.id === d.map) || arenas[0]).name;
  const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a' };
  const activeSq = UT_SQUADS.squads.find(s => s.id === d.squadId) || getSelectedSquad();
  const awayPreset = RLCS_TEAM_BOT_PRESETS[awayTeam?.id] || { stars: 4.0 };
  const homeMetrics = computeTeamMetrics(d.blueBots, starsForOverall(activeSq?.overall || 65));
  const awayMetrics = computeTeamMetrics(d.orangeBots, awayPreset.stars);

  // Monta cartas completas dos 2 times para a Prévia Pré-Partida estilo FIFA / FC 26!
  const blueCards = [
    ...(d.includeHuman ? [buildHumanPreviewCard()] : []),
    ...d.blueBots.map(b => findOwnedBot(b.botCardId) || findCatalogBot(b.botCardId)).filter(Boolean),
  ];
  const orangeCards = d.orangeBots.map(b => findCatalogBot(b.botCardId)).filter(Boolean);

  if (typeof RL_CONNECT !== 'undefined' && awayTeam) {
    RL_CONNECT.recordRecentOpponent(awayTeam.name, orangeCards.map(c => c.name).join(', '), awayTeam.region || 'RLCS');
  }

  // Mostra a prévia cinematográfica pré-partida (Mapa + Escalações + Overalls dos 2 times!) por 5.2s
  await showPreMatchBroadcastPreview({
    arenaName,
    modeName: d.modeName || 'Batalhas de Elenco',
    seriesShort: sShort,
    format: d.format || 3,
    tactic,
    homeClub: club,
    homeMetrics,
    awayTeam,
    awayMetrics,
    blueCards,
    orangeCards,
    durationMs: 5200,
  });

  sfx('select');
  if (typeof showFcLoading === 'function') showFcLoading({ mode: 'launching' });
  let res = null;
  try {
    res = await window.rlutAPI.rlbot.startAiMatch({
      modeId: d.modeId,
      modeName: `${d.modeName || 'Batalhas de Elenco'} (${sShort}) vs ${awayTeam?.name || 'IA'}`,
      includeHuman: d.includeHuman,
      map: d.map,
      matchLength: d.matchLength,
      seriesLength: d.seriesLength || 'Unlimited',
      boost: d.boost,
      gameMode: d.gameMode,
      skipReplays: d.skipReplays,
      instantStart: d.instantStart,
      useBakkesMod: d.useBakkesMod,
      ultimateMode: Boolean(d.ultimateMode),
      blueTactic: tactic.id,
      closeExistingOnlineRl,
      blueBots: d.blueBots,
      orangeBots: d.orangeBots,
    });
  } catch (err) {
    if (typeof hideFcLoading === 'function') hideFcLoading(true);
    sfx('error');
    toast(err?.message || 'Falha ao iniciar partida IA');
    return;
  }
  if (res?.state) RLBOT_UI.matchState = res.state;
  if (!res?.ok) {
    if (typeof hideFcLoading === 'function') hideFcLoading(true);
    sfx('error');
    if (res?.code === 'ONLINE_GAME_CONFLICT') {
      confirmBox({
        title: 'Rocket League já está aberto',
        body: `<p class="ov-body">${esc(res.error)}</p>`,
        buttons: [
          {
            label: 'Fechar instância atual e iniciar Offline com Bots',
            run: async () => { await triggerStartAiMatch(true); },
          },
          { label: 'Cancelar' },
        ],
      });
    } else {
      toast(res?.error || 'Falha ao iniciar partida IA');
    }
  }
  refreshPage();
}

/* =========================================================================
   REGISTRO DOS LAYOUTS DA ETAPA 4
   ========================================================================= */
function registerSquadAndRlbotLayouts(LAYOUTS) {
  /* ----- 1. LAYOUTS.botsquad (Elenco — Campo 3D Tela Inteira + Troca Direta estilo EA SPORTS FC 26 UT) ----- */
  function botSidePanelHTML(bot, roleLabel = '', compareWith = null) {
    // Modo Comparação Lado a Lado (idêntico ao FC 26 durante Trocar: Mbappé vs Tierney / Sangaré vs Casillas)
    if (compareWith && bot && compareWith.id !== bot.id) {
      const sa = bot.stats || { atk: bot.atk, def: bot.def, ctl: bot.ctl, pos: bot.pos, con: bot.con, rct: bot.rct };
      const sb = compareWith.stats || { atk: compareWith.atk, def: compareWith.def, ctl: compareWith.ctl, pos: compareWith.pos, con: compareWith.con, rct: compareWith.rct };
      const cmpRow = (va, vb, abbr) => {
        const diff = Number(va ?? 60) - Number(vb ?? 60);
        const clsA = diff > 0 ? 'cmp-up' : diff < 0 ? 'cmp-dn' : 'cmp-eq';
        const clsB = diff < 0 ? 'cmp-up' : diff > 0 ? 'cmp-dn' : 'cmp-eq';
        const dTxt = diff > 0 ? `+${diff}` : diff < 0 ? `${diff}` : '—';
        return `<div class="pl-cmp-row">
          <b class="${clsA}">${va ?? 60}</b>
          <span class="pl-cmp-lbl">${abbr}</span>
          <b class="${clsB}">${vb ?? 60}</b>
          <em class="${clsA}">${dTxt}</em>
        </div>`;
      };
      return `<div class="pl-cmp-wrap">
        <div class="pl-cmp-avs">
          <div class="pl-cmp-col">
            <div class="pl-av pl-bot-av sm" style="--ra:${esc(bot.rarity_accent || '#2fe0d2')}">${playerPortraitHTML(bot)}</div>
            <div class="pl-cmp-name">${esc(bot.name)}</div>
            <div class="pl-cmp-sub">${esc(roleLabel || bot.position || 'ATLETA')} · GER ${bot.overall}</div>
          </div>
          <div class="pl-cmp-vs">⇄</div>
          <div class="pl-cmp-col picked">
            <div class="pl-av pl-bot-av sm" style="--ra:${esc(compareWith.rarity_accent || '#2fe0d2')}">${playerPortraitHTML(compareWith)}</div>
            <div class="pl-cmp-name">${esc(compareWith.name)}</div>
            <div class="pl-cmp-sub">SELECIONADO · GER ${compareWith.overall}</div>
          </div>
        </div>
        <div class="pl-cmp-stats">
          ${cmpRow(bot.overall, compareWith.overall, 'GER')}
          ${BOT_STAT_META.map(m => cmpRow(sa[m.key], sb[m.key], m.abbr)).join('')}
        </div>
      </div>`;
    }

    if (!bot) {
      return `<div class="pl-av" style="--h:195">${logoSVG()}</div>
        <div class="pl-n">Slot Vazio</div>
        <div class="pl-r">${esc(compareWith ? `Mover ${compareWith.name} para cá` : (roleLabel || 'Selecione para escalar'))}</div>
        <div class="pl-st">${BOT_STAT_META.map(m => `<div><b>—</b><span>${m.abbr}</span></div>`).join('')}</div>`;
    }
    const s = bot.stats || { atk: bot.atk, def: bot.def, ctl: bot.ctl, pos: bot.pos, con: bot.con, rct: bot.rct };
    const ps = typeof getPlaystyleInfo === 'function' ? getPlaystyleInfo(bot) : null;
    const teamCrest = bot.teamLogoUrl ? `<img class="pl-team-badge" src="${esc(bot.teamLogoUrl)}" alt="${esc(bot.teamName || '')}" onerror="this.style.display='none'">` : '';
    return `<div class="pl-av pl-bot-av" style="--ra:${esc(bot.rarity_accent || '#2fe0d2')}">
        ${playerPortraitHTML(bot)}
        ${teamCrest}
      </div>
      <div class="pl-n">${esc(bot.name)}</div>
      <div class="pl-r">${esc(bot.teamName || bot.rarity_name || '')} · GER ${bot.overall}</div>
      <div class="pl-ps-pill">${esc(ps ? `${ps.label} · ${ps.botName}` : 'Playstyle RLBot')}</div>
      <div class="pl-st">${BOT_STAT_META.map(m => `<div><b>${s[m.key] ?? 60}</b><span>${m.abbr}</span></div>`).join('')}</div>`;
  }

  function openSquadPlayerActionsModal(sq, roleType, slotIdx, bot, roleLabel) {
    const opts = [
      { value: 'club', label: 'Trocar por jogador do Clube', meta: `${(UT_CARDS.inventory || []).length} no inventário` },
      ...(bot ? [{ value: 'details', label: `Ver detalhes de ${bot.name}`, meta: `GER ${bot.overall}` }] : []),
      ...(bot ? [{ value: 'clear', label: `Enviar ${bot.name} para o Clube (esvaziar slot)`, meta: 'Remover' }] : []),
      { value: 'play', label: 'Ir para Batalhas de Elenco', meta: 'Jogar ›' },
    ];
    pickList({
      title: bot ? `Ações · ${bot.name}` : `Ações · ${roleLabel}`,
      sub: `${roleType === 'starter' ? roleLabel : `Reserva ${slotIdx + 1}`} · ${sq.name}`,
      current: null,
      options: opts,
      async onPick(act) {
        UT_SQUADS.swapPick = null;
        if (act === 'club') {
          openSquadSlotPicker(sq, roleType, slotIdx, roleLabel);
        } else if (act === 'details' && bot) {
          if (typeof openBotCardDetailModal === 'function') openBotCardDetailModal(bot.id);
        } else if (act === 'clear') {
          const res = await window.rlutAPI.squads.clearSlot({ squadId: sq.id, roleType, slotIndex: slotIdx });
          if (res?.ok) {
            applySquadsState(res.squadsState);
            if (res.utCards) applyCardsState(res.utCards);
            sfx('back');
            toast(`${bot?.name || 'Jogador'} enviado ao Clube`);
            refreshPage();
          }
        } else if (act === 'play') {
          openAiMatchSetup({ modeId: 'batalhas', modeName: 'Batalhas de Elenco', squadId: sq.id });
        }
      },
    });
  }

  function setBenchDrawerOpen(open, silent = false) {
    const want = Boolean(open);
    if (UT_SQUADS.benchOpen === want) return;
    UT_SQUADS.benchOpen = want;
    const tray = $('.bench-row', UI.page);
    if (tray) tray.classList.toggle('is-open', want);
    if (!silent) sfx('benchSlide');
  }

  function openManageSquadsMenu(sq) {
    const opts = [
      { value: 'switch', label: `Trocar elenco salvo (${UT_SQUADS.squads.length})`, meta: sq.name },
      { value: 'new', label: '+ Criar novo elenco', meta: 'Múltiplos elencos' },
      { value: 'rename', label: 'Renomear elenco atual', meta: sq.name },
      ...(!sq.isPrimary ? [{ value: 'primary', label: 'Definir como elenco principal', meta: '★' }] : []),
      ...(UT_SQUADS.squads.length > 1 ? [{ value: 'delete', label: 'Excluir elenco atual', meta: 'Mantém cartas' }] : []),
    ];
    pickList({
      title: 'Gerenciar Elencos',
      sub: `Elenco ativo: ${sq.name} (${sq.formation})`,
      current: null,
      options: opts,
      async onPick(act) {
        if (act === 'switch') {
          pickList({
            title: 'Selecionar Elenco Salvo',
            current: sq.id,
            options: UT_SQUADS.squads.map(s => ({
              value: s.id,
              label: `${s.name}${s.isPrimary ? ' ★ Principal' : ''}`,
              meta: `${s.formation} · GER ${s.overall}`,
            })),
            onPick(val) { UT_SQUADS.activeSquadId = val; UT_SQUADS.swapPick = null; refreshPage(); },
          });
        } else if (act === 'new') {
          openCreateOrRenameSquadModal('create');
        } else if (act === 'rename') {
          openCreateOrRenameSquadModal('rename', sq);
        } else if (act === 'primary') {
          const res = await window.rlutAPI.squads.setPrimary(sq.id);
          if (res?.ok) {
            applySquadsState(res.squadsState);
            if (res.utCards) applyCardsState(res.utCards);
            sfx('snap');
            toast(`"${sq.name}" agora é o elenco principal`);
            refreshPage();
          }
        } else if (act === 'delete') {
          confirmBox({
            title: 'Excluir Elenco',
            body: `<p class="ov-body">Deseja excluir o elenco <b>${esc(sq.name)}</b>? As cartas continuam salvas no inventário.</p>`,
            buttons: [
              {
                label: 'Sim, excluir',
                run: async () => {
                  const res = await window.rlutAPI.squads.remove(sq.id);
                  if (res?.ok) {
                    applySquadsState(res.squadsState);
                    if (res.utCards) applyCardsState(res.utCards);
                    UT_SQUADS.swapPick = null;
                    toast('Elenco excluído');
                    refreshPage();
                  } else toast(res?.error || 'Não foi possível excluir');
                },
              },
              { label: 'Cancelar' },
            ],
          });
        }
      },
    });
  }

  LAYOUTS.botsquad = {
    hints: () => UT_SQUADS.swapPick
      ? [['A', 'Confirmar Troca'], ['B', 'Cancelar Troca'], ['Y', 'Trocar pelo Clube'], ['X', 'Ações']]
      : [['A', 'Trocar'], ['B', 'Voltar'], ['X', 'Ações'], ['Y', 'Trocar pelo Clube']],
    render() {
      const sq = getSelectedSquad();
      if (!sq) {
        return `<div class="ptitle stg"><h2>Elenco</h2><p>Carregando elencos do clube…</p></div>`;
      }
      const coords = PITCH_SLOT_COORDS[sq.formation] || PITCH_SLOT_COORDS['1-1-1'];
      const center = i => [(coords[i]?.[0] || 872) + 88, (coords[i]?.[1] || 400) + 124];
      const readyStarters = sq.starters.filter(s => s.bot && getBotCompat(s.bot.id)?.compatible).length;
      const pctReady = sq.starterCount ? Math.round((readyStarters / sq.starterCount) * 100) : 0;

      const pairs = [];
      for (let i = 0; i < sq.starters.length; i++) {
        for (let j = i + 1; j < sq.starters.length; j++) pairs.push([i, j]);
      }
      const lineColor = (a, b) => {
        const ba = sq.starters[a]?.bot, bb = sq.starters[b]?.bot;
        if (!ba || !bb) return 'rgba(255,255,255,0.22)';
        const ca = getBotCompat(ba.id)?.compatible, cb = getBotCompat(bb.id)?.compatible;
        return (ca && cb) ? '#36e07a' : '#ffb13d';
      };

      const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a' };
      const starRating = clampStars(starsForOverall(sq.overall || 60));
      const firstBot = sq.starters.find(s => s.bot)?.bot || null;
      const roleShort = lbl => String(lbl || 'TIT').slice(0, 3).toUpperCase();
      const sw = UT_SQUADS.swapPick;
      const swappedSet = new Set(UT_SQUADS.lastSwappedKeys || []);

      // Conta química por região/clube para a lista esquerda estilo FC 26
      const regCounts = {};
      for (const sl of sq.starters) {
        if (!sl.bot) continue;
        const r = sl.bot.region || 'INT';
        regCounts[r] = (regCounts[r] || 0) + 1;
      }

      return `<canvas class="sq-full-arena" data-sq-arena></canvas>

        <svg class="chem-lines" viewBox="0 0 1920 1080">${pairs.map(([a, b]) => {
          const [x1, y1] = center(a), [x2, y2] = center(b), c = lineColor(a, b);
          return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" style="color:${c}" opacity=".72"/>`;
        }).join('')}</svg>

        ${sq.starters.map((sl, i) => {
          const [x, y] = coords[i] || [872, 400];
          const compOk = sl.bot ? Boolean(getBotCompat(sl.bot.id)?.compatible) : false;
          const chemCol = sl.bot ? (compOk ? '#36e07a' : '#ff4d5e') : '#9aa4b8';
          const isPicked = Boolean(sw && sw.roleType === 'starter' && sw.slotIndex === i);
          const isTargetable = Boolean(sw && !isPicked);
          const justSwapped = swappedSet.has(`starter:${i}`);
          return `<div class="slot nav stg ${isPicked ? 'is-swap-picked' : ''} ${isTargetable ? 'is-swap-target' : ''} ${justSwapped ? 'just-swapped' : ''}" style="left:${x}px;top:${y}px;--chem:${chemCol}" data-id="starter:${i}" data-role="starter" data-slot="${i}" data-bot="${esc(sl.bot?.id || '')}" ${i === 0 ? 'data-default' : ''}>
            ${isPicked ? '<span class="swap-pick-tag">⇄ TROCANDO</span>' : ''}
            ${sl.bot
              ? botCardHTML(sl.bot, 172, { owned: true })
              : `<div class="pc q-bronze slot-empty-pc" style="--w:172px"><div class="slot-empty-in"><b>+</b><span>${sw ? 'Mover aqui' : 'Escalar'}</span></div></div>`}
            <span class="slot-role">${esc(roleShort(sl.roleLabel))}<i>◆ ${sl.bot ? (compOk ? 'RLBOT' : 'OFF') : 'VAZIO'}</i></span>
          </div>`;
        }).join('')}

        ${sw ? `<div class="sq-swap-indicator">
          <div class="sq-swap-ic">⇄</div>
          <div class="sq-swap-txt">
            <b>Trocar · ${esc(sw.bot?.name || 'Jogador')}</b>
            <span>Escolha outro titular, desça para Reservas ou aperte <b>△ Clube</b></span>
          </div>
        </div>` : `<div class="formation stg">${esc(sq.formation)}</div>`}

        <div class="sq-panel sq-panel-fc stg">
          <div class="sq-name">
            ${clubCrestSVG(club)}
            <div>
              <b>${esc(club.name)}</b>
              ${renderStarsSVG(starRating)}
              <span>Classif. ${sq.overall} · ${esc(sq.name)}</span>
            </div>
          </div>
          <div class="sq-row"><span>Bots RLBot prontos</span><b>${readyStarters}/${sq.starterCount}</b></div>
          <div class="sq-bar"><i style="width:${pctReady}%"></i></div>

          <div class="sq-h">Gerenciamento do time</div>
          <div class="bench sq-ctrl-list">
            <div class="sq-act-row nav" data-id="manage-sq"><span>${esc(sq.name)}${sq.isPrimary ? ' ★' : ''}</span><em>Elencos (${UT_SQUADS.squads.length}) ▾</em></div>
            <div class="sq-act-row nav" data-id="formation"><span>Formação</span><em>${esc(sq.formation)} ▾</em></div>
            <div class="sq-act-row nav" data-id="tactic"><span>Tática dos Bots</span><em style="color:${esc(getActiveBotTactic().color)}">${esc(getActiveBotTactic().short)} ▾</em></div>
            <div class="sq-act-row nav" data-id="club-pick"><span>Pesquisar no Clube</span><em>${(UT_CARDS.inventory || []).length} cartas ›</em></div>
            <div class="sq-act-row nav play-row" data-id="play-ai"><span>Batalhas de Elenco</span><em>Jogar ›</em></div>
          </div>
          ${renderTacticMiniBarHTML(getActiveBotTactic().id)}

          <div class="sq-h">Entrosamento por Região</div>
          <div class="bench sq-chem-list">
            ${Object.entries(regCounts).map(([reg, cnt]) => `<div class="sq-chem-it">
              <b>${esc(reg)}</b>
              <span class="sq-chem-dots">${[0, 1, 2].map(k => `<i class="${k < cnt ? 'on' : ''}"></i>`).join('')}</span>
              <em>${cnt}/3</em>
            </div>`).join('') || '<div class="sq-chem-it"><span>Escale titulares</span></div>'}
          </div>
        </div>

        <div class="pl-panel pl-panel-fc stg" data-pl>${botSidePanelHTML(firstBot, sq.starters[0]?.roleLabel, sw?.bot || null)}</div>

        <div class="bench-row bench-fc stg ${UT_SQUADS.benchOpen ? 'is-open' : ''}">
          <div class="bench-fc-label">RESERVAS (${sq.benchCount}/${UT_SQUADS.maxBench}) · Passe o mouse ou desça para trocar</div>
          <div class="bench-fc-cards">
            ${sq.bench.map((b, i) => {
              const isPicked = Boolean(sw && sw.roleType === 'bench' && sw.slotIndex === i);
              const isTargetable = Boolean(sw && !isPicked);
              const justSwapped = swappedSet.has(`bench:${i}`);
              return `<div class="br-card nav ${isPicked ? 'is-swap-picked' : ''} ${isTargetable ? 'is-swap-target' : ''} ${justSwapped ? 'just-swapped' : ''}" data-id="bcard:${i}" data-role="bench" data-slot="${i}" data-bot="${esc(b.bot?.id || '')}">
                ${isPicked ? '<span class="swap-pick-tag mini">⇄</span>' : ''}
                ${b.bot
                  ? botCardHTML(b.bot, 112, { owned: true })
                  : `<div class="pc q-bronze slot-empty-pc mini" style="--w:112px"><div class="slot-empty-in"><b>UT</b><span>${sw ? 'Mover' : 'Vazio'}</span></div></div>`}
                <span class="br-slot-tag">RES ${i + 1}</span>
              </div>`;
            }).join('')}
          </div>
        </div>`;
    },
    async mount(page) {
      const cv = $('[data-sq-arena]', page);
      if (cv && typeof drawFullScreenSquadArena === 'function') {
        drawFullScreenSquadArena(cv);
      }
      // Hover com mouse sobre a gaveta de reservas abre suavemente (estilo FC 26)
      const tray = $('.bench-row', page);
      if (tray) {
        tray.addEventListener('mouseenter', () => setBenchDrawerOpen(true));
        tray.addEventListener('mouseleave', () => {
          if (!UT_SQUADS.swapPick && UI.focus?.dataset?.role !== 'bench') {
            setBenchDrawerOpen(false, true);
          }
        });
      }
      // Limpa destaque de animação pós-troca depois de 650ms
      if (UT_SQUADS.lastSwappedKeys?.length) {
        setTimeout(() => { UT_SQUADS.lastSwappedKeys = []; }, 650);
      }
      if (!UT_SQUADS.ready) {
        await refreshSquadsState();
        refreshPage();
      }
      if (!RLBOT_UI.report) {
        await refreshRlbotState(false);
        refreshPage();
      }
    },
    onFocus(el) {
      if (!el) return;
      const isBench = el.dataset.role === 'bench';
      if (isBench) setBenchDrawerOpen(true);
      else if (!UT_SQUADS.swapPick && el.dataset.role === 'starter') setBenchDrawerOpen(false, true);

      if (el.dataset.role === 'starter' || el.dataset.role === 'bench') {
        const botId = el.dataset.bot;
        const bot = botId ? (findOwnedBot(botId) || findCatalogBot(botId)) : null;
        const sq = getSelectedSquad();
        const slotIdx = Number(el.dataset.slot);
        const lbl = el.dataset.role === 'starter' ? (sq?.starters?.[slotIdx]?.roleLabel || '') : `Reserva ${slotIdx + 1}`;
        const pl = $('[data-pl]', UI.page);
        if (pl) {
          pl.innerHTML = botSidePanelHTML(bot, lbl, UT_SQUADS.swapPick?.bot || null);
          restart(pl, 'swap');
        }
      }
    },
    onBack() {
      if (UT_SQUADS.swapPick) {
        UT_SQUADS.swapPick = null;
        setBenchDrawerOpen(false, true);
        sfx('back');
        setHints(LAYOUTS.botsquad.hints());
        refreshPage();
        return true;
      }
      return false;
    },
    async onSelect(el) {
      if (!el) return;
      const sq = getSelectedSquad();
      if (!sq) return;
      const id = el.dataset.id;

      if (id === 'play-ai') {
        UT_SQUADS.swapPick = null;
        await openAiMatchSetup({ modeId: 'batalhas', modeName: 'Batalhas de Elenco', squadId: sq.id });
        return;
      }
      if (id === 'manage-sq') {
        UT_SQUADS.swapPick = null;
        openManageSquadsMenu(sq);
        return;
      }
      if (id === 'tactic') {
        UT_SQUADS.swapPick = null;
        openBotTacticPickerModal();
        return;
      }
      if (id === 'club-pick') {
        const target = UT_SQUADS.swapPick || { roleType: 'starter', slotIndex: 0, roleLabel: sq.starters[0]?.roleLabel || 'Titular 1' };
        UT_SQUADS.swapPick = null;
        openSquadSlotPicker(sq, target.roleType, target.slotIndex, target.roleLabel);
        return;
      }
      if (id === 'formation') {
        UT_SQUADS.swapPick = null;
        pickList({
          title: 'Escolher Formação Tática',
          sub: 'Titulares excedentes são movidos automaticamente para o banco',
          current: sq.formation,
          options: UT_SQUADS.formations.map(f => ({
            value: f.id,
            label: f.name,
            meta: `${f.maxStarters} titular${f.maxStarters > 1 ? 'es' : ''}`,
          })),
          async onPick(val) {
            const res = await window.rlutAPI.squads.setFormation(sq.id, val);
            if (res?.ok) {
              applySquadsState(res.squadsState);
              if (res.utCards) applyCardsState(res.utCards);
              sfx('snap');
              toast(`Formação alterada para ${val}`);
              refreshPage();
            } else {
              sfx('error');
              toast(res?.error || 'Falha ao mudar formação');
            }
          },
        });
        return;
      }

      if (el.dataset.role === 'starter' || el.dataset.role === 'bench') {
        const roleType = el.dataset.role;
        const slotIdx = Number(el.dataset.slot);
        const roleLabel = roleType === 'starter' ? (sq.starters[slotIdx]?.roleLabel || `Titular ${slotIdx + 1}`) : `Reserva ${slotIdx + 1}`;
        const slotObj = roleType === 'starter' ? sq.starters[slotIdx] : sq.bench[slotIdx];
        const slotBot = slotObj?.bot || null;
        const sw = UT_SQUADS.swapPick;

        // 1. Ainda não pegou nenhum jogador: entra no MODO TROCAR (ou abre o Clube se o slot estiver vazio)
        if (!sw) {
          if (!slotBot) {
            openSquadSlotPicker(sq, roleType, slotIdx, roleLabel);
            return;
          }
          UT_SQUADS.swapPick = { roleType, slotIndex: slotIdx, bot: slotBot, roleLabel };
          UT_SQUADS.benchOpen = (roleType === 'bench');
          sfx('cardPick');
          setHints(LAYOUTS.botsquad.hints());
          refreshPage();
          return;
        }

        // 2. Clicou na MESMA carta já selecionada -> cancela troca
        if (sw.roleType === roleType && sw.slotIndex === slotIdx) {
          UT_SQUADS.swapPick = null;
          UT_SQUADS.benchOpen = false;
          sfx('back');
          setHints(LAYOUTS.botsquad.hints());
          refreshPage();
          return;
        }

        // 3. Clicou em OUTRO slot (titular ou reserva, ocupado ou vazio) -> TROCA DIRETA estilo FC 26 UT!
        const res = await window.rlutAPI.squads.setSlot({
          squadId: sq.id,
          roleType,
          slotIndex: slotIdx,
          botCardId: sw.bot.id,
        });
        UT_SQUADS.swapPick = null;
        UT_SQUADS.benchOpen = false;
        if (res?.ok) {
          applySquadsState(res.squadsState);
          if (res.utCards) applyCardsState(res.utCards);
          UT_SQUADS.lastSwappedKeys = [`${sw.roleType}:${sw.slotIndex}`, `${roleType}:${slotIdx}`];
          sfx('snap');
          toast(slotBot ? `${sw.bot.name} ⇄ ${slotBot.name}` : `${sw.bot.name} movido para ${roleLabel}`);
          setHints(LAYOUTS.botsquad.hints());
          refreshPage();
        } else {
          sfx('error');
          toast(res?.error || 'Não foi possível trocar jogadores');
          setHints(LAYOUTS.botsquad.hints());
          refreshPage();
        }
      }
    },
    onButton(b, el) {
      const sq = getSelectedSquad();
      if (!sq) return;
      const roleType = el?.dataset?.role === 'bench' ? 'bench' : 'starter';
      const slotIdx = el?.dataset?.slot != null ? Number(el.dataset.slot) : 0;
      const slotObj = roleType === 'starter' ? sq.starters[slotIdx] : sq.bench[slotIdx];
      const bot = slotObj?.bot || null;
      const roleLabel = roleType === 'starter' ? (slotObj?.roleLabel || `Titular ${slotIdx + 1}`) : `Reserva ${slotIdx + 1}`;

      if (b === 'X') {
        openSquadPlayerActionsModal(sq, roleType, slotIdx, bot, roleLabel);
      } else if (b === 'Y') {
        const target = UT_SQUADS.swapPick || { roleType, slotIndex: slotIdx, roleLabel };
        UT_SQUADS.swapPick = null;
        openSquadSlotPicker(sq, target.roleType, target.slotIndex, target.roleLabel);
      }
    },
  };

  /* ----- 2. LAYOUTS.aimatch (Seleção simplificada estilo FIFA / FC 26: Confirmar Casa → Confirmar Fora → Escolher MD1/MD3/MD5/MD7 e abrir automaticamente) ----- */
  LAYOUTS.aimatch = {
    hints: () => {
      if (isAiMatchBusy()) return [['A', 'Ação'], ['Y', 'Ajustes & Console'], ['B', 'Voltar']];
      const stp = RLBOT_UI.pickStep || 'home';
      if (stp === 'home') return [['A', 'Confirmar Casa'], ['X', 'Escalar Bots'], ['Y', 'Ajustes'], ['B', 'Voltar']];
      if (stp === 'away') return [['A', 'Confirmar Adversário'], ['X', 'Sortear Time'], ['Y', 'Ajustes'], ['B', 'Voltar p/ Casa']];
      return [['A', 'Escolher Série e Iniciar'], ['Y', 'Ajustes'], ['B', 'Voltar p/ Adversário']];
    },
    render() {
      ensureAiDraftTeams();
      const d = RLBOT_UI.draft;
      const st = RLBOT_UI.matchState || {};
      const busy = isAiMatchBusy();
      const rep = RLBOT_UI.report;
      const infraOk = Boolean(rep?.infra?.serverAvailable && rep?.infra?.pythonAvailable);
      const step = busy ? 'busy' : (RLBOT_UI.pickStep || 'home');
      const homeConfirmed = step === 'away' || step === 'series' || busy;
      const awayConfirmed = step === 'series' || busy;

      const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a' };
      const activeSq = UT_SQUADS.squads.find(s => s.id === d.squadId) || getSelectedSquad();
      const awayTeam = getSelectedAwayTeam() || { id: 'furia', name: 'FURIA Esports', tag: 'FUR', region: 'SAM', img: 'assets/club-logos/furia.png' };
      const awayPreset = RLCS_TEAM_BOT_PRESETS[awayTeam.id] || { stars: 4.0 };
      const homeMetrics = computeTeamMetrics(d.blueBots, starsForOverall(activeSq?.overall || 65));
      const awayMetrics = computeTeamMetrics(d.orangeBots, awayPreset.stars);

      const arenas = st.arenas?.length ? st.arenas : [{ id: 'Stadium_P', name: 'DFH Stadium' }];
      const lengths = st.matchLengths?.length ? st.matchLengths : [{ id: 'FiveMinutes', name: '5 Minutos' }];
      const seriesChoices = [
        { id: 'Unlimited', short: 'MD1', name: 'Partida Única', sub: '1 jogo · Abre imediatamente' },
        { id: 'ThreeGames', short: 'MD3', name: 'Melhor de 3', sub: 'Primeiro a 2 vitórias' },
        { id: 'FiveGames', short: 'MD5', name: 'Melhor de 5', sub: 'Primeiro a 3 vitórias' },
        { id: 'SevenGames', short: 'MD7', name: 'Melhor de 7', sub: 'Primeiro a 4 vitórias' },
      ];
      const curSeries = seriesChoices.find(s => s.id === d.seriesLength) || seriesChoices[1];
      const arenaName = (arenas.find(a => a.id === d.map) || arenas[0]).name;
      const lenName = (lengths.find(x => x.id === d.matchLength) || lengths[0]).name;

      const blueLineupStr = [
        ...(d.includeHuman ? ['Você'] : []),
        ...d.blueBots.map(botShortLineupName),
      ].join(' · ');
      const orangeLineupStr = d.orangeBots.map(botShortLineupName).join(' · ');

      const regions = [
        { id: 'ALL', label: 'Todos' },
        { id: 'SAM', label: 'SAM' },
        { id: 'NA', label: 'NA' },
        { id: 'EU', label: 'EU' },
        { id: 'MENA', label: 'MENA' },
        { id: 'OCE', label: 'OCE' },
        { id: 'APAC', label: 'APAC' },
        { id: 'SSA', label: 'SSA' },
      ];
      const filteredAwayTeams = getFilteredRlcsTeams(d.awayRegion);

      const stepBanner = busy
        ? (st.phaseMessage || 'Partida em andamento…')
        : step === 'home'
          ? 'PASSO 1/3 · Confirme seu time (Casa)'
          : step === 'away'
            ? 'PASSO 2/3 · Use ◄ ► para escolher o adversário e confirme'
            : 'PASSO 3/3 · Escolha MD1, MD3, MD5 ou MD7 para abrir o jogo';

      return `<div class="sb-wrap sb-clean sb-fifa-flow">
        <!-- Cabeçalho limpo e minimalista -->
        <div class="sb-header stg">
          <div class="sb-head-left">
            <div class="sb-mark">RL</div>
            <h2>${esc(d.modeName || 'Batalhas de Elenco')}</h2>
          </div>
          <div class="sb-head-status ${busy ? 'is-busy' : ''} ${st.status === 'active' ? 'is-active' : ''} ${st.status === 'error' ? 'is-err' : ''}" data-sb-live>
            <span class="aim-st-dot st-${esc(st.status || 'idle')}" data-live-status>${esc(st.status === 'active' ? 'PARTIDA ATIVA' : busy ? (st.phaseMessage || 'INICIANDO…') : stepBanner)}</span>
            ${busy || st.status === 'active'
              ? `<span class="sb-mini-score"><b data-sb-blue>${st.blueScore ?? 0}</b> × <b data-sb-orange>${st.orangeScore ?? 0}</b></span>`
              : `<span class="sb-mini-meta">${d.format}v${d.format} · ${esc(arenaName)} · ${esc(lenName)}</span>`}
          </div>
        </div>

        <!-- Palco principal estilo FIFA: CASA vs FORA (sem botão Iniciar sobrando) -->
        <div class="sb-stage sb-stage-clean">
          <div class="sb-wm left">CASA</div>
          <div class="sb-wm right">FORA</div>

          <!-- LADO ESQUERDO: CASA (SEU CLUBE) -->
          <div class="sb-col sb-home stg">
            <div class="sb-col-top">
              <span class="sb-side-kicker">${d.includeHuman ? 'VOCÊ + BOTS' : 'SOMENTE BOTS'}</span>
              <span class="sb-top-link nav ${busy ? 'disabled' : ''}" data-id="pick-squad">${esc(activeSq ? `${activeSq.name} (${activeSq.formation})` : 'Elenco Principal')} ▾</span>
            </div>

            <div class="sb-team-card home nav ${homeConfirmed ? 'is-confirmed' : ''} ${step === 'home' ? 'is-active-step' : ''} ${busy ? 'disabled' : ''}" data-id="home-card" ${step === 'home' ? 'data-default' : ''}>
              ${homeConfirmed ? '<div class="sb-confirmed-badge">✓ CASA CONFIRMADO</div>' : '<div class="sb-step-hint">APERTE ✕ PARA CONFIRMAR</div>'}
              <div class="sb-team-name">${esc(club.name)}</div>
              <div class="sb-team-logo">${clubCrestSVG(club)}</div>
              ${renderStarsSVG(homeMetrics.stars)}
              <div class="sb-ratings">
                <div><small>ATA</small><b>${homeMetrics.atk}</b></div>
                <div><small>CTL</small><b>${homeMetrics.ctl}</b></div>
                <div><small>DEF</small><b>${homeMetrics.def}</b></div>
              </div>
              <div class="sb-card-roster" title="${esc(blueLineupStr)}">${esc(blueLineupStr || 'Clique para escalar bots')}</div>
            </div>
          </div>

          <!-- COLUNA CENTRAL: LIMPA ESTILO FIFA (VS + Passos) -->
          <div class="sb-center sb-center-clean stg">
            <div class="sb-vs-badge">VS</div>
            <div class="sb-vs-meta">
              <b>${d.format}v${d.format} · ${d.ultimateMode ? 'Ultimate' : 'RLCS'}</b>
              <span>${esc(arenaName)}</span>
            </div>

            <div class="sb-step-pills">
              <span class="${homeConfirmed ? 'done' : step === 'home' ? 'cur' : ''}">1. Casa</span>
              <span class="${awayConfirmed ? 'done' : step === 'away' ? 'cur' : ''}">2. Fora</span>
              <span class="${step === 'series' ? 'cur' : ''}">3. Série</span>
            </div>

            <div class="sb-tactic-pill nav ${busy ? 'disabled' : ''}" data-id="pick-tactic" title="${esc(getActiveBotTactic().desc)}">
              <small>POSTURA DOS BOTS</small>
              <b style="color:${esc(getActiveBotTactic().color)}">${esc(getActiveBotTactic().short)} ▾</b>
              ${renderTacticMiniBarHTML(getActiveBotTactic().id)}
            </div>

            ${busy ? `<div class="sb-start-wrap">
              ${st.status === 'waiting_confirm' ? `<div class="btn nav primary sb-start-btn" data-id="next-game" data-default>INICIAR JOGO ${st.seriesGameNum || 2}</div>` : ''}
              <div class="btn nav danger sb-start-btn" data-id="stop-match" ${st.status !== 'waiting_confirm' ? 'data-default' : ''}>PARAR BOTS</div>
              <div class="btn nav sb-stop-all" data-id="stop-all">Fechar Jogo + Bots</div>
            </div>` : ''}
          </div>

          <!-- LADO DIREITO: FORA (TIME ADVERSÁRIO RLCS) -->
          <div class="sb-col sb-away stg">
            <div class="sb-col-top">
              <div class="sb-reg-tabs">
                ${regions.map(r => `<span class="sb-reg-tab nav ${d.awayRegion === r.id ? 'on' : ''} ${busy ? 'disabled' : ''}" data-id="reg:${r.id}" data-reg="${r.id}">${esc(r.label)}</span>`).join('')}
              </div>
              <span class="sb-top-link nav ${busy ? 'disabled' : ''}" data-id="pick-away-list">Clubes (${filteredAwayTeams.length}) ▾</span>
            </div>

            <div class="sb-team-card away nav ${awayConfirmed ? 'is-confirmed' : ''} ${step === 'away' ? 'is-active-step' : ''} ${busy ? 'disabled' : ''}" data-id="away-card" ${step === 'away' ? 'data-default' : ''}>
              ${awayConfirmed ? '<div class="sb-confirmed-badge">✓ ADVERSÁRIO CONFIRMADO</div>' : '<div class="sb-step-hint">◄ ► TROCAR · ✕ CONFIRMAR</div>'}
              <div class="sb-team-name">${esc(awayTeam.name)}</div>
              <div class="sb-carousel">
                <span class="sb-arr" data-step="-1">◄</span>
                <div class="sb-team-logo rlcs">
                  ${renderAwayTeamLogoHTML(awayTeam)}
                </div>
                <span class="sb-arr" data-step="1">►</span>
              </div>
              ${renderStarsSVG(awayMetrics.stars)}
              <div class="sb-ratings">
                <div><small>ATA</small><b>${awayMetrics.atk}</b></div>
                <div><small>CTL</small><b>${awayMetrics.ctl}</b></div>
                <div><small>DEF</small><b>${awayMetrics.def}</b></div>
              </div>
              <div class="sb-card-roster" title="${esc(orangeLineupStr)}">${esc(orangeLineupStr)}</div>
            </div>
          </div>
        </div>

        <!-- 4 cards de Série embaixo: selecionar MD1 / MD3 / MD5 / MD7 já abre o jogo automaticamente! -->
        <div class="sb-series-bar stg ${step === 'series' ? 'is-active-series' : 'is-waiting-teams'}">
          ${seriesChoices.map(s => {
            const on = curSeries.id === s.id;
            const isDef = step === 'series' && on;
            return `<div class="sb-series-btn nav ${on ? 'is-on' : ''} ${(!infraOk || busy) ? 'disabled' : ''}" data-id="series:${esc(s.id)}" data-series="${esc(s.id)}" ${isDef ? 'data-default' : ''}>
              <div class="sb-ser-top">
                <span class="sb-ser-tag">${esc(s.short)}</span>
                <i class="${step === 'series' ? 'sb-ser-active' : 'sb-ser-go'}">${step === 'series' ? 'INICIAR ›' : 'CONFIRME TIMES'}</i>
              </div>
              <b>${esc(s.name)}</b>
              <small>${esc(s.sub)}</small>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    },
    async mount(page) {
      $$('.sb-arr', page).forEach(arr => {
        arr.addEventListener('click', e => {
          e.stopPropagation();
          if (isAiMatchBusy()) return;
          const step = Number(arr.dataset.step || 1);
          const list = getFilteredRlcsTeams(RLBOT_UI.draft.awayRegion);
          if (!list.length) return;
          const curIdx = list.findIndex(t => t.id === RLBOT_UI.draft.awayTeamId);
          const next = list[(curIdx + step + list.length) % list.length];
          applyAwayTeamPreset(next.id);
          if (RLBOT_UI.pickStep === 'series') RLBOT_UI.pickStep = 'away';
          sfx('move');
          refreshPage();
        });
      });

      const needReload = !UT_SQUADS.ready || !RLBOT_UI.report;
      if (!UT_SQUADS.ready) await refreshSquadsState();
      if (!RLBOT_UI.report) await refreshRlbotState(false);
      ensureAiDraftTeams();
      if (needReload) refreshPage();
      else updateAiMatchLiveDock();
    },
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right') || isAiMatchBusy()) return false;
      const step = dir === 'left' ? -1 : 1;
      if (el.dataset.id === 'home-card' && UT_SQUADS.squads.length > 1) {
        const curIdx = UT_SQUADS.squads.findIndex(s => s.id === RLBOT_UI.draft.squadId);
        const nextSq = UT_SQUADS.squads[(curIdx + step + UT_SQUADS.squads.length) % UT_SQUADS.squads.length];
        if (nextSq) {
          RLBOT_UI.draft.squadId = nextSq.id;
          ensureAiDraftTeams(nextSq.id);
          sfx('move');
          refreshPage();
          return true;
        }
      }
      if (el.dataset.id === 'away-card') {
        const list = getFilteredRlcsTeams(RLBOT_UI.draft.awayRegion);
        if (!list.length) return false;
        const curIdx = list.findIndex(t => t.id === RLBOT_UI.draft.awayTeamId);
        const next = list[(curIdx + step + list.length) % list.length];
        applyAwayTeamPreset(next.id);
        sfx('move');
        refreshPage();
        return true;
      }
      return false;
    },
    onBack() {
      if (isAiMatchBusy()) return false;
      if (RLBOT_UI.pickStep === 'series') {
        RLBOT_UI.pickStep = 'away';
        delete UI.focusMem[UI.v.key];
        sfx('back');
        refreshPage();
        setHints(this.hints());
        return true;
      }
      if (RLBOT_UI.pickStep === 'away') {
        RLBOT_UI.pickStep = 'home';
        delete UI.focusMem[UI.v.key];
        sfx('back');
        refreshPage();
        setHints(this.hints());
        return true;
      }
      return false;
    },
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      const d = RLBOT_UI.draft;

      if (id === 'go-settings') { selectTab('ajustes'); return; }
      if (id === 'next-game') {
        sfx('select');
        const res = await window.rlutAPI.rlbot.nextGame();
        if (res?.state) RLBOT_UI.matchState = res.state;
        toast(res?.ok ? 'Carregando próximo jogo da série no Rocket League…' : (res?.error || 'Não foi possível avançar a série'));
        refreshPage();
        return;
      }
      if (id === 'stop-match') {
        sfx('back');
        const res = await window.rlutAPI.rlbot.stopMatch({ closeGame: false });
        if (res?.state) RLBOT_UI.matchState = res.state;
        toast('Encerrando bots e RLBotServer…');
        refreshPage();
        return;
      }
      if (id === 'stop-all') {
        sfx('back');
        const res = await window.rlutAPI.rlbot.stopMatch({ closeGame: true });
        if (res?.state) RLBOT_UI.matchState = res.state;
        toast('Encerrando bots, RLBotServer e Rocket League…');
        refreshPage();
        return;
      }

      if (isAiMatchBusy()) {
        toast('Encerre a partida atual antes de alterar times ou ajustes');
        return;
      }

      // Passo 1 -> Confirmar Casa e avançar automaticamente para Fora
      if (id === 'home-card') {
        RLBOT_UI.pickStep = 'away';
        delete UI.focusMem[UI.v.key];
        sfx('snap');
        refreshPage();
        setHints(this.hints());
        const awayEl = $('[data-id="away-card"]', UI.page);
        if (awayEl) setFocus(awayEl, true);
        return;
      }

      // Passo 2 -> Confirmar Fora (Adversário) e avançar automaticamente para seleção MD1/MD3/MD5/MD7
      if (id === 'away-card') {
        RLBOT_UI.pickStep = 'series';
        delete UI.focusMem[UI.v.key];
        sfx('snap');
        refreshPage();
        setHints(this.hints());
        const serEl = $(`[data-id="series:${CSS.escape(d.seriesLength || 'ThreeGames')}"]`, UI.page) || $('[data-series]', UI.page);
        if (serEl) setFocus(serEl, true);
        return;
      }

      // Passo 3 -> Escolher MD1 / MD3 / MD5 / MD7 e ABRIR O JOGO AUTOMATICAMENTE!
      if (id && id.startsWith('series:')) {
        const chosen = el.dataset.series || 'Unlimited';
        d.seriesLength = chosen;
        RLBOT_UI.pickStep = 'series';
        await triggerStartAiMatch(false);
        return;
      }

      if (id === 'pick-tactic') {
        openBotTacticPickerModal();
        return;
      }
      if (id === 'pick-squad') {
        if (!UT_SQUADS.squads.length) { toast('Nenhum elenco salvo encontrado'); return; }
        pickList({
          title: 'Selecionar Elenco Casa',
          current: d.squadId,
          options: UT_SQUADS.squads.map(s => ({
            value: s.id,
            label: `${s.name}${s.isPrimary ? ' ★' : ''}`,
            meta: `${s.formation} · GER ${s.overall}`,
          })),
          onPick(val) {
            d.squadId = val;
            ensureAiDraftTeams(val);
            sfx('snap');
            refreshPage();
          },
        });
      } else if (id && id.startsWith('reg:')) {
        d.awayRegion = el.dataset.reg || 'ALL';
        const list = getFilteredRlcsTeams(d.awayRegion);
        if (list.length && !list.some(t => t.id === d.awayTeamId)) {
          applyAwayTeamPreset(list[0].id);
        }
        RLBOT_UI.pickStep = 'away';
        sfx('tab');
        refreshPage();
      } else if (id === 'pick-away-list') {
        const list = getFilteredRlcsTeams(d.awayRegion);
        pickList({
          title: 'Escolher Time Adversário RLCS',
          sub: `${list.length} time(s) disponível(is) · Máximo 5 estrelas`,
          current: d.awayTeamId,
          options: list.map(t => {
            const roster = getRlcsTeamRoster(t.id);
            const avgOvr = roster.length ? Math.round(roster.reduce((a, b) => a + b.overall, 0) / roster.length) : 75;
            const st = starsForOverall(avgOvr);
            const names = roster.map(p => p.name).join(', ');
            return { value: t.id, label: t.name, meta: `${t.region} · OVR ${avgOvr} · ${st.toFixed(1)}★${names ? ` · ${names}` : ''}` };
          }),
          onPick(val) {
            applyAwayTeamPreset(val);
            RLBOT_UI.pickStep = 'away';
            sfx('snap');
            refreshPage();
          },
        });
      }
    },
    onButton(b) {
      if (b === 'Y') { selectTab('ajustes'); return; }
      if (isAiMatchBusy()) return;
      if (b === 'X') {
        if ((RLBOT_UI.pickStep || 'home') === 'home') {
          openTeamBotsEditorModal('blue');
          return;
        }
        const list = getFilteredRlcsTeams(RLBOT_UI.draft.awayRegion);
        if (list.length) {
          const other = list.filter(t => t.id !== RLBOT_UI.draft.awayTeamId);
          const pick = (other.length ? other : list)[Math.floor(Math.random() * (other.length ? other.length : list.length))];
          applyAwayTeamPreset(pick.id);
          sfx('snap');
          toast(`Adversário sorteado: ${pick.name} (${pick.region})`);
          refreshPage();
        }
      }
    },
  };

  /* ----- 2B. LAYOUTS.aimatchsettings (Batalhas de Elenco · Aba 2: Ajustes, Bots & Console Ao Vivo) ----- */
  LAYOUTS.aimatchsettings = {
    hints: () => [['A', 'Alterar / Ação'], ['X', 'Sortear Adversário'], ['B', 'Voltar']],
    render() {
      ensureAiDraftTeams();
      const d = RLBOT_UI.draft;
      const st = RLBOT_UI.matchState || {};
      const busy = isAiMatchBusy();
      const rep = RLBOT_UI.report;
      const infraOk = Boolean(rep?.infra?.serverAvailable && rep?.infra?.pythonAvailable);

      const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU' };
      const activeSq = UT_SQUADS.squads.find(s => s.id === d.squadId) || getSelectedSquad();
      const awayTeam = getSelectedAwayTeam() || { id: 'furia', name: 'FURIA Esports', tag: 'FUR', region: 'SAM' };
      const arenas = st.arenas?.length ? st.arenas : [{ id: 'Stadium_P', name: 'DFH Stadium' }];
      const lengths = st.matchLengths?.length ? st.matchLengths : [{ id: 'FiveMinutes', name: '5 Minutos' }];
      const boosts = st.boostModes?.length ? st.boostModes : [{ id: 'NormalBoost', name: 'Normal' }];
      const arenaName = (arenas.find(a => a.id === d.map) || arenas[0]).name;
      const lenName = (lengths.find(x => x.id === d.matchLength) || lengths[0]).name;
      const boostName = (boosts.find(x => x.id === d.boost) || boosts[0]).name;

      const blueLineupStr = [...(d.includeHuman ? ['Você'] : []), ...d.blueBots.map(botShortLineupName)].join(' · ');
      const orangeLineupStr = d.orangeBots.map(botShortLineupName).join(' · ');

      return `<div class="sb-cfg-wrap">
        <!-- Coluna Esquerda: Todas as opções da partida organizadas -->
        <div class="sb-cfg-col stg">
          <div class="sb-cfg-head">
            <h3>Ajustes da Partida & Bots</h3>
            <span>Use ◄ / ► ou Enter para alterar</span>
          </div>
          <div class="sb-cfg-list">
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-human" data-default>
              <span>Participação</span>
              <em><i class="arr">‹</i><b>${d.includeHuman ? 'Você + Bots' : 'Somente Bots'}</b><i class="arr">›</i></em>
            </div>
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-format">
              <span>Formato da Partida</span>
              <em><i class="arr">‹</i><b>${d.format}v${d.format}</b><i class="arr">›</i></em>
            </div>
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-ultimate">
              <span>Estilo dos Bots (Máx. 100%)</span>
              <em><i class="arr">‹</i><b>${d.ultimateMode ? 'Ultimate (Ripple 1.1)' : 'PlayStyles RLCS'}</b><i class="arr">›</i></em>
            </div>
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-arena">
              <span>Arena · Duração · Turbo</span>
              <em><b>${esc(arenaName)} · ${esc(lenName)} · ${esc(boostName)}</b></em>
            </div>
            ${rep?.infra?.bakkesModAvailable ? `<div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-bakkes">
              <span>BakkesMod</span>
              <em><i class="arr">‹</i><b>${d.useBakkesMod ? 'Ativado' : 'Desativado'}</b><i class="arr">›</i></em>
            </div>` : ''}
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-squad">
              <span>Elenco Casa (${esc(activeSq ? activeSq.formation : '1-1-1')})</span>
              <em><b>${esc(activeSq ? activeSq.name : 'Elenco Principal')} ›</b></em>
            </div>
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-blue">
              <span>Escalar Bots da Casa</span>
              <em><b>${esc(blueLineupStr || 'Configurar')} ›</b></em>
            </div>
            <div class="set-row nav ${busy ? 'disabled' : ''}" data-id="cfg-orange">
              <span>Escalar Bots do Adversário (${esc(awayTeam.name)})</span>
              <em><b>${esc(orangeLineupStr || 'Configurar')} ›</b></em>
            </div>
          </div>
        </div>

        <!-- Coluna Direita: Status, Controle de Sessão & Console RLBot v5 -->
        <div class="sb-cfg-col stg">
          <div class="sb-cfg-head">
            <h3>Sessão RLBot v5 & Console Ao Vivo</h3>
            <div class="aim-badges">
              <span class="aim-badge ok">OFFLINE (-rlbot)</span>
              <span class="aim-badge ${infraOk ? 'safe' : 'bad'}">${infraOk ? `RLBot v5 · ${rep?.readyCount || 0}/${rep?.totalCount || 10} bots` : 'RLBot v5 ausente'}</span>
            </div>
          </div>

          <div class="sb-cfg-live ${busy ? 'is-busy' : ''} ${st.status === 'active' ? 'is-active' : ''} ${st.status === 'error' ? 'is-err' : ''}" data-sb-live>
            <div class="sb-cfg-live-top">
              <div>
                <span class="aim-st-dot st-${esc(st.status || 'idle')}" data-live-status>${esc(st.status === 'active' ? 'PARTIDA ATIVA' : busy ? 'SINCRONIZANDO' : 'PRONTO · OFFLINE SEM EAC')}</span>
                <div class="sb-live-phase" data-live-phase style="margin-top:8px">${esc(st.phaseMessage || (st.lastError ? `Erro: ${st.lastError}` : 'Rocket League abre em modo offline sem EasyAntiCheat com bots em dificuldade máxima (100%).'))}</div>
              </div>
              <div class="sb-live-score">
                <span class="c-blue">${esc(club.shortTag || 'CASA')}</span>
                <b data-sb-blue>${st.blueScore ?? 0}</b>
                <em>×</em>
                <b data-sb-orange>${st.orangeScore ?? 0}</b>
                <span class="c-orange">${esc(awayTeam.tag || 'FORA')}</span>
              </div>
            </div>

            <div class="sb-cfg-actions">
              ${!busy
                ? `<div class="btn nav primary" data-id="start-match">Iniciar Partida Agora</div>
                   <div class="btn nav" data-id="rand-team">Sortear Adversário</div>`
                : `<div class="btn nav danger" data-id="stop-match">Parar Bots</div>
                   <div class="btn nav" data-id="stop-all">Fechar Jogo + Bots</div>`}
              <div class="btn nav" data-id="go-teams">‹ Voltar para Times</div>
            </div>

            <div class="sb-cfg-console" data-live-logs>
              ${(st.logs || []).slice(-12).reverse().map(l => `<div class="aim-log-line">${esc(l.text)}</div>`).join('')
                || '<div class="aim-log-empty">Console RLBot v5 aguardando início da partida.</div>'}
            </div>
          </div>
        </div>
      </div>`;
    },
    async mount() {
      const needReload = !UT_SQUADS.ready || !RLBOT_UI.report;
      if (!UT_SQUADS.ready) await refreshSquadsState();
      if (!RLBOT_UI.report) await refreshRlbotState(false);
      ensureAiDraftTeams();
      if (needReload) refreshPage();
      else updateAiMatchLiveDock();
    },
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right') || isAiMatchBusy()) return false;
      const step = dir === 'left' ? -1 : 1;
      const d = RLBOT_UI.draft;
      if (el.dataset.id === 'cfg-human') { d.includeHuman = !d.includeHuman; ensureAiDraftTeams(); sfx('tick'); refreshPage(); return true; }
      if (el.dataset.id === 'cfg-format') { d.format = ((d.format - 1 + step + 4) % 4) + 1; ensureAiDraftTeams(); sfx('tick'); refreshPage(); return true; }
      if (el.dataset.id === 'cfg-ultimate') { d.ultimateMode = !d.ultimateMode; sfx('tick'); refreshPage(); return true; }
      if (el.dataset.id === 'cfg-bakkes') { d.useBakkesMod = !d.useBakkesMod; sfx('tick'); refreshPage(); return true; }
      return false;
    },
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      const d = RLBOT_UI.draft;
      if (id === 'go-teams') { selectTab('config'); return; }
      if (id === 'start-match') { await triggerStartAiMatch(false); return; }
      if (id === 'stop-match') {
        sfx('back');
        const res = await window.rlutAPI.rlbot.stopMatch({ closeGame: false });
        if (res?.state) RLBOT_UI.matchState = res.state;
        toast('Encerrando bots e RLBotServer…');
        refreshPage();
        return;
      }
      if (id === 'stop-all') {
        sfx('back');
        const res = await window.rlutAPI.rlbot.stopMatch({ closeGame: true });
        if (res?.state) RLBOT_UI.matchState = res.state;
        toast('Encerrando bots, RLBotServer e Rocket League…');
        refreshPage();
        return;
      }
      if (isAiMatchBusy()) { toast('Encerre a partida atual antes de alterar ajustes'); return; }
      if (id === 'cfg-human') { d.includeHuman = !d.includeHuman; ensureAiDraftTeams(); sfx('tick'); refreshPage(); }
      else if (id === 'cfg-format') { d.format = d.format >= 4 ? 1 : d.format + 1; ensureAiDraftTeams(); sfx('tick'); refreshPage(); }
      else if (id === 'cfg-ultimate') {
        d.ultimateMode = !d.ultimateMode; sfx('tick');
        toast(d.ultimateMode ? 'Modo Ultimate ATIVADO: todos os bots viram Ripple 1.1' : 'PlayStyles reais dos jogadores RLCS ativados');
        refreshPage();
      } else if (id === 'cfg-bakkes') { d.useBakkesMod = !d.useBakkesMod; sfx('tick'); refreshPage(); }
      else if (id === 'cfg-arena') { openMatchSettingsModal(); }
      else if (id === 'cfg-squad') {
        if (!UT_SQUADS.squads.length) { toast('Nenhum elenco salvo encontrado'); return; }
        pickList({
          title: 'Selecionar Elenco Casa',
          current: d.squadId,
          options: UT_SQUADS.squads.map(s => ({ value: s.id, label: `${s.name}${s.isPrimary ? ' ★' : ''}`, meta: `${s.formation} · GER ${s.overall}` })),
          onPick(val) { d.squadId = val; ensureAiDraftTeams(val); sfx('snap'); refreshPage(); },
        });
      }
      else if (id === 'cfg-blue') { openTeamBotsEditorModal('blue'); }
      else if (id === 'cfg-orange') { openTeamBotsEditorModal('orange'); }
      else if (id === 'rand-team') {
        const list = getFilteredRlcsTeams(d.awayRegion);
        if (list.length) {
          const other = list.filter(t => t.id !== d.awayTeamId);
          const pick = (other.length ? other : list)[Math.floor(Math.random() * (other.length ? other.length : list.length))];
          applyAwayTeamPreset(pick.id);
          sfx('snap');
          toast(`Adversário sorteado: ${pick.name} (${pick.region})`);
          refreshPage();
        }
      }
    },
    onButton(b) {
      if (b === 'X' && !isAiMatchBusy()) {
        const list = getFilteredRlcsTeams(RLBOT_UI.draft.awayRegion);
        if (list.length) {
          const other = list.filter(t => t.id !== RLBOT_UI.draft.awayTeamId);
          const pick = (other.length ? other : list)[Math.floor(Math.random() * (other.length ? other.length : list.length))];
          applyAwayTeamPreset(pick.id);
          sfx('snap');
          toast(`Adversário sorteado: ${pick.name} (${pick.region})`);
          refreshPage();
        }
      }
    },
  };

  /* ----- 3. LAYOUTS.botmanager (Opções › Bots RLBot — Etapa 4.2 / 4.3 / 4.5) ----- */
  LAYOUTS.botmanager = {
    hints: () => [['A', 'Testar Bot / Ação'], ['X', 'Reescanear'], ['B', 'Voltar']],
    render() {
      const rep = RLBOT_UI.report;
      const infra = rep?.infra || {};
      const bots = rep?.bots || [];
      return `<div class="bm-wrap">
        <div class="bm-top stg">
          <div>
            <h2>Bots RLBot v5 · Diagnóstico Individual</h2>
            <p>Auditoria isolada dos 10 bots oficiais + infraestrutura offline sem anti-cheat${infra.bakkesModAvailable ? ' + BakkesMod detectado' : ''}.</p>
          </div>
          <div class="bm-actions">
            <div class="btn nav primary" data-id="rescan" data-default>Reescanear Ambiente</div>
            <div class="btn nav ${RLBOT_UI.verifyingAll ? 'disabled' : ''}" data-id="verify-all">${RLBOT_UI.verifyingAll ? 'Testando todos…' : 'Testar Todos (Real)'}</div>
            <div class="btn nav" data-id="go-aimatch">Abrir Batalhas de Elenco</div>
          </div>
        </div>

        <div class="bm-infra stg">
          <div class="bm-inf-item ${infra.serverAvailable ? 'ok' : 'bad'}">
            <small>RLBotServer.exe (v5 · Offline sem EAC)</small>
            <b>${infra.serverAvailable ? 'Detectado' : 'Ausente'}</b>
            <span>${esc(infra.serverPath || 'Não encontrado')}</span>
          </div>
          <div class="bm-inf-item ${infra.pythonAvailable ? 'ok' : 'bad'}">
            <small>Python SDK rlbot v5</small>
            <b>${infra.pythonAvailable ? 'Detectado' : 'Ausente'}</b>
            <span>${esc(infra.pythonPath || 'Não encontrado')}</span>
          </div>
          <div class="bm-inf-item ${(infra.botPackAvailable || infra.primaryBotPackDir) ? 'ok' : 'bad'}">
            <small>Pacote de Bots (RLBotPack)${infra.bakkesModAvailable ? ' · BakkesMod OK' : ''}</small>
            <b>${rep ? `${rep.readyCount}/${rep.totalCount} compatíveis` : '—'}</b>
            <span>${esc(infra.primaryBotPackDir || 'Nenhum diretório RLBotPack encontrado')}</span>
          </div>
        </div>

        <div class="bm-list stg">
          ${bots.map(b => {
            const ver = b.verification;
            const testing = RLBOT_UI.verifyingBotId === b.botCardId;
            const stCls = ver ? (ver.ok ? 'ok' : 'bad') : b.compatible ? 'ready' : 'bad';
            const stText = testing
              ? 'Testando…'
              : ver
                ? (ver.ok ? `Verificado ✓ (${ver.elapsedMs || 0}ms)` : `Falha: ${ver.error || 'erro'}`)
                : b.statusLabel;
            return `<div class="bm-row nav" data-id="verify:${esc(b.botCardId)}" data-bot="${esc(b.botCardId)}">
              <div class="bm-r-left">
                <b>${esc(b.displayName)}</b>
                <small>${esc(b.tech || 'RLBot v5')} · Agent: <code>${esc(b.agentId || '—')}</code>${b.hivemind ? ' · Hivemind' : ''}</small>
                ${b.notes ? `<div class="bm-note">${esc(b.notes)}</div>` : ''}
                ${b.issues?.length ? `<div class="bm-issue">${esc(b.issues.join(' · '))}</div>` : ''}
              </div>
              <div class="bm-r-right">
                <span class="bm-pill ${stCls}">${esc(stText)}</span>
                <span class="bm-act">${testing ? 'Aguarde' : 'Testar Bot'}</span>
              </div>
            </div>`;
          }).join('')}
        </div>
      </div>`;
    },
    async mount() {
      await refreshRlbotState(true);
      refreshPage();
    },
    async onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      if (id === 'rescan') {
        await refreshRlbotState(true);
        await refreshBotCardsState();
        sfx('snap');
        toast(`Reescaneado: ${RLBOT_UI.report?.readyCount || 0}/${RLBOT_UI.report?.totalCount || 10} bots compatíveis`);
        refreshPage();
        return;
      }
      if (id === 'go-aimatch') {
        await openAiMatchSetup({ modeId: 'batalhas', modeName: 'Batalhas de Elenco' });
        return;
      }
      if (id === 'verify-all') {
        if (RLBOT_UI.verifyingAll) return;
        RLBOT_UI.verifyingAll = true;
        refreshPage();
        let okCount = 0;
        const bots = RLBOT_UI.report?.bots || [];
        for (const b of bots) {
          RLBOT_UI.verifyingBotId = b.botCardId;
          refreshPage();
          const res = await window.rlutAPI.rlbot.verifyBot(b.botCardId, 'default');
          if (res?.report) RLBOT_UI.report = res.report;
          if (res?.ok) okCount++;
        }
        RLBOT_UI.verifyingBotId = null;
        RLBOT_UI.verifyingAll = false;
        await refreshBotCardsState();
        toast(`Verificação real concluída: ${okCount}/${bots.length} bots inicializados com sucesso`);
        refreshPage();
        return;
      }
      if (id && id.startsWith('verify:')) {
        const botId = el.dataset.bot;
        if (RLBOT_UI.verifyingBotId) return;
        RLBOT_UI.verifyingBotId = botId;
        refreshPage();
        const res = await window.rlutAPI.rlbot.verifyBot(botId, 'default');
        RLBOT_UI.verifyingBotId = null;
        if (res?.report) RLBOT_UI.report = res.report;
        await refreshBotCardsState();
        if (res?.ok) {
          sfx('snap');
          toast(`Bot ${res.result?.botName || botId} verificado com sucesso (${res.result?.elapsedMs || 0}ms)`);
        } else {
          sfx('error');
          toast(`Falha ao testar bot: ${res?.result?.error || res?.error || 'erro desconhecido'}`);
        }
        refreshPage();
      }
    },
    onButton(b) {
      if (b === 'X') {
        refreshRlbotState(true).then(() => { toast('Bots reescaneados'); refreshPage(); });
      }
    },
  };
}

let _lastAiBusy = false;
function initRlbotBridge() {
  if (!window.rlutAPI?.rlbot) return;
  window.rlutAPI.rlbot.onTacticChanged?.(payload => {
    if (payload?.tacticId && typeof setActiveBotTactic === 'function') {
      setActiveBotTactic(payload.tacticId);
      if (UI.sec === 'aimatch' || UI.sec === 'elenco') refreshPage();
    }
  });
  window.rlutAPI.rlbot.onMatchStatus(({ eventType, state, completedNormally }) => {
    const prevBusy = _lastAiBusy;
    if (state) RLBOT_UI.matchState = state;
    const nowBusy = isAiMatchBusy();
    _lastAiBusy = nowBusy;
    if (typeof renderStatus === 'function') renderStatus();

    if (nowBusy) {
      if (typeof pauseGamepadPolling === 'function') pauseGamepadPolling();
    } else if (!isGameBusy() && !(typeof isFcLoadingOpen === 'function' && isFcLoadingOpen())) {
      if (typeof resumeGamepadPolling === 'function') resumeGamepadPolling();
    }
    if (eventType === 'active') {
      if (typeof hideFcLoading === 'function') setTimeout(() => hideFcLoading(false, 'launching'), 650);
      toast(`Partida OFFLINE ativa em ${state.arenaName || 'arena'} (sem anti-cheat)!`);
    } else if (eventType === 'ended') {
      if (completedNormally && typeof handleRlModeMatchEnded === 'function') {
        handleRlModeMatchEnded(state);
      }
      if (!completedNormally) {
        if (typeof RL_MODE_CTX !== 'undefined') RL_MODE_CTX.active = null;
        if (typeof hideFcLoading === 'function') hideFcLoading(true);
        toast(`Partida RLBot encerrada · Placar ${state.blueScore} × ${state.orangeScore}`);
      }
    } else if (eventType === 'error' && state.lastError) {
      if (typeof hideFcLoading === 'function') hideFcLoading(true);
      sfx('error');
      toast(`Erro RLBot: ${state.lastError}`);
    }

    if (UI.v && UI.v.layout === 'aimatch') {
      // Evita flicker / perda de foco: só reconstrói o DOM ao trocar estado busy <-> idle;
      // para logs, placar e fases intermediárias, atualiza in-place!
      if (prevBusy !== nowBusy || eventType === 'ended' || eventType === 'error' || state?.status === 'waiting_confirm') {
        refreshPage();
      } else {
        updateAiMatchLiveDock();
      }
    }
  });

  refreshRlbotState(false).catch(() => {});
}
