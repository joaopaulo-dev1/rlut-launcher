'use strict';
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('rlutAPI', {
  // Etapa 1 — Rocket League & Diagnóstico
  getDiagnostics: () => ipcRenderer.invoke('rl:get-diagnostics'),
  getGameStatus: () => ipcRenderer.invoke('rl:get-status'),
  launchGame: payload => ipcRenderer.invoke('rl:launch', payload),
  setGameConfig: partial => ipcRenderer.invoke('rl:set-config', partial),
  browseExecutable: () => ipcRenderer.invoke('rl:browse-exe'),
  resetGamePath: () => ipcRenderer.invoke('rl:reset-path'),
  getLogs: limit => ipcRenderer.invoke('rl:get-logs', limit),
  openLogsFolder: () => ipcRenderer.invoke('rl:open-logs-folder'),
  onGameStatus: handler => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('rl:status', listener);
    return () => ipcRenderer.removeListener('rl:status', listener);
  },
  onWindowFocus: handler => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, focused) => handler(Boolean(focused));
    ipcRenderer.on('app:window-focus', listener);
    return () => ipcRenderer.removeListener('app:window-focus', listener);
  },
  onSeriesCompleteReturn: handler => {
    if (typeof handler !== 'function') return () => {};
    const listener = (_event, payload) => handler(payload);
    ipcRenderer.on('app:series-complete-return', listener);
    return () => ipcRenderer.removeListener('app:series-complete-return', listener);
  },
  setLoadingCurtain: active => ipcRenderer.invoke('app:set-curtain', Boolean(active)),

  // Etapa 2 — Ultimate Team: Clubes, Perfis e Banco de Dados SQLite
  club: {
    bootstrap: payload => ipcRenderer.invoke('ut:bootstrap', payload),
    getProfile: () => ipcRenderer.invoke('ut:get-profile'),
    listUsers: () => ipcRenderer.invoke('ut:list-users'),
    createClub: payload => ipcRenderer.invoke('ut:create-club', payload),
    switchUser: userId => ipcRenderer.invoke('ut:switch-user', userId),
    updateClub: payload => ipcRenderer.invoke('ut:update-club', payload),
    syncState: (snapshot, reason) => ipcRenderer.invoke('ut:sync-state', { snapshot, reason }),
    getMatchHistory: limit => ipcRenderer.invoke('ut:match-history', limit),
    getTransactions: limit => ipcRenderer.invoke('ut:transactions', limit),
    onProfileUpdated: handler => {
      if (typeof handler !== 'function') return () => {};
      const listener = (_event, profile) => handler(profile);
      ipcRenderer.on('ut:profile-updated', listener);
      return () => ipcRenderer.removeListener('ut:profile-updated', listener);
    },
  },

  // Etapa 3 — Cartas de Bots RLBot, Raridades, Pacotes ACID, Inventário e Admin
  cards: {
    getState: () => ipcRenderer.invoke('ut:cards-state'),
    buyPack: payload => ipcRenderer.invoke('ut:pack-buy', payload),
    openPack: payload => ipcRenderer.invoke('ut:pack-open', payload),
    toggleFavorite: botCardId => ipcRenderer.invoke('ut:inv-favorite', botCardId),
    assignToSquad: (botCardId, slotIndex) => ipcRenderer.invoke('ut:inv-assign-squad', { botCardId, slotIndex }),
    removeFromSquad: botCardId => ipcRenderer.invoke('ut:inv-remove-squad', botCardId),
    buyMarketCard: payload => ipcRenderer.invoke('ut:market-buy', payload),
    completeSbc: payload => ipcRenderer.invoke('ut:sbc-complete', payload),
    applyEvolution: payload => ipcRenderer.invoke('ut:evo-apply', payload),
    grantReward: payload => ipcRenderer.invoke('ut:reward-grant', payload),
    adminUpdateBot: (botCardId, patch) => ipcRenderer.invoke('ut:admin-update-bot', { botCardId, patch }),
    adminAddBot: payload => ipcRenderer.invoke('ut:admin-add-bot', payload),
    adminUpdateWeights: weights => ipcRenderer.invoke('ut:admin-update-weights', weights),
    adminUpdatePackOdds: (packId, rarityWeights) => ipcRenderer.invoke('ut:admin-update-pack-odds', { packId, rarityWeights }),
    adminAddRarity: payload => ipcRenderer.invoke('ut:admin-add-rarity', payload),
  },

  // Etapa 4 — Elencos (Múltiplos elencos, formações, titulares + reservas) e Integração RLBot v5
  squads: {
    getState: () => ipcRenderer.invoke('ut:squads-state'),
    create: payload => ipcRenderer.invoke('ut:squad-create', payload),
    rename: (squadId, name) => ipcRenderer.invoke('ut:squad-rename', { squadId, name }),
    setFormation: (squadId, formation) => ipcRenderer.invoke('ut:squad-formation', { squadId, formation }),
    setPrimary: squadId => ipcRenderer.invoke('ut:squad-primary', squadId),
    remove: squadId => ipcRenderer.invoke('ut:squad-delete', squadId),
    setSlot: payload => ipcRenderer.invoke('ut:squad-set-slot', payload),
    clearSlot: payload => ipcRenderer.invoke('ut:squad-clear-slot', payload),
  },

  rlbot: {
    scanBots: () => ipcRenderer.invoke('rlbot:scan'),
    getBotsReport: () => ipcRenderer.invoke('rlbot:report'),
    verifyBot: (botCardId, variant) => ipcRenderer.invoke('rlbot:verify-bot', { botCardId, variant }),
    getMatchState: () => ipcRenderer.invoke('rlbot:match-state'),
    startAiMatch: spec => ipcRenderer.invoke('rlbot:start-match', spec),
    nextGame: () => ipcRenderer.invoke('rlbot:next-game'),
    stopMatch: opts => ipcRenderer.invoke('rlbot:stop-match', opts || {}),
    closeRocketLeague: () => ipcRenderer.invoke('rlbot:close-rl'),
    onMatchStatus: handler => {
      if (typeof handler !== 'function') return () => {};
      const listener = (_event, payload) => handler(payload);
      ipcRenderer.on('rlbot:status', listener);
      return () => ipcRenderer.removeListener('rlbot:status', listener);
    },
    onTacticChanged: handler => {
      if (typeof handler !== 'function') return () => {};
      const listener = (_event, payload) => handler(payload);
      ipcRenderer.on('rlbot:tactic-changed', listener);
      return () => ipcRenderer.removeListener('rlbot:tactic-changed', listener);
    },
    previewTacticOverlay: payload => ipcRenderer.invoke('rlbot:preview-tactic-overlay', payload || {}),
  },

  // Integração com Backend Go + Conta Online (docs/API_CONTRACT.md)
  backend: {
    getStatus: opts => ipcRenderer.invoke('backend:get-status', opts || {}),
    setConfig: patch => ipcRenderer.invoke('backend:set-config', patch || {}),
    login: payload => ipcRenderer.invoke('backend:login', payload || {}),
    register: payload => ipcRenderer.invoke('backend:register', payload || {}),
    logout: () => ipcRenderer.invoke('backend:logout'),
    onStatus: handler => {
      if (typeof handler !== 'function') return () => {};
      const listener = (_event, summary) => handler(summary);
      ipcRenderer.on('backend:status', listener);
      return () => ipcRenderer.removeListener('backend:status', listener);
    },
  },

  // Sandbox do Ambiente de Desenvolvimento (retorna devMode: false em produção)
  dev: {
    getInfo: () => ipcRenderer.invoke('dev:get-info'),
    grantSandboxFunds: () => ipcRenderer.invoke('dev:grant-sandbox-funds'),
    reloadUi: () => ipcRenderer.invoke('dev:reload-ui'),
    toggleDevTools: () => ipcRenderer.invoke('dev:toggle-devtools'),
  },
});
