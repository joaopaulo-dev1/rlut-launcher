'use strict';
const fs = require('fs');
const path = require('path');
const { DatabaseSync } = require('node:sqlite');

const SCHEMA_SQL_V1 = `
CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  applied_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  uid TEXT NOT NULL UNIQUE,
  username TEXT NOT NULL UNIQUE,
  display_name TEXT NOT NULL,
  avatar_hue INTEGER NOT NULL DEFAULT 195,
  is_active INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  last_login_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS clubs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  short_tag TEXT NOT NULL,
  crest_style TEXT NOT NULL DEFAULT 'shield',
  primary_color TEXT NOT NULL DEFAULT '#2fe0d2',
  secondary_color TEXT NOT NULL DEFAULT '#1a3a8a',
  level INTEGER NOT NULL DEFAULT 1 CHECK(level >= 1),
  xp INTEGER NOT NULL DEFAULT 0 CHECK(xp >= 0),
  founded_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS wallets (
  club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
  coins INTEGER NOT NULL DEFAULT 10000 CHECK(coins >= 0),
  points INTEGER NOT NULL DEFAULT 150 CHECK(points >= 0),
  tokens INTEGER NOT NULL DEFAULT 0 CHECK(tokens >= 0),
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS wallet_transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  currency TEXT NOT NULL CHECK(currency IN ('coins', 'points', 'tokens')),
  delta INTEGER NOT NULL,
  balance_after INTEGER NOT NULL,
  reason TEXT NOT NULL,
  ref_id TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS cards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  role TEXT NOT NULL,
  rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 99),
  quality TEXT NOT NULL,
  rarity TEXT NOT NULL DEFAULT 'comum',
  rare INTEGER NOT NULL DEFAULT 0,
  region TEXT NOT NULL,
  league TEXT NOT NULL,
  team TEXT NOT NULL,
  car TEXT NOT NULL,
  hue INTEGER NOT NULL DEFAULT 200,
  price INTEGER NOT NULL DEFAULT 150,
  stat_spd INTEGER NOT NULL,
  stat_sho INTEGER NOT NULL,
  stat_pas INTEGER NOT NULL,
  stat_def INTEGER NOT NULL,
  stat_aer INTEGER NOT NULL,
  stat_bst INTEGER NOT NULL,
  card_kind TEXT NOT NULL DEFAULT 'legacy',
  metadata_json TEXT NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  card_id TEXT NOT NULL REFERENCES cards(id) ON DELETE RESTRICT,
  acquired_at INTEGER NOT NULL,
  untradeable INTEGER NOT NULL DEFAULT 0,
  is_loan INTEGER NOT NULL DEFAULT 0,
  boost_rating INTEGER NOT NULL DEFAULT 0,
  boost_stats_json TEXT NOT NULL DEFAULT '{}',
  source TEXT NOT NULL DEFAULT 'starter',
  UNIQUE(club_id, card_id)
);

CREATE TABLE IF NOT EXISTS squads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  formation TEXT NOT NULL DEFAULT '1-1-1',
  is_active INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS squad_slots (
  squad_id INTEGER NOT NULL REFERENCES squads(id) ON DELETE CASCADE,
  slot_index INTEGER NOT NULL CHECK(slot_index >= 0 AND slot_index <= 10),
  slot_role TEXT NOT NULL,
  inventory_id INTEGER NOT NULL REFERENCES inventory(id) ON DELETE CASCADE,
  PRIMARY KEY(squad_id, slot_index),
  UNIQUE(squad_id, inventory_id)
);

CREATE TABLE IF NOT EXISTS club_packs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  pack_code TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'unopened' CHECK(status IN ('unopened', 'opened')),
  source TEXT NOT NULL DEFAULT 'store',
  acquired_at INTEGER NOT NULL,
  opened_at INTEGER
);

CREATE TABLE IF NOT EXISTS pack_openings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  club_pack_id INTEGER REFERENCES club_packs(id) ON DELETE SET NULL,
  pack_code TEXT NOT NULL,
  cards_json TEXT NOT NULL,
  duplicate_coins INTEGER NOT NULL DEFAULT 0,
  opened_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS match_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  mode_id TEXT NOT NULL,
  mode_name TEXT NOT NULL,
  launch_method TEXT,
  pid INTEGER,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  duration_ms INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'completed',
  result TEXT NOT NULL DEFAULT 'session',
  goals_for INTEGER,
  goals_against INTEGER,
  notes TEXT
);

CREATE TABLE IF NOT EXISTS club_stats (
  club_id INTEGER PRIMARY KEY REFERENCES clubs(id) ON DELETE CASCADE,
  matches_played INTEGER NOT NULL DEFAULT 0,
  wins INTEGER NOT NULL DEFAULT 0,
  draws INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  goals_for INTEGER NOT NULL DEFAULT 0,
  goals_against INTEGER NOT NULL DEFAULT 0,
  saves INTEGER NOT NULL DEFAULT 0,
  assists INTEGER NOT NULL DEFAULT 0,
  packs_opened INTEGER NOT NULL DEFAULT 0,
  launch_sessions INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS user_settings (
  user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  settings_json TEXT NOT NULL DEFAULT '{}',
  stadium_json TEXT NOT NULL DEFAULT '{}',
  remaining_json TEXT NOT NULL DEFAULT '{}',
  trade_list_json TEXT NOT NULL DEFAULT '[]',
  targets_json TEXT NOT NULL DEFAULT '[]',
  claimed_json TEXT NOT NULL DEFAULT '{}',
  sbc_done_json TEXT NOT NULL DEFAULT '{}',
  season_json TEXT NOT NULL DEFAULT '{}',
  evo_active_json TEXT NOT NULL DEFAULT '[]',
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_inventory_club ON inventory(club_id);
CREATE INDEX IF NOT EXISTS idx_squads_club_active ON squads(club_id, is_active);
CREATE INDEX IF NOT EXISTS idx_club_packs_club_status ON club_packs(club_id, status);
CREATE INDEX IF NOT EXISTS idx_match_history_club_time ON match_history(club_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_wallet_tx_club_time ON wallet_transactions(club_id, created_at DESC);
`;

const SCHEMA_SQL_V2 = `
CREATE TABLE IF NOT EXISTS rarities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  tier_order INTEGER NOT NULL,
  template_class TEXT NOT NULL,
  accent_color TEXT NOT NULL,
  glow_color TEXT NOT NULL,
  badge_label TEXT NOT NULL,
  reveal_ms INTEGER NOT NULL DEFAULT 600,
  duplicate_coins INTEGER NOT NULL DEFAULT 300 CHECK(duplicate_coins >= 0)
);

CREATE TABLE IF NOT EXISTS overall_config (
  id INTEGER PRIMARY KEY CHECK(id = 1),
  w_atk REAL NOT NULL DEFAULT 1.0,
  w_def REAL NOT NULL DEFAULT 1.0,
  w_ctl REAL NOT NULL DEFAULT 1.0,
  w_pos REAL NOT NULL DEFAULT 1.0,
  w_con REAL NOT NULL DEFAULT 1.0,
  w_rct REAL NOT NULL DEFAULT 1.0,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_cards (
  id TEXT PRIMARY KEY,
  code TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  version TEXT NOT NULL,
  rarity_id TEXT NOT NULL REFERENCES rarities(id) ON DELETE RESTRICT,
  description TEXT NOT NULL,
  compatibility_json TEXT NOT NULL DEFAULT '{}',
  art_theme TEXT NOT NULL DEFAULT 'cyan',
  art_accent TEXT NOT NULL DEFAULT '#2fe0d2',
  art_secondary TEXT NOT NULL DEFAULT '#142444',
  atk INTEGER NOT NULL DEFAULT 50 CHECK(atk BETWEEN 1 AND 99),
  def INTEGER NOT NULL DEFAULT 50 CHECK(def BETWEEN 1 AND 99),
  ctl INTEGER NOT NULL DEFAULT 50 CHECK(ctl BETWEEN 1 AND 99),
  pos INTEGER NOT NULL DEFAULT 50 CHECK(pos BETWEEN 1 AND 99),
  con INTEGER NOT NULL DEFAULT 50 CHECK(con BETWEEN 1 AND 99),
  rct INTEGER NOT NULL DEFAULT 50 CHECK(rct BETWEEN 1 AND 99),
  overall INTEGER NOT NULL DEFAULT 50 CHECK(overall BETWEEN 1 AND 99),
  stats_source TEXT NOT NULL DEFAULT 'default_uncalibrated',
  is_official INTEGER NOT NULL DEFAULT 1,
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS pack_definitions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('basico', 'especial', 'premium')),
  description TEXT NOT NULL,
  coins_price INTEGER NOT NULL CHECK(coins_price >= 0),
  points_price INTEGER NOT NULL DEFAULT 0 CHECK(points_price >= 0),
  card_count INTEGER NOT NULL CHECK(card_count >= 1 AND card_count <= 20),
  guaranteed_min_rarity TEXT REFERENCES rarities(id) ON DELETE SET NULL,
  rarity_weights_json TEXT NOT NULL,
  tier_visual TEXT NOT NULL DEFAULT 'gold',
  sort_order INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS club_bot_inventory (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  bot_card_id TEXT NOT NULL REFERENCES bot_cards(id) ON DELETE RESTRICT,
  acquired_at INTEGER NOT NULL,
  source TEXT NOT NULL DEFAULT 'starter',
  is_favorite INTEGER NOT NULL DEFAULT 0,
  in_squad_slot INTEGER CHECK(in_squad_slot IS NULL OR (in_squad_slot >= 0 AND in_squad_slot <= 5)),
  UNIQUE(club_id, bot_card_id)
);

CREATE TABLE IF NOT EXISTS club_bot_packs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  pack_id TEXT NOT NULL REFERENCES pack_definitions(id) ON DELETE RESTRICT,
  status TEXT NOT NULL DEFAULT 'unopened' CHECK(status IN ('unopened', 'opened')),
  source TEXT NOT NULL DEFAULT 'store',
  purchase_op_id TEXT UNIQUE,
  acquired_at INTEGER NOT NULL,
  opened_at INTEGER
);

CREATE TABLE IF NOT EXISTS bot_pack_openings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  operation_id TEXT NOT NULL UNIQUE,
  club_pack_id INTEGER REFERENCES club_bot_packs(id) ON DELETE SET NULL,
  pack_id TEXT NOT NULL REFERENCES pack_definitions(id) ON DELETE RESTRICT,
  pack_name TEXT NOT NULL,
  cards_json TEXT NOT NULL,
  new_count INTEGER NOT NULL DEFAULT 0,
  duplicate_coins INTEGER NOT NULL DEFAULT 0,
  opened_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_bot_cards_rarity ON bot_cards(rarity_id);
CREATE INDEX IF NOT EXISTS idx_club_bot_inv_club ON club_bot_inventory(club_id);
CREATE INDEX IF NOT EXISTS idx_club_bot_packs_club ON club_bot_packs(club_id, status);
CREATE INDEX IF NOT EXISTS idx_bot_openings_club ON bot_pack_openings(club_id, opened_at DESC);
`;

const SCHEMA_SQL_V3 = `
CREATE TABLE IF NOT EXISTS bot_squads (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  club_id INTEGER NOT NULL REFERENCES clubs(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  formation TEXT NOT NULL DEFAULT '1-1-1',
  is_primary INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS bot_squad_members (
  squad_id INTEGER NOT NULL REFERENCES bot_squads(id) ON DELETE CASCADE,
  role_type TEXT NOT NULL CHECK(role_type IN ('starter', 'bench')),
  slot_index INTEGER NOT NULL CHECK(slot_index >= 0 AND slot_index <= 6),
  bot_card_id TEXT NOT NULL REFERENCES bot_cards(id) ON DELETE CASCADE,
  PRIMARY KEY(squad_id, role_type, slot_index),
  UNIQUE(squad_id, bot_card_id)
);

CREATE INDEX IF NOT EXISTS idx_bot_squads_club ON bot_squads(club_id, is_primary DESC);
CREATE INDEX IF NOT EXISTS idx_bot_squad_members_squad ON bot_squad_members(squad_id);
`;

class RlutDatabase {
  constructor(dbPath, logger) {
    this.dbPath = dbPath;
    this.logger = logger;
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    this.db = new DatabaseSync(dbPath);
    this.db.exec('PRAGMA foreign_keys = ON;');
    this.db.exec('PRAGMA journal_mode = WAL;');
    this.db.exec('PRAGMA synchronous = NORMAL;');
    this._migrate();
  }

  _migrate() {
    this.db.exec('CREATE TABLE IF NOT EXISTS schema_migrations (version INTEGER PRIMARY KEY, applied_at INTEGER NOT NULL);');
    const row = this.db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
    const currentVersion = Number(row?.v || 0);
    if (currentVersion < 1) {
      this.transaction(() => {
        this.db.exec(SCHEMA_SQL_V1);
        this.db.prepare('INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(1, Date.now());
      });
      this.logger?.info('DB_MIGRATE', 'Schema SQLite v1 aplicado com sucesso', { dbPath: this.dbPath });
    }
    if (currentVersion < 2) {
      this.transaction(() => {
        this.db.exec(SCHEMA_SQL_V2);
        this.db.prepare('INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(2, Date.now());
      });
      this.logger?.info('DB_MIGRATE', 'Schema SQLite v2 (Bots RLBot, Raridades, Pacotes e Inventário) aplicado', { dbPath: this.dbPath });
    }
    if (currentVersion < 3) {
      this.transaction(() => {
        this.db.exec(SCHEMA_SQL_V3);
        this.db.prepare('INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(3, Date.now());
      });
      this.logger?.info('DB_MIGRATE', 'Schema SQLite v3 (Múltiplos Elencos e Reservas RLBot) aplicado', { dbPath: this.dbPath });
    }
    if (currentVersion < 4) {
      this.transaction(() => {
        const cols = new Set(this.db.prepare('PRAGMA table_info(bot_cards)').all().map(c => c.name));
        const addCol = (name, def) => {
          if (!cols.has(name)) this.db.exec(`ALTER TABLE bot_cards ADD COLUMN ${name} ${def};`);
        };
        addCol('card_type', "TEXT NOT NULL DEFAULT 'player'");
        addCol('team_id', 'TEXT');
        addCol('team_name', 'TEXT');
        addCol('region', 'TEXT');
        addCol('nation', 'TEXT');
        addCol('nation_code', 'TEXT');
        addCol('position', "TEXT NOT NULL DEFAULT 'ATA'");
        addCol('playstyle_bot_id', 'TEXT');
        addCol('playstyle_label', 'TEXT');
        this.db.exec('CREATE INDEX IF NOT EXISTS idx_bot_cards_team ON bot_cards(team_id);');
        this.db.exec('CREATE INDEX IF NOT EXISTS idx_bot_cards_playstyle ON bot_cards(playstyle_bot_id);');
        this.db.prepare('INSERT OR REPLACE INTO schema_migrations (version, applied_at) VALUES (?, ?)').run(4, Date.now());
      });
      this.logger?.info('DB_MIGRATE', 'Schema SQLite v4 (Jogadores RLCS + Playstyles RLBot + Overall 99) aplicado', { dbPath: this.dbPath });
    }
  }

  transaction(fn) {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const result = fn(this.db);
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      try { this.db.exec('ROLLBACK'); } catch { /* ignore */ }
      throw err;
    }
  }

  close() {
    try {
      this.db.close();
    } catch {
      // ignore close error
    }
  }
}

module.exports = { RlutDatabase };
