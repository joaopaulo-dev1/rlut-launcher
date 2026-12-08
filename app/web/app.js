'use strict';
/* =========================================================================
   RLUT menu engine — modelo de navegação do FC 26:
     L2 (Z)      roda de hubs: Início / Jogar / Clube + Atalhos
     L1/R1 (Q/E) abas do hub ou da seção
     ✕ (Enter)   selecionar / "Abrir …"      ◯ (Esc) voltar
   Seções internas mostram breadcrumb "Pai  Seção" no cabeçalho.
   O launcher pode ouvir:  window.addEventListener('rlut:action', e => console.log(e.detail))
   ========================================================================= */

/* ---------------- utils ---------------- */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const fmt = n => Math.round(n).toLocaleString('pt-BR');
const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const ANY = 'Qualquer';
const DIRS = ['up', 'down', 'left', 'right'];
const pick = a => a[Math.floor(Math.random() * a.length)];
const restart = (el, cls) => { el.classList.remove(cls); void el.offsetWidth; el.classList.add(cls); };

/* ---------------- state ---------------- */
const SAVE_KEY = 'rlut-menu-v2';
function freshState() {
  return {
    v: 2, coins: 117621, points: 150, clubName: 'Rocket United', created: Date.now(), record: [2, 0, 3],
    club: START_CLUB.map(c => ({ ...c })), lineup: START_LINEUP.slice(),
    custom: Object.fromEntries(CUSTOM_ORDER.map(k => [k, 0])), remaining: {},
    myPacks: ['gold', 'silver'], tradeList: [], targets: [], claimed: {}, sbcDone: {},
    season: { level: 12, xp: 950, claimed: [1, 2, 3, 4, 5, 6, 7, 8, 9] },
    settings: {}, evoActive: [], boost: {},
  };
}
function loadState() {
  try {
    const s = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (s && s.v === 2) {
      const base = freshState();
      const m = { ...base, ...s };
      m.club = Array.isArray(m.club) ? m.club.filter(c => c && PMAP[c.id]) : base.club;
      if (!Array.isArray(m.lineup) || m.lineup.length !== 3 || !m.lineup.every(id => PMAP[id] && m.club.some(c => c.id === id))) {
        m.lineup = m.club.length >= 3 ? m.club.slice(0, 3).map(c => c.id) : START_LINEUP.slice();
      }
      m.myPacks = Array.isArray(m.myPacks) ? m.myPacks.filter(id => PACKS[id]) : [];
      m.tradeList = Array.isArray(m.tradeList) ? m.tradeList.filter(t => t && PMAP[t.id]) : [];
      m.targets = Array.isArray(m.targets) ? m.targets.filter(id => PMAP[id]) : [];
      m.evoActive = Array.isArray(m.evoActive) ? m.evoActive.filter(a => a && PMAP[a.pid] && EVOS.some(e => e.id === a.evo)) : [];
      m.custom = { ...base.custom, ...(m.custom && typeof m.custom === 'object' ? m.custom : {}) };
      for (const k of CUSTOM_ORDER) {
        const idx = Number(m.custom[k]);
        if (!Number.isInteger(idx) || idx < 0 || idx >= CUSTOM[k].options.length) m.custom[k] = 0;
      }
      return m;
    }
  } catch (e) { /* estado corrompido: recomeça */ }
  return freshState();
}
const S = loadState();
const save = (reason = 'sync', extra = null) => {
  if (window.rlutAPI?.club && typeof syncClubToDatabase === 'function') {
    syncClubToDatabase(reason, extra);
    return;
  }
  try { localStorage.setItem(SAVE_KEY, JSON.stringify(S)); } catch (e) { /* storage indisponível */ }
};
const owned = id => S.club.some(c => c.id === id);
const optIdx = r => S.settings[r.id] ?? r.def ?? 0;   // índice escolhido, ou o padrão da opção
const setting = id => { for (const g of SETTINGS) { const r = g.rows.find(x => x.id === id); if (r) return r.values[optIdx(r)]; } return null; };

const UI = {
  hub: 0, sec: null, tab: {}, stack: [], mode: {}, cat: {}, filters: {}, focusMem: {}, evSel: {},
  focus: null, overlay: null, ovPrevFocus: null, wheel: null, page: null, L: null, v: null,
  input: 'pad', pad: 'ps', scale: 1, cleanups: [], windowFocused: true,
};

/* ---------------- integração Rocket League (Etapa 1) ---------------- */
const RL_METHODS = [
  { id: 'auto', label: 'Automático (Recomendado)' },
  { id: 'official_launcher', label: 'Launcher oficial (EAC)' },
  { id: 'epic_uri', label: 'Epic Games (URI)' },
  { id: 'direct_exe', label: 'Executável direto' },
];
const RL = {
  api: window.rlutAPI || null,
  status: { status: 'idle', phaseMessage: '', pid: null, modeId: null, modeName: null, method: null, lastError: null, lastSession: null },
  diagnostics: null,
};
function formatDuration(ms) {
  const sec = Math.max(0, Math.round((ms || 0) / 1000));
  const m = Math.floor(sec / 60), s = sec % 60;
  return m > 0 ? `${m}min ${s}s` : `${s}s`;
}
function rlMethodLabel(id) {
  return (RL_METHODS.find(m => m.id === id) || RL_METHODS[0]).label;
}
function isGameBusy() {
  return ['validating', 'launching', 'waiting_process', 'running'].includes(RL.status.status);
}
function updateGameIndicators() {
  document.body.classList.toggle('game-running', RL.status.status === 'running');
  renderStatus();
  if (UI.page && UI.v?.layout === 'feature') {
    const pill = $('.feat-pill span', UI.page);
    const pillEl = $('.feat-pill', UI.page);
    if (pill && pillEl) {
      const m = MODES[(UI.mode[UI.v.key] || `0:${UI.v.data.rows[0].ids[0]}`).split(':')[1]];
      if (RL.status.status === 'running') {
        pill.textContent = `Rocket League em execução (PID ${RL.status.pid})`;
        pillEl.classList.add('is-running');
      } else if (isGameBusy()) {
        pill.textContent = RL.status.phaseMessage || 'Iniciando Rocket League…';
        pillEl.classList.add('is-busy');
        pillEl.classList.remove('is-running');
      } else {
        pill.textContent = m.cta;
        pillEl.classList.remove('is-busy', 'is-running');
      }
    }
  }
  if (UI.page && UI.v?.layout === 'rlconfig') {
    refreshPage();
  }
}
function showLaunchErrorOverlay(err) {
  if (!err) return;
  const code = err.code || 'LAUNCH_FAILED';
  const titleMap = {
    EXECUTABLE_NOT_FOUND: 'Rocket League não encontrado',
    INVALID_INSTALL_PATH: 'Caminho de instalação inválido',
    GAME_ALREADY_RUNNING: 'Rocket League já está aberto',
    ONLINE_GAME_CONFLICT: 'Rocket League aberto em modo Online (EAC)',
    PERMISSION_DENIED: 'Permissão negada',
    MISSING_DEPENDENCY: 'Dependência ausente',
    EPIC_PROTOCOL_FAILED: 'Protocolo Epic Games não respondeu',
    LAUNCH_FAILED: 'Falha ao iniciar o Rocket League',
    LAUNCH_TIMEOUT: 'Tempo limite excedido',
    UNEXPECTED_EXIT: 'Rocket League encerrou inesperadamente',
  };
  const body = `<div class="rl-err-box">
    <div class="rl-err-code">Código: ${esc(code)}</div>
    <p class="rl-err-msg">${esc(err.message || 'Ocorreu um erro ao iniciar o Rocket League.')}</p>
    ${err.detail ? `<div class="rl-err-det"><b>Detalhes técnicos:</b> ${esc(err.detail)}</div>` : ''}
    ${err.suggestion ? `<div class="rl-err-sug"><b>O que fazer:</b> ${esc(err.suggestion)}</div>` : ''}
  </div>`;
  const buttons = [];
  if (code === 'ONLINE_GAME_CONFLICT' && window.rlutAPI?.rlbot) {
    buttons.push({
      label: 'Fechar jogo online e abrir Offline sem EAC',
      run: async () => {
        await window.rlutAPI.rlbot.closeRocketLeague();
        toast('Instância online fechada. Reabrindo em modo offline…');
        const modeId = RL.status.modeId || 'default';
        const m = MODES[modeId] || { name: RL.status.modeName || 'Rocket League' };
        launchRocketLeagueMode(modeId, m, '', { closeExistingOnlineRl: true });
      },
    });
  }
  if (err.canFallbackOfficial && RL.api) {
    buttons.push({
      label: 'Iniciar via Launcher oficial (EAC)',
      run: async () => {
        const res = await RL.api.setGameConfig({ launchMethod: 'official_launcher' });
        RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
        updateGameIndicators();
        const modeId = RL.status.modeId || 'batalhas';
        const m = MODES[modeId] || { name: RL.status.modeName || 'Rocket League' };
        launchRocketLeagueMode(modeId, m);
      },
    });
  }
  if (['EXECUTABLE_NOT_FOUND', 'INVALID_INSTALL_PATH', 'MISSING_DEPENDENCY', 'PERMISSION_DENIED', 'LAUNCH_FAILED', 'EPIC_PROTOCOL_FAILED'].includes(code)) {
    buttons.push({ label: 'Configurar Rocket League', run: () => openSection('opcoes', 'rocketleague') });
  }
  buttons.push({ label: 'Ver logs do launcher', run: () => openLogsOverlay() });
  buttons.push({ label: 'Fechar' });
  confirmBox({ title: titleMap[code] || 'Erro de inicialização', body, buttons, cls: 'rl-err-ov' });
}
async function openLogsOverlay() {
  if (!RL.api) { toast('API nativa indisponível fora do launcher'); return; }
  const data = await RL.api.getLogs(40);
  const rows = (data.entries || []).map(e => {
    const det = e.details && Object.keys(e.details).length ? JSON.stringify(e.details) : '';
    return `<div class="log-row lv-${esc(e.level.toLowerCase())}">
      <div class="log-top"><span class="log-lv">${esc(e.level)}</span><b>${esc(e.operation)}</b><em>${esc(e.timestamp.replace('T', ' ').slice(0, 19))}</em></div>
      <div class="log-msg">${esc(e.message)}</div>
      ${det ? `<div class="log-det">${esc(det)}</div>` : ''}
    </div>`;
  }).join('');
  confirmBox({
    title: 'Logs do RLUT Launcher',
    cls: 'rl-logs-ov',
    body: `<div class="ov-sub">Arquivo atual: ${esc(data.currentLogFile || '')}</div>
      <div class="log-list">${rows || '<div class="empty" style="padding:40px 0">Nenhum log registrado ainda.</div>'}</div>`,
    buttons: [
      { label: 'Abrir pasta de logs', run: async () => { await RL.api.openLogsFolder(); } },
      { label: 'Fechar' },
    ],
  });
}
async function refreshDiagnostics() {
  if (!RL.api) return null;
  try {
    RL.diagnostics = await RL.api.getDiagnostics();
    if (RL.diagnostics?.status) RL.status = RL.diagnostics.status;
    updateGameIndicators();
    return RL.diagnostics;
  } catch {
    return null;
  }
}
/* ---------------- tela preta de carregamento (estilo FC 26) ---------------- */
const FC_LOADING = {
  open: false,
  mode: null, // 'launching' | 'returning'
  hideTimer: null,
  returnTimer: null,
  rafId: null,
  buf1: null,
  buf2: null,
};
function isFcLoadingOpen() {
  return FC_LOADING.open;
}
function ensureFcLoadingBuffers() {
  if (!FC_LOADING.buf1) {
    FC_LOADING.buf1 = document.createElement('canvas');
    FC_LOADING.buf1.width = 540;
    FC_LOADING.buf1.height = 540;
  }
  if (!FC_LOADING.buf2) {
    FC_LOADING.buf2 = document.createElement('canvas');
    FC_LOADING.buf2.width = 270;
    FC_LOADING.buf2.height = 270;
  }
}
function stopFcLoadingLoop() {
  if (FC_LOADING.rafId != null) {
    cancelAnimationFrame(FC_LOADING.rafId);
    FC_LOADING.rafId = null;
  }
}
function startFcLoadingLoop() {
  stopFcLoadingLoop();
  ensureFcLoadingBuffers();
  const vid = $('#fc-loading-vid');
  const out = $('#fc-loading-canvas');
  if (!vid || !out) return;
  const ctx1 = FC_LOADING.buf1.getContext('2d', { alpha: false });
  const ctx2 = FC_LOADING.buf2.getContext('2d', { alpha: true, willReadFrequently: true });
  const ctxOut = out.getContext('2d', { alpha: true });
  if (!ctx1 || !ctx2 || !ctxOut) return;

  const drawFrame = () => {
    FC_LOADING.rafId = null;
    if (!FC_LOADING.open) return;
    if (vid.readyState >= 2 && vid.videoWidth > 0 && vid.videoHeight > 0) {
      const rect = out.getBoundingClientRect();
      const dpr = Math.max(2, window.devicePixelRatio || 1);
      const targetPx = Math.max(128, Math.round(Math.max(rect.width, rect.height, 80) * dpr));
      if (out.width !== targetPx || out.height !== targetPx) {
        out.width = targetPx;
        out.height = targetPx;
      }
      const vw = vid.videoWidth;
      const vh = vid.videoHeight;
      // Recorte amplo 4:3 centralizado com margem preta generosa ao redor para o brilho nunca encostar na borda do quadrado
      const sw = Math.min(vw, Math.round(vh * 1.34));
      const sh = vh;
      const sx = Math.round((vw - sw) / 2);
      const sy = 0;
      const dw = 424;
      const dh = Math.round((dw * sh) / sw);
      const dx = Math.round((540 - dw) / 2);
      const dy = Math.round((540 - dh) / 2);

      // 3-stage progressive halving (1080 -> 540 -> 270 -> Retina out) para antialiasing suave sem serrilhado e sem corte de luz
      ctx1.imageSmoothingEnabled = true;
      ctx1.imageSmoothingQuality = 'high';
      ctx1.fillStyle = '#000';
      ctx1.fillRect(0, 0, 540, 540);
      ctx1.drawImage(vid, sx, sy, sw, sh, dx, dy, dw, dh);

      ctx2.imageSmoothingEnabled = true;
      ctx2.imageSmoothingQuality = 'high';
      ctx2.fillStyle = '#000';
      ctx2.fillRect(0, 0, 270, 270);
      ctx2.drawImage(FC_LOADING.buf1, 0, 0, 540, 540, 0, 0, 270, 270);

      ctxOut.imageSmoothingEnabled = true;
      ctxOut.imageSmoothingQuality = 'high';
      if (FC_LOADING.stadiumBg) {
        // Key luminância -> canal alpha real (remove 100% do quadrado preto sobre o fundo do estádio)
        const img = ctx2.getImageData(0, 0, 270, 270);
        const d = img.data;
        for (let i = 0; i < d.length; i += 4) {
          const lum = d[i] > d[i + 1] ? (d[i] > d[i + 2] ? d[i] : d[i + 2]) : (d[i + 1] > d[i + 2] ? d[i + 1] : d[i + 2]);
          if (lum <= 14) {
            d[i + 3] = 0;
          } else {
            const a = Math.min(255, Math.round(((lum - 14) / 225) * 255));
            d[i] = 255;
            d[i + 1] = 255;
            d[i + 2] = 255;
            d[i + 3] = a;
          }
        }
        ctx2.putImageData(img, 0, 0);
        ctxOut.clearRect(0, 0, out.width, out.height);
        ctxOut.drawImage(FC_LOADING.buf2, 0, 0, 270, 270, 0, 0, out.width, out.height);
      } else {
        ctxOut.fillStyle = '#000';
        ctxOut.fillRect(0, 0, out.width, out.height);
        ctxOut.drawImage(FC_LOADING.buf2, 0, 0, 270, 270, 0, 0, out.width, out.height);
      }
    }
    if (FC_LOADING.open) FC_LOADING.rafId = requestAnimationFrame(drawFrame);
  };
  FC_LOADING.rafId = requestAnimationFrame(drawFrame);
}
function showFcLoading({ mode = 'launching', instant = false, stadiumBg = false, label = '' } = {}) {
  const el = $('#fc-loading');
  if (!el) return;
  if (FC_LOADING.hideTimer) { clearTimeout(FC_LOADING.hideTimer); FC_LOADING.hideTimer = null; }
  if (FC_LOADING.menuTimer) { clearTimeout(FC_LOADING.menuTimer); FC_LOADING.menuTimer = null; }
  if (mode === 'returning' && FC_LOADING.returnTimer) { clearTimeout(FC_LOADING.returnTimer); FC_LOADING.returnTimer = null; }
  FC_LOADING.open = true;
  FC_LOADING.mode = mode;
  FC_LOADING.stadiumBg = Boolean(stadiumBg);
  el.classList.toggle('is-stadium', Boolean(stadiumBg));
  document.body.classList.toggle('menu-loading', Boolean(stadiumBg));
  const lbl = $('#fcl-label');
  if (lbl) {
    lbl.textContent = label || '';
    lbl.hidden = !label;
  }
  el.hidden = false;
  const vid = $('#fc-loading-vid');
  if (vid) {
    try {
      if (vid.paused) vid.currentTime = 0;
      vid.play().catch(() => {});
    } catch { /* ignore */ }
  }
  startFcLoadingLoop();
  if (instant) {
    el.classList.add('is-instant', 'is-open');
    void el.offsetWidth;
    el.classList.remove('is-instant');
  } else {
    el.classList.remove('is-instant');
    requestAnimationFrame(() => {
      if (FC_LOADING.open) el.classList.add('is-open');
    });
  }
  if (typeof pauseGamepadPolling === 'function') pauseGamepadPolling();
}
function hideFcLoading(immediate = false, expectedMode = null) {
  const el = $('#fc-loading');
  if (!el) return;
  if (expectedMode && FC_LOADING.mode && FC_LOADING.mode !== expectedMode) return;
  if (FC_LOADING.hideTimer) { clearTimeout(FC_LOADING.hideTimer); FC_LOADING.hideTimer = null; }
  if (FC_LOADING.menuTimer) { clearTimeout(FC_LOADING.menuTimer); FC_LOADING.menuTimer = null; }
  FC_LOADING.open = false;
  FC_LOADING.mode = null;
  document.body.classList.remove('menu-loading');
  const finish = () => {
    stopFcLoadingLoop();
    el.classList.remove('is-open', 'is-instant', 'is-stadium');
    el.hidden = true;
    const lbl = $('#fcl-label');
    if (lbl) { lbl.textContent = ''; lbl.hidden = true; }
    const vid = $('#fc-loading-vid');
    if (vid) { try { vid.pause(); } catch { /* ignore */ } }
    if (RL.api && typeof RL.api.setLoadingCurtain === 'function') {
      RL.api.setLoadingCurtain(false).catch(() => {});
    }
    if (typeof resumeGamepadPolling === 'function') resumeGamepadPolling();
  };
  if (immediate) {
    el.classList.add('is-instant');
    finish();
  } else {
    el.classList.remove('is-open');
    FC_LOADING.hideTimer = setTimeout(() => {
      FC_LOADING.hideTimer = null;
      if (!FC_LOADING.open) finish();
    }, 340);
  }
}

/* Loading realista de ~2.9s sobre o fundo de estádio do menu (estilo FC 26 ao abrir Loja / Mercado / Jogar) */
const MENU_LOAD_LABELS = {
  'sec:loja': 'Atualizando Loja…',
  'hub:loja': 'Atualizando Loja…',
  'sec:transferencias': 'Carregando Mercado de Transferências…',
  'hub:mercado': 'Carregando Mercado de Transferências…',
  'hub:jogar': 'Carregando Modos de Jogo…',
  'sec:aimatch': 'Preparando Confronto…',
  'sec:momentos': 'Carregando Momentos RLCS…',
  'sec:rivals': 'Carregando Divisão Rivals…',
  'sec:champions': 'Carregando RLCS Champions…',
  'sec:draft': 'Carregando Draft Solo…',
  'sec:pro': 'Carregando RL Pro…',
};
function runWithMenuLoading(label, actionFn, durationMs = 2850) {
  // Se já estiver na cortina preta de retorno/abertura do Rocket League, navega silenciosamente atrás dela
  if (FC_LOADING.open && FC_LOADING.mode !== 'menu') {
    actionFn();
    return;
  }
  const wait = window.__RLUT_MENU_LOAD_MS != null ? Number(window.__RLUT_MENU_LOAD_MS) : durationMs;
  if (wait <= 0) { actionFn(); return; }
  showFcLoading({ mode: 'menu', stadiumBg: true, label: label || 'Carregando…' });
  FC_LOADING.menuTimer = setTimeout(() => {
    FC_LOADING.menuTimer = null;
    try { actionFn(); } catch (e) { console.error(e); }
    hideFcLoading(false, 'menu');
  }, wait);
}
function navigateToJogarParaVoce() {
  if (UI.overlay) closeOverlay();
  if (UI.wheel) closeWheel();
  go('hub:jogar/foryou');
}
function handleSeriesCompleteReturn({ state, durationMs = 10000 } = {}) {
  showFcLoading({ mode: 'returning', instant: true });
  if (FC_LOADING.returnTimer) { clearTimeout(FC_LOADING.returnTimer); FC_LOADING.returnTimer = null; }
  // Navega silenciosamente para Jogar › Para você por trás da tela preta enquanto recarrega os dados do clube
  try { navigateToJogarParaVoce(); } catch { /* ignore */ }
  if (typeof refreshBotCardsState === 'function') refreshBotCardsState().catch(() => {});
  if (typeof refreshSquadsState === 'function') refreshSquadsState().catch(() => {});
  const wait = Math.max(1200, Number(durationMs || 10000));
  FC_LOADING.returnTimer = setTimeout(() => {
    FC_LOADING.returnTimer = null;
    hideFcLoading(false, 'returning');
    if (state) {
      const bo = Number(state.seriesBestOf || 1);
      const txt = bo > 1
        ? `Série MD${bo} concluída (${state.seriesBlueWins ?? 0} × ${state.seriesOrangeWins ?? 0}) · Recompensas creditadas!`
        : `Partida concluída (${state.blueScore ?? 0} × ${state.orangeScore ?? 0}) · Recompensas creditadas!`;
      toast(txt);
    }
  }, wait);
}

async function launchRocketLeagueMode(modeId, m, tabName = '', extra = {}) {
  emit('play', { modeId, mode: m.name, tabName });
  if (!RL.api) {
    toast(`Iniciando ${m.name} (modo navegador sem integração nativa)`);
    return;
  }
  if (RL.status.status === 'running' && !extra.closeExistingOnlineRl) {
    showLaunchErrorOverlay({
      code: 'GAME_ALREADY_RUNNING',
      message: `O Rocket League já está em execução (PID ${RL.status.pid}).`,
      detail: `Sessão ativa: ${RL.status.modeName || 'Rocket League'} (PID ${RL.status.pid}).`,
      suggestion: 'Alterne para a janela do Rocket League ou feche o jogo atual antes de iniciar outra partida.',
    });
    return;
  }
  if (isGameBusy()) {
    toast(RL.status.phaseMessage || 'Inicialização já em andamento…');
    return;
  }
  showFcLoading({ mode: 'launching' });
  try {
    const res = await RL.api.launchGame({ modeId, modeName: m.name, tabName, closeExistingOnlineRl: Boolean(extra.closeExistingOnlineRl) });
    if (res?.state) {
      RL.status = res.state;
      updateGameIndicators();
    }
    if (res?.ok && res?.offlineRlbot) {
      return;
    }
    if (!res?.ok) {
      hideFcLoading(true);
      sfx('error');
      showLaunchErrorOverlay(res?.error || { code: 'LAUNCH_FAILED', message: 'Não foi possível iniciar o Rocket League.' });
    }
  } catch (err) {
    hideFcLoading(true);
    sfx('error');
    showLaunchErrorOverlay({
      code: 'LAUNCH_FAILED',
      message: 'Erro de comunicação ao tentar iniciar o Rocket League.',
      detail: err?.message || String(err),
      suggestion: 'Tente novamente ou verifique os logs do launcher.',
    });
  }
}
function initRocketLeagueBridge() {
  if (!RL.api) return;
  if (typeof RL.api.onSeriesCompleteReturn === 'function') {
    RL.api.onSeriesCompleteReturn(payload => handleSeriesCompleteReturn(payload || {}));
  }
  RL.api.onGameStatus(({ eventType, state }) => {
    RL.status = state;
    updateGameIndicators();
    if (isGameBusy()) pauseGamepadPolling();
    else resumeGamepadPolling();
    if (eventType === 'running') {
      setTimeout(() => hideFcLoading(false, 'launching'), 650);
      toast(`Rocket League em execução (PID ${state.pid})`);
    } else if (eventType === 'ended') {
      hideFcLoading(false, 'launching');
      const dur = formatDuration(state.lastSession?.durationMs);
      toast(`Rocket League encerrado (${dur})`);
    } else if (eventType === 'unexpected_exit' && state.lastError) {
      hideFcLoading(true);
      sfx('error');
      showLaunchErrorOverlay(state.lastError);
    } else if (eventType === 'error' && state.lastError && ['LAUNCH_TIMEOUT', 'EPIC_PROTOCOL_FAILED', 'LAUNCH_FAILED'].includes(state.lastError.code)) {
      hideFcLoading(true);
      sfx('error');
      showLaunchErrorOverlay(state.lastError);
    }
  });
  RL.api.onWindowFocus(focused => {
    UI.windowFocused = Boolean(focused);
    if (UI.windowFocused) resumeGamepadPolling();
    else pauseGamepadPolling();
  });
  refreshDiagnostics();
}

function emit(id, detail = {}) { window.dispatchEvent(new CustomEvent('rlut:action', { detail: { id, ...detail } })); }
function toast(msg) {
  const t = $('#toast');
  t.innerHTML = `<i class="t-ic">i</i><span>${esc(msg)}</span>`;
  restart(t, 'show'); sfx('notify');
  clearTimeout(toast.t); toast.t = setTimeout(() => t.classList.remove('show'), 2600);
}

/* Evoluções: atributos com bônus aplicado */
function eff(p) {
  if (!p) return null;
  const b = S.boost[p.id]; if (!b || p.evo) return p;
  const s = { ...p.s }; for (const k in b.s) s[k] = Math.min(99, s[k] + b.s[k]);
  return { ...p, rating: Math.min(99, p.rating + b.r), s, evo: true };
}
const P = id => eff(PMAP[id]) || POOL[0];

/* ---------------- art ---------------- */
const ICON = {
  coin: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="url(#gcoin)"/><circle cx="16" cy="16" r="10.5" fill="none" stroke="#8a5a0c" stroke-width="1.6"/><path d="M19.5 12.2a5 5 0 1 0 0 7.6" fill="none" stroke="#6b4508" stroke-width="2.6" stroke-linecap="round"/></svg>',
  pts: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#1a1f2b" stroke="#22d07c" stroke-width="2"/><path d="M9 11h14l-7 12Z" fill="#22d07c"/></svg>',
  tok: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#1a1f2b" stroke="#a46bff" stroke-width="2"/><path d="M10 10h12l-6 4v9" fill="none" stroke="#a46bff" stroke-width="3" stroke-linejoin="round"/></svg>',
  sp: '<svg viewBox="0 0 32 32"><circle cx="16" cy="16" r="14" fill="#1a1f2b" stroke="#b05cff" stroke-width="2"/><text x="16" y="20.5" text-anchor="middle" font-size="11" font-weight="900" fill="#d7b5ff" font-family="Archivo,Segoe UI,sans-serif">SP</text></svg>',
  clock: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9" fill="none" stroke="#fff" stroke-width="2"/><path d="M12 7v5l3 2" stroke="#fff" stroke-width="2" fill="none" stroke-linecap="round"/></svg>',
  flag: '<svg viewBox="0 0 24 24"><path d="M5 3v18" stroke="#fff" stroke-width="2"/><path d="M6 4h12l-3 4 3 4H6Z" fill="#fff"/></svg>',
  swap: '<svg viewBox="0 0 40 40"><circle cx="20" cy="20" r="17" fill="none" stroke="#fff" stroke-width="3"/><path d="M12 16h15l-4-4M28 24H13l4 4" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  eye: '<svg viewBox="0 0 24 24"><path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12Z" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="3" fill="currentColor"/></svg>',
  person: '<svg viewBox="0 0 100 100"><circle cx="50" cy="30" r="19" fill="currentColor"/><path d="M13 92c0-22 16-37 37-37s37 15 37 37Z" fill="currentColor"/></svg>',
  star: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="none" stroke="#fff" stroke-width="1.6"/><path d="M12 5.5l1.9 4.2 4.6.4-3.5 3 1.1 4.5L12 15.3 7.9 17.6 9 13.1 5.5 10.1l4.6-.4Z" fill="#fff"/></svg>',
  repeat: '<svg viewBox="0 0 24 24"><path d="M4 12a8 8 0 0 1 14-5.3M20 12a8 8 0 0 1-14 5.3" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round"/><path d="M18.5 2.5v4.5H14M5.5 21.5V17H10" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  check: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#22d07c"/><path d="M7 12.5l3.2 3.2L17 9" fill="none" stroke="#06200f" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  cross: '<svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="11" fill="#ff4d5e"/><path d="M8 8l8 8M16 8l-8 8" stroke="#2a0509" stroke-width="2.6" stroke-linecap="round"/></svg>',
  lock: '<svg viewBox="0 0 24 24"><rect x="5" y="10" width="14" height="11" rx="2" fill="#fff"/><path d="M8 10V7a4 4 0 0 1 8 0v3" fill="none" stroke="#fff" stroke-width="2.2"/></svg>',
  gear: '<svg viewBox="0 0 100 100"><path fill="currentColor" d="M43 6h14l2 12a33 33 0 0 1 9 4l10-7 10 10-7 10a33 33 0 0 1 4 9l12 2v14l-12 2a33 33 0 0 1-4 9l7 10-10 10-10-7a33 33 0 0 1-9 4l-2 12H43l-2-12a33 33 0 0 1-9-4l-10 7-10-10 7-10a33 33 0 0 1-4-9L3 57V43l12-2a33 33 0 0 1 4-9l-7-10 10-10 10 7a33 33 0 0 1 9-4Z"/><circle cx="50" cy="50" r="15" fill="#1d2230"/></svg>',
  bars: '<svg viewBox="0 0 100 110"><path d="M10 102h80" stroke="#fff" stroke-width="6"/><rect x="18" y="56" width="16" height="40" fill="#fff"/><rect x="42" y="30" width="16" height="66" fill="#fff"/><rect x="66" y="44" width="16" height="52" fill="#fff"/><path d="M22 12h56v10H22Z" fill="#fff"/></svg>',
  trophy: '<svg viewBox="0 0 100 110"><path d="M28 10h44v22c0 16-10 28-22 28S28 48 28 32Z" fill="#fff"/><path d="M28 16H12v8c0 12 8 18 18 18M72 16h16v8c0 12-8 18-18 18" fill="none" stroke="#fff" stroke-width="5"/><path d="M44 60h12v18H44Z" fill="#fff"/><path d="M30 80h40v12H30Z" fill="#fff"/></svg>',
};
const SHIELD = 'M32 3 60 12v26c0 17-12 28-28 33C16 66 4 55 4 38V12Z';
const logoSVG = () => `<svg viewBox="0 0 64 74"><path d="${SHIELD}" fill="none" stroke="currentColor" stroke-width="4.5" stroke-linejoin="round"/><text x="32" y="47" text-anchor="middle" font-family="Archivo,Segoe UI Black,Arial Black,sans-serif" font-style="italic" font-size="25" font-weight="900" fill="currentColor" letter-spacing="-1">RL</text></svg>`;
const crestSVG = (h = 195, txt = 'RU') => `<svg viewBox="0 0 64 74"><defs><linearGradient id="cr${h}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h} 85% 58%)"/><stop offset="1" stop-color="hsl(${h} 80% 26%)"/></linearGradient></defs><path d="${SHIELD}" fill="url(#cr${h})" stroke="#fff" stroke-width="3"/><path d="M8 28h48" stroke="rgba(255,255,255,.35)" stroke-width="3"/><text x="32" y="52" text-anchor="middle" font-family="Segoe UI Black,Arial Black,sans-serif" font-size="19" fill="#fff">${txt}</text></svg>`;
function carSVG(h = 200, boost = false) {
  return `<svg class="car" viewBox="${boost ? '-70 0 290 90' : '0 0 220 90'}">
    ${boost ? '<path class="flame" d="M16 49 Q-30 44 -68 54 Q-30 62 16 61Z" fill="url(#flame)"/>' : ''}
    <ellipse cx="112" cy="80" rx="92" ry="6" fill="rgba(0,0,0,.35)"/>
    <path d="M14 62 L22 46 Q26 41 34 40 L70 36 Q84 20 102 17 L140 15 Q156 15 168 30 L196 36 Q206 38 208 48 L210 60 Q210 66 204 66 L20 66 Q14 66 14 62Z" fill="hsl(${h} 78% 50%)"/>
    <path d="M14 62 L20 52 L208 52 L210 60 Q210 66 204 66 L20 66 Q14 66 14 62Z" fill="hsl(${h} 70% 32%)"/>
    <path d="M88 34 Q98 22 110 21 L136 20 Q148 20 156 32 Z" fill="#0b1422"/>
    <path d="M40 46 L200 42" stroke="hsl(${h} 95% 78%)" stroke-width="3" opacity=".8"/>
    <circle cx="58" cy="66" r="15" fill="#0e1218"/><circle cx="58" cy="66" r="7" fill="#9aa4b8"/>
    <circle cx="168" cy="66" r="15" fill="#0e1218"/><circle cx="168" cy="66" r="7" fill="#9aa4b8"/>
  </svg>`;
}
const ballSVG = (h = 205) => `<svg viewBox="0 0 100 100"><circle cx="50" cy="50" r="46" fill="url(#gball)"/><g fill="none" stroke="#3b4557" stroke-width="2" opacity=".55"><path d="M50 4 L50 30 L28 44 L20 72 M50 30 L72 44 L80 72 M28 44 L50 58 L72 44 M50 58 L50 96 M20 72 L50 58 L80 72 M28 44 L6 40 M72 44 L94 40"/></g><circle cx="50" cy="50" r="46" fill="none" stroke="hsl(${h} 90% 60%)" stroke-width="3.5" opacity=".85"/></svg>`;
const arenaMini = h => `<svg viewBox="0 0 200 130" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="am${h}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="hsl(${h} 70% 55%)"/><stop offset="1" stop-color="hsl(${h} 60% 20%)"/></linearGradient></defs><rect width="200" height="130" fill="url(#am${h})"/><path d="M0 50 Q100 20 200 50 V78 H0Z" fill="#101a2a"/><g fill="#fff" opacity=".7"><circle cx="20" cy="30" r="2"/><circle cx="40" cy="26" r="2"/><circle cx="160" cy="26" r="2"/><circle cx="180" cy="30" r="2"/></g><path d="M-20 130 L60 72 H140 L220 130Z" fill="#2f7a3a"/><path d="M20 130 L72 72 M180 130 L128 72 M-20 104 H220" stroke="rgba(255,255,255,.18)" stroke-width="6"/><path d="M84 72 V58 H116 V72" fill="none" stroke="#fff" stroke-width="2"/><path d="M10 120 Q100 92 190 120" stroke="#fff" stroke-width="2" fill="none" opacity=".7"/></svg>`;

// arte do pacote: imagem do usuário (assets/pacote.webp), a mesma para todos os tipos de pacote
const packArt = () => `<div class="pack"><img src="assets/pacote.webp" alt="" draggable="false"></div>`;

// silhueta do atleta (busto) usada em todas as cartas, no lugar da foto
const playerSVG = () => `<svg viewBox="0 0 200 220"><path fill="#0b0b0d" d="M100 8C78 8 62 20 60 44C58 56 60 66 62 74C55 72 54 82 58 90C60 96 64 98 67 97C70 112 78 124 86 130L86 146C70 154 40 160 26 172C12 184 6 204 4 220L196 220C194 204 188 184 174 172C160 160 130 154 114 146L114 130C122 124 130 112 133 97C136 98 140 96 142 90C146 82 145 72 138 74C140 66 142 56 140 44C138 20 122 8 100 8Z"/><g fill="none" stroke="#6b6b70" stroke-width="2.5" stroke-linecap="round" opacity=".8"><path d="M84 150C66 158 40 164 28 176C18 186 12 200 10 214"/><path d="M116 150C134 158 160 164 172 176C182 186 188 200 190 214"/><path d="M64 80C66 96 70 106 76 116"/></g></svg>`;

function resolveRlcsCard(pOrId) {
  if (!pOrId) return null;
  if (typeof pOrId === 'string') {
    if (typeof findCatalogBot === 'function') {
      const cat = findCatalogBot(pOrId);
      if (cat) return cat;
    }
    return PMAP[pOrId] || null;
  }
  if (pOrId.overall !== undefined || String(pOrId.id || '').startsWith('plr-')) return pOrId;
  if (typeof findCatalogBot === 'function' && pOrId.id) {
    const cat = findCatalogBot(pOrId.id);
    if (cat) return cat;
  }
  return pOrId;
}

function rlcsRarityForOverall(ovr) {
  if (ovr >= 90) return { id: 'ultimate', accent: '#ff4fd8', glow: 'rgba(255,79,216,0.85)', name: 'Ultimate', tier: 6 };
  if (ovr >= 86) return { id: 'especial', accent: '#2fe0d2', glow: 'rgba(47,224,210,0.8)', name: 'Especial', tier: 5 };
  if (ovr >= 82) return { id: 'lendaria', accent: '#ffd147', glow: 'rgba(255,209,71,0.75)', name: 'Lendária', tier: 4 };
  if (ovr >= 78) return { id: 'epica', accent: '#b56bff', glow: 'rgba(181,107,255,0.65)', name: 'Épica', tier: 3 };
  if (ovr >= 72) return { id: 'rara', accent: '#4ea8ff', glow: 'rgba(78,168,255,0.55)', name: 'Rara', tier: 2 };
  return { id: 'comum', accent: '#b88456', glow: 'rgba(184,132,86,0.45)', name: 'Comum', tier: 1 };
}

function playerCard(p0, w = 160, opts = {}) {
  const resolved = resolveRlcsCard(p0);
  if (!resolved) return '';
  if ((resolved.overall !== undefined || String(resolved.id || '').startsWith('plr-')) && typeof botCardHTML === 'function') {
    return botCardHTML(resolved, w, { owned: true, ...opts });
  }
  const p = eff(resolved);
  if (!p) return '';
  const reg = REGIONS.find(r => r.name === p.region) || REGIONS[0];
  const lg = LEAGUES.find(l => l.name === p.league) || LEAGUES[0];
  return `<div class="pc q-${p.quality} ${p.rare ? 'rare' : ''} ${p.evo ? 'evo' : ''}" style="--w:${w}px">
    <div class="pc-top"><b class="pc-r">${p.rating}</b><span class="pc-p">${ROLE_ABBR[p.role]}</span><span class="pc-flag" style="--f1:${reg.flag[0]};--f2:${reg.flag[1]}"></span><span class="pc-lg">${lg.short}</span></div>
    <div class="pc-img">${playerSVG()}</div>
    <div class="pc-n">${esc(p.name)}</div>
    <div class="pc-s">${STAT_KEYS.map(k => `<span><b>${p.s[k]}</b>${STAT_LABEL[k]}</span>`).join('')}</div>
  </div>`;
}

function pickTopRlcsCards(preferredIds = [], count = 3) {
  const cat = typeof UT_CARDS !== 'undefined' && Array.isArray(UT_CARDS.catalog) ? UT_CARDS.catalog : [];
  if (cat.length) {
    const picked = [];
    for (const id of preferredIds) {
      const m = cat.find(c => c.id === id);
      if (m && !picked.includes(m)) picked.push(m);
    }
    if (picked.length < count) {
      const sorted = [...cat].sort((a, b) => (b.overall || 0) - (a.overall || 0));
      for (const c of sorted) {
        if (picked.length >= count) break;
        if (!picked.includes(c)) picked.push(c);
      }
    }
    return picked.slice(0, count);
  }
  return POOL.slice(0, count);
}

function fcPromoBackdrop(h, accent = '#1ff2a4') {
  return `<div class="fc-geo" style="--fh:${h};--fa:${accent}"></div>`;
}

function tileArt(kind, h = 200, t = {}) {
  const bg = `background:radial-gradient(125% 95% at 75% 18%, hsl(${h} 68% 36% / .92), hsl(${h} 58% 12%) 62%, #090d16)`;
  switch (kind) {
    case 'moments': return `<div class="ta" style="background:radial-gradient(95% 90% at 72% 24%,#7c3aed,#3b1278 58%,#100722)">${fcPromoBackdrop(270, '#c084fc')}<svg class="ta-star" viewBox="0 0 100 110"><path d="M50 4 94 18v38c0 26-20 42-44 50C26 98 6 82 6 56V18Z" fill="rgba(255,255,255,.05)" stroke="rgba(255,255,255,.45)" stroke-width="3.5"/><path d="M50 30l7 15 16 2-12 11 3 16-14-8-14 8 3-16-12-11 16-2Z" fill="#f3e8ff"/></svg></div>`;
    case 'pack': return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#ffd147')}<div class="ta-beam"></div><div class="ta-pack">${packArt(t.tier)}</div></div>`;
    case 'cards': {
      const sq = typeof getSelectedSquad === 'function' ? getSelectedSquad() : null;
      let ps = sq ? sq.starters.map(s => s.bot).filter(Boolean) : [];
      if (!ps.length && typeof UT_CARDS !== 'undefined' && UT_CARDS.inventory?.length) ps = UT_CARDS.inventory.slice(0, 3);
      if (!ps.length && typeof UT_CARDS !== 'undefined' && UT_CARDS.catalog?.length) ps = UT_CARDS.catalog.slice(0, 3);
      if (!ps.length) ps = S.lineup.map(id => PMAP[id]).filter(Boolean);
      return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#1ff2a4')}<div class="ta-cards">${ps.slice(0, 3).map(p => playerCard(p, 110, { owned: true })).join('')}</div></div>`;
    }
    case 'draft': return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#38bdf8')}<div class="ta-svg"><svg viewBox="0 0 160 100"><g fill="rgba(255,255,255,.05)" stroke="rgba(255,255,255,.6)" stroke-width="2.6"><path d="M20 20h30l6 6v52l-21 10-21-10V26Z"/><path d="M65 10h30l6 6v52l-21 10-21-10V16Z" stroke="#58ffc4"/><path d="M110 20h30l6 6v52l-21 10-21-10V26Z"/></g><text x="80" y="54" text-anchor="middle" font-size="24" font-weight="900" fill="#58ffc4" font-family="Archivo,sans-serif">?</text></svg></div></div>`;
    case 'trophy': return `<div class="ta" style="background:radial-gradient(120% 95% at 75% 15%, hsl(${h} 78% 36% / .92), #1b120b 62%, #0a0d14)">${fcPromoBackdrop(h, '#ffb74d')}<div class="ta-live-pill"><i></i>RLCS LIVE</div><div class="ta-champs"><svg viewBox="0 0 140 140"><defs><linearGradient id="fcch${h}" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#fff4cc"/><stop offset="45%" stop-color="#f5b841"/><stop offset="100%" stop-color="#9e5b10"/></linearGradient></defs><polygon points="70,8 124,34 114,98 70,130 26,98 16,34" fill="rgba(255,255,255,.05)" stroke="url(#fcch${h})" stroke-width="3"/><polygon points="70,22 108,42 101,88 70,112 39,88 32,42" fill="rgba(245,184,65,.14)" stroke="rgba(255,240,190,.45)" stroke-width="1.6"/><path d="M52 44h36v18c0 12-8 21-18 21s-18-9-18-21Z" fill="url(#fcch${h})"/><path d="M52 50H40v6c0 9 6 14 12 14M88 50h12v6c0 9-6 14-12 14" fill="none" stroke="url(#fcch${h})" stroke-width="3.6" stroke-linecap="round"/><rect x="65" y="83" width="10" height="12" fill="url(#fcch${h})"/><rect x="54" y="95" width="32" height="7" rx="2" fill="url(#fcch${h})"/></svg></div></div>`;
    case 'garage': return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#1ff2a4')}<div class="ta-arena3d">${typeof renderRocketArenaPitchSVG === 'function' ? renderRocketArenaPitchSVG({ compact: true, idPrefix: `rlp-tg-${h}`, className: '' }) : ''}</div></div>`;
    case 'arena': return `<div class="ta" style="background:radial-gradient(120% 90% at 50% 18%, rgba(22,120,96,.72), #0a141c 68%, #070b12)">${fcPromoBackdrop(168, '#1ff2a4')}<div class="ta-arena3d">${typeof renderRocketArenaPitchSVG === 'function' ? renderRocketArenaPitchSVG({ compact: true, idPrefix: `rlp-ta-${h}`, className: '' }) : arenaMini(h)}</div></div>`;
    case 'stat': return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#1ff2a4')}<div class="ta-big">${esc(t.big || '')}</div></div>`;
    case 'points': return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#1ff2a4')}<div class="ta-gem">${ICON.pts}</div><div class="ta-big ta-points">${esc(t.big || '')}</div></div>`;
    case 'chart': return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#1ff2a4')}<div class="ta-svg"><svg viewBox="0 0 160 100">${[38, 55, 46, 70, 62, 86].map((v, i) => `<rect x="${12 + i * 24}" y="${96 - v}" width="16" height="${v}" rx="3" fill="${i === 5 ? '#1ff2a4' : `hsl(${h} 85% ${48 + i * 5}%)`}"/>`).join('')}</svg></div></div>`;
    case 'friends': {
      const duo = pickTopRlcsCards(['plr-karmine-corp-atow', 'plr-team-vitality-zen'], 2);
      return `<div class="ta" style="${bg}">${fcPromoBackdrop(h, '#1ff2a4')}<div class="ta-versus">${duo[0] ? playerCard(duo[0], 108, { owned: true }) : ''}<span>VS</span>${duo[1] ? playerCard(duo[1], 108, { owned: true }) : ''}</div></div>`;
    }
    case 'evo': {
      const star = pickTopRlcsCards(['plr-team-falcons-dralii', 'plr-furia-yanxnz'], 1)[0];
      return `<div class="ta" style="background:radial-gradient(110% 95% at 50% 25%, rgba(16,158,110,.78), #071e19 64%, #060c12)">${fcPromoBackdrop(158, '#1ff2a4')}<div class="ta-evo-show">${star ? playerCard(star, 118, { owned: true }) : ''}<i class="ta-evo-up">▲ +OVR</i></div></div>`;
    }
    default: {
      // Hero Promo estilo EA SPORTS FC 26 Ultimate Team (cartas reais RLCS em destaque + feixes de estádio)
      const promoStars = pickTopRlcsCards(['plr-team-vitality-zen', 'plr-team-falcons-dralii', 'plr-gentle-mates-vatira'], 3);
      return `<div class="ta ta-fc-hero" style="background:radial-gradient(110% 85% at 62% 24%, hsl(${h} 78% 36% / .92), hsl(${(h + 26) % 360} 62% 14%) 62%, #080b14)">
        ${fcPromoBackdrop(h, '#58ffc4')}
        <div class="ta-wm">RLUT 26</div>
        <div class="ta-hero-fan">
          ${promoStars[1] ? `<div class="hf-l">${playerCard(promoStars[1], 178, { owned: true })}</div>` : ''}
          ${promoStars[0] ? `<div class="hf-c">${playerCard(promoStars[0], 208, { owned: true })}</div>` : ''}
          ${promoStars[2] ? `<div class="hf-r">${playerCard(promoStars[2], 178, { owned: true })}</div>` : ''}
        </div>
      </div>`;
    }
  }
}

/* Insígnias dos cartões de DME */
function sbcBadge(s) {
  const laurel = (c1, c2) => `<svg viewBox="0 0 120 120"><defs><linearGradient id="lg${c1.slice(1)}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
    <g fill="url(#lg${c1.slice(1)})">${Array.from({ length: 7 }, (_, i) => { const a = (200 + i * 22) * Math.PI / 180, x = 60 + Math.cos(a) * 48, y = 64 + Math.sin(a) * 48; return `<ellipse cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" rx="5" ry="10" transform="rotate(${200 + i * 22 + 90} ${x.toFixed(1)} ${y.toFixed(1)})"/><ellipse cx="${(120 - x).toFixed(1)}" cy="${y.toFixed(1)}" rx="5" ry="10" transform="rotate(${-(200 + i * 22 + 90)} ${(120 - x).toFixed(1)} ${y.toFixed(1)})"/>`; }).join('')}</g>
    <path d="M60 18 92 30v28c0 22-14 36-32 44C42 94 28 80 28 58V30Z" fill="url(#lg${c1.slice(1)})" stroke="rgba(255,255,255,.5)" stroke-width="2"/>
    <circle cx="60" cy="46" r="7" fill="rgba(0,0,0,.35)"/><path d="M50 82c0-12 4-20 10-20s10 8 10 20" fill="rgba(0,0,0,.35)"/><path d="M76 70l6-8 6 8M82 62v14" stroke="rgba(0,0,0,.4)" stroke-width="3" fill="none"/></svg>`;
  switch (s.badge) {
    case 'bronze': return laurel('#f0b98a', '#9b5f34');
    case 'silver': return laurel('#f2f5f8', '#8d97a3');
    case 'pack': return `<div class="sb-pack">${packArt('promo')}</div>`;
    case 'player': return `<div class="sb-player">${playerCard(s.player, 150, { owned: true })}</div>`;
    case 'mystery': return `<svg viewBox="0 0 120 120"><defs><linearGradient id="mys" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#3d7bff"/><stop offset=".5" stop-color="#7a3cff"/><stop offset="1" stop-color="#2ee8d6"/></linearGradient></defs><path d="M60 10 100 24v34c0 28-18 44-40 52C38 102 20 86 20 58V24Z" fill="url(#mys)"/><path d="M60 20 90 31v27c0 22-13 34-30 41C43 92 30 80 30 58V31Z" fill="#1c1450"/><text x="60" y="76" text-anchor="middle" font-size="44" font-weight="900" fill="#ffd64a" font-family="Archivo,sans-serif">?</text><path d="M60 0l3 7 7 .5-5.5 4.5 2 7L60 15l-6.5 4 2-7L50 7.5l7-.5Z" fill="#ffd64a"/></svg>`;
    case 'coins': return `<div class="sb-ic">${ICON.coin}</div>`;
    default: return `<div class="sb-ic">${crestSVG({ league: 210, region: 140, team: 30 }[s.badge] || 200, { league: 'LG', region: 'RG', team: 'TM' }[s.badge] || '')}</div>`;
  }
}

/* Arte dos cartões de prévia (abas de Início / Clube) */
// cartão lateral da prévia: escudo RL (padrão) ou "Destaques de Conteúdo" (escudo + órbita + cartão de conteúdo)
function sideArt(kind) {
  if (kind !== 'highlights') return `<div class="pv-logo">${logoSVG()}</div>`;
  return `<div class="hl stg">
    <div class="hl-card"><i></i><span>Drop da Temporada de Verão</span></div>
    <svg class="hl-orbit" viewBox="0 0 300 140"><defs><linearGradient id="hlo" x1="0" x2="1"><stop offset="0" stop-color="#2f8bff" stop-opacity="0"/><stop offset=".55" stop-color="#4fb4ff"/><stop offset="1" stop-color="#bfe6ff"/></linearGradient></defs>
      <path d="M30 92 Q150 150 272 70 Q290 52 250 44" fill="none" stroke="url(#hlo)" stroke-width="5" stroke-linecap="round"/></svg>
    <div class="pv-logo">${logoSVG()}</div></div>`;
}

function pvArt(kind) {
  switch (kind) {
    case 'pitch': {
      const sq = typeof getSelectedSquad === 'function' ? getSelectedSquad() : null;
      const botStarters = sq ? sq.starters.map(s => s.bot).filter(Boolean) : [];
      const pos = [[44, 4], [16, 40], [44, 58]];
      if (botStarters.length && typeof botCardHTML === 'function') {
        const rating = sq.overall || 50;
        const starsHtml = typeof renderStarsSVG === 'function' ? renderStarsSVG(clampStars(rating / 20)) : '<div class="pva-stars">★★★★★</div>';
        return `<div class="pva-meta">${starsHtml}<div>Classif.: ${rating}</div><div class="pva-bar"><i style="width:100%"></i></div><div>Formação: ${esc(sq.formation)}</div></div>
          <div class="pva-pitch">${typeof renderRocketArenaPitchSVG === 'function' ? renderRocketArenaPitchSVG({ compact: true, idPrefix: 'rlp-pv1', className: '' }) : ''}
            ${botStarters.slice(0, 3).map((b, i) => `<div class="pva-c" style="left:${pos[i][0]}%;top:${pos[i][1]}%">${botCardHTML(b, 88, { owned: true })}</div>`).join('')}</div>`;
      }
      const { ps, total } = chemistry(), rating = squadRating();
      return `<div class="pva-meta"><div class="pva-stars">★★★★★</div><div>Classif.: ${rating}</div><div class="pva-bar"><i style="width:${(total / 9 * 100).toFixed(0)}%"></i></div><div>Entrosamento: ${total * 11}</div></div>
        <div class="pva-pitch">${typeof renderRocketArenaPitchSVG === 'function' ? renderRocketArenaPitchSVG({ compact: true, idPrefix: 'rlp-pv2', className: '' }) : ''}
          ${ps.map((p, i) => `<div class="pva-c" style="left:${pos[i][0]}%;top:${pos[i][1]}%">${playerCard(p, 88)}</div>`).join('')}</div>`;
    }
    case 'evo': {
      const evoStars = pickTopRlcsCards(['plr-team-falcons-dralii', 'plr-furia-yanxnz'], 2);
      return `<div class="pva-glow" style="--h:158"></div>${fcPromoBackdrop(158, '#1ff2a4')}<div class="pva-evo-fc"><div class="pe-ring"></div>${evoStars[0] ? `<div class="pe-c1">${playerCard(evoStars[0], 168, { owned: true })}</div>` : ''}<span class="pe-tag">EVOLUÇÃO ATIVA · +OVR ▲</span></div>`;
    }
    case 'stadium': {
      const realTop = (typeof UT_CARDS !== 'undefined' && UT_CARDS.inventory?.length ? [...UT_CARDS.inventory] : (typeof UT_CARDS !== 'undefined' ? [...(UT_CARDS.catalog || [])] : []))
        .sort((a, b) => (b.overall || 0) - (a.overall || 0));
      const top = realTop.length ? realTop : S.club.map(c => PMAP[c.id]).filter(Boolean).sort((a, b) => b.rating - a.rating);
      const c0 = top[0] || POOL[0], c1 = top[1] || c0, c2 = top[2] || c1;
      return `<div class="pva-glow" style="--h:170"></div><div class="pva-fan"><div class="f1">${playerCard(c2, 122, { owned: true })}</div><div class="f2"><div class="pk-mini">${packArt('gold')}</div></div><div class="f3">${playerCard(c0, 140, { owned: true })}</div><div class="f4">${playerCard(c1, 122, { owned: true })}</div></div>`;
    }
    case 'stats': return `<div class="pva-num"><b>612</b><span>Gols marcados</span></div><div class="pva-icon">${ICON.bars}</div>`;
    case 'leader': {
      const rows = [['1', 'Kairo_RL', '2.214'], ['2', S.clubName, '1.980'], ['3', 'TurboKing', '1.902'], ['4', 'NyxDrift', '1.877']];
      return `<div class="pva-lb">${rows.map(r => `<div class="${r[1] === S.clubName ? 'me' : ''}"><i>${r[0]}</i><span>${esc(r[1])}</span><b>${r[2]}</b></div>`).join('')}</div><div class="pva-icon sm">${ICON.trophy}</div>`;
    }
    case 'news': {
      const stars = pickTopRlcsCards(['plr-team-vitality-zen', 'plr-team-falcons-dralii', 'plr-gentle-mates-vatira'], 3);
      return `<div class="pva-news-fc">${fcPromoBackdrop(265, '#1ff2a4')}<div class="pn-wm">RLCS</div><div class="pn-fan">
        ${stars[1] ? `<div class="pn-l">${playerCard(stars[1], 146, { owned: true })}</div>` : ''}
        ${stars[0] ? `<div class="pn-c">${playerCard(stars[0], 174, { owned: true })}</div>` : ''}
        ${stars[2] ? `<div class="pn-r">${playerCard(stars[2], 146, { owned: true })}</div>` : ''}
      </div></div>`;
    }
    case 'objectives': return `<div class="pva-glow" style="--h:45"></div><div class="pva-obj"><div class="pk-mini">${packArt('gold')}</div><div class="pva-objt"><span>Domínio das Batalhas</span><div class="pva-bar"><i style="width:56%"></i></div><b>28 / 50</b></div></div>`;
    case 'play': return `<div class="pva-glow" style="--h:42"></div><div class="pva-icon gold">${ICON.trophy}</div>`;
    case 'sbc': {
      const sbcStar = resolveRlcsCard('plr-furia-yanxnz');
      return `<div class="pva-glow" style="--h:180"></div><div class="pva-badges"><div>${sbcBadge({ badge: 'bronze' })}</div><div class="mid">${sbcStar ? playerCard(sbcStar, 130, { owned: true }) : sbcBadge({ badge: 'mystery' })}</div><div>${sbcBadge({ badge: 'silver' })}</div></div>`;
    }
    case 'transfer': {
      const cat = typeof UT_CARDS !== 'undefined' ? (UT_CARDS.catalog || []) : [];
      const ps = cat.length
        ? ['plr-gentle-mates-vatira', 'plr-shopify-rebellion-firstkiller', 'plr-furia-yanxnz'].map(id => cat.find(c => c.id === id)).filter(Boolean)
        : POOL.filter(p => p.quality === 'gold').slice(0, 3);
      return `<div class="pva-glow" style="--h:200"></div><div class="pva-tr">${ps.map(p => `<div>${playerCard(p, 116, { owned: true })}<span>${ICON.coin}${fmt(p.marketPrice || p.price || 5000)}</span></div>`).join('')}</div>`;
    }
    case 'store': return `<div class="pva-glow" style="--h:200"></div><div class="pva-packs"><div>${packArt('bronze')}</div><div>${packArt('silver')}</div><div class="mid">${packArt('gold')}</div></div>`;
    case 'options': return `<div class="pva-icon gear">${ICON.gear}</div>`;
    case 'club': {
      const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a', level: 1 };
      const ovr = (typeof UT_CARDS !== 'undefined' && UT_CARDS.squadOverall) ? UT_CARDS.squadOverall : squadRating();
      const cardCount = (typeof UT_CARDS !== 'undefined' && UT_CARDS.ready) ? UT_CARDS.inventory.length : S.club.length;
      return `<div class="pva-glow" style="--h:185"></div><div class="pva-club-pv"><div class="pva-club-cr">${clubCrestSVG(club)}</div><div class="pva-club-st"><b>GER ${ovr}</b><span>Nível ${club.level || 1} · ${cardCount} cartas</span></div></div>`;
    }
    case 'profile': {
      const club = UT.profile?.club || { name: S.clubName, shortTag: 'RLU', crestStyle: 'shield', primaryColor: '#2fe0d2', secondaryColor: '#1a3a8a', level: 1 };
      const st = UT.profile?.stats || { wins: 0, draws: 0, losses: 0, launchSessions: 0 };
      return `<div class="pva-glow" style="--h:205"></div><div class="pva-club-pv"><div class="pva-club-cr">${clubCrestSVG(club)}</div><div class="pva-club-st"><b>${esc(UT.profile?.user?.displayName || 'Perfil')}</b><span>V-E-D: ${st.wins}-${st.draws}-${st.losses} · ${st.launchSessions || 0} sessões</span></div></div>`;
    }
    case 'items': return `<div class="pva-glow" style="--h:220"></div><div class="pva-packs"><div>${packArt('promo')}</div><div class="mid">${packArt('ultimate')}</div><div>${packArt('special')}</div></div>`;
    default: return '';
  }
}

function renderBackground() {
  $('#bg').innerHTML = `<canvas class="bg-stadium" width="1920" height="1080"></canvas><img class="bg-img" alt="">
    ${['inicio', 'jogar', 'clube', 'evo', 'obj'].map(t => `<div class="tint t-${t}"></div>`).join('')}
    <div class="sweep"></div><div class="vignette"></div>`;
  drawArena($('#bg .bg-stadium'));
  // Screenshot real de um mapa: salve em assets/background.jpg e ela substitui a arena desenhada.
  const img = $('#bg .bg-img');
  img.onload = () => document.body.classList.add('has-bg-img');
  img.src = 'assets/background.jpg';
}

/* ---------------- glyphs (PlayStation / Xbox / teclado) ---------------- */
const KB = { A: 'Enter', B: 'Esc', X: 'X', Y: 'Y', LB: 'Q', RB: 'E', LT: 'Z', RT: 'C', RS: 'R', MENU: 'M', VIEW: 'V' };
const GL = '#d4d7dd', GD = '#16191f', FONT = 'font-family="Archivo,Segoe UI,sans-serif" font-weight="800"';
const gC = inner => `<svg viewBox="0 0 28 28"><circle cx="14" cy="14" r="13" fill="${GL}"/>${inner}</svg>`;
const gLetter = l => gC(`<text x="14" y="19" text-anchor="middle" font-size="14" fill="${GD}" ${FONT}>${l}</text>`);
const gBumper = l => `<svg viewBox="0 0 34 22"><rect x="1" y="2" width="32" height="18" rx="6" fill="#7d828c"/><text x="17" y="15.5" text-anchor="middle" font-size="10.5" fill="${GD}" ${FONT}>${l}</text></svg>`;
const gTrigger = l => `<svg viewBox="0 0 30 28"><path d="M3 26V12C3 6 8 2 15 2s12 4 12 10v14Z" fill="#7d828c"/><text x="15" y="21" text-anchor="middle" font-size="10.5" fill="${GD}" ${FONT}>${l}</text></svg>`;
const PAD = {
  ps: {
    A: gC(`<path d="M9.2 9.2l9.6 9.6M18.8 9.2l-9.6 9.6" stroke="${GD}" stroke-width="2.6" stroke-linecap="round"/>`),
    B: gC(`<circle cx="14" cy="14" r="5.6" fill="none" stroke="${GD}" stroke-width="2.5"/>`),
    X: gC(`<rect x="9" y="9" width="10" height="10" rx="1" fill="none" stroke="${GD}" stroke-width="2.4"/>`),
    Y: gC(`<path d="M14 8.4 20.2 18.8H7.8Z" fill="none" stroke="${GD}" stroke-width="2.3" stroke-linejoin="round"/>`),
    LB: gBumper('L1'), RB: gBumper('R1'), LT: gTrigger('L2'), RT: gTrigger('R2'),
    RS: gC(`<text x="14" y="18" text-anchor="middle" font-size="10.5" fill="${GD}" ${FONT}>R3</text>`),
    MENU: `<svg viewBox="0 0 22 28"><rect x="2" y="2" width="18" height="24" rx="7" fill="${GL}"/><path d="M7 10h8M7 14h8M7 18h8" stroke="${GD}" stroke-width="2" stroke-linecap="round"/></svg>`,
    VIEW: `<svg viewBox="0 0 36 26"><rect x="1" y="3" width="34" height="20" rx="6" fill="${GL}"/><path d="M18 6v14" stroke="${GD}" stroke-width="1.6" opacity=".55"/></svg>`,
  },
  xb: {
    A: gLetter('A'), B: gLetter('B'), X: gLetter('X'), Y: gLetter('Y'),
    LB: gBumper('LB'), RB: gBumper('RB'), LT: gTrigger('LT'), RT: gTrigger('RT'),
    RS: gC(`<circle cx="14" cy="14" r="8" fill="none" stroke="${GD}" stroke-width="2"/><text x="14" y="18" text-anchor="middle" font-size="10" fill="${GD}" ${FONT}>R</text>`),
    MENU: gC(`<path d="M8.5 10h11M8.5 14h11M8.5 18h11" stroke="${GD}" stroke-width="2.2" stroke-linecap="round"/>`),
    VIEW: gC(`<rect x="7.5" y="8" width="9" height="8" rx="1.5" fill="none" stroke="${GD}" stroke-width="2"/><rect x="11.5" y="12" width="9" height="8" rx="1.5" fill="${GL}" stroke="${GD}" stroke-width="2"/>`),
  },
};
function glyphSet() {
  const pref = S.settings.glyph || 0;
  if (pref) return ['', 'ps', 'xb', 'kb'][pref];
  return UI.input === 'kb' ? 'kb' : UI.pad;
}
const glyphInner = b => { const g = glyphSet(); return g === 'kb' ? `<i class="kc">${KB[b]}</i>` : `<i class="pad pad-${b}">${PAD[g][b]}</i>`; };
const glyph = b => `<span class="g" data-b="${b}">${glyphInner(b)}</span>`;
function refreshGlyphs() { $$('.g').forEach(g => { g.innerHTML = glyphInner(g.dataset.b); }); }
function setInput(mode) {
  if (UI.input === mode) return;
  UI.input = mode; document.body.dataset.input = mode; refreshGlyphs();
}

/* ---------------- chrome (cabeçalho / rodapé) ---------------- */
function level() {
  if (UI.sec) { const d = SECTIONS[UI.sec]; return { key: 'sec:' + UI.sec, def: d, name: d.name, parent: d.parent, bg: d.bg }; }
  const h = HUBS[UI.hub]; return { key: 'hub:' + h.id, def: h, name: h.name, bg: h.id };
}
function currentTab() {
  const L = level(), id = UI.tab[L.key] || L.def.start;
  return L.def.tabs.find(t => t.id === id) || L.def.tabs[0];
}
function renderChrome(anim = false) {
  const L = level(), tab = currentTab(), tabs = L.def.tabs;
  const hh = $('#hubhead');
  const g = `<span class="hh-g">${glyph('LT')}</span>`;
  hh.innerHTML = L.parent
    ? `<span class="hh-par" data-back>${g}${esc(L.parent)}</span><span class="hh-cur">${esc(L.name)}</span>`
    : `<span class="hh-cur" data-wheel>${g}${esc(L.name)}</span>`;
  $('#subtabs').innerHTML = `<span class="st-g ${tabs.length < 2 ? 'off' : ''}">${glyph('LB')}${glyph('RB')}</span>
    <div class="st-view"><div class="st-track">${tabs.map(t => `<span class="st ${t.id === tab.id ? 'on' : ''}" data-tab="${t.id}">${esc(t.name)}${t.dot ? '<i class="dot"></i>' : ''}</span>`).join('')}</div></div>`;
  if (anim) { restart($('#navrow'), 'swap'); }
  document.body.dataset.bg = L.bg || '';
  requestAnimationFrame(() => scrollTabs(true));
  renderWallet();
}
/* Mantém a aba ativa visível; esmaece o que sai da área */
function scrollTabs(instant) {
  const view = $('.st-view'), tr = $('.st-track'), on = $('.st.on'); if (!view || !on) return;
  const vw = view.clientWidth, cur = +(tr.dataset.x || 0), l = on.offsetLeft, r = l + on.offsetWidth;
  let x = cur;
  if (r + x > vw - 70) x = vw - 70 - r;
  if (l + x < 0) x = -l;
  x = Math.min(0, x);
  tr.dataset.x = x;
  if (instant) tr.style.transition = 'none';
  tr.style.transform = `translateX(${x}px)`;
  if (instant) { void tr.offsetWidth; tr.style.transition = ''; }
  view.classList.toggle('fade-l', x < 0);
  view.classList.toggle('fade-r', tr.scrollWidth + x > vw);
}
function renderWallet() {
  const club = UT.profile?.club;
  const badge = club ? clubCrestSVG(club) : crestSVG(CUSTOM.banner.options[S.custom.banner]?.h || 195);
  const lv = club?.level || 1;
  $('#wallet').innerHTML = `<span class="w-club" data-open-profile title="Abrir Perfil do Clube"><span class="w-badge">${badge}</span><span class="w-cl-meta"><b>${esc(club?.shortTag || 'RLU')}</b><small>Nv. ${lv}</small></span></span><span class="w-sep"></span>
    <span class="w-item">${ICON.coin}<b id="w-coins" data-v="${S.coins}">${fmt(S.coins)}</b></span>
    <span class="w-item">${ICON.tok}<b>0</b></span>
    <span class="w-item">${ICON.pts}<b id="w-points" data-v="${S.points}">${fmt(S.points)}</b></span>
    <span class="w-item">${ICON.sp}<b>${fmt(club?.xp ?? S.season.xp)}/1.000</b></span>`;
}
function tweenWallet() {
  [['#w-coins', S.coins], ['#w-points', S.points]].forEach(([sel, to]) => {
    const el = $(sel); if (!el) return;
    const from = +el.dataset.v; el.dataset.v = to;
    if (from === to) return;
    const t0 = performance.now();
    const step = t => { const k = Math.min(1, (t - t0) / 700), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
    restart(el, 'bump');
  });
}
function setHints(list) {
  $('#hints').innerHTML = list.map(([b, l]) => `<span class="hint" data-btn="${b}">${glyph(b)}<span>${l}</span></span>`).join('');
}
function renderStatus() {
  let rlCls = 'ok', rlTxt = 'RL Offline · Sem EAC';
  const aiSt = typeof RLBOT_UI !== 'undefined' ? RLBOT_UI.matchState?.status : null;
  if (!RL.api) { rlCls = 'muted'; rlTxt = 'RL Offline'; }
  else if (aiSt === 'active') { rlCls = 'run'; rlTxt = 'RLBot Ativo · Sem EAC'; }
  else if (typeof isAiMatchBusy === 'function' && isAiMatchBusy()) { rlCls = 'busy'; rlTxt = 'RLBot Iniciando…'; }
  else if (RL.status.status === 'running') { rlCls = 'run'; rlTxt = `RL Rodando · PID ${RL.status.pid}`; }
  else if (isGameBusy()) { rlCls = 'busy'; rlTxt = 'RL Iniciando…'; }
  else if (RL.diagnostics && !RL.diagnostics.validation?.ok) { rlCls = 'err'; rlTxt = 'RL Configurar'; }
  else if (RL.diagnostics?.config?.offlineNoEacMode === false) { rlTxt = 'RL Online (Epic)'; }
  const connCounts = typeof RL_CONNECT !== 'undefined' ? RL_CONNECT.getCounts() : { online: 3, total: 12, party: 1 };
  const onlinePill = typeof renderOnlineStatusPillHtml === 'function' ? renderOnlineStatusPillHtml() : '';
  $('#status').innerHTML = `${onlinePill}<span class="s-rl ${rlCls}" data-rl-cfg title="Configurações e diagnóstico do Rocket League"><i></i><span>${esc(rlTxt)}</span></span>
    <span class="s-hub" data-btn="VIEW" title="Abrir RL Connect (Lista de Amigos)">${glyph('VIEW')}<span>RL HUB</span></span>
    <span class="s-friends" data-btn="VIEW" title="Amigos Online e Grupo">
      <svg viewBox="0 0 24 24"><path d="M3 9h4l5-4v14l-5-4H3Z" fill="#dfe3ea"/><path d="M16 8a5 5 0 0 1 0 8" stroke="#dfe3ea" stroke-width="2" fill="none" stroke-linecap="round"/></svg><span class="on">${connCounts.party}</span>
      <svg viewBox="0 0 24 24"><circle cx="9" cy="8" r="3.6" fill="#dfe3ea"/><path d="M2 20c0-4 3-6.5 7-6.5s7 2.5 7 6.5Z" fill="#dfe3ea"/><circle cx="17" cy="9" r="2.8" fill="#9aa3b2"/><path d="M15.5 13.6c3.6-.4 6.5 1.8 6.5 5.4h-4.5" fill="#9aa3b2"/></svg><b>${connCounts.online}</b>
    </span>`;
}

/* ---------------- views & navegação ---------------- */
function view() {
  if (UI.stack.length) return UI.stack[UI.stack.length - 1];
  const t = currentTab();
  return { layout: t.layout, data: t.data, key: `${level().key}/${t.id}` };
}
function stagger(root) { $$('.stg', root).forEach((e, i) => e.style.setProperty('--i', Math.min(i, 16))); }
const firstNav = scope => $$('.nav', scope).find(e => !e.classList.contains('disabled'));
const navScope = () => (UI.overlay ? $('#overlay') : UI.page);

/* mode: 0 = instantâneo, ±1 = troca de aba (desliza estilo FC 26), 'rise' = troca de hub/seção (mergulho de estádio) */
function renderView(mode = 0) {
  UI.cleanups.splice(0).forEach(f => f());
  const v = view(), L = LAYOUTS[v.layout];
  const same = UI.L === L && L.inPlace && mode !== 'rise';
  document.body.classList.toggle('in-squad', v.layout === 'botsquad');
  if (mode === 'rise') {
    const bgEl = $('#bg');
    if (bgEl) restart(bgEl, 'bg-dive');
  }
  $$('#content .page').forEach(p => {
    if (same || p.classList.contains('leaving')) { p.remove(); return; }
    p.classList.add('leaving');
    p.style.setProperty('--dx', typeof mode === 'number' ? `${-mode * 64}px` : '0px');
    setTimeout(() => p.remove(), 220);
  });
  const page = document.createElement('div');
  const dirCls = (same && typeof mode === 'number' && mode !== 0) ? (mode > 0 ? 'pv-slide-r' : 'pv-slide-l') : '';
  page.className = `page lay-${v.layout} ${same ? 'same' : mode === 'rise' ? 'rise' : ''} ${dirCls}`;
  page.style.setProperty('--dx', typeof mode === 'number' ? `${mode * 64}px` : '0px');
  page.innerHTML = L.render(v.data, v);
  $('#content').append(page);
  Object.assign(UI, { page, L, v });
  stagger(page);
  L.mount?.(page, v.data, v);
  if (!UI.wheel) setHints(L.hints(v.data, v));
  const mem = UI.focusMem[v.key];
  UI.focus = null;
  setFocus((mem && page.querySelector(`.nav[data-id="${CSS.escape(mem)}"]`)) || page.querySelector('.nav[data-default]') || firstNav(page), true);
}
/* Re-renderiza a página atual no lugar (sem transição), mantendo o foco. */
function refreshPage() {
  const page = UI.page; if (!page) return;
  UI.cleanups.splice(0).forEach(f => f());
  page.classList.add('quiet');
  page.innerHTML = UI.L.render(UI.v.data, UI.v);
  UI.L.mount?.(page, UI.v.data, UI.v);
  if (!UI.overlay) refocus(true);
}
function refocus(instant = false) {
  if (UI.focus?.isConnected) return;
  const id = UI.focus?.dataset.id, scope = navScope();
  UI.focus = null;
  setFocus((id && scope.querySelector(`.nav[data-id="${CSS.escape(id)}"]`)) || scope.querySelector('.nav[data-default]') || firstNav(scope), instant);
}
function setFocus(el, instant = false) {
  if (!el || el === UI.focus) return;
  UI.focus?.classList.remove('focused');
  UI.focus = el;
  el.classList.add('focused');
  if (!UI.overlay && UI.v && el.dataset.id) UI.focusMem[UI.v.key] = el.dataset.id;
  centerCarousel(el, instant);
  ensureVisible(el);
  if (UI.overlay) UI.overlay.onFocus?.(el);
  else UI.L?.onFocus?.(el, UI.v.data, UI.v);
}
function centerCarousel(el, instant) {
  const track = el.closest('[data-carousel]'); if (!track) return;
  const vw = track.parentElement.clientWidth, left = el.offsetLeft, w = el.offsetWidth;
  let x = +(track.dataset.x || 0);
  if (track.dataset.carousel === 'center') x = +(track.dataset.anchor || vw / 2) - (left + w / 2);
  else {
    const pad = +(track.dataset.pad || 0);
    if (left + x < pad) x = pad - left;
    else if (left + w + x > vw - pad) x = vw - pad - left - w;
  }
  track.dataset.x = x;
  if (instant) track.style.transition = 'none';
  track.style.transform = `translateX(${x}px)`;
  if (instant) { void track.offsetWidth; track.style.transition = ''; }
  track.parentElement.parentElement?.querySelector('.car-next')?.classList.toggle('on', track.scrollWidth + x > vw + 4);
}
function ensureVisible(el) {
  const sc = el.closest('.res, .ov-list, .rv-grid, .ev-objs, .set-list, .evo-list, .tr-grid, .ic-grid, .col-grid, .adm-list, .bs-grid'); if (!sc) return;
  const s = UI.scale, r = el.getBoundingClientRect(), R = sc.getBoundingClientRect();
  if (r.top < R.top) sc.scrollTop -= (R.top - r.top) / s + 24;
  else if (r.bottom > R.bottom) sc.scrollTop += (r.bottom - R.bottom) / s + 24;
}
function move(dir) {
  if (UI.wheel) { if (dir === 'up' || dir === 'down') wheelMove(dir === 'up' ? -1 : 1); return; }
  if (UI.overlay?.onDir?.(dir, UI.focus)) return;
  if (!UI.overlay && UI.L?.onDir?.(dir, UI.focus, UI.v.data)) return;
  const scope = navScope(); if (!scope) return;
  const items = $$('.nav', scope).filter(e => !e.classList.contains('disabled'));
  const cur = UI.focus;
  if (!cur || !cur.isConnected) { setFocus(items[0]); return; }
  const a = cur.getBoundingClientRect(), ax = (a.left + a.right) / 2, ay = (a.top + a.bottom) / 2;
  let best = null, bs = Infinity;
  for (const e of items) {
    if (e === cur) continue;
    const b = e.getBoundingClientRect(); if (!b.width) continue;
    const bx = (b.left + b.right) / 2, by = (b.top + b.bottom) / 2, dx = bx - ax, dy = by - ay;
    let main, gap, cd;
    if (dir === 'right' || dir === 'left') {
      if (dir === 'right' ? dx <= 4 : dx >= -4) continue;
      main = Math.max(0, dir === 'right' ? b.left - a.right : a.left - b.right) + Math.abs(dx) * 0.1;
      gap = Math.max(0, b.top - a.bottom, a.top - b.bottom); cd = Math.abs(dy);
    } else {
      if (dir === 'down' ? dy <= 4 : dy >= -4) continue;
      main = Math.max(0, dir === 'down' ? b.top - a.bottom : a.top - b.bottom) + Math.abs(dy) * 0.1;
      gap = Math.max(0, b.left - a.right, a.left - b.right); cd = Math.abs(dx);
    }
    const score = main + gap * 3 + cd * 0.3;
    if (score < bs) { bs = score; best = e; }
  }
  if (best) { setFocus(best); sfx('move'); } else sfx('edge');
}

/* Troca de nível (hub ou seção): o conteúdo some, o cabeçalho troca e a nova página sobe. */
function switchLevel(mut) { mut(); UI.stack = []; sfx('level'); renderChrome(true); renderView('rise'); }
function goHub(i, tabId, opts = {}) {
  if (!Number.isInteger(i) || i < 0 || i >= HUBS.length) return;
  const h = HUBS[i];
  const doNav = () => {
    if (tabId) UI.tab['hub:' + h.id] = tabId;
    switchLevel(() => { UI.hub = i; UI.sec = null; });
  };
  const loadLabel = !opts.skipLoading ? MENU_LOAD_LABELS['hub:' + h.id] : null;
  if (loadLabel && (UI.hub !== i || UI.sec)) {
    runWithMenuLoading(loadLabel, doNav, 2850);
  } else {
    doNav();
  }
}
function openSection(id, tabId, opts = {}) {
  const d = SECTIONS[id]; if (!d) return;
  const doNav = () => {
    if (tabId) UI.tab['sec:' + id] = tabId;
    switchLevel(() => {
      const hi = HUBS.findIndex(h => h.name === d.parent);
      if (hi >= 0) {
        UI.hub = hi;
        const t = HUBS[hi].tabs.find(x => x.data?.go === 'sec:' + id);
        if (t) UI.tab['hub:' + HUBS[hi].id] = t.id;
      }
      UI.sec = id;
    });
  };
  const loadLabel = !opts.skipLoading ? MENU_LOAD_LABELS['sec:' + id] : null;
  if (loadLabel && UI.sec !== id) {
    runWithMenuLoading(loadLabel, doNav, 2850);
  } else {
    doNav();
  }
}
/* destino: 'hub:<id>[/<aba>]' | 'sec:<id>[/<aba>]' */
function go(dest) {
  const [kind, rest = ''] = dest.split(':'), [id, tabId] = rest.split('/');
  if (kind === 'hub') goHub(HUBS.findIndex(h => h.id === id), tabId);
  else if (kind === 'sec') openSection(id, tabId);
}
function selectTab(id) {
  const L = level(), tabs = L.def.tabs, cur = currentTab();
  const ni = tabs.findIndex(t => t.id === id), ci = tabs.indexOf(cur);
  if (ni < 0 || (ni === ci && !UI.stack.length)) return;
  UI.tab[L.key] = id; UI.stack = []; sfx('tab');
  $$('.st').forEach(s => s.classList.toggle('on', s.dataset.tab === id));
  scrollTabs();
  renderView(Math.sign(ni - ci) || 1);
}
function switchTab(delta) {
  const tabs = level().def.tabs; if (tabs.length < 2) return;
  const i = tabs.indexOf(currentTab()) + delta;
  if (tabs[i]) selectTab(tabs[i].id); else sfx('edge');
}
function pushView(layout, data, key) { delete UI.focusMem[key]; UI.stack.push({ layout, data, key }); renderView(1); }
function back() {
  if (UI.stack.length) { sfx('back'); UI.stack.pop(); renderView(-1); return; }
  if (UI.sec) { sfx('back'); switchLevel(() => { UI.sec = null; }); return; }
  if (UI.hub !== 0) { sfx('back'); switchLevel(() => { UI.hub = 0; }); }
}
function press(btn) {
  if (UI.wheel) {
    if (btn === 'A') wheelSelect();
    else if (btn === 'B' || btn === 'LT') closeWheel();
    return;
  }
  if (UI.overlay) {
    const o = UI.overlay;
    if (btn === 'B') { sfx('back'); o.onBack ? o.onBack() : closeOverlay(); return; }
    if (btn === 'A') { sfx(UI.focus?.classList.contains('disabled') ? 'error' : 'select'); o.onSelect?.(UI.focus); return; }
    o.onButton?.(btn, UI.focus); return;
  }
  const d = UI.v.data;
  switch (btn) {
    case 'A':
      if (!UI.focus) break;
      if (UI.focus.classList.contains('disabled')) { sfx('error'); break; }
      sfx('select'); UI.L.onSelect?.(UI.focus, d, UI.v); break;
    case 'B': if (!UI.L.onBack?.(d, UI.v)) back(); break;
    case 'LB': switchTab(-1); break;
    case 'RB': switchTab(1); break;
    case 'LT': openWheel(); break;
    case 'VIEW':
    case 'RT':
      if (typeof RL_CONNECT !== 'undefined') RL_CONNECT.open();
      else { emit('rl-hub'); toast('RL HUB'); }
      break;
    case 'MENU': if (!UI.L.onButton?.(btn, UI.focus, d)) helpOverlay(); break;
    default: UI.L.onButton?.(btn, UI.focus, d);
  }
}
const fire = a => (DIRS.includes(a) ? move(a) : press(a));

/* ---------------- roda de hubs (L2) ---------------- */
const WH_H = { hub: 56, header: 46, sc: 44 };
function openWheel() {
  if (UI.overlay || UI.wheel) return;
  const items = [...HUBS.map((h, i) => ({ name: h.name, go: 'hub:' + h.id, hub: i, dot: h.tabs.some(t => t.dot) })), { header: 'Atalhos' }, ...SHORTCUTS];
  UI.wheel = { items, i: UI.hub };
  sfx('wheel');
  const w = $('#wheel');
  w.innerHTML = items.map((it, k) => it.header
    ? `<div class="wh-h" data-k="${k}"><span>${esc(it.header)}</span></div>`
    : `<div class="wh-i ${it.hub != null ? 'hub' : 'sc'}" data-k="${k}">${esc(it.name)}${it.dot ? '<i class="dot"></i>' : ''}</div>`).join('');
  layoutWheel(true);
  w.hidden = false;
  requestAnimationFrame(() => document.body.classList.add('wheel-open'));
  setHints([['A', 'Selecionar'], ['B', 'Voltar']]);
}
function layoutWheel(first) {
  const { items, i } = UI.wheel;
  let y = 0; const pos = items.map(it => { const p = y; y += it.header ? WH_H.header : it.hub != null ? WH_H.hub : WH_H.sc; return p; });
  $$('#wheel [data-k]').forEach(el => {
    const k = +el.dataset.k, d = k - i;
    el.style.transform = `translate(-50%, ${pos[k] - pos[i]}px)`;
    el.style.opacity = d === 0 ? 1 : d > 0 ? Math.max(0, 1 - d * 0.17) : Math.max(0, 1 + d * 0.34);
    el.style.transitionDelay = first ? `${Math.max(0, d) * 22}ms` : '0ms';
    el.classList.toggle('sel', d === 0);
  });
}
function wheelMove(dir) {
  const w = UI.wheel; let i = w.i + dir;
  while (w.items[i]?.header) i += dir;
  if (!w.items[i]) { sfx('edge'); return; }
  w.i = i; layoutWheel(false); sfx('wheelMove');
}
function wheelSelect() {
  const it = UI.wheel.items[UI.wheel.i];
  sfx('select');
  closeWheel(true);
  if (it.hub != null && it.hub === UI.hub && !UI.sec) return;
  go(it.go);
}
function closeWheel(silent) {
  if (!UI.wheel) return;
  UI.wheel = null;
  document.body.classList.remove('wheel-open');
  const w = $('#wheel');
  setTimeout(() => { if (!UI.wheel) { w.hidden = true; w.innerHTML = ''; } }, 260);
  if (!silent) { sfx('back'); setHints(UI.L.hints(UI.v.data, UI.v)); }
}

/* ---------------- overlays ---------------- */
function openOverlay(o) {
  UI.overlay = o; UI.ovPrevFocus = UI.focus;
  sfx(o.sound || 'open');
  const ov = $('#overlay');
  ov.innerHTML = `<div class="ov-box ${o.cls || ''}">${o.html}</div>`;
  ov.hidden = false;
  requestAnimationFrame(() => ov.classList.add('show'));
  setHints(o.hints || [['A', 'Selecionar'], ['B', 'Voltar']]);
  o.mount?.(ov);
  UI.focus?.classList.remove('focused');
  UI.focus = null;
  setFocus(ov.querySelector('.nav[data-default]:not(.disabled)') || firstNav(ov));
}
function closeOverlay() {
  const o = UI.overlay; if (!o) return;
  UI.overlay = null;
  const ov = $('#overlay');
  ov.classList.remove('show'); ov.hidden = true; ov.innerHTML = '';
  UI.focus = UI.ovPrevFocus;
  if (UI.focus?.isConnected) { UI.focus.classList.remove('focused'); const f = UI.focus; UI.focus = null; setFocus(f); }
  else refocus();
  setHints(UI.L.hints(UI.v.data, UI.v));
  o.onClose?.();
}
function pickList({ title, sub, options, current, onPick }) {
  openOverlay({
    cls: 'picker',
    html: `<div class="ov-title">${esc(title)}</div>${sub ? `<div class="ov-sub">${esc(sub)}</div>` : ''}
      <div class="ov-list">${options.map((o, i) => `<div class="row nav ${o.value === current ? 'cur' : ''} ${o.disabled ? 'disabled' : ''}" data-id="${i}" ${o.value === current ? 'data-default' : ''}><span>${o.html || esc(o.label)}</span>${o.meta ? `<em>${o.meta}</em>` : ''}</div>`).join('')}</div>`,
    onSelect(el) { const o = options[+el?.dataset.id]; if (!o || o.disabled) return; closeOverlay(); onPick(o.value); },
  });
}
function pickToggles({ title, rows, onChange }) {
  const cyc = (el, d) => {
    const r = rows[+el.dataset.id], vs = r.values;
    r.set(vs[(vs.indexOf(r.get()) + d + vs.length) % vs.length]);
    el.querySelector('.v').textContent = r.get();
    onChange?.();
  };
  openOverlay({
    cls: 'picker', hints: [['A', 'Alterar'], ['B', 'Concluído']],
    html: `<div class="ov-title">${esc(title)}</div><div class="ov-sub">Use esquerda / direita para alterar</div>
      <div class="ov-list">${rows.map((r, i) => `<div class="row nav" data-id="${i}"><span>${esc(r.label)}</span><em><i class="arr">‹</i><span class="v">${esc(r.get())}</span><i class="arr">›</i></em></div>`).join('')}</div>`,
    onSelect(el) { if (el) cyc(el, 1); },
    onDir(dir, el) { if (el && (dir === 'left' || dir === 'right')) { cyc(el, dir === 'left' ? -1 : 1); return true; } return false; },
  });
}
function pickName({ title, names, current, onPick }) {
  const uniq = [...new Set(names)].sort();
  const list = q => [ANY, ...uniq.filter(n => !q || n.toLowerCase().includes(q.toLowerCase()))].slice(0, 9);
  const draw = ov => {
    const q = $('#pk-in', ov).value.trim();
    $('#pk-list', ov).innerHTML = list(q).map(n => `<div class="row nav" data-id="n-${esc(n)}" data-v="${esc(n)}"><span>${esc(n)}</span></div>`).join('');
  };
  openOverlay({
    cls: 'picker', hints: [['A', 'Confirmar'], ['B', 'Voltar']],
    html: `<div class="ov-title">${esc(title)}</div>
      <div class="ov-list"><div class="row nav inp" data-id="in" data-default><input id="pk-in" type="text" maxlength="24" placeholder="Digite o nome do atleta" spellcheck="false" autocomplete="off" value="${esc(current)}"></div><div id="pk-list"></div></div>`,
    mount(ov) { draw(ov); $('#pk-in', ov).addEventListener('input', () => draw(ov)); },
    onFocus(el) { const inp = $('#pk-in'); if (el.dataset.id === 'in') inp.focus(); else inp.blur(); },
    onSelect(el) {
      if (!el) return;
      const v = el.dataset.id === 'in' ? ($('#pk-in').value.trim() || ANY) : el.dataset.v;
      $('#pk-in').blur(); closeOverlay(); onPick(v);
    },
    onClose() { document.activeElement?.blur?.(); },
  });
}
function confirmBox({ title, body, buttons, cls = '' }) {
  openOverlay({
    cls: `confirm ${cls}`, hints: [['A', 'Selecionar'], ['B', 'Cancelar']],
    html: `<div class="ov-title">${title}</div>${body}<div class="ov-btns">${buttons.map((b, i) => `<div class="btn nav ${b.disabled ? 'disabled' : ''}" data-id="b${i}" data-i="${i}">${b.label}</div>`).join('')}</div>`,
    onSelect(el) { const b = buttons[+el?.dataset.i]; if (!b || b.disabled) return; closeOverlay(); b.run?.(); },
  });
}
function infoBox(title, html, cls = '') {
  openOverlay({ cls, hints: [['A', 'Fechar'], ['B', 'Voltar']], html: `<div class="ov-title">${title}</div>${html}<div class="ov-btns"><div class="btn nav" data-id="ok">Fechar</div></div>`, onSelect: closeOverlay });
}
function helpOverlay() {
  const rows = [['Navegar', 'Setas / WASD', 'Direcional / L'], ['Selecionar', 'Enter / Espaço', '✕ / A'], ['Voltar', 'Esc / Backspace / botão direito', '◯ / B'],
    ['Aba anterior / próxima', 'Q / E', 'L1 / R1'], ['Hubs e atalhos', 'Z', 'L2 / LT'], ['Ações da tela', 'X / Y / R / M', '▢ △ R3 OPTIONS']];
  infoBox('Controles', `<div class="help-grid"><span class="hd">Ação</span><span class="hd">Teclado</span><span class="hd">Controle</span>${rows.map(r => r.map(c => `<span>${c}</span>`).join('')).join('')}</div>`);
}

/* ---------------- economia ---------------- */
const quickSell = p => Math.max(50, Math.round(p.price * 0.1 / 10) * 10);
function spend(kind, amount) {
  if (S[kind] < amount) return false;
  S[kind] -= amount; save(); tweenWallet(); return true;
}
function rollPack(p) {
  const o = p.open, out = [];
  const base = POOL.filter(x => x.quality !== 'special' && x.rating >= o.min && x.rating <= (o.max ?? 99));
  const specials = POOL.filter(x => x.quality === 'special');
  for (let i = 0; i < (o.special || 0); i++) out.push(pick(specials));
  if (o.guarantee) { const g = POOL.filter(x => x.quality !== 'special' && x.rating >= o.guarantee); for (let i = 0; i < (o.gcount || 1); i++) out.push(pick(g)); }
  while (out.length < o.count) out.push(pick(base));
  return out.sort((a, b) => b.rating - a.rating);
}
const priceHTML = p => `${p.points ? `${ICON.pts}<b>${fmt(p.points)}</b>` : ''}${p.coins && p.points ? '<span class="ou">OU</span>' : ''}${p.coins ? `${ICON.coin}<b>${fmt(p.coins)}</b>` : ''}`;
function buyPack(id) {
  const p = PACKS[id], rem = S.remaining[id] ?? p.remaining;
  if (rem === 0) { toast('Este pacote esgotou'); return; }
  const btn = (kind, cost, icon) => ({
    label: `${icon}<span>${fmt(cost)}</span>`, disabled: S[kind] < cost,
    run: () => {
      if (!spend(kind, cost)) return;
      if (rem != null) S.remaining[id] = rem - 1;
      // Envia imediatamente para Meus pacotes para impedir perda se o modal for fechado com Esc/B
      S.myPacks.push(id);
      save(); refreshPage(); emit('pack-bought', { pack: id, currency: kind, cost });
      confirmBox({ title: 'Pacote comprado', body: `<div class="ov-sub">${esc(p.name)} · salvo em Meus pacotes</div>`, buttons: [
        { label: 'Abrir agora', run: () => { const idx = S.myPacks.lastIndexOf(id); if (idx >= 0) { S.myPacks.splice(idx, 1); save(); } openPack(id); refreshPage(); } },
        { label: 'Manter em Meus pacotes', run: () => { toast(`${p.name} salvo em Meus pacotes`); } }] });
    },
  });
  confirmBox({
    title: 'Obter pacote',
    body: `<div class="cf-row"><div class="cf-pack">${packArt(p.tier)}</div><div class="ov-body"><b>${esc(p.name)}</b><br>${esc(p.desc)}
      <div class="bal"><span>${ICON.coin}${fmt(S.coins)}</span><span>${ICON.pts}${fmt(S.points)}</span></div></div></div>`,
    buttons: [p.coins ? btn('coins', p.coins, ICON.coin) : null, p.points ? btn('points', p.points, ICON.pts) : null, { label: 'Cancelar' }].filter(Boolean),
  });
}
function openPack(id) {
  const p = PACKS[id];
  if (p.players === false) { emit('arena-items', { pack: id }); toast(`${p.name} liberado`); return; }
  const got = rollPack(p);
  let dupCoins = 0;
  const res = got.map(pl => {
    const dup = owned(pl.id);
    if (dup) dupCoins += quickSell(pl); else S.club.push({ id: pl.id, acquired: Date.now() });
    return { pl, dup };
  });
  S.coins += dupCoins;
  save('pack-opened', { packOpenedEvent: { packCode: id, cards: got.map(x => x.id), duplicateCoins: dupCoins } });
  tweenWallet();
  const news = res.filter(r => !r.dup).length;
  openOverlay({
    cls: 'reveal', hints: [['A', 'Continuar']],
    html: `<div class="ov-title">${esc(p.name)}</div><div class="ov-sub">${news} atleta${news === 1 ? '' : 's'} novo${news === 1 ? '' : 's'} no clube${dupCoins ? ` · repetidos vendidos por ${fmt(dupCoins)} moedas` : ''}</div>
      <div class="rv-grid">${res.map((r, i) => `<div class="rv ${i === 0 ? 'best' : ''}" style="--i:${i}">${playerCard(r.pl, i === 0 ? 170 : 128)}${r.dup ? '<span class="tagx">REPETIDO</span>' : ''}</div>`).join('')}</div>
      <div class="ov-btns"><div class="btn nav" data-id="ok">Continuar</div></div>`,
    onSelect: closeOverlay,
  });
  emit('pack-opened', { pack: id, players: got.map(x => x.id) });
}
function packDetails(id, odds) {
  const p = PACKS[id];
  let html = `<div class="ov-sub">${esc(p.desc)}</div>`;
  if (p.players !== false) {
    const o = p.open;
    const base = POOL.filter(x => x.quality !== 'special' && x.rating >= o.min && x.rating <= (o.max ?? 99));
    const bands = [[84, 99, 'GER 84+'], [80, 83, 'GER 80 - 83'], [75, 79, 'GER 75 - 79'], [65, 74, 'GER 65 - 74'], [0, 64, 'GER 64 ou menos']];
    html += `<div class="odds">${bands.map(([lo, hi, l]) => { const n = base.filter(x => x.rating >= lo && x.rating <= hi).length; return n ? `<div><span>${l}</span><b>${(n / base.length * 100).toFixed(1)}%</b></div>` : ''; }).join('')}
      ${o.guarantee ? `<div><span>Garantido GER ${o.guarantee}+</span><b>${o.gcount || 1}</b></div>` : ''}${o.special ? `<div><span>Superestrela Neon garantida</span><b>${o.special}</b></div>` : ''}
      <div><span>Itens / Raros</span><b>${p.items} / ${p.rares}</b></div></div>`;
  }
  infoBox(odds ? 'Probabilidades do pacote' : p.name, html, 'confirm');
}
function playerDetail(p0, concept) {
  const p = eff(p0), own = S.club.find(c => c.id === p.id), slot = S.lineup.indexOf(p.id);
  const info = [['Posição', `${ROLES[p.role]} (${ROLE_ABBR[p.role]})`], ['Clube', p.team], ['Liga', p.league], ['Região', p.region], ['Carroceria', p.car],
    ['Status', concept ? 'Conceito' : own?.loan ? 'Empréstimo' : own?.untradeable ? 'Inegociável' : 'Negociável'], ['Valor de mercado', `${fmt(p.price)} moedas`]];
  const starterIdx = ['ST', 'PL', 'GK'].indexOf(p.role);
  const lock = concept || slot >= 0 || own?.untradeable || own?.loan;
  openOverlay({
    cls: 'confirm', sound: 'snap', hints: [['A', 'Selecionar'], ['B', 'Voltar']],
    html: `<div class="ov-title">${esc(p.name)}</div><div class="detail">${playerCard(p, 230)}<div><div class="dt-info">${info.map(([k, v]) => `<div><em>${k}</em><span>${esc(v)}</span></div>`).join('')}</div>
      <div class="ov-btns">
        <div class="btn nav ${concept || slot >= 0 ? 'disabled' : ''}" data-id="starter">${slot >= 0 ? 'No elenco ativo' : `Escalar como ${ROLES[p.role]}`}</div>
        <div class="btn nav ${lock ? 'disabled' : ''}" data-id="list">Anunciar no mercado ${ICON.coin}${fmt(p.price)}</div>
        <div class="btn nav ${lock ? 'disabled' : ''}" data-id="sell">Venda rápida ${ICON.coin}${fmt(quickSell(p))}</div>
        <div class="btn nav" data-id="close">Fechar</div></div></div></div>`,
    onSelect(el) {
      const a = el?.dataset.id;
      if (a === 'starter') { S.lineup[starterIdx] = p.id; save(); sfx('snap'); closeOverlay(); refreshPage(); toast(`${p.name} agora é seu ${ROLES[p.role].toLowerCase()} titular`); }
      else if (a === 'list') {
        S.club = S.club.filter(c => c.id !== p.id);
        S.tradeList.push({ id: p.id, price: p.price, at: Date.now(), sells: Math.random() < 0.7 });
        save(); closeOverlay(); refreshPage(); toast(`${p.name} anunciado no Mercado de transferências`); emit('list-player', { player: p.id, price: p.price });
      }
      else if (a === 'sell') { S.club = S.club.filter(c => c.id !== p.id); S.coins += quickSell(p); save(); closeOverlay(); tweenWallet(); refreshPage(); toast(`${p.name} vendido`); emit('quick-sell', { player: p.id }); }
      else closeOverlay();
    },
  });
}
function buyPlayer(pOrId) {
  const card = resolveRlcsCard(pOrId);
  if (!card) return;
  const isRlcs = card.overall !== undefined || String(card.id || '').startsWith('plr-');
  const isOwned = isRlcs ? Boolean(typeof findOwnedBot === 'function' && findOwnedBot(card.id)) : owned(card.id);
  if (isOwned) {
    if (isRlcs && typeof openBotCardDetailModal === 'function') { openBotCardDetailModal(card.id); return; }
    toast('Este jogador já está no seu clube');
    return;
  }
  const price = isRlcs ? Number(card.marketPrice || 2000) : Number(card.price || 500);
  const ovr = isRlcs ? card.overall : card.rating;
  const posLbl = isRlcs ? (card.position || 'ATA') : ROLE_ABBR[card.role];
  const teamLbl = isRlcs ? `${card.teamName || 'RLCS'} · ${card.region || 'Global'}` : `${card.team} · ${card.league}`;
  const psInfo = isRlcs && typeof getPlaystyleInfo === 'function' ? getPlaystyleInfo(card) : null;
  const coins = Number(UT.profile?.wallet?.coins ?? S.coins ?? 0);

  confirmBox({
    title: 'Comprar no Mercado RLCS',
    body: `<div class="cf-row">${playerCard(card, 155, { owned: true })}<div class="ov-body"><b>${esc(card.name)}</b> · ${ovr} ${esc(posLbl)}<br>${esc(teamLbl)}${psInfo ? `<br><small style="color:var(--teal)">PlayStyle: ${esc(psInfo.label)} (${esc(psInfo.botName)})</small>` : ''}
      <div class="bal"><span>Preço ${ICON.coin}${fmt(price)}</span><span>Saldo ${ICON.coin}${fmt(coins)}</span></div></div></div>`,
    buttons: [{
      label: `Comprar agora ${ICON.coin}${fmt(price)}`,
      disabled: coins < price,
      run: async () => {
        if (isRlcs && window.rlutAPI?.cards?.buyMarketCard) {
          const res = await window.rlutAPI.cards.buyMarketCard({ botCardId: card.id, operationId: genOpId('mkt') });
          if (!res?.ok) { sfx('error'); toast(res?.error || 'Falha ao comprar jogador'); return; }
          if (res.profile && typeof hydrateStateFromProfile === 'function') hydrateStateFromProfile(res.profile);
          if (res.utCards && typeof applyCardsState === 'function') applyCardsState(res.utCards);
          S.targets = S.targets.filter(t => t !== card.id);
          save(); tweenWallet(); refreshPage();
          toast(`${card.name} contratado e enviado ao seu clube!`);
          emit('player-bought', { player: card.id, price });
          return;
        }
        if (!spend('coins', price)) return;
        S.club.push({ id: card.id, acquired: Date.now() });
        S.targets = S.targets.filter(t => t !== card.id);
        save(); refreshPage(); toast(`${card.name} enviado ao seu clube`); emit('player-bought', { player: card.id });
      },
    },
    {
      label: S.targets.includes(card.id) ? 'Já está nos Alvos' : 'Adicionar aos Alvos',
      disabled: S.targets.includes(card.id),
      run: () => { S.targets.push(card.id); save(); refreshPage(); toast(`${card.name} adicionado aos Alvos de transferências`); },
    },
    { label: 'Cancelar' }],
  });
}

/* ---------------- recompensas (objetivos, temporada, DME) ---------------- */
function findBotPackDef(id) {
  return (typeof UT_CARDS !== 'undefined' ? (UT_CARDS.packs || []) : []).find(p => p.id === id) || null;
}
function rewardLabel(r) {
  if (!r) return '';
  if (r.botPack) {
    const bp = findBotPackDef(r.botPack);
    return `1 x ${bp ? bp.name : r.botPack}`;
  }
  if (r.pack && PACKS[r.pack]) return `1 x ${PACKS[r.pack].name}`;
  if (r.coins) return `${fmt(r.coins)} moedas`;
  if (r.points) return `${fmt(r.points)} RL Points`;
  if (r.player) {
    const c = resolveRlcsCard(r.player);
    if (!c) return r.player;
    const ovr = c.overall ?? c.rating;
    const pos = c.position || ROLE_ABBR[c.role] || 'ATA';
    return `${c.name} (${ovr} ${pos})`;
  }
  return '';
}
function rewardArt(r, w = 70) {
  if (!r) return '';
  if (r.botPack) {
    const bp = findBotPackDef(r.botPack);
    return `<div class="rw-pack" style="width:${w}px;height:${w * 1.45}px">${packArt(bp?.tier_visual || 'gold')}</div>`;
  }
  if (r.pack && PACKS[r.pack]) return `<div class="rw-pack" style="width:${w}px;height:${w * 1.45}px">${packArt(PACKS[r.pack].tier)}</div>`;
  if (r.player) return playerCard(r.player, w, { owned: true });
  return `<div class="rw-icon" style="width:${w}px">${r.coins ? ICON.coin : ICON.pts}</div>`;
}
async function grant(r, source = 'reward') {
  if (!r) return;
  if (window.rlutAPI?.cards?.grantReward && (r.botPack || r.player || r.coins || r.points)) {
    const payload = {
      botPackId: r.botPack || null,
      playerId: r.player || null,
      coins: r.coins || 0,
      points: r.points || 0,
    };
    const res = await window.rlutAPI.cards.grantReward({ reward: payload, source, operationId: genOpId('rw') });
    if (res?.ok) {
      if (res.profile && typeof hydrateStateFromProfile === 'function') hydrateStateFromProfile(res.profile);
      if (res.utCards && typeof applyCardsState === 'function') applyCardsState(res.utCards);
      save(); tweenWallet(); refreshPage();
      const extra = res.duplicateCoins ? ` (repetido: +${fmt(res.duplicateCoins)} moedas)` : '';
      toast(`${rewardLabel(r)} ${r.botPack ? 'enviado para Meus pacotes' : r.player ? 'adicionado ao clube' : 'recebido'}${extra}`);
      emit('reward', { reward: r });
      return;
    }
  }
  if (r.pack) S.myPacks.push(r.pack);
  if (r.coins) S.coins += r.coins;
  if (r.points) S.points += r.points;
  if (r.player && !owned(r.player)) S.club.push({ id: r.player, acquired: Date.now(), untradeable: true });
  save(); tweenWallet();
  toast(`${rewardLabel(r)} ${r.pack ? 'enviado para Meus pacotes' : r.player ? 'adicionado ao clube' : 'recebido'}`);
  emit('reward', { reward: r });
}

/* ---------------- DME: montador automático com cartas reais RLCS ---------------- */
const SBC_RAR_TIER = { comum: 1, rara: 2, epica: 3, lendaria: 4, especial: 5, ultimate: 6 };
const SBC_RAR_LABEL = { comum: 'Comum', rara: 'Rara', epica: 'Épica', lendaria: 'Lendária', especial: 'Especial', ultimate: 'Ultimate' };

function getSbcEligibleInventory() {
  const locked = new Set();
  if (typeof UT_SQUADS !== 'undefined' && Array.isArray(UT_SQUADS.squads)) {
    for (const sq of UT_SQUADS.squads) {
      for (const s of (sq.starters || [])) if (s.bot?.id) locked.add(s.bot.id);
      for (const b of (sq.bench || [])) if (b.bot?.id) locked.add(b.bot.id);
    }
  }
  return (typeof UT_CARDS !== 'undefined' ? (UT_CARDS.inventory || []) : [])
    .filter(c => c && !locked.has(c.id) && (c.inSquadSlot === null || c.inSquadSlot === undefined));
}

function sbcCheck(sbc, squad) {
  const count = f => squad.filter(f).length;
  const maxSame = fn => {
    const map = {};
    for (const p of squad) { const k = fn(p); if (k) map[k] = (map[k] || 0) + 1; }
    return Math.max(0, ...Object.values(map));
  };
  const reqs = (sbc.req || []).map(r => {
    if (r.type === 'rating') {
      const avg = squad.length ? squad.reduce((s, p) => s + Number(p.overall ?? p.rating ?? 0), 0) / squad.length : 0;
      return { ok: squad.length === 3 && avg >= r.v, label: `Overall médio do elenco: mín. ${r.v}` };
    }
    if (r.type === 'rarity') {
      return { ok: count(p => p.rarity_id === r.r) >= r.n, label: `Cartas ${SBC_RAR_LABEL[r.r] || r.r}: mín. ${r.n}` };
    }
    if (r.type === 'minRarity') {
      const minT = SBC_RAR_TIER[r.r] || 1;
      return { ok: count(p => (SBC_RAR_TIER[p.rarity_id] || 1) >= minT) >= r.n, label: `Raridade ${SBC_RAR_LABEL[r.r] || r.r}+: mín. ${r.n}` };
    }
    if (r.type === 'region') {
      return { ok: maxSame(p => p.region) >= r.n, label: `Mesma região (SAM/NA/EU): mín. ${r.n}` };
    }
    if (r.type === 'team') {
      return { ok: maxSame(p => p.teamId || p.teamName || p.team) >= r.n, label: `Mesmo time RLCS: mín. ${r.n}` };
    }
    return { ok: false, label: '' };
  });
  return [{ ok: squad.length === 3, label: 'Jogadores RLCS no elenco: 3' }, ...reqs];
}

function sbcBuild(sbc) {
  const pool = getSbcEligibleInventory().sort((a, b) => (a.marketPrice || 0) - (b.marketPrice || 0));
  let best = null, bestCost = Infinity;
  for (let i = 0; i < pool.length; i++) for (let j = i + 1; j < pool.length; j++) for (let k = j + 1; k < pool.length; k++) {
    const sq = [pool[i], pool[j], pool[k]];
    const cost = (sq[0].marketPrice || 0) + (sq[1].marketPrice || 0) + (sq[2].marketPrice || 0);
    if (cost < bestCost && sbcCheck(sbc, sq).every(r => r.ok)) { best = sq; bestCost = cost; }
  }
  return best;
}

const sbcLeft = sbc => sbc.repeat - (S.sbcDone[sbc.id] || 0);
function sbcDetail(sbc, squad = []) {
  const checks = sbcCheck(sbc, squad), ok = checks.every(c => c.ok);
  const availCount = getSbcEligibleInventory().length;
  openOverlay({
    cls: 'sbc-ov', hints: [['A', 'Selecionar'], ['B', 'Voltar']],
    html: `<div class="ov-title">${esc(sbc.name)}</div><div class="ov-sub">${esc(sbc.desc)} · Reservas livres no clube: ${availCount}</div>
      <div class="sbd">
        <div class="sbd-squad">${[0, 1, 2].map(i => squad[i]
          ? `<div class="sbd-slot nav" data-id="slot${i}" data-slot="${i}">${playerCard(squad[i], 150, { owned: true })}</div>`
          : `<div class="sbd-slot empty nav" data-id="slot${i}" data-slot="${i}"><span>+</span></div>`).join('')}</div>
        <div class="sbd-side">
          <div class="sbd-h">Requisitos</div>
          <div class="sbd-req">${checks.map(c => `<div class="${c.ok ? 'ok' : ''}">${c.ok ? ICON.check : ICON.cross}<span>${esc(c.label)}</span></div>`).join('')}</div>
          <div class="sbd-h">Recompensa</div>
          <div class="sbd-rw">${rewardArt(sbc.reward, 72)}<span>${esc(rewardLabel(sbc.reward))}</span></div>
        </div>
      </div>
      <div class="ov-btns row3">
        <div class="btn nav" data-id="auto" ${ok ? '' : 'data-default'}>Montar automaticamente</div>
        <div class="btn nav primary ${ok ? '' : 'disabled'}" data-id="send" ${ok ? 'data-default' : ''}>Enviar elenco</div>
        <div class="btn nav" data-id="close">Cancelar</div></div>`,
    async onSelect(el) {
      if (el?.dataset.slot != null) {
        const idx = +el.dataset.slot;
        const usedIds = new Set(squad.filter((x, k) => x && k !== idx).map(x => x.id));
        const eligible = getSbcEligibleInventory().filter(c => !usedIds.has(c.id)).sort((a, b) => b.overall - a.overall);
        if (!eligible.length) { toast('Nenhum reserva livre fora do elenco ativo'); return; }
        closeOverlay();
        pickList({
          title: `Escolher Jogador ${idx + 1}`,
          sub: 'Jogadores escalados no elenco ativo ficam protegidos',
          current: squad[idx]?.id || null,
          options: eligible.map(c => ({
            value: c.id,
            label: `${c.overall}  ${c.name}`,
            meta: `${c.position || 'ATA'} · ${c.teamName || 'RLCS'} · ${c.rarity_name}`,
          })),
          onPick: pid => {
            const next = squad.slice();
            next[idx] = eligible.find(x => x.id === pid);
            sbcDetail(sbc, next.filter(Boolean));
          },
        });
        return;
      }
      const a = el?.dataset.id;
      if (a === 'auto') {
        const best = sbcBuild(sbc);
        closeOverlay();
        if (!best) { toast('Nenhuma combinação de reservas livres cumpre os requisitos'); sbcDetail(sbc, squad); return; }
        sbcDetail(sbc, best);
      } else if (a === 'send' && ok) {
        if (window.rlutAPI?.cards?.completeSbc) {
          const rewardPayload = {
            botPackId: sbc.reward?.botPack || null,
            playerId: sbc.reward?.player || null,
            coins: sbc.reward?.coins || 0,
            points: sbc.reward?.points || 0,
          };
          const res = await window.rlutAPI.cards.completeSbc({
            sbcId: sbc.id,
            submittedBotIds: squad.map(p => p.id),
            reward: rewardPayload,
            operationId: genOpId('sbc'),
          });
          if (!res?.ok) { sfx('error'); toast(res?.error || 'Falha ao enviar DME'); return; }
          if (res.profile && typeof hydrateStateFromProfile === 'function') hydrateStateFromProfile(res.profile);
          if (res.utCards && typeof applyCardsState === 'function') applyCardsState(res.utCards);
          S.sbcDone[sbc.id] = (S.sbcDone[sbc.id] || 0) + 1;
          save(); tweenWallet(); closeOverlay(); refreshPage();
          const extra = res.duplicateCoins ? ` (carta repetida: +${fmt(res.duplicateCoins)} moedas)` : '';
          toast(`DME concluído! ${rewardLabel(sbc.reward)} recebido${extra}`);
          emit('sbc-complete', { sbc: sbc.id });
          return;
        }
        S.club = S.club.filter(c => !squad.some(p => p.id === c.id));
        S.sbcDone[sbc.id] = (S.sbcDone[sbc.id] || 0) + 1;
        closeOverlay(); grant(sbc.reward, `sbc:${sbc.id}`); refreshPage(); emit('sbc-complete', { sbc: sbc.id });
      } else if (a === 'close') closeOverlay();
    },
  });
}

/* ---------------- filtros de pesquisa (Mercado RLCS — 63 jogadores reais) ---------------- */
const freshFilters = () => ({ name: ANY, rarity: ANY, role: ANY, playstyle: ANY, min: ANY, max: ANY, region: ANY, team: ANY,
  onlyMissing: 'Desativado', sort: 'Overall maior' });
const filtersFor = scope => (UI.filters[scope] ||= freshFilters());
const MARKET_RARITIES = [
  { id: 'comum', label: 'Comum', color: '#b88456' },
  { id: 'rara', label: 'Rara', color: '#4ea8ff' },
  { id: 'epica', label: 'Épica', color: '#b56bff' },
  { id: 'lendaria', label: 'Lendária', color: '#ffd147' },
  { id: 'especial', label: 'Especial', color: '#2fe0d2' },
  { id: 'ultimate', label: 'Ultimate', color: '#ff4fd8' },
];
const MARKET_REGIONS = [
  { id: 'SAM', label: 'América do Sul (SAM)', flag: ['#009b3a', '#fedf00'] },
  { id: 'NA', label: 'América do Norte (NA)', flag: ['#c8102e', '#1f3a93'] },
  { id: 'EU', label: 'Europa (EU)', flag: ['#2148c9', '#f5c400'] },
  { id: 'MENA', label: 'Oriente Médio (MENA)', flag: ['#006c35', '#ffffff'] },
  { id: 'OCE', label: 'Oceania (OCE)', flag: ['#012169', '#e4002b'] },
  { id: 'APAC', label: 'Ásia-Pacífico (APAC)', flag: ['#bc002d', '#ffffff'] },
  { id: 'SSA', label: 'África Subsaariana (SSA)', flag: ['#007a4d', '#ffb612'] },
  { id: 'FA', label: 'Agentes Livres (FA)', flag: ['#475569', '#94a3b8'] },
];
const FT_ICON = {
  person: () => ICON.person,
  shield: f => {
    const r = MARKET_RARITIES.find(x => x.label === f.rarity);
    return `<svg viewBox="0 0 64 74"><path d="${SHIELD}" fill="${r ? r.color : '#7d8594'}"/></svg>`;
  },
  car: f => `<svg viewBox="0 0 220 90" style="height:80px">${carSVG(f.role === ANY ? 0 : { ATA: 15, ARM: 200, GOL: 140 }[f.role] || 180).replace(/^<svg[^>]*>|<\/svg>$/g, '')}</svg>`,
  flag: f => {
    const r = MARKET_REGIONS.find(x => x.id === f.region);
    return `<svg viewBox="0 0 80 80"><path d="M14 8v66" stroke="#9aa3b2" stroke-width="5"/><path d="M18 10h44v34H18Z" fill="${r ? r.flag[0] : '#7d8594'}"/><path d="M40 10h22v34H40Z" fill="${r ? r.flag[1] : '#9aa3b2'}"/></svg>`;
  },
  club: () => `<svg viewBox="0 0 64 74"><path d="${SHIELD}" fill="#5d6675"/></svg>`,
  league: () => `<svg viewBox="0 0 64 74"><path d="${SHIELD}" fill="#2a74e0" stroke="#fff" stroke-width="4"/><circle cx="32" cy="34" r="15" fill="#fff"/><path d="M17 34h30M32 19c-8 8-8 22 0 30M32 19c8 8 8 22 0 30" stroke="#2a74e0" stroke-width="2.5" fill="none"/></svg>`,
};
const POS_LABEL = { ATA: 'Atacante (ATA)', ARM: 'Armador (ARM)', GOL: 'Goleiro (GOL)' };
const FTILES = [
  { id: 'name', label: 'Nome do Jogador', area: 'name', icon: 'person', keys: ['name'], val: f => [f.name] },
  { id: 'rarity', label: 'Raridade', area: 'quality', icon: 'shield', keys: ['rarity'], val: f => [f.rarity] },
  { id: 'role', label: 'Posição', area: 'position', icon: 'car', keys: ['role'], val: f => [f.role === ANY ? ANY : (POS_LABEL[f.role] || f.role)] },
  { id: 'playstyle', label: 'PlayStyle', area: 'chem', compact: true, keys: ['playstyle'], val: f => [f.playstyle] },
  { id: 'ovr', label: 'Overall (1–99)', area: 'ovr', compact: true, keys: ['min', 'max'], custom: f => `<div class="ovr"><span>GER mín.</span><b>${f.min}</b><span>GER máx.</span><b>${f.max}</b></div>` },
  { id: 'adv', label: 'Filtros avançados', area: 'adv', keys: ['onlyMissing', 'sort'],
    custom: f => `<div class="adv">${[['Ordenar', f.sort], ['Só não obtidos', f.onlyMissing], ['Catálogo RLCS', `${(typeof UT_CARDS !== 'undefined' ? UT_CARDS.catalog.length : 63)} jogadores`]].map(([k, v]) => `<div>${k}: ${esc(v)}</div>`).join('')}</div>` },
  { id: 'region', label: 'Conferência RLCS', area: 'region', icon: 'flag', keys: ['region', 'team'], val: f => [f.region === ANY ? ANY : (MARKET_REGIONS.find(x => x.id === f.region)?.label || f.region)] },
  { id: 'team', label: 'Time RLCS', area: 'league', icon: 'league', keys: ['team'], val: f => [f.team] },
  { id: 'goSearch', label: 'Ver Resultados', area: 'team', icon: 'club', keys: [], val: () => ['Pesquisar agora ›'] },
];
function runSearch(scope) {
  const f = filtersFor(scope);
  const catalog = (typeof UT_CARDS !== 'undefined' && UT_CARDS.catalog?.length) ? UT_CARDS.catalog : [];
  const rarById = Object.fromEntries((typeof UT_CARDS !== 'undefined' ? (UT_CARDS.rarities || []) : []).map(r => [r.id, r]));
  let list = catalog.map(c => {
    const isOwned = Boolean(typeof findOwnedBot === 'function' && findOwnedBot(c.id));
    if (scope === 'market') {
      // No Mercado de Transferências, exibe sempre os atributos/OVR originais base da RLCS (nunca cartas evoluídas do clube)
      const baseOvr = Number(c.baseOverall ?? c.overall);
      const baseRarId = c.baseRarityId || c.rarity_id;
      const baseRar = rarById[baseRarId];
      const baseSt = c.baseStats || c.stats;
      const marketCard = {
        ...c,
        overall: baseOvr,
        rarity_id: baseRarId,
        rarity_name: baseRar?.name || c.rarity_name,
        rarity_accent: baseRar?.accent_color || c.rarity_accent,
        rarity_glow: baseRar?.glow_color || c.rarity_glow,
        stats: baseSt,
        atk: baseSt?.atk ?? c.atk,
        def: baseSt?.def ?? c.def,
        ctl: baseSt?.ctl ?? c.ctl,
        pos: baseSt?.pos ?? c.pos,
        con: baseSt?.con ?? c.con,
        rct: baseSt?.rct ?? c.rct,
        marketPrice: Number(c.baseMarketPrice ?? c.marketPrice ?? 2000),
      };
      return { p: marketCard, isOwned };
    }
    return { p: c, isOwned };
  });
  // No Mercado, NUNCA exibe jogadores que já pertencem ao seu clube (você não os anunciou no mercado)
  if (scope === 'market') {
    list = list.filter(item => !item.isOwned);
  }
  const rarObj = MARKET_RARITIES.find(x => x.label === f.rarity);
  list = list.filter(({ p, isOwned }) =>
    (f.name === ANY || p.name.toLowerCase().includes(f.name.toLowerCase())) &&
    (!rarObj || p.rarity_id === rarObj.id) &&
    (f.role === ANY || (p.position || 'ATA') === f.role) &&
    (f.playstyle === ANY || String(p.playstyleLabel || '').toLowerCase().includes(f.playstyle.toLowerCase())) &&
    (f.min === ANY || Number(p.overall) >= +f.min) &&
    (f.max === ANY || Number(p.overall) <= +f.max) &&
    (f.region === ANY || p.region === f.region) &&
    (f.team === ANY || p.teamName === f.team) &&
    (f.onlyMissing !== 'Ativado' || !isOwned));
  const sorters = {
    'Overall maior': (a, b) => (b.p.overall - a.p.overall) || a.p.name.localeCompare(b.p.name),
    'Overall menor': (a, b) => (a.p.overall - b.p.overall) || a.p.name.localeCompare(b.p.name),
    'Preço menor': (a, b) => (a.p.marketPrice - b.p.marketPrice) || (b.p.overall - a.p.overall),
    'Preço maior': (a, b) => (b.p.marketPrice - a.p.marketPrice) || (b.p.overall - a.p.overall),
    'Nome A-Z': (a, b) => a.p.name.localeCompare(b.p.name),
  };
  return list.sort(sorters[f.sort] || sorters['Overall maior']);
}
function openFilter(scope, id) {
  if (id === 'goSearch') {
    UI.marketLimit = 72;
    if (scope === 'market') {
      runWithMenuLoading('Pesquisando Mercado de Transferências…', () => pushView('results', { scope }, `results/${scope}`), 2700);
    } else {
      pushView('results', { scope }, `results/${scope}`);
    }
    return;
  }
  const f = filtersFor(scope);
  const row = (label, key, values) => ({ label, values, get: () => f[key], set: v => { f[key] = v; } });
  const list = (title, key, opts, after) => pickList({ title, current: f[key], options: [{ value: ANY, label: ANY }, ...opts],
    onPick: v => { f[key] = v; after?.(); refreshPage(); } });
  const ovr = [ANY, '50', '60', '65', '70', '75', '80', '85', '90', '95', '99'];
  const catalog = typeof UT_CARDS !== 'undefined' ? (UT_CARDS.catalog || []) : [];
  const teamMap = new Map();
  for (const p of catalog) {
    if (!p.teamName) continue;
    if (f.region !== ANY && p.region !== f.region) continue;
    if (!teamMap.has(p.teamName)) teamMap.set(p.teamName, { name: p.teamName, region: p.region || 'INT' });
  }
  const teams = [...teamMap.values()].sort((a, b) => a.name.localeCompare(b.name));
  const psLabels = [...new Set((typeof UT_CARDS !== 'undefined' ? (UT_CARDS.playstyles || []) : []).map(p => p.shortLabel || p.label))];
  switch (id) {
    case 'name': return pickName({ title: 'Nome do jogador RLCS', names: catalog.map(p => p.name), current: f.name === ANY ? '' : f.name, onPick: v => { f.name = v; refreshPage(); } });
    case 'rarity': return list('Raridade da carta', 'rarity', MARKET_RARITIES.map(r => ({ value: r.label, label: r.label })));
    case 'role': return list('Posição', 'role', Object.entries(POS_LABEL).map(([k, v]) => ({ value: k, label: v, meta: k })));
    case 'playstyle': return list('PlayStyle (Motor RLBot)', 'playstyle', psLabels.map(l => ({ value: l, label: l })));
    case 'ovr': return pickToggles({ title: 'Overall (1–99)', rows: [row('GER mín.', 'min', ovr), row('GER máx.', 'max', ovr)], onChange: refreshPage });
    case 'adv': return pickToggles({ title: 'Filtros avançados', onChange: refreshPage, rows: [
      row('Ordenar', 'sort', ['Overall maior', 'Overall menor', 'Preço menor', 'Preço maior', 'Nome A-Z']),
      row('Só não obtidos', 'onlyMissing', ['Desativado', 'Ativado']),
    ] });
    case 'region': return list('Conferência RLCS', 'region', MARKET_REGIONS.map(r => ({ value: r.id, label: r.label, meta: r.id })), () => { f.team = ANY; });
    case 'team': return list('Time RLCS', 'team', teams.map(t => ({ value: t.name, label: t.name, meta: t.region })));
  }
}

/* ---------------- elenco ---------------- */
const SLOT_POS = [[700, 236], [470, 470], [700, 640]];
const SLOT_ROLE = ['ST', 'PL', 'GK'];
function chemistry() {
  const ps = S.lineup.map(id => P(id)).filter(Boolean);
  const link = (a, b) => (a.league === b.league) + (a.region === b.region) + (a.team === b.team);
  const per = ps.map((p, i) => Math.min(3, ps.reduce((s, q, j) => s + (i === j ? 0 : link(p, q)), 0)));
  return { ps, per, link, total: per.reduce((a, b) => a + b, 0) };
}
const squadRating = () => (S.lineup.length ? Math.round(S.lineup.reduce((s, id) => s + P(id).rating, 0) / S.lineup.length) : 0);

/* =========================================================================
   LAYOUTS
   ========================================================================= */
const LAYOUTS = {};
const H_SEL = () => [['A', 'Selecionar'], ['B', 'Voltar']];

/* ----- preview: cartão grande + cartão lateral + botão "Abrir …" (abas de Início / Clube) ----- */
LAYOUTS.preview = {
  inPlace: true,
  hints: H_SEL,
  render(d) {
    // d.img / d.side.img: arte de fundo do cartão (sem texto); o texto é sempre HTML, pra ficar nítido
    const subTxt = (d.squad || d.sub === 'club')
      ? `${S.clubName} · Nível ${UT.profile?.club?.level || 1}`
      : d.sub;
    const main = `${d.img ? `<img class="pv-img" src="${d.img}" alt="">` : `<div class="pv-bg"></div><div class="pv-art stg">${pvArt(d.art)}</div>`}
        <div class="pv-txt stg"><h2>${esc(d.title)}</h2><div class="pv-sub">${esc(subTxt)}</div>${d.desc ? `<p>${esc(d.desc)}</p>` : ''}</div>`;
    const side = `${d.side?.img ? `<img class="pv-img" src="${d.side.img}" alt="">` : sideArt(d.side?.art)}
        ${d.side?.logo ? `<div class="hl-logo">${logoSVG()}</div>` : ''}
        ${d.side?.title ? `<div class="pv-side-t stg">${esc(d.side.title)}</div>` : ''}`;
    return `<div class="pv-card pv-main pv-${d.art} nav" data-id="main" data-default>${main}</div>
      <div class="pv-card pv-side">${side}</div>
      <div class="pill stg" data-btn="A">${glyph('A')}<span>${esc(d.cta)}</span></div>`;
  },
  onSelect(el, d) { go(d.go); },
};

/* ----- feature: modos do hub Jogar ----- */
function heroHTML(m, modeId = '') {
  let ctaText = m.cta, pillCls = '';
  const isAiMode = typeof AI_MODE_IDS !== 'undefined' && AI_MODE_IDS.has(modeId);
  if (isAiMode && typeof isAiMatchBusy === 'function' && isAiMatchBusy()) {
    ctaText = RLBOT_UI.matchState?.phaseMessage || 'Partida RLBot em andamento…';
    pillCls = ' is-running';
  } else if (RL.status.status === 'running' && ['amistosos', 'sofa', 'coop', 'avulsa'].includes(modeId)) {
    ctaText = `Rocket League em execução (PID ${RL.status.pid})`;
    pillCls = ' is-running';
  }
  return `<h1 class="feat-title stg">${esc(m.title)}</h1>
    <div class="feat-tag stg">${esc(m.tag)}</div>
    <p class="feat-desc stg">${esc(m.desc)}</p>
    <div class="feat-stats stg">${(m.stats || []).map(s => `${s.badge ? `<div class="fs-badge">${crestSVG(45, '★')}</div>` : ''}<div class="fs"><small>${esc(s.l)}</small><b>${s.star ? ICON.star : s.clock ? ICON.clock : s.flag ? ICON.flag : ''}${esc(s.v)}</b></div>`).join('')}</div>
    <div class="pill feat-pill stg${pillCls}" data-btn="A">${glyph('A')}<span>${esc(ctaText)}</span></div>`;
}
function objHTML(o) {
  if (!o) return '<div class="obj-k">Objetivos</div><div class="obj-none">NENHUM OBJETIVO<br>DISPONÍVEL</div>';
  return `<div class="obj-k">Objetivos</div><div class="obj-t">${esc(o.title)}</div>
    <div class="obj-art">${packArt(o.pack)}</div><div class="obj-r">${esc(o.reward)}</div>
    <div class="obj-g">${esc(o.goal)}</div><div class="obj-p">${o.progress[0]} / ${o.progress[1]}</div>
    <div class="obj-bar"><i style="width:${(o.progress[0] / o.progress[1] * 100).toFixed(1)}%"></i></div>`;
}
const ROW_H = 300;
LAYOUTS.feature = {
  hints: H_SEL,
  render(d, v) {
    const sel = UI.mode[v.key] || `0:${d.rows[0].ids[0]}`, modeId = sel.split(':')[1], m = MODES[modeId];
    return `<div class="feat-bg"></div><div class="feat-shade"></div>
      <div class="feat-scroll" data-scroll>
        <div class="feat-hero" data-hero>${heroHTML(m, modeId)}</div>
        ${d.rows.map((r, ri) => `<div class="frow" style="top:${720 + ri * ROW_H}px"><div class="frow-h stg">${esc(r.label)}</div>
          <div class="frow-t">${r.ids.map(id => `<div class="fw stg"><div class="ftile nav ${`${ri}:${id}` === sel ? 'active' : ''}" data-id="${ri}:${id}" data-row="${ri}" ${`${ri}:${id}` === sel ? 'data-default' : ''}>${tileArt(MODES[id].art, MODES[id].hue)}</div><span>${esc(MODES[id].name)}</span></div>`).join('')}</div></div>`).join('')}
      </div>
      <div class="feat-obj stg" data-obj>${objHTML(m.obj)}</div>`;
  },
  mount(page, d, v) { this.scroll(page, +(UI.mode[v.key] || '0').split(':')[0], true); },
  scroll(page, r, instant) {
    const sc = $('[data-scroll]', page); if (!sc) return;
    if (instant) sc.style.transition = 'none';
    sc.style.transform = `translateY(${-r * ROW_H}px)`;
    sc.classList.toggle('down', r > 0);
    if (instant) { void sc.offsetWidth; sc.style.transition = ''; }
  },
  onFocus(el, d, v) {
    const key = el.dataset.id; if (!key || UI.mode[v.key] === key) { this.scroll(UI.page, +el.dataset.row); return; }
    const prev = UI.mode[v.key] || `0:${d.rows[0].ids[0]}`;
    UI.mode[v.key] = key;
    this.scroll(UI.page, +el.dataset.row);
    $$('.ftile', UI.page).forEach(t => t.classList.toggle('active', t === el));
    if (prev.split(':')[1] === key.split(':')[1]) return;
    const nextId = key.split(':')[1], m = MODES[nextId], page = UI.page;
    const hero = $('[data-hero]', page); hero.innerHTML = heroHTML(m, nextId); stagger(hero);
    const obj = $('[data-obj]', page); obj.innerHTML = objHTML(m.obj); restart(obj, 'swap');
  },
  onSelect(el, d, v) {
    const modeId = (UI.mode[v.key] || `0:${d.rows[0].ids[0]}`).split(':')[1];
    const m = MODES[modeId];
    if (!m) return;
    if (modeId === 'momentos') { openSection('momentos'); return; }
    if (modeId === 'rivals') { openSection('rivals'); return; }
    if (modeId === 'champions' || modeId === 'copa') { openSection('champions'); return; }
    if (modeId === 'pro') { openSection('rlpro'); return; }
    if (['comunidade', 'amistosos', 'sofa', 'coop', 'avulsa', 'torneio'].includes(modeId)) {
      sfx('edge');
      toast(modeId === 'comunidade'
        ? 'Copas da Comunidade: reservado para próxima atualização'
        : modeId === 'torneio'
          ? 'Torneio Diário: em definição — veja a proposta para ativar'
          : `${m.name}: disponível quando o modo Online for ativado`);
      return;
    }
    if (typeof openAiMatchSetup === 'function') {
      if (modeId === 'hoops') {
        RLBOT_UI.draft.gameMode = 'Hoops';
        RLBOT_UI.draft.format = 2;
      } else if (modeId === 'snow') {
        RLBOT_UI.draft.gameMode = 'Snowday';
        RLBOT_UI.draft.format = 3;
      } else {
        RLBOT_UI.draft.gameMode = 'Soccar';
      }
      openAiMatchSetup({ modeId, modeName: m.name });
      return;
    }
    const curTab = currentTab();
    launchRocketLeagueMode(modeId, m, curTab?.name || '');
  },
};

/* ----- tiles ----- */
LAYOUTS.tiles = {
  hints: H_SEL,
  render: d => `${d.title ? `<div class="ptitle stg"><h2>${esc(d.title)}</h2>${d.sub ? `<p>${esc(d.sub)}</p>` : ''}</div>` : ''}
    <div class="tgrid" style="grid-template-columns:repeat(4,1fr);grid-template-rows:1fr 1fr">
    ${d.tiles.map((t, i) => `<div class="tile nav stg" data-id="t${i}" data-t="${i}" style="grid-area:${t.area}" ${t.default ? 'data-default' : ''}>
      ${tileArt(t.art, t.hue, t)}<div class="tile-txt">${t.kicker ? `<small>${esc(t.kicker)}</small>` : ''}<b>${esc(t.title)}</b>${t.sub ? `<span>${esc(t.sub)}</span>` : ''}</div></div>`).join('')}</div>`,
  onSelect(el, d) {
    const t = d.tiles[+el.dataset.t]; if (!t) return;
    if (t.go) go(t.go);
    else { emit(t.act || t.title); toast(t.title); }
  },
};

/* ----- search (Mercado / Clube) ----- */
LAYOUTS.search = {
  hints: () => [['A', 'Selecionar'], ['B', 'Voltar'], ['X', 'Limpar filtro'], ['Y', 'Pesquisar'], ['RS', 'Limpar tudo']],
  render(d) {
    const f = filtersFor(d.scope);
    return `<div class="ptitle stg"><h2>${esc(d.title)}</h2><p>${esc(d.sub)}</p></div>
      <div class="sgrid">${FTILES.map(t => {
        const dis = t.disabled?.(f);
        const body = t.custom ? t.custom(f) : `${t.icon ? `<div class="ft-ic">${FT_ICON[t.icon](f)}</div>` : ''}<div class="ft-v">${t.val(f).map(esc).join('<br>')}</div>`;
        return `<div class="ft nav stg ${t.compact ? 'compact' : ''} ${dis ? 'disabled' : ''}" style="grid-area:${t.area}" data-id="${t.id}" ${t.id === 'name' ? 'data-default' : ''}><div class="ft-h">${t.label}</div>${body}</div>`;
      }).join('')}</div>`;
  },
  onSelect(el, d) { openFilter(d.scope, el.dataset.id); },
  onButton(b, el, d) {
    if (b === 'X' && el) { const t = FTILES.find(x => x.id === el.dataset.id), f = filtersFor(d.scope), fr = freshFilters(); t.keys.forEach(k => { f[k] = fr[k]; }); refreshPage(); }
    if (b === 'RS') { UI.filters[d.scope] = freshFilters(); refreshPage(); toast('Filtros limpos'); }
    if (b === 'Y') { UI.marketLimit = 72; pushView('results', { scope: d.scope }, `results/${d.scope}`); }
  },
};

/* ----- results (Mercado RLCS) ----- */
LAYOUTS.results = {
  hints: () => [['A', 'Comprar / Detalhes'], ['X', 'Detalhes da carta'], ['B', 'Voltar']],
  render(d) {
    const list = runSearch(d.scope);
    const limit = Math.max(72, UI.marketLimit || 72);
    const visible = list.slice(0, limit);
    const remaining = list.length - visible.length;
    const heading = d.title || 'Mercado de transferências RLCS';
    return `<div class="ptitle stg"><h2>${esc(heading)}</h2><p>${list.length} jogador${list.length === 1 ? '' : 'es'} RLCS encontrado${list.length === 1 ? '' : 's'}${remaining > 0 ? ` · mostrando ${visible.length}` : ''}</p></div>
      <div class="res">${visible.length ? visible.map((r, i) => `<div class="res-item nav stg" data-id="${esc(r.p.id)}" ${i === 0 ? 'data-default' : ''} style="--i:${Math.min(i, 16)}">
        ${playerCard(r.p, 170, { owned: true })}
        <div class="price">${r.isOwned ? '<span style="color:var(--cyan)">No clube</span>' : `${ICON.coin}${fmt(r.p.marketPrice || 2000)}`}</div>
        <div class="res-sub">${esc(r.p.teamName || 'RLCS')} · ${esc(r.p.playstyleBotName || '')}</div></div>`).join('')
        + (remaining > 0 ? `<div style="width:100%;display:flex;justify-content:center;padding:12px 0 24px"><div class="btn nav primary" data-id="mkt-more" style="min-width:340px">Carregar mais (+${Math.min(72, remaining)} de ${remaining} restantes)</div></div>` : '')
        : '<div class="empty">Nenhum jogador RLCS corresponde aos filtros.</div>'}</div>`;
  },
  onSelect(el) {
    if (el.dataset.id === 'mkt-more') { UI.marketLimit = (UI.marketLimit || 72) + 72; refreshPage(); return; }
    const p = resolveRlcsCard(el.dataset.id);
    if (!p) return;
    buyPlayer(p);
  },
  onButton(b, el) {
    if (b === 'X' && el?.dataset.id && el.dataset.id !== 'mkt-more' && typeof openBotCardDetailModal === 'function') {
      openBotCardDetailModal(el.dataset.id);
    }
  },
};

/* ----- store ----- */
function catPacks(d, ci) { return d.mine ? S.myPacks : d.cats[ci].packs; }
function packsHTML(packs, mine, focus = 0) {
  if (!packs.length) return `<div class="pk-empty">${mine ? 'Você não tem pacotes guardados.<br>Compre pacotes na Loja ou ganhe em Objetivos e DME.' : 'Nenhum pacote disponível.'}</div>`;
  return packs.map((id, i) => {
    const p = PACKS[id], rem = S.remaining[id] ?? p.remaining, sold = !mine && rem === 0;
    return `<div class="pk nav ${sold ? 'sold' : ''}" data-id="${i}:${id}" data-i="${i}" data-pack="${id}" ${i === focus ? 'data-default' : ''}>
      <div class="pk-card">${packArt(p.tier)}${i === focus && !mine ? `<span class="pk-eye">${ICON.eye}</span>` : ''}<div class="pk-info"><div><small>Variado</small>${ICON.person.replace('<svg', '<svg style="color:#fff"')}</div><div><small>Itens</small><b>${p.items}</b></div><div><small>Raros</small><b>${p.rares}</b></div></div></div>
      <div class="pk-price">${mine ? '<span class="own">Abrir</span>' : sold ? 'Esgotado' : priceHTML(p)}</div></div>`;
  }).join('');
}
function packHead(id, mine) {
  if (!id) return `<h2 class="pk-title">${mine ? 'Meus pacotes' : ''}</h2>`;
  const p = PACKS[id], rem = S.remaining[id] ?? p.remaining;
  return `<div class="pk-meta">${mine ? '<span>Guardado</span>' : `<span class="pv">${ICON.eye}Com prévia</span>`}${!mine && p.expires ? `<span>${ICON.clock}Expira em: ${esc(p.expires)}</span>` : ''}${!mine && rem != null ? `<span>Restantes: ${rem}</span>` : ''}</div>
    <h2 class="pk-title">${esc(p.name)}${ICON.swap}</h2>
    <p class="pk-desc"><span class="pk-d">${esc(p.desc)}</span><span class="pk-link" data-btn="X">${ICON.eye}Ver prévia de pacote</span></p>`;
}
function setPackHead(id, mine) {
  const h = $('[data-head]', UI.page); if (!h || (h.dataset.pack === (id || '') && h.dataset.ready)) return;
  h.dataset.pack = id || ''; h.dataset.ready = 1; h.innerHTML = packHead(id, mine);
  restart(h, 'swap');
}
LAYOUTS.store = {
  hints: d => (d.mine ? [['A', 'Abrir pacote'], ['B', 'Voltar'], ['X', 'Detalhes']] : [['A', 'Ver prévia de pacote'], ['B', 'Voltar'], ['MENU', 'Ajuda'], ['RS', 'Mostrar probabilidades do pacote']]),
  render(d) {
    const ci = d.mine ? 0 : UI.cat[d.id] ?? d.start ?? 0, packs = catPacks(d, ci), focus = d.mine ? 0 : d.cats[ci].focus || 0;
    return `<ul class="cats">${d.cats.map((c, i) => `<li class="cat nav stg ${i === ci ? 'sel' : ''}" data-id="c${i}" data-cat="${i}">${esc(c.name)}${d.mine ? ` (${S.myPacks.length})` : ''}</li>`).join('')}</ul>
      <div class="pk-head stg" data-head></div>
      <div class="pk-view"><div class="pk-track" data-carousel="start" data-pad="14">${packsHTML(packs, d.mine, focus)}</div></div><div class="car-next pk-arrow"></div>`;
  },
  mount(page, d) {
    const ci = d.mine ? 0 : UI.cat[d.id] ?? d.start ?? 0, packs = catPacks(d, ci);
    setPackHead(packs[d.mine ? 0 : d.cats[ci].focus || 0] || packs[0], d.mine);
  },
  onFocus(el, d) {
    if (el.dataset.cat != null) {
      const ci = +el.dataset.cat;
      if (!d.mine && (UI.cat[d.id] ?? d.start ?? 0) !== ci) {
        UI.cat[d.id] = ci;
        $$('.cat', UI.page).forEach(c => c.classList.toggle('sel', +c.dataset.cat === ci));
        const tr = $('.pk-track', UI.page), cat = d.cats[ci];
        tr.innerHTML = packsHTML(cat.packs, false, cat.focus || 0); tr.dataset.x = 0; tr.style.transition = 'none'; tr.style.transform = ''; void tr.offsetWidth; tr.style.transition = '';
        restart(tr, 'swap');
        setPackHead(cat.packs[cat.focus || 0]);
      }
    } else if (el.dataset.pack) {
      setPackHead(el.dataset.pack, d.mine);
      $$('.pk-eye', UI.page).forEach(e => e.remove());
      if (!d.mine) $('.pk-card', el).insertAdjacentHTML('beforeend', `<span class="pk-eye">${ICON.eye}</span>`);
    }
  },
  onSelect(el, d) {
    if (el.dataset.cat != null) { const def = $('.pk[data-default]', UI.page) || $('.pk', UI.page); setFocus(def); return; }
    if (!el.dataset.pack) return;
    if (d.mine) { S.myPacks.splice(+el.dataset.i, 1); save(); openPack(el.dataset.pack); refreshPage(); return; }
    packPreview(el.dataset.pack);
  },
  onButton(b, el, d) {
    const id = el?.dataset.pack || $('[data-head]', UI.page)?.dataset.pack;
    if (b === 'X' && id) packPreview(id);
    if (b === 'RS' && id) packDetails(id, true);
    if (b === 'MENU') { helpOverlay(); return true; }
    return false;
  },
};
/* Prévia do pacote: grade com o conteúdo sorteado + "Obter pacote" */
function packPreview(id) {
  const p = PACKS[id];
  if (p.players === false) { buyPack(id); return; }
  const got = rollPack(p).slice(0, 10);
  openOverlay({
    cls: 'pv-ov', hints: [['A', 'Obter pacote'], ['B', 'Sair'], ['Y', 'Probabilidades']],
    html: `<div class="pp-top">${ICON.clock}<span>Nova prévia de pacote em: 23 Horas 59 Min</span></div><div class="ov-title big">${esc(p.name)}</div>
      <div class="pp-box"><div class="pp-head"><span class="btnlike nav" data-id="buy" data-default>${glyph('A')}Obter pacote</span><span class="pp-price">${priceHTML(p)}</span></div>
      <div class="pp-grid">${got.map((x, i) => `<div class="pp-it nav" data-id="it${i}">${playerCard(x, 116)}</div>`).join('')}</div></div>`,
    onSelect() { closeOverlay(); buyPack(id); },
    onButton(b) { if (b === 'Y') { closeOverlay(); packDetails(id, true); } },
  });
}

/* ----- showcase (Estádio) ----- */
function customCard(key) {
  const c = CUSTOM[key], opt = c.options[S.custom[key]] || c.options[0];
  const art = {
    ball: () => `<div style="width:78%">${ballSVG(opt.h)}</div>`,
    home: () => carSVG(opt.h), away: () => carSVG(opt.h),
    arena: () => arenaMini(opt.h),
    goal: () => `<div class="cc-goal" style="--h:${opt.h}"><i></i><i></i><i></i></div>`,
    banner: () => `<div style="width:58%">${crestSVG(opt.h)}</div>`,
  }[key]();
  return `<div class="cc nav" data-id="${key}" data-key="${key}" ${key === 'arena' ? 'data-default' : ''}><div class="cc-art">${art}</div><div class="cc-name">${esc(opt.name)}</div><div class="cc-sub">${c.label}</div></div>`;
}
function promoHTML(i) {
  const pr = PROMOS[i];
  return `<div class="sp-t">${esc(pr.title)}</div><div class="sp-d">${esc(pr.desc)}</div>
    <div class="sp-cards">${pr.ids.map(id => playerCard(id, 96, { owned: true })).join('')}</div>`;
}
LAYOUTS.showcase = {
  hints: H_SEL,
  render(d) {
    const est = new Date(S.created).toLocaleString('pt-BR', { month: 'short', year: 'numeric' });
    const conf = Array.from({ length: 26 }, () => `<i style="left:${(Math.random() * 100).toFixed(1)}%;top:${(Math.random() * 30).toFixed(1)}%;animation-delay:${(-Math.random() * 6).toFixed(2)}s;background:hsl(${120 + Math.random() * 60} 90% 65%)"></i>`).join('');
    return `<div class="sc-panel stg"><div class="sc-confetti">${conf}</div>
        <div class="sc-title">${esc(d.title)}</div><div class="sc-sub">${esc(d.sub)}</div>
        <div class="sc-meta">Fund. ${est}<br>V-E-D: ${S.record.join('-')}</div>
        <div class="sc-view"><div class="sc-track" data-carousel="center" data-anchor="640">${CUSTOM_ORDER.map(customCard).join('')}</div></div></div>
      <div class="sc-promo stg"><div class="sp-body" data-promo>${promoHTML(UI.promo || 0)}</div>
        <div class="sp-pager">${glyph('RS')}<span class="dots">${PROMOS.map((_, i) => `<i class="${i === (UI.promo || 0) ? 'on' : ''}"></i>`).join('')}</span></div></div>
      <div class="pill stg" data-btn="Y" style="left:${178 + 1003 / 2}px">${glyph('Y')}<span>Entrar no estádio</span></div>`;
  },
  mount(page) {
    const t = setInterval(() => LAYOUTS.showcase.nextPromo(page), 7000);
    UI.cleanups.push(() => clearInterval(t));
  },
  nextPromo(page) {
    UI.promo = ((UI.promo || 0) + 1) % PROMOS.length;
    const b = $('[data-promo]', page); if (!b) return;
    b.innerHTML = promoHTML(UI.promo); restart(b, 'swap');
    $$('.sp-pager .dots i', page).forEach((d, i) => d.classList.toggle('on', i === UI.promo));
  },
  onSelect(el) {
    const key = el.dataset.key, c = CUSTOM[key];
    pickList({ title: c.label, sub: 'Escolha um item para equipar', current: S.custom[key], options: c.options.map((o, i) => ({ value: i, label: o.name })),
      onPick: v => { S.custom[key] = v; save(); refreshPage(); if (key === 'banner') renderWallet(); emit('customise', { key, value: c.options[v].name }); } });
  },
  onButton(b) {
    if (b === 'RS') LAYOUTS.showcase.nextPromo(UI.page);
    if (b === 'Y') { emit('enter-arena', { custom: { ...S.custom } }); toast('Entrando no estádio…'); }
  },
};

/* ----- lineup (Clube > Elenco) ----- */
function plPanel(p0) {
  const p = eff(p0);
  return `<div class="pl-av" style="--h:${p.hue}">${carSVG(p.hue)}</div><div class="pl-n">${esc(p.name)}</div><div class="pl-r">${ROLES[p.role]}</div>
    <div class="pl-st">${STAT_KEYS.map(k => `<div><b>${p.s[k]}</b><span>${STAT_NAME[k].toUpperCase().slice(0, 3)}</span></div>`).join('')}</div>`;
}
LAYOUTS.lineup = {
  hints: () => [['A', 'Trocar'], ['B', 'Voltar'], ['X', 'Ações'], ['Y', 'Pesquisar']],
  render() {
    const { ps, per, link, total } = chemistry();
    const center = i => [SLOT_POS[i][0] + 80, SLOT_POS[i][1] + 114];
    const col = n => (n >= 2 ? '#36e07a' : n === 1 ? '#ffb13d' : '#ff4d5e');
    const pairs = [[0, 1], [1, 2], [0, 2]];
    const bench = S.club.map(c => P(c.id)).filter(p => !S.lineup.includes(p.id)).sort((a, b) => b.rating - a.rating).slice(0, 9);
    return `${typeof renderRocketArenaPitchSVG === 'function' ? renderRocketArenaPitchSVG({ className: 'pitch stg', idPrefix: 'rlp-fb' }) : ''}
      <svg class="chem-lines" viewBox="0 0 1920 1080">${pairs.map(([a, b]) => { const [x1, y1] = center(a), [x2, y2] = center(b), c = col(link(ps[a], ps[b])); return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${c}" style="color:${c}" opacity=".8"/>`; }).join('')}</svg>
      ${ps.map((p, i) => `<div class="slot nav stg" style="left:${SLOT_POS[i][0]}px;top:${SLOT_POS[i][1]}px;--chem:${col(per[i])}" data-id="s${i}" data-slot="${i}" ${i === 0 ? 'data-default' : ''}>${playerCard(p, 160)}<span class="slot-role">${ROLE_ABBR[SLOT_ROLE[i]]}<i>◆ ${per[i]}</i></span></div>`).join('')}
      <div class="formation stg">1-1-1</div>
      <div class="sq-panel stg"><div class="sq-name">${UT.profile?.club ? clubCrestSVG(UT.profile.club) : crestSVG(CUSTOM.banner.options[S.custom.banner]?.h || 195)}<div><b>${esc(S.clubName)}</b><span class="pva-stars">★★★★★</span><span>Classif. ${squadRating()}</span></div></div>
        <div class="sq-row"><span>Entrosamento total</span><b>${total * 11}/33</b></div><div class="sq-bar"><i style="width:${(total / 9 * 100).toFixed(0)}%"></i></div>
        <div class="sq-h">Reservas</div><div class="bench">${bench.map(p => `<div><b>${p.rating}</b><span>${esc(p.name)}</span><em>${ROLE_ABBR[p.role]}</em></div>`).join('')}</div></div>
      <div class="pl-panel stg" data-pl>${plPanel(ps[0])}</div>
      <div class="bench-row stg">${bench.map(p => `<div class="bc">${playerCard(p, 92)}</div>`).join('')}</div>`;
  },
  onFocus(el) {
    if (el.dataset.slot == null) return;
    const pl = $('[data-pl]', UI.page); pl.innerHTML = plPanel(PMAP[S.lineup[+el.dataset.slot]]); restart(pl, 'swap');
  },
  onSelect(el) {
    const i = +el.dataset.slot;
    const opts = S.club.map(c => P(c.id)).filter(p => !S.lineup.includes(p.id)).sort((a, b) => b.rating - a.rating);
    if (!opts.length) { toast('Nenhum reserva disponível'); return; }
    pickList({ title: `Trocar ${ROLES[SLOT_ROLE[i]]}`, sub: `Atual: ${PMAP[S.lineup[i]].name}`, current: null,
      options: opts.map(p => ({ value: p.id, label: `${p.rating}  ${p.name}`, meta: `${ROLE_ABBR[p.role]} · ${p.team}` })),
      onPick: id => { S.lineup[i] = id; save(); sfx('snap'); refreshPage(); emit('lineup', { lineup: S.lineup.slice() }); } });
  },
  onButton(b, el) {
    if (b === 'X' && el?.dataset.slot != null) playerDetail(PMAP[S.lineup[+el.dataset.slot]]);
    if (b === 'Y') go('sec:elenco/clube');
  },
};

/* ----- events (Objetivos) ----- */
const claimKey = (ev, i) => `${ev.id}:${i}`;
function evDetail(ev) {
  return `<div class="ev-dh"><h3>${esc(ev.name)}</h3><span>${ICON.clock}Termina em: ${esc(ev.ends)}</span></div>
    <div class="ev-objs">${ev.objectives.map((o, i) => {
      const done = o.p[0] >= o.p[1], got = S.claimed[claimKey(ev, i)];
      return `<div class="ev-o nav ${got ? 'got' : done ? 'ready' : ''}" data-id="o${i}" data-o="${i}">
        <div class="ev-ot"><b>${esc(o.t)}</b><div class="ev-bar"><i style="width:${Math.min(100, o.p[0] / o.p[1] * 100).toFixed(0)}%"></i></div><span>${o.p[0]} / ${o.p[1]}</span></div>
        <div class="ev-rw">${rewardArt(o.reward, 46)}<span>${esc(rewardLabel(o.reward))}</span></div>
        <div class="ev-st">${got ? `${ICON.check}Resgatado` : done ? 'Resgatar' : ''}</div></div>`;
    }).join('')}</div>`;
}
LAYOUTS.events = {
  hints: () => [['A', 'Selecionar'], ['B', 'Voltar'], ['Y', 'Resgatar tudo']],
  list: d => EVENTS.filter(e => e.cat === d.cat),
  render(d) {
    const evs = this.list(d), sel = UI.evSel[d.cat] || evs[0].id, ev = evs.find(e => e.id === sel) || evs[0];
    return `<div class="ev-list">${evs.map(e => {
      const n = e.objectives.length, c = e.objectives.filter((o, i) => S.claimed[claimKey(e, i)]).length;
      return `<div class="ev-it nav stg ${e.id === ev.id ? 'sel' : ''}" data-id="e-${e.id}" data-ev="${e.id}" ${e.id === ev.id ? 'data-default' : ''} style="--h:${e.hue}">
        <small>${esc(e.sub)}</small><b>${esc(e.name)}</b><span>${c}/${n} concluídos</span><div class="ev-bar"><i style="width:${(c / n * 100).toFixed(0)}%"></i></div></div>`;
    }).join('')}</div>
      <div class="ev-detail stg" data-evd style="--h:${ev.hue}">${evDetail(ev)}</div>`;
  },
  onFocus(el, d) {
    if (!el.dataset.ev || UI.evSel[d.cat] === el.dataset.ev) return;
    UI.evSel[d.cat] = el.dataset.ev;
    const ev = EVENTS.find(e => e.id === el.dataset.ev);
    $$('.ev-it', UI.page).forEach(x => x.classList.toggle('sel', x === el));
    const box = $('[data-evd]', UI.page); box.style.setProperty('--h', ev.hue); box.innerHTML = evDetail(ev); restart(box, 'swap');
  },
  claim(ev, i) {
    const o = ev.objectives[i], k = claimKey(ev, i);
    if (S.claimed[k] || o.p[0] < o.p[1]) return false;
    S.claimed[k] = 1; grant(o.reward); return true;
  },
  onSelect(el, d) {
    if (el.dataset.ev) { const o = $('.ev-o', UI.page); if (o) setFocus(o); return; }
    const ev = EVENTS.find(e => e.id === UI.evSel[d.cat]) || this.list(d)[0], i = +el.dataset.o;
    if (this.claim(ev, i)) refreshPage();
    else toast(S.claimed[claimKey(ev, i)] ? 'Recompensa já resgatada' : 'Conclua o objetivo para resgatar');
  },
  onButton(b, el, d) {
    if (b !== 'Y') return;
    let n = 0; this.list(d).forEach(ev => ev.objectives.forEach((o, i) => { if (this.claim(ev, i)) n++; }));
    if (n) refreshPage(); else toast('Nenhuma recompensa para resgatar');
  },
};

/* ----- season (Progresso da temporada) ----- */
LAYOUTS.season = {
  hints: () => [['A', 'Resgatar'], ['B', 'Voltar'], ['Y', 'Resgatar tudo']],
  render() {
    const s = S.season;
    return `<div class="ptitle stg"><h2>Progresso da temporada</h2><p>Temporada 1 · Termina em 27 Dias</p></div>
      <div class="ss-head stg"><div class="ss-lv"><small>Nível</small><b>${s.level}</b></div><div class="ss-xp"><div class="ss-bar"><i style="width:${s.xp / 10}%"></i></div><span>${fmt(s.xp)} / 1.000 PT</span></div></div>
      <div class="ss-view"><div class="ss-track" data-carousel="start" data-pad="40">${SEASON.map(x => {
        const got = s.claimed.includes(x.lv), can = x.lv <= s.level && !got;
        return `<div class="ss-it nav ${got ? 'got' : can ? 'ready' : 'locked'}" data-id="l${x.lv}" data-lv="${x.lv}" ${x.lv === Math.min(s.level, 30) ? 'data-default' : ''}>
          <div class="ss-n">${x.lv}</div><div class="ss-art">${rewardArt(x.reward, 84)}</div><div class="ss-l">${esc(rewardLabel(x.reward))}</div>
          <div class="ss-st">${got ? `${ICON.check}Resgatado` : can ? 'Resgatar' : `${ICON.lock}Nível ${x.lv}`}</div></div>`;
      }).join('')}</div></div><div class="car-next ss-arrow"></div>`;
  },
  claim(lv) {
    const x = SEASON[lv - 1];
    if (S.season.claimed.includes(lv) || lv > S.season.level) return false;
    S.season.claimed.push(lv); grant(x.reward); return true;
  },
  onSelect(el) {
    const lv = +el.dataset.lv;
    if (this.claim(lv)) refreshPage();
    else toast(lv > S.season.level ? `Chegue ao nível ${lv} para liberar` : 'Recompensa já resgatada');
  },
  onButton(b) {
    if (b !== 'Y') return;
    let n = 0; for (let lv = 1; lv <= S.season.level; lv++) if (this.claim(lv)) n++;
    if (n) refreshPage(); else toast('Nenhuma recompensa para resgatar');
  },
};

/* ----- sbc (DME): carrossel de cartões altos ----- */
LAYOUTS.sbc = {
  hints: () => [['A', 'Selecionar'], ['B', 'Voltar'], ['X', 'Detalhar recompensa'], ['Y', 'Marcar como favorito']],
  render(d) {
    const list = SBCS.filter(s => !d.cat || s.cat === d.cat);
    return `<div class="sb-view"><div class="sb-track" data-carousel="start" data-pad="20">${list.map((s, i) => {
      const done = S.sbcDone[s.id] || 0, total = s.steps || 1, left = sbcLeft(s), fav = S.claimed['fav:' + s.id];
      return `<div class="sb nav stg ${left <= 0 ? 'done' : ''}" data-id="${s.id}" data-sbc="${s.id}" ${i === 0 ? 'data-default' : ''}>
        <div class="sb-h"><b>${esc(s.name)}</b>${fav ? '<i class="fav">★</i>' : ''}</div>
        <div class="sb-art">${sbcBadge(s)}</div>
        <div class="sb-mid">${s.badge === 'pack' ? `<span>${esc(rewardLabel(s.reward))}</span>` : s.repeat > 1 ? `<span>${ICON.repeat}Repetível</span>` : `<span>${ICON.clock}${s.expires === 'Nunca' ? 'Sem prazo' : esc(s.expires)}</span>`}</div>
        <div class="sb-f"><span>${left <= 0 ? 'Concluído' : `${Math.min(done, total)}/${total} Completo`}</span><div class="sb-bar"><i style="width:${Math.min(100, done / total * 100)}%"></i></div></div></div>`;
    }).join('')}</div></div><div class="car-next sb-arrow"></div>`;
  },
  onSelect(el) {
    const s = SBCS.find(x => x.id === el.dataset.sbc); if (!s) return;
    if (sbcLeft(s) <= 0) { toast('Desafio já concluído'); return; }
    sbcDetail(s);
  },
  onButton(b, el) {
    const s = SBCS.find(x => x.id === el?.dataset.sbc); if (!s) return;
    if (b === 'X') infoBox('Recompensa', `<div class="cf-row">${rewardArt(s.reward, 110)}<div class="ov-body"><b>${esc(rewardLabel(s.reward))}</b><br>${esc(s.desc)}<br>Prazo: ${esc(s.expires)}${s.repeat > 1 ? ` · Repetível (${sbcLeft(s)} restantes)` : ''}</div></div>`, 'confirm');
    if (b === 'Y') { const k = 'fav:' + s.id; S.claimed[k] = S.claimed[k] ? 0 : 1; save(); refreshPage(); toast(S.claimed[k] ? 'Marcado como favorito' : 'Removido dos favoritos'); }
  },
};

/* ----- trades (Lista / Alvos de transferências) ----- */
const SELL_MS = 20000, EXPIRE_MS = 60000;
function tradeStatus(t) {
  const el = Date.now() - t.at;
  if (t.sells && el >= SELL_MS) return { k: 'sold', l: 'Vendido' };
  if (el >= EXPIRE_MS) return { k: 'exp', l: 'Expirado' };
  const left = Math.ceil(((t.sells ? SELL_MS : EXPIRE_MS) - el) / 1000);
  return { k: 'act', l: `Ativo · ${left}s` };
}
LAYOUTS.trades = {
  hints: d => (d.kind === 'list' ? [['A', 'Selecionar'], ['B', 'Voltar'], ['Y', 'Limpar vendidos']] : [['A', 'Comprar agora'], ['B', 'Voltar'], ['X', 'Remover alvo']]),
  render(d) {
    if (d.kind === 'targets') {
      const ps = S.targets.map(id => resolveRlcsCard(id)).filter(Boolean);
      return `<div class="ptitle stg"><h2>Alvos de transferências</h2><p>${ps.length} jogador${ps.length === 1 ? '' : 'es'} observado${ps.length === 1 ? '' : 's'}</p></div>
        <div class="tr-grid">${ps.length ? ps.map((p, i) => `<div class="tr-it nav stg" data-id="${esc(p.id)}" data-p="${esc(p.id)}" ${i === 0 ? 'data-default' : ''}>${playerCard(p, 160, { owned: true })}<div class="price">${(typeof findOwnedBot === 'function' && findOwnedBot(p.id)) ? '<span style="color:var(--cyan)">No clube</span>' : `${ICON.coin}${fmt(p.marketPrice || p.price || 2000)}`}</div></div>`).join('')
          : '<div class="empty">Nenhum alvo. Adicione jogadores pelo Mercado de transferências.</div>'}</div>`;
    }
    return `<div class="ptitle stg"><h2>Lista de transferências</h2><p>${S.tradeList.length} anúncio${S.tradeList.length === 1 ? '' : 's'}</p></div>
      <div class="tr-grid">${S.tradeList.length ? S.tradeList.map((t, i) => { const st = tradeStatus(t); return `<div class="tr-it nav stg" data-id="t${t.at}" data-t="${i}">${playerCard(t.id, 160, { owned: true })}<div class="price">${ICON.coin}${fmt(t.price)}</div><div class="tr-st ${st.k}" data-st="${i}">${st.l}</div></div>`; }).join('')
        : '<div class="empty">Nenhum atleta anunciado no momento.</div>'}</div>`;
  },
  mount(page, d) {
    if (d.kind !== 'list') return;
    const t = setInterval(() => S.tradeList.forEach((x, i) => { const el = $(`[data-st="${i}"]`, page); if (el) { const st = tradeStatus(x); el.className = `tr-st ${st.k}`; el.textContent = st.l; } }), 1000);
    UI.cleanups.push(() => clearInterval(t));
  },
  collect(i) {
    const t = S.tradeList[i], p = resolveRlcsCard(t.id), net = Math.round(t.price * 0.95);
    S.tradeList.splice(i, 1); S.coins += net; save(); tweenWallet(); emit('player-sold', { player: t.id, coins: net });
    return `${p?.name || 'Jogador'} vendido por ${fmt(net)} moedas (taxa de 5%)`;
  },
  onSelect(el, d) {
    if (d.kind === 'targets') { buyPlayer(el.dataset.p); return; }
    const i = +el.dataset.t, t = S.tradeList[i], st = tradeStatus(t), p = resolveRlcsCard(t.id);
    if (st.k === 'sold') { toast(this.collect(i)); refreshPage(); }
    else if (st.k === 'exp') confirmBox({ title: 'Anúncio expirado', body: `<div class="ov-sub">${esc(p?.name || 'Jogador')} não foi vendido.</div>`, buttons: [
      { label: 'Anunciar novamente', run: () => { t.at = Date.now(); t.sells = Math.random() < 0.7; save(); refreshPage(); } },
      { label: 'Enviar ao clube', run: () => { S.tradeList.splice(i, 1); save(); refreshPage(); toast(`${p?.name || 'Jogador'} voltou ao clube`); } },
      { label: 'Cancelar' }] });
    else toast('Aguardando um comprador…');
  },
  onButton(b, el, d) {
    if (d.kind === 'targets' && b === 'X' && el?.dataset.p) { S.targets = S.targets.filter(x => x !== el.dataset.p); save(); refreshPage(); toast('Alvo removido'); }
    if (d.kind === 'list' && b === 'Y') {
      let n = 0; for (let i = S.tradeList.length - 1; i >= 0; i--) if (tradeStatus(S.tradeList[i]).k === 'sold') { this.collect(i); n++; }
      if (n) { refreshPage(); toast(`${n} venda${n === 1 ? '' : 's'} recebida${n === 1 ? '' : 's'}`); } else toast('Nenhum atleta vendido');
    }
  },
};

/* ----- evos (Evoluções — Limites realistas estilo EA SPORTS FC 26 UT, sem chegar a 99) ----- */
const EVO_STAT_NAMES = { atk: 'Ataque', def: 'Defesa', ctl: 'Controle', pos: 'Posicionamento', con: 'Consistência', rct: 'Reação' };
const EVO_DONE_KEY = 'rlut-evos-done-v1';
function loadEvoDoneMap() {
  try { return JSON.parse(localStorage.getItem(EVO_DONE_KEY) || '{}') || {}; } catch { return {}; }
}
function markEvoDone(evoId, pid) {
  const m = loadEvoDoneMap();
  m[evoId] = { pid, doneAt: Date.now() };
  try { localStorage.setItem(EVO_DONE_KEY, JSON.stringify(m)); } catch { /* ignore */ }
}
function isEvoDone(evoId) {
  return Boolean(loadEvoDoneMap()[evoId]);
}
function evoMax(p, e) {
  if (!p) return null;
  const baseOvr = Number(p.overall || 65);
  const cap = Math.min(92, Number(e.max || 88));
  const maxGain = Math.min(5, Number(e.maxGain || 4));
  const statCap = Math.min(93, cap + 2);
  const baseStats = p.stats || { atk: p.atk || 65, def: p.def || 65, ctl: p.ctl || 65, pos: p.pos || 65, con: p.con || 65, rct: p.rct || 65 };
  const s = { ...baseStats };
  for (const k in e.ups) s[k] = Math.min(statCap, Number(s[k] || 65) + Number(e.ups[k] || 0));
  const vals = Object.values(s);
  const avg = Math.round(vals.reduce((a, b) => a + b, 0) / vals.length);
  const nextOvr = Math.max(baseOvr, Math.min(cap, baseOvr + maxGain, Math.max(avg, baseOvr + Math.min(maxGain, e.levels))));
  const nextRar = rlcsRarityForOverall(nextOvr);
  const curTier = SBC_RAR_TIER[p.rarity_id] || 1;
  const useNext = nextRar.tier > curTier;
  return {
    ...p,
    overall: nextOvr,
    stats: s,
    atk: s.atk, def: s.def, ctl: s.ctl, pos: s.pos, con: s.con, rct: s.rct,
    rarity_id: useNext ? nextRar.id : p.rarity_id,
    rarity_accent: useNext ? nextRar.accent : p.rarity_accent,
    rarity_glow: useNext ? nextRar.glow : p.rarity_glow,
  };
}
const evoEligible = e => {
  if (isEvoDone(e.id)) return [];
  const maxReq = +(e.reqs.find(r => r[0] === 'Geral')?.[1]?.replace(/\D/g, '') || 84);
  const pos = e.reqs.find(r => r[0] === 'Posição')?.[1];
  const inv = typeof UT_CARDS !== 'undefined' ? (UT_CARDS.inventory || []) : [];
  return inv
    .filter(p => Number(p.overall || 0) <= maxReq && Number(p.overall || 0) < Number(e.max || 88) && (!pos || (p.position || 'ATA') === pos) && !S.evoActive.some(a => a.pid === p.id))
    .sort((a, b) => b.overall - a.overall);
};
function evoDetail(e) {
  const ex = resolveRlcsCard(e.ex) || (typeof UT_CARDS !== 'undefined' ? UT_CARDS.catalog[0] : null);
  const exStats = ex?.stats || { atk: ex?.atk || 70, def: ex?.def || 70, ctl: ex?.ctl || 70, pos: ex?.pos || 70, con: ex?.con || 70, rct: ex?.rct || 70 };
  const done = isEvoDone(e.id);
  const eligCount = evoEligible(e).length;
  const statCap = Math.min(93, Number(e.max || 88) + 2);
  return `<h2 class="evo-t">${esc(e.name)} ${done ? '<span style="font-size:18px;color:#36e07a;margin-left:10px">✓ CONCLUÍDA</span>' : ''}</h2><p class="evo-d">${esc(e.desc)}</p>
    <div class="evo-box"><div class="evo-sum"><h4>Resumo</h4><small>Melhorias (com teto FC 26)</small>${Object.entries(e.ups).map(([k, v]) => `<div><span>${esc(EVO_STAT_NAMES[k] || k.toUpperCase())}</span><b>+${v}</b><em>${Math.min(statCap, Number(exStats[k] || 70) + v)}</em></div>`).join('')}
        <small>Níveis · Limite OVR</small><div><b>${e.levels} níveis · Máx. GER ${e.max} (+${e.maxGain || 4})</b></div><p>${done ? 'Esta evolução já foi utilizada neste clube (1 uso por evolução).' : `${eligCount} jogador${eligCount === 1 ? '' : 'es'} do seu clube elegível${eligCount === 1 ? '' : 'is'}`}</p></div>
      <div class="evo-cards"><div>${playerCard(ex, 152, { owned: true })}<span>${esc(ex?.name || 'Exemplo')} (Base)</span></div><i class="evo-arr"></i><div>${playerCard(evoMax(ex, e), 152, { owned: true })}<span>Limite da Evolução<br>Máx. GER ${e.max}</span></div></div></div>
    <div class="evo-req"><h4>Requisitos do jogador</h4><small>Selecione 1 jogador do seu clube que atenda aos limites estilo FC 26</small>${e.reqs.map(([k, v]) => `<div><i></i><span>${esc(k)}:</span><b>${esc(v)}</b></div>`).join('')}<div><i></i><span>Usos permitidos:</span><b>1 por clube</b></div></div>`;
}
LAYOUTS.evos = {
  hints: d => (d.kind === 'active' ? [['A', 'Concluir nível (+OVR)'], ['B', 'Voltar']] : [['A', 'Selecionar jogador'], ['B', 'Voltar'], ['MENU', 'Ajuda']]),
  render(d) {
    if (d.kind === 'active') {
      const list = S.evoActive.filter(a => resolveRlcsCard(a.pid) && EVOS.some(x => x.id === a.evo));
      return `<div class="ptitle stg"><h2>Evoluções em andamento</h2><p>${list.length} de 5 espaços em uso · Limite estrito por nível (estilo FC 26)</p></div>
        <div class="tr-grid">${list.length ? list.map((a, i) => {
          const e = EVOS.find(x => x.id === a.evo);
          const p = resolveRlcsCard(a.pid);
          return `<div class="tr-it evo-a nav stg" data-id="a${i}" data-a="${i}" ${i === 0 ? 'data-default' : ''}>${playerCard(p, 160, { owned: true })}<div class="evo-an">${esc(e.name)}</div><div class="evo-lv">Nível ${a.lvl} de ${e.levels} · GER ${p.overall} (Máx. ${e.max})</div><div class="sb-bar"><i style="width:${(a.lvl / e.levels * 100).toFixed(0)}%"></i></div></div>`;
        }).join('')
          : '<div class="empty">Nenhuma evolução ativa. Escolha uma evolução na aba Disponíveis.</div>'}</div>`;
    }
    const sel = UI.mode.evo || EVOS[0].id, e = EVOS.find(x => x.id === sel) || EVOS[0];
    return `<div class="evo-list">${EVOS.map(x => {
      const done = isEvoDone(x.id);
      return `<div class="evo-it nav stg ${x.id === e.id ? 'sel' : ''} ${done ? 'is-done' : ''}" data-id="${x.id}" data-evo="${x.id}" ${x.id === e.id ? 'data-default' : ''}><b>${esc(x.name)}</b><span>${done ? '✓ Concluída (1/1)' : `Máx. +${x.maxGain || 4} GER · Teto ${x.max}`}</span></div>`;
    }).join('')}</div>
      <div class="evo-main stg" data-evo-main>${evoDetail(e)}</div>
      <div class="pill evo-pill stg" data-btn="A">${glyph('A')}<span>${isEvoDone(e.id) ? 'Evolução já concluída' : 'Selecione 1 jogador para evoluir'}</span></div>`;
  },
  onFocus(el) {
    if (!el.dataset.evo || UI.mode.evo === el.dataset.evo) return;
    UI.mode.evo = el.dataset.evo;
    $$('.evo-it', UI.page).forEach(x => x.classList.toggle('sel', x === el));
    const evObj = EVOS.find(x => x.id === el.dataset.evo);
    const m = $('[data-evo-main]', UI.page); m.innerHTML = evoDetail(evObj); restart(m, 'swap');
    const pillSp = $('.evo-pill span', UI.page);
    if (pillSp && evObj) pillSp.textContent = isEvoDone(evObj.id) ? 'Evolução já concluída' : 'Selecione 1 jogador para evoluir';
  },
  async onSelect(el, d) {
    if (d.kind === 'active') {
      const i = +el.dataset.a, a = S.evoActive[i];
      if (!a) return;
      const e = EVOS.find(x => x.id === a.evo), p = resolveRlcsCard(a.pid);
      if (!e || !p) return;
      const targetCap = Math.min(Number(e.max || 88), Number(a.startOvr || p.overall) + Number(e.maxGain || 4));
      const statDeltas = {};
      for (const k in e.ups) statDeltas[k] = Math.max(1, Math.round(e.ups[k] / e.levels));
      if (window.rlutAPI?.cards?.applyEvolution) {
        const res = await window.rlutAPI.cards.applyEvolution({
          botCardId: a.pid,
          statDeltas,
          overallDelta: 1,
          maxOverall: targetCap,
        });
        if (!res?.ok) { sfx('error'); toast(res?.error || 'Falha ao aplicar evolução'); return; }
        if (res.profile && typeof hydrateStateFromProfile === 'function') hydrateStateFromProfile(res.profile);
        if (res.utCards && typeof applyCardsState === 'function') applyCardsState(res.utCards);
        if (typeof refreshSquadsState === 'function') await refreshSquadsState();
        a.lvl++;
        if (a.lvl >= e.levels || Number(res.newOverall) >= targetCap) {
          markEvoDone(e.id, a.pid);
          S.evoActive.splice(i, 1);
          toast(`${p.name} concluiu ${e.name}! Novo GER: ${res.newOverall} (Teto ${targetCap})`);
        } else {
          toast(`${p.name} subiu para Nível ${a.lvl}/${e.levels} (GER ${res.oldOverall} → ${res.newOverall})`);
        }
        save(); sfx('snap'); refreshPage(); emit('evolution', { player: a.pid, evo: e.id, level: a.lvl, newOverall: res.newOverall });
        return;
      }
      a.lvl++;
      if (a.lvl >= e.levels) { markEvoDone(e.id, a.pid); S.evoActive.splice(i, 1); }
      save(); refreshPage();
      return;
    }
    const e = EVOS.find(x => x.id === el.dataset.evo); if (!e) return;
    if (isEvoDone(e.id)) { sfx('error'); toast('Esta evolução já foi concluída (limite de 1 uso, igual ao FC 26)'); return; }
    if (S.evoActive.length >= 5) { sfx('error'); toast('Todos os 5 espaços de evolução estão em uso'); return; }
    const opts = evoEligible(e);
    if (!opts.length) { sfx('error'); toast(`Nenhum jogador do seu clube atende aos requisitos (Máx. GER ${e.reqs[0]?.[1] || e.max})`); return; }
    pickList({
      title: e.name,
      sub: `Selecione 1 jogador elegível · Limite até GER ${e.max} (+${e.maxGain || 4})`,
      current: null,
      options: opts.map(p => ({ value: p.id, label: `${p.overall}  ${p.name}`, meta: `${p.position || 'ATA'} · ${p.teamName || 'RLCS'} · ${p.rarity_name}` })),
      onPick: pid => {
        const chosen = resolveRlcsCard(pid);
        confirmBox({
          title: 'Ativar Evolução (Uso Único)',
          body: `<div class="cf-row">${playerCard(chosen, 152, { owned: true })}<i class="evo-arr"></i>${playerCard(evoMax(chosen, e), 152, { owned: true })}</div>
            <p class="ov-sub" style="text-align:center;margin-top:12px">Limite desta evolução: até GER ${Math.min(e.max, Number(chosen.overall) + (e.maxGain || 4))} · 1 uso por clube</p>`,
          buttons: [
            { label: 'Ativar Evolução', run: () => { S.evoActive.push({ evo: e.id, pid, lvl: 0, startOvr: Number(chosen.overall || 65) }); save(); sfx('snap'); toast(`${e.name} ativada para ${chosen.name}! Veja em "Em andamento".`); emit('evolution-start', { player: pid, evo: e.id }); } },
            { label: 'Cancelar' },
          ],
        });
      },
    });
  },
};

/* ----- settings (Opções) ----- */
LAYOUTS.settings = {
  hints: () => [['A', 'Alterar'], ['B', 'Voltar'], ['X', 'Restaurar padrão']],
  render(d) {
    return `<div class="ptitle stg"><h2>${esc(d.name)}</h2><p>Use esquerda / direita para alterar</p></div>
      <div class="set-list">${d.rows.map((r, i) => `<div class="set-row nav stg" data-id="${r.id}" data-r="${i}" ${i === 0 ? 'data-default' : ''}><span>${esc(r.label)}</span><em><i class="arr">‹</i><b>${esc(r.values[optIdx(r)])}</b><i class="arr">›</i></em></div>`).join('')}</div>`;
  },
  cyc(el, d, dir) {
    const r = d.rows[+el.dataset.r], n = r.values.length;
    S.settings[r.id] = (optIdx(r) + dir + n) % n; save(); sfx('tick');
    $('b', el).textContent = r.values[S.settings[r.id]]; restart($('b', el), 'bump');
    applySettings(); emit('setting', { id: r.id, value: r.values[S.settings[r.id]] });
  },
  onDir(dir, el, d) { if (el && (dir === 'left' || dir === 'right')) { this.cyc(el, d, dir === 'left' ? -1 : 1); return true; } return false; },
  onSelect(el, d) { this.cyc(el, d, 1); },
  onButton(b, el, d) { if (b === 'X') { d.rows.forEach(r => { delete S.settings[r.id]; }); save(); applySettings(); refreshPage(); toast('Padrões restaurados'); } },
};
function applySettings() {
  document.body.classList.toggle('no-blur', setting('blur') === 'Desativado');
  refreshGlyphs();
}

/* ----- rlconfig (Opções > Rocket League) ----- */
LAYOUTS.rlconfig = {
  hints: () => [['A', 'Selecionar / Alterar'], ['B', 'Voltar'], ['Y', 'Revalidar']],
  render() {
    const diag = RL.diagnostics;
    const val = diag?.validation;
    const inst = val?.installation;
    const cfg = diag?.config || { launchMethod: 'auto', customExecutablePath: '', minimizeOnLaunch: false };
    const st = RL.status;
    const sourceMap = { epic: 'Epic Games', steam: 'Steam', custom: 'Manual', detected_folder: 'Pasta local' };
    const statusBadge = st.status === 'running'
      ? `<span class="rl-badge run">Em execução · PID ${st.pid}</span>`
      : isGameBusy()
        ? `<span class="rl-badge busy">${esc(st.phaseMessage || 'Iniciando…')}</span>`
        : val?.ok
          ? '<span class="rl-badge ok">Instalação válida</span>'
          : '<span class="rl-badge err">Ação necessária</span>';
    const dllsOk = val?.checks ? (val.checks.missingDependencies.length === 0 ? 'Todas presentes' : `Faltando: ${val.checks.missingDependencies.join(', ')}`) : 'Aguardando verificação…';
    const errHtml = val && !val.ok && val.errors?.length
      ? `<div class="rl-warn err">${esc(val.errors[0].message)}</div>`
      : val?.warnings?.length
        ? `<div class="rl-warn">${esc(val.warnings[0])}</div>`
        : '';

    return `<div class="ptitle stg"><h2>Rocket League</h2><p>Configuração de executável, diagnóstico e logs de inicialização</p></div>
      <div class="rl-cfg">
        <div class="rl-card stg">
          <div class="rl-card-h"><b>Diagnóstico da instalação</b>${statusBadge}</div>
          <div class="rl-kv"><span>Origem</span><b>${esc(inst ? (sourceMap[inst.source] || inst.source) : 'Não detectado')}</b></div>
          <div class="rl-kv"><span>Executável</span><b class="mono">${esc(inst?.exePath || cfg.customExecutablePath || 'Não localizado')}</b></div>
          <div class="rl-kv"><span>Arquitetura / Versão</span><b>${esc(val?.checks?.architecture || '—')}${inst?.version ? ` · ${esc(inst.version)}` : ''}</b></div>
          <div class="rl-kv"><span>Dependências (DLLs)</span><b>${esc(dllsOk)}</b></div>
          <div class="rl-kv"><span>Método efetivo</span><b>${esc(val?.checks?.effectiveMethod || '—')}</b></div>
          <div class="rl-kv"><span>Última sessão</span><b>${st.lastSession ? `${esc(st.lastSession.modeName || 'Rocket League')} · ${formatDuration(st.lastSession.durationMs)}${st.lastSession.unexpected ? ' (encerramento inesperado)' : ''}` : 'Nenhuma nesta execução'}</b></div>
          ${errHtml}
        </div>
        <div class="rl-actions">
          <div class="set-row nav stg" data-id="offline" data-default><span>Modo Offline RLBot (sem EasyAntiCheat)</span><em><i class="arr">‹</i><b>${cfg.offlineNoEacMode !== false ? 'Ativado (Recomendado)' : 'Desativado (Online Epic)'}</b><i class="arr">›</i></em></div>
          <div class="set-row nav stg" data-id="bakkes"><span>Iniciar BakkesMod com o jogo offline</span><em><i class="arr">‹</i><b>${cfg.launchBakkesMod ? 'Ativado' : 'Desativado'}</b><i class="arr">›</i></em></div>
          <div class="set-row nav stg" data-id="method"><span>Método de inicialização (fallback)</span><em><i class="arr">‹</i><b>${esc(rlMethodLabel(cfg.launchMethod))}</b><i class="arr">›</i></em></div>
          <div class="set-row nav stg" data-id="minimize"><span>Minimizar launcher ao abrir o jogo</span><em><i class="arr">‹</i><b>${cfg.minimizeOnLaunch ? 'Ativado' : 'Desativado'}</b><i class="arr">›</i></em></div>
          <div class="set-row nav stg" data-id="browse"><span>Selecionar RocketLeague.exe manualmente…</span><em><b>${cfg.customExecutablePath ? 'Alterar' : 'Procurar'}</b></em></div>
          <div class="set-row nav stg ${cfg.customExecutablePath ? '' : 'disabled'}" data-id="reset"><span>Restaurar detecção automática</span><em><b>${cfg.customExecutablePath ? 'Ativo (manual)' : 'Automático'}</b></em></div>
          <div class="set-row nav stg" data-id="revalidate"><span>Revalidar arquivos e dependências</span><em><b>Verificar</b></em></div>
          <div class="set-row nav stg" data-id="logs"><span>Ver logs recentes do launcher</span><em><b>Abrir</b></em></div>
          <div class="set-row nav stg" data-id="logsdir"><span>Abrir pasta de logs no Windows Explorer</span><em><b>Pasta</b></em></div>
        </div>
      </div>`;
  },
  mount() {
    if (!RL.diagnostics) refreshDiagnostics();
  },
  async cycleMethod(dir) {
    if (!RL.api) return;
    const cur = RL.diagnostics?.config?.launchMethod || 'auto';
    const idx = RL_METHODS.findIndex(m => m.id === cur);
    const next = RL_METHODS[(idx + dir + RL_METHODS.length) % RL_METHODS.length].id;
    const res = await RL.api.setGameConfig({ launchMethod: next });
    RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
    sfx('tick');
    updateGameIndicators();
  },
  async toggleOffline() {
    if (!RL.api) return;
    const cur = RL.diagnostics?.config?.offlineNoEacMode !== false;
    const res = await RL.api.setGameConfig({ offlineNoEacMode: !cur });
    RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
    sfx('tick');
    updateGameIndicators();
  },
  async toggleBakkes() {
    if (!RL.api) return;
    const cur = Boolean(RL.diagnostics?.config?.launchBakkesMod);
    const res = await RL.api.setGameConfig({ launchBakkesMod: !cur });
    RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
    sfx('tick');
    updateGameIndicators();
  },
  async toggleMinimize() {
    if (!RL.api) return;
    const cur = Boolean(RL.diagnostics?.config?.minimizeOnLaunch);
    const res = await RL.api.setGameConfig({ minimizeOnLaunch: !cur });
    RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
    sfx('tick');
    updateGameIndicators();
  },
  onDir(dir, el) {
    if (!el || (dir !== 'left' && dir !== 'right')) return false;
    if (el.dataset.id === 'offline') { this.toggleOffline(); return true; }
    if (el.dataset.id === 'bakkes') { this.toggleBakkes(); return true; }
    if (el.dataset.id === 'method') { this.cycleMethod(dir === 'left' ? -1 : 1); return true; }
    if (el.dataset.id === 'minimize') { this.toggleMinimize(); return true; }
    return false;
  },
  async onSelect(el) {
    if (!RL.api || !el) return;
    const id = el.dataset.id;
    if (id === 'offline') return this.toggleOffline();
    if (id === 'bakkes') return this.toggleBakkes();
    if (id === 'method') return this.cycleMethod(1);
    if (id === 'minimize') return this.toggleMinimize();
    if (id === 'browse') {
      const res = await RL.api.browseExecutable();
      if (!res.canceled) {
        RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
        updateGameIndicators();
        toast(res.validation?.ok ? 'Executável configurado com sucesso' : (res.validation?.errors?.[0]?.message || 'Caminho selecionado com avisos'));
      }
      return;
    }
    if (id === 'reset') {
      const res = await RL.api.resetGamePath();
      RL.diagnostics = { ...(RL.diagnostics || {}), config: res.config, validation: res.validation };
      updateGameIndicators();
      toast('Detecção automática restaurada');
      return;
    }
    if (id === 'revalidate') {
      const d = await refreshDiagnostics();
      toast(d?.validation?.ok ? 'Instalação e dependências verificadas' : (d?.validation?.errors?.[0]?.message || 'Problemas detectados na instalação'));
      return;
    }
    if (id === 'logs') return openLogsOverlay();
    if (id === 'logsdir') {
      const res = await RL.api.openLogsFolder();
      if (!res?.ok) toast('Não foi possível abrir a pasta de logs');
    }
  },
  async onButton(b) {
    if (b === 'Y') {
      const d = await refreshDiagnostics();
      toast(d?.validation?.ok ? 'Instalação validada' : 'Problemas detectados na instalação');
    }
  },
};

/* =========================================================================
   INPUT
   ========================================================================= */
const KEYS = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right',
  Enter: 'A', NumpadEnter: 'A', Space: 'A', Escape: 'B', Backspace: 'B', KeyX: 'X', KeyY: 'Y', KeyQ: 'LB', KeyE: 'RB', KeyZ: 'LT', KeyC: 'RT', KeyR: 'RS', KeyM: 'MENU', KeyV: 'VIEW' };
const TYPING_KEYS = { ArrowUp: 'up', ArrowDown: 'down', Enter: 'A', NumpadEnter: 'A', Escape: 'B' };
addEventListener('keydown', e => {
  if (isFcLoadingOpen()) { e.preventDefault(); return; }
  const activeTag = document.activeElement?.tagName;
  const typing = activeTag === 'INPUT' || activeTag === 'TEXTAREA' || activeTag === 'SELECT';
  if (UI.overlay?.allowNativeTyping) {
    if (e.code === 'Escape') {
      e.preventDefault();
      press('B');
      return;
    }
    if (typing) return;
  }
  const a = (typing ? TYPING_KEYS : KEYS)[e.code];
  if (!a) return;
  e.preventDefault();
  setInput('kb');
  if (e.repeat && !DIRS.includes(a)) return;
  fire(a);
});

const inScope = n => (UI.overlay ? $('#overlay').contains(n) : UI.page?.contains(n));
function bindMouse() {
  const stage = $('#stage');
  stage.addEventListener('mousemove', e => {
    if (UI.wheel) { const it = e.target.closest('.wh-i'); if (it && +it.dataset.k !== UI.wheel.i) { UI.wheel.i = +it.dataset.k; layoutWheel(false); sfx('wheelMove'); } return; }
    const n = e.target.closest('.nav');
    if (n && n !== UI.focus && inScope(n) && !n.classList.contains('disabled')) { setFocus(n); sfx('move'); }
  });
  stage.addEventListener('click', e => {
    if (UI.wheel) { const it = e.target.closest('.wh-i'); if (it) { UI.wheel.i = +it.dataset.k; wheelSelect(); } else closeWheel(); return; }
    if (e.target.closest('[data-online-modal]')) { if (typeof openOnlineAccountModal === 'function') openOnlineAccountModal(); return; }
    if (e.target.closest('[data-rl-cfg]')) { openSection('opcoes', 'rocketleague'); return; }
    if (e.target.closest('[data-open-profile]')) { go('hub:perfil'); return; }
    const hint = e.target.closest('[data-btn]'); if (hint) { press(hint.dataset.btn); return; }
    if (!UI.overlay) {
      if (e.target.closest('[data-wheel]')) { openWheel(); return; }
      if (e.target.closest('[data-back]')) { back(); return; }
      const tab = e.target.closest('[data-tab]'); if (tab) { selectTab(tab.dataset.tab); return; }
    }
    if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON', 'LABEL'].includes(e.target.tagName)) return;
    const n = e.target.closest('.nav');
    if (n && inScope(n) && !n.classList.contains('disabled')) { setFocus(n); press('A'); }
    else if (UI.overlay && e.target.id === 'overlay') press('B');
  });
  stage.addEventListener('contextmenu', e => { e.preventDefault(); press('B'); });
}

const PADMAP = { 0: 'A', 1: 'B', 2: 'X', 3: 'Y', 4: 'LB', 5: 'RB', 6: 'LT', 7: 'RT', 8: 'VIEW', 9: 'MENU', 11: 'RS', 12: 'up', 13: 'down', 14: 'left', 15: 'right' };
let padPrev = {};
const padRepeat = {};
let padRafId = null;
let padNeedsSync = true;
let padIgnoreUntil = 0;

function readStickThreshold() {
  const raw = setting('dz');
  const dz = raw ? parseFloat(String(raw).replace(',', '.')) : 0.1;
  return Math.min(0.85, Math.max(0.45, (Number.isFinite(dz) ? dz : 0.1) * 3.5));
}
function readPadSnapshot(gp) {
  const now = {};
  if (!gp) return now;
  for (const [i, a] of Object.entries(PADMAP)) {
    const b = gp.buttons[i];
    if (b && (b.pressed || b.value > 0.5)) now[a] = true;
  }
  const th = readStickThreshold();
  const [ax = 0, ay = 0] = gp.axes || [];
  if (ax < -th) now.left = true; if (ax > th) now.right = true;
  if (ay < -th) now.up = true; if (ay > th) now.down = true;
  return now;
}
function canPollGamepad() {
  const aiBusy = typeof isAiMatchBusy === 'function' && isAiMatchBusy();
  return UI.windowFocused && document.hasFocus() && !document.hidden && !isGameBusy() && !aiBusy && !isFcLoadingOpen();
}
function pauseGamepadPolling() {
  padNeedsSync = true;
  if (padRafId != null) {
    cancelAnimationFrame(padRafId);
    padRafId = null;
  }
  for (const k of Object.keys(padRepeat)) delete padRepeat[k];
}
function resumeGamepadPolling() {
  if (!canPollGamepad()) return;
  padNeedsSync = true;
  padIgnoreUntil = performance.now() + 350;
  if (padRafId == null) padRafId = requestAnimationFrame(pollPads);
}
function pollPads(t) {
  padRafId = null;
  if (!canPollGamepad()) {
    padNeedsSync = true;
    return;
  }
  const gp = [...(navigator.getGamepads?.() || [])].find(g => g && g.connected);
  if (gp) {
    const kind = /054c|playstation|dualsense|dualshock|wireless controller/i.test(gp.id) ? 'ps' : 'xb';
    if (kind !== UI.pad) { UI.pad = kind; refreshGlyphs(); }
    const now = readPadSnapshot(gp);
    if (padNeedsSync || t < padIgnoreUntil) {
      // Sincronização silenciosa: registra botões já pressionados sem disparar ações fantasmas
      padPrev = now;
      for (const a in now) padRepeat[a] = t + 450;
      if (t >= padIgnoreUntil) padNeedsSync = false;
    } else {
      for (const a in now) {
        if (!padPrev[a]) { setInput('pad'); fire(a); padRepeat[a] = t + 380; }
        else if (DIRS.includes(a) && t >= padRepeat[a]) { fire(a); padRepeat[a] = t + 110; }
      }
      padPrev = now;
    }
  } else {
    padPrev = {};
    padNeedsSync = false;
  }
  padRafId = requestAnimationFrame(pollPads);
}
function bindWindowFocusGuards() {
  addEventListener('blur', () => { UI.windowFocused = false; pauseGamepadPolling(); });
  addEventListener('focus', () => { UI.windowFocused = true; resumeGamepadPolling(); });
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) pauseGamepadPolling();
    else resumeGamepadPolling();
  });
  addEventListener('gamepadconnected', () => resumeGamepadPolling());
  addEventListener('gamepaddisconnected', () => { padPrev = {}; padNeedsSync = true; });
}

function fit() {
  const s = Math.min(innerWidth / 1920, innerHeight / 1080), st = $('#stage');
  UI.scale = s;
  st.style.transform = `scale(${s})`;
  st.style.left = `${(innerWidth - 1920 * s) / 2}px`;
  st.style.top = `${(innerHeight - 1080 * s) / 2}px`;
}

async function initDevSandboxToolbar() {
  if (!window.rlutAPI?.dev?.getInfo) return;
  try {
    const info = await window.rlutAPI.dev.getInfo();
    if (!info || !info.devMode) return;
    const bar = document.createElement('div');
    bar.id = 'rlut-dev-bar';
    bar.className = 'rlut-dev-bar';
    bar.innerHTML = `
      <span class="dev-pill-badge" title="${esc(info.userDataDir || '')}">DEV · ${info.isolatedData ? 'BANCO ISOLADO' : 'PROD DATA'}</span>
      <button type="button" data-dev="lootbox" title="Ir direto para a Loja / Pacotes (sem loading de 3s)">Lootbox</button>
      <button type="button" data-dev="coins" title="Adicionar +100.000 moedas e +5.000 pts no banco DEV">+100k</button>
      <button type="button" data-dev="reload" title="Recarregar interface sem cache">Reload</button>
      <button type="button" data-dev="devtools" title="Abrir/fechar Chrome DevTools">DevTools</button>
      <button type="button" data-dev="min" title="Recolher/expandir barra DEV">−</button>
    `;
    bar.addEventListener('click', async ev => {
      const btn = ev.target.closest('button[data-dev]');
      if (!btn) return;
      const act = btn.dataset.dev;
      if (act === 'min') {
        bar.classList.toggle('is-mini');
        btn.textContent = bar.classList.contains('is-mini') ? '+' : '−';
      } else if (act === 'lootbox') {
        openSection('loja', null, { skipLoading: true });
      } else if (act === 'coins') {
        const res = await window.rlutAPI.dev.grantSandboxFunds();
        if (res?.ok) {
          if (typeof applyClubProfile === 'function' && res.profile) applyClubProfile(res.profile);
          toast('DEV Sandbox: +100.000 moedas e +5.000 pts adicionados (banco isolado)');
        } else {
          toast(res?.error || 'Crie um clube DEV primeiro para adicionar moedas');
        }
      } else if (act === 'reload') {
        window.rlutAPI.dev.reloadUi();
      } else if (act === 'devtools') {
        window.rlutAPI.dev.toggleDevTools();
      }
    });
    document.body.appendChild(bar);
  } catch { /* ignore in prod */ }
}

/* ---------------- boot ---------------- */
function boot() {
  fit(); addEventListener('resize', fit);
  if (typeof registerClubLayouts === 'function') registerClubLayouts(LAYOUTS);
  if (typeof registerBotCardLayouts === 'function') registerBotCardLayouts(LAYOUTS);
  if (typeof registerSquadAndRlbotLayouts === 'function') registerSquadAndRlbotLayouts(LAYOUTS);
  if (typeof registerRocketModesLayouts === 'function') registerRocketModesLayouts(LAYOUTS);
  renderBackground();
  $('#logo').innerHTML = logoSVG();
  renderStatus();
  applySettings();
  renderChrome(false);
  renderView(0);
  bindMouse();
  bindWindowFocusGuards();
  initRocketLeagueBridge();
  if (typeof initOnlineBridge === 'function') initOnlineBridge();
  if (typeof initRlbotBridge === 'function') initRlbotBridge();
  if (typeof initUltimateTeamClub === 'function') initUltimateTeamClub();
  initDevSandboxToolbar();
  resumeGamepadPolling();
}
boot();
