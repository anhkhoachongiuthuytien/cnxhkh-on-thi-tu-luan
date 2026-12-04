(() => {
  const { topics: TOPICS, questions: QUESTIONS } = window.CNXHKH_DATA;
  const STORAGE_KEY = "cnxhkh_essay_quiz_v4";
  const THEME_KEY = "cnxhkh_theme_v3";

  let progress = loadProgress();
  let currentView = "quiz"; // 'quiz' | 'essay' | 'dashboard'
  let activeTopic = 1;
  let essayTopic = 1;

  let deck = [];
  let deckIdx = 0;
  let sessionStats = { answered: 0, perfect: 0, missedIds: [] };
  let streak = 0;

  let currentOptionsOrder = [];
  let selectedIndices = new Set();
  let isGraded = false;
  let isEssayClozeAll = false;
  let navDirection = "next"; // 'next' | 'prev'

  // ==================== STORAGE & THEME ====================
  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  function saveProgress() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(progress));
    } catch {}
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    const theme = saved || "dark";
    applyTheme(theme);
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

  // ==================== CONFETTI ENGINE (CANVAS 60FPS) ====================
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

  function launchConfetti(count = 48) {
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
      p.vy += 0.28; // gravity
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
    const safe = escapeHtml(text);
    return safe.replace(/\{\{(.*?)\}\}/g, (_, kw) => {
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

  function getQuestionById(id) {
    return QUESTIONS.find(q => q.id === id);
  }

  function getWrongQuestionIds() {
    return QUESTIONS.filter(q => progress[q.id]?.status === "wrong").map(q => q.id);
  }

  function getUnmasteredIds(topicId) {
    return QUESTIONS
      .filter(q => (topicId === 0 || q.topic === topicId) && progress[q.id]?.status !== "mastered")
      .map(q => q.id);
  }

  // ==================== DECK MANAGEMENT ====================
  function buildDeck(topicId, onlyUnmastered = false) {
    activeTopic = topicId;
    if (topicId >= 1 && topicId <= 9) essayTopic = topicId;

    let ids;
    if (topicId === -1) {
      ids = getWrongQuestionIds();
      if (ids.length === 0) ids = getUnmasteredIds(0);
      if (ids.length === 0) ids = QUESTIONS.map(q => q.id);
    } else if (onlyUnmastered) {
      ids = getUnmasteredIds(topicId);
      if (ids.length === 0) {
        ids = topicId === 0 ? QUESTIONS.map(q => q.id) : QUESTIONS.filter(q => q.topic === topicId).map(q => q.id);
      }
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

  window.selectTopic = function (topicId) {
    if (currentView === "essay") {
      essayTopic = topicId === 0 ? 1 : topicId;
      activeTopic = topicId;
      renderTopicStrip();
      renderEssayView();
      return;
    }
    buildDeck(topicId);
    if (currentView !== "quiz") switchView("quiz");
  };

  window.practiceTopicUnmastered = function (topicId) {
    buildDeck(topicId, true);
    switchView("quiz");
  };

  window.practiceCurrentEssayTopic = function () {
    buildDeck(essayTopic);
    switchView("quiz");
  };

  window.startWrongDrill = function () {
    const wrongIds = getWrongQuestionIds();
    if (wrongIds.length === 0 && getUnmasteredIds(0).length === 0) {
      launchConfetti(80);
      alert(`Xuất sắc! Bạn đã thuộc 100% toàn bộ ${QUESTIONS.length} phần của cả 9 câu đề cương!`);
      return;
    }
    // Reset graded display on wrong items so user can immediately re-attempt them
    wrongIds.forEach(id => {
      if (progress[id]) {
        progress[id].graded = false;
        delete progress[id].selectedDispIndices;
        delete progress[id].optionsOrder;
      }
    });
    saveProgress();
    buildDeck(-1);
    if (currentView !== "quiz") switchView("quiz");
  };

  window.restartCurrentDeck = function () {
    const hasGradedInDeck = deck.some(id => progress[id]?.graded);
    if (hasGradedInDeck) {
      const ok = confirm(`Làm lại từ đầu toàn bộ ${deck.length} phần trong bộ đang chọn?\n(Tiến độ các câu khác vẫn được giữ nguyên)`);
      if (!ok) return;
      deck.forEach(id => {
        delete progress[id];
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

  // ==================== QUESTION LIFECYCLE ====================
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
      const rawIndices = q.options.map((_, i) => i);
      currentOptionsOrder = document.getElementById("opt-shuffle-opts").checked
        ? shuffleArray(rawIndices)
        : rawIndices;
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
    const rawIndices = q.options.map((_, i) => i);
    currentOptionsOrder = document.getElementById("opt-shuffle-opts").checked
      ? shuffleArray(rawIndices)
      : rawIndices;
    selectedIndices = new Set();
    isGraded = false;
    navDirection = "next";
    renderQuestion(true);
  };

  window.toggleOption = function (dispIdx, ev) {
    if (isGraded) return;
    if (selectedIndices.has(dispIdx)) {
      selectedIndices.delete(dispIdx);
    } else {
      selectedIndices.add(dispIdx);
    }

    // Update just the clicked card cleanly (keeps stagger intact & enables smooth ripple!)
    const cards = document.querySelectorAll("#options-list .opt-card");
    const targetCard = cards[dispIdx];
    if (targetCard) {
      const isPicked = selectedIndices.has(dispIdx);
      targetCard.classList.toggle("selected", isPicked);
      targetCard.setAttribute("aria-checked", String(isPicked));

      // Ripple wave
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
    let totalCorrect = 0;
    let pickedCorrect = 0;
    let pickedWrong = 0;
    let missedCorrect = 0;

    currentOptionsOrder.forEach((origIdx, dispIdx) => {
      const isCorrect = q.options[origIdx].correct;
      const isPicked = selectedIndices.has(dispIdx);
      if (isCorrect) totalCorrect++;
      if (isCorrect && isPicked) pickedCorrect++;
      if (!isCorrect && isPicked) pickedWrong++;
      if (isCorrect && !isPicked) missedCorrect++;
    });

    return {
      totalCorrect,
      pickedCorrect,
      pickedWrong,
      missedCorrect,
      isPerfect: pickedCorrect === totalCorrect && pickedWrong === 0
    };
  }

  function applyGradedView(q, isFreshSubmit = true) {
    const { totalCorrect, pickedCorrect, pickedWrong, missedCorrect, isPerfect } = computeGradeMetrics(q);

    const banner = document.getElementById("verdict-banner");
    const vTitle = document.getElementById("verdict-title");
    const vStats = document.getElementById("verdict-stats");
    const vSub = document.getElementById("verdict-sub");

    banner.className = "verdict " + (isPerfect ? "success" : pickedCorrect > 0 ? "warning" : "error");
    if (isPerfect) {
      vTitle.textContent = isFreshSubmit
        ? "✓ Chính xác tuyệt đối! Đã đánh dấu Thuộc"
        : "✓ Đáp án đã lưu — Chính xác tuyệt đối";
      vStats.textContent = `Đúng ${pickedCorrect}/${totalCorrect} ý • 0 lỗi`;
      vSub.textContent = "Bạn đã chọn đủ mọi ý đúng của phần này và tránh sạch toàn bộ bẫy. Bấm 'Làm lại phần này' nếu muốn luyện lại.";
    } else if (pickedCorrect > 0) {
      vTitle.textContent = isFreshSubmit
        ? "⚠ Đúng một phần — Đã đưa vào Ôn câu sai"
        : "⚠ Đáp án đã lưu — Đúng một phần";
      vStats.textContent = `Đúng ${pickedCorrect}/${totalCorrect} • Thiếu ${missedCorrect} • Nhầm ${pickedWrong}`;
      vSub.textContent = "Xem ngay các ý bỏ sót (vàng) và ý chọn nhầm (đỏ) bên dưới rồi bấm Làm lại phần này để thuộc ngay.";
    } else {
      vTitle.textContent = isFreshSubmit
        ? "✕ Chưa chính xác — Đã đưa vào Ôn câu sai"
        : "✕ Đáp án đã lưu — Chưa chính xác";
      vStats.textContent = `Đúng 0/${totalCorrect} • Nhầm ${pickedWrong}`;
      vSub.textContent = "Xem giải thích từng phương án và mẹo nhớ tự luận bên dưới rồi bấm Làm lại phần này.";
    }

    document.getElementById("tip-box").classList.remove("hidden");
    document.getElementById("tip-text").textContent = q.essayTip;

    document.getElementById("btn-grade").classList.add("hidden");
    const btnNext = document.getElementById("btn-next");
    btnNext.classList.remove("hidden");
    btnNext.textContent = deckIdx < deck.length - 1 ? "Phần tiếp theo →" : "Xem tổng kết lượt học →";

    // Always show Retry button on any graded question!
    document.getElementById("btn-retry-single").classList.remove("hidden");

    renderOptionsOnly(false);
    renderStatusBadge(q);
  }

  window.gradeCurrentQuestion = function () {
    if (isGraded || selectedIndices.size === 0) return;
    isGraded = true;

    const q = getQuestionById(deck[deckIdx]);
    const { isPerfect } = computeGradeMetrics(q);

    const prev = progress[q.id] || { status: "unseen", attempts: 0 };
    progress[q.id] = {
      status: isPerfect ? "mastered" : "wrong",
      attempts: prev.attempts + 1,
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
      if (!sessionStats.missedIds.includes(q.id)) {
        sessionStats.missedIds.push(q.id);
      }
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

    if (missedCount === 0 && total > 0) {
      launchConfetti(90);
    }

    document.getElementById("sum-perfect").textContent = `${perfectCount}/${total}`;
    document.getElementById("sum-missed").textContent = missedCount;
    document.getElementById("sum-acc").textContent = `${acc}%`;
    document.getElementById("summary-desc").textContent =
      missedCount === 0
        ? "Quá đỉnh! Bạn đã đạt 100% toàn bộ các phần trong lượt ôn này."
        : `Còn ${missedCount} phần chưa đạt 100%. Bấm nút bên dưới để ôn dứt điểm ngay các phần sai.`;

    const missedList = document.getElementById("summary-missed-list");
    if (missedCount > 0) {
      missedList.innerHTML = `<div style="font-size:12px; font-weight:800; color:var(--muted);">Các phần cần ôn lại</div>` +
        sessionStats.missedIds.map(id => {
          const q = getQuestionById(id);
          const t = TOPICS.find(x => x.id === q.topic);
          return `<div class="metric-chip" style="text-align:left; padding:12px 14px;">
            <div style="font-size:12px; font-weight:800; color:var(--warning);">${t.short} • ${escapeHtml(q.section)}</div>
            <div style="font-size:13.5px; margin-top:3px;">${escapeHtml(q.stem)}</div>
          </div>`;
        }).join("");
    } else {
      missedList.innerHTML = "";
    }

    document.getElementById("btn-sum-drill").classList.toggle("hidden", getWrongQuestionIds().length === 0);
    document.getElementById("progress-fill").style.width = "100%";
  }

  // ==================== RENDERING ====================
  function renderSectionStepper() {
    const el = document.getElementById("section-stepper");
    if (!el) return;
    if (activeTopic === 0) {
      el.classList.add("hidden");
      return;
    }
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
      ? `Toàn bộ 9 Câu Đề cương (${QUESTIONS.length} phần)`
      : activeTopic === -1
        ? `Khoanh vùng câu sai / chưa thuộc (${deck.length} phần)`
        : `${topicObj.short} — ${topicObj.title}`;
    document.getElementById("deck-label").textContent = deckLabel;
    document.getElementById("q-counter").textContent = `Phần ${deckIdx + 1} / ${deck.length}`;
    document.getElementById("progress-fill").style.width = `${Math.round((deckIdx / deck.length) * 100)}%`;

    document.getElementById("q-topic-badge").textContent = topicObj.short;
    document.getElementById("q-section-badge").textContent = q.section;
    document.getElementById("q-hint-badge").textContent = showHint
      ? `Chọn ${correctCount} đáp án đúng`
      : "Chọn TẤT CẢ đáp án đúng";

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

    if (!isGraded) {
      renderOptionsOnly(withEntrance);
    }
    if (withEntrance) animateStageEntrance();
  }

  function renderStatusBadge(q) {
    const el = document.getElementById("q-status-badge");
    const st = progress[q.id]?.status;
    if (st === "mastered") {
      el.className = "pill pill-success";
      el.textContent = "Đã thuộc ✓";
    } else if (st === "wrong") {
      el.className = "pill pill-warning";
      el.textContent = "Cần ôn lại";
    } else {
      el.className = "pill pill-neutral";
      el.textContent = "Chưa làm";
    }
  }

  function getCheckSvg(type) {
    if (type === "cross") {
      return `<svg viewBox="0 0 24 24"><path d="M6 6L18 18M18 6L6 18"/></svg>`;
    }
    if (type === "excl") {
      return `<svg viewBox="0 0 24 24"><path d="M12 6v7M12 17.5h.01"/></svg>`;
    }
    return `<svg viewBox="0 0 24 24"><path d="M5 13l4 4L19 7"/></svg>`;
  }

  function renderOptionsOnly(withStagger = true) {
    const q = getQuestionById(deck[deckIdx]);
    const container = document.getElementById("options-list");
    const letters = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L"];

    container.innerHTML = currentOptionsOrder.map((origIdx, dispIdx) => {
      const opt = q.options[origIdx];
      const isPicked = selectedIndices.has(dispIdx);
      let cls = "opt-card";
      let svgType = "check";
      let badge = "";
      let note = "";

      if (!isGraded) {
        if (isPicked) cls += " selected";
      } else {
        cls += " locked";
        if (opt.correct && isPicked) {
          cls += " res-correct";
          svgType = "check";
          badge = `<span class="pill pill-success">✓ Chọn đúng</span>`;
        } else if (opt.correct && !isPicked) {
          cls += " res-missed";
          svgType = "excl";
          badge = `<span class="pill pill-warning">⚠ Bỏ sót ý đúng</span>`;
        } else if (!opt.correct && isPicked) {
          cls += " res-wrong";
          svgType = "cross";
          badge = `<span class="pill pill-error">✕ Chọn nhầm bẫy</span>`;
        } else {
          cls += " res-ok-skip";
          badge = `<span class="pill pill-neutral">Đã loại đúng</span>`;
        }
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

  function renderTopicStrip() {
    const strip = document.getElementById("topic-strip");
    const allMastered = QUESTIONS.filter(q => progress[q.id]?.status === "mastered").length;

    let html = "";
    if (currentView !== "essay") {
      html += `<button class="topic-pill ${activeTopic === 0 ? "active" : ""}" onclick="selectTopic(0)">Tất cả<span class="topic-count">(${allMastered}/${QUESTIONS.length})</span></button>`;
    }

    TOPICS.forEach(t => {
      const tQs = QUESTIONS.filter(q => q.topic === t.id);
      const done = tQs.filter(q => progress[q.id]?.status === "mastered").length;
      const isActive = currentView === "essay" ? essayTopic === t.id : activeTopic === t.id;
      const cls = isActive ? "active" : done === tQs.length ? "done" : "";
      html += `<button class="topic-pill ${cls}" onclick="selectTopic(${t.id})" title="${escapeHtml(t.title)}">${t.short}<span class="topic-count">(${done}/${tQs.length})</span></button>`;
    });

    strip.innerHTML = html;
  }

  function renderEssayView() {
    const t = TOPICS.find(x => x.id === essayTopic) || TOPICS[0];
    const tQs = QUESTIONS.filter(q => q.topic === t.id);
    document.getElementById("btn-essay-cloze-all").textContent = isEssayClozeAll ? "👁️ Hiện toàn bộ từ khóa" : "🙈 Che toàn bộ từ khóa";
    document.getElementById("btn-essay-practice").textContent = `Làm trắc nghiệm ${t.short} (${tQs.length} phần) →`;

    const container = document.getElementById("essay-container");
    const skeletonHtml = `
      <div class="glass-card essay-card" style="--i:0">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="pill pill-primary">${t.short}</span>
          <h3 style="margin:0; font-size:16.5px;">${escapeHtml(t.title)}</h3>
        </div>
        <div class="skeleton-box">
          <div style="font-weight:800; color:var(--primary); font-size:12.5px;">Khung sườn bài tự luận chuẩn</div>
          ${t.essaySkeleton.map(s => `<div>• ${escapeHtml(s)}</div>`).join("")}
        </div>
      </div>
    `;

    const sectionsHtml = tQs.map((q, idx) => {
      const st = progress[q.id]?.status;
      const badge = st === "mastered"
        ? `<span class="pill pill-success">Đã thuộc ✓</span>`
        : st === "wrong"
          ? `<span class="pill pill-warning">Cần ôn lại</span>`
          : `<span class="pill pill-neutral">Chưa kiểm tra</span>`;
      return `
        <div class="glass-card essay-card" style="--i:${idx + 1}">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:14.8px; color:var(--primary);">${idx + 1}. ${escapeHtml(q.section)}</strong>
            ${badge}
          </div>
          <div style="display:flex; flex-direction:column; gap:6px; font-size:14.2px;">
            ${q.studyBullets.map(b => `<div>${renderRichBullet(b, isEssayClozeAll)}</div>`).join("")}
          </div>
          <div style="font-size:12.8px; color:var(--muted); border-top:1px dashed var(--border-strong); padding-top:8px;">
            <strong style="color:var(--text);">Mẹo nhớ nhanh:</strong> ${escapeHtml(q.essayTip)}
          </div>
        </div>
      `;
    }).join("");

    container.innerHTML = skeletonHtml + sectionsHtml;
  }

  window.toggleEssayClozeAll = function () {
    isEssayClozeAll = !isEssayClozeAll;
    renderEssayView();
  };

  function renderDashboard() {
    const grid = document.getElementById("dashboard-grid");
    grid.innerHTML = TOPICS.map((t, idx) => {
      const tQs = QUESTIONS.filter(q => q.topic === t.id);
      const mastered = tQs.filter(q => progress[q.id]?.status === "mastered").length;
      const wrong = tQs.filter(q => progress[q.id]?.status === "wrong").length;
      const pct = Math.round((mastered / tQs.length) * 100);
      return `
        <div class="glass-card dash-card" style="--i:${idx}">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="pill pill-primary">${t.short}</span>
              <span style="font-family:'JetBrains Mono',monospace; font-size:12.5px; font-weight:700; color:${pct === 100 ? "var(--success)" : "var(--muted)"};">${mastered}/${tQs.length} (${pct}%)</span>
            </div>
            <h3 class="dash-title">${escapeHtml(t.title)}</h3>
            <div class="progress-track" style="margin:11px 0 7px; height:7px;">
              <div class="progress-fill" style="width:${pct}%;"></div>
            </div>
            <div style="font-size:12.5px; color:var(--muted);">
              ${wrong > 0 ? `<span style="color:var(--warning); font-weight:700;">${wrong} phần đang sai / cần ôn lại</span>` : pct === 100 ? `<span style="color:var(--success); font-weight:700;">Đã thuộc trọn vẹn ${t.short} ✓</span>` : `Còn ${tQs.length - mastered} phần chưa hoàn thành`}
            </div>
          </div>
          <div style="display:flex; gap:7px;">
            <button class="btn btn-sm" style="flex:1;" onclick="selectTopic(${t.id})">Làm ${t.short}</button>
            ${mastered < tQs.length ? `<button class="btn btn-sm btn-primary" onclick="practiceTopicUnmastered(${t.id})">Chưa thuộc</button>` : ""}
          </div>
        </div>
      `;
    }).join("");
  }

  function updateHeaderStats() {
    const mastered = QUESTIONS.filter(q => progress[q.id]?.status === "mastered").length;
    const wrongCount = getWrongQuestionIds().length;
    document.getElementById("stat-mastered").textContent = `${mastered}/${QUESTIONS.length}`;
    document.getElementById("stat-streak").textContent = streak >= 3 ? `🔥 ${streak}` : `${streak}`;
    document.getElementById("stat-session").textContent = `${sessionStats.perfect}/${sessionStats.answered}`;
    document.getElementById("wrong-count").textContent = wrongCount;

    const streakChip = document.getElementById("streak-chip");
    if (streakChip) streakChip.classList.toggle("on-fire", streak >= 3);

    // Animate SVG mastery ring
    const ring = document.getElementById("ring-progress");
    if (ring) {
      const circumference = 119.38; // 2 * PI * 19
      const ratio = QUESTIONS.length > 0 ? mastered / QUESTIONS.length : 0;
      ring.style.strokeDashoffset = (circumference * (1 - ratio)).toFixed(2);
    }
  }

  window.switchView = function (view) {
    currentView = view;
    ["quiz", "essay", "dashboard"].forEach(v => {
      document.getElementById(`view-${v}`).classList.toggle("hidden", v !== view);
      document.getElementById(`tab-${v}`).classList.toggle("active", v === view);
    });
    requestAnimationFrame(positionNavIndicator);
    renderTopicStrip();
    if (view === "essay") renderEssayView();
    if (view === "dashboard") renderDashboard();
  };

  window.onSettingsChange = function (rebuild = false) {
    if (rebuild) {
      buildDeck(activeTopic);
      return;
    }
    if (deck.length > 0 && !isGraded) {
      loadCurrentQuestion();
    } else if (deck.length > 0) {
      const q = getQuestionById(deck[deckIdx]);
      const correctCount = q.options.filter(o => o.correct).length;
      const showHint = document.getElementById("opt-hint").checked;
      document.getElementById("q-hint-badge").textContent = showHint
        ? `Chọn ${correctCount} đáp án đúng`
        : "Chọn TẤT CẢ đáp án đúng";
    }
  };

  window.confirmResetProgress = function () {
    if (confirm("Xóa toàn bộ tiến độ 'Đã thuộc' và danh sách 'Câu sai' để học lại từ đầu?")) {
      progress = {};
      streak = 0;
      saveProgress();
      buildDeck(activeTopic);
      if (currentView === "dashboard") renderDashboard();
      if (currentView === "essay") renderEssayView();
    }
  };

  // ==================== KEYBOARD SHORTCUTS ====================
  document.addEventListener("keydown", (e) => {
    if (currentView !== "quiz") return;
    if (document.getElementById("quiz-card").classList.contains("hidden")) return;
    if (e.target.tagName === "INPUT" || e.target.tagName === "TEXTAREA") return;
    if (e.ctrlKey || e.metaKey || e.altKey) return;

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
      if (!isGraded && selectedIndices.size > 0) {
        window.gradeCurrentQuestion();
      } else if (isGraded) {
        window.nextQuestion();
      }
    }
  });

  // Init
  initTheme();
  switchView("quiz");
  buildDeck(1);
  setTimeout(positionNavIndicator, 80);
})();
