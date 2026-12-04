/* =========================================================================
   Efeitos sonoros de navegação — EA SPORTS FC 26 Ultimate Team Audio Engine
   Estética tátil, aveludada e cristalina do FC 26 UT (Web Audio stereo +
   micro-ambience, latência zero, sem sobrescrita pelos WAVs antigos do RL).
   Nomes: move, tick, wheelMove, edge, tab, select, back, snap, cardPick,
          benchSlide, open, close, wheel, level, notify, error
   Volume: Opções › Áudio e vídeo › Efeitos sonoros (lido de setting('sfx')).
   ========================================================================= */
const SFX = (() => {
  let ctx = null;
  let master = null;
  let dryBus = null;
  let wetBus = null;
  let noiseBuf = null;
  const last = {};

  function createRoomImpulse(c, duration = 0.22, decay = 3.8) {
    const len = Math.floor(c.sampleRate * duration);
    const imp = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = imp.getChannelData(ch);
      for (let i = 0; i < len; i++) {
        const env = Math.pow(1 - i / len, decay);
        data[i] = (Math.random() * 2 - 1) * env * 0.24;
      }
    }
    return imp;
  }

  function audio() {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();

      // Master chain: soft high-shelf polish + gentle limiter feel
      const polish = ctx.createBiquadFilter();
      polish.type = 'highshelf';
      polish.frequency.value = 5200;
      polish.gain.value = -2.5;

      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -14;
      comp.knee.value = 18;
      comp.ratio.value = 4;
      comp.attack.value = 0.002;
      comp.release.value = 0.08;

      master = ctx.createGain();
      master.gain.value = 0.78;
      master.connect(polish).connect(comp).connect(ctx.destination);

      dryBus = ctx.createGain();
      dryBus.gain.value = 1.0;
      dryBus.connect(master);

      // Subtle FC 26 dark-glass UI micro-room sheen
      const conv = ctx.createConvolver();
      conv.buffer = createRoomImpulse(ctx, 0.24, 4.2);
      const wetFilter = ctx.createBiquadFilter();
      wetFilter.type = 'bandpass';
      wetFilter.frequency.value = 1800;
      wetFilter.Q.value = 0.7;
      wetBus = ctx.createGain();
      wetBus.gain.value = 0.16;
      wetBus.connect(conv).connect(wetFilter).connect(master);
    }
    if (ctx.state === 'suspended') ctx.resume();
    return ctx;
  }

  function getNoiseBuffer() {
    if (!noiseBuf && ctx) {
      noiseBuf = ctx.createBuffer(2, ctx.sampleRate, ctx.sampleRate);
      for (let ch = 0; ch < 2; ch++) {
        const d = noiseBuf.getChannelData(ch);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
    }
    return noiseBuf;
  }

  const env = (g, t, a, peak, d) => {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + Math.max(0.0005, a));
    g.gain.exponentialRampToValueAtTime(0.0001, t + Math.max(0.0005, a) + Math.max(0.004, d));
  };

  function tone(t, { f0, f1 = f0, type = 'sine', a = 0.002, d = 0.06, peak = 0.16, dt = d, wet = 0.25 }) {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + Math.max(0.003, dt));
    env(g, t, a, peak, d);
    o.connect(g);
    g.connect(dryBus);
    if (wet > 0 && wetBus) {
      const wg = ctx.createGain();
      wg.gain.value = wet;
      g.connect(wg).connect(wetBus);
    }
    o.start(t);
    o.stop(t + a + d + 0.03);
  }

  function noise(t, { f0, f1 = f0, q = 1.4, a = 0.005, d = 0.09, peak = 0.12, type = 'bandpass', wet = 0.35 }) {
    const s = ctx.createBufferSource();
    const f = ctx.createBiquadFilter();
    const g = ctx.createGain();
    s.buffer = getNoiseBuffer();
    f.type = type;
    f.Q.value = q;
    f.frequency.setValueAtTime(f0, t);
    if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(Math.max(40, f1), t + a + d);
    env(g, t, a, peak, d);
    s.connect(f).connect(g);
    g.connect(dryBus);
    if (wet > 0 && wetBus) {
      const wg = ctx.createGain();
      wg.gain.value = wet;
      g.connect(wg).connect(wetBus);
    }
    s.start(t);
    s.stop(t + a + d + 0.03);
  }

  // ---- Assinatura sonora EA SPORTS FC 26 Ultimate Team ----
  const SYNTH = {
    // Direcional / foco em cartas e itens: "tick" tátil ultra-limpo e aveludado
    move: t => {
      tone(t, { f0: 420, f1: 165, type: 'triangle', a: 0.001, d: 0.022, dt: 0.014, peak: 0.11, wet: 0.15 });
      tone(t, { f0: 1480, f1: 920, type: 'sine', a: 0.0008, d: 0.012, dt: 0.01, peak: 0.042, wet: 0.25 });
      noise(t, { f0: 2400, f1: 1500, q: 3.2, a: 0.0006, d: 0.009, peak: 0.055, wet: 0.15 });
    },
    tick: t => {
      tone(t, { f0: 540, f1: 230, type: 'sine', a: 0.0008, d: 0.016, dt: 0.011, peak: 0.08, wet: 0.12 });
      noise(t, { f0: 2800, q: 3.4, a: 0.0005, d: 0.007, peak: 0.038, wet: 0.1 });
    },
    // Roda de hubs (L2): catraca macia e precisa, um pouco mais encorpada
    wheelMove: t => {
      tone(t, { f0: 340, f1: 145, type: 'triangle', a: 0.001, d: 0.026, dt: 0.016, peak: 0.115, wet: 0.22 });
      tone(t, { f0: 1120, f1: 720, type: 'sine', a: 0.0008, d: 0.014, dt: 0.012, peak: 0.038, wet: 0.3 });
      noise(t, { f0: 1850, f1: 1100, q: 2.8, a: 0.0006, d: 0.010, peak: 0.045, wet: 0.2 });
    },
    // Fim de lista: batida grave abafada
    edge: t => {
      tone(t, { f0: 195, f1: 98, type: 'sine', a: 0.001, d: 0.036, dt: 0.022, peak: 0.10, wet: 0.1 });
    },
    // L1 / R1 (troca de aba): deslize de ar lateral limpo + leve brilho cristalino do FC 26
    tab: t => {
      noise(t, { f0: 420, f1: 1750, q: 1.25, a: 0.028, d: 0.105, peak: 0.11, wet: 0.45 });
      tone(t + 0.008, { f0: 680, f1: 960, type: 'sine', a: 0.006, d: 0.068, dt: 0.045, peak: 0.045, wet: 0.55 });
      tone(t, { f0: 220, f1: 150, type: 'sine', a: 0.004, d: 0.045, dt: 0.035, peak: 0.055, wet: 0.15 });
    },
    // X / A (confirmar / selecionar): clique cristalino moderno característico do UT
    select: t => {
      tone(t, { f0: 980, f1: 580, type: 'sine', a: 0.001, d: 0.042, dt: 0.022, peak: 0.125, wet: 0.42 });
      tone(t + 0.006, { f0: 1470, f1: 1180, type: 'sine', a: 0.0015, d: 0.055, dt: 0.032, peak: 0.055, wet: 0.65 });
      tone(t, { f0: 240, f1: 130, type: 'triangle', a: 0.001, d: 0.028, dt: 0.018, peak: 0.085, wet: 0.1 });
      noise(t, { f0: 3800, f1: 2200, q: 1.8, a: 0.0005, d: 0.012, peak: 0.048, wet: 0.25 });
    },
    // O / B (voltar / cancelar): retorno aveludado descendente
    back: t => {
      tone(t, { f0: 410, f1: 178, type: 'sine', a: 0.004, d: 0.082, dt: 0.072, peak: 0.12, wet: 0.35 });
      tone(t, { f0: 620, f1: 310, type: 'triangle', a: 0.003, d: 0.052, dt: 0.048, peak: 0.042, wet: 0.4 });
      noise(t, { f0: 1150, f1: 360, q: 1.1, a: 0.008, d: 0.075, peak: 0.052, wet: 0.3 });
    },
    // Pegar carta no Elenco para trocar (X Trocar): levantamento cristalino sutil
    cardPick: t => {
      tone(t, { f0: 540, f1: 880, type: 'sine', a: 0.002, d: 0.052, dt: 0.036, peak: 0.095, wet: 0.55 });
      tone(t + 0.01, { f0: 1320, f1: 1620, type: 'sine', a: 0.002, d: 0.06, dt: 0.04, peak: 0.042, wet: 0.7 });
      noise(t, { f0: 1400, f1: 3200, q: 1.5, a: 0.004, d: 0.042, peak: 0.048, wet: 0.35 });
    },
    // Confirmar troca / encaixar carta no Elenco: encaixe magnético duplo + sub grave firme
    snap: t => {
      noise(t, { f0: 2800, f1: 1600, q: 2.2, a: 0.0006, d: 0.011, peak: 0.068, wet: 0.25 });
      noise(t + 0.022, { f0: 2100, f1: 1100, q: 2.0, a: 0.0008, d: 0.015, peak: 0.08, wet: 0.35 });
      tone(t + 0.016, { f0: 175, f1: 82, type: 'sine', a: 0.002, d: 0.078, dt: 0.055, peak: 0.165, wet: 0.2 });
      tone(t + 0.02, { f0: 880, f1: 1320, type: 'sine', a: 0.002, d: 0.075, dt: 0.05, peak: 0.065, wet: 0.65 });
    },
    // Subir / descer gaveta do banco de reservas no Elenco
    benchSlide: t => {
      noise(t, { f0: 280, f1: 1050, q: 1.0, a: 0.022, d: 0.095, peak: 0.08, wet: 0.45 });
      tone(t, { f0: 260, f1: 390, type: 'sine', a: 0.01, d: 0.065, dt: 0.05, peak: 0.04, wet: 0.4 });
    },
    // Abrir overlay / RL Connect (lista de amigos)
    open: t => {
      noise(t, { f0: 290, f1: 1220, q: 0.95, a: 0.03, d: 0.125, peak: 0.095, wet: 0.55 });
      tone(t + 0.008, { f0: 320, f1: 520, type: 'sine', a: 0.012, d: 0.09, dt: 0.07, peak: 0.055, wet: 0.6 });
    },
    close: t => {
      noise(t, { f0: 1050, f1: 260, q: 0.95, a: 0.012, d: 0.105, peak: 0.085, wet: 0.45 });
      tone(t, { f0: 440, f1: 220, type: 'sine', a: 0.006, d: 0.08, dt: 0.068, peak: 0.05, wet: 0.45 });
    },
    // Roda de hubs (L2): sopro radial escuro
    wheel: t => {
      noise(t, { f0: 300, f1: 1080, q: 0.9, a: 0.025, d: 0.115, peak: 0.092, wet: 0.5 });
      tone(t, { f0: 230, f1: 310, type: 'sine', a: 0.01, d: 0.08, dt: 0.06, peak: 0.05, wet: 0.4 });
    },
    // Transição de nível (Entrar no Elenco / Jogar / Loja): mergulho cinematográfico no estádio
    level: t => {
      noise(t, { f0: 1100, f1: 240, q: 0.85, a: 0.025, d: 0.19, peak: 0.095, wet: 0.65 });
      tone(t, { f0: 135, f1: 62, type: 'sine', a: 0.008, d: 0.16, dt: 0.13, peak: 0.13, wet: 0.35 });
      tone(t + 0.018, { f0: 660, f1: 990, type: 'sine', a: 0.008, d: 0.095, dt: 0.06, peak: 0.042, wet: 0.7 });
    },
    // Notificação / amigo online / conquista: acorde cristalino de 2 notas
    notify: t => {
      tone(t, { f0: 659.25, f1: 659.25, type: 'sine', a: 0.003, d: 0.12, peak: 0.07, wet: 0.7 });
      tone(t + 0.075, { f0: 987.77, f1: 987.77, type: 'sine', a: 0.003, d: 0.18, peak: 0.08, wet: 0.8 });
    },
    // Ação bloqueada / erro: duplo pulso grave seco
    error: t => {
      tone(t, { f0: 230, f1: 125, type: 'triangle', a: 0.001, d: 0.042, dt: 0.025, peak: 0.115, wet: 0.15 });
      tone(t + 0.085, { f0: 195, f1: 102, type: 'triangle', a: 0.001, d: 0.048, dt: 0.028, peak: 0.105, wet: 0.15 });
    },
  };

  function play(name) {
    const vol = +(typeof setting === 'function' ? setting('sfx') : 75) / 100;
    const fn = SYNTH[name] || SYNTH.select;
    if (!vol || !fn) return;
    const c = audio();
    if (!c || c.state !== 'running') return;
    const t = c.currentTime;
    const minGap = (name === 'move' || name === 'wheelMove' || name === 'tick') ? 0.028 : 0.04;
    if (last[name] && t - last[name] < minGap) return;
    last[name] = t;
    master.gain.setTargetAtTime(vol * 0.9, t, 0.005);
    fn(t + 0.004);
  }

  const unlock = () => audio();
  const status = async () => ({
    engine: 'FC26-UT-WebAudio',
    loaded: Object.keys(SYNTH).sort(),
    count: Object.keys(SYNTH).length,
    expected: Object.keys(SYNTH).length,
  });

  addEventListener('pointerdown', unlock, { once: true, capture: true });
  addEventListener('keydown', unlock, { once: true, capture: true });
  return { play, unlock, status };
})();
const sfx = name => SFX.play(name);
