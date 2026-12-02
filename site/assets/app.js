// Tattletale landing page: the Motion toggle, the ledger and the results table.
// The page reads without this script: the ledger ships as a labeled sample grid and the results say where they come from.
// The ledger animation is adapted from the Ethoic journal's activity ledger (reveal, hex scramble, a lens that tours the busiest cells).
(() => {
  "use strict";
  const root = document.documentElement;
  const MOTION_KEY = "tattletale-motion";
  const MOTION_EVENT = "tattletale:motionchange";
  const reducedQuery = matchMedia("(prefers-reduced-motion: reduce)");

  // ---------- Motion toggle ----------
  function storedMotionOff() {
    try { return localStorage.getItem(MOTION_KEY) === "off"; } catch { return false; }
  }
  if (storedMotionOff()) root.classList.add("motion-off");
  const toggle = document.querySelector("[data-motion-toggle]");
  function paintToggle() {
    if (!toggle) return;
    const reduced = reducedQuery.matches;
    const off = reduced || root.classList.contains("motion-off");
    toggle.disabled = reduced;
    toggle.setAttribute("aria-pressed", String(!off));
    toggle.textContent = off ? "Motion off" : "Motion on";
    toggle.title = reduced ? "Your system asks for reduced motion" : "";
  }
  if (toggle) {
    toggle.hidden = false;
    paintToggle();
    toggle.addEventListener("click", () => {
      const off = !root.classList.contains("motion-off");
      root.classList.toggle("motion-off", off);
      try { localStorage.setItem(MOTION_KEY, off ? "off" : "on"); } catch { /* storage blocked */ }
      paintToggle();
      dispatchEvent(new Event(MOTION_EVENT));
    });
  }
  reducedQuery.addEventListener?.("change", () => { paintToggle(); dispatchEvent(new Event(MOTION_EVENT)); });
  const moving = () => !reducedQuery.matches && !root.classList.contains("motion-off") && !document.hidden;

  const pad = (n, w = 2) => String(n).padStart(w, "0");
  const hm = (t) => { const d = new Date(t); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`; };
  const pathOf = (r) => r.origin === "robots" ? "/robots.txt" : r.origin === "llms" ? "/llms.txt" : (r.page || "/");

  // ---------- Results (labeled runs only) ----------
  const resultsBody = document.getElementById("results-body");
  if (resultsBody) {
    const pct = (x) => `${Math.round(x * 100)}%`;
    const note = (text) => {
      const tr = document.createElement("tr");
      const td = document.createElement("td");
      td.colSpan = 3;
      td.className = "empty";
      td.textContent = text;
      tr.append(td);
      resultsBody.replaceChildren(tr);
    };
    const figure = (hits, runs, low, high) => {
      const td = document.createElement("td");
      td.textContent = `${hits} of ${runs}`;
      const s = document.createElement("small");
      s.textContent = `95%: ${pct(low)}–${pct(high)}`;
      td.append(s);
      return td;
    };
    const roleName = { "human-control": "control: a person", "playwright-scripted": "control: scripted bot" };
    fetch("/tw/results", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(({ agents }) => {
        if (!agents.length) return note("No labeled runs yet. Results appear here as each agent is run.");
        resultsBody.replaceChildren(...agents.map((a) => {
          const tr = document.createElement("tr");
          const th = document.createElement("th");
          th.scope = "row";
          th.textContent = a.agent;
          if (a.role !== "agent") {
            const tag = document.createElement("small");
            tag.textContent = roleName[a.role] || a.role;
            th.append(tag);
          }
          tr.append(th, figure(a.caught, a.runs, a.low, a.high), figure(a.automated, a.runs, a.autoLow, a.autoHigh));
          return tr;
        }));
      })
      .catch(() => note("Results are offline right now."));
  }

  // ---------- Ledger ----------
  const fig = document.querySelector("[data-ledger]");
  if (!fig) return;
  const cellsEl = fig.querySelector(".ledger__cells");
  const frame = fig.querySelector(".ledger__frame");
  const lens = fig.querySelector(".ledger__lens");
  const readout = fig.querySelector(".ledger__readout");
  const status = fig.querySelector(".ledger__status");
  const totalVisits = fig.querySelector("[data-total=visits]");
  const totalCaught = fig.querySelector("[data-total=caught]");
  const cells = Array.from(cellsEl.children);
  const N = cells.length;

  const DWELL = 2.6, GLIDE = 5.5, FOLLOW = 22, REVEAL = 1.4, SETTLE = 40;
  const HEX = "0123456789abcdef";
  const FIELD = "··········/\\";
  const rnd = (s) => s[(Math.random() * s.length) | 0];

  // One entry per cell, oldest first. kind: 0 open slot, 1 visit, 2 caught (automation), 3 caught (trap), 4 you.
  let meta = [];
  let sample = true;
  const under = new Set();

  function hashHex(str) {
    let h = 2166136261;
    for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); }
    return HEX[(h >>> 0) % 16];
  }
  const kindOf = (r) => (r.you ? 4 : r.caught ? (r.signals > 0 ? 3 : 2) : 1);
  const classFor = (kind) => ["", "l2", "s l3", "s l5", "you"][kind];
  const glyphFor = (m) => (m.kind === 0 ? "·" : m.kind === 4 ? "@" : m.hex);

  // rows arrive newest first, as /tw/ledger returns them.
  function load(rows, visits) {
    const oldestFirst = rows.slice(0, N).reverse();
    meta = cells.map((_, i) => {
      const r = oldestFirst[i];
      if (!r) return { kind: 0 };
      return { kind: kindOf(r), hex: hashHex(`${r.t}|${r.family}|${pathOf(r)}`), n: visits - (oldestFirst.length - 1 - i), r };
    });
  }
  function paint(i) {
    const el = cells[i], m = meta[i];
    el.className = classFor(m.kind) + (el.classList.contains("is-pending") ? " is-pending" : "") + (under.has(i) ? " is-under" : "");
    el.dataset.g = glyphFor(m);
  }
  function describe(i) {
    const m = meta[i];
    if (!m) return "";
    if (m.kind === 0) return "Open slot: the next visits land here.";
    const r = m.r;
    return `${sample ? "Sample · " : ""}#${pad(m.n, 5)} · ${hm(r.t)} utc · ${r.family} · ${pathOf(r)} · ${r.caught ? "caught" : "no trap"}${r.you ? " · you" : ""}`;
  }

  // Seed from the sample shipped in the page.
  try {
    const seed = JSON.parse(fig.querySelector(".ledger__data").textContent);
    load(seed.rows, seed.rows.length);
  } catch {
    meta = cells.map(() => ({ kind: 0 }));
  }

  // ---------- Geometry and the tour ----------
  let pos = [];   // cell centers relative to the frame
  let lensR = 60; // reach of the magnifier, px
  function measure() {
    pos = cells.map((el) => [el.offsetLeft + el.offsetWidth / 2, el.offsetTop + el.offsetHeight / 2]);
    lensR = lens.offsetWidth * 0.75 || 60;
  }
  let stops = [];
  function plan() {
    // DOM order is column-major on wide screens and row-major on phones.
    const byRow = getComputedStyle(cellsEl).gridAutoFlow.startsWith("row");
    const grid = (i) => (byRow ? [i % 12, Math.floor(i / 12)] : [Math.floor(i / 12), i % 12]);
    const weight = [0, 1, 3, 4, 5];
    const ranked = meta.map((m, i) => [i, weight[m.kind]]).filter(([, w]) => w > 1).sort((a, b) => b[1] - a[1] || b[0] - a[0]);
    const picked = [];
    for (const [i] of ranked) {
      const [x, y] = grid(i);
      if (picked.every((j) => { const [u, v] = grid(j); return Math.hypot(x - u, y - v) > 5; })) picked.push(i);
      if (picked.length === 8) break;
    }
    if (!picked.length) {
      const visits = meta.map((m, i) => (m.kind ? i : -1)).filter((i) => i >= 0);
      const pool = visits.length ? visits : cells.map((_, i) => i);
      for (let k = 1; k <= 4; k++) picked.push(pool[Math.floor((pool.length * k) / 5)]);
    }
    stops = [...new Set(picked)].sort((a, b) => a - b);
  }
  function peak() {
    const you = meta.findIndex((m) => m.kind === 4);
    if (you >= 0) return you;
    for (let i = meta.length - 1; i >= 0; i--) if (meta[i].kind === 3) return i;
    return stops[0] ?? 0;
  }

  // ---------- The lens ----------
  const L = { x: 0, y: 0, vx: 0, vy: 0 };
  let shown = -1;
  function magnify() {
    const touched = new Set();
    let best = -1, bd = Infinity;
    for (let i = 0; i < N; i++) {
      const d = Math.hypot(pos[i][0] - L.x, pos[i][1] - L.y);
      if (d >= lensR) continue;
      const f = 1 - d / lensR;
      const el = cells[i];
      el.style.setProperty("--z", (1 + 0.85 * f * f).toFixed(3));
      el.style.setProperty("--lift", (0.65 * f).toFixed(3));
      if (!under.has(i)) { under.add(i); el.classList.add("is-under"); }
      touched.add(i);
      if (d < bd) { bd = d; best = i; }
    }
    for (const i of under) {
      if (touched.has(i)) continue;
      under.delete(i);
      const el = cells[i];
      el.classList.remove("is-under");
      el.style.removeProperty("--z");
      el.style.removeProperty("--lift");
    }
    lens.style.transform = `translate(${L.x.toFixed(1)}px, ${L.y.toFixed(1)}px)`;
    if (best !== -1 && best !== shown) { shown = best; readout.textContent = describe(best); }
  }
  function place(i) {
    if (!pos[i]) return;
    L.x = pos[i][0]; L.y = pos[i][1]; L.vx = L.vy = 0;
    fig.classList.add("is-lensing");
    shown = -1;
    magnify();
  }
  const rest = () => place(peak());

  // ---------- Reveal, scramble and the loop ----------
  let visible = false, ready = false, revealed = false, revealing = false, revealT = 0;
  let stop = 0, arrivedAt = -1, pointer = null, resumeAt = 0, raf = 0, last = 0, busyT = 0, idleT = 0;

  function revealNow() {
    revealing = false; revealed = true;
    cells.forEach((el, i) => { el.classList.remove("is-pending"); paint(i); });
  }
  function startReveal() {
    if (revealed || revealing) return;
    if (!moving()) { revealNow(); rest(); return; }
    revealing = true; revealT = 0;
    kick();
  }
  function stepReveal(dt) {
    const before = Math.floor((revealT / REVEAL) * N);
    revealT += dt;
    const now = Math.min(N, Math.floor((revealT / REVEAL) * N));
    for (let k = before; k < now; k++) {
      cells[k].classList.remove("is-pending");
      if (meta[k].kind && meta[k].kind !== 4) cells[k].dataset.g = rnd(HEX);
    }
    for (let k = Math.max(0, before - SETTLE); k < Math.max(0, now - SETTLE); k++) paint(k);
    if (now >= N) revealNow();
  }
  function scramble(dt) {
    busyT += dt; idleT += dt;
    if (busyT >= 0.14) {
      busyT = 0;
      for (let n = 0; n < 4; n++) {
        const i = (Math.random() * N) | 0, m = meta[i];
        if (m.kind >= 1 && m.kind <= 3) { m.hex = rnd(HEX); cells[i].dataset.g = m.hex; }
      }
    }
    if (idleT >= 0.32) {
      idleT = 0;
      for (let n = 0; n < 3; n++) {
        const i = (Math.random() * N) | 0;
        if (meta[i].kind === 0) cells[i].dataset.g = rnd(FIELD);
      }
    }
  }
  function frameStep(t) {
    raf = 0;
    if (!visible || !moving()) { last = 0; return; }
    const dt = last ? Math.min(0.05, (t - last) / 1000) : 0.016;
    last = t;
    const secs = t / 1000;
    if (revealing) stepReveal(dt);
    if (revealed) {
      scramble(dt);
      let to = [L.x, L.y], w = GLIDE;
      if (pointer) { to = pointer; w = FOLLOW; }
      else if (secs >= resumeAt && stops.length) {
        to = pos[stops[stop % stops.length]] || to;
        const near = Math.hypot(to[0] - L.x, to[1] - L.y) < 1.5 && Math.hypot(L.vx, L.vy) < 4;
        if (near && arrivedAt < 0) arrivedAt = secs;
        if (arrivedAt >= 0 && secs - arrivedAt > DWELL) { stop = (stop + 1) % stops.length; arrivedAt = -1; }
      }
      // Critically damped spring toward the target.
      L.vx += (w * w * (to[0] - L.x) - 2 * w * L.vx) * dt;
      L.vy += (w * w * (to[1] - L.y) - 2 * w * L.vy) * dt;
      L.x += L.vx * dt; L.y += L.vy * dt;
      fig.classList.add("is-lensing", "is-alive");
      magnify();
    }
    kick();
  }
  function kick() { if (!raf && visible && moving()) raf = requestAnimationFrame(frameStep); }

  function onMotion() {
    if (moving()) {
      if (revealed) { fig.classList.add("is-alive"); kick(); }
      else if (visible && ready) startReveal();
      return;
    }
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    last = 0;
    fig.classList.remove("is-alive");
    if (!revealed) {
      // Show the grid at once; nothing waits for a reveal that won't play.
      revealNow();
    }
    meta.forEach((m, i) => { if (m.kind === 0) cells[i].dataset.g = "·"; });
    if (!pointer) rest();
  }
  addEventListener(MOTION_EVENT, onMotion);
  document.addEventListener("visibilitychange", onMotion);

  // Pointer or touch takes the lens; the tour resumes after release.
  function local(e) {
    const b = frame.getBoundingClientRect();
    return [e.clientX - b.left, e.clientY - b.top];
  }
  function follow(e) {
    if (!revealed) return;
    pointer = local(e);
    if (moving()) kick();
    else { L.x = pointer[0]; L.y = pointer[1]; fig.classList.add("is-lensing"); magnify(); }
  }
  function release(delay) {
    pointer = null;
    resumeAt = performance.now() / 1000 + delay;
    arrivedAt = -1;
    if (!moving() && revealed) setTimeout(() => { if (!pointer && !moving()) rest(); }, delay * 1000);
  }
  cellsEl.addEventListener("pointermove", follow);
  cellsEl.addEventListener("pointerdown", follow);
  cellsEl.addEventListener("pointerleave", (e) => { if (e.pointerType === "mouse") release(1.2); });
  cellsEl.addEventListener("pointerup", (e) => { if (e.pointerType !== "mouse") release(4); });
  cellsEl.addEventListener("pointercancel", () => release(4));

  let resizeT = 0;
  addEventListener("resize", () => {
    clearTimeout(resizeT);
    resizeT = setTimeout(() => { measure(); plan(); stop = 0; arrivedAt = -1; if (revealed && !moving()) rest(); }, 150);
  });

  function setVisible(v) {
    visible = v;
    if (!v) return;
    if (ready) startReveal();
    kick();
  }
  if ("IntersectionObserver" in window) {
    new IntersectionObserver((entries) => setVisible(entries.some((e) => e.isIntersecting)), { threshold: 0.15 }).observe(fig);
  } else {
    const check = () => { const b = fig.getBoundingClientRect(); setVisible(b.top < innerHeight && b.bottom > 0); };
    addEventListener("scroll", check, { passive: true });
    check();
  }

  measure();
  plan();
  // Hide the grid until its reveal, only when the reveal will play.
  if (moving()) cells.forEach((el) => el.classList.add("is-pending"));

  // ---------- Live data ----------
  const fmt = new Intl.NumberFormat("en-US");
  function becomeReady() {
    if (ready) return;
    ready = true;
    if (visible) startReveal();
    else if (!moving()) { revealNow(); rest(); }
  }
  async function poll() {
    try {
      const res = await fetch("/tw/ledger", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      const { totals, rows } = await res.json();
      sample = false;
      load(rows, totals.visits);
      if (revealed) cells.forEach((_, i) => paint(i));
      plan();
      if (stop >= stops.length) stop = 0;
      shown = -1;
      totalVisits.textContent = fmt.format(totals.visits);
      totalCaught.textContent = fmt.format(totals.caught);
      status.classList.remove("is-sample");
      status.textContent = rows.length
        ? `Live · last ${fmt.format(Math.min(rows.length, N))} visits · updated ${hm(Date.now())} utc`
        : "Live · no visits yet. Yours will be the first.";
      if (revealed && !moving() && !pointer) rest();
    } catch {
      if (sample) status.textContent = "Sample data. The live ledger is offline right now.";
    }
    becomeReady();
  }
  // Let the trap script register this visit first, so the viewer can find their own cell.
  setTimeout(poll, 900);
  setTimeout(becomeReady, 2500);
  setInterval(() => { if (visible && !document.hidden) poll(); }, 25000);
})();
