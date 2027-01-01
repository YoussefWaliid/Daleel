(() => {
  "use strict";

  const DATA_URL = "data.json";
  const STORAGE_KEYS = {
    settings: "daleel_tmdb_settings_v1",
    cache: "daleel_tmdb_cache_v1",
    discoverCache: "daleel_tmdb_discover_v2",
  };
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
    activeGenre: "الكل",
    activeYear: "all",
    sortBy: "rating-desc",
    searchQuery: "",
    visibleCount: DISPLAY_BATCH_SIZE,
    selectedId: null,
    lastFocusedEl: null,
    serverTmdbConfigured: false,
    tmdb: loadTmdbSettings(),
    tmdbCache: loadTmdbCache(),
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
    originButtons: Array.from(document.querySelectorAll(".segment-btn[data-origin]")),
    yearFilter: document.getElementById("yearFilter"),
    sortSelect: document.getElementById("sortSelect"),
    genreChips: document.getElementById("genreChips"),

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
    btnElcinema: document.getElementById("btnElcinema"),
    btnYoutube: document.getElementById("btnYoutube"),
    btnGoogle: document.getElementById("btnGoogle"),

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
    const list = Array.isArray(payload) ? payload : payload?.series;
    if (!Array.isArray(list)) return [];

    return list.map((item, idx) => {
      const tmdbId = Number(item.tmdb_id || item.tmdb?.tmdbId) || null;
      return {
        id: item.id || `series-${idx + 1}`,
        title: String(item.title || "بدون عنوان").trim(),
        original_title: item.original_title ? String(item.original_title).trim() : "",
        year: Number(item.year) || null,
        country: item.country ? String(item.country).trim() : "",
        rating: Number.isFinite(Number(item.rating)) ? Number(item.rating) : 0,
        rating_source: item.rating_source || "ElCinema",
        votes: Number(item.votes) || 0,
        genres: Array.isArray(item.genres) ? item.genres.filter(Boolean) : [],
        episodes: Number(item.episodes) || null,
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
              cast: Array.isArray(item.cast) ? item.cast.filter(Boolean) : [],
              detailsLoaded: Array.isArray(item.cast) && item.cast.length > 0,
            }
          : null,
        displayPoster: item.poster ? String(item.poster).trim() : "",
        displaySynopsis: item.synopsis ? String(item.synopsis).trim() : "",
        displayCast: Array.isArray(item.cast) ? item.cast.filter(Boolean) : [],
        displayEpisodes: Number(item.episodes) || null,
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
      else if (path === "/search/tv") proxyPath = "/api/tmdb/search";
      else if (/^\/tv\/\d+$/.test(path)) proxyPath = `/api/tmdb${path}`;

      if (proxyPath) {
        const proxyUrl = new URL(proxyPath, window.location.origin);
        Object.entries(params).forEach(([k, v]) => {
          if (k === "append_to_response") return;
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
      append_to_response: "credits",
    });

    const castNames = Array.isArray(details?.credits?.cast)
      ? details.credits.cast.slice(0, 8).map((c) => c.name).filter(Boolean)
      : [];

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

    // جلب تفاصيل البطولة والحلقات لأي عمل يحمل tmdbId
  async function ensureDiscoveredDetails(item) {
    if (!hasActiveTmdb()) return;
    if (!item?.tmdb?.tmdbId || item.tmdb.detailsLoaded) return;

    try {
      const details = await tmdbFetch(`/tv/${item.tmdb.tmdbId}`, {
        language: state.tmdb.language,
        append_to_response: "credits",
      });
      const castNames = Array.isArray(details?.credits?.cast)
        ? details.credits.cast.slice(0, 8).map((c) => c.name).filter(Boolean)
        : [];
      const episodes = Number(details?.number_of_episodes) || item.displayEpisodes;
      const overview = (details?.overview || item.displaySynopsis || "").trim();

      item.tmdb.detailsLoaded = true;
      item.tmdb.cast = castNames;
      item.tmdb.episodes = episodes;
      if (!item.cast?.length) item.cast = castNames;
      if (!item.displayCast?.length) item.displayCast = castNames;
      if (!item.episodes) item.episodes = episodes;
      if (!item.displayEpisodes) item.displayEpisodes = episodes;
      if (!item.displaySynopsis && overview) {
        item.synopsis = overview;
        item.displaySynopsis = overview;
      }

      if (item.id.startsWith("tmdb-")) {
        saveDiscoverCache();
      }

      if (state.selectedId === item.id && !els.detailModal.hidden) {
        renderModalContent(item);
      }
    } catch (err) {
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
  }

  function updateOriginButtonStates() {
    els.originButtons.forEach((btn) => {
      const isActive = btn.getAttribute("data-origin") === state.activeOrigin;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  }

  function isEgyptianSeries(item) {
    const country = normalizeArabic(item.country);
    return country === "مصر" || country.includes("مصر");
  }

  function getOriginScopedSeries() {
    if (state.activeOrigin === "eg") {
      return state.series.filter(isEgyptianSeries);
    }
    if (state.activeOrigin === "arab") {
      return state.series.filter((item) => !isEgyptianSeries(item));
    }
    return state.series;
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

    const visibleList = list.slice(0, state.visibleCount);

    els.resultsCount.textContent =
      list.length === scoped.length
        ? `عرض ${visibleList.length} من ${list.length} مسلسل · ${originLabel}`
        : `عرض ${visibleList.length} من أصل ${list.length} نتيجة (${scoped.length} ${originLabel})`;

    if (list.length === 0) {
      els.emptyState.hidden = false;
      updateLoadMoreUI();
      return;
    }
    els.emptyState.hidden = true;

    const fragment = document.createDocumentFragment();
    visibleList.forEach((item) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "series-card";
      card.setAttribute("aria-label", `عرض تفاصيل مسلسل ${item.title}`);
      card.addEventListener("click", () => openDetailModal(item.id, card));

      const frame = createEl("div", "poster-frame");
      frame.appendChild(buildPosterMedia(item));

      const ratingBadge = createEl("span", "rating-badge");
      ratingBadge.append(createStarIcon(11), createEl("span", "", formatRating(item.rating)));
      frame.appendChild(ratingBadge);

      const body = createEl("div", "card-body");
      body.appendChild(createEl("h2", "card-title", item.title));

      const metaBits = [
        item.year,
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
    if (els.detailModal.hidden && els.tmdbModal.hidden && (!els.iosInstallModal || els.iosInstallModal.hidden)) {
      document.body.style.overflow = "";
    }
    if (modalEl === els.detailModal) {
      state.selectedId = null;
    }
    if (state.lastFocusedEl && typeof state.lastFocusedEl.focus === "function") {
      state.lastFocusedEl.focus();
    }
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
    els.modalMetaRow.innerHTML = "";
    const metaItems = [
      item.year,
      item.country,
      item.displayEpisodes ? `${item.displayEpisodes} حلقة` : null,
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
    const searchPhrase = `مسلسل ${item.title}${item.year ? ` ${item.year}` : ""}`;
    els.btnElcinema.href =
      item.elcinema_url ||
      `https://elcinema.com/index/search/?q=${encodeURIComponent(item.title)}`;
    els.btnElcinema.textContent = item.elcinema_url
      ? "صفحة المسلسل على ElCinema"
      : "بحث في ElCinema";
    els.btnYoutube.href = `https://www.youtube.com/results?search_query=${encodeURIComponent(
      searchPhrase
    )}`;
    els.btnGoogle.href = `https://www.google.com/search?q=${encodeURIComponent(searchPhrase)}`;
  }

  function openDetailModal(id, triggerEl) {
    const item = state.series.find((s) => s.id === id);
    if (!item) return;
    state.selectedId = id;
    renderModalContent(item);
    openModal(els.detailModal, triggerEl);
    ensureDiscoveredDetails(item);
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

    els.sortSelect.addEventListener("change", () => {
      state.sortBy = els.sortSelect.value;
      state.visibleCount = DISPLAY_BATCH_SIZE;
      renderGrid();
    });

    els.resetFiltersBtn.addEventListener("click", () => {
      state.searchQuery = "";
      state.activeOrigin = "eg";
      state.activeGenre = "الكل";
      state.activeYear = "all";
      state.sortBy = "rating-desc";
      state.visibleCount = DISPLAY_BATCH_SIZE;
      els.searchInput.value = "";
      els.clearSearchBtn.hidden = true;
      if (els.originFilter) els.originFilter.value = "eg";
      els.yearFilter.value = "all";
      els.sortSelect.value = "rating-desc";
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

    // إغلاق النوافذ بالزر أو بالضغط على الخلفية
    document.querySelectorAll("[data-close-modal]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const modal = document.getElementById(btn.getAttribute("data-close-modal"));
        if (modal) closeModal(modal);
      });
    });

    [els.detailModal, els.tmdbModal, els.iosInstallModal].filter(Boolean).forEach((modal) => {
      modal.addEventListener("click", (e) => {
        if (e.target === modal) closeModal(modal);
      });
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        if (els.iosInstallModal && !els.iosInstallModal.hidden) closeModal(els.iosInstallModal);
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
