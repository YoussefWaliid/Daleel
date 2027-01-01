import express from "express";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3000;
const HOST = "0.0.0.0";

const TMDB_API_BASE = "https://api.themoviedb.org/3";
const ALLOWED_LANGUAGES = new Set(["ar-EG", "ar-SA", "ar"]);
const ALLOWED_SORT_BY = new Set([
  "popularity.desc",
  "first_air_date.desc",
  "primary_release_date.desc",
  "vote_average.desc",
  "vote_count.desc",
]);
const ALLOWED_ORIGIN_COUNTRIES = new Set([
  "EG",
  "EG|SY|LB|SA|KW|AE|JO|MA|TN|IQ",
  "SY|LB|SA|KW|AE|JO|MA|TN|IQ",
]);
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const YEAR_RE = /^(19|20)\d{2}$/;
const TMDB_ID_RE = /^\d{1,10}$/;

const ALLOWED_STATIC_FILES = new Map([
  ["/", { file: "index.html", type: null }],
  ["/index.html", { file: "index.html", type: null }],
  ["/style.css", { file: "style.css", type: null }],
  ["/app.js", { file: "app.js", type: null }],
  ["/data.json", { file: "data.json", type: "application/json; charset=utf-8" }],
  ["/manifest.webmanifest", { file: "manifest.webmanifest", type: "application/manifest+json; charset=utf-8" }],
  ["/sw.js", { file: "sw.js", type: "text/javascript; charset=utf-8", sw: true }],
  ["/icons/icon.svg", { file: "icons/icon.svg", type: "image/svg+xml" }],
  ["/icons/icon-192.png", { file: "icons/icon-192.png", type: "image/png" }],
  ["/icons/icon-512.png", { file: "icons/icon-512.png", type: "image/png" }],
  ["/icons/icon-maskable-512.png", { file: "icons/icon-maskable-512.png", type: "image/png" }],
  ["/icons/apple-touch-icon.png", { file: "icons/apple-touch-icon.png", type: "image/png" }],
]);

function getServerTmdbKey() {
  return String(process.env.TMDB_API_KEY || "").trim();
}

function resolveRequestTmdbKey(req) {
  const headerKey = String(req.get("x-tmdb-key") || "").trim();
  if (headerKey && headerKey.length <= 128) return headerKey;
  return getServerTmdbKey();
}

function sanitizeLanguage(raw) {
  const val = String(raw || "ar-EG").trim();
  return ALLOWED_LANGUAGES.has(val) ? val : "ar-EG";
}

async function proxyTmdb(tmdbPath, params, apiKey, res) {
  if (!apiKey) {
    return res.status(503).json({ error: "TMDB API key is not configured on the server." });
  }
  const url = new URL(`${TMDB_API_BASE}${tmdbPath}`);
  url.searchParams.set("api_key", apiKey);
  for (const [k, v] of Object.entries(params)) {
    if (v !== undefined && v !== null && v !== "") {
      url.searchParams.set(k, String(v));
    }
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 12000);
  try {
    const upstream = await fetch(url, { signal: controller.signal });
    const body = await upstream.text();
    res.setHeader("Cache-Control", "private, max-age=300");
    res.status(upstream.status).type("application/json").send(body);
  } catch (err) {
    const status = err?.name === "AbortError" ? 504 : 502;
    res.status(status).json({ error: "Failed to reach TMDB upstream service." });
  } finally {
    clearTimeout(timer);
  }
}

app.get("/api/tmdb/status", (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({ configured: Boolean(getServerTmdbKey()) });
});

app.get("/api/tmdb/configuration", async (req, res) => {
  await proxyTmdb("/configuration", {}, resolveRequestTmdbKey(req), res);
});

app.get("/api/tmdb/discover", async (req, res) => {
  const pageNum = Number.parseInt(String(req.query.page || "1"), 10);
  const page = Number.isInteger(pageNum) && pageNum >= 1 && pageNum <= 500 ? pageNum : 1;
  const sortRaw = String(req.query.sort_by || "popularity.desc");
  const sortBy = ALLOWED_SORT_BY.has(sortRaw) ? sortRaw : "popularity.desc";
  const countryRaw = String(req.query.with_origin_country || "EG|SY|LB|SA|KW|AE|JO|MA|TN|IQ");
  const withOriginCountry = ALLOWED_ORIGIN_COUNTRIES.has(countryRaw)
    ? countryRaw
    : "EG|SY|LB|SA|KW|AE|JO|MA|TN|IQ";
  const lteRaw = String(req.query["first_air_date.lte"] || "");

  const params = {
    language: sanitizeLanguage(req.query.language),
    with_origin_country: withOriginCountry,
    sort_by: sortBy,
    page,
  };
  if (DATE_RE.test(lteRaw)) {
    params["first_air_date.lte"] = lteRaw;
  }

  await proxyTmdb("/discover/tv", params, resolveRequestTmdbKey(req), res);
});

app.get("/api/tmdb/search", async (req, res) => {
  const query = String(req.query.query || "").trim().slice(0, 120);
  if (!query) {
    return res.status(400).json({ error: "Query parameter is required." });
  }
  const yearRaw = String(req.query.first_air_date_year || "").trim();
  const params = {
    query,
    language: sanitizeLanguage(req.query.language),
  };
  if (YEAR_RE.test(yearRaw)) {
    params.first_air_date_year = yearRaw;
  }

  await proxyTmdb("/search/tv", params, resolveRequestTmdbKey(req), res);
});

app.get("/api/tmdb/discover/movie", async (req, res) => {
  const pageNum = Number.parseInt(String(req.query.page || "1"), 10);
  const page = Number.isInteger(pageNum) && pageNum >= 1 && pageNum <= 500 ? pageNum : 1;
  const sortRaw = String(req.query.sort_by || "popularity.desc");
  const sortBy = ALLOWED_SORT_BY.has(sortRaw) ? sortRaw : "popularity.desc";
  const countryRaw = String(req.query.with_origin_country || "EG|SY|LB|SA|KW|AE|JO|MA|TN|IQ");
  const withOriginCountry = ALLOWED_ORIGIN_COUNTRIES.has(countryRaw)
    ? countryRaw
    : "EG|SY|LB|SA|KW|AE|JO|MA|TN|IQ";
  const lteRaw = String(req.query["primary_release_date.lte"] || "");

  const params = {
    language: sanitizeLanguage(req.query.language),
    with_origin_country: withOriginCountry,
    include_adult: "false",
    sort_by: sortBy,
    page,
  };
  if (DATE_RE.test(lteRaw)) {
    params["primary_release_date.lte"] = lteRaw;
  }

  await proxyTmdb("/discover/movie", params, resolveRequestTmdbKey(req), res);
});

app.get("/api/tmdb/tv/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!TMDB_ID_RE.test(id)) {
    return res.status(400).json({ error: "Invalid series ID." });
  }
  await proxyTmdb(
    `/tv/${id}`,
    {
      language: sanitizeLanguage(req.query.language),
      append_to_response: "credits,videos",
      include_video_language: "ar,en,null",
    },
    resolveRequestTmdbKey(req),
    res
  );
});

app.get("/api/tmdb/movie/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!TMDB_ID_RE.test(id)) {
    return res.status(400).json({ error: "Invalid movie ID." });
  }
  await proxyTmdb(
    `/movie/${id}`,
    {
      language: sanitizeLanguage(req.query.language),
      append_to_response: "credits,videos",
      include_video_language: "ar,en,null",
    },
    resolveRequestTmdbKey(req),
    res
  );
});

const YT_ID_RE = /^[A-Za-z0-9_-]{11}$/;
const YT_CACHE_TTL_MS = 1000 * 60 * 60 * 24;
const YT_CACHE_MAX = 400;
const ytTrailerCache = new Map();

function normalizeArServer(value) {
  return String(value || "")
    .toLowerCase()
    .replace(/[\u064B-\u065F\u0670]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ة/g, "ه")
    .replace(/ى/g, "ي")
    .replace(/\s+/g, " ")
    .trim();
}

function parseYouTubeSearchResults(html, targetTitle) {
  const match = html.match(/var ytInitialData = (\{.+?\});<\/script>/s);
  const candidates = [];
  if (match) {
    try {
      const json = JSON.parse(match[1]);
      const sections =
        json?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer
          ?.contents || [];
      for (const sec of sections) {
        const items = sec?.itemSectionRenderer?.contents || [];
        for (const it of items) {
          const v = it?.videoRenderer;
          if (!v || !YT_ID_RE.test(String(v.videoId || ""))) continue;
          const name =
            (Array.isArray(v.title?.runs) ? v.title.runs.map((x) => x.text).join("") : "") ||
            String(v.title?.simpleText || "").trim();
          const channel = Array.isArray(v.ownerText?.runs)
            ? v.ownerText.runs.map((x) => x.text).join("")
            : "";
          const duration = String(v.lengthText?.simpleText || "").trim();
          // Skip obviously full-length movies (> 10 minutes) when looking for trailers
          const parts = duration.split(":").map((n) => Number.parseInt(n, 10));
          let totalSeconds = 0;
          if (parts.length === 2 && parts.every(Number.isFinite)) {
            totalSeconds = parts[0] * 60 + parts[1];
          } else if (parts.length === 3 && parts.every(Number.isFinite)) {
            totalSeconds = parts[0] * 3600 + parts[1] * 60 + parts[2];
          }
          if (totalSeconds > 600) continue;
          candidates.push({
            key: String(v.videoId),
            name: name.slice(0, 140),
            channel: channel.slice(0, 80),
            duration,
            totalSeconds,
          });
          if (candidates.length >= 10) break;
        }
        if (candidates.length >= 10) break;
      }
    } catch {
      // fall through to regex fallback
    }
  }

  if (!candidates.length) {
    const seen = new Set();
    for (const m of html.matchAll(/"videoRenderer":\{"videoId":"([A-Za-z0-9_-]{11})"/g)) {
      const id = m[1];
      if (!seen.has(id) && YT_ID_RE.test(id)) {
        seen.add(id);
        candidates.push({ key: id, name: "تريلر على يوتيوب", channel: "", duration: "", totalSeconds: 0 });
      }
      if (candidates.length >= 4) break;
    }
  }

  const normTitle = normalizeArServer(targetTitle);
  const titleWords = normTitle.split(" ").filter((w) => w.length >= 2);
  const score = (c) => {
    const n = normalizeArServer(c.name);
    let s = 0;
    if (/(تريلر|اعلان|برومو|تشويقي|trailer|teaser|promo|official)/.test(n)) s += 80;
    if (normTitle && n.includes(normTitle)) s += 70;
    else if (titleWords.length) {
      const hits = titleWords.filter((w) => n.includes(w)).length;
      s += Math.round((hits / titleWords.length) * 50);
    }
    if (c.totalSeconds > 15 && c.totalSeconds <= 240) s += 25;
    return s;
  };

  candidates.sort((a, b) => score(b) - score(a));
  const unique = [];
  const seenKeys = new Set();
  for (const c of candidates) {
    if (seenKeys.has(c.key)) continue;
    seenKeys.add(c.key);
    unique.push({
      key: c.key,
      name: c.name,
      channel: c.channel,
      duration: c.duration,
    });
    if (unique.length >= 4) break;
  }
  return unique;
}

app.get("/api/youtube/trailer", async (req, res) => {
  const query = String(req.query.q || "").trim().slice(0, 120);
  const title = String(req.query.title || "").trim().slice(0, 100);
  if (!query) {
    return res.status(400).json({ error: "Query parameter is required." });
  }

  const cacheKey = `${normalizeArServer(query)}::${normalizeArServer(title)}`;
  const cached = ytTrailerCache.get(cacheKey);
  if (cached && Date.now() - cached.savedAt < YT_CACHE_TTL_MS) {
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.json({ results: cached.results });
  }

  const url = new URL("https://www.youtube.com/results");
  url.searchParams.set("search_query", query);

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const upstream = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36",
        "Accept-Language": "ar,en;q=0.9",
      },
    });
    if (!upstream.ok) {
      return res.status(502).json({ results: [], error: "YouTube search unavailable." });
    }
    const html = await upstream.text();
    const results = parseYouTubeSearchResults(html, title);
    if (ytTrailerCache.size >= YT_CACHE_MAX) {
      const oldestKey = ytTrailerCache.keys().next().value;
      if (oldestKey) ytTrailerCache.delete(oldestKey);
    }
    ytTrailerCache.set(cacheKey, { savedAt: Date.now(), results });
    res.setHeader("Cache-Control", "private, max-age=3600");
    return res.json({ results });
  } catch (err) {
    const status = err?.name === "AbortError" ? 504 : 502;
    return res.status(status).json({ results: [], error: "Failed to fetch trailer." });
  } finally {
    clearTimeout(timer);
  }
});

app.use((req, res, next) => {
  const entry = ALLOWED_STATIC_FILES.get(req.path);
  if (!entry) {
    return next();
  }
  if (entry.type) {
    res.type(entry.type);
  }
  if (entry.sw) {
    res.setHeader("Service-Worker-Allowed", "/");
  }
  res.setHeader("Cache-Control", "no-store");
  return res.sendFile(path.join(__dirname, entry.file));
});

app.use((req, res) => {
  if (req.method === "GET" && req.accepts("html") && !path.extname(req.path) && !req.path.startsWith("/api/")) {
    return res.sendFile(path.join(__dirname, "index.html"));
  }
  return res.status(404).send("Not Found");
});

app.listen(PORT, HOST, () => {
  console.log(`Daleel server listening on http://${HOST}:${PORT}`);
});
