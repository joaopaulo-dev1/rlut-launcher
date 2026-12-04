'use strict';
/* =========================================================================
   RLUT — Etapa 2: Estrutura do Ultimate Team
   Sistema de Clubes, Identidade Visual, Escudos, Perfil, Histórico e SQLite.
   ========================================================================= */

const CREST_STYLES = [
  { id: 'shield', name: 'Escudo Clássico' },
  { id: 'hex', name: 'Hexágono Arena' },
  { id: 'wing', name: 'Asas Supersonic' },
  { id: 'crown', name: 'Coroa Campeão' },
  { id: 'turbo', name: 'Emblema Turbo' },
  { id: 'diamond', name: 'Diamante Elite' },
];

const RLCS_TEAM_LOGOS = [
  // SAM (América do Sul)
  { id: 'furia', style: 'team:furia', name: 'FURIA Esports', tag: 'FUR', region: 'SAM', primaryColor: '#ffffff', secondaryColor: '#142444', img: 'assets/club-logos/furia.png' },
  { id: 'team-secret', style: 'team:team-secret', name: 'Team Secret', tag: 'SEC', region: 'SAM', primaryColor: '#2fe0d2', secondaryColor: '#142444', img: 'assets/club-logos/team-secret.png' },
  { id: 'mibr', style: 'team:mibr', name: 'MIBR', tag: 'MIBR', region: 'SAM', primaryColor: '#22d07c', secondaryColor: '#142444', img: 'assets/club-logos/mibr.png' },
  { id: 'pain-gaming', style: 'team:pain-gaming', name: 'paiN Gaming', tag: 'PNG', region: 'SAM', primaryColor: '#e63946', secondaryColor: '#142444', img: 'assets/club-logos/pain-gaming.png' },
  { id: 'kru-esports', style: 'team:kru-esports', name: 'KRÜ Esports', tag: 'KRU', region: 'SAM', primaryColor: '#9d4ae6', secondaryColor: '#142444', img: 'assets/club-logos/kru-esports.png' },
  { id: 'w7m', style: 'team:w7m', name: 'w7m esports', tag: 'W7M', region: 'SAM', primaryColor: '#e63946', secondaryColor: '#142444', img: 'assets/club-logos/w7m.png' },
  { id: 'nip', style: 'team:nip', name: 'Ninjas in Pyjamas', tag: 'NIP', region: 'SAM', primaryColor: '#f5c400', secondaryColor: '#142444', img: 'assets/club-logos/nip.png' },
  // NA (América do Norte)
  { id: 'g2-esports', style: 'team:g2-esports', name: 'G2 Esports', tag: 'G2', region: 'NA', primaryColor: '#e63946', secondaryColor: '#142444', img: 'assets/club-logos/g2-esports.png' },
  { id: 'nrg', style: 'team:nrg', name: 'NRG', tag: 'NRG', region: 'NA', primaryColor: '#2fe0d2', secondaryColor: '#142444', img: 'assets/club-logos/nrg.png' },
  { id: 'geng', style: 'team:geng', name: 'Gen.G', tag: 'GENG', region: 'NA', primaryColor: '#f5c400', secondaryColor: '#142444', img: 'assets/club-logos/geng.png' },
  { id: 'spacestation', style: 'team:spacestation', name: 'Spacestation Gaming', tag: 'SSG', region: 'NA', primaryColor: '#f5c400', secondaryColor: '#142444', img: 'assets/club-logos/spacestation.png' },
  { id: 'complexity', style: 'team:complexity', name: 'Complexity Gaming', tag: 'COL', region: 'NA', primaryColor: '#2f8dff', secondaryColor: '#142444', img: 'assets/club-logos/complexity.png' },
  { id: 'cloud9', style: 'team:cloud9', name: 'Cloud9', tag: 'C9', region: 'NA', primaryColor: '#2f8dff', secondaryColor: '#142444', img: 'assets/club-logos/cloud9.png' },
  { id: 'shopify-rebellion', style: 'team:shopify-rebellion', name: 'Shopify Rebellion', tag: 'SR', region: 'NA', primaryColor: '#2fe0d2', secondaryColor: '#142444', img: 'assets/club-logos/shopify-rebellion.png' },
  // EU (Europa)
  { id: 'vitality', style: 'team:vitality', name: 'Team Vitality', tag: 'VIT', region: 'EU', primaryColor: '#f5c400', secondaryColor: '#142444', img: 'assets/club-logos/vitality.png' },
  { id: 'karmine-corp', style: 'team:karmine-corp', name: 'Karmine Corp', tag: 'KC', region: 'EU', primaryColor: '#2f8dff', secondaryColor: '#142444', img: 'assets/club-logos/karmine-corp.png' },
  { id: 'team-bds', style: 'team:team-bds', name: 'Team BDS', tag: 'BDS', region: 'EU', primaryColor: '#9d4ae6', secondaryColor: '#142444', img: 'assets/club-logos/team-bds.png' },
  { id: 'gentle-mates', style: 'team:gentle-mates', name: 'Gentle Mates', tag: 'M8', region: 'EU', primaryColor: '#9d4ae6', secondaryColor: '#142444', img: 'assets/club-logos/gentle-mates.png' },
  { id: 'team-liquid', style: 'team:team-liquid', name: 'Team Liquid', tag: 'TL', region: 'EU', primaryColor: '#2f8dff', secondaryColor: '#142444', img: 'assets/club-logos/team-liquid.png' },
  { id: 'dignitas', style: 'team:dignitas', name: 'Dignitas', tag: 'DIG', region: 'EU', primaryColor: '#f5c400', secondaryColor: '#142444', img: 'assets/club-logos/dignitas.png' },
  { id: 'moist', style: 'team:moist', name: 'Moist Esports', tag: 'MST', region: 'EU', primaryColor: '#2fe0d2', secondaryColor: '#142444', img: 'assets/club-logos/moist.png' },
];

const RLCS_LOGO_MAP = Object.fromEntries(RLCS_TEAM_LOGOS.map(t => [t.style, t]));
const ALL_CLUB_ICONS = [
  ...RLCS_TEAM_LOGOS.map(t => ({ style: t.style, name: t.name, region: t.region, team: t })),
  ...CREST_STYLES.map(s => ({ style: s.id, name: s.name, region: 'RLUT', team: null })),
];

function getClubIconLabel(style) {
  const tm = RLCS_LOGO_MAP[style];
  if (tm) return `${tm.name} (${tm.region})`;
  return (CREST_STYLES.find(s => s.id === style) || CREST_STYLES[0]).name;
}

const CLUB_COLORS = [
  { hex: '#2fe0d2', name: 'Ciano Turbo' },
  { hex: '#2f8dff', name: 'Azul Arena' },
  { hex: '#ff8a1f', name: 'Laranja Boost' },
  { hex: '#f5c400', name: 'Ouro Campeão' },
  { hex: '#9d4ae6', name: 'Roxo Supersonic' },
  { hex: '#e63946', name: 'Carmesim' },
  { hex: '#22d07c', name: 'Esmeralda' },
  { hex: '#142444', name: 'Meia-noite' },
];

function clubCrestSVG(club = null) {
  const style = club?.crestStyle || 'shield';
  const teamLogo = RLCS_LOGO_MAP[style];
  if (teamLogo) {
    return `<div class="club-logo-wrap" title="${esc(teamLogo.name)} (${esc(teamLogo.region)})"><img class="club-logo-img" src="${teamLogo.img}" alt="${esc(teamLogo.name)}" draggable="false"></div>`;
  }
  const c1 = club?.primaryColor || '#2fe0d2';
  const c2 = club?.secondaryColor || '#1a3a8a';
  const tag = String(club?.shortTag || (club?.name ? club.name.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3) : 'RLU')).toUpperCase().slice(0, 4);
  const gid = `cg_${style}_${c1.slice(1)}_${c2.slice(1)}`;

  let shape = '';
  let accent = '';
  switch (style) {
    case 'hex':
      shape = '<polygon points="32,3 59,18 59,54 32,71 5,54 5,18"';
      accent = '<polygon points="32,10 52,22 52,50 32,64 12,50 12,22" fill="none" stroke="rgba(255,255,255,.32)" stroke-width="2"/>';
      break;
    case 'wing':
      shape = '<path d="M32 5 L61 13 L55 38 C53 53 43 65 32 71 C21 65 11 53 9 38 L3 13 Z"';
      accent = '<path d="M9 22 L24 27 M55 22 L40 27 M12 31 L24 34 M52 31 L40 34" stroke="rgba(255,255,255,.45)" stroke-width="2.6" stroke-linecap="round"/>';
      break;
    case 'crown':
      shape = '<path d="M8 20 L18 10 L32 18 L46 10 L56 20 L56 44 C56 57 45 66 32 71 C19 66 8 57 8 44 Z"';
      accent = '<path d="M12 27 H52" stroke="rgba(255,255,255,.45)" stroke-width="2.5"/>';
      break;
    case 'turbo':
      shape = '<path d="M32 3 L58 14 L52 48 L32 71 L12 48 L6 14 Z"';
      accent = '<path d="M18 16 L46 16 L38 29 L48 29 L24 58 L29 37 L18 37 Z" fill="rgba(255,255,255,.16)"/>';
      break;
    case 'diamond':
      shape = '<polygon points="32,3 60,36 32,71 4,36"';
      accent = '<polygon points="32,12 51,36 32,62 13,36" fill="none" stroke="rgba(255,255,255,.35)" stroke-width="2"/>';
      break;
    default:
      shape = '<path d="M32 3 60 12v26c0 17-12 28-28 33C16 66 4 55 4 38V12Z"';
      accent = '<path d="M8 27h48" stroke="rgba(255,255,255,.35)" stroke-width="3"/>';
      break;
  }

  return `<svg viewBox="0 0 64 74" class="club-crest">
    <defs><linearGradient id="${gid}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    ${shape} fill="url(#${gid})" stroke="#ffffff" stroke-width="3" stroke-linejoin="round"/>
    ${accent}
    <text x="32" y="49" text-anchor="middle" font-family="Archivo,Segoe UI Black,Arial Black,sans-serif" font-weight="900" font-size="${tag.length >= 4 ? 14 : 18}" fill="#ffffff" letter-spacing="0.4">${tag}</text>
  </svg>`;
}

const UT = {
  profile: null,
  users: [],
  ready: false,
  dbPath: '',
  _syncQueue: Promise.resolve(),
  _hydrating: false,
};

function hasLegacyLocalSave() {
  try {
    const raw = localStorage.getItem(SAVE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && parsed.v === 2 ? parsed : null;
  } catch {
    return null;
  }
}

function hydrateStateFromProfile(profile) {
  if (!profile) return;
  UT._hydrating = true;
  try {
    UT.profile = profile;
    const ps = profile.personalState || {};
    S.coins = Number(profile.wallet?.coins ?? 0);
    S.points = Number(profile.wallet?.points ?? 0);
    S.clubName = profile.club?.name || 'Rocket United';
    S.created = Number(profile.club?.foundedAt || Date.now());
    S.record = [
      Number(profile.stats?.wins || 0),
      Number(profile.stats?.draws || 0),
      Number(profile.stats?.losses || 0),
    ];
    S.club = Array.isArray(profile.inventory)
      ? profile.inventory.filter(c => c && PMAP[c.id]).map(c => ({
        id: c.id,
        acquired: c.acquired,
        untradeable: Boolean(c.untradeable),
        loan: Boolean(c.loan),
      }))
      : [];
    const lineup = Array.isArray(profile.activeSquad?.lineup) ? profile.activeSquad.lineup.filter(id => PMAP[id] && S.club.some(c => c.id === id)) : [];
    S.lineup = lineup.length === 3 ? lineup : S.club.slice(0, 3).map(c => c.id);
    S.myPacks = Array.isArray(profile.myPacks) ? profile.myPacks.filter(id => PACKS[id]) : [];
    S.boost = profile.boost && typeof profile.boost === 'object' ? { ...profile.boost } : {};
    S.settings = ps.settings && typeof ps.settings === 'object' ? { ...ps.settings } : {};
    S.custom = {
      banner: 0, ball: 0, home: 0, arena: 0, away: 0, goal: 0,
      ...(ps.custom && typeof ps.custom === 'object' ? ps.custom : {}),
    };
    S.remaining = ps.remaining && typeof ps.remaining === 'object' ? { ...ps.remaining } : {};
    const validCardId = id => Boolean(id && (PMAP[id] || String(id).startsWith('plr-') || (typeof findCatalogBot === 'function' && findCatalogBot(id))));
    S.tradeList = Array.isArray(ps.tradeList) ? ps.tradeList.filter(t => t && validCardId(t.id)) : [];
    S.targets = Array.isArray(ps.targets) ? ps.targets.filter(id => validCardId(id)) : [];
    S.claimed = ps.claimed && typeof ps.claimed === 'object' ? { ...ps.claimed } : {};
    S.sbcDone = ps.sbcDone && typeof ps.sbcDone === 'object' ? { ...ps.sbcDone } : {};
    S.season = ps.season && typeof ps.season === 'object'
      ? { level: 1, xp: 0, claimed: [], ...ps.season }
      : { level: 1, xp: 0, claimed: [] };
    S.evoActive = Array.isArray(ps.evoActive) ? ps.evoActive.filter(a => a && validCardId(a.pid) && EVOS.some(e => e.id === a.evo)) : [];
  } finally {
    UT._hydrating = false;
  }
}

function syncClubToDatabase(reason = 'sync', extra = null) {
  if (UT._hydrating || !window.rlutAPI?.club || !UT.profile) return Promise.resolve(null);
  const snapshot = {
    coins: S.coins,
    points: S.points,
    club: S.club.map(c => ({ ...c })),
    lineup: S.lineup.slice(),
    myPacks: S.myPacks.slice(),
    boost: JSON.parse(JSON.stringify(S.boost || {})),
    settings: { ...S.settings },
    custom: { ...S.custom },
    remaining: { ...S.remaining },
    tradeList: S.tradeList.map(t => ({ ...t })),
    targets: S.targets.slice(),
    claimed: { ...S.claimed },
    sbcDone: { ...S.sbcDone },
    season: { ...S.season, claimed: Array.isArray(S.season?.claimed) ? S.season.claimed.slice() : [] },
    evoActive: S.evoActive.map(e => ({ ...e })),
    ...(extra || {}),
  };
  UT._syncQueue = UT._syncQueue
    .then(() => window.rlutAPI.club.syncState(snapshot, reason))
    .then(res => {
      if (res?.ok && res.profile) {
        UT.profile = res.profile;
        renderWallet();
      }
      return res;
    })
    .catch(() => null);
  return UT._syncQueue;
}

function formatDateBr(ts) {
  if (!ts) return '—';
  try {
    return new Date(ts).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '—';
  }
}

function openClubIconPickerModal({ currentStyle = 'shield', clubDraft = null, onPick = null, onCancel = null } = {}) {
  const filters = [
    { id: 'ALL', label: `Todos (${ALL_CLUB_ICONS.length})` },
    { id: 'SAM', label: `SAM (${RLCS_TEAM_LOGOS.filter(t => t.region === 'SAM').length})` },
    { id: 'NA', label: `NA (${RLCS_TEAM_LOGOS.filter(t => t.region === 'NA').length})` },
    { id: 'EU', label: `EU (${RLCS_TEAM_LOGOS.filter(t => t.region === 'EU').length})` },
    { id: 'RLUT', label: `Escudos RLUT (${CREST_STYLES.length})` },
  ];
  let activeFilter = 'ALL';
  const baseClub = clubDraft || UT.profile?.club || { shortTag: 'RLU', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a' };

  const filteredItems = () => activeFilter === 'ALL'
    ? ALL_CLUB_ICONS
    : ALL_CLUB_ICONS.filter(x => x.region === activeFilter);

  const renderGrid = ov => {
    const list = filteredItems();
    const grid = $('#ic-grid', ov);
    if (!grid) return;
    grid.innerHTML = list.map((it, idx) => {
      const sel = it.style === currentStyle;
      const previewHtml = it.team
        ? `<img class="ic-logo" src="${it.team.img}" alt="${esc(it.name)}" draggable="false">`
        : clubCrestSVG({ ...baseClub, crestStyle: it.style });
      return `<div class="ic-card nav ${sel ? 'cur' : ''}" data-id="ic-${esc(it.style)}" data-style="${esc(it.style)}" ${sel || (!list.some(x => x.style === currentStyle) && idx === 0) ? 'data-default' : ''}>
        <span class="ic-reg reg-${esc(it.region.toLowerCase())}">${esc(it.region)}</span>
        <div class="ic-img">${previewHtml}</div>
        <div class="ic-name">${esc(it.name)}</div>
      </div>`;
    }).join('');
    $$('.ic-tab', ov).forEach(t => t.classList.toggle('on', t.dataset.filter === activeFilter));
  };

  openOverlay({
    cls: 'icon-ov',
    hints: [['A', 'Selecionar ícone'], ['B', 'Voltar'], ['LB', 'Região anterior'], ['RB', 'Próxima região']],
    html: `<div class="ov-title">Escolher Ícone / Logo do Clube</div>
      <div class="ov-sub">Times oficiais da RLCS (SAM, NA, EU) e escudos personalizáveis do RLUT</div>
      <div class="ic-tabs">${filters.map(f => `<div class="ic-tab nav ${f.id === activeFilter ? 'on' : ''}" data-id="f-${f.id}" data-filter="${f.id}">${esc(f.label)}</div>`).join('')}</div>
      <div class="ic-grid" id="ic-grid"></div>
      <div class="ov-btns row3"><div class="btn nav" data-id="close">Cancelar</div></div>`,
    mount(ov) {
      renderGrid(ov);
    },
    onButton(b) {
      if (b === 'LB' || b === 'RB') {
        const i = filters.findIndex(f => f.id === activeFilter);
        activeFilter = filters[(i + (b === 'RB' ? 1 : -1) + filters.length) % filters.length].id;
        sfx('tab');
        const ov = $('#overlay');
        renderGrid(ov);
        const first = $('.ic-card', ov);
        if (first) setFocus(first);
      }
    },
    async onSelect(el) {
      if (!el) return;
      if (el.dataset.filter) {
        activeFilter = el.dataset.filter;
        sfx('tab');
        const ov = $('#overlay');
        renderGrid(ov);
        const first = $('.ic-card', ov);
        if (first) setFocus(first);
        return;
      }
      if (el.dataset.id === 'close') { closeOverlay(); onCancel?.(); return; }
      const style = el.dataset.style;
      if (!style) return;
      const team = RLCS_LOGO_MAP[style] || null;
      closeOverlay();
      if (typeof onPick === 'function') {
        onPick(style, team);
        return;
      }
      // Modo rápido: aplica diretamente no clube ativo no SQLite
      if (!window.rlutAPI?.club || !UT.profile) return;
      const patch = { crestStyle: style };
      if (team && team.primaryColor && team.primaryColor !== '#ffffff') {
        patch.primaryColor = team.primaryColor;
        patch.secondaryColor = team.secondaryColor;
      }
      const res = await window.rlutAPI.club.updateClub(patch);
      if (res?.ok && res.profile) {
        UT.users = res.users || UT.users;
        hydrateStateFromProfile(res.profile);
        renderWallet();
        refreshPage();
        toast(`Ícone do clube alterado para ${getClubIconLabel(style)}`);
      } else {
        toast(res?.error || 'Não foi possível atualizar o ícone');
      }
    },
    onBack() { closeOverlay(); onCancel?.(); },
  });
}

function openClubCreatorModal({ mode = 'create', onboarding = false, initialDraft = null } = {}) {
  const editing = mode === 'edit' && UT.profile;
  const legacy = !editing && onboarding ? hasLegacyLocalSave() : null;
  const draft = initialDraft ? { ...initialDraft } : {
    displayName: editing ? UT.profile.user.displayName : 'Treinador',
    clubName: editing ? UT.profile.club.name : (legacy?.clubName || 'Rocket United'),
    shortTag: editing ? UT.profile.club.shortTag : 'RLU',
    crestStyle: editing ? UT.profile.club.crestStyle : 'shield',
    primaryColor: editing ? UT.profile.club.primaryColor : '#2fe0d2',
    secondaryColor: editing ? UT.profile.club.secondaryColor : '#1a3a8a',
    importLegacy: Boolean(legacy),
  };

  const renderPreview = ov => {
    const pv = $('#cc-preview', ov);
    if (!pv) return;
    const tag = (draft.shortTag || draft.clubName.replace(/[^a-zA-Z0-9]/g, '').slice(0, 3) || 'RLU').toUpperCase().slice(0, 4);
    pv.innerHTML = `<div class="cc-pv-crest">${clubCrestSVG({ ...draft, shortTag: tag })}</div>
      <div class="cc-pv-info">
        <small>${esc(draft.displayName || 'Treinador')}</small>
        <b>${esc(draft.clubName || 'Seu Clube')}</b>
        <span>Tag: ${esc(tag)} · ${esc(getClubIconLabel(draft.crestStyle))}</span>
      </div>`;
    const styleEl = $('[data-id="style"] .v', ov);
    if (styleEl) styleEl.textContent = getClubIconLabel(draft.crestStyle);
    const c1El = $('[data-id="primary"] .v', ov);
    if (c1El) c1El.innerHTML = `<i class="swatch" style="background:${draft.primaryColor}"></i>${esc((CLUB_COLORS.find(c => c.hex === draft.primaryColor) || { name: draft.primaryColor }).name)}`;
    const c2El = $('[data-id="secondary"] .v', ov);
    if (c2El) c2El.innerHTML = `<i class="swatch" style="background:${draft.secondaryColor}"></i>${esc((CLUB_COLORS.find(c => c.hex === draft.secondaryColor) || { name: draft.secondaryColor }).name)}`;
    const legEl = $('[data-id="legacy"] .v', ov);
    if (legEl) legEl.textContent = draft.importLegacy ? 'Importar progresso salvo' : 'Começar clube novo (15.000 moedas)';
  };

  const cycleField = (id, dir, ov) => {
    if (id === 'style') {
      const idx = ALL_CLUB_ICONS.findIndex(s => s.style === draft.crestStyle);
      const next = ALL_CLUB_ICONS[(idx + dir + ALL_CLUB_ICONS.length) % ALL_CLUB_ICONS.length];
      draft.crestStyle = next.style;
    } else if (id === 'primary') {
      const idx = CLUB_COLORS.findIndex(c => c.hex === draft.primaryColor);
      draft.primaryColor = CLUB_COLORS[(idx + dir + CLUB_COLORS.length) % CLUB_COLORS.length].hex;
    } else if (id === 'secondary') {
      const idx = CLUB_COLORS.findIndex(c => c.hex === draft.secondaryColor);
      draft.secondaryColor = CLUB_COLORS[(idx + dir + CLUB_COLORS.length) % CLUB_COLORS.length].hex;
    } else if (id === 'legacy') {
      draft.importLegacy = !draft.importLegacy;
    }
    sfx('tick');
    renderPreview(ov);
  };

  const submit = async ov => {
    if (!window.rlutAPI?.club) {
      toast('Banco de dados indisponível fora do launcher');
      return;
    }
    draft.displayName = ($('#cc-user', ov)?.value || draft.displayName).trim();
    draft.clubName = ($('#cc-name', ov)?.value || draft.clubName).trim();
    draft.shortTag = ($('#cc-tag', ov)?.value || draft.shortTag).trim().toUpperCase();
    const errEl = $('#cc-err', ov);
    if (draft.displayName.length < 2) {
      if (errEl) errEl.textContent = 'Informe o nome do jogador (mínimo 2 caracteres).';
      sfx('error');
      return;
    }
    if (draft.clubName.length < 2) {
      if (errEl) errEl.textContent = 'Informe o nome do clube (mínimo 2 caracteres).';
      sfx('error');
      return;
    }
    const res = editing
      ? await window.rlutAPI.club.updateClub(draft)
      : await window.rlutAPI.club.createClub({
        ...draft,
        starterCards: START_CLUB,
        starterLineup: START_LINEUP,
        starterPacks: ['gold', 'silver'],
        legacyState: draft.importLegacy ? legacy : null,
      });
    if (!res?.ok) {
      if (errEl) errEl.textContent = res?.error || 'Não foi possível salvar o clube.';
      sfx('error');
      return;
    }
    UT.users = res.users || UT.users;
    hydrateStateFromProfile(res.profile);
    if (typeof refreshBotCardsState === 'function') await refreshBotCardsState();
    if (typeof refreshSquadsState === 'function') await refreshSquadsState();
    document.activeElement?.blur?.();
    closeOverlay();
    applySettings();
    renderChrome(false);
    refreshPage();
    toast(editing ? `Clube "${res.profile.club.name}" atualizado` : `Clube "${res.profile.club.name}" criado!`);
  };

  openOverlay({
    cls: 'club-ov',
    hints: onboarding ? [['A', 'Confirmar / Alterar']] : [['A', 'Confirmar / Alterar'], ['B', 'Cancelar']],
    html: `<div class="ov-title">${editing ? 'Personalizar Clube' : onboarding ? 'Bem-vindo ao Rocket League Ultimate Team' : 'Criar Novo Clube'}</div>
      <div class="ov-sub">${editing ? 'Personalize o nome, sigla, escudo e cores do seu clube' : 'Configure seu perfil e identidade visual. Todos os dados são salvos no banco SQLite.'}</div>
      <div class="cc-grid">
        <div class="cc-left">
          <div class="cc-preview" id="cc-preview"></div>
          <div class="cc-err" id="cc-err"></div>
        </div>
        <div class="ov-list cc-form">
          <div class="row nav inp" data-id="user"><span>Jogador</span><input id="cc-user" type="text" maxlength="24" value="${esc(draft.displayName)}" placeholder="Seu nome"></div>
          <div class="row nav inp" data-id="name" data-default><span>Nome do clube</span><input id="cc-name" type="text" maxlength="28" value="${esc(draft.clubName)}" placeholder="Ex: Supersonic FC"></div>
          <div class="row nav inp" data-id="tag"><span>Sigla (2–4 letras)</span><input id="cc-tag" type="text" maxlength="4" value="${esc(draft.shortTag)}" placeholder="Ex: SFC"></div>
          <div class="row nav" data-id="style"><span>Ícone / Logo RLCS</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>
          <div class="row nav" data-id="gallery"><span>Galeria de Logos RLCS (NA · SAM · EU)</span><em><b>Abrir grade ›</b></em></div>
          <div class="row nav" data-id="primary"><span>Cor primária</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>
          <div class="row nav" data-id="secondary"><span>Cor secundária</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>
          ${legacy ? '<div class="row nav" data-id="legacy"><span>Dados iniciais</span><em><i class="arr">‹</i><span class="v"></span><i class="arr">›</i></em></div>' : ''}
        </div>
      </div>
      <div class="ov-btns ${onboarding ? '' : 'row3'}">
        <div class="btn nav primary" data-id="submit">${editing ? 'Salvar alterações' : 'Criar clube'}</div>
        ${onboarding ? '' : '<div class="btn nav" data-id="cancel">Cancelar</div>'}
      </div>`,
    mount(ov) {
      renderPreview(ov);
      $('#cc-user', ov)?.addEventListener('input', e => { draft.displayName = e.target.value; renderPreview(ov); });
      $('#cc-name', ov)?.addEventListener('input', e => { draft.clubName = e.target.value; renderPreview(ov); });
      $('#cc-tag', ov)?.addEventListener('input', e => { draft.shortTag = e.target.value.toUpperCase(); renderPreview(ov); });
    },
    onFocus(el) {
      const inp = el?.querySelector('input');
      if (inp) inp.focus(); else document.activeElement?.blur?.();
    },
    onDir(dir, el) {
      if (!el || (dir !== 'left' && dir !== 'right')) return false;
      if (['style', 'primary', 'secondary', 'legacy'].includes(el.dataset.id)) {
        cycleField(el.dataset.id, dir === 'left' ? -1 : 1, $('#overlay'));
        return true;
      }
      return false;
    },
    onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      if (id === 'gallery') {
        draft.displayName = ($('#cc-user', $('#overlay'))?.value || draft.displayName).trim();
        draft.clubName = ($('#cc-name', $('#overlay'))?.value || draft.clubName).trim();
        draft.shortTag = ($('#cc-tag', $('#overlay'))?.value || draft.shortTag).trim().toUpperCase();
        closeOverlay();
        openClubIconPickerModal({
          currentStyle: draft.crestStyle,
          clubDraft: draft,
          onPick: (style, team) => {
            draft.crestStyle = style;
            if (team && team.primaryColor && team.primaryColor !== '#ffffff') {
              draft.primaryColor = team.primaryColor;
              draft.secondaryColor = team.secondaryColor;
            }
            openClubCreatorModal({ mode, onboarding, initialDraft: draft });
          },
          onCancel: () => openClubCreatorModal({ mode, onboarding, initialDraft: draft }),
        });
        return;
      }
      if (['style', 'primary', 'secondary', 'legacy'].includes(id)) {
        cycleField(id, 1, $('#overlay'));
        return;
      }
      if (id === 'submit') { submit($('#overlay')); return; }
      if (id === 'cancel') { closeOverlay(); return; }
      // Em campo de texto, Enter avança para o botão confirmar
      const subBtn = $('#overlay [data-id="submit"]');
      if (subBtn) setFocus(subBtn);
    },
    onBack() {
      if (onboarding) {
        toast('Crie seu clube para entrar no Ultimate Team');
        return;
      }
      closeOverlay();
    },
    onClose() { document.activeElement?.blur?.(); },
  });
}

async function openSwitchClubModal() {
  if (!window.rlutAPI?.club) { toast('API de clubes indisponível'); return; }
  const res = await window.rlutAPI.club.listUsers();
  const users = res?.users || [];
  UT.users = users;
  openOverlay({
    cls: 'switch-ov',
    hints: [['A', 'Selecionar'], ['B', 'Voltar']],
    html: `<div class="ov-title">Perfis e Clubes</div>
      <div class="ov-sub">Cada usuário possui seu próprio clube, inventário, moedas e histórico salvos no banco SQLite</div>
      <div class="ov-list">${users.map(u => `<div class="row nav sw-row ${u.isActive ? 'cur' : ''}" data-id="u-${u.userId}" data-uid="${u.userId}" ${u.isActive ? 'data-default' : ''}>
        <div class="sw-left">${clubCrestSVG(u)}<div><b>${esc(u.clubName)}</b> <small>(${esc(u.shortTag)})</small><span>${esc(u.displayName)} · Nível ${u.level} · GER ${u.squadOverall}</span></div></div>
        <em>${ICON.coin} ${fmt(u.coins)} · ${u.cardCount} cartas${u.isActive ? ' · ATIVO' : ''}</em>
      </div>`).join('')}</div>
      <div class="ov-btns row3">
        <div class="btn nav primary" data-id="new">+ Criar novo clube</div>
        <div class="btn nav" data-id="close">Fechar</div>
      </div>`,
    async onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'new') { closeOverlay(); openClubCreatorModal({ mode: 'create', onboarding: false }); return; }
      if (el.dataset.id === 'close') { closeOverlay(); return; }
      const uid = Number(el.dataset.uid);
      if (!uid) return;
      const sw = await window.rlutAPI.club.switchUser(uid);
      if (sw?.ok && sw.profile) {
        UT.users = sw.users || UT.users;
        hydrateStateFromProfile(sw.profile);
        if (typeof refreshBotCardsState === 'function') await refreshBotCardsState();
        if (typeof refreshSquadsState === 'function') await refreshSquadsState();
        closeOverlay();
        applySettings();
        renderChrome(false);
        refreshPage();
        toast(`Clube ativo: ${sw.profile.club.name}`);
      } else {
        toast(sw?.error || 'Não foi possível alternar o clube');
      }
    },
  });
}

async function openTransactionsModal() {
  if (!window.rlutAPI?.club) { toast('API indisponível'); return; }
  const res = await window.rlutAPI.club.getTransactions(40);
  const items = res?.items || [];
  openOverlay({
    cls: 'rl-logs-ov',
    hints: [['A', 'Fechar'], ['B', 'Voltar']],
    html: `<div class="ov-title">Histórico da Carteira</div>
      <div class="ov-sub">Movimentações registradas no banco SQLite do clube ${esc(UT.profile?.club?.name || '')}</div>
      <div class="log-list">${items.length ? items.map(tx => `<div class="log-row ${tx.delta >= 0 ? 'lv-info' : 'lv-warn'}">
        <div class="log-top"><span class="log-lv">${esc(tx.currency.toUpperCase())}</span><b>${tx.delta >= 0 ? '+' : ''}${fmt(tx.delta)}</b><em>${esc(formatDateBr(tx.createdAt))}</em></div>
        <div class="log-msg">Saldo após operação: ${fmt(tx.balanceAfter)} · Motivo: ${esc(tx.reason)}</div>
      </div>`).join('') : '<div class="empty" style="padding:40px 0">Nenhuma movimentação registrada ainda.</div>'}</div>
      <div class="ov-btns"><div class="btn nav" data-id="ok" data-default>Fechar</div></div>`,
    onSelect: closeOverlay,
  });
}

function registerClubLayouts(LAYOUTS) {
  /* ----- club (Meu Clube > Visão do Clube) ----- */
  LAYOUTS.club = {
    hints: () => [['A', 'Selecionar'], ['B', 'Voltar'], ['X', 'Personalizar clube'], ['Y', 'Trocar / Criar clube']],
    render() {
      const p = UT.profile;
      const club = p?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a', level: 1, xp: 0, xpToNext: 1000, foundedAt: S.created, cardCount: S.club.length, squadOverall: squadRating() };
      const user = p?.user || { displayName: 'Treinador' };
      const stats = p?.stats || { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, launchSessions: 0, packsOpened: 0 };
      const chem = chemistry();
      const xpPct = Math.min(100, Math.round(((club.xp || 0) / (club.xpToNext || 1000)) * 100));
      const founded = new Date(club.foundedAt || S.created).toLocaleDateString('pt-BR', { day: '2-digit', month: 'short', year: 'numeric' });
      const botMode = typeof UT_CARDS !== 'undefined' && UT_CARDS.ready;
      const ovr = botMode && UT_CARDS.squadOverall ? UT_CARDS.squadOverall : squadRating();
      const cardCountDisplay = botMode ? `${UT_CARDS.inventory.length} / ${UT_CARDS.catalog.length}` : fmt(S.club.length);
      const packCountDisplay = botMode ? fmt(UT_CARDS.myPacks.length) : fmt(S.myPacks.length);

      return `<div class="ut-club-wrap">
        <div class="ut-hero stg" style="--c1:${esc(club.primaryColor)};--c2:${esc(club.secondaryColor)}">
          <div class="ut-hero-crest">${clubCrestSVG(club)}</div>
          <div class="ut-hero-info">
            <div class="ut-kicker">MEU CLUBE · ${esc(club.shortTag)}</div>
            <h2>${esc(club.name)}</h2>
            <div class="ut-sub">Gerente: <b>${esc(user.displayName)}</b> · Fundado em ${esc(founded)}</div>
            <div class="ut-lv-row">
              <span class="ut-lv-pill">Nível ${club.level}</span>
              <div class="ut-xp-bar"><i style="width:${xpPct}%"></i></div>
              <small>${fmt(club.xp || 0)} / ${fmt(club.xpToNext || 1000)} XP</small>
            </div>
          </div>
          <div class="ut-ovr-box">
            <small>OVERALL</small>
            <b>${ovr}</b>
            <span>Entros. ${chem.total * 11}/33</span>
          </div>
        </div>

        <div class="ut-metrics stg">
          <div class="ut-m"><span>Moedas</span><b>${ICON.coin}${fmt(S.coins)}</b></div>
          <div class="ut-m"><span>RL Points</span><b>${ICON.pts}${fmt(S.points)}</b></div>
          <div class="ut-m"><span>Bots RLBot</span><b>${esc(cardCountDisplay)}</b></div>
          <div class="ut-m"><span>Pacotes Guardados</span><b>${esc(packCountDisplay)}</b></div>
          <div class="ut-m"><span>Partidas (V-E-D)</span><b>${stats.wins} - ${stats.draws} - ${stats.losses}</b></div>
          <div class="ut-m"><span>Sessões no Jogo</span><b>${fmt(stats.launchSessions || 0)}</b></div>
        </div>

        <div class="ut-actions-grid stg">
          <div class="ut-act nav" data-id="icon" data-default><b>Trocar Ícone / Logo RLCS</b><span>21 times (SAM · NA · EU) + 6 escudos</span></div>
          <div class="ut-act nav" data-id="edit"><b>Personalizar Clube</b><span>Nome, sigla, ícone e cores</span></div>
          <div class="ut-act nav" data-id="elenco"><b>Gerenciar Elenco</b><span>Titulares, reservas e entrosamento</span></div>
          <div class="ut-act nav" data-id="colecao"><b>Abrir Coleção RLBot</b><span>${esc(cardCountDisplay)} bots no inventário</span></div>
          <div class="ut-act nav" data-id="perfil"><b>Perfil do Jogador</b><span>Estatísticas completas e histórico</span></div>
          <div class="ut-act nav" data-id="switch"><b>Trocar / Criar Clube</b><span>${Math.max(1, UT.users.length)} perfil(is) salvo(s) no banco</span></div>
        </div>
      </div>`;
    },
    onSelect(el) {
      if (!el) return;
      const id = el.dataset.id;
      if (id === 'icon') openClubIconPickerModal({ currentStyle: UT.profile?.club?.crestStyle || 'shield' });
      else if (id === 'edit') openClubCreatorModal({ mode: 'edit' });
      else if (id === 'elenco') go('sec:elenco');
      else if (id === 'colecao') go('sec:colecao');
      else if (id === 'loja') go('sec:loja');
      else if (id === 'perfil') go('hub:perfil');
      else if (id === 'switch') openSwitchClubModal();
    },
    onButton(b) {
      if (b === 'X') openClubCreatorModal({ mode: 'edit' });
      if (b === 'Y') openSwitchClubModal();
    },
  };

  /* ----- profile (Perfil > Perfil do Jogador) ----- */
  LAYOUTS.profile = {
    hints: () => [['A', 'Selecionar'], ['B', 'Voltar'], ['X', 'Personalizar clube'], ['Y', 'Trocar / Criar clube']],
    render() {
      const p = UT.profile;
      const club = p?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a', level: 1, xp: 0, xpToNext: 1000, foundedAt: S.created };
      const user = p?.user || { displayName: 'Treinador', username: 'local' };
      const stats = p?.stats || { matchesPlayed: 0, wins: 0, draws: 0, losses: 0, goalsFor: 0, saves: 0, packsOpened: 0, launchSessions: 0 };
      const history = (p?.matchHistory || []).slice(0, 4);
      const botMode = typeof UT_CARDS !== 'undefined' && UT_CARDS.ready;
      const botStarters = botMode
        ? [0, 1, 2].map(sl => UT_CARDS.inventory.find(b => b.inSquadSlot === sl)).filter(Boolean)
        : [];
      const starters = S.lineup.map(id => P(id)).filter(Boolean);
      const ovr = botMode && UT_CARDS.squadOverall ? UT_CARDS.squadOverall : squadRating();
      const cardCountLabel = botMode ? `${UT_CARDS.inventory.length}/${UT_CARDS.catalog.length}` : fmt(S.club.length);
      const xpPct = Math.min(100, Math.round(((club.xp || 0) / (club.xpToNext || 1000)) * 100));

      const squadCardsHtml = botStarters.length && typeof botCardHTML === 'function'
        ? botStarters.map(b => `<div class="ut-slot-mini">${botCardHTML(b, 152, { owned: true, inv: b })}<span>${SQUAD_SLOT_SHORT[b.inSquadSlot] || 'TIT'}</span></div>`).join('')
        : (starters.length ? starters.map((pl, idx) => `<div class="ut-slot-mini">${playerCard(pl, 146)}<span>${ROLE_ABBR[SLOT_ROLE[idx]] || ROLE_ABBR[pl.role]}</span></div>`).join('') : '<div class="empty" style="padding:30px 0">Nenhum titular escalado.</div>');

      return `<div class="ut-prof-grid">
        <div class="ut-prof-left stg">
          <div class="ut-prof-card" style="--c1:${esc(club.primaryColor)};--c2:${esc(club.secondaryColor)}">
            <div class="ut-prof-top">
              <div class="ut-prof-crest">${clubCrestSVG(club)}</div>
              <div>
                <div class="ut-kicker">${esc(user.displayName)} · ${esc(club.shortTag)}</div>
                <h2>${esc(club.name)}</h2>
                <div class="ut-lv-row">
                  <span class="ut-lv-pill">Nível ${club.level}</span>
                  <div class="ut-xp-bar"><i style="width:${xpPct}%"></i></div>
                  <small>${fmt(club.xp || 0)}/${fmt(club.xpToNext || 1000)}</small>
                </div>
              </div>
            </div>
            <div class="ut-prof-kpis">
              <div><span>Moedas</span><b>${ICON.coin}${fmt(S.coins)}</b></div>
              <div><span>RL Points</span><b>${ICON.pts}${fmt(S.points)}</b></div>
              <div><span>Bots RLBot</span><b>${esc(cardCountLabel)}</b></div>
              <div><span>Overall Elenco</span><b>${ovr}</b></div>
            </div>
          </div>

          <div class="ut-prof-stats">
            <h3>Estatísticas do Clube</h3>
            <div class="ut-stat-grid">
              <div><span>Partidas disputadas</span><b>${fmt(stats.matchesPlayed)}</b></div>
              <div><span>Vitórias</span><b class="ok">${fmt(stats.wins)}</b></div>
              <div><span>Derrotas</span><b class="err">${fmt(stats.losses)}</b></div>
              <div><span>Empates</span><b>${fmt(stats.draws)}</b></div>
              <div><span>Sessões Rocket League</span><b>${fmt(stats.launchSessions || 0)}</b></div>
              <div><span>Pacotes abertos</span><b>${fmt(stats.packsOpened || 0)}</b></div>
            </div>
          </div>

          <div class="ut-prof-btns">
            <div class="btn nav primary" data-id="icon" data-default>Ícone RLCS</div>
            <div class="btn nav" data-id="edit">Editar Clube</div>
            <div class="btn nav" data-id="switch">Trocar Clube</div>
            <div class="btn nav" data-id="tx">Moedas</div>
          </div>
        </div>

        <div class="ut-prof-right stg">
          <div class="ut-prof-squad">
            <div class="ut-sec-h"><h3>Elenco Atual (Bots RLBot)</h3><span>GER ${ovr} · ${botStarters.length || starters.length} titulares</span></div>
            <div class="ut-prof-cards">${squadCardsHtml}</div>
          </div>

          <div class="ut-prof-hist">
            <div class="ut-sec-h"><h3>Últimas Partidas e Sessões</h3><span>${history.length} recente(s)</span></div>
            <div class="ut-hist-list">${history.length ? history.map(h => `<div class="ut-hist-row">
              <div><b>${esc(h.modeName)}</b><small>${esc(formatDateBr(h.startedAt))}</small></div>
              <em>${esc(formatDuration(h.durationMs))} · ${h.status === 'unexpected_exit' ? 'Encerramento rápido' : 'Registrada'}</em>
            </div>`).join('') : '<div class="ut-hist-empty">Nenhuma sessão registrada ainda. Inicie o Rocket League pela aba Jogar.</div>'}</div>
          </div>
        </div>
      </div>`;
    },
    onSelect(el) {
      if (!el) return;
      if (el.dataset.id === 'icon') openClubIconPickerModal({ currentStyle: UT.profile?.club?.crestStyle || 'shield' });
      else if (el.dataset.id === 'edit') openClubCreatorModal({ mode: 'edit' });
      else if (el.dataset.id === 'switch') openSwitchClubModal();
      else if (el.dataset.id === 'tx') openTransactionsModal();
    },
    onButton(b) {
      if (b === 'X') openClubCreatorModal({ mode: 'edit' });
      if (b === 'Y') openSwitchClubModal();
    },
  };

  /* ----- history (Perfil > Histórico de Partidas) ----- */
  LAYOUTS.history = {
    hints: () => [['A', 'Atualizar'], ['B', 'Voltar']],
    render() {
      const items = UT.profile?.matchHistory || [];
      return `<div class="ptitle stg"><h2>Histórico de Partidas e Sessões</h2><p>${items.length} registro(s) salvo(s) no banco SQLite do clube ${esc(UT.profile?.club?.name || S.clubName)}</p></div>
        <div class="ut-full-hist stg">
          ${items.length ? items.map((h, i) => `<div class="row nav ut-fh-row" data-id="h${i}" ${i === 0 ? 'data-default' : ''}>
            <span><b>${esc(h.modeName)}</b> · <small>${esc(formatDateBr(h.startedAt))}</small></span>
            <em>Duração: ${esc(formatDuration(h.durationMs))} · Método: ${esc(h.launchMethod || '—')} · ${h.status === 'unexpected_exit' ? 'Encerramento inesperado' : 'Concluída'}</em>
          </div>`).join('') : '<div class="empty">Nenhuma partida ou sessão registrada ainda.<br>Vá até Jogar e inicie o Rocket League para registrar sua primeira sessão.</div>'}
        </div>`;
    },
    async onSelect() {
      if (!window.rlutAPI?.club) return;
      const res = await window.rlutAPI.club.getProfile();
      if (res?.ok && res.profile) {
        hydrateStateFromProfile(res.profile);
        refreshPage();
        toast('Histórico atualizado');
      }
    },
  };
}

async function initUltimateTeamClub() {
  if (!window.rlutAPI?.club) return;
  window.rlutAPI.club.onProfileUpdated(profile => {
    if (!profile) return;
    hydrateStateFromProfile(profile);
    renderWallet();
    if (UI.v && ['club', 'profile', 'history'].includes(UI.v.layout)) refreshPage();
  });

  const res = await window.rlutAPI.club.bootstrap({ cards: POOL });
  if (!res?.ok) {
    toast('Erro ao abrir banco de dados do Ultimate Team');
    return;
  }
  UT.ready = true;
  UT.dbPath = res.dbPath || '';
  UT.users = res.users || [];

  if (res.needsOnboarding || !res.profile) {
    openClubCreatorModal({ mode: 'create', onboarding: true });
    return;
  }

  hydrateStateFromProfile(res.profile);
  if (typeof refreshBotCardsState === 'function') await refreshBotCardsState();
  if (typeof refreshSquadsState === 'function') await refreshSquadsState();
  applySettings();
  renderChrome(false);
  renderView(0);
}
