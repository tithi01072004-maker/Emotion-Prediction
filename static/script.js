(() => {
  const EMOJI = { sadness: "😢", joy: "😄", love: "❤️", anger: "😠", fear: "😨", surprise: "😲" };
  const ORDER = ["sadness", "joy", "love", "anger", "fear", "surprise"];
  const COLORS = {
    sadness: ["#5b8cff", "#4fd1d9"], joy: ["#ffc233", "#ff8a3d"], love: ["#ff5c93", "#ff8fb8"],
    anger: ["#ff4d4d", "#ff8a3d"], fear: ["#a46bff", "#5b5bd6"], surprise: ["#2ee6b8", "#5ad1ff"],
  };
  const EXAMPLES = [
    "I can't stop smiling today",
    "I miss how things used to be",
    "I am so furious right now",
    "Something is following me in the dark",
    "I can't believe this just happened!",
    "You mean the whole world to me",
  ];

  const $ = (id) => document.getElementById(id);
  const textEl = $("text"), btn = $("analyze"), result = $("result"), barsEl = $("bars");
  const errEl = $("error"), ring = $("ring-fg"), emojiEl = $("emoji");
  const CIRC = 2 * Math.PI * 52;

  /* ---------- status ---------- */
  async function checkHealth() {
    const s = $("status"), t = $("status-text");
    try {
      const r = await fetch("/health");
      const d = await r.json();
      s.className = "status " + (d.model_loaded ? "ok" : "bad");
      t.textContent = d.model_loaded ? "Model ready" : "Model loading…";
      if (!d.model_loaded) setTimeout(checkHealth, 3000);
    } catch {
      s.className = "status bad"; t.textContent = "Server offline";
      setTimeout(checkHealth, 5000);
    }
  }

  /* ---------- chips ---------- */
  const chips = $("chips");
  EXAMPLES.slice(0, 3).forEach((ex, i) => {
    const b = document.createElement("button");
    b.className = "chip"; b.type = "button";
    b.textContent = ["Joyful", "Nostalgic", "Furious"][i];
    b.onclick = () => { textEl.value = ex; syncInput(); textEl.focus(); analyze(); };
    chips.appendChild(b);
  });
  const shuffle = document.createElement("button");
  shuffle.className = "chip"; shuffle.type = "button"; shuffle.textContent = "🎲 Random";
  shuffle.onclick = () => {
    textEl.value = EXAMPLES[Math.floor(Math.random() * EXAMPLES.length)];
    syncInput(); analyze();
  };
  chips.appendChild(shuffle);

  /* ---------- input ---------- */
  function syncInput() {
    $("count").textContent = textEl.value.length;
    btn.disabled = !textEl.value.trim();
    textEl.style.height = "auto";
    textEl.style.height = Math.min(textEl.scrollHeight, 220) + "px";
  }
  textEl.addEventListener("input", syncInput);
  textEl.addEventListener("keydown", (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key === "Enter") { e.preventDefault(); analyze(); }
  });

  /* ---------- count-up ---------- */
  function countTo(el, to, ms = 1100, dec = 1) {
    const start = performance.now();
    const step = (now) => {
      const p = Math.min((now - start) / ms, 1);
      const eased = 1 - Math.pow(1 - p, 4);
      el.textContent = (to * eased).toFixed(dec);
      if (p < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  /* ---------- render ---------- */
  function buildBars() {
    barsEl.innerHTML = "";
    ORDER.forEach((k, i) => {
      const row = document.createElement("div");
      row.className = "bar"; row.dataset.k = k;
      row.style.setProperty("--i", i);
      row.style.setProperty("--c1", COLORS[k][0]);
      row.style.setProperty("--c2", COLORS[k][1]);
      row.innerHTML = `<span>${EMOJI[k]}</span><span class="name">${k}</span>
        <div class="track"><div class="fill"></div></div><span class="pct">0%</span>`;
      barsEl.appendChild(row);
    });
  }
  buildBars();

  function render(data) {
    const emotion = data.predicted_emotion;
    const probs = data.all_probabilites;

    document.body.dataset.emotion = emotion;
    $("hero-word").textContent = emotion;
    $("label").textContent = emotion;
    emojiEl.textContent = EMOJI[emotion] || "🙂";
    emojiEl.classList.remove("pop"); void emojiEl.offsetWidth; emojiEl.classList.add("pop");

    const conf = data.confidence * 100;
    ring.style.strokeDashoffset = CIRC;
    requestAnimationFrame(() => requestAnimationFrame(() => {
      ring.style.strokeDashoffset = CIRC * (1 - data.confidence);
    }));
    countTo($("conf"), conf);

    buildBars();
    result.classList.remove("show"); void result.offsetWidth; result.classList.add("show");

    barsEl.querySelectorAll(".bar").forEach((row, i) => {
      const k = row.dataset.k, v = (probs[k] || 0) * 100;
      row.classList.toggle("top", k === emotion);
      setTimeout(() => {
        row.querySelector(".fill").style.width = Math.max(v, 0.8) + "%";
        countTo(row.querySelector(".pct"), v, 1000, 1);
        row.querySelector(".pct").dataset.final = v;
      }, 350 + i * 70);
    });
    // append % sign after count finishes
    setTimeout(() => barsEl.querySelectorAll(".pct").forEach(p => {
      p.textContent = parseFloat(p.dataset.final).toFixed(1) + "%";
    }), 350 + 6 * 70 + 1100);

    burst(emotion);
  }

  /* ---------- API ---------- */
  let busy = false;
  async function analyze() {
    const text = textEl.value.trim();
    if (!text || busy) return;
    busy = true; btn.disabled = true; btn.classList.add("loading");
    errEl.classList.remove("show");
    try {
      const r = await fetch("/predict", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      });
      if (!r.ok) {
        let msg = "Something went wrong.";
        try { const j = await r.json(); msg = typeof j.detail === "string" ? j.detail : "Invalid input."; } catch {}
        throw new Error(msg);
      }
      const data = await r.json();
      render(data);
      addHistory(text, data);
    } catch (e) {
      errEl.textContent = e.message || "Could not reach the server.";
      errEl.classList.add("show");
    } finally {
      busy = false; btn.classList.remove("loading"); btn.disabled = !textEl.value.trim();
    }
  }
  btn.addEventListener("click", analyze);

  /* ---------- history ---------- */
  let history = [];
  try { history = JSON.parse(localStorage.getItem("moodscope") || "[]"); } catch {}
  function saveHistory() { try { localStorage.setItem("moodscope", JSON.stringify(history)); } catch {} }
  function renderHistory() {
    const ul = $("history"); ul.innerHTML = "";
    $("history-sec").hidden = history.length === 0;
    history.forEach((h) => {
      const li = document.createElement("li");
      li.innerHTML = `<span>${EMOJI[h.emotion]}</span><span class="h-text"></span>
        <span class="h-meta">${h.emotion} · ${(h.confidence * 100).toFixed(0)}%</span>`;
      li.querySelector(".h-text").textContent = h.text;
      li.onclick = () => { textEl.value = h.text; syncInput(); analyze(); window.scrollTo({ top: 0, behavior: "smooth" }); };
      ul.appendChild(li);
    });
  }
  function addHistory(text, d) {
    history = [{ text, emotion: d.predicted_emotion, confidence: d.confidence },
      ...history.filter(h => h.text !== text)].slice(0, 5);
    saveHistory(); renderHistory();
  }
  $("clear").onclick = () => { history = []; saveHistory(); renderHistory(); };

  /* ---------- background particles ---------- */
  const cv = $("bg"), ctx = cv.getContext("2d");
  let W, H, parts = [], mouse = { x: -999, y: -999 }, burstPts = [];
  const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;

  function resize() {
    const dpr = Math.min(devicePixelRatio || 1, 2);
    W = cv.width = innerWidth * dpr; H = cv.height = innerHeight * dpr;
    cv.style.width = innerWidth + "px"; cv.style.height = innerHeight + "px";
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const n = Math.floor((innerWidth * innerHeight) / 16000);
    parts = Array.from({ length: Math.min(n, 90) }, () => ({
      x: Math.random() * innerWidth, y: Math.random() * innerHeight,
      vx: (Math.random() - .5) * .25, vy: (Math.random() - .5) * .25,
      r: Math.random() * 1.6 + .4,
    }));
  }
  addEventListener("resize", resize); resize();
  addEventListener("pointermove", (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });

  function accentColor() {
    return getComputedStyle(document.body).getPropertyValue("--accent").trim() || "#8b8fff";
  }

  function burst(emotion) {
    if (reduce) return;
    const rect = emojiEl.getBoundingClientRect();
    const cx = rect.left + rect.width / 2, cy = rect.top + rect.height / 2;
    for (let i = 0; i < 28; i++) {
      const a = Math.random() * Math.PI * 2, s = Math.random() * 4 + 1.5;
      burstPts.push({ x: cx, y: cy, vx: Math.cos(a) * s, vy: Math.sin(a) * s, life: 1, c: COLORS[emotion][i % 2] });
    }
  }

  function frame() {
    ctx.clearRect(0, 0, innerWidth, innerHeight);
    const col = accentColor();
    ctx.fillStyle = col;
    for (const p of parts) {
      p.x += p.vx; p.y += p.vy;
      if (p.x < 0 || p.x > innerWidth) p.vx *= -1;
      if (p.y < 0 || p.y > innerHeight) p.vy *= -1;
      const dx = p.x - mouse.x, dy = p.y - mouse.y, d = Math.hypot(dx, dy);
      if (d < 120) { p.x += dx / d * 1.2; p.y += dy / d * 1.2; }
      ctx.globalAlpha = .55;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
    }
    // connecting lines
    ctx.strokeStyle = col; ctx.lineWidth = .6;
    for (let i = 0; i < parts.length; i++) {
      for (let j = i + 1; j < parts.length; j++) {
        const a = parts[i], b = parts[j], d = Math.hypot(a.x - b.x, a.y - b.y);
        if (d < 110) { ctx.globalAlpha = (1 - d / 110) * .16; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x, b.y); ctx.stroke(); }
      }
    }
    // burst particles
    for (let i = burstPts.length - 1; i >= 0; i--) {
      const b = burstPts[i];
      b.x += b.vx; b.y += b.vy; b.vx *= .96; b.vy *= .96; b.life -= .02;
      if (b.life <= 0) { burstPts.splice(i, 1); continue; }
      ctx.globalAlpha = b.life; ctx.fillStyle = b.c;
      ctx.beginPath(); ctx.arc(b.x, b.y, 2.2 * b.life + .5, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
    if (!reduce) requestAnimationFrame(frame);
  }
  frame();

  /* ---------- panel tilt ---------- */
  const panel = $("panel");
  if (!reduce && matchMedia("(hover: hover)").matches) {
    panel.addEventListener("pointermove", (e) => {
      const r = panel.getBoundingClientRect();
      const x = (e.clientX - r.left) / r.width - .5, y = (e.clientY - r.top) / r.height - .5;
      panel.style.transform = `perspective(1100px) rotateY(${x * 2.2}deg) rotateX(${-y * 2.2}deg)`;
    });
    panel.addEventListener("pointerleave", () => { panel.style.transform = ""; });
    panel.style.transition = "transform .35s cubic-bezier(.22,1,.36,1)";
  }

  renderHistory(); syncInput(); checkHealth();
})();
