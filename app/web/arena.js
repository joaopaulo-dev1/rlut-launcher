'use strict';
/* =========================================================================
   Fundo: arena de Rocket League renderizada em canvas (perspectiva real),
   desfocada via CSS. Se existir assets/background.jpg, ela substitui o canvas.
   ========================================================================= */
function drawArena(cv) {
  const W = 1920, H = 1080;
  cv.width = W; cv.height = H;
  const c = cv.getContext('2d');
  let seed = 7;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };

  // câmera atrás do gol azul, olhando para o gol laranja
  const F = 1660, HZ = 250, CAM_H = 0.55, CAM_D = 1.9;
  const P = (x, d, h = 0) => { const z = d + CAM_D; return [960 + x * F / z, HZ + (CAM_H - h) * F / z]; };
  const poly = (pts, fill) => { c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.fillStyle = fill; c.fill(); };
  const line = (pts, stroke, w, blur = 0) => {
    c.save(); c.beginPath(); pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
    c.strokeStyle = stroke; c.lineWidth = w; c.lineCap = 'round'; c.lineJoin = 'round';
    if (blur) { c.shadowColor = stroke; c.shadowBlur = blur; }
    c.stroke(); c.restore();
  };
  const glow = (x, y, r, color, a = 1) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color); g.addColorStop(1, 'rgba(0,0,0,0)');
    c.globalAlpha = a; c.fillStyle = g; c.fillRect(x - r, y - r, r * 2, r * 2); c.globalAlpha = 1;
  };
  const D0 = -0.85, D1 = 1.3, WALL = 0.48;
  const BLUE = '#2f8dff', ORANGE = '#ff8a1f';

  /* céu / estrutura */
  let g = c.createLinearGradient(0, 0, 0, 560);
  g.addColorStop(0, '#04060d'); g.addColorStop(0.55, '#0b1426'); g.addColorStop(1, '#16233d');
  c.fillStyle = g; c.fillRect(0, 0, W, H);

  /* arquibancadas + torcida */
  c.save();
  c.beginPath(); c.moveTo(0, 70); c.quadraticCurveTo(960, -30, W, 70); c.lineTo(W, 520); c.quadraticCurveTo(960, 330, 0, 520); c.closePath(); c.clip();
  g = c.createLinearGradient(0, 60, 0, 520); g.addColorStop(0, '#0a1222'); g.addColorStop(1, '#1b2b49');
  c.fillStyle = g; c.fillRect(0, 0, W, 600);
  const crowd = ['#2f6bff', '#ff7a1a', '#e9eef8', '#5a6d96', '#2a3a5c', '#ffd27a'];
  for (let i = 0; i < 16000; i++) {
    const x = rnd() * W, y = 60 + rnd() * 480, s = 2 + rnd() * 3;
    c.globalAlpha = 0.25 + rnd() * 0.55;
    c.fillStyle = crowd[Math.floor(rnd() * crowd.length)];
    c.fillRect(x, y, s, s * 1.4);
  }
  c.globalAlpha = 1;
  for (let i = 0; i < 10; i++) line([[0, 120 + i * 42], [960, 30 + i * 42], [W, 120 + i * 42]].map(([x, y]) => [x, y]), 'rgba(6,10,20,.55)', 6);
  c.restore();

  /* refletores (estruturas de luz nos cantos) */
  c.globalCompositeOperation = 'lighter';
  const rig = (x0, y0, x1, y1, n) => { for (let i = 0; i < n; i++) { const k = i / (n - 1), x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k; glow(x, y, 26, 'rgba(225,240,255,.9)'); glow(x, y, 7, '#fff'); } };
  for (let r = 0; r < 3; r++) { rig(30, 160 + r * 18, 360, 96 + r * 18, 15); rig(1560, 96 + r * 18, 1890, 160 + r * 18, 15); }
  glow(200, 130, 420, 'rgba(150,190,255,.22)'); glow(1720, 130, 420, 'rgba(150,190,255,.22)');
  glow(960, 330, 900, 'rgba(110,150,230,.16)');
  c.globalCompositeOperation = 'source-over';

  /* paredes laterais e do fundo (vidro escuro com grade) */
  const wallPanel = (pts, a) => poly(pts, `rgba(60,100,170,${a})`);
  wallPanel([P(-1, D0, 0), P(-1, D1, 0), P(-1, D1, WALL), P(-1, D0, WALL)], 0.22);
  wallPanel([P(1, D0, 0), P(1, D1, 0), P(1, D1, WALL), P(1, D0, WALL)], 0.22);
  wallPanel([P(-1, D1, 0), P(1, D1, 0), P(1, D1, WALL), P(-1, D1, WALL)], 0.3);
  for (let i = 0; i <= 12; i++) {
    const d = D0 + (D1 - D0) * i / 12;
    line([P(-1, d, 0), P(-1, d, WALL)], 'rgba(140,180,255,.12)', 2);
    line([P(1, d, 0), P(1, d, WALL)], 'rgba(140,180,255,.12)', 2);
  }
  for (let i = 0; i <= 10; i++) { const x = -1 + i / 5; line([P(x, D1, 0), P(x, D1, WALL)], 'rgba(140,180,255,.12)', 2); }

  /* gramado com listras */
  const STR = 14;
  for (let i = 0; i < STR; i++) {
    const d0 = D0 + (D1 - D0) * i / STR, d1 = D0 + (D1 - D0) * (i + 1) / STR;
    poly([P(-1, d0), P(1, d0), P(1, d1), P(-1, d1)], i % 2 ? '#2a7436' : '#246730');
  }
  // tonalidade dos times (metade azul perto, laranja longe) + névoa
  g = c.createLinearGradient(0, P(0, D1)[1], 0, H);
  g.addColorStop(0, 'rgba(255,140,40,.20)'); g.addColorStop(0.28, 'rgba(255,140,40,.05)'); g.addColorStop(0.42, 'rgba(40,120,255,.06)'); g.addColorStop(1, 'rgba(40,120,255,.20)');
  poly([P(-1, D0), P(1, D0), P(1, D1), P(-1, D1)], g);
  g = c.createLinearGradient(0, P(0, D1)[1], 0, H); g.addColorStop(0, 'rgba(10,18,34,.55)'); g.addColorStop(0.5, 'rgba(10,18,34,0)');
  poly([P(-1, D0), P(1, D0), P(1, D1), P(-1, D1)], g);

  /* linhas do campo */
  const W1 = 'rgba(255,255,255,.75)';
  line([P(-0.97, D0), P(-0.97, D1 - 0.03), P(0.97, D1 - 0.03), P(0.97, D0)], W1, 4);
  line([P(-0.97, 0), P(0.97, 0)], W1, 4);
  const circ = []; for (let a = 0; a <= 64; a++) { const t = a / 64 * Math.PI * 2; circ.push(P(Math.cos(t) * 0.26, Math.sin(t) * 0.26)); }
  line(circ, W1, 4);
  line([P(-0.45, D1 - 0.03), P(-0.45, D1 - 0.36), P(0.45, D1 - 0.36), P(0.45, D1 - 0.03)], W1, 3);

  /* gol laranja com rede hexagonal */
  const GX = 0.24, GH = 0.21;
  c.save();
  c.beginPath(); [P(-GX, D1, 0), P(GX, D1, 0), P(GX, D1, GH), P(-GX, D1, GH)].forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y))); c.closePath(); c.clip();
  const [gx0, gy1] = P(-GX, D1, 0), [gx1, gy0] = P(GX, D1, GH);
  c.fillStyle = '#1a0c05'; c.fillRect(gx0, gy0, gx1 - gx0, gy1 - gy0);
  c.strokeStyle = 'rgba(255,150,60,.45)'; c.lineWidth = 1.5;
  for (let y = gy0, r = 0; y < gy1 + 10; y += 9, r++) for (let x = gx0 - 10 + (r % 2) * 8; x < gx1 + 10; x += 16) {
    c.beginPath(); for (let k = 0; k < 6; k++) { const t = Math.PI / 3 * k; c[k ? 'lineTo' : 'moveTo'](x + Math.cos(t) * 5, y + Math.sin(t) * 5); } c.closePath(); c.stroke();
  }
  c.restore();
  line([P(-GX, D1, 0), P(-GX, D1, GH), P(GX, D1, GH), P(GX, D1, 0)], ORANGE, 6, 26);
  line([P(-GX, D1, 0), P(-GX, D1, GH), P(GX, D1, GH), P(GX, D1, 0)], '#ffe0b8', 2);

  /* frisos luminosos das paredes */
  const trim = (x, color) => { line([P(x, D0, 0.015), P(x, 0, 0.015)], BLUE, 5, 22); line([P(x, 0, 0.015), P(x, D1, 0.015)], ORANGE, 5, 22); line([P(x, D0, WALL), P(x, D1, WALL)], color, 3, 16); };
  trim(-1, 'rgba(120,170,255,.7)'); trim(1, 'rgba(120,170,255,.7)');
  line([P(-1, D1, 0.015), P(-GX, D1, 0.015)], ORANGE, 5, 22); line([P(GX, D1, 0.015), P(1, D1, 0.015)], ORANGE, 5, 22);
  line([P(-1, D1, WALL), P(1, D1, WALL)], 'rgba(255,170,90,.8)', 3, 18);

  /* boost pads */
  c.globalCompositeOperation = 'lighter';
  const pad = (x, d, big) => {
    const [px, py] = P(x, d), z = d + CAM_D, rx = (big ? 0.07 : 0.035) * F / z;
    c.save(); c.translate(px, py); c.scale(1, CAM_H / z * 0.9 + 0.15);
    glow(0, 0, rx * 2.4, big ? 'rgba(255,170,40,.9)' : 'rgba(255,200,90,.8)');
    c.beginPath(); c.arc(0, 0, rx, 0, Math.PI * 2); c.fillStyle = big ? '#ffb43a' : '#ffd27a'; c.fill();
    c.restore();
  };
  [[-0.88, 1.0], [0.88, 1.0], [-0.92, 0], [0.92, 0], [-0.88, -0.75], [0.88, -0.75]].forEach(([x, d]) => pad(x, d, true));
  [[-0.45, 0.6], [0.45, 0.6], [0, 0.85], [-0.7, 0.3], [0.7, 0.3], [-0.45, -0.3], [0.45, -0.3], [0, -0.55], [-0.2, 0.25], [0.2, 0.25], [-0.7, -0.45], [0.7, -0.45]].forEach(([x, d]) => pad(x, d, false));
  c.globalCompositeOperation = 'source-over';

  /* carros e bola */
  const car = (x, d, color, dir) => {
    const [px, py] = P(x, d), z = d + CAM_D, s = F / z;
    const w = 0.12 * s, h = 0.045 * s;
    c.globalCompositeOperation = 'lighter';
    const tg = c.createLinearGradient(px, py - h * 0.6, px, py - h * 0.6 - dir * 0.5 * s * 0.4);
    tg.addColorStop(0, color); tg.addColorStop(1, 'rgba(0,0,0,0)');
    c.fillStyle = tg; c.fillRect(px - w * 0.18, py - h * 0.6 - (dir > 0 ? 0.2 * s : 0), w * 0.36, 0.2 * s);
    c.globalCompositeOperation = 'source-over';
    c.fillStyle = 'rgba(0,0,0,.45)'; c.beginPath(); c.ellipse(px, py, w * 0.62, h * 0.35, 0, 0, Math.PI * 2); c.fill();
    c.fillStyle = color; c.beginPath(); c.roundRect(px - w / 2, py - h * 1.2, w, h, h * 0.3); c.fill();
    c.fillStyle = '#0b1220'; c.beginPath(); c.roundRect(px - w * 0.3, py - h * 1.75, w * 0.6, h * 0.65, h * 0.25); c.fill();
    c.fillStyle = '#fff'; glow(px - w * 0.36, py - h * 0.8, h * 0.6, 'rgba(255,255,255,.8)'); glow(px + w * 0.36, py - h * 0.8, h * 0.6, 'rgba(255,255,255,.8)');
  };
  car(0.38, 0.75, ORANGE, 1);
  car(-0.32, -0.32, BLUE, -1);
  const [bx, by] = P(0.06, 0.2, 0.14), [sx, sy] = P(0.06, 0.2, 0), br = 0.05 * F / 2.1;
  c.fillStyle = 'rgba(0,0,0,.4)'; c.beginPath(); c.ellipse(sx, sy, br, br * 0.3, 0, 0, Math.PI * 2); c.fill();
  c.globalCompositeOperation = 'lighter'; glow(bx, by, br * 3, 'rgba(180,210,255,.35)'); c.globalCompositeOperation = 'source-over';
  g = c.createRadialGradient(bx - br * 0.35, by - br * 0.4, br * 0.1, bx, by, br);
  g.addColorStop(0, '#ffffff'); g.addColorStop(0.5, '#c9d3e3'); g.addColorStop(1, '#4c5668');
  c.fillStyle = g; c.beginPath(); c.arc(bx, by, br, 0, Math.PI * 2); c.fill();

  /* linha curva branca em primeiro plano (como no menu original) e neblina */
  c.save(); c.beginPath(); c.moveTo(-120, 1020); c.quadraticCurveTo(700, 860, 2040, 935);
  c.strokeStyle = 'rgba(255,255,255,.6)'; c.lineWidth = 9; c.stroke(); c.restore();
  c.globalCompositeOperation = 'lighter';
  glow(960, P(0, D1)[1] - 20, 760, 'rgba(120,160,230,.12)');
  c.globalCompositeOperation = 'source-over';
}

/* =========================================================================
   CAMPO 3D ESTILO ROCKET LEAGUE (DFH Stadium / Champions Field em perspectiva)
   Usado na tela de Elenco (.pitch) e no card de prévia do Elenco (.pva-pitch).
   ========================================================================= */
function renderRocketArenaPitchSVG(opts = {}) {
  const compact = Boolean(opts.compact);
  const uid = opts.idPrefix || (compact ? 'rlp-m' : 'rlp-f');
  const cls = opts.className != null ? opts.className : (compact ? '' : 'pitch stg');

  // Projeção 3D em perspectiva calibrada para o viewBox 1300x780:
  // x ∈ [-1, 1] (esq -> dir), y ∈ [-1, 1] (gol Laranja topo -> gol Azul base), z ≥ 0 (altura da parede/gol)
  const proj = (x, y, z = 0) => {
    const t = (y + 1) * 0.5;
    const s = 0.63 + 0.37 * t;
    const sx = 650 + x * 598 * s;
    const sy = 108 + 648 * Math.pow(Math.max(0, t), 1.07) - z * 238 * s;
    return [Number(sx.toFixed(1)), Number(sy.toFixed(1)), s];
  };
  const pt = (x, y, z = 0) => {
    const [sx, sy] = proj(x, y, z);
    return `${sx},${sy}`;
  };
  const poly = pts => `M${pts.map(p => pt(p[0], p[1], p[2] || 0)).join(' L')}Z`;
  const line = (a, b) => `M${pt(a[0], a[1], a[2] || 0)} L${pt(b[0], b[1], b[2] || 0)}`;

  // Contorno octogonal real do Rocket League (cantos chanfrados em 45° — característica icônica da arena!)
  const C = 0.78;
  const floorPts = [
    [-C, -1], [C, -1],
    [1, -C], [1, C],
    [C, 1], [-C, 1],
    [-1, C], [-1, -C],
  ];

  // Base 3D externa (espessura do deck da arena flutuante)
  const deckPts = [
    [-1, C, 0], [-C, 1, 0], [C, 1, 0], [1, C, 0],
    [1, C, -0.065], [C, 1, -0.065], [-C, 1, -0.065], [-1, C, -0.065],
  ];

  // Faixas de grama cortada alternadas em perspectiva (clipadas ao piso octogonal)
  const stripeBands = [];
  const N_STRIPES = 10;
  for (let i = 0; i < N_STRIPES; i++) {
    if (i % 2 === 0) continue;
    const y0 = -1 + (2 * i) / N_STRIPES;
    const y1 = -1 + (2 * (i + 1)) / N_STRIPES;
    stripeBands.push(`<path d="${poly([[-1.04, y0], [1.04, y0], [1.04, y1], [-1.04, y1]])}" fill="rgba(255,255,255,0.048)"/>`);
  }

  // Paredes 3D da arena: base metálica escura + vidro hexagonal translúcido + trilho LED (Laranja topo / Azul base)
  const wallH = 0.34;
  const railH = 0.085;
  const wallSeg = (a, b, colorHex, glowAlpha = 0.55) => {
    const basePoly = poly([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], railH], [a[0], a[1], railH]]);
    const glassPoly = poly([[a[0], a[1], railH], [b[0], b[1], railH], [b[0], b[1], wallH], [a[0], a[1], wallH]]);
    return `
      <path d="${basePoly}" fill="url(#${uid}-wallbase)" stroke="rgba(255,255,255,0.12)" stroke-width="1"/>
      <path d="${glassPoly}" fill="url(#${uid}-hex)" opacity="${glowAlpha}"/>
      <path d="${glassPoly}" fill="${colorHex}" opacity="0.11" stroke="${colorHex}" stroke-opacity="0.42" stroke-width="1.4"/>
      <path d="${line([a[0], a[1], railH], [b[0], b[1], railH])}" stroke="${colorHex}" stroke-width="3.2" stroke-linecap="round" filter="url(#${uid}-glow)"/>
      <path d="${line([a[0], a[1], wallH], [b[0], b[1], wallH])}" stroke="${colorHex}" stroke-opacity="0.55" stroke-width="1.6"/>
    `;
  };

  // Paredes traseira (Laranja) + cantos chanfrados + laterais divididas em metade Laranja / Azul
  const gx = 0.29; // meia-largura do gol
  const gh = 0.23; // altura do gol
  const gd = 0.17; // profundidade do gol recuado

  const backWalls = [
    wallSeg([-C, -1], [-gx, -1], '#ff8c2b', 0.65),
    wallSeg([gx, -1], [C, -1], '#ff8c2b', 0.65),
    wallSeg([-1, -C], [-C, -1], '#ff8c2b', 0.60),
    wallSeg([C, -1], [1, -C], '#ff8c2b', 0.60),
    wallSeg([-1, 0], [-1, -C], '#ff8c2b', 0.45),
    wallSeg([1, -C], [1, 0], '#ff8c2b', 0.45),
    wallSeg([-1, C], [-1, 0], '#2fd4ff', 0.45),
    wallSeg([1, 0], [1, C], '#2fd4ff', 0.45),
    // Cantos inferiores com parede mais baixa para não atrapalhar os cards nem o banco
    `<path d="${poly([[-1, C, 0], [-C, 1, 0], [-C, 1, railH], [-1, C, railH]])}" fill="url(#${uid}-wallbase)"/>`,
    `<path d="${line([-1, C, railH], [-C, 1, railH])}" stroke="#2fd4ff" stroke-width="3" filter="url(#${uid}-glow)"/>`,
    `<path d="${poly([[C, 1, 0], [1, C, 0], [1, C, railH], [C, 1, railH]])}" fill="url(#${uid}-wallbase)"/>`,
    `<path d="${line([C, 1, railH], [1, C, railH])}" stroke="#2fd4ff" stroke-width="3" filter="url(#${uid}-glow)"/>`,
  ].join('');

  // Gol 3D Recuado LARANJA (topo, y = -1 -> -1 - gd)
  const orangeGoal = `
    <g class="rl-goal-orange">
      <path d="${poly([[-gx, -1, 0], [gx, -1, 0], [gx, -1 - gd, 0], [-gx, -1 - gd, 0]])}" fill="#2b1407"/>
      <path d="${poly([[-gx, -1 - gd, 0], [gx, -1 - gd, 0], [gx, -1 - gd, gh], [-gx, -1 - gd, gh]])}" fill="#3a1908" stroke="#ff8c2b" stroke-opacity="0.5" stroke-width="1.2"/>
      <path d="${poly([[-gx, -1 - gd, 0], [gx, -1 - gd, 0], [gx, -1 - gd, gh], [-gx, -1 - gd, gh]])}" fill="url(#${uid}-hex)" opacity="0.72"/>
      <path d="${poly([[-gx, -1, 0], [-gx, -1 - gd, 0], [-gx, -1 - gd, gh], [-gx, -1, gh]])}" fill="#4d220a" opacity="0.88" stroke="#ff9436" stroke-opacity="0.45" stroke-width="1"/>
      <path d="${poly([[gx, -1, 0], [gx, -1 - gd, 0], [gx, -1 - gd, gh], [gx, -1, gh]])}" fill="#4d220a" opacity="0.88" stroke="#ff9436" stroke-opacity="0.45" stroke-width="1"/>
      <path d="${poly([[-gx, -1, gh], [gx, -1, gh], [gx, -1 - gd, gh], [-gx, -1 - gd, gh]])}" fill="#ff7b1c" opacity="0.22" stroke="#ffb35c" stroke-opacity="0.65" stroke-width="1.2"/>
      <!-- Trave frontal brilhante Laranja -->
      <path d="M${pt(-gx, -1, 0)} L${pt(-gx, -1, gh)} L${pt(gx, -1, gh)} L${pt(gx, -1, 0)}" fill="none" stroke="#ff9a38" stroke-width="5" stroke-linejoin="round" filter="url(#${uid}-glow)"/>
      <path d="M${pt(-gx, -1, 0)} L${pt(-gx, -1, gh)} L${pt(gx, -1, gh)} L${pt(gx, -1, 0)}" fill="none" stroke="#fff2d6" stroke-width="1.8" stroke-linejoin="round"/>
      <!-- Reflexo de luz laranja derramando na grama -->
      <path d="${poly([[-gx * 1.18, -1], [gx * 1.18, -1], [gx * 1.42, -0.76], [-gx * 1.42, -0.76]])}" fill="url(#${uid}-oglow)"/>
    </g>
  `;

  // Gol 3D AZUL (base, y = +1) — moldura baixa + linha de gol brilhante + reflexo azul na grama
  const blueGoal = `
    <g class="rl-goal-blue">
      <path d="${poly([[-gx * 1.18, 1], [gx * 1.18, 1], [gx * 1.42, 0.76], [-gx * 1.42, 0.76]])}" fill="url(#${uid}-bglow)"/>
      <path d="${line([-gx, 1, 0], [gx, 1, 0])}" stroke="#38d9ff" stroke-width="6" stroke-linecap="round" filter="url(#${uid}-glow)"/>
      <path d="${line([-gx, 1, 0], [gx, 1, 0])}" stroke="#e0f9ff" stroke-width="2" stroke-linecap="round"/>
      <path d="${line([-gx, 1, 0], [-gx, 1, 0.085])}" stroke="#38d9ff" stroke-width="4.5" stroke-linecap="round" filter="url(#${uid}-glow)"/>
      <path d="${line([gx, 1, 0], [gx, 1, 0.085])}" stroke="#38d9ff" stroke-width="4.5" stroke-linecap="round" filter="url(#${uid}-glow)"/>
    </g>
  `;

  // Marcações autênticas de campo Rocket League (círculo central + áreas compactas de gol + borda chanfrada)
  const circlePts = (cx, cy, rx, ry, segs = 40) => {
    const arr = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2;
      arr.push(pt(cx + Math.cos(a) * rx, cy + Math.sin(a) * ry, 0));
    }
    return `M${arr.join(' L')}Z`;
  };

  // Áreas compactas estilo DFH Stadium (não a grande área gigante do futebol)
  const boxTopOuter = `M${pt(-0.44, -1)} L${pt(-0.44, -0.76)} L${pt(0.44, -0.76)} L${pt(0.44, -1)}`;
  const boxTopInner = `M${pt(-0.31, -1)} L${pt(-0.31, -0.88)} L${pt(0.31, -0.88)} L${pt(0.31, -1)}`;
  const boxBotOuter = `M${pt(-0.44, 1)} L${pt(-0.44, 0.76)} L${pt(0.44, 0.76)} L${pt(0.44, 1)}`;
  const boxBotInner = `M${pt(-0.31, 1)} L${pt(-0.31, 0.88)} L${pt(0.31, 0.88)} L${pt(0.31, 1)}`;

  // Detalhe sutil da bola/círculo central no meio de campo
  const [mcx, mcy, ms] = proj(0, 0, 0);
  const centerEmblem = `
    <path d="${circlePts(0, 0, 0.23, 0.19)}" fill="rgba(255,255,255,0.035)" stroke="rgba(255,255,255,0.48)" stroke-width="2.6"/>
    <path d="${circlePts(0, 0, 0.165, 0.135)}" fill="none" stroke="rgba(47,224,210,0.32)" stroke-width="1.5" stroke-dasharray="10 8"/>
    <ellipse cx="${mcx}" cy="${mcy}" rx="${(15 * ms).toFixed(1)}" ry="${(7.5 * ms).toFixed(1)}" fill="rgba(255,255,255,0.22)" stroke="rgba(255,255,255,0.75)" stroke-width="2"/>
  `;

  return `<svg class="${cls}" viewBox="0 0 1300 780" preserveAspectRatio="none">
    <defs>
      <linearGradient id="${uid}-turf" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#1a5e34"/>
        <stop offset="48%" stop-color="#16522c"/>
        <stop offset="100%" stop-color="#0d3b1f"/>
      </linearGradient>
      <linearGradient id="${uid}-teamwash" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ff7a1a" stop-opacity="0.22"/>
        <stop offset="44%" stop-color="#ff7a1a" stop-opacity="0.02"/>
        <stop offset="56%" stop-color="#00c8ff" stop-opacity="0.02"/>
        <stop offset="100%" stop-color="#00b4ff" stop-opacity="0.24"/>
      </linearGradient>
      <radialGradient id="${uid}-spot" cx="50%" cy="50%" r="54%">
        <stop offset="0%" stop-color="#ffffff" stop-opacity="0.14"/>
        <stop offset="65%" stop-color="#9cf0ff" stop-opacity="0.03"/>
        <stop offset="100%" stop-color="#040812" stop-opacity="0.34"/>
      </radialGradient>
      <linearGradient id="${uid}-wallbase" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#222d42"/>
        <stop offset="100%" stop-color="#0b111d"/>
      </linearGradient>
      <linearGradient id="${uid}-oglow" x1="0" y1="0" x2="0" y2="1">
        <stop offset="0%" stop-color="#ff8c24" stop-opacity="0.52"/>
        <stop offset="100%" stop-color="#ff8c24" stop-opacity="0"/>
      </linearGradient>
      <linearGradient id="${uid}-bglow" x1="0" y1="1" x2="0" y2="0">
        <stop offset="0%" stop-color="#29d3ff" stop-opacity="0.48"/>
        <stop offset="100%" stop-color="#29d3ff" stop-opacity="0"/>
      </linearGradient>
      <pattern id="${uid}-hex" width="26" height="22" patternUnits="userSpaceOnUse">
        <path d="M6.5 0 L19.5 0 L26 11 L19.5 22 L6.5 22 L0 11 Z" fill="none" stroke="rgba(190,235,255,0.38)" stroke-width="1.15"/>
      </pattern>
      <filter id="${uid}-glow" x="-25%" y="-25%" width="150%" height="150%">
        <feGaussianBlur stdDeviation="3.2" result="b"/>
        <feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge>
      </filter>
      <clipPath id="${uid}-floorclip">
        <path d="${poly(floorPts)}"/>
      </clipPath>
    </defs>

    <!-- Espessura 3D frontal do deck da arena -->
    <path d="${poly(deckPts)}" fill="#0a1220" stroke="rgba(47,224,210,0.28)" stroke-width="1.5"/>

    <!-- Paredes 3D traseiras e laterais com gaiola hexagonal translúcida -->
    ${backWalls}

    <!-- Gol 3D recuado LARANJA (fundo) -->
    ${orangeGoal}

    <!-- Gramado octogonal chanfrado + faixas cortadas + iluminação de estádio -->
    <g clip-path="url(#${uid}-floorclip)">
      <path d="${poly(floorPts)}" fill="url(#${uid}-turf)"/>
      ${stripeBands.join('')}
      <path d="${poly(floorPts)}" fill="url(#${uid}-teamwash)"/>
      <path d="${poly(floorPts)}" fill="url(#${uid}-spot)"/>
    </g>

    <!-- Marcações brancas da arena Rocket League -->
    <path d="${poly(floorPts)}" fill="none" stroke="rgba(255,255,255,0.62)" stroke-width="3"/>
    <path d="${line([-1, 0], [1, 0])}" stroke="rgba(255,255,255,0.52)" stroke-width="3"/>
    ${centerEmblem}
    <path d="${boxTopOuter}" fill="none" stroke="rgba(255,196,138,0.62)" stroke-width="2.6"/>
    <path d="${boxTopInner}" fill="none" stroke="rgba(255,196,138,0.45)" stroke-width="2"/>
    <path d="${boxBotOuter}" fill="none" stroke="rgba(145,232,255,0.65)" stroke-width="2.6"/>
    <path d="${boxBotInner}" fill="none" stroke="rgba(145,232,255,0.48)" stroke-width="2"/>

    <!-- Gol 3D AZUL (frente) -->
    ${blueGoal}
  </svg>`;
}

/* =========================================================================
   CAMPO 3D DE TELA INTEIRA (1920x1080) PARA O ELENCO — Estilo EA SPORTS FC 26
   Estádio completo de Rocket League (Champions Field / DFH Stadium) ocupando
   100% da tela: arquibancadas iluminadas, paredes hexagonais, gramado amplo
   de ponta a ponta com faixas cortadas, círculo central e gol 3D embaixo.
   Sem boosts no campo (conforme solicitado). Cacheado em canvas offscreen.
   ========================================================================= */
let _fullSquadArenaCache = null;

function drawFullScreenSquadArena(cv) {
  if (!cv) return;
  const W = 1920, H = 1080;
  cv.width = W;
  cv.height = H;
  const dst = cv.getContext('2d');
  if (!dst) return;

  if (_fullSquadArenaCache) {
    dst.drawImage(_fullSquadArenaCache, 0, 0);
    return;
  }

  const off = document.createElement('canvas');
  off.width = W;
  off.height = H;
  const c = off.getContext('2d');

  let seed = 42;
  const rnd = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Projeção 3D elevada estilo FC 26 Elenco:
  // x ∈ [-1.35, 1.35] (largura), y ∈ [-1, 1] (-1 = fundo/topo, +1 = frente/base), z >= 0 (altura)
  const proj = (x, y, z = 0) => {
    const t = (y + 1) * 0.5; // 0 topo -> 1 base
    const persp = 0.56 + 0.62 * Math.pow(Math.max(0, t), 1.06);
    const sx = 960 + x * 785 * persp;
    const sy = 148 + 895 * Math.pow(Math.max(0, t), 1.08) - z * 290 * persp;
    return [sx, sy, persp];
  };

  const poly = (pts, fill, stroke = null, lw = 1) => {
    c.beginPath();
    pts.forEach((p, i) => {
      const [sx, sy] = proj(p[0], p[1], p[2] || 0);
      if (i === 0) c.moveTo(sx, sy);
      else c.lineTo(sx, sy);
    });
    c.closePath();
    if (fill) { c.fillStyle = fill; c.fill(); }
    if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw; c.stroke(); }
  };

  const line = (pts, stroke, lw = 2.5, blur = 0, shadowColor = null) => {
    c.save();
    c.beginPath();
    pts.forEach((p, i) => {
      const [sx, sy] = proj(p[0], p[1], p[2] || 0);
      if (i === 0) c.moveTo(sx, sy);
      else c.lineTo(sx, sy);
    });
    c.strokeStyle = stroke;
    c.lineWidth = lw;
    c.lineCap = 'round';
    c.lineJoin = 'round';
    if (blur) {
      c.shadowColor = shadowColor || stroke;
      c.shadowBlur = blur;
    }
    c.stroke();
    c.restore();
  };

  const glow = (x, y, r, color, a = 1) => {
    const g = c.createRadialGradient(x, y, 0, x, y, r);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    c.save();
    c.globalAlpha = a;
    c.fillStyle = g;
    c.fillRect(x - r, y - r, r * 2, r * 2);
    c.restore();
  };

  // 1. Fundo noturno do estádio (azul-marinho profundo no topo)
  const sky = c.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#040811');
  sky.addColorStop(0.22, '#091426');
  sky.addColorStop(0.55, '#0c1c31');
  sky.addColorStop(1, '#060c14');
  c.fillStyle = sky;
  c.fillRect(0, 0, W, H);

  // 2. Arquibancadas laterais e traseira envolvendo TODO o campo (idêntico à silhueta do FC 26)
  // Arquibancada traseira (topo)
  const backStand = c.createLinearGradient(0, 0, 0, 210);
  backStand.addColorStop(0, '#060c18');
  backStand.addColorStop(0.65, '#13233d');
  backStand.addColorStop(1, '#1c3152');
  c.fillStyle = backStand;
  c.fillRect(0, 0, W, 210);

  // Arquibancadas inclinadas esquerda e direita (degraus em perspectiva indo até as bordas da tela!)
  const drawSideStands = side => {
    const xOuter = side < 0 ? 0 : W;
    const [topInX, topInY] = proj(side * 1.06, -1, 0.24);
    const [botInX, botInY] = proj(side * 1.06, 1.04, 0.08);
    c.save();
    c.beginPath();
    c.moveTo(xOuter, 0);
    c.lineTo(topInX, 0);
    c.lineTo(topInX, topInY);
    c.lineTo(botInX, botInY);
    c.lineTo(xOuter, H);
    c.closePath();
    const sg = c.createLinearGradient(xOuter, 0, botInX, H);
    sg.addColorStop(0, '#070e1b');
    sg.addColorStop(0.5, '#12223a');
    sg.addColorStop(1, '#0c1626');
    c.fillStyle = sg;
    c.fill();
    c.clip();

    // Degraus arquitetônicos das arquibancadas (linhas diagonais em perspectiva)
    for (let tier = 0; tier < 16; tier++) {
      const k = tier / 16;
      const sx0 = topInX + (xOuter - topInX) * k;
      const sx1 = botInX + (xOuter - botInX) * k * 1.35;
      c.strokeStyle = tier % 4 === 0 ? 'rgba(130, 185, 255, 0.16)' : 'rgba(6, 12, 24, 0.62)';
      c.lineWidth = tier % 4 === 0 ? 2.5 : 5;
      c.beginPath();
      c.moveTo(sx0, 20 + k * 40);
      c.lineTo(sx1, H + 40);
      c.stroke();
    }

    // Faixa dourada/ciano sutil de publicidade / anel intermediário do estádio
    c.strokeStyle = side < 0 ? 'rgba(255, 198, 92, 0.34)' : 'rgba(92, 205, 255, 0.34)';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(topInX + (xOuter - topInX) * 0.42, 40);
    c.lineTo(botInX + (xOuter - botInX) * 0.56, H);
    c.stroke();

    // Torcida sutil (milhares de pontinhos iluminados nas arquibancadas)
    const palette = ['#2a5db0', '#4888d8', '#d8e6ff', '#f3b956', '#213659', '#ff8c3a'];
    for (let i = 0; i < 4200; i++) {
      const t = rnd();
      const depth = rnd();
      const cx = (topInX + (botInX - topInX) * t) + (xOuter - (topInX + (botInX - topInX) * t)) * depth;
      const cy = topInY * (1 - t) + (H + 20) * t - depth * 120;
      c.globalAlpha = 0.16 + rnd() * 0.34;
      c.fillStyle = palette[Math.floor(rnd() * palette.length)];
      c.fillRect(cx, cy, 2.2, 2.8);
    }
    c.restore();
  };
  drawSideStands(-1);
  drawSideStands(1);

  // Anel superior de arquibancada traseira + torcida distante
  c.save();
  for (let row = 0; row < 7; row++) {
    const y = 24 + row * 22;
    c.strokeStyle = row === 3 ? 'rgba(130, 195, 255, 0.22)' : 'rgba(6, 12, 24, 0.6)';
    c.lineWidth = row === 3 ? 2 : 4;
    c.beginPath();
    c.moveTo(220, y);
    c.lineTo(1700, y);
    c.stroke();
  }
  const backCrowd = ['#3a6fd1', '#ff9038', '#d5e4ff', '#28416b', '#f8d278'];
  for (let i = 0; i < 2400; i++) {
    const cx = 240 + rnd() * 1440;
    const cy = 16 + rnd() * 140;
    c.globalAlpha = 0.14 + rnd() * 0.32;
    c.fillStyle = backCrowd[Math.floor(rnd() * backCrowd.length)];
    c.fillRect(cx, cy, 2, 2.5);
  }
  c.restore();

  // 3. Superfície externa do gramado (borda escura entre a linha lateral e as arquibancadas)
  poly([[-1.18, -1.04], [1.18, -1.04], [1.22, 1.08], [-1.22, 1.08]], '#0c2418');

  // 4. Gramado principal de TELA INTEIRA (Rocket League Champions Field — octógono sutilmente chanfrado)
  const C = 0.84;
  const fieldPts = [
    [-C, -1], [C, -1],
    [1.04, -C], [1.04, C],
    [C, 1.02], [-C, 1.02],
    [-1.04, C], [-1.04, -C],
  ];

  c.save();
  c.beginPath();
  fieldPts.forEach((p, i) => {
    const [sx, sy] = proj(p[0], p[1], 0);
    if (i === 0) c.moveTo(sx, sy);
    else c.lineTo(sx, sy);
  });
  c.closePath();
  c.clip();

  // Base do gramado com gradiente de profundidade realista
  const turfG = c.createLinearGradient(0, 140, 0, H);
  turfG.addColorStop(0, '#174f2d');
  turfG.addColorStop(0.35, '#1d6238');
  turfG.addColorStop(0.72, '#185430');
  turfG.addColorStop(1, '#113c22');
  c.fillStyle = turfG;
  c.fillRect(0, 0, W, H);

  // 14 faixas horizontais de grama cortada alternadas (efeito estádio FC 26)
  const STRIPES = 14;
  for (let i = 0; i < STRIPES; i++) {
    if (i % 2 === 0) continue;
    const y0 = -1 + (2.02 * i) / STRIPES;
    const y1 = -1 + (2.02 * (i + 1)) / STRIPES;
    poly([[-1.15, y0], [1.15, y0], [1.15, y1], [-1.15, y1]], 'rgba(255, 255, 255, 0.048)');
  }

  // Sutil wash de cor Laranja (longe) e Azul (perto) característico do Rocket League
  const wash = c.createLinearGradient(0, 140, 0, H);
  wash.addColorStop(0, 'rgba(255, 132, 36, 0.14)');
  wash.addColorStop(0.35, 'rgba(255, 132, 36, 0.02)');
  wash.addColorStop(0.65, 'rgba(40, 190, 255, 0.02)');
  wash.addColorStop(1, 'rgba(36, 178, 255, 0.14)');
  c.fillStyle = wash;
  c.fillRect(0, 0, W, H);

  // Luz central dos refletores sobre o gramado
  c.globalCompositeOperation = 'lighter';
  glow(960, 490, 720, 'rgba(210, 255, 232, 0.12)', 1);
  c.globalCompositeOperation = 'source-over';
  c.restore();

  // 5. Paredes translúcidas Rocket League com trilhos LED (Laranja topo -> Azul frente)
  const wallH = 0.22;
  const railH = 0.055;
  const drawWall = (a, b, ledCol, alpha = 0.22) => {
    poly([[a[0], a[1], 0], [b[0], b[1], 0], [b[0], b[1], railH], [a[0], a[1], railH]], 'rgba(14, 22, 36, 0.85)');
    poly([[a[0], a[1], railH], [b[0], b[1], railH], [b[0], b[1], wallH], [a[0], a[1], wallH]], `rgba(95, 155, 230, ${alpha * 0.55})`, `rgba(175, 220, 255, ${alpha})`, 1.2);
    line([[a[0], a[1], railH], [b[0], b[1], railH]], ledCol, 3.2, 16, ledCol);
    line([[a[0], a[1], wallH], [b[0], b[1], wallH]], 'rgba(200, 230, 255, 0.32)', 1.4);
  };
  const gx = 0.25;
  drawWall([-C, -1], [-gx, -1], '#ff8f34', 0.35);
  drawWall([gx, -1], [C, -1], '#ff8f34', 0.35);
  drawWall([-1.04, -C], [-C, -1], '#ff8f34', 0.3);
  drawWall([C, -1], [1.04, -C], '#ff8f34', 0.3);
  drawWall([-1.04, 0], [-1.04, -C], '#ff8f34', 0.24);
  drawWall([1.04, -C], [1.04, 0], '#ff8f34', 0.24);
  drawWall([-1.04, C], [-1.04, 0], '#38d9ff', 0.24);
  drawWall([1.04, 0], [1.04, C], '#38d9ff', 0.24);

  // 6. Linhas brancas nítidas do campo (perímetro, meio-campo, círculo central, áreas de gol)
  const LINE_W = 'rgba(235, 250, 242, 0.62)';
  const LINE_S = 'rgba(225, 248, 238, 0.42)';
  line([...fieldPts, fieldPts[0]], LINE_W, 3);
  line([[-1.04, 0], [1.04, 0]], LINE_W, 3);

  // Círculo central + anel interno pontilhado estilo Rocket League
  const makeCircle = (rx, ry, n = 72) => {
    const arr = [];
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      arr.push([Math.cos(a) * rx, Math.sin(a) * ry, 0]);
    }
    return arr;
  };
  line(makeCircle(0.24, 0.20, 72), LINE_W, 3.2);
  line(makeCircle(0.025, 0.02, 24), 'rgba(255,255,255,0.75)', 4);

  // Área do gol superior (Laranja) e área do gol inferior (Azul)
  line([[-0.48, -1], [-0.48, -0.74], [0.48, -0.74], [0.48, -1]], LINE_S, 2.4);
  line([[-0.30, -1], [-0.30, -0.87], [0.30, -0.87], [0.30, -1]], LINE_S, 2);
  line([[-0.52, 1.02], [-0.52, 0.72], [0.52, 0.72], [0.52, 1.02]], LINE_W, 3);
  line([[-0.31, 1.02], [-0.31, 0.86], [0.31, 0.86], [0.31, 1.02]], LINE_S, 2.2);

  // 7. Gol 3D recuado LARANJA (topo distante)
  const ghTop = 0.16;
  poly([[-gx, -1, 0], [gx, -1, 0], [gx, -1, ghTop], [-gx, -1, ghTop]], 'rgba(26, 12, 6, 0.85)');
  line([[-gx, -1, 0], [-gx, -1, ghTop], [gx, -1, ghTop], [gx, -1, 0]], '#ff9538', 4, 18, '#ff8820');

  // 8. Gol 3D AZUL em primeiro plano na base (exatamente como a trave na base do FC 26!)
  const gxBot = 0.225;
  const ghBot = 0.145;
  const gdBot = 0.11;
  // Rede translúcida do gol inferior
  poly([[-gxBot, 1.02, 0], [gxBot, 1.02, 0], [gxBot, 1.02 + gdBot, 0], [-gxBot, 1.02 + gdBot, 0]], 'rgba(8, 22, 38, 0.58)');
  poly([[-gxBot, 1.02, 0], [-gxBot, 1.02 + gdBot, 0], [-gxBot, 1.02 + gdBot, ghBot], [-gxBot, 1.02, ghBot]], 'rgba(56, 217, 255, 0.12)', 'rgba(130, 235, 255, 0.4)', 1.2);
  poly([[gxBot, 1.02, 0], [gxBot, 1.02 + gdBot, 0], [gxBot, 1.02 + gdBot, ghBot], [gxBot, 1.02, ghBot]], 'rgba(56, 217, 255, 0.12)', 'rgba(130, 235, 255, 0.4)', 1.2);
  poly([[-gxBot, 1.02, ghBot], [gxBot, 1.02, ghBot], [gxBot, 1.02 + gdBot, ghBot], [-gxBot, 1.02 + gdBot, ghBot]], 'rgba(56, 217, 255, 0.15)', 'rgba(180, 245, 255, 0.45)', 1.2);
  // Malha da rede
  for (let i = 1; i < 10; i++) {
    const x = -gxBot + (gxBot * 2 * i) / 10;
    line([[x, 1.02, ghBot], [x, 1.02 + gdBot, ghBot]], 'rgba(200, 245, 255, 0.24)', 1);
  }
  // Trave frontal luminosa (branco + ciano Rocket League)
  line([[-gxBot, 1.02, 0], [-gxBot, 1.02, ghBot], [gxBot, 1.02, ghBot], [gxBot, 1.02, 0]], '#38d9ff', 6.5, 22, '#38d9ff');
  line([[-gxBot, 1.02, 0], [-gxBot, 1.02, ghBot], [gxBot, 1.02, ghBot], [gxBot, 1.02, 0]], '#eafbff', 2.4);

  // 9. Refletores no topo e vinheta sutil nas bordas para máxima leitura do HUD flutuante
  c.globalCompositeOperation = 'lighter';
  glow(260, 40, 380, 'rgba(160, 210, 255, 0.16)', 1);
  glow(1660, 40, 380, 'rgba(160, 210, 255, 0.16)', 1);
  glow(960, 80, 560, 'rgba(190, 230, 255, 0.10)', 1);
  c.globalCompositeOperation = 'source-over';

  const topFade = c.createLinearGradient(0, 0, 0, 175);
  topFade.addColorStop(0, 'rgba(4, 8, 16, 0.88)');
  topFade.addColorStop(1, 'rgba(4, 8, 16, 0)');
  c.fillStyle = topFade;
  c.fillRect(0, 0, W, 175);

  const botFade = c.createLinearGradient(0, H - 180, 0, H);
  botFade.addColorStop(0, 'rgba(4, 8, 16, 0)');
  botFade.addColorStop(1, 'rgba(4, 8, 16, 0.86)');
  c.fillStyle = botFade;
  c.fillRect(0, H - 180, W, 180);

  const leftVig = c.createLinearGradient(0, 0, 420, 0);
  leftVig.addColorStop(0, 'rgba(4, 8, 16, 0.58)');
  leftVig.addColorStop(1, 'rgba(4, 8, 16, 0)');
  c.fillStyle = leftVig;
  c.fillRect(0, 0, 420, H);

  const rightVig = c.createLinearGradient(W - 400, 0, W, 0);
  rightVig.addColorStop(0, 'rgba(4, 8, 16, 0)');
  rightVig.addColorStop(1, 'rgba(4, 8, 16, 0.58)');
  c.fillStyle = rightVig;
  c.fillRect(W - 400, 0, 400, H);

  _fullSquadArenaCache = off;
  dst.drawImage(off, 0, 0);
}
