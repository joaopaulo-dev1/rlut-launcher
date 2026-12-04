'use strict';
/* =========================================================================
   RLUT — Etapa 3: Sistema de Cartas de Bots RLBot, Raridades, Pacotes,
   Inventário / Coleção, Comparador e Painel Administrativo.
   ========================================================================= */

const BOT_STAT_META = [
  { key: 'atk', abbr: 'ATK', name: 'Ataque', weightKey: 'w_atk' },
  { key: 'def', abbr: 'DEF', name: 'Defesa', weightKey: 'w_def' },
  { key: 'ctl', abbr: 'CTL', name: 'Controle', weightKey: 'w_ctl' },
  { key: 'pos', abbr: 'POS', name: 'Posicionamento', weightKey: 'w_pos' },
  { key: 'con', abbr: 'CON', name: 'Consistência', weightKey: 'w_con' },
  { key: 'rct', abbr: 'RCT', name: 'Velocidade de reação', weightKey: 'w_rct' },
];

const SQUAD_SLOT_NAMES = ['Titular 1 · Atacante', 'Titular 2 · Armador', 'Titular 3 · Goleiro'];
const SQUAD_SLOT_SHORT = ['TIT 1', 'TIT 2', 'TIT 3'];

const UT_CARDS = {
  rarities: [],
  weights: { w_atk: 1, w_def: 1, w_ctl: 1, w_pos: 1, w_con: 1, w_rct: 1 },
  catalog: [],
  packs: [],
  playstyles: [],
  rlcsTeams: [],
  worldClubs: [],
  inventory: [],
  myPacks: [],
  openings: [],
  squadOverall: 0,
  ready: false,
  // estado de filtros da coleção
  colFilter: { view: 'owned', rarity: 'ALL', region: 'ALL', sort: 'overall_desc', query: '' },
  colLimit: 72,
  storeCat: 'ALL',
  compareA: null,
  busyOp: false,
};

function genOpId(prefix = 'op') {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(16).slice(2, 10)}`;
}

function applyCardsState(data) {
  if (!data) return;
  UT_CARDS.rarities = data.rarities || [];
  UT_CARDS.weights = data.weights || UT_CARDS.weights;
  UT_CARDS.catalog = data.catalog || [];
  UT_CARDS.packs = data.packs || [];
  UT_CARDS.playstyles = data.playstyles || UT_CARDS.playstyles || [];
  UT_CARDS.rlcsTeams = data.rlcsTeams || UT_CARDS.rlcsTeams || [];
  UT_CARDS.worldClubs = data.worldClubs || UT_CARDS.worldClubs || [];
  UT_CARDS.inventory = data.inventory || [];
  UT_CARDS.myPacks = data.myPacks || [];
  UT_CARDS.openings = data.openings || [];
  UT_CARDS.squadOverall = Number(data.squadOverall || 0);
  UT_CARDS.ready = true;
}

async function refreshBotCardsState() {
  if (!window.rlutAPI?.cards) return null;
  const res = await window.rlutAPI.cards.getState();
  if (res?.ok && res.data) {
    applyCardsState(res.data);
  }
  return res?.data || null;
}

function findOwnedBot(botId) {
  return UT_CARDS.inventory.find(b => b.id === botId) || null;
}

function findCatalogBot(botId) {
  return UT_CARDS.catalog.find(b => b.id === botId) || null;
}

function statsSourceLabel(src) {
  if (src === 'rl_career_hub') return 'RL Career Hub (escala até 99)';
  if (src === 'evolution_upgraded') return 'Evoluído no Clube (escala até 99)';
  if (src === 'admin_configured') return 'Configurado manualmente (Admin · até 99)';
  if (src === 'benchmark_verified') return 'Verificado em testes RLBot';
  return 'Base padrão (configurável até 99 no Admin)';
}

function getPlaystyleInfo(bot) {
  const psId = bot?.playstyleBotId || bot?.playstyle_bot_id || bot?.id;
  const found = (UT_CARDS.playstyles || []).find(p => p.botCardId === psId);
  const altId = bot?.altPlaystyleBotId || null;
  const altFound = altId ? (UT_CARDS.playstyles || []).find(p => p.botCardId === altId) : null;
  if (found && altFound) {
    return {
      ...found,
      label: `${found.label} / ${altFound.label}`,
      shortLabel: `${found.shortLabel} · ${altFound.shortLabel}`,
      botName: `${found.botName} / ${altFound.botName}`,
      description: `Alterna entre ${found.label} (${found.botName}) e ${altFound.label} (${altFound.botName}) — ambos em dificuldade máxima (100%).`,
    };
  }
  if (found) return found;
  return {
    botCardId: psId || 'bot-galactusv2',
    botName: bot?.playstyleBotName || 'RLBot',
    label: bot?.playstyleLabel || bot?.playstyle_label || 'Equilibrado',
    shortLabel: bot?.playstyleShort || 'Equilibrado',
    description: 'Playstyle de jogo executado por motor RLBot v5 offline em dificuldade máxima (100%).',
  };
}

/* ---------------- Foto do jogador (Foto real RLCS com fallback automático para silhueta) ---------------- */
function playerPortraitHTML(bot) {
  const photo = bot?.photoUrl || null;
  if (photo) {
    return `<img class="pc-photo" src="${esc(photo)}" alt="${esc(bot?.name || 'Jogador')}" draggable="false" onerror="this.onerror=null;this.src='assets/player-silhouette.png';this.className='pc-sil';">`;
  }
  return `<img class="pc-sil" src="assets/player-silhouette.png" alt="${esc(bot?.name || 'Jogador')}" draggable="false">`;
}

// Mantido como alias para compatibilidade com chamadas existentes
function botArtSVG(bot) {
  return playerPortraitHTML(bot);
}

/* ---------------- Carta individual de Jogador RLCS + Playstyle (Templates originais .webp) ---------------- */
const BOT_RARITY_PC_CLASS = {
  comum: 'q-bronze',
  rara: 'q-silver rare',
  epica: 'q-gold rare',
  lendaria: 'evo rare',
  especial: 'q-special',
  ultimate: 'q-special rare pc-ult',
};
const BOT_RARITY_ABBR = {
  comum: 'COM',
  rara: 'RAR',
  epica: 'EPC',
  lendaria: 'LND',
  especial: 'ESP',
  ultimate: 'ULT',
};

function botCardHTML(bot, w = 160, opts = {}) {
  if (!bot) return '';
  const rarId = String(bot.rarity_id || 'comum').toLowerCase();
  const pcCls = BOT_RARITY_PC_CLASS[rarId] || 'q-gold rare';
  const posLbl = String(bot.position || BOT_RARITY_ABBR[rarId] || 'ATA').slice(0, 3).toUpperCase();
  const teamId = bot.teamId || bot.team_id || '';
  const logoSrc = bot.teamLogoUrl || null;
  const teamLogoHtml = logoSrc
    ? `<img class="pc-team-ic" src="${esc(logoSrc)}" alt="${esc(bot.teamName || teamId)}" draggable="false" onerror="this.onerror=null;this.style.display='none';">`
    : `<span class="pc-lg">${esc(String(bot.version || 'SAM').slice(0, 4).toUpperCase())}</span>`;
  const ps = getPlaystyleInfo(bot);
  const owned = opts.owned !== undefined ? opts.owned : Boolean(findOwnedBot(bot.id));
  const inv = opts.inv || findOwnedBot(bot.id);
  const slot = inv && inv.inSquadSlot !== null && inv.inSquadSlot !== undefined ? inv.inSquadSlot : null;
  const fav = inv?.isFavorite;
  const s = bot.stats || { atk: bot.atk, def: bot.def, ctl: bot.ctl, pos: bot.pos, con: bot.con, rct: bot.rct };

  return `<div class="pc ${pcCls} pc-bot ${owned ? 'owned' : 'locked'} ${opts.extraClass || ''}" style="--w:${w}px;--ra:${esc(bot.rarity_accent || '#2fe0d2')};--rg:${esc(bot.rarity_glow || 'rgba(47,224,210,.45)')}">
    <div class="pc-top">
      <b class="pc-r">${bot.overall}</b>
      <span class="pc-p">${esc(posLbl)}</span>
      ${teamLogoHtml}
    </div>
    ${fav ? '<span class="pc-fav" title="Favorito">★</span>' : ''}
    ${slot !== null ? `<span class="pc-slot-tag">${SQUAD_SLOT_SHORT[slot] || 'TIT'}</span>` : ''}
    <div class="pc-img pc-bot-art">${playerPortraitHTML(bot)}</div>
    <div class="pc-n">${esc(bot.name)}</div>
    <div class="pc-ps" title="${esc(`${ps.label} · ${ps.botName}`)}">${esc(ps.shortLabel || ps.label)}</div>
    <div class="pc-s">
      ${BOT_STAT_META.map(m => `<span><b>${s[m.key] ?? 50}</b>${m.abbr}</span>`).join('')}
    </div>
  </div>`;
}

/* ---------------- Modal de Detalhes + Comparação de Carta ---------------- */
function openBotCardDetailModal(botId) {
  const bot = findCatalogBot(botId);
  if (!bot) return;
  const inv = findOwnedBot(botId);
  const owned = Boolean(inv);
  const slot = inv?.inSquadSlot;
  const comp = bot.compatibility || {};

  const statBars = BOT_STAT_META.map(m => {
    const val = bot.stats?.[m.key] ?? bot[m.key] ?? 50;
    return `<div class="bd-stat">
      <div class="bd-stat-top"><span>${esc(m.name)} (${m.abbr})</span><b>${val}</b></div>
      <div class="bd-bar"><i style="width:${val}%;background:${esc(bot.rarity_accent || '#2fe0d2')}"></i></div>
    </div>`;
  }).join('');

  const buttons = [];
  if (owned) {
    buttons.push({ label: slot !== null && slot !== undefined ? `Trocar posição (${SQUAD_SLOT_SHORT[slot]})` : 'Adicionar ao elenco', run: () => openAssignSlotPicker(bot) });
    if (slot !== null && slot !== undefined) {
      buttons.push({
        label: 'Retirar do elenco',
        run: async () => {
          const res = await window.rlutAPI.cards.removeFromSquad(bot.id);
          if (res?.ok) { applyCardsState(res.utCards); refreshPage(); toast(`${bot.name} retirado do elenco`); }
          else toast(res?.error || 'Falha ao retirar do elenco');
        },
      });
    }
    buttons.push({
      label: inv.isFavorite ? 'Remover dos favoritos' : 'Marcar como favorito ★',
      run: async () => {
        const res = await window.rlutAPI.cards.toggleFavorite(bot.id);
        if (res?.ok) { applyCardsState(res.utCards); refreshPage(); toast(res.isFavorite ? `${bot.name} marcado como favorito` : `${bot.name} removido dos favoritos`); }
      },
    });
  }
  buttons.push({ label: 'Comparar com outra carta', run: () => openComparePicker(bot.id) });
  buttons.push({ label: 'Editar atributos (Admin)', run: () => openAdminBotEditorModal(bot.id) });
  buttons.push({ label: 'Fechar' });

  const ps = getPlaystyleInfo(bot);
  const detLogoSrc = bot.teamLogoUrl || null;
  const teamLogo = detLogoSrc ? `<img class="bd-team-logo" src="${esc(detLogoSrc)}" alt="${esc(bot.teamName || '')}" onerror="this.onerror=null;this.style.display='none';">` : '';

  openOverlay({
    cls: 'bot-det-ov',
    hints: [['A', 'Selecionar'], ['B', 'Voltar']],
    html: `<div class="ov-title">${teamLogo}${esc(bot.name)} <small class="bd-ver-pill">${esc(bot.teamName || bot.version)} · ${esc(bot.position || 'ATA')} · OVR ${bot.overall}/99</small></div>
      <div class="bd-grid">
        <div class="bd-left">${botCardHTML(bot, 260, { owned, inv })}</div>
        <div class="bd-right">
          <div class="bd-ps-box">
            <small>PLAYSTYLE (MOTOR RLBOT)</small>
            <b>${esc(ps.label)} <span class="bd-ps-bot">· ${esc(ps.botName)}</span></b>
            <span>${esc(ps.description || '')}</span>
          </div>
          <div class="bd-info-row">
            <span><b>Time RLCS:</b> ${esc(bot.teamName || 'RLCS')} (${esc(bot.region || 'Global')})</span>
            <span><b>País:</b> ${esc(bot.nation || 'Internacional')}</span>
            <span><b>Raridade:</b> <em style="color:${esc(bot.rarity_accent)}">${esc(bot.rarity_name)}</em></span>
            <span><b>Status:</b> ${owned ? 'No seu inventário' : 'Ainda não obtida'}</span>
            <span><b>Overall (1–99):</b> ${esc(statsSourceLabel(bot.stats_source))}</span>
            <span><b>Preset Pro:</b> ${esc(bot.presetLabel || 'Fennec / Anodized Pearl / Cristiano / Alpha Boost')}</span>
            <span><b>RLBot v5:</b> ${esc(comp.statusLabel || 'Pronto offline')}</span>
          </div>
          <div class="bd-stats">${statBars}</div>
        </div>
      </div>
      <div class="ov-btns bd-btns">${buttons.map((b, i) => `<div class="btn nav ${i === 0 ? 'primary' : ''}" data-id="b${i}" data-i="${i}" ${i === 0 ? 'data-default' : ''}>${esc(b.label)}</div>`).join('')}</div>`,
    onSelect(el) {
      const b = buttons[+el?.dataset.i];
      if (!b) return;
      closeOverlay();
      b.run?.();
    },
  });
}

function openAssignSlotPicker(bot) {
  const invBySlot = {};
  for (const b of UT_CARDS.inventory) {
    if (b.inSquadSlot !== null && b.inSquadSlot !== undefined) invBySlot[b.inSquadSlot] = b;
  }
  pickList({
    title: `Escalar ${bot.name}`,
    sub: 'Escolha a posição no elenco titular',
    current: findOwnedBot(bot.id)?.inSquadSlot ?? null,
    options: [0, 1, 2].map(idx => ({
      value: idx,
      label: SQUAD_SLOT_NAMES[idx],
      meta: invBySlot[idx] ? `Atual: ${invBySlot[idx].name} (OVR ${invBySlot[idx].overall})` : 'Vazio',
    })),
    onPick: async slotIndex => {
      const res = await window.rlutAPI.cards.assignToSquad(bot.id, slotIndex);
      if (res?.ok) {
        applyCardsState(res.utCards);
        sfx('snap');
        refreshPage();
        toast(`${bot.name} escalado em ${SQUAD_SLOT_NAMES[slotIndex]}`);
      } else {
        toast(res?.error || 'Não foi possível escalar o bot');
      }
    },
  });
}

function openComparePicker(botAId) {
  const botA = findCatalogBot(botAId);
  if (!botA) return;
  const ownedIds = new Set((UT_CARDS.inventory || []).map(b => b.id));
  const others = [
    ...UT_CARDS.catalog.filter(b => b.id !== botAId && ownedIds.has(b.id)),
    ...UT_CARDS.catalog.filter(b => b.id !== botAId && !ownedIds.has(b.id)),
  ].slice(0, 120);
  pickList({
    title: `Comparar ${botA.name} com…`,
    sub: 'Seus jogadores e craques do catálogo',
    current: null,
    options: others.map(b => ({
      value: b.id,
      label: `${b.name} (${b.version})`,
      meta: `OVR ${b.overall} · ${b.rarity_name}`,
    })),
    onPick: botBId => openBotCompareModal(botAId, botBId),
  });
}

function openBotCompareModal(botAId, botBId) {
  const a = findCatalogBot(botAId);
  const b = findCatalogBot(botBId);
  if (!a || !b) return;
  const diffHtml = (va, vb) => {
    const d = va - vb;
    if (d > 0) return `<b class="cmp-pos">+${d}</b>`;
    if (d < 0) return `<b class="cmp-neg">${d}</b>`;
    return `<b class="cmp-eq">0</b>`;
  };
  const rows = [
    { name: 'Overall', va: a.overall, vb: b.overall },
    ...BOT_STAT_META.map(m => ({ name: `${m.name} (${m.abbr})`, va: a.stats?.[m.key] ?? 50, vb: b.stats?.[m.key] ?? 50 })),
  ];
  openOverlay({
    cls: 'cmp-ov',
    hints: [['A', 'Fechar'], ['B', 'Voltar']],
    html: `<div class="ov-title">Comparação de Cartas</div>
      <div class="ov-sub">${esc(a.name)} (${esc(a.rarity_name)}) vs ${esc(b.name)} (${esc(b.rarity_name)})</div>
      <div class="cmp-grid">
        <div class="cmp-card">${botCardHTML(a, 210)}</div>
        <div class="cmp-table">
          ${rows.map(r => `<div class="cmp-row">
            <span class="cmp-v">${r.va}</span>
            <span class="cmp-d">${diffHtml(r.va, r.vb)}</span>
            <span class="cmp-l">${esc(r.name)}</span>
            <span class="cmp-d">${diffHtml(r.vb, r.va)}</span>
            <span class="cmp-v">${r.vb}</span>
          </div>`).join('')}
        </div>
        <div class="cmp-card">${botCardHTML(b, 210)}</div>
      </div>
      <div class="ov-btns row3">
        <div class="btn nav" data-id="swap">Trocar 2ª carta</div>
        <div class="btn nav primary" data-id="close" data-default>Fechar</div>
      </div>`,
    onSelect(el) {
      if (el?.dataset.id === 'swap') { closeOverlay(); openComparePicker(botAId); }
      else closeOverlay();
    },
  });
}

/* ---------------- Abertura de Pacote com Revelação Progressiva ---------------- */
function openPackRevealModal(opening) {
  if (!opening || !Array.isArray(opening.cards)) return;
  // Revela da menor raridade para a maior raridade (suspense crescente!)
  const revealOrder = [...opening.cards].reverse();
  const topCard = opening.cards[0];
  let revealedCount = 0;
  let stage = 'intro'; // 'intro' | 'revealing' | 'done'

  const renderBody = ov => {
    const host = $('#pk-rev-host', ov);
    if (!host) return;
    if (stage === 'intro') {
      host.innerHTML = `<div class="pk-intro" style="--ra:${esc(topCard?.rarityAccent || '#2fe0d2')};--rg:${esc(topCard?.rarityGlow || 'rgba(47,224,210,.7)')}">
        <div class="pk-beam"></div>
        <div class="pk-shake">${packArt()}</div>
        <div class="pk-intro-lbl">Destaque: <b style="color:${esc(topCard?.rarityAccent || '#fff')}">${esc(topCard?.rarityName || 'RLBot')}</b></div>
      </div>`;
      return;
    }

    const cardsHtml = revealOrder.map((c, idx) => {
      const shown = idx < revealedCount;
      const fullBot = findCatalogBot(c.id) || {
        id: c.id, code: c.code, name: c.name, version: c.version, overall: c.overall,
        rarity_id: c.rarityId, rarity_name: c.rarityName, rarity_template: c.rarityTemplate,
        rarity_accent: c.rarityAccent, rarity_glow: c.rarityGlow, rarity_badge: c.rarityName,
        stats: { atk: 50, def: 50, ctl: 50, pos: 50, con: 50, rct: 50 },
      };
      if (!shown) {
        return `<div class="rv-slot hidden-card" style="--ra:${esc(c.rarityAccent)}">
          <div class="rv-back"><span>RLUT</span><small>${esc(c.rarityName)}</small></div>
        </div>`;
      }
      const isTop = idx === revealOrder.length - 1;
      return `<div class="rv-slot shown ${isTop ? 'is-top' : ''}" style="--ra:${esc(c.rarityAccent)};--rg:${esc(c.rarityGlow)}">
        ${botCardHTML(fullBot, isTop ? 204 : 182, { owned: true })}
        <div class="rv-badge ${c.isDuplicate ? 'dup' : 'new'}">${c.isDuplicate ? `REPETIDA · +${fmt(c.duplicateCoins)} moedas` : 'NOVA NO CLUBE'}</div>
      </div>`;
    }).join('');

    host.innerHTML = `<div class="rv-stage-grid">${cardsHtml}</div>`;
    const btnNext = $('[data-id="next"]', ov);
    if (btnNext) {
      btnNext.textContent = revealedCount < revealOrder.length
        ? `Revelar próxima (${revealedCount}/${revealOrder.length})`
        : 'Concluir';
    }
    const btnAll = $('[data-id="all"]', ov);
    if (btnAll) btnAll.classList.toggle('disabled', revealedCount >= revealOrder.length);
  };

  openOverlay({
    cls: 'pack-reveal-ov',
    hints: [['A', 'Revelar / Continuar'], ['X', 'Revelar todas'], ['B', 'Fechar']],
    html: `<div class="ov-title">${esc(opening.packName)}</div>
      <div class="ov-sub">${opening.newCount} carta(s) nova(s) no clube${opening.duplicateCoins ? ` · +${fmt(opening.duplicateCoins)} moedas por repetidas` : ''}</div>
      <div id="pk-rev-host"></div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="next" data-default>Revelar próxima</div>
        <div class="btn nav" data-id="all">Revelar todas</div>
      </div>`,
    mount(ov) {
      renderBody(ov);
      sfx('open');
      setTimeout(() => {
        if (!UI.overlay) return;
        stage = 'revealing';
        revealedCount = 1;
        sfx('snap');
        renderBody(ov);
      }, 750);
    },
    onSelect(el) {
      const ov = $('#overlay');
      if (stage === 'intro') {
        stage = 'revealing';
        revealedCount = 1;
        sfx('snap');
        renderBody(ov);
        return;
      }
      if (el?.dataset.id === 'all') {
        revealedCount = revealOrder.length;
        stage = 'done';
        sfx('level');
        renderBody(ov);
        return;
      }
      if (revealedCount < revealOrder.length) {
        revealedCount++;
        sfx(revealedCount === revealOrder.length ? 'level' : 'snap');
        if (revealedCount >= revealOrder.length) stage = 'done';
        renderBody(ov);
      } else {
        closeOverlay();
        refreshPage();
      }
    },
    onButton(b) {
      if (b === 'X') {
        stage = 'revealing';
        revealedCount = revealOrder.length;
        sfx('level');
        renderBody($('#overlay'));
      }
    },
    onClose() {
      refreshPage();
    },
  });
}

function openBotPackOddsModal(pack) {
  if (!pack) return;
  const rows = UT_CARDS.rarities.map(r => {
    const pct = Number(pack.probabilities?.[r.id] || 0);
    return `<div class="odds-row">
      <span><i class="swatch" style="background:${esc(r.accent_color)}"></i>${esc(r.name)}</span>
      <div class="odds-bar"><i style="width:${Math.min(100, pct)}%;background:${esc(r.accent_color)}"></i></div>
      <b>${pct.toFixed(1)}%</b>
    </div>`;
  }).join('');
  confirmBox({
    title: `Probabilidades · ${pack.name}`,
    cls: 'confirm',
    body: `<div class="ov-sub">${esc(pack.description)}</div>
      <div class="odds-list">${rows}</div>
      <div class="ov-body" style="font-size:16px;color:var(--teal)">
        Cartas por pacote: <b>${pack.card_count}</b>${pack.guaranteedMinRarityName ? ` · Garantia: 1+ <b>${esc(pack.guaranteedMinRarityName)}</b> ou superior` : ' · Sem garantia mínima fixa'}
      </div>`,
    buttons: [
      { label: 'Configurar probabilidades (Admin)', run: () => openAdminPackOddsModal(pack.id) },
      { label: 'Fechar' },
    ],
  });
}

async function buyBotPackFlow(pack) {
  if (!pack || !window.rlutAPI?.cards || UT_CARDS.busyOp) return;
  const buyWith = async currency => {
    if (UT_CARDS.busyOp) return;
    UT_CARDS.busyOp = true;
    const opId = genOpId('buy');
    try {
      const res = await window.rlutAPI.cards.buyPack({ packId: pack.id, currency, operationId: opId });
      if (!res?.ok) {
        sfx('error');
        toast(res?.error || 'Não foi possível comprar o pacote');
        return;
      }
      if (res.profile) hydrateStateFromProfile(res.profile);
      if (res.utCards) applyCardsState(res.utCards);
      tweenWallet();
      renderWallet();
      refreshPage();
      const clubPackId = res.clubPackId;
      confirmBox({
        title: 'Pacote comprado',
        body: `<div class="ov-sub">${esc(pack.name)} · salvo em Meus pacotes</div>`,
        buttons: [
          { label: 'Abrir agora', run: () => openStoredBotPack(clubPackId) },
          { label: 'Manter em Meus pacotes', run: () => toast(`${pack.name} guardado em Meus pacotes`) },
        ],
      });
    } finally {
      UT_CARDS.busyOp = false;
    }
  };

  const buttons = [];
  buttons.push({ label: `${ICON.coin}<span>${fmt(pack.coins_price)} Moedas</span>`, disabled: S.coins < pack.coins_price, run: () => buyWith('coins') });
  if (pack.points_price > 0) {
    buttons.push({ label: `${ICON.pts}<span>${fmt(pack.points_price)} RL Points</span>`, disabled: S.points < pack.points_price, run: () => buyWith('points') });
  }
  buttons.push({ label: 'Ver Probabilidades', run: () => openBotPackOddsModal(pack) });
  buttons.push({ label: 'Cancelar' });

  confirmBox({
    title: pack.name,
    body: `<div class="cf-row"><div class="cf-pack">${packArt()}</div><div class="ov-body">
      <b>${esc(pack.card_count)} cartas de bots RLBot</b>${pack.guaranteedMinRarityName ? ` · 1+ ${esc(pack.guaranteedMinRarityName)} garantida` : ''}<br>
      ${esc(pack.description)}
      <div class="bal"><span>${ICON.coin}${fmt(S.coins)}</span><span>${ICON.pts}${fmt(S.points)}</span></div>
    </div></div>`,
    buttons,
  });
}

async function openStoredBotPack(clubPackId) {
  if (!window.rlutAPI?.cards || UT_CARDS.busyOp) return;
  UT_CARDS.busyOp = true;
  const opId = genOpId('open');
  try {
    const res = await window.rlutAPI.cards.openPack({ clubPackId, operationId: opId });
    if (!res?.ok) {
      sfx('error');
      toast(res?.error || 'Não foi possível abrir o pacote');
      return;
    }
    if (res.profile) hydrateStateFromProfile(res.profile);
    if (res.utCards) applyCardsState(res.utCards);
    renderWallet();
    tweenWallet();
    openPackRevealModal(res);
  } finally {
    UT_CARDS.busyOp = false;
  }
}

/* ---------------- Painel Administrativo (Atributos, Pesos, Probabilidades, Novos Bots) ---------------- */
function openAdminBotEditorModal(botId) {
  const bot = findCatalogBot(botId);
  if (!bot) return;
  const playstyles = UT_CARDS.playstyles?.length ? UT_CARDS.playstyles : [getPlaystyleInfo(bot)];
  const positions = ['ATA', 'ARM', 'GOL'];
  const draft = {
    rarity_id: bot.rarity_id,
    playstyle_bot_id: bot.playstyleBotId || playstyles[0].botCardId,
    position: bot.position || 'ATA',
    version: bot.version,
    atk: bot.stats?.atk ?? 75,
    def: bot.stats?.def ?? 75,
    ctl: bot.stats?.ctl ?? 75,
    pos: bot.stats?.pos ?? 75,
    con: bot.stats?.con ?? 75,
    rct: bot.stats?.rct ?? 75,
  };

  const calcPreviewOvr = () => {
    const w = UT_CARDS.weights;
    let num = 0, den = 0;
    for (const m of BOT_STAT_META) {
      const wt = Number(w[m.weightKey] ?? 1);
      num += draft[m.key] * wt;
      den += wt;
    }
    return den > 0 ? Math.max(1, Math.min(99, Math.round(num / den))) : 50;
  };

  const paint = ov => {
    const rar = UT_CARDS.rarities.find(r => r.id === draft.rarity_id) || UT_CARDS.rarities[0];
    const ps = playstyles.find(p => p.botCardId === draft.playstyle_bot_id) || playstyles[0];
    const previewBot = {
      ...bot,
      rarity_id: rar.id, rarity_name: rar.name, rarity_template: rar.template_class,
      rarity_accent: rar.accent_color, rarity_glow: rar.glow_color, rarity_badge: rar.badge_label,
      playstyleBotId: ps.botCardId, playstyleLabel: ps.label, playstyleBotName: ps.botName, playstyleShort: ps.shortLabel,
      position: draft.position, version: draft.version, overall: calcPreviewOvr(),
      stats: { atk: draft.atk, def: draft.def, ctl: draft.ctl, pos: draft.pos, con: draft.con, rct: draft.rct },
    };
    const pv = $('#adm-card-pv', ov);
    if (pv) pv.innerHTML = botCardHTML(previewBot, 230, { owned: true });
    const rarEl = $('[data-id="rar"] .v', ov);
    if (rarEl) rarEl.textContent = rar.name;
    const psEl = $('[data-id="ps"] .v', ov);
    if (psEl) psEl.textContent = `${ps.label} · ${ps.botName}`;
    const posEl = $('[data-id="pos"] .v', ov);
    if (posEl) posEl.textContent = draft.position;
    for (const m of BOT_STAT_META) {
      const el = $(`[data-id="st-${m.key}"] .v`, ov);
      if (el) el.textContent = String(draft[m.key]);
    }
  };

  openOverlay({
    cls: 'club-ov',
    hints: [['A', 'Salvar / Incrementar'], ['B', 'Cancelar']],
    html: `<div class="ov-title">Admin · Configurar ${esc(bot.name)} (${esc(bot.teamName || bot.code)})</div>
      <div class="ov-sub">Use ◄ / ► para ajustar Playstyle (Bot), Raridade e Atributos (1 até 99). O Overall é recalculado em tempo real.</div>
      <div class="cc-grid">
        <div class="cc-left"><div id="adm-card-pv" style="display:flex;justify-content:center"></div></div>
        <div class="ov-list cc-form">
          <div class="row nav" data-id="ps" data-default><span>Playstyle (Bot)</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>
          <div class="row nav" data-id="rar"><span>Raridade</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>
          <div class="row nav" data-id="pos"><span>Posição</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>
          ${BOT_STAT_META.map(m => `<div class="row nav" data-id="st-${m.key}" data-stat="${m.key}"><span>${esc(m.name)} (${m.abbr})</span><em><i class="arr">‹</i><span class="v">${draft[m.key]}</span><i class="arr">›</i></em></div>`).join('')}
        </div>
      </div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="save">Salvar alterações</div>
        <div class="btn nav" data-id="max99">Definir 99</div>
        <div class="btn nav" data-id="cancel">Cancelar</div>
      </div>`,
    mount: paint,
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right')) return false;
      const step = dir === 'right' ? 1 : -1;
      if (el.dataset.id === 'ps') {
        const idx = playstyles.findIndex(p => p.botCardId === draft.playstyle_bot_id);
        draft.playstyle_bot_id = playstyles[(idx + step + playstyles.length) % playstyles.length].botCardId;
        sfx('tick'); paint($('#overlay')); return true;
      }
      if (el.dataset.id === 'rar') {
        const idx = UT_CARDS.rarities.findIndex(r => r.id === draft.rarity_id);
        draft.rarity_id = UT_CARDS.rarities[(idx + step + UT_CARDS.rarities.length) % UT_CARDS.rarities.length].id;
        sfx('tick'); paint($('#overlay')); return true;
      }
      if (el.dataset.id === 'pos') {
        const idx = positions.indexOf(draft.position);
        draft.position = positions[(idx + step + positions.length) % positions.length];
        sfx('tick'); paint($('#overlay')); return true;
      }
      if (el.dataset.stat) {
        const k = el.dataset.stat;
        draft[k] = Math.max(1, Math.min(99, draft[k] + step));
        sfx('tick'); paint($('#overlay')); return true;
      }
      return false;
    },
    async onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'ps' || el.dataset.id === 'rar' || el.dataset.id === 'pos' || el.dataset.stat) { this.onDir('right', el); return; }
      if (el.dataset.id === 'max99') {
        for (const m of BOT_STAT_META) draft[m.key] = 99;
        draft.rarity_id = 'ultimate';
        sfx('tick'); paint($('#overlay')); return;
      }
      if (el.dataset.id === 'save') {
        const res = await window.rlutAPI.cards.adminUpdateBot(bot.id, draft);
        if (res?.ok) {
          applyCardsState(res.utCards);
          closeOverlay();
          refreshPage();
          toast(`${bot.name} atualizado (OVR ${calcPreviewOvr()})`);
        } else toast(res?.error || 'Falha ao salvar jogador');
        return;
      }
      closeOverlay();
    },
  });
}

function openAdminWeightsModal() {
  const draft = { ...UT_CARDS.weights };
  const paint = ov => {
    for (const m of BOT_STAT_META) {
      const el = $(`[data-id="w-${m.weightKey}"] .v`, ov);
      if (el) el.textContent = Number(draft[m.weightKey]).toFixed(1);
    }
  };
  openOverlay({
    cls: 'confirm',
    hints: [['A', 'Salvar / Ajustar'], ['B', 'Voltar']],
    html: `<div class="ov-title">Fórmula de Cálculo do Overall</div>
      <div class="ov-sub">Overall = média ponderada dos 6 atributos. Use Esquerda / Direita para ajustar os pesos.</div>
      <div class="ov-list">
        ${BOT_STAT_META.map((m, i) => `<div class="row nav" data-id="w-${m.weightKey}" data-wk="${m.weightKey}" ${i === 0 ? 'data-default' : ''}><span>Peso · ${esc(m.name)} (${m.abbr})</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>`).join('')}
      </div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="save">Aplicar e recalcular catálogo</div>
        <div class="btn nav" data-id="cancel">Cancelar</div>
      </div>`,
    mount: paint,
    onDir(dir, el) {
      if (!el?.dataset.wk || (dir !== 'left' && dir !== 'right')) return false;
      const k = el.dataset.wk;
      draft[k] = Math.max(0, Math.min(5, Number((Number(draft[k]) + (dir === 'right' ? 0.5 : -0.5)).toFixed(1))));
      sfx('tick'); paint($('#overlay')); return true;
    },
    async onSelect(el) {
      if (!el) return;
      if (el.dataset.wk) { this.onDir('right', el); return; }
      if (el.dataset.id === 'save') {
        const res = await window.rlutAPI.cards.adminUpdateWeights(draft);
        if (res?.ok) { applyCardsState(res.utCards); closeOverlay(); refreshPage(); toast('Pesos de Overall aplicados a todos os bots'); }
        else toast(res?.error || 'Erro ao atualizar pesos');
        return;
      }
      closeOverlay();
    },
  });
}

function openAdminPackOddsModal(packId) {
  const pack = UT_CARDS.packs.find(p => p.id === packId);
  if (!pack) return;
  const draft = { ...(pack.rarityWeights || {}) };
  const paint = ov => {
    const total = UT_CARDS.rarities.reduce((s, r) => s + Math.max(0, Number(draft[r.id] || 0)), 0) || 1;
    for (const r of UT_CARDS.rarities) {
      const v = Math.max(0, Number(draft[r.id] || 0));
      const el = $(`[data-id="po-${r.id}"] .v`, ov);
      if (el) el.textContent = `${v.toFixed(1)} (${((v / total) * 100).toFixed(1)}%)`;
    }
  };
  openOverlay({
    cls: 'confirm',
    hints: [['A', 'Salvar / Ajustar'], ['B', 'Voltar']],
    html: `<div class="ov-title">Probabilidades · ${esc(pack.name)}</div>
      <div class="ov-sub">Ajuste os pesos de cada raridade (normalizados automaticamente para 100%).</div>
      <div class="ov-list">
        ${UT_CARDS.rarities.map((r, i) => `<div class="row nav" data-id="po-${r.id}" data-rid="${r.id}" ${i === 0 ? 'data-default' : ''}><span><i class="swatch" style="background:${esc(r.accent_color)}"></i>${esc(r.name)}</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>`).join('')}
      </div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="save">Salvar probabilidades</div>
        <div class="btn nav" data-id="cancel">Cancelar</div>
      </div>`,
    mount: paint,
    onDir(dir, el) {
      if (!el?.dataset.rid || (dir !== 'left' && dir !== 'right')) return false;
      const k = el.dataset.rid;
      draft[k] = Math.max(0, Number((Number(draft[k] || 0) + (dir === 'right' ? 5 : -5)).toFixed(1)));
      sfx('tick'); paint($('#overlay')); return true;
    },
    async onSelect(el) {
      if (!el) return;
      if (el.dataset.rid) { this.onDir('right', el); return; }
      if (el.dataset.id === 'save') {
        const res = await window.rlutAPI.cards.adminUpdatePackOdds(pack.id, draft);
        if (res?.ok) { applyCardsState(res.utCards); closeOverlay(); refreshPage(); toast(`Probabilidades de ${pack.name} atualizadas`); }
        else toast(res?.error || 'Erro ao atualizar probabilidades');
        return;
      }
      closeOverlay();
    },
  });
}

function openAdminAddBotModal() {
  const playstyles = UT_CARDS.playstyles?.length ? UT_CARDS.playstyles : [{ botCardId: 'bot-galactusv2', label: 'Malabarista+ · Técnico', botName: 'GalactusV2' }];
  const teams = [
    { id: 'free-agent', name: 'Sem Time (Agente Livre)', short: 'FA', region: 'SAM' },
    ...(UT_CARDS.rlcsTeams?.length ? UT_CARDS.rlcsTeams : [{ id: 'furia', name: 'FURIA', short: 'FUR' }]),
  ];
  const draft = {
    name: '',
    team_id: teams[0].id,
    playstyle_bot_id: playstyles[0].botCardId,
    rarity_id: 'epica',
    atk: 80, def: 80, ctl: 80, pos: 80, con: 80, rct: 80,
  };
  openOverlay({
    cls: 'confirm',
    hints: [['A', 'Confirmar'], ['B', 'Cancelar']],
    html: `<div class="ov-title">Adicionar Novo Jogador ao Catálogo</div>
      <div class="ov-sub">Escolha nome, time RLCS, Playstyle (motor RLBot) e Overall (até 99).</div>
      <div class="ov-list cc-form">
        <div class="row nav inp" data-id="bname" data-default><span>Nome do jogador</span><input id="ab-name" type="text" maxlength="28" placeholder="Ex: Kaydop"></div>
        <div class="row nav" data-id="bteam"><span>Time RLCS</span><em><i class="arr">‹</i><span class="v">${esc(teams[0].name)}</span><i class="arr">›</i></em></div>
        <div class="row nav" data-id="bps"><span>Playstyle (Bot)</span><em><i class="arr">‹</i><span class="v">${esc(`${playstyles[0].label} · ${playstyles[0].botName}`)}</span><i class="arr">›</i></em></div>
        <div class="row nav" data-id="bovr"><span>Overall base (1–99)</span><em><i class="arr">‹</i><span class="v">80</span><i class="arr">›</i></em></div>
        <div class="row nav" data-id="brar"><span>Raridade</span><em><i class="arr">‹</i><span class="v">Épica</span><i class="arr">›</i></em></div>
      </div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="create">Cadastrar Jogador</div>
        <div class="btn nav" data-id="cancel">Cancelar</div>
      </div>`,
    mount(ov) {
      $('#ab-name', ov)?.addEventListener('input', e => { draft.name = e.target.value; });
    },
    onFocus(el) { const inp = el?.querySelector('input'); if (inp) inp.focus(); else document.activeElement?.blur?.(); },
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right')) return false;
      const step = dir === 'right' ? 1 : -1;
      const ov = $('#overlay');
      if (el.dataset.id === 'bteam') {
        const i = teams.findIndex(t => t.id === draft.team_id);
        const next = teams[(i + step + teams.length) % teams.length];
        draft.team_id = next.id;
        $('[data-id="bteam"] .v', ov).textContent = next.name;
        sfx('tick'); return true;
      }
      if (el.dataset.id === 'bps') {
        const i = playstyles.findIndex(p => p.botCardId === draft.playstyle_bot_id);
        const next = playstyles[(i + step + playstyles.length) % playstyles.length];
        draft.playstyle_bot_id = next.botCardId;
        $('[data-id="bps"] .v', ov).textContent = `${next.label} · ${next.botName}`;
        sfx('tick'); return true;
      }
      if (el.dataset.id === 'bovr') {
        const nextVal = Math.max(1, Math.min(99, draft.atk + step));
        draft.atk = draft.def = draft.ctl = draft.pos = draft.con = draft.rct = nextVal;
        $('[data-id="bovr"] .v', ov).textContent = String(nextVal);
        sfx('tick'); return true;
      }
      if (el.dataset.id === 'brar') {
        const i = UT_CARDS.rarities.findIndex(r => r.id === draft.rarity_id);
        const next = UT_CARDS.rarities[(i + step + UT_CARDS.rarities.length) % UT_CARDS.rarities.length];
        draft.rarity_id = next.id;
        $('[data-id="brar"] .v', ov).textContent = next.name;
        sfx('tick'); return true;
      }
      return false;
    },
    async onSelect(el) {
      if (!el) return;
      if (['bteam', 'bps', 'bovr', 'brar'].includes(el.dataset.id)) { this.onDir('right', el); return; }
      if (el.dataset.id === 'create') {
        draft.name = ($('#ab-name', $('#overlay'))?.value || '').trim();
        const res = await window.rlutAPI.cards.adminAddBot(draft);
        if (res?.ok) { applyCardsState(res.utCards); closeOverlay(); refreshPage(); toast(`Jogador "${draft.name}" (${res.code}) adicionado ao catálogo`); }
        else toast(res?.error || 'Não foi possível cadastrar jogador');
        return;
      }
      if (el.dataset.id === 'cancel') closeOverlay();
      else setFocus($('#overlay [data-id="create"]'));
    },
    onClose() { document.activeElement?.blur?.(); },
  });
}

/* ---------------- Layouts da Etapa 3 ---------------- */
function registerBotCardLayouts(LAYOUTS) {
  /* ----- collection (Coleção / Inventário de Jogadores RLCS + Playstyles) ----- */
  LAYOUTS.collection = {
    hints: () => [['A', 'Detalhes / Ações'], ['B', 'Voltar'], ['X', 'Comparar'], ['Y', 'Limpar filtros']],
    filtered() {
      const f = UT_CARDS.colFilter;
      let list = f.view === 'catalog'
        ? UT_CARDS.catalog.map(b => ({ bot: b, inv: findOwnedBot(b.id) }))
        : UT_CARDS.inventory.map(inv => ({ bot: findCatalogBot(inv.id) || inv, inv }));
      if (f.view === 'favorites') list = list.filter(x => x.inv?.isFavorite);
      if (f.view === 'squad') list = list.filter(x => x.inv && x.inv.inSquadSlot !== null && x.inv.inSquadSlot !== undefined);
      if (f.rarity !== 'ALL') list = list.filter(x => x.bot.rarity_id === f.rarity);
      if (f.region && f.region !== 'ALL') list = list.filter(x => x.bot.region === f.region);
      if (f.query.trim()) {
        const q = f.query.trim().toLowerCase();
        list = list.filter(x =>
          x.bot.name.toLowerCase().includes(q)
          || x.bot.code.toLowerCase().includes(q)
          || (x.bot.teamName || '').toLowerCase().includes(q)
          || (x.bot.playstyleLabel || '').toLowerCase().includes(q)
          || (x.bot.playstyleBotName || '').toLowerCase().includes(q)
        );
      }
      const sorters = {
        overall_desc: (a, b) => (b.bot.overall - a.bot.overall) || (b.bot.rarity_tier - a.bot.rarity_tier) || a.bot.name.localeCompare(b.bot.name),
        overall_asc: (a, b) => (a.bot.overall - b.bot.overall) || a.bot.name.localeCompare(b.bot.name),
        rarity_desc: (a, b) => (b.bot.rarity_tier - a.bot.rarity_tier) || (b.bot.overall - a.bot.overall),
        name_asc: (a, b) => a.bot.name.localeCompare(b.bot.name),
        recent: (a, b) => (b.inv?.acquiredAt || 0) - (a.inv?.acquiredAt || 0),
      };
      return list.sort(sorters[f.sort] || sorters.overall_desc);
    },
    render() {
      const f = UT_CARDS.colFilter;
      const list = this.filtered();
      const views = [
        { id: 'owned', label: `Meu Inventário (${UT_CARDS.inventory.length}/${UT_CARDS.catalog.length})` },
        { id: 'catalog', label: `Catálogo RLCS (${UT_CARDS.catalog.length})` },
        { id: 'squad', label: 'No Elenco' },
        { id: 'favorites', label: 'Favoritos ★' },
      ];
      const regions = ['ALL', 'SAM', 'NA', 'EU', 'MENA', 'OCE', 'APAC', 'SSA', 'FA'];
      const sorts = [
        { id: 'overall_desc', label: 'Overall ↓' },
        { id: 'overall_asc', label: 'Overall ↑' },
        { id: 'rarity_desc', label: 'Raridade ↓' },
        { id: 'name_asc', label: 'Nome A–Z' },
        { id: 'recent', label: 'Recentes' },
      ];
      const sortLabel = (sorts.find(s => s.id === f.sort) || sorts[0]).label;
      const limit = Math.max(72, UT_CARDS.colLimit || 72);
      const visible = list.slice(0, limit);
      const remaining = list.length - visible.length;
      return `<div class="col-wrap">
        <div class="col-top stg">
          <div>
            <h2>Coleção de Jogadores RLCS</h2>
            <p>${UT_CARDS.inventory.length} de ${UT_CARDS.catalog.length} jogadores (RLCS + RL Career Hub) · Mostrando ${visible.length} de ${list.length} · Overall até 99</p>
          </div>
          <div class="col-search-box">
            <input id="col-search-in" type="text" maxlength="28" placeholder="Pesquisar jogador, time ou playstyle…" value="${esc(f.query)}">
          </div>
        </div>
        <div class="col-bar stg">
          <div class="col-chips">
            ${views.map(v => `<span class="col-chip nav ${f.view === v.id ? 'on' : ''}" data-id="vw-${v.id}" data-view="${v.id}">${esc(v.label)}</span>`).join('')}
          </div>
          <div class="col-chips">
            ${regions.map(r => `<span class="col-chip nav ${(f.region || 'ALL') === r ? 'on' : ''}" data-id="reg-${r}" data-reg="${r}">${r === 'ALL' ? 'Todas' : r}</span>`).join('')}
            <span class="col-chip nav" data-id="sort">Ordenar: <b>${esc(sortLabel)}</b></span>
            <span class="col-chip nav" data-id="admin">Admin Atributos</span>
          </div>
        </div>
        <div class="col-rar-bar stg">
          <span class="col-rchip nav ${f.rarity === 'ALL' ? 'on' : ''}" data-id="rar-ALL" data-rar="ALL">Todas</span>
          ${UT_CARDS.rarities.map(r => `<span class="col-rchip nav ${f.rarity === r.id ? 'on' : ''}" style="--rc:${esc(r.accent_color)}" data-id="rar-${r.id}" data-rar="${r.id}">${esc(r.name)}</span>`).join('')}
        </div>
        <div class="col-grid">
          ${visible.length ? visible.map((x, i) => {
            const ps = getPlaystyleInfo(x.bot);
            return `<div class="col-item nav" data-id="bot-${x.bot.id}" data-bot="${x.bot.id}" ${i === 0 ? 'data-default' : ''}>
              ${botCardHTML(x.bot, 194, { owned: Boolean(x.inv), inv: x.inv })}
              <div class="col-sub">
                <span>${esc(x.bot.teamName || '')}</span> · <em style="color:var(--teal);font-style:normal">${esc(ps.botName)}</em>
              </div>
            </div>`;
          }).join('') + (remaining > 0 ? `<div style="grid-column:1/-1;display:flex;justify-content:center;padding:12px 0 24px"><div class="btn nav primary" data-id="col-more" style="min-width:340px">Carregar mais (+${Math.min(72, remaining)} de ${remaining} restantes)</div></div>` : '') : '<div class="empty" style="grid-column:1/-1;padding-top:90px">Nenhuma carta corresponde aos filtros atuais.</div>'}
        </div>
      </div>`;
    },
    mount(page) {
      const inp = $('#col-search-in', page);
      if (inp) {
        inp.addEventListener('input', () => {
          UT_CARDS.colFilter.query = inp.value;
          UT_CARDS.colLimit = 72;
          refreshPage();
          const newInp = $('#col-search-in', UI.page);
          if (newInp) { newInp.focus(); newInp.setSelectionRange(newInp.value.length, newInp.value.length); }
        });
      }
    },
    onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'col-more') { UT_CARDS.colLimit = (UT_CARDS.colLimit || 72) + 72; refreshPage(); return; }
      if (el.dataset.view) { UT_CARDS.colFilter.view = el.dataset.view; UT_CARDS.colLimit = 72; refreshPage(); return; }
      if (el.dataset.reg) { UT_CARDS.colFilter.region = el.dataset.reg; UT_CARDS.colLimit = 72; refreshPage(); return; }
      if (el.dataset.rar) { UT_CARDS.colFilter.rarity = el.dataset.rar; UT_CARDS.colLimit = 72; refreshPage(); return; }
      if (el.dataset.id === 'sort') {
        const order = ['overall_desc', 'overall_asc', 'rarity_desc', 'name_asc', 'recent'];
        const i = order.indexOf(UT_CARDS.colFilter.sort);
        UT_CARDS.colFilter.sort = order[(i + 1) % order.length];
        UT_CARDS.colLimit = 72;
        refreshPage(); return;
      }
      if (el.dataset.id === 'admin') { go('sec:opcoes/utadmin'); return; }
      if (el.dataset.bot) openBotCardDetailModal(el.dataset.bot);
    },
    onButton(b, el) {
      if (b === 'X' && el?.dataset.bot) openComparePicker(el.dataset.bot);
      if (b === 'Y') {
        UT_CARDS.colFilter = { view: 'owned', rarity: 'ALL', region: 'ALL', sort: 'overall_desc', query: '' };
        UT_CARDS.colLimit = 72;
        refreshPage();
        toast('Filtros da coleção limpos');
      }
    },
  };

  /* ----- botstore (Loja > Pacotes RLBot — Design original FC 26) ----- */
  const BOT_STORE_CATS = [
    { id: 'ALL', name: 'Todos os pacotes' },
    { id: 'basico', name: 'Pacotes Básicos' },
    { id: 'especial', name: 'Pacotes Especiais' },
    { id: 'premium', name: 'Pacotes Premium' },
  ];

  function botStorePacksForCat(catId) {
    if (!catId || catId === 'ALL') return UT_CARDS.packs || [];
    return (UT_CARDS.packs || []).filter(p => p.category === catId);
  }

  function botPackPriceHTML(p) {
    if (!p) return '';
    return `${ICON.coin}<b>${fmt(p.coins_price)}</b>${p.points_price > 0 ? `<span class="ou">ou</span>${ICON.pts}<b>${fmt(p.points_price)}</b>` : ''}`;
  }

  function botStoreHeadHTML(p, mine = false) {
    if (!p) return `<h2 class="pk-title">${mine ? 'Meus pacotes' : 'Loja de Pacotes RLBot'}</h2>`;
    if (mine) {
      return `<div class="pk-meta"><span>Guardado</span><span>${esc(formatDateBr(p.acquiredAt))}</span></div>
        <h2 class="pk-title">${esc(p.name)}${ICON.swap}</h2>
        <p class="pk-desc"><span class="pk-d">${esc(p.description || `${p.cardCount} cartas de bots RLBot`)}</span></p>`;
    }
    const guar = p.guaranteedMinRarityName ? `Garantia: 1+ ${p.guaranteedMinRarityName}` : 'Probabilidades abertas';
    return `<div class="pk-meta"><span class="pv">${ICON.eye}Probabilidades verificáveis</span><span>${esc(guar)}</span><span>Categoria: ${esc(p.category)}</span></div>
      <h2 class="pk-title">${esc(p.name)}${ICON.swap}</h2>
      <p class="pk-desc"><span class="pk-d">${esc(p.description)}</span><span class="pk-link" data-btn="X">${ICON.eye}Ver probabilidades do pacote</span></p>`;
  }

  function setBotStoreHead(p, mine = false) {
    const h = $('[data-head]', UI.page);
    const key = p ? String(mine ? p.clubPackId : p.id) : '';
    if (!h || (h.dataset.pack === key && h.dataset.ready)) return;
    h.dataset.pack = key;
    h.dataset.ready = 1;
    h.innerHTML = botStoreHeadHTML(p, mine);
    restart(h, 'swap');
  }

  function botStoreCardsHTML(packs) {
    if (!packs.length) return '<div class="pk-empty">Nenhum pacote disponível nesta categoria.</div>';
    return packs.map((p, i) => `<div class="pk nav" data-id="pk:${esc(p.id)}" data-pack="${esc(p.id)}" ${i === 0 ? 'data-default' : ''}>
      <div class="pk-card">${packArt()}${i === 0 ? `<span class="pk-eye">${ICON.eye}</span>` : ''}
        <div class="pk-info">
          <div><small>RLCS</small>${ICON.person.replace('<svg', '<svg style="color:#fff"')}</div>
          <div><small>Cartas</small><b>${p.card_count}</b></div>
          <div><small>Garantia</small><b>${esc(p.guaranteedMinRarityName ? p.guaranteedMinRarityName.slice(0, 4).toUpperCase() : 'LIVRE')}</b></div>
        </div>
      </div>
      <div class="pk-price">${botPackPriceHTML(p)}</div>
    </div>`).join('');
  }

  LAYOUTS.botstore = {
    hints: () => [['A', 'Comprar pacote'], ['B', 'Voltar'], ['X', 'Probabilidades'], ['RS', 'Probabilidades']],
    render() {
      const catId = UT_CARDS.storeCat || 'ALL';
      const packs = botStorePacksForCat(catId);
      return `<ul class="cats">${BOT_STORE_CATS.map((c, i) => `<li class="cat nav stg ${c.id === catId ? 'sel' : ''}" data-id="c${i}" data-cat="${c.id}">${esc(c.name)}</li>`).join('')}</ul>
        <div class="pk-head stg" data-head></div>
        <div class="pk-view"><div class="pk-track" data-carousel="start" data-pad="14">${botStoreCardsHTML(packs)}</div></div>
        <div class="car-next pk-arrow"></div>`;
    },
    mount() {
      const packs = botStorePacksForCat(UT_CARDS.storeCat || 'ALL');
      setBotStoreHead(packs[0] || null, false);
    },
    onFocus(el) {
      if (!el) return;
      if (el.dataset.cat) {
        const cid = el.dataset.cat;
        if (UT_CARDS.storeCat !== cid) {
          UT_CARDS.storeCat = cid;
          $$('.cat', UI.page).forEach(c => c.classList.toggle('sel', c.dataset.cat === cid));
          const packs = botStorePacksForCat(cid);
          const tr = $('.pk-track', UI.page);
          if (tr) {
            tr.innerHTML = botStoreCardsHTML(packs);
            tr.dataset.x = 0;
            tr.style.transition = 'none';
            tr.style.transform = '';
            void tr.offsetWidth;
            tr.style.transition = '';
            restart(tr, 'swap');
          }
          setBotStoreHead(packs[0] || null, false);
        }
      } else if (el.dataset.pack) {
        const pack = (UT_CARDS.packs || []).find(p => p.id === el.dataset.pack);
        setBotStoreHead(pack, false);
        $$('.pk-eye', UI.page).forEach(e => e.remove());
        $('.pk-card', el)?.insertAdjacentHTML('beforeend', `<span class="pk-eye">${ICON.eye}</span>`);
      }
    },
    onSelect(el) {
      if (!el) return;
      if (el.dataset.cat) {
        const def = $('.pk[data-default]', UI.page) || $('.pk', UI.page);
        if (def) setFocus(def);
        return;
      }
      const pack = (UT_CARDS.packs || []).find(p => p.id === el.dataset.pack);
      if (pack) buyBotPackFlow(pack);
    },
    onButton(b, el) {
      const pid = el?.dataset.pack || $('[data-head]', UI.page)?.dataset.pack;
      if ((b === 'X' || b === 'RS') && pid) {
        const pack = (UT_CARDS.packs || []).find(p => p.id === pid);
        if (pack) openBotPackOddsModal(pack);
      }
    },
  };

  /* ----- botpacks (Loja > Meus Pacotes — Design original FC 26) ----- */
  LAYOUTS.botpacks = {
    hints: () => [['A', 'Abrir pacote'], ['B', 'Voltar']],
    render() {
      const list = UT_CARDS.myPacks || [];
      return `<ul class="cats"><li class="cat nav stg sel" data-id="c0" data-cat="mine">Meus pacotes (${list.length})</li></ul>
        <div class="pk-head stg" data-head></div>
        <div class="pk-view"><div class="pk-track" data-carousel="start" data-pad="14">${list.length
          ? list.map((p, i) => `<div class="pk nav" data-id="mp:${p.clubPackId}" data-cpid="${p.clubPackId}" ${i === 0 ? 'data-default' : ''}>
              <div class="pk-card">${packArt()}
                <div class="pk-info">
                  <div><small>RLCS</small>${ICON.person.replace('<svg', '<svg style="color:#fff"')}</div>
                  <div><small>Cartas</small><b>${p.cardCount}</b></div>
                  <div><small>Status</small><b>OK</b></div>
                </div>
              </div>
              <div class="pk-price"><span class="own">Abrir</span></div>
            </div>`).join('')
          : '<div class="pk-empty">Você não tem pacotes guardados.<br>Compre pacotes na aba Pacotes RLBot.</div>'
        }</div></div>
        <div class="car-next pk-arrow"></div>`;
    },
    mount() {
      setBotStoreHead((UT_CARDS.myPacks || [])[0] || null, true);
    },
    onFocus(el) {
      if (el?.dataset.cpid) {
        const p = (UT_CARDS.myPacks || []).find(x => String(x.clubPackId) === el.dataset.cpid);
        setBotStoreHead(p || null, true);
      }
    },
    onSelect(el) {
      if (!el) return;
      if (el.dataset.cat) {
        const first = $('.pk', UI.page);
        if (first) setFocus(first);
        return;
      }
      if (!el.dataset.cpid) return;
      openStoredBotPack(Number(el.dataset.cpid));
    },
  };

  /* ----- packhistory (Loja > Histórico de Pacotes) ----- */
  LAYOUTS.packhistory = {
    hints: () => [['A', 'Ver cartas'], ['B', 'Voltar']],
    render() {
      const items = UT_CARDS.openings;
      return `<div class="ptitle stg"><h2>Histórico de Pacotes Abertos</h2><p>${items.length} abertura(s) registrada(s) no banco SQLite</p></div>
        <div class="ut-full-hist stg">
          ${items.length ? items.map((op, i) => `<div class="row nav ut-fh-row" data-id="op-${op.id}" data-idx="${i}" ${i === 0 ? 'data-default' : ''}>
            <span><b>${esc(op.packName)}</b> · <small>${esc(formatDateBr(op.openedAt))}</small></span>
            <em>${op.cards.length} cartas (${op.newCount} nova(s))${op.duplicateCoins ? ` · +${fmt(op.duplicateCoins)} moedas` : ''} · ${(op.cards.map(c => c.name).slice(0, 3).join(', '))}</em>
          </div>`).join('') : '<div class="empty">Nenhum pacote aberto ainda.</div>'}
        </div>`;
    },
    onSelect(el) {
      const op = UT_CARDS.openings[Number(el?.dataset.idx)];
      if (!op) return;
      confirmBox({
        title: `${op.packName}`,
        cls: 'rl-logs-ov',
        body: `<div class="ov-sub">Aberto em ${esc(formatDateBr(op.openedAt))} · Operação: ${esc(op.operationId)}</div>
          <div class="rv-stage-grid" style="margin-top:16px">${op.cards.map(c => {
            const full = findCatalogBot(c.id) || { ...c, rarity_id: c.rarityId, rarity_name: c.rarityName, rarity_template: c.rarityTemplate, rarity_accent: c.rarityAccent, rarity_glow: c.rarityGlow, stats: { atk: 50, def: 50, ctl: 50, pos: 50, con: 50, rct: 50 } };
            return `<div class="rv-slot shown">${botCardHTML(full, 162, { owned: true })}<div class="rv-badge ${c.isDuplicate ? 'dup' : 'new'}">${c.isDuplicate ? `REPETIDA +${fmt(c.duplicateCoins)}` : 'NOVA'}</div></div>`;
          }).join('')}</div>`,
        buttons: [{ label: 'Fechar' }],
      });
    },
  };

  /* ----- utadmin (Opções > Admin UT) ----- */
  LAYOUTS.utadmin = {
    hints: () => [['A', 'Configurar'], ['B', 'Voltar']],
    render() {
      const w = UT_CARDS.weights;
      return `<div class="ptitle stg"><h2>Administração · Cartas, Overall e Pacotes</h2><p>Configure atributos dos bots, pesos da fórmula de Overall, probabilidades de pacotes e novos bots</p></div>
        <div class="adm-grid">
          <div class="adm-col stg">
            <h3>Catálogo de Jogadores RLCS (${UT_CARDS.catalog.length})</h3>
            <div class="adm-list">
              ${UT_CARDS.catalog.map((b, i) => `<div class="row nav adm-row" data-id="eb-${b.id}" data-bot="${b.id}" ${i === 0 ? 'data-default' : ''}>
                <span><b>${esc(b.name)}</b> <small>${esc(b.teamName || b.code)} · ${esc(b.playstyleShort || b.playstyleLabel || '')} (${esc(b.playstyleBotName || '')})</small></span>
                <em><i class="swatch" style="background:${esc(b.rarity_accent)}"></i>${esc(b.rarity_name)} · OVR ${b.overall}</em>
              </div>`).join('')}
            </div>
          </div>
          <div class="adm-col stg">
            <h3>Regras de Overall (1–99) e Pacotes</h3>
            <div class="adm-box">
              <div class="row nav" data-id="weights"><span>Pesos do cálculo de Overall</span><em>ATK ${w.w_atk} · DEF ${w.w_def} · CTL ${w.w_ctl} · POS ${w.w_pos} · CON ${w.w_con} · RCT ${w.w_rct}</em></div>
              <div class="row nav" data-id="add-bot"><span>+ Adicionar novo jogador ao catálogo</span><em>Playstyle + OVR 99</em></div>
            </div>
            <h3 style="margin-top:20px">Probabilidades dos Pacotes</h3>
            <div class="adm-list sm">
              ${UT_CARDS.packs.map(p => `<div class="row nav adm-row" data-id="ep-${p.id}" data-pack="${p.id}">
                <span><b>${esc(p.name)}</b> <small>(${esc(p.category)})</small></span>
                <em>${p.card_count} cartas · Editar %</em>
              </div>`).join('')}
            </div>
          </div>
        </div>`;
    },
    onSelect(el) {
      if (!el) return;
      if (el.dataset.bot) { openAdminBotEditorModal(el.dataset.bot); return; }
      if (el.dataset.pack) { openAdminPackOddsModal(el.dataset.pack); return; }
      if (el.dataset.id === 'weights') { openAdminWeightsModal(); return; }
      if (el.dataset.id === 'add-bot') { openAdminAddBotModal(); }
    },
  };
}
