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

app.get("/api/tmdb/tv/:id", async (req, res) => {
  const id = String(req.params.id || "").trim();
  if (!TMDB_ID_RE.test(id)) {
    return res.status(400).json({ error: "Invalid series ID." });
  }
  await proxyTmdb(
    `/tv/${id}`,
    {
      language: sanitizeLanguage(req.query.language),
      append_to_response: "credits",
    },
    resolveRequestTmdbKey(req),
    res
  );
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
