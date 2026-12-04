'use strict';
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const {
  PLAYSTYLES,
  PLAYSTYLE_MAP,
  RLCS_TEAMS,
  WORLD_CLUBS,
  WORLD_TEAM_UPGRADES,
  RLCS_PRO_PLAYERS,
  RLCS_PLAYER_MAP,
  STARTER_PLAYER_IDS,
  rarityForOverall,
} = require('./rlcsPlayersData');
const { resolvePlayerLivery } = require('./proPresetsService');

const CORE_TEAM_ID_SET = new Set(RLCS_TEAMS.map(t => t.id));

const PLAYERS_ART_DIR = path.join(__dirname, '..', '..', 'web', 'assets', 'players');
const AVAILABLE_PLAYER_PHOTOS = new Set();
try {
  if (fs.existsSync(PLAYERS_ART_DIR)) {
    for (const f of fs.readdirSync(PLAYERS_ART_DIR)) {
      if (f.endsWith('.webp')) AVAILABLE_PLAYER_PHOTOS.add(f.slice(0, -5));
    }
  }
} catch { /* ignore */ }

const DEFAULT_RARITIES = [
  { id: 'comum', name: 'Comum', tier_order: 1, template_class: 'r-comum', accent_color: '#b88456', glow_color: 'rgba(184,132,86,0.45)', badge_label: 'COMUM', reveal_ms: 450, duplicate_coins: 250 },
  { id: 'rara', name: 'Rara', tier_order: 2, template_class: 'r-rara', accent_color: '#4ea8ff', glow_color: 'rgba(78,168,255,0.55)', badge_label: 'RARA', reveal_ms: 600, duplicate_coins: 550 },
  { id: 'epica', name: 'Épica', tier_order: 3, template_class: 'r-epica', accent_color: '#b56bff', glow_color: 'rgba(181,107,255,0.65)', badge_label: 'ÉPICA', reveal_ms: 800, duplicate_coins: 1200 },
  { id: 'lendaria', name: 'Lendária', tier_order: 4, template_class: 'r-lendaria', accent_color: '#ffd147', glow_color: 'rgba(255,209,71,0.75)', badge_label: 'LENDÁRIA', reveal_ms: 1050, duplicate_coins: 2800 },
  { id: 'especial', name: 'Especial', tier_order: 5, template_class: 'r-especial', accent_color: '#2fe0d2', glow_color: 'rgba(47,224,210,0.8)', badge_label: 'ESPECIAL', reveal_ms: 1250, duplicate_coins: 4500 },
  { id: 'ultimate', name: 'Ultimate', tier_order: 6, template_class: 'r-ultimate', accent_color: '#ff4fd8', glow_color: 'rgba(255,79,216,0.85)', badge_label: 'ULTIMATE', reveal_ms: 1500, duplicate_coins: 8000 },
];

// Catálogo oficial inicial: exatamente os 10 bots especificados na Etapa 3.1.
// Atributos iniciam em base neutra (50) até calibração pelo administrador ou testes reais (Etapa 4).
const OFFICIAL_BOTS = [
  {
    id: 'bot-galactusv2', code: 'RLBT-001', name: 'Galactusv2', version: 'v2', rarity_id: 'ultimate',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até configuração administrativa ou validação em partida.',
    art_theme: 'cosmos', art_accent: '#ff4fd8', art_secondary: '#261458',
  },
  {
    id: 'bot-seerv6-32400', code: 'RLBT-002', name: 'SeerV6 32400', version: 'v6 32400', rarity_id: 'especial',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até configuração administrativa ou validação em partida.',
    art_theme: 'oracle', art_accent: '#2fe0d2', art_secondary: '#0d3448',
  },
  {
    id: 'bot-ripple-1-1', code: 'RLBT-003', name: 'Ripple 1.1', version: '1.1', rarity_id: 'lendaria',
    description: 'Bot oficial do catálogo RLUT (RLBot), revisão 1.1. Atributos configuráveis pelo painel administrativo.',
    art_theme: 'wave', art_accent: '#ffd147', art_secondary: '#2e2408',
  },
  {
    id: 'bot-ripple-1-0', code: 'RLBT-004', name: 'Ripple 1.0', version: '1.0', rarity_id: 'epica',
    description: 'Bot oficial do catálogo RLUT (RLBot), revisão 1.0. Atributos configuráveis pelo painel administrativo.',
    art_theme: 'pulse', art_accent: '#b56bff', art_secondary: '#261248',
  },
  {
    id: 'bot-lebot-fury', code: 'RLBT-005', name: 'Lebot+ Fury', version: 'Fury', rarity_id: 'lendaria',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até calibração ou testes reais na Etapa 4.',
    art_theme: 'flame', art_accent: '#ff7828', art_secondary: '#3d1208',
  },
  {
    id: 'bot-megabyte', code: 'RLBT-006', name: 'Megabyte', version: 'Padrão', rarity_id: 'epica',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até calibração ou testes reais na Etapa 4.',
    art_theme: 'circuit', art_accent: '#8c6bff', art_secondary: '#17123b',
  },
  {
    id: 'bot-chronos', code: 'RLBT-007', name: 'Chronos', version: 'Padrão', rarity_id: 'rara',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até calibração ou testes reais na Etapa 4.',
    art_theme: 'chrono', art_accent: '#4ea8ff', art_secondary: '#0f274a',
  },
  {
    id: 'bot-rain', code: 'RLBT-008', name: 'Rain', version: 'Padrão', rarity_id: 'rara',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até calibração ou testes reais na Etapa 4.',
    art_theme: 'storm', art_accent: '#38c8ff', art_secondary: '#0c2c42',
  },
  {
    id: 'bot-dice', code: 'RLBT-009', name: 'Dice', version: 'Padrão', rarity_id: 'comum',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até calibração ou testes reais na Etapa 4.',
    art_theme: 'dice', art_accent: '#d49a6a', art_secondary: '#2e1d10',
  },
  {
    id: 'bot-ducky', code: 'RLBT-010', name: 'Ducky', version: 'Padrão', rarity_id: 'comum',
    description: 'Bot oficial do catálogo RLUT (RLBot). Atributos em base neutra até calibração ou testes reais na Etapa 4.',
    art_theme: 'wing', art_accent: '#e0b050', art_secondary: '#33240d',
  },
];

const DEFAULT_PACKS = [
  {
    id: 'pack-treino',
    name: 'Pacote de Treino RLCS',
    category: 'basico',
    description: 'Inclui 2 cartas de jogadores RLCS com Playstyles RLBot (foco em Comuns e Raras).',
    coins_price: 1000,
    points_price: 0,
    card_count: 2,
    guaranteed_min_rarity: null,
    rarity_weights: { comum: 62, rara: 26, epica: 8, lendaria: 2.5, especial: 1, ultimate: 0.5 },
    tier_visual: 'bronze',
    sort_order: 1,
  },
  {
    id: 'pack-basico',
    name: 'Pacote Básico RLCS',
    category: 'basico',
    description: 'Inclui 3 cartas de jogadores profissionais da RLCS com probabilidades balanceadas.',
    coins_price: 2500,
    points_price: 50,
    card_count: 3,
    guaranteed_min_rarity: null,
    rarity_weights: { comum: 50, rara: 30, epica: 12, lendaria: 5, especial: 2, ultimate: 1 },
    tier_visual: 'silver',
    sort_order: 2,
  },
  {
    id: 'pack-especial',
    name: 'Pacote Especial RLCS',
    category: 'especial',
    description: 'Inclui 4 cartas de jogadores RLCS com pelo menos 1 carta Rara ou superior garantida.',
    coins_price: 7500,
    points_price: 150,
    card_count: 4,
    guaranteed_min_rarity: 'rara',
    rarity_weights: { comum: 25, rara: 34, epica: 22, lendaria: 11, especial: 5.5, ultimate: 2.5 },
    tier_visual: 'gold',
    sort_order: 3,
  },
  {
    id: 'pack-tatico',
    name: 'Pacote Tático Elite',
    category: 'especial',
    description: 'Inclui 4 cartas de jogadores RLCS com pelo menos 1 carta Épica ou superior garantida.',
    coins_price: 12000,
    points_price: 250,
    card_count: 4,
    guaranteed_min_rarity: 'epica',
    rarity_weights: { comum: 14, rara: 26, epica: 30, lendaria: 17, especial: 9, ultimate: 4 },
    tier_visual: 'promo',
    sort_order: 4,
  },
  {
    id: 'pack-premium',
    name: 'Pacote Premium Supersonic',
    category: 'premium',
    description: 'Inclui 5 cartas de jogadores RLCS com pelo menos 1 carta Lendária ou superior garantida.',
    coins_price: 25000,
    points_price: 500,
    card_count: 5,
    guaranteed_min_rarity: 'lendaria',
    rarity_weights: { comum: 5, rara: 15, epica: 28, lendaria: 28, especial: 15, ultimate: 9 },
    tier_visual: 'special',
    sort_order: 5,
  },
  {
    id: 'pack-ultimate',
    name: 'Pacote Ultimate RLCS',
    category: 'premium',
    description: 'Inclui 5 cartas de craques da RLCS com pelo menos 1 carta Especial ou Ultimate garantida.',
    coins_price: 50000,
    points_price: 1000,
    card_count: 5,
    guaranteed_min_rarity: 'especial',
    rarity_weights: { comum: 0, rara: 8, epica: 22, lendaria: 30, especial: 24, ultimate: 16 },
    tier_visual: 'ultimate',
    sort_order: 6,
  },
];

const DEFAULT_COMPATIBILITY = {
  ecosystem: 'RLBot v5',
  status: 'pendente_verificacao',
  statusLabel: 'Aguardando auditoria RLBot v5',
  minRlbotVersion: 'RLBot v5',
  notes: 'Playstyle executado pelo motor RLBot v5 offline sem anti-cheat.',
};

const STARTER_BOT_IDS = STARTER_PLAYER_IDS;

function plain(row) {
  return row ? { ...row } : null;
}

function safeJson(str, fallback) {
  try {
    const v = JSON.parse(str);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

function clampAttr(v, fallback = 50) {
  const n = Math.round(Number(v));
  if (!Number.isFinite(n)) return fallback;
  return Math.max(1, Math.min(99, n));
}

function computeOverall(stats, weights) {
  const keys = [
    ['atk', 'w_atk'],
    ['def', 'w_def'],
    ['ctl', 'w_ctl'],
    ['pos', 'w_pos'],
    ['con', 'w_con'],
    ['rct', 'w_rct'],
  ];
  let num = 0;
  let den = 0;
  for (const [ak, wk] of keys) {
    const w = Math.max(0, Number(weights?.[wk] ?? 1));
    const a = clampAttr(stats?.[ak], 50);
    num += a * w;
    den += w;
  }
  if (den <= 0) return 50;
  return Math.max(1, Math.min(99, Math.round(num / den)));
}

function computeMarketPrice(overall, rarityId) {
  const ovr = clampAttr(overall, 65);
  const baseByRar = {
    comum: 1200,
    rara: 3500,
    epica: 9500,
    lendaria: 24000,
    especial: 52000,
    ultimate: 98000,
  };
  const base = baseByRar[rarityId] || 2000;
  const ovrBonus = Math.max(0, ovr - 50) * (rarityId === 'ultimate' ? 1200 : rarityId === 'especial' ? 700 : rarityId === 'lendaria' ? 450 : rarityId === 'epica' ? 250 : 100);
  return Math.round((base + ovrBonus) / 100) * 100;
}

function cryptoRandomFloat() {
  return crypto.randomBytes(4).readUInt32BE(0) / 0x100000000;
}

class CardPackService {
  constructor(rlutDb, clubService, logger) {
    this.rlutDb = rlutDb;
    this.db = rlutDb.db;
    this.clubService = clubService;
    this.logger = logger;
    this._seedDefaults();
  }

  _seedDefaults() {
    const now = Date.now();
    this.rlutDb.transaction(() => {
      const rarStmt = this.db.prepare(`
        INSERT OR IGNORE INTO rarities (id, name, tier_order, template_class, accent_color, glow_color, badge_label, reveal_ms, duplicate_coins)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      for (const r of DEFAULT_RARITIES) {
        rarStmt.run(r.id, r.name, r.tier_order, r.template_class, r.accent_color, r.glow_color, r.badge_label, r.reveal_ms, r.duplicate_coins);
      }

      this.db.prepare(`
        INSERT OR IGNORE INTO overall_config (id, w_atk, w_def, w_ctl, w_pos, w_con, w_rct, updated_at)
        VALUES (1, 1.0, 1.0, 1.0, 1.0, 1.0, 1.0, ?)
      `).run(now);

      // 1. Mantém os 10 motores RLBot registrados como playstyles (desabilitados no catálogo de cartas jogáveis)
      const engineStmt = this.db.prepare(`
        INSERT OR IGNORE INTO bot_cards (
          id, code, name, version, rarity_id, description, compatibility_json,
          art_theme, art_accent, art_secondary,
          atk, def, ctl, pos, con, rct, overall, stats_source, is_official, enabled,
          card_type, playstyle_bot_id, playstyle_label, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 50, 50, 50, 50, 50, 50, 50, 'playstyle_engine', 1, 0, 'playstyle_engine', ?, ?, ?, ?)
      `);
      const markEngineStmt = this.db.prepare(`
        UPDATE bot_cards
        SET card_type = 'playstyle_engine', enabled = 0, playstyle_bot_id = ?, playstyle_label = ?
        WHERE id = ?
      `);
      for (const b of OFFICIAL_BOTS) {
        const ps = PLAYSTYLE_MAP[b.id];
        const psLabel = ps ? ps.label : b.name;
        engineStmt.run(
          b.id, b.code, b.name, b.version, b.rarity_id, b.description,
          JSON.stringify(DEFAULT_COMPATIBILITY),
          b.art_theme, b.art_accent, b.art_secondary,
          b.id, psLabel, now, now
        );
        markEngineStmt.run(b.id, psLabel, b.id);
      }

      // 2. Semeia os 63 jogadores profissionais RLCS dos 21 times (dados reais do RL Career Hub, Overall até 99)
      const playerStmt = this.db.prepare(`
        INSERT OR IGNORE INTO bot_cards (
          id, code, name, version, rarity_id, description, compatibility_json,
          art_theme, art_accent, art_secondary,
          atk, def, ctl, pos, con, rct, overall, stats_source, is_official, enabled,
          card_type, team_id, team_name, region, nation, nation_code, position,
          playstyle_bot_id, playstyle_label, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'rl_career_hub', 1, 1, 'player', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const syncRegionStmt = this.db.prepare("UPDATE bot_cards SET region = ? WHERE id = ? AND region = 'FA' AND ? = 'SAM'");
      const syncWorldClubStmt = this.db.prepare("UPDATE bot_cards SET team_id = ?, team_name = ?, version = ?, region = ? WHERE id = ? AND team_id = 'free-agent'");
      const syncCalibratedOvrStmt = this.db.prepare(`
        UPDATE bot_cards
        SET atk = ?, def = ?, ctl = ?, pos = ?, con = ?, rct = ?, overall = ?, rarity_id = ?, updated_at = ?
        WHERE id = ? AND stats_source = 'rl_career_hub' AND overall != ?
      `);
      for (const p of RLCS_PRO_PLAYERS) {
        playerStmt.run(
          p.id, p.code, p.name, p.version, p.rarity_id, p.description,
          JSON.stringify(DEFAULT_COMPATIBILITY),
          p.art_theme, p.art_accent, p.art_secondary,
          p.atk, p.def, p.ctl, p.pos, p.con, p.rct, p.overall,
          p.team_id, p.team_name, p.region, p.nation, p.nation_code, p.position,
          p.playstyle_bot_id, p.playstyle_label, now, now
        );
        syncCalibratedOvrStmt.run(
          p.atk, p.def, p.ctl, p.pos, p.con, p.rct, p.overall, p.rarity_id, now,
          p.id, p.overall
        );
        if (p.region === 'SAM') syncRegionStmt.run(p.region, p.id, p.region);
        const up = WORLD_TEAM_UPGRADES[p.id];
        if (up) syncWorldClubStmt.run(up.teamId, up.teamName, String(up.teamShort || 'RLCS').slice(0, 8), up.region, p.id);
      }
      // Garante piso mínimo absoluto de GER 55 para todas as cartas jogáveis
      this.db.prepare("UPDATE bot_cards SET overall = 55, updated_at = ? WHERE card_type = 'player' AND overall < 55").run(now);

      // Remove o Darkzera manual antigo (com time errado) migrando eventuais referências para plr-sam-darkzera (Sem Time)
      const oldDarkzera = this.db.prepare("SELECT id FROM bot_cards WHERE id = 'plr-custom-darkzera-5009'").get();
      if (oldDarkzera) {
        this.db.prepare("UPDATE OR IGNORE club_bot_inventory SET bot_card_id = 'plr-sam-darkzera' WHERE bot_card_id = 'plr-custom-darkzera-5009'").run();
        this.db.prepare("DELETE FROM club_bot_inventory WHERE bot_card_id = 'plr-custom-darkzera-5009'").run();
        this.db.prepare("DELETE FROM bot_cards WHERE id = 'plr-custom-darkzera-5009'").run();
      }

      const packStmt = this.db.prepare(`
        INSERT OR IGNORE INTO pack_definitions (
          id, name, category, description, coins_price, points_price, card_count,
          guaranteed_min_rarity, rarity_weights_json, tier_visual, sort_order, enabled, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?)
      `);
      for (const p of DEFAULT_PACKS) {
        packStmt.run(
          p.id, p.name, p.category, p.description, p.coins_price, p.points_price, p.card_count,
          p.guaranteed_min_rarity, JSON.stringify(p.rarity_weights), p.tier_visual, p.sort_order, now
        );
      }
      // Atualiza nomes/descrições dos pacotes existentes para refletir jogadores RLCS
      const updPackStmt = this.db.prepare('UPDATE pack_definitions SET name = ?, description = ? WHERE id = ?');
      for (const p of DEFAULT_PACKS) {
        updPackStmt.run(p.name, p.description, p.id);
      }
    });
  }

  getOverallWeights() {
    const row = plain(this.db.prepare('SELECT * FROM overall_config WHERE id = 1').get());
    return row || { id: 1, w_atk: 1, w_def: 1, w_ctl: 1, w_pos: 1, w_con: 1, w_rct: 1 };
  }

  getRarities() {
    return this.db.prepare('SELECT * FROM rarities ORDER BY tier_order ASC, id ASC').all().map(plain);
  }

  getBotCatalog({ includeDisabled = false } = {}) {
    const sql = `
      SELECT b.*, r.name AS rarity_name, r.tier_order AS rarity_tier,
             r.template_class AS rarity_template, r.accent_color AS rarity_accent,
             r.glow_color AS rarity_glow, r.badge_label AS rarity_badge,
             r.reveal_ms AS rarity_reveal_ms, r.duplicate_coins AS rarity_dup_coins
      FROM bot_cards b
      JOIN rarities r ON r.id = b.rarity_id
      ${includeDisabled ? '' : "WHERE b.enabled = 1 AND b.card_type != 'playstyle_engine'"}
      ORDER BY b.overall DESC, r.tier_order DESC, b.code ASC
    `;
    return this.db.prepare(sql).all().map(row => {
      const o = plain(row);
      const ps = PLAYSTYLE_MAP[o.playstyle_bot_id] || null;
      const meta = RLCS_PLAYER_MAP[o.id] || null;
      const altPsId = meta?.alt_playstyle_bot_id || null;
      const altPs = altPsId ? (PLAYSTYLE_MAP[altPsId] || null) : null;
      o.compatibility = safeJson(o.compatibility_json, DEFAULT_COMPATIBILITY);
      o.isOfficial = Boolean(o.is_official);
      o.enabled = Boolean(o.enabled);
      o.stats = { atk: o.atk, def: o.def, ctl: o.ctl, pos: o.pos, con: o.con, rct: o.rct };
      o.cardType = o.card_type || 'player';
      o.teamId = o.team_id || null;
      o.teamName = o.team_name || null;
      o.region = o.region || null;
      o.nation = o.nation || null;
      o.nationCode = o.nation_code || null;
      o.position = o.position || 'ATA';
      o.playstyleBotId = o.playstyle_bot_id || o.id;
      o.altPlaystyleBotId = altPsId;
      o.playstyleLabel = altPs && o.stats_source === 'rl_career_hub'
        ? `${ps ? ps.label : ''} / ${altPs.label}`
        : (o.playstyle_label || (ps ? ps.label : 'Equilibrado'));
      o.playstyleBotName = altPs && o.stats_source === 'rl_career_hub'
        ? `${ps ? ps.botName : ''} / ${altPs.botName}`
        : (ps ? ps.botName : o.name);
      o.playstyleShort = altPs && o.stats_source === 'rl_career_hub'
        ? `${ps ? ps.shortLabel : ''} · ${altPs.shortLabel}`
        : (ps ? ps.shortLabel : o.playstyleLabel);
      o.photoUrl = AVAILABLE_PLAYER_PHOTOS.has(o.id) ? `assets/players/${o.id}.webp` : null;
      o.teamLogoUrl = meta?.team_logo
        || (o.team_id && CORE_TEAM_ID_SET.has(o.team_id) ? `assets/club-logos/${o.team_id}.png` : null);
      const liv = resolvePlayerLivery({ playerName: o.name, teamName: o.teamName, teamId: o.teamId, team: 0 });
      o.presetLabel = liv.presetLabel;
      o.presetSource = liv.presetSource;
      // Preserva sempre os atributos/OVR base originais da RLCS para o Mercado nunca exibir cartas evoluídas do clube
      o.baseOverall = meta ? meta.overall : o.overall;
      o.baseStats = meta
        ? { atk: meta.atk, def: meta.def, ctl: meta.ctl, pos: meta.pos, con: meta.con, rct: meta.rct }
        : { ...o.stats };
      o.baseRarityId = meta ? meta.rarity_id : o.rarity_id;
      o.baseMarketPrice = computeMarketPrice(o.baseOverall, o.baseRarityId);
      o.marketPrice = o.baseMarketPrice;
      return o;
    });
  }

  getPackDefinitions() {
    const rarMap = Object.fromEntries(this.getRarities().map(r => [r.id, r]));
    return this.db.prepare('SELECT * FROM pack_definitions WHERE enabled = 1 ORDER BY sort_order ASC, id ASC').all().map(row => {
      const o = plain(row);
      const rawWeights = safeJson(o.rarity_weights_json, {});
      const total = Object.values(rawWeights).reduce((s, v) => s + Math.max(0, Number(v) || 0), 0) || 100;
      const probabilities = {};
      for (const [rid, w] of Object.entries(rawWeights)) {
        probabilities[rid] = Number((((Math.max(0, Number(w) || 0)) / total) * 100).toFixed(2));
      }
      o.rarityWeights = rawWeights;
      o.probabilities = probabilities;
      o.guaranteedMinRarityName = o.guaranteed_min_rarity ? (rarMap[o.guaranteed_min_rarity]?.name || o.guaranteed_min_rarity) : null;
      return o;
    });
  }

  ensureClubStarterBots(clubId) {
    if (!clubId) return;
    // Verifica se o clube já possui cartas de jogadores RLCS ativas
    const activePlayerInvCount = this.db.prepare(`
      SELECT COUNT(*) AS c
      FROM club_bot_inventory i
      JOIN bot_cards b ON b.id = i.bot_card_id
      WHERE i.club_id = ? AND b.enabled = 1 AND b.card_type != 'playstyle_engine'
    `).get(clubId).c;
    if (activePlayerInvCount > 0) return;

    const now = Date.now();
    this.rlutDb.transaction(() => {
      // Remove eventuais referências legadas a motores crus 'playstyle_engine' no inventário/elencos deste clube
      const legacyIds = this.db.prepare("SELECT id FROM bot_cards WHERE card_type = 'playstyle_engine'").all().map(r => r.id);
      if (legacyIds.length) {
        const squads = this.db.prepare('SELECT id FROM bot_squads WHERE club_id = ?').all(clubId).map(r => r.id);
        for (const sqId of squads) {
          this.db.prepare("DELETE FROM bot_squad_members WHERE squad_id = ? AND bot_card_id IN (SELECT id FROM bot_cards WHERE card_type = 'playstyle_engine')").run(sqId);
        }
        this.db.prepare("DELETE FROM club_bot_inventory WHERE club_id = ? AND bot_card_id IN (SELECT id FROM bot_cards WHERE card_type = 'playstyle_engine')").run(clubId);
      }

      const ins = this.db.prepare(`
        INSERT OR IGNORE INTO club_bot_inventory (club_id, bot_card_id, acquired_at, source, is_favorite, in_squad_slot)
        VALUES (?, ?, ?, 'starter', 0, ?)
      `);
      STARTER_BOT_IDS.forEach((playerId, idx) => {
        if (this.db.prepare('SELECT id FROM bot_cards WHERE id = ?').get(playerId)) {
          ins.run(clubId, playerId, now - (3 - idx) * 1000, idx);
        }
      });

      // Se já existia um elenco principal salvo (migração de DB anterior), preenche os 3 titulares automaticamente
      const primSquad = this.db.prepare('SELECT id FROM bot_squads WHERE club_id = ? ORDER BY is_primary DESC, id ASC LIMIT 1').get(clubId);
      if (primSquad) {
        const insMem = this.db.prepare(`
          INSERT OR IGNORE INTO bot_squad_members (squad_id, role_type, slot_index, bot_card_id)
          VALUES (?, 'starter', ?, ?)
        `);
        STARTER_BOT_IDS.forEach((playerId, idx) => {
          insMem.run(primSquad.id, idx, playerId);
        });
      }

      // 1 pacote básico de boas-vindas (idempotente via purchase_op_id)
      this.db.prepare(`
        INSERT OR IGNORE INTO club_bot_packs (club_id, pack_id, status, source, purchase_op_id, acquired_at, opened_at)
        VALUES (?, 'pack-basico', 'unopened', 'starter', ?, ?, NULL)
      `).run(clubId, `starter-pack-club-${clubId}`, now);
    });
  }

  _requireActiveClub() {
    const profile = this.clubService.getActiveProfile();
    if (!profile) throw new Error('Nenhum clube ativo encontrado.');
    this.ensureClubStarterBots(profile.club.id);
    return profile;
  }

  getFullState() {
    const rarities = this.getRarities();
    const weights = this.getOverallWeights();
    const catalog = this.getBotCatalog();
    const packs = this.getPackDefinitions();
    const profile = this.clubService.getActiveProfile();

    if (!profile) {
      return {
        rarities,
        weights,
        catalog,
        packs,
        playstyles: PLAYSTYLES,
        rlcsTeams: RLCS_TEAMS,
        worldClubs: WORLD_CLUBS,
        inventory: [],
        myPacks: [],
        openings: [],
        squadOverall: 0,
      };
    }

    const clubId = profile.club.id;
    this.ensureClubStarterBots(clubId);

    const invRows = this.db.prepare(`
      SELECT i.id AS inventory_id, i.bot_card_id, i.acquired_at, i.source, i.is_favorite, i.in_squad_slot
      FROM club_bot_inventory i
      WHERE i.club_id = ?
      ORDER BY i.acquired_at DESC, i.id ASC
    `).all(clubId).map(plain);

    const catalogMap = Object.fromEntries(catalog.map(c => [c.id, c]));
    const inventory = invRows
      .filter(r => catalogMap[r.bot_card_id])
      .map(r => ({
        ...catalogMap[r.bot_card_id],
        inventoryId: r.inventory_id,
        acquiredAt: r.acquired_at,
        source: r.source,
        isFavorite: Boolean(r.is_favorite),
        inSquadSlot: r.in_squad_slot === null || r.in_squad_slot === undefined ? null : Number(r.in_squad_slot),
      }));

    const starters = inventory.filter(i => i.inSquadSlot !== null && i.inSquadSlot >= 0 && i.inSquadSlot <= 2);
    const squadOverall = starters.length
      ? Math.round(starters.reduce((s, c) => s + c.overall, 0) / starters.length)
      : 0;

    const myPacks = this.db.prepare(`
      SELECT cp.id AS clubPackId, cp.pack_id AS packId, cp.source, cp.acquired_at AS acquiredAt,
             pd.name, pd.category, pd.description, pd.card_count AS cardCount, pd.tier_visual AS tierVisual
      FROM club_bot_packs cp
      JOIN pack_definitions pd ON pd.id = cp.pack_id
      WHERE cp.club_id = ? AND cp.status = 'unopened'
      ORDER BY cp.acquired_at ASC, cp.id ASC
    `).all(clubId).map(plain);

    const openings = this.db.prepare(`
      SELECT id, operation_id AS operationId, pack_id AS packId, pack_name AS packName,
             cards_json AS cardsJson, new_count AS newCount, duplicate_coins AS duplicateCoins, opened_at AS openedAt
      FROM bot_pack_openings
      WHERE club_id = ?
      ORDER BY opened_at DESC, id DESC
      LIMIT 40
    `).all(clubId).map(r => {
      const o = plain(r);
      o.cards = safeJson(o.cardsJson, []);
      delete o.cardsJson;
      return o;
    });

    return {
      rarities,
      weights,
      catalog,
      packs,
      playstyles: PLAYSTYLES,
      rlcsTeams: RLCS_TEAMS,
      worldClubs: WORLD_CLUBS,
      inventory,
      myPacks,
      openings,
      squadOverall,
    };
  }

  buyPack({ packId, currency = 'coins', operationId } = {}) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const opId = String(operationId || crypto.randomUUID());

    const pack = plain(this.db.prepare('SELECT * FROM pack_definitions WHERE id = ? AND enabled = 1').get(String(packId || '')));
    if (!pack) throw new Error('Pacote não encontrado ou indisponível.');

    const cur = currency === 'points' ? 'points' : 'coins';
    const cost = cur === 'points' ? Number(pack.points_price) : Number(pack.coins_price);
    if (cur === 'points' && cost <= 0) throw new Error('Este pacote não aceita RL Points.');

    const now = Date.now();
    const result = this.rlutDb.transaction(() => {
      // Idempotência: se a operação já foi processada, não cobra novamente nem duplica pacote
      const existing = plain(this.db.prepare('SELECT * FROM club_bot_packs WHERE purchase_op_id = ?').get(opId));
      if (existing) {
        return { duplicateOperation: true, clubPackId: existing.id, packId: existing.pack_id, cost: 0, currency: cur };
      }

      const wallet = plain(this.db.prepare('SELECT coins, points FROM wallets WHERE club_id = ?').get(clubId));
      const balance = cur === 'points' ? Number(wallet.points) : Number(wallet.coins);
      if (balance < cost) {
        throw new Error(cur === 'points' ? 'RL Points insuficientes para comprar este pacote.' : 'Moedas insuficientes para comprar este pacote.');
      }

      const newBalance = balance - cost;
      if (cur === 'points') {
        this.db.prepare('UPDATE wallets SET points = ?, updated_at = ? WHERE club_id = ?').run(newBalance, now, clubId);
      } else {
        this.db.prepare('UPDATE wallets SET coins = ?, updated_at = ? WHERE club_id = ?').run(newBalance, now, clubId);
      }

      this.db.prepare(`
        INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
      `).run(clubId, cur, -cost, newBalance, `compra_pacote:${pack.id}`, opId, now);

      const ins = this.db.prepare(`
        INSERT INTO club_bot_packs (club_id, pack_id, status, source, purchase_op_id, acquired_at, opened_at)
        VALUES (?, ?, 'unopened', 'store', ?, ?, NULL)
      `).run(clubId, pack.id, opId, now);

      return { duplicateOperation: false, clubPackId: Number(ins.lastInsertRowid), packId: pack.id, cost, currency: cur };
    });

    this.logger?.info('BOT_PACK_BOUGHT', `Pacote ${pack.name} comprado`, {
      clubId,
      packId: pack.id,
      clubPackId: result.clubPackId,
      currency: cur,
      cost: result.cost,
      duplicateOperation: result.duplicateOperation,
    });

    return {
      ...result,
      profile: this.clubService.getActiveProfile(),
      utCards: this.getFullState(),
    };
  }

  _rollRarity(weightsObj, rarities, minTierOrder = 1) {
    const eligible = rarities.filter(r => r.tier_order >= minTierOrder);
    const weighted = eligible.map(r => ({
      rarity: r,
      weight: Math.max(0, Number(weightsObj?.[r.id] || 0)),
    })).filter(x => x.weight > 0);

    if (!weighted.length) {
      return eligible[0] || rarities[0];
    }
    const total = weighted.reduce((s, x) => s + x.weight, 0);
    let roll = cryptoRandomFloat() * total;
    for (const item of weighted) {
      roll -= item.weight;
      if (roll <= 0) return item.rarity;
    }
    return weighted[weighted.length - 1].rarity;
  }

  _pickBotForRarity(targetRarity, rarities, catalog) {
    const byRarity = catalog.filter(b => b.rarity_id === targetRarity.id);
    if (byRarity.length) {
      return byRarity[Math.floor(cryptoRandomFloat() * byRarity.length)];
    }
    // Fallback determinístico para a raridade habilitada mais próxima que tenha bots
    const sortedRarities = [...rarities].sort((a, b) => Math.abs(a.tier_order - targetRarity.tier_order) - Math.abs(b.tier_order - targetRarity.tier_order));
    for (const r of sortedRarities) {
      const pool = catalog.filter(b => b.rarity_id === r.id);
      if (pool.length) return pool[Math.floor(cryptoRandomFloat() * pool.length)];
    }
    return catalog[0];
  }

  openPack({ clubPackId, operationId } = {}) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const opId = String(operationId || crypto.randomUUID());
    const cpId = Number(clubPackId);
    if (!Number.isInteger(cpId) || cpId <= 0) throw new Error('Identificador de pacote guardado inválido.');

    const rarities = this.getRarities();
    const rarMap = Object.fromEntries(rarities.map(r => [r.id, r]));
    const catalog = this.getBotCatalog();
    if (!catalog.length) throw new Error('Catálogo de bots vazio; não é possível abrir pacote.');

    const now = Date.now();
    const openingResult = this.rlutDb.transaction(() => {
      // Idempotência: evita duplicar recompensas se a mesma operação chegar duas vezes
      const already = plain(this.db.prepare('SELECT * FROM bot_pack_openings WHERE operation_id = ?').get(opId));
      if (already) {
        return {
          duplicateOperation: true,
          openingId: already.id,
          packId: already.pack_id,
          packName: already.pack_name,
          cards: safeJson(already.cards_json, []),
          newCount: already.new_count,
          duplicateCoins: already.duplicate_coins,
          openedAt: already.opened_at,
        };
      }

      const storedPack = plain(this.db.prepare(`
        SELECT * FROM club_bot_packs WHERE id = ? AND club_id = ?
      `).get(cpId, clubId));
      if (!storedPack) throw new Error('Pacote guardado não encontrado neste clube.');
      if (storedPack.status !== 'unopened') throw new Error('Este pacote já foi aberto anteriormente.');

      const packDef = plain(this.db.prepare('SELECT * FROM pack_definitions WHERE id = ?').get(storedPack.pack_id));
      if (!packDef) throw new Error('Definição do pacote não encontrada.');

      const weights = safeJson(packDef.rarity_weights_json, {});
      const minTier = packDef.guaranteed_min_rarity && rarMap[packDef.guaranteed_min_rarity]
        ? rarMap[packDef.guaranteed_min_rarity].tier_order
        : 1;

      const drawn = [];
      for (let i = 0; i < packDef.card_count; i++) {
        const tierFloor = i === 0 ? minTier : 1;
        const rar = this._rollRarity(weights, rarities, tierFloor);
        const bot = this._pickBotForRarity(rar, rarities, catalog);
        drawn.push(bot);
      }
      // Ordena para revelação crescente (a carta de maior raridade/overall por último no suspense, ou destaque no topo)
      drawn.sort((a, b) => (b.rarity_tier - a.rarity_tier) || (b.overall - a.overall));

      const ownedSet = new Set(
        this.db.prepare('SELECT bot_card_id FROM club_bot_inventory WHERE club_id = ?').all(clubId).map(r => r.bot_card_id)
      );
      const insInv = this.db.prepare(`
        INSERT OR IGNORE INTO club_bot_inventory (club_id, bot_card_id, acquired_at, source, is_favorite, in_squad_slot)
        VALUES (?, ?, ?, ?, 0, NULL)
      `);

      let newCount = 0;
      let duplicateCoins = 0;
      const cardsReport = [];

      for (const bot of drawn) {
        const isDup = ownedSet.has(bot.id);
        let dupCoinsForCard = 0;
        if (isDup) {
          dupCoinsForCard = Number(bot.rarity_dup_coins || 250);
          duplicateCoins += dupCoinsForCard;
        } else {
          insInv.run(clubId, bot.id, now, `pack:${packDef.id}`);
          ownedSet.add(bot.id);
          newCount++;
        }
        cardsReport.push({
          id: bot.id,
          code: bot.code,
          name: bot.name,
          version: bot.version,
          overall: bot.overall,
          teamId: bot.teamId || null,
          teamName: bot.teamName || null,
          region: bot.region || null,
          nation: bot.nation || null,
          position: bot.position || 'ATA',
          playstyleBotId: bot.playstyleBotId || null,
          playstyleLabel: bot.playstyleLabel || null,
          playstyleBotName: bot.playstyleBotName || null,
          rarityId: bot.rarity_id,
          rarityName: bot.rarity_name,
          rarityTier: bot.rarity_tier,
          rarityTemplate: bot.rarity_template,
          rarityAccent: bot.rarity_accent,
          rarityGlow: bot.rarity_glow,
          revealMs: bot.rarity_reveal_ms,
          isDuplicate: isDup,
          duplicateCoins: dupCoinsForCard,
        });
      }

      // Marca o pacote como aberto
      this.db.prepare("UPDATE club_bot_packs SET status = 'opened', opened_at = ? WHERE id = ?").run(now, cpId);

      // Credita moedas de cartas repetidas atomicamente
      if (duplicateCoins > 0) {
        const wallet = plain(this.db.prepare('SELECT coins FROM wallets WHERE club_id = ?').get(clubId));
        const newCoins = Number(wallet.coins) + duplicateCoins;
        this.db.prepare('UPDATE wallets SET coins = ?, updated_at = ? WHERE club_id = ?').run(newCoins, now, clubId);
        this.db.prepare(`
          INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
          VALUES (?, 'coins', ?, ?, ?, ?, ?)
        `).run(clubId, duplicateCoins, newCoins, `repetidas_pacote:${packDef.id}`, opId, now);
      }

      // Grava histórico de abertura com operation_id UNIQUE
      const openIns = this.db.prepare(`
        INSERT INTO bot_pack_openings (club_id, operation_id, club_pack_id, pack_id, pack_name, cards_json, new_count, duplicate_coins, opened_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(clubId, opId, cpId, packDef.id, packDef.name, JSON.stringify(cardsReport), newCount, duplicateCoins, now);

      this.db.prepare('UPDATE club_stats SET packs_opened = packs_opened + 1, updated_at = ? WHERE club_id = ?').run(now, clubId);
      this.clubService._grantClubXpInTx(clubId, 60, now);

      return {
        duplicateOperation: false,
        openingId: Number(openIns.lastInsertRowid),
        packId: packDef.id,
        packName: packDef.name,
        cards: cardsReport,
        newCount,
        duplicateCoins,
        openedAt: now,
      };
    });

    this.logger?.info('BOT_PACK_OPENED', `Pacote "${openingResult.packName}" aberto`, {
      clubId,
      openingId: openingResult.openingId,
      newCount: openingResult.newCount,
      duplicateCoins: openingResult.duplicateCoins,
      duplicateOperation: openingResult.duplicateOperation,
    });

    return {
      ...openingResult,
      profile: this.clubService.getActiveProfile(),
      utCards: this.getFullState(),
    };
  }

  toggleFavorite(botCardId) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const row = plain(this.db.prepare('SELECT id, is_favorite FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, String(botCardId)));
    if (!row) throw new Error('Esta carta não está no inventário do clube.');
    const next = row.is_favorite ? 0 : 1;
    this.db.prepare('UPDATE club_bot_inventory SET is_favorite = ? WHERE id = ?').run(next, row.id);
    return { isFavorite: Boolean(next), utCards: this.getFullState() };
  }

  assignBotToSquad(botCardId, slotIndex) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const slot = Number(slotIndex);
    if (!Number.isInteger(slot) || slot < 0 || slot > 2) throw new Error('Posição de elenco inválida (use 0, 1 ou 2).');

    const inv = plain(this.db.prepare('SELECT id FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, String(botCardId)));
    if (!inv) throw new Error('Você precisa possuir esta carta para adicioná-la ao elenco.');

    this.rlutDb.transaction(() => {
      // Libera slot anterior ocupado por outro bot e qualquer slot anterior deste bot
      this.db.prepare('UPDATE club_bot_inventory SET in_squad_slot = NULL WHERE club_id = ? AND in_squad_slot = ?').run(clubId, slot);
      this.db.prepare('UPDATE club_bot_inventory SET in_squad_slot = ? WHERE id = ?').run(slot, inv.id);
    });

    this.logger?.info('BOT_SQUAD_ASSIGN', `Bot ${botCardId} escalado no slot ${slot}`, { clubId, botCardId, slot });
    return { utCards: this.getFullState() };
  }

  removeBotFromSquad(botCardId) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const inv = plain(this.db.prepare('SELECT id, in_squad_slot FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, String(botCardId)));
    if (!inv) throw new Error('Carta não encontrada no inventário.');
    this.db.prepare('UPDATE club_bot_inventory SET in_squad_slot = NULL WHERE id = ?').run(inv.id);
    this.logger?.info('BOT_SQUAD_REMOVE', `Bot ${botCardId} retirado do elenco`, { clubId, botCardId });
    return { utCards: this.getFullState() };
  }

  // ---- Sistema Administrativo (Etapa 3.3 / 3.4 / 3.5 + Playstyles & Overall até 99) ----
  updateBotCard(botCardId, patch = {}) {
    const existing = plain(this.db.prepare('SELECT * FROM bot_cards WHERE id = ?').get(String(botCardId)));
    if (!existing) throw new Error('Carta não encontrada no catálogo.');
    const rarities = this.getRarities();
    const weights = this.getOverallWeights();
    const now = Date.now();

    const version = typeof patch.version === 'string' && patch.version.trim() ? patch.version.trim().slice(0, 24) : existing.version;
    const description = typeof patch.description === 'string' && patch.description.trim() ? patch.description.trim().slice(0, 260) : existing.description;

    const atk = patch.atk !== undefined ? clampAttr(patch.atk, existing.atk) : existing.atk;
    const def = patch.def !== undefined ? clampAttr(patch.def, existing.def) : existing.def;
    const ctl = patch.ctl !== undefined ? clampAttr(patch.ctl, existing.ctl) : existing.ctl;
    const pos = patch.pos !== undefined ? clampAttr(patch.pos, existing.pos) : existing.pos;
    const con = patch.con !== undefined ? clampAttr(patch.con, existing.con) : existing.con;
    const rct = patch.rct !== undefined ? clampAttr(patch.rct, existing.rct) : existing.rct;
    const overall = computeOverall({ atk, def, ctl, pos, con, rct }, weights);

    const rarityId = patch.rarity_id && rarities.some(r => r.id === patch.rarity_id)
      ? patch.rarity_id
      : existing.rarity_id;

    const playstyleBotId = patch.playstyle_bot_id && PLAYSTYLE_MAP[patch.playstyle_bot_id]
      ? patch.playstyle_bot_id
      : (existing.playstyle_bot_id || existing.id);
    const psObj = PLAYSTYLE_MAP[playstyleBotId];
    const playstyleLabel = psObj ? psObj.label : (existing.playstyle_label || null);
    const artAccent = psObj ? psObj.accent : existing.art_accent;
    const artSecondary = psObj ? psObj.secondary : existing.art_secondary;

    const teamObj = patch.team_id ? RLCS_TEAMS.find(t => t.id === patch.team_id) : null;
    const teamId = teamObj ? teamObj.id : existing.team_id;
    const teamName = teamObj ? teamObj.name : existing.team_name;
    const region = teamObj ? teamObj.region : existing.region;
    const position = ['ATA', 'ARM', 'GOL'].includes(patch.position) ? patch.position : (existing.position || 'ATA');

    const attrsChanged = atk !== existing.atk || def !== existing.def || ctl !== existing.ctl || pos !== existing.pos || con !== existing.con || rct !== existing.rct;
    const statsSource = patch.stats_source || (attrsChanged ? 'admin_configured' : existing.stats_source);

    this.db.prepare(`
      UPDATE bot_cards
      SET rarity_id = ?, version = ?, description = ?, atk = ?, def = ?, ctl = ?, pos = ?, con = ?, rct = ?,
          overall = ?, stats_source = ?, playstyle_bot_id = ?, playstyle_label = ?,
          team_id = ?, team_name = ?, region = ?, position = ?,
          art_accent = ?, art_secondary = ?, updated_at = ?
      WHERE id = ?
    `).run(
      rarityId, version, description, atk, def, ctl, pos, con, rct,
      overall, statsSource, playstyleBotId, playstyleLabel,
      teamId, teamName, region, position,
      artAccent, artSecondary, now, existing.id
    );

    this.logger?.info('ADMIN_BOT_UPDATED', `Atributos/Playstyle de ${existing.name} atualizados (OVR ${overall})`, {
      botCardId: existing.id, rarityId, overall, playstyleBotId, statsSource,
    });
    return { utCards: this.getFullState() };
  }

  updateOverallWeights(weightsPatch = {}) {
    const cur = this.getOverallWeights();
    const clampW = (v, fb) => {
      const n = Number(v);
      return Number.isFinite(n) && n >= 0 && n <= 5 ? Number(n.toFixed(2)) : fb;
    };
    const next = {
      w_atk: clampW(weightsPatch.w_atk, cur.w_atk),
      w_def: clampW(weightsPatch.w_def, cur.w_def),
      w_ctl: clampW(weightsPatch.w_ctl, cur.w_ctl),
      w_pos: clampW(weightsPatch.w_pos, cur.w_pos),
      w_con: clampW(weightsPatch.w_con, cur.w_con),
      w_rct: clampW(weightsPatch.w_rct, cur.w_rct),
    };
    if (next.w_atk + next.w_def + next.w_ctl + next.w_pos + next.w_con + next.w_rct <= 0) {
      throw new Error('A soma dos pesos de Overall precisa ser maior que zero.');
    }
    const now = Date.now();
    this.rlutDb.transaction(() => {
      this.db.prepare(`
        UPDATE overall_config
        SET w_atk = ?, w_def = ?, w_ctl = ?, w_pos = ?, w_con = ?, w_rct = ?, updated_at = ?
        WHERE id = 1
      `).run(next.w_atk, next.w_def, next.w_ctl, next.w_pos, next.w_con, next.w_rct, now);

      // Recalcula o Overall de todos os bots de forma transparente
      const bots = this.db.prepare('SELECT id, atk, def, ctl, pos, con, rct FROM bot_cards').all();
      const upd = this.db.prepare('UPDATE bot_cards SET overall = ?, updated_at = ? WHERE id = ?');
      for (const b of bots) {
        upd.run(computeOverall(b, next), now, b.id);
      }
    });
    this.logger?.info('ADMIN_OVERALL_WEIGHTS', 'Pesos do cálculo de Overall atualizados e aplicados ao catálogo', next);
    return { utCards: this.getFullState() };
  }

  updatePackProbabilities(packId, rarityWeights = {}) {
    const pack = plain(this.db.prepare('SELECT * FROM pack_definitions WHERE id = ?').get(String(packId)));
    if (!pack) throw new Error('Pacote não encontrado.');
    const rarities = this.getRarities();
    const cleaned = {};
    let total = 0;
    for (const r of rarities) {
      const v = Math.max(0, Number(rarityWeights[r.id] || 0));
      cleaned[r.id] = Number(v.toFixed(2));
      total += cleaned[r.id];
    }
    if (total <= 0) throw new Error('A soma das probabilidades do pacote precisa ser maior que zero.');

    this.db.prepare('UPDATE pack_definitions SET rarity_weights_json = ?, updated_at = ? WHERE id = ?')
      .run(JSON.stringify(cleaned), Date.now(), pack.id);
    this.logger?.info('ADMIN_PACK_ODDS', `Probabilidades do pacote ${pack.name} atualizadas`, { packId: pack.id, cleaned });
    return { utCards: this.getFullState() };
  }

  addBotCard(payload = {}) {
    const name = String(payload.name || '').trim();
    if (name.length < 2) throw new Error('Informe um nome válido para o novo jogador (mínimo 2 caracteres).');
    const slug = name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const id = `plr-custom-${slug}-${crypto.randomBytes(2).toString('hex')}`;
    const count = this.db.prepare("SELECT COUNT(*) AS c FROM bot_cards WHERE card_type != 'playstyle_engine'").get().c;
    const code = `RLCS-${String(count + 1).padStart(3, '0')}`;
    const rarities = this.getRarities();
    const weights = this.getOverallWeights();
    const stats = {
      atk: clampAttr(payload.atk, 75),
      def: clampAttr(payload.def, 75),
      ctl: clampAttr(payload.ctl, 75),
      pos: clampAttr(payload.pos, 75),
      con: clampAttr(payload.con, 75),
      rct: clampAttr(payload.rct, 75),
    };
    const overall = computeOverall(stats, weights);
    const rarityId = rarities.some(r => r.id === payload.rarity_id) ? payload.rarity_id : rarityForOverall(overall);
    const ps = PLAYSTYLE_MAP[payload.playstyle_bot_id] || PLAYSTYLES[0];
    const team = payload.team_id === 'free-agent'
      ? { id: 'free-agent', name: 'Sem Time', short: 'FA', region: String(payload.region || 'SAM').toUpperCase() }
      : (RLCS_TEAMS.find(t => t.id === payload.team_id) || RLCS_TEAMS[0]);
    const position = ['ATA', 'ARM', 'GOL'].includes(payload.position) ? payload.position : 'ATA';
    const nation = String(payload.nation || 'Brasil').slice(0, 24);
    const nationCode = /^brasil|brazil$/i.test(nation) ? 'BRA' : (/^argentin/i.test(nation) ? 'ARG' : (/^chile/i.test(nation) ? 'CHL' : 'INT'));
    const now = Date.now();
    this.db.prepare(`
      INSERT INTO bot_cards (
        id, code, name, version, rarity_id, description, compatibility_json,
        art_theme, art_accent, art_secondary,
        atk, def, ctl, pos, con, rct, overall, stats_source, is_official, enabled,
        card_type, team_id, team_name, region, nation, nation_code, position,
        playstyle_bot_id, playstyle_label, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'admin_configured', 0, 1, 'player', ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `).run(
      id, code, name.slice(0, 28), String(payload.version || team.short || 'PRO').slice(0, 24), rarityId,
      String(payload.description || `Jogador ${name} (${team.name}) · Playstyle ${ps.label} (${ps.botName}).`).slice(0, 260),
      JSON.stringify(DEFAULT_COMPATIBILITY),
      team.id, ps.accent, ps.secondary,
      stats.atk, stats.def, stats.ctl, stats.pos, stats.con, stats.rct, overall,
      team.id, team.name, team.region, nation, nationCode, position, ps.botCardId, ps.label, now, now
    );
    this.logger?.info('ADMIN_BOT_ADDED', `Novo jogador "${name}" (${code}) adicionado ao catálogo`, { id, code, rarityId, overall, playstyle: ps.botCardId });
    return { botId: id, code, utCards: this.getFullState() };
  }

  addRarity(payload = {}) {
    const name = String(payload.name || '').trim();
    if (name.length < 2) throw new Error('Nome da raridade inválido.');
    const id = String(payload.id || name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-'));
    if (this.db.prepare('SELECT id FROM rarities WHERE id = ?').get(id)) {
      throw new Error('Já existe uma raridade com este identificador.');
    }
    const maxTier = this.db.prepare('SELECT MAX(tier_order) AS m FROM rarities').get().m || 6;
    const accent = /^#[0-9a-fA-F]{6}$/.test(String(payload.accent_color || '')) ? payload.accent_color : '#2fe0d2';
    this.db.prepare(`
      INSERT INTO rarities (id, name, tier_order, template_class, accent_color, glow_color, badge_label, reveal_ms, duplicate_coins)
      VALUES (?, ?, ?, 'r-especial', ?, ?, ?, 1100, ?)
    `).run(id, name.slice(0, 24), Number(payload.tier_order) || (maxTier + 1), accent, 'rgba(47,224,210,0.75)', name.toUpperCase().slice(0, 14), Math.max(100, Number(payload.duplicate_coins) || 1500));
    this.logger?.info('ADMIN_RARITY_ADDED', `Nova raridade "${name}" adicionada`, { id });
    return { id, utCards: this.getFullState() };
  }

  // ---- Mercado de Transferências, DME (SBC), Evoluções e Recompensas RLCS ----
  buyMarketCard({ botCardId, operationId } = {}) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const cardId = String(botCardId || '');
    const opId = String(operationId || crypto.randomUUID());

    const card = plain(this.db.prepare(`
      SELECT * FROM bot_cards WHERE id = ? AND enabled = 1 AND card_type != 'playstyle_engine'
    `).get(cardId));
    if (!card) throw new Error('Jogador RLCS não encontrado no mercado.');

    const price = computeMarketPrice(card.overall, card.rarity_id);
    const now = Date.now();

    const result = this.rlutDb.transaction(() => {
      const ownedRow = this.db.prepare('SELECT id FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, cardId);
      if (ownedRow) throw new Error('Este jogador já está no seu clube.');

      const wallet = plain(this.db.prepare('SELECT coins FROM wallets WHERE club_id = ?').get(clubId));
      const balance = Number(wallet?.coins || 0);
      if (balance < price) throw new Error(`Moedas insuficientes (necessário ${price}, saldo ${balance}).`);

      const newBalance = balance - price;
      this.db.prepare('UPDATE wallets SET coins = ?, updated_at = ? WHERE club_id = ?').run(newBalance, now, clubId);
      this.db.prepare(`
        INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, 'coins', ?, ?, ?, ?, ?)
      `).run(clubId, -price, newBalance, `mercado_compra:${cardId}`, opId, now);

      this.db.prepare(`
        INSERT INTO club_bot_inventory (club_id, bot_card_id, acquired_at, source, is_favorite, in_squad_slot)
        VALUES (?, ?, ?, 'market', 0, NULL)
      `).run(clubId, cardId, now);

      this.clubService._grantClubXpInTx(clubId, 30, now);
      return { botCardId: cardId, cardName: card.name, price, newBalance };
    });

    this.logger?.info('MARKET_CARD_BOUGHT', `Jogador ${card.name} comprado no Mercado`, { clubId, cardId, price });
    return {
      ...result,
      profile: this.clubService.getActiveProfile(),
      utCards: this.getFullState(),
    };
  }

  completeSbcReward({ sbcId, submittedBotIds = [], reward = {}, operationId } = {}) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const opId = String(operationId || crypto.randomUUID());
    const ids = [...new Set((submittedBotIds || []).map(String).filter(Boolean))];
    if (ids.length !== 3) throw new Error('Um DME exige exatamente 3 jogadores do seu clube.');

    const now = Date.now();
    const res = this.rlutDb.transaction(() => {
      // Verifica posse e protege jogadores escalados em elencos ativos
      const inSquadRows = this.db.prepare(`
        SELECT DISTINCT m.bot_card_id
        FROM bot_squad_members m
        JOIN bot_squads s ON s.id = m.squad_id
        WHERE s.club_id = ?
      `).all(clubId).map(r => r.bot_card_id);
      const lockedSet = new Set(inSquadRows);

      for (const id of ids) {
        const inv = plain(this.db.prepare('SELECT id, in_squad_slot FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, id));
        if (!inv) throw new Error('Um dos jogadores selecionados não está no seu inventário.');
        if (lockedSet.has(id) || (inv.in_squad_slot !== null && inv.in_squad_slot !== undefined)) {
          throw new Error('Retire o jogador do elenco ativo antes de enviá-lo em um DME.');
        }
      }

      const delInv = this.db.prepare('DELETE FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?');
      for (const id of ids) delInv.run(clubId, id);

      const grantSummary = this._grantRewardInTx(clubId, reward, `sbc:${String(sbcId || 'dme')}`, opId, now);
      this.clubService._grantClubXpInTx(clubId, 100, now);
      return grantSummary;
    });

    this.logger?.info('SBC_COMPLETED', `DME "${sbcId}" concluído`, { clubId, sbcId, submittedBotIds: ids, res });
    return {
      sbcId,
      ...res,
      profile: this.clubService.getActiveProfile(),
      utCards: this.getFullState(),
    };
  }

  grantReward({ reward = {}, source = 'reward', operationId } = {}) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const opId = String(operationId || crypto.randomUUID());
    const now = Date.now();
    const res = this.rlutDb.transaction(() => {
      const out = this._grantRewardInTx(clubId, reward, String(source || 'reward'), opId, now);
      this.clubService._grantClubXpInTx(clubId, 40, now);
      return out;
    });
    return {
      ...res,
      profile: this.clubService.getActiveProfile(),
      utCards: this.getFullState(),
    };
  }

  _grantRewardInTx(clubId, reward, source, opId, now) {
    let duplicateCoins = 0;
    let grantedPackId = null;
    let grantedPlayerId = null;
    let coinsAdded = 0;
    let pointsAdded = 0;

    if (reward?.botPackId) {
      const pk = plain(this.db.prepare('SELECT id FROM pack_definitions WHERE id = ?').get(String(reward.botPackId)));
      if (pk) {
        this.db.prepare(`
          INSERT OR IGNORE INTO club_bot_packs (club_id, pack_id, status, source, purchase_op_id, acquired_at, opened_at)
          VALUES (?, ?, 'unopened', ?, ?, ?, NULL)
        `).run(clubId, pk.id, source, opId, now);
        grantedPackId = pk.id;
      }
    }

    if (reward?.playerId) {
      const pid = String(reward.playerId);
      const card = plain(this.db.prepare(`
        SELECT b.id, r.duplicate_coins
        FROM bot_cards b
        JOIN rarities r ON r.id = b.rarity_id
        WHERE b.id = ? AND b.enabled = 1 AND b.card_type != 'playstyle_engine'
      `).get(pid));
      if (card) {
        const has = this.db.prepare('SELECT id FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, pid);
        if (has) {
          duplicateCoins += Number(card.duplicate_coins || 1500);
        } else {
          this.db.prepare(`
            INSERT INTO club_bot_inventory (club_id, bot_card_id, acquired_at, source, is_favorite, in_squad_slot)
            VALUES (?, ?, ?, ?, 0, NULL)
          `).run(clubId, pid, now, source);
          grantedPlayerId = pid;
        }
      }
    }

    const totalCoins = Math.max(0, Math.round(Number(reward?.coins || 0))) + duplicateCoins;
    if (totalCoins > 0) {
      const w = plain(this.db.prepare('SELECT coins FROM wallets WHERE club_id = ?').get(clubId));
      const nextCoins = Number(w?.coins || 0) + totalCoins;
      this.db.prepare('UPDATE wallets SET coins = ?, updated_at = ? WHERE club_id = ?').run(nextCoins, now, clubId);
      this.db.prepare(`
        INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, 'coins', ?, ?, ?, ?, ?)
      `).run(clubId, totalCoins, nextCoins, `recompensa:${source}`, opId, now);
      coinsAdded = totalCoins;
    }

    const totalPoints = Math.max(0, Math.round(Number(reward?.points || 0)));
    if (totalPoints > 0) {
      const w = plain(this.db.prepare('SELECT points FROM wallets WHERE club_id = ?').get(clubId));
      const nextPts = Number(w?.points || 0) + totalPoints;
      this.db.prepare('UPDATE wallets SET points = ?, updated_at = ? WHERE club_id = ?').run(nextPts, now, clubId);
      this.db.prepare(`
        INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, 'points', ?, ?, ?, ?, ?)
      `).run(clubId, totalPoints, nextPts, `recompensa:${source}`, opId, now);
      pointsAdded = totalPoints;
    }

    return { grantedPackId, grantedPlayerId, duplicateCoins, coinsAdded, pointsAdded };
  }

  applyEvolutionBoost({ botCardId, statDeltas = {}, overallDelta = 1, maxOverall = 89 } = {}) {
    const profile = this._requireActiveClub();
    const clubId = profile.club.id;
    const cardId = String(botCardId || '');
    const inv = this.db.prepare('SELECT id FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, cardId);
    if (!inv) throw new Error('Você precisa possuir este jogador para evoluí-lo.');

    const existing = plain(this.db.prepare('SELECT * FROM bot_cards WHERE id = ?').get(cardId));
    if (!existing) throw new Error('Jogador não encontrado no catálogo.');

    const rarities = this.getRarities();
    const rarMap = Object.fromEntries(rarities.map(r => [r.id, r]));
    const weights = this.getOverallWeights();
    // Limite rígido estilo FC 26 Ultimate Team: nenhuma evolução passa do teto definido (máximo absoluto 92)
    const cap = Math.min(92, clampAttr(maxOverall, 89));
    if (existing.overall >= cap) {
      throw new Error(`${existing.name} já atingiu o teto máximo desta evolução (GER ${cap}).`);
    }
    const statCap = Math.min(93, cap + 2);
    const maxStepOvr = Math.min(2, Math.max(1, Math.round(Number(overallDelta || 1))));
    const now = Date.now();

    const bumpStat = (cur, d) => {
      const add = Math.max(0, Math.min(3, Math.round(Number(d || 0))));
      return Math.min(statCap, clampAttr(cur + add, cur));
    };
    const atk = bumpStat(existing.atk, statDeltas.atk);
    const def = bumpStat(existing.def, statDeltas.def);
    const ctl = bumpStat(existing.ctl, statDeltas.ctl);
    const pos = bumpStat(existing.pos, statDeltas.pos);
    const con = bumpStat(existing.con, statDeltas.con);
    const rct = bumpStat(existing.rct, statDeltas.rct);

    const calcOvr = computeOverall({ atk, def, ctl, pos, con, rct }, weights);
    const stepTarget = Math.min(cap, existing.overall + maxStepOvr);
    const newOverall = Math.max(existing.overall, Math.min(cap, Math.min(stepTarget, Math.max(calcOvr, existing.overall + 1))));

    const suggestedRar = rarityForOverall(newOverall);
    const curTier = rarMap[existing.rarity_id]?.tier_order || 1;
    const nextTier = rarMap[suggestedRar]?.tier_order || 1;
    const newRarityId = nextTier > curTier ? suggestedRar : existing.rarity_id;

    this.rlutDb.transaction(() => {
      this.db.prepare(`
        UPDATE bot_cards
        SET atk = ?, def = ?, ctl = ?, pos = ?, con = ?, rct = ?,
            overall = ?, rarity_id = ?, stats_source = 'evolution_upgraded', updated_at = ?
        WHERE id = ?
      `).run(atk, def, ctl, pos, con, rct, newOverall, newRarityId, now, cardId);
      this.clubService._grantClubXpInTx(clubId, 50, now);
    });

    this.logger?.info('EVO_APPLIED', `Evolução aplicada em ${existing.name} (${existing.overall} -> ${newOverall})`, {
      clubId, cardId, oldOverall: existing.overall, newOverall, newRarityId,
    });
    return {
      botCardId: cardId,
      oldOverall: existing.overall,
      newOverall,
      newRarityId,
      profile: this.clubService.getActiveProfile(),
      utCards: this.getFullState(),
    };
  }
}

module.exports = {
  CardPackService,
  OFFICIAL_BOTS,
  PLAYSTYLES,
  PLAYSTYLE_MAP,
  RLCS_TEAMS,
  WORLD_CLUBS,
  RLCS_PRO_PLAYERS,
  STARTER_PLAYER_IDS,
  DEFAULT_RARITIES,
  DEFAULT_PACKS,
  computeOverall,
  rarityForOverall,
};
