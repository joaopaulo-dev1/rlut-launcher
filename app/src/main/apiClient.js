'use strict';

const { EventEmitter } = require('events');

/**
 * RLUT API Client — Cliente HTTP + Autenticação JWT para o Backend em Go
 *
 * Prepara o launcher para operar Online consumindo o backend em Go
 * seguindo docs/API_CONTRACT.md (Login, Cadastro, Refresh JWT, Clube,
 * Pacotes, Mercado, Elencos, Evoluções e Partidas).
 *
 * Modos suportados:
 *  - 'local'  : 100% SQLite local (offline, padrão até o backend Go ser conectado)
 *  - 'hybrid' : usa o backend Go quando configurado e cai para SQLite local se offline
 *  - 'remote' : consome estritamente o backend Go (falha se offline ou sem login)
 */

class RlutApiClient extends EventEmitter {
  constructor({ baseUrl = '', mode = '', token = '', refreshToken = '', user = null, timeoutMs = 5000, configStore = null, logger = null } = {}) {
    super();
    this.configStore = configStore;
    this.logger = logger;
    this.timeoutMs = Math.max(1000, Number(timeoutMs || 5000));

    const persisted = configStore ? configStore.getBackendConfig() : {};
    const envUrl = String(process.env.RLUT_API_URL || '').trim();
    const envMode = String(process.env.RLUT_BACKEND_MODE || '').trim();
    const envToken = String(process.env.RLUT_API_TOKEN || '').trim();

    this.baseUrl = this._normalizeBaseUrl(baseUrl || envUrl || persisted.apiUrl || '');
    const resolvedMode = mode || envMode || persisted.mode || (this.baseUrl ? 'hybrid' : 'local');
    this.mode = ['local', 'hybrid', 'remote'].includes(resolvedMode) ? resolvedMode : 'local';
    if (this.baseUrl && this.mode === 'local' && envUrl) {
      this.mode = 'hybrid';
    }
    this.token = String(token || envToken || persisted.accessToken || '').trim();
    this.refreshToken = String(refreshToken || persisted.refreshToken || '').trim();
    this.user = user || persisted.user || null;
    this.lastHealth = null;
    this._refreshPromise = null;
  }

  _normalizeBaseUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    return raw.replace(/\/+$/, '');
  }

  _persist(extra = {}) {
    if (!this.configStore) return;
    this.configStore.updateBackendConfig({
      apiUrl: this.baseUrl,
      mode: this.mode,
      accessToken: this.token,
      refreshToken: this.refreshToken,
      user: this.user,
      ...extra,
    });
  }

  _emitStatus() {
    this.emit('status-changed', this.getConnectionSummary());
  }

  configure({ baseUrl, apiUrl, mode, token, refreshToken, user, timeoutMs } = {}) {
    const nextUrl = baseUrl !== undefined ? baseUrl : apiUrl;
    if (nextUrl !== undefined) this.baseUrl = this._normalizeBaseUrl(nextUrl);
    if (mode && ['local', 'hybrid', 'remote'].includes(mode)) this.mode = mode;
    if (token !== undefined) this.token = String(token || '').trim();
    if (refreshToken !== undefined) this.refreshToken = String(refreshToken || '').trim();
    if (user !== undefined) this.user = user || null;
    if (timeoutMs !== undefined) this.timeoutMs = Math.max(1000, Number(timeoutMs || 5000));
    this._persist();
    this._emitStatus();
    return this.getConfig();
  }

  getConfig() {
    return {
      baseUrl: this.baseUrl,
      apiUrl: this.baseUrl,
      mode: this.mode,
      configured: Boolean(this.baseUrl),
      hasToken: Boolean(this.token),
      authenticated: Boolean(this.token && this.user),
      user: this.user ? { ...this.user } : null,
      timeoutMs: this.timeoutMs,
      lastHealth: this.lastHealth,
    };
  }

  getConnectionSummary() {
    const configured = Boolean(this.baseUrl);
    const authenticated = Boolean(this.token);
    let state = 'local_only';
    let label = 'Modo Local (Offline)';

    if (!configured || this.mode === 'local') {
      state = 'local_only';
      label = 'Modo Local';
    } else if (this.lastHealth?.ok) {
      if (authenticated) {
        state = 'online';
        label = `Online (Go)${Number.isFinite(this.lastHealth.latencyMs) ? ` · ${this.lastHealth.latencyMs}ms` : ''}`;
      } else {
        state = 'auth_required';
        label = 'Servidor Go · Fazer Login';
      }
    } else if (this.lastHealth && !this.lastHealth.ok) {
      state = this.mode === 'remote' ? 'offline_error' : 'offline_fallback';
      label = this.mode === 'remote' ? 'Servidor Go Offline' : 'Go Offline · Local';
    } else {
      state = 'connecting';
      label = 'Conectando ao Go…';
    }

    return {
      state,
      label,
      mode: this.mode,
      baseUrl: this.baseUrl,
      configured,
      authenticated,
      user: this.user ? { ...this.user } : null,
      latencyMs: this.lastHealth?.latencyMs ?? null,
      service: this.lastHealth?.service || null,
      version: this.lastHealth?.version || null,
      error: this.lastHealth?.error || null,
      checkedAt: this.lastHealth?.checkedAt || null,
    };
  }

  isRemoteEnabled() {
    return Boolean(this.baseUrl) && (this.mode === 'remote' || this.mode === 'hybrid');
  }

  isAuthenticatedRemoteReady() {
    return this.isRemoteEnabled() && Boolean(this.token);
  }

  async request(method, endpoint, { body = null, headers = {}, idempotencyKey = null, timeoutMs = null, skipAuth = false, _retried = false } = {}) {
    if (!this.baseUrl) {
      const err = new Error('URL do Backend Go não configurada. Configure em "Conexão Online".');
      err.code = 'BACKEND_NOT_CONFIGURED';
      throw err;
    }
    const url = `${this.baseUrl}${endpoint.startsWith('/') ? endpoint : '/' + endpoint}`;
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs || this.timeoutMs);

    const reqHeaders = {
      Accept: 'application/json',
      ...headers,
    };
    if (body !== null && body !== undefined) {
      reqHeaders['Content-Type'] = 'application/json';
    }
    if (!skipAuth && this.token) {
      reqHeaders.Authorization = `Bearer ${this.token}`;
    }
    if (idempotencyKey) {
      reqHeaders['Idempotency-Key'] = String(idempotencyKey);
    }

    try {
      const res = await fetch(url, {
        method: String(method || 'GET').toUpperCase(),
        headers: reqHeaders,
        body: body !== null && body !== undefined ? JSON.stringify(body) : undefined,
        signal: ctrl.signal,
      });
      const text = await res.text();
      let data = null;
      if (text) {
        try { data = JSON.parse(text); } catch { data = { raw: text }; }
      }

      // Renovação automática de JWT em caso de 401 (1 tentativa)
      if (res.status === 401 && !skipAuth && !_retried && this.refreshToken) {
        try {
          await this.refreshSession();
          return this.request(method, endpoint, { body, headers, idempotencyKey, timeoutMs, skipAuth, _retried: true });
        } catch {
          this._clearSessionLocal();
        }
      }

      if (!res.ok) {
        const msg = data?.error || data?.message || `HTTP ${res.status} em ${endpoint}`;
        const err = new Error(msg);
        err.status = res.status;
        err.data = data;
        throw err;
      }
      return data;
    } catch (err) {
      if (err?.name === 'AbortError') {
        const te = new Error(`Timeout (${timeoutMs || this.timeoutMs}ms) ao conectar no backend Go: ${url}`);
        te.code = 'BACKEND_TIMEOUT';
        throw te;
      }
      throw err;
    } finally {
      clearTimeout(timer);
    }
  }

  /**
   * Executa uma chamada remota no Backend Go quando habilitado (e autenticado, se requireAuth=true),
   * caindo automaticamente para SQLite local no modo 'hybrid' caso o servidor Go esteja offline.
   */
  async withFallback(remoteFn, localFn, { requireAuth = true } = {}) {
    if (!this.isRemoteEnabled()) {
      return localFn();
    }
    if (requireAuth && !this.token) {
      if (this.mode === 'remote') {
        const err = new Error('Faça login na sua conta online para continuar no modo 100% Online.');
        err.code = 'AUTH_REQUIRED';
        throw err;
      }
      return localFn();
    }
    try {
      const out = await remoteFn();
      if (!this.lastHealth?.ok) {
        this.lastHealth = { ok: true, configured: true, mode: this.mode, checkedAt: Date.now() };
        this._emitStatus();
      }
      return out;
    } catch (err) {
      if (this.mode === 'remote') throw err;
      this.logger?.warn('API_FALLBACK_LOCAL', `Backend Go indisponível, usando fallback local: ${err.message}`);
      this.lastHealth = { ok: false, configured: true, mode: this.mode, error: err.message, checkedAt: Date.now() };
      this._emitStatus();
      return localFn();
    }
  }

  _applyAuthPayload(data) {
    const accessToken = String(data?.accessToken || data?.token || '').trim();
    const refreshToken = String(data?.refreshToken || this.refreshToken || '').trim();
    const user = data?.user && typeof data.user === 'object'
      ? {
        id: String(data.user.id || ''),
        email: String(data.user.email || ''),
        displayName: String(data.user.displayName || data.user.name || ''),
        clubName: String(data.user.clubName || ''),
      }
      : this.user;
    if (!accessToken) {
      throw new Error('Resposta de autenticação do backend Go sem accessToken.');
    }
    this.token = accessToken;
    this.refreshToken = refreshToken;
    this.user = user;
    this.lastHealth = {
      ok: true,
      configured: true,
      mode: this.mode,
      service: this.lastHealth?.service || 'rlut-backend-go',
      checkedAt: Date.now(),
    };
    this._persist({ lastConnectedAt: Date.now() });
    this._emitStatus();
    return { user: this.user, authenticated: true };
  }

  _clearSessionLocal() {
    this.token = '';
    this.refreshToken = '';
    this.user = null;
    if (this.configStore) this.configStore.clearBackendSession();
    this._emitStatus();
  }

  // ---- Autenticação & Sessão Online (docs/API_CONTRACT.md Seção 0) ----
  async register({ displayName, email, password, clubName = '', shortTag = '' } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanName = String(displayName || '').trim();
    const cleanPass = String(password || '');
    if (cleanName.length < 2) throw new Error('Informe um nome de jogador com pelo menos 2 caracteres.');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Informe um e-mail válido.');
    if (cleanPass.length < 6) throw new Error('A senha deve ter pelo menos 6 caracteres.');

    const data = await this.request('POST', '/api/v1/auth/register', {
      skipAuth: true,
      body: {
        displayName: cleanName,
        email: cleanEmail,
        password: cleanPass,
        clubName: String(clubName || `${cleanName} FC`).trim().slice(0, 32),
        shortTag: String(shortTag || cleanName.slice(0, 3)).trim().toUpperCase().slice(0, 4),
      },
    });
    return this._applyAuthPayload(data);
  }

  async login({ email, password } = {}) {
    const cleanEmail = String(email || '').trim().toLowerCase();
    const cleanPass = String(password || '');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(cleanEmail)) throw new Error('Informe um e-mail válido.');
    if (!cleanPass) throw new Error('Informe sua senha.');

    const data = await this.request('POST', '/api/v1/auth/login', {
      skipAuth: true,
      body: { email: cleanEmail, password: cleanPass },
    });
    return this._applyAuthPayload(data);
  }

  async refreshSession() {
    if (!this.refreshToken) throw new Error('Sem refreshToken para renovar sessão.');
    if (this._refreshPromise) return this._refreshPromise;
    this._refreshPromise = (async () => {
      try {
        const data = await this.request('POST', '/api/v1/auth/refresh', {
          skipAuth: true,
          body: { refreshToken: this.refreshToken },
        });
        return this._applyAuthPayload(data);
      } finally {
        this._refreshPromise = null;
      }
    })();
    return this._refreshPromise;
  }

  async getMe() {
    const data = await this.request('GET', '/api/v1/auth/me');
    if (data?.user) {
      this.user = {
        id: String(data.user.id || ''),
        email: String(data.user.email || ''),
        displayName: String(data.user.displayName || data.user.name || ''),
        clubName: String(data.user.clubName || ''),
      };
      this._persist();
      this._emitStatus();
    }
    return data;
  }

  async logout() {
    if (this.baseUrl && this.token) {
      try {
        await this.request('POST', '/api/v1/auth/logout', {
          body: { refreshToken: this.refreshToken || undefined },
          timeoutMs: 2500,
        });
      } catch { /* limpa sessão local mesmo se offline */ }
    }
    this._clearSessionLocal();
    return { ok: true, authenticated: false };
  }

  async health() {
    if (!this.baseUrl) {
      this.lastHealth = { ok: false, configured: false, mode: this.mode, checkedAt: Date.now() };
      this._emitStatus();
      return this.lastHealth;
    }
    const t0 = Date.now();
    try {
      const data = await this.request('GET', '/api/v1/health', { timeoutMs: 3000, skipAuth: true });
      this.lastHealth = {
        ok: true,
        configured: true,
        mode: this.mode,
        latencyMs: Date.now() - t0,
        service: data?.service || 'rlut-backend-go',
        version: data?.version || 'unknown',
        checkedAt: Date.now(),
      };
      this._persist({ lastConnectedAt: Date.now() });
      this._emitStatus();
      return this.lastHealth;
    } catch (err) {
      this.lastHealth = {
        ok: false,
        configured: true,
        mode: this.mode,
        error: err.message,
        checkedAt: Date.now(),
      };
      this._emitStatus();
      return this.lastHealth;
    }
  }

  // ---- Endpoints de Domínio (docs/API_CONTRACT.md) ----
  getClubBootstrap() {
    return this.request('GET', '/api/v1/club/bootstrap');
  }

  updateClub(payload) {
    return this.request('PATCH', '/api/v1/club', { body: payload });
  }

  getCatalogPlayers({ region = '', q = '', page = 1, limit = 100 } = {}) {
    const qs = new URLSearchParams();
    if (region) qs.set('region', region);
    if (q) qs.set('q', q);
    qs.set('page', String(page));
    qs.set('limit', String(limit));
    return this.request('GET', `/api/v1/catalog/players?${qs.toString()}`);
  }

  getStorePacks() {
    return this.request('GET', '/api/v1/store/packs');
  }

  buyPack(packId, { currency = 'coins', operationId } = {}) {
    return this.request('POST', `/api/v1/store/packs/${encodeURIComponent(packId)}/buy`, {
      body: { currency },
      idempotencyKey: operationId,
    });
  }

  openPack(inventoryPackId, { operationId } = {}) {
    return this.request('POST', `/api/v1/store/packs/${encodeURIComponent(inventoryPackId)}/open`, {
      body: {},
      idempotencyKey: operationId,
    });
  }

  getMarketListings({ q = '', region = '', minOvr = 55, maxOvr = 99 } = {}) {
    const qs = new URLSearchParams({
      q: String(q || ''),
      region: String(region || ''),
      minOvr: String(minOvr),
      maxOvr: String(maxOvr),
    });
    return this.request('GET', `/api/v1/market/listings?${qs.toString()}`);
  }

  buyMarketCard(playerId, { operationId } = {}) {
    return this.request('POST', '/api/v1/market/buy', {
      body: { playerId },
      idempotencyKey: operationId,
    });
  }

  getSquads() {
    return this.request('GET', '/api/v1/squads');
  }

  setSquadSlot(squadId, { slotIndex, botCardId }) {
    return this.request('PUT', `/api/v1/squads/${encodeURIComponent(squadId)}/slots`, {
      body: { slotIndex, botCardId },
    });
  }

  clearSquadSlot(squadId, { slotIndex }) {
    return this.request('DELETE', `/api/v1/squads/${encodeURIComponent(squadId)}/slots/${encodeURIComponent(slotIndex)}`);
  }

  applyEvolution({ botCardId, evoId, statDeltas, overallDelta, maxOverall }) {
    return this.request('POST', '/api/v1/evolutions/apply', {
      body: { botCardId, evoId, statDeltas, overallDelta, maxOverall },
    });
  }

  submitMatchResult(resultPayload) {
    return this.request('POST', '/api/v1/matches/result', {
      body: resultPayload,
    });
  }

  getFriends() {
    return this.request('GET', '/api/v1/friends');
  }

  getLeaderboard() {
    return this.request('GET', '/api/v1/leaderboard');
  }
}

module.exports = { RlutApiClient };
