(() => {
  "use strict";
  const STORE_KEY = "hiyori-learning-studio-v1";
  const { lessons } = window.STUDIO_DATA;
  const navItems = [
    ["home", "首頁", "⌂"],
    ["lessons", "每日課程", "▤"],
    ["kana", "假名表", "あ"],
    ["vocabulary", "單字庫", "文"],
    ["favorites", "我的收藏", "♡"],
    ["mistakes", "錯題複習", "↻"],
    ["quiz", "測驗", "✓"],
    ["progress", "學習進度", "◔"],
    ["settings", "設定", "⚙"]
  ];
  const mobileNavItems = ["home", "lessons", "vocabulary", "favorites", "progress"];
  const taskNames = [["kana", "假名練習", "あ"], ["vocabulary", "單字複習", "文"], ["listening", "聽力練習", "♫"], ["speaking", "開口說說", "◉"], ["quiz", "今日小測", "✓"]];
  const pages = new Set(navItems.map(([id]) => id));
  const $ = (selector, root = document) => root.querySelector(selector);
  const $$ = (selector, root = document) => [...root.querySelectorAll(selector)];
  let state = loadState();
  let currentPage = "home";
  let kanaMode = "hiragana";
  let activeLessonDay = null;
  let quizRound = null;
  let timerInterval = null;
  let lastStudyCheckpoint = Date.now();
  let activeAudioButton = null;

  function initialState() {
    return {
      completedLessons: [],
      lessonProgress: {},
      currentLessonDay: null,
      savedWords: [],
      quizResults: [],
      mistakes: [],
      streak: { current: 0, lastActiveDate: null, activeDates: [] },
      studyMinutes: 0,
      tasks: {},
      reviewSchedule: {},
      settings: { slowAudio: false, dailyReminder: false }
    };
  }
  function loadState() {
    try {
      const saved = localStorage.getItem(STORE_KEY);
      if (!saved) return initialState();
      const parsed = JSON.parse(saved);
      return { ...initialState(), ...parsed, settings: { ...initialState().settings, ...parsed.settings }, streak: { ...initialState().streak, ...parsed.streak } };
    } catch (error) {
      console.error("無法讀取學習資料：", error);
      window.setTimeout(() => toast("無法讀取先前的學習資料，已先以空白進度開啟。"), 0);
      return initialState();
    }
  }
  function saveState() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify(state));
    } catch (error) {
      console.error("無法儲存學習資料：", error);
      toast("資料儲存失敗，請檢查瀏覽器儲存空間或隱私設定。");
    }
  }
  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
  }
  function todayKey(date = new Date()) {
    const y = date.getFullYear();
    const m = String(date.getMonth() + 1).padStart(2, "0");
    const d = String(date.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  function formatDate(dateString) {
    if (!dateString) return "尚未開始";
    const d = new Date(`${dateString}T00:00:00`);
    return new Intl.DateTimeFormat("zh-TW", { month: "numeric", day: "numeric" }).format(d);
  }
  function toast(message) {
    const region = $("#toast-region");
    if (!region) return;
    const item = document.createElement("div");
    item.className = "toast";
    item.textContent = message;
    region.append(item);
    window.setTimeout(() => item.remove(), 3300);
  }
  function safePercent(value, total) {
    return total ? Math.round((value / total) * 100) : 0;
  }
  function dayForNextLesson() {
    for (let day = 1; day <= lessons.length; day++) {
      if (!state.completedLessons.includes(day)) return day;
    }
    return lessons.length;
  }
  function taskState() {
    return state.tasks[todayKey()] || {};
  }
  function activity() {
    const today = todayKey();
    const activeDates = new Set(state.streak.activeDates || []);
    activeDates.add(today);
    const yesterday = new Date();
    yesterday.setDate(yesterday.getDate() - 1);
    const last = state.streak.lastActiveDate;
    let current = Number(state.streak.current) || 0;
    if (last !== today) current = last === todayKey(yesterday) ? current + 1 : 1;
    state.streak = { current, lastActiveDate: today, activeDates: [...activeDates].sort() };
    saveState();
  }
  function startStudyTimer() {
    if (timerInterval) window.clearInterval(timerInterval);
    lastStudyCheckpoint = Date.now();
    timerInterval = window.setInterval(() => {
      recordStudyTime();
    }, 15_000);
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "hidden") recordStudyTime(true);
      lastStudyCheckpoint = Date.now();
    });
    window.addEventListener("pagehide", () => recordStudyTime(true));
  }
  function recordStudyTime(force = false) {
    if (document.visibilityState !== "visible" && !force) return;
    const now = Date.now();
    const elapsedMinutes = Math.floor((now - lastStudyCheckpoint) / 60_000);
    if (!elapsedMinutes) return;
    state.studyMinutes += elapsedMinutes;
    lastStudyCheckpoint += elapsedMinutes * 60_000;
    activity();
    saveState();
  }
  function formatStudyTime(minutes) {
    const hours = Math.floor(minutes / 60);
    const rest = minutes % 60;
    return hours ? `${hours} 小時 ${rest} 分` : `${rest} 分鐘`;
  }
  function navLink([id, label, icon], compact = false) {
    const text = compact ? ({ home: "首頁", lessons: "課程", vocabulary: "單字", favorites: "收藏", progress: "進度" }[id]) : label;
    return `<a class="nav-link ${currentPage === id ? "active" : ""}" href="#${id}" data-page="${id}" ${currentPage === id ? 'aria-current="page"' : ""}><span class="nav-icon">${icon}</span><span>${text}</span></a>`;
  }
  function setNavigation() {
    $("#side-nav").innerHTML = navItems.map((item) => navLink(item)).join("");
    const mobileLinks = mobileNavItems.map((id) => navLink(navItems.find((item) => item[0] === id), true)).join("");
    const moreItems = ["kana", "mistakes", "quiz", "settings"];
    const moreLinks = moreItems.map((id) => navLink(navItems.find((item) => item[0] === id))).join("");
    $("#mobile-nav").innerHTML = `${mobileLinks}<button class="mobile-more-button" data-more-toggle aria-expanded="false"><span class="nav-icon">•••</span><span>更多</span></button><div class="mobile-more-menu" id="mobile-more-menu" hidden>${moreLinks}</div>`;
    $("#today-label").textContent = new Intl.DateTimeFormat("zh-TW", { month: "long", day: "numeric", weekday: "short" }).format(new Date());
  }
  function render() {
    setNavigation();
    const target = $("#page-content");
    const renderers = {
      home: renderHome,
      lessons: renderLessonsOrDetail,
      kana: renderKana,
      vocabulary: () => renderVocabulary("vocabulary"),
      favorites: () => renderVocabulary("favorites"),
      mistakes: renderMistakes,
      quiz: renderQuiz,
      progress: renderProgress,
      settings: renderSettings
    };
    target.innerHTML = (renderers[currentPage] || renderHome)();
    if (currentPage === "quiz" && quizRound && quizRound.finished) renderQuizSummary();
  }

  function renderHome() {
    const completed = state.completedLessons.length;
    const activeDay = Number(state.currentLessonDay);
    const day = activeDay && !state.completedLessons.includes(activeDay) ? activeDay : dayForNextLesson();
    const todayLesson = lessons[day - 1];
    const words = state.savedWords;
    const mastered = words.filter((word) => word.status === "mastered").length;
    const reviewCount = words.filter((word) => isDue(word)).length;
    const percent = safePercent(completed, lessons.length);
    return `
      <section class="card welcome-card">
        <div class="welcome-copy">
          <p class="welcome-jp">こんにちは！</p>
          <h1>今天也一起學一點日語吧。</h1>
          <p class="welcome-caption">慢慢累積，讓每一句日語都成為你的日常。</p>
        </div>
        <div class="day-badge"><strong>${String(Math.min(day, 30)).padStart(2, "0")}<span style="font-size:13px"> / 30</span></strong><span>LEARNING DAY</span></div>
      </section>

      <section class="section">
        <div class="section-heading"><div><h2>今天的學習</h2><p>為自己留一小段安靜的時間</p></div><span class="pill">${todayLesson.minutes} 分鐘</span></div>
        <div class="grid grid-2">
          <article class="card lesson-highlight">
            <div>
              <div class="lesson-highlight-top"><span class="pill">DAY ${String(day).padStart(2, "0")}</span><span class="muted small">✿ ${todayLesson.minutes} 分鐘</span></div>
              <h3>${esc(todayLesson.title)}</h3><p>${esc(todayLesson.objective)}</p>
            </div>
            <button class="button" data-action="open-today-lesson">開始今天的課程 <span aria-hidden="true">→</span></button>
          </article>
          <article class="card card-pad">
            <div class="section-heading"><div><h2>學習旅程</h2><p>一步一步，已完成 ${completed} / ${lessons.length} 堂</p></div><strong class="muted">${percent}%</strong></div>
            <div class="progress-track"><span style="width:${percent}%"></span></div>
            <div class="grid grid-3" style="gap:8px;margin-top:22px">
              <div><strong style="display:block;color:var(--brown);font-size:17px">${completed}</strong><span class="muted small">完成課程</span></div>
              <div><strong style="display:block;color:var(--brown);font-size:17px">${state.streak.current}</strong><span class="muted small">連續學習天</span></div>
              <div><strong style="display:block;color:var(--brown);font-size:13px;margin-top:3px">${formatStudyTime(state.studyMinutes)}</strong><span class="muted small">累積時間</span></div>
            </div>
          </article>
        </div>
      </section>

      <section class="section">
        <div class="section-heading"><div><h2>我的單字筆記</h2><p>收藏起來的詞彙，會一直陪你複習</p></div><button class="button ghost small-button" data-page="favorites">查看收藏 →</button></div>
        <div class="grid grid-3">
          ${statCard("收藏單字", words.length, "♡", "累積在你的筆記裡")}
          ${statCard("待複習", reviewCount, "↻", "到時間的詞彙")}
          ${statCard("已熟悉", mastered, "✿", "一步步記牢的詞")}
        </div>
      </section>

      <section class="section">
        <div class="section-heading"><div><h2>今日小任務</h2><p>完成任何一項，記得算作今天的努力</p></div><span class="pill">${Object.values(taskState()).filter(Boolean).length} / ${taskNames.length}</span></div>
        <div class="card tasks-card"><div class="task-list">${taskNames.map(([id, label, icon]) => `<button class="task-item ${taskState()[id] ? "done" : ""}" data-action="toggle-task" data-task="${id}" aria-pressed="${Boolean(taskState()[id])}"><span class="task-check">${taskState()[id] ? "✓" : icon}</span><span>${label}</span></button>`).join("")}</div></div>
      </section>
      <section class="section">
        <div class="section-heading"><div><h2>想做點什麼？</h2><p>挑一個最適合現在的心情</p></div></div>
        <div class="grid grid-4">
          ${quickAction("favorites", "♡", "複習我的收藏", "把喜歡的詞再讀一次")}
          ${quickAction("mistakes", "↻", "看看錯題", "錯過的答案也是線索")}
          ${quickAction("quiz", "✓", "開始小測驗", "用幾分鐘檢查看看")}
          ${quickAction("kana", "あ", "瀏覽假名表", "隨時回來查一查")}
        </div>
      </section>`;
  }
  function statCard(label, value, icon, note) {
    return `<article class="card stat-card"><div class="stat-top"><span>${label}</span><span class="stat-icon">${icon}</span></div><strong class="stat-value">${value}</strong><div class="stat-note">${note}</div></article>`;
  }
  function quickAction(page, icon, title, caption) {
    return `<button class="quick-action" data-page="${page}"><span class="quick-icon">${icon}</span><span><strong>${title}</strong><small>${caption}</small></span></button>`;
  }

  function renderLessons() {
    const activeDay = Number(state.currentLessonDay);
    const nextDay = activeDay && !state.completedLessons.includes(activeDay) ? activeDay : dayForNextLesson();
    return `<p class="eyebrow">YOUR 30-DAY JOURNEY</p><h1>每日課程</h1><p class="page-intro">從認識假名，到自在應對生活情境。依照自己的步調，隨時接著上次的進度。</p>
      <div class="grid grid-3" style="margin-bottom:20px">
        ${statCard("已完成課程", state.completedLessons.length, "✓", `共 ${lessons.length} 堂課`)}
        ${statCard("目前進行到", `Day ${String(nextDay).padStart(2, "0")}`, "日", esc(lessons[nextDay - 1].title))}
        ${statCard("學習完成度", `${safePercent(state.completedLessons.length, lessons.length)}%`, "◔", "每一步都算數")}
      </div>
      <div class="section-heading"><div><h2>30 天學習地圖</h2><p>選擇課程即可開始或接續學習</p></div></div>
      <div class="lesson-list">${lessons.map((lesson) => {
        const done = state.completedLessons.includes(lesson.day);
        const progress = state.lessonProgress[lesson.day] || 0;
        return `<article class="lesson-row ${done ? "completed" : ""}"><span class="lesson-day">${done ? "✓" : `D${String(lesson.day).padStart(2, "0")}`}</span><div><h3>${esc(lesson.title)}</h3><p>第 ${lesson.day} 天 · 約 ${lesson.minutes} 分鐘 · ${esc(lesson.objective)}</p>${progress && !done ? `<p>已瀏覽 ${progress}%</p>` : ""}</div><button class="button ${done ? "soft" : "ghost"} small-button" data-action="open-lesson" data-day="${lesson.day}">${done ? "再看一次" : progress || lesson.day === nextDay ? "繼續學習" : "開始學習"}</button></article>`;
      }).join("")}</div>`;
  }
  function renderLessonDetail(day) {
    const lesson = lessons[day - 1];
    const vocab = lesson.vocabulary.length ? lesson.vocabulary : [
      ["ゆっくり", "ゆっくり", "yukkuri", "慢慢地", "ゆっくり話してください。", "請說慢一點。", "日常"]
    ];
    const done = state.completedLessons.includes(day);
    state.currentLessonDay = day;
    state.lessonProgress[day] = Math.max(state.lessonProgress[day] || 0, 25);
    saveState();
    return `<p class="eyebrow"><a href="#lessons" data-page="lessons">每日課程</a>　/　DAY ${String(day).padStart(2, "0")}</p>
      <div class="section-heading"><div><h1>${esc(lesson.title)}</h1><p class="page-intro" style="margin-bottom:0">${esc(lesson.objective)}</p></div><span class="pill">${lesson.minutes} 分鐘</span></div>
      <div class="card card-pad" style="margin:18px 0 20px"><div class="lesson-progress-head"><span>本課程進度</span><span>${done ? "已完成" : "進行中"}</span></div><div class="progress-track"><span style="width:${done ? 100 : state.lessonProgress[day]}%"></span></div></div>
      <div class="lesson-detail">
        <section class="lesson-section"><h2>✿ 今天會學到</h2><p>${esc(lesson.objective)}</p><p class="small">小提示：先聽一次發音，再跟著念兩次。不用急著背下所有內容。</p></section>
        <section class="lesson-section"><h2>✎ 假名／文法筆記</h2><p>${esc(lesson.explanation)}</p>${day === 1 ? `<div class="kana-grid" style="margin-top:15px">${KANA.hiragana.slice(0, 10).map(([kana, roma]) => `<button class="kana-cell" data-action="speak" data-text="${kana}"><strong>${kana}</strong><span>${roma}</span></button>`).join("")}</div>` : ""}</section>
        <section class="lesson-section"><h2>新單字 · ${vocab.length} 個</h2>${vocab.map((item, index) => lessonVocabItem(item, day, index)).join("")}</section>
        <section class="lesson-section"><h2>例句跟讀</h2><div class="lesson-vocab-item"><div><h3>${esc(lesson.example)}</h3><p>${esc(lesson.translation)}</p></div><button class="icon-button" data-action="speak" data-text="${esc(lesson.example)}" aria-label="播放例句">▶</button></div><p class="small">點擊播放會使用瀏覽器內建日語語音；實際音質與可用語音依裝置而異。</p></section>
        <section class="lesson-section"><h2>課後小練習</h2><p>「${esc(vocab[0][0])}」的意思是什麼？</p><div class="inline-actions"><button class="button soft small-button" data-action="lesson-quiz" data-answer="${esc(vocab[0][3])}" data-day="${day}">開始一題練習</button></div></section>
        <div class="lesson-footer"><button class="button ghost" data-action="lesson-prev" data-day="${day}" ${day === 1 ? "disabled" : ""}>← 上一課</button>${done ? `<span class="pill">✓ 已完成這堂課</span>` : `<button class="button" data-action="complete-lesson" data-day="${day}">完成本課程 ✓</button>`}<button class="button ghost" data-action="lesson-next" data-day="${day}" ${day === 30 ? "disabled" : ""}>下一課 →</button></div>
      </div>`;
  }
  function lessonVocabItem(item, day, index) {
    const [word, reading, romaji, meaning, example, translation, category] = item;
    const isSaved = state.savedWords.some((saved) => saved.word === word);
    return `<div class="lesson-vocab-item"><div><h3>${esc(word)}</h3><p>${esc(reading)}　·　${esc(romaji)}　·　${esc(meaning)}</p><p class="jp">${esc(example)}<br><span style="font-family:'Noto Sans TC',sans-serif">${esc(translation)}</span></p><span class="pill">${esc(category)}</span></div><div class="vocab-actions"><button class="icon-button" data-action="speak" data-text="${esc(word)}" aria-label="播放 ${esc(word)}">▶</button><button class="icon-button ${isSaved ? "saved" : ""}" data-action="toggle-word" data-word="${esc(word)}" data-reading="${esc(reading)}" data-romaji="${esc(romaji)}" data-meaning="${esc(meaning)}" data-example="${esc(example)}" data-translation="${esc(translation)}" data-category="${esc(category)}" data-day="${day}" aria-label="${isSaved ? "取消收藏" : "收藏"} ${esc(word)}">${isSaved ? "♥" : "♡"}</button></div></div>`;
  }
  function renderLessonsOrDetail() {
    return activeLessonDay ? renderLessonDetail(activeLessonDay) : renderLessons();
  }

  const KANA = {
    hiragana: [
      ["あ","a"],["い","i"],["う","u"],["え","e"],["お","o"],
      ["か","ka"],["き","ki"],["く","ku"],["け","ke"],["こ","ko"],
      ["さ","sa"],["し","shi"],["す","su"],["せ","se"],["そ","so"],
      ["た","ta"],["ち","chi"],["つ","tsu"],["て","te"],["と","to"],
      ["な","na"],["に","ni"],["ぬ","nu"],["ね","ne"],["の","no"],
      ["は","ha"],["ひ","hi"],["ふ","fu"],["へ","he"],["ほ","ho"],
      ["ま","ma"],["み","mi"],["む","mu"],["め","me"],["も","mo"],
      ["や","ya"],["ゆ","yu"],["よ","yo"],
      ["ら","ra"],["り","ri"],["る","ru"],["れ","re"],["ろ","ro"],
      ["わ","wa"],["を","wo"],["ん","n"]
    ],
    katakana: [
      ["ア","a"],["イ","i"],["ウ","u"],["エ","e"],["オ","o"],
      ["カ","ka"],["キ","ki"],["ク","ku"],["ケ","ke"],["コ","ko"],
      ["サ","sa"],["シ","shi"],["ス","su"],["セ","se"],["ソ","so"],
      ["タ","ta"],["チ","chi"],["ツ","tsu"],["テ","te"],["ト","to"],
      ["ナ","na"],["ニ","ni"],["ヌ","nu"],["ネ","ne"],["ノ","no"],
      ["ハ","ha"],["ヒ","hi"],["フ","fu"],["ヘ","he"],["ホ","ho"],
      ["マ","ma"],["ミ","mi"],["ム","mu"],["メ","me"],["モ","mo"],
      ["ヤ","ya"],["ユ","yu"],["ヨ","yo"],
      ["ラ","ra"],["リ","ri"],["ル","ru"],["レ","re"],["ロ","ro"],
      ["ワ","wa"],["ヲ","wo"],["ン","n"]
    ]
  };
  function renderKana() {
    const kana = KANA[kanaMode];
    return `<p class="eyebrow">HIRAGANA & KATAKANA</p><h1>假名表</h1><p class="page-intro">點一下字卡聽聽看。平假名與片假名各有 46 個基本清音。</p>
      <div class="tabs"><button class="tab-button ${kanaMode === "hiragana" ? "active" : ""}" data-action="kana-mode" data-mode="hiragana">平假名 Hiragana</button><button class="tab-button ${kanaMode === "katakana" ? "active" : ""}" data-action="kana-mode" data-mode="katakana">片假名 Katakana</button></div>
      <div class="card card-pad"><div class="section-heading"><div><h2>${kanaMode === "hiragana" ? "平假名" : "片假名"}清音</h2><p>點選字卡播放日語發音</p></div><span class="pill">${kana.length} 個字</span></div><div class="kana-grid">${kana.map(([char, romaji]) => `<button class="kana-cell" data-action="speak" data-text="${char}" aria-label="${char}，${romaji}"><strong>${char}</strong><span>${romaji}</span></button>`).join("")}</div></div>
      <section class="section notice">濁音、半濁音與拗音會在第 5 天課程介紹。羅馬拼音是閱讀輔助，練熟後可以試著直接看假名朗讀。</section>`;
  }

  function makeCatalog() {
    const items = [];
    lessons.forEach((lesson) => lesson.vocabulary.forEach(([word, reading, romaji, meaning, example, translation, category]) => {
      if (!items.some((entry) => entry.word === word)) items.push({ word, reading, romaji, meaning, example, translation, category, day: lesson.day, savedAt: null, status: "new" });
    }));
    return items;
  }
  function isDue(word) {
    const due = state.reviewSchedule[word.word];
    return !due || due <= todayKey() || word.status === "new";
  }
  function renderVocabulary(page) {
    const isFavorites = page === "favorites";
    const sourceWords = isFavorites ? state.savedWords : makeCatalog();
    const search = esc(new URLSearchParams(location.hash.split("?")[1] || "").get("q") || "");
    const words = filterWords(sourceWords, page);
    return `<p class="eyebrow">${isFavorites ? "YOUR WORD COLLECTION" : "JAPANESE WORDS"}</p><h1>${isFavorites ? "我的收藏" : "單字庫"}</h1><p class="page-intro">${isFavorites ? "收藏你想記住的詞，標記熟悉程度，讓複習更有方向。" : "瀏覽課程裡出現的實用詞彙，聽發音，也可以直接加入收藏。"}</p>
      <div class="grid grid-3" style="margin-bottom:18px">
        ${statCard("收藏單字", state.savedWords.length, "♡", "只收下你需要的")}
        ${statCard("待複習", state.savedWords.filter(isDue).length, "↻", "依複習排程整理")}
        ${statCard("已熟悉", state.savedWords.filter((word) => word.status === "mastered").length, "✿", "熟悉度由你決定")}
      </div>
      <div class="toolbar">
        <input class="field search-field" id="word-search" type="search" placeholder="搜尋日文、讀音、羅馬拼音或中文意思…" value="${search}" aria-label="搜尋單字">
        <select class="field" id="category-filter" aria-label="依分類篩選"><option value="">所有分類</option>${[...new Set(sourceWords.map((word) => word.category))].map((category) => `<option>${esc(category)}</option>`).join("")}</select>
        <select class="field" id="status-filter" aria-label="依熟悉程度篩選"><option value="">所有程度</option><option value="new">未學習</option><option value="learning">學習中</option><option value="mastered">已熟悉</option></select>
        <select class="field" id="sort-order" aria-label="排序"><option value="priority">依複習優先</option><option value="newest">最新收藏</option><option value="oldest">最早收藏</option></select>
        ${isFavorites ? `<button class="button soft small-button" data-action="random-review">隨機複習</button><button class="button ghost small-button" data-action="export-csv">匯出 CSV</button>` : ""}
      </div>
      <div id="vocabulary-results" class="vocab-list">${vocabCards(words, isFavorites)}</div>`;
  }
  function filterWords(sourceWords, page) {
    let words = [...sourceWords];
    const search = $("#word-search")?.value?.trim().toLowerCase() || "";
    const category = $("#category-filter")?.value || "";
    const status = $("#status-filter")?.value || "";
    const sort = $("#sort-order")?.value || "priority";
    if (search) words = words.filter((word) => [word.word, word.reading, word.romaji, word.meaning].some((value) => value.toLowerCase().includes(search)));
    if (category) words = words.filter((word) => word.category === category);
    if (status) words = words.filter((word) => (page === "favorites" ? word.status : "new") === status);
    words.sort((a, b) => {
      if (sort === "newest") return String(b.savedAt || "").localeCompare(String(a.savedAt || ""));
      if (sort === "oldest") return String(a.savedAt || "").localeCompare(String(b.savedAt || ""));
      return reviewPriority(a) - reviewPriority(b);
    });
    return words;
  }
  function reviewPriority(word) {
    if (state.mistakes.includes(word.word)) return 0;
    if (word.status === "new") return 1;
    if (word.status === "learning") return 2;
    return isDue(word) ? 3 : 4;
  }
  function vocabCards(words, isFavorites) {
    if (!words.length) return `<div class="card empty-state"><span class="empty-symbol">${isFavorites ? "♡" : "文"}</span><strong>${isFavorites ? "還沒有收藏的單字" : "找不到符合條件的單字"}</strong><p>${isFavorites ? "在課程或單字庫按下愛心，把想記住的詞收進來。" : "試著換一個關鍵字，或調整篩選條件。"}</p></div>`;
    return words.map((word) => {
      const saved = state.savedWords.some((item) => item.word === word.word);
      const encoded = Object.entries({ word: word.word, reading: word.reading, romaji: word.romaji, meaning: word.meaning, example: word.example, translation: word.translation, category: word.category, day: word.day }).map(([key, value]) => `data-${key}="${esc(value)}"`).join(" ");
      const status = isFavorites ? `<select class="status-select" data-action="status-select" data-word="${esc(word.word)}" aria-label="${esc(word.word)}熟悉程度"><option value="new" ${word.status === "new" ? "selected" : ""}>未學習</option><option value="learning" ${word.status === "learning" ? "selected" : ""}>學習中</option><option value="mastered" ${word.status === "mastered" ? "selected" : ""}>已熟悉</option></select>` : "";
      return `<article class="vocab-card"><div><h3>${esc(word.word)}</h3><div class="vocab-meta"><span>${esc(word.reading)}</span><span>${esc(word.romaji)}</span><span class="pill">${esc(word.category)}</span>${word.day ? `<span>Day ${String(word.day).padStart(2, "0")}</span>` : ""}${word.savedAt ? `<span>收藏於 ${formatDate(word.savedAt)}</span>` : ""}</div><p class="vocab-meaning">${esc(word.meaning)}</p><p class="vocab-example">${esc(word.example)}<span>${esc(word.translation)}</span></p>
        ${isFavorites ? `<div class="review-buttons" aria-label="安排複習">${reviewButton(word.word, "again", "再複習", 0)}${reviewButton(word.word, "difficult", "困難", 1)}${reviewButton(word.word, "good", "記得", 3)}${reviewButton(word.word, "easy", "簡單", 7)}</div>` : ""}
      </div><div class="vocab-actions"><button class="icon-button" data-action="speak" data-text="${esc(word.word)}" aria-label="播放 ${esc(word.word)}">▶</button><button class="icon-button ${saved ? "saved" : ""}" data-action="toggle-word" ${encoded} aria-label="${saved ? "取消收藏" : "收藏"} ${esc(word.word)}">${saved ? "♥" : "♡"}</button>${status}${isFavorites ? `<button class="icon-button" data-action="delete-word" data-word="${esc(word.word)}" aria-label="刪除 ${esc(word.word)}">×</button>` : ""}</div></article>`;
    }).join("");
  }
  function reviewButton(word, rating, label, days) {
    return `<button class="button ghost small-button" data-action="review-rating" data-word="${esc(word)}" data-rating="${rating}" data-days="${days}">${label}</button>`;
  }
  function renderMistakes() {
    const words = state.savedWords.filter((word) => state.mistakes.includes(word.word));
    const unknownMistakes = state.mistakes.filter((word) => !state.savedWords.some((saved) => saved.word === word));
    return `<p class="eyebrow">GENTLE REVIEW</p><h1>錯題複習</h1><p class="page-intro">答錯不是退步，而是找到下一個值得練習的地方。</p>
      <div class="grid grid-3" style="margin-bottom:18px">${statCard("待加強單字", state.mistakes.length, "↻", "答錯時會自動記錄")}${statCard("複習次數", state.quizResults.length, "✓", "每次小測都會留下紀錄")}${statCard("收藏裡的錯題", words.length, "♡", "可直接聽音與排複習")}</div>
      ${vocabCards(words, true)}
      ${unknownMistakes.length ? `<section class="section notice">尚有 ${unknownMistakes.length} 個錯題不在收藏單字中，請到測驗頁繼續練習；測驗中的錯題會自動加入收藏，方便複習。</section>` : ""}
      ${!state.mistakes.length ? `<div class="card empty-state"><span class="empty-symbol">✿</span><strong>目前沒有待複習錯題</strong><p>完成幾題小測驗後，答錯的單字會自動出現在這裡。</p><button class="button" data-page="quiz">開始小測驗</button></div>` : ""}`;
  }

  function quizWords() {
    const saved = state.savedWords;
    const catalog = makeCatalog().filter((item) => !saved.some((word) => word.word === item.word));
    const words = [...saved, ...catalog];
    const prioritized = words.sort((a, b) => reviewPriority(a) - reviewPriority(b));
    return prioritized.slice(0, 20);
  }
  function startQuiz() {
    const pool = quizWords();
    if (!pool.length) {
      quizRound = { questions: [], index: 0, correct: 0, finished: true, empty: true };
      return;
    }
    const shuffled = pool.sort(() => Math.random() - 0.5).slice(0, Math.min(5, pool.length));
    quizRound = { questions: shuffled.map((word) => {
      const wrong = pool.filter((entry) => entry.word !== word.word).sort(() => Math.random() - 0.5).slice(0, 3);
      const options = [word, ...wrong].sort(() => Math.random() - 0.5);
      return { word, options };
    }), index: 0, correct: 0, finished: false, missed: [] };
  }
  function startLessonQuiz(day) {
    const lesson = lessons[day - 1];
    const fallback = ["ゆっくり", "ゆっくり", "yukkuri", "慢慢地", "ゆっくり話してください。", "請說慢一點。", "日常"];
    const [word, reading, romaji, meaning, example, translation, category] = lesson.vocabulary[0] || fallback;
    const answer = { word, reading, romaji, meaning, example, translation, category, day };
    const options = [answer, ...quizWords().filter((entry) => entry.word !== word).slice(0, 3)].sort(() => Math.random() - 0.5);
    quizRound = { questions: [{ word: answer, options }], index: 0, correct: 0, finished: false, missed: [] };
    currentPage = "quiz";
    history.replaceState(null, "", "#quiz");
    render();
  }
  function renderQuiz() {
    if (!quizRound) return `<p class="eyebrow">A LITTLE CHECK-IN</p><h1>今日小測</h1><p class="page-intro">不用緊張，選一個答案就好。答錯的單字會留下來陪你複習。</p><div class="card quiz-card"><div style="font-size:32px;color:#c69da0">✿</div><h2 style="margin-top:12px">準備好了嗎？</h2><p class="muted small">每回合最多 5 題，從課程單字中隨機出題。</p><button class="button" style="margin-top:15px" data-action="start-quiz">開始測驗 →</button></div>`;
    if (quizRound.empty) return `<p class="eyebrow">A LITTLE CHECK-IN</p><h1>今日小測</h1><div class="card quiz-card"><h2>目前沒有可測驗的單字</h2><p class="muted">請先瀏覽課程或單字庫，再回來練習。</p><button class="button" data-page="lessons">前往每日課程</button></div>`;
    if (quizRound.finished) return `<p class="eyebrow">A LITTLE CHECK-IN</p><h1>測驗完成</h1><div class="card quiz-card" id="quiz-summary"></div><button class="button soft" data-action="start-quiz">再測一次</button>`;
    const question = quizRound.questions[quizRound.index];
    return `<p class="eyebrow">A LITTLE CHECK-IN</p><h1>今日小測</h1><p class="page-intro">選出這個日文單字的繁體中文意思。</p>
      <div class="card quiz-card"><div class="quiz-progress">第 ${quizRound.index + 1} 題 / 共 ${quizRound.questions.length} 題</div><div class="quiz-word">${esc(question.word.word)}</div><p class="quiz-prompt">${esc(question.word.reading)}　·　${esc(question.word.romaji)}</p>
        <div class="inline-actions" style="justify-content:center"><button class="button ghost small-button" data-action="speak" data-text="${esc(question.word.word)}">▶ 聽發音</button><button class="button ghost small-button" data-action="toggle-word" data-word="${esc(question.word.word)}" data-reading="${esc(question.word.reading)}" data-romaji="${esc(question.word.romaji)}" data-meaning="${esc(question.word.meaning)}" data-example="${esc(question.word.example)}" data-translation="${esc(question.word.translation)}" data-category="${esc(question.word.category)}" data-day="${question.word.day || 1}">${state.savedWords.some((word) => word.word === question.word.word) ? "♥ 已收藏" : "♡ 收藏單字"}</button></div>
        <div class="quiz-options">${question.options.map((option, index) => `<button class="quiz-option" data-action="answer-quiz" data-option="${index}">${esc(option.meaning)}</button>`).join("")}</div><div class="quiz-feedback" id="quiz-feedback"></div></div>`;
  }
  function renderQuizSummary() {
    const el = $("#quiz-summary");
    if (!el) return;
    el.innerHTML = quizRound.empty ? `<h2>目前沒有可測驗的單字</h2><p>先到每日課程認識幾個單字，再回來練習。</p>` : `<div class="quiz-summary"><span style="font-size:28px;color:#c69da0">✿</span><h2 style="margin:8px 0">做得很好，謝謝你練習！</h2><p>答對 ${quizRound.correct} / ${quizRound.questions.length} 題</p><p class="muted small">錯題已記錄，可至「錯題複習」再次練習。</p></div>`;
  }

  function renderProgress() {
    const completed = state.completedLessons.length;
    const percent = safePercent(completed, lessons.length);
    const activeDates = new Set(state.streak.activeDates || []);
    const days = [...Array(7)].map((_, index) => {
      const date = new Date();
      date.setDate(date.getDate() - (6 - index));
      const key = todayKey(date);
      return { key, label: new Intl.DateTimeFormat("zh-TW", { weekday: "short" }).format(date), active: activeDates.has(key), height: activeDates.has(key) ? 100 : 8 };
    });
    const recent = [...state.quizResults].slice(-5).reverse();
    return `<p class="eyebrow">YOUR LEARNING JOURNAL</p><h1>學習進度</h1><p class="page-intro">每一次打開筆記、每一個記住的字，都是你走過的痕跡。</p>
      <div class="progress-overview">
        <section class="card card-pad"><div class="section-heading"><div><h2>30 天學習地圖</h2><p>完成課程後，學習旅程會持續留下紀錄</p></div></div>
          <div class="progress-big"><div class="progress-ring" style="--progress:${percent}%"><span>${percent}%</span></div><div><strong style="display:block;color:var(--brown);font-size:20px">${completed} 堂</strong><p class="muted small">已完成 ${lessons.length} 堂中的 ${completed} 堂</p><p class="muted small">尚有 ${lessons.length - completed} 堂等著你</p></div></div>
        </section>
        <section class="card card-pad"><div class="section-heading"><div><h2>學習習慣</h2><p>最近 7 天的學習紀錄</p></div></div><div class="chart-bars">${days.map((day) => `<div class="chart-day"><div class="chart-bar-track"><span class="chart-bar" style="height:${day.height}%"></span></div><span>${day.label}</span></div>`).join("")}</div></section>
      </div>
      <section class="section"><div class="grid grid-4">${statCard("連續學習", `${state.streak.current} 天`, "✿", "每次回來都值得肯定")}${statCard("累積時間", formatStudyTime(state.studyMinutes), "◷", "本裝置記錄的時間")}${statCard("收藏單字", state.savedWords.length, "♡", "留給未來的自己")}${statCard("完成測驗", state.quizResults.length, "✓", "每次練習都留下記錄")}</div></section>
      <section class="section"><div class="section-heading"><div><h2>最近測驗</h2><p>看看最近一次練習的結果</p></div></div><div class="card card-pad">${recent.length ? `<div class="history-list">${recent.map((result) => `<div class="history-item"><span>${formatDate(result.date)} · 日語小測</span><strong>${result.correct} / ${result.total} 題答對</strong></div>`).join("")}</div>` : `<div class="empty-state"><span class="empty-symbol">◔</span><strong>還沒有測驗紀錄</strong><p>完成一回小測驗，這裡就會出現你的練習足跡。</p></div>`}</div></section>`;
  }
  function renderSettings() {
    return `<p class="eyebrow">YOUR NOTEBOOK</p><h1>設定</h1><p class="page-intro">調整你的學習筆記偏好，也可以匯出或清除本機資料。</p>
      <section class="section"><div class="card card-pad"><div class="section-heading"><div><h2>學習偏好</h2><p>設定只會保存在這個瀏覽器</p></div></div>
        <div class="setting-row"><div><strong>慢速日語播放</strong><p>播放時使用 0.75 倍語速，方便跟讀。</p></div><input class="switch" type="checkbox" data-action="setting" data-setting="slowAudio" ${state.settings.slowAudio ? "checked" : ""} aria-label="慢速日語播放"></div>
        <div class="setting-row"><div><strong>每日提醒</strong><p>此為介面偏好設定；本版本不會在背景發送通知。</p></div><input class="switch" type="checkbox" data-action="setting" data-setting="dailyReminder" ${state.settings.dailyReminder ? "checked" : ""} aria-label="每日提醒"></div>
      </div></section>
      <section class="section"><div class="card card-pad"><div class="section-heading"><div><h2>資料與隱私</h2><p>學習資料只存在目前瀏覽器，沒有上傳至伺服器。</p></div></div>
        <div class="notice">儲存資料包括完成課程、課程進度、收藏單字、學習程度、複習排程、測驗結果、錯題、連續學習天數與學習時間。清除瀏覽器網站資料也會一併移除這些資料，建議定期匯出收藏單字。</div>
        <div class="inline-actions" style="margin-top:15px"><button class="button ghost" data-action="export-csv">匯出收藏 CSV</button><button class="button pink" data-action="reset-data">清除所有學習紀錄</button></div>
      </div></section>
      <section class="section"><div class="card card-pad"><h2>關於日語語音</h2><p class="muted small" style="line-height:1.9">語音使用瀏覽器 Web Speech API，會嘗試選用日語（ja-JP）語音。語音供應與音質依裝置、瀏覽器而異；本功能不是專業錄音或原生品質保證。若找不到日語語音，會提示你，不會改用其他語言代替。</p></div></section>`;
  }

  function toggleWord(dataset) {
    const word = dataset.word;
    const index = state.savedWords.findIndex((entry) => entry.word === word);
    if (index >= 0) {
      state.savedWords.splice(index, 1);
      toast(`已從收藏移除「${word}」`);
    } else {
      state.savedWords.push({
        word, reading: dataset.reading || word, romaji: dataset.romaji || "", meaning: dataset.meaning || "",
        example: dataset.example || "", translation: dataset.translation || "", category: dataset.category || "其他",
        day: Number(dataset.day) || 1, savedAt: todayKey(), status: "new"
      });
      activity();
      toast(`已收藏「${word}」`);
    }
    saveState();
    render();
  }
  function setStatus(word, status) {
    const saved = state.savedWords.find((entry) => entry.word === word);
    if (!saved) return;
    saved.status = status;
    if (status === "mastered") {
      state.reviewSchedule[word] = addDays(7);
      state.mistakes = state.mistakes.filter((mistake) => mistake !== word);
    }
    else if (status === "learning") state.reviewSchedule[word] = addDays(1);
    else state.reviewSchedule[word] = todayKey();
    saveState();
    render();
    toast("熟悉程度已更新");
  }
  function addDays(days) {
    const date = new Date();
    date.setDate(date.getDate() + days);
    return todayKey(date);
  }
  function reviewWord(word, days, rating) {
    state.reviewSchedule[word] = addDays(days);
    const saved = state.savedWords.find((entry) => entry.word === word);
    if (saved && rating === "again") saved.status = "learning";
    if (saved && (rating === "good" || rating === "easy")) {
      saved.status = "mastered";
      state.mistakes = state.mistakes.filter((mistake) => mistake !== word);
    }
    if (rating === "again") state.mistakes = [...new Set([...state.mistakes, word])];
    saveState();
    render();
    toast(days === 0 ? "已安排今天再次複習" : `已安排 ${days} 天後再次複習`);
  }
  function deleteWord(word) {
    state.savedWords = state.savedWords.filter((entry) => entry.word !== word);
    delete state.reviewSchedule[word];
    saveState();
    render();
    toast("單字已從收藏刪除");
  }
  function resetAudioButton() {
    if (!activeAudioButton) return;
    const { element, original } = activeAudioButton;
    if (element.isConnected) {
      element.innerHTML = original;
      element.classList.remove("playing");
      element.removeAttribute("aria-busy");
    }
    activeAudioButton = null;
  }
  function finishAudioButton(button) {
    if (button && activeAudioButton?.element === button) resetAudioButton();
  }
  function speak(text, button = null) {
    if (!("speechSynthesis" in window) || !("SpeechSynthesisUtterance" in window)) {
      toast("這個瀏覽器不支援語音播放，請改用支援 Web Speech API 的瀏覽器。");
      return;
    }
    const synth = window.speechSynthesis;
    resetAudioButton();
    if (button) {
      activeAudioButton = { element: button, original: button.innerHTML };
      button.innerHTML = "…";
      button.classList.add("playing");
      button.setAttribute("aria-busy", "true");
    }
    const voices = synth.getVoices();
    const japaneseVoices = voices.filter((voice) => /^ja(-|$)/i.test(voice.lang));
    if (!japaneseVoices.length) {
      synth.onvoiceschanged = () => {
        synth.onvoiceschanged = null;
        if (synth.getVoices().some((voice) => /^ja(-|$)/i.test(voice.lang))) speak(text, button);
        else {
          finishAudioButton(button);
          toast("目前裝置找不到日語語音。請在系統語音設定新增日語語音後再試。");
        }
      };
      window.setTimeout(() => {
        if (!synth.getVoices().some((voice) => /^ja(-|$)/i.test(voice.lang))) {
          synth.onvoiceschanged = null;
          finishAudioButton(button);
          toast("目前裝置找不到日語語音。請在系統語音設定新增日語語音後再試。");
        }
      }, 1200);
      return;
    }
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = "ja-JP";
    utterance.voice = japaneseVoices.find((voice) => /^ja-JP$/i.test(voice.lang)) || japaneseVoices[0];
    utterance.rate = state.settings.slowAudio ? 0.75 : 1;
    utterance.onstart = () => {
      if (button?.isConnected && activeAudioButton?.element === button) button.innerHTML = "Ⅱ";
    };
    utterance.onend = () => finishAudioButton(button);
    utterance.onerror = (event) => {
      finishAudioButton(button);
      if (event.error !== "canceled" && event.error !== "interrupted") toast("語音播放失敗，請稍後再試或檢查裝置語音設定。");
    };
    synth.cancel();
    synth.speak(utterance);
  }
  function exportCSV() {
    if (!state.savedWords.length) {
      toast("目前沒有收藏的單字可以匯出。");
      return;
    }
    const columns = ["日文", "平假名", "羅馬拼音", "繁體中文", "例句", "例句翻譯", "分類", "來源課程", "收藏日期", "熟悉程度"];
    const rows = state.savedWords.map((word) => [word.word, word.reading, word.romaji, word.meaning, word.example, word.translation, word.category, `Day ${word.day}`, word.savedAt, { new: "未學習", learning: "學習中", mastered: "已熟悉" }[word.status] || "未學習"]);
    const csv = [columns, ...rows].map((row) => row.map((field) => `"${String(field ?? "").replace(/"/g, '""')}"`).join(",")).join("\r\n");
    const blob = new Blob(["\ufeff", csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `日和單字收藏-${todayKey()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast("收藏單字 CSV 已匯出");
  }
  function answerQuiz(optionIndex) {
    const question = quizRound.questions[quizRound.index];
    const chosen = question.options[optionIndex];
    const correct = chosen.word === question.word.word;
    const feedback = $("#quiz-feedback");
    $$(".quiz-option").forEach((button, index) => {
      button.disabled = true;
      if (question.options[index].word === question.word.word) button.classList.add("correct");
      else if (index === optionIndex) button.classList.add("wrong");
    });
    if (correct) quizRound.correct += 1;
    else {
      quizRound.missed.push(question.word.word);
      state.mistakes = [...new Set([...state.mistakes, question.word.word])];
      if (!state.savedWords.some((word) => word.word === question.word.word)) {
        state.savedWords.push({ ...question.word, savedAt: todayKey(), status: "learning" });
      }
    }
    const lessonDay = question.word.day || 1;
    state.lessonProgress[lessonDay] = Math.max(state.lessonProgress[lessonDay] || 0, 75);
    feedback.textContent = correct ? "答對了！做得很好。" : `正確答案是「${question.word.meaning}」，已加入錯題複習。`;
    window.setTimeout(() => {
      quizRound.index += 1;
      if (quizRound.index >= quizRound.questions.length) {
        quizRound.finished = true;
        state.quizResults.push({ date: todayKey(), correct: quizRound.correct, total: quizRound.questions.length });
        activity();
        saveState();
        render();
      } else {
        saveState();
        render();
      }
    }, 1050);
  }

  function handleAction(button) {
    const { action } = button.dataset;
    switch (action) {
      case "open-today-lesson":
        activeLessonDay = dayForNextLesson(); currentPage = "lessons"; render(); break;
      case "open-lesson":
        activeLessonDay = Number(button.dataset.day); currentPage = "lessons"; render(); break;
      case "lesson-prev":
        activeLessonDay = Math.max(1, Number(button.dataset.day) - 1); render(); break;
      case "lesson-next":
        activeLessonDay = Math.min(30, Number(button.dataset.day) + 1); render(); break;
      case "complete-lesson": {
        const day = Number(button.dataset.day);
        if (!state.completedLessons.includes(day)) state.completedLessons.push(day);
        state.lessonProgress[day] = 100;
        if (state.currentLessonDay === day) state.currentLessonDay = null;
        state.completedLessons.sort((a, b) => a - b);
        activity(); saveState(); render(); toast(`Day ${String(day).padStart(2, "0")} 已完成，辛苦了！`); break;
      }
      case "toggle-word": toggleWord(button.dataset); break;
      case "delete-word": deleteWord(button.dataset.word); break;
      case "review-rating": reviewWord(button.dataset.word, Number(button.dataset.days), button.dataset.rating); break;
      case "speak": speak(button.dataset.text, button); break;
      case "toggle-task": {
        const today = todayKey();
        state.tasks[today] = state.tasks[today] || {};
        state.tasks[today][button.dataset.task] = !state.tasks[today][button.dataset.task];
        if (state.tasks[today][button.dataset.task]) activity();
        saveState(); render(); break;
      }
      case "kana-mode": kanaMode = button.dataset.mode; render(); break;
      case "start-quiz": startQuiz(); render(); break;
      case "answer-quiz": answerQuiz(Number(button.dataset.option)); break;
      case "random-review": {
        const due = state.savedWords.filter(isDue);
        const list = due.length ? due : state.savedWords;
        if (!list.length) toast("先收藏幾個單字，之後就能開始複習。");
        else {
          const word = list[Math.floor(Math.random() * list.length)];
          speak(word.word);
          toast(`隨機單字：${word.word} · ${word.meaning}`);
        }
        break;
      }
      case "export-csv": exportCSV(); break;
      case "reset-data":
        if (window.confirm("確定要清除所有學習紀錄嗎？這個動作無法復原。建議先匯出收藏單字。")) {
          state = initialState(); saveState(); activeLessonDay = null; quizRound = null; render(); toast("學習紀錄已清除。");
        }
        break;
      case "lesson-quiz":
        startLessonQuiz(Number(button.dataset.day)); break;
    }
  }
  function renderLessonPage() {
    const pageContent = $("#page-content");
    pageContent.innerHTML = activeLessonDay ? renderLessonDetail(activeLessonDay) : renderLessons();
  }

  document.addEventListener("click", (event) => {
    const moreToggle = event.target.closest("[data-more-toggle]");
    if (moreToggle) {
      const menu = $("#mobile-more-menu");
      const isOpen = !menu.hidden;
      menu.hidden = isOpen;
      moreToggle.setAttribute("aria-expanded", String(!isOpen));
      return;
    }
    const pageLink = event.target.closest("[data-page]");
    if (pageLink) {
      event.preventDefault();
      const next = pageLink.dataset.page;
      if (!pages.has(next)) return;
      $("#mobile-more-menu").hidden = true;
      $("[data-more-toggle]")?.setAttribute("aria-expanded", "false");
      currentPage = next;
      activeLessonDay = null;
      if (next === "quiz") quizRound = null;
      history.replaceState(null, "", `#${next}`);
      render();
      $("#page-content").focus({ preventScroll: true });
      window.scrollTo({ top: 0, behavior: "smooth" });
      return;
    }
    if (!event.target.closest("#mobile-more-menu")) {
      $("#mobile-more-menu").hidden = true;
      $("[data-more-toggle]")?.setAttribute("aria-expanded", "false");
    }
    const action = event.target.closest("[data-action]");
    if (action && action.dataset.action !== "status-select" && action.dataset.action !== "setting") handleAction(action);
  });
  document.addEventListener("change", (event) => {
    const target = event.target;
    if (target.matches('[data-action="status-select"]')) setStatus(target.dataset.word, target.value);
    if (target.matches('[data-action="setting"]')) {
      state.settings[target.dataset.setting] = target.checked;
      saveState();
      toast("設定已儲存");
    }
    if (["category-filter", "status-filter", "sort-order"].includes(target.id)) {
      const favorites = currentPage === "favorites" || currentPage === "mistakes";
      const source = currentPage === "mistakes" ? state.savedWords.filter((word) => state.mistakes.includes(word.word)) : favorites ? state.savedWords : makeCatalog();
      $("#vocabulary-results")?.replaceChildren();
      const result = $("#vocabulary-results");
      if (result) result.innerHTML = vocabCards(filterWords(source, currentPage), favorites);
    }
  });
  document.addEventListener("input", (event) => {
    if (event.target.id === "word-search") {
      const isFavorites = currentPage === "favorites";
      const source = isFavorites ? state.savedWords : makeCatalog();
      const result = $("#vocabulary-results");
      if (result) result.innerHTML = vocabCards(filterWords(source, currentPage), isFavorites);
    }
  });
  window.addEventListener("hashchange", () => {
    const next = location.hash.slice(1).split("?")[0];
    if (pages.has(next) && next !== currentPage) {
      currentPage = next;
      activeLessonDay = null;
      render();
    }
  });

  currentPage = pages.has(location.hash.slice(1).split("?")[0]) ? location.hash.slice(1).split("?")[0] : "home";
  if (currentPage === "lessons" && state.currentLessonDay && !state.completedLessons.includes(state.currentLessonDay)) {
    activeLessonDay = Number(state.currentLessonDay);
  }
  render();
  startStudyTimer();
})();
