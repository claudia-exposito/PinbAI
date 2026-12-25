// PinbAI 5.9.38 — bot que juega y aprende a jugar a 3D Pinball Space Cadet en https://online-pinball.com
// Lo carga el lanzador de Windows (PinbAI - Jugar.bat / Entrenar.bat) o, sin instalar nada, el marcador o la consola
// (F12) en https://online-pinball.com/play/space-cadet-pinball/ . Lo aprendido se guarda en el navegador (pinbai_sim_v1).
// Generado con src/generar-consola.ps1 a partir de src/pinbai.user.js — https://github.com/claudia-exposito/PinbAI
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
  const VERSION = '5.9.38-sim';
  const REPO = 'https://github.com/claudia-exposito/PinbAI';
  const w = window;
  if (w.__scpbBot) return; w.__scpbBot = true;

  // real clocks (the game's own clocks get scaled by the speed buttons)
  const RPr = w.performance.now.bind(w.performance);
  const RDr = w.Date.now.bind(w.Date);
  // ---------- fast simulation (sim copy) ----------
  // TB = state of the fast mode. Normally the bot's clock is the real one. In fast mode the bot drives the game loop
  // itself and its clock follows the GAME clock, slowed by TB.k = 2, so every rule written for playing at 2× (windows
  // of 3 s, hold times, cooldowns…) means exactly the same in fast mode. offP/offD keep the bot clock continuous when
  // switching modes.
  const TB = w.__TB = { on: false, k: 2, offP: 0, offD: 0, timers: [], ticks: [], frames: 0, drawMs: 200, lastDraw: 0, rest: 4, skipDraw: false };
  // 5.9.26: any uncaught error in the game page made the page cover the game with "Something went wrong — see console"
  // although the game and the bot went on running. The error is kept (w.__errLog, last one in w.__err) and the notice
  // is taken away, so the window does not look broken.
  if (!w.__pbErrHook) {
    w.__pbErrHook = true;
    const keep = m => { const L = w.__errLog || (w.__errLog = []); L.push([new Date().toLocaleTimeString(), m]); if (L.length > 20) L.shift(); w.__err = 'js: ' + m; };
    const unhide = () => w.setTimeout(() => { const st = w.document.getElementById('status'); if (st && /went wrong/i.test(st.textContent || '')) st.classList.add('hidden'); }, 50);
    w.addEventListener('error', e => { keep(String(e.message || e.error || 'error').slice(0, 160) + (e.filename ? ' @' + String(e.filename).split('/').pop() + ':' + e.lineno : '')); unhide(); });
    w.addEventListener('unhandledrejection', e => { keep('promesa: ' + String(e.reason && e.reason.message || e.reason).slice(0, 160)); unhide(); });
  }
  // drawMs: in fast mode the game is drawn at most once every 200 ms of real time (5 fps), whatever the speed.
  // rest: ms of pause after each ~12 ms batch of frames (4 ms ≈ 75 % of a processor), so the PC stays usable.
  const RP = () => TB.on ? TB.p0 + (w.performance.now() - TB.g0) / TB.k : RPr() + TB.offP;
  const RD = () => TB.on ? TB.d0 + (w.Date.now() - TB.h0) / TB.k : RDr() + TB.offD;
  // a timeout in BOT milliseconds: real time normally, game time / k in fast mode (run by the fast loop)
  const botTimeout = (fn, ms) => { if (TB.on) TB.timers.push({ at: w.performance.now() + ms * TB.k, fn }); else setTimeout(fn, ms); };
  // an interval in bot milliseconds; in fast mode the fast loop also checks it after every frame, so no game event
  // is missed while many frames run between two real ticks
  const botInterval = (fn, ms) => {
    let next = RP() + ms;
    const tick = () => { const n = RP(); if (n >= next) { next = n + ms; fn(); } };
    setInterval(tick, Math.min(ms, 50)); TB.ticks.push(tick);
  };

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
  const tap = k => { key(k, 'keydown'); botTimeout(() => key(k, 'keyup'), 80); };

  function setup() {
    w.__key = key;
    const gl = w.Module.canvas.getContext('webgl');
    const od = gl.drawArrays; w.__dc = 0;
    gl.drawArrays = function () {
      if (TB.skipDraw) return; // fast mode, frame not shown (the fast loop counts the frame and calls the bot)
      const r = od.apply(gl, arguments); w.__dc++;
      if (w.__hook && !TB.on) { try { w.__hook(gl); } catch (e) { w.__err = String(e); } }
      return r;
    };
    // fast mode: the other drawing calls are skipped too on frames that are not shown (only drawing: skipping every
    // WebGL call makes the game take slow paths)
    for (const f of ['drawElements', 'texSubImage2D', 'texImage2D', 'clear', 'bufferData', 'bufferSubData']) {
      const o = gl[f]; gl[f] = function () { if (TB.skipDraw) return; return o.apply(gl, arguments); };
    }
    // keep playing when the window loses focus, and un-pause now
    for (const h of w.JSEvents.eventHandlers.filter(h => h.eventTypeString === 'blur')) h.target.removeEventListener('blur', h.eventListenerFunc, h.useCapture);
    w.JSEvents.eventHandlers = w.JSEvents.eventHandlers.filter(h => h.eventTypeString !== 'blur');
    w.dispatchEvent(new w.FocusEvent('focus'));
    const api = startBot(gl);
    startPanels(api);
    w.__api = api;
    // started by the desktop launcher (PinbAI.ps1): it leaves its options in the parent page; fast = fast simulation
    let auto = null; try { auto = w.parent && w.parent.__pinbaiAuto; } catch (e) { /* other origin */ }
    if (auto && auto.speed) api.setSpeed(auto.speed);
    if (auto && auto.rest != null) TB.rest = auto.rest;
    // the game may not be running yet when the bot starts: keep trying every 2 s until fast mode is on (if it is
    // switched off from the panel later, it stays off)
    if (auto && auto.fast) { const t = setInterval(() => { if (TB.on || api.setFast(true)) clearInterval(t); }, 2000); }
  }

  // =====================================================================================
  //  BOT
  // =====================================================================================
  function startBot(gl) {
    // speed: scale the game's clocks (physics advances ≤ ~30 ms per frame, so ~2x is the useful max)
    // In fast mode the game clock advances 16.667 ms per driven frame PLUS the real time inside the frame: the game
    // waits on its own clock somewhere, and a clock frozen inside a frame hangs the page for good (seen in the test).
    {
      const C = TB; C.bp = RPr(); C.vp = C.bp; C.bd = RDr(); C.vd = C.bd; C.inFrame = C.bp; w.__speed = 1;
      w.performance.now = () => { const r = RPr(); if (C.on) return C.vp + (r - C.inFrame); C.vp += (r - C.bp) * w.__speed; C.bp = r; return C.vp; };
      w.Date.now = () => { const r = RDr(); if (C.on) return C.vd + (r - C.inFrame); C.vd += (r - C.bd) * w.__speed; C.bd = r; return C.vd; };
      w.__setSpeed = s => { if (C.on) return; w.performance.now(); w.Date.now(); w.__speed = s; };
    }
    const spd = () => TB.on ? TB.k : (w.__speed || 1);

    // ---------- fast mode: the bot pauses the game's loop (Emscripten MainLoop) and runs its frame function itself ----------
    // Batches of frames for ~12 ms, then control goes back to the browser through a MessageChannel (timers are
    // throttled in hidden pages, messages are not, so it keeps playing with the window minimised). Only 1 frame in
    // TB.drawMs (5 fps); the bot decides after every frame (every 2 far from the flippers). A frame over 1 s (game stuck)
    // stops the fast mode. After each batch it rests TB.rest ms so the window does not take a whole processor.
    const fastCh = new MessageChannel();
    fastCh.port1.onmessage = () => pumpFast();
    function fastFrame() {
      const C = TB;
      C.vp += 1000 / 60; C.vd += 1000 / 60; C.inFrame = RPr(); C.frames++;
      const rn = RPr(); C.skipDraw = rn - C.lastDraw < C.drawMs; if (!C.skipDraw) C.lastDraw = rn;
      try { w.MainLoop.runIter(w.MainLoop.func); } finally { C.skipDraw = false; }
      w.__dc++;
      // the bot decides every 2 frames (like playing at 2×), every frame when the ball is near the flippers
      if (w.__hook && (C.frames % (C.botEvery || 1) === 0)) { try { w.__hook(gl); } catch (e) { w.__err = String(e); } }
      const g = w.performance.now();
      if (C.timers.length) { const due = C.timers.filter(t => t.at <= g); C.timers = C.timers.filter(t => t.at > g); for (const t of due) t.fn(); }
      for (const tk of C.ticks) tk();
      const took = RPr() - C.inFrame; if (took > 1000) { C.stopReason = `fotograma de ${Math.round(took)} ms`; stopFast(); }
    }
    function pumpFast() {
      if (!TB.on) return;
      const t0 = RPr();
      try { while (TB.on && RPr() - t0 < 12) fastFrame(); }
      catch (e) { TB.stopReason = 'error: ' + String(e).slice(0, 80); stopFast(); return; }
      // speed measured over the last second of real time
      const n = RPr(); if (!TB.rateT) { TB.rateT = n; TB.rateF = TB.frames; }
      if (n - TB.rateT > 1000) { TB.fps = Math.round((TB.frames - TB.rateF) * 1000 / (n - TB.rateT)); TB.rateT = n; TB.rateF = TB.frames; }
      if (TB.on) { if (TB.rest > 0) setTimeout(() => fastCh.port2.postMessage(0), TB.rest); else fastCh.port2.postMessage(0); }
    }
    function startFast() {
      if (TB.on || !w.MainLoop || !w.MainLoop.running) return false;
      w.performance.now(); w.Date.now(); // bring the normal clocks up to date
      TB.p0 = RP(); TB.d0 = RD(); // bot clock continues from here
      TB.inFrame = RPr(); TB.on = true; TB.stopReason = null; TB.rateT = 0;
      TB.g0 = w.performance.now(); TB.h0 = w.Date.now();
      w.MainLoop.pause();
      fastCh.port2.postMessage(0);
      return true;
    }
    function stopFast() {
      if (!TB.on) return;
      const p = RP(), d = RD(), gNow = w.performance.now();
      TB.on = false; TB.skipDraw = false;
      TB.bp = RPr(); TB.bd = RDr(); // the game clocks continue from where the fast mode left them
      TB.offP = p - RPr(); TB.offD = d - RDr(); // and so does the bot clock
      // pending game-time timeouts go back to real timers
      for (const t of TB.timers) setTimeout(t.fn, Math.max(0, (t.at - gNow) / (w.__speed || 1)));
      TB.timers = []; TB.fps = 0;
      w.MainLoop.resume();
    }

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
      ['aborted', /Mission Aborted/], ['extraBall', /Extra Ball\b(?! Available)|Replay Awarded/], ['skillShot', /Skill Shot/],
      ['jackpot', /Jackpot Awarded/], ['multiball', /Multiball/], ['promotion', /Promotion to/], ['demotion', /Demotion to/],
      ['tilt', /TILT/], ['ballSave', /Re-Deploy/], ['ballLocked', /Ball Locked/], ['hyperBonus', /Hyperspace Bonus\n/],
      ['reflex', /Reflex Shot/], ['multiplier', /Field Multiplier/], ['wormhole', /Wormhole/],
      // a mission step done: the count of what is left, or the instruction for the next step
      ['progress', /Left: |Roll Flags|Mission Selected|^Hit (Fuel Targets|Flags|Launch Ramp|Space Warp|Yellow Wormhole|Green Wormhole|Red Wormhole|Worm Hole|Hyperspace Chute)|Shoot Ball Up Fuel Chute|Upgrade Launch Bumpers/],
    ];
    // options of each learned decision. lead = ms of game time before the predicted impact (the same steps as the
    // 0–5 "frames" of v5.4, 1 frame = 16.7 ms, so old tables keep their meaning); aim = ms to wait after a catch;
    // catch = catch the ball if slower than this; plunge = ms the plunger is held.
    const ARMS = { lead: [0, 17, 33, 50, 67, 83], mlead: [0, 17, 33, 50, 67, 83], plead: [0, 17, 33, 50, 67, 83], aimx: [0.2, 0.35, 0.5, 0.65, 0.8], aim: [0, 50, 100, 150, 200, 260], catch: [0, 2.2, 4, 6], plunge: [350, 600, 850, 1100, 1400], sim: [0, 1], simx: [0, 1], xcatch: [0, 1] };
    // Experience cap per option: past CAP tries the oldest results weigh less and less (sliding average), so the
    // bot keeps adapting (new version, other PC) instead of locking onto what it learned first.
    const CAP = 200, CAP_OLD = 50;
    const capArm = (s, c) => { if (s.n > c) { s.r *= c / s.n; s.n = c; } };
    const capTables = (tb, c) => { for (const arr of Object.values(tb)) arr.forEach(s => capArm(s, c)); return tb; };

    // ---------- persistent state (this browser) ----------
    // S.bs[style][key] = bandit table: one learning set per play style, because each style rewards differently.
    // LOCAL TEST: own storage key so experiments never touch the learning of the published PinbAI (scpb_bot_v4);
    // the first time it starts from a copy of it.
    const LS = 'pinbai_sim_v1'; // SIM COPY: its own key; the first time it starts from a copy of the local test (pinbai_local_v1)
    // 5.9.34 (security): everything that comes from outside the bot (the browser's storage, which the launcher fills
    // from aprendizaje.json; imported files; the history file; the browser's database) goes through scrub() before
    // it is used. The panel builds its tables as HTML, and a crafted .json with a step name like "<img onerror=…>"
    // would have run code in the game page (online-pinball.com). scrub() removes < > " ' ` & from every text and key
    // (no game text uses them) and drops the keys __proto__ / constructor / prototype (prototype pollution).
    const BADCH = /[<>"'`&]/, BADCH_G = /[<>"'`&]/g, BADKEY = /^(__proto__|constructor|prototype)$/;
    function scrub(o, d = 0) {
      if (typeof o === 'string') return BADCH.test(o) ? o.replace(BADCH_G, '') : o;
      if (!o || typeof o !== 'object' || d > 60) return o;
      if (Array.isArray(o)) { for (let i = 0; i < o.length; i++) { const v = o[i]; if (v && typeof v === 'object' || typeof v === 'string') o[i] = scrub(v, d + 1); } return o; }
      for (const k of Object.keys(o)) {
        if (BADKEY.test(k)) { delete o[k]; continue; }
        const v = scrub(o[k], d + 1), k2 = BADCH.test(k) ? k.replace(BADCH_G, '') : k;
        if (k2 !== k) { delete o[k]; if (!BADKEY.test(k2)) o[k2] = v; } else o[k] = v;
      }
      return o;
    }
    const parseSafe = s => { try { return scrub(JSON.parse(s)); } catch (e) { return null; } };
    let S = parseSafe(localStorage.getItem(LS) || localStorage.getItem('pinbai_local_v1') || 'null') || { games: [], bs: {}, hits: {}, acc: {} };
    // the painted X must be two numbers (the table coordinates), or it is dropped
    const fixAim = o => { if (o && o.manualAim != null && !(Array.isArray(o.manualAim) && o.manualAim.length === 2 && o.manualAim.every(v => typeof v === 'number' && Number.isFinite(v)))) delete o.manualAim; };
    fixAim(S);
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
    // ---------- shared learning between windows (training with several games at once) ----------
    // Every window of this site keeps its own copy S. Saving merges what THIS window learned since its last save into
    // the shared copy (localStorage LS), under a Web Lock so two windows never write at the same time:
    //   shared = shared + (mine − mine at the last save)
    // Counters and the bandit tables add up (then capped again); lists (games, shots, winners, mission map points)
    // get the new entries; settings and painted cells follow the window that changed them. With a single window this
    // is the same as the old save. Then the window adopts the merged copy, so it also learns from the others.
    let synced = JSON.parse(JSON.stringify(S)), syncing = false;
    const NOADD = new Set(['lastLogged', 'shotsV', 'mapV', 'gridDC']); // numbers that are not counters
    const LISTCAP = { games: 3000, shots: 2000, best: 1000, pts: 60, ts: 40, bh: 40 }; // ts: times of a mission step / mission; bh: bounces of a step
    function mergeDelta(M, cur, base, key) {
      const changed = JSON.stringify(cur) !== JSON.stringify(base);
      // reward weights and saved styles: the last window that changed them (numbers inside must not add up)
      if (key === 'weights' || key === 'presets') return changed || M === undefined ? cur : M;
      // running estimates (gravity, aim calibration of the hit model) are averages, not counters: adding every window's
      // change made them overshoot and run away with several windows (5.9.x: gravity reached 14 million and −23 590;
      // the real value is ~0.07, and with it the prediction stopped working). The window that updated it is taken.
      if (key === 'grav' || key === 'simCal' || key === 'aimCal') return changed || M === undefined ? cur : M;
      // 5.9.37: the fewest bounces of a step (S.bnc[step].min) is a minimum, not a counter: the smaller of the windows
      if (key === 'min' && typeof cur === 'number') return typeof M === 'number' ? Math.min(M, cur) : cur;
      if (Array.isArray(cur)) {
        if (key === 'manualDanger' || key === 'manualGood' || key === 'manualAim') return changed || !Array.isArray(M) ? cur : M;
        if (!(key in LISTCAP)) { // positional lists (danger map vectors, the options of a bandit table, sim counters)
          const out = Array.isArray(M) && M.length === cur.length ? M.slice() : cur.map(x => typeof x === 'number' ? 0 : null);
          cur.forEach((v, i) => { out[i] = mergeDelta(out[i] === null ? undefined : out[i], v, base && base[i], i); }); return out;
        }
        // lists of records (games, shots, winners, map points): append the entries that are new
        const seen = new Set((base || []).map(x => JSON.stringify(x))), have = new Set((M || []).map(x => JSON.stringify(x)));
        const out = (Array.isArray(M) ? M : []).concat(cur.filter(x => { const j = JSON.stringify(x); return !seen.has(j) && !have.has(j); }));
        const cap = LISTCAP[key] || 0; return cap && out.length > cap ? out.slice(out.length - cap) : out;
      }
      if (cur && typeof cur === 'object') {
        const out = M && typeof M === 'object' && !Array.isArray(M) ? { ...M } : {};
        for (const k of Object.keys(cur)) out[k] = mergeDelta(out[k], cur[k], base && base[k], k);
        return out;
      }
      if (typeof cur === 'number' && !NOADD.has(key)) return (typeof M === 'number' ? M : 0) + cur - (typeof base === 'number' ? base : 0);
      return changed || M === undefined ? cur : M;
    }
    function adopt(merged) {
      for (const k of Object.keys(S)) delete S[k];
      Object.assign(S, merged);
      if (typeof fixEstimates === 'function') fixEstimates(); // a window with an older version may have written a broken value
      manualSet = new Set(S.manualDanger || []); goodSet = new Set(S.manualGood || []); MEM.marksVer = (MEM.marksVer || 0) + 1;
      synced = JSON.parse(JSON.stringify(S));
    }
    function writeShared() {
      const raw = localStorage.getItem(LS), M = raw ? parseSafe(raw) : null;
      // another window reset the learning since this one last synced: start from that reset (this window's changes
      // since then are dropped; merging them would bring back what was deleted)
      if (M && (M.resetAt || '') !== ((synced && synced.resetAt) || '')) { adopt(M); dirty = false; return; }
      const merged = M ? mergeDelta(M, S, synced, '') : JSON.parse(JSON.stringify(S));
      for (const tables of Object.values(merged.bs || {})) capTables(tables, CAP);
      if (Array.isArray(merged.best)) { const byT = new Map(); for (const b of merged.best) { const o = byT.get(b.t); if (!o || (b.k || 1) >= (o.k || 1)) byT.set(b.t, b); } merged.best = [...byT.values()]; }
      // the browser's storage is limited (~5 MB per site): if it is full, trim the oldest logs (games, shots, winners)
      // and try again, so the learning itself (tables, maps) is never lost
      const put = () => localStorage.setItem(LS, JSON.stringify(merged));
      try { put(); } catch (e) {
        merged.games = (merged.games || []).slice(-1500); merged.shots = (merged.shots || []).slice(-1000); merged.best = (merged.best || []).slice(-500);
        merged.tot = merged.tot || {}; merged.tot.trims = (merged.tot.trims || 0) + 1;
        try { put(); } catch (e2) { merged.games = merged.games.slice(-500); merged.shots = merged.shots.slice(-500); put(); }
      }
      adopt(merged); dirty = false;
    }
    // a reset REPLACES the shared learning (a merge would keep everything: lists only get entries added and tables
    // the other windows still have). resetAt tells the other windows to start from it too.
    function replaceShared() {
      S.resetAt = new Date().toISOString();
      const write = () => { localStorage.setItem(LS, JSON.stringify(S)); synced = JSON.parse(JSON.stringify(S)); dirty = false; };
      if (navigator.locks) navigator.locks.request('pinbai-' + LS, write); else write();
    }
    const save = () => {
      if (!navigator.locks) { writeShared(); return; }
      if (syncing) { dirty = true; return; }
      syncing = true;
      navigator.locks.request('pinbai-' + LS, () => { try { writeShared(); } finally { syncing = false; } });
    };
    setInterval(() => { if (dirty) save(); }, 5000);

    // ---------- every game ever played (5.9.18) ----------
    // The shared learning (localStorage, ~5 MB per site, merged every 5 s) keeps only the last 3000 games. EVERY game
    // also goes to IndexedDB (no practical size limit, shared by all the windows of the site), and the panel measures
    // and lists from there: filters "todas", the paged list and the top 50 see the whole training. The launcher also
    // hands over aprendizaje\historial-partidas.jsonl (window.__pinbaiHist), so games played before 5.9.18 are there too.
    // Games older than the last reset of the learning are not shown.
    const gkey = g => (g.t || '') + '|' + g.s;
    const HIST = { list: null, keys: new Set(), ver: 0, db: null };
    function histDb() {
      if (HIST.db) return HIST.db;
      return HIST.db = new Promise((ok, ko) => {
        const rq = indexedDB.open('pinbai_hist', 1);
        rq.onupgradeneeded = () => rq.result.createObjectStore('games', { keyPath: 'k' });
        rq.onsuccess = () => ok(rq.result); rq.onerror = () => ko(rq.error);
      });
    }
    // adds games to the browser's database and to the list in memory (repeated ones are skipped)
    function histAdd(arr) {
      const fresh = (arr || []).filter(g => g && typeof g === 'object' && g.s > 0 && g.t && !HIST.keys.has(gkey(g))).map(g => scrub(g));
      if (!fresh.length) return;
      for (const g of fresh) HIST.keys.add(gkey(g));
      if (HIST.list) {
        const lastT = HIST.list.length ? HIST.list[HIST.list.length - 1].t || '' : '';
        for (const g of fresh) HIST.list.push(g);
        if (fresh.some(g => g.t < lastT)) HIST.list.sort((a, b) => (a.t || '').localeCompare(b.t || '')); // keep the date order
      }
      HIST.ver++;
      histDb().then(db => { const tx = db.transaction('games', 'readwrite'), st = tx.objectStore('games'); for (const g of fresh) st.put(Object.assign({ k: gkey(g) }, g)); }).catch(e => { w.__err = 'historial: ' + e; });
    }
    // the first load: what the database has, plus the games of the shared learning and of the launcher's history file
    histDb().then(db => new Promise(ok => { const rq = db.transaction('games').objectStore('games').getAll(); rq.onsuccess = () => ok(rq.result || []); rq.onerror = () => ok([]); }))
      .catch(() => []).then(rows => {
        HIST.list = rows.map(r => { const g = scrub(Object.assign({}, r)); delete g.k; return g; }).sort((a, b) => (a.t || '').localeCompare(b.t || ''));
        for (const g of HIST.list) HIST.keys.add(gkey(g));
        histAdd(S.games);
        // the launcher leaves it in the page that holds the game (this code runs inside the game's frame)
        let host = null; try { host = w.parent && Array.isArray(w.parent.__pinbaiHist) ? w.parent : Array.isArray(w.__pinbaiHist) ? w : null; } catch (e) { /* other origin */ }
        if (host) { histAdd(host.__pinbaiHist); delete host.__pinbaiHist; }
        HIST.list.sort((a, b) => (a.t || '').localeCompare(b.t || '')); HIST.ver++;
      });
    // all the games since the last reset, oldest first: the database, plus the newest games other windows merged into S.games
    let allMemo = { key: '', list: [] };
    function allGames() {
      const last = S.games.length ? gkey(S.games[S.games.length - 1]) : '', key = HIST.ver + '|' + S.games.length + '|' + last + '|' + (S.histFrom != null ? S.histFrom : S.resetAt || '');
      if (allMemo.key === key) return allMemo.list;
      if (!HIST.list) return S.games; // still loading
      histAdd(S.games); // games of the other windows (they reach this one through the shared learning)
      const from = (S.histFrom != null ? S.histFrom : S.resetAt) || '';
      allMemo = { key: HIST.ver + '|' + S.games.length + '|' + last + '|' + from, list: from ? HIST.list.filter(g => (g.t || '') >= from) : HIST.list };
      return allMemo.list;
    }

    const baseOf = k => k.replace(/[LR]?(_.*)?$/, '');
    // a weak prior: copy of another table's averages with at most 2 tries per option
    const prior = arr => arr.map(s => s.n ? { n: Math.min(s.n, 2), r: s.r / s.n * Math.min(s.n, 2) } : { n: 0, r: 0 });
    // the decision tables: one set shared by every play style (S.cfg.tables, chosen when the styles became presets)
    function T() {
      const st = (S.cfg && (S.cfg.tables || S.cfg.style)) || 'objetivos';
      if (!S.bs[st]) {
        const from = S.bs.equilibrado || Object.values(S.bs)[0] || {};
        S.bs[st] = Object.fromEntries(Object.entries(from).map(([k, arr]) => [k, prior(arr)]));
      }
      return S.bs[st];
    }
    function ak(kind, side, goal) {
      const tb = T(), gen = kind + side, k = goal.length ? gen + '_' + goal.join('+') : gen;
      // new lead tables start from a weak prior of the previous kind: lead (vision) -> mlead (memory) -> plead (prediction)
      const from = { mlead: 'lead', plead: 'mlead' }[kind];
      if (!tb[gen]) tb[gen] = from && tb[from + side] ? prior(tb[from + side]) : ARMS[kind].map(() => ({ n: 0, r: 0 }));
      if (!tb[k]) tb[k] = prior(tb[gen]);
      return k;
    }
    const bestIdx = k => { let bi = -1, bv = -1e9; (T()[k] || []).forEach((s, i) => { if (s.n && s.r / s.n > bv) { bv = s.r / s.n; bi = i; } }); return bi; };
    // An option never tried in this table used to be tried blindly first. With a table per flipper, step and point of
    // contact that was 25 % of all decisions after 393 games (and some of those tries lost the ball). Now it starts from
    // how that option did in the other tables of the same kind and flipper: one virtual try with their average.
    function pooled(k, i) {
      const gen = k.split('_')[0], tb = T(); let n = 0, r = 0;
      for (const key in tb) if (key !== k && (key === gen || key.startsWith(gen + '_'))) { const s = tb[key][i]; if (s && s.n) { n += s.n; r += s.r; } }
      return n >= 5 ? r / n : null;
    }
    function pick(k) { // UCB1
      const st = T()[k]; const N = st.reduce((a, s) => a + s.n, 0) + 1, c = Wt().ucb; let best = 0, bv = -1e9;
      st.forEach((s, i) => {
        // ucb scales the exploration bonus to the size of the rewards (with rewards ~5× larger, the same bonus would
        // stop exploring)
        let v; if (s.n) v = s.r / s.n + c * Math.sqrt(Math.log(N) / s.n);
        else { const m = pooled(k, i); v = m != null ? m + c * Math.sqrt(Math.log(N)) : 1e9 + Math.random(); }
        if (v > bv) { bv = v; best = i; }
      });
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
    const newGame = () => { G = { start: RD(), gameMs: 0, shots: 0, goalShots: 0, goalHits: 0, rewards: 0, rN: 0, drains: 0, rankIdx: 0, tainted: !B.on }; B.rank = RANKS[0]; B.scCarry = 0; };
    newGame();
    B.logGame = sc => {
      if (!(sc > 0) || sc === S.lastLogged) return;
      S.lastLogged = sc;
      if (G.tainted) { newGame(); return; }
      // game time can never exceed the time really elapsed (× speed): a game logged "253979.9 min" long (5.9.13) had
      // its time run away; bounded here so duration and points per minute stay true
      const el = Math.max(0, (RD() - G.start) * spd()); if (!(G.gameMs <= el * 1.2 + 5000)) G.gameMs = el;
      const gmin = G.gameMs / 60000;
      S.games.push({ s: sc, t: new Date().toISOString(), dur: Math.round(G.gameMs / 1000), ppm: gmin > 0.2 ? Math.round(sc / gmin) : null,
        shots: G.shots, prec: G.goalShots ? Math.round(100 * G.goalHits / G.goalShots) : null,
        // mean and total weight points. (5.9.14–5.9.17 had rank, speed, style, switch and version INSIDE this comment, so
        // no game recorded them and the "best configurations" table could not tell styles apart.)
        r: G.rN ? +(G.rewards / G.rN).toFixed(2) : null, rw: Math.round(G.rewards),
        rank: B.rank, spd: spd(), style: S.cfg.preset, wOn: S.cfg.weightsOn !== false, v: VERSION,
        // missions of this game: accepted, completed, extra balls
        mAcc: (G.ev && G.ev.accepted) || 0, mComp: (G.ev && G.ev.completed) || 0, xb: (G.ev && G.ev.extraBall) || 0,
        evV: 2, drains: G.drains, // evV 2: each completion / extra ball counted once (before: twice)
        mDone: (G.done || []).slice(), mTook: (G.accepted || []).slice(), // missions completed / accepted, by name
        // 5.9.36: seconds each completed mission took (same order as mDone) and mean seconds between mission advances
        mDoneS: (G.doneS || []).slice(), tAdv: G.nAdv ? Math.round(10 * G.sumAdv / G.nAdv) / 10 : null, nAdv: G.nAdv || 0 });
      B.curMission = null; B.sel = { bits: 0, level: 0, t: [0, 0, 0] }; B.xbLit = false; // new game: nothing lit
      // the shared learning keeps the last 3000 games; EVERY game goes to the browser's database (histAdd) and the
      // launcher also writes it to aprendizaje\historial-partidas.jsonl
      histAdd(S.games.slice(-1));
      if (S.games.length > 3000) S.games.splice(0, S.games.length - 3000);
      save(); newGame();
    };

    // play style = how each shot is rewarded (lets the user steer what the bot optimises). Since 5.9.14 a style is a saved,
    // named set of weights (S.cfg.presets); all of them share the same training (S.cfg.tables).
    S.cfg = Object.assign({ style: 'objetivos' }, S.cfg || {});
    const STYLES = {
      supervivencia: { pts: 0.3, up: 0.6, goal: 2, drain: 3 }, // keep the ball alive above all
      equilibrado: { pts: 0.5, up: 0.4, goal: 4, drain: 1.5 }, // missions + points + survival
      eficiencia: { pts: 1.0, up: 0.2, goal: 3, drain: 1 }, // most points per shot / per minute
      // objectives above everything: the flashing arrow / mission target and the missions themselves (accepted,
      // completed) dominate; points and height barely count
      objetivos: { pts: 0.15, up: 0.15, goal: 5, drain: 1.5, mission: 10 },
    };
    // ---------- weights: every value the reward of a shot uses (5.9.5), editable in the ⚖️ Pesos tab ----------
    // Saved per style in S.cfg.weights[style] (only what was changed; the rest takes the defaults below).
    // The older styles keep exactly their previous values; "objetivos" has the values chosen on 3 Dec 2026.
    function wFromK(K) {
      const g = K.goal, m = K.mission ?? K.goal;
      return { compl: 1.5 * m, step: m, acc: 0.6 * m, xb: 2 * m, pass: g, passPx: 30, zoneGoal: g, zoneHalf: 1,
        z_rampa: 2, z_hiper: 2, z_orbita: 1, z_booster: 0.8, z_reentrada: 0.6, z_bumpers: 0.4, green: 0.75 * g, pts: K.pts, up: K.up,
        drain: -K.drain, lastBall: -2 * K.drain, dbl: -4 * K.drain, dblMs: 600, danger: -K.drain, judgeS: 4, judgeB: 0, bAuto: 0, fewB: 0.5 * m, rapidez: 0, lossFullS: 4, lossNoneS: 4, ucb: 1, newMission: 0,
        rankUp: 0, rankMult: 1, replay: -K.drain, sc3M: 1.5 * m, sc7M: 3 * m, sc10M: 5 * m, scLow: -K.drain };
    }
    // 5.9.20: the defaults of the older styles × 10, on the same scale as Objetivos (before: "mission completed" 6 and
    // "ball lost" −1.5 next to Objetivos' 69 and −20; going back to the defaults looked like it did nothing, and
    // switching styles mixed scales in what was learned). Times, distances and switches are not rewards: kept.
    const NOT_REWARD = new Set(['passPx', 'dblMs', 'judgeS', 'judgeB', 'bAuto', 'lossFullS', 'lossNoneS', 'zoneHalf', 'rankMult']);
    const x10 = o => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, NOT_REWARD.has(k) ? v : Math.round(v * 100) / 10]));
    const W_DEFAULT = {
      supervivencia: x10(wFromK(STYLES.supervivencia)), equilibrado: x10(wFromK(STYLES.equilibrado)), eficiencia: x10(wFromK(STYLES.eficiencia)),
      objetivos: { compl: 69, newMission: 40, step: 30, acc: 25, rankUp: 100, rankMult: 1, xb: 15, pass: 10, passPx: 15, zoneGoal: 15, zoneHalf: 1,
        z_rampa: 5, z_hiper: 5, z_orbita: 5, z_booster: 1, z_reentrada: 1, z_bumpers: 1, green: 50, pts: 0.3, up: 10,
        drain: -20, replay: -20, lastBall: -50, dbl: -100, dblMs: 1000, danger: -20, judgeS: 5, judgeB: 0, bAuto: 0, fewB: 20, rapidez: 20, lossFullS: 3, lossNoneS: 10, ucb: 5,
        sc3M: 50, sc7M: 100, sc10M: 200, scLow: -30 },
    };
    // Since 5.9.14 every reward weight is SIGNED, from −1000 to 1000, and is simply added: positive = reward, negative =
    // penalty (a negative "mission completed" makes the bot avoid missions). Penalties are negative by default. Before,
    // penalties were written positive and subtracted, so "-30" turned them into rewards (5.9.13: losing the ball earned
    // points). Times, distances and the multiplier have their own ranges. Values out of range are brought into it.
    // times: up to 1000 s (asked on 6 Dec 2026; the windows of a shot then last long and many shots wait at once)
    const W_RANGE = k => ({ passPx: [0, 60, 1], dblMs: [0, 2000, 50], judgeS: [0, 1000, 0.5], judgeB: [0, 100, 1], bAuto: [0, 1, 1], lossFullS: [0, 1000, 0.5], lossNoneS: [0, 1000, 0.5],
      rankMult: [0, 10, 0.1], zoneHalf: [0, 1, 1], ucb: [0, 1000, 1], pts: [-1000, 1000, 0.1] })[k] || [-1000, 1000, 1];
    const W_PENALTY = new Set(['drain', 'replay', 'lastBall', 'dbl', 'danger']);
    function cleanW(o, base) {
      const out = {};
      for (const k of Object.keys(base)) {
        let v = Number(o && o[k]); if (!Number.isFinite(v)) v = base[k];
        const [lo, hi] = W_RANGE(k); out[k] = Math.min(hi, Math.max(lo, v));
      }
      return out;
    }
    // weights saved before the signed scale: penalties were positive numbers that subtracted (or negative by mistake,
    // meaning a penalty too): both become negative
    function signPenalties(w) { for (const k of W_PENALTY) if (k in w && Number.isFinite(Number(w[k]))) w[k] = -Math.abs(Number(w[k])); return w; }
    const STYLE_LABEL = { objetivos: 'Objetivos', equilibrado: 'Equilibrado', supervivencia: 'Supervivencia', eficiencia: 'Eficiencia' };
    // first run of 5.9.14: the four old styles become presets with the weights the user had changed in each one; the
    // training that has the most experience becomes the shared one
    (function migratePresets() {
      const c = S.cfg;
      if (!c.presets || !Object.keys(c.presets).length) {
        c.presets = {};
        for (const st of Object.keys(W_DEFAULT)) c.presets[STYLE_LABEL[st]] = { base: st, w: signPenalties(Object.assign({}, W_DEFAULT[st], (c.weights || {})[st] || {})) };
        c.preset = STYLE_LABEL[c.style] || 'Objetivos';
        c.signV = 2;
      }
      if (c.signV !== 2) { for (const p of Object.values(c.presets)) signPenalties(p.w || {}); c.signV = 2; }
      for (const p of Object.values(c.presets)) { if (!W_DEFAULT[p.base]) p.base = 'objetivos'; p.w = cleanW(p.w, W_DEFAULT[p.base]); }
      if (!c.presets[c.preset]) c.preset = Object.keys(c.presets)[0];
      if (c.weightsOn == null) c.weightsOn = true;
      if (!c.tables || !S.bs[c.tables]) {
        let best = 'objetivos', bn = -1;
        for (const [st, tb] of Object.entries(S.bs)) { const n = Object.values(tb).reduce((a, arr) => a + arr.reduce((b, s) => b + s.n, 0), 0); if (n > bn) { bn = n; best = st; } }
        c.tables = best;
      }
    })();
    const curPreset = () => S.cfg.presets[S.cfg.preset] || Object.values(S.cfg.presets)[0];
    // weights in use: the active style's, or (switched off) the defaults of its base style
    // 5.9.21: each reward weight can be switched off on its own (p.off = keys): it then counts 0. Times, distances, the
    // multiplier and the exploration are settings, not rewards: they cannot be switched off.
    // 5.9.30: every weight, settings included (off = 0: a time off is disabled, exploration off = no exploring)
    const canOff = () => true;
    const Wt = () => {
      const p = curPreset(), d = W_DEFAULT[p.base] || W_DEFAULT.objetivos;
      if (S.cfg.weightsOn === false) return Object.assign({}, d);
      const o = Object.assign({}, d, p.w); for (const k of p.off || []) if (canOff(k) && k in o) o[k] = 0; return o;
    };
    // mission events: code kept in the shot record (0.6 accepted/selected, 1 step, 1.5 completed, 2 extra ball) and its value
    const missionValue = (Wv, code) => ({ 0.6: Wv.acc, 1: Wv.step, 1.5: Wv.compl, 2: Wv.xb })[code] || 0;
    // only shots still inside their judging window get the credit of a mission event; only the largest value counts
    // key = the step that advanced (for the aim points of that step); for a selection, the step + the mission target
    function creditMission(code, key) {
      const Wv = Wt(), now = RD(); let v = missionValue(Wv, code), lastFlip = null;
      // variety: completing a mission not completed yet in this game is worth more (new missions = progress)
      if (code === 1.5 && Wv.newMission && B.curMission && !doneHere(B.curMission)) v += Wv.newMission;
      for (const p of pending) if (now <= p.judgeAt) {
        // of several mission events in one shot, the one with the largest value counts (largest in size: a negative
        // weight, set to make the bot avoid something, is not hidden by a 0)
        p.mission = Math.max(p.mission || 0, code); if (p.mVal == null || Math.abs(v) > Math.abs(p.mVal)) p.mVal = v;
        // 5.9.31 shot of success: the mission is accepted (1), advances a step (2) or is completed (3); selecting is not
        const sk = code === 1.5 ? 3 : code === 1 ? 2 : code === 0.6 && key === 'Launch Ramp To Accept Mission' ? 1 : 0;
        if (sk > (p.succ || 0)) p.succ = sk;
        if (sk && p.flip && p.succNb == null) p.succNb = p.nb || 0; // bounces it took (the first success counts)
        if (p.flip && p.rec && (!lastFlip || p.t0 > lastFlip.t0)) lastFlip = p;
      }
      // once per shot and step (the same message can show in two slots)
      if (key && lastFlip && lastFlip.aimKey !== key) { const at = aimPointOf(lastFlip, now); if (at) { addAim(key, at); lastFlip.aimKey = key; } }
    }
    // ---------- aim points learned from the shots that worked ----------
    // Where to SEND the ball to get a step done, which is not always where the step happens (the launch ramp is
    // accepted at its exit, but you aim at its entrance). For the flipper shot that made a step advance, the aim point is
    // where its ball was 180 px above the hit (the initial direction, before most bounces); if it never got that high,
    // its highest point (at least 60 px up). Kept per step (60 points, the oldest go); groups of them are aimed at first.
    function aimPointOf(p, tEnd) {
      const y0 = p.rec.y; let top = null;
      for (const q of trace) {
        if (q[0] < p.t0 || q[0] > tEnd || q[5] !== 1) continue;
        if (q[2] <= y0 - 180) return [q[1], q[2]];
        if (!top || q[2] < top[1]) top = [q[1], q[2]];
      }
      return top && top[1] < y0 - 60 ? top : null;
    }
    function addAim(key, at) {
      const A = S.aim || (S.aim = {}), m = A[key] || (A[key] = { pts: [], n: 0 });
      m.pts.push([Math.round(at[0]), Math.round(at[1])]); m.n++; if (m.pts.length > 60) m.pts.shift(); dirty = true;
    }
    function learnedAim(key) { return clusterPts(S.aim && S.aim[key], null); }
    const pending = [];
    function reward(p, drained, tRef) {
      const Wv = Wt();
      const gained = (p.s1 ?? score()) - p.s0; // points up to the judging moment
      let r = Wv.pts * Math.log10(1 + Math.max(0, gained));
      if (p.minY < 300) r += Wv.up;
      let hitGoal = false, aimPart = 0;
      for (const id of p.zones) {
        if (p.goal.includes(id)) { aimPart = Math.max(aimPart, Wv.zoneGoal); hitGoal = true; }
        else r += (Wv['z_' + id] || 0) * (p.goal.length && Wv.zoneHalf ? 0.5 : 1);
      }
      // aimed at a spot (arrow, game part or learned spot) and the ball passed near it (exact position from memory).
      // Does not add up with the target zone: the larger of the two counts.
      if (p.arrows && p.arrows.length && p.arrowHit) { aimPart = Math.max(aimPart, Wv.pass); hitGoal = true; }
      r += aimPart;
      // passed over a green cell painted by the user (once per shot)
      if (p.goodHit) { r += Wv.green; S.tot.goodHits = (S.tot.goodHits || 0) + 1; }
      if (p.flip && goodSet.size) S.tot.goodShots = (S.tot.goodShots || 0) + 1;
      // mission event while this shot was being judged: the largest one
      if (p.mVal) r += p.mVal;
      // 5.9.32: success with few bounces: fewB × (1 − bounces / (N + 1)); learned per step for the auto mode
      if (p.flip && p.succ && p.succNb != null) {
        const cap = p.nB > 0 ? p.nB : 20;
        r += Wv.fewB * Math.max(0, 1 - p.succNb / (cap + 1));
        learnBnc(p.st || '', p.succNb);
      }
      // rank promotion while this shot was being judged (added on top: it comes from completing missions)
      if (p.bonus) r += p.bonus;
      // lost ball (this was the last shot before the drain): within lossFullS s of the shot everything above is
      // replaced by the penalty; after lossNoneS s there is no penalty (the ball was playing); in between, a blend
      let f = 0;
      if (drained && Wv.lossNoneS > 0) { // «sin castigo después de» 0 = the lost-ball penalty is off
        const age = ((tRef ?? RD()) - p.t0) / 1000;
        f = age <= Wv.lossFullS ? 1 : age >= Wv.lossNoneS ? 0 : (Wv.lossNoneS - age) / (Wv.lossNoneS - Wv.lossFullS);
      }
      // the worst case counts: both flippers, then last ball, then a ball lost with the extra ball still to come (Replay Ball)
      // (signed: the penalties are negative weights, so they are ADDED)
      if (f > 0) r = (1 - f) * r + f * (p.dbl ? Wv.dbl : p.last ? Wv.lastBall : p.replay ? Wv.replay : Wv.drain);
      drained = f > 0;
      // zones to avoid: the shot crossed cells where the ball is often lost (learned danger map, 0..1)
      r += Wv.danger * (p.danger || 0); // danger weight is negative by default
      if (p.low) r += p.low; // the game ended under 1 million (on top of the lost-ball penalty)
      if (p.goal.length && p.flip) {
        const g = p.goal.join('+'); const a = S.acc[g] || (S.acc[g] = { s: 0, h: 0 }); a.s++; if (hitGoal) a.h++;
        G.goalShots++; if (hitGoal) G.goalHits++;
      }
      // arrow hits with the hit model (sim 1) vs the learned timing (sim 0)
      for (const [k, i] of p.arms) if (k && baseOf(k) === "sim") { const ss = S.tot.sim || (S.tot.sim = [{ s: 0, h: 0 }, { s: 0, h: 0 }]); ss[i].s++; if (hitGoal) ss[i].h++; }
      closeRec(p, drained, r, gained);
      const tb = T(); // (if the style changed meanwhile, the result goes to the new style's table)
      for (const [k, i] of p.arms) { const s = i != null && tb[k] && tb[k][i]; if (!s) continue; s.n++; s.r += r; capArm(s, CAP); }
      G.rewards += r; G.rN++;
      dirty = true;
    }
    // arrows = positions of the mission arrows flashing when the shot starts (aim target); danger = worst cell crossed
    // each shot is judged 3 s (real) after it, + ~1 s because the game changes the ball number a moment after the
    // real drain: a ball lost in that time is the shot's fault; lost later, the ball was still playing and scoring, so the
    // shot is neutral and gets no drain penalty
    // judgeAt: what the shot did is counted up to judgeS s after it; until: it waits up to lossNoneS s in case the ball
    // is lost (penalty), then it is judged
    const track = (arms, flip = true, rec = null) => {
      const Wv = Wt(), t0 = RD();
      const carry = B.scCarry || 0; B.scCarry = 0; // a score bonus reached while no shot was being judged goes to the next one
      const st = B.stage || '', nB = effB(Wv, st);
      pending.push({ arms, flip, rec, st, nB, last: onLastBall(), goal: ctx().slice(), arrows: passTargets(), arrowHit: false, danger: 0, goodHit: false, s0: score(), bonus: carry,
        t0, judgeAt: t0 + 1000 * judgeCap(Wv, nB), until: t0 + 1000 * Math.max(judgeCap(Wv, nB), Wv.lossNoneS), minY: 999, zones: new Set() });
      // 5.9.29: the trail of the flipper shot while it is being judged (lit on the table, layer Apuntado)
      if (flip) B.jt = { p: pending[pending.length - 1], pts: B.src === 'memoria' ? [[B.x, B.y]] : [], bs: [], done: false };
    };
    // time limit of a shot's judging (s). 0 = off: only the bounces end it (60 s at most); with both off, 4 s
    const judgeCap = (Wv, nB = Wv.judgeB) => Wv.judgeS > 0 ? Wv.judgeS : nB > 0 ? 60 : 4;
    // 5.9.32: bounces of the shots of success, per mission step (S.bnc[step] = { n, bh: last 40 [bounces, date], min }).
    // 5.9.37: bh replaces h (a plain list of counts). Several windows mixed h position by position and ADDED the counts
    // (seen: 4 in one window and 5 in another gave 9); bh is a list of records, so each window appends its own.
    const bncList = o => o && Array.isArray(o.bh) ? o.bh.map(x => x[0]) : [];
    // Auto mode (weight bAuto = 1): each step gets its own N = the bounces 80 % of its successes needed + 2 (room to
    // find longer ones); with fewer than 3 successes, the manual N (or 8 if it is 0). With fewB the bot is paid more
    // when the success comes with fewer bounces, so it learns the shortest shot for each objective.
    function bncAuto(st) {
      const h = bncList(S.bnc && S.bnc[st]).sort((a, b) => a - b); if (h.length < 3) return null;
      return Math.max(1, Math.min(30, h[Math.min(h.length - 1, Math.floor(0.8 * h.length))] + 2));
    }
    function effB(Wv, st) {
      if (!Wv.bAuto) return Wv.judgeB;
      return bncAuto(st) ?? (Wv.judgeB > 0 ? Wv.judgeB : 8);
    }
    function learnBnc(st, nb) {
      const B0 = S.bnc || (S.bnc = {}), o = B0[st] || (B0[st] = { n: 0, bh: [], min: nb });
      o.n++; o.bh.push([nb, Math.round(Date.now())]); if (o.bh.length > 40) o.bh.shift(); o.min = Math.min(o.min, nb); dirty = true;
    }
    // 5.9.36: time between mission advances, in GAME time (the same at ×1, ×2 or in fast mode). The time of a step = from
    // the previous advance of the game (or its start) to this one: S.stepT[step] = { n, ts: last 40 [seconds, date] }.
    // A whole mission = from "Mission Accepted" to its completion: S.missionT[name], same form. (ts is a list of
    // records so that several windows add their times instead of mixing positions; the date keeps equal times apart.)
    function pushT(tbl, k, s) { const o = tbl[k] || (tbl[k] = { n: 0, ts: [] }); o.n++; o.ts.push([s, Math.round(Date.now())]); if (o.ts.length > 40) o.ts.shift(); dirty = true; }
    function medianT(o) { if (!o || !Array.isArray(o.ts) || o.ts.length < 3) return null; const h = o.ts.map(x => x[0]).sort((a, b) => a - b); return h[h.length >> 1]; }
    const stepMed = st => medianT(S.stepT && S.stepT[st]);
    function stepTimed(st) {
      if (!G) return;
      const s = Math.round((G.gameMs - (G.advMs || 0)) / 100) / 10; if (s < 0.5) return; // the same advance shown twice
      G.advMs = G.gameMs; G.nAdv = (G.nAdv || 0) + 1; G.sumAdv = (G.sumAdv || 0) + s;
      const med = stepMed(st); pushT(S.stepT || (S.stepT = {}), st, s);
      // weight "rapidez": quicker than this step's usual time (its median, after 3 times) earns, slower costs:
      // rapidez × (median − time) / median, between −1× and 1×, for the shots being judged (like a rank promotion)
      const Wv = Wt();
      if (Wv.rapidez && med) { const v = Wv.rapidez * Math.max(-1, Math.min(1, (med - s) / med)), now = RD(); for (const p of pending) if (now <= p.judgeAt) p.bonus = (p.bonus || 0) + v; }
    }
    function jtTick(exact) {
      const J = B.jt; if (!J || J.done) return;
      if (RD() > J.p.judgeAt) {
        J.done = true; J.tEnd = RD(); const p = J.p;
        // 5.9.31: shot of success = the MISSION advanced (selected, accepted, step done, completed) within its N bounces
        // (or its time when the bounces are off). Nothing else lights up.
        J.why = [null, 'misión aceptada', 'misión avanza', 'misión completada'][p.succ || 0];
        return;
      }
      if (exact) { J.pts.push([B.x, B.y]); if (J.pts.length > 400) J.pts.shift(); }
    }

    // message watcher: newest changed slot = latest game message
    const slotPrev = MSG_SLOTS.map(readStr);
    let lastMsg = '', lastMsgT = 0;
    const EV_COOL = { completed: 8000, extraBall: 8000, accepted: 3000, promotion: 3000 }, evLast = {};
    botInterval(() => { // bot time (also checked after every frame in fast mode)
      MSG_SLOTS.forEach((a, k) => {
        const t = readStr(a); if (t === slotPrev[k]) return; slotPrev[k] = t;
        if (!t) return;
        const clean = t.replace(/\n/g, ' ').replace(/%l?d|%s/g, '').trim();
        for (const [re, g] of GOALS) if (re.test(t)) { B.goal = g; break; }
        B.msg = clean;
        if (t === lastMsg && RD() - lastMsgT < 1500) return; // same message shown in two slots
        lastMsg = t; lastMsgT = RD();
        // one completed mission or extra ball shows TWO matching messages (e.g. "… Passed" and "Mission Completed"): in
        // 5.9 every game had 0, 2, 4 or 6 completions. Each of these events counts once per EV_COOL ms of bot time.
        const fired = new Set();
        if (B.on) for (const [id, re] of EVENTS) if (re.test(t)) {
          const cd = EV_COOL[id] || 0; if (cd && RD() - (evLast[id] || -1e12) < cd) continue; evLast[id] = RD();
          fired.add(id); S.tot.ev[id] = (S.tot.ev[id] || 0) + 1; if (G) { G.ev = G.ev || {}; G.ev[id] = (G.ev[id] || 0) + 1; } dirty = true;
        }
        // mission value of the shots in play: advancing a mission weighs most (step done 1, completed 1.5,
        // accepted or selected 0.6)
        if (B.on) {
          // the step instructions ("Hit Fuel Targets"…) are shown again and again on their own: they are not progress
          const mv = EVENTS[1][1].test(t) ? 1.5 : /Left: |Roll Flags/.test(t) ? 1 : /Mission Accepted|Mission Selected/.test(t) ? 0.6 : 0;
          if (mv) creditMission(mv, /Mission Accepted/.test(t) ? 'Launch Ramp To Accept Mission' : B.stage);
          // mission map: only real progress puts a point, at the step that asked for it: a step done or a mission
          // completed (counts left, completed) for the current step, "Mission Selected" for the mission targets and
          // "Mission Accepted" for the launch ramp. Plain text changes are NOT progress: the game cycles its
          // messages on its own (that filled the first map with points all over the table).
          const nst = EVENTS[1][1].test(t) || /Mission Aborted/.test(t) ? "" : STAGE_RE.test(t) ? stageKey(t) : B.stage;
          // a mission was SELECTED: the game shows no "selected" message; its sign is the step changing from "… Select
          // Mission" to "Launch Ramp To Accept …" (before 5.9.10 this was never seen, so selecting earned nothing)
          const selected = /Select Mission/.test(B.stage || '') && /Accept/.test(nst || '');
          if (selected) { creditMission(0.6, B.stage + '#' + (SEL_PARTS[(B.sel.level || 1) - 1] || 'all')); addPoint(B.stage); B.selMission = missionFor(B.sel.level || 1); }
          if (/Mission Accepted/.test(t)) {
            addPoint("Launch Ramp To Accept Mission");
            // which mission: the one the last target hit selected (game rule); kept until it is completed or aborted
            B.curMission = missionFor(B.sel.level || 1) || B.selMission || null; B.sel.bits = 0;
            if (G && B.curMission) (G.accepted || (G.accepted = [])).push(B.curMission);
            if (G) G.accMs = G.gameMs; // the mission's clock starts (5.9.36)
          }
          else if (/Mission Selected/.test(t)) addPoint("Hit Mission Targets To Select Mission");
          else if (mv >= 1 && (fired.has('completed') || !EVENTS[1][1].test(t))) addPoint(B.stage);
          if (fired.has('completed') && B.curMission) {
            const S2 = S.missionDone || (S.missionDone = {}); S2[B.curMission] = (S2[B.curMission] || 0) + 1;
            if (G) (G.done || (G.done = [])).push(B.curMission);
            if (G && G.accMs != null) { // seconds from accepted to completed (game time)
              const s = Math.round((G.gameMs - G.accMs) / 100) / 10; pushT(S.missionT || (S.missionT = {}), B.curMission, s);
              (G.doneS || (G.doneS = [])).push(Math.round(s)); G.accMs = null;
            }
            B.curMission = null;
          }
          if (/Mission Aborted/.test(t)) { B.curMission = null; if (G) G.accMs = null; }
          B.stage = nst;
          // extra balls: "Extra Ball Available" = lit (a shot must collect it); the award message comes with the ball at
          // the spot that gives it, which is saved as a target of its own
          // "Replay Ball" = a ball was lost and the extra ball comes out: the ball number does NOT change, so this message
          // is the drain (seen 2 dic 2026: "Replay Awarded" when won, "Replay Ball" ~15 s later when the ball drained)
          if (/Replay Ball/.test(t)) { if (G) G.xbLeft = Math.max(0, (G.xbLeft || 0) - 1); ballLost(RD(), false, true); }
          else if (/Extra Ball Available/.test(t)) B.xbLit = true;
          else if (EVENTS.find(e => e[0] === "extraBall")[1].test(t)) {
            if (fired.has('extraBall')) { addPoint(XB); if (G) { G.xb = (G.xb || 0) + 1; G.xbLeft = (G.xbLeft || 0) + 1; } } B.xbLit = false;
            creditMission(2, XB); // extra ball
          }
        }
        // the queue holds templates ("Promotion to %s"), so the rank is followed by counting promotions
        // (once per promotion: the same message can show twice)
        if (/Promotion to/.test(t) && (!B.on || fired.has('promotion'))) {
          G.rankIdx = Math.min(RANKS.length - 1, G.rankIdx + 1);
          // rank promotion reward, progressive: points × (1 + (level − 1) × multiplier), level 1 = Ensign. With points 100
          // and multiplier 1: Ensign 100, Lieutenant 200, Captain 300… (multiplier 0 = the same for every rank)
          if (B.on) { const Wv = Wt(), v = Wv.rankUp * (1 + (G.rankIdx - 1) * Wv.rankMult), now = RD(); if (v) for (const p of pending) if (now <= p.judgeAt) p.bonus = (p.bonus || 0) + v; }
        }
        if (/Demotion to/.test(t)) G.rankIdx = Math.max(0, G.rankIdx - 1);
        B.rank = RANKS[G.rankIdx];
      });
    }, 100);

    function press(side, down) {
      const k = side === 'L' ? 'z' : '/'; if (B[side] === (down ? 1 : 0)) return;
      B[side] = down ? 1 : 0; B.lastFlipT = RP(); key(k, down ? 'keydown' : 'keyup');
    }
    function shot(side, arms) {
      simStart(side);
      const rec = shotRec(side); B.lastRec = rec;
      // the "catch more" decision of this flipper (xcatch) is judged by the shot that follows it
      const xa = B['xK' + side] ? [[B['xK' + side], B['xA' + side]]] : []; B['xK' + side] = null;
      press(side, true); B.shots++; B["shots" + side]++; S.tot["shots" + side]++; G.shots++; track([...arms, ...xa], true, rec);
      botTimeout(() => { if (B.mode !== "cradle" || B.cradleSide !== side) press(side, false); }, Math.max(70, 170 / spd()));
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
    // ---------- exact ball and mission arrows read from the game's memory (local test) ----------
    // Layouts found in this web build with the help of the decompiled source (github.com/k4zmu2a/SpaceCadetPinball):
    //   TBall (floats): +0..2 Position x,y,z  +3..5 Direction (unit)  +6 Speed. Table units: x -7..7 (positive = left
    //     on screen), y -12 (top) .. 12 (bottom), z 0.3 rolling on the table; x = y = 0 while held in a hole/kicker.
    //   TLight "lite300".."lite322" = the mission arrows: GroupName char* at +12, render sprite* at +28 whose first
    //     4 ints are the sprite rect (x, y, w, h) in the 600x416 game bitmap; byte +84 = 1 while flashing.
    //   The component_tag table holds { vtable, const char* name, Component* } so a name leads to its object.
    const PJ = { A: -0.913545, B: 0.406737, F: 3.791398, G: 24.675402 }; // perspective matrix of proj.cpp
    const tableToRef = (x, y, z) => { const y1 = y * PJ.A + z * PJ.B + PJ.F, z1 = -y * PJ.B + z * PJ.A + PJ.G; return [-595.85 * x / z1 + 274.97, -561.79 * y1 / z1 + 351.78]; };
    const f32 = () => new Float32Array(w.__inst.exports.memory.buffer);
    const isBall = (f, i, rolling) => {
      const n = f[i + 3] ** 2 + f[i + 4] ** 2 + f[i + 5] ** 2, x = f[i], y = f[i + 1], z = f[i + 2], sp = f[i + 6];
      if (!(n > 0.99 && n < 1.01 && sp >= 0 && sp < 200)) return false;
      return rolling ? Math.abs(x) < 9 && Math.abs(y) < 14 && z > 0.25 && z < 0.35 && !(x === 0 && y === 0) : true;
    };
    const MEM = w.__mem = { ball: -1, bad: 0, locating: false, arrows: [], flashing: [] };
    async function locateBall() {
      if (MEM.locating) return; MEM.locating = true;
      try {
        // the ball object keeps its address (also after reloading the page): try the known one first, since a full
        // scan costs ~100 ms and a ball resting in the plunger cannot be found by the scan (it does not move)
        const known = +localStorage.getItem('pinbai_ball_idx') || -1;
        let tries = 0;
        while (MEM.ball < 0) {
          // while the known address exists, check it cheaply and only scan everything every ~10 s
          if (known > 0 && isBall(f32(), known, false)) { MEM.ball = known; break; }
          if (known > 0 && ++tries % 30) { await sleep(300); continue; }
          const f1 = f32(), c = [];
          for (let i = 0; i < f1.length - 8; i++) if (isBall(f1, i, true)) c.push([i, f1[i], f1[i + 1]]);
          await sleep(300);
          const f2 = f32(), m = c.filter(([i, x, y]) => isBall(f2, i, true) && Math.hypot(f2[i] - x, f2[i + 1] - y) > 0.05);
          if (m.length === 1) { MEM.ball = m[0][0]; localStorage.setItem('pinbai_ball_idx', MEM.ball); } else await sleep(700);
        }
      } finally { MEM.locating = false; }
    }
    // null = memory not usable (fall back to vision); {pos:null} = ball held in a hole; {pos:[x,y]} reference px
    function memBall() {
      if (MEM.ball < 0) { locateBall(); return null; }
      const f = f32(), i = MEM.ball;
      if (!isBall(f, i, false)) { if (++MEM.bad > 300) { MEM.ball = -1; MEM.bad = 0; } return null; }
      MEM.bad = 0;
      if (f[i] === 0 && f[i + 1] === 0) return { pos: null };
      return { pos: tableToRef(f[i], f[i + 1], f[i + 2]), z: f[i + 2] };
    }
    function findArrows() {
      const buf8 = new Uint8Array(w.__inst.exports.memory.buffer), I = new Int32Array(w.__inst.exports.memory.buffer);
      const want = new Map(); // first (static) copy of each name string -> name
      for (let i = 1; i < Math.min(buf8.length, 4e6) && want.size < 23; i++) {
        if (buf8[i - 1] || buf8[i] !== 108 || buf8[i + 1] !== 105 || buf8[i + 2] !== 116 || buf8[i + 3] !== 101 || buf8[i + 4] !== 51) continue; // "\0lite3"
        let s = ''; for (let j = i; buf8[j] && j - i < 9; j++) s += String.fromCharCode(buf8[j]);
        const n = +s.slice(4); if (s.length === 7 && n >= 300 && n <= 322 && ![...want.values()].includes(s)) want.set(i, s);
      }
      const K = REF_GW / 600, out = [];
      for (let k = 0; k < I.length - 1; k++) {
        const name = want.get(I[k]); if (!name) continue;
        const comp = I[k + 1]; if (comp <= 0 || comp % 4) continue;
        const sp = I[comp / 4 + 7]; if (sp <= 0 || sp % 4) continue;
        const [x, y, wd, ht] = I.slice(sp / 4, sp / 4 + 4); if (!(wd > 0 && wd < 60 && ht > 0 && ht < 60)) continue;
        out.push({ id: name.slice(4), comp, ref: [REF_GX + (x + wd / 2) * K, (y + ht / 2) * K] });
        want.delete(I[k]);
      }
      MEM.arrows = out.sort((a, b) => a.id - b.id);
    }
    botInterval(() => { // bot time (also checked after every frame in fast mode)
      if (!MEM.arrows.length) { try { findArrows(); } catch (e) { /* retry */ } return; }
      const buf8 = new Uint8Array(w.__inst.exports.memory.buffer);
      const fl = MEM.arrows.filter(a => buf8[a.comp + 84] === 1);
      // more than 4 at once is a light show (mission accepted, attract mode…), not a target to aim at
      MEM.flashing = fl.length > 4 ? [] : fl; MEM.show = fl.length > 4;
    }, 250);
    // context for learning: the flashing arrows when there are any, otherwise the goal read from the messages
    const ctx = () => MEM.flashing.length ? ['f' + MEM.flashing.map(a => a.id).join('-')] : B.goal;

    // ---------- mission map: the game is a chain of mission steps; each step is a game instruction ("Hit Fuel
    // Targets", "Launch Ramp To Accept … Mission", "Target Practice"…). When a step advances, the ball is at what it
    // asked for, so that spot is saved for that step: the map of where to shoot at each moment of the game.
    const STAGE_RE = /^(Hit |Shoot |Upgrade |Launch Ramp To Accept|Drop )|Mission Selected|Target Practice|Launch Training|Re-?Entry Training/;
    B.stage = "";
    // the first map (v1) saved a point on every change of text and is mostly noise: start it again
    if (S.mapV !== 2) { S.map = {}; S.mapV = 2; }
    const stageKey = t => t.replace(/\n/g, " ").replace(/%l?d|%s/g, "").replace(/\s+/g, " ").trim();
    // Where the step really advanced. The game's message is read up to ~100 ms after the hit and the ball has moved on
    // by then (before 5.9.9 the point was saved there, so the spots were off). Correction: over the last 0.7 s of the
    // ball's trace, the closest pass to a part of the game that advances this step (if within 60 px); without such a
    // part, where the ball was ~150 ms before the message.
    function hitSpot(st) {
      const now = RD(), recent = trace.filter(q => now - q[0] <= 700 && q[5] === 1);
      if (!recent.length) return B.src === 'memoria' && !B.inHole ? [B.x, B.y] : null;
      const trig = triggerTargets(st); let best = null, bd = 60;
      for (const q of recent) for (const a of trig) { const d = Math.hypot(q[1] - a[0], q[2] - a[1]); if (d < bd) { bd = d; best = q; } }
      if (best) return [best[1], best[2]];
      const back = recent.filter(q => now - q[0] >= 150); const q = back.length ? back[back.length - 1] : recent[0];
      return [q[1], q[2]];
    }
    function addPoint(st) {
      if (!st) return;
      if (st !== XB) { B.missionAdvT = RD(); aimConfirm(); stepTimed(st); } // the mission advanced (selected, accepted, step done, completed)
      creditParts(st); // learned triggers: the parts passed just before this advance
      const at = hitSpot(st); if (!at) return;
      const M = S.map || (S.map = {}), m = M[st] || (M[st] = { pts: [], n: 0 });
      m.pts.push([Math.round(at[0]), Math.round(at[1])]); m.n++; dirty = true;
      // full (60): drop the most isolated point (noise), never one that is part of a target; ties: the oldest
      if (m.pts.length > 60) {
        let wi = 0, wn = Infinity;
        m.pts.forEach((p, i) => { const nb = m.pts.filter(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 25).length; if (nb < wn) { wn = nb; wi = i; } });
        m.pts.splice(wi, 1);
      }
    }
    // targets learned for a step: the points are grouped (25 px) and each group holding at least 3 points and a
    // quarter of all of them becomes ONE target at its centre (at most 2 per step). Scattered points are ignored.
    function learnedTargets(st) { return clusterPts(S.map && S.map[st], st); }
    // groups of points (25 px) holding at least 3 points and a quarter of all → one spot at the centre (at most 2);
    // snapSt: a spot next to a game part of that step becomes that part (null = no snapping, for aim points)
    function clusterPts(m, snapSt) {
      const st = snapSt; if (!m || m.pts.length < 3) return [];
      if (m._c && m._c.n === m.n && m._c.r === REAL.ok) return m._c.out; // cached until a new point arrives (or the game parts load)
      const left = m.pts.slice(), out = [];
      while (left.length && out.length < 2) {
        let best = null;
        for (const p of left) { const nb = left.filter(q => Math.hypot(q[0] - p[0], q[1] - p[1]) < 25); if (!best || nb.length > best.length) best = nb; }
        if (best.length < Math.max(3, m.pts.length * 0.25)) break;
        let cx = best.reduce((a, q) => a + q[0], 0) / best.length, cy = best.reduce((a, q) => a + q[1], 0) / best.length;
        // a spot next to a part of the game that advances this step is that part (also fixes the points saved before
        // the delay correction)
        let nd = 50; for (const a of triggerTargets(st)) { const d = Math.hypot(cx - a[0], cy - a[1]); if (d < nd) { nd = d; cx = a[0]; cy = a[1]; } }
        out.push([cx, cy]);
        for (const q of best) left.splice(left.indexOf(q), 1);
      }
      Object.defineProperty(m, '_c', { value: { n: m.n, r: REAL.ok, out }, enumerable: false, configurable: true, writable: true });
      return out;
    }
    // what to aim at now: the flashing arrows and the spots learned for the current step
    // Strategy: on the last ball (3 + extra balls won in this game), or while an extra ball is lit, aim first at the
    // spots where extra balls were won: more lives before chasing anything else
    const XB = "★ Bola extra";
    // the extra ball replays ball 3 without changing the number: last ball = ball 3 with no extra ball still to come
    const onLastBall = () => ballNo() >= 3 && !((G && G.xbLeft) > 0);
    // ---------- mission triggers: what each step asks for, from the game's own logic (control.cpp of the decompiled
    // source: which components advance each mission) and where those components are (PINBALL.DAT geometry).
    // "RAMP" = the launch ramp entrance. Until 5.9.33 it was its arrow (lite317), but that arrow sits ~23 px to the right
    // of the mouth: the bot aimed beside the ramp. 5.9.34: the mouth itself, where the steps that the ramp does
    // ("Launch Training", "Launch Ramp To Accept Mission") really advanced in the training data of 7-15 Dec (median of
    // 63 points: 223, 293). The flashing arrow 317 also stands for that point when it is a target.
    const RAMP_MOUTH = [223, 293];
    const arrowTarget = a => a.id === '317' ? RAMP_MOUTH.slice() : a.ref;
    const TRIGGERS = [
      [/Select Mission/, /^a_targ1[3-5]$/],                 // mission targets
      [/Accept|Launch Training|Hit Launch Ramp/, 'RAMP'],
      [/Hyperspace Chute/, /^a_kout2$/, 'RAMP'],
      [/Target Practice|Launch Bumpers/, /^a_bump[1-4]$/],
      [/Re-?Entr/, /^a_roll[1-3]$/],                        // re-entry lanes
      [/Fuel Targets/, /^a_targ1[0-2]$/],
      [/Fuel Chute/, /^a_roll(179|18[0-4])$/],               // fuel rollovers
      [/Space Warp/, /^a_roll9$/],
      [/Yellow Wormhole/, /^v_sink3$/], [/Green Wormhole/, /^v_sink2$/], [/Red Wormhole/, /^v_sink1$/],
      [/Worm ?Hole/, /^v_sink[1-3]$/],
      [/Flags/, /^a_flag[12]$/],
    ];
    // ---------- which mission each mission target selects (control.cpp, SelectMissionController) ----------
    // While "Hit Mission Targets To Select Mission" is shown, every hit on a_targ13 / 14 / 15 selects (and overwrites)
    // a mission that depends only on the rank (lit middle-circle lights: Cadet 1 … Fleet Admiral 9) and on the target:
    // level 1 = targ13, 2 = targ14, 3 = targ15, 4 = all three hit since the last time (that gives a higher mission).
    // The launch ramp then accepts the selected mission. No randomness: hitting a different target = a different mission.
    const MISSION_NAMES = { 2: 'Practice', 3: 'Launch Training', 4: 'Re-Entry Training', 5: 'Science', 6: 'Stray Comet', 7: 'Black Hole',
      8: 'Space Radiation', 9: 'Bug Hunt', 10: 'Alien Menace', 11: 'Rescue', 12: 'Satellite Retrieval', 13: 'Reconnaissance',
      14: 'Doomsday Machine', 15: 'Cosmic Plague', 16: 'Secret Mission', 17: 'Time Warp', 18: 'Maelstrom' };
    const SEL_TABLE = { 1: [3, 4, 2, 5], 2: [9, 11, 10, 16], 3: [9, 11, 10, 16], 4: [6, 8, 7, 15], 5: [6, 8, 7, 15], 6: [12, 13, 14, 17], 7: [12, 13, 14, 17], 8: [15, 16, 17, 18], 9: [15, 16, 17, 18] };
    const SEL_PARTS = ['a_targ13', 'a_targ14', 'a_targ15'];
    const rankCount = () => ((G && G.rankIdx) || 0) + 1;
    const missionFor = level => { const row = SEL_TABLE[rankCount()]; return row ? MISSION_NAMES[row[level - 1]] : null; };
    // mission targets the ball hit while selecting (bits 1 2 4, like the game) and the level of the last selection
    B.sel = { bits: 0, level: 0, t: [0, 0, 0] };
    function selHit(i, t) {
      const s = B.sel; if (t - s.t[i] < 400) return; s.t[i] = t;
      s.bits |= 1 << i; s.level = i + 1;
      if (s.bits === 7) { s.bits = 0; s.level = 4; }
    }
    // missions completed: in this game (G.done) and ever (S.missionDone, counter per name)
    const doneHere = name => !!(G && G.done && G.done.includes(name));
    // Variety: the order to aim at the mission targets. A mission not completed in this game first, and among those the
    // one completed fewest times ever; when the three single missions are done in this game, the target still missing for
    // "all three" (it selects the higher mission of the rank).
    function selOrder() {
      const P = REAL.parts; if (!P) return [];
      const opts = SEL_PARTS.map((k, i) => ({ k, i, p: P[k], name: missionFor(i + 1) })).filter(o => o.p);
      const all = missionFor(4), need4 = all && !doneHere(all) && opts.every(o => !o.name || doneHere(o.name));
      const cnt = n => (S.missionDone && S.missionDone[n]) || 0;
      opts.sort((a, b) => need4 ? ((B.sel.bits >> a.i) & 1) - ((B.sel.bits >> b.i) & 1)
        : (doneHere(a.name) - doneHere(b.name)) || (cnt(a.name) - cnt(b.name)));
      B.selPlan = need4 ? `las 3 dianas → ${all}` : opts.length ? `${opts[0].k.slice(2)} → ${opts[0].name || '?'}` : '';
      B.selFirst = opts.length ? opts[0].k : null; // the target to hit now (its learned aim points go first)
      return opts.map(o => [o.p.x, o.p.y]);
    }
    // ---------- triggers learned from the data ----------
    // For every step, each part of the game the ball passes (table level, within 22 px, once per second per part)
    // counts a pass; when the step advances, every part passed in the 1.5 s before gets a credit. A part whose share of
    // passes followed by an advance is well above the step's average is a learned trigger of that step.
    const TRIG_SKIP = /^(table|outer_circle|drain|plunger|ramp)$/;
    const passT = {}, recentParts = [];
    function trackParts(t) {
      const P = REAL.parts; if (!P || B.inHole || B.z > 0.45) return;
      const st = B.stage || '';
      for (const [k, p] of Object.entries(P)) {
        if (TRIG_SKIP.test(k) || Math.hypot(B.x - p.x, B.y - p.y) > 22) continue;
        const i = SEL_PARTS.indexOf(k); if (i >= 0 && /Select Mission|Accept/.test(st)) selHit(i, t);
        if (t - (passT[k] || 0) < 1000) continue; passT[k] = t;
        recentParts.push([k, t]); if (recentParts.length > 40) recentParts.shift();
        if (!st) continue;
        const T2 = S.trig || (S.trig = {}), row = T2[st] || (T2[st] = {}); (row[k] || (row[k] = [0, 0]))[0]++; dirty = true;
      }
    }
    function creditParts(st) {
      if (!st) return;
      const now = RD(), seen = new Set(), T2 = S.trig || (S.trig = {}), row = T2[st] || (T2[st] = {});
      for (const [k, t] of recentParts) if (now - t <= 1500 && !seen.has(k)) { seen.add(k); (row[k] || (row[k] = [0, 0]))[1]++; }
      dirty = true;
    }
    function learnedTriggers(st) {
      const row = S.trig && S.trig[st]; if (!row) return [];
      let P0 = 0, C0 = 0; for (const [p, c] of Object.values(row)) { P0 += p; C0 += c; }
      const base = P0 ? C0 / P0 : 0;
      return Object.entries(row).filter(([, [p, c]]) => p >= 5 && c >= 4 && c / p >= Math.max(0.1, 2 * base))
        .map(([k, [p, c]]) => ({ k, p, c, rate: c / p })).sort((a, b) => b.c * b.rate - a.c * a.rate).slice(0, 3);
    }
    function triggerTargets(st) {
      if (!st || !REAL.parts) return [];
      const fixed = fixedTriggers(st), out = fixed.slice();
      // learned triggers are added when they are not already one of the game's own (25 px)
      for (const l of learnedTriggers(st)) { const p = REAL.parts[l.k]; if (p && !out.some(q => Math.hypot(q[0] - p.x, q[1] - p.y) < 25)) out.push([p.x, p.y]); }
      return out;
    }
    function fixedTriggers(st) {
      if (!st || !REAL.parts) return [];
      const row = TRIGGERS.find(r => r[0].test(st)); if (!row) return [];
      const out = [];
      for (const want of row.slice(1)) {
        if (want === 'RAMP') { out.push(RAMP_MOUTH.slice()); continue; }
        for (const [name, P] of Object.entries(REAL.parts)) if (want.test(name)) out.push([P.x, P.y]);
      }
      return out;
    }
    const targets = () => {
      // an X painted by the user on the table (❌ Apuntar): the bot aims there, whatever the step asks for
      if (Array.isArray(S.manualAim) && S.manualAim.length === 2) { B.strategy = "❌ apuntando a la X marcada"; return [S.manualAim.slice()]; }
      // (the extra-ball priority was removed in 5.9.13: the bot no longer drops the mission to chase extra balls)
      B.strategy = "";
      // selecting a mission: the arrows flashing then (319…) select nothing. Aim at the mission targets themselves, the
      // one that selects a mission not done yet in this game first (selOrder). The spots learned for this step before
      // 5.9.10 are not used: they were saved on a message that does not mark the selection (most were at the top lanes).
      const trig = triggerTargets(B.stage);
      if (/Select Mission/.test(B.stage || '')) {
        const sel = selOrder();
        if (sel.length) {
          B.strategy = "seleccionar misión: " + B.selPlan;
          // where shots that hit that target were aimed (learned), then the targets themselves
          const aim = learnedAim(B.stage + '#' + B.selFirst); B.aimPts = aim;
          return [...aim, ...sel, ...trig.filter(q => !sel.some(s => Math.hypot(s[0] - q[0], s[1] - q[1]) < 5))];
        }
      }
      // where the shots that got this step done were aimed (learned) first, then the arrows and the game parts
      const aim = learnedAim(B.stage); B.aimPts = aim;
      return [...aim, ...MEM.flashing.map(arrowTarget), ...trig, ...learnedTargets(B.stage)];
    };
    // what "passing near a target" is rewarded for: the real targets (arrows, game parts, spots where the step advanced,
    // the painted X), NOT the learned aim points. Those are only the direction of past good shots: rewarding passes there
    // made the bot repeat that direction for the reward alone (5.9.13, batch 1: 24 % of shots "passed", 8.7 % advanced).
    function passTargets() { B.aimPts = []; const t = targets(), ex = B.aimPts || []; return t.filter(p => !ex.includes(p)); }

    // ---------- danger map: where the ball was in the 4 s before each drain (the ball number changes a moment after the real drain) ----------
    // 15 px cells (5.6-local used 30 px): twice as fine in each direction for more precise zones
    const DC = 15, DCOLS = 60, DROWS = 41;
    // data saved with the 30 px grid (30x21 cells): every old cell becomes its 2x2 new cells, keeping its values
    function migrateGrid(o) {
      if (!o || o.gridDC === DC) return o;
      const split = old => { const out = []; const r = old / 30 | 0, c = old % 30; for (const dr of [0, 1]) for (const dc of [0, 1]) if (2 * r + dr < DROWS) out.push((2 * r + dr) * DCOLS + 2 * c + dc); return out; };
      if (o.danger && o.danger.v && o.danger.v.length === 30 * 21) {
        const v = Array(DCOLS * DROWS).fill(0), d = Array(DCOLS * DROWS).fill(0);
        o.danger.v.forEach((n, i) => { for (const j of split(i)) { v[j] = n; d[j] = o.danger.d[i] || 0; } });
        o.danger = { v, d };
      }
      if (Array.isArray(o.manualDanger)) o.manualDanger = o.manualDanger.flatMap(split);
      if (Array.isArray(o.manualGood)) o.manualGood = o.manualGood.flatMap(split);
      o.gridDC = DC; return o;
    }
    migrateGrid(S);
    S.danger = S.danger && S.danger.v && S.danger.v.length === DCOLS * DROWS ? S.danger : { v: Array(DCOLS * DROWS).fill(0), d: Array(DCOLS * DROWS).fill(0) };
    const cellOf = (x, y) => Math.max(0, Math.min(DROWS - 1, y / DC | 0)) * DCOLS + Math.max(0, Math.min(DCOLS - 1, x / DC | 0));
    // manual zones (painted by the user on the debug overlay) count as fully dangerous
    S.manualDanger = Array.isArray(S.manualDanger) ? S.manualDanger : [];
    let manualSet = new Set(S.manualDanger);
    // green cells painted by the user: a shot whose ball passes over one is rewarded. A pass is detected with the
    // exact ball position from memory (reference px -> cell of the same 30 px grid); vision only if memory fails.
    S.manualGood = Array.isArray(S.manualGood) ? S.manualGood : [];
    let goodSet = new Set(S.manualGood);
    const dangerOf = c => manualSet.has(c) ? 1 : S.danger.d[c] / (S.danger.v[c] + 4);
    // kind: 'danger' | 'good' | null (erase). A cell is either red or green, never both.
    function setCell(c, kind) {
      // the green pass counter belongs to the current green cells: it restarts whenever they change
      if (goodSet.has(c) !== (kind === "good")) { S.tot.goodHits = 0; S.tot.goodShots = 0; }
      manualSet.delete(c); goodSet.delete(c);
      if (kind === 'danger') manualSet.add(c); else if (kind === 'good') goodSet.add(c);
      S.manualDanger = [...manualSet]; S.manualGood = [...goodSet]; dirty = true; MEM.marksVer = (MEM.marksVer || 0) + 1;
    }
    function toggleManual(c, on) {
      setCell(c, on ? 'danger' : null);
    }
    const recentCells = []; let lastCell = -1;

    // ---------- trajectory prediction (reference px, time unit = 1 frame of 16.7 game-ms) ----------
    // Gravity: learned from the ball's own acceleration in free flight. Walls: the real ones from the game's data file
    // (below). WC = cell size of the lookup grid of those walls.
    const WC = 15;
    delete S.walls; // walls learned from bounces (until 5.8): replaced by the real walls
    S.grav = S.grav || { x: 0, y: 0.065, n: 0 }; // starts at the value measured in this build
    // estimates broken by the old merge (see mergeDelta): out of the physically possible range = start again
    function fixEstimates() {
      const g = S.grav;
      if (!g || !(g.y > 0.03 && g.y < 0.12 && Math.abs(g.x) < 0.02)) { S.grav = { x: 0, y: 0.065, n: 0 }; S.tot.fixedGrav = (S.tot.fixedGrav || 0) + 1; }
      else if (g.n > 500) g.n = 500;
      const c = S.simCal; if (c && !(Math.abs(c.L) < 1.2 && Math.abs(c.R) < 1.2)) { delete S.simCal; S.tot.fixedCal = (S.tot.fixedCal || 0) + 1; }
      // 5.9.37: bounces saved the old way (h) become records (bh). Saving mixed h position by position: each time the list
      // grew, the counts already in it became 0 (even with one window), and with several windows they were added up. Only
      // the LAST count can be trusted, so only that one is kept (if it is 0–40); the minimum stays if it is a valid count.
      for (const o of Object.values(S.bnc || {})) {
        if (!o || typeof o !== 'object' || !Array.isArray(o.h)) continue;
        const last = o.h[o.h.length - 1], ok = v => Number.isInteger(v) && v >= 0 && v <= 40;
        o.bh = ok(last) ? [[last, 0]] : []; delete o.h;
        if (!ok(o.min)) o.min = o.bh.length ? o.bh[0][0] : 0; S.tot.fixedBnc = (S.tot.fixedBnc || 0) + 1;
      }
    }
    fixEstimates();
    function learnMotion(px, py, vx0, vy0, vx1, vy1, dtf) {
      const s0 = Math.hypot(vx0, vy0), s1 = Math.hypot(vx1, vy1);
      if (s0 < 1.5 || s1 < 1.5 || py > 520 || B.L || B.R) return;
      const cos = (vx0 * vx1 + vy0 * vy1) / (s0 * s1);
      if (cos > 0.995 && dtf > 0.5 && dtf < 3) { // free flight: running mean of the acceleration
        const ax = (vx1 - vx0) / dtf, ay = (vy1 - vy0) / dtf, g = S.grav, k = 1 / Math.min(500, ++g.n);
        if (Math.abs(ax) < 1 && Math.abs(ay) < 1) { g.x += (ax - g.x) * k; g.y += (ay - g.y) * k; }
      }
    }
    // ---------- real walls of the table, from the game's own data file ----------
    // SpaceCadetPinball.data holds PINBALL.DAT (format "PARTOUT(4.0)RESOURCE"). Every component group may have a
    // float field starting with 600: [600, n, ...] with n = 1 → circle x, y, r; n ≥ 2 → polyline of n points; in
    // table coordinates, the same as TBall. Sensors (rollovers, trip wires, holes, drain) are not walls; ramps
    // (raised, other collision level), one-way gates and the flippers (handled apart) are left out too.
    // Segments are kept in reference px with the ball radius at that spot, in a 15 px grid for fast lookups.
    const REAL = { segs: [], grid: new Map(), ok: false, parts: {} };
    const BALL_R = 0.3; // ball radius in table units (it rolls at z = 0.3)
    function parseDat(u8) {
      const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength), sig = [80, 65, 82, 84, 79, 85, 84]; // "PARTOUT"
      let best = null;
      for (let i = 0; i < u8.length - 200; i++) {
        let ok = true; for (let j = 0; j < 7; j++) if (u8[i + j] !== sig[j]) { ok = false; break; }
        if (!ok) continue;
        const ng = dv.getUint16(i + 175, true); if (!best || ng > best.ng) best = { at: i, ng };
      }
      if (!best) return [];
      // 1st pass: every group with its name, short arrays and float arrays
      const FSZ = [2, -1, 2, -1, 4, -1, 0, 0, 0, -1, -1, -1, -1], groups = [];
      let p = best.at + 183;
      for (let g = 0; g < best.ng; g++) {
        const cnt = u8[p++], G = { name: null, shorts: [], floats: [] };
        for (let e = 0; e < cnt; e++) {
          const t = u8[p++]; let sz = FSZ[t]; if (sz === undefined) return [];
          if (sz < 0) { sz = dv.getUint32(p, true); p += 4; }
          if (t === 3) { let s = ''; for (let k = 0; k < sz && u8[p + k]; k++) s += String.fromCharCode(u8[p + k]); G.name = s; }
          else if (t === 10) { const a = []; for (let k = 0; k < sz / 2; k++) a.push(dv.getInt16(p + 2 * k, true)); G.shorts.push(a); }
          else if (t === 11) { const a = []; for (let k = 0; k < sz / 4; k++) a.push(dv.getFloat32(p + 4 * k, true)); G.floats.push(a); }
          p += sz;
        }
        groups.push(G);
      }
      // collision values of a group, as loader::query_visual: defaults (elasticity 0.6, smoothness 0.95, no kick),
      // then its material (short 300 → group with floats 301 smoothness, 302 elasticity) and its kicker (short 400 →
      // group with floats 401 threshold, 402 boost). Units of threshold and boost: table units per second.
      const pairs = (a, from) => { const o = {}; for (let k = from; k + 1 < a.length; k += 2) o[a[k] | 0] = a[k + 1]; return o; };
      const visual = G => {
        const v = { el: 0.6, sm: 0.95, th: 9e10, bo: 0 };
        for (const sh of G.shorts) for (let k = 0; k + 1 < sh.length; k += 2) {
          const ref = groups[sh[k + 1]]; if (!ref) continue;
          if (sh[k] === 300) for (const f of ref.floats) { const o = pairs(f, 0); if (o[301] != null) v.sm = o[301]; if (o[302] != null) v.el = o[302]; }
          if (sh[k] === 400) for (const f of ref.floats) { const o = pairs(f, 0); if (o[401] != null) v.th = o[401]; if (o[402] != null) v.bo = o[402]; }
        }
        return v;
      };
      // 2nd pass: the walls (floats starting with 600), with the component name and collision values of their group
      const walls = []; let comp = null;
      for (const G of groups) {
        if (G.name) comp = G.name;
        for (const f of G.floats) {
          if (f[0] !== 600) continue;
          const n = f[1] | 0, vis = visual(G);
          if (n === 1) walls.push({ comp, vis, c: [f[2], f[3], f[4]] });
          else if (n >= 2 && f.length >= 2 + 2 * n) { const pts = []; for (let k = 0; k < n; k++) pts.push([f[2 + 2 * k], f[3 + 2 * k]]); walls.push({ comp, vis, pts }); }
        }
      }
      return walls;
    }
    function buildReal(walls) {
      const skip = /^(a_roll|s_trip|a_kout|v_sink|ramp_hole|drain|ramp|s_ramp|s_onewy|v_gate|a_flag)/;
      const bouncy = /^(a_bump|v_rebo)/; // bumpers and slingshots kick the ball back
      const partType = c => /^a_bump/.test(c || "") ? "bumper" : /^v_rebo/.test(c || "") ? "sling" : /^a_targ/.test(c || "") ? "target" : /^(a_kick|a_kout|v_sink)/.test(c || "") ? "kicker" : "wall";
      const add = (p0, p1, comp, vis) => {
        const a = tableToRef(p0[0], p0[1], BALL_R), b = tableToRef(p1[0], p1[1], BALL_R);
        const m = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2], q = tableToRef(m[0], m[1], BALL_R), q2 = tableToRef(m[0] + BALL_R, m[1], BALL_R);
        const r = Math.hypot(q2[0] - q[0], q2[1] - q[1]); // ball radius in px here (perspective)
        const s = { a, b, r, e: bouncy.test(comp || '') ? 1 : 0.6, type: partType(comp), vis }, i = REAL.segs.push(s) - 1;
        const x0 = Math.min(a[0], b[0]) - r, x1 = Math.max(a[0], b[0]) + r, y0 = Math.min(a[1], b[1]) - r, y1 = Math.max(a[1], b[1]) + r;
        for (let cy = Math.floor(y0 / WC); cy <= Math.floor(y1 / WC); cy++) for (let cx = Math.floor(x0 / WC); cx <= Math.floor(x1 / WC); cx++) {
          const k = cy * 1000 + cx; let l = REAL.grid.get(k); if (!l) REAL.grid.set(k, l = []); l.push(i);
        }
      };
      // where each component is (centre of its geometry, also sensors), for the mission triggers
      for (const wl of walls) {
        const P = REAL.parts[wl.comp] || (REAL.parts[wl.comp] = { x: 0, y: 0, n: 0 });
        for (const p of wl.c ? [[wl.c[0], wl.c[1]]] : wl.pts) { const q = tableToRef(p[0], p[1], BALL_R); P.x += q[0]; P.y += q[1]; P.n++; }
      }
      for (const P of Object.values(REAL.parts)) { P.x /= P.n; P.y /= P.n; }
      for (const wl of walls) {
        if (skip.test(wl.comp || '')) continue;
        if (wl.c) { const [x, y, r] = wl.c, N = 16; for (let k = 0; k < N; k++) { const a0 = 2 * Math.PI * k / N, a1 = 2 * Math.PI * (k + 1) / N; add([x + r * Math.cos(a0), y + r * Math.sin(a0)], [x + r * Math.cos(a1), y + r * Math.sin(a1)], wl.comp, wl.vis); } }
        else for (let k = 0; k + 1 < wl.pts.length; k++) add(wl.pts[k], wl.pts[k + 1], wl.comp, wl.vis);
      }
      REAL.ok = REAL.segs.length > 100;
    }
    (async () => {
      try {
        const res = await fetch(new URL('SpaceCadetPinball.data', w.document.baseURI), { cache: 'force-cache' });
        buildReal(parseDat(new Uint8Array(await res.arrayBuffer())));
      } catch (e) { REAL.ok = false; } // without them, the prediction uses the walls learned from bounces
    })();
    // moves the ball one sub-step against the real walls; returns the velocity after any bounce
    function collideReal(x, y, vx, vy) {
      const l = REAL.grid.get(Math.floor(y / WC) * 1000 + Math.floor(x / WC)); if (!l) return null;
      let hit = null;
      for (const i of l) {
        const s = REAL.segs[i], [ax, ay] = s.a, [bx, by] = s.b, dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy || 1;
        const t = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / L)), px = ax + t * dx, py = ay + t * dy;
        const d = Math.hypot(x - px, y - py);
        if (d < s.r && d > 1e-6 && (!hit || d - s.r < hit.pen)) hit = { nx: (x - px) / d, ny: (y - py) / d, pen: d - s.r, s };
      }
      if (!hit) return null;
      const { nx, ny, s } = hit, vn = vx * nx + vy * ny; if (vn >= 0) return null; // already moving away
      const out = { x: x - hit.pen * nx, y: y - hit.pen * ny };
      if (REAL.mode === 'simple' || !s.vis) { // the first model: one fixed restitution
        out.vx = vx - (1 + s.e) * vn * nx; out.vy = vy - (1 + s.e) * vn * ny; return out;
      }
      // the game's own collision (maths::basic_collision): the direction keeps its tangential part scaled by the
      // smoothness and bounces the normal part by the elasticity; the speed loses (1 − elasticity) of its normal
      // part; above the threshold, a kicker (bumpers, slingshots, targets, walls) adds its boost along the normal.
      // Threshold and boost are in table units per second: px per frame × 60 ÷ px per unit (ball radius 0.3 units).
      const { el, sm, th, bo } = s.vis, sp = Math.hypot(vx, vy), k = 60 / (s.r / BALL_R);
      let dx = vx / sp, dy = vy / sp;
      const proj = -(dx * nx + dy * ny); // > 0: hitting the wall
      const d1x = proj * nx, d1y = proj * ny;
      dx = (d1x + dx) * sm + d1x * el; dy = (d1y + dy) * sm + d1y * el;
      let m = Math.hypot(dx, dy) || 1; dx /= m; dy /= m;
      const rebound = proj * sp; let speed = sp - (1 - el) * rebound;
      if (rebound * k >= th) { let ox = speed * dx + nx * bo / k, oy = speed * dy + ny * bo / k; out.vx = ox; out.vy = oy; return out; }
      out.vx = speed * dx; out.vy = speed * dy; return out;
    }
    // returns { pts: [[x,y],...], cross: { s, t, x } | null } — cross = where/when it reaches a flipper
    function predict(x, y, vx, vy, steps = 60, stopAtFlipper = true) {
      const pts = []; let cross = null, bounces = 0;
      for (let t = 1; t <= steps; t++) {
        vx += S.grav.x; vy += S.grav.y;
        // sub-steps of at most 4 px so a fast ball cannot pass through a thin wall (no walls loaded: straight flight)
        const n = Math.max(1, Math.ceil(Math.hypot(vx, vy) / 4));
        for (let k = 0; k < n; k++) {
          x += vx / n; y += vy / n;
          const h = REAL.ok && bounces < 8 && collideReal(x, y, vx, vy);
          if (h) { x = h.x; y = h.y; vx = h.vx; vy = h.vy; bounces++; }
        }
        pts.push([x, y]);
        for (const s of ['L', 'R']) {
          const [a, b] = zone[s];
          if (!cross && vy > 0 && x >= a && x <= b && y >= surfY[s](x) - 8) cross = { s, t, x };
        }
        if ((cross && stopAtFlipper) || y > 620 || x < 60 || x > 510) break; // the ball cannot leave the table
      }
      return { pts, cross };
    }
    // where along the flipper the ball is: 0 = pivot, 1 = tip
    const flipFrac = (s, x) => s === 'L' ? (x - zone.L[0]) / (zone.L[1] - zone.L[0]) : (zone.R[1] - x) / (zone.R[1] - zone.R[0]);

    // ---------- flipper hit model: where the ball goes if the flipper is pressed at a given moment ----------
    // Flippers from PINBALL.DAT (a_flip1 = left on screen, a_flip2 = right): 800 pivot x, y, radius; 801 tip at rest;
    // 802 tip raised (x, y, radius); 804 time to raise (s); 803 boost multiplier. Collision as in the game
    // (maths::basic_collision + TFlipperEdge): the normal part of the velocity bounces with the elasticity, the
    // tangential part keeps the smoothness, and a moving flipper adds a boost along the normal that grows with
    // the distance from the pivot. Computed in table units (speed = units per game second).
    const FLIP = {
      L: { piv: [2.4888, 12.0631], rp: 0.311, rest: [0.9613, 13.131], up: [0.9613, 11.0066], rt: 0.1933 },
      R: { piv: [-2.489, 12.0631], rp: 0.311, rest: [-0.961, 13.131], up: [-0.961, 11.0066], rt: 0.1933 },
      ext: 0.04, mult: 0.9, e: 0.6, smooth: 0.95
    };
    // Real resting flippers replace the hand-drawn lines used until now (surfY/zone were up to ~24 px too low, so a
    // ball rolling down an inlane onto a flipper looked "still 15-20 px above" and the bot did not react). surfY(x) =
    // y of the ball centre touching the resting flipper + 8 (callers subtract 8); zone = x range where it can be hit.
    for (const s of ["L", "R"]) {
      const F = FLIP[s], d = [F.rest[0] - F.piv[0], F.rest[1] - F.piv[1]], len = Math.hypot(d[0], d[1]);
      let n = [-d[1] / len, d[0] / len]; if (n[1] > 0) n = [-n[0], -n[1]]; // the side facing up the table
      const pts = [];
      for (let k = 0; k <= 20; k++) { const q = k / 20, r = F.rp + (F.rt - F.rp) * q + BALL_R; pts.push(tableToRef(F.piv[0] + d[0] * q + n[0] * r, F.piv[1] + d[1] * q + n[1] * r, BALL_R)); }
      pts.sort((p, q) => p[0] - q[0]);
      surfY[s] = x => {
        if (x <= pts[0][0]) return pts[0][1] + 8;
        for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [x0, y0] = pts[i - 1], [x1, y1] = pts[i]; return y0 + (y1 - y0) * (x - x0) / (x1 - x0) + 8; }
        return pts[pts.length - 1][1] + 8;
      };
      const x0 = pts[0][0], x1 = pts[pts.length - 1][0]; // pivot side gets the wider margin (round pivot)
      zone[s][0] = Math.round(s === "L" ? x0 - 12 : x0 - 8); zone[s][1] = Math.round(s === "L" ? x1 + 8 : x1 + 12);
    }
    // area of effect of each flipper (5.9.22): the arc swept by the tip, at the reach of the ball centre
    // (flipper length + tip radius + ball radius), from the resting angle to the raised one; plus both radii.
    const FLIP_ARC = {};
    for (const s of ["L", "R"]) {
      const F = FLIP[s], vr = [F.rest[0] - F.piv[0], F.rest[1] - F.piv[1]], vu = [F.up[0] - F.piv[0], F.up[1] - F.piv[1]];
      const L = Math.hypot(vr[0], vr[1]), R = L + F.rt + BALL_R, amax = Math.atan2(vr[0] * vu[1] - vr[1] * vu[0], vr[0] * vu[0] + vr[1] * vu[1]);
      const a0 = Math.atan2(vr[1], vr[0]), arc = [];
      for (let k = 0; k <= 24; k++) { const a = a0 + amax * k / 24; arc.push(tableToRef(F.piv[0] + R * Math.cos(a), F.piv[1] + R * Math.sin(a), BALL_R)); }
      FLIP_ARC[s] = { piv: tableToRef(F.piv[0], F.piv[1], BALL_R), arc };
    }
    const refToTable = (rx, ry, z = BALL_R) => {
      const c1 = z * PJ.B + PJ.F, c2 = z * PJ.A + PJ.G, k = (351.78 - ry) / 561.79, y = (k * c2 - c1) / (PJ.A + k * PJ.B);
      return [(274.97 - rx) * (-y * PJ.B + c2) / 595.85, y];
    };
    const rot = (v, a) => [v[0] * Math.cos(a) - v[1] * Math.sin(a), v[0] * Math.sin(a) + v[1] * Math.cos(a)];
    // pts = predicted ball path in reference px, one point per game frame from (x0, y0); press = frames from now
    // until the press reaches the game. Returns the contact and the path after the hit, or null if no contact.
    function simHit(s, x0, y0, pts, press, roll = false) {
      const F = { ...FLIP, ...FLIP[s] }, vr = [F.rest[0] - F.piv[0], F.rest[1] - F.piv[1]], vu = [F.up[0] - F.piv[0], F.up[1] - F.piv[1]];
      const L = Math.hypot(vr[0], vr[1]);
      const amax = Math.atan2(vr[0] * vu[1] - vr[1] * vu[0], vr[0] * vu[0] + vr[1] * vu[1]), extF = F.ext * 60;
      const P = [refToTable(x0, y0), ...pts.map(p => refToTable(p[0], p[1]))];
      for (let t = 0; t < P.length - 1; t += 0.25) {
        const k = t | 0, u = t - k, bx = P[k][0] + u * (P[k + 1][0] - P[k][0]), by = P[k][1] + u * (P[k + 1][1] - P[k][1]);
        const f = Math.max(0, Math.min(1, (t - press) / extF)), dir = rot(vr, amax * f);
        const tx = F.piv[0] + dir[0], ty = F.piv[1] + dir[1], dx = tx - F.piv[0], dy = ty - F.piv[1];
        const q = Math.max(0, Math.min(1, ((bx - F.piv[0]) * dx + (by - F.piv[1]) * dy) / (L * L)));
        const cx = F.piv[0] + q * dx, cy = F.piv[1] + q * dy, d = Math.hypot(bx - cx, by - cy);
        if (!(d <= BALL_R + F.rp + (F.rt - F.rp) * q) || d < 1e-6) continue;
        if (f === 0) { if (roll) continue; return { t, late: true }; } // reaches the flipper before it moves (rolling on it: fine)
        const nx = (bx - cx) / d, ny = (by - cy) / d;
        // ball velocity there (units per game second)
        let vx = (P[k + 1][0] - P[k][0]) * 60, vy = (P[k + 1][1] - P[k][1]) * 60; const sp = Math.hypot(vx, vy) || 1e-6;
        let ax = vx / sp, ay = vy / sp, speed = sp;
        let boost = 0;
        if (f < 1) { // flipper still moving
          const sign = Math.sign(amax), perp = [-dir[1] / L * sign, dir[0] / L * sign], rho = q * L;
          boost = Math.max(0, perp[0] * nx + perp[1] * ny) * rho * (Math.abs(amax) / F.ext) * F.mult;
        }
        let proj = -(nx * ax + ny * ay);
        if (proj < 0) proj = -proj;
        else { const dx1 = proj * nx, dy1 = proj * ny; ax = (dx1 + ax) * F.smooth + dx1 * F.e; ay = (dy1 + ay) * F.smooth + dy1 * F.e; const m = Math.hypot(ax, ay) || 1; ax /= m; ay /= m; }
        const projSpeed = proj * speed; speed -= (1 - F.e) * projSpeed;
        let ox = speed * ax, oy = speed * ay;
        if (boost > 0) { ox += nx * boost; oy += ny * boost; }
        // back to reference px per frame
        const r0 = tableToRef(bx, by, BALL_R), h = 1 / 60, r1 = tableToRef(bx + ox * h, by + oy * h, BALL_R);
        return { t, f, x: r0[0], y: r0[1], vx: r1[0] - r0[0], vy: r1[1] - r0[1], boost };
      }
      return null;
    }
    // Path after the hit and how close it passes to the targets (flashing arrows), in reference px
    function simShot(s, press) {
      const fr = B.predFrom; if (!B.pred || !fr) return null;
      const pre = predict(fr[0], fr[1], fr[2], fr[3], 40, false).pts;
      const h = simHit(s, fr[0], fr[1], pre, press); if (!h || h.late) return h;
      return finishShot(s, h);
    }
    // exit path after a simulated hit and how it reaches the targets (flashing arrows), in reference px
    function finishShot(s, h) {
      // learned correction of the exit angle (the model alone sends the ball ~20-30° too far towards the centre)
      const c = simCal()[s] + aimCalOf(s, h.x), vx = h.vx * Math.cos(c) - h.vy * Math.sin(c), vy = h.vx * Math.sin(c) + h.vy * Math.cos(c);
      h.vx = vx; h.vy = vy;
      h.path = predict(h.x, h.y, h.vx, h.vy, 90).pts;
      const tg = targets();
      if (tg.length) {
        h.dmin = Infinity; h.hitT = Infinity;
        h.path.forEach((q, i) => { for (const a of tg) { const d = Math.hypot(q[0] - a[0], q[1] - a[1]); if (d < h.dmin) { h.dmin = d; h.tgt = a; } if (d < 22 && i < h.hitT) h.hitT = i; } });
        // as direct as possible: among shots that reach the target, the one that gets there first (fewer
        // bounces and detours, less chance for the model to drift); shots that miss rank after, by distance
        h.score = h.hitT < Infinity ? h.hitT : 200 + h.dmin;
        // 5.9.24 reverse aiming: the exit must cross the pink line at point 2 (on the straight line contact → target)
        const G = aimGoal(s, [h.x, h.y]), want = G && lineAt([h.x, h.y], G.p3);
        if (want) {
          const m = aimCross([[h.x, h.y], ...h.path], AIM_LINE_Y);
          h.d2 = m ? Math.abs(m.p[0] - want[0]) : 150;
          h.score = h.d2 * 2 + (h.hitT < Infinity ? h.hitT * 0.3 : Math.min(h.dmin, 150) * 0.5);
        }
      }
      return h;
    }
    // ball released from a catch: it rolls down the resting flipper towards the tip and then falls off it
    function rollPath(s, x0) {
      const dir = s === 'L' ? 1 : -1, pts = [];
      let x = x0, y = surfY[s](x) - 8, vx = 0, vy = 0, on = true;
      for (let t = 0; t < 45; t++) {
        if (on) {
          const yA = surfY[s](x) - 8, yB = surfY[s](x + dir) - 8, m = Math.hypot(1, yB - yA), tx = dir / m, ty = (yB - yA) / m;
          const sp = vx * tx + vy * ty + S.grav.x * tx + S.grav.y * ty; vx = sp * tx; vy = sp * ty;
          x += vx; y = surfY[s](x) - 8;
          if (s === 'L' ? x > zone.L[1] : x < zone.R[0]) on = false;
        } else { vx += S.grav.x; vy += S.grav.y; x += vx; y += vy; }
        pts.push([x, y]);
      }
      return { x0, y0: surfY[s](x0) - 8, pts };
    }
    // aiming a held ball: where along the flipper to press so the exit goes to the target as directly as possible
    function simRoll(s) {
      if (!targets().length || !REAL.ok) return null;
      const rp = rollPath(s, B.x), lat = simLat(); let best = null;
      for (let k = 0; k < 40; k++) {
        let h = simHit(s, rp.x0, rp.y0, rp.pts, lat + k, true); if (!h || h.late) continue;
        h = finishShot(s, h); if (h.dmin == null || h.vy > -3) continue;
        withRisk(s, h, 0, 0);
        if (!best || h.score < best.h.score - 1) best = { k, h, px: k ? rp.pts[k - 1][0] : rp.x0 };
      }
      if (best) { B.simPath = { pts: best.h.path, t: RD() + 400, tgt: best.h.tgt }; aimPlanSet(s, best.h, false); }
      return best;
    }
    // latency from pressing the key to the flipper moving, in game frames (one drawn frame + what was measured)
    // measured on real shots: the flipper starts moving ~2 game frames earlier than one drawn frame + nothing
    const simLat = () => Math.max(0, ((B.fi || 16.7) / 16.7) * spd() - 2);
    // validation log: at each real shot, what the model predicted vs what happened (first frames going up)
    B.simLog = []; let simWatchP = null;
    // starting values measured on 37 real shots (actual − model): left −28°, right +20°
    function simCal() { return S.simCal || (S.simCal = { L: -28 * Math.PI / 180, R: 20 * Math.PI / 180 }); }
    // aiming with the model: chooses the moment to press so the exit path passes over the flashing arrow
    B.simAim = { tries: 0, used: 0 };
    function simAim(s, cr) {
      const lat = simLat(); let best = null;
      for (let k = 0; k <= Math.min(10, cr.t + 2); k++) {
        const h = simShot(s, lat + k); if (!h || h.late || h.dmin == null) continue;
        if (h.f >= 1 || h.vy > -3) continue; // flipper already fully up (weak bounce) or the ball would not go up: unsafe
        withRisk(s, h, B.vx, B.vy);
        if (!best || h.score < best.h.score - 1) best = { k, h };
      }
      if (best) { B.simPath = { pts: best.h.path, t: RD(), tgt: best.h.tgt }; aimPlanSet(s, best.h, false); }
      return best;
    }
    // ---------- winning and losing shots ----------
    // Every flipper shot is saved with what the bot saw when it pressed: ball position and velocity (reference px
    // per game frame), where on the flipper it is hit (0 pivot … 1 tip) and at what phase of the flipper's swing
    // (0 just starting … 1 fully up, from the hit model), ms to impact, how it was decided, the flashing arrows and
    // the game speed. When the shot is judged it gets the outcome: lost (ball drained before the next shot),
    // arrow hit, mission value, points. Lost = drained within ~3 s of the shot. Kept: the last 2000 (also exported).
    function shotRec(s) {
      const h = simWatchP && simWatchP.s === s ? simWatchP.h : null, cr = B.pred && B.pred.cross;
      return {
        t: RDr(), s, x: Math.round(B.x), y: Math.round(B.y), vx: +B.vx.toFixed(1), vy: +B.vy.toFixed(1),
        fr: +flipFrac(s, h && !h.late && h.x != null ? h.x : B.x).toFixed(2), ph: h && !h.late && h.f != null ? +h.f.toFixed(2) : null,
        eta: cr ? Math.round(cr.t * 16.7) : null, how: (B.why || B.mode || '').split(':').filter(x => !/^-?\d+$/.test(x)).join(':'),
        tg: MEM.flashing.map(a => a.id).join('-'), st: B.stage, sp: spd()
      };
    }
    function closeRec(p, drained, r, gained) {
      const rec = p.rec; if (!rec || rec.lost != null) return;
      Object.assign(rec, { lost: drained ? 1 : 0, hit: p.arrowHit ? 1 : 0, m: p.mission || 0, pts: gained, r: +r.toFixed(2) });
      // useful (advanced a mission: step, completed, accepted/selected, extra ball) and losing shots are all kept. Only
      // passing over the flashing arrow is NOT useful: 317/319 sit in the central lane the ball crosses all the time.
      // Most shots are
      // neutral (the ball just goes on), so only 1 in 4 of those is kept, weighing 4, which keeps the loss rate right
      if (!drained && !(rec.m > 0)) {
        B.neutralN = (B.neutralN || 0) + 1;
        if (B.neutralN % 4) { rec.skip = 1; return; } // not saved (it may still be saved if the ball drains soon)
        rec.w = 4;
      }
      pushShot(rec);
      keepBest(rec);
    }
    function pushShot(rec) { const sh = S.shots || (S.shots = []); sh.push(rec); if (sh.length > 2000) sh.shift(); }
    // ---------- winning shots archive: never forgotten unless a better one replaces it ----------
    // The log above keeps the last 2000 shots (first in, first out). The shots that did something valuable (advanced
    // a mission, hit the target, won an extra ball) without losing the ball also go to S.best, which is never trimmed
    // by age: a new winner that is very similar to an archived one (same flipper and step, similar contact, phase
    // and incoming ball) replaces it only if it scored more; otherwise the archived one just counts one more repeat.
    // Over 1000 entries, the lowest-scoring one goes.
    const shotDist = (a, b) => {
      let da = Math.abs(Math.atan2(a.vy, a.vx) - Math.atan2(b.vy, b.vx)); if (da > Math.PI) da = 2 * Math.PI - da;
      return Math.abs(a.fr - b.fr) * 4 + Math.abs((a.ph ?? 0) - (b.ph ?? 0)) * 2 + Math.abs(Math.hypot(a.vx, a.vy) - Math.hypot(b.vx, b.vy)) / 6 + da;
    };
    function keepBest(rec) {
      if (rec.lost !== 0 || !(rec.m > 0)) return;
      const best = S.best || (S.best = []);
      let near = null, nd = 0.6;
      for (const b of best) if (b.s === rec.s && b.st === rec.st) { const d = shotDist(b, rec); if (d < nd) { nd = d; near = b; } }
      if (near) {
        if (rec.r > near.r) { const k = near.k || 1; Object.assign(near, rec, { k: k + 1, better: (near.better || 0) + 1 }); }
        else near.k = (near.k || 1) + 1;
      } else best.push(Object.assign({}, rec, { k: 1 }));
      if (best.length > 1000) { let lo = 0; best.forEach((b, i) => { if (b.r < best[lo].r) lo = i; }); best.splice(lo, 1); }
      dirty = true;
    }
    // ---------- shots saved by older local versions: brought to the current rules once (S.shotsV = 6) ----------
    // Before, a repeated step instruction counted as progress (0.6), passing over an arrow made a shot "useful", a drain
    // up to 8 s later was blamed on the shot, every shot before a drain was a loser and all neutral shots were kept.
    if (S.cleanV6) S.shotsV = 6; // this browser already ran the step-by-step clean-ups
    for (const k of ["shotsV2", "cleanV3", "cleanV4", "cleanV5", "cleanV6"]) delete S[k];
    if ((S.shotsV || 0) < 6 && S.shots) {
      for (const r of S.shots) { if (r.m > 0 && r.m < 1) r.m = 0; if (r.late) { r.lost = 0; delete r.late; } }
      for (let i = 0; i < S.shots.length - 1; i++) { const a = S.shots[i], b = S.shots[i + 1]; if (a.lost === 1 && b.lost === 1 && b.t - a.t < 4500) { a.lost = 0; delete a.dbl; } }
      let n = 0; S.shots = S.shots.filter(r => { if (r.lost !== 0 || r.m > 0 || r.w) return true; if (n++ % 4) return false; r.w = 4; return true; });
      S.best = (S.best || []).filter(b => b.m >= 1);
      if (!S.best.length) S.shots.forEach(r => keepBest(r)); // the archive starts with the winners of the log
    }
    S.shotsV = 6;
    // similarity to an archived winner of the current step (0 = none, 1 = the same shot)
    function winMatch(s, fr, ph, vx, vy) {
      const best = S.best; if (!best || !best.length || ph == null) return 0;
      const q = { fr, ph, vx, vy }; let m = 0;
      for (const b of best) if (b.s === s && b.st === B.stage) { const d = shotDist(b, q); if (d < 0.8) m = Math.max(m, 1 - d / 0.8); }
      return m;
    }
    // risk of losing the ball, from the most similar saved shots (same flipper, similar point and phase of the hit,
    // similar incoming speed and direction): fraction of them that were lost. null = not enough similar shots.
    function lossRisk(s, fr, ph, vx, vy) {
      const sh = S.shots; if (!sh || sh.length < 30 || ph == null) return null;
      const sp = Math.hypot(vx, vy), an = Math.atan2(vy, vx), near = [];
      for (const r of sh) {
        if (r.s !== s || r.ph == null || r.lost == null) continue;
        let da = Math.abs(Math.atan2(r.vy, r.vx) - an); if (da > Math.PI) da = 2 * Math.PI - da;
        const d = Math.abs(r.fr - fr) * 4 + Math.abs(r.ph - ph) * 2 + Math.abs(Math.hypot(r.vx, r.vy) - sp) / 6 + da;
        if (d < 1.2) near.push([d, r.lost, r.w || 1]);
      }
      if (near.length < 6) return null;
      // weighted: a kept neutral shot stands for 4
      near.sort((a, b) => a[0] - b[0]); const k = near.slice(0, 20), wt = k.reduce((a, x) => a + x[2], 0);
      return k.reduce((a, x) => a + x[1] * x[2], 0) / wt;
    }
    // adds the learned risk to a simulated candidate (shots like it that were lost rank lower)
    function withRisk(s, h, vx, vy) {
      const risk = lossRisk(s, flipFrac(s, h.x), h.f, vx, vy);
      if (risk != null) { h.risk = risk; if (h.score != null) h.score += risk * 80; }
      // like an archived winner of this step: preferred
      const win = winMatch(s, flipFrac(s, h.x), h.f, vx, vy);
      if (win > 0) { h.win = win; if (h.score != null) h.score -= win * 60; }
      // 5.9.23: zones of the flipper where the 3-point plan usually comes true are preferred
      const rel = aimRel(s, h.x); if (rel != null) { h.rel = rel; if (h.score != null) h.score -= rel * 50; }
      return h;
    }
    // ---------- aiming in 3 points per flipper (5.9.22) ----------
    // For each flipper (red = left, blue = right) the shot plan is shown as 3 X:
    //   1 = where the ball meets the flipper (on its arc of effect), 2 = where the exit path crosses a fixed
    //   horizontal line (AIM_LINE_Y, drawn pink), 3 = where the ball is expected to hit first after that line.
    // After the real shot the same 3 points are measured on the real ball path (exact memory positions). When the
    // three agree with the plan (AIM_TOL px each) the shot is a "gran éxito": its real path lights up.
    const AIM_LINE_Y = 400, AIM_TOL = [18, 25, 30];
    // 5.9.23 — the bot LEARNS from the 3 points, per flipper and zone of the flipper (0 base … 3 tip):
    //   aimCal[s+b] = extra exit angle (rad) learned from the miss of point 2 (real direction − planned direction);
    //   aimB[s+b] = [shots measured, great successes]: the bot prefers hitting where its plan comes true.
    const AIM_ZN = ['base', 'medio', 'medio-punta', 'punta'];
    const aimZone = (s, x) => Math.max(0, Math.min(3, Math.floor(flipFrac(s, x) * 4)));
    const aimCalOf = (s, x) => (S.aimCal && S.aimCal[s + aimZone(s, x)]) || 0;
    function aimRel(s, x) { const st = S.aimB && S.aimB[s + aimZone(s, x)]; return st && st[0] >= 6 ? (st[1] + 1) / (st[0] + 2) : null; }
    B.aimPlan = { L: null, R: null }; B.aimRes = { L: null, R: null }; B.aimGlow = null; let aimReal = null;
    // 5.9.24 — REVERSE AIMING (3 → 2 → 1): 3 = the target of the ball (always shown while there is one above the
    // pink line), 2 = where the straight line from point 1 to the target crosses the pink line, 1 = the point of the
    // flipper that waits for the ball (the planned contact; at the hit, the real one). The bot chooses the shot whose
    // simulated exit crosses the line at point 2 (and then reaches the target): the 3-2 path.
    // 5.9.25: point 3 is the REAL target (painted X, flashing arrow, mission trigger, hot spot learned for the step), never
    // a learned aim point: those are only the direction of past good shots and put X3 beside the trigger, not on it
    const aimTarget = () => {
      if (Array.isArray(S.manualAim) && S.manualAim.length === 2) return S.manualAim[1] < AIM_LINE_Y - 10 ? S.manualAim.slice() : null;
      return passTargets().find(t => t[1] < AIM_LINE_Y - 10) || null;
    };
    const lineAt = (a, b, y = AIM_LINE_Y) => { if (!a || !b || a[1] === b[1]) return null; const u = (a[1] - y) / (a[1] - b[1]); return u < 0 || u > 1 ? null : [a[0] + u * (b[0] - a[0]), y]; };
    // point 1 while no shot is planned: middle of the most reliable zone of the resting flipper (medio-punta at first)
    function aimRest(s) {
      let bz = 2, br = -1;
      for (let z = 0; z < 4; z++) { const st = S.aimB && S.aimB[s + z], r = st && st[0] >= 6 ? (st[1] + 1) / (st[0] + 2) : -1; if (r > br) { br = r; bz = z; } }
      if (br < 0) bz = 2;
      const f = (bz + 0.5) / 4, x = s === 'L' ? zone.L[0] + f * (zone.L[1] - zone.L[0]) : zone.R[1] - f * (zone.R[1] - zone.R[0]);
      return [x, surfY[s](x) - 8];
    }
    const aimCross = (pts, y) => {
      for (let i = 1; i < pts.length; i++) { const a = pts[i - 1], b = pts[i]; if (a[1] > y && b[1] <= y) { const u = (a[1] - y) / (a[1] - b[1]); return { p: [a[0] + u * (b[0] - a[0]), y], i }; } }
      return null;
    };
    // first bounce after index i0: the direction turns more than ~26° within two steps
    const aimBounce = (pts, i0) => {
      for (let i = Math.max(2, i0 + 1); i < pts.length; i++) {
        const a = pts[i - 2], b = pts[i - 1], c = pts[i];
        if (Math.hypot(b[0] - a[0], b[1] - a[1]) < 0.5 || Math.hypot(c[0] - b[0], c[1] - b[1]) < 0.5) continue;
        let d = Math.abs(Math.atan2(c[1] - b[1], c[0] - b[0]) - Math.atan2(b[1] - a[1], b[0] - a[0])); if (d > Math.PI) d = 2 * Math.PI - d;
        if (d > 0.45) { const r = b.slice(); r.i = i - 1; return r; }
      }
      return null;
    };
    // 5.9.25 BANK SHOTS: when the straight line point 1 → target goes through a wall or an obstacle, point 3 becomes the
    // spot of the wall where the ball must bounce to reach the target: the one learned from real shots that got there
    // with a bounce, else the one of the model (straight ray that bounces once off the real walls and reaches the target)
    function aimRay(p, a, T, maxB) {
      let x = p[0], y = p[1], vx = Math.cos(a) * 6, vy = Math.sin(a) * 6, len = 0; const bs = [];
      while (len < 900) {
        x += vx; y += vy; len += 6;
        const dT = Math.hypot(x - T[0], y - T[1]); if (dT <= 22) return { bs, len };
        const h = collideReal(x, y, vx, vy);
        if (h) {
          if (dT < 35) return { bs, len }; // the target's own body
          if (len < 25 || bs.length >= maxB) return null;
          bs.push([h.x, h.y]); x = h.x; y = h.y; const v = Math.hypot(h.vx, h.vy) || 1; vx = h.vx / v * 6; vy = h.vy / v * 6;
        }
        if (x < 60 || x > 510 || y > 620 || y < 0) return null;
      }
      return null;
    }
    const aimBankKey = (s, x, T) => s + aimZone(s, x) + ':' + Math.round(T[0] / 15) + ',' + Math.round(T[1] / 15);
    const aimGoalC = new Map();
    function aimGoal(s, p1) {
      const T = aimTarget(); if (!T || !p1) return null;
      const key = s + Math.round(p1[0] / 6) + ',' + Math.round(p1[1] / 6) + '|' + Math.round(T[0]) + ',' + Math.round(T[1]);
      const c = aimGoalC.get(key); if (c && RD() - c.t < 3000) return c.g;
      let g;
      if (!REAL.ok || aimRay(p1, Math.atan2(T[1] - p1[1], T[0] - p1[0]), T, 0)) g = { p3: T.slice(), T: T.slice(), bank: false };
      else {
        const L = S.aimBank && S.aimBank[aimBankKey(s, p1[0], T)];
        if (L && L[2] >= 1) g = { p3: [L[0] / L[2], L[1] / L[2]], T: T.slice(), bank: 'aprendido' };
        else {
          let best = null;
          for (let a = -Math.PI + 0.12; a < -0.12; a += 0.025) { const r = aimRay(p1, a, T, 1); if (r && r.bs.length === 1 && r.bs[0][1] < AIM_LINE_Y - 10 && (!best || r.len < best.len)) best = { len: r.len, b: r.bs[0] }; }
          g = best ? { p3: best.b, T: T.slice(), bank: 'modelo' } : { p3: T.slice(), T: T.slice(), bank: false };
        }
      }
      if (aimGoalC.size > 300) aimGoalC.clear();
      aimGoalC.set(key, { t: RD(), g }); return g;
    }
    const aimPts = (p1, pts) => { const c = aimCross(pts, AIM_LINE_Y); return { p1, p2: c ? c.p : null, p3: c ? aimBounce(pts, c.i) || (pts.length ? pts[pts.length - 1].slice() : null) : null }; };
    function aimPlanSet(s, h, fired) {
      if (!h || h.late || h.x == null || !h.path) return;
      const p1 = [h.x, h.y], G = aimGoal(s, p1); if (!G) { B.aimPlan[s] = null; return; }
      const m = aimCross([p1, ...h.path], AIM_LINE_Y);
      B.aimPlan[s] = { p1, p2: lineAt(p1, G.p3), p3: G.p3.slice(), T: G.T, bank: G.bank, p2m: m ? m.p : null, t: RD(), fired };
    }
    function aimStart(s, h) {
      if (h && !h.late && h.path) aimPlanSet(s, h, true);
      else if (B.aimPlan[s] && RD() - B.aimPlan[s].t < 1200) B.aimPlan[s].fired = true; // planned while aiming (held ball)
      else { B.aimPlan[s] = null; aimReal = null; return; }
      B.aimPlan[s].t = RD(); aimReal = { s, t0: RD(), pts: [], plan: B.aimPlan[s], p1: null };
    }
    // every exact ball position after the shot: real points 1 (ball turns upwards near the flipper), 2 and 3
    // 5.9.28: bounces of the ball (the direction turns more than ~26° between two exact positions, moving). With the
    // weight judgeB > 0, a shot stops being judged after that many bounces (its time, judgeS, stays as the maximum)
    let bnPrev = null, bnT = 0;
    function bounceTick(nvx, nvy) {
      const v = Math.hypot(nvx, nvy), pv = bnPrev; bnPrev = v > 1 ? [nvx, nvy] : null;
      if (!pv || v <= 1) return;
      let d = Math.abs(Math.atan2(nvy, nvx) - Math.atan2(pv[1], pv[0])); if (d > Math.PI) d = 2 * Math.PI - d;
      const now = RD(); if (d < 0.45 || now - bnT < 60) return;
      // 5.9.30: not during the launch (deployment) and not on the flippers (a flipper touch resets the count, see flipTouch)
      if (B.launchingNow || /Awaiting Deployment/i.test(B.msg || '') || nearFlipper(28)) return;
      bnT = now; B.bounces = (B.bounces || 0) + 1;
      for (const p of pending) if (p.flip && now <= p.judgeAt && now - p.t0 > 150) { // only flipper shots; the hit itself is not one
        p.nb = (p.nb || 0) + 1;
        if (p === (B.jt && B.jt.p)) B.jt.bs.push([B.x, B.y]);
        if (p.nB > 0 && p.nb >= p.nB) { p.judgeAt = now; p.byBounce = true; p.until = Math.max(now, p.t0 + 1000 * Wt().lossNoneS); }
      }
    }
    const nearFlipper = tol => ['L', 'R'].some(s => B.x >= zone[s][0] - 6 && B.x <= zone[s][1] + 6 && Math.abs(surfY[s](B.x) - 8 - B.y) < tol);
    // the ball touches a flipper again (pressed or not): the bounces of the shots being judged start again from 0
    function flipTouch() {
      const now = RD();
      for (const p of pending) if (p.flip && now <= p.judgeAt) p.nb = 0;
      if (B.jt && !B.jt.done) B.jt.bs = [];
    }
    function aimTrack(nvx, nvy) {
      const A = aimReal; if (!A) return;
      const el = RD() - A.t0;
      if (!A.p1) { if (el > 900) { aimReal = null; return; } if (nvy < -1.5 && B.y > 430) { A.p1 = [B.x - nvx, B.y - nvy]; A.pts.push(A.p1.slice()); } else return; }
      A.pts.push([B.x, B.y]);
      const c = aimCross(A.pts, AIM_LINE_Y), T = A.plan.T || A.plan.p3;
      if (c && T) { const d = Math.hypot(B.x - T[0], B.y - T[1]); if (!A.near || d < A.nearD) { A.near = [B.x, B.y]; A.nearD = d; A.nearI = A.pts.length - 1; } }
      const b = c ? aimBounce(A.pts, c.i) : null, reached = A.near && A.nearD <= AIM_TOL[2];
      if (b && !A.b1) A.b1 = b;
      // a bank shot goes on after its first bounce: it ends at the second one
      const bEnd = A.plan.bank && b ? aimBounce(A.pts, b.i + 1) : b;
      const fell = !c && nvy > 1 && A.pts.length > 6; // fell back without reaching the line
      if (reached || (bEnd && A.pts.length - bEnd.i > 4) || fell || el > 2500 || A.pts.length > 160) aimDone(A, c ? c.p : null, A.plan.bank ? A.b1 || null : A.near || b);
    }
    function aimDone(A, p2, p3) {
      aimReal = null;
      const P = A.plan, d = (a, b) => a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : Infinity;
      const reachedT = A.near && A.nearD <= AIM_TOL[2];
      const ds = [d(A.p1, P.p1), d(p2, P.p2), d(p3, P.p3)], ok = ds.every((x, i) => x <= AIM_TOL[i]) && (!P.bank || reachedT);
      // learned bank spot: the ball got to the target after bouncing off a wall (first bounce past the pink line)
      if (reachedT && A.b1 && A.b1.i < A.nearI && P.T && P.p1 && A.b1[1] < AIM_LINE_Y) {
        const K = aimBankKey(A.s, P.p1[0], P.T), AK = S.aimBank || (S.aimBank = {}), v = AK[K] || (AK[K] = [0, 0, 0]);
        v[0] += A.b1[0]; v[1] += A.b1[1]; v[2]++; aimGoalC.clear();
      }
      const res = B.aimRes[A.s] = { p1: A.p1, p2, p3, ok, ds, t: RD(), plan: P };
      const T = S.tot; T['aim' + A.s] = (T['aim' + A.s] || 0) + 1; if (ok) T['aimOk' + A.s] = (T['aimOk' + A.s] || 0) + 1;
      for (let i = 0; i < 3; i++) if (ds[i] <= AIM_TOL[i]) T['aimP' + (i + 1)] = (T['aimP' + (i + 1)] || 0) + 1;
      // learning: success rate of the zone, and the direction error of point 2 corrects the model of that zone
      const zk = A.s + aimZone(A.s, P.p1[0]), AB = S.aimB || (S.aimB = {}), st = AB[zk] || (AB[zk] = [0, 0]);
      st[0]++; if (ok) st[1]++;
      if (A.p1 && p2 && P.p1 && P.p2m) {
        let d = Math.atan2(p2[1] - A.p1[1], p2[0] - A.p1[0]) - Math.atan2(P.p2m[1] - P.p1[1], P.p2m[0] - P.p1[0]); d = Math.atan2(Math.sin(d), Math.cos(d));
        if (Math.abs(d) < 0.6) { const AC = S.aimCal || (S.aimCal = {}); AC[zk] = Math.max(-0.6, Math.min(0.6, (AC[zk] || 0) + 0.08 * d)); }
      }
      dirty = true;
      // 5.9.27: a precise shot is a GRAN ÉXITO only if the mission advances with it (selected, accepted, step done or
      // completed) from the shot until 1.5 s after it ends (the game's message comes a little after the hit)
      if (ok) { B.aimPendGE = { s: A.s, pts: A.pts.slice(), res, t0: A.t0, tEnd: RD() }; aimConfirm(); }
    }
    function aimConfirm() {
      const P = B.aimPendGE; if (!P) return;
      const tA = B.missionAdvT || 0;
      if (tA >= P.t0 && tA <= P.tEnd + 1500) {
        B.aimPendGE = null; P.res.ge = true;
        const T = S.tot; T['aimGE' + P.s] = (T['aimGE' + P.s] || 0) + 1; dirty = true;
        B.aimGlow = { pts: P.pts, s: P.s, t: RD(), res: P.res };
      } else if (RD() > P.tEnd + 1500) B.aimPendGE = null;
    }
    function simStart(s) {
      simWatchP = null; // a new shot replaces the one being watched
      if (B.src !== "memoria" || !B.pred || !B.predFrom) { aimStart(s, null); return; }
      const h = simShot(s, simLat());
      simWatchP = { s, t0: RD(), h, ups: 0, fr: B.predFrom.slice(), lat: simLat() };
      aimStart(s, h);
    }
    function simWatch(nvx, nvy) {
      const W2 = simWatchP; if (!W2) return;
      const el = (RD() - W2.t0) / 16.7 * spd();
      if (el > 30) { simWatchP = null; return; }
      if (nvy < -1.5 && B.y > 430) {
        if (++W2.ups === 1) { W2.tA = el; return; }
        const h = W2.h, rec = { s: W2.s, tA: W2.tA, aA: Math.atan2(nvy, nvx), spA: Math.hypot(nvx, nvy), fr: W2.fr, lat: W2.lat, pos: [B.x, B.y] };
        if (h && !h.late) {
          Object.assign(rec, { tP: h.t, aP: Math.atan2(h.vy, h.vx), spP: Math.hypot(h.vx, h.vy), f: h.f, boost: h.boost });
          // keep learning the angle correction (big misses are other situations: the ball was not really hit)
          let d = rec.aA - rec.aP; d = Math.atan2(Math.sin(d), Math.cos(d));
          if (Math.abs(d) < 1) { simCal()[W2.s] += 0.05 * d; dirty = true; }
        } else rec.miss = h ? "late" : "none";
        B.simLog.push(rec); if (B.simLog.length > 300) B.simLog.shift();
        simWatchP = null;
      }
    }

    let prev = null, lastT = 0, buf = null, geo = null;
    const trace = []; B.drainLog = [];
    const touches = [];
    // lost right after touching both flippers in a row (< 0.6 s between them, drain soon after): a serious mistake
    function doubleTouch(now) {
      const n = touches.length; if (n < 2) return false;
      const [s1, t1] = touches[n - 2], [s2, t2] = touches[n - 1];
      return s1 !== s2 && t2 - t1 < Math.abs(Wt().dblMs) && now - t2 < 3000; // the ball number changes ~1 s after the real drain
    }
    // A shot is judged when its window ends (4 s), unless the ball drained inside the window: then it waits (at most
    // 20 s) for the ball number to change (lost ball) or for the game over (the LAST ball: the number does not change,
    // so before 5.9.1 that drain was never seen and the shot that lost the game was judged as good).
    function expirePending(t) {
      for (let k = pending.length - 1; k >= 0; k--) {
        const p = pending[k];
        if (p.s1 == null && t > p.judgeAt) p.s1 = score(); // points counted up to the judging moment
        if (t <= p.until) continue;
        if (B.goneT && B.goneT <= p.until + 400 && t - p.until < 20000) continue;
        reward(p, false); pending.splice(k, 1);
      }
    }
    // score bonuses (5.9.19): once per game when the score passes 3, 7 and 10 million. Like a rank promotion, it goes to the
    // shots being judged at that moment; if none is, to the next shot.
    const SC_GOALS = [[3e6, 'sc3M'], [7e6, 'sc7M'], [10e6, 'sc10M']];
    function scoreGoals(sc) {
      if (!B.on || G.tainted) return;
      const Wv = Wt(), now = RD();
      SC_GOALS.forEach(([th, k], i) => {
        if (sc < th || (G.scHit || 0) & (1 << i)) return;
        G.scHit = (G.scHit || 0) | (1 << i);
        const v = Wv[k] || 0; if (!v) return;
        const open = pending.filter(p => now <= p.judgeAt);
        if (open.length) for (const p of open) p.bonus = (p.bonus || 0) + v; else B.scCarry = (B.scCarry || 0) + v;
        S.tot.scGoals = S.tot.scGoals || {}; S.tot.scGoals[k] = (S.tot.scGoals[k] || 0) + 1;
      });
    }
    // a ball was lost: final = the last one (game over)
    function ballLost(now, final, replay) { // replay = lost with the extra ball still to come ("Replay Ball")
      const tRef = B.goneT || now; // when it really drained
      // danger map: every cell the ball crossed in the 4 s before the drain counts once towards it
      const seen = new Set(); for (const [c, tc] of recentCells) if (tRef - tc < 4000 && tc <= tRef + 100 && !seen.has(c)) { seen.add(c); S.danger.d[c]++; }
      recentCells.length = 0;
      B.drainLog.push({ t: now, final: final ? 1 : 0, trace: trace.slice() }); if (B.drainLog.length > 40) B.drainLog.shift();
      // only the LAST flipper shot before the drain is to blame; earlier shots in play are judged as if the ball had
      // stayed (they did their job: the ball came back to a flipper). Launches are not flipper shots.
      let lastShot = null; for (const p of pending) if (p.flip && (!lastShot || p.until > lastShot.until)) lastShot = p;
      if (doubleTouch(tRef + 1000)) { // flipper, the other flipper, drain: a serious mistake of that last shot
        S.tot.dblDrains = (S.tot.dblDrains || 0) + 1; if (lastShot) { lastShot.dbl = true; if (lastShot.rec) lastShot.rec.dbl = 1; }
      }
      touches.length = 0; B.touchS = null;
      // game over with less than 1 million: the shots still being judged get the «menos de 1M» penalty (added)
      const low = final && score() < 1e6 ? Wt().scLow || 0 : 0;
      pending.forEach(p => { if (final) p.last = true; if (replay) p.replay = true; if (low) p.low = low; reward(p, p === lastShot || !p.flip, tRef); }); pending.length = 0;
      B.drains++; S.tot.drains++; G.drains++; if (final) S.tot.lastDrains = (S.tot.lastDrains || 0) + 1;
    }
    const hookFn = () => {
      const now = RP(); if (!TB.on && now - lastT < 12) return; // fast mode: called once per game frame
      if (now - lastT < 200) B.fi = 0.9 * B.fi + 0.1 * (now - lastT); // real ms per frame on this PC (60 fps = 16.7)
      lastT = now;
      const mb = memBall();
      // drained (or between balls): the game zeroes the ball object, position AND direction (a ball held in a hole keeps
      // its direction). Since when, in bot time: the shots in play wait for the next ball or the game over.
      if (MEM.ball >= 0) { const f = f32(), i = MEM.ball; const out = !f[i] && !f[i + 1] && !f[i + 3] && !f[i + 4] && !f[i + 5]; B.goneT = out ? (B.goneT || RD()) : 0; }
      let best = null;
      if (mb) { B.src = 'memoria'; best = mb.pos; B.inHole = !mb.pos; B.z = mb.z; }
      else if (TB.on) return; // fast mode: frames are mostly not drawn, so no vision (memory only)
      else { B.src = 'visión'; best = vision(now); if (best === undefined) return; }
      B.holeT = mb && mb.pos ? 0 : (B.holeT || Date.now()); // since when the ball is not rolling (held, or no ball)
      control(best, mb != null);
      TB.botEvery = B.y > 430 || !(mb && mb.pos) ? 1 : 2;
      // which flipper the ball is touching (resting surface or raised), to catch "one flipper, then the other, then drain"
      if (mb && mb.pos) {
        let ts = null;
        for (const s of ["L", "R"]) if (B.x >= zone[s][0] - 6 && B.x <= zone[s][1] + 6 && Math.abs(surfY[s](B.x) - 8 - B.y) < 12) ts = s;
        if (ts && ts !== B.touchS) { B.touchS = ts; touches.push([ts, RD()]); if (touches.length > 6) touches.shift(); }
        if (ts && !B.onFlip) flipTouch(); B.onFlip = !!ts;
      }
      // decision trace (last ~4 s), saved at each lost ball to see why a flipper did not react
      trace.push([Math.round(RD()), Math.round(B.x), Math.round(B.y), +B.vx.toFixed(1), +B.vy.toFixed(1), B.src === "memoria" ? 1 : 0, B.mode, B.L, B.R, B.why]); if (trace.length > 300) trace.shift();
    };
    function vision(now) {
      const CW = cnv.width, CH = cnv.height;
      if (!geo || geo.CW !== CW || geo.CH !== CH) {
        const g = gameGeo(CW, CH), s = g.s;
        geo = { CW, CH, sx: s, sy: s, ox: g.ox, oy: g.oy, x0: Math.round(g.ox + X0 * s), yb: Math.round(g.oy + Y1 * s), rw: Math.round(RW * s), rh: Math.round(RH * s) };
        buf = new Uint8Array(geo.rw * geo.rh * 4); prev = null; B.rect = g.rect;
      }
      const { sx, sy, ox, oy, x0, yb, rw, rh } = geo;
      gl.readPixels(x0, CH - yb, rw, rh, gl.RGBA, gl.UNSIGNED_BYTE, buf);
      if (!prev) { prev = buf.slice(); return undefined; }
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
      return best;
    }
    // Catch more to aim from the held ball (aimx): 73 % of those shots hit the target against 55 % shooting on the fly
    // (5.9 data; part of that is because only slow balls are caught). A learner per flipper and step decides while a
    // target is waiting (xcatch: 0 = the learned catch speed, 1 = catch balls up to speed 4 at least).
    function catchSpeed(s, ck, ci) {
      const v = val(ck, ci);
      if (!targets().length) { B['xK' + s] = null; return v; }
      const xk = ak('xcatch', s, ctx());
      if (B['xK' + s] !== xk) { B['xK' + s] = xk; B['xA' + s] = pick(xk); }
      return B['xA' + s] === 1 ? Math.max(v, 4) : v;
    }
    function control(best, exact) {
      const t = RD();
      B.why = "";
      if (best) {
        const dtf = Math.max(1, (t - (B.seenT || t)) / 16.7) * spd();
        const nvx = (best[0] - B.x) / dtf, nvy = (best[1] - B.y) / dtf, moved = Math.hypot(best[0] - B.x, best[1] - B.y);
        // exact positions need little smoothing; vision is noisy
        const a = exact ? 0.75 : 0.5;
        if (exact && t - B.seenT < 150 && B.prevV) learnMotion(best[0], best[1], B.prevV[0], B.prevV[1], nvx, nvy, dtf);
        B.prevV = exact && t - B.seenT < 150 ? [nvx, nvy] : null;
        if (t - B.seenT < 150) { B.vx = (1 - a) * B.vx + a * nvx; B.vy = (1 - a) * B.vy + a * nvy; } else { B.vx = 0; B.vy = 0; }
        B.x = best[0]; B.y = best[1]; B.seenT = t;
        // no prediction on raised ramps (z well above the table): the 2D model does not apply there
        B.pred = exact && moved > 0.3 && !(B.z > 0.45) ? predict(B.x, B.y, nvx, nvy) : null;
        if (B.pred) B.predFrom = [B.x, B.y, nvx, nvy];
        if (exact) { simWatch(nvx, nvy); aimTrack(nvx, nvy); bounceTick(nvx, nvy); } else bnPrev = null;
        jtTick(exact);
        // memory "sees" a ball at rest too, so "still" means: has not moved (vision only ever sees moving balls)
        if (!exact || moved > 0.6) B.stillSince = t;
        if (exact) trackParts(t); // parts of the game the ball passes (learned triggers, mission target hits)
        const c = cellOf(B.x, B.y);
        if (exact && c !== lastCell) { lastCell = c; S.danger.v[c]++; recentCells.push([c, t]); if (recentCells.length > 200) recentCells.shift(); }
        const passPx = Wt().passPx;
        for (const p of pending) {
          if (t > p.judgeAt) { if (p.s1 == null) p.s1 = score(); continue; } // judged: what happens later is not this shot's
          p.minY = Math.min(p.minY, B.y);
          if (exact) p.danger = Math.max(p.danger, dangerOf(c));
          if (goodSet.has(c)) p.goodHit = true;
          if (B.vy < 0) {
            for (const z of ZONES)
              if (B.x >= z.x[0] && B.x <= z.x[1] && B.y >= z.y[0] && B.y <= z.y[1] && !p.zones.has(z.id)) { p.zones.add(z.id); S.hits[z.id]++; }
            // shot went over a flashing mission arrow = aimed at the mission target
            for (const ar of p.arrows) if (!p.arrowHit && Math.hypot(B.x - ar[0], B.y - ar[1]) < passPx) p.arrowHit = true;
          }
        }
      }
      expirePending(t);

      const speed = Math.hypot(B.vx, B.vy), fresh = t - B.seenT < 120;
      if (B.mode === 'cradle') {
        const s = B.cradleSide;
        // give up the catch when the ball is not really held: it went up, it left this flipper (rolling across to the
        // other one), or it did not settle in 1.5 s of game time. Before, the bot kept this flipper up while the ball
        // rolled onto the other flipper and back, never reacting, and the ball drained (seen in several lost balls)
        const off = B.x < zone[s][0] - 15 || B.x > zone[s][1] + 15;
        if (fresh && (B.y < 500 || off) || t - (B.cradleT || t) > 1500 / spd()) {
          press(s, false); B.mode = 'idle'; if (off) B.cradleLost = (B.cradleLost || 0) + 1; return;
        }
        if (t - B.stillSince > 350 / spd()) {
          const ca = B.catchArm[s];
          if (exact) {
            // exact aim: drop the flipper, let the ball roll towards the tip and hit when it reaches the learned
            // point of the flipper (0 = pivot, 1 = tip); that point sets the angle of the shot
            const k = ak('aimx', s, ctx()), i = pick(k);
            // with a flashing arrow, the hit model can choose the point instead (simx: 0 = learned point, 1 = model)
            let plan = null, sxk = null, sxa = 0;
            if (targets().length && REAL.ok) {
              sxk = ak('simx', s, ctx()); sxa = pick(sxk);
              if (sxa === 1) { const r = simRoll(s); if (r && r.h.dmin < 40) plan = { px: r.px, hitT: r.h.hitT }; }
            }
            B.mode = 'aimx'; B.aimX = { s, k, i, ca, t0: t, plan, sxk, sxa }; press(s, false);
          } else {
            B.mode = 'aim'; press(s, false);
            const k = ak('aim', s, ctx()), i = pick(k);
            botTimeout(() => { shot(s, [[k, i], ca || [null, null]]); B.mode = "idle"; }, (val(k, i) + 40) / spd());
          }
        }
        return;
      }
      if (B.mode === 'aimx') {
        const A = B.aimX, f = flipFrac(A.s, B.x);
        const offA = B.x < zone[A.s][0] - 15 || B.x > zone[A.s][1] + 15;
        if (!fresh || B.y < 470 || B.vy < -1 || offA) { B.mode = 'idle'; return; } // ball left the flipper on its own
        if (A.plan) { // the model's point: press when the ball reaches it
          if ((A.s === 'L' ? B.x >= A.plan.px : B.x <= A.plan.px) || t - A.t0 > 900 / spd()) {
            B.lastFrac = f; B.simAim.held = (B.simAim.held || 0) + 1; shot(A.s, [[A.sxk, 1], A.ca || [null, null]]); B.mode = 'idle';
          }
          return;
        }
        if (f >= val(A.k, A.i) || t - A.t0 > 900 / spd()) {
          B.lastFrac = f; shot(A.s, [[A.k, A.i], A.ca || [null, null], ...(A.sxk && A.sxa === 0 ? [[A.sxk, 0]] : [])]); B.mode = 'idle';
        }
        return;
      }
      if (B.mode === 'aim' || !fresh) return;
      // exact + prediction: decide with the predicted arrival (time and point of the flipper) instead of a straight line
      const cr = exact && B.pred && B.pred.cross;
      if (cr && cr.t * 16.7 < 250) {
        // context = target + which third of the flipper the ball will hit (pivot / middle / tip)
        const s = cr.s, bin = Math.max(0, Math.min(2, flipFrac(s, cr.x) * 3 | 0)), c = [...ctx(), 'c' + bin];
        const lk = ak('plead', s, c), ck = ak('catch', s, ctx());
        if (B['armK' + s] !== lk) { B['arm' + s] = pick(lk); B['armK' + s] = lk; }
        if (B['carmK' + s] !== ck) { B['carm' + s] = pick(ck); B['carmK' + s] = ck; }
        const eta = cr.t * 16.7, comp = Math.max(0, B.fi - 16.7) * 1.5 * spd(), slow = Math.hypot(B.vx, B.vy) < catchSpeed(s, ck, B['carm' + s]);
        B.why = "pred:" + s + ":" + Math.round(eta) + (slow ? ":slow" : "");
        if (slow && eta < 120 && !B[s]) {
          press(s, true); B.mode = 'cradle'; B.cradleSide = s; B.cradleT = t; B.cradles++; S.tot.cradles++; B.stillSince = t;
          B.catchArm[s] = [ck, B['carm' + s]]; B['armK' + s] = B['carmK' + s] = null; return;
        }
        // Aiming with the hit model while a mission arrow flashes. A learner per arrow (sim: 0 = learned timing,
        // 1 = model) decides which works better, so a bad model cannot make the bot worse for long.
        let sk = null, wait = false;
        if (!slow && !B[s] && targets().length && REAL.ok) {
          sk = ak('sim', s, ctx());
          if (B['simK' + s] !== sk) { B['simK' + s] = sk; B['simArm' + s] = pick(sk); }
          if (B['simArm' + s] === 1) {
            const best = simAim(s, cr); B.simAim.tries++;
            const reaches = best && best.h.hitT < Infinity;
            // nothing reaches the target directly and the ball is slow enough to stop: catch it and aim from the
            // held position (the roll down the flipper is then simulated to pick the exact point)
            if (!reaches && Math.hypot(B.vx, B.vy) < 6 && eta < 120) {
              press(s, true); B.mode = 'cradle'; B.cradleSide = s; B.cradleT = t; B.cradles++; S.tot.cradles++; B.stillSince = t;
              B.catchArm[s] = [ck, B['carm' + s]]; B['armK' + s] = B['carmK' + s] = B['simK' + s] = null;
              B.simAim.setups = (B.simAim.setups || 0) + 1; B.why += ':setup'; return;
            }
            if (best && (reaches || best.h.dmin < 60)) {
              B.simAim.last = { k: best.k, dmin: Math.round(best.h.dmin) };
              if (best.k === 0) {
                B.simAim.used++; B.lastFrac = flipFrac(s, cr.x);
                shot(s, [[sk, 1], [ck, B['carm' + s]]]); B['armK' + s] = B['carmK' + s] = B['simK' + s] = null; return;
              }
              B.why += ":wait";               wait = true; // a later moment aims better: wait (the safety net below still protects the ball)
            }
          }
        }
        // learned from losing shots: if the saved shots most like this one (same point and phase of the hit,
        // similar incoming ball) were mostly lost and there is still time, wait a moment for a better contact
        if (!wait && !slow && !B[s] && eta <= val(lk, B['arm' + s]) + comp && REAL.ok && eta > 40) {
          const hn = simShot(s, simLat());
          const rk = hn && !hn.late && hn.x != null ? lossRisk(s, flipFrac(s, hn.x), hn.f, B.vx, B.vy) : null;
          if (rk != null && rk >= (onLastBall() ? 0.5 : 0.7) && winMatch(s, flipFrac(s, hn.x), hn.f, B.vx, B.vy) < 0.5) { wait = true; B.why += ':risky'; B.simAim.risky = (B.simAim.risky || 0) + 1; }
        }
        if (!wait && !slow && !B[s] && eta <= val(lk, B['arm' + s]) + comp) {
          B.lastFrac = flipFrac(s, cr.x);
          shot(s, [[lk, B['arm' + s]], [ck, B['carm' + s]], ...(sk && B['simArm' + s] === 0 ? [[sk, 0]] : [])]);
          B['armK' + s] = B['carmK' + s] = B['simK' + s] = null; return;
        }
        // safety net if the prediction is wrong: the real ball is about to touch a flipper
        for (const s2 of ['L', 'R']) {
          const [a, b] = zone[s2];
          if (B.x >= a && B.x <= b && B.vy > 0.5 && !B[s2] && surfY[s2](B.x) - 8 - B.y < 4) { shot(s2, wait && s2 === s ? [[sk, 1]] : [[null, null]]); B["simK" + s] = null; return; }
        }
        return;
      }
      for (const s of ['L', 'R']) {
        const [a, b] = zone[s]; if (B.x < a || B.x > b || B.y < 470) continue;
        const dist = surfY[s](B.x) - 8 - B.y;
        B.why = "dir:" + s + ":" + Math.round(dist);
        // with exact positions there is no vision lag, so the lead is learned apart ("mlead"), and per third of the
        // flipper (pivot / middle / tip) like the predicted shots: balls reaching the tip were hit too late (5.9: shots
        // at y >= 580, almost all at the tip, lost the ball 36 % of the time and hit the target 6 %)
        const mem = B.src === 'memoria', bin = Math.max(0, Math.min(2, flipFrac(s, B.x) * 3 | 0));
        const lk = ak(mem ? 'mlead' : 'lead', s, mem ? [...ctx(), 'c' + bin] : ctx()), ck = ak('catch', s, ctx());
        if (B['armK' + s] !== lk) { B['arm' + s] = pick(lk); B['armK' + s] = lk; }
        if (B['carmK' + s] !== ck) { B['carm' + s] = pick(ck); B['carmK' + s] = ck; }
        if (B.vy > 0 && speed < catchSpeed(s, ck, B['carm' + s]) && dist < 30 && !B[s]) {
          press(s, true); B.mode = 'cradle'; B.cradleSide = s; B.cradleT = t; B.cradles++; S.tot.cradles++; B.stillSince = t;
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
    let hsWin = 0, hsScanT = 0;
    function hsStruct() {
      const ab = w.__inst.exports.memory.buffer, u8 = new Uint8Array(ab), i32 = new Int32Array(ab), f32 = new Float32Array(ab);
      const isName = p => p > 0 && p < u8.length - 12 && readStr(p) === 'High Scores';
      const valid = a => a > 0 && isName(i32[a >> 2]) && f32[(a >> 2) + 5] > 40 && f32[(a >> 2) + 5] < 3000 && f32[(a >> 2) + 6] > 40 && f32[(a >> 2) + 6] < 3000;
      if (valid(hsWin)) return hsWin;
      hsWin = 0;
      // the full search below takes ~250 ms: until the window has been shown once (after every page load) it found
      // nothing and ran on every tick, slowing the game to ~9 fps. At most once every 2 s.
      // Only when a game over is possible: the end message is shown or the ball is not rolling on the table.
      const now = Date.now(); if (now - hsScanT < 2000) return 0;
      const mb = MEM.ball >= 0 && memBall(), over = isOver(B.msg);
      if (mb && mb.pos && !over) return 0;
      // held in a hole (kickers, hyperspace…) or between two balls is normal play: only after 4 s without a rolling ball
      if (!over && Date.now() - (B.holeT || Date.now()) < 4000) return 0;
      hsScanT = now;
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
    // 5.9.33: the steps of the click go by the bot clock (game frames in fast mode), so the game always sees the pointer
    // over the button for several frames and the press and the release in different frames, however busy the PC is
    function clickAt(x, y) {
      const c = cnv, ev = (t, target) => target.dispatchEvent(new w.MouseEvent(t, { clientX: x, clientY: y, screenX: x, screenY: y, button: 0, buttons: t === 'mouseup' ? 0 : 1, bubbles: true, cancelable: true, view: w }));
      for (let i = 0; i < 4; i++) botTimeout(() => ev('mousemove', c), i * 50);
      botTimeout(() => ev('mousedown', c), 230); botTimeout(() => ev('mouseup', w.document), 350);
    }
    const sleep = ms => new Promise(r => botTimeout(r, ms)); // bot milliseconds (game time / k in fast mode)
    let restarting = false;
    // 5.9.33 (7 Dec 2026: 8 of 9 windows stayed 4 hours at "Fin de partida: empezando otra…"): a failed restart left
    // that message, which was not taken as a game over, so it was never tried again. Now it is retried; from the
    // second try on with the fast mode paused (the game runs and draws every frame, as when it is played by hand); after
    // 4 clicks on "Ok" that do not close the window, F2 is pressed anyway; the game is logged only once.
    async function restartGame(sc) {
      if (restarting) return; restarting = true; B.restartAt = RDr();
      if (!B.overLogged) {
        // the last ball was lost: the shots still waiting are judged now (the one before the drain is the loser)
        if (B.on && !G.tainted) ballLost(RD(), true);
        B.logGame(sc); B.overLogged = true;
      }
      B.msg = 'Fin de partida: empezando otra…';
      const paused = TB.on && (B.restartFailRun || 0) > 0; if (paused) stopFast();
      try {
        await sleep(1500); // let the High Scores window open
        let oks = 0;
        for (let attempt = 0; attempt < 10 && B.on; attempt++) {
          const ok = hsOk();
          if (ok && oks < 4) { clickAt(ok.x, ok.y); await sleep(800); oks++; B.okClicks = (B.okClicks || 0) + 1; continue; } // check again it closed
          tap('F2'); await sleep(2000);
          if (score() === 0) {
            B.msg = 'Nueva partida'; B.goal = []; B.restarts = (B.restarts || 0) + 1; B.restartFailRun = 0; B.overLogged = false;
            lastBall = ballNo(); scoreT = RD(); tries = 0; return;
          }
        }
        B.restartFails = (B.restartFails || 0) + 1; B.restartFailRun = (B.restartFailRun || 0) + 1; scoreT = RD(); // the stall check calls again
      } finally {
        restarting = false;
        if (paused && !TB.on) startFast();
      }
    }
    // only these end-of-game messages trigger a restart (a ball held by a kicker must not end the game)
    // "High Score N" is the last message when the game enters the high-score table, so it also means game over
    const OVER = /Game Over|F2 Starts New Game|Player 1's Score|3D Pinball|High Score [0-9]/;
    const isOver = m => OVER.test(m || '') || /^Fin de partida/.test(m || ''); // the second: a restart that did not work

    // launcher, drains, game over, play time
    let launching = false, launchT = 0, tries = 0, lastBall = ballNo(), lastSc = score(), scoreT = RD(), lastDc = w.__dc, lastTick = RD();
    let stillPos = null, stillT = 0; // where the ball sits and since when (to launch a ball stuck at the start)
    botInterval(() => { // bot time (also checked after every frame in fast mode)
      const now = RD(), dt = now - lastTick; lastTick = now;
      // paused game = nothing advanced since the last tick. In fast mode the game is drawn only 5 times a second, so
      // the drawing counter said "paused" in most ticks: the 5 s fallback launch never came and windows stayed for
      // good at "Awaiting Deployment" (6 Dec 2026, 8 of 9 windows). In fast mode the frames counter is used.
      const prog = TB.on ? TB.frames : w.__dc, paused = prog === lastDc; lastDc = prog;
      if (paused) { scoreT = now; return; }
      // a launch that never finished (an error or a lost timer) must not block the plunger forever
      if (launching && now - launchT > 8000) { launching = false; B.launchStuck = (B.launchStuck || 0) + 1; }
      const bn = ballNo(), sc = score();
      if (!B.on) { scoreT = now; lastBall = bn; lastSc = sc; G.tainted = true; return; } // human play is not counted
      // play time: at most one tick (a hidden tab delays this timer and the first tick back would count the whole
      // absence), and not while the game-over screen / High Scores window is up
      if (!restarting && !OVER.test(B.msg)) { const d = Math.min(dt, 1000); S.tot.playMs += d; G.gameMs += d * spd(); }
      if (bn !== lastBall) {
        if (bn > lastBall) ballLost(now, false);
        lastBall = bn; B.mode = 'idle'; press('L', false); press('R', false);
      }
      expirePending(now); // also here: in fast mode the frame hook does not get that far while there is no ball
      if (sc !== lastSc) { lastSc = sc; scoreT = now; tries = 0; scoreGoals(sc); }
      // a restart that never finished (lost timer) must not block the next ones
      if (restarting && RDr() - (B.restartAt || 0) > 60000) { restarting = false; B.restartStuck = (B.restartStuck || 0) + 1; }
      if (launching || restarting) return;
      // game over confirmed by memory: the High Scores window is open (independent of messages, zoom or window size)
      if (sc > 0 && B.on && hsOk()) { restartGame(sc); return; }
      // exact: the ball is resting in the plunger lane (memory) -> launch right away, no 5 s wait
      if (/Awaiting Deployment/i.test(B.msg || '')) { if (!B.awaitSince) { B.awaitSince = now; B.awaitReal = RDr(); B.awaitBack = false; } } else B.awaitSince = 0;
      const PP = B.plungePend;
      if (PP && ballInPlunger()) { // the ball came back down: too weak, hold longer next time
        B.plungePend = null; B.launchBack = (B.launchBack || 0) + 1; B.awaitBack = true; B.plungeBoost = Math.min(2.5, (B.plungeBoost || 1) * 1.35);
      } else if (PP && (now - PP.t) * spd() > 4000) { // 4 s of GAME time without coming back (slow motion too): it got out
        B.plungePend = null; track([['plunge', PP.i]], false); B.plungeBoost = 1 + ((B.plungeBoost || 1) - 1) * 0.9;
      }
      if (B.on && ballInPlunger()) { if (now - (B.plungerSince || (B.plungerSince = now)) > 400) launch(true); return; }
      B.plungerSince = 0;
      // memory sees the ball ON the table: do not plunge blindly. (If the ball is gone — game over — the timed checks
      // below still run, so a game over is never blocked by this.) Except a ball that has not moved at all for 6 s at
      // the bottom right (the plunger lane, maybe a little off the exact spot): that one is waiting to be launched.
      {
        const mb = MEM.ball >= 0 && memBall();
        if (mb && mb.pos && sc > 0 && !isOver(B.msg)) {
          const p = mb.pos, same = stillPos && Math.hypot(p[0] - stillPos[0], p[1] - stillPos[1]) < 1;
          if (!same) { stillPos = p; stillT = now; }
          const waiting = same && now - stillT > 6000 && p[0] > 430 && p[1] > 450;
          if (waiting) { B.blindLaunches = (B.blindLaunches || 0) + 1; stillT = now; tries++; launch(false); return; }
          scoreT = Math.max(scoreT, now - 4000);
        } else stillPos = null;
      }
      if (now - scoreT > 5000) {
        // game over: frozen score > 0 with an end-of-game message, or plunging does nothing
        if (sc > 0 && isOver(B.msg)) { restartGame(sc); return; }
        if (sc === 0 && tries >= 3) { tries = 0; scoreT = now; tap('F2'); return; } // idle screen: start a game
        if (tries >= 6) { tries = 0; scoreT = now; return; } // ball held somewhere: just wait
        tries++; launch(false);
      }
    }, 300);

    // Plunger. In the game (TPlunger.cpp) the pull-back grows every 25 ms of game time up to full power (~0.8 s), and
    // on release the plunger only pushes the ball during a 25 ms game-time window. At 2x that window is ~12 ms real,
    // shorter than a frame, so the release could be missed and the ball stayed in the lane. So: launch at 1x and
    // restore the speed afterwards, and (with memory) check that the ball really left before learning from it.
    function ballInPlunger() {
      if (MEM.ball < 0) return false;
      const f = f32(), i = MEM.ball;
      return Math.abs(f[i] + 7.02) < 0.2 && f[i + 1] > 10.9 && f[i + 1] < 12.2 && f[i + 6] < 0.8;
    }
    async function launch(exact) {
      launching = true; launchT = RD(); B.launchingNow = true;
      let i = 0, k = 'plunge';
      try {
        const tb = T(); if (!tb[k]) tb[k] = ARMS.plunge.map(() => ({ n: 0, r: 0 }));
        i = pick(k); const sp = w.__speed;
        try {
          if (sp !== 1) w.__setSpeed(1);
          // the plunger is held for ARMS ms of GAME time (at 1× in normal mode; in fast mode bot ms = game ms / k)
          // 5.9.25: plunges that came back down the lane raise the hold (B.plungeBoost, up to 2.5×) until one gets out
          // and "Awaiting Deployment" may never last more than ~5 s: once the ball came back, or 2.5 s after the message
          // appeared (real time), full power (2 s held)
          // (in slow motion a weak plunge takes too long to come back: always full power there; sp = speed before the launch)
          const stuck = sp < 1 || (B.awaitSince && (B.awaitBack || RDr() - B.awaitReal > 2500));
          const hold = stuck ? 2000 : Math.min(2600, ARMS.plunge[i] * (B.plungeBoost || 1));
          if (stuck) B.launchForced = (B.launchForced || 0) + 1; B.launchForcedNow = !!stuck;
          key(" ", "keydown"); await sleep(TB.on ? hold / TB.k : hold); key(" ", "keyup");
          await sleep(TB.on ? 250 / TB.k : 250);
        } finally { if (sp !== 1) w.__setSpeed(sp); }
        B.launches++; S.tot.launches++;
        const out = !exact || !ballInPlunger();
        // with memory the launch is learned only once the ball has really gone up the lane (it did not come back)
        if (out && exact) { B.plungePend = B.launchForcedNow ? null : { i, t: RD() }; tries = 0; }
        else if (out) { track([[k, i]], false); tries = 0; } else { B.launchFails = (B.launchFails || 0) + 1; } // failed: retry, do not learn from it
      } catch (e) { w.__err = 'lanzamiento: ' + String(e).slice(0, 120); key(" ", "keyup"); } // never leave the plunger blocked
      finally { B.plungerSince = 0; scoreT = RD(); launching = false; B.launchingNow = false; }
    }

    w.__setSpeed(+localStorage.getItem('scpb_speed') || 1);
    return {
      allGames, // every game since the last reset (the browser's database), oldest first
      B, S, ZONES, ARMS, score, ballNo, spd, bestIdx, val, ak, tables: T, MEM, ctx, dangerOf, DC, DCOLS, DROWS, cellOf, toggleManual, isManual: c => manualSet.has(c), setCell, isGood: c => goodSet.has(c),
      // the X the user painted to force the aim (null = none)
      setManualAim(p) { S.manualAim = Array.isArray(p) ? p : null; dirty = true; save(); },
      clearManual() { manualSet = new Set(); goodSet = new Set(); S.manualDanger = []; S.manualGood = []; S.tot.goodHits = 0; S.tot.goodShots = 0; MEM.marksVer = (MEM.marksVer || 0) + 1; save(); },
      // reference px -> parent-page client px as one linear transform (x = x0 + rx*kx), computed once per frame:
      // calling refToClient for every cell forced a layout read per call and slowed the game down
      refXform() {
        const CW = cnv.width, CH = cnv.height; if (!CW || !CH) return null;
        const g = gameGeo(CW, CH), cr = cnv.getBoundingClientRect(), fr = w.frameElement ? w.frameElement.getBoundingClientRect() : { left: 0, top: 0 };
        const sx = cr.width / CW, sy = cr.height / CH;
        return { x0: fr.left + cr.left + g.ox * sx, y0: fr.top + cr.top + g.oy * sy, kx: g.s * sx, ky: g.s * sy };
      },
      WC, REAL, predict, mergeDelta, FLIP, FLIP_ARC, AIM_LINE_Y, aimTarget, aimGoal, bncAuto, bncList, stepMed, AIM_ZN, aimRest, lineAt, simHit, simShot, simLat, refToTable, zone, surfY, simRoll, rollPath, lossRisk, learnedTargets, targets, winMatch, triggerTargets, learnedTriggers, missionFor, learnedAim, G: () => G,
      // game over / High Scores window: the overlay hides so it never covers the dialog
      isOver: () => restarting || OVER.test(B.msg),
      // client px of the PARENT page -> reference px (inverse of refToClient)
      clientToRef(px, py) {
        const CW = cnv.width, CH = cnv.height; if (!CW || !CH) return null;
        const g = gameGeo(CW, CH), cr = cnv.getBoundingClientRect(), fr = w.frameElement ? w.frameElement.getBoundingClientRect() : { left: 0, top: 0 };
        return [((px - fr.left - cr.left) * CW / cr.width - g.ox) / g.s, ((py - fr.top - cr.top) * CH / cr.height - g.oy) / g.s];
      },
      // reference px (900x605) -> client px of the PARENT page, for the debug overlay
      refToClient(rx, ry) {
        const CW = cnv.width, CH = cnv.height; if (!CW || !CH) return null;
        const g = gameGeo(CW, CH), cr = cnv.getBoundingClientRect(), fr = w.frameElement ? w.frameElement.getBoundingClientRect() : { left: 0, top: 0 };
        return [fr.left + cr.left + (g.ox + rx * g.s) * cr.width / CW, fr.top + cr.top + (g.oy + ry * g.s) * cr.height / CH];
      },
      setOn(on) {
        B.on = on; localStorage.setItem('scpb_on', on ? '1' : '0'); w.__hook = on ? hookFn : null;
        if (!on) { press('L', false); press('R', false); pending.length = 0; B.mode = 'idle'; G.tainted = true; }
        else if (score() === 0) G.tainted = false; // switched on before the game started: it counts
      },
      // ---- Suite Adanoter (the "Homepage" web): live panel. The launcher reads remote() and passes the web's orders to
      // command(); the bot itself never talks to the web. Contract: docs/integracion-homepage.md (version 1).
      // remote(since): the live state plus the games newer than `since` (an ISO date; '' = from the first), at most 5000
      // per call (more = true: ask again with the last date), so the web keeps the whole history by asking for what is new
      remote(since) {
        const all = allGames(), sn = typeof since === 'string' ? since : '', MAXG = 5000;
        let i = all.length; while (i > 0 && (all[i - 1].t || '') > sn) i--;
        const games = all.slice(i, i + MAXG).map(g => ({ t: g.t, s: g.s, dur: g.dur, ppm: g.ppm, drains: g.drains, style: g.style || null,
          mAcc: g.mAcc || 0, mComp: g.mComp || 0, evV: g.evV || 1, mDone: Array.isArray(g.mDone) ? g.mDone.slice(0, 20) : [],
          mDoneS: Array.isArray(g.mDoneS) ? g.mDoneS.slice(0, 20) : [], tAdv: g.tAdv ?? null }));
        const gname = id => { const z = ZONES.find(q => q.id === id); return z ? z.short : id[0] === 'f' ? 'Flecha ' + id.slice(1).replace(/-/g, '·') : id; };
        const T = S.tot;
        return { v: 1, ver: VERSION, now: new Date().toISOString(), on: B.on, fast: TB.on, fastX: TB.on && TB.fps ? +(TB.fps / 60).toFixed(1) : null,
          speed: spd(), score: score(), ball: ballNo(), rank: B.rank, msg: B.msg || '', goal: ctx().map(gname),
          style: S.cfg.preset, styles: Object.keys(S.cfg.presets), total: Math.max(T.lastDrains || 0, all.length), trainMs: T.playMs || 0,
          games, more: i + MAXG < all.length };
      },
      // command({on, style, speed, fast}): the orders the web may give, nothing else. Everything is checked first and
      // only then applied (a wrong order changes nothing). speed: the panel's speeds; it switches fast mode off.
      command(c) {
        const own = (o, k) => Object.prototype.hasOwnProperty.call(o, k), SPEEDS = [0.25, 0.5, 0.7071, 1, 1.5, 2];
        if (!c || typeof c !== 'object' || Array.isArray(c)) return { ok: false, error: 'orden vacía' };
        const bad = Object.keys(c).filter(k => !['on', 'style', 'speed', 'fast'].includes(k));
        if (bad.length) return { ok: false, error: 'orden desconocida: ' + bad.join(', ').slice(0, 60) };
        if (own(c, 'on') && typeof c.on !== 'boolean') return { ok: false, error: 'on tiene que ser true o false' };
        if (own(c, 'fast') && typeof c.fast !== 'boolean') return { ok: false, error: 'fast tiene que ser true o false' };
        if (own(c, 'style') && !(typeof c.style === 'string' && own(S.cfg.presets, c.style))) return { ok: false, error: 'ese estilo no existe' };
        if (own(c, 'speed') && !SPEEDS.includes(c.speed)) return { ok: false, error: 'velocidad no permitida' };
        if (own(c, 'on')) this.setOn(c.on);
        if (own(c, 'style')) this.setStyle(c.style);
        if (own(c, 'speed')) { if (TB.on) this.setFast(false); this.setSpeed(c.speed); }
        if (own(c, 'fast')) this.setFast(c.fast);
        return { ok: true };
      },
      // ---- play styles = saved weight sets (all share the same training) ----
      presets: () => S.cfg.presets, preset: () => S.cfg.preset, weightsOn: () => S.cfg.weightsOn !== false,
      setStyle(name) { if (S.cfg.presets[name]) { S.cfg.preset = name; save(); } },
      // a new style with the weights in use now (or a copy of the defaults of a base style)
      savePresetAs(name) {
        name = String(name || '').trim().slice(0, 30); if (!name) throw new Error('falta el nombre');
        if (S.cfg.presets[name]) throw new Error('ya hay un estilo con ese nombre');
        const p = curPreset(); S.cfg.presets = Object.assign({}, S.cfg.presets, { [name]: { base: p.base, w: cleanW(Object.assign({}, W_DEFAULT[p.base], p.w), W_DEFAULT[p.base]), off: (p.off || []).slice() } });
        S.cfg.preset = name; save();
      },
      renamePreset(from, to) {
        to = String(to || '').trim().slice(0, 30); const P = S.cfg.presets;
        if (!P[from] || !to) throw new Error('falta el nombre'); if (P[to] && to !== from) throw new Error('ya hay un estilo con ese nombre');
        const out = {}; for (const [k, v] of Object.entries(P)) out[k === from ? to : k] = v; // keeps the order
        S.cfg.presets = out; if (S.cfg.preset === from) S.cfg.preset = to; save();
      },
      deletePreset(name) {
        const P = Object.assign({}, S.cfg.presets); if (!P[name]) return; if (Object.keys(P).length < 2) throw new Error('tiene que quedar al menos un estilo');
        delete P[name]; S.cfg.presets = P; if (S.cfg.preset === name) S.cfg.preset = Object.keys(P)[0]; save();
      },
      // switch: on = the style's weights; off = the default values of its base style (the style is not lost)
      setWeightsOn(on) { S.cfg.weightsOn = !!on; save(); },
      STYLES,
      // weights of the current style: values in use, defaults, and saving them (cleaned: positive, within range)
      weights: () => Wt(), weightDefaults: () => Object.assign({}, W_DEFAULT[curPreset().base] || W_DEFAULT.objetivos),
      weightRange: k => W_RANGE(k), isPenalty: k => W_PENALTY.has(k),
      setWeights(o) {
        const p = curPreset(), d = W_DEFAULT[p.base] || W_DEFAULT.objetivos;
        S.cfg.presets = Object.assign({}, S.cfg.presets, { [S.cfg.preset]: { base: p.base, w: cleanW(Object.keys(o || {}).length ? Object.assign({}, d, o) : d, d), off: Object.keys(o || {}).length ? (p.off || []).slice() : [] } });
        save();
      },
      // one weight on / off in the current style (its value is kept)
      weightOff: k => (curPreset().off || []).includes(k), canOff,
      setWeightOff(k, off) {
        if (!canOff(k)) return; const p = curPreset(), set = new Set(p.off || []); if (off) set.add(k); else set.delete(k);
        S.cfg.presets = Object.assign({}, S.cfg.presets, { [S.cfg.preset]: Object.assign({}, p, { off: [...set] }) }); save();
      },
      // weights file: every saved style (and which one was in use)
      exportWeights() {
        return { app: 'PinbAI', kind: 'pesos', version: VERSION, signV: 2, exported: new Date().toISOString(), preset: S.cfg.preset, presets: S.cfg.presets };
      },
      // accepts a weights file (new: presets; old: one set per base style) or a learning file (its cfg). Styles with the
      // same name are replaced, the others are added; the training is not touched.
      importWeights(f) {
        let P = null;
        if (f && f.kind === 'pesos' && f.presets) P = f.presets;
        else {
          const dd = f && (f.kind === 'pesos' ? null : (f.app === 'PinbAI' ? f.data : f)), cfg = dd && dd.cfg;
          if (cfg && cfg.presets) { P = JSON.parse(JSON.stringify(cfg.presets)); if (cfg.signV !== 2) for (const p of Object.values(P)) signPenalties(p.w || {}); }
          else {
            const all = f && f.kind === 'pesos' ? (f.all || (f.weights ? { [f.style || 'objetivos']: f.weights } : null)) : cfg && cfg.weights;
            // files from before the signed scale (5.9.13 or older): their penalties become negative
            if (all) { P = {}; for (const [st, o] of Object.entries(all)) if (W_DEFAULT[st]) P[STYLE_LABEL[st]] = { base: st, w: signPenalties(Object.assign({}, W_DEFAULT[st], o)) }; }
          }
        }
        if (!P || typeof P !== 'object' || !Object.keys(P).length) throw new Error('el archivo no tiene pesos de PinbAI');
        P = scrub(JSON.parse(JSON.stringify(P)));
        const out = Object.assign({}, S.cfg.presets);
        for (const [name, p] of Object.entries(P)) { const base = W_DEFAULT[p && p.base] ? p.base : 'objetivos'; out[name] = { base, w: cleanW(p && p.w, W_DEFAULT[base]), off: Array.isArray(p && p.off) ? p.off.filter(k => typeof k === 'string') : [] }; }
        S.cfg.presets = out; save();
        return Object.keys(P);
      },
      setSpeed(s) { w.__setSpeed(s); localStorage.setItem('scpb_speed', s); },
      // fast simulation (sim copy): on = the bot drives the game loop without drawing (see startFast)
      setFast(on) { if (on) startFast(); else stopFast(); localStorage.setItem('pinbai_fast', TB.on ? '1' : '0'); return TB.on; },
      // Resets happen in place and are saved at once. (Removing the key and reloading did not work here: the reload
      // drops the injected bot, and an empty local key is refilled from the PinbAI 5.5 copy on the next start.)
      // resetStats: game history and counters only; what the bot learned, marks, walls and danger map stay.
      resetStats() {
        S.games = []; S.acc = {}; S.lastLogged = null; delete S.histFrom;
        S.tot = { shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, playMs: 0, decisions: 0, explore: 0, ev: {} };
        for (const z of ZONES) S.hits[z.id] = 0;
        Object.assign(B, { shots: 0, shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, restarts: 0, okClicks: 0, restartFails: 0, launchFails: 0 });
        newGame(); replaceShared();
      },
      // reset: everything (learning, statistics, marks, danger map, shot log, mission map); the play style is kept
      // The reward weights (⚖️ Pesos) are NOT part of what was learned: they are kept (they have their own reset).
      reset() {
        const cfg = S.cfg; // styles, weights and the switch are settings: kept
        for (const k of Object.keys(S)) delete S[k];
        Object.assign(S, { games: [], bs: {}, hits: {}, acc: {}, cfg, gridDC: DC, manualDanger: [], manualGood: [], shotsV: 6, mapV: 2,
          danger: { v: Array(DCOLS * DROWS).fill(0), d: Array(DCOLS * DROWS).fill(0) },
          grav: { x: 0, y: 0.065, n: 0 } });
        manualSet = new Set(); goodSet = new Set(); MEM.marksVer = (MEM.marksVer || 0) + 1;
        this.resetStats();
      },
      // ---- export / import of everything learned ----
      // the file carries every game (the browser's database), not only the 3000 of the shared learning
      exportData() { return { app: 'PinbAI', version: VERSION, exported: new Date().toISOString(), data: Object.assign({}, S, { games: allGames().slice() }) }; },
      importData(file, mode) {
        // an export ({app, data}) or the launcher's aprendizaje.json (the learning itself)
        const d = file && (file.app === 'PinbAI' ? file.data : (file.games && (file.bs || file.b) ? file : null));
        if (!d || typeof (d.bs || d.b) !== 'object' || !Array.isArray(d.games)) throw new Error('El archivo no es una exportación de PinbAI.');
        const inc = scrub(JSON.parse(JSON.stringify(d)));
        // files from v5.4 or older carry one table set ("b"): it becomes Equilibrado, capped like a local migration
        if (!inc.bs) { inc.bs = { equilibrado: capTables(inc.b, CAP_OLD) }; delete inc.b; }
        inc.games = inc.games.map(g => typeof g === 'number' ? { s: g } : g);
        if (inc.danger || inc.manualDanger || inc.manualGood) migrateGrid(inc); // files saved with the 30 px grid
        if (mode === 'replace') {
          // the learning is replaced; the styles and weights of this browser stay (they are settings, not learning).
          // The training to use is the file's (its table set with the most experience).
          const cfg = S.cfg, inTables = inc.cfg && inc.cfg.tables;
          for (const k of Object.keys(S)) delete S[k];
          Object.assign(S, { games: [], bs: {}, hits: {}, acc: {} }, inc);
          // the file's games are shown (the reset mark set below would hide them): from the file's own last reset
          S.histFrom = inc.histFrom != null ? inc.histFrom : inc.resetAt || '';
          histAdd(S.games); S.games = S.games.slice(-3000);
          S.cfg = Object.assign({}, cfg, { tables: inTables && S.bs[inTables] ? inTables : null });
          if (!S.cfg.tables) { let best = 'objetivos', bn = -1; for (const [st, tb] of Object.entries(S.bs)) { const n = Object.values(tb).reduce((a, arr) => a + arr.reduce((b, s) => b + s.n, 0), 0); if (n > bn) { bn = n; best = st; } } S.cfg.tables = best; }
        } else { // merge: add up the experience of both browsers, style by style, then apply the cap again
          for (const [st, tables] of Object.entries(inc.bs)) {
            const mine = S.bs[st] || (S.bs[st] = {});
            for (const [k, arr] of Object.entries(tables)) {
              if (!mine[k]) { mine[k] = arr; continue; }
              arr.forEach((s, i) => { const m = mine[k][i]; if (m) { m.n += s.n; m.r += s.r; capArm(m, CAP); } });
            }
          }
          for (const [k, v] of Object.entries(inc.hits || {})) S.hits[k] = (S.hits[k] || 0) + v;
          if (inc.danger && inc.danger.v && inc.danger.v.length === S.danger.v.length) inc.danger.v.forEach((v, i) => { S.danger.v[i] += v; S.danger.d[i] += inc.danger.d[i] || 0; });
          if (Array.isArray(inc.manualDanger)) S.manualDanger = [...new Set([...S.manualDanger, ...inc.manualDanger])];
          if (Array.isArray(inc.manualGood)) S.manualGood = [...new Set([...S.manualGood, ...inc.manualGood])];
          for (const [k, a] of Object.entries(inc.acc || {})) { const m = S.acc[k] || (S.acc[k] = { s: 0, h: 0 }); m.s += a.s; m.h += a.h; }
          const seen = new Set(S.games.map(g => g.t + '|' + g.s));
          S.games = S.games.concat(inc.games.filter(g => !seen.has(g.t + '|' + g.s))).sort((a, b) => (a.t || '').localeCompare(b.t || ''));
          histAdd(S.games); S.games = S.games.slice(-3000);
          const it = inc.tot || {};
          for (const k of ['shotsL', 'shotsR', 'cradles', 'launches', 'drains', 'playMs', 'decisions', 'explore']) S.tot[k] += it[k] || 0;
          for (const [k, v] of Object.entries(it.ev || {})) S.tot.ev[k] = (S.tot.ev[k] || 0) + v;
        }
        S.tot = Object.assign({ shotsL: 0, shotsR: 0, cradles: 0, launches: 0, drains: 0, playMs: 0, decisions: 0, explore: 0, ev: {} }, S.tot || {});
        for (const z of ZONES) S.hits[z.id] = S.hits[z.id] || 0;
        S.cfg = Object.assign({ style: 'equilibrado' }, S.cfg || {}); fixAim(S);
        // local-test data that an older file may lack
        if (!(S.danger && S.danger.v && S.danger.v.length === DCOLS * DROWS)) S.danger = { v: Array(DCOLS * DROWS).fill(0), d: Array(DCOLS * DROWS).fill(0) };
        S.grav = S.grav || { x: 0, y: 0.065, n: 0 }; fixEstimates();
        S.manualDanger = Array.isArray(S.manualDanger) ? S.manualDanger : []; manualSet = new Set(S.manualDanger);
        S.manualGood = Array.isArray(S.manualGood) ? S.manualGood : []; goodSet = new Set(S.manualGood);
        if (mode === 'replace') replaceShared(); else save(); // replace: also in the shared learning of the other windows
      },
    };
  }

  // =====================================================================================
  //  PANELS
  // =====================================================================================
  function startPanels(api) {
    const { B, S, ZONES, allGames } = api;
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
#pinbai .inf{display:inline-block;width:15px;height:15px;line-height:14px;border-radius:50%;border:1px solid var(--mut);color:var(--mut);font:italic 700 10px Georgia,serif;text-align:center;cursor:help;margin-right:7px;vertical-align:1px;flex:none}
#pinbai .inf:hover{color:var(--acc);border-color:var(--acc)}
#pinbai .off-banner{background:#2a1424;border:1px solid #5a2a44;color:#ffc2d4;border-radius:10px;padding:8px 10px;margin-bottom:12px}
`;
    const st = doc.createElement('style'); st.id = 'pinbai-style'; st.textContent = css; doc.head.appendChild(st);
    const TABS = [['juego', '🎮 Partida'], ['capas', '🗺️ Capas'], ['scores', '🏆 Puntuaciones'], ['bot', '🧠 Bot'], ['pesos', '⚖️ Pesos'], ['help', '❓ Ayuda']];
    // view state of the tabs (kept between page loads): heat-map layer, how many games the Partida tab measures, page of
    // the Puntuaciones list
    let heatSel = localStorage.getItem('pinbai_heat') || 'off', nFilter = +localStorage.getItem('pinbai_nfilter') || 500, scorePage = 0;
    let sFilter = localStorage.getItem('pinbai_sfilter') == null ? 0 : +localStorage.getItem('pinbai_sfilter'); // Puntuaciones: 0 = todas
    // debug overlay on/off, and what a click on the table paints: 'off' | 'danger' | 'good' | 'erase' (local test)
    let ovOn = localStorage.getItem('pinbai_overlay') !== '0', paintMode = 'off', aimOn = localStorage.getItem('pinbai_aimlayer') !== '0';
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
    // Confirmations: the browser's dialog; if the browser blocks dialogs for this page ("prevent this page from creating
    // more dialogs": confirm() then says no at once, without showing anything, and the button seemed not to work), the
    // same button pressed again within 6 s confirms.
    let armed = { act: '', t: 0 };
    // names (new style, rename): the browser's text box; if dialogs are blocked it says so
    function ask(msg, def) {
      const t0 = performance.now(); let n = null; try { n = w.prompt(msg, def); } catch (e) { n = null; }
      if (n == null && performance.now() - t0 < 60) flash('⚠️ El navegador está bloqueando las ventanas de esta página: cierra la pestaña del juego y vuelve a abrirla (o recarga) para poder escribir el nombre.');
      return n;
    }
    function sure(act, msg) {
      if (armed.act === act && RD() - armed.t < 6000) { armed = { act: '', t: 0 }; return true; }
      const t0 = performance.now(); let ok = false; try { ok = w.confirm(msg); } catch (e) { ok = false; }
      if (ok) return true;
      if (performance.now() - t0 < 60) { armed = { act, t: RD() }; flash('⚠️ ' + msg.replace(/\?$/, '') + ' → pulsa otra vez el mismo botón para confirmar'); }
      return false;
    }

    // ---- export / import ----
    function exportLearning() {
      const blob = new Blob([JSON.stringify(api.exportData(), null, 1)], { type: 'application/json' });
      const a = doc.createElement('a'); a.href = URL.createObjectURL(blob);
      // the version goes in the name (pinbai-v5.8-local-…) so files of different versions are never confused
      // games played (all, from the counters) and hours of training (play time of every window added up)
      const nGames = (S.tot && S.tot.lastDrains) || S.games.length, hours = Math.round(((S.tot && S.tot.playMs) || 0) / 3.6e6);
      a.download = `pinbai-v${VERSION}-${String(nGames).padStart(4, "0")}partidas-${hours}h-aprendizaje-${new Date().toISOString().slice(0, 10)}.json`;
      doc.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 5000);
      flash('Aprendizaje exportado.');
    }
    let importMode = 'merge';
    $('pb-file').addEventListener('change', async e => {
      const f = e.target.files[0]; e.target.value = ''; if (!f) return;
      try {
        const obj = JSON.parse(await f.text());
        if (importMode === 'weights') { const st = api.importWeights(obj); flash(`Pesos importados (${st.join(', ')}): ${f.name}`); }
        else { api.importData(obj, importMode); flash(importMode === 'merge' ? `Importado y combinado: ${f.name}` : `Importado (reemplazado): ${f.name}`); }
      } catch (err) { flash('No se pudo importar: ' + err.message); }
      render();
    });

    // weights tab: each slider moves its number box and the other way round
    root.addEventListener('input', e => {
      const k = e.target.dataset.wr || e.target.dataset.w; if (!k) return;
      const other = root.querySelector(e.target.dataset.wr ? `[data-w="${k}"]` : `[data-wr="${k}"]`); if (other) other.value = e.target.value;
      const sl = root.querySelector(`[data-wr="${k}"]`); if (sl) sl.style.accentColor = +e.target.value < 0 ? '#ff6b8b' : '#5cf2c4';
    });
    root.addEventListener('click', e => {
      const t = e.target.closest('[data-tab]'); if (t) { tab = t.dataset.tab; localStorage.setItem('pinbai_tab', tab); render(); return; }
      const b = e.target.closest('button'); if (!b) return;
      const a = b.dataset.act;
      if (a === 'on') { api.setOn(!B.on); flash(B.on ? 'Bot activado' : 'Bot desactivado: puedes jugar tú (no cuenta en las estadísticas)'); }
      else if (a === 'spd') { if (TB.on) api.setFast(false); api.setSpeed(+b.dataset.v); }
      else if (a === 'fast') flash(api.setFast(!TB.on) ? 'Simulación rápida: el juego se dibuja ' + Math.round(1000 / TB.drawMs) + ' veces por segundo' : 'Simulación rápida desactivada');
      else if (a === 'style') { api.setStyle(b.dataset.v); flash('Estilo: ' + b.textContent); }
      else if (a === 'w-off') { const k = b.dataset.v, off = !api.weightOff(k); api.setWeightOff(k, off); flash((off ? 'Peso desactivado (cuenta 0): ' : 'Peso activado: ') + (W_LABEL[k] || k)); }
      else if (a === 'heat') { heatSel = b.dataset.v; localStorage.setItem('pinbai_heat', heatSel); if (heatSel !== 'off' && !ovOn) flash('Activa «Mostrar la capa» para ver el mapa de calor'); }
      else if (a === 'nfilter') { nFilter = +b.dataset.v; localStorage.setItem('pinbai_nfilter', nFilter); }
      else if (a === 'sfilter') { sFilter = +b.dataset.v; localStorage.setItem('pinbai_sfilter', sFilter); scorePage = 0; }
      else if (a === 'pg') { const v = +b.dataset.v; scorePage = Math.abs(v) > 1 ? (v < 0 ? 0 : 1e9) : scorePage + v; }
      else if (a === 'w-toggle') { api.setWeightsOn(!api.weightsOn()); flash(api.weightsOn() ? 'Pesos del estilo activados' : 'Pesos desactivados: el bot usa los valores por defecto'); }
      else if (a === 'p-save-as' || a === 'p-rename' || a === 'p-delete') {
        try {
          if (a === 'p-save-as') { const n = ask('Nombre del estilo nuevo (copia los pesos actuales):', ''); if (n) { api.savePresetAs(n); flash('Estilo creado: ' + n); } }
          else if (a === 'p-rename') { const n = ask('Nuevo nombre para «' + api.preset() + '»:', api.preset()); if (n && n !== api.preset()) { api.renamePreset(api.preset(), n); flash('Estilo renombrado: ' + n); } }
          else if (sure(a, '¿Borrar el estilo «' + api.preset() + '»? El entrenamiento no se toca.')) { const n = api.preset(); api.deletePreset(n); flash('Estilo borrado: ' + n); }
        } catch (err) { flash('No se pudo: ' + err.message); }
      }
      else if (a === 'w-save') {
        const o = {}; let bad = 0;
        root.querySelectorAll('[data-w]').forEach(i => { const v = parseFloat(String(i.value).replace(',', '.')); if (Number.isFinite(v)) o[i.dataset.w] = v; else bad++; });
        if (o.lossNoneS > 0 && o.lossNoneS < o.lossFullS) { flash('«Sin castigo después de» no puede ser menor que «castigo completo antes de».'); return; }
        api.setWeights(o); flash(bad ? `Pesos guardados (${bad} valores no válidos se ignoraron)` : 'Pesos guardados: se aplican desde el próximo golpe');
      } else if (a === 'w-reset' && sure(a, '¿Volver a los valores por defecto de este estilo?')) { api.setWeights({}); flash('Pesos por defecto: ' + api.preset()); }
      else if (a === 'w-export') {
        const blob = new Blob([JSON.stringify(api.exportWeights(), null, 1)], { type: 'application/json' });
        const el = doc.createElement('a'); el.href = URL.createObjectURL(blob);
        el.download = `pinbai-pesos-v${VERSION}-${String(S.cfg.preset).replace(/[^\w-]+/g, '_')}-${new Date().toISOString().slice(0, 10)}.json`;
        doc.body.appendChild(el); el.click(); el.remove(); setTimeout(() => URL.revokeObjectURL(el.href), 5000);
        flash('Estilos exportados.');
      } else if (a === 'w-import') { importMode = 'weights'; $('pb-file').click(); }
      else if (a === 'export') exportLearning();
      else if (a === 'import-merge' || a === 'import-replace') {
        importMode = a === 'import-merge' ? 'merge' : 'replace';
        if (importMode === 'replace' && !sure('import-replace', 'Se sustituirá todo lo aprendido en este navegador por el archivo. ¿Continuar?')) return;
        $('pb-file').click();
      } else if (a === 'reset-stats' && sure(a, '¿Borrar el historial de partidas y los contadores? Lo aprendido se conserva. No se puede deshacer.')) { api.resetStats(); flash('Estadísticas borradas.'); }
      else if (a === 'reset' && sure(a, '¿Borrar TODO lo aprendido: las estadísticas, las zonas marcadas, el mapa de peligro, los golpes guardados y el mapa de misiones? Los pesos (⚖️ Pesos) y el estilo se conservan. No se puede deshacer.')) { api.reset(); flash('Aprendizaje reiniciado (los pesos se conservan).'); }
      render();
    });

    const fmt = n => (n == null ? '—' : Math.round(n).toLocaleString('es-ES'));
    const pct = (a, b) => b ? Math.round(100 * a / b) : 0;
    // zone id, or 'f308-311' = flashing mission arrows 308 and 311
    const zname = id => { const z = ZONES.find(q => q.id === id); return z ? z.short : id[0] === 'f' ? 'Flecha ' + id.slice(1).replace(/-/g, '·') : id; };
    const goalIcon = new Proxy({ rampa: '🚀', hiper: '🌀', orbita: '🕳️', booster: '🎯', reentrada: '🛰️', bumpers: '💥' }, { get: (o, k) => o[k] || '➜' });
    const esc = s => String(s).replace(/[&<>]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]));
    const dur = ms => { const s = Math.round(ms / 1000), h = s / 3600 | 0, m = (s % 3600) / 60 | 0; return h ? `${h} h ${m} min` : `${m} min ${s % 60} s`; };
    const avgOf = a => a.length ? a.reduce((p, c) => p + c, 0) / a.length : null;
    // 5.9.36: seconds in game time; 5.9.38: shared by every tab
    const fmtS = s => s == null ? '—' : s >= 60 ? Math.floor(s / 60) + ':' + String(Math.round(s % 60)).padStart(2, '0') : (s < 10 ? s.toFixed(1) : Math.round(s)) + ' s';
    // 5.9.38: t1, t2, t3… = seconds each completed mission of a game took (accepted → completed, in order); Ø = their mean
    const tOf = g => Array.isArray(g.mDoneS) ? g.mDoneS.filter(v => v > 0) : [];
    const tTxt = (L, max = 4) => !L.length ? '—' : L.slice(0, max).map((v, i) => `<span class="mut">t${i + 1}</span> ${fmtS(v)}`).join(' · ') +
      (L.length > max ? ' …' : '') + (L.length > 1 ? ` <span class="mut">(Ø ${fmtS(avgOf(L))})</span>` : '');
    // over a list of games: mean of every t, mean t1 / t2 / t3 (with how many games have each) and mean time between advances.
    // Only games of 5.9.36 or later have times.
    function timeStats(L) {
      const timed = L.filter(g => Array.isArray(g.mDoneS)); if (!timed.length) return null;
      const ts = timed.map(tOf), byI = [0, 1, 2].map(i => ts.map(t => t[i]).filter(v => v != null));
      const adv = timed.map(g => g.tAdv).filter(v => v > 0);
      return { n: timed.length, mean: avgOf(ts.flat()), byI: byI.map(avgOf), nI: byI.map(a => a.length), adv: avgOf(adv) };
    }
    // lower is better: green when a < b
    const cmpT = (a, b) => a == null || b == null ? '' : ` <span class="${a < b ? 'good' : a > b ? 'bad' : ''}" style="font-size:11px">(${fmtS(b)} antes)</span>`;
    const STYLE_INFO = { supervivencia: '🛡️ Supervivencia', equilibrado: '⚖️ Equilibrado', eficiencia: '⚡ Eficiencia', objetivos: '🎯 Objetivos' };
    // 5.9.34: every game of the filter (up to 1M; before, only the last 1000). The moving average spans 5 games, or
    // 1/200 of the series when longer (maWin), and over 1200 games both lines are drawn as 1200 points: each point is
    // the mean of its games (the scores line) — an SVG of a million points would freeze the page.
    const maWin = n => Math.max(5, Math.round(n / 200));
    function spark(vals, wdt = 600, hgt = 80) {
      if (vals.length < 2) return '<div class="mut">Aún no hay suficientes partidas.</div>';
      const W = maWin(vals.length), ma = new Array(vals.length); let acc = 0;
      for (let i = 0; i < vals.length; i++) { acc += vals[i]; if (i >= W) acc -= vals[i - W]; ma[i] = acc / Math.min(i + 1, W); }
      const MAXP = 1200, red = arr => { if (arr.length <= MAXP) return arr; const out = [], k = arr.length / MAXP; for (let j = 0; j < MAXP; j++) { const a = Math.floor(j * k), b = Math.max(a + 1, Math.floor((j + 1) * k)); let t = 0; for (let i = a; i < b; i++) t += arr[i]; out.push(t / (b - a)); } return out; };
      const rv = red(vals), rm = red(ma);
      let mx = -Infinity, mn = 0; for (const v of rv) { if (v > mx) mx = v; if (v < mn) mn = v; }
      const sx = wdt / (rv.length - 1), sy = v => hgt - 4 - (v - mn) / ((mx - mn) || 1) * (hgt - 8);
      const line = arr => arr.map((v, i) => `${(i * sx).toFixed(1)},${sy(v).toFixed(1)}`).join(' ');
      const ma2 = rm;
      return `<svg viewBox="0 0 ${wdt} ${hgt}" width="100%" height="${hgt}" preserveAspectRatio="none">
        <polyline points="${line(rv)}" fill="none" stroke="#5cf2c4" stroke-opacity=".45" stroke-width="1.5" vector-effect="non-scaling-stroke"/>
        <polyline points="${line(ma2)}" fill="none" stroke="#7aa2ff" stroke-width="2.5" vector-effect="non-scaling-stroke"/></svg>`;
    }
    const offBanner = () => B.on ? '' : `<div class="off-banner">🤖 Bot desactivado: el juego es tuyo (Z, / y Espacio). Esta partida no cuenta en las estadísticas ni en el aprendizaje.</div>`;

    // ---- 🎮 live game ----
    // t1, t2… of the game being played and the clock of the mission in progress (game time)
    function liveTimes() {
      const g0 = api.G && api.G(); if (!g0 || !B.on) return '<span class="mut">—</span>';
      const L = (g0.doneS || []).filter(v => v > 0), run = g0.accMs != null ? ((g0.gameMs || 0) - g0.accMs) / 1000 : null;
      return (L.length ? tTxt(L, 6) : run == null ? '<span class="mut">ninguna todavía</span>' : '') +
        (run != null ? `${L.length ? ' · ' : ''}<span class="mut">t${L.length + 1} en curso</span> <b>${fmtS(run)}</b>` : '');
    }
    function viewGame() {
      const top3 = memoBox('3', allGames(), 0, '', () => { const t = []; for (const g of allGames()) if (!t.includes(g.s)) { t.push(g.s); t.sort((a, b) => b - a); if (t.length > 3) t.pop(); } return t; });
      const g = api.ctx(), sp = api.spd();
      return offBanner() + `<div class="grid">
        <div class="box"><h4>Marcador</h4>
          <div class="row sp"><div class="score">${fmt(api.score())}</div>
            <div class="num"><div class="mut">Bola</div><div style="font-size:26px;font-weight:800">${api.ballNo()}<span class="mut" style="font-size:14px">/3</span></div></div></div>
          <div class="row" style="margin-top:10px"><span class="mut">Velocidad</span>
            ${[[-2, 0.25], [-1, 0.5], [-0.5, 0.7071]].map(([l, v]) => `<button class="b ${sp === v && !TB.on ? 'sel' : ''}" data-act="spd" data-v="${v}" title="Cámara lenta: el juego va a ×${v === 0.7071 ? '0.71' : v}">${l}</button>`).join('')}
            ${[1, 1.5, 2].map(v => `<button class="b ${sp === v && !TB.on ? 'sel' : ''}" data-act="spd" data-v="${v}">${v}×</button>`).join('')}
            <button class="b ${TB.on ? 'sel' : ''}" data-act="fast" title="Simulación rápida: el bot mueve el juego sin dibujar casi ningún fotograma">⚡ Rápido${TB.on && TB.fps ? ' ×' + (TB.fps / 60).toFixed(1) : ''}</button>
            <span class="b" style="margin-left:auto;cursor:default">🎖️ ${esc(B.rank)}</span></div>
          ${TB.stopReason ? `<div class="note bad">Simulación rápida detenida: ${esc(TB.stopReason)}</div>` : ''}</div>
        <div class="box"><h4>Juego</h4>
          <div class="mut" style="margin-bottom:4px">Mensaje del juego</div><div class="msg">${esc(B.msg || '—')}</div>
          <div class="mut" style="margin:10px 0 4px">Objetivo prioritario</div>
          <div class="goal"><span class="ic">${g.length ? goalIcon[g[0]] : '✨'}</span>
            <div><b>${g.length ? g.map(zname).join(' o ') : 'Libre'}</b><div class="mut" style="font-size:12px">${g.length ? 'La misión activa pide este tiro' : 'Sin misión concreta: cualquier zona puntúa'}</div></div></div>
          <div class="mut" style="margin:10px 0 4px">Tiempos de las misiones de esta partida</div><div>${liveTimes()}</div></div>
        <div class="box"><h4>🏆 Top 3</h4>
          ${top3.length ? top3.map((s, i) => `<div class="medal"><span>${['🥇', '🥈', '🥉'][i]}</span><b>${fmt(s)}</b></div>`).join('') : '<div class="mut">Sin partidas todavía</div>'}
          <h4 style="margin-top:12px">Estilo de juego</h4>
          <div class="row" style="flex-wrap:wrap;gap:6px">${Object.keys(api.presets()).map(n => `<button class="b ${api.preset() === n ? 'sel' : ''}" data-act="style" data-v="${esc(n).replace(/"/g, '&quot;')}">${esc(n)}</button>`).join('')}</div>
          <div class="note">Qué premia el aprendizaje${api.weightsOn() ? '' : ' (<b style="color:#f0b44c">pesos desactivados: valores por defecto</b>)'}. Crear, renombrar y editar estilos: ⚖️ Pesos.</div></div>
        <div class="box full">${filterRow()}</div>
        ${scoreBox(allGames(), nFilter)}
        ${missionBox(allGames(), nFilter)}
      </div>`;
    }

    // ---- 🎯 the measure that matters: missions completed ----
    // The score depends above all on completing missions (5.9 data: 0 → ~415k, 1 → ~1.3M, 2 → ~2.3M), and the median
    // score of 50 games moves ±170k by pure chance. So the bot is measured by missions completed per game and by the
    // conversion (completed / accepted), over the last 200 games. Games before 5.9.1 counted each completion twice.
    const realComp = g => g.evV ? (g.mComp || 0) : (g.mComp || 0) / 2;
    function missionStats(L) {
      const n = L.length; if (!n) return null;
      const comp = L.reduce((a, g) => a + realComp(g), 0), acc = L.reduce((a, g) => a + (g.mAcc || 0), 0);
      const sorted = L.map(g => g.s).sort((a, b) => a - b);
      // variety: different missions completed per game (only games of 5.9.10 or later record the names)
      const named = L.filter(g => Array.isArray(g.mDone)), distinct = named.length ? named.reduce((a, g) => a + new Set(g.mDone).size, 0) / named.length : null;
      return { n, comp: comp / n, conv: acc ? comp / acc : null, any: L.filter(g => realComp(g) > 0).length / n, acc: acc / n, med: sorted[n >> 1], distinct, named: named.length };
    }
    // N = how many of the last games to measure (0 = all the browser keeps); "before" = the N games before those
    // the panel is drawn every 0.5 s: the boxes over many games are kept until a game is added or the filter changes
    const boxMemo = {};
    const memoBox = (id, games, N, extra, f) => { const last = games.length ? games[games.length - 1] : null, k = games.length + '|' + N + '|' + (last ? last.t + last.s : '') + '|' + extra;
      const m = boxMemo[id]; if (m && m.k === k) return m.v; const v = f(); boxMemo[id] = { k, v }; return v; };
    function missionBox(games, N) { return memoBox('m', games, N, '', () => missionBox0(games, N)); }
    function missionBox0(games, N) {
      const cur = missionStats(N ? games.slice(-N) : games), prev = N ? missionStats(games.slice(-2 * N, -N)) : null;
      const newer = missionStats(games.filter(g => g.evV));
      if (!cur) return '';
      const tc = timeStats(N ? games.slice(-N) : games), tp = N ? timeStats(games.slice(-2 * N, -N)) : null;
      const tRows = !tc ? `<div><i>Tiempos (t1 · t2 · t3…)</i><b style="font-size:14px" class="mut">desde 5.9.36</b></div>` :
        `<div><i>Tiempo medio por misión (Ø t)</i><b>${fmtS(tc.mean)}${cmpT(tc.mean, tp && tp.mean)}</b></div>
          <div><i>Medias t1 · t2 · t3</i><b style="font-size:14px">${tc.byI.map((v, i) => `${fmtS(v)}${tc.nI[i] ? ` <span class="mut" style="font-size:11px">(${tc.nI[i]})</span>` : ''}`).join(' · ')}</b></div>
          <div><i>Tiempo medio entre pasos</i><b>${fmtS(tc.adv)}${cmpT(tc.adv, tp && tp.adv)}</b></div>`;
      const pct = x => x == null ? '—' : Math.round(100 * x) + '%';
      const cmp = (a, b, f) => b == null || a == null ? '' : ` <span class="${a > b ? 'good' : a < b ? 'bad' : ''}" style="font-size:11px">(${f(b)} antes)</span>`;
      return `<div class="box full"><h4>🎯 Misiones — la medida que importa <span style="color:#7aa2ff;text-transform:none;letter-spacing:0">— ${N ? 'últimas ' : 'todas las '}${fmt(cur.n)} partidas</span></h4>
        <div class="kv">
          <div><i>Misiones superadas por partida</i><b>${cur.comp.toFixed(2)}${cmp(cur.comp, prev && prev.comp, x => x.toFixed(2))}</b></div>
          <div><i>Conversión (superadas / aceptadas)</i><b>${pct(cur.conv)}${cmp(cur.conv, prev && prev.conv, pct)}</b></div>
          <div><i>Partidas con alguna superada</i><b>${pct(cur.any)}${cmp(cur.any, prev && prev.any, pct)}</b></div>
          <div><i>Aceptadas por partida</i><b>${cur.acc.toFixed(2)}</b></div>
          <div><i>Misiones distintas superadas por partida</i><b>${cur.distinct == null ? '—' : cur.distinct.toFixed(2) + ` <span class="mut" style="font-size:11px">(${cur.named} partidas)</span>`}</b></div>
          <div><i>Mediana de puntos</i><b>${fmt(cur.med)}${cmp(cur.med, prev && prev.med, fmt)}</b></div>
          <div><i>Desde 5.9.1 (conteo corregido)</i><b style="font-size:14px">${newer ? `${newer.n} partidas · ${newer.comp.toFixed(2)}/partida · ${pct(newer.conv)}` : '—'}</b></div>
          ${tRows}</div>
        <div class="note">Para comparar dos versiones o estilos hacen falta ~200 partidas de cada uno: con 50, la mediana de puntos varía ±170k por azar.
          <b>t1, t2, t3</b> = lo que tardó la 1.ª, 2.ª y 3.ª misión superada de cada partida (de aceptada a superada, tiempo de juego); menos es mejor (ver ❓ Ayuda).
          Las partidas anteriores a 5.9.1 contaban cada misión superada dos veces; aquí se dividen entre 2.</div></div>`;
    }
    // points per game over the last N games (0 = all kept in the browser)
    function scoreBox(games, N) { const T = S.tot; return memoBox('s', games, N, (T.lastDrains || 0) + '|' + Math.floor((T.playMs || 0) / 60000), () => scoreBox0(games, N)); }
    function scoreBox0(games, N) {
      const L = N ? games.slice(-N) : games, scores = L.map(g => g.s), T = S.tot;
      const half = Math.floor(scores.length / 2);
      const early = half >= 3 ? avgOf(scores.slice(0, half)) : null, late = half >= 3 ? avgOf(scores.slice(-half)) : null;
      const trend = early ? Math.round(100 * (late - early) / early) : null;
      const sorted = [...scores].sort((a, b) => a - b), median = sorted.length ? sorted[sorted.length >> 1] : null;
      const ppms = L.map(g => g.ppm).filter(Boolean), drains = L.filter(g => g.drains != null);
      return `<div class="box full"><h4>Puntuación por partida <span style="color:#7aa2ff;text-transform:none;letter-spacing:0">— ${N ? 'últimas ' : 'todas las '}${fmt(L.length)} · media móvil de ${maWin(L.length)}</span></h4>
          ${spark(scores)}
          <div class="kv" style="margin-top:10px">
            <div><i>Partidas</i><b>${fmt(L.length)}</b></div><div><i>Media</i><b>${fmt(avgOf(scores))}</b></div><div><i>Mediana</i><b>${fmt(median)}</b></div>
            <div><i>Récord</i><b>${fmt(sorted.length ? sorted[sorted.length - 1] : null)}</b></div><div><i>Pts/min medio</i><b>${fmt(avgOf(ppms))}</b></div>
            <div><i>Tendencia (2ª mitad / 1ª)</i><b class="${trend > 0 ? 'good' : trend < 0 ? 'bad' : ''}">${trend == null ? '—' : (trend > 0 ? '+' : '') + trend + '%'}</b></div>
            <div><i>Bolas por partida</i><b>${drains.length ? avgOf(drains.map(g => g.drains)).toFixed(1) : '—'}</b></div>
            <div><i>Partidas en total (contador)</i><b>${fmt(Math.max(T.lastDrains || 0, games.length))}</b></div><div><i>Tiempo de entrenamiento</i><b style="font-size:14px">${dur(T.playMs)}</b></div></div></div>`;
    }
    // 5.9.34: up to 1M games (before, 1000 at most). The Puntuaciones tab has its own (sFilter) for its lists.
    const N_OPTS = [[50, 'últimas 50'], [100, '100'], [500, '500'], [1000, '1000'], [5000, '5000'], [10000, '10k'], [50000, '50k'], [100000, '100k'], [500000, '500k'], [1000000, '1M'], [0, 'todas']];
    const filterRow = (cur = nFilter, act = 'nfilter', label = 'Medir sobre:') => `<div class="row" style="flex-wrap:wrap;gap:6px"><span class="mut">${label}</span>${N_OPTS
      .map(([v, l]) => `<button class="b ${cur === v ? 'sel' : ''}" data-act="${act}" data-v="${v}">${l}</button>`).join('')}
      <span class="mut" style="font-size:11px">(todas = desde el último reinicio del aprendizaje; también en aprendizaje\\historial-partidas.jsonl)</span></div>`;

    // ---- 🏆 scores ----
    // style of a game: the style name (games before 5.9.14 kept the old style id) and whether its weights were on
    const styleOf = g => { const n = STYLE_INFO[g.style] ? STYLE_INFO[g.style].replace(/^\S+\s/, '') : (g.style || '—'); return g.wOn === false ? n + ' (pesos off)' : n; };
    const when = t => { if (!t) return '—'; const d = new Date(t); return d.toLocaleDateString('es-ES', { day: '2-digit', month: '2-digit' }) + ' ' + d.toLocaleTimeString('es-ES', { hour: '2-digit', minute: '2-digit' }); };
    // weight points of a game: total reward of its shots (5.9.14+), else mean per shot × shots
    const wPts = g => g.rw != null ? g.rw : g.r != null && g.shots ? Math.round(g.r * g.shots) : null;
    function viewScores() {
      const allG = allGames(), from = sFilter ? Math.max(0, allG.length - sFilter) : 0;
      // only the filtered games get their number (#): copying a million games every second would freeze the page
      const games = memoBox('g', allG, sFilter, '', () => allG.slice(from).map((g, i) => ({ ...g, n: from + i + 1 })));
      const PAGE = 50, pages = Math.max(1, Math.ceil(games.length / PAGE)); scorePage = Math.min(Math.max(0, scorePage), pages - 1);
      const page = games.slice(Math.max(0, games.length - (scorePage + 1) * PAGE), games.length - scorePage * PAGE).reverse();
      const head = '<tr><th>#</th><th>Fecha</th><th class="num">Puntos</th><th class="num">Min</th><th>Rango</th><th>Estilo</th><th class="num">Misiones</th><th class="num">Distintas</th><th class="num" title="Tiempo de cada misión superada, en orden (de aceptada a superada) · Ø = media">Tiempos t1 · t2 · t3…</th><th class="num" title="Tiempo medio entre dos avances de misión">Entre pasos</th><th class="num">Puntos de peso</th></tr>';
      const row = x => `<tr><td>${x.n}</td><td style="white-space:nowrap">${when(x.t)}</td><td class="num"><b>${fmt(x.s)}</b></td><td class="num">${x.dur != null && x.dur < 7200 ? (x.dur / 60).toFixed(1) : '—'}</td>
        <td>${esc(x.rank || '—')}</td><td>${esc(styleOf(x))}</td><td class="num">${fmt(realComp(x))}</td><td class="num">${Array.isArray(x.mDone) ? new Set(x.mDone).size : '—'}</td>
        <td class="num" style="white-space:nowrap">${Array.isArray(x.mDoneS) ? tTxt(tOf(x)) : '<span class="mut">—</span>'}</td><td class="num">${x.tAdv > 0 ? fmtS(x.tAdv) : '—'}</td><td class="num">${fmt(wPts(x))}</td></tr>`;
      // best configurations: games grouped by style (at least 5), ordered by missions completed per game
      const best = memoBox('b', allG, sFilter, '', () => {
        const groups = {};
        for (const g of games) (groups[styleOf(g)] || (groups[styleOf(g)] = [])).push(g);
        return Object.entries(groups).filter(([, L]) => L.length >= 5).map(([k, L]) => ({ k, st: missionStats(L), rec: L.reduce((m, g) => g.s > m ? g.s : m, 0), wp: avgOf(L.map(wPts).filter(v => v != null)), ts: timeStats(L) }))
          .sort((a, b) => b.st.comp - a.st.comp);
      });
      const top50 = memoBox('t', games, sFilter, '', () => games.slice().sort((a, b) => b.s - a.s).slice(0, 50));
      const fTxt = sFilter && allG.length > sFilter ? ` · últimas ${fmt(games.length)} de ${fmt(allG.length)}` : '';
      return offBanner() + `<div class="grid">
        <div class="box full"><h4>🏆 Mejores configuraciones (estilos con 5 partidas o más)</h4>
          <div style="overflow-x:auto"><table><tr><th>Estilo</th><th class="num">Partidas</th><th class="num">Misiones / partida</th><th class="num">Distintas</th><th class="num">Conversión</th><th class="num">Mediana puntos</th><th class="num">Récord</th><th class="num" title="Media de t1, t2, t3… de sus partidas">Ø t por misión</th><th class="num">Medias t1 · t2 · t3</th><th class="num">Entre pasos</th><th class="num">Puntos de peso / partida</th></tr>
            ${best.map(b => `<tr><td><b>${esc(b.k)}</b></td><td class="num">${b.st.n}</td><td class="num"><b>${b.st.comp.toFixed(2)}</b></td><td class="num">${b.st.distinct == null ? '—' : b.st.distinct.toFixed(2)}</td>
              <td class="num">${b.st.conv == null ? '—' : Math.round(100 * b.st.conv) + '%'}</td><td class="num">${fmt(b.st.med)}</td><td class="num">${fmt(b.rec)}</td>
              <td class="num">${b.ts ? fmtS(b.ts.mean) : '—'}</td><td class="num" style="white-space:nowrap">${b.ts ? b.ts.byI.map(fmtS).join(' · ') : '—'}</td><td class="num">${b.ts ? fmtS(b.ts.adv) : '—'}</td><td class="num">${fmt(b.wp)}</td></tr>`).join('') || '<tr><td colspan="11" class="mut">Aún no hay 5 partidas de ningún estilo</td></tr>'}</table></div>
          <div class="note">Ordenado por misiones superadas por partida (la medida que importa). Con menos de ~200 partidas por estilo, las diferencias pueden ser azar.
            <b>t1, t2, t3</b> = tiempo de la 1.ª, 2.ª, 3.ª misión superada (menos es mejor; solo partidas desde 5.9.36). «Puntos de peso» = suma de la puntuación que el bot dio a sus golpes en la partida (depende de los pesos del estilo: no compares estilos por ella).</div></div>
        <div class="box full">${filterRow(sFilter, 'sfilter', 'Partidas de las listas:')}</div>
        <div class="box full"><h4>🕒 Todas las partidas <span style="color:#7aa2ff;text-transform:none;letter-spacing:0">— ${games.length ? `${from + games.length - scorePage * PAGE}–${from + Math.max(1, games.length - scorePage * PAGE - PAGE + 1)} de ${fmt(allG.length)}${fTxt}` : 'ninguna'}</span></h4>
          <div class="row" style="gap:6px;margin-bottom:6px"><button class="b" data-act="pg" data-v="-999"${scorePage ? '' : ' disabled'}>⏮ Recientes</button><button class="b" data-act="pg" data-v="-1"${scorePage ? '' : ' disabled'}>◀ Más recientes</button>
            <span class="mut">página ${scorePage + 1} de ${pages}</span><button class="b" data-act="pg" data-v="1"${scorePage < pages - 1 ? '' : ' disabled'}>Más antiguas ▶</button><button class="b" data-act="pg" data-v="999"${scorePage < pages - 1 ? '' : ' disabled'}>Primeras ⏭</button></div>
          <div style="overflow-x:auto"><table>${head}${page.map(row).join('') || '<tr><td colspan="11" class="mut">Sin partidas</td></tr>'}</table></div></div>
        <div class="box full"><h4>🏅 Top 50 <span style="color:#7aa2ff;text-transform:none;letter-spacing:0">— de ${sFilter && allG.length > sFilter ? 'las últimas ' : ''}${fmt(games.length)} partidas</span></h4><div style="overflow-x:auto"><table>${head}${top50.map(row).join('') || '<tr><td colspan="11" class="mut">Sin partidas</td></tr>'}</table></div></div>
      </div>`;
    }

    // ---- 🗺️ layers: what is drawn over the table, the marks the user paints and what the bot learned of each zone ----
    // Steps of the missions the bot has data for (mission map, learned pieces), most data first
    function stepsKnown() {
      const n = {};
      for (const [k, m] of Object.entries(S.map || {})) n[k] = (n[k] || 0) + m.pts.length;
      for (const [k, row] of Object.entries(S.trig || {})) n[k] = (n[k] || 0) + Object.values(row).reduce((a, v) => a + v[1], 0);
      return Object.keys(n).filter(k => n[k] > 0).sort((a, b) => n[b] - n[a]);
    }
    // aiming in 3 points: plan vs what really happened, per flipper
    function aimBox() {
      const T = S.tot, pc = (a, n) => n ? Math.round(100 * a / n) + '%' : '—', n = (T.aimL || 0) + (T.aimR || 0);
      return `<div class="kv" style="margin-top:8px">
          <div><i style="color:#ff5a5a">Flipper izq. · gran éxito (misión avanza)</i><b>${T.aimGEL || 0} <span class="mut" style="font-size:11px">de ${T.aimL || 0} · preciso ${pc(T.aimOkL || 0, T.aimL || 0)}</span></b></div>
          <div><i style="color:#4d8dff">Flipper der. · gran éxito (misión avanza)</i><b>${T.aimGER || 0} <span class="mut" style="font-size:11px">de ${T.aimR || 0} · preciso ${pc(T.aimOkR || 0, T.aimR || 0)}</span></b></div>
          <div><i>Aciertos por punto (1 · 2 · 3)</i><b>${pc(T.aimP1 || 0, n)} · ${pc(T.aimP2 || 0, n)} · ${pc(T.aimP3 || 0, n)}</b></div></div>
        <div style="overflow-x:auto;margin-top:8px"><table><tr><th>Zona del flipper</th><th class="num" style="color:#ff5a5a">Izq. preciso</th><th class="num" style="color:#ff5a5a">corrección</th><th class="num" style="color:#4d8dff">Der. preciso</th><th class="num" style="color:#4d8dff">corrección</th></tr>
          ${api.AIM_ZN.map((z, b) => { const cell = s => { const st = (S.aimB || {})[s + b], c = (S.aimCal || {})[s + b] || 0;
            return `<td class="num">${st && st[0] ? `${pc(st[1], st[0])} <span class="mut" style="font-size:11px">de ${st[0]}</span>` : '—'}</td><td class="num">${c ? (c * 180 / Math.PI).toFixed(1) + '°' : '—'}</td>`; };
            return `<tr><td>${z}</td>${cell('L')}${cell('R')}</tr>`; }).join('')}</table></div>
        <div class="note">Arco discontinuo = zona de efecto de cada flipper (🔴 izquierdo, 🔵 derecho). En cada golpe el bot marca 3 ✕ de su color:
          <b>3</b> = el objetivo de la bola (siempre visible) · <b>2</b> = donde la línea del objetivo al flipper cruza la línea rosa fija ·
          <b>1</b> = el punto del flipper que espera la bola (se fija en el impacto). El bot elige el golpe que hace el trazado 3‑2;
          la rayita vertical es por dónde cruzaría la línea según su modelo. Los ○ pequeños son los puntos reales. Si los 3 coinciden
          (a menos de 18 · 25 px y la bola llega a menos de 30 px del objetivo) es un <b>tiro preciso</b>. Si además la misión avanza
          (se selecciona, se acepta, pasa de paso o se supera) es un <b>gran éxito</b>.
          <br><b>Rastro de oro:</b> solo se ilumina el golpe de éxito, con el que la misión se acepta, avanza o se completa dentro de los N botes (o del tiempo) de Pesos.
          <br><b>El bot aprende de ello:</b> el error de dirección en la línea rosa corrige su modelo de salida en esa zona del flipper (columna «corrección»),
          y al elegir el golpe prefiere las zonas donde sus tiros salen precisos (a partir de 6 golpes medidos).</div>`;
    }
    function viewCapas() {
      const marked = S.manualDanger.length, greens = S.manualGood.length;
      const learnedRed = S.danger.v.filter((v, i) => v >= 5 && !api.isManual(i) && api.dangerOf(i) > 0.25).length;
      const modeBtn = (v, label) => `<button class="b ${paintMode === v ? 'sel' : ''}" data-act="paint" data-v="${v}">${label}</button>`;
      const steps = stepsKnown();
      const heatBtn = (v, label) => `<button class="b ${heatSel === v ? 'sel' : ''}" data-act="heat" data-v="${esc(v).replace(/"/g, '&quot;')}">${esc(label)}</button>`;
      const rows = steps.map(k => {
        const lt = api.learnedTriggers(k), own = api.triggerTargets(k).length, sit = api.learnedTargets(k).length;
        const aimN = Object.keys(S.aim || {}).filter(x => x === k || x.startsWith(k + '#')).reduce((a, x) => a + api.learnedAim(x).length, 0);
        const pts = S.map && S.map[k] ? S.map[k].pts.length : 0;
        return `<tr><td>${k === B.stage ? '▶ ' : ''}${esc(k)}</td><td class="num">${pts}</td><td class="num">${sit}</td><td class="num">${aimN}</td>
          <td style="font-size:11px">${lt.map(l => `<b>${esc(l.k.replace(/^[a-z]_/, ''))}</b> ${Math.round(100 * l.rate)}%`).join(' · ') || '<span class="mut">aún pocas pruebas</span>'}</td></tr>`;
      }).join('');
      return offBanner() + `<div class="grid">
        <div class="box full"><h4>Capa sobre la mesa</h4>
          <label class="row" style="gap:6px;cursor:pointer"><input type="checkbox" data-act="overlay" ${ovOn ? 'checked' : ''}> Mostrar la capa (bola, trayectoria prevista, flechas, objetivos)</label>
          <div class="note">Línea continua = trayectoria prevista de la bola · línea discontinua = salida que el modelo planea para el próximo golpe ·
            🟩 cuadrados = sitios donde avanzó el paso actual · 🔵 círculos = piezas del juego de ese paso.</div>
          <label class="row" style="gap:6px;cursor:pointer;margin-top:10px"><input type="checkbox" data-act="aimlayer" ${aimOn ? 'checked' : ''}> Apuntado en 3 puntos (zona de efecto de cada flipper)</label>
          ${aimBox()}
          <h4 style="margin-top:12px">Mapa de calor</h4>
          <div class="row" style="flex-wrap:wrap;gap:6px">${heatBtn('off', 'Ninguno')}${heatBtn('*', 'Todos los avances')}${heatBtn('@', 'Paso actual')}${steps.slice(0, 10).map(k => heatBtn(k, k.length > 26 ? k.slice(0, 25) + '…' : k)).join('')}</div>
          <div class="note">Dónde avanzó cada paso de las misiones según lo que ha jugado el bot: azul = poco, amarillo, rojo = mucho.
            Los círculos blancos son las piezas del juego que el bot ha aprendido que hacen avanzar ese paso, con su %.</div></div>
        <div class="box full"><h4>Lo que el bot ha aprendido de cada zona</h4>
          <div style="overflow-x:auto"><table><tr><th>Paso de misión</th><th class="num">Puntos</th><th class="num">Sitios</th><th class="num">Tiro</th><th>Piezas que lo hacen avanzar (% de pasos que acaban en avance)</th></tr>
            ${rows || '<tr><td colspan="5" class="mut">Sin datos todavía</td></tr>'}</table></div>
          <div class="note"><b>Puntos</b> = veces que se guardó dónde avanzó (máx. 60) · <b>Sitios</b> = grupos de esos puntos (el bot apunta ahí) ·
            <b>Tiro</b> = direcciones de tiro aprendidas de los golpes que funcionaron · <b>Piezas</b> = piezas del juego por las que pasó la bola
            justo antes de avanzar, solo las que destacan.</div></div>
        <div class="box full"><h4>Marcas</h4>
          <div class="row" style="flex-wrap:wrap;gap:6px"><span class="mut">Pintar:</span>${modeBtn('off', 'No')}${modeBtn('danger', '🟥 Peligro')}${modeBtn('good', '🟩 Premio')}${modeBtn('aim', '❌ Apuntar')}${modeBtn('erase', 'Borrar')}
            <button class="b" data-act="clear-manual" style="margin-left:auto">Quitar todas</button></div>
          <div class="kv" style="margin-top:10px">
            <div><i>🟥 Peligro marcado</i><b>${marked}</b></div><div><i>🟩 Premio marcado</i><b>${greens}</b></div>
            <div><i>Pasos por verde / tiros</i><b>${greens ? `${S.tot.goodHits || 0} / ${S.tot.goodShots || 0}` : '—'}</b></div>
            <div><i>Peligro aprendido</i><b>${learnedRed} celdas</b></div></div>
          <div class="note">Clic o arrastrar sobre la mesa. 🟥 castiga los golpes cuya bola pasa por ahí · 🟩 los premia (peso «celda verde») ·
            ❌ pone LA X (una; otro clic la mueve): el bot apunta ahí siempre hasta que la quites (Borrar + clic en ella).
            ${Array.isArray(S.manualAim) ? `<b style="color:#ff6b6b">X activa en ${S.manualAim.map(v => Math.round(+v) || 0).join(', ')}.</b>` : ''} Mientras pintas, el ratón no llega al juego; las teclas sí.</div></div>
      </div>`;
    }

    // ---- 🧠 bot: technical stats, learning and collected info ----
    function viewBot() {
      const T = S.tot, ev = T.ev, sl = T.shotsL, sr = T.shotsR, stot = sl + sr || 1;
      const maxHit = Math.max(1, ...ZONES.map(z => S.hits[z.id]));
      const learned = Object.values(api.tables()).reduce((a, arr) => a + arr.reduce((p, s) => p + s.n, 0), 0); // current style only
      const bestVal = k => { const i = api.bestIdx(k); return i < 0 ? '—' : api.val(k, i); };
      const goalsSeen = [[], ...Object.keys(S.acc).map(k => k.split('+'))];
      const marked = S.manualDanger.length, greens = S.manualGood.length;
      // shot mix: useful / neutral / losing, per 100 shots (neutral shots are kept 1 in 4 with weight 4)
      const mixW = { W: 0, N: 0, L: 0 }; for (const r of S.shots || []) { if (r.lost == null) continue; mixW[r.lost ? "L" : r.m > 0 ? "W" : "N"] += r.w || 1; }
      const mixT = mixW.W + mixW.N + mixW.L || 1;
      const shotMix = `${Math.round(100 * mixW.W / mixT)} · ${Math.round(100 * mixW.N / mixT)} · ${Math.round(100 * mixW.L / mixT)}`;
      // mission map: shots per game step (from the saved shots) and learned target spots
      // Every count is WEIGHTED: only 1 in 4 neutral shots is saved (weight 4). Counting saved shots one by one (before
      // 5.9.4) showed about twice the real "advance" and "lose" rates (e.g. 40 % / 24 % instead of 18 % / 7 %).
      const tally = key => {
        const o = {};
        for (const r of S.shots || []) {
          const k = key(r); if (k == null || r.lost == null) continue; const wt = r.w || 1;
          const t = o[k] || (o[k] = { n: 0, h: 0, p: 0, l: 0 }); t.n += wt; if (r.hit) t.h += wt; if (r.m > 0) t.p += wt; if (r.lost) t.l += wt;
        }
        return o;
      };
      const stg = tally(r => r.st || null);
      for (const k of Object.keys(S.map || {})) stg[k] = stg[k] || { n: 0, h: 0, p: 0, l: 0 };
      // aim points of a step (the mission-selection step keeps them per target: "step#a_targ13"…)
      const aimKeys = k => Object.keys(S.aim || {}).filter(x => x === k || x.startsWith(k + '#'));
      const cell = (a, n, good) => `<td class="num">${n ? `<b class="${good && pct(a, n) >= 20 ? 'good' : ''}">${pct(a, n)}%</b>` : '—'}</td>`;
      const bncCell = k => { const o = S.bnc && S.bnc[k], h = api.bncList(o); if (!o || !o.n || !h.length) return '<td class="num mut">—</td>';
        const av = h.reduce((a, b) => a + b, 0) / h.length, na = api.bncAuto(k);
        return `<td class="num" title="${o.n} éxitos">${o.min} · ${av.toFixed(1)} (${o.n})${na != null ? ` → <b>${na}</b>` : ''}</td>`; };
      // 5.9.36: usual time of a step (median of its last 40) · best · times done; seconds in game time
      const timeCell = (tbl, k) => { const o = tbl && tbl[k]; if (!o || !Array.isArray(o.ts) || !o.ts.length) return '<td class="num mut">—</td>';
        const h = o.ts.map(x => x[0]), md = h.length >= 3 ? h.slice().sort((a, b) => a - b)[h.length >> 1] : null;
        return `<td class="num" title="${o.n} veces · último ${fmtS(h[h.length - 1])}">${md != null ? '<b>' + fmtS(md) + '</b> · ' : ''}mín ${fmtS(Math.min(...h))} (${o.n})</td>`; };
      // live clocks (game time): this step since the last advance, and the mission since it was accepted
      const g0 = api.G && api.G(), stNow = api.B.stage || '';
      const liveT = g0 && api.B.on ? ` · en este paso: <b>${fmtS(((g0.gameMs || 0) - (g0.advMs || 0)) / 1000)}</b>` +
        (S.stepT && S.stepT[stNow] ? ` (habitual ${fmtS(api.stepMed(stNow))})` : '') +
        (g0.accMs != null ? ` · misión: <b>${fmtS(((g0.gameMs || 0) - g0.accMs) / 1000)}</b>` : '') : '';
      const missionTRows = Object.entries(S.missionT || {}).sort((a, b) => b[1].n - a[1].n).slice(0, 14).map(([k]) =>
        `<tr><td>${esc(k)}</td>${timeCell(S.missionT, k)}</tr>`).join('');
      const missionRows = Object.entries(stg).sort((a, b) => b[1].n - a[1].n).slice(0, 14).map(([k, o]) =>
        `<tr><td>${k === api.B.stage ? '▶ ' : ''}${esc(k)}</td><td class="num">${fmt(o.n)}</td>${cell(o.h, o.n)}${cell(o.p, o.n, true)}${cell(o.l, o.n)}<td class="num">${api.learnedTargets(k).length}</td><td class="num">${aimKeys(k).reduce((a, x) => a + api.learnedAim(x).length, 0)}/${aimKeys(k).reduce((a, x) => a + S.aim[x].pts.length, 0)}</td>${bncCell(k)}${timeCell(S.stepT, k)}` +
        `<td style="font-size:11px">${api.learnedTriggers(k).map(l => `${esc(l.k.replace(/^[a-z]_/, ''))} ${Math.round(100 * l.rate)}%`).join(' · ') || '<span class="mut">—</span>'}</td></tr>`).join('');
      // the arrows that were flashing when the flipper hit: how often the ball went over the aimed spot and how often
      // the shot really advanced a mission (the two differ a lot: 317/319 sit in the central lane)
      const arw = tally(r => r.tg || null);
      const arrowRows = Object.entries(arw).sort((a, b) => b[1].n - a[1].n).slice(0, 8).map(([k, o]) =>
        `<tr><td>${k.split('-').join(' · ')}</td><td class="num">${o.n}</td>${cell(o.h, o.n)}${cell(o.p, o.n, true)}${cell(o.l, o.n)}</tr>`).join('');
      const learnedRed = S.danger.v.filter((v, i) => v >= 5 && !api.isManual(i) && api.dangerOf(i) > 0.25).length;
      const modeBtn = (v, label) => `<button class="b ${paintMode === v ? 'sel' : ''}" data-act="paint" data-v="${v}">${label}</button>`;
      const leadKind = B.src === 'memoria' ? 'mlead' : 'lead';
      return offBanner() + `<div class="grid">
        <div class="box"><h4>Seguimiento de la bola</h4><div class="kv">
          <div><i>Fuente</i><b class="${B.src === 'memoria' ? 'good' : 'bad'}" style="font-size:14px">${B.src || '—'}</b></div>
          <div><i>Posición</i><b style="font-size:14px">${B.inHole ? 'en agujero' : B.src === 'memoria' ? `${B.x | 0}, ${B.y | 0}` : '—'}</b></div>
          <div><i>Flechas</i><b>${api.MEM.arrows.length}/23</b></div></div>
          <table style="margin-top:8px">
            <tr><td class="mut">Flechas parpadeando (objetivo)</td><td class="num"><b>${api.MEM.flashing.map(a => a.id).join(', ') || '—'}</b></td></tr>
            <tr><td class="mut">Golpes: útiles · neutros · pierden la bola (de cada 100)</td><td class="num"><b>${shotMix}</b></td></tr>
            <tr><td class="mut">Bolas perdidas tras tocar los 2 flippers seguidos · capturas abandonadas</td><td class="num"><b>${S.tot.dblDrains || 0} · ${B.cradleLost || 0}</b></td></tr>
            <tr><td class="mut">Archivo de golpes ganadores (no se borra) · repetidos · mejorados</td><td class="num"><b>${(S.best || []).length} · ${(S.best || []).reduce((a, b) => a + (b.k || 1) - 1, 0)} · ${(S.best || []).reduce((a, b) => a + (b.better || 0), 0)}</b></td></tr>
            <tr><td class="mut">Golpes evitados por parecerse a perdedores</td><td class="num"><b>${B.simAim.risky || 0}</b></td></tr>
            <tr><td class="mut">Flecha acertada: modelo / aprendido</td><td class="num"><b>${(S.tot.sim || []).map(x => `${x.h}/${x.s}`).reverse().join(" · ") || "—"}</b></td></tr>
            <tr><td class="mut">Paredes para predecir</td><td class="num"><b>${api.REAL.ok ? `reales del juego (${api.REAL.segs.length} tramos)` : "sin cargar (vuelo recto)"}</b></td></tr>
            <tr><td class="mut">Gravedad medida</td><td class="num"><b>${S.grav.y.toFixed(3)}</b></td></tr>
            <tr><td class="mut">Último punto de golpeo (0 pivote · 1 punta)</td><td class="num"><b>${B.lastFrac != null ? B.lastFrac.toFixed(2) : '—'}</b></td></tr></table></div>
        <div class="box"><h4>Tiros y aprendizaje</h4><div class="kv">
          <div><i>Tiros</i><b>${sl + sr}</b></div><div><i>Atrapadas</i><b>${T.cradles}</b></div><div><i>Lanzamientos</i><b>${T.launches}</b></div></div>
          <div style="margin:12px 0 4px" class="row sp"><span>Izquierda <b>${sl}</b></span><span>Derecha <b>${sr}</b></span></div>
          <div class="split"><div class="l" style="width:${100 * sl / stot}%"></div><div class="r" style="width:${100 * sr / stot}%"></div></div>
          <div class="kv" style="margin-top:12px">
          <div><i>Experiencias</i><b>${fmt(learned)}</b></div><div><i>Decisiones</i><b>${fmt(T.decisions)}</b></div><div><i>Exploración</i><b>${pct(T.explore, T.decisions)}%</b></div></div>
          <div class="row sp" style="margin-top:8px"><span class="mut">Reinicios de partida (récords con «Ok»)</span><b>${B.restarts || 0} (${B.okClicks || 0})${B.restartFails ? ` <span class="bad">(${B.restartFails} fallidos)</span>` : ''}</b></div></div>
        <div class="box full"><h4>Misiones por paso · ahora: ${esc(api.B.stage || 'libre')}${api.B.strategy ? ' · 🛟 ' + esc(api.B.strategy) : ''}</h4>
          <div class="mut" style="margin-bottom:6px">Misión en curso: <b>${esc(api.B.curMission || '—')}</b> · hechas en esta partida: <b>${esc(((api.G && api.G().done) || []).join(', ') || '—')}</b>${liveT}</div>
          <div style="overflow-x:auto"><table><tr><th>Paso del juego</th><th class="num">Golpes</th><th class="num">Pasa</th><th class="num">Avanza</th><th class="num">Pierde</th><th class="num">Sitios</th><th class="num">Tiro</th><th class="num" title="Botes de los golpes de éxito: mínimo · media (éxitos) → N automático">Botes</th><th class="num" title="Tiempo desde el avance anterior hasta este paso: habitual (mediana) · mínimo (veces)">Tiempo</th><th>Piezas aprendidas</th></tr>${missionRows || '<tr><td class="mut">Sin datos todavía</td></tr>'}</table></div>
          <div class="note">Golpes guardados (últimos 2000). <b>Pasa</b> = la bola pasó por un sitio al que apuntaba (no es avanzar) ·
            <b>Avanza</b> = el paso avanzó (lo que cuenta) · <b>Botes</b> = de sus golpes de éxito: mínimo · media (nº de éxitos) → N automático · <b>Tiempo</b> = desde el avance anterior de la partida hasta que avanzó este paso (tiempo de juego): habitual (mediana de las últimas 40) · mínimo (veces); el peso «Rapidez» premia bajar del habitual · <b>Pierde</b> = bola perdida justo después · <b>Sitios / Tiro / Piezas</b>: ver 🗺️ Capas.</div>
          ${missionTRows ? `<h4 style="margin-top:12px">Tiempo por misión (de aceptada a completada)</h4><div style="overflow-x:auto"><table><tr><th>Misión</th><th class="num">Tiempo: habitual · mínimo (veces)</th></tr>${missionTRows}</table></div>` : ''}</div>
        <div class="box"><h4>Flechas que parpadeaban al golpear</h4>
          <div style="overflow-x:auto"><table><tr><th>Flechas</th><th class="num">Golpes</th><th class="num">Pasa</th><th class="num">Avanza</th><th class="num">Pierde</th></tr>${arrowRows || '<tr><td class="mut">Sin datos</td></tr>'}</table></div>
          <div class="note">Las flechas indican el paso, no el sitio: 317 y 319 están en el carril central y la bola pasa sola.</div></div>
        <div class="box"><h4>Zonas por las que sube la bola</h4>
          <table>${ZONES.map(z => `<tr><td style="width:38%">${goalIcon[z.id]} ${z.short}</td><td><div class="bar"><span style="width:${100 * S.hits[z.id] / maxHit}%"></span></div></td><td class="num">${S.hits[z.id]}</td></tr>`).join('')}</table>
          <div class="note">Rectángulos aproximados, una vez por golpe: por dónde va la bola, no aciertos.</div></div>
        <div class="box"><h4>Ajustes aprendidos por objetivo</h4>
          <table><tr><th>Objetivo</th><th class="num">Anticipo I/D</th><th class="num">Apuntar I/D</th><th class="num">Atrapar I/D</th></tr>
          ${goalsSeen.map(gl => `<tr><td>${gl.length ? gl.map(zname).join('/') : 'Libre'}</td><td class="num">${bestVal(api.ak(leadKind, 'L', gl))}/${bestVal(api.ak(leadKind, 'R', gl))}</td><td class="num">${bestVal(api.ak('aimx', 'L', gl))}/${bestVal(api.ak('aimx', 'R', gl))}</td><td class="num">${bestVal(api.ak('catch', 'L', gl))}/${bestVal(api.ak('catch', 'R', gl))}</td></tr>`).join('')}</table>
          <div class="note">Anticipo en ms · Apuntar = punto del flipper (0 pivote, 1 punta) · Atrapar = velocidad máxima.</div>
          <div class="row sp" style="margin-top:6px"><span class="mut">Lanzador preferido</span><b>${bestVal('plunge')} ms</b></div></div>
        <div class="box full"><h4>Eventos del juego</h4><div class="kv" style="grid-template-columns:repeat(auto-fit,minmax(120px,1fr))">
          <div><i>Misiones aceptadas</i><b>${ev.accepted || 0}</b></div><div><i>Misiones superadas</i><b>${ev.completed || 0}</b></div><div><i>Pasos de misión</i><b>${ev.progress || 0}</b></div><div><i>Abortadas</i><b>${ev.aborted || 0}</b></div>
          <div><i>Bolas extra</i><b>${ev.extraBall || 0}</b></div><div><i>Bolas salvadas</i><b>${ev.ballSave || 0}</b></div><div><i>Ascensos</i><b>${ev.promotion || 0}</b></div>
          <div><i>Skill shots</i><b>${ev.skillShot || 0}</b></div><div><i>Jackpots</i><b>${ev.jackpot || 0}</b></div><div><i>Multibola</i><b>${ev.multiball || 0}</b></div>
          <div><i>Tiros reflejo</i><b>${ev.reflex || 0}</b></div><div><i>Multiplicadores</i><b>${ev.multiplier || 0}</b></div><div><i>Agujeros de gusano</i><b>${ev.wormhole || 0}</b></div>
          <div><i>Bonus hiperespacio</i><b>${ev.hyperBonus || 0}</b></div><div><i>Bolas bloqueadas</i><b>${ev.ballLocked || 0}</b></div><div><i>Tilts</i><b class="${ev.tilt ? 'bad' : ''}">${ev.tilt || 0}</b></div></div></div>
        <div class="box full"><h4>Aprendizaje: guardar y cargar</h4>
          <div class="row"><button class="b" data-act="export">⬇️ Exportar</button>
            <button class="b" data-act="import-merge">⬆️ Importar y combinar</button>
            <button class="b" data-act="import-replace">⬆️ Importar y reemplazar</button>
            <button class="b" data-act="reset-stats" style="margin-left:auto">🧹 Borrar estadísticas</button>
            <button class="b" data-act="reset">🗑️ Reiniciar lo aprendido</button></div>
          <div class="note">Archivo pinbai-v${VERSION}-NNNNpartidas-HHh-aprendizaje-FECHA.json (partidas y horas de entrenamiento). Lleva todo lo
            aprendido, las marcas y los mapas. «Combinar» suma su experiencia a la de este navegador; «Reemplazar» la sustituye
            (los estilos y pesos de este navegador se conservan).</div></div>
      </div>`;
    }

    // ---- ❓ help ----
    const gl = rows => `<table class="gl">${rows.map(([k, v]) => `<tr><td>${k}</td><td>${v}</td></tr>`).join('')}</table>`;
    const helpHTML = `<div class="grid">
      <div class="box full"><h4>Las pestañas</h4>${gl([
        ['🎮 Partida', 'Marcador, velocidad (1×–2× o ⚡ simulación rápida), mensaje del juego, estilo de juego activo, y las medidas del bot sobre las últimas 50 / 100 / 500 / 1000 partidas o todas.'],
        ['🗺️ Capas', 'Lo que se dibuja sobre la mesa, el mapa de calor de cada paso de misión, lo que el bot ha aprendido de cada zona y las marcas que pintas (peligro, premio, X de apuntar).'],
        ['🏆 Puntuaciones', 'Las mejores configuraciones (estilos) comparadas, todas las partidas de 50 en 50 con su estilo, misiones, tiempos (t1 · t2 · t3…) y puntos de peso, y el Top 50.'],
        ['🧠 Bot', 'Datos técnicos: seguimiento de la bola, golpes, aprendizaje, misiones por paso, eventos del juego y guardar / cargar lo aprendido.'],
        ['⚖️ Pesos', 'Los estilos de juego y los pesos con los que se puntúa cada golpe. Cada peso tiene un (i) que explica qué hace.']])}</div>
      <div class="box"><h4>Cómo se mide al bot</h4>${gl([
        ['Misiones superadas por partida', 'LA medida: cada misión superada multiplica la puntuación. Se compara con las N partidas anteriores.'],
        ['Conversión', 'Misiones superadas / aceptadas: cuántas de las que empieza termina.'],
        ['Misiones distintas', 'Misiones diferentes superadas en cada partida (el bot prefiere las que aún no ha hecho).'],
        ['Puntos y mediana', 'Varían mucho por azar: con 50 partidas, la mediana se mueve ±170k. Para comparar, ~200 partidas de cada estilo o versión.'],
        ['Puntos de peso', 'Suma de la puntuación que el bot dio a sus golpes en la partida. Depende de los pesos: sirve para ver un estilo, no para comparar estilos.'],
        ['Rango', 'Se cuenta por los ascensos («Promotion to…») de la partida, empezando en Cadet.'],
        ['t1, t2, t3…', 'Lo que tardó cada misión superada en la partida, en orden: t1 la primera, t2 la segunda, t3 la tercera… Cuenta desde que se acepta hasta que se supera, en tiempo de juego (igual a ×1, ×2 o en ⚡ rápido). Menos es mejor. En 🎮 Partida se ven los de la partida en curso (y el tN que va corriendo).'],
        ['Ø (media)', 'Media de los tiempos t de una partida, o de todas las medidas. «Medias t1 · t2 · t3» = media de los t1 de las partidas medidas, de los t2… (entre paréntesis, cuántas partidas llegaron a esa misión).'],
        ['Entre pasos', 'Tiempo medio entre dos avances de misión de la partida (seleccionar, aceptar, pasar de paso o superar). Es lo que premia el peso «Rapidez».'],
        ['Partidas antiguas', 'Las partidas de antes de la 5.9.36 no guardaron tiempos: salen con «—» y no cuentan en las medias.']])}</div>
      <div class="box"><h4>Pesos y estilos de juego</h4>${gl([
        ['Peso', 'Lo que se suma a la puntuación de un golpe cuando pasa algo (misión, paso, bola perdida…), de −1000 a 1000. Positivo = premio; negativo = castigo.'],
        ['Castigos', 'Van en negativo (−20 = resta 20): bola perdida, Replay Ball, última bola, 2 flippers seguidos, mapa de peligro. Si se pierde la bola, sustituyen a lo bueno del golpe.'],
        ['Estilo de juego', 'Un juego de pesos guardado con nombre. Se pueden crear, renombrar, borrar, exportar e importar. Todos comparten el mismo entrenamiento.'],
        ['Interruptor', 'Pesos desactivados = el bot usa los valores por defecto; los tuyos se conservan.'],
        ['Tiempos', 'Lo que hace un golpe se cuenta unos segundos; la bola perdida enseguida es culpa completa del golpe, mucho después no.'],
        ['Exploración', 'Cuánto prueba opciones nuevas (por defecto 5). Muy alta = decide casi al azar y juega peor.']])}</div>
      <div class="box full"><h4>Cómo aprende</h4>${gl([
        ['Decisiones', 'Cuándo golpear, en qué punto del flipper, cuándo atrapar la bola, fuerza del lanzador… Para cada situación prueba opciones, puntúa el golpe con los pesos y se queda con lo que más puntúa (algoritmo UCB1). Cada opción guarda 200 pruebas como máximo: sigue adaptándose.'],
        ['Predicción', 'Con las paredes reales del juego y la gravedad medida, prevé por dónde irá la bola y simula golpes para elegir el que llega antes al objetivo.'],
        ['Misiones', 'Sabe qué misión da cada diana de misión (según el rango) y prefiere las que no ha hecho en la partida. Aprende qué piezas del juego hacen avanzar cada paso y hacia dónde tirar (puntos de tiro de los golpes que funcionaron).'],
        ['Golpes guardados', 'Guarda los últimos 2000 golpes y un archivo de golpes ganadores; evita golpes muy parecidos a otros que perdieron la bola.'],
        ['Varias ventanas', 'En «Entrenar» todas las ventanas suman su experiencia en un aprendizaje compartido.']])}</div>
      <div class="box full"><h4>Dónde se guarda</h4>${gl([
        ['En el navegador', 'Cada 5 s, en el perfil propio de PinbAI. Guarda las últimas 3000 partidas.'],
        ['aprendizaje\aprendizaje.json', 'Cada minuto, mientras la ventana negra del lanzador está abierta.'],
        ['aprendizaje\copias', 'Una copia cada 15 minutos; se conservan las 16 últimas (4 horas).'],
        ['aprendizaje\historial-partidas.jsonl', 'Todas las partidas, una por línea; nunca se borra.'],
        ['Exportar', 'Bot → Guardar y cargar: archivo con partidas y horas de entrenamiento en el nombre, para llevarlo a otro PC.']])}</div>
      <div class="box full"><h4>Eventos del juego</h4>${gl([
        ['Misión aceptada / superada / abortada', '«Mission Accepted», «… Passed / Completed», «Mission Aborted».'],
        ['Bola extra ganada', '«Replay Awarded» o «Extra Ball» (premio). No confundir con «Replay Ball»: sale al PERDER una bola y entrar la extra (castigo).'],
        ['Bola salvada', '«Re-Deploy»: el juego devuelve la bola perdida al principio.'],
        ['Ascenso', '«Promotion to …»: sube de rango al completar misiones; abre misiones de nivel superior.'],
        ['Skill shot · Jackpot · Multibola', 'Lanzamiento justo · premio acumulado · varias bolas a la vez.'],
        ['Tilt', 'Mesa bloqueada por golpearla demasiado; se pierde la bola.']])}</div>
      <div class="box full"><div class="row sp"><a href="${REPO}" target="_blank" rel="noopener">⭐ github.com/claudia-exposito/PinbAI</a><span class="mut">PinbAI v${VERSION}</span></div>
        <div class="note">Creado por claudia-exposito con Claude (Anthropic). 3D Pinball «Space Cadet» © Cinematronics / Maxis / Microsoft · versión web servida por online-pinball.com. Proyecto educativo sin afiliación con ninguno de ellos.</div></div>
    </div>`;

    // ---- ⚖️ reward weights (editable) ----
    // The HTML only depends on the saved values, so the 500 ms refresh does not touch the boxes while typing.
    const W_ROWS = [
      ['Misiones (de un mismo golpe solo cuenta la mayor)', [['compl', 'Misión completada'], ['newMission', '… y además no se había hecho en esta partida (se suma)'], ['step', 'Paso de misión («… Left:», «Roll Flags»)'],
        ['acc', 'Misión aceptada o seleccionada'], ['fewB', 'Golpe de éxito con pocos botes (× 1 − botes / (N + 1); se suma)'],
        ['rapidez', 'Paso de misión más rápido que su tiempo habitual (× (habitual − tiempo) / habitual, de −1 a 1; se suma)']]],
      ['Rango', [['rankUp', 'Subir de rango (Ensign; se suma)'], ['rankMult', '… multiplicador por nivel (Lieutenant = puntos × (1 + mult)…)']]],
      ['Puntuación de la partida', [['sc3M', 'Llegar a 3 millones (se suma)'], ['sc7M', 'Llegar a 7 millones (se suma)'], ['sc10M', 'Llegar a 10 millones (se suma)'],
        ['scLow', 'Acabar la partida con menos de 1 millón (negativo; se suma al castigo de la última bola)']]],
      ['Puntería y juego', [['xb', 'Bola extra ganada («Replay Awarded»)'], ['pass', 'Pasa cerca de un sitio al que apuntaba (flecha, pieza del juego, sitio donde avanzó el paso, X pintada)'], ['passPx', '… «cerca» = a menos de (px)'],
        ['zoneGoal', 'Pasa por la zona que es el objetivo (no se suma a la anterior: cuenta la mayor)'],
        ['z_rampa', 'Otra zona: Rampa'], ['z_hiper', 'Otra zona: Hiper'], ['z_orbita', 'Otra zona: Órbita'], ['z_booster', 'Otra zona: Booster'],
        ['z_reentrada', 'Otra zona: Reentrada'], ['z_bumpers', 'Otra zona: Bumpers'], ['zoneHalf', 'Otras zonas a la mitad si hay objetivo (1 sí · 0 no)'],
        ['green', 'Pasa por una celda verde pintada'], ['pts', 'Puntos (× log₁₀ de los puntos ganados)'], ['up', 'La bola llega a la parte de arriba']]],
      ['Castigos (valores negativos; sustituyen a todo lo anterior)', [['drain', 'Bola perdida'], ['replay', '… y salía la bola extra («Replay Ball»; en total)'], ['lastBall', '… y era la última bola (en total)'],
        ['dbl', '… tras tocar los 2 flippers seguidos (en total)'], ['dblMs', '«Seguidos» = en menos de (ms)'], ['danger', 'Mapa de peligro (× 0 a 1; también si no se pierde)']]],
      ['Tiempos', [['judgeS', 'Lo que hace el golpe se cuenta hasta (s) · 0 = desactivado'], ['judgeB', 'Lo que hace el golpe se cuenta hasta N botes · 0 = desactivado'], ['bAuto', '… N botes automático, aprendido para cada paso (1 sí · 0 no)'], ['lossFullS', 'Bola perdida antes de (s): castigo completo · 0 = desactivado'],
        ['lossNoneS', 'Bola perdida después de (s): sin castigo (entre medias, proporcional) · 0 = desactivado']]],
      ['Aprendizaje', [['ucb', 'Exploración (cuánto prueba opciones menos seguras)']]],
    ];
    // what each weight does, shown when the mouse is over its (i)
    const ZONE_TIP = n => `La bola subió por la zona ${n} (rectángulo aproximado de la mesa) sin que fuera el objetivo de la misión. Premia por dónde va la bola, no un avance. Si lo subes, el bot aprenderá a mandar la bola hacia ahí aunque no sirva para la misión; a 0, la zona deja de importar.`;
    const W_INFO = {
      compl: 'Se da cuando el juego dice que una misión se ha superado («… Passed», «Mission Completed»…) mientras se juzga el golpe. Es lo que más sube la puntuación de la partida (cada misión superada la multiplica). Si es el valor más alto, el bot prioriza los golpes que cierran misiones; si lo bajas por debajo de otros, dejará de buscarlas.',
      newMission: 'Se suma a «Misión completada» cuando esa misión no se había completado aún en esta partida. Empuja al bot a hacer misiones distintas en vez de repetir la misma: más rango y misiones de nivel superior (dan más puntos). Además, al seleccionar misión el bot apunta a la diana que da una misión aún no hecha (la diana decide la misión). A 0 no hay premio extra, pero la selección sigue prefiriendo misiones nuevas.',
      step: 'Cada vez que avanza un paso de la misión activa («… Left:», «Roll Flags»). Es la señal de progreso real más frecuente: guía al bot paso a paso hasta completar la misión. Si es bajo, el bot aprende más de otras cosas (pasar por sitios, zonas) que de avanzar.',
      acc: 'Al seleccionar una misión (dianas de misión) o aceptarla (rampa de lanzamiento). Es el primer paso de cada misión: si es bajo, el bot tarda en empezar misiones; si es muy alto, puede preferir aceptar misiones a terminarlas.',
      xb: 'Al GANAR una bola extra («Replay Awarded» / «Extra Ball»): una bola más es más tiempo para hacer misiones. No confundir con «Replay Ball», que sale cuando PIERDES una bola y entra la extra: eso es un castigo (ver Castigos).',
      rankUp: 'Se suma cuando el juego anuncia un ascenso de rango («Promotion to…»). Es progresivo: subir a Ensign vale estos puntos; los siguientes rangos valen puntos × (1 + (nivel − 1) × multiplicador). Con 100 y multiplicador 1: Ensign 100, Lieutenant 200, Captain 300… Subir de rango abre misiones de nivel superior, que dan más puntos.',
      rankMult: 'Cuánto más vale cada rango siguiente. 1 = Lieutenant el doble que Ensign, Captain el triple… 0 = todos los rangos valen lo mismo.',
      sc3M: 'Bonificación, una vez por partida, cuando el marcador pasa de 3 millones. Se da al golpe que se estaba juzgando en ese momento (o al siguiente). Ojo: el golpe que cruza la cifra no es necesariamente el que la ganó; lo que de verdad sube el marcador son las misiones. Úsalo como premio extra, no en lugar de «Misión completada».',
      sc7M: 'Como la de 3 millones, al pasar de 7 millones. Se suma a la anterior (una partida de 8M recibe las dos).',
      sc10M: 'Como las anteriores, al pasar de 10 millones. Se suma a las de 3M y 7M.',
      scLow: 'Valor NEGATIVO. Si la partida termina con menos de 1 millón, los últimos golpes (los que aún se juzgaban al perder la última bola) reciben esto ADEMÁS del castigo de última bola. Castiga partidas cortas y pobres; no puede saber qué golpe anterior tuvo la culpa, así que pesa sobre el final.',
      replay: 'La bola se perdió y salió la bola extra que había («Replay Ball»): sigues jugando, pero has gastado la bola extra. Castigo para el último golpe antes de perderla, en lugar de «Bola perdida». Valor negativo.',
      pass: 'La bola pasó cerca (ver distancia abajo) de un sitio al que apuntaba: flecha que parpadea, pieza del juego del paso actual, sitio donde avanzó ese paso o la X pintada. NO cuenta los puntos de tiro aprendidos (son solo la dirección de golpes que funcionaron: premiarlos hacía que el bot repitiera esa dirección por el premio). Pasar no es avanzar: si es mayor que «Paso de misión», el bot aprende a «pasar por ahí» aunque la misión no avance.',
      passPx: 'Distancia en píxeles para contar que la bola pasó «cerca» de un sitio. Más pequeña = más exigente: cuentan menos golpes y más precisos. Más grande = se premian más golpes por casualidad.',
      zoneGoal: 'La bola subió por la zona que pide el mensaje de la misión (por ejemplo «Launches Left» → rampa). No se suma con «Pasa cerca»: si pasan las dos cosas, cuenta la mayor.',
      z_rampa: ZONE_TIP('Rampa'), z_hiper: ZONE_TIP('Hiper'), z_orbita: ZONE_TIP('Órbita'), z_booster: ZONE_TIP('Booster'), z_reentrada: ZONE_TIP('Reentrada'), z_bumpers: ZONE_TIP('Bumpers'),
      zoneHalf: '1 = las zonas que no son el objetivo valen la mitad mientras hay un objetivo de misión, para que no distraigan. 0 = valen siempre lo mismo.',
      green: 'La bola pasó por una celda que pintaste en verde en la mesa. Solo premia: no cambia dónde apunta el bot en el siguiente golpe; aprende poco a poco a repetir lo que llevó ahí. Si es mayor que «Paso de misión», preferirá tus celdas a las misiones. Lo aprendido se queda aunque borres las celdas.',
      pts: 'Se multiplica por el logaritmo de los puntos ganados mientras se juzga el golpe (10.000 puntos → ×4; 100.000 → ×5). Con valores bajos apenas pesa: los puntos llegan solos al hacer misiones. Alto = el bot busca bumpers y sitios que dan muchos puntos.',
      up: 'La bola llegó a la parte de arriba de la mesa. Premia golpes largos, que alejan la bola de los flippers y llegan a rampas y carriles. Alto = el bot busca golpes fuertes hacia arriba aunque no apunten a nada.',
      drain: 'Valor NEGATIVO (−20 = resta 20). El último golpe antes de perder la bola recibe esto EN LUGAR de todo lo demás (si se perdió pronto, ver Tiempos). Más negativo = juega más seguro: atrapa más la bola y arriesga menos. En positivo, el bot aprendería a perder bolas.',
      lastBall: 'Igual que «Bola perdida» pero cuando era la última bola (fin de la partida). Es el total, no se suma al anterior. Valor negativo.',
      dbl: 'La bola tocó un flipper, luego el otro (en menos del tiempo de abajo) y se perdió: error grave del último golpe. Es el total; si además era la última bola, cuenta este. Valor negativo.',
      dblMs: 'Tiempo máximo entre tocar un flipper y el otro para considerarlo «seguidos» en el castigo anterior.',
      danger: 'Valor negativo, multiplicado por lo peligrosa (de 0 a 1) que es la celda más peligrosa que cruzó la bola tras el golpe: mapa aprendido de dónde se pierden bolas y celdas rojas pintadas. Se aplica aunque no se pierda la bola: aleja al bot de las zonas de riesgo.',
      judgeB: 'Lo que hace el golpe se cuenta hasta que la bola ha rebotado este número de veces (paredes, bumpers, dianas…; el golpe del flipper no cuenta). Con segundos y botes a la vez, manda lo que llegue antes. 0 = desactivado: solo cuenta el tiempo. No cuentan los botes del lanzamiento (Awaiting Deployment) ni los del flipper, y si la bola vuelve a tocar un flipper (pulsado o no) la cuenta vuelve a 0. Con la capa Apuntado, solo los golpes de éxito (dentro de estos N botes la misión se acepta, avanza o se completa) iluminan su rastro en oro, con los botes numerados. El castigo por bola perdida sigue yendo por tiempo.',
      bAuto: '1 = el bot elige el número de botes de cada golpe según el paso de misión en curso: los botes que necesitaron el 80 % de sus golpes de éxito en ese paso, + 2 de margen (de 1 a 30). Hasta tener 3 éxitos en un paso usa el N de arriba (8 si está a 0). Lo aprendido se ve en 🧠 Bot · Misiones por paso, columna Botes. 0 = usa siempre el N de arriba.',
      rapidez: 'Premia gastar menos tiempo en cada paso de misión. Al avanzar un paso, compara lo que ha tardado desde el avance anterior (en tiempo de juego, igual a ×1, ×2 o en rápido) con su tiempo habitual (la mediana de sus últimas 40 veces; hace falta haberlo hecho 3 veces): × (habitual − tiempo) / habitual, de −1 a 1. Más rápido que lo habitual suma hasta el valor entero; más lento resta hasta el valor entero. Se ve en 🧠 Bot · Misiones por paso, columna Tiempo. 0 = el tiempo no importa.',
      fewB: 'Se suma cuando el golpe es de éxito (la misión se acepta, avanza o se completa dentro de sus botes): el valor entero con 0 botes, y menos cuantos más botes necesitó (× 1 − botes / (N + 1); sin límite de botes, N = 20). Así el bot aprende el tiro más directo para cada objetivo. 0 = no importa cuántos botes.',
      judgeS: 'Lo que hace el golpe (misiones, sitios, zonas, puntos, celdas verdes) se cuenta hasta estos segundos después. Más largo = se atribuyen al golpe cosas que hicieron golpes posteriores; más corto = se pierden efectos que tardan (rampas largas, agujeros). 0 = desactivado: solo cuentan los botes (como mucho 60 s); si los botes también están a 0, se usan 4 s.',
      lossFullS: 'Si la bola se pierde antes de estos segundos tras el golpe, el golpe recibe el castigo completo y no cuenta nada de lo bueno que hizo. 0 = desactivado: no hay tramo de castigo completo, el castigo baja desde el primer momento hasta «sin castigo».',
      lossNoneS: 'Si la bola se pierde después de estos segundos, el golpe no recibe castigo (la bola siguió jugando). Entre los dos tiempos el castigo es proporcional. El golpe espera hasta este tiempo antes de puntuarse. 0 = desactivado: perder la bola no castiga nunca al golpe.',
      ucb: 'Cuánto prueba el bot opciones con poca experiencia en lugar de la mejor que conoce (por defecto 5). Va en proporción al tamaño de las puntuaciones: si subes mucho los pesos y no esto, deja de probar cosas nuevas; si es demasiado alto (100 en tus pruebas del 3 dic) el bot decide casi al azar (65 % de las decisiones) y empeora.',
    };
    const attr = s => esc(s).replace(/"/g, '&quot;');
    const W_LABEL = Object.fromEntries(W_ROWS.flatMap(([, rows]) => rows));
    function viewWeights() {
      const on = api.weightsOn(), cur = api.weights(), def = api.weightDefaults(), P = api.presets(), name = api.preset();
      const saved = Object.assign({}, def, (P[name] && P[name].w) || {}); // the style's own values (shown even when switched off)
      const box = 'background:#0d1424;color:#e6edf7;border-radius:4px;padding:2px 6px;text-align:right';
      // slider + number box (kept in step by the input listener); the reward values go from −1000 to 1000
      const inp = k => {
        const [lo, hi, st] = api.weightRange(k), v = saved[k], changed = v !== def[k], dis = !on || api.weightOff(k);
        return `<input type="range" min="${lo}" max="${hi}" step="${st}" value="${v}" data-wr="${k}" style="width:140px;vertical-align:middle;accent-color:${v < 0 ? '#ff6b8b' : '#5cf2c4'}"${dis ? ' disabled' : ''}>
          <input type="number" min="${lo}" max="${hi}" step="any" data-w="${k}" value="${v}" style="width:72px;${box};border:1px solid ${changed ? '#f0b44c' : '#2a3550'}"${dis ? ' disabled' : ''}>`;
      };
      // per-weight switch: ✓ counts, ✗ counts 0 (value kept). Only rewards and penalties have one.
      const offBtn = k => api.canOff(k) ? `<button class="b" data-act="w-off" data-v="${k}" title="Activar o desactivar solo este peso (desactivado cuenta 0; su valor se guarda)" style="padding:0 6px;margin-right:6px;min-width:26px;color:${api.weightOff(k) ? '#ff6b8b' : '#5cf2c4'}"${on ? '' : ' disabled'}>${api.weightOff(k) ? '✗' : '✓'}</button>` : '<span style="display:inline-block;width:32px"></span>';
      const scale = k => { const [lo, hi] = api.weightRange(k); return lo === -1000 ? '' : `<span class="mut" style="font-size:11px">${lo}–${hi}</span>`; };
      const styleBtns = Object.keys(P).map(n => `<button class="b ${n === name ? 'sel' : ''}" data-act="style" data-v="${attr(n)}">${esc(n)}</button>`).join('');
      return `<div class="grid"><div class="box full"><h4>⚖️ Estilo de juego = un juego de pesos guardado</h4>
        <div class="row" style="flex-wrap:wrap;gap:6px">${styleBtns}</div>
        <div class="row" style="margin-top:8px;gap:6px"><button class="b" data-act="p-save-as">➕ Guardar como estilo nuevo…</button><button class="b" data-act="p-rename">✏️ Renombrar</button><button class="b" data-act="p-delete">🗑️ Borrar</button>
          <button class="switch ${on ? 'on' : ''}" data-act="w-toggle" style="margin-left:auto" title="Activar o desactivar los pesos de este estilo"><i></i>Pesos ${on ? 'ACTIVADOS' : 'DESACTIVADOS'}</button></div>
        <div class="note">Todos los estilos comparten el mismo entrenamiento: solo cambia cómo se puntúa cada golpe desde ahora.
          ${on ? '' : '<b style="color:#f0b44c">Pesos desactivados: el bot usa los valores por defecto (los de este estilo se conservan y vuelven al activarlos).</b>'}</div></div>
        <div class="box full"><h4>Puntuación de cada golpe · ${esc(name)}</h4>
        <div class="note" style="margin:0 0 6px">Cada valor se SUMA a la puntuación del golpe: <b style="color:#5cf2c4">positivo = premio</b>,
          <b style="color:#ff6b8b">negativo = castigo</b> (de −1000 a 1000; 0 = no cuenta). Un «Misión completada» negativo haría que el bot evitara misiones.</div>
        <table>${W_ROWS.map(([title, rows]) => `<tr><th colspan="3" style="padding-top:10px">${title}</th></tr>` +
          rows.map(([k, l]) => `<tr style="${api.weightOff(k) ? 'opacity:.45' : ''}"><td>${offBtn(k)}<span class="inf" data-tip="${attr(W_INFO[k] || '')}">i</span>${l} ${scale(k)}${api.weightOff(k) ? ' <b style="color:#f0b44c">(desactivado: cuenta 0)</b>' : ''}</td><td class="num" style="white-space:nowrap">${inp(k)}</td><td class="num mut" style="font-size:11px">${saved[k] !== def[k] ? 'defecto ' + def[k] : ''}</td></tr>`).join('')).join('')}</table>
        <div class="row" style="margin-top:10px"><button class="b sel" data-act="w-save"${on ? '' : ' disabled'}>💾 Guardar pesos</button><button class="b" data-act="w-reset"${on ? '' : ' disabled'}>↩️ Valores por defecto</button>
          <button class="b" data-act="w-export" style="margin-left:auto">⬇️ Exportar estilos</button><button class="b" data-act="w-import">⬆️ Importar estilos</button></div>
        <div class="note">Exportar guarda todos los estilos en pinbai-pesos-….json. Importar acepta ese archivo o un archivo de aprendizaje: añade sus
          estilos (los del mismo nombre se sustituyen); lo aprendido no se toca. Los archivos de antes de la v5.9.14 se convierten (sus castigos pasan a negativo).</div>
        <div class="note">Cada golpe con los flippers (y cada lanzamiento) recibe esta puntuación y el bot aprende a repetir lo que más
          puntúa. Si la bola se pierde, solo el último golpe antes de perderla recibe el castigo. Cambiar mucho la escala mezcla lo aprendido
          antes con lo nuevo: para comparar, mejor empezar de cero («PinbAI - Entrenar de cero», conserva los estilos).</div></div></div>`;
    }

    // floating tooltip for the (i) icons: outside the panel (fixed position), so the panel's edges never cut it
    const tipEl = doc.createElement('div');
    tipEl.style.cssText = 'position:fixed;z-index:100000;display:none;max-width:320px;padding:9px 11px;background:#0b1220;border:1px solid #2f3d66;border-radius:8px;color:#dbe4f3;font:12.5px/1.45 system-ui,sans-serif;box-shadow:0 8px 24px #000a;pointer-events:none';
    doc.body.appendChild(tipEl);
    root.addEventListener('mouseover', e => {
      const t = e.target.closest && e.target.closest('[data-tip]');
      if (!t || !t.dataset.tip) { tipEl.style.display = 'none'; return; }
      tipEl.textContent = t.dataset.tip; tipEl.style.display = 'block';
      const r = t.getBoundingClientRect(), vw = doc.documentElement.clientWidth, vh = doc.documentElement.clientHeight;
      const wd = tipEl.offsetWidth, ht = tipEl.offsetHeight;
      tipEl.style.left = Math.max(6, Math.min(r.right + 8, vw - wd - 6)) + 'px';
      tipEl.style.top = Math.max(6, Math.min(r.top - 4, vh - ht - 6)) + 'px';
    });
    root.addEventListener('mouseleave', () => { tipEl.style.display = 'none'; });

    function render() {
      root.querySelectorAll('.tab').forEach(b => b.classList.toggle('act', b.dataset.tab === tab));
      const note = B.note && RD() - B.noteT < 6000 ? `<span class="mut">${esc(B.note)}</span>` : '';
      setHTML($('pb-status'), `${note}<button class="switch ${B.on ? 'on' : ''}" data-act="on" title="Activar o desactivar el bot"><i></i>Bot ${B.on ? 'ON' : 'OFF'}</button>`);
      setHTML($('pb-body'), tab === 'scores' ? viewScores() : tab === 'bot' ? viewBot() : tab === 'capas' ? viewCapas() : tab === 'pesos' ? viewWeights() : tab === 'help' ? helpHTML : viewGame());
    }
    render(); setInterval(render, 500);

    // ---- debug overlay over the game (local test) ----
    // Ball, its direction and the predicted path are drawn in #319E00 with thin continuous lines: small ring =
    // ball, line = predicted path (gravity + bounces on the real walls of the table), small ring + ms = predicted arrival on a
    // flipper. Yellow = flashing mission arrow. Green squares = where the current step advanced (learned); thin blue
    // circles = the game parts of the step; red cross = where the bot wants to send the ball. Cells: red = danger
    // (painted, with outline; or learned, lighter), green fill = reward painted by the user. It covers only the game and
    // hides at game over so it never hides the High Scores window.
    const TRACE = '#319E00';
    const ov = doc.createElement('canvas'); ov.id = 'pinbai-ov';
    ov.style.cssText = 'position:fixed;pointer-events:none;z-index:99998';
    doc.body.appendChild(ov);
    const setPaint = m => { paintMode = m; const on = m !== 'off'; ov.style.pointerEvents = on ? 'auto' : 'none'; ov.style.cursor = on ? 'crosshair' : ''; };
    root.addEventListener('change', e => {
      if (e.target.dataset.act === 'overlay') { ovOn = e.target.checked; localStorage.setItem('pinbai_overlay', ovOn ? '1' : '0'); }
      if (e.target.dataset.act === 'aimlayer') { aimOn = e.target.checked; localStorage.setItem('pinbai_aimlayer', aimOn ? '1' : '0'); }
    });
    root.addEventListener('click', e => {
      const b = e.target.closest('button'); if (!b) return;
      if (b.dataset.act === 'paint') { setPaint(b.dataset.v); render(); }
      if (b.dataset.act === 'clear-manual' && sure('clear-manual', '¿Quitar todas las marcas (celdas rojas y verdes y la X de apuntar)?')) { api.clearManual(); api.setManualAim(null); flash('Marcas borradas.'); render(); }
    });
    // only the table itself (reference x 60–510) can be painted, not the score panel on the right
    const onTable = i => { const x = (i % api.DCOLS) * api.DC; return x >= 60 && x < 510; };
    const cellAt = e => { const r = api.clientToRef(e.clientX, e.clientY); if (!r || r[0] < 60 || r[0] >= 510 || r[1] < 0 || r[1] >= api.DROWS * api.DC) return -1; return api.cellOf(r[0], r[1]); };
    let painting = false;
    const paintAt = e => { const c = cellAt(e); if (c >= 0) api.setCell(c, paintMode === 'erase' ? null : paintMode); };
    // ❌ Apuntar: a click puts THE X there (only one: a new click moves it); in Borrar mode, a click near it removes it
    const aimAt = e => {
      const r = api.clientToRef(e.clientX, e.clientY); if (!r || r[0] < 60 || r[0] >= 510 || r[1] < 0) return;
      api.setManualAim([Math.round(r[0]), Math.round(r[1])]); flash('❌ El bot apuntará a la X (quítala con Borrar o «Quitar todas»).');
    };
    ov.addEventListener('mousedown', e => {
      if (paintMode === 'off') return; e.preventDefault();
      if (paintMode === 'aim') { aimAt(e); return; }
      if (paintMode === 'erase' && Array.isArray(S.manualAim)) {
        const r = api.clientToRef(e.clientX, e.clientY);
        if (r && Math.hypot(r[0] - S.manualAim[0], r[1] - S.manualAim[1]) < 20) { api.setManualAim(null); flash('X quitada.'); return; }
      }
      painting = true; paintAt(e);
    });
    ov.addEventListener('mousemove', e => { if (painting && e.buttons) paintAt(e); });
    doc.addEventListener('mouseup', () => { painting = false; });
    // Cells and the paint grid change rarely, so they are drawn into an offscreen canvas that is rebuilt only when
    // the marks, the size/position of the game or the learned danger (every 3 s) change. Each frame then copies that
    // image and draws only what moves (ball, predicted path, arrows). Coordinates use one transform per frame.
    const layer = doc.createElement('canvas'); let layerKey = '';
    function drawCells(xf, fr, editing) {
      const key = [ov.width, ov.height, Math.round(xf.x0 - fr.left), Math.round(xf.y0 - fr.top), xf.kx.toFixed(4), MEM_ver(), editing, Math.floor(RD() / 3000)].join('|');
      if (key === layerKey) return; layerKey = key;
      layer.width = ov.width; layer.height = ov.height;
      const c = layer.getContext('2d'), DC = api.DC, ox = xf.x0 - fr.left, oy = xf.y0 - fr.top;
      const rect = i => { const x = (i % api.DCOLS) * DC, y = (i / api.DCOLS | 0) * DC; return [ox + x * xf.kx, oy + y * xf.ky, DC * xf.kx, DC * xf.ky]; };
      c.lineWidth = 1;
      for (let i = 0; i < S.danger.v.length; i++) {
        if (api.isGood(i)) { const r = rect(i); c.fillStyle = 'rgba(49,158,0,.35)'; c.fillRect(...r); c.strokeStyle = 'rgba(80,220,40,.9)'; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1); continue; }
        if (api.isManual(i)) { const r = rect(i); c.fillStyle = 'rgba(255,60,90,.4)'; c.fillRect(...r); c.strokeStyle = 'rgba(255,90,110,.95)'; c.strokeRect(r[0] + 0.5, r[1] + 0.5, r[2] - 1, r[3] - 1); continue; }
        if (S.danger.v[i] < 5) continue;
        const d = api.dangerOf(i); if (d >= 0.15) { c.fillStyle = `rgba(255,60,90,${Math.min(0.3, d * 0.6)})`; c.fillRect(...rect(i)); }
      }
      if (editing) { // paint grid: one path of lines over the table area
        c.strokeStyle = 'rgba(255,255,255,.12)'; c.beginPath();
        const x0 = ox + 60 * xf.kx, x1 = ox + 510 * xf.kx, yTop = oy, yBot = oy + api.DROWS * DC * xf.ky;
        for (let x = 60; x <= 510; x += DC) { const px = ox + x * xf.kx; c.moveTo(px, yTop); c.lineTo(px, yBot); }
        for (let r = 0; r <= api.DROWS; r++) { const py = oy + r * DC * xf.ky; c.moveTo(x0, py); c.lineTo(x1, py); }
        c.stroke();
      }
    }
    const MEM_ver = () => api.MEM.marksVer || 0;
    // ---- heat map (🗺️ Capas): where each mission step advanced, from the mission map points of the games played ----
    // '*' = every step, '@' = the current step, otherwise a step's name. The grid is the 15 px danger grid; each point
    // spreads over its neighbours (radius ~2 cells) and the result is scaled to its maximum: blue = little, red = a lot.
    let heatCache = { key: '', grid: null };
    function heatGrid() {
      const st = heatSel === '@' ? B.stage : heatSel, M = S.map || {};
      const lists = heatSel === '*' ? Object.values(M).map(m => m.pts) : M[st] ? [M[st].pts] : [];
      const key = heatSel + '|' + st + '|' + lists.reduce((a, p) => a + p.length, 0) + '|' + Object.values(M).reduce((a, m) => a + m.n, 0);
      if (heatCache.key === key) return heatCache;
      const C = api.DCOLS, R = api.DROWS, D = api.DC, g = new Float32Array(C * R);
      for (const pts of lists) for (const [x, y] of pts) {
        const cx = x / D | 0, cy = y / D | 0;
        for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
          const xx = cx + dx, yy = cy + dy; if (xx < 0 || yy < 0 || xx >= C || yy >= R) continue;
          g[yy * C + xx] += Math.exp(-(dx * dx + dy * dy) / 2);
        }
      }
      let mx = 0; for (const v of g) if (v > mx) mx = v;
      heatCache = { key, grid: g, max: mx, st }; return heatCache;
    }
    function drawHeat(c, P, xf) {
      const h = heatGrid(), C = api.DCOLS, D = api.DC; if (!h.grid) return;
      if (h.max > 0) for (let i = 0; i < h.grid.length; i++) {
        const v = h.grid[i] / h.max; if (v < 0.06) continue;
        const m = P((i % C) * D, (i / C | 0) * D);
        c.fillStyle = `hsla(${Math.round(240 - 240 * v)},90%,55%,${(0.12 + 0.45 * v).toFixed(2)})`; c.fillRect(m[0], m[1], D * xf.kx + 0.5, D * xf.ky + 0.5);
      }
      // the game pieces learned to make that step advance, with their %
      if (heatSel !== '*' && h.st && api.REAL.parts) {
        c.font = 'bold 10px system-ui'; c.textAlign = 'center';
        for (const l of api.learnedTriggers(h.st)) {
          const p = api.REAL.parts[l.k]; if (!p) continue; const m = P(p.x, p.y);
          c.strokeStyle = '#fff'; c.lineWidth = 1.5; c.beginPath(); c.arc(m[0], m[1], 9, 0, 7); c.stroke();
          c.fillStyle = '#fff'; c.fillText(Math.round(100 * l.rate) + '%', m[0], m[1] - 12);
        }
      }
    }
    // ---- aiming in 3 points (5.9.22): arcs of effect, fixed pink line, plan X and real points, lit trail ----
    const AIM_COL = { L: '#ff4d4d', R: '#3d8bff' };
    function drawAim(c, P) {
      const now = RD();
      c.save(); c.lineWidth = 1.5; c.setLineDash([5, 4]);
      for (const s of ['L', 'R']) {
        const A = api.FLIP_ARC[s], pv = P(A.piv[0], A.piv[1]); c.strokeStyle = AIM_COL[s];
        c.beginPath(); c.moveTo(pv[0], pv[1]); A.arc.forEach(q => { const m = P(q[0], q[1]); c.lineTo(m[0], m[1]); }); c.closePath(); c.stroke();
      }
      // fixed line for point 2
      const a = P(60, api.AIM_LINE_Y), b = P(490, api.AIM_LINE_Y);
      c.strokeStyle = 'rgba(255,105,200,.55)'; c.lineWidth = 1; c.setLineDash([2, 4]); c.beginPath(); c.moveTo(a[0], a[1]); c.lineTo(b[0], b[1]); c.stroke();
      c.setLineDash([]);
      // 5.9.29: the shot being judged: its trail lit in cyan up to where it stops counting (time or N bounces), bounces numbered
      const J = B.jt;
      if (J && J.done && J.why && J.pts.length > 1 && now - J.tEnd < 2000) {
        const k = 1 - (now - J.tEnd) / 2000;
        c.shadowColor = '#ffd84a'; c.shadowBlur = 14 * k; c.strokeStyle = `rgba(255,216,74,${0.4 + 0.6 * k})`; c.lineWidth = 4;
        c.beginPath(); J.pts.forEach((q, i) => { const m = P(q[0], q[1]); i ? c.lineTo(m[0], m[1]) : c.moveTo(m[0], m[1]); }); c.stroke(); c.shadowBlur = 0;
        c.fillStyle = `rgba(255,216,74,${0.5 + 0.5 * k})`; c.font = 'bold 10px system-ui'; c.textAlign = 'center';
        J.bs.forEach((q, i) => { const m = P(q[0], q[1]); c.beginPath(); c.arc(m[0], m[1], 3, 0, 7); c.fill(); c.fillText(String(i + 1), m[0] + 7, m[1] - 5); });
        { const q = J.pts[J.pts.length - 1], m = P(q[0], q[1]); c.fillText('★ golpe de éxito: ' + J.why + ' · ' + (J.p.byBounce ? J.bs.length + ' botes' : J.bs.length + ' botes, por tiempo'), m[0], m[1] - 12); }
      }
      // great success: the real path of the ball lights up for 1.5 s
      const G2 = B.aimGlow;
      if (false && G2 && now - G2.t < 1500) { // 5.9.31: replaced by the gold trail of the shot of success
        const k = Math.min(1, 1 - (now - G2.t) / 1500); c.shadowColor = '#fff6a0'; c.shadowBlur = 14 * k; c.strokeStyle = `rgba(255,240,120,${0.4 + 0.6 * k})`; c.lineWidth = 4;
        c.beginPath(); G2.pts.forEach((q, i) => { const m = P(q[0], q[1]); i ? c.lineTo(m[0], m[1]) : c.moveTo(m[0], m[1]); }); c.stroke(); c.shadowBlur = 0;
        const m = P(G2.pts[0][0], G2.pts[0][1]); c.fillStyle = '#fff6a0'; c.font = 'bold 12px system-ui'; c.textAlign = 'center'; c.fillText('¡GRAN ÉXITO!', m[0], m[1] - 14);
      }
      c.font = 'bold 9px system-ui'; c.textAlign = 'center';
      const X = (m, sz) => { c.beginPath(); c.moveTo(m[0] - sz, m[1] - sz); c.lineTo(m[0] + sz, m[1] + sz); c.moveTo(m[0] + sz, m[1] - sz); c.lineTo(m[0] - sz, m[1] + sz); c.stroke(); };
      const T = api.aimTarget(); let col3 = '#ffffff', direct3 = false;
      for (const s of ['L', 'R']) {
        const glowOn = G2 && now - G2.t < 1500 && G2.s === s, r = glowOn ? G2.res : B.aimRes[s], col = AIM_COL[s], showRes = r && (glowOn || now - r.t < 1500);
        // while a result is shown, its own plan is shown with it; otherwise the current plan, or the resting point
        let pl = showRes ? r.plan : B.aimPlan[s]; if (pl && !showRes && now - pl.t >= 2500) pl = null;
        const p1 = pl ? pl.p1 : api.aimRest(s), G = pl ? { p3: pl.p3, bank: pl.bank } : api.aimGoal(s, p1);
        const p3 = G && G.p3; if (!p3) continue;
        const p2 = pl ? pl.p2 : api.lineAt(p1, p3), bank = G.bank && T;
        if (pl && pl.fired) col3 = col;
        // the 3-2-1 path, dashed, from the target down to the flipper (bank shot: target → wall spot 3 → 2 → 1)
        const pts = [bank ? T : null, p3, p2, p1].filter(Boolean).map(q => P(q[0], q[1]));
        c.strokeStyle = col; c.globalAlpha = pl ? (pl.fired ? 1 : 0.85) : 0.7; c.lineWidth = 1.5; c.setLineDash([6, 4]);
        c.beginPath(); pts.forEach((m, i) => i ? c.lineTo(m[0], m[1]) : c.moveTo(m[0], m[1])); c.stroke(); c.setLineDash([]);
        c.lineWidth = 2.5; c.fillStyle = col;
        [[p1, '1'], [p2, '2']].forEach(([q, n]) => { if (!q) return; const m = P(q[0], q[1]); X(m, 6); c.fillText(n, m[0] + 10, m[1] - 6); });
        if (bank) { const m = P(p3[0], p3[1]); c.lineWidth = 3; X(m, 7); c.lineWidth = 1.5; c.beginPath(); c.arc(m[0], m[1], 11, 0, 7); c.stroke(); c.fillText('3 rebote' + (G.bank === 'aprendido' ? ' ✓' : ''), m[0], m[1] - 15); }
        else direct3 = true;
        // where the model really sends the ball across the line (small tick), to see how far it is from point 2
        if (pl && pl.p2m) { const m = P(pl.p2m[0], pl.p2m[1]); c.lineWidth = 1.5; c.beginPath(); c.moveTo(m[0], m[1] - 6); c.lineTo(m[0], m[1] + 6); c.stroke(); }
        c.globalAlpha = 1;
        if (showRes) {
          c.strokeStyle = r.ge ? '#fff6a0' : r.ok ? '#ffffff' : col; c.lineWidth = 1.5;
          for (const q of [r.p1, r.p2, r.p3]) if (q) { const m = P(q[0], q[1]); c.beginPath(); c.arc(m[0], m[1], 4, 0, 7); c.stroke(); }
        }
      }
      // point 3 = the target, always (colour of the flipper that is shooting at it)
      if (T) { const m = P(T[0], T[1]); c.strokeStyle = col3; c.fillStyle = col3; c.lineWidth = 3; X(m, 8); c.lineWidth = 1.5; c.beginPath(); c.arc(m[0], m[1], 13, 0, 7); c.stroke(); c.fillText(direct3 ? '3' : 'objetivo', m[0] + (direct3 ? 16 : 0), m[1] - (direct3 ? 8 : 17)); }
      c.restore();
    }
    (function drawOv() {
      const view = doc.defaultView, fr = w.frameElement ? w.frameElement.getBoundingClientRect() : { left: 0, top: 0, width: view.innerWidth, height: view.innerHeight };
      Object.assign(ov.style, { left: fr.left + 'px', top: fr.top + 'px', width: fr.width + 'px', height: fr.height + 'px' });
      if (ov.width !== Math.round(fr.width)) ov.width = Math.round(fr.width);
      if (ov.height !== Math.round(fr.height)) ov.height = Math.round(fr.height);
      const c = ov.getContext('2d'); c.clearRect(0, 0, ov.width, ov.height);
      const editing = paintMode !== 'off', xf = api.refXform();
      if (xf && (ovOn || editing) && !(api.isOver() && !editing)) {
        const P = (x, y) => [xf.x0 - fr.left + x * xf.kx, xf.y0 - fr.top + y * xf.ky];
        drawCells(xf, fr, editing); c.drawImage(layer, 0, 0);
        // the X painted by the user (❌ Apuntar): big X in a ring, always visible while it exists
        if (Array.isArray(S.manualAim)) {
          const m = P(S.manualAim[0], S.manualAim[1]);
          c.strokeStyle = '#ff3b3b'; c.lineWidth = 3; c.beginPath(); c.moveTo(m[0] - 10, m[1] - 10); c.lineTo(m[0] + 10, m[1] + 10); c.moveTo(m[0] + 10, m[1] - 10); c.lineTo(m[0] - 10, m[1] + 10); c.stroke();
          c.lineWidth = 1.5; c.beginPath(); c.arc(m[0], m[1], 15, 0, 7); c.stroke();
        }
        if (ovOn && heatSel !== 'off') drawHeat(c, P, xf);
        if (ovOn && aimOn) drawAim(c, P);
        if (ovOn) {
          // arrows: faint = off, yellow = flashing (current target)
          const fl = new Set(api.MEM.flashing.map(a => a.id));
          c.font = 'bold 10px monospace'; c.textAlign = 'center';
          for (const ar of api.MEM.arrows) {
            const p = P(ar.ref[0], ar.ref[1]), on = fl.has(ar.id);
            c.strokeStyle = on ? '#ffe14d' : 'rgba(92,242,196,.3)'; c.lineWidth = on ? 2 : 1;
            c.beginPath(); c.arc(p[0], p[1], on ? 10 : 5, 0, 7); c.stroke();
            if (on) { c.fillStyle = '#ffe14d'; c.fillText(ar.id, p[0], p[1] - 13); }
          }
          // ball + predicted path, all in #319E00, thin continuous line
          if (B.src === 'memoria' && !B.inHole && RD() - B.seenT < 200) {
            const p = P(B.x, B.y), pr = B.pred;
            c.strokeStyle = TRACE; c.fillStyle = TRACE; c.lineWidth = 1.5;
            c.beginPath(); c.arc(p[0], p[1], 5, 0, 7); c.stroke();
            // dashed = exit path the hit model plans towards the flashing arrow (kept 0.6 s)
            const sp2 = B.simPath; if (sp2 && RD() - sp2.t < 600) { c.lineWidth = 1.2; c.setLineDash([4, 3]); c.beginPath(); sp2.pts.forEach((q, i) => { const m = P(q[0], q[1]); i ? c.lineTo(m[0], m[1]) : c.moveTo(m[0], m[1]); }); c.stroke(); c.setLineDash([]); }
            // green squares: where the current mission step advanced (learned, delay-corrected)
            c.strokeStyle = '#3ddc4a'; c.lineWidth = 2;
            for (const q of api.learnedTargets(B.stage)) { const m = P(q[0], q[1]); c.strokeRect(m[0] - 6, m[1] - 6, 12, 12); }
            // thin blue circles: the parts of the game that advance this step (from the game's own logic)
            c.strokeStyle = 'rgba(110,170,255,.8)'; c.lineWidth = 1;
            for (const q of api.triggerTargets(B.stage)) { const m = P(q[0], q[1]); c.beginPath(); c.arc(m[0], m[1], 7, 0, 7); c.stroke(); }
            c.strokeStyle = TRACE; c.fillStyle = TRACE; c.lineWidth = 1.5;
            if (pr && pr.pts.length) {
              c.lineWidth = 1.2; c.beginPath(); c.moveTo(p[0], p[1]);
              for (const q of pr.pts) { const m = P(q[0], q[1]); c.lineTo(m[0], m[1]); }
              c.stroke();
              if (pr.cross) {
                const last = pr.pts[pr.pts.length - 1], m = P(last[0], last[1]);
                c.lineWidth = 1.5; c.beginPath(); c.arc(m[0], m[1], 4, 0, 7); c.stroke(); c.font = '10px monospace'; c.fillText(Math.round(pr.cross.t * 16.7) + ' ms', m[0], m[1] - 8);
              }
            } else { // no prediction (e.g. on a ramp): short direction line
              const q = P(B.x + B.vx * 6, B.y + B.vy * 6); c.lineWidth = 1.2; c.beginPath(); c.moveTo(p[0], p[1]); c.lineTo(q[0], q[1]); c.stroke();
            }
          }
        }
      }
      view.requestAnimationFrame(drawOv);
    })();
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
