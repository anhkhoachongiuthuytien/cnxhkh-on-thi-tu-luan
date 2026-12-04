(() => {
  const { topics: TOPICS, questions: QUESTIONS } = window.CNXHKH_DATA;
  const STORAGE_KEY = "cnxhkh_rescue_v5";
  const THEME_KEY = "cnxhkh_theme_v3";

  let progress = loadProgress(); // { [id]: { status:'mastered'|'wrong', flashDone?:bool, graded?:bool, optionsOrder?, selectedDispIndices? } }
  let currentView = "sprint"; // 'sprint' | 'flash' | 'quiz'
  let activeTopic = 1; // 0 = all, 1..9 = topic, -1 = wrong drill

  // Quiz state
  let deck = [];
  let deckIdx = 0;
  let sessionStats = { answered: 0, perfect: 0, missedIds: [] };
  let streak = 0;
  let currentOptionsOrder = [];
  let selectedIndices = new Set();
  let isGraded = false;
  let navDirection = "next";

  // Sprint state
  let isSprintCloze = false;

  // Flashcard state
  let flashQueue = [];
  let flashIdx = 0;
  let isFlashFlipped = false;

  // ==================== STORAGE & THEME ====================
  function loadProgress() {
    try { return JSON.parse(localStorage.getItem(STORAGE_KEY) || "{}"); } catch { return {}; }
  }
  function saveProgress() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(progress)); } catch {}
  }

  function initTheme() {
    applyTheme(localStorage.getItem(THEME_KEY) || "dark");
  }
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = document.getElementById("btn-theme");
    if (btn) btn.textContent = theme === "dark" ? "☀️ Sáng" : "🌙 Tối";
  }
  window.toggleTheme = function () {
    const cur = document.documentElement.getAttribute("data-theme") || "dark";
    const next = cur === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  };

  // ==================== COUNTDOWN TO 15:30 TODAY ====================
  function updateCountdown() {
    const el = document.getElementById("countdown-pill");
    if (!el) return;
    const now = new Date();
    const target = new Date(now);
    target.setHours(15, 30, 0, 0);
    const diffMs = target - now;
    if (diffMs <= 0) {
      el.textContent = "🎯 Chúc bạn thi tốt 15:30!";
      return;
    }
    const hrs = Math.floor(diffMs / 3600000);
    const mins = Math.floor((diffMs % 3600000) / 60000);
    const secs = Math.floor((diffMs % 60000) / 1000);
    const pad = n => String(n).padStart(2, "0");
    el.textContent = `⏳ Còn ${hrs}h ${pad(mins)}p ${pad(secs)}s tới 15:30`;
  }
  updateCountdown();
  setInterval(updateCountdown, 1000);

  // ==================== CONFETTI ENGINE ====================
  const confettiCanvas = document.getElementById("confetti-canvas");
  const ctx = confettiCanvas ? confettiCanvas.getContext("2d") : null;
  let particles = [];
  let confettiRaf = null;

  function resizeConfetti() {
    if (!confettiCanvas) return;
    confettiCanvas.width = window.innerWidth;
    confettiCanvas.height = window.innerHeight;
  }
  window.addEventListener("resize", () => {
    resizeConfetti();
    positionNavIndicator();
  });
  resizeConfetti();

  function launchConfetti(count = 44) {
    if (!ctx || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const colors = ["#7c5cff", "#38bdf8", "#34d399", "#fbbf24", "#f472b6", "#a78bfa"];
    const originX = window.innerWidth * 0.5;
    const originY = window.innerHeight * 0.36;

    for (let i = 0; i < count; i++) {
      const angle = (Math.random() * Math.PI * 1.4) - Math.PI * 1.2;
      const speed = 5 + Math.random() * 9;
      particles.push({
        x: originX + (Math.random() - 0.5) * 160,
        y: originY + (Math.random() - 0.5) * 40,
        vx: Math.cos(angle) * speed + (Math.random() - 0.5) * 3,
        vy: Math.sin(angle) * speed - 2.5,
        w: 6 + Math.random() * 6,
        h: 4 + Math.random() * 4,
        rot: Math.random() * 360,
        vRot: (Math.random() - 0.5) * 14,
        color: colors[Math.floor(Math.random() * colors.length)],
        life: 1
      });
    }
    if (!confettiRaf) tickConfetti();
  }

  function tickConfetti() {
    ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
    particles = particles.filter(p => p.life > 0.02);
    for (const p of particles) {
      p.x += p.vx;
      p.y += p.vy;
      p.vy += 0.28;
      p.vx *= 0.99;
      p.rot += p.vRot;
      p.life -= 0.015;
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.life);
      ctx.translate(p.x, p.y);
      ctx.rotate((p.rot * Math.PI) / 180);
      ctx.fillStyle = p.color;
      ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h);
      ctx.restore();
    }
    if (particles.length > 0) {
      confettiRaf = requestAnimationFrame(tickConfetti);
    } else {
      ctx.clearRect(0, 0, confettiCanvas.width, confettiCanvas.height);
      confettiRaf = null;
    }
  }

  function spawnComboPop(text) {
    const chip = document.getElementById("streak-chip");
    if (!chip) return;
    chip.classList.remove("bump");
    void chip.offsetWidth;
    chip.classList.add("bump");
    const pop = document.createElement("span");
    pop.className = "combo-float";
    pop.textContent = text;
    chip.appendChild(pop);
    setTimeout(() => pop.remove(), 980);
  }

  // ==================== SLIDING NAV INDICATOR ====================
  function positionNavIndicator() {
    const nav = document.getElementById("segmented-nav");
    const ind = document.getElementById("nav-indicator");
    const activeBtn = nav ? nav.querySelector(".nav-tab.active") : null;
    if (!nav || !ind || !activeBtn) return;
    ind.style.width = `${activeBtn.offsetWidth}px`;
    ind.style.transform = `translateX(${activeBtn.offsetLeft - 4}px)`;
  }

  // ==================== HELPERS ====================
  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function renderRichBullet(text, clozeOn) {
    return escapeHtml(text).replace(/\{\{(.*?)\}\}/g, (_, kw) => {
      const cls = clozeOn ? "kw cloze-hidden" : "kw";
      return `<span class="${cls}" onclick="toggleSingleCloze(this)">${kw}</span>`;
    });
  }

  window.toggleSingleCloze = function (el) {
    if (el.classList.contains("cloze-hidden")) {
      el.classList.remove("cloze-hidden");
      el.classList.add("cloze-revealed");
    } else if (el.classList.contains("cloze-revealed")) {
      el.classList.remove("cloze-revealed");
      el.classList.add("cloze-hidden");
    }
  };

  function shuffleArray(arr) {
    const a = [...arr];
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  const getQuestionById = id => QUESTIONS.find(q => q.id === id);
  const getWrongQuestionIds = () => QUESTIONS.filter(q => progress[q.id]?.status === "wrong").map(q => q.id);
  const isItemMastered = id => progress[id]?.status === "mastered" || progress[id]?.flashDone === true;

  // ==================== TOPIC STRIP & VIEW SWITCHING ====================
  window.selectTopic = function (topicId) {
    activeTopic = topicId;
    if (currentView === "sprint") {
      if (activeTopic <= 0) activeTopic = 1;
      renderSprintView();
    } else if (currentView === "flash") {
      initFlashDeck(activeTopic);
    } else {
      buildDeck(activeTopic);
    }
    renderTopicStrip();
  };

  window.switchView = function (view) {
    currentView = view;
    ["sprint", "flash", "quiz"].forEach(v => {
      document.getElementById(`view-${v}`).classList.toggle("hidden", v !== view);
      document.getElementById(`tab-${v}`).classList.toggle("active", v === view);
    });
    document.getElementById("quiz-settings-bar").classList.toggle("hidden", view !== "quiz");
    requestAnimationFrame(positionNavIndicator);

    if (view === "sprint") {
      if (activeTopic <= 0) activeTopic = 1;
      renderSprintView();
    } else if (view === "flash") {
      initFlashDeck(activeTopic === -1 ? 0 : activeTopic);
    } else {
      buildDeck(activeTopic);
    }
    renderTopicStrip();
  };

  function renderTopicStrip() {
    const strip = document.getElementById("topic-strip");
    const allDone = QUESTIONS.filter(q => isItemMastered(q.id)).length;

    let html = "";
    if (currentView !== "sprint") {
      html += `<button class="topic-pill ${activeTopic === 0 ? "active" : ""}" onclick="selectTopic(0)">Tất cả<span class="topic-count">(${allDone}/${QUESTIONS.length})</span></button>`;
    }
    TOPICS.forEach(t => {
      const tQs = QUESTIONS.filter(q => q.topic === t.id);
      const done = tQs.filter(q => isItemMastered(q.id)).length;
      const isAct = activeTopic === t.id;
      const cls = isAct ? "active" : done === tQs.length ? "done" : "";
      html += `<button class="topic-pill ${cls}" onclick="selectTopic(${t.id})" title="${escapeHtml(t.title)}">${t.short}<span class="topic-count">(${done}/${tQs.length})</span></button>`;
    });
    strip.innerHTML = html;
  }

  function updateHeaderStats() {
    const mastered = QUESTIONS.filter(q => isItemMastered(q.id)).length;
    const wrongCount = getWrongQuestionIds().length;
    document.getElementById("stat-mastered").textContent = `${mastered}/${QUESTIONS.length}`;
    document.getElementById("stat-streak").textContent = streak >= 3 ? `🔥 ${streak}` : `${streak}`;
    document.getElementById("wrong-count").textContent = wrongCount;

    const streakChip = document.getElementById("streak-chip");
    if (streakChip) streakChip.classList.toggle("on-fire", streak >= 3);

    const ring = document.getElementById("ring-progress");
    if (ring) {
      const circumference = 119.38;
      ring.style.strokeDashoffset = (circumference * (1 - mastered / QUESTIONS.length)).toFixed(2);
    }
  }

  // ==================== VIEW 1: SPRINT STUDY (THẦN CHÚ + Ý 1 DÒNG) ====================
  window.toggleSprintCloze = function () {
    isSprintCloze = !isSprintCloze;
    renderSprintView();
  };

  window.toggleFullTextDrawer = function (id) {
    const el = document.getElementById(`ft-${id}`);
    if (el) el.classList.toggle("hidden");
  };

  window.goFlashForTopic = function (topicId) {
    activeTopic = topicId;
    switchView("flash");
  };

  window.goQuizForTopic = function (topicId) {
    activeTopic = topicId;
    switchView("quiz");
  };

  function renderSprintView() {
    const t = TOPICS.find(x => x.id === activeTopic) || TOPICS[0];
    const tQs = QUESTIONS.filter(q => q.topic === t.id);
    const nextTopic = TOPICS.find(x => x.id === t.id + 1);
    const container = document.getElementById("sprint-container");

    const topCard = `
      <div class="glass-card essay-card" style="--i:0">
        <div style="display:flex; justify-content:space-between; align-items:flex-start; gap:10px; flex-wrap:wrap;">
          <div>
            <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
              <span class="pill pill-primary">${t.short}</span>
              <span class="pill pill-neutral">⏱️ ~${t.estMin} phút thuộc khung</span>
              <span class="pill pill-neutral">${tQs.length} mục cốt lõi</span>
            </div>
            <h2 style="margin:8px 0 0; font-size:18px; line-height:1.35;">${escapeHtml(t.title)}</h2>
          </div>
          <div style="display:flex; gap:7px; flex-wrap:wrap;">
            <button class="btn btn-sm" onclick="toggleSprintCloze()">${isSprintCloze ? "👁️ Hiện hết từ khóa" : "🙈 Che từ khóa nhẩm"}</button>
            <button class="btn btn-sm btn-primary" onclick="goQuizForTopic(${t.id})">⚡ Test ${t.short} →</button>
          </div>
        </div>

        <div class="mantra-box">
          <div class="mantra-label">🔑 CÂU THẦN CHÚ NHỚ KHUNG TRONG 10 GIÂY (ĐỌC TO 3 LẦN)</div>
          <div class="mantra-text">${escapeHtml(t.mantra)}</div>
        </div>
      </div>
    `;

    const sectionsHtml = tQs.map((q, idx) => {
      const done = isItemMastered(q.id);
      const stBadge = progress[q.id]?.status === "mastered"
        ? `<span class="pill pill-success">✓ Đã thuộc trắc nghiệm</span>`
        : progress[q.id]?.flashDone
          ? `<span class="pill pill-success">✓ Đã nhớ Flashcard</span>`
          : progress[q.id]?.status === "wrong"
            ? `<span class="pill pill-warning">⚠ Đang sai</span>`
            : `<span class="pill pill-neutral">Chưa test</span>`;

      return `
        <div class="glass-card essay-card" style="--i:${idx + 1}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:15px; color:var(--primary);">${idx + 1}. ${escapeHtml(q.section)}</strong>
            <div style="display:flex; align-items:center; gap:6px; flex-wrap:wrap;">
              ${stBadge}
              <button class="btn btn-sm" onclick="toggleFullTextDrawer('${q.id}')">📄 Văn mẫu PDF</button>
            </div>
          </div>

          <div style="display:flex; flex-direction:column; gap:7px; font-size:14.3px;">
            ${q.shortBullets.map(b => `<div>${renderRichBullet(b, isSprintCloze)}</div>`).join("")}
          </div>

          <div id="ft-${q.id}" class="fulltext-drawer hidden">
            <div style="font-weight:800; color:var(--text); font-size:12.5px;">Nguyên văn đầy đủ để triển khai vào bài thi:</div>
            ${q.fullText.map(p => `<div>• ${escapeHtml(p)}</div>`).join("")}
          </div>
        </div>
      `;
    }).join("");

    const bottomActions = `
      <div class="glass-card" style="padding:16px 18px; display:flex; flex-wrap:wrap; justify-content:space-between; align-items:center; gap:10px;">
        <div style="font-size:13.5px; color:var(--muted);">Nhẩm xong <strong style="color:var(--text);">${t.short}</strong>? Chốt trí nhớ ngay bằng Flashcard 3D hoặc Trắc nghiệm:</div>
        <div style="display:flex; gap:8px; flex-wrap:wrap;">
          <button class="btn" onclick="goFlashForTopic(${t.id})">🃏 Lật Flashcard ${t.short}</button>
          <button class="btn btn-primary" onclick="goQuizForTopic(${t.id})">⚡ Làm Trắc Nghiệm ${t.short} →</button>
          ${nextTopic ? `<button class="btn" onclick="selectTopic(${nextTopic.id})">Sang ${nextTopic.short} →</button>` : ""}
        </div>
      </div>
    `;

    container.innerHTML = topCard + sectionsHtml + bottomActions;
  }

  // ==================== VIEW 2: 3D FLASHCARDS ====================
  function initFlashDeck(topicId) {
    activeTopic = topicId;
    const list = topicId === 0
      ? QUESTIONS.map(q => q.id)
      : QUESTIONS.filter(q => q.topic === topicId).map(q => q.id);
    flashQueue = [...list];
    flashIdx = 0;
    isFlashFlipped = false;
    renderFlashcard();
  }

  function renderFlashcard() {
    if (flashQueue.length === 0) return;
    const q = getQuestionById(flashQueue[flashIdx]);
    const t = TOPICS.find(x => x.id === q.topic);

    document.getElementById("flash-deck-label").textContent = activeTopic === 0
      ? `Flashcard: Toàn bộ 9 Câu (${flashQueue.length} thẻ)`
      : `Flashcard: ${t.short} — ${t.title}`;
    document.getElementById("flash-counter").textContent = `Thẻ ${flashIdx + 1} / ${flashQueue.length}`;
    document.getElementById("flash-progress-fill").style.width = `${Math.round(((flashIdx + 1) / flashQueue.length) * 100)}%`;

    document.getElementById("flash-front-badge").textContent = `${t.short} • ${q.shortSection}`;
    document.getElementById("flash-front-q").textContent = q.flashPrompt;

    document.getElementById("flash-back-badge").textContent = `${t.short} • Đáp án khung ý`;
    document.getElementById("flash-back-bullets").innerHTML = q.shortBullets
      .map(b => `<div>${renderRichBullet(b, false)}</div>`)
      .join("");
    document.getElementById("flash-back-tip").textContent = q.essayTip;

    isFlashFlipped = false;
    document.getElementById("flash-card").classList.remove("flipped");
  }

  window.flipFlashcard = function () {
    isFlashFlipped = !isFlashFlipped;
    document.getElementById("flash-card").classList.toggle("flipped", isFlashFlipped);
  };

  window.prevFlashcard = function () {
    if (flashIdx > 0) {
      flashIdx--;
      renderFlashcard();
    }
  };

  window.markFlashcard = function (remembered) {
    const id = flashQueue[flashIdx];
    const prev = progress[id] || { attempts: 0 };
    if (remembered) {
      progress[id] = { ...prev, flashDone: true };
      saveProgress();
      streak++;
      launchConfetti(24);
      spawnComboPop("✓ Nhớ thẻ!");
    } else {
      streak = 0;
      // Push to end of queue so user sees it again!
      flashQueue.push(id);
    }
    updateHeaderStats();
    renderTopicStrip();

    if (flashIdx < flashQueue.length - 1) {
      flashIdx++;
      renderFlashcard();
    } else {
      launchConfetti(70);
      alert("Xuất sắc! Bạn đã lật xong toàn bộ bộ Flashcard này. Chuyển sang Trắc nghiệm để khóa chặt trí nhớ nhé!");
      goQuizForTopic(activeTopic);
    }
  };

  // ==================== VIEW 3: MULTIPLE-SELECT QUIZ ====================
  function buildDeck(topicId) {
    activeTopic = topicId;
    let ids;
    if (topicId === -1) {
      ids = getWrongQuestionIds();
      if (ids.length === 0) ids = QUESTIONS.filter(q => progress[q.id]?.status !== "mastered").map(q => q.id);
      if (ids.length === 0) ids = QUESTIONS.map(q => q.id);
    } else if (topicId === 0) {
      ids = QUESTIONS.map(q => q.id);
    } else {
      ids = QUESTIONS.filter(q => q.topic === topicId).map(q => q.id);
    }

    if (document.getElementById("opt-shuffle-q").checked) {
      ids = shuffleArray(ids);
    }

    deck = ids;
    deckIdx = 0;
    navDirection = "next";
    sessionStats = { answered: 0, perfect: 0, missedIds: [] };

    document.getElementById("summary-card").classList.add("hidden");
    document.getElementById("quiz-card").classList.remove("hidden");

    loadCurrentQuestion();
    renderTopicStrip();
    updateHeaderStats();
  }

  window.startWrongDrill = function () {
    const wrongIds = getWrongQuestionIds();
    if (wrongIds.length === 0 && QUESTIONS.every(q => progress[q.id]?.status === "mastered")) {
      launchConfetti(80);
      alert(`Xuất sắc! Bạn đã đúng 100% toàn bộ ${QUESTIONS.length} mục của cả 9 câu đề cương!`);
      return;
    }
    wrongIds.forEach(id => {
      if (progress[id]) {
        progress[id].graded = false;
        delete progress[id].selectedDispIndices;
        delete progress[id].optionsOrder;
      }
    });
    saveProgress();
    activeTopic = -1;
    switchView("quiz");
  };

  window.restartCurrentDeck = function () {
    const hasGraded = deck.some(id => progress[id]?.graded);
    if (hasGraded) {
      if (!confirm(`Làm lại toàn bộ ${deck.length} phần trong bộ đang chọn? (Tiến độ câu khác vẫn giữ nguyên)`)) return;
      deck.forEach(id => {
        if (progress[id]) {
          progress[id].graded = false;
          delete progress[id].selectedDispIndices;
          delete progress[id].optionsOrder;
          delete progress[id].status;
        }
      });
      saveProgress();
    }
    buildDeck(activeTopic);
  };

  window.jumpToDeckIndex = function (idx) {
    if (idx < 0 || idx >= deck.length) return;
    navDirection = idx >= deckIdx ? "next" : "prev";
    deckIdx = idx;
    document.getElementById("summary-card").classList.add("hidden");
    document.getElementById("quiz-card").classList.remove("hidden");
    loadCurrentQuestion();
  };

  function animateStageEntrance() {
    const card = document.getElementById("quiz-card");
    if (!card) return;
    card.classList.remove("anim-next", "anim-prev");
    void card.offsetWidth;
    card.classList.add(navDirection === "prev" ? "anim-prev" : "anim-next");
  }

  function loadCurrentQuestion() {
    if (deck.length === 0) return;
    const q = getQuestionById(deck[deckIdx]);
    const saved = progress[q.id];

    if (saved && saved.graded && Array.isArray(saved.optionsOrder) && saved.optionsOrder.length === q.options.length) {
      currentOptionsOrder = [...saved.optionsOrder];
      selectedIndices = new Set(saved.selectedDispIndices || []);
      isGraded = true;
      renderQuestion(true);
      applyGradedView(q, false);
    } else {
      const raw = q.options.map((_, i) => i);
      currentOptionsOrder = document.getElementById("opt-shuffle-opts").checked ? shuffleArray(raw) : raw;
      selectedIndices = new Set();
      isGraded = false;
      renderQuestion(true);
    }
  }

  window.retryCurrentQuestion = function () {
    const q = getQuestionById(deck[deckIdx]);
    if (progress[q.id]) {
      progress[q.id].graded = false;
      delete progress[q.id].selectedDispIndices;
      delete progress[q.id].optionsOrder;
      saveProgress();
    }
    const raw = q.options.map((_, i) => i);
    currentOptionsOrder = document.getElementById("opt-shuffle-opts").checked ? shuffleArray(raw) : raw;
    selectedIndices = new Set();
    isGraded = false;
    navDirection = "next";
    renderQuestion(true);
  };

  window.toggleOption = function (dispIdx, ev) {
    if (isGraded) return;
    if (selectedIndices.has(dispIdx)) selectedIndices.delete(dispIdx);
    else selectedIndices.add(dispIdx);

    const cards = document.querySelectorAll("#options-list .opt-card");
    const targetCard = cards[dispIdx];
    if (targetCard) {
      const isPicked = selectedIndices.has(dispIdx);
      targetCard.classList.toggle("selected", isPicked);
      targetCard.setAttribute("aria-checked", String(isPicked));
      if (ev && ev.clientX) {
        const rect = targetCard.getBoundingClientRect();
        const size = Math.max(rect.width, rect.height) * 0.6;
        const r = document.createElement("span");
        r.className = "ripple";
        r.style.width = `${size}px`;
        r.style.height = `${size}px`;
        r.style.left = `${ev.clientX - rect.left - size / 2}px`;
        r.style.top = `${ev.clientY - rect.top - size / 2}px`;
        targetCard.appendChild(r);
        setTimeout(() => r.remove(), 580);
      }
    } else {
      renderOptionsOnly(false);
    }
    document.getElementById("btn-grade").disabled = selectedIndices.size === 0;
  };

  function computeGradeMetrics(q) {
    let totalCorrect = 0, pickedCorrect = 0, pickedWrong = 0, missedCorrect = 0;
    currentOptionsOrder.forEach((origIdx, dispIdx) => {
      const isCorrect = q.options[origIdx].correct;
      const isPicked = selectedIndices.has(dispIdx);
      if (isCorrect) totalCorrect++;
      if (isCorrect && isPicked) pickedCorrect++;
      if (!isCorrect && isPicked) pickedWrong++;
      if (isCorrect && !isPicked) missedCorrect++;
    });
    return { totalCorrect, pickedCorrect, pickedWrong, missedCorrect, isPerfect: pickedCorrect === totalCorrect && pickedWrong === 0 };
  }

  function applyGradedView(q, isFreshSubmit = true) {
    const { totalCorrect, pickedCorrect, pickedWrong, missedCorrect, isPerfect } = computeGradeMetrics(q);
    const banner = document.getElementById("verdict-banner");
    const vTitle = document.getElementById("verdict-title");
    const vStats = document.getElementById("verdict-stats");
    const vSub = document.getElementById("verdict-sub");

    banner.className = "verdict " + (isPerfect ? "success" : pickedCorrect > 0 ? "warning" : "error");
    if (isPerfect) {
      vTitle.textContent = isFreshSubmit ? "✓ Chính xác tuyệt đối! Đã đánh dấu Thuộc" : "✓ Đáp án đã lưu — Chính xác tuyệt đối";
      vStats.textContent = `Đúng ${pickedCorrect}/${totalCorrect} ý • 0 lỗi`;
      vSub.textContent = "Bạn đã nắm chắc phần này. Bấm 'Làm lại phần này' nếu muốn test lại.";
    } else if (pickedCorrect > 0) {
      vTitle.textContent = isFreshSubmit ? "⚠ Đúng một phần — Đã đưa vào Ôn câu sai" : "⚠ Đáp án đã lưu — Đúng một phần";
      vStats.textContent = `Đúng ${pickedCorrect}/${totalCorrect} • Thiếu ${missedCorrect} • Nhầm ${pickedWrong}`;
      vSub.textContent = "Xem ý bỏ sót (vàng) và ý bẫy (đỏ) bên dưới rồi bấm Làm lại phần này để thuộc ngay.";
    } else {
      vTitle.textContent = isFreshSubmit ? "✕ Chưa chính xác — Đã đưa vào Ôn câu sai" : "✕ Đáp án đã lưu — Chưa chính xác";
      vStats.textContent = `Đúng 0/${totalCorrect} • Nhầm ${pickedWrong}`;
      vSub.textContent = "Đọc kỹ giải thích và Mẹo nhớ tự luận bên dưới rồi bấm Làm lại phần này.";
    }

    document.getElementById("tip-box").classList.remove("hidden");
    document.getElementById("tip-text").textContent = q.essayTip;
    document.getElementById("btn-grade").classList.add("hidden");
    const btnNext = document.getElementById("btn-next");
    btnNext.classList.remove("hidden");
    btnNext.textContent = deckIdx < deck.length - 1 ? "Phần tiếp theo →" : "Xem tổng kết →";
    document.getElementById("btn-retry-single").classList.remove("hidden");

    renderOptionsOnly(false);
    renderStatusBadge(q);
  }

  window.gradeCurrentQuestion = function () {
    if (isGraded || selectedIndices.size === 0) return;
    isGraded = true;
    const q = getQuestionById(deck[deckIdx]);
    const { isPerfect } = computeGradeMetrics(q);
    const prev = progress[q.id] || { attempts: 0 };

    progress[q.id] = {
      ...prev,
      status: isPerfect ? "mastered" : "wrong",
      attempts: (prev.attempts || 0) + 1,
      graded: true,
      optionsOrder: [...currentOptionsOrder],
      selectedDispIndices: [...selectedIndices]
    };
    saveProgress();

    sessionStats.answered++;
    if (isPerfect) {
      sessionStats.perfect++;
      streak++;
      sessionStats.missedIds = sessionStats.missedIds.filter(id => id !== q.id);
      launchConfetti(streak >= 3 ? 64 : 42);
      spawnComboPop(streak >= 3 ? `+1 Thuộc! 🔥×${streak}` : "+1 Thuộc! ✓");
    } else {
      streak = 0;
      if (!sessionStats.missedIds.includes(q.id)) sessionStats.missedIds.push(q.id);
    }

    applyGradedView(q, true);
    renderSectionStepper();
    renderTopicStrip();
    updateHeaderStats();
  };

  window.nextQuestion = function () {
    if (deckIdx < deck.length - 1) {
      navDirection = "next";
      deckIdx++;
      loadCurrentQuestion();
    } else {
      showSummary();
    }
  };

  window.prevQuestion = function () {
    if (deckIdx > 0) {
      navDirection = "prev";
      deckIdx--;
      loadCurrentQuestion();
    }
  };

  function showSummary() {
    document.getElementById("quiz-card").classList.add("hidden");
    const sumCard = document.getElementById("summary-card");
    sumCard.classList.remove("hidden", "anim-next");
    void sumCard.offsetWidth;
    sumCard.classList.add("anim-next");

    const total = deck.length;
    const missedCount = sessionStats.missedIds.length;
    const perfectCount = Math.max(0, total - missedCount);
    const acc = total > 0 ? Math.round((perfectCount / total) * 100) : 0;

    if (missedCount === 0 && total > 0) launchConfetti(90);

    document.getElementById("sum-perfect").textContent = `${perfectCount}/${total}`;
    document.getElementById("sum-missed").textContent = missedCount;
    document.getElementById("sum-acc").textContent = `${acc}%`;
    document.getElementById("summary-desc").textContent = missedCount === 0
      ? "Tuyệt vời! Bạn đã đạt 100% bộ này — chuyển sang Câu tiếp theo ngay cho kịp tiến độ nhé!"
      : `Còn ${missedCount} phần chưa đạt 100%. Bấm 'Ôn lại các phần chưa thuộc' để quét sạch lỗi sai.`;

    const missedList = document.getElementById("summary-missed-list");
    missedList.innerHTML = missedCount > 0
      ? `<div style="font-size:12px; font-weight:800; color:var(--muted);">Các phần cần ôn lại</div>` +
        sessionStats.missedIds.map(id => {
          const q = getQuestionById(id), t = TOPICS.find(x => x.id === q.topic);
          return `<div class="metric-chip" style="text-align:left; padding:12px 14px;">
            <div style="font-size:12px; font-weight:800; color:var(--warning);">${t.short} • ${escapeHtml(q.section)}</div>
            <div style="font-size:13.5px; margin-top:3px;">${escapeHtml(q.stem)}</div>
          </div>`;
        }).join("")
      : "";

    document.getElementById("btn-sum-drill").classList.toggle("hidden", getWrongQuestionIds().length === 0);
    document.getElementById("progress-fill").style.width = "100%";
  }

  function renderSectionStepper() {
    const el = document.getElementById("section-stepper");
    if (!el) return;
    if (activeTopic === 0) { el.classList.add("hidden"); return; }
    el.classList.remove("hidden");
    el.innerHTML = deck.map((id, idx) => {
      const q = getQuestionById(id);
      const st = progress[id]?.status;
      const isCur = idx === deckIdx;
      const cls = isCur ? "current" : st === "mastered" ? "mastered" : st === "wrong" ? "wrong" : "";
      const mark = st === "mastered" ? "✓ " : st === "wrong" ? "⚠ " : "";
      const label = activeTopic === -1 ? `C${q.topic} • ${q.shortSection}` : `${idx + 1}. ${q.shortSection}`;
      return `<button class="sec-chip ${cls}" onclick="jumpToDeckIndex(${idx})" title="${escapeHtml(q.section)}">${mark}${escapeHtml(label)}</button>`;
    }).join("");
  }

  function renderQuestion(withEntrance = false) {
    const q = getQuestionById(deck[deckIdx]);
    const topicObj = TOPICS.find(t => t.id === q.topic);
    const correctCount = q.options.filter(o => o.correct).length;
    const showHint = document.getElementById("opt-hint").checked;

    const deckLabel = activeTopic === 0
      ? `Toàn bộ 9 Câu (${QUESTIONS.length} phần)`
      : activeTopic === -1
        ? `Khoanh vùng câu sai (${deck.length} phần)`
        : `${topicObj.short} — ${topicObj.title}`;
    document.getElementById("deck-label").textContent = deckLabel;
    document.getElementById("q-counter").textContent = `Phần ${deckIdx + 1} / ${deck.length}`;
    document.getElementById("progress-fill").style.width = `${Math.round((deckIdx / deck.length) * 100)}%`;

    document.getElementById("q-topic-badge").textContent = topicObj.short;
    document.getElementById("q-section-badge").textContent = q.section;
    document.getElementById("q-hint-badge").textContent = showHint ? `Chọn ${correctCount} đáp án đúng` : "Chọn TẤT CẢ đáp án đúng";

    document.getElementById("q-stem").textContent = q.stem;
    renderStatusBadge(q);
    renderSectionStepper();

    document.getElementById("verdict-banner").classList.add("hidden");
    document.getElementById("tip-box").classList.add("hidden");

    const btnGrade = document.getElementById("btn-grade");
    btnGrade.classList.remove("hidden");
    btnGrade.disabled = selectedIndices.size === 0;
    document.getElementById("btn-next").classList.add("hidden");
    document.getElementById("btn-retry-single").classList.add("hidden");
    document.getElementById("btn-prev").disabled = deckIdx === 0;

    if (!isGraded) renderOptionsOnly(withEntrance);
    if (withEntrance) animateStageEntrance();
  }

  function renderStatusBadge(q) {
    const el = document.getElementById("q-status-badge");
    const st = progress[q.id]?.status;
    if (st === "mastered") { el.className = "pill pill-success"; el.textContent = "Đã thuộc ✓"; }
    else if (st === "wrong") { el.className = "pill pill-warning"; el.textContent = "Cần ôn lại"; }
    else { el.className = "pill pill-neutral"; el.textContent = "Chưa làm"; }
  }

  function getCheckSvg(type) {
    if (type === "cross") return `<svg viewBox="0 0 24 24"><path d="M6 6L18 18M18 6L6 18"/></svg>`;
    if (type === "excl") return `<svg viewBox="0 0 24 24"><path d="M12 6v7M12 17.5h.01"/></svg>`;
    return `<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>`;
  }

  function renderOptionsOnly(withStagger = true) {
    const q = getQuestionById(deck[deckIdx]);
    const container = document.getElementById("options-list");
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];

    container.innerHTML = currentOptionsOrder.map((origIdx, dispIdx) => {
      const opt = q.options[origIdx];
      const isPicked = selectedIndices.has(dispIdx);
      let cls = "opt-card", svgType = "check", badge = "", note = "";

      if (!isGraded) {
        if (isPicked) cls += " selected";
      } else {
        cls += " locked";
        if (opt.correct && isPicked) { cls += " res-correct"; svgType = "check"; badge = `<span class="pill pill-success">✓ Chọn đúng</span>`; }
        else if (opt.correct && !isPicked) { cls += " res-missed"; svgType = "excl"; badge = `<span class="pill pill-warning">⚠ Bỏ sót ý đúng</span>`; }
        else if (!opt.correct && isPicked) { cls += " res-wrong"; svgType = "cross"; badge = `<span class="pill pill-error">✕ Chọn nhầm bẫy</span>`; }
        else { cls += " res-ok-skip"; badge = `<span class="pill pill-neutral">Đã loại đúng</span>`; }
        note = `<div class="opt-note"><strong>Giải thích:</strong> ${escapeHtml(opt.note)}</div>`;
      }

      const styleAttr = withStagger ? `style="--i:${dispIdx}"` : `style="animation:none"`;
      return `
        <div class="${cls}" ${styleAttr} onclick="toggleOption(${dispIdx}, event)" role="checkbox" aria-checked="${isPicked}" tabindex="0">
          <div class="opt-row">
            <div class="opt-check">${getCheckSvg(svgType)}</div>
            <div class="opt-content">
              <div class="opt-top">
                <div class="opt-text"><span class="opt-letter">${letters[dispIdx]}</span>${escapeHtml(opt.text)}</div>
                ${badge}
              </div>
              ${note}
            </div>
          </div>
        </div>
      `;
    }).join("");
  }

  window.onSettingsChange = function (rebuild = false) {
    if (rebuild) { buildDeck(activeTopic); return; }
    if (deck.length > 0 && !isGraded) loadCurrentQuestion();
    else if (deck.length > 0) {
      const q = getQuestionById(deck[deckIdx]);
      const cc = q.options.filter(o => o.correct).length;
      document.getElementById("q-hint-badge").textContent = document.getElementById("opt-hint").checked ? `Chọn ${cc} đáp án đúng` : "Chọn TẤT CẢ đáp án đúng";
    }
  };

  window.confirmResetProgress = function () {
    if (confirm("Xóa toàn bộ tiến độ để ôn lại từ đầu?")) {
      progress = {};
      streak = 0;
      saveProgress();
      updateHeaderStats();
      switchView(currentView);
    }
  };

  // ==================== KEYBOARD SHORTCUTS ====================
  document.addEventListener("keydown", (e) => {
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (currentView === "flash") {
      if (e.code === "Space") { e.preventDefault(); window.flipFlashcard(); }
      else if (e.key === "ArrowRight") { e.preventDefault(); window.markFlashcard(true); }
      else if (e.key === "ArrowLeft") { e.preventDefault(); window.prevFlashcard(); }
      return;
    }

    if (currentView !== "quiz" || document.getElementById("quiz-card").classList.contains("hidden")) return;
    const num = parseInt(e.key, 10);
    const letterIdx = "abcdefghijkl".indexOf(e.key.toLowerCase());
    if (!isNaN(num) && num >= 1 && num <= currentOptionsOrder.length && !isGraded) {
      e.preventDefault();
      window.toggleOption(num - 1);
    } else if (letterIdx >= 0 && letterIdx < currentOptionsOrder.length && !isGraded) {
      e.preventDefault();
      window.toggleOption(letterIdx);
    } else if (e.key === "Enter") {
      e.preventDefault();
      if (!isGraded && selectedIndices.size > 0) window.gradeCurrentQuestion();
      else if (isGraded) window.nextQuestion();
    }
  });

  // Init
  initTheme();
  updateHeaderStats();
  switchView("sprint");
  setTimeout(positionNavIndicator, 80);
})();
