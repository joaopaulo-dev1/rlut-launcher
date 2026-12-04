'use strict';
// Empacotador ASAR puro em Node.js (formato Chromium Pickle compatível com Electron).
const fs = require('fs');
const path = require('path');

function buildTree(dir, payloads, state) {
  const node = { files: {} };
  const entries = fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name));
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) {
      node.files[ent.name] = buildTree(full, payloads, state);
    } else if (ent.isFile()) {
      const data = fs.readFileSync(full);
      node.files[ent.name] = {
        size: data.length,
        offset: String(state.offset),
      };
      payloads.push(data);
      state.offset += data.length;
    }
  }
  return node;
}

function packAsar(srcDir, outPath) {
  const payloads = [];
  const state = { offset: 0 };
  const headerObj = buildTree(srcDir, payloads, state);
  const headerStrBuf = Buffer.from(JSON.stringify(headerObj), 'utf8');

  // Pickle inner: [payloadSize:uint32][strLen:uint32][strBytes][0..3 padding bytes to 4-byte align]
  const strPaddedLen = Math.ceil(headerStrBuf.length / 4) * 4;
  const innerPayloadSize = 4 + strPaddedLen;
  const innerPickleSize = 4 + innerPayloadSize;

  // Outer size pickle: [4:uint32][innerPickleSize:uint32]
  const outHeader = Buffer.alloc(8 + innerPickleSize, 0);
  outHeader.writeUInt32LE(4, 0);
  outHeader.writeUInt32LE(innerPickleSize, 4);
  outHeader.writeUInt32LE(innerPayloadSize, 8);
  outHeader.writeUInt32LE(headerStrBuf.length, 12);
  headerStrBuf.copy(outHeader, 16);

  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  const fd = fs.openSync(outPath, 'w');
  try {
    fs.writeSync(fd, outHeader);
    for (const buf of payloads) {
      if (buf.length > 0) fs.writeSync(fd, buf);
    }
  } finally {
    fs.closeSync(fd);
  }

  return {
    outPath,
    fileCount: payloads.length,
    headerBytes: outHeader.length,
    totalBytes: outHeader.length + state.offset,
  };
}

if (require.main === module) {
  const src = process.argv[2] || path.resolve(__dirname, '..', 'app');
  const dst = process.argv[3] || path.resolve(__dirname, '..', 'dist', 'app.asar');
  const res = packAsar(src, dst);
  console.log(JSON.stringify(res, null, 2));
}

module.exports = { packAsar };
