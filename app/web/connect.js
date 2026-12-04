'use strict';
/* =========================================================================
   RL Connect — Lista de Amigos & Social estilo EA Connect (EA SPORTS FC 26)
   Abas: Amigos | Grupo | Mensagens | Solicitações | Buscar pessoas | Meu clube | Recentes
   Abre pelo botão RL HUB (rodapé), tecla Tab / VIEW / R2.
   ========================================================================= */

const CONNECT_STORAGE_KEY = 'rlut-connect-v1';

const CONNECT_TABS = [
  { id: 'amigos', label: 'Amigos' },
  { id: 'grupo', label: 'Grupo' },
  { id: 'mensagens', label: 'Mensagens' },
  { id: 'solicitacoes', label: 'Solicitações' },
  { id: 'buscar', label: 'Buscar pessoas' },
  { id: 'clube', label: 'Meu clube' },
  { id: 'recentes', label: 'Recentes' },
];

const DEFAULT_FRIENDS = [
  { id: 'fr-darkzera', name: 'Darkzera-', platform: 'Steam', online: true, favorite: true, status: 'No menu do RLUT', lastSeen: 'Agora', team: 'FURIA', overall: 86 },
  { id: 'fr-dutr4x', name: 'Dutr4x', platform: 'Epic', online: true, favorite: false, status: 'Em partida · DFH Stadium', lastSeen: 'Agora', team: 'Team Secret', overall: 84 },
  { id: 'fr-g0ld3en', name: 'G0ld3en', platform: 'Steam', online: true, favorite: false, status: 'Editando Elenco 3v3', lastSeen: 'Agora', team: '25 Shot Club', overall: 78 },
  { id: 'fr-yanxnz', name: 'yANXNZ', platform: 'Epic', online: false, favorite: true, status: 'Offline', lastSeen: 'Última vez online: 2 dias atrás', team: 'FURIA', overall: 82 },
  { id: 'fr-lostt', name: 'Lostt.', platform: 'Epic', online: false, favorite: false, status: 'Offline', lastSeen: 'Última vez online: 3 dias atrás', team: 'FURIA', overall: 82 },
  { id: 'fr-swiftt', name: 'swiftt.', platform: 'Steam', online: false, favorite: false, status: 'Offline', lastSeen: 'Última vez online: 4 dias atrás', team: 'FURIA', overall: 82 },
  { id: 'fr-zen', name: 'zen', platform: 'Epic', online: false, favorite: true, status: 'Offline', lastSeen: 'Última vez online: 5 dias atrás', team: 'Gentle Mates', overall: 90 },
  { id: 'fr-vatira', name: 'Vatira', platform: 'Steam', online: false, favorite: false, status: 'Offline', lastSeen: 'Há 1 semana atrás', team: 'Gentle Mates', overall: 94 },
  { id: 'fr-drufinho', name: 'DRUFINHO', platform: 'Epic', online: false, favorite: false, status: 'Offline', lastSeen: 'Há 2 semanas atrás', team: 'Team Secret', overall: 80 },
  { id: 'fr-motta', name: 'Motta', platform: 'Steam', online: false, favorite: false, status: 'Offline', lastSeen: 'Há 2 semanas atrás', team: 'Team Secret', overall: 80 },
  { id: 'fr-kv1', name: 'kv1', platform: 'Epic', online: false, favorite: false, status: 'Offline', lastSeen: 'Há 3 semanas atrás', team: 'Team Secret', overall: 80 },
  { id: 'fr-firstkiller', name: 'Firstkiller', platform: 'Steam', online: false, favorite: false, status: 'Offline', lastSeen: 'Há 3 semanas atrás', team: 'Shopify Rebellion', overall: 87 },
];

const RL_CONNECT = (() => {
  let state = null;

  function load() {
    if (state) return state;
    try {
      const raw = JSON.parse(localStorage.getItem(CONNECT_STORAGE_KEY) || 'null');
      if (raw && Array.isArray(raw.friends)) {
        state = {
          friends: raw.friends,
          party: Array.isArray(raw.party) ? raw.party : [],
          messages: Array.isArray(raw.messages) ? raw.messages : [],
          requests: Array.isArray(raw.requests) ? raw.requests : [],
          recents: Array.isArray(raw.recents) ? raw.recents : [],
          availability: raw.availability || 'online', // 'online' | 'away' | 'invisible'
          voiceMode: raw.voiceMode || 'Grupo',        // 'Grupo' | 'Desligado'
          onlineCollapsed: false,
          offlineCollapsed: false,
          tab: 'amigos',
          selectedFriendId: raw.friends[0]?.id || null,
          searchQuery: '',
          open: false,
          subMenu: null, // null | 'more-actions' | 'quick-msg' | 'social-cfg'
        };
        return state;
      }
    } catch { /* ignore */ }
    state = {
      friends: DEFAULT_FRIENDS.map(f => ({ ...f })),
      party: [],
      messages: [],
      requests: [],
      recents: [],
      availability: 'online',
      voiceMode: 'Grupo',
      onlineCollapsed: false,
      offlineCollapsed: false,
      tab: 'amigos',
      selectedFriendId: DEFAULT_FRIENDS[0].id,
      searchQuery: '',
      open: false,
      subMenu: null,
    };
    return state;
  }

  function persist() {
    const s = load();
    try {
      localStorage.setItem(CONNECT_STORAGE_KEY, JSON.stringify({
        friends: s.friends,
        party: s.party,
        messages: s.messages.slice(-40),
        requests: s.requests,
        recents: s.recents.slice(-20),
        availability: s.availability,
        voiceMode: s.voiceMode,
      }));
    } catch { /* ignore */ }
    if (typeof renderStatus === 'function') renderStatus();
  }

  function getCounts() {
    const s = load();
    return {
      online: s.friends.filter(f => f.online).length,
      total: s.friends.length,
      party: 1 + s.party.length,
      unread: s.messages.filter(m => !m.read).length + s.requests.length,
    };
  }

  function recordRecentOpponent(name, teamName = '', region = '') {
    const s = load();
    const clean = String(name || '').trim();
    if (!clean) return;
    s.recents = [
      { id: `rec-${Date.now()}-${Math.random().toString(16).slice(2, 6)}`, name: clean, team: teamName || 'RLCS', region: region || 'INT', when: 'Agora há pouco' },
      ...s.recents.filter(r => r.name.toLowerCase() !== clean.toLowerCase()),
    ].slice(0, 15);
    persist();
  }

  function platformIconSVG(platform) {
    const p = String(platform || 'PC').toLowerCase();
    if (p.includes('steam')) {
      return `<svg class="rlc-plat" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8.5" fill="rgba(255,255,255,.16)"/><circle cx="12.2" cy="8.2" r="2.7" fill="none" stroke="#e2e8f0" stroke-width="1.6"/><circle cx="7.4" cy="12.4" r="1.8" fill="#e2e8f0"/><path d="M8.8 11.4 L10.6 9.6" stroke="#e2e8f0" stroke-width="1.6" stroke-linecap="round"/></svg>`;
    }
    if (p.includes('epic')) {
      return `<svg class="rlc-plat" viewBox="0 0 20 20"><rect x="3" y="2.5" width="14" height="15" rx="3" fill="rgba(255,255,255,.16)"/><path d="M7 6.5h6v1.8H8.9v1.5h3.5v1.7H8.9v1.8H13V15H7Z" fill="#e2e8f0"/></svg>`;
    }
    return `<svg class="rlc-plat" viewBox="0 0 20 20"><circle cx="10" cy="10" r="8" fill="rgba(255,255,255,.15)"/><text x="10" y="13.5" text-anchor="middle" fill="#e2e8f0" font-size="9" font-weight="800">RL</text></svg>`;
  }

  function playerAvatarHTML(name, online, accent = '#2fe0d2') {
    const initials = String(name || 'RL').replace(/[^a-zA-Z0-9]/g, '').slice(0, 2).toUpperCase() || 'RL';
    return `<span class="rlc-av" style="--ac:${esc(accent)}"><i>${esc(initials)}</i><em class="rlc-dot ${online ? 'on' : 'off'}"></em></span>`;
  }

  function renderTabsHTML(s) {
    return `<div class="rlc-tabs">
      <span class="rlc-tb-g">${glyph('LB')}</span>
      <div class="rlc-tb-list">
        ${CONNECT_TABS.map(t => {
          const badge = (t.id === 'solicitacoes' && s.requests.length) ? `<i class="rlc-badge">${s.requests.length}</i>`
            : (t.id === 'mensagens' && s.messages.some(m => !m.read)) ? `<i class="rlc-badge">${s.messages.filter(m => !m.read).length}</i>` : '';
          return `<span class="rlc-tab ${s.tab === t.id ? 'on' : ''}" data-ctab="${t.id}">${esc(t.label)}${badge}</span>`;
        }).join('')}
      </div>
      <span class="rlc-tb-g">${glyph('RB')}</span>
    </div>`;
  }

  function renderAmigosBody(s) {
    const online = s.friends.filter(f => f.online);
    const offline = s.friends.filter(f => !f.online);
    const sel = s.friends.find(f => f.id === s.selectedFriendId) || online[0] || offline[0] || null;
    if (sel) s.selectedFriendId = sel.id;
    const inParty = sel ? s.party.includes(sel.id) : false;

    const friendRow = (f, idx) => `
      <div class="rlc-frow nav ${sel && sel.id === f.id ? 'is-sel' : ''}" data-id="fr:${esc(f.id)}" data-fid="${esc(f.id)}" ${idx === 0 && !s.subMenu ? 'data-default' : ''}>
        ${playerAvatarHTML(f.name, f.online, f.online ? '#36e07a' : '#64748b')}
        <div class="rlc-finfo">
          <div class="rlc-fname">
            <b>${esc(f.name)}</b>
            ${platformIconSVG(f.platform)}
            ${f.favorite ? '<span class="rlc-star" title="Favorito">★</span>' : ''}
            ${s.party.includes(f.id) ? '<span class="rlc-ptag">NO GRUPO</span>' : ''}
          </div>
          <small>${esc(f.online ? f.status : f.lastSeen)}</small>
        </div>
      </div>`;

    let rightHtml = '';
    if (s.subMenu === 'quick-msg' && sel) {
      const presets = [
        'Bora puxar uma MD3 agora?',
        'Entra no grupo pro 3v3!',
        'GG demais na última partida!',
        'Espera 2 minutos que já estou entrando.',
      ];
      rightHtml = `<div class="rlc-card">
        <div class="rlc-card-head">
          ${playerAvatarHTML(sel.name, sel.online, '#36e07a')}
          <div><h3>Mensagem para ${esc(sel.name)}</h3><small>${esc(sel.online ? sel.status : sel.lastSeen)}</small></div>
        </div>
        <div class="rlc-act-list">
          ${presets.map((txt, i) => `<div class="rlc-act nav" data-id="send-msg:${i}" data-msg="${esc(txt)}" ${i === 0 ? 'data-default' : ''}><span>${esc(txt)}</span><em>Enviar ›</em></div>`).join('')}
          <div class="rlc-act nav" data-id="sub-back"><span>‹ Voltar para ações</span></div>
        </div>
      </div>`;
    } else if (s.subMenu === 'more-actions' && sel) {
      rightHtml = `<div class="rlc-card">
        <div class="rlc-card-head">
          ${playerAvatarHTML(sel.name, sel.online, sel.online ? '#36e07a' : '#64748b')}
          <div><h3>Ações · ${esc(sel.name)}</h3><small>${esc(sel.team ? `Clube: ${sel.team}` : sel.platform)}</small></div>
        </div>
        <div class="rlc-act-list">
          <div class="rlc-act nav" data-id="act-challenge" data-default><span>Desafiar em partida offline (RLBot)</span><em>3v3 ›</em></div>
          <div class="rlc-act nav" data-id="act-fav"><span>${sel.favorite ? 'Remover dos contatos favoritos' : 'Adicionar aos contatos favoritos'}</span><em>★</em></div>
          <div class="rlc-act nav danger" data-id="act-remove"><span>Remover da lista de amigos</span><em>✕</em></div>
          <div class="rlc-act nav" data-id="sub-back"><span>‹ Voltar</span></div>
        </div>
      </div>`;
    } else if (sel) {
      rightHtml = `<div class="rlc-card">
        <div class="rlc-card-head">
          ${playerAvatarHTML(sel.name, sel.online, sel.online ? '#36e07a' : '#64748b')}
          <div>
            <h3>${esc(sel.name)} ${platformIconSVG(sel.platform)}</h3>
            <small>${esc(sel.online ? sel.status : sel.lastSeen)}</small>
            ${sel.team ? `<div class="rlc-meta-tag">Clube RLCS: <b>${esc(sel.team)}</b>${sel.overall ? ` · OVR ${sel.overall}` : ''}</div>` : ''}
          </div>
        </div>
        <div class="rlc-act-list">
          <div class="rlc-act nav" data-id="act-msg"><span>Mensagem rápida</span><em>💬</em></div>
          <div class="rlc-act nav" data-id="act-party"><span>${inParty ? 'Remover do grupo' : 'Convidar para o grupo'}</span><em>${inParty ? 'No grupo ✓' : '+ Grupo'}</em></div>
          <div class="rlc-act nav" data-id="act-fav"><span>${sel.favorite ? 'Remover dos favoritos' : 'Adicionar aos contatos favoritos'}</span><em>${sel.favorite ? '★' : '☆'}</em></div>
          <div class="rlc-act nav" data-id="act-more"><span>Mais ações</span><em>›</em></div>
        </div>
      </div>`;
    }

    return `<div class="rlc-split">
      <div class="rlc-left">
        <div class="rlc-sec-hd nav" data-id="toggle-online">
          <span>Online &nbsp;<b>${online.length}</b></span>
          <i>${s.onlineCollapsed ? '⌄' : '⌃'}</i>
        </div>
        ${s.onlineCollapsed ? '' : `<div class="rlc-list">${online.map((f, i) => friendRow(f, i)).join('') || '<div class="rlc-empty-sm">Nenhum amigo online agora.</div>'}</div>`}

        <div class="rlc-sec-hd nav" data-id="toggle-offline" style="margin-top:18px">
          <span>Offline &nbsp;<b>${offline.length}</b></span>
          <i>${s.offlineCollapsed ? '⌄' : '⌃'}</i>
        </div>
        ${s.offlineCollapsed ? '' : `<div class="rlc-list">${offline.map((f, i) => friendRow(f, online.length ? -1 : i)).join('')}</div>`}
      </div>
      <div class="rlc-right">${rightHtml}</div>
    </div>`;
  }

  function renderGrupoBody(s) {
    const meName = UT.profile?.user?.displayName || S.clubName || 'Jogador';
    const partyMembers = s.party.map(id => s.friends.find(f => f.id === id)).filter(Boolean);
    const total = 1 + partyMembers.length;
    return `<div class="rlc-single">
      <div class="rlc-sec-hd static">
        <span>Integrantes do grupo de RLUT (${total} de 4)</span>
        <i>Voz: ${esc(s.voiceMode)}</i>
      </div>
      <div class="rlc-list" style="margin-top:14px">
        <div class="rlc-frow is-sel">
          ${playerAvatarHTML(meName, true, '#36e07a')}
          <div class="rlc-finfo">
            <div class="rlc-fname"><b>${esc(meName)}</b> <span class="rlc-ptag">LÍDER</span></div>
            <small>No canal do grupo · ${esc(UT.profile?.club?.name || S.clubName)}</small>
          </div>
        </div>
        ${partyMembers.map(m => `<div class="rlc-frow nav" data-id="kick-party:${esc(m.id)}" data-fid="${esc(m.id)}">
          ${playerAvatarHTML(m.name, m.online, '#38d9ff')}
          <div class="rlc-finfo">
            <div class="rlc-fname"><b>${esc(m.name)}</b> ${platformIconSVG(m.platform)}</div>
            <small>No canal do grupo · Clique para remover</small>
          </div>
        </div>`).join('')}
      </div>
      <div class="rlc-act nav" style="max-width:460px;margin-top:20px" data-id="goto-invite" data-default>
        <span>+ Convidar amigo para o grupo</span>
        <em>${s.friends.filter(f => f.online && !s.party.includes(f.id)).length} online ›</em>
      </div>
    </div>`;
  }

  function renderMensagensBody(s) {
    if (!s.messages.length) {
      return `<div class="rlc-center-empty">
        <h3>Sua caixa de entrada está vazia.</h3>
        <p>Quando você enviar ou receber mensagens rápidas dos amigos, elas aparecerão aqui.</p>
      </div>`;
    }
    return `<div class="rlc-single">
      <div class="rlc-sec-hd static"><span>Mensagens recentes (${s.messages.length})</span></div>
      <div class="rlc-list" style="margin-top:14px">
        ${[...s.messages].reverse().map((m, i) => `<div class="rlc-frow nav" data-id="msg:${i}" ${i === 0 ? 'data-default' : ''}>
          ${playerAvatarHTML(m.to, true, '#38d9ff')}
          <div class="rlc-finfo">
            <div class="rlc-fname"><b>${esc(m.from === 'Você' ? `Para ${m.to}` : m.from)}</b></div>
            <small>${esc(m.text)} · ${esc(m.time)}</small>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function renderSolicitacoesBody(s) {
    if (!s.requests.length) {
      return `<div class="rlc-center-empty">
        <h3>Você não tem solicitações pendentes</h3>
        <p>Solicitações de amizade enviadas e recebidas aparecerão aqui.</p>
        <div class="rlc-pill-btn nav" data-id="goto-search" data-default>${glyph('A')}<span>Adicionar amigos</span></div>
      </div>`;
    }
    return `<div class="rlc-single">
      <div class="rlc-sec-hd static"><span>Solicitações pendentes (${s.requests.length})</span></div>
      <div class="rlc-list" style="margin-top:14px">
        ${s.requests.map((r, i) => `<div class="rlc-frow nav" data-id="acc-req:${i}" ${i === 0 ? 'data-default' : ''}>
          ${playerAvatarHTML(r.name, true, '#ffd147')}
          <div class="rlc-finfo">
            <div class="rlc-fname"><b>${esc(r.name)}</b></div>
            <small>Clique para aceitar solicitação</small>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function renderBuscarBody(s) {
    const q = String(s.searchQuery || '').trim().toLowerCase();
    const myId = UT.profile?.user?.displayName || S.clubName || 'Minocolpo';
    const cat = typeof UT_CARDS !== 'undefined' ? (UT_CARDS.catalog || []) : [];
    const friendNames = new Set(s.friends.map(f => f.name.toLowerCase()));
    const matches = q.length >= 1
      ? cat.filter(p => p.name.toLowerCase().includes(q) || String(p.teamName || '').toLowerCase().includes(q)).slice(0, 12)
      : cat.slice(0, 8);

    return `<div class="rlc-split">
      <div class="rlc-left">
        <div class="rlc-search-box nav" data-id="search-in" data-default>
          <span>🔍</span>
          <input id="rlc-search-input" type="text" maxlength="28" value="${esc(s.searchQuery)}" placeholder="Buscar entre 2.762 jogadores reais…" spellcheck="false" autocomplete="off">
        </div>
        <div class="rlc-list" style="margin-top:14px">
          ${matches.map(p => {
            const added = friendNames.has(p.name.toLowerCase());
            return `<div class="rlc-frow nav ${added ? 'disabled' : ''}" data-id="add-player:${esc(p.id)}" data-pid="${esc(p.id)}">
              ${playerAvatarHTML(p.name, !added, p.rarity_accent || '#2fe0d2')}
              <div class="rlc-finfo">
                <div class="rlc-fname"><b>${esc(p.name)}</b> <span class="rlc-ptag">${esc(p.teamName || p.region || 'RLCS')}</span></div>
                <small>OVR ${p.overall} · ${esc(p.nation || 'Internacional')} · ${added ? 'Já está nos amigos ✓' : 'Clique para adicionar amigo'}</small>
              </div>
            </div>`;
          }).join('')}
          ${q.length >= 2 && !matches.length ? `<div class="rlc-frow nav" data-id="add-custom:${esc(s.searchQuery)}">
            ${playerAvatarHTML(s.searchQuery, true, '#36e07a')}
            <div class="rlc-finfo">
              <div class="rlc-fname"><b>Adicionar "${esc(s.searchQuery)}"</b></div>
              <small>Adicionar manualmente à sua lista de amigos do RL Connect</small>
            </div>
          </div>` : ''}
        </div>
      </div>
      <div class="rlc-right">
        <div class="rlc-card">
          <h3>Adicionando amigos</h3>
          <div class="rlc-myid">SUA ID DO RLUT: <b>${esc(myId)}</b></div>
          <p class="rlc-card-p">Digite o nome de qualquer jogador ou clube dos 2.762 atletas reais do catálogo (ou o apelido de um amigo) para adicioná-lo ao seu RL Connect.</p>
        </div>
      </div>
    </div>`;
  }

  function renderClubeBody() {
    const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU', level: 1 };
    const sq = typeof getSelectedSquad === 'function' ? getSelectedSquad() : null;
    const starters = sq ? sq.starters.filter(x => x.bot).map(x => x.bot) : [];
    return `<div class="rlc-single">
      <div class="rlc-sec-hd static"><span>${esc(club.name)} (${esc(club.shortTag || 'RLU')}) · Nível ${club.level || 1}</span><i>Formação ${esc(sq?.formation || '1-1-1')}</i></div>
      <div class="rlc-list" style="margin-top:14px">
        ${starters.map((b, i) => `<div class="rlc-frow nav" data-id="club-bot:${esc(b.id)}" data-bot="${esc(b.id)}" ${i === 0 ? 'data-default' : ''}>
          ${playerAvatarHTML(b.name, true, b.rarity_accent || '#2fe0d2')}
          <div class="rlc-finfo">
            <div class="rlc-fname"><b>${esc(b.name)}</b> <span class="rlc-ptag">TITULAR · OVR ${b.overall}</span></div>
            <small>${esc(b.teamName || 'RLCS')} · ${esc(b.presetLabel || 'Preset Pro')}</small>
          </div>
        </div>`).join('') || '<div class="rlc-empty-sm">Nenhum titular escalado ainda.</div>'}
      </div>
    </div>`;
  }

  function renderRecentesBody(s) {
    if (!s.recents.length) {
      return `<div class="rlc-center-empty">
        <h3>Você não conheceu nenhuma pessoa recentemente</h3>
        <p>Comece a jogar partidas contra clubes RLCS para registrar adversários recentes aqui.</p>
      </div>`;
    }
    return `<div class="rlc-single">
      <div class="rlc-sec-hd static"><span>Jogadores e clubes enfrentados recentemente (${s.recents.length})</span></div>
      <div class="rlc-list" style="margin-top:14px">
        ${s.recents.map((r, i) => `<div class="rlc-frow nav" data-id="rec:${i}" ${i === 0 ? 'data-default' : ''}>
          ${playerAvatarHTML(r.name, false, '#38d9ff')}
          <div class="rlc-finfo">
            <div class="rlc-fname"><b>${esc(r.name)}</b> <span class="rlc-ptag">${esc(r.region)}</span></div>
            <small>${esc(r.team)} · ${esc(r.when)}</small>
          </div>
        </div>`).join('')}
      </div>
    </div>`;
  }

  function render() {
    const s = load();
    const meName = UT.profile?.user?.displayName || 'Mino';
    const clubName = UT.profile?.club?.name || S.clubName || 'Rocket United';
    const availMap = { online: ['Online', '#36e07a'], away: ['Ausente', '#fbbf24'], invisible: ['Invisível', '#94a3b8'] };
    const [availLbl, availCol] = availMap[s.availability] || availMap.online;

    let body = '';
    if (s.tab === 'amigos') body = renderAmigosBody(s);
    else if (s.tab === 'grupo') body = renderGrupoBody(s);
    else if (s.tab === 'mensagens') body = renderMensagensBody(s);
    else if (s.tab === 'solicitacoes') body = renderSolicitacoesBody(s);
    else if (s.tab === 'buscar') body = renderBuscarBody(s);
    else if (s.tab === 'clube') body = renderClubeBody();
    else body = renderRecentesBody(s);

    return `<div class="rlc-shell">
      <div class="rlc-top">
        <div class="rlc-brand">
          <div class="rlc-brand-ic">${logoSVG()}</div>
          <span>RL <b>Connect</b></span>
        </div>
        <div class="rlc-user">
          <span class="rlc-uname">${esc(clubName)} <i class="rlc-pipe">|</i> <b>${esc(meName)}</b></span>
          <span class="rlc-avail nav" data-id="cycle-avail" title="Alterar disponibilidade">
            <i style="background:${availCol}"></i>${esc(availLbl)}
          </span>
          <span class="rlc-icon-btn nav" data-id="toggle-voice" title="Alternar voz do grupo">🎙</span>
        </div>
      </div>

      ${renderTabsHTML(s)}
      <div class="rlc-body">${body}</div>

      <div class="rlc-foot">
        <div class="rlc-foot-l">
          <span class="rlc-hint" data-close-rlc>${glyph('B')}<span>Fechar</span></span>
          <span class="rlc-hint" data-cycle-avail>${glyph('MENU')}<span>Disponibilidade: ${esc(availLbl)}</span></span>
          <span class="rlc-hint" data-toggle-voice><span>🔊 Voz: ${esc(s.voiceMode)}</span></span>
        </div>
        <div class="rlc-foot-r">
          <span class="rlc-online-pill"><i></i> ${s.friends.filter(f => f.online).length} online · ${s.friends.length} amigos</span>
        </div>
      </div>
    </div>`;
  }

  function switchTab(deltaOrId) {
    const s = load();
    let nextId = deltaOrId;
    if (typeof deltaOrId === 'number') {
      const idx = CONNECT_TABS.findIndex(t => t.id === s.tab);
      const next = CONNECT_TABS[(idx + deltaOrId + CONNECT_TABS.length) % CONNECT_TABS.length];
      nextId = next.id;
    }
    if (!nextId || nextId === s.tab) return;
    s.tab = nextId;
    s.subMenu = null;
    if (s.tab === 'mensagens') {
      s.messages.forEach(m => { m.read = true; });
      persist();
    }
    sfx('tab');
    redraw();
  }

  function redraw() {
    const s = load();
    const box = $('.rlc-ov-box');
    if (!box) return;
    box.innerHTML = render();
    bindDom(box);
    const prevId = UI.focus?.dataset?.id;
    UI.focus = null;
    const keep = prevId ? box.querySelector(`.nav[data-id="${CSS.escape(prevId)}"]`) : null;
    const def = keep || box.querySelector('.nav[data-default]') || firstNav(box);
    if (def) setFocus(def, true);
  }

  function bindDom(box) {
    $$('[data-ctab]', box).forEach(el => {
      el.addEventListener('click', e => {
        e.stopPropagation();
        switchTab(el.dataset.ctab);
      });
    });
    const closeBtn = $('[data-close-rlc]', box);
    if (closeBtn) closeBtn.addEventListener('click', () => close());
    const availBtn = $('[data-cycle-avail]', box);
    if (availBtn) availBtn.addEventListener('click', () => cycleAvailability());
    const voiceBtn = $('[data-toggle-voice]', box);
    if (voiceBtn) voiceBtn.addEventListener('click', () => toggleVoice());

    const inp = $('#rlc-search-input', box);
    if (inp) {
      inp.addEventListener('input', () => {
        const s = load();
        s.searchQuery = inp.value;
        const pos = inp.selectionStart;
        redraw();
        const ni = $('#rlc-search-input');
        if (ni) { ni.focus(); try { ni.setSelectionRange(pos, pos); } catch {} }
      });
    }
  }

  function cycleAvailability() {
    const s = load();
    const order = ['online', 'away', 'invisible'];
    s.availability = order[(order.indexOf(s.availability) + 1) % order.length];
    persist();
    sfx('tick');
    redraw();
  }

  function toggleVoice() {
    const s = load();
    s.voiceMode = s.voiceMode === 'Grupo' ? 'Desligado' : 'Grupo';
    persist();
    sfx('tick');
    redraw();
  }

  function close() {
    const s = load();
    s.open = false;
    s.subMenu = null;
    sfx('close');
    closeOverlay();
  }

  function open(initialTab = null) {
    const s = load();
    if (initialTab && CONNECT_TABS.some(t => t.id === initialTab)) s.tab = initialTab;
    s.open = true;
    s.subMenu = null;
    openOverlay({
      cls: 'rlc-ov-box',
      sound: 'open',
      hints: [['A', 'Selecionar'], ['LB', 'Aba ant.'], ['RB', 'Próx. aba'], ['B', 'Fechar']],
      html: render(),
      mount(ov) {
        const box = $('.rlc-ov-box', ov);
        if (box) bindDom(box);
      },
      onFocus(el) {
        if (!el) return;
        const s2 = load();
        if (el.dataset.fid && s2.tab === 'amigos' && !s2.subMenu && s2.selectedFriendId !== el.dataset.fid) {
          s2.selectedFriendId = el.dataset.fid;
          // Update right pane smoothly without losing focus
          const right = $('.rlc-right');
          if (right) {
            const tmp = document.createElement('div');
            tmp.innerHTML = renderAmigosBody(s2);
            const newRight = $('.rlc-right', tmp);
            if (newRight) right.innerHTML = newRight.innerHTML;
          }
          $$('.rlc-frow').forEach(r => r.classList.toggle('is-sel', r.dataset.fid === el.dataset.fid));
        }
        const inp = $('#rlc-search-input');
        if (inp) {
          if (el.dataset.id === 'search-in') inp.focus();
          else inp.blur();
        }
      },
      onButton(btn) {
        if (btn === 'LB') { switchTab(-1); return; }
        if (btn === 'RB') { switchTab(1); return; }
        if (btn === 'MENU') { cycleAvailability(); return; }
        if (btn === 'VIEW') { close(); return; }
      },
      onBack() {
        const s2 = load();
        if (s2.subMenu) {
          s2.subMenu = null;
          sfx('back');
          redraw();
          return;
        }
        close();
      },
      onClose() {
        const s2 = load();
        s2.open = false;
        s2.subMenu = null;
        document.activeElement?.blur?.();
      },
      onSelect(el) {
        if (!el) return;
        const s2 = load();
        const id = el.dataset.id || '';

        if (id === 'cycle-avail') { cycleAvailability(); return; }
        if (id === 'toggle-voice') { toggleVoice(); return; }
        if (id === 'toggle-online') { s2.onlineCollapsed = !s2.onlineCollapsed; sfx('tick'); redraw(); return; }
        if (id === 'toggle-offline') { s2.offlineCollapsed = !s2.offlineCollapsed; sfx('tick'); redraw(); return; }
        if (id === 'sub-back') { s2.subMenu = null; sfx('back'); redraw(); return; }
        if (id === 'goto-invite') { s2.tab = 'amigos'; sfx('tab'); redraw(); return; }
        if (id === 'goto-search') { s2.tab = 'buscar'; sfx('tab'); redraw(); return; }

        if (id.startsWith('fr:')) {
          s2.selectedFriendId = el.dataset.fid;
          // Move focus straight into right-side action panel like FC 26!
          sfx('select');
          redraw();
          const firstAct = $('.rlc-right .rlc-act.nav');
          if (firstAct) setFocus(firstAct);
          return;
        }

        const sel = s2.friends.find(f => f.id === s2.selectedFriendId);
        if (id === 'act-msg' && sel) {
          s2.subMenu = 'quick-msg';
          sfx('select');
          redraw();
          return;
        }
        if (id.startsWith('send-msg:') && sel) {
          const text = el.dataset.msg || 'Bora jogar!';
          const now = new Date();
          const hm = `${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}`;
          s2.messages.push({ from: 'Você', to: sel.name, text, time: hm, read: true });
          s2.subMenu = null;
          persist();
          sfx('notify');
          toast(`Mensagem enviada para ${sel.name}`);
          redraw();
          return;
        }
        if (id === 'act-party' && sel) {
          if (s2.party.includes(sel.id)) {
            s2.party = s2.party.filter(x => x !== sel.id);
            toast(`${sel.name} removido do grupo`);
            sfx('back');
          } else if (s2.party.length >= 3) {
            toast('Grupo cheio (máximo 4 jogadores)');
            sfx('error');
          } else {
            s2.party.push(sel.id);
            toast(`${sel.name} entrou no grupo RLUT!`);
            sfx('notify');
          }
          persist();
          redraw();
          return;
        }
        if (id.startsWith('kick-party:')) {
          const fid = el.dataset.fid;
          s2.party = s2.party.filter(x => x !== fid);
          persist();
          sfx('back');
          redraw();
          return;
        }
        if (id === 'act-fav' && sel) {
          sel.favorite = !sel.favorite;
          persist();
          sfx('snap');
          toast(sel.favorite ? `${sel.name} adicionado aos favoritos ★` : `${sel.name} removido dos favoritos`);
          redraw();
          return;
        }
        if (id === 'act-more' && sel) {
          s2.subMenu = 'more-actions';
          sfx('select');
          redraw();
          return;
        }
        if (id === 'act-remove' && sel) {
          s2.friends = s2.friends.filter(f => f.id !== sel.id);
          s2.party = s2.party.filter(x => x !== sel.id);
          s2.selectedFriendId = s2.friends[0]?.id || null;
          s2.subMenu = null;
          persist();
          sfx('back');
          toast(`${sel.name} removido da lista de amigos`);
          redraw();
          return;
        }
        if (id === 'act-challenge' && sel) {
          close();
          if (typeof openAiMatchSetup === 'function') {
            openAiMatchSetup({ modeId: 'batalhas', modeName: `Desafio vs ${sel.name}` });
          }
          return;
        }
        if (id.startsWith('add-player:')) {
          const pid = el.dataset.pid;
          const card = typeof findCatalogBot === 'function' ? findCatalogBot(pid) : null;
          if (card && !s2.friends.some(f => f.name.toLowerCase() === card.name.toLowerCase())) {
            s2.friends.unshift({
              id: `fr-${Date.now()}`,
              name: card.name,
              platform: card.region === 'SAM' || card.region === 'NA' ? 'Epic' : 'Steam',
              online: true,
              favorite: false,
              status: `No menu do RLUT · ${card.teamName || card.region || 'RLCS'}`,
              lastSeen: 'Agora',
              team: card.teamName || 'RLCS',
              overall: card.overall,
            });
            persist();
            sfx('notify');
            toast(`${card.name} adicionado aos seus amigos!`);
            redraw();
          }
          return;
        }
        if (id.startsWith('add-custom:')) {
          const customName = id.slice('add-custom:'.length).trim();
          if (customName.length >= 2) {
            s2.friends.unshift({
              id: `fr-${Date.now()}`,
              name: customName,
              platform: 'Epic',
              online: true,
              favorite: false,
              status: 'No menu do RLUT',
              lastSeen: 'Agora',
              team: 'RLUT',
              overall: null,
            });
            s2.searchQuery = '';
            persist();
            sfx('notify');
            toast(`${customName} adicionado à lista de amigos!`);
            redraw();
          }
          return;
        }
        if (id.startsWith('club-bot:')) {
          const botId = el.dataset.bot;
          close();
          if (botId && typeof openBotCardDetailModal === 'function') openBotCardDetailModal(botId);
        }
      },
    });
  }

  return { open, close, getCounts, recordRecentOpponent };
})();
