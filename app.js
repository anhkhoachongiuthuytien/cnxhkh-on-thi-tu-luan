(() => {
  const { topics: TOPICS, questions: QUESTIONS } = window.CNXHKH_DATA;
  const STORAGE_KEY = "cnxhkh_essay_quiz_v3";
  const THEME_KEY = "cnxhkh_theme_v2";

  let progress = loadProgress(); // { [qId]: { status: 'mastered' | 'wrong', attempts: number } }
  let currentView = "quiz"; // 'quiz' | 'essay' | 'dashboard'
  let activeTopic = 1; // default start at Câu 1 so user learns systematically section by section!
  let essayTopic = 1;

  let deck = [];
  let deckIdx = 0;
  let sessionStats = { answered: 0, perfect: 0, missedIds: [] };
  let streak = 0;

  let currentOptionsOrder = [];
  let selectedIndices = new Set();
  let isGraded = false;

  // Study card states
  let isStudyCollapsed = false;
  let isQuestionCloze = false;
  let isEssayClozeAll = false;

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
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const theme = saved || (prefersDark ? "dark" : "light");
    applyTheme(theme);
  }

  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    const btn = document.getElementById("btn-theme");
    if (btn) btn.textContent = theme === "dark" ? "☀️ Sáng" : "🌙 Tối";
  }

  window.toggleTheme = function () {
    const cur = document.documentElement.getAttribute("data-theme") || "light";
    const next = cur === "dark" ? "light" : "dark";
    localStorage.setItem(THEME_KEY, next);
    applyTheme(next);
  };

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
      alert(`Xuất sắc! Bạn đã thuộc 100% toàn bộ ${QUESTIONS.length} phần của cả 9 câu đề cương!`);
      return;
    }
    buildDeck(-1);
    if (currentView !== "quiz") switchView("quiz");
  };

  window.jumpToDeckIndex = function (idx) {
    if (idx < 0 || idx >= deck.length) return;
    deckIdx = idx;
    document.getElementById("summary-card").classList.add("hidden");
    document.getElementById("quiz-card").classList.remove("hidden");
    loadCurrentQuestion();
  };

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

  window.restartCurrentDeck = function () {
    buildDeck(activeTopic);
  };

  // ==================== QUESTION LIFECYCLE ====================
  function loadCurrentQuestion() {
    if (deck.length === 0) return;
    const q = getQuestionById(deck[deckIdx]);
    const rawIndices = q.options.map((_, i) => i);
    currentOptionsOrder = document.getElementById("opt-shuffle-opts").checked
      ? shuffleArray(rawIndices)
      : rawIndices;
    selectedIndices = new Set();
    isGraded = false;
    isQuestionCloze = false;
    isStudyCollapsed = !document.getElementById("opt-study-mode").checked;
    renderQuestion();
  }

  window.retryCurrentQuestion = function () {
    const q = getQuestionById(deck[deckIdx]);
    const rawIndices = q.options.map((_, i) => i);
    currentOptionsOrder = document.getElementById("opt-shuffle-opts").checked
      ? shuffleArray(rawIndices)
      : rawIndices;
    selectedIndices = new Set();
    isGraded = false;
    renderQuestion();
  };

  window.toggleStudyCollapse = function () {
    isStudyCollapsed = !isStudyCollapsed;
    renderStudyPanel();
  };

  window.toggleQuestionCloze = function () {
    isQuestionCloze = !isQuestionCloze;
    if (isStudyCollapsed) isStudyCollapsed = false;
    renderStudyPanel();
  };

  window.toggleOption = function (dispIdx) {
    if (isGraded) return;
    if (selectedIndices.has(dispIdx)) {
      selectedIndices.delete(dispIdx);
    } else {
      selectedIndices.add(dispIdx);
    }
    renderOptionsOnly();
    document.getElementById("btn-grade").disabled = selectedIndices.size === 0;
  };

  window.gradeCurrentQuestion = function () {
    if (isGraded || selectedIndices.size === 0) return;
    isGraded = true;

    const q = getQuestionById(deck[deckIdx]);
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

    const isPerfect = pickedCorrect === totalCorrect && pickedWrong === 0;

    const prev = progress[q.id] || { status: "unseen", attempts: 0 };
    progress[q.id] = {
      status: isPerfect ? "mastered" : "wrong",
      attempts: prev.attempts + 1
    };
    saveProgress();

    sessionStats.answered++;
    if (isPerfect) {
      sessionStats.perfect++;
      streak++;
      sessionStats.missedIds = sessionStats.missedIds.filter(id => id !== q.id);
    } else {
      streak = 0;
      if (!sessionStats.missedIds.includes(q.id)) {
        sessionStats.missedIds.push(q.id);
      }
      // Auto-expand study panel on mistake so user immediately re-memorizes exact text!
      isStudyCollapsed = false;
      isQuestionCloze = false;
      renderStudyPanel();
    }

    const banner = document.getElementById("verdict-banner");
    const vTitle = document.getElementById("verdict-title");
    const vStats = document.getElementById("verdict-stats");
    const vSub = document.getElementById("verdict-sub");

    banner.className = "verdict " + (isPerfect ? "success" : pickedCorrect > 0 ? "warning" : "error");
    if (isPerfect) {
      vTitle.textContent = "✓ Chính xác tuyệt đối! Đã đánh dấu 'Thuộc' mục này";
      vStats.textContent = `Đúng ${pickedCorrect}/${totalCorrect} ý • 0 lỗi`;
      vSub.textContent = "Bạn đã nắm trọn ý đề cương và tránh sạch mọi bẫy trong mục này.";
    } else if (pickedCorrect > 0) {
      vTitle.textContent = "⚠ Đúng một phần — Đã lưu vào mục cần ôn lại";
      vStats.textContent = `Đúng ${pickedCorrect}/${totalCorrect} ý • Bỏ sót ${missedCorrect} • Nhầm ${pickedWrong}`;
      vSub.textContent = "Xem ngay các ý bỏ sót (màu vàng) và ý chọn nhầm (màu đỏ) bên dưới, sau đó bấm 'Làm lại câu này' để thuộc ngay!";
    } else {
      vTitle.textContent = "✕ Chưa chính xác — Đã lưu vào mục cần ôn lại";
      vStats.textContent = `Đúng 0/${totalCorrect} ý • Nhầm ${pickedWrong}`;
      vSub.textContent = "Khung lý thuyết phía trên đã tự mở lại để bạn đối chiếu từ khóa gốc trong đề cương.";
    }

    document.getElementById("tip-box").classList.remove("hidden");
    document.getElementById("tip-text").textContent = q.essayTip;

    document.getElementById("btn-grade").classList.add("hidden");
    const btnNext = document.getElementById("btn-next");
    btnNext.classList.remove("hidden");
    btnNext.textContent = deckIdx < deck.length - 1 ? "Mục tiếp theo →" : "Xem tổng kết lượt học →";
    document.getElementById("btn-retry-single").classList.toggle("hidden", isPerfect);

    renderOptionsOnly();
    renderStatusBadge(q);
    renderSectionStepper();
    renderTopicStrip();
    updateHeaderStats();
  };

  window.nextQuestion = function () {
    if (deckIdx < deck.length - 1) {
      deckIdx++;
      loadCurrentQuestion();
    } else {
      showSummary();
    }
  };

  window.prevQuestion = function () {
    if (deckIdx > 0) {
      deckIdx--;
      loadCurrentQuestion();
    }
  };

  function showSummary() {
    document.getElementById("quiz-card").classList.add("hidden");
    document.getElementById("summary-card").classList.remove("hidden");

    const total = deck.length;
    const missedCount = sessionStats.missedIds.length;
    const perfectCount = Math.max(0, total - missedCount);
    const acc = total > 0 ? Math.round((perfectCount / total) * 100) : 0;

    document.getElementById("sum-perfect").textContent = `${perfectCount}/${total}`;
    document.getElementById("sum-missed").textContent = missedCount;
    document.getElementById("sum-acc").textContent = `${acc}%`;
    document.getElementById("summary-desc").textContent =
      missedCount === 0
        ? "Quá đỉnh! Bạn đã thuộc 100% các mục trong lượt ôn này. Chuyển sang câu tiếp theo hoặc bật chế độ 'Đóng lý thuyết' để tự kiểm tra trí nhớ!"
        : `Còn ${missedCount} mục chưa đạt 100%. Hãy bấm 'Ôn lại ngay các mục chưa thuộc' để lấp lỗ hổng ngay lập tức.`;

    const missedList = document.getElementById("summary-missed-list");
    if (missedCount > 0) {
      missedList.innerHTML = `<div style="font-size:12px; font-weight:800; color:var(--muted); text-transform:uppercase;">Các mục cần ôn lại</div>` +
        sessionStats.missedIds.map(id => {
          const q = getQuestionById(id);
          const t = TOPICS.find(x => x.id === q.topic);
          return `<div class="stat-box" style="text-align:left; padding:10px 12px;">
            <div style="font-size:12px; font-weight:800; color:var(--warning);">${t.short} • ${escapeHtml(q.section)}</div>
            <div style="font-size:13.5px; margin-top:2px;">${escapeHtml(q.stem)}</div>
          </div>`;
        }).join("");
    } else {
      missedList.innerHTML = "";
    }

    document.getElementById("btn-sum-drill").classList.toggle("hidden", getWrongQuestionIds().length === 0);
    document.getElementById("progress-fill").style.width = "100%";
  }

  // ==================== RENDERING ====================
  function renderStudyPanel() {
    const q = getQuestionById(deck[deckIdx]);
    const body = document.getElementById("study-body");
    const btnToggle = document.getElementById("btn-toggle-study");
    const btnCloze = document.getElementById("btn-cloze-q");

    body.classList.toggle("hidden", isStudyCollapsed);
    btnToggle.textContent = isStudyCollapsed ? "📖 Mở xem lý thuyết mục này" : "Ẩn lý thuyết để tự làm";
    btnCloze.classList.toggle("hidden", isStudyCollapsed);
    btnCloze.textContent = isQuestionCloze ? "👁️ Hiện hết từ khóa" : "🙈 Che từ khóa để tự nhẩm";

    if (!isStudyCollapsed) {
      body.innerHTML = q.studyBullets
        .map(line => `<div class="study-bullet">${renderRichBullet(line, isQuestionCloze)}</div>`)
        .join("");
    }
  }

  function renderQuestion() {
    const q = getQuestionById(deck[deckIdx]);
    const topicObj = TOPICS.find(t => t.id === q.topic);
    const correctCount = q.options.filter(o => o.correct).length;
    const showHint = document.getElementById("opt-hint").checked;

    const deckLabel = activeTopic === 0
      ? `Đang ôn: Toàn bộ 9 Câu Đề cương (${QUESTIONS.length} phần)`
      : activeTopic === -1
        ? `Chế độ khoanh vùng: Ôn lại các phần sai / chưa thuộc (${deck.length} phần)`
        : `Đang ôn: ${topicObj.short} — ${topicObj.title}`;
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
    renderStudyPanel();
    renderSectionStepper();

    document.getElementById("verdict-banner").classList.add("hidden");
    document.getElementById("tip-box").classList.add("hidden");

    const btnGrade = document.getElementById("btn-grade");
    btnGrade.classList.remove("hidden");
    btnGrade.disabled = selectedIndices.size === 0;
    document.getElementById("btn-next").classList.add("hidden");
    document.getElementById("btn-retry-single").classList.add("hidden");
    document.getElementById("btn-prev").disabled = deckIdx === 0;

    renderOptionsOnly();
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
      el.textContent = "Chưa học";
    }
  }

  function renderOptionsOnly() {
    const q = getQuestionById(deck[deckIdx]);
    const container = document.getElementById("options-list");
    const letters = ["A", "B", "C", "D", "E", "F"];

    container.innerHTML = currentOptionsOrder.map((origIdx, dispIdx) => {
      const opt = q.options[origIdx];
      const isPicked = selectedIndices.has(dispIdx);
      let cls = "opt-card";
      let symbol = "";
      let badge = "";
      let note = "";

      if (!isGraded) {
        if (isPicked) {
          cls += " selected";
          symbol = "✓";
        }
      } else {
        cls += " locked";
        if (opt.correct && isPicked) {
          cls += " res-correct";
          symbol = "✓";
          badge = `<span class="pill pill-success">✓ Chọn đúng</span>`;
        } else if (opt.correct && !isPicked) {
          cls += " res-missed";
          symbol = "!";
          badge = `<span class="pill pill-warning">⚠ Bỏ sót ý đúng</span>`;
        } else if (!opt.correct && isPicked) {
          cls += " res-wrong";
          symbol = "✕";
          badge = `<span class="pill pill-error">✕ Chọn nhầm bẫy</span>`;
        } else {
          cls += " res-ok-skip";
          badge = `<span class="pill pill-neutral">Đã loại đúng</span>`;
        }
        note = `<div class="opt-note"><strong>Giải thích:</strong> ${escapeHtml(opt.note)}</div>`;
      }

      return `
        <div class="${cls}" onclick="toggleOption(${dispIdx})" role="checkbox" aria-checked="${isPicked}" tabindex="0">
          <div class="opt-row">
            <div class="opt-check">${symbol}</div>
            <div class="opt-content">
              <div class="opt-top">
                <div class="opt-text"><span class="opt-letter">${letters[dispIdx]}.</span>${escapeHtml(opt.text)}</div>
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
      html += `<button class="topic-pill ${activeTopic === 0 ? "active" : ""}" onclick="selectTopic(0)">Tất cả (${allMastered}/${QUESTIONS.length})</button>`;
    }

    TOPICS.forEach(t => {
      const tQs = QUESTIONS.filter(q => q.topic === t.id);
      const done = tQs.filter(q => progress[q.id]?.status === "mastered").length;
      const isActive = currentView === "essay" ? essayTopic === t.id : activeTopic === t.id;
      const cls = isActive ? "active" : done === tQs.length ? "done" : "";
      html += `<button class="topic-pill ${cls}" onclick="selectTopic(${t.id})" title="${escapeHtml(t.title)}">${t.short} (${done}/${tQs.length})</button>`;
    });

    strip.innerHTML = html;
  }

  function renderEssayView() {
    const t = TOPICS.find(x => x.id === essayTopic) || TOPICS[0];
    const tQs = QUESTIONS.filter(q => q.topic === t.id);
    const btnAll = document.getElementById("btn-essay-cloze-all");
    btnAll.textContent = isEssayClozeAll ? "👁️ Hiện toàn bộ từ khóa" : "🙈 Che toàn bộ từ khóa";
    document.getElementById("btn-essay-practice").textContent = `Làm trắc nghiệm ${t.short} (${tQs.length} mục) →`;

    const container = document.getElementById("essay-container");
    const skeletonHtml = `
      <div class="card essay-section-card">
        <div style="display:flex; align-items:center; gap:8px; flex-wrap:wrap;">
          <span class="pill pill-primary">${t.short}</span>
          <h3 style="margin:0; font-size:16px;">${escapeHtml(t.title)}</h3>
        </div>
        <div class="skeleton-box">
          <div style="font-weight:800; color:var(--primary); font-size:12.5px; text-transform:uppercase;">Khung sườn bài tự luận chuẩn</div>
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
        <div class="card essay-section-card">
          <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap;">
            <strong style="font-size:14.5px; color:var(--primary);">${idx + 1}. ${escapeHtml(q.section)}</strong>
            ${badge}
          </div>
          <div style="display:flex; flex-direction:column; gap:6px; font-size:14px;">
            ${q.studyBullets.map(b => `<div>${renderRichBullet(b, isEssayClozeAll)}</div>`).join("")}
          </div>
          <div style="font-size:12.5px; color:var(--muted); border-top:1px solid var(--border); padding-top:8px;">
            <strong>Mẹo nhớ nhanh:</strong> ${escapeHtml(q.essayTip)}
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
    grid.innerHTML = TOPICS.map(t => {
      const tQs = QUESTIONS.filter(q => q.topic === t.id);
      const mastered = tQs.filter(q => progress[q.id]?.status === "mastered").length;
      const wrong = tQs.filter(q => progress[q.id]?.status === "wrong").length;
      const pct = Math.round((mastered / tQs.length) * 100);
      return `
        <div class="card dash-card">
          <div>
            <div style="display:flex; justify-content:space-between; align-items:center; gap:8px;">
              <span class="pill pill-primary">${t.short}</span>
              <span style="font-size:12.5px; font-weight:800; color:${pct === 100 ? "var(--success)" : "var(--muted)"};">${mastered}/${tQs.length} mục (${pct}%)</span>
            </div>
            <h3 class="dash-title">${escapeHtml(t.title)}</h3>
            <div class="progress-track" style="margin:10px 0 6px; height:7px;">
              <div class="progress-fill" style="width:${pct}%; background:${pct === 100 ? "var(--success)" : "var(--primary)"};"></div>
            </div>
            <div style="font-size:12.5px; color:var(--muted);">
              ${wrong > 0 ? `<span style="color:var(--warning); font-weight:700;">${wrong} mục đang sai / cần ôn lại</span>` : pct === 100 ? `<span style="color:var(--success); font-weight:700;">Đã thuộc trọn vẹn ${t.short} ✓</span>` : `Còn ${tQs.length - mastered} mục chưa hoàn thành`}
            </div>
          </div>
          <div style="display:flex; gap:6px;">
            <button class="btn btn-sm" style="flex:1;" onclick="selectTopic(${t.id})">Học & Làm ${t.short}</button>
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
    document.getElementById("stat-streak").textContent = streak;
    document.getElementById("stat-session").textContent = `${sessionStats.perfect}/${sessionStats.answered}`;
    document.getElementById("wrong-count").textContent = wrongCount;
  }

  window.switchView = function (view) {
    currentView = view;
    ["quiz", "essay", "dashboard"].forEach(v => {
      document.getElementById(`view-${v}`).classList.toggle("hidden", v !== view);
      document.getElementById(`tab-${v}`).classList.toggle("active", v === view);
    });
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

    const num = parseInt(e.key, 10);
    if (!isNaN(num) && num >= 1 && num <= currentOptionsOrder.length && !isGraded) {
      e.preventDefault();
      window.toggleOption(num - 1);
    } else if (e.key.toLowerCase() === "h") {
      e.preventDefault();
      window.toggleStudyCollapse();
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
})();
