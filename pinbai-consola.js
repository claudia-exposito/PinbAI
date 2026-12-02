// PinbAI — bot que aprende a jugar a 3D Pinball Space Cadet en online-pinball.com. Sin instalar nada.
// https://github.com/claudia-exposito/PinbAI
//
// Dos formas de usarlo (ver README):
//   A. Marcador: un marcador con javascript:… que descarga este archivo desde jsDelivr y lo ejecuta.
//   B. Consola:  abre https://online-pinball.com/play/space-cadet-pinball/ , pulsa F12 → «Consola»,
//                pega TODO este archivo y pulsa Enter (la primera vez puede pedir «allow pasting»).
//
// Qué hace: descarga la página del juego, inserta el bot al principio de su <head> y la carga en el marco de la web,
// así el bot siempre se ejecuta antes que el juego. Luego confirma en la consola si el bot ha tomado el control.
// Generado a partir de pinbai.user.js (el bot va dentro de PINBAI) — no editar a mano.
/* eslint-disable curly, no-multi-spaces, no-mixed-operators, no-sequences, no-return-assign, no-unused-expressions, no-cond-assign */
(async () => {
  const PLAY = 'https://online-pinball.com/play/space-cadet-pinball/';
  const say = (msg, ok = true) => console.log('%cPinbAI: ' + msg, 'font-weight:bold;color:' + (ok ? '#5cf2c4' : '#ff6b8b'));
  const f = /online-pinball\.com$/.test(location.hostname) && document.getElementById('game-frame');
  if (!f) {
    if (confirm('PinbAI funciona en ' + PLAY + '\n¿Abrirla ahora? Después vuelve a ejecutar el script.')) location.href = PLAY;
    return;
  }
  const PINBAI = function () {
  'use strict';
  const VERSION = '5.5';
  const REPO = 'https://github.com/claudia-exposito/PinbAI';
  const w = window;
  if (w.__scpbBot) return; w.__scpbBot = true;

  // real clocks (the game's own clocks get scaled by the speed buttons)
  const RP = w.performance.now.bind(w.performance);
  const RD = w.Date.now.bind(w.Date);

  // ---------- 1) capture the wasm instance before the game loads it ----------
  const WA = w.WebAssembly;
  const oi = WA.instantiate, ois = WA.instantiateStreaming;
  WA.instantiate = async function (...a) { const r = await oi.apply(WA, a); w.__inst = r.instance || r; return r; };
  if (ois) WA.instantiateStreaming = async function (...a) { const r = await ois.apply(WA, a); w.__inst = r.instance; return r; };

  const wait = setInterval(() => {
    try {
      if (!(w.__inst && w.Module && w.Module.canvas && w.JSEvents && w.MainLoop && w.MainLoop.running)) return;
      clearInterval(wait); setTimeout(setup, 1500);
    } catch (e) { /* keep waiting */ }
  }, 300);

  // ---------- keyboard / mouse helpers ----------
  // keys the bot uses: flippers (Z and /), plunger (Space) and new game (F2). keyCode is set because the game reads it.
  const KM = { z: ['z', 'KeyZ', 90], '/': ['/', 'Slash', 191], ' ': [' ', 'Space', 32], F2: ['F2', 'F2', 113] };
  function key(k, type) {
    const [kk, code, kc] = KM[k];
    const ev = new w.KeyboardEvent(type, { key: kk, code, bubbles: true, cancelable: true });
    Object.defineProperty(ev, 'keyCode', { get: () => kc }); Object.defineProperty(ev, 'which', { get: () => kc });
    w.document.dispatchEvent(ev);
  }
  const tap = k => { key(k, 'keydown'); setTimeout(() => key(k, 'keyup'), 80); };

  function setup() {
    w.__key = key;
    const gl = w.Module.canvas.getContext('webgl');
    const od = gl.drawArrays; w.__dc = 0;
    gl.drawArrays = function () {
      const r = od.apply(gl, arguments); w.__dc++;
      if (w.__hook) { try { w.__hook(gl); } catch (e) { w.__err = String(e); } }
      return r;
    };
    // keep playing when the window loses focus, and un-pause now
    for (const h of w.JSEvents.eventHandlers.filter(h => h.eventTypeString === 'blur')) h.target.removeEventListener('blur', h.eventListenerFunc, h.useCapture);
    w.JSEvents.eventHandlers = w.JSEvents.eventHandlers.filter(h => h.eventTypeString !== 'blur');
    w.dispatchEvent(new w.FocusEvent('focus'));
    const api = startBot(gl);
    startPanels(api);
    w.__api = api;
  }

  // =====================================================================================
  //  BOT
  // =====================================================================================
  function startBot(gl) {
    // speed: scale the game's clocks (physics advances ≤ ~30 ms per frame, so ~2x is the useful max)
    {
      let bp = RP(), vp = bp, bd = RD(), vd = bd; w.__speed = 1;
      w.performance.now = () => { const r = RP(); vp += (r - bp) * w.__speed; bp = r; return vp; };
      w.Date.now = () => { const r = RD(); vd += (r - bd) * w.__speed; bd = r; return vd; };
      w.__setSpeed = s => { w.performance.now(); w.Date.now(); w.__speed = s; };
    }
    const spd = () => w.__speed || 1;

    const W = 900, H = 605, X0 = 60, X1 = 490, Y0 = 60, Y1 = 600, RW = X1 - X0, RH = Y1 - Y0;
    // memory locations in this build of the game
    const SCORE_IDX = 4091999, BALL_IDX = 4099978;
    const MSG_SLOTS = [0, 1, 2, 3, 4, 5].map(k => 3757168 + 256 * k);
    const mem = () => new Int32Array(w.__inst.exports.memory.buffer);
    const score = () => mem()[SCORE_IDX], ballNo = () => mem()[BALL_IDX];
    const readStr = a => { const u8 = new Uint8Array(w.__inst.exports.memory.buffer); let t = ''; for (let i = a; i < a + 120 && u8[i]; i++) t += String.fromCharCode(u8[i]); return t; };

    const ZONES = [
      { id: 'rampa', name: 'Rampa de lanzamiento', short: 'Rampa', x: [135, 190], y: [222, 270], bonus: 2.0 },
      { id: 'hiper', name: 'Hiperespacio', short: 'Hiper', x: [92, 128], y: [125, 195], bonus: 2.0 },
      { id: 'orbita', name: 'Órbita / agujeros de gusano', short: 'Órbita', x: [395, 448], y: [95, 230], bonus: 1.0 },
      { id: 'booster', name: 'Dianas Booster', short: 'Booster', x: [300, 335], y: [255, 320], bonus: 0.8 },
      { id: 'reentrada', name: 'Carriles de reentrada', short: 'Reentrada', x: [190, 330], y: [62, 100], bonus: 0.6 },
      { id: 'bumpers', name: 'Bumpers de ataque', short: 'Bumpers', x: [200, 330], y: [100, 215], bonus: 0.4 },
    ];
    const GOALS = [
      [/Hit Hyperspace Chute or Launch Ramp/, ['hiper', 'rampa']],
      [/Launch Ramp To Accept|Launches Left|Hit Launch Ramp/, ['rampa']],
      [/Hyperspace|Fuel Chute|Maelstrom/, ['hiper']],
      [/Re-Entries Left|Lane Passes|Lanes Passes/, ['reentrada']],
      [/Attack Bumper/, ['bumpers']],
      [/Drop Target|Targets\nLeft|Spot Target/, ['booster']],
      [/Wormhole|Worm Hole/, ['orbita']],
      [/Select Mission|Mission Completed|Passed|Mission Aborted|Game Over|Eliminated|Destroyed|Rescued|Repelled|Repaired|Recovered|Survey Complete/, []],
    ];
    // game events counted from the message queue
    const EVENTS = [
      ['accepted', /Mission Accepted/], ['completed', /Mission Completed|Passed|Eliminated|Destroyed|Rescued|Repelled|Repaired|Recovered|Survey Complete/],
      ['aborted', /Mission Aborted/], ['extraBall', /Extra Ball\b(?! Available)|Replay Awarded|Replay Ball/], ['skillShot', /Skill Shot/],
      ['jackpot', /Jackpot Awarded/], ['multiball', /Multiball/], ['promotion', /Promotion to/], ['demotion', /Demotion to/],
      ['tilt', /TILT/], ['ballSave', /Re-Deploy/], ['ballLocked', /Ball Locked/], ['hyperBonus', /Hyperspace Bonus\n/],
      ['reflex', /Reflex Shot/], ['multiplier', /Field Multiplier/], ['wormhole', /Wormhole/],
    ];
    // options of each learned decision. lead = ms of game time before the predicted impact (the same steps as the
    // 0–5 "frames" of v5.4, 1 frame = 16.7 ms, so old tables keep their meaning); aim = ms to wait after a catch;
    // catch = catch the ball if slower than this; plunge = ms the plunger is held.
    const ARMS = { lead: [0, 17, 33, 50, 67, 83], aim: [0, 50, 100, 150, 200, 260], catch: [0, 2.2, 4, 6], plunge: [350, 600, 850, 1100, 1400] };
    // Experience cap per option: past CAP tries the oldest results weigh less and less (sliding average), so the
    // bot keeps adapting (new version, other PC) instead of locking onto what it learned first.
    const CAP = 200, CAP_OLD = 50;
    const capArm = (s, c) => { if (s.n > c) { s.r *= c / s.n; s.n = c; } };
    const capTables = (tb, c) => { for (const arr of Object.values(tb)) arr.forEach(s => capArm(s, c)); return tb; };

    // ---------- persistent state (this browser) ----------
    // S.bs[style][key] = bandit table: one learning set per play style, because each style rewards differently.
    const LS = 'scpb_bot_v4';
    let S = JSON.parse(localStorage.getItem(LS) || 'null') || { games: [], bs: {}, hits: {}, acc: {} };
    S.acc = S.acc || {}; S.hits = S.hits || {}; S.bs = S.bs || {};
    // v5.4 and older kept a single table set ("b"), mostly trained in Equilibrado and partly with bugs since fixed:
    // it becomes the Equilibrado set, capped at CAP_OLD so new games can correct it quickly.
    if (S.b) { S.bs.equilibrado = capTables(S.b, CAP_OLD); delete S.b; }
    S.games = (S.games || []).map(g => typeof g === 'number' ? { s: g } : g)
      // older versions could log the same finished game several times in a row
      .filter((g, i, a) => !(i > 0 && !g.t && g.s === a[i - 1].s));
    S.tot = Object.assign({ shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, playMs: 0, decisions: 0, explore: 0, ev: {} }, S.tot || {});
    for (const z of ZONES) S.hits[z.id] = S.hits[z.id] || 0;
    let dirty = false;
    const save = () => { localStorage.setItem(LS, JSON.stringify(S)); dirty = false; };
    setInterval(() => { if (dirty) save(); }, 3000);

    const baseOf = k => k.replace(/[LR]?(_.*)?$/, '');
    // a weak prior: copy of another table's averages with at most 2 tries per option
    const prior = arr => arr.map(s => s.n ? { n: Math.min(s.n, 2), r: s.r / s.n * Math.min(s.n, 2) } : { n: 0, r: 0 });
    // tables of the current style; a style used for the first time starts from a weak prior of another style
    function T() {
      const st = (S.cfg && S.cfg.style) || 'equilibrado';
      if (!S.bs[st]) {
        const from = S.bs.equilibrado || Object.values(S.bs)[0] || {};
        S.bs[st] = Object.fromEntries(Object.entries(from).map(([k, arr]) => [k, prior(arr)]));
      }
      return S.bs[st];
    }
    function ak(kind, side, goal) {
      const tb = T(), gen = kind + side, k = goal.length ? gen + '_' + goal.join('+') : gen;
      if (!tb[gen]) tb[gen] = ARMS[kind].map(() => ({ n: 0, r: 0 }));
      if (!tb[k]) tb[k] = prior(tb[gen]);
      return k;
    }
    const bestIdx = k => { let bi = -1, bv = -1e9; (T()[k] || []).forEach((s, i) => { if (s.n && s.r / s.n > bv) { bv = s.r / s.n; bi = i; } }); return bi; };
    function pick(k) { // UCB1
      const st = T()[k]; const N = st.reduce((a, s) => a + s.n, 0) + 1; let best = 0, bv = -1e9;
      st.forEach((s, i) => { const v = s.n ? s.r / s.n + Math.sqrt(Math.log(N) / s.n) : 1e9 + Math.random(); if (v > bv) { bv = v; best = i; } });
      S.tot.decisions++; if (best !== bestIdx(k)) S.tot.explore++;
      return best;
    }
    const val = (k, i) => ARMS[baseOf(k)][i];

    const B = w.__bot = { x: 0, y: 0, vx: 0, vy: 0, seenT: 0, L: 0, R: 0, lastFlipT: 0, mode: 'idle', cradleSide: null, stillSince: 0,
      shots: 0, shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, catchArm: {}, goal: [], msg: '—', rank: 'Cadet', fi: 16.7,
      on: localStorage.getItem('scpb_on') !== '0' };
    // current game
    let G = null;
    const RANKS = ['Cadet', 'Ensign', 'Lieutenant', 'Captain', 'Lt Commander', 'Commander', 'Commodore', 'Admiral', 'Fleet Admiral'];
    // tainted = the bot was switched off at some point, so the game is not the bot's and is not logged
    const newGame = () => { G = { start: RD(), gameMs: 0, shots: 0, goalShots: 0, goalHits: 0, rewards: 0, rN: 0, drains: 0, rankIdx: 0, tainted: !B.on }; B.rank = RANKS[0]; };
    newGame();
    B.logGame = sc => {
      if (!(sc > 0) || sc === S.lastLogged) return;
      S.lastLogged = sc;
      if (G.tainted) { newGame(); return; }
      const gmin = G.gameMs / 60000;
      S.games.push({ s: sc, t: new Date().toISOString(), dur: Math.round(G.gameMs / 1000), ppm: gmin > 0.2 ? Math.round(sc / gmin) : null,
        shots: G.shots, prec: G.goalShots ? Math.round(100 * G.goalHits / G.goalShots) : null,
        r: G.rN ? +(G.rewards / G.rN).toFixed(2) : null, rank: B.rank, spd: spd(), style: S.cfg.style, v: VERSION });
      if (S.games.length > 500) S.games.splice(0, S.games.length - 500);
      save(); newGame();
    };

    // play style = how each shot is rewarded (lets the user steer what the bot optimises)
    S.cfg = Object.assign({ style: 'equilibrado' }, S.cfg || {});
    const STYLES = {
      supervivencia: { pts: 0.3, up: 0.6, goal: 2, drain: 3 }, // keep the ball alive above all
      equilibrado: { pts: 0.5, up: 0.4, goal: 4, drain: 1.5 }, // missions + points + survival
      eficiencia: { pts: 1.0, up: 0.2, goal: 3, drain: 1 }, // most points per shot / per minute
    };
    const pending = [];
    function reward(p, drained) {
      const K = STYLES[S.cfg.style] || STYLES.equilibrado;
      const gained = score() - p.s0;
      let r = K.pts * Math.log10(1 + Math.max(0, gained));
      if (p.minY < 300) r += K.up;
      let hitGoal = false;
      for (const id of p.zones) {
        if (p.goal.includes(id)) { r += K.goal; hitGoal = true; }
        else r += ZONES.find(z => z.id === id).bonus * (p.goal.length ? 0.5 : 1);
      }
      if (drained) r -= K.drain;
      if (p.goal.length && p.flip) {
        const g = p.goal.join('+'); const a = S.acc[g] || (S.acc[g] = { s: 0, h: 0 }); a.s++; if (hitGoal) a.h++;
        G.goalShots++; if (hitGoal) G.goalHits++;
      }
      const tb = T(); // (if the style changed meanwhile, the result goes to the new style's table)
      for (const [k, i] of p.arms) { const s = i != null && tb[k] && tb[k][i]; if (!s) continue; s.n++; s.r += r; capArm(s, CAP); }
      G.rewards += r; G.rN++;
      dirty = true;
    }
    const track = (arms, flip = true) => pending.push({ arms, flip, goal: B.goal.slice(), s0: score(), until: RD() + 2500 / spd(), minY: 999, zones: new Set() });

    // message watcher: newest changed slot = latest game message
    const slotPrev = MSG_SLOTS.map(readStr);
    let lastMsg = '', lastMsgT = 0;
    setInterval(() => {
      MSG_SLOTS.forEach((a, k) => {
        const t = readStr(a); if (t === slotPrev[k]) return; slotPrev[k] = t;
        if (!t) return;
        const clean = t.replace(/\n/g, ' ').replace(/%l?d|%s/g, '').trim();
        for (const [re, g] of GOALS) if (re.test(t)) { B.goal = g; break; }
        B.msg = clean;
        if (t === lastMsg && RD() - lastMsgT < 1500) return; // same message shown in two slots
        lastMsg = t; lastMsgT = RD();
        if (B.on) for (const [id, re] of EVENTS) if (re.test(t)) { S.tot.ev[id] = (S.tot.ev[id] || 0) + 1; dirty = true; }
        // the queue holds templates ("Promotion to %s"), so the rank is followed by counting promotions
        if (/Promotion to/.test(t)) G.rankIdx = Math.min(RANKS.length - 1, G.rankIdx + 1);
        if (/Demotion to/.test(t)) G.rankIdx = Math.max(0, G.rankIdx - 1);
        B.rank = RANKS[G.rankIdx];
      });
    }, 100);

    function press(side, down) {
      const k = side === 'L' ? 'z' : '/'; if (B[side] === (down ? 1 : 0)) return;
      B[side] = down ? 1 : 0; B.lastFlipT = RP(); key(k, down ? 'keydown' : 'keyup');
    }
    function shot(side, arms) {
      press(side, true); B.shots++; B['shots' + side]++; S.tot['shots' + side]++; G.shots++; track(arms);
      setTimeout(() => { if (B.mode !== 'cradle' || B.cradleSide !== side) press(side, false); }, Math.max(70, 170 / spd()));
    }
    const surfY = { L: x => 560 + (x - 205) * (35 / 45), R: x => 560 + (350 - x) * (35 / 42) };
    const zone = { L: [188, 270], R: [288, 368] };

    // vision: moving grey/bright blob, in a 900x605 reference space.
    // The game keeps its own aspect ratio (600x416) inside the canvas and is drawn centred, with black bars when the
    // canvas is wider or taller than that (a narrow window gives e.g. a 472x566 canvas with the game in a band).
    // The 900x605 reference canvas itself had thin side bars, so the reference space is mapped onto the real game
    // rectangle of the live canvas: canvas = offset + reference * scale.
    const cnv = w.Module.canvas;
    const ASPECT = 600 / 416, REF_GW = H * ASPECT, REF_GX = (W - REF_GW) / 2;
    function gameGeo(CW, CH) {
      const wide = CW / CH > ASPECT, gw = wide ? CH * ASPECT : CW, gh = wide ? CH : CW / ASPECT;
      const gx = (CW - gw) / 2, gy = (CH - gh) / 2, s = gw / REF_GW;
      return { s, ox: gx - REF_GX * s, oy: gy, rect: { x: Math.round(gx), y: Math.round(gy), w: Math.round(gw), h: Math.round(gh) } };
    }
    let prev = null, lastT = 0, buf = null, geo = null;
    const hookFn = () => {
      const now = RP(); if (now - lastT < 12) return;
      if (now - lastT < 200) B.fi = 0.9 * B.fi + 0.1 * (now - lastT); // real ms per frame on this PC (60 fps = 16.7)
      lastT = now;
      const CW = cnv.width, CH = cnv.height;
      if (!geo || geo.CW !== CW || geo.CH !== CH) {
        const g = gameGeo(CW, CH), s = g.s;
        geo = { CW, CH, sx: s, sy: s, ox: g.ox, oy: g.oy, x0: Math.round(g.ox + X0 * s), yb: Math.round(g.oy + Y1 * s), rw: Math.round(RW * s), rh: Math.round(RH * s) };
        buf = new Uint8Array(geo.rw * geo.rh * 4); prev = null; B.rect = g.rect;
      }
      const { sx, sy, ox, oy, x0, yb, rw, rh } = geo;
      gl.readPixels(x0, CH - yb, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      if (!prev) { prev = buf.slice(); return; }
      const flipNoise = now - B.lastFlipT < 140;
      const cell = 12, gw = Math.ceil(RW / cell) + 1, votes = new Map();
      const step = Math.max(2, Math.round(2 * sx));
      for (let r = 0; r < rh; r += step) {
        const y = (yb - 1 - r - oy) / sy; // reference-space y
        for (let x = 0; x < rw; x += step) {
          const i = (r * rw + x) * 4; const R = buf[i], G2 = buf[i + 1], Bl = buf[i + 2];
          const mx = Math.max(R, G2, Bl), mn = Math.min(R, G2, Bl);
          if (mx > 110 && mx - mn < 45) {
            const d = Math.abs(R - prev[i]) + Math.abs(G2 - prev[i + 1]) + Math.abs(Bl - prev[i + 2]);
            if (d > 80) {
              const cx = (x0 + x - ox) / sx; // reference-space x
              if (flipNoise && y > 512 && cx > 195 && cx < 362) continue;
              const k2 = ((y - Y0) / cell | 0) * gw + ((cx - X0) / cell | 0); const v = votes.get(k2) || [0, 0, 0];
              v[0]++; v[1] += cx; v[2] += y; votes.set(k2, v);
            }
          }
        }
      }
      prev.set(buf);
      let best = null, bestScore = 0; const recent = RD() - B.seenT < 200;
      for (const [, v] of votes) {
        if (v[0] < 2) continue; const cx = v[1] / v[0], cy = v[2] / v[0]; let sc = v[0];
        if (recent) sc -= Math.hypot(cx - (B.x + B.vx * spd()), cy - (B.y + B.vy * spd())) * 0.15;
        if (sc > bestScore) { bestScore = sc; best = [cx, cy]; }
      }
      const t = RD();
      if (best) {
        const dtf = Math.max(1, (t - (B.seenT || t)) / 16.7) * spd();
        const nvx = (best[0] - B.x) / dtf, nvy = (best[1] - B.y) / dtf;
        if (t - B.seenT < 150) { B.vx = 0.5 * B.vx + 0.5 * nvx; B.vy = 0.5 * B.vy + 0.5 * nvy; } else { B.vx = 0; B.vy = 0; }
        B.x = best[0]; B.y = best[1]; B.seenT = t; B.stillSince = t;
        for (const p of pending) {
          p.minY = Math.min(p.minY, B.y);
          if (B.vy < 0) for (const z of ZONES)
            if (B.x >= z.x[0] && B.x <= z.x[1] && B.y >= z.y[0] && B.y <= z.y[1] && !p.zones.has(z.id)) { p.zones.add(z.id); S.hits[z.id]++; }
        }
      }
      for (let k = pending.length - 1; k >= 0; k--) if (t > pending[k].until) { reward(pending[k], false); pending.splice(k, 1); }

      const speed = Math.hypot(B.vx, B.vy), fresh = t - B.seenT < 120;
      if (B.mode === 'cradle') {
        const s = B.cradleSide;
        if (fresh && B.y < 500) { press(s, false); B.mode = 'idle'; return; }
        if (t - B.stillSince > 350 / spd()) {
          B.mode = 'aim'; press(s, false);
          const k = ak('aim', s, B.goal), i = pick(k), ca = B.catchArm[s];
          setTimeout(() => { shot(s, [[k, i], ca || [null, null]]); B.mode = 'idle'; }, (val(k, i) + 40) / spd());
        }
        return;
      }
      if (B.mode === 'aim' || !fresh) return;
      for (const s of ['L', 'R']) {
        const [a, b] = zone[s]; if (B.x < a || B.x > b || B.y < 470) continue;
        const dist = surfY[s](B.x) - 8 - B.y;
        const lk = ak('lead', s, B.goal), ck = ak('catch', s, B.goal);
        if (B['armK' + s] !== lk) { B['arm' + s] = pick(lk); B['armK' + s] = lk; }
        if (B['carmK' + s] !== ck) { B['carm' + s] = pick(ck); B['carmK' + s] = ck; }
        if (B.vy > 0 && speed < val(ck, B['carm' + s]) && dist < 30 && !B[s]) {
          press(s, true); B.mode = 'cradle'; B.cradleSide = s; B.cradles++; S.tot.cradles++; B.stillSince = t;
          B.catchArm[s] = [ck, B['carm' + s]]; B['armK' + s] = B['carmK' + s] = null; return;
        }
        if (B.vy > 0.5 && !B[s]) {
          const i = B['arm' + s];
          // time to impact in game ms (vy is px per 16.7 game-ms) vs learned lead + extra latency of a slow PC:
          // the bot sees the ball and the game reads the key about 1.5 frames late, so fewer fps need more lead
          const eta = dist / B.vy * 16.7, comp = Math.max(0, B.fi - 16.7) * 1.5 * spd();
          if (eta <= val(lk, i) + comp || dist < 3) { shot(s, [[lk, i], [ck, B['carm' + s]]]); B['armK' + s] = B['carmK' + s] = null; return; }
        }
      }
    };
    w.__hook = B.on ? hookFn : null;

    // ---------- new game after Game Over ----------
    // With a record the game opens a "High Scores" window (Dear ImGui) that blocks F2. Its position is NOT
    // stable on screen: ImGui places it once (centred in the canvas size of that moment) and then keeps that
    // position in canvas pixels, so after the window/canvas is resized it is no longer centred. The stable
    // reference is ImGui's own window struct in the game's memory:
    //   +0   const char* Name  ("High Scores")
    //   +12  ImVec2 Pos        (canvas px)
    //   +20  ImVec2 Size
    //   +138 / +139  Active / WasActive  (1 while the window is open)
    // "Ok" sits 18 px right of the left edge and 19 px above the bottom edge. Clicking Ok (not Cancel) keeps
    // the score in the game's High Scores table. ImGui only registers a click after the pointer has hovered
    // the button for a few frames, so the pointer moves first and then presses.
    let hsWin = 0;
    function hsStruct() {
      const ab = w.__inst.exports.memory.buffer, u8 = new Uint8Array(ab), i32 = new Int32Array(ab), f32 = new Float32Array(ab);
      const isName = p => p > 0 && p < u8.length - 12 && readStr(p) === 'High Scores';
      const valid = a => a > 0 && isName(i32[a >> 2]) && f32[(a >> 2) + 5] > 40 && f32[(a >> 2) + 5] < 3000 && f32[(a >> 2) + 6] > 40 && f32[(a >> 2) + 6] < 3000;
      if (valid(hsWin)) return hsWin;
      hsWin = 0;
      // the window exists only after it has been shown once: find copies of the name, then structs pointing to them
      const pat = [72, 105, 103, 104, 32, 83, 99, 111, 114, 101, 115, 0], names = new Set(); // "High Scores\0"
      for (let i = 0; i < u8.length - 12; i++) {
        if (u8[i] !== 72 || u8[i + 1] !== 105) continue;
        let ok = true; for (let j = 2; j < 12; j++) if (u8[i + j] !== pat[j]) { ok = false; break; }
        if (ok) names.add(i);
      }
      for (let i = 0; i < i32.length; i++) if (names.has(i32[i]) && valid(i << 2)) { hsWin = i << 2; break; }
      return hsWin;
    }
    function hsOk() { // screen point of "Ok" if the High Scores window is open, otherwise null
      const a = hsStruct(); if (!a) return null;
      const u8 = new Uint8Array(w.__inst.exports.memory.buffer), f32 = new Float32Array(w.__inst.exports.memory.buffer);
      if (!u8[a + 138] && !u8[a + 139]) return null;
      const px = f32[(a >> 2) + 3], py = f32[(a >> 2) + 4], sh = f32[(a >> 2) + 6];
      const r = cnv.getBoundingClientRect(), k = r.width / cnv.width; // canvas px -> CSS px
      return { x: r.left + (px + 18) * k, y: r.top + (py + sh - 19) * k };
    }
    function clickAt(x, y) {
      const c = cnv, ev = (t, target) => target.dispatchEvent(new w.MouseEvent(t, { clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: t === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true, view: w }));
      for (let i = 0; i < 4; i++) setTimeout(() => ev('mousemove', c), i * 50);
      setTimeout(() => ev('mousedown', c), 230); setTimeout(() => ev('mouseup', w.document), 350);
    }
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    let restarting = false;
    async function restartGame(sc) {
      if (restarting) return; restarting = true; B.logGame(sc); B.msg = 'Fin de partida: empezando otra…';
      await sleep(1500); // let the High Scores window open
      for (let attempt = 0; attempt < 10 && B.on; attempt++) {
        const ok = hsOk();
        if (ok) { clickAt(ok.x, ok.y); await sleep(800); B.okClicks = (B.okClicks || 0) + 1; continue; } // check again it closed
        tap('F2'); await sleep(2000);
        if (score() === 0) {
          restarting = false; B.msg = 'Nueva partida'; B.goal = []; B.restarts = (B.restarts || 0) + 1;
          lastBall = ballNo(); scoreT = RD(); tries = 0; return;
        }
      }
      restarting = false; B.restartFails = (B.restartFails || 0) + 1; scoreT = RD(); // the stall check calls again
    }
    // only these end-of-game messages trigger a restart (a ball held by a kicker must not end the game)
    const OVER = /Game Over|F2 Starts New Game|Player 1's Score|3D Pinball/;

    // launcher, drains, game over, play time
    let launching = false, tries = 0, lastBall = ballNo(), lastSc = score(), scoreT = RD(), lastDc = w.__dc, lastTick = RD();
    setInterval(() => {
      const now = RD(), dt = now - lastTick; lastTick = now;
      const paused = w.__dc === lastDc; lastDc = w.__dc;
      if (paused) { scoreT = now; return; }
      const bn = ballNo(), sc = score();
      if (!B.on) { scoreT = now; lastBall = bn; lastSc = sc; G.tainted = true; return; } // human play is not counted
      // play time: at most one tick (a hidden tab delays this timer and the first tick back would count the whole
      // absence), and not while the game-over screen / High Scores window is up
      if (!restarting && !OVER.test(B.msg)) { const d = Math.min(dt, 1000); S.tot.playMs += d; G.gameMs += d * spd(); }
      if (bn !== lastBall) {
        if (bn > lastBall) { pending.forEach(p => reward(p, true)); pending.length = 0; B.drains++; S.tot.drains++; G.drains++; }
        lastBall = bn; B.mode = 'idle'; press('L', false); press('R', false);
      }
      if (sc !== lastSc) { lastSc = sc; scoreT = now; tries = 0; }
      if (launching || restarting) return;
      if (now - scoreT > 5000) {
        // game over: frozen score > 0 with an end-of-game message, or plunging does nothing
        if (sc > 0 && OVER.test(B.msg)) { restartGame(sc); return; }
        if (sc === 0 && tries >= 3) { tries = 0; scoreT = now; tap('F2'); return; } // idle screen: start a game
        if (tries >= 6) { tries = 0; scoreT = now; return; } // ball held somewhere: just wait
        tries++; launching = true; const k = 'plunge'; const tb = T(); if (!tb[k]) tb[k] = ARMS.plunge.map(() => ({ n: 0, r: 0 }));
        const i = pick(k); key(' ', 'keydown');
        setTimeout(() => { key(' ', 'keyup'); B.launches++; S.tot.launches++; launching = false; scoreT = RD(); track([[k, i]], false); }, ARMS.plunge[i] / spd());
      }
    }, 300);

    w.__setSpeed(+localStorage.getItem('scpb_speed') || 1);
    return {
      B, S, ZONES, ARMS, score, ballNo, spd, bestIdx, val, ak, tables: T,
      setOn(on) {
        B.on = on; localStorage.setItem('scpb_on', on ? '1' : '0'); w.__hook = on ? hookFn : null;
        if (!on) { press('L', false); press('R', false); pending.length = 0; B.mode = 'idle'; G.tainted = true; }
        else if (score() === 0) G.tainted = false; // switched on before the game started: it counts
      },
      setStyle(s) { if (STYLES[s]) { S.cfg.style = s; save(); } },
      STYLES,
      setSpeed(s) { w.__setSpeed(s); localStorage.setItem('scpb_speed', s); },
      reset() { localStorage.removeItem(LS); location.reload(); },
      // ---- export / import of everything learned ----
      exportData() { return { app: 'PinbAI', version: VERSION, exported: new Date().toISOString(), data: S }; },
      importData(file, mode) {
        const d = file && file.app === 'PinbAI' && file.data;
        if (!d || typeof (d.bs || d.b) !== 'object' || !Array.isArray(d.games)) throw new Error('El archivo no es una exportación de PinbAI.');
        const inc = JSON.parse(JSON.stringify(d));
        // files from v5.4 or older carry one table set ("b"): it becomes Equilibrado, capped like a local migration
        if (!inc.bs) { inc.bs = { equilibrado: capTables(inc.b, CAP_OLD) }; delete inc.b; }
        inc.games = inc.games.map(g => typeof g === 'number' ? { s: g } : g);
        if (mode === 'replace') {
          for (const k of Object.keys(S)) delete S[k];
          Object.assign(S, { games: [], bs: {}, hits: {}, acc: {} }, inc);
        } else { // merge: add up the experience of both browsers, style by style, then apply the cap again
          for (const [st, tables] of Object.entries(inc.bs)) {
            const mine = S.bs[st] || (S.bs[st] = {});
            for (const [k, arr] of Object.entries(tables)) {
              if (!mine[k]) { mine[k] = arr; continue; }
              arr.forEach((s, i) => { const m = mine[k][i]; if (m) { m.n += s.n; m.r += s.r; capArm(m, CAP); } });
            }
          }
          for (const [k, v] of Object.entries(inc.hits || {})) S.hits[k] = (S.hits[k] || 0) + v;
          for (const [k, a] of Object.entries(inc.acc || {})) { const m = S.acc[k] || (S.acc[k] = { s: 0, h: 0 }); m.s += a.s; m.h += a.h; }
          const seen = new Set(S.games.map(g => g.t + '|' + g.s));
          S.games = S.games.concat(inc.games.filter(g => !seen.has(g.t + '|' + g.s))).sort((a, b) => (a.t || '').localeCompare(b.t || ''));
          const it = inc.tot || {};
          for (const k of ['shotsL', 'shotsR', 'cradles', 'launches', 'drains', 'playMs', 'decisions', 'explore']) S.tot[k] += it[k] || 0;
          for (const [k, v] of Object.entries(it.ev || {})) S.tot.ev[k] = (S.tot.ev[k] || 0) + v;
        }
        S.tot = Object.assign({ shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, playMs: 0, decisions: 0, explore: 0, ev: {} }, S.tot || {});
        for (const z of ZONES) S.hits[z.id] = S.hits[z.id] || 0;
        S.cfg = Object.assign({ style: 'equilibrado' }, S.cfg || {});
        save();
      },
    };
  }

  // =====================================================================================
  //  PANELS
  // =====================================================================================
  function startPanels(api) {
    const { B, S, ZONES } = api;
    // draw in the parent page (below the game) when embedded, otherwise as an overlay
    let doc = document, host = null, overlay = true;
    try {
      if (w.parent !== w && w.parent.document) {
        const fr = [...w.parent.document.querySelectorAll('iframe')].find(f => f.contentWindow === w);
        if (fr) {
          doc = w.parent.document; overlay = false;
          let anchor = fr;
          while (anchor.parentElement && anchor.parentElement !== doc.body && anchor.parentElement.getBoundingClientRect().height < fr.getBoundingClientRect().height + 160) anchor = anchor.parentElement;
          host = anchor;
        }
      }
    } catch (e) { doc = document; overlay = true; }
    doc.getElementById('pinbai')?.remove(); doc.getElementById('pinbai-style')?.remove();

    const css = `
#pinbai{--line:#24305a;--txt:#e6ecff;--mut:#8d9bc7;--acc:#5cf2c4;--acc2:#7aa2ff;--bad:#ff6b8b;
  font:13px/1.45 system-ui,Segoe UI,Roboto,sans-serif;color:var(--txt);margin:16px 0;text-align:left;
  background:linear-gradient(180deg,#141d3a,#0d1429);border:1px solid var(--line);border-radius:16px;box-shadow:0 8px 28px #0007;overflow:hidden}
#pinbai *{box-sizing:border-box}
#pinbai.ov{position:fixed;right:8px;bottom:8px;z-index:99999;width:380px;max-height:92vh;overflow:auto;margin:0}
#pinbai .top{display:grid;grid-template-columns:1fr auto;align-items:center;row-gap:10px;padding:10px 14px;border-bottom:1px solid var(--line);background:#0b1226}
#pinbai .logo{font-size:20px;font-weight:800;background:linear-gradient(90deg,var(--acc),var(--acc2));-webkit-background-clip:text;color:transparent}
#pinbai .ver{font-size:11px;color:var(--mut);margin-left:4px}
#pinbai #pb-status{justify-self:end;display:flex;align-items:center;gap:8px}
#pinbai .tabs{grid-column:1/-1;grid-row:2;display:flex;gap:4px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none}
#pinbai .tabs::-webkit-scrollbar{display:none}
#pinbai .tab{flex:1 0 auto;white-space:nowrap;text-align:center;background:transparent;border:1px solid transparent;color:var(--mut);border-radius:10px;padding:6px 10px;font:600 13px system-ui;cursor:pointer}
#pinbai .tab:hover{color:var(--txt);background:#121a33}
#pinbai .tab.act{color:var(--acc);border-color:var(--line);background:#141d3a;box-shadow:inset 0 -2px 0 var(--acc)}
#pinbai .body{padding:14px}
#pinbai .grid{display:grid;gap:14px;grid-template-columns:repeat(auto-fit,minmax(260px,1fr));align-items:start}
#pinbai .box{background:#0f1630;border:1px solid var(--line);border-radius:12px;padding:12px}
#pinbai .full{grid-column:1/-1}
#pinbai h4{margin:0 0 8px;font-size:11px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);font-weight:700}
#pinbai .switch{display:inline-flex;align-items:center;gap:8px;padding:4px 12px 4px 4px;border-radius:99px;border:1px solid var(--line);background:#0b1226;color:var(--txt);cursor:pointer;font:700 12px system-ui}
#pinbai .switch i{width:34px;height:20px;border-radius:99px;background:#3a2233;position:relative;transition:.2s}
#pinbai .switch i:after{content:'';position:absolute;top:2px;left:2px;width:16px;height:16px;border-radius:50%;background:var(--bad);transition:.2s}
#pinbai .switch.on i{background:#173d35} #pinbai .switch.on i:after{left:16px;background:var(--acc);box-shadow:0 0 8px var(--acc)}
#pinbai .score{font:800 36px/1.1 ui-monospace,Consolas,monospace;color:#fff;text-shadow:0 0 18px #5cf2c455}
#pinbai .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap} #pinbai .sp{justify-content:space-between}
#pinbai button.b{background:#0b1226;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:5px 10px;cursor:pointer;font:600 12px system-ui}
#pinbai button.b:hover{border-color:var(--acc2)}
#pinbai button.sel{border-color:var(--acc);color:var(--acc);box-shadow:inset 0 0 0 1px var(--acc)}
#pinbai .msg{background:#060b18;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font:12px ui-monospace,Consolas,monospace;color:#ffd77a}
#pinbai .goal{display:flex;align-items:center;gap:10px;background:#0b1730;border:1px solid #2a4a7a;border-radius:10px;padding:8px 10px}
#pinbai .goal .ic{font-size:24px}
#pinbai .kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#pinbai .kv div{background:#0b1226;border:1px solid var(--line);border-radius:10px;padding:8px}
#pinbai .kv i{display:block;font-style:normal;color:var(--mut);font-size:11px} #pinbai .kv b{font-size:17px}
#pinbai .bar{height:8px;background:#0b1226;border-radius:6px;overflow:hidden;border:1px solid var(--line)}
#pinbai .bar span{display:block;height:100%;background:linear-gradient(90deg,var(--acc2),var(--acc))}
#pinbai table{width:100%;border-collapse:collapse;font-size:12px}
#pinbai td,#pinbai th{padding:4px 6px;border-bottom:1px solid #1b2547;text-align:left;vertical-align:top} #pinbai th{color:var(--mut);font-weight:600}
#pinbai .num{text-align:right;font-variant-numeric:tabular-nums}
#pinbai .medal{display:flex;justify-content:space-between;padding:4px 0;font-variant-numeric:tabular-nums}
#pinbai .mut{color:var(--mut)} #pinbai .good{color:var(--acc)} #pinbai .bad{color:var(--bad)}
#pinbai .gl td:first-child{width:34%;font-weight:700;color:var(--acc);white-space:nowrap}
#pinbai .gl td{color:#c8d2f0;padding:6px}
#pinbai a{color:var(--acc2)}
#pinbai .split{display:flex;height:10px;border-radius:6px;overflow:hidden;border:1px solid var(--line)}
#pinbai .split .l{background:var(--acc2)} #pinbai .split .r{background:var(--acc)}
#pinbai .note{font-size:12px;color:var(--mut);margin-top:6px}
#pinbai .off-banner{background:#2a1424;border:1px solid #5a2a44;color:#ffc2d4;border-radius:10px;padding:8px 10px;margin-bottom:12px}
`;
    const st = doc.createElement('style'); st.id = 'pinbai-style'; st.textContent = css; doc.head.appendChild(st);
    const TABS = [['juego', '🎮 Partida'], ['scores', '🏆 Puntuaciones'], ['bot', '🧠 Bot'], ['help', '❓ Ayuda']];
    let tab = localStorage.getItem('pinbai_tab') || 'juego'; if (!TABS.some(t => t[0] === tab)) tab = 'juego';
    const root = doc.createElement('section'); root.id = 'pinbai'; if (overlay) root.className = 'ov';
    root.innerHTML = `<div class="top"><div><span class="logo">PinbAI</span><span class="ver">v${VERSION}</span></div>
      <span id="pb-status"></span>
      <nav class="tabs">${TABS.map(([id, l]) => `<button class="tab" data-tab="${id}">${l}</button>`).join('')}</nav></div>
      <div class="body" id="pb-body"></div>
      <input type="file" id="pb-file" accept=".json,application/json" style="display:none">`;
    if (host) host.after(root); else doc.body.appendChild(root);
    const $ = id => root.querySelector('#' + id);
    const setHTML = (el, html) => { if (el.__h !== html) { el.innerHTML = html; el.__h = html; } }; // keeps buttons clickable
    const flash = t => { B.note = t; B.noteT = RD(); };

    // ---- export / import ----
    function exportLearning() {
      const blob = new Blob([JSON.stringify(api.exportData(), null, 1)], { type: 'application/json' });
      const a = doc.createElement('a'); a.href = URL.createObjectURL(blob);
      a.download = `pinbai-${String(S.games.length).padStart(4, '0')}-aprendizaje-${new Date().toISOString().slice(0, 10)}.json`;
      doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      flash('Aprendizaje exportado.');
    }
    let importMode = 'merge';
    $('pb-file').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try { api.importData(JSON.parse(await f.text()), importMode); flash(importMode === 'merge' ? `Importado y combinado: ${f.name}` : `Importado (reemplazado): ${f.name}`); }
      catch (err) { flash('No se pudo importar: ' + err.message); }
    });

    root.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; localStorage.setItem('pinbai_tab', tab); render(); return; }
      const b = e.target.closest('button'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'on') { api.setOn(!B.on); flash(B.on ? 'Bot activado' : 'Bot desactivado: puedes jugar tú (no cuenta en las estadísticas)'); }
      else if (a === 'spd') api.setSpeed(+b.dataset.v);
      else if (a === 'style') { api.setStyle(b.dataset.v); flash('Estilo: ' + b.textContent); }
      else if (a === 'export') exportLearning();
      else if (a === 'import-merge' || a === 'import-replace') {
        importMode = a === 'import-merge' ? 'merge' : 'replace';
        if (importMode === 'replace' && !w.confirm('Se sustituirá todo lo aprendido en este navegador por el archivo. ¿Continuar?')) return;
        $('pb-file').click();
      } else if (a === 'reset' && w.confirm('¿Borrar todo lo aprendido y el historial de partidas? No se puede deshacer.')) api.reset();
      render();
    });

    const fmt = n => (n == null ? '—' : Math.round(n).toLocaleString('es-ES'));
    const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
    const zname = id => ZONES.find(z => z.id === id).short;
    const goalIcon = { rampa: '🚀', hiper: '🌀', orbita: '🕳️', booster: '🎯', reentrada: '🛰️', bumpers: '💥' };
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const dur = ms => { const s = Math.round(ms / 1000), h = s / 3600 | 0, m = (s % 3600) / 60 | 0; return h ? `${h} h ${m} min` : `${m} min ${s % 60} s`; };
    const avgOf = a => a.length ? a.reduce((p, c) => p + c, 0) / a.length : null;
    const STYLE_INFO = { supervivencia: '🛡️ Supervivencia', equilibrado: '⚖️ Equilibrado', eficiencia: '⚡ Eficiencia' };
    function spark(vals, wdt = 600, hgt = 80) {
      if (vals.length < 2) return '<div class="mut">Aún no hay suficientes partidas.</div>';
      const mx = Math.max(...vals), mn = Math.min(...vals, 0), sx = wdt / (vals.length - 1), sy = v => hgt - 4 - (v - mn) / ((mx - mn) || 1) * (hgt - 8);
      const line = arr => arr.map((v, i) => `${(i * sx).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
      const ma = vals.map((_, i) => avgOf(vals.slice(Math.max(0, i - 4), i + 1)));
      return `<svg viewBox="0 0 ${wdt} ${hgt}" width="100%" height="${hgt}" preserveAspectRatio="none">
        <polyline points="${line(vals)}" fill="none" stroke="#5cf2c4" stroke-opacity=".45" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
        <polyline points="${line(ma)}" fill="none" stroke="#7aa2ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
    }
    const offBanner = () => B.on ? '' : `<div class="off-banner">🤖 Bot desactivado: el juego es tuyo (Z, / y Espacio). Esta partida no cuenta en las estadísticas ni en el aprendizaje.</div>`;

    // ---- 🎮 live game ----
    function viewGame() {
      const top3 = [...new Set(S.games.map(g => g.s))].sort((a, b) => b - a).slice(0, 3);
      const g = B.goal, sp = api.spd();
      return offBanner() + `<div class="grid">
        <div class="box"><h4>Marcador</h4>
          <div class="row sp"><div class="score">${fmt(api.score())}</div>
            <div class="num"><div class="mut">Bola</div><div style="font-size:26px;font-weight:800">${api.ballNo()}<span class="mut" style="font-size:14px">/3</span></div></div></div>
          <div class="row" style="margin-top:10px"><span class="mut">Velocidad</span>
            ${[1, 1.5, 2].map(v => `<button class="b ${sp === v ? 'sel' : ''}" data-act="spd" data-v="${v}">${v}×</button>`).join('')}
            <span class="b" style="margin-left:auto;cursor:default">🎖️ ${esc(B.rank)}</span></div></div>
        <div class="box"><h4>Juego</h4>
          <div class="mut" style="margin-bottom:4px">Mensaje del juego</div><div class="msg">${esc(B.msg || '—')}</div>
          <div class="mut" style="margin:10px 0 4px">Objetivo prioritario</div>
          <div class="goal"><span class="ic">${g.length ? goalIcon[g[0]] : '✨'}</span>
            <div><b>${g.length ? g.map(zname).join(' o ') : 'Libre'}</b><div class="mut" style="font-size:12px">${g.length ? 'La misión activa pide este tiro' : 'Sin misión concreta: cualquier zona puntúa'}</div></div></div></div>
        <div class="box"><h4>🏆 Top 3</h4>
          ${top3.length ? top3.map((s, i) => `<div class="medal"><span>${['🥇', '🥈', '🥉'][i]}</span><b>${fmt(s)}</b></div>`).join('') : '<div class="mut">Sin partidas todavía</div>'}
          <h4 style="margin-top:12px">Estilo de juego</h4>
          <div class="row">${Object.keys(STYLE_INFO).map(k => `<button class="b ${S.cfg.style === k ? 'sel' : ''}" data-act="style" data-v="${k}">${STYLE_INFO[k]}</button>`).join('')}</div>
          <div class="note">Qué premia el aprendizaje. Detalles en ❓ Ayuda.</div></div>
      </div>`;
    }

    // ---- 🏆 scores ----
    function viewScores() {
      const games = S.games, scores = games.map(g => g.s), T = S.tot;
      const half = Math.floor(scores.length / 2);
      const early = half >= 3 ? avgOf(scores.slice(0, half)) : null, late = half >= 3 ? avgOf(scores.slice(-half)) : null;
      const trend = early ? Math.round(100 * (late - early) / early) : null;
      const sorted = [...scores].sort((a, b) => a - b), median = sorted.length ? sorted[sorted.length >> 1] : null;
      const ppms = games.map(g => g.ppm).filter(Boolean);
      const top10 = games.map((g, i) => ({ ...g, n: i + 1 })).sort((a, b) => b.s - a.s).slice(0, 10);
      const last = games.map((g, i) => ({ ...g, n: i + 1 })).slice(-10).reverse();
      const row = x => `<tr><td>${x.n}</td><td class="num"><b>${fmt(x.s)}</b></td><td class="num">${x.dur != null ? (x.dur / 60).toFixed(1) : '—'}</td><td class="num">${x.ppm != null ? fmt(x.ppm) : '—'}</td><td>${x.rank || '—'}</td></tr>`;
      const head = '<tr><th>#</th><th class="num">Puntos</th><th class="num">Min</th><th class="num">Pts/min</th><th>Rango</th></tr>';
      return offBanner() + `<div class="grid">
        <div class="box full"><h4>Puntuación por partida <span style="color:#7aa2ff;text-transform:none;letter-spacing:0">— media móvil de 5</span></h4>
          ${spark(scores.slice(-100))}
          <div class="kv" style="margin-top:10px">
            <div><i>Partidas</i><b>${games.length}</b></div><div><i>Media</i><b>${fmt(avgOf(scores))}</b></div><div><i>Mediana</i><b>${fmt(median)}</b></div>
            <div><i>Récord</i><b>${fmt(scores.length ? Math.max(...scores) : null)}</b></div><div><i>Pts/min medio</i><b>${fmt(avgOf(ppms))}</b></div>
            <div><i>Tendencia</i><b class="${trend > 0 ? 'good' : trend < 0 ? 'bad' : ''}">${trend == null ? '—' : (trend > 0 ? '+' : '') + trend + '%'}</b></div>
            <div><i>Tiempo jugado</i><b style="font-size:14px">${dur(T.playMs)}</b></div><div><i>Bolas perdidas</i><b>${T.drains}</b></div>
            <div><i>Bolas por partida</i><b>${games.length ? (T.drains / games.length).toFixed(1) : '—'}</b></div></div></div>
        <div class="box"><h4>🏅 Top 10</h4><table>${head}${top10.map(row).join('') || '<tr><td colspan="5" class="mut">Sin partidas</td></tr>'}</table></div>
        <div class="box"><h4>🕒 Últimas partidas</h4><table>${head}${last.map(row).join('') || '<tr><td colspan="5" class="mut">Sin partidas</td></tr>'}</table></div>
      </div>`;
    }

    // ---- 🧠 bot: technical stats, learning and collected info ----
    function viewBot() {
      const T = S.tot, ev = T.ev, sl = T.shotsL, sr = T.shotsR, stot = sl + sr || 1;
      const maxHit = Math.max(1, ...ZONES.map(z => S.hits[z.id]));
      const learned = Object.values(api.tables()).reduce((a, arr) => a + arr.reduce((p, s) => p + s.n, 0), 0); // current style only
      const bestVal = k => { const i = api.bestIdx(k); return i < 0 ? '—' : api.val(k, i); };
      const goalsSeen = [[], ...Object.keys(S.acc).map(k => k.split('+'))];
      return offBanner() + `<div class="grid">
        <div class="box"><h4>Tiros</h4><div class="kv">
          <div><i>Tiros</i><b>${sl + sr}</b></div><div><i>Atrapadas</i><b>${T.cradles}</b></div><div><i>Lanzamientos</i><b>${T.launches}</b></div></div>
          <div style="margin:12px 0 4px" class="row sp"><span>Izquierda <b>${sl}</b></span><span>Derecha <b>${sr}</b></span></div>
          <div class="split"><div class="l" style="width:${100 * sl / stot}%"></div><div class="r" style="width:${100 * sr / stot}%"></div></div>
          <h4 style="margin-top:12px">Aprendizaje</h4><div class="kv">
          <div><i>Experiencias</i><b>${fmt(learned)}</b></div><div><i>Decisiones</i><b>${fmt(T.decisions)}</b></div><div><i>Exploración</i><b>${pct(T.explore, T.decisions)}%</b></div></div></div>
        <div class="box"><h4>Zonas alcanzadas</h4>
          <table>${ZONES.map(z => `<tr><td style="width:38%">${goalIcon[z.id]} ${z.short}</td><td><div class="bar"><span style="width:${100 * S.hits[z.id] / maxHit}%"></span></div></td><td class="num">${S.hits[z.id]}</td></tr>`).join('')}</table>
          <h4 style="margin-top:12px">Precisión por objetivo de misión</h4>
          <table>${Object.entries(S.acc).map(([k, a]) => `<tr><td>${k.split('+').map(zname).join(' / ')}</td><td class="num">${a.h}/${a.s}</td><td class="num"><b class="${pct(a.h, a.s) >= 20 ? 'good' : ''}">${pct(a.h, a.s)}%</b></td></tr>`).join('') || '<tr><td class="mut">Sin datos</td></tr>'}</table></div>
        <div class="box"><h4>Eventos del juego</h4><div class="kv">
          <div><i>Misiones aceptadas</i><b>${ev.accepted || 0}</b></div><div><i>Misiones superadas</i><b>${ev.completed || 0}</b></div><div><i>Abortadas</i><b>${ev.aborted || 0}</b></div>
          <div><i>Bolas extra</i><b>${ev.extraBall || 0}</b></div><div><i>Bolas salvadas</i><b>${ev.ballSave || 0}</b></div><div><i>Ascensos</i><b>${ev.promotion || 0}</b></div>
          <div><i>Skill shots</i><b>${ev.skillShot || 0}</b></div><div><i>Jackpots</i><b>${ev.jackpot || 0}</b></div><div><i>Multibola</i><b>${ev.multiball || 0}</b></div>
          <div><i>Tiros reflejo</i><b>${ev.reflex || 0}</b></div><div><i>Multiplicadores</i><b>${ev.multiplier || 0}</b></div><div><i>Agujeros de gusano</i><b>${ev.wormhole || 0}</b></div>
          <div><i>Bonus hiperespacio</i><b>${ev.hyperBonus || 0}</b></div><div><i>Bolas bloqueadas</i><b>${ev.ballLocked || 0}</b></div><div><i>Tilts</i><b class="${ev.tilt ? 'bad' : ''}">${ev.tilt || 0}</b></div></div></div>
        <div class="box"><h4>Ajustes aprendidos por objetivo</h4>
          <table><tr><th>Objetivo</th><th class="num">Anticipo I/D</th><th class="num">Apuntar I/D</th><th class="num">Atrapar I/D</th></tr>
          ${goalsSeen.map(gl => `<tr><td>${gl.length ? gl.map(zname).join('/') : 'Libre'}</td><td class="num">${bestVal(api.ak('lead', 'L', gl))}/${bestVal(api.ak('lead', 'R', gl))}</td><td class="num">${bestVal(api.ak('aim', 'L', gl))}/${bestVal(api.ak('aim', 'R', gl))}</td><td class="num">${bestVal(api.ak('catch', 'L', gl))}/${bestVal(api.ak('catch', 'R', gl))}</td></tr>`).join('')}</table>
          <div class="row sp" style="margin-top:6px"><span class="mut">Lanzador preferido</span><b>${bestVal('plunge')} ms</b></div>
          <div class="row sp"><span class="mut">Reinicios de partida (récords guardados con «Ok»)</span><b>${B.restarts || 0} (${B.okClicks || 0})${B.restartFails ? ` <span class="bad">(${B.restartFails} fallidos)</span>` : ''}</b></div></div>
        <div class="box full"><h4>Aprendizaje: guardar y cargar</h4>
          <div class="row"><button class="b" data-act="export">⬇️ Exportar</button>
            <button class="b" data-act="import-merge">⬆️ Importar y combinar</button>
            <button class="b" data-act="import-replace">⬆️ Importar y reemplazar</button>
            <button class="b" data-act="reset" style="margin-left:auto">🗑️ Reiniciar aprendizaje</button></div>
          <div class="note">El archivo se llama pinbai-NNNN-aprendizaje-FECHA.json (NNNN = partidas jugadas). «Combinar» suma su experiencia a la de este navegador; «reemplazar» la sustituye.</div></div>
      </div>`;
    }

    // ---- ❓ help ----
    const gl = rows => `<table class="gl">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
    const helpHTML = `<div class="grid">
      <div class="box full"><h4>El panel</h4>${gl([
        ['🤖 Bot ON/OFF', 'Activa o desactiva el bot. Desactivado puedes jugar tú; esa partida no cuenta en estadísticas ni aprendizaje.'],
        ['Objetivo prioritario', 'Zona a la que apunta el bot. Sale del mensaje de la misión activa (p. ej. «Launches Left» → rampa de lanzamiento).'],
        ['Velocidad', 'Acelera el reloj del juego. A partir de 2× apenas gana velocidad porque la física avanza como máximo ~30 ms por fotograma.'],
        ['Rango', 'Se calcula contando los ascensos («Promotion») de la partida, empezando en Cadet.'],
        ['Pts/min', 'Puntos por minuto de tiempo de juego: mide lo eficiente que es la partida.'],
        ['Tendencia', 'Media de la mitad reciente de partidas frente a la primera mitad.']])}</div>
      <div class="box"><h4>Zonas alcanzadas</h4>${gl([
        ['🚀 Rampa', 'Rampa de lanzamiento (morada, centro-izquierda). Acepta la misión seleccionada y avanza «Launch Training».'],
        ['🌀 Hiper', 'Rampa del hiperespacio (carril izquierdo). Tres seguidas levantan el poste central; la cuarta puede dar bola extra.'],
        ['🕳️ Órbita', 'Carril exterior derecho que lleva a los agujeros de gusano. Sirve para misiones de agujeros y bolas bloqueadas.'],
        ['🎯 Booster', 'Dianas de la derecha a media altura. Tres luces Booster dan mucho; cuentan para la misión Science.'],
        ['🛰️ Reentrada', 'Carriles de la parte superior. Pasar por ellos avanza «Re-Entry Training».'],
        ['💥 Bumpers', 'Bumpers de ataque bajo los carriles superiores. Golpearlos avanza «Target Practice».'],
        ['Cómo se cuenta', 'Una zona cuenta cuando la bola entra en ella subiendo en los 2,5 s siguientes a un tiro del bot.']])}</div>
      <div class="box"><h4>Eventos del juego</h4>${gl([
        ['Misiones aceptadas / superadas / abortadas', 'Mensajes «Mission Accepted», «… Passed / Completed» y «Mission Aborted».'],
        ['Bolas extra', '«Extra Ball» o bola de repetición («Replay»).'],
        ['Bolas salvadas', '«Re-Deploy»: el juego devuelve la bola perdida al principio de la partida.'],
        ['Ascensos', '«Promotion to …»: sube de rango al completar misiones.'],
        ['Skill shot', 'Lanzamiento con la fuerza justa para encender las luces del raíl.'],
        ['Jackpot · Multibola', 'Premio acumulado y modo de varias bolas (tras bloquear bolas en agujeros de gusano).'],
        ['Tiro reflejo', 'Repetir el mismo tiro en menos de 5 s.'],
        ['Multiplicadores', '«Field Multiplier»: multiplica los puntos del campo.'],
        ['Bonus hiperespacio', 'Bonificación por encadenar tiros al hiperespacio.'],
        ['Tilt', 'Mesa bloqueada por golpearla demasiado; se pierde la bola.']])}</div>
      <div class="box full"><h4>El aprendizaje</h4>${gl([
        ['Bola atrapada', 'Mantiene el flipper arriba para parar la bola, la suelta y dispara tras un retraso aprendido: así apunta.'],
        ['Anticipo', 'Milisegundos (de juego) antes del impacto previsto en que golpea el flipper. En un PC con menos fps se suma solo la latencia extra medida.'],
        ['Por estilo', 'Cada estilo de juego tiene su propio aprendizaje, porque premia cosas distintas. Un estilo nuevo arranca con una copia débil del Equilibrado. Cada opción guarda como máximo 200 pruebas: lo antiguo pesa cada vez menos y el bot sigue adaptándose.'],
        ['Apuntar', 'Milisegundos de espera tras soltar una bola atrapada; cambia el punto de contacto y el ángulo.'],
        ['Atrapar', 'Velocidad máxima de la bola por debajo de la cual intenta atraparla en vez de golpear.'],
        ['Precisión', 'Tiros que entraron en la zona que pedía la misión, entre los hechos con esa misión activa.'],
        ['Experiencias · exploración', 'Algoritmo de «bandido» (UCB1): prueba opciones, puntúa el resultado y se queda con lo mejor. Exploración = % de veces que prueba algo distinto de su mejor opción.'],
        ['Estilo', '🛡️ Supervivencia castiga mucho perder la bola · ⚖️ Equilibrado mezcla misiones, puntos y supervivencia · ⚡ Eficiencia premia sobre todo los puntos de cada tiro.'],
        ['Exportar / importar', 'Guarda o carga lo aprendido en un archivo para llevarlo a otro navegador o PC.']])}</div>
      <div class="box full"><div class="row sp"><a href="${REPO}" target="_blank" rel="noopener">⭐ github.com/claudia-exposito/PinbAI</a><span class="mut">PinbAI v${VERSION}</span></div>
        <div class="note">Creado por claudia-exposito con Claude (Anthropic). 3D Pinball «Space Cadet» © Cinematronics / Maxis / Microsoft · versión web servida por online-pinball.com. Proyecto educativo sin afiliación con ninguno de ellos.</div></div>
    </div>`;

    function render() {
      root.querySelectorAll('.tab').forEach(b => b.classList.toggle('act', b.dataset.tab === tab));
      const note = B.note && RD() - B.noteT < 6000 ? `<span class="mut">${esc(B.note)}</span>` : '';
      setHTML($('pb-status'), `${note}<button class="switch ${B.on ? 'on' : ''}" data-act="on" title="Activar o desactivar el bot"><i></i>Bot ${B.on ? 'ON' : 'OFF'}</button>`);
      setHTML($('pb-body'), tab === 'scores' ? viewScores() : tab === 'bot' ? viewBot() : tab === 'help' ? helpHTML : viewGame());
    }
    render(); setInterval(render, 500);
  }
  };
  if (f.contentWindow && f.contentWindow.__api) { say('ya estaba cargado en esta página. Recarga la página si quieres cargarlo de nuevo.'); return; }
  document.getElementById('pinbai')?.remove(); document.getElementById('pinbai-style')?.remove();
  say('cargando el juego con el bot…');
  // 1) download the game page and put the bot at the very top of its <head>, so it always runs before the game
  const GAME = new URL('/games/pinball/SpaceCadetPinball.html', location.href).href;
  let html = await (await fetch(GAME, { cache: 'no-store' })).text();
  const code = '(' + PINBAI.toString() + ')()';
  html = html.replace(/<head[^>]*>/i, m => m + '<base href="' + new URL('./', GAME).href + '"><script>' + code.replace(/<\/script/gi, '<\/script') + '<\/script>');
  f.removeAttribute('src');
  await new Promise(r => { f.onload = r; f.src = 'about:blank'; setTimeout(r, 1500); }); f.onload = null;
  const d = f.contentDocument; d.open(); d.write(html); d.close();
  // 2) check that the bot really took control
  const t0 = Date.now();
  while (Date.now() - t0 < 30000) {
    await new Promise(r => setTimeout(r, 500));
    const w = f.contentWindow;
    if (w && w.__api) { say('¡listo! El bot está jugando y el panel está debajo del juego.'); return; }
  }
  const w = f.contentWindow;
  say('no se pudo enganchar al juego (' + (!w || !w.__scpbBot ? 'el bot no llegó a ejecutarse' : !w.__inst ? 'no se capturó el juego' : 'el juego no arrancó') + '). Recarga la página y vuelve a pegar el script.', false);
})();
