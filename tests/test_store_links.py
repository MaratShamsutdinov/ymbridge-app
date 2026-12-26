import json
import unittest
from html.parser import HTMLParser
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

from l10n.generate import LOCALES, Page, STORE_URL, read_catalogs, store_link


ROOT = Path(__file__).resolve().parents[1]


class StoreLinks(HTMLParser):
    def __init__(self, html):
        super().__init__()
        self.urls = []
        self.feed(html)

    def handle_starttag(self, tag, attrs):
        if tag != "a":
            return
        url = urlsplit(dict(attrs).get("href") or "")
        if url.hostname == "chromewebstore.google.com" and url.path.rstrip("/").endswith(STORE_URL.split("/")[-1]):
            self.urls.append(url)


class AttributionTests(unittest.TestCase):
    def test_all_authored_install_links_get_the_correct_domain_locale_and_page(self):
        catalogs = read_catalogs()
        redirects = json.loads((ROOT / "redirects.json").read_text(encoding="utf-8"))
        templates = {"/" + path.relative_to(ROOT / "site").as_posix().removesuffix("index.html"): path
                     for path in (ROOT / "site").rglob("index.html")}
        seen = set()
        for route, path in templates.items():
            source = path.read_text(encoding="utf-8")
            inputs = StoreLinks(source).urls
            if not inputs:
                continue
            seen.add(route)
            page = Page(source, route, set(templates), redirects, catalogs)
            for locale in LOCALES:
                with self.subTest(page=route, locale=locale):
                    urls = StoreLinks(page.render(locale)).urls
                    self.assertEqual(len(urls), len(inputs))
                    for original, link in zip(inputs, urls):
                        content = parse_qs(original.query).get("utm_content", [""])[0]
                        suffix = content.removeprefix("ru_") or route.strip("/").replace("/", "-") or "home"
                        params = parse_qs(link.query)
                        self.assertEqual(params["hl"], [locale])
                        self.assertEqual(params["utm_source"], ["ym_bridge_app"])
                        self.assertEqual(params["utm_medium"], ["referral"])
                        self.assertEqual(params["utm_campaign"], ["localized_site"])
                        self.assertEqual(params["utm_content"], [f"{locale}_{suffix}"])
        self.assertTrue({"/", "/support/", "/guides/keyboard-shortcuts/", "/guides/obs-now-playing/"} <= seen)

    def test_repeated_builds_and_region_codes(self):
        link = STORE_URL + "?hl=ru&utm_source=ym_bridge_site&utm_content=ru_guide-obs#details"
        def build(url):
            return store_link(url, "pt-BR", route="/guides/obs-now-playing/")
        once = build(link)
        self.assertEqual(once, build(once))
        self.assertEqual(urlsplit(once).fragment, "details")
        self.assertEqual(parse_qs(urlsplit(once).query)["utm_content"], ["pt-BR_guide-obs"])
