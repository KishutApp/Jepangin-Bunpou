const DATA_ENDPOINTS = {
  n5: "data/n5.json",
  n4: "data/n4.json",
  n3: "data/n3.json",
  n2: "data/n2.json",
  n1: "data/n1.json"
};

const PRACTICE_ENDPOINTS = {
  n5: "data/latihan-n5.json",
  n4: "data/latihan-n4.json",
  n3: "data/latihan-n3.json",
  n2: "data/latihan-n2.json",
  n1: "data/latihan-n1.json"
};

const LEVELS_ORDER = ["n5", "n4", "n3", "n2", "n1"];
const QUESTIONS_PER_BUNPOU = 5;

let activeTab = "n5";
let currentBunpouList = [];
let allLevelsCache = {};
let practiceDataCache = {};
let searchQuery = "";
let activeModalItem = null;
let availableVoices = [];

// State Latihan Soal (terpisah dari quiz singkat modal)
let practiceFilterLevel = "all";
let practicePool = [];
let practiceIndex = 0;
let practiceScore = 0;
let practiceAnsweredIds = new Set();
let practiceSelectedChoiceText = {};
let activeShuffledMap = {};
let lastCorrectSlot = -1;

const levelButtons = document.querySelectorAll(".level-btn");
const activeLevelBadge = document.getElementById("activeLevelBadge");
const totalCountBadge = document.getElementById("totalCountBadge");
const bunpouSearchInput = document.getElementById("bunpouSearchInput");
const clearSearchBtn = document.getElementById("clearSearchBtn");
const searchResultInfo = document.getElementById("searchResultInfo");
const bunpouListContainer = document.getElementById("bunpouListContainer");

// Elemen Latihan Soal
const practiceSection = document.getElementById("practiceSection");
const practiceChips = document.querySelectorAll(".practice-chip");
const practiceProgressText = document.getElementById("practiceProgressText");
const practiceScoreText = document.getElementById("practiceScoreText");
const practiceStage = document.getElementById("practiceStage");
const shufflePracticeBtn = document.getElementById("shufflePracticeBtn");
const nextPracticeBtn = document.getElementById("nextPracticeBtn");

// Elemen modal detail & kuis singkat flashcard
const detailModal = document.getElementById("detailModal");
const closeModalBtn = document.getElementById("closeModalBtn");
const modalIdBadge = document.getElementById("modalIdBadge");
const modalBunpouTitle = document.getElementById("modalBunpouTitle");
const modalRomaji = document.getElementById("modalRomaji");
const modalMeaning = document.getElementById("modalMeaning");
const modalUsage = document.getElementById("modalUsage");
const speakBunpouBtn = document.getElementById("speakBunpouBtn");
const speakExampleBtn = document.getElementById("speakExampleBtn");
const stopAudioBtn = document.getElementById("stopAudioBtn");
const audioStatus = document.getElementById("audioStatus");
const exJp = document.getElementById("exJp");
const exKana = document.getElementById("exKana");
const exRomaji = document.getElementById("exRomaji");
const exId = document.getElementById("exId");
const quizSection = document.getElementById("quizSection");
const quizQuestion = document.getElementById("quizQuestion");
const quizOptions = document.getElementById("quizOptions");
const quizFeedback = document.getElementById("quizFeedback");

function escapeHtml(value) {
  return String(value || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function formatPracticeFurigana(text, questionObj = null) {
  if (window.FuriganaHelper && typeof window.FuriganaHelper.renderText === "function") {
    return window.FuriganaHelper.renderText(text, questionObj);
  }
  return escapeHtml(text);
}

function shuffleArrayInPlace(arr) {
  for (let i = arr.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

function createShuffledQuestionPack(rawOptions, rawAnswerIndex) {
  const safeOptions = Array.isArray(rawOptions) ? [...rawOptions] : [];
  const validRawIndex =
    Number.isInteger(Number(rawAnswerIndex)) &&
    Number(rawAnswerIndex) >= 0 &&
    Number(rawAnswerIndex) < safeOptions.length
      ? Number(rawAnswerIndex)
      : 0;

  const correctText = safeOptions[validRawIndex] ?? "";
  const items = safeOptions.map((text, idx) => ({
    text,
    isCorrect: idx === validRawIndex
  }));

  if (items.length > 1) {
    for (let attempt = 0; attempt < 6; attempt += 1) {
      shuffleArrayInPlace(items);
      const newCorrectIdx = items.findIndex((it) => it.isCorrect);
      if (newCorrectIdx !== lastCorrectSlot) {
        break;
      }
    }
  }

  const answer = items.findIndex((it) => it.isCorrect);
  if (answer >= 0) {
    lastCorrectSlot = answer;
  }

  return {
    options: items.map((it) => it.text),
    answer: answer >= 0 ? answer : 0,
    correctText
  };
}

function getPracticeShuffledPack(entry, forceNewShuffle = false) {
  const uid = entry._uid;
  if (!forceNewShuffle && activeShuffledMap[uid]) {
    return activeShuffledMap[uid];
  }
  const pack = createShuffledQuestionPack(entry.options, entry.answer);
  activeShuffledMap[uid] = pack;
  return pack;
}

function loadJapaneseVoices() {
  if (!("speechSynthesis" in window)) return;
  availableVoices = window.speechSynthesis.getVoices() || [];
}

function findJapaneseVoice() {
  if (!availableVoices.length && "speechSynthesis" in window) {
    loadJapaneseVoices();
  }
  return (
    availableVoices.find((v) => v.lang && v.lang.toLowerCase().startsWith("ja")) || null
  );
}

function setAudioUiState(isSpeaking, message = "") {
  speakBunpouBtn?.classList.toggle("speaking", isSpeaking);
  speakExampleBtn?.classList.toggle("speaking", isSpeaking);
  document.querySelectorAll(".practice-audio-trigger").forEach((btn) => {
    btn.classList.toggle("speaking", isSpeaking);
  });

  if (audioStatus) {
    audioStatus.textContent = message;
  }
  const practiceStatusEl = document.getElementById("practiceAudioStatus");
  if (practiceStatusEl) {
    practiceStatusEl.textContent = message;
  }
}

function stopJapaneseSpeech() {
  if ("speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch (err) {
      console.warn("Gagal menghentikan speechSynthesis:", err);
    }
  }
  setAudioUiState(false, "");
}

function cleanSpeechText(rawText) {
  return String(rawText || "")
    .replace(/[〜~（）()]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function speakJapanese(text, label = "Suara Jepang") {
  const spokenText = cleanSpeechText(text);
  if (!spokenText) {
    setAudioUiState(false, "Teks Jepang tidak tersedia untuk diputar.");
    return;
  }

  if (!("speechSynthesis" in window) || typeof SpeechSynthesisUtterance === "undefined") {
    setAudioUiState(false, "Browser/perangkat ini tidak mendukung Text-to-Speech (TTS).");
    return;
  }

  stopJapaneseSpeech();

  const utterance = new SpeechSynthesisUtterance(spokenText);
  utterance.lang = "ja-JP";
  utterance.rate = 0.92;
  utterance.pitch = 1;

  const jpVoice = findJapaneseVoice();
  if (jpVoice) {
    utterance.voice = jpVoice;
  }

  utterance.onstart = () => {
    setAudioUiState(true, `Memutar ${label}: ${spokenText}`);
  };

  utterance.onend = () => {
    setAudioUiState(false, "");
  };

  utterance.onerror = (event) => {
    console.warn("TTS error:", event);
    if (!jpVoice) {
      setAudioUiState(
        false,
        "Suara Jepang (ja-JP) belum terpasang di perangkat. Cek pengaturan TTS/Bahasa Jepang di perangkat."
      );
    } else {
      setAudioUiState(false, "Gagal memutar audio Jepang.");
    }
  };

  try {
    window.speechSynthesis.speak(utterance);
  } catch (err) {
    console.warn("Gagal menjalankan speak():", err);
    setAudioUiState(false, "Tidak dapat memutar suara saat ini.");
  }
}

function buildCompletedSentence(rawTemplate, answerText) {
  const base = String(rawTemplate || "");
  const ans = String(answerText || "")
    .replace(/^[A-D]\.\s*/, "")
    .trim();
  if (!ans) return base;
  if (/[（(]\s*[ \s]*[）)]/.test(base)) {
    return base.replace(/[（(]\s*[ \s]*[）)]/, ans);
  }
  return `${base} ${ans}`.trim();
}

function normalizeSearchText(text) {
  return String(text || "")
    .toLowerCase()
    .normalize("NFKC")
    .replace(/[~〜]/g, "")
    .trim();
}

function matchesBunpouQuery(item, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  const searchableFields = [
    item.id,
    item.bunpou,
    item.romaji,
    item.meaning,
    item.usage,
    item.example?.jp,
    item.example?.kana,
    item.example?.romaji,
    item.example?.id
  ];

  const terms = query.split(/\s+/).filter(Boolean);
  const combinedText = normalizeSearchText(searchableFields.join(" "));

  return terms.every((term) => combinedText.includes(term));
}

function matchesPracticeQuery(entry, rawQuery) {
  const query = normalizeSearchText(rawQuery);
  if (!query) return true;

  const searchableFields = [
    entry.bunpouId,
    entry.bunpou,
    entry.question,
    entry.kana,
    entry.explanation,
    ...(Array.isArray(entry.options) ? entry.options : [])
  ];

  const terms = query.split(/\s+/).filter(Boolean);
  const combinedText = normalizeSearchText(searchableFields.join(" "));

  return terms.every((term) => combinedText.includes(term));
}

async function fetchLevelJson(level) {
  if (Array.isArray(allLevelsCache[level])) {
    return allLevelsCache[level];
  }
  const endpoint = DATA_ENDPOINTS[level];
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  const list = Array.isArray(data) ? data : [];
  allLevelsCache[level] = list;
  return list;
}

async function fetchPracticeLevelJson(level) {
  if (Array.isArray(practiceDataCache[level])) {
    return practiceDataCache[level];
  }
  const endpoint = PRACTICE_ENDPOINTS[level];
  const response = await fetch(endpoint, { cache: "no-store" });
  if (!response.ok) {
    throw new Error(`HTTP ${response.status}`);
  }
  const data = await response.json();
  const list = Array.isArray(data) ? data : [];
  practiceDataCache[level] = list;
  return list;
}

async function ensurePracticeLevelsLoaded(levelsToLoad) {
  await Promise.all(
    levelsToLoad.map(async (lvl) => {
      try {
        await fetchPracticeLevelJson(lvl);
      } catch (err) {
        console.warn(`Gagal memuat file latihan ${PRACTICE_ENDPOINTS[lvl]}:`, err);
      }
    })
  );
}

function renderBunpouList(items) {
  if (!bunpouListContainer) return;

  if (!Array.isArray(items) || items.length === 0) {
    bunpouListContainer.innerHTML = `
      <div class="glass-card empty-state">
        Tidak ada pola bunpou yang cocok dengan pencarian "${escapeHtml(searchQuery.trim())}".
      </div>
    `;
    return;
  }

  bunpouListContainer.innerHTML = items
    .map(
      (item) => `
      <article class="glass-card" data-id="${escapeHtml(item.id)}" tabindex="0" role="button" aria-label="Buka detail ${escapeHtml(item.bunpou)}">
        <div class="card-top">
          <span class="id-chip">${escapeHtml(item.id)}</span>
        </div>
        <h2 class="card-bunpou">${escapeHtml(item.bunpou)}</h2>
        <p class="card-romaji">${escapeHtml(item.romaji)}</p>
        <p class="card-meaning">${escapeHtml(item.meaning)}</p>
      </article>
    `
    )
    .join("");

  bunpouListContainer.querySelectorAll(".glass-card[data-id]").forEach((card) => {
    const openByCard = () => {
      const selected = currentBunpouList.find((entry) => entry.id === card.dataset.id);
      if (selected) openDetailModal(selected);
    };
    card.addEventListener("click", openByCard);
    card.addEventListener("keydown", (e) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openByCard();
      }
    });
  });
}

function buildPracticePool() {
  const levelsToInclude =
    practiceFilterLevel === "all" ? LEVELS_ORDER : [practiceFilterLevel];

  const flattened = [];
  levelsToInclude.forEach((lvl) => {
    const bunpouBlocks = Array.isArray(practiceDataCache[lvl]) ? practiceDataCache[lvl] : [];
    bunpouBlocks.forEach((block, bIdx) => {
      const qs = Array.isArray(block?.questions)
        ? block.questions.slice(0, QUESTIONS_PER_BUNPOU)
        : [];
      qs.forEach((q, qIdx) => {
        if (q && Array.isArray(q.options) && q.options.length > 0) {
          const uid = `${lvl}-${block.bunpouId || `b${bIdx + 1}`}-${q.id || `q${qIdx + 1}`}-${qIdx}`;
          flattened.push({
            ...q,
            _level: lvl,
            bunpouId: block.bunpouId || `${lvl}-${bIdx + 1}`,
            bunpou: block.bunpou || "",
            questionNumber: qIdx + 1,
            questionTotal: qs.length,
            _uid: uid
          });
        }
      });
    });
  });

  practicePool = flattened.filter((entry) => matchesPracticeQuery(entry, searchQuery));
  practicePool.forEach((entry) => {
    getPracticeShuffledPack(entry, false);
  });

  if (practiceIndex >= practicePool.length) {
    practiceIndex = 0;
  }
}

function updatePracticeHeaderStats() {
  const total = practicePool.length;
  const currentNum = total === 0 ? 0 : practiceIndex + 1;
  if (practiceProgressText) {
    practiceProgressText.textContent = `Soal ${currentNum} / ${total}`;
  }
  if (practiceScoreText) {
    practiceScoreText.textContent = `Skor: ${practiceScore}`;
  }
  if (totalCountBadge) {
    totalCountBadge.textContent = `${total} Soal`;
  }
}

function renderAnswerBreakdown(entry, chosenOptionText, shuffledPack, expBox) {
  if (!expBox) return;

  const optionsList = shuffledPack.options;
  const correctIdx = Number(shuffledPack.answer);
  const correctOptionText = optionsList[correctIdx] ?? "";
  const safeChosenText = chosenOptionText ?? "";
  const isRight = safeChosenText === correctOptionText;

  const completedJpSentence = buildCompletedSentence(entry.question, correctOptionText);
  const completedKanaSentence = entry.kana
    ? buildCompletedSentence(entry.kana, correctOptionText)
    : completedJpSentence;

  expBox.hidden = false;
  expBox.innerHTML = `
    <div class="explanation-top">
      <strong>${isRight ? "✓ Jawaban Benar!" : `✕ Jawaban Kurang Tepat (Pilihanmu: ${escapeHtml(safeChosenText)})`}</strong>
      <div class="audio-controls">
        <button type="button" id="speakCorrectSentenceBtn" class="audio-btn practice-audio-trigger">
          🔊 Suara Kalimat Benar
        </button>
        <button type="button" id="stopPracticeAudioBtn" class="audio-btn secondary">
          ⏹ Stop
        </button>
      </div>
    </div>
    <div><strong>Jawaban Benar:</strong> ${formatPracticeFurigana(correctOptionText, entry)}</div>
    <div class="answer-sentence-box">
      Kalimat Lengkap: ${formatPracticeFurigana(completedJpSentence, entry)}
    </div>
    <p><strong>Uraian:</strong> ${escapeHtml(entry.explanation || "Pola kalimat ini sesuai dengan kaidah bunpou yang sedang dipelajari.")}</p>
    <p id="practiceAudioStatus" class="practice-audio-status" aria-live="polite"></p>
  `;

  document.getElementById("speakCorrectSentenceBtn")?.addEventListener("click", () => {
    speakJapanese(completedKanaSentence || completedJpSentence, "kalimat jawaban benar");
  });

  document.getElementById("stopPracticeAudioBtn")?.addEventListener("click", () => {
    stopJapaneseSpeech();
  });
}

function renderCurrentPracticeQuestion() {
  stopJapaneseSpeech();
  updatePracticeHeaderStats();
  if (!practiceStage) return;

  if (practicePool.length === 0) {
    practiceStage.innerHTML = `
      <p class="empty-state">
        Soal latihan belum tersedia atau tidak cocok dengan filter/pencarian. Pastikan file <strong>data/latihan-*.json</strong> sudah ada.
      </p>
    `;
    return;
  }

  const entry = practicePool[practiceIndex];
  const alreadyAnswered = practiceAnsweredIds.has(entry._uid);
  const savedChoiceText = practiceSelectedChoiceText[entry._uid];
  const shuffledPack = getPracticeShuffledPack(entry, false);
  const optionsList = shuffledPack.options;
  const correctIdx = Number(shuffledPack.answer);
  const correctOptionText = optionsList[correctIdx] ?? "";

  practiceStage.innerHTML = `
    <div class="practice-meta">
      <span class="id-chip">${escapeHtml((entry._level || "").toUpperCase())} • ${escapeHtml(entry.bunpouId)}</span>
      <div class="practice-meta-right">
        <button type="button" id="speakQuestionBtn" class="audio-btn practice-audio-trigger" aria-label="Putar suara soal">
          🔊 Soal
        </button>
      </div>
    </div>
    <p class="practice-prompt">${formatPracticeFurigana(entry.question || "", entry)}</p>
    <div id="practiceOptionsBox" class="quiz-options"></div>
    <div id="practiceExplanationBox" class="practice-explanation" hidden></div>
  `;

  document.getElementById("speakQuestionBtn")?.addEventListener("click", () => {
    const textToSpeak = entry.kana || entry.question || "";
    speakJapanese(textToSpeak, "soal latihan");
  });

  const optionsBox = document.getElementById("practiceOptionsBox");
  const expBox = document.getElementById("practiceExplanationBox");

  optionsList.forEach((optText, idx) => {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "quiz-opt-btn";
    btn.innerHTML = formatPracticeFurigana(optText, entry);

    btn.addEventListener("click", () => {
      const allBtns = optionsBox.querySelectorAll(".quiz-opt-btn");
      allBtns.forEach((b) => {
        b.disabled = true;
        b.classList.remove("correct", "wrong");
      });

      const isRight = idx === correctIdx;
      practiceSelectedChoiceText[entry._uid] = optText;

      btn.classList.add(isRight ? "correct" : "wrong");
      if (!isRight && allBtns[correctIdx]) {
        allBtns[correctIdx].classList.add("correct");
      }

      if (!practiceAnsweredIds.has(entry._uid)) {
        practiceAnsweredIds.add(entry._uid);
        if (isRight) {
          practiceScore += 1;
        }
        updatePracticeHeaderStats();
      }

      renderAnswerBreakdown(entry, optText, shuffledPack, expBox);

      const completedKanaSentence = entry.kana
        ? buildCompletedSentence(entry.kana, correctOptionText)
        : buildCompletedSentence(entry.question, correctOptionText);
      speakJapanese(completedKanaSentence, "kalimat jawaban benar");
    });

    if (alreadyAnswered) {
      btn.disabled = true;
      if (idx === correctIdx) {
        btn.classList.add("correct");
      } else if (optText === savedChoiceText && savedChoiceText !== correctOptionText) {
        btn.classList.add("wrong");
      }
    }

    optionsBox.appendChild(btn);
  });

  if (alreadyAnswered && typeof savedChoiceText === "string") {
    renderAnswerBreakdown(entry, savedChoiceText, shuffledPack, expBox);
  }
}

function shufflePracticeQuestions() {
  shuffleArrayInPlace(practicePool);
  practicePool.forEach((entry) => {
    getPracticeShuffledPack(entry, true);
  });
  practiceIndex = 0;
  renderCurrentPracticeQuestion();
}

function goToNextPracticeQuestion() {
  if (practicePool.length === 0) return;
  practiceIndex = (practiceIndex + 1) % practicePool.length;
  renderCurrentPracticeQuestion();
}

function applyBunpouFilter() {
  if (clearSearchBtn) {
    clearSearchBtn.hidden = !searchQuery.trim();
  }

  if (activeTab === "latihan") {
    buildPracticePool();
    renderCurrentPracticeQuestion();
    if (searchResultInfo) {
      searchResultInfo.textContent = searchQuery.trim()
        ? `Menampilkan ${practicePool.length} soal latihan untuk "${searchQuery.trim()}"`
        : `Bank Soal Terpisah • ${practicePool.length} soal (5 soal / bunpou)`;
    }
    return;
  }

  const filtered = currentBunpouList.filter((item) => matchesBunpouQuery(item, searchQuery));

  if (searchResultInfo) {
    if (!searchQuery.trim()) {
      searchResultInfo.textContent = `Menampilkan ${filtered.length} bunpou di level ${activeTab.toUpperCase()}`;
    } else {
      searchResultInfo.textContent = `Ditemukan ${filtered.length} dari ${currentBunpouList.length} bunpou untuk "${searchQuery.trim()}"`;
    }
  }

  renderBunpouList(filtered);
}

function openDetailModal(item) {
  if (!detailModal || !item) return;

  stopJapaneseSpeech();
  activeModalItem = item;

  modalIdBadge.textContent = item.id || "";
  modalBunpouTitle.textContent = item.bunpou || "";
  modalRomaji.textContent = item.romaji || "";
  modalMeaning.textContent = item.meaning || "";
  modalUsage.textContent = item.usage || "-";

  exJp.textContent = item.example?.jp || "";
  exKana.textContent = item.example?.kana || "";
  exRomaji.textContent = item.example?.romaji || "";
  exId.textContent = item.example?.id || "";

  if (item.quiz && Array.isArray(item.quiz.options)) {
    quizSection.hidden = false;
    quizQuestion.textContent = item.quiz.question || "";
    quizFeedback.textContent = "";
    quizOptions.innerHTML = "";

    const shuffledQuiz = createShuffledQuestionPack(item.quiz.options, item.quiz.answer);
    const shuffledAnsIdx = Number(shuffledQuiz.answer);

    shuffledQuiz.options.forEach((optText, idx) => {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "quiz-opt-btn";
      btn.textContent = optText;

      btn.addEventListener("click", () => {
        quizOptions.querySelectorAll(".quiz-opt-btn").forEach((b) => {
          b.classList.remove("correct", "wrong");
          b.disabled = true;
        });

        const isRight = idx === shuffledAnsIdx;
        btn.classList.add(isRight ? "correct" : "wrong");

        if (!isRight && quizOptions.children[shuffledAnsIdx]) {
          quizOptions.children[shuffledAnsIdx].classList.add("correct");
        }

        quizFeedback.textContent = isRight
          ? `Benar! ${item.quiz.explanation || ""}`
          : `Kurang tepat. ${item.quiz.explanation || ""}`;
      });

      quizOptions.appendChild(btn);
    });
  } else {
    quizSection.hidden = true;
  }

  detailModal.hidden = false;
  closeModalBtn?.focus();
}

function closeDetailModal() {
  stopJapaneseSpeech();
  activeModalItem = null;
  if (!detailModal) return;
  detailModal.hidden = true;
}

function setActiveNavButton(tabName) {
  levelButtons.forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.level === tabName);
  });
}

async function openPracticeMode() {
  activeTab = "latihan";
  setActiveNavButton("latihan");
  activeLevelBadge.textContent = "LATIHAN";
  if (bunpouListContainer) bunpouListContainer.hidden = true;
  if (practiceSection) practiceSection.hidden = false;

  if (practiceStage) {
    practiceStage.innerHTML = `<p class="empty-state">Memuat file soal latihan...</p>`;
  }

  const levelsToLoad =
    practiceFilterLevel === "all" ? LEVELS_ORDER : [practiceFilterLevel];
  await ensurePracticeLevelsLoaded(levelsToLoad);
  buildPracticePool();
  renderCurrentPracticeQuestion();
}

async function loadLevelData(level) {
  activeTab = level;
  setActiveNavButton(level);
  activeLevelBadge.textContent = level.toUpperCase();
  if (practiceSection) practiceSection.hidden = true;
  if (bunpouListContainer) bunpouListContainer.hidden = false;

  bunpouListContainer.innerHTML = `<div class="glass-card empty-state">Memuat data ${level.toUpperCase()}...</div>`;

  try {
    const data = await fetchLevelJson(level);
    currentBunpouList = data;
    totalCountBadge.textContent = `${currentBunpouList.length} Bunpou`;
    applyBunpouFilter();
  } catch (error) {
    console.error("Gagal memuat data bunpou:", error);
    currentBunpouList = [];
    totalCountBadge.textContent = "0 Bunpou";
    bunpouListContainer.innerHTML = `
      <div class="glass-card empty-state">
        Gagal memuat <strong>${escapeHtml(DATA_ENDPOINTS[level])}</strong>. Pastikan server lokal (Live Server) aktif dan format JSON valid.
      </div>
    `;
  }
}

function initEvents() {
  if ("speechSynthesis" in window) {
    loadJapaneseVoices();
    window.speechSynthesis.onvoiceschanged = loadJapaneseVoices;
  }

  levelButtons.forEach((btn) => {
    btn.addEventListener("click", () => {
      const target = btn.dataset.level;
      if (target === "latihan") {
        openPracticeMode();
      } else {
        loadLevelData(target);
      }
    });
  });

  practiceChips.forEach((chip) => {
    chip.addEventListener("click", async () => {
      practiceFilterLevel = chip.dataset.practiceLevel || "all";
      practiceChips.forEach((c) => c.classList.toggle("active", c === chip));
      practiceIndex = 0;

      const levelsToLoad =
        practiceFilterLevel === "all" ? LEVELS_ORDER : [practiceFilterLevel];
      await ensurePracticeLevelsLoaded(levelsToLoad);
      buildPracticePool();
      renderCurrentPracticeQuestion();
    });
  });

  shufflePracticeBtn?.addEventListener("click", shufflePracticeQuestions);
  nextPracticeBtn?.addEventListener("click", goToNextPracticeQuestion);

  if (bunpouSearchInput) {
    bunpouSearchInput.addEventListener("input", (event) => {
      searchQuery = event.target.value;
      applyBunpouFilter();
    });

    bunpouSearchInput.addEventListener("keydown", (event) => {
      if (event.key === "Escape") {
        searchQuery = "";
        bunpouSearchInput.value = "";
        applyBunpouFilter();
      }
    });
  }

  if (clearSearchBtn) {
    clearSearchBtn.addEventListener("click", () => {
      searchQuery = "";
      if (bunpouSearchInput) {
        bunpouSearchInput.value = "";
        bunpouSearchInput.focus();
      }
      applyBunpouFilter();
    });
  }

  speakBunpouBtn?.addEventListener("click", () => {
    speakJapanese(activeModalItem?.bunpou || "", "bunpou");
  });

  speakExampleBtn?.addEventListener("click", () => {
    const sampleText = activeModalItem?.example?.kana || activeModalItem?.example?.jp || "";
    speakJapanese(sampleText, "contoh kalimat");
  });

  stopAudioBtn?.addEventListener("click", () => {
    stopJapaneseSpeech();
  });

  closeModalBtn?.addEventListener("click", closeDetailModal);
  detailModal?.addEventListener("click", (event) => {
    if (event.target === detailModal) {
      closeDetailModal();
    }
  });

  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && detailModal && !detailModal.hidden) {
      closeDetailModal();
    }
  });

  window.addEventListener("beforeunload", stopJapaneseSpeech);
}

function registerServiceWorker() {
  if ("serviceWorker" in navigator) {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((err) => {
        console.warn("Registrasi Service Worker gagal:", err);
      });
    });
  }
}

initEvents();
registerServiceWorker();
loadLevelData(activeTab);