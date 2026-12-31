#!/usr/bin/env python3
"""
سكربت سحب قائمة المسلسلات العربية والمصرية وتقييماتها من موقع ElCinema
وتحديث ملف data.json تلقائياً (يعمل محلياً أو عبر GitHub Actions).

في حال تغيّر تصميم موقع ElCinema مستقبلاً، عدّل الـ CSS Selectors
داخل قاموس SELECTORS أدناه فقط.
"""

from __future__ import annotations

import argparse
import json
import random
import re
import sys
import time
from datetime import datetime, timezone
from pathlib import Path
from typing import Any
from urllib.parse import urljoin

import requests
from bs4 import BeautifulSoup

BASE_URL = "https://elcinema.com"

# روابط صفحات القوائم التي سيبدأ منها السكربت (يمكنك إضافة أو تعديل الروابط)
LISTING_URLS = [
    f"{BASE_URL}/index/work/country/eg/type/tv/",  # مسلسلات مصرية
    f"{BASE_URL}/index/work/type/tv/",             # مسلسلات عربية عامة
]

# قائمة User-Agent يتم التبديل بينها عشوائياً لتقليل احتمالية الحظر المؤقت
USER_AGENTS = [
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Firefox/132.0",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:131.0) Gecko/20100101 Firefox/131.0",
]

# ==============================================================================
# CSS Selectors — عدّل هنا في حال تغيّر تصميم موقع سينما كوم (ElCinema)
# ==============================================================================
SELECTORS = {
    # --- صفحة قائمة المسلسلات ---
    # رابط البطاقة المؤدي إلى صفحة العمل (/work/1234567/)
    "listing_links": "a[href*='/work/']",

    # --- صفحة تفاصيل المسلسل ---
    # عنوان المسلسل الرئيسي (غالباً داخل h1 أو span داخل h1)
    "title": "h1 span[dir='rtl'], h1 .left, h1",
    # البوستر الرئيسي للمسلسل
    "poster": ".panel img[src*='elcinema'], .work-poster img, img.lazy-loaded",
    # التقييم (من 10)
    "rating": ".stars-orange-box, .legend .fa-star + span, [itemprop='ratingValue']",
    # عدد الأصوات (اختياري)
    "votes": "[itemprop='ratingCount']",
    # نبذة القصة
    "synopsis": ".panel p[class*='truncate'], .story, [itemprop='description']",
    # روابط التصنيفات (دراما، كوميدي، أكشن...)
    "genres": "a[href*='/index/work/genre/']",
    # روابط أسماء الأبطال وطاقم العمل
    "cast": "a[href*='/person/']",
    # روابط الدول (مصر، سوريا، لبنان...)
    "country": "a[href*='/index/work/country/']",
}
# ==============================================================================

WORK_URL_RE = re.compile(r"^/work/(\d+)/?$")
YEAR_RE = re.compile(r"\b(19[5-9]\d|20[0-3]\d)\b")
RATING_RE = re.compile(r"\b(\d{1,2}(?:\.\d{1,2})?)\b")
EPISODES_RE = re.compile(r"(\d{1,3})\s*حلق(?:ة|ات)")


def build_session() -> requests.Session:
    session = requests.Session()
    session.headers.update(
        {
            "User-Agent": random.choice(USER_AGENTS),
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "ar,en-US;q=0.8,en;q=0.6",
            "Connection": "keep-alive",
        }
    )
    return session


def fetch_html(
    session: requests.Session,
    url: str,
    retries: int = 3,
    timeout: int = 20,
) -> str | None:
    """جلب HTML مع إعادة المحاولة وتغيير الـ User-Agent عند حدوث خطأ."""
    for attempt in range(1, retries + 1):
        try:
            session.headers["User-Agent"] = random.choice(USER_AGENTS)
            resp = session.get(url, timeout=timeout)
            if resp.status_code == 200:
                resp.encoding = resp.apparent_encoding or "utf-8"
                return resp.text
            print(f"[تحذير] الحالة {resp.status_code} للرابط: {url} (محاولة {attempt}/{retries})")
        except requests.RequestException as exc:
            print(f"[خطأ اتصال] {url}: {exc} (محاولة {attempt}/{retries})")

        if attempt < retries:
            sleep_sec = 2 * attempt + random.uniform(0.4, 1.4)
            time.sleep(sleep_sec)

    return None


def clean_text(text: str | None) -> str:
    if not text:
        return ""
    return re.sub(r"\s+", " ", text).strip()


def extract_first_text(soup: BeautifulSoup, selector_list: str) -> str:
    for selector in [s.strip() for s in selector_list.split(",")]:
        node = soup.select_one(selector)
        if node:
            val = clean_text(node.get_text(" ", strip=True))
            if val:
                return val
    return ""


def discover_work_urls(session: requests.Session, max_items: int) -> list[str]:
    """جمع روابط صفحات المسلسلات الفريدة من صفحات القوائم."""
    seen: set[str] = set()
    urls: list[str] = []

    for list_url in LISTING_URLS:
        html = fetch_html(session, list_url)
        if not html:
            continue

        soup = BeautifulSoup(html, "html.parser")
        for anchor in soup.select(SELECTORS["listing_links"]):
            href = (anchor.get("href") or "").split("?")[0].split("#")[0]
            if not WORK_URL_RE.match(href):
                continue
            full_url = urljoin(BASE_URL, href.rstrip("/") + "/")
            if full_url not in seen:
                seen.add(full_url)
                urls.append(full_url)
                if len(urls) >= max_items:
                    return urls

        # فاصل بسيط بين الطلبات احتراماً للخادم
        time.sleep(random.uniform(1.0, 2.0))

    return urls


def parse_rating(soup: BeautifulSoup) -> float:
    raw = extract_first_text(soup, SELECTORS["rating"])
    match = RATING_RE.search(raw)
    if match:
        val = float(match.group(1))
        if 0.0 < val <= 10.0:
            return round(val, 1)
    return 0.0


def parse_work_page(html: str, url: str) -> dict[str, Any] | None:
    """استخراج بيانات مسلسل واحد من صفحة التفاصيل على ElCinema."""
    soup = BeautifulSoup(html, "html.parser")

    raw_title = extract_first_text(soup, SELECTORS["title"])
    # إزالة السنة من العنوان إذا كانت ملتصقة به مثل: "مسلسل (2024)"
    title = clean_text(re.sub(r"\(\s*\d{4}\s*\)", "", raw_title))
    if not title:
        return None

    page_text = soup.get_text(" ", strip=True)

    # استخراج السنة من العنوان أولاً، ثم من محتوى الصفحة كبديل
    year_match = YEAR_RE.search(raw_title) or YEAR_RE.search(page_text[:1200])
    year = int(year_match.group(1)) if year_match else None

    # استخراج عدد الحلقات
    ep_match = EPISODES_RE.search(page_text)
    episodes = int(ep_match.group(1)) if ep_match else None

    # استخراج البوستر (مع دعم lazy-loading عبر data-src)
    poster = ""
    poster_el = soup.select_one(SELECTORS["poster"])
    if poster_el:
        src = poster_el.get("data-src") or poster_el.get("src") or ""
        if src.startswith("http"):
            poster = src
        elif src.startswith("//"):
            poster = f"https:{src}"

    # استخراج التصنيفات بدون تكرار
    genres: list[str] = []
    for node in soup.select(SELECTORS["genres"]):
        g = clean_text(node.get_text())
        if g and g not in genres:
            genres.append(g)

    # استخراج أبرز الأبطال (حتى 8 أسماء بدون تكرار)
    cast: list[str] = []
    for node in soup.select(SELECTORS["cast"]):
        name = clean_text(node.get_text())
        if name and len(name) > 2 and name not in cast:
            cast.append(name)
            if len(cast) >= 8:
                break

    country = extract_first_text(soup, SELECTORS["country"])
    synopsis = extract_first_text(soup, SELECTORS["synopsis"])
    rating = parse_rating(soup)

    votes_raw = extract_first_text(soup, SELECTORS["votes"])
    votes_digits = re.sub(r"[^\d]", "", votes_raw)
    votes = int(votes_digits) if votes_digits else 0

    work_id_match = WORK_URL_RE.search(url.replace(BASE_URL, ""))
    work_id = f"elcinema-{work_id_match.group(1)}" if work_id_match else title

    return {
        "id": work_id,
        "title": title,
        "original_title": "",
        "year": year,
        "country": country,
        "rating": rating,
        "rating_source": "ElCinema",
        "votes": votes,
        "genres": genres[:4] or ["دراما"],
        "episodes": episodes,
        "synopsis": synopsis,
        "cast": cast,
        "poster": poster,
        "elcinema_url": url,
    }


def load_existing_data(output_path: Path) -> dict[str, Any]:
    if not output_path.exists():
        return {"last_updated": "", "source": "ElCinema", "series": []}
    try:
        return json.loads(output_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return {"last_updated": "", "source": "ElCinema", "series": []}


def save_data(output_path: Path, payload: dict[str, Any]) -> None:
    output_path.write_text(
        json.dumps(payload, ensure_ascii=False, indent=2) + "\n",
        encoding="utf-8",
    )


def main() -> int:
    parser = argparse.ArgumentParser(description="Fetch Egyptian/Arabic TV series from ElCinema.")
    parser.add_argument("--output", default="data.json", help="مسار ملف الإخراج JSON")
    parser.add_argument("--max-items", type=int, default=24, help="أقصى عدد مسلسلات لسحبها")
    args = parser.parse_args()

    output_path = Path(args.output)
    existing = load_existing_data(output_path)

    session = build_session()
    print(f"بدء سحب حتى {args.max_items} مسلسل من ElCinema...")
    work_urls = discover_work_urls(session, max_items=args.max_items)

    if not work_urls:
        print("[تنبيه] لم يتم العثور على روابط مسلسلات (ربما بسبب حظر مؤقت أو تغير الـ Selectors).")
        print("سيتم الإبقاء على بيانات data.json الحالية بدون حذف.")
        return 0

    fetched_series: list[dict[str, Any]] = []
    for idx, url in enumerate(work_urls, start=1):
        print(f"({idx}/{len(work_urls)}) جارٍ سحب: {url}")
        html = fetch_html(session, url)
        if not html:
            continue
        item = parse_work_page(html, url)
        if item:
            fetched_series.append(item)
        time.sleep(random.uniform(1.0, 2.2))

    if not fetched_series:
        print("[تنبيه] تعذّر استخراج بيانات صالحة من الصفحات. سيتم الإبقاء على data.json الحالي.")
        return 0

    # دمج البيانات الجديدة مع السابقة (الأولوية للبيانات الأحدث حسب elcinema_url)
    by_url: dict[str, dict[str, Any]] = {}
    for prev in existing.get("series", []):
        key = prev.get("elcinema_url") or prev.get("id") or prev.get("title")
        if key:
            by_url[key] = prev

    for new_item in fetched_series:
        key = new_item.get("elcinema_url") or new_item.get("id")
        if key in by_url:
            merged = {**by_url[key], **{k: v for k, v in new_item.items() if v not in ("", None, [], 0)}}
            by_url[key] = merged
        else:
            by_url[key] = new_item

    merged_list = sorted(
        by_url.values(),
        key=lambda x: (float(x.get("rating") or 0), int(x.get("year") or 0)),
        reverse=True,
    )

    payload = {
        "last_updated": datetime.now(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"),
        "source": "ElCinema",
        "series": merged_list,
    }
    save_data(output_path, payload)
    print(f"تم تحديث {output_path} بنجاح — إجمالي المسلسلات: {len(merged_list)}.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
