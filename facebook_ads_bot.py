import argparse
import csv
import json
import re
import time
from collections.abc import Iterable
from datetime import UTC, datetime
from pathlib import Path
from typing import Any
from urllib.parse import quote_plus


DEFAULT_KEYWORDS = [
    "plumbing",
    "plumber",
    "emergency plumber",
    "hvac",
    "air conditioning",
    "heating and cooling",
]


def slugify(value: str) -> str:
    value = value.strip().lower()
    value = re.sub(r"[^a-z0-9]+", "-", value)
    return value.strip("-") or "keyword"


def load_keywords(keyword: str | None, keywords_file: str | None) -> list[str]:
    loaded: list[str] = []
    if keyword:
        loaded.append(keyword.strip())
    if keywords_file:
        for line in Path(keywords_file).read_text(encoding="utf-8").splitlines():
            cleaned = line.strip()
            if cleaned and not cleaned.startswith("#"):
                loaded.append(cleaned)
    if not loaded:
        loaded.extend(DEFAULT_KEYWORDS)
    return list(dict.fromkeys(loaded))


def ensure_dir(path: Path) -> Path:
    path.mkdir(parents=True, exist_ok=True)
    return path


def recursive_find_ads(value: Any) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []
    if isinstance(value, dict):
        if "ad_archive_id" in value or "adArchiveID" in value:
            found.append(value)
        for nested in value.values():
            found.extend(recursive_find_ads(nested))
    elif isinstance(value, list):
        for item in value:
            found.extend(recursive_find_ads(item))
    return found


def parse_json_file(path: Path) -> list[dict[str, Any]]:
    text = path.read_text(encoding="utf-8-sig")
    stripped = text.strip()
    if not stripped:
        return []
    if stripped.startswith("["):
        data = json.loads(stripped)
        return [item for item in data if isinstance(item, dict)]

    records: list[dict[str, Any]] = []
    for line in stripped.splitlines():
        line = line.strip()
        if not line:
            continue
        item = json.loads(line)
        if isinstance(item, dict):
            records.append(item)
    return records


def safe_join(values: Any) -> str:
    if values is None:
        return ""
    if isinstance(values, str):
        return values
    if isinstance(values, Iterable):
        return " | ".join(str(item) for item in values if item not in (None, ""))
    return str(values)


def ts_to_iso(value: Any) -> str:
    if value in (None, ""):
        return ""
    try:
        return datetime.fromtimestamp(int(value), UTC).isoformat()
    except (ValueError, TypeError, OSError):
        return str(value)


def normalize_record(record: dict[str, Any], keyword: str = "") -> dict[str, Any]:
    snapshot = record.get("snapshot") or {}
    cards = snapshot.get("cards") or []
    first_card = cards[0] if cards and isinstance(cards[0], dict) else {}
    page_info = record.get("pageInfo") or {}
    countries = record.get("targeted_or_reached_countries") or []
    platforms = record.get("publisher_platform") or []
    categories = record.get("categories") or []
    impressions = record.get("impressions_with_index") or {}

    return {
        "search_keyword": keyword,
        "ad_archive_id": record.get("ad_archive_id", ""),
        "ad_library_url": record.get("ad_library_url", ""),
        "page_id": record.get("page_id", snapshot.get("page_id", "")),
        "page_name": record.get("page_name", snapshot.get("page_name", "")),
        "page_profile_uri": snapshot.get("page_profile_uri", ""),
        "page_categories": safe_join(snapshot.get("page_categories")),
        "page_like_count": snapshot.get("page_like_count", ""),
        "is_active": record.get("is_active", ""),
        "categories": safe_join(categories),
        "publisher_platform": safe_join(platforms),
        "targeted_or_reached_countries": safe_join(countries),
        "start_date": ts_to_iso(record.get("start_date")),
        "end_date": ts_to_iso(record.get("end_date")),
        "start_date_formatted": record.get("start_date_formatted", ""),
        "end_date_formatted": record.get("end_date_formatted", ""),
        "cta_text": snapshot.get("cta_text", ""),
        "cta_type": snapshot.get("cta_type", ""),
        "display_format": snapshot.get("display_format", ""),
        "body_text": (snapshot.get("body") or {}).get("text", ""),
        "title": snapshot.get("title", ""),
        "caption": snapshot.get("caption", ""),
        "link_description": snapshot.get("link_description", ""),
        "link_url": snapshot.get("link_url", ""),
        "cards_count": len(cards),
        "card_1_title": first_card.get("title", ""),
        "card_1_body": first_card.get("body", ""),
        "card_1_caption": first_card.get("caption", ""),
        "card_1_link_url": first_card.get("link_url", ""),
        "card_1_cta_text": first_card.get("cta_text", ""),
        "card_1_original_image_url": first_card.get("original_image_url", ""),
        "card_1_resized_image_url": first_card.get("resized_image_url", ""),
        "card_1_video_hd_url": first_card.get("video_hd_url", ""),
        "card_1_video_sd_url": first_card.get("video_sd_url", ""),
        "contains_sensitive_content": record.get("contains_sensitive_content", ""),
        "contains_digital_created_media": record.get("contains_digital_created_media", ""),
        "impressions_index": impressions.get("impressions_index", ""),
        "impressions_text": impressions.get("impressions_text", ""),
        "ads_count": record.get("ads_count", ""),
        "position": record.get("position", ""),
        "page_creation_date": page_info.get("creation_date", ""),
        "page_ad_status": page_info.get("ad_status", ""),
        "source_url": record.get("url", ""),
        "raw_json": json.dumps(record, ensure_ascii=False),
    }


def export_records_to_csv(records: list[dict[str, Any]], csv_path: Path) -> None:
    rows = [normalize_record(record, record.get("_search_keyword", "")) for record in records]
    fieldnames = list(rows[0].keys()) if rows else list(normalize_record({}).keys())
    with csv_path.open("w", encoding="utf-8-sig", newline="") as handle:
        writer = csv.DictWriter(handle, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(rows)


def save_json(records: list[dict[str, Any]], path: Path) -> None:
    path.write_text(json.dumps(records, ensure_ascii=False, indent=2), encoding="utf-8")


def annotate_records(records: list[dict[str, Any]], keyword: str) -> list[dict[str, Any]]:
    annotated: list[dict[str, Any]] = []
    for record in records:
        cloned = dict(record)
        cloned["_search_keyword"] = keyword
        annotated.append(cloned)
    return annotated


def extract_dom_ads(page: Any, keyword: str) -> list[dict[str, Any]]:
    buttons = page.get_by_text("See ad details")
    records: dict[str, dict[str, Any]] = {}

    for index in range(buttons.count()):
        button = buttons.nth(index)
        try:
            payload = button.evaluate(
                """
                el => {
                  let node = el;
                  let chosen = el.parentElement || el;
                  for (let i = 0; i < 12 && node; i += 1) {
                    node = node.parentElement;
                    if (!node) break;
                    const text = (node.innerText || '').trim();
                    const matches = (text.match(/Library ID:/g) || []).length;
                    if (matches === 1 && text.includes('Sponsored')) {
                      chosen = node;
                      break;
                    }
                  }
                  const text = (chosen.innerText || '').trim();
                  const anchors = Array.from(chosen.querySelectorAll('a'))
                    .map(a => a.href)
                    .filter(Boolean);
                  const images = Array.from(chosen.querySelectorAll('img'))
                    .map(img => img.src)
                    .filter(Boolean);
                  return { text, anchors, images };
                }
                """
            )
        except Exception:
            continue

        text = re.sub(r"\s+", " ", payload.get("text", "")).strip()
        if not text:
            continue

        library_match = re.search(r"Library ID:\s*(\d+)", text)
        ad_id = library_match.group(1) if library_match else f"dom-{index + 1}"
        sponsored_match = re.search(r"See ad details\s+(.+?)\s+Sponsored\s+", text)
        date_match = re.search(
            r"(\d{1,2}\s+[A-Za-z]{3}\s+\d{4}\s*-\s*\d{1,2}\s+[A-Za-z]{3}\s+\d{4})",
            text,
        )
        status = "Unknown"
        if text.startswith("Active "):
            status = "Active"
        elif text.startswith("Inactive "):
            status = "Inactive"

        records[ad_id] = {
            "ad_archive_id": ad_id,
            "ad_library_url": f"https://www.facebook.com/ads/library/?id={ad_id}",
            "page_name": sponsored_match.group(1).strip() if sponsored_match else "",
            "is_active": status == "Active",
            "start_date_formatted": date_match.group(1).split(" - ")[0] if date_match else "",
            "end_date_formatted": date_match.group(1).split(" - ")[1] if date_match else "",
            "publisher_platform": [],
            "targeted_or_reached_countries": [page.url.split("country=")[1][:2]] if "country=" in page.url else [],
            "categories": ["DOM_FALLBACK"],
            "snapshot": {
                "page_name": sponsored_match.group(1).strip() if sponsored_match else "",
                "body": {"text": text},
                "cards": [
                    {
                        "title": "",
                        "body": text,
                        "link_url": payload.get("anchors", [""])[0] if payload.get("anchors") else "",
                        "original_image_url": payload.get("images", [""])[0] if payload.get("images") else "",
                    }
                ],
            },
            "ads_count": 1,
            "position": index + 1,
            "url": payload.get("anchors", [""])[0] if payload.get("anchors") else "",
        }

    return annotate_records(list(records.values()), keyword)


def scrape_keyword(
    keyword: str,
    country: str,
    max_scrolls: int,
    scroll_wait_ms: int,
    headless: bool,
) -> list[dict[str, Any]]:
    from playwright.sync_api import sync_playwright

    captured: dict[str, dict[str, Any]] = {}
    url = (
        "https://www.facebook.com/ads/library/"
        f"?active_status=all&ad_type=all&country={quote_plus(country)}"
        f"&is_targeted_country=false&media_type=all&q={quote_plus(keyword)}"
        "&search_type=keyword_unordered"
    )

    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(headless=headless)
        context = browser.new_context(locale="en-AU")
        page = context.new_page()

        def handle_response(response: Any) -> None:
            content_type = response.headers.get("content-type", "")
            if "json" not in content_type:
                return
            try:
                payload = response.json()
            except Exception:
                return
            for ad in recursive_find_ads(payload):
                ad_id = ad.get("ad_archive_id") or ad.get("adArchiveID")
                if ad_id:
                    captured[str(ad_id)] = ad

        page.on("response", handle_response)
        page.goto(url, wait_until="networkidle", timeout=120_000)

        for _ in range(max_scrolls):
            page.mouse.wheel(0, 6_000)
            page.wait_for_timeout(scroll_wait_ms)

        page.wait_for_timeout(2_000)
        if not captured:
            dom_records = extract_dom_ads(page, keyword)
            browser.close()
            return dom_records
        browser.close()

    return annotate_records(list(captured.values()), keyword)


def scrape_command(args: argparse.Namespace) -> int:
    out_dir = ensure_dir(Path(args.output_dir))
    raw_dir = ensure_dir(out_dir / "raw")
    csv_dir = ensure_dir(out_dir / "csv")
    keywords = load_keywords(args.keyword, args.keywords_file)
    all_records: list[dict[str, Any]] = []

    for keyword in keywords:
        started = time.time()
        records = scrape_keyword(
            keyword=keyword,
            country=args.country,
            max_scrolls=args.max_scrolls,
            scroll_wait_ms=args.scroll_wait_ms,
            headless=not args.headed,
        )
        all_records.extend(records)
        save_json(records, raw_dir / f"{slugify(keyword)}.json")
        print(f"[ok] {keyword}: {len(records)} ads in {time.time() - started:.1f}s")

    save_json(all_records, raw_dir / "all_ads.json")
    export_records_to_csv(all_records, csv_dir / "all_ads.csv")
    print(f"[done] exported {len(all_records)} ads to {csv_dir / 'all_ads.csv'}")
    return 0


def json_to_csv_command(args: argparse.Namespace) -> int:
    input_path = Path(args.input)
    out_dir = ensure_dir(Path(args.output_dir))
    csv_dir = ensure_dir(out_dir / "csv")
    records = parse_json_file(input_path)

    keyword = args.keyword or input_path.stem
    annotated = annotate_records(records, keyword)
    export_records_to_csv(annotated, csv_dir / f"{input_path.stem}.csv")
    print(f"[done] exported {len(annotated)} ads to {csv_dir / f'{input_path.stem}.csv'}")
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        description="Scrape Facebook Ads Library search results and export them to CSV."
    )
    subparsers = parser.add_subparsers(dest="command", required=True)

    scrape_parser = subparsers.add_parser("scrape", help="Scrape ads for one or more keywords.")
    scrape_parser.add_argument("--country", default="AU", help="Ads Library country code. Default: AU")
    scrape_parser.add_argument("--keyword", help="Single search keyword.")
    scrape_parser.add_argument("--keywords-file", help="Text file with one keyword per line.")
    scrape_parser.add_argument("--output-dir", default="output", help="Base output directory.")
    scrape_parser.add_argument("--max-scrolls", type=int, default=20, help="How many scrolls to perform.")
    scrape_parser.add_argument(
        "--scroll-wait-ms",
        type=int,
        default=2500,
        help="Wait time between scrolls in milliseconds.",
    )
    scrape_parser.add_argument("--headed", action="store_true", help="Run with a visible browser.")
    scrape_parser.set_defaults(func=scrape_command)

    convert_parser = subparsers.add_parser(
        "json-to-csv",
        help="Convert an existing JSON export into a flattened CSV.",
    )
    convert_parser.add_argument("--input", required=True, help="Path to a JSON or NDJSON file.")
    convert_parser.add_argument("--output-dir", default="output", help="Base output directory.")
    convert_parser.add_argument("--keyword", help="Optional keyword label for the exported rows.")
    convert_parser.set_defaults(func=json_to_csv_command)
    return parser


def main() -> int:
    parser = build_parser()
    args = parser.parse_args()
    return args.func(args)


if __name__ == "__main__":
    raise SystemExit(main())
