'use strict';
const crypto = require('crypto');

const VALID_CREST_STYLES = ['shield', 'hex', 'wing', 'crown', 'turbo', 'diamond'];
const VALID_TEAM_LOGOS = [
  // SAM
  'furia', 'team-secret', 'mibr', 'pain-gaming', 'kru-esports', 'w7m', 'nip',
  // NA
  'g2-esports', 'nrg', 'geng', 'spacestation', 'complexity', 'cloud9', 'shopify-rebellion',
  // EU
  'vitality', 'karmine-corp', 'team-bds', 'gentle-mates', 'team-liquid', 'dignitas', 'moist',
];
const isValidCrestStyle = s => typeof s === 'string' && (
  VALID_CREST_STYLES.includes(s) ||
  (s.startsWith('team:') && VALID_TEAM_LOGOS.includes(s.slice(5)))
);
const SLOT_ROLES = ['ST', 'PL', 'GK'];
const XP_PER_LEVEL = 1000;

function plain(row) {
  return row ? { ...row } : null;
}

function safeJsonParse(str, fallback) {
  try {
    const v = JSON.parse(str);
    return v == null ? fallback : v;
  } catch {
    return fallback;
  }
}

function sanitizeColor(hex, fallback) {
  return typeof hex === 'string' && /^#[0-9a-fA-F]{6}$/.test(hex.trim()) ? hex.trim().toLowerCase() : fallback;
}

function sanitizeClubName(name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  if (clean.length < 2) throw new Error('O nome do clube precisa ter pelo menos 2 caracteres.');
  if (clean.length > 28) return clean.slice(0, 28);
  return clean;
}

function sanitizeDisplayName(name) {
  const clean = String(name || '').replace(/\s+/g, ' ').trim();
  if (clean.length < 2) throw new Error('O nome do jogador precisa ter pelo menos 2 caracteres.');
  if (clean.length > 24) return clean.slice(0, 24);
  return clean;
}

function sanitizeTag(tag, fallbackName) {
  const raw = String(tag || '').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  if (raw.length >= 2) return raw.slice(0, 4);
  const fromName = String(fallbackName || 'RLU').replace(/[^a-zA-Z0-9]/g, '').toUpperCase();
  return (fromName + 'RLU').slice(0, 3);
}

function slugUsername(displayName) {
  const base = String(displayName || 'player')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '')
    .slice(0, 14) || 'player';
  return `${base}_${crypto.randomBytes(3).toString('hex')}`;
}

class ClubService {
  constructor(rlutDb, logger) {
    this.rlutDb = rlutDb;
    this.db = rlutDb.db;
    this.logger = logger;
  }

  seedCards(cardsList = []) {
    if (!Array.isArray(cardsList) || cardsList.length === 0) return 0;
    let count = 0;
    this.rlutDb.transaction(() => {
      const stmt = this.db.prepare(`
        INSERT INTO cards (
          id, name, role, rating, quality, rarity, rare, region, league, team, car, hue, price,
          stat_spd, stat_sho, stat_pas, stat_def, stat_aer, stat_bst, card_kind, metadata_json
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name,
          role = excluded.role,
          rating = excluded.rating,
          quality = excluded.quality,
          rare = excluded.rare,
          region = excluded.region,
          league = excluded.league,
          team = excluded.team,
          car = excluded.car,
          hue = excluded.hue,
          price = excluded.price,
          stat_spd = excluded.stat_spd,
          stat_sho = excluded.stat_sho,
          stat_pas = excluded.stat_pas,
          stat_def = excluded.stat_def,
          stat_aer = excluded.stat_aer,
          stat_bst = excluded.stat_bst
      `);
      for (const c of cardsList) {
        if (!c || !c.id || !c.name) continue;
        const s = c.s || {};
        const rarity = c.quality === 'special' ? 'especial' : c.quality === 'gold' && c.rare ? 'epica' : c.rare ? 'rara' : 'comum';
        stmt.run(
          String(c.id),
          String(c.name),
          String(c.role || 'ST'),
          Math.max(1, Math.min(99, Math.round(Number(c.rating) || 60))),
          String(c.quality || 'bronze'),
          rarity,
          c.rare ? 1 : 0,
          String(c.region || 'América do Sul'),
          String(c.league || 'Liga Academia'),
          String(c.team || 'RLUT'),
          String(c.car || 'Octane'),
          Math.round(Number(c.hue) || 200),
          Math.max(50, Math.round(Number(c.price) || 150)),
          Math.max(1, Math.min(99, Math.round(Number(s.spd) || 60))),
          Math.max(1, Math.min(99, Math.round(Number(s.sho) || 60))),
          Math.max(1, Math.min(99, Math.round(Number(s.pas) || 60))),
          Math.max(1, Math.min(99, Math.round(Number(s.def) || 60))),
          Math.max(1, Math.min(99, Math.round(Number(s.aer) || 60))),
          Math.max(1, Math.min(99, Math.round(Number(s.bst) || 60))),
          String(c.cardKind || 'legacy'),
          JSON.stringify(c.metadata || {})
        );
        count++;
      }
    });
    return count;
  }

  _computeSquadOverall(clubId) {
    const activeSquad = this.db.prepare('SELECT id FROM squads WHERE club_id = ? AND is_active = 1 LIMIT 1').get(clubId);
    if (!activeSquad) return 0;
    const rows = this.db.prepare(`
      SELECT c.rating, i.boost_rating
      FROM squad_slots ss
      JOIN inventory i ON i.id = ss.inventory_id
      JOIN cards c ON c.id = i.card_id
      WHERE ss.squad_id = ?
      ORDER BY ss.slot_index ASC
    `).all(activeSquad.id);
    if (!rows.length) return 0;
    const sum = rows.reduce((acc, r) => acc + Math.min(99, Number(r.rating) + Number(r.boost_rating || 0)), 0);
    return Math.round(sum / rows.length);
  }

  listUsers() {
    const rows = this.db.prepare(`
      SELECT
        u.id AS userId,
        u.uid,
        u.username,
        u.display_name AS displayName,
        u.avatar_hue AS avatarHue,
        u.is_active AS isActive,
        u.created_at AS createdAt,
        u.last_login_at AS lastLoginAt,
        c.id AS clubId,
        c.name AS clubName,
        c.short_tag AS shortTag,
        c.crest_style AS crestStyle,
        c.primary_color AS primaryColor,
        c.secondary_color AS secondaryColor,
        c.level,
        c.xp,
        c.founded_at AS foundedAt,
        w.coins,
        w.points,
        (SELECT COUNT(*) FROM inventory i WHERE i.club_id = c.id) AS cardCount
      FROM users u
      JOIN clubs c ON c.user_id = u.id
      JOIN wallets w ON w.club_id = c.id
      ORDER BY u.is_active DESC, u.last_login_at DESC, u.id ASC
    `).all();

    return rows.map(r => {
      const obj = plain(r);
      obj.isActive = Boolean(obj.isActive);
      obj.squadOverall = this._computeSquadOverall(obj.clubId);
      return obj;
    });
  }

  _getActiveUserRow() {
    let row = this.db.prepare('SELECT * FROM users WHERE is_active = 1 LIMIT 1').get();
    if (!row) {
      row = this.db.prepare('SELECT * FROM users ORDER BY last_login_at DESC, id ASC LIMIT 1').get();
      if (row) {
        this.db.prepare('UPDATE users SET is_active = 1 WHERE id = ?').run(row.id);
        row.is_active = 1;
      }
    }
    return plain(row);
  }

  getActiveProfile() {
    const user = this._getActiveUserRow();
    if (!user) return null;

    const club = plain(this.db.prepare('SELECT * FROM clubs WHERE user_id = ?').get(user.id));
    if (!club) return null;

    const wallet = plain(this.db.prepare('SELECT * FROM wallets WHERE club_id = ?').get(club.id));
    const stats = plain(this.db.prepare('SELECT * FROM club_stats WHERE club_id = ?').get(club.id));
    const settingsRow = plain(this.db.prepare('SELECT * FROM user_settings WHERE user_id = ?').get(user.id));

    const invRows = this.db.prepare(`
      SELECT
        i.id AS inventoryId,
        i.card_id AS id,
        i.acquired_at AS acquired,
        i.untradeable,
        i.is_loan AS loan,
        i.boost_rating AS boostRating,
        i.boost_stats_json AS boostStatsJson,
        i.source,
        c.rating
      FROM inventory i
      JOIN cards c ON c.id = i.card_id
      WHERE i.club_id = ?
      ORDER BY i.acquired_at DESC, i.id ASC
    `).all(club.id);

    const inventory = [];
    const boost = {};
    for (const r of invRows) {
      inventory.push({
        inventoryId: r.inventoryId,
        id: r.id,
        acquired: r.acquired,
        untradeable: Boolean(r.untradeable),
        loan: Boolean(r.loan),
        source: r.source,
      });
      const bStats = safeJsonParse(r.boostStatsJson, {});
      if (Number(r.boostRating) > 0 || Object.keys(bStats).length > 0) {
        boost[r.id] = { r: Number(r.boostRating) || 0, s: bStats };
      }
    }

    const activeSquad = plain(this.db.prepare('SELECT * FROM squads WHERE club_id = ? AND is_active = 1 LIMIT 1').get(club.id));
    let lineup = [];
    if (activeSquad) {
      const slotRows = this.db.prepare(`
        SELECT ss.slot_index, ss.slot_role, i.card_id
        FROM squad_slots ss
        JOIN inventory i ON i.id = ss.inventory_id
        WHERE ss.squad_id = ?
        ORDER BY ss.slot_index ASC
      `).all(activeSquad.id);
      lineup = slotRows.map(s => s.card_id);
    }

    const packRows = this.db.prepare(`
      SELECT id, pack_code AS packCode, source, acquired_at AS acquiredAt
      FROM club_packs
      WHERE club_id = ? AND status = 'unopened'
      ORDER BY acquired_at ASC, id ASC
    `).all(club.id);

    const matchHistory = this.db.prepare(`
      SELECT id, mode_id AS modeId, mode_name AS modeName, launch_method AS launchMethod,
             pid, started_at AS startedAt, ended_at AS endedAt, duration_ms AS durationMs,
             status, result, goals_for AS goalsFor, goals_against AS goalsAgainst, notes
      FROM match_history
      WHERE club_id = ?
      ORDER BY started_at DESC, id DESC
      LIMIT 30
    `).all(club.id).map(plain);

    const squadOverall = this._computeSquadOverall(club.id);

    return {
      user: {
        id: user.id,
        uid: user.uid,
        username: user.username,
        displayName: user.display_name,
        avatarHue: user.avatar_hue,
        createdAt: user.created_at,
        lastLoginAt: user.last_login_at,
      },
      club: {
        id: club.id,
        name: club.name,
        shortTag: club.short_tag,
        crestStyle: club.crest_style,
        primaryColor: club.primary_color,
        secondaryColor: club.secondary_color,
        level: club.level,
        xp: club.xp,
        xpToNext: XP_PER_LEVEL,
        foundedAt: club.founded_at,
        updatedAt: club.updated_at,
        cardCount: inventory.length,
        squadOverall,
      },
      wallet: {
        coins: wallet ? wallet.coins : 0,
        points: wallet ? wallet.points : 0,
        tokens: wallet ? wallet.tokens : 0,
      },
      stats: {
        matchesPlayed: stats ? stats.matches_played : 0,
        wins: stats ? stats.wins : 0,
        draws: stats ? stats.draws : 0,
        losses: stats ? stats.losses : 0,
        goalsFor: stats ? stats.goals_for : 0,
        goalsAgainst: stats ? stats.goals_against : 0,
        saves: stats ? stats.saves : 0,
        assists: stats ? stats.assists : 0,
        packsOpened: stats ? stats.packs_opened : 0,
        launchSessions: stats ? stats.launch_sessions : 0,
      },
      activeSquad: activeSquad ? {
        id: activeSquad.id,
        name: activeSquad.name,
        formation: activeSquad.formation,
        lineup,
      } : { id: null, name: 'Elenco Principal', formation: '1-1-1', lineup },
      inventory,
      boost,
      myPacks: packRows.map(p => p.packCode),
      packRecords: packRows.map(plain),
      matchHistory,
      personalState: {
        settings: safeJsonParse(settingsRow?.settings_json, {}),
        custom: safeJsonParse(settingsRow?.stadium_json, {}),
        remaining: safeJsonParse(settingsRow?.remaining_json, {}),
        tradeList: safeJsonParse(settingsRow?.trade_list_json, []),
        targets: safeJsonParse(settingsRow?.targets_json, []),
        claimed: safeJsonParse(settingsRow?.claimed_json, {}),
        sbcDone: safeJsonParse(settingsRow?.sbc_done_json, {}),
        season: safeJsonParse(settingsRow?.season_json, { level: 1, xp: 0, claimed: [] }),
        evoActive: safeJsonParse(settingsRow?.evo_active_json, []),
      },
    };
  }

  createUserAndClub(payload = {}) {
    const now = Date.now();
    const displayName = sanitizeDisplayName(payload.displayName || 'Treinador');
    const clubName = sanitizeClubName(payload.clubName || 'Rocket United');
    const shortTag = sanitizeTag(payload.shortTag, clubName);
    const crestStyle = isValidCrestStyle(payload.crestStyle) ? payload.crestStyle : 'shield';
    const primaryColor = sanitizeColor(payload.primaryColor, '#2fe0d2');
    const secondaryColor = sanitizeColor(payload.secondaryColor, '#1a3a8a');
    const avatarHue = Number.isFinite(Number(payload.avatarHue)) ? ((Math.round(Number(payload.avatarHue)) % 360) + 360) % 360 : 195;

    const legacy = payload.importLegacy && payload.legacyState && typeof payload.legacyState === 'object' ? payload.legacyState : null;
    const starterCards = Array.isArray(legacy?.club) && legacy.club.length
      ? legacy.club
      : (Array.isArray(payload.starterCards) ? payload.starterCards : []);
    const starterLineup = Array.isArray(legacy?.lineup) && legacy.lineup.length === 3
      ? legacy.lineup
      : (Array.isArray(payload.starterLineup) ? payload.starterLineup : []);
    const starterPacks = Array.isArray(legacy?.myPacks)
      ? legacy.myPacks
      : (Array.isArray(payload.starterPacks) ? payload.starterPacks : ['gold', 'silver']);

    const initialCoins = legacy && Number.isFinite(Number(legacy.coins)) ? Math.max(0, Math.round(Number(legacy.coins))) : 15000;
    const initialPoints = legacy && Number.isFinite(Number(legacy.points)) ? Math.max(0, Math.round(Number(legacy.points))) : 150;
    const initialFounded = legacy && Number.isFinite(Number(legacy.created)) ? Number(legacy.created) : now;

    const createdIds = this.rlutDb.transaction(() => {
      // Desativa usuário anterior
      this.db.prepare('UPDATE users SET is_active = 0').run();

      const uid = crypto.randomUUID();
      const username = slugUsername(displayName);
      const uRes = this.db.prepare(`
        INSERT INTO users (uid, username, display_name, avatar_hue, is_active, created_at, last_login_at)
        VALUES (?, ?, ?, ?, 1, ?, ?)
      `).run(uid, username, displayName, avatarHue, now, now);
      const userId = Number(uRes.lastInsertRowid);

      const cRes = this.db.prepare(`
        INSERT INTO clubs (user_id, name, short_tag, crest_style, primary_color, secondary_color, level, xp, founded_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?, 1, 0, ?, ?)
      `).run(userId, clubName, shortTag, crestStyle, primaryColor, secondaryColor, initialFounded, now);
      const clubId = Number(cRes.lastInsertRowid);

      this.db.prepare(`
        INSERT INTO wallets (club_id, coins, points, tokens, updated_at)
        VALUES (?, ?, ?, 0, ?)
      `).run(clubId, initialCoins, initialPoints, now);

      this.db.prepare(`
        INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
        VALUES (?, 'coins', ?, ?, ?, NULL, ?)
      `).run(clubId, initialCoins, initialCoins, legacy ? 'migracao_clube_existente' : 'criacao_de_clube', now);

      if (initialPoints > 0) {
        this.db.prepare(`
          INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
          VALUES (?, 'points', ?, ?, ?, NULL, ?)
        `).run(clubId, initialPoints, initialPoints, legacy ? 'migracao_clube_existente' : 'bonus_inicial', now);
      }

      const rec = Array.isArray(legacy?.record) && legacy.record.length === 3 ? legacy.record.map(n => Math.max(0, Number(n) || 0)) : [0, 0, 0];
      const matchesPlayed = rec[0] + rec[1] + rec[2];
      this.db.prepare(`
        INSERT INTO club_stats (club_id, matches_played, wins, draws, losses, goals_for, goals_against, saves, assists, packs_opened, launch_sessions, updated_at)
        VALUES (?, ?, ?, ?, ?, 0, 0, 0, 0, 0, 0, ?)
      `).run(clubId, matchesPlayed, rec[0], rec[1], rec[2], now);

      // Inserir inventário sem duplicatas (UNIQUE club_id, card_id)
      const invStmt = this.db.prepare(`
        INSERT OR IGNORE INTO inventory (club_id, card_id, acquired_at, untradeable, is_loan, boost_rating, boost_stats_json, source)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      `);
      const cardExistsStmt = this.db.prepare('SELECT id FROM cards WHERE id = ?');
      const legacyBoosts = (legacy && legacy.boost && typeof legacy.boost === 'object') ? legacy.boost : {};

      for (const item of starterCards) {
        if (!item || !item.id || !cardExistsStmt.get(item.id)) continue;
        const b = legacyBoosts[item.id] || { r: 0, s: {} };
        invStmt.run(
          clubId,
          String(item.id),
          Number(item.acquired) || now,
          item.untradeable ? 1 : 0,
          item.loan ? 1 : 0,
          Number(b.r) || 0,
          JSON.stringify(b.s || {}),
          legacy ? 'legacy_import' : 'starter'
        );
      }

      // Criar elenco principal e preencher slots válidos
      const sqRes = this.db.prepare(`
        INSERT INTO squads (club_id, name, formation, is_active, created_at, updated_at)
        VALUES (?, ?, '1-1-1', 1, ?, ?)
      `).run(clubId, 'Elenco Principal', now, now);
      const squadId = Number(sqRes.lastInsertRowid);

      const invLookup = this.db.prepare('SELECT id FROM inventory WHERE club_id = ? AND card_id = ?');
      const slotStmt = this.db.prepare('INSERT OR REPLACE INTO squad_slots (squad_id, slot_index, slot_role, inventory_id) VALUES (?, ?, ?, ?)');
      const usedInvIds = new Set();
      for (let i = 0; i < Math.min(3, starterLineup.length); i++) {
        const inv = invLookup.get(clubId, String(starterLineup[i]));
        if (inv && !usedInvIds.has(inv.id)) {
          slotStmt.run(squadId, i, SLOT_ROLES[i] || 'ST', inv.id);
          usedInvIds.add(inv.id);
        }
      }
      // Garante 3 titulares se houver cartas suficientes no inventário
      if (usedInvIds.size < 3) {
        const fallbackInv = this.db.prepare('SELECT id FROM inventory WHERE club_id = ? ORDER BY id ASC').all(clubId);
        let slotIdx = 0;
        for (const r of fallbackInv) {
          if (usedInvIds.size >= 3) break;
          while (slotIdx < 3 && this.db.prepare('SELECT 1 FROM squad_slots WHERE squad_id = ? AND slot_index = ?').get(squadId, slotIdx)) slotIdx++;
          if (slotIdx >= 3) break;
          if (!usedInvIds.has(r.id)) {
            slotStmt.run(squadId, slotIdx, SLOT_ROLES[slotIdx] || 'ST', r.id);
            usedInvIds.add(r.id);
            slotIdx++;
          }
        }
      }

      // Pacotes iniciais
      const packStmt = this.db.prepare(`
        INSERT INTO club_packs (club_id, pack_code, status, source, acquired_at, opened_at)
        VALUES (?, ?, 'unopened', ?, ?, NULL)
      `);
      for (const code of starterPacks) {
        if (typeof code === 'string' && code.trim()) {
          packStmt.run(clubId, code.trim(), legacy ? 'legacy_import' : 'starter', now);
        }
      }

      // Configurações pessoais
      this.db.prepare(`
        INSERT INTO user_settings (
          user_id, settings_json, stadium_json, remaining_json, trade_list_json,
          targets_json, claimed_json, sbc_done_json, season_json, evo_active_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      `).run(
        userId,
        JSON.stringify(legacy?.settings || {}),
        JSON.stringify(legacy?.custom || { banner: 0, ball: 0, home: 0, arena: 0, away: 0, goal: 0 }),
        JSON.stringify(legacy?.remaining || {}),
        JSON.stringify(legacy?.tradeList || []),
        JSON.stringify(legacy?.targets || []),
        JSON.stringify(legacy?.claimed || {}),
        JSON.stringify(legacy?.sbcDone || {}),
        JSON.stringify(legacy?.season || { level: 1, xp: 0, claimed: [] }),
        JSON.stringify(legacy?.evoActive || []),
        now
      );

      return { userId, clubId };
    });

    this.logger?.info('CLUB_CREATED', `Clube "${clubName}" (${shortTag}) criado para ${displayName}`, {
      userId: createdIds.userId,
      clubId: createdIds.clubId,
      crestStyle,
      importedLegacy: Boolean(legacy),
    });

    return {
      profile: this.getActiveProfile(),
      users: this.listUsers(),
    };
  }

  switchUser(userId) {
    const id = Number(userId);
    if (!Number.isInteger(id) || id <= 0) throw new Error('ID de usuário inválido.');
    const exists = this.db.prepare('SELECT id, display_name FROM users WHERE id = ?').get(id);
    if (!exists) throw new Error('Usuário não encontrado no banco de dados.');

    const now = Date.now();
    this.rlutDb.transaction(() => {
      this.db.prepare('UPDATE users SET is_active = 0').run();
      this.db.prepare('UPDATE users SET is_active = 1, last_login_at = ? WHERE id = ?').run(now, id);
    });

    this.logger?.info('USER_SWITCHED', `Perfil alternado para ${exists.display_name}`, { userId: id });
    return {
      profile: this.getActiveProfile(),
      users: this.listUsers(),
    };
  }

  updateClubIdentity(payload = {}) {
    const active = this.getActiveProfile();
    if (!active) throw new Error('Nenhum clube ativo para atualizar.');
    const now = Date.now();
    const clubName = payload.clubName !== undefined ? sanitizeClubName(payload.clubName) : active.club.name;
    const shortTag = payload.shortTag !== undefined ? sanitizeTag(payload.shortTag, clubName) : active.club.shortTag;
    const crestStyle = payload.crestStyle !== undefined && isValidCrestStyle(payload.crestStyle)
      ? payload.crestStyle
      : active.club.crestStyle;
    const primaryColor = payload.primaryColor !== undefined ? sanitizeColor(payload.primaryColor, active.club.primaryColor) : active.club.primaryColor;
    const secondaryColor = payload.secondaryColor !== undefined ? sanitizeColor(payload.secondaryColor, active.club.secondaryColor) : active.club.secondaryColor;
    const displayName = payload.displayName !== undefined ? sanitizeDisplayName(payload.displayName) : active.user.displayName;

    this.rlutDb.transaction(() => {
      this.db.prepare(`
        UPDATE clubs
        SET name = ?, short_tag = ?, crest_style = ?, primary_color = ?, secondary_color = ?, updated_at = ?
        WHERE id = ?
      `).run(clubName, shortTag, crestStyle, primaryColor, secondaryColor, now, active.club.id);

      this.db.prepare('UPDATE users SET display_name = ? WHERE id = ?').run(displayName, active.user.id);
    });

    this.logger?.info('CLUB_UPDATED', `Identidade do clube atualizada para "${clubName}" (${shortTag})`, {
      clubId: active.club.id,
      crestStyle,
      primaryColor,
      secondaryColor,
    });

    return {
      profile: this.getActiveProfile(),
      users: this.listUsers(),
    };
  }

  syncClubState(snapshot = {}, reason = 'sync') {
    const active = this.getActiveProfile();
    if (!active) return null;
    const now = Date.now();
    const clubId = active.club.id;
    const userId = active.user.id;

    this.rlutDb.transaction(() => {
      // 1. Carteira e log de transações
      const newCoins = Math.max(0, Math.round(Number(snapshot.coins ?? active.wallet.coins)));
      const newPoints = Math.max(0, Math.round(Number(snapshot.points ?? active.wallet.points)));
      const deltaCoins = newCoins - active.wallet.coins;
      const deltaPoints = newPoints - active.wallet.points;

      if (deltaCoins !== 0 || deltaPoints !== 0) {
        this.db.prepare('UPDATE wallets SET coins = ?, points = ?, updated_at = ? WHERE club_id = ?')
          .run(newCoins, newPoints, now, clubId);
        const txStmt = this.db.prepare(`
          INSERT INTO wallet_transactions (club_id, currency, delta, balance_after, reason, ref_id, created_at)
          VALUES (?, ?, ?, ?, ?, NULL, ?)
        `);
        if (deltaCoins !== 0) txStmt.run(clubId, 'coins', deltaCoins, newCoins, String(reason || 'sync'), now);
        if (deltaPoints !== 0) txStmt.run(clubId, 'points', deltaPoints, newPoints, String(reason || 'sync'), now);
      }

      // 2. Inventário (sincroniza adições, remoções e boosts mantendo UNIQUE(club_id, card_id))
      if (Array.isArray(snapshot.club)) {
        const boosts = (snapshot.boost && typeof snapshot.boost === 'object') ? snapshot.boost : {};
        const cardExists = this.db.prepare('SELECT id FROM cards WHERE id = ?');
        const desiredIds = new Set();

        const upsertInv = this.db.prepare(`
          INSERT INTO inventory (club_id, card_id, acquired_at, untradeable, is_loan, boost_rating, boost_stats_json, source)
          VALUES (?, ?, ?, ?, ?, ?, ?, 'sync')
          ON CONFLICT(club_id, card_id) DO UPDATE SET
            untradeable = excluded.untradeable,
            is_loan = excluded.is_loan,
            boost_rating = excluded.boost_rating,
            boost_stats_json = excluded.boost_stats_json
        `);

        for (const item of snapshot.club) {
          if (!item || !item.id || !cardExists.get(item.id)) continue;
          const cardId = String(item.id);
          desiredIds.add(cardId);
          const b = boosts[cardId] || { r: 0, s: {} };
          upsertInv.run(
            clubId,
            cardId,
            Number(item.acquired) || now,
            item.untradeable ? 1 : 0,
            item.loan ? 1 : 0,
            Number(b.r) || 0,
            JSON.stringify(b.s || {})
          );
        }

        // Remove cartas que saíram do clube (venda rápida, anúncio, DME)
        const existingInv = this.db.prepare('SELECT id, card_id FROM inventory WHERE club_id = ?').all(clubId);
        const delInv = this.db.prepare('DELETE FROM inventory WHERE id = ?');
        for (const row of existingInv) {
          if (!desiredIds.has(row.card_id)) {
            delInv.run(row.id);
          }
        }
      }

      // 3. Elenco ativo (squad_slots)
      if (Array.isArray(snapshot.lineup)) {
        let sq = this.db.prepare('SELECT id FROM squads WHERE club_id = ? AND is_active = 1 LIMIT 1').get(clubId);
        if (!sq) {
          const r = this.db.prepare('INSERT INTO squads (club_id, name, formation, is_active, created_at, updated_at) VALUES (?, ?, ?, 1, ?, ?)')
            .run(clubId, 'Elenco Principal', '1-1-1', now, now);
          sq = { id: Number(r.lastInsertRowid) };
        } else {
          this.db.prepare('UPDATE squads SET updated_at = ? WHERE id = ?').run(now, sq.id);
        }
        this.db.prepare('DELETE FROM squad_slots WHERE squad_id = ?').run(sq.id);
        const invLookup = this.db.prepare('SELECT id FROM inventory WHERE club_id = ? AND card_id = ?');
        const insSlot = this.db.prepare('INSERT INTO squad_slots (squad_id, slot_index, slot_role, inventory_id) VALUES (?, ?, ?, ?)');
        const used = new Set();
        for (let i = 0; i < Math.min(3, snapshot.lineup.length); i++) {
          const inv = invLookup.get(clubId, String(snapshot.lineup[i]));
          if (inv && !used.has(inv.id)) {
            insSlot.run(sq.id, i, SLOT_ROLES[i] || 'ST', inv.id);
            used.add(inv.id);
          }
        }
      }

      // 4. Pacotes guardados (unopened)
      if (Array.isArray(snapshot.myPacks)) {
        this.db.prepare("DELETE FROM club_packs WHERE club_id = ? AND status = 'unopened'").run(clubId);
        const insPack = this.db.prepare(`
          INSERT INTO club_packs (club_id, pack_code, status, source, acquired_at, opened_at)
          VALUES (?, ?, 'unopened', 'sync', ?, NULL)
        `);
        for (const code of snapshot.myPacks) {
          if (typeof code === 'string' && code.trim()) insPack.run(clubId, code.trim(), now);
        }
      }

      // 5. Registro de abertura de pacote (quando enviado)
      if (snapshot.packOpenedEvent && typeof snapshot.packOpenedEvent === 'object') {
        const ev = snapshot.packOpenedEvent;
        this.db.prepare(`
          INSERT INTO pack_openings (club_id, club_pack_id, pack_code, cards_json, duplicate_coins, opened_at)
          VALUES (?, NULL, ?, ?, ?, ?)
        `).run(clubId, String(ev.packCode || ''), JSON.stringify(ev.cards || []), Number(ev.duplicateCoins) || 0, now);
        this.db.prepare('UPDATE club_stats SET packs_opened = packs_opened + 1, updated_at = ? WHERE club_id = ?').run(now, clubId);
        this._grantClubXpInTx(clubId, 40, now);
      }

      // 6. Configurações pessoais e estado complementar
      this.db.prepare(`
        INSERT INTO user_settings (
          user_id, settings_json, stadium_json, remaining_json, trade_list_json,
          targets_json, claimed_json, sbc_done_json, season_json, evo_active_json, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(user_id) DO UPDATE SET
          settings_json = excluded.settings_json,
          stadium_json = excluded.stadium_json,
          remaining_json = excluded.remaining_json,
          trade_list_json = excluded.trade_list_json,
          targets_json = excluded.targets_json,
          claimed_json = excluded.claimed_json,
          sbc_done_json = excluded.sbc_done_json,
          season_json = excluded.season_json,
          evo_active_json = excluded.evo_active_json,
          updated_at = excluded.updated_at
      `).run(
        userId,
        JSON.stringify(snapshot.settings || active.personalState.settings || {}),
        JSON.stringify(snapshot.custom || active.personalState.custom || {}),
        JSON.stringify(snapshot.remaining || active.personalState.remaining || {}),
        JSON.stringify(snapshot.tradeList || active.personalState.tradeList || []),
        JSON.stringify(snapshot.targets || active.personalState.targets || []),
        JSON.stringify(snapshot.claimed || active.personalState.claimed || {}),
        JSON.stringify(snapshot.sbcDone || active.personalState.sbcDone || {}),
        JSON.stringify(snapshot.season || active.personalState.season || { level: 1, xp: 0, claimed: [] }),
        JSON.stringify(snapshot.evoActive || active.personalState.evoActive || []),
        now
      );
    });

    return this.getActiveProfile();
  }

  _grantClubXpInTx(clubId, xpGain, now) {
    if (!xpGain || xpGain <= 0) return;
    const row = this.db.prepare('SELECT level, xp FROM clubs WHERE id = ?').get(clubId);
    if (!row) return;
    let level = Number(row.level) || 1;
    let xp = (Number(row.xp) || 0) + xpGain;
    while (xp >= XP_PER_LEVEL) {
      xp -= XP_PER_LEVEL;
      level += 1;
    }
    this.db.prepare('UPDATE clubs SET level = ?, xp = ?, updated_at = ? WHERE id = ?').run(level, xp, now, clubId);
  }

  recordGameSession(session = {}) {
    const active = this.getActiveProfile();
    if (!active) return null;
    const now = Date.now();
    const clubId = active.club.id;
    const durationMs = Math.max(0, Math.round(Number(session.durationMs) || 0));
    const status = session.unexpected ? 'unexpected_exit' : (session.status || 'completed');

    this.rlutDb.transaction(() => {
      this.db.prepare(`
        INSERT INTO match_history (
          club_id, mode_id, mode_name, launch_method, pid, started_at, ended_at,
          duration_ms, status, result, goals_for, goals_against, notes
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'session', NULL, NULL, ?)
      `).run(
        clubId,
        String(session.modeId || 'default'),
        String(session.modeName || 'Rocket League'),
        session.method ? String(session.method) : null,
        session.pid ? Number(session.pid) : null,
        Number(session.startedAt) || now,
        Number(session.endedAt) || now,
        durationMs,
        status,
        session.unexpected ? 'Encerramento rápido ou inesperado detectado' : 'Sessão do Rocket League registrada pelo launcher'
      );

      this.db.prepare(`
        UPDATE club_stats
        SET launch_sessions = launch_sessions + 1, updated_at = ?
        WHERE club_id = ?
      `).run(now, clubId);

      // Concede XP de clube apenas em sessões válidas (>= 15s e sem crash imediato)
      if (!session.unexpected && durationMs >= 15000) {
        this._grantClubXpInTx(clubId, 50, now);
      }
    });

    this.logger?.info('MATCH_SESSION_RECORDED', 'Sessão de Rocket League registrada no histórico do clube', {
      clubId,
      modeName: session.modeName,
      durationMs,
      status,
    });

    return this.getActiveProfile();
  }

  getMatchHistory(limit = 30) {
    const active = this.getActiveProfile();
    if (!active) return [];
    const n = Math.max(1, Math.min(100, Number(limit) || 30));
    return this.db.prepare(`
      SELECT id, mode_id AS modeId, mode_name AS modeName, launch_method AS launchMethod,
             pid, started_at AS startedAt, ended_at AS endedAt, duration_ms AS durationMs,
             status, result, goals_for AS goalsFor, goals_against AS goalsAgainst, notes
      FROM match_history
      WHERE club_id = ?
      ORDER BY started_at DESC, id DESC
      LIMIT ?
    `).all(active.club.id, n).map(plain);
  }

  getWalletTransactions(limit = 30) {
    const active = this.getActiveProfile();
    if (!active) return [];
    const n = Math.max(1, Math.min(100, Number(limit) || 30));
    return this.db.prepare(`
      SELECT id, currency, delta, balance_after AS balanceAfter, reason, ref_id AS refId, created_at AS createdAt
      FROM wallet_transactions
      WHERE club_id = ?
      ORDER BY created_at DESC, id DESC
      LIMIT ?
    `).all(active.club.id, n).map(plain);
  }
}

module.exports = {
  ClubService,
  VALID_CREST_STYLES,
  VALID_TEAM_LOGOS,
  isValidCrestStyle,
  XP_PER_LEVEL,
};
