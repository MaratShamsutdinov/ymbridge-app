import json
import re
import unittest
from html import unescape
from pathlib import Path

from l10n.generate import LOCALES, ORIGIN, Page, localized, read_catalogs
from l10n.guide_seo import COPY, RELATED, enhance_guide_page


ROOT = Path(__file__).resolve().parents[1]


class GuideTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        site = ROOT / "site"
        catalogs = read_catalogs()
        redirects = json.loads((ROOT / "redirects.json").read_text(encoding="utf-8"))
        templates = {"/" + path.relative_to(site).as_posix().removesuffix("index.html"): path
                     for path in site.rglob("index.html")}
        cls.pages = {
            route: Page(path.read_text(encoding="utf-8"), route, set(templates), redirects, catalogs)
            for route, path in templates.items() if route.startswith("/guides/") or route in RELATED
        }

    def test_guide_previews_and_trails(self):
        self.assertEqual(set(COPY), set(LOCALES))
        for locale in LOCALES:
            titles, descriptions = set(), set()
            for route, page in self.pages.items():
                if not route.startswith("/guides/"):
                    continue
                with self.subTest(route=route, locale=locale):
                    html = enhance_guide_page(page.render(locale), route, locale)
                    self.assertNotIn("1.0.35.4", html)
                    title = unescape(re.search(r"<title>(.*?)</title>", html)[1])
                    self.assertNotIn(title, titles)
                    titles.add(title)
                    meta = {name: unescape(value) for name, value in re.findall(
                        r'<meta (?:name|property)="([^"]+)" content="([^"]*)"', html)}
                    self.assertNotIn(meta["description"], descriptions)
                    descriptions.add(meta["description"])
                    for prefix in ("og:", "twitter:"):
                        self.assertEqual(meta[prefix + "title"], title)
                        self.assertEqual(meta[prefix + "description"], meta["description"])
                    slug = route.removeprefix("/guides/").rstrip("/")
                    if slug in COPY[locale]:
                        copy = COPY[locale][slug]
                        self.assertEqual(title, copy["title"] + " — YM Bridge")
                        self.assertEqual(meta["description"], copy["description"])
                    trail = json.loads(re.search(
                        r'<script type="application/ld\+json">(.*?)</script>', html)[1])
                    self.assertEqual(trail["@type"], "BreadcrumbList")
                    routes = ["/", "/guides/"] + ([route] if slug else [])
                    self.assertEqual([(item["position"], item["item"]) for item in trail["itemListElement"]],
                                     [(i, ORIGIN + localized(path, locale)) for i, path in enumerate(routes, 1)])
                    self.assertEqual(trail["itemListElement"][-1]["name"],
                                     unescape(re.search(r'<h1 id="ym-help-title">(.*?)</h1>', html)[1]))

    def test_statement_links_to_local_guides(self):
        for route, slug in RELATED.items():
            target = f"/guides/{slug}/"
            self.assertIn(target, self.pages)
            for locale in LOCALES:
                with self.subTest(route=route, locale=locale):
                    html = enhance_guide_page(self.pages[route].render(locale), route, locale)
                    hits = re.findall(r'</p><a class="ym-guide-link -p" href="([^"]+)">([^<]+)', html)
                    self.assertEqual(len(hits), 1)
                    self.assertEqual(hits[0][0], localized(target, locale))
                    self.assertEqual(unescape(hits[0][1].strip()), COPY[locale][slug]["title"])
