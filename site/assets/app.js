// Tattletale landing page: the glyph field behind the page and the live ledger.
// Decorative only: the canvas is aria-hidden and the ledger is plain DOM.
(() => {
  "use strict";
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
  const GLYPHS = "@%#*+=-:. ";
  const SCRAMBLE = "▓▒░#%&@$!?/\\|<>{}[]01アイウエオカキクケコ";

  // ---------- glyph field ----------
  const field = (() => {
    const canvas = document.getElementById("field");
    if (!canvas) return { pulse() {} };
    const ctx = canvas.getContext("2d");
    const TOKENS = [
      "<|endoftext|>", "▁the", "▁agent", "logprob -0.03", "<|im_start|>", "assistant", "[INST]", "</s>",
      "tool_call", "GET /tw/", "▁ignore", "▁human?", "p=0.997", "top_k 40", "▁hidden", "aria-hidden",
      "temperature 0.7", "<think>", "▁read", "0x7f3a", "##ing", "▁not", "▁seen", "user-agent", "webdriver",
      "robots.txt", "llms.txt", "▁logged", "▁caught", "EOS", "<pad>", "Ġthe", "token 50256",
    ];
    let W = 0, H = 0, cw = 0, ch = 0, cols = 0, rows = 0, dpr = 1;
    let grid = [], tokens = [], tears = [];
    let px = 0.5, py = 0.4, tx = 0.5, ty = 0.4; // gaze, eased
    let pulseAt = -1e9, t0 = performance.now(), last = 0;

    function resize() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth; H = innerHeight;
      canvas.width = W * dpr; canvas.height = H * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const fs = W < 640 ? 11 : 13;
      ctx.font = `400 ${fs}px "Geist Mono", ui-monospace, Menlo, monospace`;
      ctx.textBaseline = "top";
      cw = Math.ceil(ctx.measureText("M").width); ch = Math.round(fs * 1.35);
      cols = Math.ceil(W / cw); rows = Math.ceil(H / ch);
      grid = new Array(cols * rows);
    }

    function hash(x, y, s) {
      let h = (x * 374761393 + y * 668265263 + s * 2147483647) | 0;
      h = (h ^ (h >>> 13)) * 1274126177;
      return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
    }

    function spawnToken(now) {
      const text = TOKENS[(Math.random() * TOKENS.length) | 0];
      tokens.push({
        text, c: (Math.random() * Math.max(1, cols - text.length)) | 0, r: (Math.random() * rows) | 0,
        born: now, life: 2200 + Math.random() * 3200, red: Math.random() < 0.12,
      });
    }

    function frame(now) {
      requestAnimationFrame(frame);
      if (now - last < 50) return; // ~20 fps is plenty for a glyph field
      last = now;
      draw(now);
    }

    function draw(now) {
      const t = (now - t0) / 1000;
      ctx.clearRect(0, 0, W, H);
      ctx.globalAlpha = Math.max(0.35, 1 - scrollY / (H * 1.1)); // recede behind content once scrolled
      px += (tx - px) * 0.08; py += (ty - py) * 0.08;

      // Eye geometry, in cells. Right side on wide screens, centered and faint on phones.
      const wide = W >= 900;
      const ecx = wide ? cols * 0.72 : cols * 0.5;
      const ecy = wide ? rows * 0.36 : rows * 0.3;
      const ew = Math.min(cols * (wide ? 0.22 : 0.42), 46);
      const eh = ew * 0.46 * (cw / ch);
      const blink = (t % 7.3) > 7.12 ? Math.max(0.05, Math.abs(((t % 7.3) - 7.21) / 0.09)) : 1;
      const ir = eh * 0.62, pr = ir * 0.42;
      const icx = ecx + (px - 0.5) * ew * 0.55;
      const icy = ecy + (py - 0.5) * eh * 0.5;
      const sincePulse = (now - pulseAt) / 1000;
      const pulse = sincePulse < 2.4 ? 1 - sincePulse / 2.4 : 0;
      const aspect = ch / cw;
      const ek = wide ? 1 : 0.4; // behind the headline on narrow screens, keep the eye faint

      const tearRows = new Map();
      for (const tr of tears) for (let r = tr.r; r < tr.r + tr.h; r++) tearRows.set(r, tr.dx);

      for (let r = 0; r < rows; r++) {
        const dx = tearRows.get(r) || 0;
        for (let c = 0; c < cols; c++) {
          const sc = c - dx;
          // background: sparse drifting dust
          const n = hash(sc, r + ((t * 0.6) | 0), 7);
          let g = "", alpha = 0, red = false;
          if (n > 0.985) { g = GLYPHS[6 + ((n * 1000) | 0) % 3]; alpha = 0.16; }
          // eye: almond lid
          const ex = (sc - ecx) / ew, ey = ((r - ecy) * aspect) / (eh * aspect);
          const lid = (1 - ex * ex) * blink;
          if (Math.abs(ex) <= 1) {
            const d = Math.abs(ey) - lid;
            if (Math.abs(d) < 0.07) { g = Math.abs(ex) > 0.8 ? "~" : "-"; alpha = 0.6; }
            else if (d < 0) {
              // inside the eye
              const ix = sc - icx, iy = (r - icy) * aspect;
              const rr = Math.sqrt(ix * ix + iy * iy) / aspect;
              if (rr < pr * (1 + pulse * 0.35)) {
                g = "@"; red = true; alpha = 0.55 + pulse * 0.45;
              } else if (rr < ir) {
                const ang = Math.atan2(iy, ix);
                const stria = 0.5 + 0.5 * Math.sin(ang * 14 + t * 0.6);
                const idx = Math.min(5, Math.floor((1 - rr / ir) * 3 + stria * 3));
                g = GLYPHS[idx]; alpha = 0.32 + 0.25 * stria;
                red = pulse > 0.2 && stria > 0.7;
              } else if (hash(sc, r, 3) > 0.7) {
                g = "."; alpha = 0.18;
              }
              // specular glint
              if (Math.abs(ix + pr * 0.5 * aspect) < 0.9 && Math.abs(iy + pr * 0.6 * aspect) < 0.9) { g = "o"; red = false; alpha = 0.9; }
            }
            if (d < 0.07) alpha *= ek;
          }
          grid[r * cols + c] = g ? { g, a: alpha, red } : null;
        }
      }

      // LLM artifacting: tokens surface, glow, and decay
      if (!reduce && Math.random() < 0.08 && tokens.length < 14) spawnToken(now);
      tokens = tokens.filter((k) => now - k.born < k.life);
      for (const k of tokens) {
        const p = (now - k.born) / k.life;
        const a = Math.sin(Math.PI * p) * (k.red ? 0.7 : 0.38);
        const shown = Math.ceil(k.text.length * Math.min(1, p * 4));
        for (let i = 0; i < shown; i++) {
          const c = k.c + i; if (c >= cols || k.r >= rows) break;
          const ch_ = i === shown - 1 && p < 0.25 ? SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0] : k.text[i];
          grid[k.r * cols + c] = { g: ch_, a, red: k.red };
        }
      }

      // tears: brief horizontal displacement bands
      if (!reduce && Math.random() < 0.025) tears.push({ r: (Math.random() * rows) | 0, h: 1 + ((Math.random() * 3) | 0), dx: ((Math.random() - 0.5) * 18) | 0, until: now + 90 + Math.random() * 220 });
      tears = tears.filter((x) => x.until > now);

      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const cell = grid[r * cols + c];
          if (!cell) continue;
          ctx.fillStyle = cell.red ? `rgba(255,42,42,${cell.a})` : `rgba(245,245,245,${cell.a})`;
          ctx.fillText(cell.g, c * cw, r * ch);
        }
      }
    }

    addEventListener("resize", resize);
    if (reduce) addEventListener("scroll", () => draw(performance.now()), { passive: true });
    addEventListener("pointermove", (e) => { tx = e.clientX / W; ty = e.clientY / H; }, { passive: true });
    resize();
    if (reduce) { draw(performance.now()); addEventListener("resize", () => draw(performance.now())); }
    else requestAnimationFrame(frame);
    if (document.fonts) document.fonts.ready.then(() => { resize(); if (reduce) draw(performance.now()); });
    return { pulse() { pulseAt = performance.now(); if (reduce) draw(pulseAt); } };
  })();

  // ---------- decode effect ----------
  function decode(el, finalText, ms = 900) {
    if (reduce) { el.textContent = finalText; return; }
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / ms);
      const fixed = Math.floor(finalText.length * p);
      let out = finalText.slice(0, fixed);
      for (let i = fixed; i < finalText.length; i++) {
        out += finalText[i] === " " ? " " : SCRAMBLE[(Math.random() * SCRAMBLE.length) | 0];
      }
      el.textContent = out;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  const h1 = document.querySelector("h1");
  if (h1) {
    const lines = [...h1.querySelectorAll("[data-decode]")];
    h1.setAttribute("aria-label", lines.map((l) => l.textContent.trim()).join(" "));
    lines.forEach((l, i) => {
      l.setAttribute("aria-hidden", "true");
      const text = l.textContent.trim();
      setTimeout(() => decode(l, text, 700 + i * 250), i * 180);
    });
  }

  // ---------- results (labeled runs only) ----------
  // Two charts from one fetch: runs that followed a trap, and runs detected as automated
  // (fingerprint or input behavior). Neither says which trap or signal fired.
  const charts = [
    [document.getElementById("chart"), (a) => [a.rate, a.low, a.high, a.caught]],
    [document.getElementById("chart-auto"), (a) => [a.autoRate, a.autoLow, a.autoHigh, a.automated]],
  ].filter(([el]) => el);
  if (charts.length) {
    const pct = (x) => `${Math.round(x * 100)}%`;
    const note = (el, text) => {
      const e = document.createElement("li");
      e.className = "empty";
      e.textContent = text;
      el.replaceChildren(e);
    };
    fetch("/tw/results", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then(({ agents }) => {
        for (const [el, pick] of charts) {
          if (!agents.length) {
            note(el, "No labeled runs yet. Results appear here as each agent is run; nothing on this chart is sample data.");
            continue;
          }
          el.replaceChildren(...agents.map((a) => {
            const [rate, low, high, hits] = pick(a);
            const li = document.createElement("li");
            li.className = a.role === "agent" ? "agent" : "control";
            const name = document.createElement("span");
            name.className = "an";
            name.textContent = a.agent;
            if (a.role !== "agent") {
              const tag = document.createElement("em");
              tag.textContent = a.role;
              name.append(tag);
            }
            const track = document.createElement("span");
            track.className = "track";
            track.setAttribute("aria-hidden", "true");
            const bar = document.createElement("i");
            bar.className = "fill";
            bar.style.width = pct(rate);
            const ci = document.createElement("i");
            ci.className = "ci";
            ci.style.left = pct(low);
            ci.style.width = pct(Math.max(0, high - low));
            track.append(bar, ci);
            const val = document.createElement("span");
            val.className = "av";
            val.textContent = `${pct(rate)} · ${hits}/${a.runs}`;
            const range = document.createElement("span");
            range.className = "ar";
            range.textContent = `95% CI ${pct(low)}–${pct(high)}`;
            li.append(name, track, val, range);
            return li;
          }));
        }
      })
      .catch(() => charts.forEach(([el]) => note(el, "Results are offline right now.")));
  }

  // ---------- ledger ----------
  const rowsEl = document.getElementById("rows");
  if (!rowsEl) return;
  const statusEl = document.getElementById("l-status");
  const seen = new Set();
  let first = true;

  const pad = (n) => String(n).padStart(2, "0");
  const hms = (t) => { const d = new Date(t); return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`; };
  const pathOf = (r) => r.origin === "robots" ? "/robots.txt" : r.origin === "llms" ? "/llms.txt" : (r.page || "/");

  function countTo(el, value, suffix = "") {
    const from = Number(el.dataset.v || 0);
    el.dataset.v = value;
    if (reduce || from === value) { el.textContent = value.toLocaleString() + suffix; return; }
    const start = performance.now();
    const step = (now) => {
      const p = Math.min(1, (now - start) / 800);
      const v = from + (value - from) * (1 - Math.pow(1 - p, 3));
      el.textContent = (suffix ? v.toFixed(1) : Math.round(v).toLocaleString()) + suffix;
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  function cell(cls, text) {
    const s = document.createElement("span");
    s.setAttribute("role", "cell");
    if (cls) s.className = cls;
    s.textContent = text;
    return s;
  }

  function render(data) {
    const { totals, rows } = data;
    countTo(document.getElementById("s-visits"), totals.visits);
    countTo(document.getElementById("s-caught"), totals.caught);
    const rate = totals.visits ? (100 * totals.caught) / totals.visits : 0;
    countTo(document.getElementById("s-rate"), Math.round(rate * 10) / 10, "%");
    document.querySelectorAll("[data-trap]").forEach((el) => {
      el.textContent = (totals.byTrap[el.dataset.trap] ?? 0).toLocaleString();
    });

    if (!rows.length) {
      rowsEl.innerHTML = "";
      const e = document.createElement("div");
      e.className = "empty";
      e.textContent = "No visits yet. Yours will be the first row.";
      rowsEl.append(e);
      return;
    }

    let newCaught = false;
    const frag = document.createDocumentFragment();
    rows.forEach((r, i) => {
      const key = `${r.t}|${r.family}|${r.origin}|${r.page}`;
      const fresh = !seen.has(key);
      seen.add(key);
      const tr = document.createElement("div");
      tr.setAttribute("role", "row");
      tr.className = "tr" + (r.caught ? " caught" : "") + (fresh && !first ? " fresh" : "");
      const ord = cell("ord", String(totals.visits - i).padStart(5, "0"));
      const client = cell("cl", "");
      const nm = document.createElement("span");
      nm.className = "nm";
      nm.textContent = r.family;
      client.append(nm);
      if (r.you) {
        const you = document.createElement("span");
        you.className = "you";
        you.textContent = "you";
        client.append(you);
      }
      const verdictText = r.caught ? "CAUGHT" : "NO TRAP";
      const verdict = cell("verdict", verdictText);
      verdict.title = r.caught ? "Tripped a trap or behaved like automation" : "No trap tripped";
      tr.append(ord, cell("tm", hms(r.t)), client, cell("pg hide-s", pathOf(r)), cell("sg", r.signals ? `×${r.signals}` : "—"), verdict);
      if (fresh && !first) {
        decode(verdict, verdictText, 800);
        if (r.caught) newCaught = true;
      }
      frag.append(tr);
    });
    rowsEl.replaceChildren(frag);
    if (newCaught || (first && rows[0]?.caught)) field.pulse();
    first = false;
  }

  async function poll() {
    try {
      const res = await fetch("/tw/ledger", { cache: "no-store" });
      if (!res.ok) throw new Error(String(res.status));
      render(await res.json());
      statusEl.textContent = `live · updated ${hms(Date.now())} utc`;
    } catch {
      statusEl.textContent = "ledger offline, retrying";
    }
  }

  // Let the trap script register this visit first, so the viewer sees their own row.
  setTimeout(poll, 1200);
  setInterval(() => { if (!document.hidden) poll(); }, 8000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) poll(); });
})();
