# Daleel — Arabic & Egyptian TV Series & Movies Guide

**Daleel** (`دليل`) is a fast, dark-themed Arabic (RTL) web catalog for discovering Egyptian and Arab TV series and movies, comparing ratings from **ElCinema**, and optionally enriching posters, synopses, cast lists, and extra titles via the **TMDB API**.

It runs both as a zero-build static site on **GitHub Pages** and via a lightweight **Node.js / Express** server (`server.js`).

---

## Preview

> *Visual UI previews showcasing the desktop catalog, mobile browsing experience, series detail modal, and optional TMDB settings dialog.*

### Desktop Catalog
![Daleel Desktop Catalog](docs/screenshots/desktop-catalog.jpg)

### Series Detail Modal & TMDB Settings
| Series Detail Modal | TMDB API Settings |
| :---: | :---: |
| ![Series Detail Modal](docs/screenshots/detail-modal.jpg) | ![TMDB API Settings](docs/screenshots/tmdb-settings.jpg) |

### Mobile View
<p align="center">
  <img src="docs/screenshots/mobile-view.jpg" alt="Daleel Mobile View" width="320" />
</p>

---

## Features

- **Instant Arabic-Aware Search**: Normalizes Arabic diacritics and letter variants (`أ/إ/آ`, `ة/ه`, `ى/ي`) so searching by title, year, country, genre, or cast member works effortlessly.
- **Media Type, Origin, Genre, Year & Sort Controls**:
  - Segmented media-type switcher (**All / TV Series / Movies**).
  - Segmented origin switcher (**Egyptian / Arab / All**).
  - Dynamic genre filter bar and release-year dropdown.
  - Sort by rating (highest/lowest) or release year (newest/oldest).
- **Bespoke Typographic Posters**: Displays cinema-grade gradient poster cards whenever an external poster URL is unavailable or fails to load.
- **Optional TMDB Integration**:
  - Fetches high-resolution posters, Arabic overviews, episode counts, cast credits, and ratings directly from the browser.
  - Discovers additional Egyptian & Arab series with local caching (`localStorage`) and batch pagination.
  - Your TMDB API key stays **strictly in your browser** and is never committed or sent to any other server.
- **Installable PWA**: Includes a Web App Manifest, Service Worker with offline support, PNG/maskable/Apple icons, an in-app install button (plus iOS Safari instructions), and an offline indicator.
- **Automated Data Updates**: Includes a Python scraper (`scripts/fetch_elcinema.py`) wired to a daily **GitHub Actions** workflow to refresh `data.json` automatically.

---

## Recent Fix

- Resolved a startup crash in `app.js` where `state.activeOrigin` and `els.originFilter` were referenced before being initialized, which caused the page to remain stuck on the loading text (`جارٍ تحميل المسلسلات...`).
- Expanded the catalog with Egyptian and Arab movies alongside TV series, added a segmented media-type filter (**All / TV Series / Movies**), added validated server-side `/api/tmdb/*` proxy routes, and made the app installable as a PWA.

---

## Project Structure

```text
Daleel/
├── index.html                          # Main Arabic RTL interface and modals
├── style.css                           # Dark cinema theme, layout, and responsive rules
├── app.js                              # Search, filtering, sorting, spotlight, and TMDB integration
├── data.json                           # Local catalog (678 series + 562 movies with posters & ratings)
├── server.js                           # Express server with validated /api/tmdb/* proxy routes
├── .env.example                        # Placeholder for optional server-side TMDB_API_KEY
├── package.json                        # Node.js scripts and Express dependency
├── scripts/
│   └── fetch_elcinema.py               # Python scraper to refresh data.json from ElCinema
├── requirements.txt                    # Python dependencies for the GitHub Actions scraper
├── .github/workflows/update-data.yml   # Daily/manual GitHub Actions workflow
└── docs/screenshots/                   # UI preview images used in this README
```

---

## Running Locally

### Option 1: Node.js / Express (Recommended)

```bash
npm install
npm start
```

Open `http://localhost:3000` in your browser.

### Option 2: GitHub Pages

1. Go to your repository on GitHub and open **Settings → Pages**.
2. Under **Build and deployment**, choose:
   - **Source**: `Deploy from a branch`
   - **Branch**: `main` and folder `/ (root)`
3. Click **Save** and wait about a minute for your live URL.

---

## Enabling Automatic Data Updates (GitHub Actions)

1. Open **Settings → Actions → General** in your repository.
2. Scroll to **Workflow permissions** and select **Read and write permissions**.
3. Click **Save**.
4. To run the updater manually, open the **Actions** tab, select **Update Series Data from ElCinema**, and click **Run workflow**.

---

## Optional: TMDB API Setup

The catalog already includes **678 series** (428 Egyptian, 250 Arab) and **562 movies** (408 Egyptian, 154 Arab) — **1,240 titles total** with posters and ratings in `data.json`.

To fetch cast details, episode counts, and additional live pages directly from TMDB:

- **Server-side (Recommended for Node.js hosting)**: Set the `TMDB_API_KEY` environment variable (see `.env.example`). `server.js` automatically proxies `/api/tmdb/*` requests so the key stays off the browser.
- **Browser-side (For static GitHub Pages)**: Open **إعدادات TMDB** inside Daleel, enable TMDB integration, paste your v3 key, choose your preferred Arabic locale (`ar-EG`, `ar-SA`, or `ar`), and save. The key is stored only in your browser's `localStorage`.

---

## License

Released for personal and educational use. Respect ElCinema's and TMDB's terms of service when fetching data.
