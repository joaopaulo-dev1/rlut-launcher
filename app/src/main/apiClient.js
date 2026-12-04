'use strict';

/**
 * RLUT API Client — Cliente HTTP para o Backend em Go
 *
 * Permite migrar o consumo do RLUT Launcher de armazenamento local (SQLite)
 * para o backend remoto em Go seguindo docs/API_CONTRACT.md.
 *
 * Modos suportados:
 *  - 'local'  : 100% SQLite local (offline, padrao enquanto backend Go nao esta conectado)
 *  - 'hybrid' : tenta o backend Go quando configurado e cai para SQLite local se offline
 *  - 'remote' : consome estritamente o backend Go (falha se offline)
 */

class RlutApiClient {
  constructor({ baseUrl = '', mode = 'local', token = '', timeoutMs = 5000, logger = null } = {}) {
    this.baseUrl = this._normalizeBaseUrl(baseUrl || process.env.RLUT_API_URL || '');
    const envMode = process.env.RLUT_BACKEND_MODE;
    this.mode = ['local', 'hybrid', 'remote'].includes(envMode || mode)
      ? (envMode || mode)
      : (this.baseUrl ? 'hybrid' : 'local');
    if (this.baseUrl && this.mode === 'local' && process.env.RLUT_API_URL) {
      this.mode = 'hybrid';
    }
    this.token = String(token || process.env.RLUT_API_TOKEN || '').trim();
    this.timeoutMs = Math.max(1000, Number(timeoutMs || 5000));
    this.logger = logger;
    this.lastHealth = null;
  }

  _normalizeBaseUrl(url) {
    const raw = String(url || '').trim();
    if (!raw) return '';
    return raw.replace(/\/+$/, '');
  }

  configure({ baseUrl, mode, token, timeoutMs } = {}) {
    if (baseUrl !== undefined) this.baseUrl = this._normalizeBaseUrl(baseUrl);
    if (mode && ['local', 'hybrid', 'remote'].includes(mode)) this.mode = mode;
    if (token !== undefined) this.token = String(token || '').trim();
    if (timeoutMs !== undefined) this.timeoutMs = Math.max(1000, Number(timeoutMs || 5000));
    return this.getConfig();
  }

  getConfig() {
    return {
      baseUrl: this.baseUrl,
      mode: this.mode,
      configured: Boolean(this.baseUrl),
      hasToken: Boolean(this.token),
      timeoutMs: this.timeoutMs,
      lastHealth: this.lastHealth,
    };
  }

  isRemoteEnabled() {
    return Boolean(this.baseUrl) && (this.mode === 'remote' || this.mode === 'hybrid');
  }

  async request(method, endpoint, { body = null, headers = {}, idempotencyKey = null, timeoutMs = null } = {}) {
    if (!this.baseUrl) {
      throw new Error('RLUT_API_URL nao configurada para o backend Go.');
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
    if (this.token) {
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
   * Executa uma chamada remota com fallback automatico para localFn no modo 'hybrid'.
   */
  async withFallback(remoteFn, localFn) {
    if (!this.isRemoteEnabled()) {
      return localFn();
    }
    try {
      return await remoteFn();
    } catch (err) {
      if (this.mode === 'remote') throw err;
      this.logger?.warn('API_FALLBACK_LOCAL', `Backend Go indisponivel, usando fallback local: ${err.message}`);
      return localFn();
    }
  }

  async health() {
    if (!this.baseUrl) {
      this.lastHealth = { ok: false, configured: false, mode: this.mode, checkedAt: Date.now() };
      return this.lastHealth;
    }
    const t0 = Date.now();
    try {
      const data = await this.request('GET', '/api/v1/health', { timeoutMs: 3000 });
      this.lastHealth = {
        ok: true,
        configured: true,
        mode: this.mode,
        latencyMs: Date.now() - t0,
        service: data?.service || 'rlut-backend-go',
        version: data?.version || 'unknown',
        checkedAt: Date.now(),
      };
      return this.lastHealth;
    } catch (err) {
      this.lastHealth = {
        ok: false,
        configured: true,
        mode: this.mode,
        error: err.message,
        checkedAt: Date.now(),
      };
      return this.lastHealth;
    }
  }

  // ---- Endpoints mapeados ao contrato docs/API_CONTRACT.md ----
  getClubBootstrap() {
    return this.request('GET', '/api/v1/club/bootstrap');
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
}

module.exports = { RlutApiClient };
