(() => {
  "use strict";

  const DATA_URL = "data.json";
  const STORAGE_KEYS = {
    settings: "daleel_tmdb_settings_v1",
    cache: "daleel_tmdb_cache_v1",
    discoverCache: "daleel_tmdb_discover_v2",
    hidden: "daleel_hidden_items_v1",
    favorites: "daleel_favorites_v1",
    watched: "daleel_watched_v1",
    notes: "daleel_user_notes_v1",
    recent: "daleel_recent_v1",
  };
  const LONG_PRESS_MS = 520;
  const MOVE_CANCEL_PX = 10;
  const YOUTUBE_ID_RE = /^[A-Za-z0-9_-]{11}$/;
  const MAX_RECENT_ITEMS = 8;
  const TMDB_API_BASE = "https://api.themoviedb.org/3";
  const TMDB_IMG_BASE = "https://image.tmdb.org/t/p/w500";
  const CACHE_TTL_MS = 1000 * 60 * 60 * 24 * 7; // 7 أيام
  const DISCOVER_TTL_MS = 1000 * 60 * 60 * 24; // 24 ساعة
  const AUTO_LOAD_PAGES = 20; // جلب حتى 20 صفحة (~400 مسلسل) تلقائياً
  const MANUAL_BATCH_PAGES = 5; // عند الضغط لاحقاً يجلب 5 صفحات دفعة واحدة
  const DISCOVER_CONCURRENCY = 4; // عدد الصفحات المتوازية في كل دفعة
  const DISPLAY_BATCH_SIZE = 48; // عدد البطاقات المعروضة في كل دفعة لسرعة التصفح

  // ألوان سينمائية متناسقة للخلفيات البديلة عندما لا يتوفر بوستر
  const POSTER_PALETTES = [
    ["#2c3e50", "#11161f"],
    ["#3b2a26", "#141010"],
    ["#1f3a3d", "#0e1518"],
    ["#3a3220", "#14120e"],
    ["#2c3340", "#101319"],
    ["#40292c", "#150e10"],
    ["#243647", "#0e141c"],
    ["#2f3a2e", "#101610"],
  ];

  const TMDB_GENRE_MAP = {
    18: "دراما",
    35: "كوميدي",
    10759: "أكشن",
    9648: "تشويق",
    80: "جريمة",
    10751: "عائلي",
    10765: "خيال علمي",
    10749: "رومانسي",
    10768: "سياسي",
    99: "وثائقي",
  };

  const COUNTRY_MAP = {
    EG: "مصر",
    SY: "سوريا",
    LB: "لبنان",
    SA: "السعودية",
    KW: "الكويت",
    AE: "الإمارات",
    JO: "الأردن",
    MA: "المغرب",
    TN: "تونس",
    IQ: "العراق",
  };

  const state = {
    rawSeries: [],
    discoveredSeries: [],
    series: [],
    lastUpdated: "",
    activeOrigin: "eg",
    activeType: "all",
    activeGenre: "الكل",
    activeYear: "all",
    minRating: 0,
    hideWatched: false,
    sortBy: "rating-desc",
    searchQuery: "",
    visibleCount: DISPLAY_BATCH_SIZE,
    selectedId: null,
    selectedTrailerKey: null,
    trailerCache: {},
    actionTargetId: null,
    lastHiddenItem: null,
    toastTimer: null,
    lastFocusedEl: null,
    serverTmdbConfigured: false,
    tmdb: loadTmdbSettings(),
    tmdbCache: loadTmdbCache(),
    hiddenItems: loadHiddenItems(),
    favorites: loadJsonObject(STORAGE_KEYS.favorites),
    watched: loadJsonObject(STORAGE_KEYS.watched),
    notes: loadJsonObject(STORAGE_KEYS.notes),
    recent: loadRecentItems(),
    enrichmentRunId: 0,
    tmdbDiscover: {
      page: 0,
      totalPages: 1,
      loading: false,
      failed: false,
    },
  };

  const els = {
    statTotal: document.getElementById("statTotal"),
    statAvg: document.getElementById("statAvg"),
    openTmdbBtn: document.getElementById("openTmdbBtn"),
    tmdbBtnLabel: document.getElementById("tmdbBtnLabel"),

    searchInput: document.getElementById("searchInput"),
    clearSearchBtn: document.getElementById("clearSearchBtn"),
    originFilter: document.getElementById("originFilter"),
    typeButtons: Array.from(document.querySelectorAll(".type-btn[data-type]")),
    favTabLabel: document.getElementById("favTabLabel"),
    originButtons: Array.from(document.querySelectorAll(".segment-btn[data-origin]")),
    yearFilter: document.getElementById("yearFilter"),
    ratingFilter: document.getElementById("ratingFilter"),
    sortSelect: document.getElementById("sortSelect"),
    genreChips: document.getElementById("genreChips"),
    surpriseBtn: document.getElementById("surpriseBtn"),
    hideWatchedBtn: document.getElementById("hideWatchedBtn"),
    hideWatchedLabel: document.getElementById("hideWatchedLabel"),
    recentSection: document.getElementById("recentSection"),
    recentStrip: document.getElementById("recentStrip"),
    clearRecentBtn: document.getElementById("clearRecentBtn"),
    scrollTopBtn: document.getElementById("scrollTopBtn"),

    resultsCount: document.getElementById("resultsCount"),
    lastUpdated: document.getElementById("lastUpdated"),
    tmdbBanner: document.getElementById("tmdbBanner"),
    tmdbBannerText: document.getElementById("tmdbBannerText"),
    dismissBannerBtn: document.getElementById("dismissBannerBtn"),

    seriesGrid: document.getElementById("seriesGrid"),
    loadMoreWrap: document.getElementById("loadMoreWrap"),
    loadMoreBtn: document.getElementById("loadMoreBtn"),
    loadMoreHint: document.getElementById("loadMoreHint"),
    emptyState: document.getElementById("emptyState"),
    resetFiltersBtn: document.getElementById("resetFiltersBtn"),
    errorState: document.getElementById("errorState"),
    errorMessage: document.getElementById("errorMessage"),
    retryBtn: document.getElementById("retryBtn"),

    detailModal: document.getElementById("detailModal"),
    modalPoster: document.getElementById("modalPoster"),
    modalTitle: document.getElementById("modalTitle"),
    modalOriginalTitle: document.getElementById("modalOriginalTitle"),
    modalMetaRow: document.getElementById("modalMetaRow"),
    modalRatingsBox: document.getElementById("modalRatingsBox"),
    modalGenres: document.getElementById("modalGenres"),
    modalSynopsis: document.getElementById("modalSynopsis"),
    modalCast: document.getElementById("modalCast"),
    modalTrailerBox: document.getElementById("modalTrailerBox"),
    modalTrailerChips: document.getElementById("modalTrailerChips"),
    modalTrailerExtLink: document.getElementById("modalTrailerExtLink"),
    btnFavFromModal: document.getElementById("btnFavFromModal"),
    btnFavLabel: document.getElementById("btnFavLabel"),
    btnWatchedFromModal: document.getElementById("btnWatchedFromModal"),
    btnWatchedLabel: document.getElementById("btnWatchedLabel"),
    btnShareFromModal: document.getElementById("btnShareFromModal"),
    modalUserStars: document.getElementById("modalUserStars"),
    modalUserNote: document.getElementById("modalUserNote"),
    btnElcinema: document.getElementById("btnElcinema"),
    btnYoutube: document.getElementById("btnYoutube"),
    btnGoogle: document.getElementById("btnGoogle"),
    btnHideFromModal: document.getElementById("btnHideFromModal"),

    openHiddenBtn: document.getElementById("openHiddenBtn"),
    hiddenCountLabel: document.getElementById("hiddenCountLabel"),
    holdHint: document.getElementById("holdHint"),
    posterActionModal: document.getElementById("posterActionModal"),
    posterActionThumb: document.getElementById("posterActionThumb"),
    posterActionTitle: document.getElementById("posterActionTitle"),
    posterActionMeta: document.getElementById("posterActionMeta"),
    posterActionFavBtn: document.getElementById("posterActionFavBtn"),
    posterActionFavLabel: document.getElementById("posterActionFavLabel"),
    posterActionWatchedBtn: document.getElementById("posterActionWatchedBtn"),
    posterActionWatchedLabel: document.getElementById("posterActionWatchedLabel"),
    posterActionHideBtn: document.getElementById("posterActionHideBtn"),
    posterActionDetailsBtn: document.getElementById("posterActionDetailsBtn"),
    hiddenItemsModal: document.getElementById("hiddenItemsModal"),
    hiddenItemsList: document.getElementById("hiddenItemsList"),
    restoreAllHiddenBtn: document.getElementById("restoreAllHiddenBtn"),
    toastBanner: document.getElementById("toastBanner"),
    toastMessage: document.getElementById("toastMessage"),
    toastUndoBtn: document.getElementById("toastUndoBtn"),

    tmdbModal: document.getElementById("tmdbModal"),
    tmdbForm: document.getElementById("tmdbForm"),
    tmdbEnabled: document.getElementById("tmdbEnabled"),
    tmdbApiKey: document.getElementById("tmdbApiKey"),
    tmdbLanguage: document.getElementById("tmdbLanguage"),
    toggleKeyVisibility: document.getElementById("toggleKeyVisibility"),
    testTmdbBtn: document.getElementById("testTmdbBtn"),
    clearTmdbCacheBtn: document.getElementById("clearTmdbCacheBtn"),
    tmdbFeedback: document.getElementById("tmdbFeedback"),
    installAppBtn: document.getElementById("installAppBtn"),
    offlineBanner: document.getElementById("offlineBanner"),
    iosInstallModal: document.getElementById("iosInstallModal"),
  };

  /* -------------------- أدوات مساعدة -------------------- */

  function normalizeArabic(value) {
    return String(value || "")
      .toLowerCase()
      .replace(/[\u064B-\u065F\u0670]/g, "") // إزالة التشكيل
      .replace(/[أإآٱ]/g, "ا")
      .replace(/ة/g, "ه")
      .replace(/ى/g, "ي")
      .replace(/\s+/g, " ")
      .trim();
  }

  function hashString(str) {
    let hash = 0;
    const s = String(str || "");
    for (let i = 0; i < s.length; i += 1) {
      hash = (hash << 5) - hash + s.charCodeAt(i);
      hash |= 0;
    }
    return Math.abs(hash);
  }

  function getPalette(seed) {
    return POSTER_PALETTES[hashString(seed) % POSTER_PALETTES.length];
  }

  function formatRating(num) {
    const val = Number(num);
    if (!Number.isFinite(val) || val <= 0) return "—";
    return val.toFixed(1);
  }

  function formatDateArabic(isoString) {
    if (!isoString) return "";
    const date = new Date(isoString);
    if (Number.isNaN(date.getTime())) return "";
    try {
      return new Intl.DateTimeFormat("ar-EG", {
        year: "numeric",
        month: "short",
        day: "numeric",
      }).format(date);
    } catch {
      return date.toISOString().slice(0, 10);
    }
  }

  function createEl(tag, className, text) {
    const el = document.createElement(tag);
    if (className) el.className = className;
    if (text !== undefined && text !== null) el.textContent = String(text);
    return el;
  }

  function createStarIcon(size = 13) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M12 2l2.9 6.26L22 9.27l-5 4.87 1.18 6.88L12 17.77l-6.18 3.25L7 14.14 2 9.27l7.1-1.01L12 2z"
    );
    svg.appendChild(path);
    return svg;
  }

  function buildPosterFallback(item) {
    const [colorA, colorB] = getPalette(item.id || item.title);
    const wrap = createEl("div", "poster-fallback");
    wrap.style.setProperty("--pf-a", colorA);
    wrap.style.setProperty("--pf-b", colorB);

    const top = createEl("div", "pf-top");
    top.appendChild(createEl("span", "pf-year", item.year || ""));

    const bottom = createEl("div", "pf-bottom");
    bottom.appendChild(createEl("div", "pf-rule"));
    bottom.appendChild(createEl("div", "pf-title", item.title));
    const metaParts = [item.country, item.genres?.[0]].filter(Boolean);
    if (metaParts.length) {
      bottom.appendChild(createEl("div", "pf-meta", metaParts.join(" · ")));
    }

    wrap.append(top, bottom);
    return wrap;
  }

  function buildPosterMedia(item) {
    const url = item.displayPoster || item.poster;
    if (url) {
      const img = document.createElement("img");
      img.className = "poster-img";
      img.src = url;
      img.alt = `بوستر مسلسل ${item.title}`;
      img.loading = "lazy";
      img.decoding = "async";
      img.referrerPolicy = "no-referrer";
      img.addEventListener("error", () => {
        img.replaceWith(buildPosterFallback(item));
      });
      return img;
    }
    return buildPosterFallback(item);
  }

  function showBanner(message, isError = false) {
    els.tmdbBannerText.textContent = message;
    els.tmdbBanner.classList.toggle("is-error", isError);
    els.tmdbBanner.hidden = false;
  }

  function hideBanner() {
    els.tmdbBanner.hidden = true;
  }

  function setSettingsFeedback(message, type = "info") {
    if (!message) {
      els.tmdbFeedback.hidden = true;
      return;
    }
    els.tmdbFeedback.textContent = message;
    els.tmdbFeedback.className = "settings-feedback";
    if (type === "success") els.tmdbFeedback.classList.add("success");
    if (type === "error") els.tmdbFeedback.classList.add("error");
    els.tmdbFeedback.hidden = false;
  }

  /* -------------------- التخزين المحلي (TMDB) -------------------- */

  function loadTmdbSettings() {
    const defaults = { enabled: false, apiKey: "", language: "ar-EG" };
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.settings);
      if (!raw) return defaults;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) return defaults;
      return {
        enabled: Boolean(parsed.enabled),
        apiKey: typeof parsed.apiKey === "string" ? parsed.apiKey.trim() : "",
        language: parsed.language || "ar-EG",
      };
    } catch {
      return defaults;
    }
  }

  function saveTmdbSettings(settings) {
    state.tmdb = {
      enabled: Boolean(settings.enabled),
      apiKey: String(settings.apiKey || "").trim(),
      language: settings.language || "ar-EG",
    };
    try {
      localStorage.setItem(STORAGE_KEYS.settings, JSON.stringify(state.tmdb));
    } catch {
      // تجاهل أخطاء التخزين في الوضع الخاص
    }
    updateTmdbStatusUI();
  }

  function loadTmdbCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.cache);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveTmdbCache() {
    try {
      localStorage.setItem(STORAGE_KEYS.cache, JSON.stringify(state.tmdbCache));
    } catch {
      // تجاهل امتلاء الكاش
    }
  }

  function clearTmdbCache() {
    state.tmdbCache = {};
    try {
      localStorage.removeItem(STORAGE_KEYS.cache);
    } catch {
      // تجاهل
    }
  }

  /* -------------------- إخفاء الأعمال وحفظها محلياً -------------------- */

  function loadHiddenItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.hidden);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveHiddenItems() {
    try {
      localStorage.setItem(STORAGE_KEYS.hidden, JSON.stringify(state.hiddenItems));
    } catch {
      // تجاهل أخطاء التخزين
    }
  }

  function getHiddenCount() {
    return Object.keys(state.hiddenItems).length;
  }

  function updateHiddenUI() {
    const count = getHiddenCount();
    if (els.openHiddenBtn) els.openHiddenBtn.hidden = count === 0;
    if (els.hiddenCountLabel) els.hiddenCountLabel.textContent = `المخفية (${count})`;
    if (els.holdHint) els.holdHint.hidden = count > 0;
  }

  function showToast(message, undoHandler = null) {
    if (!els.toastBanner || !els.toastMessage) return;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    els.toastMessage.textContent = message;
    if (els.toastUndoBtn) {
      els.toastUndoBtn.hidden = typeof undoHandler !== "function";
      els.toastUndoBtn.onclick = () => {
        if (state.toastTimer) clearTimeout(state.toastTimer);
        els.toastBanner.hidden = true;
        if (typeof undoHandler === "function") undoHandler();
      };
    }
    els.toastBanner.hidden = false;
    state.toastTimer = setTimeout(() => {
      els.toastBanner.hidden = true;
    }, 5500);
  }

  function hideItem(item) {
    if (!item || !item.id) return;
    state.hiddenItems[item.id] = {
      id: item.id,
      title: item.title,
      year: item.year || null,
      media_type: item.media_type === "movie" ? "movie" : "tv",
      poster: item.displayPoster || item.poster || "",
      hiddenAt: Date.now(),
    };
    state.lastHiddenItem = item.id;
    saveHiddenItems();
    updateHiddenUI();
    populateFilters();
    renderAll();

    showToast(`تم إخفاء «${item.title}»`, () => restoreItem(item.id));
  }

  function restoreItem(id) {
    if (!id || !state.hiddenItems[id]) return;
    const restoredTitle = state.hiddenItems[id].title;
    delete state.hiddenItems[id];
    saveHiddenItems();
    updateHiddenUI();
    populateFilters();
    renderAll();
    if (els.hiddenItemsModal && !els.hiddenItemsModal.hidden) {
      renderHiddenItemsList();
    }
    if (restoredTitle) {
      showToast(`تمت استعادة «${restoredTitle}»`);
    }
  }

  function restoreAllHiddenItems() {
    state.hiddenItems = {};
    saveHiddenItems();
    updateHiddenUI();
    populateFilters();
    renderAll();
    if (els.hiddenItemsModal && !els.hiddenItemsModal.hidden) {
      closeModal(els.hiddenItemsModal);
    }
    showToast("تمت استعادة جميع الأعمال المخفية");
  }

  function renderHiddenItemsList() {
    if (!els.hiddenItemsList) return;
    els.hiddenItemsList.innerHTML = "";
    const entries = Object.values(state.hiddenItems).sort(
      (a, b) => (Number(b.hiddenAt) || 0) - (Number(a.hiddenAt) || 0)
    );
    if (els.restoreAllHiddenBtn) {
      els.restoreAllHiddenBtn.hidden = entries.length === 0;
    }
    if (!entries.length) {
      els.hiddenItemsList.appendChild(
        createEl("p", "hidden-empty-note", "لا توجد أعمال مخفية حالياً.")
      );
      return;
    }
    entries.forEach((entry) => {
      const row = createEl("div", "hidden-item-row");
      const info = createEl("div", "hidden-item-info");

      if (entry.poster) {
        const img = document.createElement("img");
        img.className = "hidden-item-thumb";
        img.src = entry.poster;
        img.alt = "";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        info.appendChild(img);
      } else {
        info.appendChild(
          createEl("div", "hidden-item-thumb placeholder", (entry.title || "؟").slice(0, 1))
        );
      }

      const textWrap = createEl("div", "hidden-item-text");
      textWrap.appendChild(createEl("p", "hidden-item-title", entry.title || "بدون عنوان"));
      const meta = [entry.media_type === "movie" ? "فيلم" : "مسلسل", entry.year]
        .filter(Boolean)
        .join(" · ");
      textWrap.appendChild(createEl("p", "hidden-item-meta", meta));
      info.appendChild(textWrap);

      const restoreBtn = createEl("button", "btn btn-secondary", "استعادة");
      restoreBtn.type = "button";
      restoreBtn.addEventListener("click", () => restoreItem(entry.id));

      row.append(info, restoreBtn);
      els.hiddenItemsList.appendChild(row);
    });
  }

  function pickBestTrailer(videosObj) {
    const list = Array.isArray(videosObj?.results) ? videosObj.results : [];
    const candidates = list.filter(
      (v) => v && v.site === "YouTube" && YOUTUBE_ID_RE.test(String(v.key || ""))
    );
    if (!candidates.length) return null;

    const score = (v) => {
      let s = 0;
      if (v.type === "Trailer") s += 100;
      else if (v.type === "Teaser") s += 60;
      else if (v.type === "Clip" || v.type === "Featurette") s += 20;
      if (v.official) s += 30;
      if (v.iso_639_1 === "ar") s += 25;
      else if (v.iso_639_1 === "en") s += 10;
      return s;
    };

    candidates.sort((a, b) => score(b) - score(a));
    const best = candidates[0];
    return {
      key: String(best.key),
      name: String(best.name || "التريلر الرسمي").trim(),
      official: Boolean(best.official),
      language: String(best.iso_639_1 || "").trim(),
    };
  }

  /* -------------------- المفضلة، المشاهدة، الملاحظات والأخيرة -------------------- */

  function loadJsonObject(key) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return {};
      const parsed = JSON.parse(raw);
      return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }

  function saveJsonObject(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      // تجاهل أخطاء التخزين
    }
  }

  function loadRecentItems() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.recent);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed.slice(0, MAX_RECENT_ITEMS) : [];
    } catch {
      return [];
    }
  }

  function recordRecentItem(item) {
    if (!item?.id) return;
    const next = [
      {
        id: item.id,
        title: item.title,
        poster: item.displayPoster || item.poster || "",
        media_type: item.media_type === "movie" ? "movie" : "tv",
      },
      ...state.recent.filter((r) => r && r.id !== item.id),
    ].slice(0, MAX_RECENT_ITEMS);
    state.recent = next;
    saveJsonObject(STORAGE_KEYS.recent, next);
    renderRecentStrip();
  }

  function renderRecentStrip() {
    if (!els.recentSection || !els.recentStrip) return;
    const visible = state.recent.filter((r) => r && !state.hiddenItems[r.id]);
    if (!visible.length) {
      els.recentSection.hidden = true;
      els.recentStrip.innerHTML = "";
      return;
    }
    els.recentSection.hidden = false;
    els.recentStrip.innerHTML = "";
    visible.forEach((entry) => {
      const chip = createEl("button", "recent-chip");
      chip.type = "button";
      if (entry.poster) {
        const img = document.createElement("img");
        img.className = "recent-chip-thumb";
        img.src = entry.poster;
        img.alt = "";
        img.loading = "lazy";
        img.referrerPolicy = "no-referrer";
        chip.appendChild(img);
      }
      chip.appendChild(createEl("span", "recent-chip-text", entry.title || ""));
      chip.addEventListener("click", () => openDetailModal(entry.id, chip));
      els.recentStrip.appendChild(chip);
    });
  }

  function isFavorite(id) {
    return Boolean(id && state.favorites[id]);
  }

  function isWatched(id) {
    return Boolean(id && state.watched[id]);
  }

  function toggleFavorite(item) {
    if (!item?.id) return false;
    let added = false;
    if (state.favorites[item.id]) {
      delete state.favorites[item.id];
      showToast(`تمت إزالة «${item.title}» من المفضلة`);
    } else {
      state.favorites[item.id] = {
        id: item.id,
        title: item.title,
        year: item.year || null,
        media_type: item.media_type === "movie" ? "movie" : "tv",
        addedAt: Date.now(),
      };
      added = true;
      showToast(`تمت إضافة «${item.title}» للمفضلة`);
    }
    saveJsonObject(STORAGE_KEYS.favorites, state.favorites);
    updatePersonalUI();
    renderAll();
    if (state.selectedId === item.id && !els.detailModal.hidden) {
      updateModalPersonalButtons(item);
    }
    return added;
  }

  function toggleWatched(item) {
    if (!item?.id) return false;
    let marked = false;
    if (state.watched[item.id]) {
      delete state.watched[item.id];
      showToast(`تمت إزالة علامة المشاهدة عن «${item.title}»`);
    } else {
      state.watched[item.id] = { watchedAt: Date.now() };
      marked = true;
      showToast(`تم تحديد «${item.title}» كـ «تمت المشاهدة»`);
    }
    saveJsonObject(STORAGE_KEYS.watched, state.watched);
    updatePersonalUI();
    renderAll();
    if (state.selectedId === item.id && !els.detailModal.hidden) {
      updateModalPersonalButtons(item);
    }
    return marked;
  }

  function updatePersonalUI() {
    const favCount = Object.keys(state.favorites).length;
    if (els.favTabLabel) {
      els.favTabLabel.textContent = favCount > 0 ? `المفضلة (${favCount})` : "المفضلة";
    }
    const watchedCount = Object.keys(state.watched).length;
    if (els.hideWatchedBtn) {
      els.hideWatchedBtn.hidden = watchedCount === 0;
      els.hideWatchedBtn.classList.toggle("is-active", state.hideWatched);
      els.hideWatchedBtn.setAttribute("aria-pressed", String(state.hideWatched));
    }
    if (els.hideWatchedLabel) {
      els.hideWatchedLabel.textContent = state.hideWatched
        ? `عرض المشاهَد (${watchedCount})`
        : "إخفاء المشاهَد";
    }
  }

  function createHeartSvg(size = 15, filled = false) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", filled ? "currentColor" : "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "2.1");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute(
      "d",
      "M20.84 4.61a5.5 5.5 0 0 0-7.78 0L12 5.67l-1.06-1.06a5.5 5.5 0 0 0-7.78 7.78l1.06 1.06L12 21.23l7.78-7.78 1.06-1.06a5.5 5.5 0 0 0 0-7.78z"
    );
    svg.appendChild(path);
    return svg;
  }

  function createCheckSvg(size = 11) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "none");
    svg.setAttribute("stroke", "currentColor");
    svg.setAttribute("stroke-width", "3");
    svg.setAttribute("stroke-linecap", "round");
    svg.setAttribute("stroke-linejoin", "round");
    svg.setAttribute("aria-hidden", "true");
    const poly = document.createElementNS("http://www.w3.org/2000/svg", "polyline");
    poly.setAttribute("points", "20 6 9 17 4 12");
    svg.appendChild(poly);
    return svg;
  }

  function getItemUserMeta(id) {
    const existing = state.notes[id];
    return existing && typeof existing === "object" ? existing : { rating: 0, note: "" };
  }

  function saveItemUserMeta(id, patch) {
    if (!id) return;
    const prev = getItemUserMeta(id);
    const next = {
      rating: patch.rating !== undefined ? Number(patch.rating) || 0 : prev.rating || 0,
      note: patch.note !== undefined ? String(patch.note).slice(0, 400) : prev.note || "",
    };
    if (!next.rating && !next.note.trim()) {
      delete state.notes[id];
    } else {
      state.notes[id] = next;
    }
    saveJsonObject(STORAGE_KEYS.notes, state.notes);
  }

  async function fetchYouTubeTrailersForItem(item) {
    if (!item || !item.id) return;
    const cacheEntry = state.trailerCache[item.id];
    if (cacheEntry && cacheEntry.loaded) return;

    const isMovie = item.media_type === "movie";
    const kindWord = isMovie ? "فيلم" : "مسلسل";
    const query = `تريلر ${kindWord} ${item.title}${item.year ? ` ${item.year}` : ""}`;
    state.trailerCache[item.id] = { loaded: false, loading: true, results: [] };
    if (state.selectedId === item.id && !els.detailModal.hidden) {
      renderTrailerSection(item);
    }

    try {
      const url = new URL("/api/youtube/trailer", window.location.origin);
      url.searchParams.set("q", query);
      url.searchParams.set("title", item.title);
      const res = await fetch(url.toString());
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = await res.json();
      const results = Array.isArray(data?.results)
        ? data.results.filter((v) => v && YOUTUBE_ID_RE.test(String(v.key || "")))
        : [];
      state.trailerCache[item.id] = { loaded: true, loading: false, results };
    } catch {
      state.trailerCache[item.id] = { loaded: true, loading: false, results: [] };
    }

    if (state.selectedId === item.id && !els.detailModal.hidden) {
      renderTrailerSection(item);
    }
  }

  function hasActiveTmdb() {
    return state.serverTmdbConfigured || (state.tmdb.enabled && Boolean(state.tmdb.apiKey));
  }

  function updateTmdbStatusUI() {
    const active = hasActiveTmdb();
    els.openTmdbBtn.classList.toggle("is-active", active);
    if (els.tmdbBtnLabel) {
      els.tmdbBtnLabel.textContent = active ? "TMDB مفعّل" : "إعدادات TMDB";
    }
    els.openTmdbBtn.title = state.serverTmdbConfigured
      ? "مفتاح TMDB مفعّل تلقائياً على الخادم"
      : active
        ? "الربط مع TMDB مفعّل"
        : "انقر لضبط أو تفعيل الربط مع TMDB API";
  }

  /* -------------------- تحميل ودمج البيانات -------------------- */

  function normalizeSeriesList(payload) {
    const rawItems = Array.isArray(payload)
      ? payload
      : [
          ...(Array.isArray(payload?.series) ? payload.series.map((s) => ({ ...s, media_type: s.media_type || "tv" })) : []),
          ...(Array.isArray(payload?.movies) ? payload.movies.map((m) => ({ ...m, media_type: m.media_type || "movie" })) : []),
        ];
    if (!rawItems.length) return [];

    return rawItems.map((item, idx) => {
      const mediaType = item.media_type === "movie" ? "movie" : "tv";
      const tmdbId = Number(item.tmdb_id || item.tmdb?.tmdbId) || null;
      return {
        id: item.id || `${mediaType}-${idx + 1}`,
        media_type: mediaType,
        title: String(item.title || "بدون عنوان").trim(),
        original_title: item.original_title ? String(item.original_title).trim() : "",
        year: Number(item.year) || null,
        country: item.country ? String(item.country).trim() : "",
        rating: Number.isFinite(Number(item.rating)) ? Number(item.rating) : 0,
        rating_source: item.rating_source || (mediaType === "movie" ? "TMDB" : "ElCinema"),
        votes: Number(item.votes) || 0,
        genres: Array.isArray(item.genres) ? item.genres.filter(Boolean) : [],
        episodes: Number(item.episodes) || null,
        runtime: Number(item.runtime) || null,
        synopsis: item.synopsis ? String(item.synopsis).trim() : "",
        cast: Array.isArray(item.cast) ? item.cast.filter(Boolean) : [],
        poster: item.poster ? String(item.poster).trim() : "",
        elcinema_url: item.elcinema_url ? String(item.elcinema_url).trim() : "",
        tmdb: tmdbId
          ? {
              tmdbId,
              posterUrl: item.poster ? String(item.poster).trim() : "",
              overview: item.synopsis ? String(item.synopsis).trim() : "",
              rating: Number.isFinite(Number(item.rating)) ? Number(item.rating) : 0,
              voteCount: Number(item.votes) || 0,
              episodes: Number(item.episodes) || null,
              runtime: Number(item.runtime) || null,
              cast: Array.isArray(item.cast) ? item.cast.filter(Boolean) : [],
              trailer: null,
              detailsLoaded: Array.isArray(item.cast) && item.cast.length > 0,
              videosLoaded: false,
            }
          : null,
        displayPoster: item.poster ? String(item.poster).trim() : "",
        displaySynopsis: item.synopsis ? String(item.synopsis).trim() : "",
        displayCast: Array.isArray(item.cast) ? item.cast.filter(Boolean) : [],
        displayEpisodes: Number(item.episodes) || null,
        displayRuntime: Number(item.runtime) || null,
      };
    });
  }

  function applyCachedTmdbToSeries() {
    const baseMerged = state.rawSeries.map((base) => {
      const clone = { ...base };
      if (!hasActiveTmdb()) {
        return clone;
      }

      const cacheKey = getCacheKey(base);
      const cached = state.tmdbCache[cacheKey];
      if (cached && Date.now() - cached.savedAt < CACHE_TTL_MS && cached.data) {
        return mergeTmdbData(clone, cached.data);
      }
      return clone;
    });

    if (!hasActiveTmdb() || !state.discoveredSeries.length) {
      state.series = baseMerged;
      return;
    }

    const seenTitles = new Set(baseMerged.map((item) => normalizeArabic(item.title)));
    const seenTmdbIds = new Set(
      baseMerged.map((item) => item.tmdb?.tmdbId).filter(Boolean)
    );

    const extras = state.discoveredSeries.filter((item) => {
      if (item.tmdb?.tmdbId && seenTmdbIds.has(item.tmdb.tmdbId)) return false;
      const normTitle = normalizeArabic(item.title);
      if (normTitle && seenTitles.has(normTitle)) return false;
      seenTitles.add(normTitle);
      if (item.tmdb?.tmdbId) seenTmdbIds.add(item.tmdb.tmdbId);
      return true;
    });

    state.series = [...baseMerged, ...extras];
  }

  function getCacheKey(item) {
    return `${state.tmdb.language}::${item.id}::${item.year || ""}`;
  }

  function mergeTmdbData(item, tmdbData) {
    const merged = { ...item, tmdb: tmdbData };
    if (tmdbData.posterUrl) merged.displayPoster = tmdbData.posterUrl;
    if (!merged.displaySynopsis && tmdbData.overview) {
      merged.displaySynopsis = tmdbData.overview;
    }
    if ((!merged.displayCast || merged.displayCast.length === 0) && tmdbData.cast?.length) {
      merged.displayCast = tmdbData.cast;
    }
    if (!merged.displayEpisodes && tmdbData.episodes) {
      merged.displayEpisodes = tmdbData.episodes;
    }
    if ((!merged.rating || merged.rating <= 0) && tmdbData.rating > 0) {
      merged.rating = tmdbData.rating;
      merged.rating_source = "TMDB";
    }
    return merged;
  }

  async function probeServerTmdb() {
    try {
      const res = await fetch("/api/tmdb/status", { cache: "no-store" });
      if (!res.ok) return false;
      const data = await res.json();
      state.serverTmdbConfigured = Boolean(data?.configured);
      updateTmdbStatusUI();
      return state.serverTmdbConfigured;
    } catch {
      return false;
    }
  }

  async function loadData() {
    els.errorState.hidden = true;
    els.resultsCount.textContent = "جارٍ تحميل المسلسلات...";
    const controller = typeof AbortController === "function" ? new AbortController() : null;
    const timeoutId = controller ? setTimeout(() => controller.abort(), 10000) : null;
    try {
      const [response] = await Promise.all([
        fetch(`${DATA_URL}?t=${Date.now()}`, {
          cache: "no-store",
          signal: controller ? controller.signal : undefined,
        }),
        probeServerTmdb(),
      ]);
      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }
      const payload = await response.json();
      state.lastUpdated = payload?.last_updated || "";
      state.rawSeries = normalizeSeriesList(payload);
      applyCachedTmdbToSeries();

      populateFilters();
      updateHeaderStats();
      renderAll();

      if (hasActiveTmdb()) {
        // فقط المسلسلات التي لا تحتوي بوستر بعد تُجلب فوراً عند التحميل
        if (state.rawSeries.some((s) => !s.displayPoster)) {
          enrichWithTmdb();
        }
      }
    } catch (err) {
      console.error("Failed to load data.json:", err);
      els.seriesGrid.innerHTML = "";
      els.emptyState.hidden = true;
      els.errorState.hidden = false;
      els.resultsCount.textContent = "";
      els.errorMessage.textContent =
        "تأكد من وجود ملف data.json بجانب index.html، وأن الموقع يعمل عبر خادم محلي أو GitHub Pages.";
    } finally {
      if (timeoutId) clearTimeout(timeoutId);
    }
  }

  /* -------------------- TMDB API -------------------- */

  async function tmdbFetch(path, params = {}, apiKeyOverride = null) {
    const key = apiKeyOverride ?? state.tmdb.apiKey;

    // استخدام بروكسي الخادم عندما يكون TMDB_API_KEY مضبوطاً على السيرفر
    if (!apiKeyOverride && state.serverTmdbConfigured) {
      let proxyPath = null;
      if (path === "/configuration") proxyPath = "/api/tmdb/configuration";
      else if (path === "/discover/tv") proxyPath = "/api/tmdb/discover";
      else if (path === "/discover/movie") proxyPath = "/api/tmdb/discover/movie";
      else if (path === "/search/tv") proxyPath = "/api/tmdb/search";
      else if (/^\/(tv|movie)\/\d+$/.test(path)) proxyPath = `/api/tmdb${path}`;

      if (proxyPath) {
        const proxyUrl = new URL(proxyPath, window.location.origin);
        Object.entries(params).forEach(([k, v]) => {
          if (k === "append_to_response" || k === "include_video_language") return;
          if (v !== undefined && v !== null && v !== "") {
            proxyUrl.searchParams.set(k, String(v));
          }
        });
        const res = await fetch(proxyUrl.toString());
        if (!res.ok) {
          const err = new Error(`TMDB HTTP ${res.status}`);
          err.status = res.status;
          throw err;
        }
        return res.json();
      }
    }

    const url = new URL(`${TMDB_API_BASE}${path}`);
    url.searchParams.set("api_key", key);
    Object.entries(params).forEach(([k, v]) => {
      if (v !== undefined && v !== null && v !== "") {
        url.searchParams.set(k, String(v));
      }
    });
    const res = await fetch(url.toString());
    if (!res.ok) {
      const err = new Error(`TMDB HTTP ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return res.json();
  }

  async function fetchSeriesFromTmdb(item) {
    const queries = [item.title, item.original_title].filter(Boolean);
    let bestMatch = null;

    for (const q of queries) {
      const searchRes = await tmdbFetch("/search/tv", {
        query: q,
        language: state.tmdb.language,
        first_air_date_year: item.year || undefined,
      });
      if (searchRes?.results?.length) {
        bestMatch = searchRes.results[0];
        break;
      }

      // محاولة ثانية بدون تقييد السنة في حال اختلاف سنة العرض
      const fallbackRes = await tmdbFetch("/search/tv", {
        query: q,
        language: state.tmdb.language,
      });
      if (fallbackRes?.results?.length) {
        bestMatch = fallbackRes.results[0];
        break;
      }
    }

    if (!bestMatch) return null;

    const details = await tmdbFetch(`/tv/${bestMatch.id}`, {
      language: state.tmdb.language,
      append_to_response: "credits,videos",
      include_video_language: "ar,en,null",
    });

    const castNames = Array.isArray(details?.credits?.cast)
      ? details.credits.cast.slice(0, 8).map((c) => c.name).filter(Boolean)
      : [];
    const trailer = pickBestTrailer(details?.videos);

    return {
      tmdbId: bestMatch.id,
      posterUrl: details?.poster_path
        ? `${TMDB_IMG_BASE}${details.poster_path}`
        : bestMatch.poster_path
          ? `${TMDB_IMG_BASE}${bestMatch.poster_path}`
          : "",
      overview: (details?.overview || bestMatch.overview || "").trim(),
      rating: Number(details?.vote_average || bestMatch.vote_average || 0),
      voteCount: Number(details?.vote_count || bestMatch.vote_count || 0),
      episodes: Number(details?.number_of_episodes) || null,
      cast: castNames,
      trailer,
      videosLoaded: true,
    };
  }

  async function enrichWithTmdb() {
    if (!state.tmdb.enabled || !state.tmdb.apiKey) return;
    const runId = ++state.enrichmentRunId;

    const missing = state.rawSeries.filter((item) => {
      const cached = state.tmdbCache[getCacheKey(item)];
      return !cached || Date.now() - cached.savedAt >= CACHE_TTL_MS;
    });

    if (missing.length === 0) {
      applyCachedTmdbToSeries();
      renderAll();
      return;
    }

    showBanner(`جارٍ تحديث البوسترات والتفاصيل من TMDB (${missing.length} مسلسل)...`);
    let authFailed = false;
    let updatedCount = 0;

    // تنفيذ الطلبات على دفعات صغيرة (3 بالتوازي) لتفادي الضغط على الـ API
    const batchSize = 3;
    for (let i = 0; i < missing.length; i += batchSize) {
      if (runId !== state.enrichmentRunId) return;
      const batch = missing.slice(i, i + batchSize);

      await Promise.all(
        batch.map(async (item) => {
          try {
            const data = await fetchSeriesFromTmdb(item);
            if (runId !== state.enrichmentRunId) return;
            state.tmdbCache[getCacheKey(item)] = { savedAt: Date.now(), data };
            if (data) updatedCount += 1;
          } catch (err) {
            if (err?.status === 401) {
              authFailed = true;
            } else {
              console.warn(`TMDB lookup failed for "${item.title}":`, err);
            }
          }
        })
      );

      if (authFailed) break;
      saveTmdbCache();
      applyCachedTmdbToSeries();
      renderAll();
      if (state.selectedId) {
        const openItem = state.series.find((s) => s.id === state.selectedId);
        if (openItem && !els.detailModal.hidden) renderModalContent(openItem);
      }
    }

    if (runId !== state.enrichmentRunId) return;
    if (authFailed) {
      showBanner("مفتاح TMDB API غير صالح (401). تحقق من المفتاح في إعدادات TMDB.", true);
    } else if (updatedCount > 0) {
      showBanner(`تم تحديث بيانات ${updatedCount} مسلسل بنجاح من TMDB.`);
      setTimeout(hideBanner, 4500);
    } else {
      hideBanner();
    }
  }

  function mapTmdbDiscoverItem(raw) {
    const firstAir = raw.first_air_date || "";
    const year = firstAir ? Number(firstAir.slice(0, 4)) || null : null;
    const countryCodes = Array.isArray(raw.origin_country) ? raw.origin_country : [];
    const country = COUNTRY_MAP[countryCodes[0]] || (countryCodes[0] || "عربي");
    const genres = (Array.isArray(raw.genre_ids) ? raw.genre_ids : [])
      .map((gid) => TMDB_GENRE_MAP[gid])
      .filter(Boolean);
    const posterUrl = raw.poster_path ? `${TMDB_IMG_BASE}${raw.poster_path}` : "";
    const rating = Number(raw.vote_average || 0);
    const overview = String(raw.overview || "").trim();

    return {
      id: `tmdb-${raw.id}`,
      title: String(raw.name || raw.original_name || "بدون عنوان").trim(),
      original_title: raw.original_name ? String(raw.original_name).trim() : "",
      year,
      country,
      rating: rating > 0 ? Math.round(rating * 10) / 10 : 0,
      rating_source: "TMDB",
      votes: Number(raw.vote_count) || 0,
      genres: genres.length ? genres.slice(0, 3) : ["دراما"],
      episodes: null,
      synopsis: overview,
      cast: [],
      poster: posterUrl,
      elcinema_url: "",
      tmdb: {
        tmdbId: raw.id,
        posterUrl,
        overview,
        rating: rating > 0 ? Math.round(rating * 10) / 10 : 0,
        voteCount: Number(raw.vote_count) || 0,
        episodes: null,
        cast: [],
        detailsLoaded: false,
      },
      displayPoster: posterUrl,
      displaySynopsis: overview,
      displayCast: [],
      displayEpisodes: null,
    };
  }

  function loadDiscoverCache() {
    try {
      const raw = localStorage.getItem(STORAGE_KEYS.discoverCache);
      if (!raw) return null;
      const parsed = JSON.parse(raw);
      if (
        !parsed ||
        parsed.language !== state.tmdb.language ||
        Date.now() - parsed.savedAt >= DISCOVER_TTL_MS ||
        !Array.isArray(parsed.items)
      ) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  function saveDiscoverCache() {
    try {
      localStorage.setItem(
        STORAGE_KEYS.discoverCache,
        JSON.stringify({
          language: state.tmdb.language,
          savedAt: Date.now(),
          page: state.tmdbDiscover.page,
          totalPages: state.tmdbDiscover.totalPages,
          items: state.discoveredSeries,
        })
      );
    } catch {
      // تجاهل امتلاء التخزين المحلي
    }
  }

  function clearDiscoverCache() {
    try {
      localStorage.removeItem(STORAGE_KEYS.discoverCache);
    } catch {
      // تجاهل
    }
  }

  async function fetchDiscoverPage(page, sortBy = "popularity.desc", extra = {}) {
    return tmdbFetch("/discover/tv", {
      language: state.tmdb.language,
      with_origin_country: "EG|SY|LB|SA|KW|AE|JO|MA|TN|IQ",
      sort_by: sortBy,
      page,
      ...extra,
    });
  }

  function appendDiscoveredResults(results) {
    const existingIds = new Set(state.discoveredSeries.map((s) => s.id));
    results.map(mapTmdbDiscoverItem).forEach((item) => {
      if (!existingIds.has(item.id)) {
        existingIds.add(item.id);
        state.discoveredSeries.push(item);
      }
    });
  }

  async function discoverMoreFromTmdb(pagesToFetch = AUTO_LOAD_PAGES, useCache = false) {
    if (!hasActiveTmdb()) return;
    if (state.tmdbDiscover.loading) return;

    // تحميل فوري من الكاش عند بدء الصفحة إذا كان متاحاً وحديثاً
    if (useCache && state.tmdbDiscover.page === 0) {
      const cached = loadDiscoverCache();
      if (cached && cached.items.length > 0) {
        state.discoveredSeries = cached.items;
        state.tmdbDiscover.page = Number(cached.page) || 1;
        state.tmdbDiscover.totalPages = Number(cached.totalPages) || state.tmdbDiscover.page;
        applyCachedTmdbToSeries();
        populateFilters();
        renderAll();
        return;
      }
    }

    if (state.tmdbDiscover.page >= state.tmdbDiscover.totalPages && state.tmdbDiscover.page > 0) {
      return;
    }

    state.tmdbDiscover.loading = true;
    state.tmdbDiscover.failed = false;
    updateLoadMoreUI();

    try {
      // عند أول تحميل نجلب أيضاً أحدث مسلسلات 2025 و2026 التي قد يكون عدد تقييماتها قليلاً
      if (state.tmdbDiscover.page === 0) {
        const todayIso = new Date().toISOString().slice(0, 10);
        const [firstData, recent1, recent2] = await Promise.all([
          fetchDiscoverPage(1),
          fetchDiscoverPage(1, "first_air_date.desc", { "first_air_date.lte": todayIso }).catch(() => null),
          fetchDiscoverPage(2, "first_air_date.desc", { "first_air_date.lte": todayIso }).catch(() => null),
        ]);
        state.tmdbDiscover.page = 1;
        state.tmdbDiscover.totalPages = Math.min(Number(firstData?.total_pages) || 1, 500);
        appendDiscoveredResults(Array.isArray(firstData?.results) ? firstData.results : []);
        if (recent1?.results) appendDiscoveredResults(recent1.results);
        if (recent2?.results) appendDiscoveredResults(recent2.results);
        applyCachedTmdbToSeries();
        populateFilters();
        renderAll();
      }

      const targetPage = Math.min(
        state.tmdbDiscover.totalPages,
        state.tmdbDiscover.page + Math.max(0, pagesToFetch - (state.tmdbDiscover.page === 1 && pagesToFetch === AUTO_LOAD_PAGES ? 1 : 0))
      );

      // جلب باقي الصفحات تلقائياً على دفعات متوازية (4 صفحات في كل دفعة)
      while (state.tmdbDiscover.page < targetPage) {
        if (!state.tmdb.enabled) break;
        const start = state.tmdbDiscover.page + 1;
        const end = Math.min(targetPage, start + DISCOVER_CONCURRENCY - 1);
        const batchPages = [];
        for (let p = start; p <= end; p += 1) batchPages.push(p);

        const responses = await Promise.all(
          batchPages.map((p) =>
            fetchDiscoverPage(p).catch((err) => {
              if (err?.status === 401) throw err;
              console.warn(`TMDB discover page ${p} failed:`, err);
              return null;
            })
          )
        );

        responses.forEach((data) => {
          if (data && Array.isArray(data.results)) {
            appendDiscoveredResults(data.results);
          }
        });
        state.tmdbDiscover.page = end;

        applyCachedTmdbToSeries();
        populateFilters();
        renderAll();
      }

      saveDiscoverCache();
    } catch (err) {
      console.warn("TMDB discover failed:", err);
      state.tmdbDiscover.failed = true;
      if (err?.status === 401) {
        showBanner("مفتاح TMDB API غير صالح (401). تحقق من المفتاح في إعدادات TMDB.", true);
      }
    } finally {
      state.tmdbDiscover.loading = false;
      updateLoadMoreUI();
    }
  }

  // جلب تفاصيل البطولة والحلقات/المدة والتريلر لأي عمل يحمل tmdbId
  async function ensureDiscoveredDetails(item) {
    if (!hasActiveTmdb()) return;
    if (!item?.tmdb?.tmdbId || (item.tmdb.detailsLoaded && item.tmdb.videosLoaded)) return;

    const isMovie = item.media_type === "movie";
    try {
      const details = await tmdbFetch(`/${isMovie ? "movie" : "tv"}/${item.tmdb.tmdbId}`, {
        language: state.tmdb.language,
        append_to_response: "credits,videos",
        include_video_language: "ar,en,null",
      });
      const castNames = Array.isArray(details?.credits?.cast)
        ? details.credits.cast.slice(0, 8).map((c) => c.name).filter(Boolean)
        : [];
      const episodes = isMovie ? null : Number(details?.number_of_episodes) || item.displayEpisodes;
      const runtime = isMovie ? Number(details?.runtime) || item.displayRuntime : null;
      const overview = (details?.overview || item.displaySynopsis || "").trim();
      const trailer = pickBestTrailer(details?.videos);

      item.tmdb.detailsLoaded = true;
      item.tmdb.videosLoaded = true;
      item.tmdb.trailer = trailer;
      if (castNames.length) item.tmdb.cast = castNames;
      if (episodes) {
        item.tmdb.episodes = episodes;
        if (!item.episodes) item.episodes = episodes;
        if (!item.displayEpisodes) item.displayEpisodes = episodes;
      }
      if (runtime) {
        item.tmdb.runtime = runtime;
        if (!item.runtime) item.runtime = runtime;
        if (!item.displayRuntime) item.displayRuntime = runtime;
      }
      if (!item.cast?.length && castNames.length) item.cast = castNames;
      if (!item.displayCast?.length && castNames.length) item.displayCast = castNames;
      if (!item.displaySynopsis && overview) {
        item.synopsis = overview;
        item.displaySynopsis = overview;
      }

      if (item.id.startsWith("tmdb-")) {
        saveDiscoverCache();
      }

      if (state.selectedId === item.id && !els.detailModal.hidden) {
        if (!item.tmdb.trailer) {
          fetchYouTubeTrailersForItem(item);
        } else {
          renderTrailerSection(item);
        }
        if (castNames.length && els.modalCast) {
          els.modalCast.textContent = item.displayCast.join(" · ");
        }
        if (overview && els.modalSynopsis) {
          els.modalSynopsis.textContent = item.displaySynopsis;
        }
      }
    } catch (err) {
      item.tmdb.videosLoaded = true;
      if (state.selectedId === item.id && !els.detailModal.hidden) {
        fetchYouTubeTrailersForItem(item);
      }
      console.warn(`Failed to fetch TMDB details for ${item.title}:`, err);
    }
  }

  function updateLoadMoreUI() {
    if (!els.loadMoreWrap) return;
    const totalFiltered = getFilteredAndSortedSeries().length;
    const hasMoreLocal = totalFiltered > state.visibleCount;
    const canDiscoverMore =
      hasActiveTmdb() &&
      (state.tmdbDiscover.page === 0 || state.tmdbDiscover.page < state.tmdbDiscover.totalPages);

    if (!hasMoreLocal && !canDiscoverMore && !state.tmdbDiscover.loading) {
      els.loadMoreWrap.hidden = true;
      return;
    }

    els.loadMoreWrap.hidden = false;
    els.loadMoreBtn.disabled = state.tmdbDiscover.loading;

    if (hasMoreLocal) {
      const remaining = totalFiltered - state.visibleCount;
      els.loadMoreBtn.textContent = `عرض المزيد من المسلسلات (${Math.min(DISPLAY_BATCH_SIZE, remaining)} من ${remaining} متبقٍ)`;
      els.loadMoreHint.textContent = `يتم عرض ${state.visibleCount} من أصل ${totalFiltered} مسلسل مطابق للبحث والفلاتر.`;
      return;
    }

    if (state.tmdbDiscover.loading) {
      els.loadMoreBtn.textContent = `جارٍ جلب المزيد من TMDB... (صفحة ${state.tmdbDiscover.page})`;
    } else {
      els.loadMoreBtn.textContent = `تحميل مسلسلات إضافية من TMDB (${MANUAL_BATCH_PAGES} صفحات)`;
    }

    if (state.tmdbDiscover.failed) {
      els.loadMoreHint.textContent = "تعذّر جلب المزيد حالياً. اضغط لإعادة المحاولة.";
    } else {
      els.loadMoreHint.textContent = `إجمالي المسلسلات في الدليل الآن: ${state.series.length} مسلسل.`;
    }
  }

  /* -------------------- الفلاتر والترتيب -------------------- */

  function populateFilters() {
    const scopedSeries = getOriginScopedSeries();

    // التصنيفات
    const genresSet = new Set();
    scopedSeries.forEach((s) => s.genres.forEach((g) => genresSet.add(g)));
    const genres = ["الكل", ...Array.from(genresSet)];
    if (!genres.includes(state.activeGenre)) {
      state.activeGenre = "الكل";
    }

    els.genreChips.innerHTML = "";
    genres.forEach((genre) => {
      const btn = createEl("button", "genre-chip", genre);
      btn.type = "button";
      btn.classList.toggle("active", genre === state.activeGenre);
      btn.setAttribute("aria-pressed", String(genre === state.activeGenre));
      btn.addEventListener("click", () => {
        state.activeGenre = genre;
        state.visibleCount = DISPLAY_BATCH_SIZE;
        updateGenreChipStates();
        renderGrid();
      });
      els.genreChips.appendChild(btn);
    });

    // السنوات
    const years = Array.from(
      new Set(scopedSeries.map((s) => s.year).filter(Boolean))
    ).sort((a, b) => b - a);

    els.yearFilter.innerHTML = "";
    const allOpt = createEl("option", "", "كل السنوات");
    allOpt.value = "all";
    els.yearFilter.appendChild(allOpt);
    years.forEach((year) => {
      const opt = createEl("option", "", String(year));
      opt.value = String(year);
      els.yearFilter.appendChild(opt);
    });
    els.yearFilter.value = years.includes(Number(state.activeYear)) ? state.activeYear : "all";
    state.activeYear = els.yearFilter.value;
    if (els.originFilter) els.originFilter.value = state.activeOrigin;
    updateOriginButtonStates();
    updateTypeButtonStates();
  }

  function updateOriginButtonStates() {
    els.originButtons.forEach((btn) => {
      const isActive = btn.getAttribute("data-origin") === state.activeOrigin;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  function updateTypeButtonStates() {
    els.typeButtons.forEach((btn) => {
      const isActive = btn.getAttribute("data-type") === state.activeType;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  function isEgyptianSeries(item) {
    const country = normalizeArabic(item.country);
    return country === "مصر" || country.includes("مصر");
  }

  function getOriginScopedSeries() {
    let list = state.series.filter((item) => !state.hiddenItems[item.id]);
    if (state.activeType === "favorites") {
      return list.filter((item) => isFavorite(item.id));
    }
    if (state.activeType === "tv" || state.activeType === "movie") {
      list = list.filter((item) => item.media_type === state.activeType);
    }
    if (state.activeOrigin === "eg") {
      return list.filter(isEgyptianSeries);
    }
    if (state.activeOrigin === "arab") {
      return list.filter((item) => !isEgyptianSeries(item));
    }
    return list;
  }

  function updateGenreChipStates() {
    els.genreChips.querySelectorAll(".genre-chip").forEach((chip) => {
      const isActive = chip.textContent === state.activeGenre;
      chip.classList.toggle("active", isActive);
      chip.setAttribute("aria-pressed", String(isActive));
    });
  }

  function getFilteredAndSortedSeries() {
    const query = normalizeArabic(state.searchQuery);
    const scoped = getOriginScopedSeries();

    const filtered = scoped.filter((item) => {
      if (state.hideWatched && isWatched(item.id)) {
        return false;
      }
      if (state.minRating > 0 && (Number(item.rating) || 0) < state.minRating) {
        return false;
      }
      if (state.activeGenre !== "الكل" && !item.genres.includes(state.activeGenre)) {
        return false;
      }
      if (state.activeYear !== "all" && String(item.year) !== state.activeYear) {
        return false;
      }
      if (!query) return true;

      const haystack = normalizeArabic(
        [
          item.title,
          item.original_title,
          item.year,
          item.country,
          ...(item.displayCast || []),
          ...item.genres,
        ].join(" ")
      );
      return haystack.includes(query);
    });

    return filtered.sort((a, b) => {
      switch (state.sortBy) {
        case "rating-asc":
          return (a.rating || 0) - (b.rating || 0);
        case "year-desc":
          return (b.year || 0) - (a.year || 0) || (b.rating || 0) - (a.rating || 0);
        case "year-asc":
          return (a.year || 0) - (b.year || 0) || (b.rating || 0) - (a.rating || 0);
        case "rating-desc":
        default:
          return (b.rating || 0) - (a.rating || 0) || (b.year || 0) - (a.year || 0);
      }
    });
  }

  /* -------------------- العرض -------------------- */

  function updateHeaderStats() {
    const scoped = getOriginScopedSeries();
    els.statTotal.textContent = String(scoped.length);
    const rated = scoped.filter((s) => s.rating > 0);
    if (rated.length) {
      const avg = rated.reduce((sum, s) => sum + s.rating, 0) / rated.length;
      els.statAvg.textContent = avg.toFixed(1);
    } else {
      els.statAvg.textContent = "—";
    }

    const formatted = formatDateArabic(state.lastUpdated);
    els.lastUpdated.textContent = formatted ? `محدّث ${formatted}` : "بيانات محلية";
  }

  function renderAll() {
    updateHeaderStats();
    renderGrid();
    updateLoadMoreUI();
  }

  function renderGrid() {
    const scoped = getOriginScopedSeries();
    const list = getFilteredAndSortedSeries();
    els.seriesGrid.innerHTML = "";

    const originLabel =
      state.activeOrigin === "eg"
        ? "مصري"
        : state.activeOrigin === "arab"
          ? "عربي"
          : "مصري وعربي";

    const typeLabel =
      state.activeType === "favorites"
        ? "في المفضلة"
        : state.activeType === "movie"
          ? "فيلم"
          : state.activeType === "tv"
            ? "مسلسل"
            : "عمل";

    const visibleList = list.slice(0, state.visibleCount);

    els.resultsCount.textContent =
      state.activeType === "favorites"
        ? `عرض ${visibleList.length} من ${list.length} عمل في المفضلة`
        : list.length === scoped.length
          ? `عرض ${visibleList.length} من ${list.length} ${typeLabel} · ${originLabel}`
          : `عرض ${visibleList.length} من أصل ${list.length} نتيجة (${scoped.length} ${typeLabel} ${originLabel})`;

    if (list.length === 0) {
      els.emptyState.hidden = false;
      updateLoadMoreUI();
      return;
    }
    els.emptyState.hidden = true;

    const fragment = document.createDocumentFragment();
    visibleList.forEach((item) => {
      const isMovie = item.media_type === "movie";
      const card = document.createElement("button");
      card.type = "button";
      card.className = "series-card";
      card.setAttribute(
        "aria-label",
        `عرض تفاصيل ${isMovie ? "فيلم" : "مسلسل"} ${item.title} — اضغط مطوّلاً للإخفاء`
      );

      let holdTimer = null;
      let startX = 0;
      let startY = 0;
      let suppressClick = false;

      const cancelHold = () => {
        if (holdTimer) {
          clearTimeout(holdTimer);
          holdTimer = null;
        }
        card.classList.remove("is-holding");
      };

      card.addEventListener("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        suppressClick = false;
        startX = e.clientX || 0;
        startY = e.clientY || 0;
        card.classList.add("is-holding");
        holdTimer = setTimeout(() => {
          holdTimer = null;
          suppressClick = true;
          card.classList.remove("is-holding");
          if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
            try {
              navigator.vibrate(18);
            } catch {
              // تجاهل
            }
          }
          openPosterActionSheet(item, card);
        }, LONG_PRESS_MS);
      });

      card.addEventListener("pointermove", (e) => {
        if (!holdTimer) return;
        const dx = Math.abs((e.clientX || 0) - startX);
        const dy = Math.abs((e.clientY || 0) - startY);
        if (dx > MOVE_CANCEL_PX || dy > MOVE_CANCEL_PX) {
          cancelHold();
        }
      });

      card.addEventListener("pointerup", cancelHold);
      card.addEventListener("pointercancel", cancelHold);
      card.addEventListener("pointerleave", cancelHold);

      card.addEventListener("contextmenu", (e) => {
        e.preventDefault();
        cancelHold();
        suppressClick = true;
        openPosterActionSheet(item, card);
      });

      card.addEventListener("click", (e) => {
        if (suppressClick) {
          e.preventDefault();
          e.stopPropagation();
          suppressClick = false;
          return;
        }
        openDetailModal(item.id, card);
      });

      const frame = createEl("div", "poster-frame");
      frame.appendChild(buildPosterMedia(item));

      const ratingBadge = createEl("span", "rating-badge");
      ratingBadge.append(createStarIcon(11), createEl("span", "", formatRating(item.rating)));
      frame.appendChild(ratingBadge);

      const favActive = isFavorite(item.id);
      const favBtn = createEl("button", `card-fav-btn${favActive ? " is-fav" : ""}`);
      favBtn.type = "button";
      favBtn.setAttribute("aria-label", favActive ? `إزالة ${item.title} من المفضلة` : `إضافة ${item.title} للمفضلة`);
      favBtn.setAttribute("aria-pressed", String(favActive));
      favBtn.appendChild(createHeartSvg(14, favActive));
      favBtn.addEventListener("pointerdown", (e) => {
        e.stopPropagation();
        cancelHold();
      });
      favBtn.addEventListener("click", (e) => {
        e.preventDefault();
        e.stopPropagation();
        toggleFavorite(item);
      });
      frame.appendChild(favBtn);

      if (isWatched(item.id)) {
        const wBadge = createEl("span", "watched-badge");
        wBadge.append(createCheckSvg(10), createEl("span", "", "شاهدته"));
        frame.appendChild(wBadge);
      }

      const body = createEl("div", "card-body");
      body.appendChild(createEl("h2", "card-title", item.title));

      const metaBits = [
        item.year,
        isMovie ? "فيلم" : "مسلسل",
        item.genres?.[0] || item.country,
      ].filter(Boolean);
      body.appendChild(createEl("p", "card-meta", metaBits.join(" · ")));

      card.append(frame, body);
      fragment.appendChild(card);
    });

    els.seriesGrid.appendChild(fragment);
    updateLoadMoreUI();
  }

  /* -------------------- النوافذ المنبثقة -------------------- */

  function openModal(modalEl, triggerEl) {
    state.lastFocusedEl = triggerEl || document.activeElement;
    modalEl.hidden = false;
    document.body.style.overflow = "hidden";
    const closeBtn = modalEl.querySelector(".modal-close");
    if (closeBtn) closeBtn.focus();
  }

  function closeModal(modalEl) {
    modalEl.hidden = true;
    const anyOpen = [
      els.detailModal,
      els.tmdbModal,
      els.iosInstallModal,
      els.posterActionModal,
      els.hiddenItemsModal,
    ].some((m) => m && !m.hidden);
    if (!anyOpen) {
      document.body.style.overflow = "";
    }
    if (modalEl === els.detailModal) {
      state.selectedId = null;
      state.selectedTrailerKey = null;
      if (els.modalTrailerBox) els.modalTrailerBox.innerHTML = "";
      if (els.modalTrailerChips) {
        els.modalTrailerChips.innerHTML = "";
        els.modalTrailerChips.hidden = true;
      }
    }
    if (modalEl === els.posterActionModal) {
      state.actionTargetId = null;
    }
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === "function") {
      state.lastFocusedEl.focus();
    }
  }

  function openPosterActionSheet(item, triggerEl) {
    if (!els.posterActionModal || !item) return;
    state.actionTargetId = item.id;
    els.posterActionThumb.innerHTML = "";
    els.posterActionThumb.appendChild(buildPosterMedia(item));
    els.posterActionTitle.textContent = item.title;
    const isMovie = item.media_type === "movie";
    const meta = [isMovie ? "فيلم" : "مسلسل", item.year, item.country].filter(Boolean).join(" · ");
    els.posterActionMeta.textContent = meta;
    if (els.posterActionFavLabel) {
      els.posterActionFavLabel.textContent = isFavorite(item.id)
        ? "إزالة من المفضلة"
        : "إضافة للمفضلة";
    }
    if (els.posterActionWatchedLabel) {
      els.posterActionWatchedLabel.textContent = isWatched(item.id)
        ? "إزالة علامة «تمت المشاهدة»"
        : "تحديد كـ «تمت المشاهدة»";
    }
    openModal(els.posterActionModal, triggerEl);
  }

  function updateModalPersonalButtons(item) {
    const fav = isFavorite(item.id);
    if (els.btnFavFromModal) {
      els.btnFavFromModal.classList.toggle("is-fav", fav);
      els.btnFavFromModal.setAttribute("aria-pressed", String(fav));
    }
    if (els.btnFavLabel) {
      els.btnFavLabel.textContent = fav ? "في المفضلة" : "إضافة للمفضلة";
    }
    const watched = isWatched(item.id);
    if (els.btnWatchedFromModal) {
      els.btnWatchedFromModal.classList.toggle("is-watched", watched);
      els.btnWatchedFromModal.setAttribute("aria-pressed", String(watched));
    }
    if (els.btnWatchedLabel) {
      els.btnWatchedLabel.textContent = watched ? "شاهدته ✓" : "تمت المشاهدة";
    }
  }

  function renderUserRatingStars(item) {
    if (!els.modalUserStars) return;
    els.modalUserStars.innerHTML = "";
    const meta = getItemUserMeta(item.id);
    const current = Number(meta.rating) || 0;
    for (let i = 1; i <= 10; i += 1) {
      const btn = createEl("button", `user-star-btn${i <= current ? " active" : ""}`);
      btn.type = "button";
      btn.setAttribute("aria-label", `تقييم ${i} من 10`);
      btn.setAttribute("aria-pressed", String(i === current));
      btn.appendChild(createStarIcon(14));
      btn.addEventListener("click", () => {
        const nextVal = i === current ? 0 : i;
        saveItemUserMeta(item.id, { rating: nextVal });
        renderUserRatingStars(item);
      });
      els.modalUserStars.appendChild(btn);
    }
    if (current > 0) {
      els.modalUserStars.appendChild(createEl("span", "user-rating-value", `${current}/10`));
    }
  }

  function createPlaySvg(size = 20) {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("width", String(size));
    svg.setAttribute("height", String(size));
    svg.setAttribute("fill", "currentColor");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", "M8 5.5v13l11-6.5-11-6.5z");
    svg.appendChild(path);
    return svg;
  }

  function getItemTrailerCandidates(item) {
    const list = [];
    const seen = new Set();
    const pushIfValid = (entry) => {
      if (!entry || !YOUTUBE_ID_RE.test(String(entry.key || ""))) return;
      if (seen.has(entry.key)) return;
      seen.add(entry.key);
      list.push(entry);
    };
    if (item.tmdb?.trailer) pushIfValid(item.tmdb.trailer);
    const ytCache = state.trailerCache[item.id];
    if (Array.isArray(ytCache?.results)) {
      ytCache.results.forEach(pushIfValid);
    }
    return list;
  }

  function loadTrailerIframe(item, trailer) {
    if (!els.modalTrailerBox || !trailer || !YOUTUBE_ID_RE.test(trailer.key)) return;
    const wrap = createEl("div", "trailer-player-wrap");
    const iframe = document.createElement("iframe");
    iframe.className = "trailer-iframe";
    iframe.src = `https://www.youtube-nocookie.com/embed/${trailer.key}?autoplay=1&rel=0&playsinline=1`;
    iframe.title = `تريلر ${item.title}`;
    iframe.allow =
      "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
    iframe.referrerPolicy = "strict-origin-when-cross-origin";
    iframe.allowFullscreen = true;
    wrap.appendChild(iframe);
    els.modalTrailerBox.innerHTML = "";
    els.modalTrailerBox.appendChild(wrap);
  }

  function renderTrailerSection(item, autoPlay = false) {
    if (!els.modalTrailerBox) return;
    els.modalTrailerBox.innerHTML = "";
    if (els.modalTrailerChips) {
      els.modalTrailerChips.innerHTML = "";
      els.modalTrailerChips.hidden = true;
    }

    const isMovie = item.media_type === "movie";
    const kindWord = isMovie ? "فيلم" : "مسلسل";
    const trailerQuery = `تريلر ${kindWord} ${item.title}${item.year ? ` ${item.year}` : ""}`;
    const ytSearchUrl = `https://www.youtube.com/results?search_query=${encodeURIComponent(trailerQuery)}`;

    const candidates = getItemTrailerCandidates(item);
    if (candidates.length > 0) {
      const selected =
        candidates.find((c) => c.key === state.selectedTrailerKey) || candidates[0];
      state.selectedTrailerKey = selected.key;

      const watchUrl = `https://www.youtube.com/watch?v=${encodeURIComponent(selected.key)}`;
      if (els.modalTrailerExtLink) {
        els.modalTrailerExtLink.href = watchUrl;
        els.modalTrailerExtLink.textContent = "فتح في يوتيوب ↗";
        els.modalTrailerExtLink.hidden = false;
      }

      if (autoPlay) {
        loadTrailerIframe(item, selected);
      } else {
        const previewBtn = document.createElement("button");
        previewBtn.type = "button";
        previewBtn.className = "trailer-preview-btn";
        previewBtn.setAttribute("aria-label", `تشغيل تريلر ${item.title} مباشرة داخل الموقع`);

        const thumb = document.createElement("img");
        thumb.className = "trailer-preview-img";
        thumb.src = `https://i.ytimg.com/vi/${selected.key}/hqdefault.jpg`;
        thumb.alt = `صورة تريلر ${item.title}`;
        thumb.loading = "lazy";
        thumb.referrerPolicy = "no-referrer";

        const scrim = createEl("div", "trailer-preview-scrim");
        const circle = createEl("span", "trailer-play-circle");
        circle.appendChild(createPlaySvg(22));
        scrim.appendChild(circle);
        const captionParts = [selected.name || `تريلر ${item.title}`, selected.duration]
          .filter(Boolean)
          .join(" · ");
        scrim.appendChild(createEl("span", "trailer-caption", captionParts));

        previewBtn.append(thumb, scrim);
        previewBtn.addEventListener("click", () => loadTrailerIframe(item, selected));
        els.modalTrailerBox.appendChild(previewBtn);
      }

      if (candidates.length > 1 && els.modalTrailerChips) {
        els.modalTrailerChips.hidden = false;
        candidates.forEach((cand, idx) => {
          const chip = createEl(
            "button",
            `trailer-chip${cand.key === selected.key ? " active" : ""}`,
            `تريلر ${idx + 1}${cand.duration ? ` (${cand.duration})` : ""}`
          );
          chip.type = "button";
          chip.title = cand.name || "";
          chip.addEventListener("click", () => {
            state.selectedTrailerKey = cand.key;
            renderTrailerSection(item, true);
          });
          els.modalTrailerChips.appendChild(chip);
        });
      }
      return;
    }

    if (els.modalTrailerExtLink) {
      els.modalTrailerExtLink.hidden = true;
    }

    const ytCache = state.trailerCache[item.id];
    const isLoadingVideos =
      (hasActiveTmdb() && item.tmdb?.tmdbId && !item.tmdb.videosLoaded) ||
      Boolean(ytCache?.loading);

    const fallback = createEl("div", "trailer-fallback-card");
    const info = createEl("div", "trailer-fallback-info");
    const badge = createEl("span", "trailer-yt-badge");
    badge.appendChild(createPlaySvg(15));
    const textWrap = createEl("div", "trailer-fallback-text");
    textWrap.appendChild(
      createEl(
        "strong",
        "",
        isLoadingVideos ? "جارٍ تحميل التريلر..." : `تريلر ${kindWord} ${item.title}`
      )
    );
    textWrap.appendChild(
      createEl(
        "small",
        "",
        isLoadingVideos
          ? "نجهّز المشغّل مباشرة داخل الصفحة."
          : "لم نعثر على فيديو مضمّن تلقائياً — يمكنك البحث عنه على يوتيوب."
      )
    );
    info.append(badge, textWrap);

    if (!isLoadingVideos) {
      const searchBtn = createEl("a", "btn btn-secondary", "بحث في يوتيوب");
      searchBtn.href = ytSearchUrl;
      searchBtn.target = "_blank";
      searchBtn.rel = "noopener noreferrer";
      fallback.append(info, searchBtn);
    } else {
      fallback.appendChild(info);
    }
    els.modalTrailerBox.appendChild(fallback);
  }

  function renderModalContent(item) {
    els.modalPoster.innerHTML = "";
    els.modalPoster.appendChild(buildPosterMedia(item));

    els.modalTitle.textContent = item.title;
    if (item.original_title && item.original_title !== item.title) {
      els.modalOriginalTitle.textContent = item.original_title;
      els.modalOriginalTitle.hidden = false;
    } else {
      els.modalOriginalTitle.hidden = true;
    }

    // البيانات الأساسية
    const isMovie = item.media_type === "movie";
    els.modalMetaRow.innerHTML = "";
    const metaItems = [
      isMovie ? "فيلم" : "مسلسل",
      item.year,
      item.country,
      isMovie
        ? (item.displayRuntime ? `${item.displayRuntime} دقيقة` : null)
        : (item.displayEpisodes ? `${item.displayEpisodes} حلقة` : null),
    ].filter(Boolean);
    metaItems.forEach((txt, idx) => {
      if (idx > 0) {
        const sep = createEl("span", "", "·");
        sep.setAttribute("aria-hidden", "true");
        els.modalMetaRow.appendChild(sep);
      }
      els.modalMetaRow.appendChild(createEl("span", "", String(txt)));
    });

    // التقييمات مع توضيح المصدر
    els.modalRatingsBox.innerHTML = "";
    if (item.rating > 0) {
      const readout = createEl("div", "rating-readout");
      readout.appendChild(createStarIcon(16));
      const score = createEl("span", "score", formatRating(item.rating));
      score.appendChild(createEl("small", "", " / 10"));
      readout.append(score, createEl("span", "source-label", item.rating_source || "ElCinema"));
      els.modalRatingsBox.appendChild(readout);
    }

    if (item.tmdb?.rating > 0 && state.tmdb.enabled && item.rating_source !== "TMDB") {
      const tmdbReadout = createEl("div", "rating-readout");
      tmdbReadout.appendChild(createStarIcon(16));
      const score = createEl("span", "score", formatRating(item.tmdb.rating));
      score.appendChild(createEl("small", "", " / 10"));
      tmdbReadout.append(score, createEl("span", "source-label", "TMDB"));
      els.modalRatingsBox.appendChild(tmdbReadout);
    }

    // التصنيفات
    els.modalGenres.textContent = item.genres.join(" · ");

    // القصة
    els.modalSynopsis.textContent =
      item.displaySynopsis || "لا تتوفر نبذة عن القصة حالياً. يمكنك تفعيل TMDB لاستكمالها تلقائياً.";

    // الأبطال
    els.modalCast.textContent = item.displayCast?.length
      ? item.displayCast.join(" · ")
      : "غير متوفر حالياً.";

    // الروابط السريعة
    const kindWord = isMovie ? "فيلم" : "مسلسل";
    const searchPhrase = `${kindWord} ${item.title}${item.year ? ` ${item.year}` : ""}`;
    els.btnElcinema.href =
      item.elcinema_url ||
      `https://elcinema.com/index/search/?q=${encodeURIComponent(item.title)}`;
    els.btnElcinema.textContent = item.elcinema_url
      ? `صفحة ${isMovie ? "الفيلم" : "المسلسل"} على ElCinema`
      : "بحث في ElCinema";
    els.btnYoutube.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      searchPhrase
    )}`;
    els.btnGoogle.href = `https://www.google.com/search?q=${encodeURIComponent(searchPhrase)}`;

    updateModalPersonalButtons(item);
    renderUserRatingStars(item);
    if (els.modalUserNote) {
      els.modalUserNote.value = getItemUserMeta(item.id).note || "";
    }
    renderTrailerSection(item);
  }

  function openDetailModal(id, triggerEl) {
    const item = state.series.find((s) => s.id === id);
    if (!item) return;
    state.selectedId = id;
    state.selectedTrailerKey = null;
    recordRecentItem(item);
    renderModalContent(item);
    openModal(els.detailModal, triggerEl);

    const needTmdb = hasActiveTmdb() && item.tmdb?.tmdbId && (!item.tmdb.detailsLoaded || !item.tmdb.videosLoaded);
    if (needTmdb) {
      ensureDiscoveredDetails(item);
    } else if (!item.tmdb?.trailer) {
      fetchYouTubeTrailersForItem(item);
    }
  }

  function openTmdbModal() {
    els.tmdbEnabled.checked = state.tmdb.enabled;
    els.tmdbApiKey.value = state.tmdb.apiKey;
    els.tmdbLanguage.value = state.tmdb.language;
    setSettingsFeedback("");
    openModal(els.tmdbModal, els.openTmdbBtn);
  }

  /* -------------------- ربط الأحداث -------------------- */

  function bindEvents() {
    els.searchInput.addEventListener("input", () => {
      state.searchQuery = els.searchInput.value;
      state.visibleCount = DISPLAY_BATCH_SIZE;
      els.clearSearchBtn.hidden = !state.searchQuery;
      renderGrid();
    });

    els.clearSearchBtn.addEventListener("click", () => {
      state.searchQuery = "";
      state.visibleCount = DISPLAY_BATCH_SIZE;
      els.searchInput.value = "";
      els.clearSearchBtn.hidden = true;
      els.searchInput.focus();
      renderGrid();
    });

    if (els.originFilter) {
      els.originFilter.addEventListener("change", () => {
        state.activeOrigin = els.originFilter.value;
        state.visibleCount = DISPLAY_BATCH_SIZE;
        populateFilters();
        renderAll();
      });
    }

    els.typeButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        state.activeType = btn.getAttribute("data-type") || "all";
        state.visibleCount = DISPLAY_BATCH_SIZE;
        populateFilters();
        renderAll();
      });
    });

    els.originButtons.forEach((btn) => {
      btn.addEventListener("click", () => {
        const nextOrigin = btn.getAttribute("data-origin") || "eg";
        state.activeOrigin = nextOrigin;
        state.visibleCount = DISPLAY_BATCH_SIZE;
        if (els.originFilter) els.originFilter.value = nextOrigin;
        populateFilters();
        renderAll();
      });
    });

    els.yearFilter.addEventListener("change", () => {
      state.activeYear = els.yearFilter.value;
      state.visibleCount = DISPLAY_BATCH_SIZE;
      renderGrid();
    });

    if (els.ratingFilter) {
      els.ratingFilter.addEventListener("change", () => {
        state.minRating = Number(els.ratingFilter.value) || 0;
        state.visibleCount = DISPLAY_BATCH_SIZE;
        renderGrid();
      });
    }

    if (els.hideWatchedBtn) {
      els.hideWatchedBtn.addEventListener("click", () => {
        state.hideWatched = !state.hideWatched;
        state.visibleCount = DISPLAY_BATCH_SIZE;
        updatePersonalUI();
        renderGrid();
      });
    }

    if (els.surpriseBtn) {
      els.surpriseBtn.addEventListener("click", () => {
        const pool = getFilteredAndSortedSeries();
        const fallbackPool = pool.length ? pool : getOriginScopedSeries();
        if (!fallbackPool.length) return;
        const pick = fallbackPool[Math.floor(Math.random() * fallbackPool.length)];
        openDetailModal(pick.id, els.surpriseBtn);
      });
    }

    if (els.clearRecentBtn) {
      els.clearRecentBtn.addEventListener("click", () => {
        state.recent = [];
        saveJsonObject(STORAGE_KEYS.recent, []);
        renderRecentStrip();
      });
    }

    if (els.scrollTopBtn) {
      window.addEventListener(
        "scroll",
        () => {
          els.scrollTopBtn.hidden = (window.scrollY || 0) < 520;
        },
        { passive: true }
      );
      els.scrollTopBtn.addEventListener("click", () => {
        window.scrollTo({ top: 0, behavior: "smooth" });
      });
    }

    els.sortSelect.addEventListener("change", () => {
      state.sortBy = els.sortSelect.value;
      state.visibleCount = DISPLAY_BATCH_SIZE;
      renderGrid();
    });

    els.resetFiltersBtn.addEventListener("click", () => {
      state.searchQuery = "";
      state.activeType = "all";
      state.activeOrigin = "eg";
      state.activeGenre = "الكل";
      state.activeYear = "all";
      state.minRating = 0;
      state.hideWatched = false;
      state.sortBy = "rating-desc";
      state.visibleCount = DISPLAY_BATCH_SIZE;
      els.searchInput.value = "";
      els.clearSearchBtn.hidden = true;
      if (els.originFilter) els.originFilter.value = "eg";
      els.yearFilter.value = "all";
      if (els.ratingFilter) els.ratingFilter.value = "0";
      els.sortSelect.value = "rating-desc";
      updatePersonalUI();
      populateFilters();
      renderAll();
    });

    els.retryBtn.addEventListener("click", loadData);
    els.dismissBannerBtn.addEventListener("click", hideBanner);
    els.openTmdbBtn.addEventListener("click", openTmdbModal);
    els.loadMoreBtn.addEventListener("click", () => {
      const totalFiltered = getFilteredAndSortedSeries().length;
      if (totalFiltered > state.visibleCount) {
        state.visibleCount += DISPLAY_BATCH_SIZE;
        renderGrid();
      } else {
        discoverMoreFromTmdb(MANUAL_BATCH_PAGES, false);
      }
    });

    if (els.openHiddenBtn) {
      els.openHiddenBtn.addEventListener("click", () => {
        renderHiddenItemsList();
        openModal(els.hiddenItemsModal, els.openHiddenBtn);
      });
    }

    if (els.restoreAllHiddenBtn) {
      els.restoreAllHiddenBtn.addEventListener("click", restoreAllHiddenItems);
    }

    if (els.posterActionFavBtn) {
      els.posterActionFavBtn.addEventListener("click", () => {
        const target = state.series.find((s) => s.id === state.actionTargetId);
        closeModal(els.posterActionModal);
        if (target) toggleFavorite(target);
      });
    }

    if (els.posterActionWatchedBtn) {
      els.posterActionWatchedBtn.addEventListener("click", () => {
        const target = state.series.find((s) => s.id === state.actionTargetId);
        closeModal(els.posterActionModal);
        if (target) toggleWatched(target);
      });
    }

    if (els.posterActionHideBtn) {
      els.posterActionHideBtn.addEventListener("click", () => {
        const target = state.series.find((s) => s.id === state.actionTargetId);
        closeModal(els.posterActionModal);
        if (target) hideItem(target);
      });
    }

    if (els.posterActionDetailsBtn) {
      els.posterActionDetailsBtn.addEventListener("click", () => {
        const targetId = state.actionTargetId;
        closeModal(els.posterActionModal);
        if (targetId) openDetailModal(targetId);
      });
    }

    if (els.btnFavFromModal) {
      els.btnFavFromModal.addEventListener("click", () => {
        const target = state.series.find((s) => s.id === state.selectedId);
        if (target) toggleFavorite(target);
      });
    }

    if (els.btnWatchedFromModal) {
      els.btnWatchedFromModal.addEventListener("click", () => {
        const target = state.series.find((s) => s.id === state.selectedId);
        if (target) toggleWatched(target);
      });
    }

    if (els.btnShareFromModal) {
      els.btnShareFromModal.addEventListener("click", async () => {
        const target = state.series.find((s) => s.id === state.selectedId);
        if (!target) return;
        const kindWord = target.media_type === "movie" ? "فيلم" : "مسلسل";
        const text = `${kindWord} ${target.title}${target.year ? ` (${target.year})` : ""}${target.rating > 0 ? ` — تقييم ${formatRating(target.rating)}/10` : ""}`;
        try {
          if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
            await navigator.share({ title: target.title, text });
            return;
          }
          if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
            await navigator.clipboard.writeText(text);
            showToast("تم نسخ تفاصيل العمل للمشاركة");
            return;
          }
        } catch {
          // تجاهل إلغاء المشاركة
          return;
        }
        showToast(text);
      });
    }

    if (els.modalUserNote) {
      els.modalUserNote.addEventListener("input", () => {
        if (!state.selectedId) return;
        saveItemUserMeta(state.selectedId, { note: els.modalUserNote.value });
      });
    }

    if (els.btnHideFromModal) {
      els.btnHideFromModal.addEventListener("click", () => {
        const target = state.series.find((s) => s.id === state.selectedId);
        closeModal(els.detailModal);
        if (target) hideItem(target);
      });
    }

    // إغلاق النوافذ بالزر أو بالضغط على الخلفية
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modal = document.getElementById(btn.getAttribute("data-close-modal"));
        if (modal) closeModal(modal);
      });
    });

    [
      els.detailModal,
      els.tmdbModal,
      els.iosInstallModal,
      els.posterActionModal,
      els.hiddenItemsModal,
    ]
      .filter(Boolean)
      .forEach((modal) => {
        modal.addEventListener("click", (e) => {
          if (e.target === modal) closeModal(modal);
        });
      });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (els.posterActionModal && !els.posterActionModal.hidden) closeModal(els.posterActionModal);
        else if (els.hiddenItemsModal && !els.hiddenItemsModal.hidden) closeModal(els.hiddenItemsModal);
        else if (els.iosInstallModal && !els.iosInstallModal.hidden) closeModal(els.iosInstallModal);
        else if (!els.tmdbModal.hidden) closeModal(els.tmdbModal);
        else if (!els.detailModal.hidden) closeModal(els.detailModal);
      }
    });

    // إظهار / إخفاء API Key
    els.toggleKeyVisibility.addEventListener("click", () => {
      const isPassword = els.tmdbApiKey.type === "password";
      els.tmdbApiKey.type = isPassword ? "text" : "password";
      els.toggleKeyVisibility.textContent = isPassword ? "إخفاء" : "إظهار";
    });

    // اختبار المفتاح
    els.testTmdbBtn.addEventListener("click", async () => {
      const key = els.tmdbApiKey.value.trim();
      if (!key) {
        setSettingsFeedback("يرجى إدخال مفتاح TMDB API Key أولاً.", "error");
        return;
      }
      setSettingsFeedback("جارٍ التحقق من المفتاح...");
      try {
        await tmdbFetch("/configuration", {}, key);
        setSettingsFeedback("المفتاح صحيح ومتصل بنجاح بـ TMDB API.", "success");
      } catch (err) {
        setSettingsFeedback(
          err?.status === 401
            ? "المفتاح غير صالح (خطأ 401). تأكد من نسخ مفتاح v3 API Key الصحيح."
            : "تعذّر الاتصال بـ TMDB حالياً. تحقق من اتصالك بالإنترنت.",
          "error"
        );
      }
    });

    // مسح الكاش
    els.clearTmdbCacheBtn.addEventListener("click", () => {
      clearTmdbCache();
      clearDiscoverCache();
      state.discoveredSeries = [];
      state.tmdbDiscover = { page: 0, totalPages: 1, loading: false, failed: false };
      applyCachedTmdbToSeries();
      populateFilters();
      renderAll();
      setSettingsFeedback("تم مسح الذاكرة المؤقتة لبيانات TMDB.", "success");
    });

    // حفظ إعدادات TMDB
    els.tmdbForm.addEventListener("submit", (e) => {
      e.preventDefault();
      const enabled = els.tmdbEnabled.checked;
      const apiKey = els.tmdbApiKey.value.trim();
      const language = els.tmdbLanguage.value;

      if (enabled && !apiKey) {
        setSettingsFeedback("لتفعيل TMDB يجب إدخال API Key صحيح أولاً.", "error");
        return;
      }

      const languageChanged = state.tmdb.language !== language;
      saveTmdbSettings({ enabled, apiKey, language });
      if (!enabled || languageChanged) {
        clearDiscoverCache();
        state.discoveredSeries = [];
        state.tmdbDiscover = { page: 0, totalPages: 1, loading: false, failed: false };
      }
      applyCachedTmdbToSeries();
      populateFilters();
      renderAll();
      closeModal(els.tmdbModal);

      if (enabled && apiKey) {
        enrichWithTmdb();
        if (state.tmdbDiscover.page === 0) {
          discoverMoreFromTmdb(AUTO_LOAD_PAGES, true);
        }
      } else {
        hideBanner();
      }
    });
  }

  /* -------------------- دعم التثبيت كتطبيق (PWA) -------------------- */

  function setupPWA() {
    if (typeof window === "undefined") return;

    // تنبيه انقطاع الاتصال بالإنترنت
    const updateOnlineState = () => {
      if (els.offlineBanner) {
        els.offlineBanner.hidden = navigator.onLine !== false;
      }
    };
    window.addEventListener("online", updateOnlineState);
    window.addEventListener("offline", updateOnlineState);
    updateOnlineState();

    // تسجيل Service Worker للتشغيل دون إنترنت والتثبيت
    if ("serviceWorker" in navigator) {
      window.addEventListener("load", () => {
        navigator.serviceWorker.register("./sw.js").catch((err) => {
          console.warn("Service worker registration failed:", err);
        });
      });
    }

    if (!els.installAppBtn) return;

    const isStandalone =
      (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) ||
      window.navigator?.standalone === true;
    if (isStandalone) {
      els.installAppBtn.hidden = true;
      return;
    }

    const ua = String(window.navigator?.userAgent || "").toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    let deferredPrompt = null;

    if (isIOS && els.iosInstallModal) {
      els.installAppBtn.hidden = false;
    }

    window.addEventListener("beforeinstallprompt", (event) => {
      event.preventDefault();
      deferredPrompt = event;
      els.installAppBtn.hidden = false;
    });

    window.addEventListener("appinstalled", () => {
      deferredPrompt = null;
      els.installAppBtn.hidden = true;
    });

    els.installAppBtn.addEventListener("click", async () => {
      if (deferredPrompt) {
        await deferredPrompt.prompt();
        const choice = await deferredPrompt.userChoice;
        if (choice?.outcome === "accepted") {
          els.installAppBtn.hidden = true;
        }
        deferredPrompt = null;
        return;
      }
      if (isIOS && els.iosInstallModal) {
        openModal(els.iosInstallModal, els.installAppBtn);
      }
    });
  }

  function init() {
    try {
      updateTmdbStatusUI();
      updateHiddenUI();
      updatePersonalUI();
      renderRecentStrip();
      bindEvents();
      setupPWA();
      loadData();
    } catch (err) {
      console.error("Daleel initialization error:", err);
      if (els.resultsCount) els.resultsCount.textContent = "";
      if (els.errorState) els.errorState.hidden = false;
      if (els.errorMessage) {
        els.errorMessage.textContent = "حدث خطأ أثناء تشغيل الصفحة. يرجى تحديث الصفحة أو مسح الكاش.";
      }
    }
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", init);
  } else {
    init();
  }
})();
