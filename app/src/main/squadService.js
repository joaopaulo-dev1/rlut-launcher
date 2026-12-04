'use strict';

const FORMATIONS = [
  { id: '1-1-1', name: '1-1-1 Equilibrada (3v3)', maxStarters: 3, slots: ['Atacante', 'Armador', 'Goleiro'] },
  { id: '2-1', name: '2-1 Pressão Ofensiva (3v3)', maxStarters: 3, slots: ['Ala Esq.', 'Ala Dir.', 'Líbero'] },
  { id: '1-2', name: '1-2 Retranca Segura (3v3)', maxStarters: 3, slots: ['Ponta', 'Zagueiro Esq.', 'Zagueiro Dir.'] },
  { id: '2v2', name: '2v2 Dupla Tática', maxStarters: 2, slots: ['Atacante', 'Suporte'] },
  { id: '1v1', name: '1v1 Duelo Solo', maxStarters: 1, slots: ['Titular Solo'] },
];
const MAX_BENCH = 5;

function plain(row) {
  return row ? { ...row } : null;
}

function getFormationDef(id) {
  return FORMATIONS.find(f => f.id === id) || FORMATIONS[0];
}

class SquadService {
  constructor(rlutDb, clubService, cardPackService, logger) {
    this.rlutDb = rlutDb;
    this.db = rlutDb.db;
    this.clubService = clubService;
    this.cardPackService = cardPackService;
    this.logger = logger;
  }

  _requireClubId() {
    const profile = this.clubService.getActiveProfile();
    if (!profile) throw new Error('Nenhum clube ativo encontrado.');
    this.cardPackService.ensureClubStarterBots(profile.club.id);
    return profile.club.id;
  }

  ensureDefaultSquad(clubId) {
    const count = this.db.prepare('SELECT COUNT(*) AS c FROM bot_squads WHERE club_id = ?').get(clubId).c;
    if (count > 0) return;

    const now = Date.now();
    this.rlutDb.transaction(() => {
      const res = this.db.prepare(`
        INSERT INTO bot_squads (club_id, name, formation, is_primary, created_at, updated_at)
        VALUES (?, 'Elenco Principal', '1-1-1', 1, ?, ?)
      `).run(clubId, now, now);
      const squadId = Number(res.lastInsertRowid);

      const inv = this.db.prepare(`
        SELECT bot_card_id, in_squad_slot
        FROM club_bot_inventory
        WHERE club_id = ?
        ORDER BY CASE WHEN in_squad_slot IS NULL THEN 99 ELSE in_squad_slot END ASC, acquired_at ASC
      `).all(clubId);

      const ins = this.db.prepare(`
        INSERT OR IGNORE INTO bot_squad_members (squad_id, role_type, slot_index, bot_card_id)
        VALUES (?, ?, ?, ?)
      `);

      const used = new Set();
      // Migra titulares existentes em club_bot_inventory
      for (const r of inv) {
        if (r.in_squad_slot !== null && r.in_squad_slot >= 0 && r.in_squad_slot <= 2 && !used.has(r.bot_card_id)) {
          ins.run(squadId, 'starter', Number(r.in_squad_slot), r.bot_card_id);
          used.add(r.bot_card_id);
        }
      }
      // Preenche titulares vazios com cartas do inventário se houver
      for (let s = 0; s < 3; s++) {
        const occupied = this.db.prepare("SELECT 1 FROM bot_squad_members WHERE squad_id = ? AND role_type = 'starter' AND slot_index = ?").get(squadId, s);
        if (occupied) continue;
        const cand = inv.find(r => !used.has(r.bot_card_id));
        if (cand) {
          ins.run(squadId, 'starter', s, cand.bot_card_id);
          used.add(cand.bot_card_id);
        }
      }
      // Coloca extras no banco de reservas
      let bIdx = 0;
      for (const r of inv) {
        if (bIdx >= MAX_BENCH) break;
        if (!used.has(r.bot_card_id)) {
          ins.run(squadId, 'bench', bIdx++, r.bot_card_id);
          used.add(r.bot_card_id);
        }
      }
    });
  }

  _syncPrimaryToInventory(clubId, squadId) {
    const sq = plain(this.db.prepare('SELECT id, is_primary FROM bot_squads WHERE id = ? AND club_id = ?').get(squadId, clubId));
    if (!sq || !sq.is_primary) return;
    this.db.prepare('UPDATE club_bot_inventory SET in_squad_slot = NULL WHERE club_id = ?').run(clubId);
    const starters = this.db.prepare(`
      SELECT slot_index, bot_card_id
      FROM bot_squad_members
      WHERE squad_id = ? AND role_type = 'starter'
      ORDER BY slot_index ASC
    `).all(squadId);
    const upd = this.db.prepare('UPDATE club_bot_inventory SET in_squad_slot = ? WHERE club_id = ? AND bot_card_id = ?');
    for (const s of starters) {
      if (s.slot_index >= 0 && s.slot_index <= 2) {
        upd.run(s.slot_index, clubId, s.bot_card_id);
      }
    }
  }

  getSquadsState() {
    const clubId = this._requireClubId();
    this.ensureDefaultSquad(clubId);

    const cardsState = this.cardPackService.getFullState();
    const invMap = Object.fromEntries(cardsState.inventory.map(b => [b.id, b]));

    const squads = this.db.prepare(`
      SELECT * FROM bot_squads
      WHERE club_id = ?
      ORDER BY is_primary DESC, id ASC
    `).all(clubId).map(plain);

    const hydrated = squads.map(sq => {
      const fDef = getFormationDef(sq.formation);
      const members = this.db.prepare(`
        SELECT role_type, slot_index, bot_card_id
        FROM bot_squad_members
        WHERE squad_id = ?
        ORDER BY role_type ASC, slot_index ASC
      `).all(sq.id).map(plain);

      const starters = Array.from({ length: fDef.maxStarters }, (_, i) => {
        const m = members.find(x => x.role_type === 'starter' && x.slot_index === i);
        const bot = m && invMap[m.bot_card_id] ? invMap[m.bot_card_id] : null;
        return { slotIndex: i, roleLabel: fDef.slots[i] || `Titular ${i + 1}`, botId: bot?.id || null, bot };
      });

      const bench = Array.from({ length: MAX_BENCH }, (_, i) => {
        const m = members.find(x => x.role_type === 'bench' && x.slot_index === i);
        const bot = m && invMap[m.bot_card_id] ? invMap[m.bot_card_id] : null;
        return { slotIndex: i, botId: bot?.id || null, bot };
      });

      const activeStarters = starters.filter(s => s.bot);
      const overall = activeStarters.length
        ? Math.round(activeStarters.reduce((acc, s) => acc + Number(s.bot.overall || 50), 0) / activeStarters.length)
        : 0;

      return {
        id: sq.id,
        name: sq.name,
        formation: fDef.id,
        formationName: fDef.name,
        maxStarters: fDef.maxStarters,
        isPrimary: Boolean(sq.is_primary),
        overall,
        starterCount: activeStarters.length,
        benchCount: bench.filter(b => b.bot).length,
        starters,
        bench,
        createdAt: sq.created_at,
        updatedAt: sq.updated_at,
      };
    });

    return {
      formations: FORMATIONS,
      maxBench: MAX_BENCH,
      squads: hydrated,
      primarySquadId: (hydrated.find(s => s.isPrimary) || hydrated[0])?.id || null,
    };
  }

  createSquad({ name, formation = '1-1-1', copyFromSquadId = null } = {}) {
    const clubId = this._requireClubId();
    this.ensureDefaultSquad(clubId);
    const cleanName = String(name || '').replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) throw new Error('Informe um nome com pelo menos 2 caracteres para o elenco.');
    const fDef = getFormationDef(formation);
    const now = Date.now();

    const newId = this.rlutDb.transaction(() => {
      const r = this.db.prepare(`
        INSERT INTO bot_squads (club_id, name, formation, is_primary, created_at, updated_at)
        VALUES (?, ?, ?, 0, ?, ?)
      `).run(clubId, cleanName.slice(0, 28), fDef.id, now, now);
      const squadId = Number(r.lastInsertRowid);

      if (copyFromSquadId) {
        const src = this.db.prepare('SELECT id FROM bot_squads WHERE id = ? AND club_id = ?').get(Number(copyFromSquadId), clubId);
        if (src) {
          const rows = this.db.prepare('SELECT role_type, slot_index, bot_card_id FROM bot_squad_members WHERE squad_id = ?').all(src.id);
          const ins = this.db.prepare('INSERT OR IGNORE INTO bot_squad_members (squad_id, role_type, slot_index, bot_card_id) VALUES (?, ?, ?, ?)');
          for (const row of rows) {
            if (row.role_type === 'starter' && row.slot_index >= fDef.maxStarters) continue;
            ins.run(squadId, row.role_type, row.slot_index, row.bot_card_id);
          }
        }
      }
      return squadId;
    });

    this.logger?.info('SQUAD_CREATED', `Novo elenco "${cleanName}" criado`, { clubId, squadId: newId, formation: fDef.id });
    return { squadId: newId, squadsState: this.getSquadsState() };
  }

  renameSquad(squadId, name) {
    const clubId = this._requireClubId();
    const cleanName = String(name || '').replace(/\s+/g, ' ').trim();
    if (cleanName.length < 2) throw new Error('Nome do elenco muito curto.');
    const sq = this.db.prepare('SELECT id FROM bot_squads WHERE id = ? AND club_id = ?').get(Number(squadId), clubId);
    if (!sq) throw new Error('Elenco não encontrado.');
    this.db.prepare('UPDATE bot_squads SET name = ?, updated_at = ? WHERE id = ?').run(cleanName.slice(0, 28), Date.now(), sq.id);
    return { squadsState: this.getSquadsState() };
  }

  setFormation(squadId, formation) {
    const clubId = this._requireClubId();
    const sq = plain(this.db.prepare('SELECT * FROM bot_squads WHERE id = ? AND club_id = ?').get(Number(squadId), clubId));
    if (!sq) throw new Error('Elenco não encontrado.');
    const fDef = getFormationDef(formation);
    const now = Date.now();

    this.rlutDb.transaction(() => {
      this.db.prepare('UPDATE bot_squads SET formation = ?, updated_at = ? WHERE id = ?').run(fDef.id, now, sq.id);
      // Move titulares excedentes (ex: de 3v3 para 2v2 ou 1v1) para o banco de reservas se houver espaço
      const overflow = this.db.prepare(`
        SELECT slot_index, bot_card_id FROM bot_squad_members
        WHERE squad_id = ? AND role_type = 'starter' AND slot_index >= ?
        ORDER BY slot_index ASC
      `).all(sq.id, fDef.maxStarters);

      for (const row of overflow) {
        this.db.prepare("DELETE FROM bot_squad_members WHERE squad_id = ? AND role_type = 'starter' AND slot_index = ?").run(sq.id, row.slot_index);
        for (let b = 0; b < MAX_BENCH; b++) {
          const occ = this.db.prepare("SELECT 1 FROM bot_squad_members WHERE squad_id = ? AND role_type = 'bench' AND slot_index = ?").get(sq.id, b);
          if (!occ) {
            this.db.prepare("INSERT OR IGNORE INTO bot_squad_members (squad_id, role_type, slot_index, bot_card_id) VALUES (?, 'bench', ?, ?)").run(sq.id, b, row.bot_card_id);
            break;
          }
        }
      }
      this._syncPrimaryToInventory(clubId, sq.id);
    });

    return { squadsState: this.getSquadsState(), utCards: this.cardPackService.getFullState() };
  }

  setPrimarySquad(squadId) {
    const clubId = this._requireClubId();
    const sq = this.db.prepare('SELECT id, name FROM bot_squads WHERE id = ? AND club_id = ?').get(Number(squadId), clubId);
    if (!sq) throw new Error('Elenco não encontrado.');
    const now = Date.now();
    this.rlutDb.transaction(() => {
      this.db.prepare('UPDATE bot_squads SET is_primary = 0 WHERE club_id = ?').run(clubId);
      this.db.prepare('UPDATE bot_squads SET is_primary = 1, updated_at = ? WHERE id = ?').run(now, sq.id);
      this._syncPrimaryToInventory(clubId, sq.id);
    });
    this.logger?.info('SQUAD_PRIMARY_CHANGED', `Elenco principal definido para "${sq.name}"`, { clubId, squadId: sq.id });
    return { squadsState: this.getSquadsState(), utCards: this.cardPackService.getFullState() };
  }

  deleteSquad(squadId) {
    const clubId = this._requireClubId();
    const all = this.db.prepare('SELECT id, is_primary FROM bot_squads WHERE club_id = ? ORDER BY id ASC').all(clubId);
    if (all.length <= 1) throw new Error('Você precisa manter pelo menos 1 elenco salvo no clube.');
    const target = all.find(s => s.id === Number(squadId));
    if (!target) throw new Error('Elenco não encontrado.');

    this.rlutDb.transaction(() => {
      this.db.prepare('DELETE FROM bot_squads WHERE id = ?').run(target.id);
      if (target.is_primary) {
        const next = all.find(s => s.id !== target.id);
        this.db.prepare('UPDATE bot_squads SET is_primary = 1 WHERE id = ?').run(next.id);
        this._syncPrimaryToInventory(clubId, next.id);
      }
    });
    return { squadsState: this.getSquadsState(), utCards: this.cardPackService.getFullState() };
  }

  setSquadSlot({ squadId, roleType = 'starter', slotIndex = 0, botCardId }) {
    const clubId = this._requireClubId();
    const sq = plain(this.db.prepare('SELECT * FROM bot_squads WHERE id = ? AND club_id = ?').get(Number(squadId), clubId));
    if (!sq) throw new Error('Elenco não encontrado.');

    const fDef = getFormationDef(sq.formation);
    const rt = roleType === 'bench' ? 'bench' : 'starter';
    const idx = Number(slotIndex);
    const maxIdx = rt === 'starter' ? fDef.maxStarters - 1 : MAX_BENCH - 1;
    if (!Number.isInteger(idx) || idx < 0 || idx > maxIdx) {
      throw new Error('Posição de slot inválida para esta formação.');
    }

    const owned = this.db.prepare('SELECT id FROM club_bot_inventory WHERE club_id = ? AND bot_card_id = ?').get(clubId, String(botCardId));
    if (!owned) throw new Error('Você só pode escalar cartas de bots que possui no inventário do clube.');

    const now = Date.now();
    this.rlutDb.transaction(() => {
      const existingAtTarget = plain(this.db.prepare('SELECT * FROM bot_squad_members WHERE squad_id = ? AND role_type = ? AND slot_index = ?').get(sq.id, rt, idx));
      const existingOfBot = plain(this.db.prepare('SELECT * FROM bot_squad_members WHERE squad_id = ? AND bot_card_id = ?').get(sq.id, String(botCardId)));

      // Remove posições anteriores envolvidas para permitir swap limpo sem violar UNIQUE
      if (existingAtTarget) {
        this.db.prepare('DELETE FROM bot_squad_members WHERE squad_id = ? AND role_type = ? AND slot_index = ?').run(sq.id, rt, idx);
      }
      if (existingOfBot) {
        this.db.prepare('DELETE FROM bot_squad_members WHERE squad_id = ? AND bot_card_id = ?').run(sq.id, String(botCardId));
      }

      // Coloca o novo bot no slot alvo
      this.db.prepare('INSERT INTO bot_squad_members (squad_id, role_type, slot_index, bot_card_id) VALUES (?, ?, ?, ?)')
        .run(sq.id, rt, idx, String(botCardId));

      // Se havia um bot no slot alvo e o bot novo estava em outro slot, realiza swap automático!
      if (existingAtTarget && existingOfBot && existingAtTarget.bot_card_id !== String(botCardId)) {
        this.db.prepare('INSERT OR IGNORE INTO bot_squad_members (squad_id, role_type, slot_index, bot_card_id) VALUES (?, ?, ?, ?)')
          .run(sq.id, existingOfBot.role_type, existingOfBot.slot_index, existingAtTarget.bot_card_id);
      }

      this.db.prepare('UPDATE bot_squads SET updated_at = ? WHERE id = ?').run(now, sq.id);
      this._syncPrimaryToInventory(clubId, sq.id);
    });

    return { squadsState: this.getSquadsState(), utCards: this.cardPackService.getFullState() };
  }

  clearSquadSlot({ squadId, roleType = 'starter', slotIndex = 0 }) {
    const clubId = this._requireClubId();
    const sq = plain(this.db.prepare('SELECT * FROM bot_squads WHERE id = ? AND club_id = ?').get(Number(squadId), clubId));
    if (!sq) throw new Error('Elenco não encontrado.');
    const rt = roleType === 'bench' ? 'bench' : 'starter';
    const idx = Number(slotIndex);

    this.rlutDb.transaction(() => {
      this.db.prepare('DELETE FROM bot_squad_members WHERE squad_id = ? AND role_type = ? AND slot_index = ?').run(sq.id, rt, idx);
      this.db.prepare('UPDATE bot_squads SET updated_at = ? WHERE id = ?').run(Date.now(), sq.id);
      this._syncPrimaryToInventory(clubId, sq.id);
    });
    return { squadsState: this.getSquadsState(), utCards: this.cardPackService.getFullState() };
  }
}

module.exports = { SquadService, FORMATIONS, MAX_BENCH };
