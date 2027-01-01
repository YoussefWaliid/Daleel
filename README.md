# Daleel — Arabic & Egyptian TV Series Guide

**Daleel** (`دليل`) is a fast, dark-themed Arabic (RTL) web catalog for discovering Egyptian and Arab TV series, comparing ratings from **ElCinema**, and optionally enriching posters, synopses, cast lists, and extra titles directly from the **TMDB API** in the browser.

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
- **Origin, Genre, Year & Sort Controls**:
  - Segmented origin switcher (**Egyptian / Arab / All**).
  - Dynamic genre filter bar and release-year dropdown.
  - Sort by rating (highest/lowest) or release year (newest/oldest).
- **Featured Spotlight**: Automatically highlights the highest-rated series in the active scope.
- **Bespoke Typographic Posters**: Displays cinema-grade gradient poster cards whenever an external poster URL is unavailable or fails to load.
- **Optional TMDB Integration**:
  - Fetches high-resolution posters, Arabic overviews, episode counts, cast credits, and ratings directly from the browser.
  - Discovers additional Egyptian & Arab series with local caching (`localStorage`) and batch pagination.
  - Your TMDB API key stays **strictly in your browser** and is never committed or sent to any other server.
- **Automated Data Updates**: Includes a Python scraper (`scripts/fetch_elcinema.py`) wired to a daily **GitHub Actions** workflow to refresh `data.json` automatically.

---

## Recent Fix

- Resolved a startup crash in `app.js` where `state.activeOrigin` and `els.originFilter` were referenced before being initialized, which caused the page to remain stuck on the loading text (`جارٍ تحميل المسلسلات...`).
- Added a clean segmented origin switcher (`Egyptian` / `Arab` / `All`), featured spotlight banner, refined mobile header and controls layout, unboxed metadata typography, and safer image fallback handling.

---

## Project Structure

```text
Daleel/
├── index.html                          # Main Arabic RTL interface and modals
├── style.css                           # Dark cinema theme, layout, and responsive rules
├── app.js                              # Search, filtering, sorting, spotlight, and TMDB integration
├── data.json                           # Local series dataset (seeded with 12 series)
├── server.js                           # Lightweight Express server for local/container hosting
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

1. Create a free account at [themoviedb.org](https://www.themoviedb.org/signup).
2. Navigate to **Settings → API** and generate a **Developer API Key (v3)**.
3. Inside **Daleel**, click **إعدادات TMDB** in the top bar.
4. Enable **تفعيل الدمج مع TMDB**, paste your v3 key, pick your preferred Arabic locale (`ar-EG`, `ar-SA`, or `ar`), and click **حفظ وتحديث العرض**.

> Your TMDB key is stored solely in your browser's `localStorage` and is never uploaded to the repository.

---

## License

Released for personal and educational use. Respect ElCinema's and TMDB's terms of service when fetching data.
