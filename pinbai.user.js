// ==UserScript==
// @name         PinbAI – bot que aprende a jugar a Space Cadet Pinball
// @namespace    https://github.com/claudia-exposito/PinbAI
// @version      5.0
// @description  Juega solo a 3D Pinball Space Cadet en online-pinball.com: detecta la bola, golpea con los flippers, lee la misión activa, aprende a apuntar y muestra paneles con estadísticas y progreso.
// @homepageURL  https://github.com/claudia-exposito/PinbAI
// @match        https://online-pinball.com/games/pinball/SpaceCadetPinball.html*
// @run-at       document-start
// @grant        none
// ==/UserScript==
//
// Runs inside the game page (also when it is the iframe of https://online-pinball.com/play/space-cadet-pinball/).
// It must run at document-start to capture the WebAssembly instance (score, ball number and mission messages
// are read from the game's memory). When embedded, the panels are drawn in the parent page below the game.

(function () {
  'use strict';
  const VERSION = '5.0';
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
  const KM = { z: ['z', 'KeyZ', 90], '/': ['/', 'Slash', 191], ' ': [' ', 'Space', 32], x: ['x', 'KeyX', 88], '.': ['.', 'Period', 190],
    F2: ['F2', 'F2', 113], Escape: ['Escape', 'Escape', 27] };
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
    gl.drawArrays = function () { const r = od.apply(gl, arguments); w.__dc++; if (w.__hook) { try { w.__hook(gl); } catch (e) { w.__err = String(e); } } return r; };
    // keep playing when the window loses focus, and un-pause now
    for (const h of w.JSEvents.eventHandlers.filter(h => h.eventTypeString === 'blur')) h.target.removeEventListener('blur', h.eventListenerFunc, h.useCapture);
    w.JSEvents.eventHandlers = w.JSEvents.eventHandlers.filter(h => h.eventTypeString !== 'blur');
    w.dispatchEvent(new w.FocusEvent('focus'));
    const api = startBot(gl);
    startGameOverWatcher(api);
    startPanels(api);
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
    const ARMS = { lead: [0, 1, 2, 3, 4, 5], aim: [0, 50, 100, 150, 200, 260], catch: [0, 2.2, 4, 6], plunge: [350, 600, 850, 1100, 1400] };

    // ---------- persistent state (this browser) ----------
    const LS = 'scpb_bot_v4';
    let S = JSON.parse(localStorage.getItem(LS) || 'null') || { games: [], b: {}, hits: {}, acc: {} };
    S.acc = S.acc || {}; S.hits = S.hits || {}; S.b = S.b || {};
    S.games = (S.games || []).map(g => typeof g === 'number' ? { s: g } : g)
      // older versions could log the same finished game several times in a row
      .filter((g, i, a) => !(i > 0 && !g.t && g.s === a[i - 1].s));
    S.tot = Object.assign({ shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, playMs: 0, decisions: 0, explore: 0, ev: {} }, S.tot || {});
    for (const z of ZONES) S.hits[z.id] = S.hits[z.id] || 0;
    let dirty = false;
    const save = () => { localStorage.setItem(LS, JSON.stringify(S)); dirty = false; };
    setInterval(() => { if (dirty) save(); }, 3000);

    const baseOf = k => k.replace(/[LR]?(_.*)?$/, '');
    function ak(kind, side, goal) {
      const gen = kind + side, k = goal.length ? gen + '_' + goal.join('+') : gen;
      if (!S.b[gen]) S.b[gen] = ARMS[kind].map(() => ({ n: 0, r: 0 }));
      if (!S.b[k]) S.b[k] = S.b[gen].map(s => s.n ? { n: Math.min(s.n, 2), r: s.r / s.n * Math.min(s.n, 2) } : { n: 0, r: 0 });
      return k;
    }
    const bestIdx = k => { let bi = -1, bv = -1e9; (S.b[k] || []).forEach((s, i) => { if (s.n && s.r / s.n > bv) { bv = s.r / s.n; bi = i; } }); return bi; };
    function pick(k) {   // UCB1
      const st = S.b[k]; const N = st.reduce((a, s) => a + s.n, 0) + 1; let best = 0, bv = -1e9;
      st.forEach((s, i) => { const v = s.n ? s.r / s.n + Math.sqrt(Math.log(N) / s.n) : 1e9 + Math.random(); if (v > bv) { bv = v; best = i; } });
      S.tot.decisions++; if (best !== bestIdx(k)) S.tot.explore++;
      return best;
    }
    const val = (k, i) => ARMS[baseOf(k)][i];

    const B = w.__bot = { x: 0, y: 0, vx: 0, vy: 0, seenT: 0, L: 0, R: 0, lastFlipT: 0, mode: 'idle', cradleSide: null, stillSince: 0,
      shots: 0, shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, lastZone: '—', catchArm: {}, goal: [], msg: '—', rank: 'Cadet',
      on: localStorage.getItem('scpb_on') !== '0', log: [] };
    // current game
    let G = null;
    const RANKS = ['Cadet', 'Ensign', 'Lieutenant', 'Captain', 'Lt Commander', 'Commander', 'Commodore', 'Admiral', 'Fleet Admiral'];
    const newGame = () => { G = { start: RD(), shots: 0, goalShots: 0, goalHits: 0, rewards: 0, rN: 0, drains: 0, rankIdx: 0 }; B.rank = RANKS[0]; };
    newGame();
    B.logGame = sc => {
      if (!(sc > 0) || sc === S.lastLogged) return;
      S.lastLogged = sc;
      S.games.push({ s: sc, t: new Date().toISOString(), dur: Math.round((RD() - G.start) / 1000), shots: G.shots,
        prec: G.goalShots ? Math.round(100 * G.goalHits / G.goalShots) : null, r: G.rN ? +(G.rewards / G.rN).toFixed(2) : null, rank: B.rank, spd: spd() });
      if (S.games.length > 500) S.games.splice(0, S.games.length - 500);
      save(); newGame();
    };

    const pending = [];
    function reward(p, drained) {
      const gained = score() - p.s0;
      let r = Math.log10(1 + Math.max(0, gained)) / 2;
      if (p.minY < 300) r += 0.4;
      let hitGoal = false;
      for (const id of p.zones) {
        if (p.goal.includes(id)) { r += 4; hitGoal = true; }
        else r += ZONES.find(z => z.id === id).bonus * (p.goal.length ? 0.5 : 1);
      }
      if (drained) r -= 1.5;
      if (p.goal.length && p.flip) {
        const g = p.goal.join('+'); const a = S.acc[g] || (S.acc[g] = { s: 0, h: 0 }); a.s++; if (hitGoal) a.h++;
        G.goalShots++; if (hitGoal) G.goalHits++;
      }
      for (const [k, i] of p.arms) { if (i == null) continue; const s = S.b[k][i]; s.n++; s.r += r; }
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
        if (t === lastMsg && RD() - lastMsgT < 1500) return;   // same message shown in two slots
        lastMsg = t; lastMsgT = RD();
        for (const [id, re] of EVENTS) if (re.test(t)) { S.tot.ev[id] = (S.tot.ev[id] || 0) + 1; dirty = true; }
        // the queue holds templates ("Promotion to %s"), so the rank is followed by counting promotions
        if (/Promotion to/.test(t)) G.rankIdx = Math.min(RANKS.length - 1, G.rankIdx + 1);
        if (/Demotion to/.test(t)) G.rankIdx = Math.max(0, G.rankIdx - 1);
        B.rank = RANKS[G.rankIdx];
        B.log.unshift({ t: RD(), m: clean }); if (B.log.length > 8) B.log.pop();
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

    // vision: moving grey/bright blob, in a 900x605 reference space scaled to the live canvas
    const cnv = w.Module.canvas;
    let prev = null, lastT = 0, buf = null, geo = null;
    const hookFn = () => {
      const now = RP(); if (now - lastT < 12) return; lastT = now;
      const CW = cnv.width, CH = cnv.height;
      if (!geo || geo.CW !== CW || geo.CH !== CH) {
        const sx = CW / W, sy = CH / H;
        geo = { CW, CH, sx, sy, x0: Math.round(X0 * sx), y1: Math.round(Y1 * sy), rw: Math.round(RW * sx), rh: Math.round(RH * sy) };
        buf = new Uint8Array(geo.rw * geo.rh * 4); prev = null;
      }
      const { sx, sy, x0, y1, rw, rh } = geo;
      gl.readPixels(x0, CH - y1, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      if (!prev) { prev = buf.slice(); return; }
      const flipNoise = now - B.lastFlipT < 140;
      const cell = 12, gw = Math.ceil(RW / cell) + 1, votes = new Map();
      const step = Math.max(2, Math.round(2 * sx));
      for (let r = 0; r < rh; r += step) {
        const y = (y1 - 1 - r) / sy;
        for (let x = 0; x < rw; x += step) {
          const i = (r * rw + x) * 4; const R = buf[i], G2 = buf[i + 1], Bl = buf[i + 2];
          const mx = Math.max(R, G2, Bl), mn = Math.min(R, G2, Bl);
          if (mx > 110 && mx - mn < 45) {
            const d = Math.abs(R - prev[i]) + Math.abs(G2 - prev[i + 1]) + Math.abs(Bl - prev[i + 2]);
            if (d > 80) {
              const cx = (x0 + x) / sx;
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
            if (B.x >= z.x[0] && B.x <= z.x[1] && B.y >= z.y[0] && B.y <= z.y[1] && !p.zones.has(z.id)) { p.zones.add(z.id); S.hits[z.id]++; B.lastZone = z.short; }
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
          if (dist / B.vy <= val(lk, i) || dist < 3) { shot(s, [[lk, i], [ck, B['carm' + s]]]); B['armK' + s] = B['carmK' + s] = null; return; }
        }
      }
    };
    w.__hook = B.on ? hookFn : null;

    // launcher, drains, game over fallback, play time
    let launching = false, tries = 0, lastBall = ballNo(), lastSc = score(), scoreT = RD(), lastDc = w.__dc, lastTick = RD();
    setInterval(() => {
      const now = RD(), dt = now - lastTick; lastTick = now;
      const paused = w.__dc === lastDc; lastDc = w.__dc;
      if (paused || !B.on) { scoreT = now; return; }
      S.tot.playMs += dt;
      const bn = ballNo(), sc = score();
      if (bn !== lastBall) {
        if (bn > lastBall) { pending.forEach(p => reward(p, true)); pending.length = 0; B.drains++; S.tot.drains++; G.drains++; }
        lastBall = bn; B.mode = 'idle'; press('L', false); press('R', false);
      }
      if (sc !== lastSc) { lastSc = sc; scoreT = now; tries = 0; }
      if (launching) return;
      if (now - scoreT > 5000) {
        if (tries >= 3) { B.logGame(sc); B.msg = 'Nueva partida'; B.goal = []; tries = 0; scoreT = now; tap('F2'); lastBall = ballNo(); return; }
        tries++; launching = true; const k = 'plunge'; if (!S.b[k]) S.b[k] = ARMS.plunge.map(() => ({ n: 0, r: 0 }));
        const i = pick(k); key(' ', 'keydown');
        setTimeout(() => { key(' ', 'keyup'); B.launches++; S.tot.launches++; launching = false; scoreT = RD(); track([[k, i]], false); }, ARMS.plunge[i] / spd());
      }
    }, 300);

    w.__setSpeed(+localStorage.getItem('scpb_speed') || 1);
    return {
      B, S, ZONES, ARMS, score, ballNo, spd, bestIdx, val, ak,
      setOn(on) { B.on = on; localStorage.setItem('scpb_on', on ? '1' : '0'); w.__hook = on ? hookFn : null; if (!on) { press('L', false); press('R', false); } },
      setSpeed(s) { w.__setSpeed(s); localStorage.setItem('scpb_speed', s); },
      reset() { localStorage.removeItem(LS); location.reload(); },
    };
  }

  // After "Game Over" with a record, the game opens a "High Scores" window that blocks F2:
  // close it (Esc + click "Ok") and start a new game.
  function startGameOverWatcher(api) {
    function clickOk() {
      const c = w.Module.canvas, r = c.getBoundingClientRect();
      const x = r.left + r.width * 0.301, y = r.top + r.height * 0.650;
      const ev = (t, target) => target.dispatchEvent(new w.MouseEvent(t, { clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: t === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true, view: w }));
      ev('mousemove', c); setTimeout(() => ev('mousemove', c), 60);
      setTimeout(() => ev('mousedown', c), 140); setTimeout(() => ev('mouseup', w.document), 240);
    }
    let last = -1, since = RD(), busy = false;
    setInterval(() => {
      const B = api.B; if (!B.on || busy) return;
      const sc = api.score(); if (sc !== last) { last = sc; since = RD(); return; }
      // a fresh game has score 0, so only a finished game (score > 0) can be stuck here
      if (sc <= 0 || !/Game Over|F2 Starts New Game/.test(B.msg) || RD() - since < 6000) return;
      busy = true; B.logGame(sc);
      tap('Escape'); setTimeout(clickOk, 300);
      setTimeout(() => { tap('F2'); B.msg = 'Nueva partida'; B.goal = []; since = RD(); busy = false; }, 1000);
    }, 1000);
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
#pinbai{--bg:#0b1020;--card:#121a33;--line:#24305a;--txt:#e6ecff;--mut:#8d9bc7;--acc:#5cf2c4;--acc2:#7aa2ff;--warn:#ffb84d;--bad:#ff6b8b;
  font:13px/1.45 system-ui,Segoe UI,Roboto,sans-serif;color:var(--txt);margin:16px 0;display:grid;gap:12px;align-items:start;grid-template-columns:repeat(auto-fit,minmax(300px,1fr))}
#pinbai.ov{position:fixed;right:8px;bottom:8px;z-index:99999;width:340px;max-height:92vh;overflow:auto;margin:0;grid-template-columns:1fr}
#pinbai .card{background:linear-gradient(180deg,#141d3a,#0f1630);border:1px solid var(--line);border-radius:14px;padding:14px;box-shadow:0 6px 24px #0006}
#pinbai h3{margin:0 0 10px;font-size:13px;letter-spacing:.08em;text-transform:uppercase;color:var(--mut);display:flex;align-items:center;gap:8px}
#pinbai h3 b{color:var(--txt);letter-spacing:0;text-transform:none;font-size:15px}
#pinbai .brand{display:flex;align-items:center;justify-content:space-between;margin-bottom:8px}
#pinbai .logo{font-size:22px;font-weight:800;letter-spacing:.02em;background:linear-gradient(90deg,var(--acc),var(--acc2));-webkit-background-clip:text;color:transparent}
#pinbai .ver{font-size:11px;color:var(--mut);margin-left:6px}
#pinbai .pill{display:inline-flex;align-items:center;gap:6px;padding:2px 10px;border-radius:99px;border:1px solid var(--line);font-size:12px;background:#0b1226}
#pinbai .dot{width:8px;height:8px;border-radius:50%;background:var(--bad)} #pinbai .on .dot{background:var(--acc);box-shadow:0 0 8px var(--acc)}
#pinbai .score{font:800 34px/1.1 ui-monospace,Consolas,monospace;color:#fff;text-shadow:0 0 18px #5cf2c455}
#pinbai .row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
#pinbai .sp{justify-content:space-between}
#pinbai button{background:#0b1226;color:var(--txt);border:1px solid var(--line);border-radius:8px;padding:4px 10px;cursor:pointer;font:600 12px system-ui}
#pinbai button.sel{border-color:var(--acc);color:var(--acc);box-shadow:inset 0 0 0 1px var(--acc)}
#pinbai .msg{background:#060b18;border:1px solid var(--line);border-radius:10px;padding:8px 10px;font:12px ui-monospace,Consolas,monospace;color:#ffd77a;min-height:20px}
#pinbai .goal{display:flex;align-items:center;gap:10px;background:#0b1730;border:1px solid #2a4a7a;border-radius:10px;padding:8px 10px}
#pinbai .goal .ic{font-size:22px}
#pinbai .kv{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}
#pinbai .kv div{background:#0b1226;border:1px solid var(--line);border-radius:10px;padding:8px}
#pinbai .kv i{display:block;font-style:normal;color:var(--mut);font-size:11px}
#pinbai .kv b{font-size:17px}
#pinbai .bar{height:8px;background:#0b1226;border-radius:6px;overflow:hidden;border:1px solid var(--line)}
#pinbai .bar span{display:block;height:100%;background:linear-gradient(90deg,var(--acc2),var(--acc))}
#pinbai table{width:100%;border-collapse:collapse;font-size:12px}
#pinbai td,#pinbai th{padding:4px 6px;border-bottom:1px solid #1b2547;text-align:left}
#pinbai th{color:var(--mut);font-weight:600}
#pinbai .num{text-align:right;font-variant-numeric:tabular-nums}
#pinbai .top3 li{display:flex;justify-content:space-between;padding:3px 0}
#pinbai ol{margin:0;padding-left:20px}
#pinbai .mut{color:var(--mut)} #pinbai .good{color:var(--acc)} #pinbai .bad{color:var(--bad)}
#pinbai dl{margin:0} #pinbai dt{font-weight:700;color:var(--acc);margin-top:8px} #pinbai dd{margin:2px 0 0;color:#c8d2f0}
#pinbai a{color:var(--acc2)}
#pinbai .split{display:flex;height:10px;border-radius:6px;overflow:hidden;border:1px solid var(--line)}
#pinbai .split .l{background:var(--acc2)} #pinbai .split .r{background:var(--acc)}
#pinbai .tabs{display:none}
`;
    const st = doc.createElement('style'); st.id = 'pinbai-style'; st.textContent = css; doc.head.appendChild(st);
    const root = doc.createElement('section'); root.id = 'pinbai'; if (overlay) root.className = 'ov';
    root.innerHTML = `<div class="card" id="pb-1"></div><div class="card" id="pb-2"></div><div class="card" id="pb-3"></div><div class="card" id="pb-4"></div>`;
    if (host) host.after(root); else doc.body.appendChild(root);
    const $ = id => root.querySelector('#' + id);
    // only touch the DOM when a card's content changed (keeps buttons clickable)
    const setHTML = (el, html) => { if (el.__h !== html) { el.innerHTML = html; el.__h = html; } };

    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'on') api.setOn(!B.on);
      else if (a === 'spd') api.setSpeed(+b.dataset.v);
      else if (a === 'reset' && w.confirm('¿Borrar todo lo aprendido y el historial de partidas? No se puede deshacer.')) api.reset();
    });

    const fmt = n => (n == null ? '—' : Math.round(n).toLocaleString('es-ES'));
    const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
    const zname = id => ZONES.find(z => z.id === id).short;
    const goalIcon = { rampa: '🚀', hiper: '🌀', orbita: '🕳️', booster: '🎯', reentrada: '🛰️', bumpers: '💥' };
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const dur = ms => { const s = Math.round(ms / 1000), h = s / 3600 | 0, m = (s % 3600) / 60 | 0; return h ? `${h} h ${m} min` : `${m} min ${s % 60} s`; };
    function spark(vals, wdt = 300, hgt = 60, color = '#5cf2c4') {
      if (vals.length < 2) return '<div class="mut">Aún no hay suficientes partidas.</div>';
      const mx = Math.max(...vals), mn = Math.min(...vals, 0), sx = wdt / (vals.length - 1), sy = v => hgt - 4 - (v - mn) / ((mx - mn) || 1) * (hgt - 8);
      const pts = vals.map((v, i) => `${(i * sx).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
      const ma = vals.map((_, i) => { const a = vals.slice(Math.max(0, i - 4), i + 1); return a.reduce((p, c) => p + c, 0) / a.length; });
      const pts2 = ma.map((v, i) => `${(i * sx).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
      return `<svg viewBox="0 0 ${wdt} ${hgt}" width="100%" height="${hgt}" preserveAspectRatio="none">
        <polyline points="${pts}" fill="none" stroke="${color}" stroke-opacity=".45" stroke-width="1.5"/>
        <polyline points="${pts2}" fill="none" stroke="#7aa2ff" stroke-width="2.5"/></svg>`;
    }

    function render() {
      const games = S.games, scores = games.map(g => g.s);
      const top3 = [...scores].sort((a, b) => b - a).slice(0, 3);
      const g = B.goal, sp = api.spd(), T = S.tot, ev = T.ev;

      // ---- 1. live game ----
      setHTML($('pb-1'), `
        <div class="brand"><div><span class="logo">PinbAI</span><span class="ver">v${VERSION}</span></div>
          <button data-act="on" class="pill ${B.on ? 'on' : ''}"><span class="dot"></span>${B.on ? 'Jugando' : 'En pausa'}</button></div>
        <div class="row sp"><div><div class="mut">Puntos</div><div class="score">${fmt(api.score())}</div></div>
          <div class="num"><div class="mut">Bola</div><div style="font-size:24px;font-weight:800">${api.ballNo()}<span class="mut" style="font-size:14px">/3</span></div></div></div>
        <div class="row" style="margin:10px 0"><span class="mut">Velocidad</span>
          ${[1, 1.5, 2].map(v => `<button data-act="spd" data-v="${v}" class="${sp === v ? 'sel' : ''}">${v}×</button>`).join('')}
          <span class="pill" style="margin-left:auto">🎖️ ${esc(B.rank)}</span></div>
        <div class="mut" style="margin-bottom:4px">Mensaje del juego</div>
        <div class="msg">${esc(B.msg || '—')}</div>
        <div class="mut" style="margin:10px 0 4px">Objetivo prioritario</div>
        <div class="goal"><span class="ic">${g.length ? goalIcon[g[0]] : '✨'}</span>
          <div><b>${g.length ? g.map(zname).join(' o ') : 'Libre'}</b><div class="mut" style="font-size:12px">${g.length ? 'La misión activa pide este tiro' : 'Sin misión concreta: cualquier zona puntúa'}</div></div></div>
        <div class="mut" style="margin:10px 0 4px">🏆 Top 3</div>
        <ol class="top3">${top3.length ? top3.map(s => `<li><span>${fmt(s)}</span></li>`).join('') : '<li class="mut">Sin partidas todavía</li>'}</ol>`);

      // ---- 2. statistics ----
      const sl = T.shotsL, sr = T.shotsR, stot = sl + sr || 1;
      const avg = scores.length ? scores.reduce((a, b) => a + b, 0) / scores.length : null;
      const maxHit = Math.max(1, ...ZONES.map(z => S.hits[z.id]));
      setHTML($('pb-2'), `
        <h3>📊 Estadísticas</h3>
        <div class="kv">
          <div><i>Partidas</i><b>${games.length}</b></div><div><i>Media</i><b>${fmt(avg)}</b></div><div><i>Récord</i><b>${fmt(top3[0])}</b></div>
          <div><i>Tiempo jugado</i><b style="font-size:14px">${dur(T.playMs)}</b></div><div><i>Bolas perdidas</i><b>${T.drains}</b></div><div><i>Lanzamientos</i><b>${T.launches}</b></div>
        </div>
        <div style="margin:12px 0 4px" class="row sp"><span>Tiros izquierda <b>${sl}</b></span><span>derecha <b>${sr}</b></span></div>
        <div class="split"><div class="l" style="width:${100 * sl / stot}%"></div><div class="r" style="width:${100 * sr / stot}%"></div></div>
        <div class="row sp" style="margin-top:6px"><span class="mut">Bolas atrapadas</span><b>${T.cradles}</b></div>
        <div class="mut" style="margin:10px 0 4px">Zonas alcanzadas</div>
        <table>${ZONES.map(z => `<tr><td style="width:40%">${goalIcon[z.id]} ${z.short}</td><td><div class="bar"><span style="width:${100 * S.hits[z.id] / maxHit}%"></span></div></td><td class="num">${S.hits[z.id]}</td></tr>`).join('')}</table>
        <div class="mut" style="margin:10px 0 4px">Precisión por objetivo de misión</div>
        <table>${Object.entries(S.acc).map(([k, a]) => `<tr><td>${k.split('+').map(zname).join(' / ')}</td><td class="num">${a.h}/${a.s}</td><td class="num"><b class="${pct(a.h, a.s) >= 20 ? 'good' : ''}">${pct(a.h, a.s)}%</b></td></tr>`).join('') || '<tr><td class="mut">Sin datos</td></tr>'}</table>
        <div class="mut" style="margin:10px 0 4px">Eventos del juego</div>
        <div class="kv">
          <div><i>Misiones aceptadas</i><b>${ev.accepted || 0}</b></div><div><i>Misiones superadas</i><b>${ev.completed || 0}</b></div><div><i>Abortadas</i><b>${ev.aborted || 0}</b></div>
          <div><i>Bolas extra</i><b>${ev.extraBall || 0}</b></div><div><i>Bolas salvadas</i><b>${ev.ballSave || 0}</b></div><div><i>Ascensos</i><b>${ev.promotion || 0}</b></div>
          <div><i>Skill shots</i><b>${ev.skillShot || 0}</b></div><div><i>Jackpots</i><b>${ev.jackpot || 0}</b></div><div><i>Multibola</i><b>${ev.multiball || 0}</b></div>
          <div><i>Tiros reflejo</i><b>${ev.reflex || 0}</b></div><div><i>Multiplicadores</i><b>${ev.multiplier || 0}</b></div><div><i>Tilts</i><b class="${ev.tilt ? 'bad' : ''}">${ev.tilt || 0}</b></div>
        </div>`);

      // ---- 3. scoreboard + training ----
      const last = games.slice(-10).reverse();
      const half = Math.floor(scores.length / 2);
      const early = half >= 3 ? scores.slice(0, half).reduce((a, b) => a + b, 0) / half : null;
      const late = half >= 3 ? scores.slice(-half).reduce((a, b) => a + b, 0) / half : null;
      const trend = early ? Math.round(100 * (late - early) / early) : null;
      const explorePct = pct(T.explore, T.decisions);
      const learned = Object.values(S.b).reduce((a, arr) => a + arr.reduce((p, s) => p + s.n, 0), 0);
      const bestVal = k => { const i = api.bestIdx(k); return i < 0 ? '—' : api.val(k, i); };
      const goalsSeen = [[], ...Object.keys(S.acc).map(k => k.split('+'))];
      setHTML($('pb-3'), `
        <h3>🏆 Marcador y entrenamiento</h3>
        <div class="mut">Puntuación por partida <span style="color:#7aa2ff">— media móvil (5)</span></div>
        ${spark(scores.slice(-60))}
        <div class="kv" style="margin:10px 0">
          <div><i>Tendencia</i><b class="${trend > 0 ? 'good' : trend < 0 ? 'bad' : ''}">${trend == null ? '—' : (trend > 0 ? '+' : '') + trend + '%'}</b></div>
          <div><i>Experiencias</i><b>${fmt(learned)}</b></div><div><i>Exploración</i><b>${explorePct}%</b></div>
        </div>
        <table><tr><th>#</th><th class="num">Puntos</th><th class="num">Dur.</th><th class="num">Tiros</th><th class="num">Prec.</th><th>Rango</th></tr>
        ${last.map((x, i) => `<tr><td>${games.length - i}</td><td class="num"><b>${fmt(x.s)}</b></td><td class="num">${x.dur != null ? Math.round(x.dur / 60) + "'" : '—'}</td><td class="num">${x.shots ?? '—'}</td><td class="num">${x.prec != null ? x.prec + '%' : '—'}</td><td>${x.rank || '—'}</td></tr>`).join('') || '<tr><td colspan="6" class="mut">Sin partidas todavía</td></tr>'}</table>
        <div class="mut" style="margin:10px 0 4px">Ajustes aprendidos por objetivo</div>
        <table><tr><th>Objetivo</th><th class="num">Anticipo I/D</th><th class="num">Apuntar I/D</th><th class="num">Atrapar I/D</th></tr>
        ${goalsSeen.map(gl => `<tr><td>${gl.length ? gl.map(zname).join('/') : 'Libre'}</td><td class="num">${bestVal(api.ak('lead', 'L', gl))}/${bestVal(api.ak('lead', 'R', gl))} fr</td><td class="num">${bestVal(api.ak('aim', 'L', gl))}/${bestVal(api.ak('aim', 'R', gl))} ms</td><td class="num">${bestVal(api.ak('catch', 'L', gl))}/${bestVal(api.ak('catch', 'R', gl))}</td></tr>`).join('')}
        </table>
        <div class="row sp" style="margin-top:6px"><span class="mut">Lanzador preferido</span><b>${bestVal('plunge')} ms</b></div>
        <div class="row" style="margin-top:10px"><button data-act="reset">🗑️ Reiniciar aprendizaje</button></div>`);
    }

    // ---- 4. help (static) ----
    $('pb-4').innerHTML = `
      <h3>❓ Cómo leer los paneles</h3>
      <dl>
        <dt>Objetivo prioritario</dt><dd>Zona a la que apunta el bot. Sale del mensaje de la misión activa (p. ej. «Launches Left» → rampa de lanzamiento).</dd>
        <dt>Rampa · Hiper · Órbita · Booster · Reentrada · Bumpers</dt><dd>Zonas de la mesa que el bot reconoce cuando la bola entra subiendo. Rampa e hiperespacio aceptan y avanzan misiones; el hiperespacio repetido da bola extra.</dd>
        <dt>Bola atrapada</dt><dd>El bot mantiene el flipper arriba para parar la bola, la suelta y dispara con un retraso aprendido: así apunta.</dd>
        <dt>Anticipo</dt><dd>Cuántos fotogramas antes del impacto previsto golpea el flipper.</dd>
        <dt>Apuntar</dt><dd>Milisegundos de espera tras soltar una bola atrapada; cambia el ángulo del tiro.</dd>
        <dt>Atrapar</dt><dd>Velocidad máxima de la bola por debajo de la cual intenta atraparla en vez de golpear.</dd>
        <dt>Precisión</dt><dd>Tiros que entraron en la zona que pedía la misión, entre los tiros hechos con esa misión activa.</dd>
        <dt>Experiencias · Exploración</dt><dd>El bot aprende con un algoritmo de «bandido» (UCB1): prueba opciones, puntúa el resultado (puntos, zona alcanzada, bola perdida) y se queda con lo mejor. Exploración = % de veces que prueba algo distinto de su mejor opción actual.</dd>
        <dt>Tendencia</dt><dd>Media de la mitad reciente de partidas frente a la primera mitad.</dd>
        <dt>Velocidad</dt><dd>Acelera el reloj del juego. 2× es el máximo útil.</dd>
      </dl>
      <div style="margin-top:12px" class="row sp"><a href="${REPO}" target="_blank" rel="noopener">⭐ github.com/claudia-exposito/PinbAI</a></div>
      <div class="mut" style="margin-top:8px;font-size:12px">PinbAI v${VERSION} · creado por claudia-exposito con Claude (Anthropic).<br>
      3D Pinball «Space Cadet» © Cinematronics / Maxis / Microsoft · versión web servida por online-pinball.com.<br>
      Proyecto educativo sin afiliación con ninguno de ellos.</div>`;

    render(); setInterval(render, 500);
  }
})();
