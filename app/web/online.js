'use strict';
/* =========================================================================
   RLUT — Conta Online (Login / Cadastro JWT) & Configuração do Backend Go
   Segue docs/API_CONTRACT.md e consome window.rlutAPI.backend.*
   ========================================================================= */

const ONLINE = {
  summary: {
    state: 'local_only',
    label: 'Modo Local',
    mode: 'local',
    baseUrl: '',
    configured: false,
    authenticated: false,
    user: null,
    latencyMs: null,
    service: null,
    version: null,
    error: null,
    checkedAt: null,
  },
  modalTab: 'login',
  busy: false,
  feedback: null, // { type: 'ok' | 'err' | 'info', text: string }
  unsub: null,
};

function getOnlinePillView(summary = ONLINE.summary) {
  const st = summary?.state || 'local_only';
  const user = summary?.user;
  const lat = Number.isFinite(summary?.latencyMs) ? `${summary.latencyMs}ms` : '';

  if (st === 'online') {
    const who = user?.displayName ? user.displayName : 'Go';
    return {
      cls: 'st-online',
      text: lat ? `Online (${who}) · ${lat}` : `Online (Go) · ${who}`,
      badge: lat ? `ONLINE · ${lat}` : 'ONLINE (GO)',
    };
  }
  if (st === 'auth_required') {
    return {
      cls: 'st-auth',
      text: 'Servidor Go · Fazer Login',
      badge: 'SERVIDOR GO · ENTRAR',
    };
  }
  if (st === 'offline_fallback') {
    return {
      cls: 'st-warn',
      text: 'Go Offline · Local',
      badge: 'GO OFFLINE · FALLBACK LOCAL',
    };
  }
  if (st === 'offline_error') {
    return {
      cls: 'st-err',
      text: 'Servidor Go Offline',
      badge: 'SERVIDOR GO OFFLINE',
    };
  }
  if (st === 'connecting') {
    return {
      cls: 'st-warn',
      text: 'Conectando ao Go…',
      badge: 'CONECTANDO…',
    };
  }
  return {
    cls: 'st-local',
    text: 'Modo Local',
    badge: 'MODO LOCAL (OFFLINE)',
  };
}

function renderOnlineStatusPillHtml() {
  const pv = getOnlinePillView(ONLINE.summary);
  const tip = ONLINE.summary?.authenticated && ONLINE.summary?.user
    ? `Conta Online: ${ONLINE.summary.user.displayName} (${ONLINE.summary.user.email}) — Clique para gerenciar`
    : 'Conta Online & Servidor Go — Clique para Entrar, Criar Conta ou Configurar Servidor';
  return `<span id="be-status-pill" class="s-be ${pv.cls}" data-online-modal title="${esc(tip)}"><i></i><span>${esc(pv.text)}</span></span>`;
}

function applyOnlineSummary(summary) {
  if (!summary || typeof summary !== 'object') return;
  ONLINE.summary = { ...ONLINE.summary, ...summary };
  if (typeof renderStatus === 'function') renderStatus();
  refreshOnlineModalHeaderIfOpen();
}

async function initOnlineBridge() {
  if (!window.rlutAPI?.backend) return;
  try {
    if (ONLINE.unsub) {
      try { ONLINE.unsub(); } catch { /* ignore */ }
    }
    ONLINE.unsub = window.rlutAPI.backend.onStatus(summary => {
      applyOnlineSummary(summary);
    });
    const res = await window.rlutAPI.backend.getStatus({ ping: false });
    if (res?.ok && res.summary) {
      applyOnlineSummary(res.summary);
    }
  } catch { /* fallback silencioso em modo local */ }
}

function refreshOnlineModalHeaderIfOpen() {
  const modal = document.querySelector('#overlay .ol-modal');
  if (!modal) return;
  const pv = getOnlinePillView(ONLINE.summary);
  const badge = modal.querySelector('.ol-status-badge');
  if (badge) {
    badge.className = `ol-status-badge ${pv.cls}`;
    badge.innerHTML = `<i></i><span>${esc(pv.badge)}</span>`;
  }
}

function getInitials(name) {
  const clean = String(name || 'RL').trim();
  const parts = clean.split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return (parts[0][0] + parts[1][0]).toUpperCase();
  return clean.slice(0, 2).toUpperCase() || 'RL';
}

function buildOnlineModalInnerHtml(tab) {
  const s = ONLINE.summary || {};
  const pv = getOnlinePillView(s);
  const hasServer = Boolean(s.baseUrl) && s.mode !== 'local';
  const isAuth = Boolean(s.authenticated && s.user);

  const defName = (typeof UT !== 'undefined' && UT.profile?.user?.displayName) || '';
  const defClub = (typeof UT !== 'undefined' && UT.profile?.club?.name) || (typeof S !== 'undefined' ? S.clubName : '') || '';
  const defTag = (typeof UT !== 'undefined' && UT.profile?.club?.shortTag) || 'RLU';

  const feedbackHtml = ONLINE.feedback
    ? `<div id="ol-feedback" class="ol-fb fb-${esc(ONLINE.feedback.type)}">${esc(ONLINE.feedback.text)}</div>`
    : `<div id="ol-feedback" class="ol-fb" hidden></div>`;

  const notConfiguredBanner = !hasServer
    ? `<div class="ol-callout">
         <div class="ol-callout-txt">
           <b>Backend Go ainda não conectado</b>
           <span>O launcher está rodando em <strong>Modo Local (SQLite)</strong>. Assim que o servidor Go estiver pronto, informe a URL na aba <em>Servidor Go</em> para ativar login e cadastro online.</span>
         </div>
         <button type="button" class="ol-mini-btn" data-ol-tab="server">Configurar Servidor →</button>
       </div>`
    : '';

  let bodyHtml = '';

  if ((tab === 'login' || tab === 'register') && isAuth) {
    const modeLabel = s.mode === 'remote' ? '100% Online (Go)' : s.mode === 'hybrid' ? 'Híbrido (Go + Fallback Local)' : 'Local';
    bodyHtml = `
      <div class="ol-account-card">
        <div class="ol-acc-top">
          <div class="ol-avatar">${esc(getInitials(s.user.displayName || s.user.email))}</div>
          <div class="ol-acc-meta">
            <div class="ol-acc-kicker">SESSÃO ONLINE ATIVA · JWT</div>
            <h3>${esc(s.user.displayName || 'Jogador Online')}</h3>
            <p>${esc(s.user.email || '')}</p>
          </div>
          <span class="ol-acc-pill">CONECTADO</span>
        </div>
        <div class="ol-acc-grid">
          <div class="ol-kv"><span>Clube Online</span><b>${esc(s.user.clubName || defClub || 'Meu Clube')}</b></div>
          <div class="ol-kv"><span>Modo de Operação</span><b>${esc(modeLabel)}</b></div>
          <div class="ol-kv"><span>Servidor Go</span><b class="mono">${esc(s.baseUrl || 'Não configurado')}</b></div>
          <div class="ol-kv"><span>Latência / Serviço</span><b>${Number.isFinite(s.latencyMs) ? `${s.latencyMs} ms` : 'Ativo'}${s.service ? ` · ${esc(s.service)}` : ''}</b></div>
        </div>
        ${feedbackHtml}
        <div class="ol-actions-row">
          <button type="button" id="ol-btn-ping" class="ol-btn sec" ${ONLINE.busy ? 'disabled' : ''}>Testar Conexão (/health)</button>
          <button type="button" id="ol-btn-logout" class="ol-btn danger" ${ONLINE.busy ? 'disabled' : ''}>Sair da Conta</button>
        </div>
      </div>`;
  } else if (tab === 'login') {
    bodyHtml = `
      ${notConfiguredBanner}
      <form id="ol-login-form" class="ol-form" autocomplete="off">
        <div class="ol-field">
          <label for="ol-login-email">E-mail da Conta</label>
          <input id="ol-login-email" type="email" placeholder="jogador@rlut.gg" autocomplete="username" required>
        </div>
        <div class="ol-field">
          <label for="ol-login-pass">Senha</label>
          <input id="ol-login-pass" type="password" placeholder="••••••••" autocomplete="current-password" required>
        </div>
        ${feedbackHtml}
        <div class="ol-actions-row">
          <button type="submit" id="ol-btn-login" class="ol-btn pri" ${ONLINE.busy ? 'disabled' : ''}>${ONLINE.busy ? 'Entrando…' : 'Entrar na Conta Online'}</button>
          <button type="button" class="ol-btn sec" data-ol-tab="register">Não tem conta? Criar Conta</button>
        </div>
      </form>`;
  } else if (tab === 'register') {
    bodyHtml = `
      ${notConfiguredBanner}
      <form id="ol-register-form" class="ol-form" autocomplete="off">
        <div class="ol-row-2">
          <div class="ol-field">
            <label for="ol-reg-name">Nome de Jogador</label>
            <input id="ol-reg-name" type="text" maxlength="24" placeholder="Ex: JoaoPaulo" value="${esc(defName)}" required>
          </div>
          <div class="ol-field">
            <label for="ol-reg-email">E-mail</label>
            <input id="ol-reg-email" type="email" placeholder="jogador@rlut.gg" required>
          </div>
        </div>
        <div class="ol-row-club">
          <div class="ol-field">
            <label for="ol-reg-club">Nome do Clube</label>
            <input id="ol-reg-club" type="text" maxlength="32" placeholder="Ex: Rocket United" value="${esc(defClub)}" required>
          </div>
          <div class="ol-field">
            <label for="ol-reg-tag">Sigla (2–4)</label>
            <input id="ol-reg-tag" type="text" maxlength="4" placeholder="RLU" value="${esc(defTag)}" required>
          </div>
        </div>
        <div class="ol-row-2">
          <div class="ol-field">
            <label for="ol-reg-pass">Senha (mín. 6 caracteres)</label>
            <input id="ol-reg-pass" type="password" minlength="6" placeholder="Mínimo 6 caracteres" required>
          </div>
          <div class="ol-field">
            <label for="ol-reg-pass2">Confirmar Senha</label>
            <input id="ol-reg-pass2" type="password" minlength="6" placeholder="Repita a senha" required>
          </div>
        </div>
        ${feedbackHtml}
        <div class="ol-actions-row">
          <button type="submit" id="ol-btn-register" class="ol-btn pri" ${ONLINE.busy ? 'disabled' : ''}>${ONLINE.busy ? 'Criando conta…' : 'Criar Conta Online'}</button>
          <button type="button" class="ol-btn sec" data-ol-tab="login">Já tenho conta</button>
        </div>
      </form>`;
  } else {
    const curMode = s.mode || 'local';
    const modes = [
      { id: 'local', title: 'Local (Offline)', desc: '100% SQLite local. Nenhuma chamada de rede.' },
      { id: 'hybrid', title: 'Híbrido (Recomendado)', desc: 'Usa o backend Go quando disponível e cai para SQLite local se offline.' },
      { id: 'remote', title: '100% Online (Go)', desc: 'Consome estritamente o backend Go; exige servidor ativo e login.' },
    ];
    bodyHtml = `
      <form id="ol-server-form" class="ol-form" autocomplete="off">
        <div class="ol-field">
          <label for="ol-srv-url">URL Base do Backend Go (API v1)</label>
          <input id="ol-srv-url" type="url" placeholder="http://localhost:8080 ou https://api.seu-backend.com" value="${esc(s.baseUrl || '')}">
          <small class="ol-hint">O launcher testa automaticamente <code>GET /api/v1/health</code> ao salvar.</small>
        </div>
        <div class="ol-field">
          <label>Modo de Integração</label>
          <div class="ol-mode-grid">
            ${modes.map(m => `
              <button type="button" class="ol-mode-card ${curMode === m.id ? 'on' : ''}" data-ol-mode="${m.id}">
                <b>${esc(m.title)}</b>
                <span>${esc(m.desc)}</span>
              </button>`).join('')}
          </div>
          <input id="ol-srv-mode" type="hidden" value="${esc(curMode)}">
        </div>
        ${feedbackHtml}
        <div class="ol-actions-row">
          <button type="submit" id="ol-btn-save-srv" class="ol-btn pri" ${ONLINE.busy ? 'disabled' : ''}>${ONLINE.busy ? 'Testando…' : 'Testar & Salvar Conexão'}</button>
          <button type="button" id="ol-btn-reset-local" class="ol-btn sec" ${ONLINE.busy ? 'disabled' : ''}>Voltar ao Modo Local</button>
        </div>
      </form>`;
  }

  return `
    <div class="ol-head">
      <div>
        <div class="ol-kicker">EA SPORTS FC 26 · RLUT ONLINE BRIDGE</div>
        <div class="ov-title">Conta Online &amp; Servidor Go</div>
        <div class="ov-sub">Login, registro de conta JWT e configuração do backend Go (<code>docs/API_CONTRACT.md</code>)</div>
      </div>
      <div class="ol-status-badge ${pv.cls}"><i></i><span>${esc(pv.badge)}</span></div>
    </div>
    <div class="ol-tabs" role="tablist">
      <button type="button" class="ol-tab ${tab === 'login' ? 'on' : ''}" data-ol-tab="login">${isAuth ? 'Minha Conta' : 'Entrar'}</button>
      <button type="button" class="ol-tab ${tab === 'register' ? 'on' : ''}" data-ol-tab="register">Criar Conta</button>
      <button type="button" class="ol-tab ${tab === 'server' ? 'on' : ''}" data-ol-tab="server">Servidor Go</button>
    </div>
    <div class="ol-body">${bodyHtml}</div>
    <div class="ol-foot">
      <span class="ol-foot-note">Contrato pronto para o backend Go: <code>/api/v1/auth/*</code> · JWT + auto-refresh 401</span>
      <button type="button" id="ol-btn-close" class="ol-close-btn">Fechar (Esc)</button>
    </div>`;
}

function setOnlineModalFeedback(type, text) {
  ONLINE.feedback = text ? { type, text } : null;
  const fb = document.getElementById('ol-feedback');
  if (!fb) return;
  if (!text) {
    fb.hidden = true;
    fb.textContent = '';
    return;
  }
  fb.hidden = false;
  fb.className = `ol-fb fb-${type}`;
  fb.textContent = text;
}

function rerenderOnlineModal(tab = ONLINE.modalTab) {
  ONLINE.modalTab = tab;
  const box = document.querySelector('#overlay .ov-box.ol-modal');
  if (!box) return;
  box.innerHTML = buildOnlineModalInnerHtml(tab);
  wireOnlineModalEvents(box);
}

function wireOnlineModalEvents(box) {
  box.querySelectorAll('[data-ol-tab]').forEach(btn => {
    btn.addEventListener('click', () => {
      ONLINE.feedback = null;
      if (typeof sfx === 'function') sfx('tab');
      rerenderOnlineModal(btn.dataset.olTab);
    });
  });

  box.querySelectorAll('[data-ol-mode]').forEach(btn => {
    btn.addEventListener('click', () => {
      const mode = btn.dataset.olMode;
      const inp = box.querySelector('#ol-srv-mode');
      if (inp) inp.value = mode;
      box.querySelectorAll('[data-ol-mode]').forEach(c => c.classList.toggle('on', c.dataset.olMode === mode));
      if (typeof sfx === 'function') sfx('tick');
    });
  });

  const closeBtn = box.querySelector('#ol-btn-close');
  if (closeBtn) {
    closeBtn.addEventListener('click', () => {
      if (typeof closeOverlay === 'function') closeOverlay();
    });
  }

  const loginForm = box.querySelector('#ol-login-form');
  if (loginForm) {
    loginForm.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (ONLINE.busy) return;
      if (!window.rlutAPI?.backend) {
        setOnlineModalFeedback('err', 'API nativa indisponível fora do RLUT Launcher.');
        return;
      }
      const email = box.querySelector('#ol-login-email')?.value.trim() || '';
      const password = box.querySelector('#ol-login-pass')?.value || '';
      if (!email || !password) {
        setOnlineModalFeedback('err', 'Preencha e-mail e senha para entrar.');
        return;
      }
      if (!ONLINE.summary?.baseUrl || ONLINE.summary?.mode === 'local') {
        setOnlineModalFeedback('err', 'Configure primeiro a URL do servidor na aba "Servidor Go".');
        return;
      }
      ONLINE.busy = true;
      setOnlineModalFeedback('info', 'Autenticando no backend Go…');
      try {
        const res = await window.rlutAPI.backend.login({ email, password });
        ONLINE.busy = false;
        if (!res?.ok) {
          setOnlineModalFeedback('err', res?.error || 'Falha ao entrar na conta online.');
          if (typeof sfx === 'function') sfx('error');
          return;
        }
        if (res.summary) applyOnlineSummary(res.summary);
        ONLINE.feedback = { type: 'ok', text: `Bem-vindo(a), ${res.user?.displayName || email}! Sessão JWT salva com sucesso.` };
        if (typeof sfx === 'function') sfx('select');
        if (typeof toast === 'function') toast(`Conectado como ${res.user?.displayName || email}`);
        rerenderOnlineModal('login');
      } catch (err) {
        ONLINE.busy = false;
        setOnlineModalFeedback('err', err?.message || 'Erro de comunicação com o backend Go.');
      }
    });
  }

  const regForm = box.querySelector('#ol-register-form');
  if (regForm) {
    regForm.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (ONLINE.busy) return;
      if (!window.rlutAPI?.backend) {
        setOnlineModalFeedback('err', 'API nativa indisponível fora do RLUT Launcher.');
        return;
      }
      const displayName = box.querySelector('#ol-reg-name')?.value.trim() || '';
      const email = box.querySelector('#ol-reg-email')?.value.trim() || '';
      const clubName = box.querySelector('#ol-reg-club')?.value.trim() || '';
      const shortTag = (box.querySelector('#ol-reg-tag')?.value.trim() || '').toUpperCase();
      const password = box.querySelector('#ol-reg-pass')?.value || '';
      const password2 = box.querySelector('#ol-reg-pass2')?.value || '';

      if (displayName.length < 2) {
        setOnlineModalFeedback('err', 'Informe um nome de jogador com pelo menos 2 caracteres.');
        return;
      }
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        setOnlineModalFeedback('err', 'Informe um e-mail válido.');
        return;
      }
      if (password.length < 6) {
        setOnlineModalFeedback('err', 'A senha deve ter pelo menos 6 caracteres.');
        return;
      }
      if (password !== password2) {
        setOnlineModalFeedback('err', 'As senhas não conferem. Digite novamente.');
        return;
      }
      if (!ONLINE.summary?.baseUrl || ONLINE.summary?.mode === 'local') {
        setOnlineModalFeedback('err', 'Configure primeiro a URL do servidor na aba "Servidor Go".');
        return;
      }

      ONLINE.busy = true;
      setOnlineModalFeedback('info', 'Criando conta online no backend Go…');
      try {
        const res = await window.rlutAPI.backend.register({ displayName, email, password, clubName, shortTag });
        ONLINE.busy = false;
        if (!res?.ok) {
          setOnlineModalFeedback('err', res?.error || 'Não foi possível criar a conta online.');
          if (typeof sfx === 'function') sfx('error');
          return;
        }
        if (res.summary) applyOnlineSummary(res.summary);
        ONLINE.feedback = { type: 'ok', text: `Conta criada! Você está conectado como ${res.user?.displayName || displayName}.` };
        if (typeof sfx === 'function') sfx('select');
        if (typeof toast === 'function') toast(`Conta online criada: ${res.user?.displayName || displayName}`);
        rerenderOnlineModal('login');
      } catch (err) {
        ONLINE.busy = false;
        setOnlineModalFeedback('err', err?.message || 'Erro de comunicação ao registrar conta.');
      }
    });
  }

  const srvForm = box.querySelector('#ol-server-form');
  if (srvForm) {
    srvForm.addEventListener('submit', async ev => {
      ev.preventDefault();
      if (ONLINE.busy) return;
      if (!window.rlutAPI?.backend) {
        setOnlineModalFeedback('err', 'API nativa indisponível fora do RLUT Launcher.');
        return;
      }
      const apiUrl = box.querySelector('#ol-srv-url')?.value.trim() || '';
      let mode = box.querySelector('#ol-srv-mode')?.value || 'local';
      if (apiUrl && !/^https?:\/\//i.test(apiUrl)) {
        setOnlineModalFeedback('err', 'Informe uma URL começando com http:// ou https://');
        return;
      }
      if (mode !== 'local' && !apiUrl) {
        setOnlineModalFeedback('err', 'Informe a URL do backend Go ou selecione o modo Local (Offline).');
        return;
      }
      if (apiUrl && mode === 'local') {
        mode = 'hybrid';
      }

      ONLINE.busy = true;
      setOnlineModalFeedback('info', 'Testando /api/v1/health e salvando configuração…');
      try {
        const res = await window.rlutAPI.backend.setConfig({ apiUrl, mode });
        ONLINE.busy = false;
        if (!res?.ok) {
          setOnlineModalFeedback('err', res?.error || 'Falha ao salvar configuração.');
          return;
        }
        if (res.summary) applyOnlineSummary(res.summary);
        if (mode === 'local') {
          ONLINE.feedback = { type: 'ok', text: 'Modo Local (SQLite Offline) salvo com sucesso.' };
        } else if (res.health?.ok) {
          ONLINE.feedback = {
            type: 'ok',
            text: `Servidor Go respondeu OK (${res.health.service || 'rlut-backend-go'} v${res.health.version || '?'} · ${res.health.latencyMs}ms). Agora faça login ou crie sua conta!`,
          };
          if (typeof toast === 'function') toast(`Servidor Go conectado (${res.health.latencyMs}ms)`);
        } else {
          ONLINE.feedback = {
            type: 'err',
            text: `Configuração salva, mas o servidor Go não respondeu em /api/v1/health: ${res.health?.error || 'sem resposta'}.`,
          };
        }
        rerenderOnlineModal('server');
      } catch (err) {
        ONLINE.busy = false;
        setOnlineModalFeedback('err', err?.message || 'Erro ao testar conexão com o backend Go.');
      }
    });
  }

  const resetLocalBtn = box.querySelector('#ol-btn-reset-local');
  if (resetLocalBtn) {
    resetLocalBtn.addEventListener('click', async () => {
      if (ONLINE.busy || !window.rlutAPI?.backend) return;
      ONLINE.busy = true;
      try {
        const res = await window.rlutAPI.backend.setConfig({ apiUrl: '', mode: 'local' });
        ONLINE.busy = false;
        if (res?.summary) applyOnlineSummary(res.summary);
        ONLINE.feedback = { type: 'ok', text: 'Voltou para o Modo Local (100% SQLite Offline).' };
        if (typeof toast === 'function') toast('Launcher definido para Modo Local');
        rerenderOnlineModal('server');
      } catch (err) {
        ONLINE.busy = false;
        setOnlineModalFeedback('err', err?.message || 'Falha ao restaurar modo local.');
      }
    });
  }

  const pingBtn = box.querySelector('#ol-btn-ping');
  if (pingBtn) {
    pingBtn.addEventListener('click', async () => {
      if (ONLINE.busy || !window.rlutAPI?.backend) return;
      ONLINE.busy = true;
      setOnlineModalFeedback('info', 'Consultando GET /api/v1/health…');
      try {
        const res = await window.rlutAPI.backend.getStatus({ ping: true });
        ONLINE.busy = false;
        if (res?.summary) applyOnlineSummary(res.summary);
        if (res?.health?.ok) {
          ONLINE.feedback = { type: 'ok', text: `Conexão OK · ${res.health.service || 'rlut-backend-go'} · ${res.health.latencyMs}ms` };
        } else {
          ONLINE.feedback = { type: 'err', text: `Servidor Go indisponível: ${res?.health?.error || 'sem resposta'}` };
        }
        rerenderOnlineModal(ONLINE.modalTab);
      } catch (err) {
        ONLINE.busy = false;
        setOnlineModalFeedback('err', err?.message || 'Erro no ping.');
      }
    });
  }

  const logoutBtn = box.querySelector('#ol-btn-logout');
  if (logoutBtn) {
    logoutBtn.addEventListener('click', async () => {
      if (ONLINE.busy || !window.rlutAPI?.backend) return;
      ONLINE.busy = true;
      try {
        const res = await window.rlutAPI.backend.logout();
        ONLINE.busy = false;
        if (res?.summary) applyOnlineSummary(res.summary);
        ONLINE.feedback = { type: 'info', text: 'Você saiu da sua conta online. Sessão local removida.' };
        if (typeof toast === 'function') toast('Sessão online encerrada');
        rerenderOnlineModal('login');
      } catch (err) {
        ONLINE.busy = false;
        setOnlineModalFeedback('err', err?.message || 'Erro ao sair da conta.');
      }
    });
  }
}

function openOnlineAccountModal(initialTab) {
  ONLINE.feedback = null;
  ONLINE.busy = false;
  ONLINE.modalTab = initialTab || 'login';
  openOverlay({
    cls: 'ol-modal',
    allowNativeTyping: true,
    hints: [['B', 'Fechar']],
    html: buildOnlineModalInnerHtml(ONLINE.modalTab),
    mount(ov) {
      const box = ov.querySelector('.ov-box.ol-modal');
      if (box) wireOnlineModalEvents(box);
    },
    onClose() {
      document.activeElement?.blur?.();
    },
  });
}

window.openOnlineAccountModal = openOnlineAccountModal;
