'use strict';
const fs = require('fs');
const path = require('path');

const MAX_MEMORY_ENTRIES = 250;
const RETENTION_DAYS = 14;

const SENSITIVE_PATTERNS = [
  /(AUTH_PASSWORD|AUTH_LOGIN|epicuserid|epictoken|epicexchangecode|token|password|secret)=([^\s"']+)/gi,
  /(Bearer\s+)[A-Za-z0-9._-]+/gi,
];

function sanitizeValue(val) {
  if (val == null) return val;
  if (typeof val === 'string') {
    let out = val;
    for (const rx of SENSITIVE_PATTERNS) {
      out = out.replace(rx, (m, k) => `${k}=<REDACTED>`);
    }
    return out;
  }
  if (Array.isArray(val)) return val.map(sanitizeValue);
  if (typeof val === 'object') {
    const clean = {};
    for (const [k, v] of Object.entries(val)) {
      if (/password|token|secret|auth_login|exchangecode/i.test(k)) {
        clean[k] = '<REDACTED>';
      } else {
        clean[k] = sanitizeValue(v);
      }
    }
    return clean;
  }
  return val;
}

function localTimestamp(date = new Date()) {
  const pad = (n, l = 2) => String(n).padStart(l, '0');
  const tzMin = -date.getTimezoneOffset();
  const sign = tzMin >= 0 ? '+' : '-';
  const abs = Math.abs(tzMin);
  return (
    `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}` +
    `T${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${pad(date.getMilliseconds(), 3)}` +
    `${sign}${pad(Math.floor(abs / 60))}:${pad(abs % 60)}`
  );
}

function dateStamp(date = new Date()) {
  const pad = n => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

class Logger {
  constructor(logsDir) {
    this.logsDir = logsDir;
    this.entries = [];
    this.currentLogFile = path.join(this.logsDir, `rlut-${dateStamp()}.log`);
    this._ensureDir();
    this._pruneOldLogs();
  }

  _ensureDir() {
    try {
      fs.mkdirSync(this.logsDir, { recursive: true });
    } catch {
      // fallback silently if dir creation fails; writes will be guarded
    }
  }

  _pruneOldLogs() {
    try {
      const cutoff = Date.now() - RETENTION_DAYS * 86400000;
      for (const name of fs.readdirSync(this.logsDir)) {
        if (!/^rlut-\d{4}-\d{2}-\d{2}\.log$/.test(name)) continue;
        const full = path.join(this.logsDir, name);
        const st = fs.statSync(full);
        if (st.mtimeMs < cutoff) fs.unlinkSync(full);
      }
    } catch {
      // ignore cleanup failures
    }
  }

  log(level, operation, message, details = {}) {
    const now = new Date();
    const entry = {
      timestamp: localTimestamp(now),
      level: String(level || 'INFO').toUpperCase(),
      operation: String(operation || 'SYSTEM'),
      message: sanitizeValue(String(message || '')),
      details: sanitizeValue(details || {}),
    };

    this.entries.push(entry);
    if (this.entries.length > MAX_MEMORY_ENTRIES) {
      this.entries.splice(0, this.entries.length - MAX_MEMORY_ENTRIES);
    }

    this.currentLogFile = path.join(this.logsDir, `rlut-${dateStamp(now)}.log`);
    const detailStr = Object.keys(entry.details).length ? ` | ${JSON.stringify(entry.details)}` : '';
    const line = `[${entry.timestamp}] [${entry.level}] [${entry.operation}] ${entry.message}${detailStr}\n`;

    try {
      this._ensureDir();
      fs.appendFileSync(this.currentLogFile, line, 'utf8');
    } catch {
      // keep in memory even if disk write fails
    }

    return entry;
  }

  info(operation, message, details) { return this.log('INFO', operation, message, details); }
  warn(operation, message, details) { return this.log('WARN', operation, message, details); }
  error(operation, message, details) { return this.log('ERROR', operation, message, details); }
  debug(operation, message, details) { return this.log('DEBUG', operation, message, details); }

  getRecent(limit = 80) {
    const n = Math.max(1, Math.min(MAX_MEMORY_ENTRIES, Number(limit) || 80));
    return this.entries.slice(-n).reverse();
  }

  getInfo() {
    return {
      logsDir: this.logsDir,
      currentLogFile: this.currentLogFile,
    };
  }
}

module.exports = { Logger, sanitizeValue };
