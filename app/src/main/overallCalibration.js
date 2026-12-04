'use strict';

// ============================================================================
// REALISTIC RLCS / SSL / GC3 / GC2 OVERALL CALIBRATION (55 – 95)
// - Minimum overall across the entire 3,763-player catalog is strictly 55.
// - Top world RLCS superstars, Major/World Champions, and regional kings are
//   calibrated accurately (never under-rated below bubble/collegiate players).
// - Collegiate/minor world players are scaled realistically (58–75) so RLCS
//   stars (78–95) always sit at the top of the game.
// ============================================================================

function looseKey(name) {
  return String(name || '')
    .replace(/ø/gi, 'o')
    .replace(/ł/gi, 'l')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '')
    .replace(/0/g, 'o');
}

// Each entry is either a number (global match) or { ovr, region } for short/ambiguous handles.
const PRO_OVERALL_OVERRIDES = {
  // ---- S+ TIER: Best in the World (94–95) ----
  zen: { ovr: 95, region: 'EU' },
  dralii: 95,
  vatira: 94,
  beastmode: 94,
  daniel: 94,
  monkeymoon: 94,
  rw9: { ovr: 94, region: 'MENA' },
  kiileerrz: 94,

  // ---- S TIER: Global Superstars & Major Champions (91–93) ----
  atomic: 93,
  atow: 93,
  exotiik: 92,
  trk511: 92,
  firstkiller: 92,
  yanxnz: 92,
  nwpo: 91,
  oski: 91,
  lostt: 91,
  seikoo: 91,
  apparentlyjack: 91,

  // ---- A+ TIER: Top RLCS Main Event Stars & World Champs (88–90) ----
  rise: { ovr: 90, region: 'EU' },
  archie: 90,
  chronic: 90,
  lj: { ovr: 90, region: 'NA' },
  swiftt: 90,
  itachi: 90,
  juicy: 89,
  joyo: 89,
  nass: 89,
  diaz: 89,
  stizzy: 89,
  drufinho: 89,
  motta: 89,
  alpha54: 89,
  reysbull: 88,
  joreuz: 88,
  crr: { ovr: 88 },
  majicbear: 88,
  radosin: 88,
  kaydop: 88,
  turbopolsa: 88,
  garrettg: 88,
  squishymuffinz: 88,
  squishy: 88,
  jstn: 88,
  justin: 88,

  // ---- A TIER: RLCS Major Veterans, World Champs & Regional Kings (84–87) ----
  kofyr: 87,
  reveal: 87,
  fairypeak: 87,
  violentpanda: 86,
  ayyjayy: 86,
  retals: 86,
  chicago: 86,
  jknaps: 86,
  sypical: 86,
  okhalid: 86,
  ahmad: 86,
  a7md: 86,
  acronik: 86,
  aztral: 86,
  extra: 86,
  kash: 85,
  noly: 85,
  hockser: 85,
  '2piece': 85,
  paarth: 85,
  cheese: 85,
  wahvey: 85,
  evoh: 85,
  torment: 85,
  gimmick: 85,
  chausette45: 85,
  deevo: 85,
  scrubkilla: 85,
  kuxir97: 85,
  kronovi: 85,
  caard: 85,
  shad: { ovr: 85, region: 'SAM' },
  caiotg1: 85,
  aztromick: 85,
  bemmz: 85,
  brad: { ovr: 85, region: 'SAM' },
  kv1: { ovr: 85, region: 'SAM' },
  sadness: 85,
  ajg: { ovr: 85 },
  dorito: 85,
  fever: 85,
  bananahead: 85,
  torsos: 85,
  superlachie: 85,
  amphis: 84,
  fiberr: 84,
  sphinx: 84,
  realize: 84,
  '2die4': 84,
  sweaty: 84,
  mist: { ovr: 84, region: 'NA' },
  arsenal: 84,
  dreaz: 84,
  comm: { ovr: 84, region: 'NA' },
  aqua: { ovr: 84, region: 'NA' },
  lionblaze: 84,
  rizzo: 84,
  cjcj: 84,
  kamii: 84,
  drippay: 84,
  senzo: 84,
  smw: { ovr: 84, region: 'MENA' },
  m7sn: 84,
  eekso: 84,
  relatingwave: 84,
  metsanauris: 84,
  ronaky: 84,
  yukeo: 84,
  marcby8: 84,
  stake: 84,
  toxiic: 84,
  mawkzy: 84,
  rezears: 84,
  tox: { ovr: 84, region: 'EU' },
  atomik: 84,
  cRR: 88,

  // ---- B+ TIER: Strong RLCS Main Event & Top Regional Pros (78–83) ----
  // SAM
  haberkamper: 82,
  nxghtt: 82,
  fasi: { ovr: 81, region: 'SAM' },
  tander: 81,
  math: { ovr: 81, region: 'SAM' },
  umbroken: 81,
  pan: { ovr: 81, region: 'SAM' },
  klaus: { ovr: 80, region: 'SAM' },
  snipjz: 80,
  firewall154: 80,
  folly: { ovr: 80, region: 'SAM' },
  lagly: 80,
  seck: { ovr: 80, region: 'SAM' },
  nachosky: 80,
  roods: 80,
  aguz: { ovr: 79, region: 'SAM' },
  lucas06: 79,
  laucha: 79,
  firefoxd: 79,
  renan: { ovr: 79, region: 'SAM' },
  comemalvadao: 79,
  matix: { ovr: 79, region: 'SAM' },
  zhearx: 79,
  yand: { ovr: 79, region: 'SAM' },
  subhallz: 78,
  lexim: 78,
  srnaniitou: 78,
  alpe: { ovr: 78, region: 'SAM' },
  szaro: 78,
  pedrinho: 78,
  reca: { ovr: 78, region: 'SAM' },
  panic: { ovr: 78, region: 'SAM' },
  pulga: { ovr: 78, region: 'SAM' },
  luk: { ovr: 78, region: 'SAM' },
  repi: { ovr: 78, region: 'SAM' },
  subn: { ovr: 78, region: 'SAM' },
  pethy: 78,
  brunovisqui: 78,
  swamp: { ovr: 78, region: 'SAM' },
  zynx: { ovr: 78, region: 'SAM' },
  knsz: { ovr: 77, region: 'SAM' },
  bala: { ovr: 77, region: 'SAM' },
  darkzera: { ovr: 77, region: 'SAM' },
  ianpinheiro: 78,
  brenox: 78,
  dappluto: 78,
  zett: { ovr: 78, region: 'SAM' },
  darxtz: 78,

  // EU / NA / MENA / OCE / APAC / SSA
  catalysm: 82,
  ivn: { ovr: 81, region: 'EU' },
  gyro: 81,
  fiv3up: 80,
  motion: { ovr: 80, region: 'EU' },
  growlii: 80,
  oscillon: 80,
  nuqqet: 80,
  gnagflow06: 80,
  aris: { ovr: 80, region: 'NA' },
  b2sel: 81,
  t7lm: 80,
  twiz: { ovr: 80, region: 'MENA' },
  drknown: 79,
  nadr: { ovr: 79, region: 'MENA' },
  vortexioz: 81,
  caleb: { ovr: 80, region: 'OCE' },
  scrub: { ovr: 80, region: 'OCE' },
  decka: 79,
  kanon: { ovr: 80, region: 'APAC' },
  furlashh: 79,
  risk: { ovr: 79, region: 'APAC' },
  nai: { ovr: 79, region: 'APAC' },
  arceon: 80,
  tehqoz: 79,
  eliakimza: 79,
  pzy: { ovr: 79, region: 'NA' },
  wellace: 78,
  resonal: 79,
  pigeon: { ovr: 79, region: 'NA' },
  fabso: 79,
  shadow: { ovr: 79, region: 'NA' },
  giuk: 79,
  ethxn: 79,
  mertzy: 79,
  mtzr: 78,
  badnezz: 78,
  tokyo: { ovr: 78, region: 'EU' },
  d7oom24: 78,
  hisoka: { ovr: 80, region: 'MENA' },
  reyyn: 76,
  prozy: 74,
  solar: { ovr: 74, region: 'NA' },
  gear: { ovr: 73, region: 'NA' },
  hydro: { ovr: 73, region: 'NA' },
  andy: { ovr: 78, region: 'NA' },
  memory: { ovr: 80, region: 'NA' },
  taroco: 80,
  percy: { ovr: 80, region: 'NA' },
  majic: 86,
  zps: { ovr: 78, region: 'NA' },
  speed: { ovr: 80, region: 'EU' },
  kassio: 81,
  ferra: 82,
  bluey: 81,
  flamE: 80,
  flame: { ovr: 80, region: 'EU' },
  virtuoso: 80,
  tho: { ovr: 81, region: 'EU' },
  arju: 80,
  kuxir: 85,
  remkoe: 83,
  greazymeister: 82,
  paschy90: 82,
  al0t: 82,
  mognus: 82,
  express: { ovr: 81, region: 'OCE' },
  kaka: { ovr: 79, region: 'OCE' },
  joshuadx7: 79,
  maxeew: 81,
  lct: { ovr: 80, region: 'APAC' },
  snowyy: 81,
  werty: { ovr: 79, region: 'SSA' },
  ender: { ovr: 79, region: 'SSA' },
};

const COLLEGIATE_RE = /\b(university|college|state|polytechnic|institute|school|uob|kit sc|loughborough|crl|esports club|university of)\b/i;

const CORE_TIER1_ORG_IDS = new Set([
  'furia', 'team-secret', 'mibr', 'kru-esports', 'w7m', 'karmine-corp',
  'team-vitality', 'gentle-mates', 'team-bds', 'nip', 'moist-esports',
  'dignitas', 'team-liquid', 'g2-esports', 'geng-mobil1', 'spacestation',
  'complexity', 'shopify-rebellion', 'cloud9', 'team-falcons', 'twisted-minds',
  'pwr', 'wildcard', 'ground-zero-gaming', 'geekay-esports', 'm80', 'fut-esports',
  'nrg', 'man-city-esports',
]);

function clampOvr(v) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return 60;
  return Math.max(55, Math.min(95, n));
}

function calibratePlayerOverall({ id = '', name = '', rawOverall = 65, region = '', teamId = '', teamName = '', rankTier = '' } = {}) {
  const lk = looseKey(name);
  const reg = String(region || '').toUpperCase();

  // 1. Exact curated pro override (always respected so no star is under-rated!)
  const ov = PRO_OVERALL_OVERRIDES[lk];
  if (ov !== undefined) {
    if (typeof ov === 'number') return clampOvr(ov);
    if (ov && (!ov.region || ov.region === reg || !reg)) return clampOvr(ov.ovr);
  }

  const raw = Number(rawOverall || 65);
  const tid = String(teamId || '');
  const tname = String(teamName || '');
  const isCoreOrg = CORE_TIER1_ORG_IDS.has(tid);

  // 2. Collegiate / CRL teams: realistic GC2–Low SSL range (60–69), never 80+
  if (COLLEGIATE_RE.test(tname)) {
    const scaled = 60 + Math.round(Math.max(0, Math.min(1, (raw - 55) / 28)) * 9);
    return clampOvr(Math.min(69, Math.max(60, scaled)));
  }

  // 3. New 1,000 SAM GC2 1600+ / GC3 / SSL players (plr-samhr-*)
  if (String(id).startsWith('plr-samhr-')) {
    if (rankTier === 'SSL') return clampOvr(Math.max(70, Math.min(78, raw)));
    if (rankTier === 'GC3') return clampOvr(Math.max(62, Math.min(69, raw)));
    // GC2 1600+
    return clampOvr(Math.max(56, Math.min(61, raw - 3)));
  }

  // 4. World Liquipedia roster players (plr-wld-*): keep realistic 58–75 unless overridden above
  if (String(id).startsWith('plr-wld-')) {
    // Map raw [52..84] -> [58..75] so minor org players don't outrate Tier-1 RLCS pros
    const norm = Math.max(0, Math.min(1, (raw - 54) / 28));
    return clampOvr(58 + Math.round(norm * 17));
  }

  // 5. RL Career Hub RLCS players (plr-rlch-*) & core players
  if (isCoreOrg) {
    // Active Tier-1 org roster / sub: floor 72, cap 92
    return clampOvr(Math.max(72, Math.min(92, raw)));
  }

  // Lift any <55 RLCH / SAM players cleanly to 55–61 and cap unmatched bubble players at 77
  if (raw < 55) {
    return clampOvr(55 + Math.round(Math.max(0, raw - 44) * 0.5));
  }
  return clampOvr(Math.min(77, raw));
}

module.exports = {
  calibratePlayerOverall,
  PRO_OVERALL_OVERRIDES,
};
