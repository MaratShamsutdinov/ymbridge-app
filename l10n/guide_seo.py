"""Localize guide previews and links after translating the original page templates."""
from html import escape, unescape
import json
from pathlib import Path
import re
from urllib.parse import urljoin

COPY = json.loads(Path(__file__).with_name("guide-seo.json").read_text(encoding="utf-8"))
RELATED = {
    "/scrobbling/": "install-lastfm",
    "/features/": "obs-now-playing",
    "/music-radio/": "keyboard-shortcuts",
    "/player-modes/": "keyboard-shortcuts",
}


def _guide_link(html, slug, locale):
    # Keep the new link outside the paragraph animated by SplitText.
    prefix = "" if locale == "en" else f"/{locale}"
    label = escape(COPY[locale][slug]["title"])
    arrow = "←" if locale == "he" else "→"
    link = (f'<a class="ym-guide-link -p" href="{prefix}/guides/{slug}/">{label} '
            f'<span aria-hidden="true">{arrow}</span></a>')
    html, count = re.subn(r'<div class="rich-text"[^>]*>\s*<p\b.*?</p>',
                          lambda m: m[0] + link, html, count=1, flags=re.S)
    if not count:
        raise ValueError(f"Missing statement for {locale} {slug}")
    return html


def _guide_meta(html, copy):
    title = escape(copy["title"] + " — YM Bridge")
    description = escape(copy["description"])
    head, body = html.split("</head>", 1)
    head = re.sub(r"<title>[^<]+</title>", lambda m: f"<title>{title}</title>", head)
    head = re.sub(
        r'(<meta (?:name|property)="(?:og:|twitter:)?(title|description)" content=")[^"]*"',
        lambda m: m[1] + (title if m[2] == "title" else description) + '"', head,
    )
    return head + "</head>" + body


def enhance_guide_page(html, route, locale):
    if route in RELATED:
        return _guide_link(html, RELATED[route], locale)
    if not route.startswith("/guides/"):
        return html

    if route == "/guides/":
        # These instructions are not specific to the release named in the older source.
        html = html.replace(" בגרסה 1.0.35.4", "").replace(" 1.0.35.4", "")
    else:
        slug = route.removeprefix("/guides/").rstrip("/")
        if slug in COPY[locale]:
            html = _guide_meta(html, COPY[locale][slug])

    nav = re.search(r'<nav class="ym-help-trail"[^>]*>(.*?)</nav>', html, re.S)
    title = re.search(r'<h1 id="ym-help-title">([^<]+)</h1>', html)
    canonical = re.search(r'<link rel="canonical" href="([^"]+)">', html)
    if not (nav and title and canonical):
        raise ValueError(f"Missing visible guide navigation, title or canonical for {locale} {route}")

    url = unescape(canonical[1])
    trail = re.findall(r'<a href="([^"]+)">([^<]+)</a>', nav[1])
    trail.append((url, title[1]))
    data = {
        "@context": "https://schema.org",
        "@type": "BreadcrumbList",
        "itemListElement": [
            {"@type": "ListItem", "position": position, "name": unescape(label).strip(),
             "item": urljoin(url, unescape(href))}
            for position, (href, label) in enumerate(trail, 1)
        ],
    }
    payload = json.dumps(data, ensure_ascii=False, separators=(",", ":")).replace("<", "\\u003c")
    return html.replace("</head>", f'<script type="application/ld+json">{payload}</script></head>', 1)
