"""Generate stable, crawlable language URLs from the approved Russian page templates."""
from functools import partial
from html import escape
from html.parser import HTMLParser
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
import xml.etree.ElementTree as ET
from .guide_seo import enhance_guide_page

HERE = Path(__file__).parent
ORIGIN = "https://ymbridge.app"
LOCALES = json.loads((HERE / "locales.json").read_text(encoding="utf-8"))
LANGUAGE_SCRIPT_VERSION = hashlib.sha256((HERE / "language.js").read_bytes()).hexdigest()[:12]
LANGUAGE_STYLE_VERSION = hashlib.sha256((HERE / "language.css").read_bytes()).hexdigest()[:12]
ANALYTICS_SCRIPT_VERSION = hashlib.sha256((HERE / "analytics.js").read_bytes()).hexdigest()[:12]
OG_LOCALES = dict(zip(
    ("de", "en", "es", "fr", "he", "ja", "ko", "pl", "pt-BR", "ro", "ru", "tr", "uk", "zh-CN", "zh-TW"),
    ("de_DE", "en_US", "es_ES", "fr_FR", "he_IL", "ja_JP", "ko_KR", "pl_PL", "pt_BR", "ro_RO", "ru_RU", "tr_TR", "uk_UA", "zh_CN", "zh_TW"),
))
CYRILLIC = re.compile(r"[А-Яа-яЁё]")
ATTRIBUTE = re.compile(r"""(\s+)([^\s=/>]+)(\s*=\s*)(?:"([^"]*)"|'([^']*)'|([^\s>]+))""")
TEXT_ATTRIBUTES = {"alt", "title", "aria-label", "placeholder"}
SITEMAP = "http://www.sitemaps.org/schemas/sitemap/0.9"
XHTML = "http://www.w3.org/1999/xhtml"
STORE_URL = "https://chromewebstore.google.com/detail/cjemkikpabifhldcdkopinpejahljcin"
GA4_MEASUREMENT_ID = os.environ.get("GA4_MEASUREMENT_ID", "").strip()
if GA4_MEASUREMENT_ID and not re.fullmatch(r"G-[A-Z0-9]+", GA4_MEASUREMENT_ID):
    raise ValueError("Invalid GA4 measurement ID")
ANALYTICS_PROVIDER = "Google Analytics 4"
ANALYTICS_COPY = json.loads((HERE / "analytics-consent.json").read_text(encoding="utf-8"))


def localized(route, locale):
    return ("" if locale == "en" else "/" + locale) + route


def store_link(url, locale, *, route):
    dest = urlsplit(url)
    params = dict(parse_qsl(dest.query, keep_blank_values=True))
    # Keep historical guide labels comparable with the legacy site's links.
    # Only use build-time content, never the visitor's URL or identifiers.
    language, _, content = params.get("utm_content", "").partition("_")
    if language not in LOCALES or not re.fullmatch(r"guide-[a-z0-9-]+", content):
        content = route.strip("/").replace("/", "-") or "home"
    params.update(hl=locale, utm_source="ym_bridge_app", utm_medium="referral",
                  utm_campaign="localized_site", utm_content=f"{locale}_{content}")
    return dest._replace(query=urlencode(params)).geturl()


def translate(value, locale, catalogs):
    if locale == "ru":
        return value
    key = " ".join(value.split())
    if not key or (not CYRILLIC.search(key) and key not in catalogs[locale]):
        return value
    try:
        text = catalogs[locale][key]
    except KeyError:
        raise ValueError(f"{locale}: missing translation for {key!r}") from None
    if not text.strip():
        raise ValueError(f"{locale}: empty translation for {key!r}")
    return value[:len(value) - len(value.lstrip())] + text + value[len(value.rstrip()):]


def switcher(locale, error_page=False):
    info = LOCALES[locale]
    options = ['<option value="auto">' + escape(info["auto"]) + '</option>']
    for code, item in LOCALES.items():
        selected = ' selected' if code == locale else ''
        options.append(f'<option lang="{code}" dir="auto" value="{code}"{selected}>{escape(item["name"])}</option>')
    css = "ym-language-picker ym-language-error" if error_page else "ym-language-picker"
    return (f'<label class="{css}"><span aria-hidden="true">{locale.upper()}</span>'
            f'<select data-ym-language aria-label="{escape(info["label"], quote=True)}">'
            + "".join(options) + "</select></label>")


def analytics_text(locale, key):
    return escape(ANALYTICS_COPY[locale][key].replace("{provider}", ANALYTICS_PROVIDER))


def analytics_banner(catalogs, locale):
    policy_url = localized("/privacy-policy/", locale)
    policy_label = escape(translate("Политика конфиденциальности", locale, catalogs))
    return (
        '<aside data-analytics-banner hidden role="region" aria-labelledby="ym-analytics-title">'
        f'<h2 id="ym-analytics-title">{analytics_text(locale, "title")}</h2>'
        f'<p>{analytics_text(locale, "message")} <a href="{policy_url}">{policy_label}</a></p>'
        '<div class="ym-analytics-actions">'
        f'<button type="button" data-analytics-choice="allow">{analytics_text(locale, "allow")}</button>'
        f'<button type="button" data-analytics-choice="decline">{analytics_text(locale, "decline")}</button>'
        '</div></aside>'
    )


def analytics_settings(locale):
    return (f'<button type="button" class="copy-item -p" data-analytics-settings>'
            f'{analytics_text(locale, "settings")}</button>')


def analytics_disclosure(locale):
    return f'<p>{analytics_text(locale, "disclosure")}</p><p>{analytics_settings(locale)}</p>'


def read_catalogs():
    catalogs = {}
    for locale in LOCALES:
        if locale == "ru":
            continue
        merged = {}
        for group in ("help", "marketing", "dynamic"):
            table = HERE / group / (locale + ".json")
            if group == "dynamic" and not table.exists():
                continue
            merged.update(json.loads(table.read_text(encoding="utf-8")))
        catalogs[locale] = merged
    return catalogs


def links(route):
    return [("x-default", ORIGIN + route)] + [
        (code, ORIGIN + localized(route, code)) for code in LOCALES
    ]


def head_links(route, locale):
    tags = [
        f'<link rel="stylesheet" href="/ym-lang/ui.css?v={LANGUAGE_STYLE_VERSION}">',
        f'<meta property="og:locale" content="{OG_LOCALES[locale]}">',
    ]
    if route != "/404/":
        if GA4_MEASUREMENT_ID:
            tags.extend([
                '<link rel="stylesheet" href="/ym-lang/analytics.css">',
                f'<script defer src="/ym-lang/analytics.js?v={ANALYTICS_SCRIPT_VERSION}" data-measurement-id="{GA4_MEASUREMENT_ID}"></script>',
            ])
        url = ORIGIN + localized(route, locale)
        tags.extend([f'<link rel="canonical" href="{url}">', f'<meta property="og:url" content="{url}">'])
        tags += [f'<link rel="alternate" hreflang="{code}" href="{url}">' for code, url in links(route)]
    return "".join(tags)


class Page(HTMLParser):
    """Keep authored SVG, inline scripts and component markup byte-for-byte where possible."""

    def __init__(self, source, route, routes, redirects, catalogs):
        super().__init__(convert_charrefs=True)
        self.parts = []
        self.raw = False
        self.product_heading = False
        self.hero_copy = None
        self.route = route
        self.routes = routes
        self.redirects = redirects
        self.catalogs = catalogs
        self.has_switcher = False
        self.after_privacy_link = False
        self.after_analytics_paragraph = False
        self.feed(source)
        self.close()

    def internal_target(self, value):
        if not value.startswith(("/", ORIGIN + "/")) or value.startswith("//"):
            return None
        parsed = urlsplit(value)
        target = self.redirects.get(parsed.path, parsed.path)
        if target not in self.routes:
            return None
        return lambda locale: urlunsplit(("", "", localized(target, locale), parsed.query, parsed.fragment))

    def start(self, tag, attrs):
        original = self.get_starttag_text()
        attrs = dict(attrs)
        if tag == "html":
            self.parts.append(lambda locale: f'<html lang="{locale}" dir="{"rtl" if locale == "he" else "ltr"}">')
            return
        if tag == "meta" and "charset" in attrs:
            self.parts.append(original)
            self.parts.append(f'<meta name="ym-page" content="{self.route}">')
            self.parts.append(f'<script src="/ym-lang/ui.js?v={LANGUAGE_SCRIPT_VERSION}" '
                              f'data-locales="{" ".join(LOCALES)}"></script>')
            return
        if tag == "meta" and attrs.get("property") in {"og:url", "og:locale", "og:locale:alternate"}:
            return
        if tag == "link" and (attrs.get("rel") == "canonical" or "hreflang" in attrs):
            return
        if tag == "button" and "burger" in (attrs.get("class") or "").split():
            self.parts.append(switcher)
            self.has_switcher = True
        if tag == "span" and "ym-title-product" in (attrs.get("class") or "").split():
            self.product_heading = True
        if tag == "a":
            self.after_privacy_link = (attrs.get("href") == "/privacy-policy/" and
                                       "copy-item" in (attrs.get("class") or "").split())
        if tag in {"script", "style"}:
            self.raw = True
        edits = {}
        for name, value in attrs.items():
            if not value:
                continue
            if (name in TEXT_ATTRIBUTES or (tag == "meta" and name == "content")) and CYRILLIC.search(value):
                edits[name] = lambda locale, text=value: translate(text, locale, self.catalogs)
            elif tag == "a" and name == "href":
                if urlsplit(value)._replace(query="", fragment="").geturl().rstrip("/") == STORE_URL:
                    edits[name] = partial(store_link, value, route=self.route)
                else:
                    destination = self.internal_target(value)
                    if destination:
                        edits[name] = destination
        if not edits:
            self.parts.append(original)
            return
        pos = 0
        for match in ATTRIBUTE.finditer(original):
            key = match[2].lower()
            if key not in edits:
                continue
            self.parts.append(original[pos:match.start()] + match[1] + match[2] + '="')
            self.parts.append(lambda locale, change=edits[key]: escape(change(locale), quote=True))
            self.parts.append('"')
            pos = match.end()
        self.parts.append(original[pos:])
        if tag == "p" and "hero-description" in (attrs.get("class") or "").split() and self.route == "/":
            self.hero_copy = (len(self.parts), attrs["aria-label"])

    handle_starttag = start
    handle_startendtag = start

    def handle_endtag(self, tag):
        if tag == "p" and self.hero_copy:
            start, sentence = self.hero_copy
            russian = "".join(part("ru") if callable(part) else part for part in self.parts[start:])
            del self.parts[start:]
            def description(locale):
                if locale == "ru":
                    return russian
                copy = escape(translate(sentence, locale, self.catalogs), quote=False)
                return f'<span class="ym-copy-line" data-split="lines">{copy}</span>'
            self.parts.append(description)
            self.hero_copy = None
        if tag == "h1":
            self.product_heading = False
        if tag in {"script", "style"}:
            self.raw = False
        if tag == "head":
            self.parts.append(partial(head_links, self.route))
        if tag == "body" and GA4_MEASUREMENT_ID and self.route != "/404/":
            self.parts.append(partial(analytics_banner, self.catalogs))
        if tag == "header" and not self.has_switcher and self.route == "/404/":
            self.parts.append(partial(switcher, error_page=True))
            self.has_switcher = True
        # HTMLParser lowercases closing SVG names. Recover the exact spelling from the input.
        line, column = self.getpos()
        start = self.line_offsets[line - 1] + column
        self.parts.append(self.source[start:self.source.index(">", start) + 1])
        if tag == "a" and self.after_privacy_link:
            if GA4_MEASUREMENT_ID:
                self.parts.extend([" ", analytics_settings])
            self.after_privacy_link = False
        if tag == "p" and self.after_analytics_paragraph:
            if GA4_MEASUREMENT_ID:
                self.parts.append(analytics_disclosure)
            self.after_analytics_paragraph = False

    def feed(self, data):
        self.source = data
        self.line_offsets = [0] + [m.end() for m in re.finditer("\n", data)]
        super().feed(data)

    def handle_data(self, data):
        if self.route == "/privacy-policy/" and data.strip() == "Аналитика и реклама":
            self.after_analytics_paragraph = True
        if self.raw:
            self.parts.append(data)
        elif self.product_heading and data.strip() in {"Яндекс", "Музыка"}:
            brand = {"Яндекс": "Yandex", "Музыка": "Music"}[data.strip()]
            self.parts.append(lambda locale: data if locale == "ru" else brand)
        elif CYRILLIC.search(data) or " ".join(data.split()) in self.catalogs["en"]:
            self.parts.append(lambda locale: escape(translate(data, locale, self.catalogs), quote=False))
        else:
            self.parts.append(escape(data, quote=False))

    def handle_decl(self, decl):
        self.parts.append("<!" + decl + ">")

    def handle_comment(self, data):
        self.parts.append("<!--" + data + "-->")

    def render(self, locale):
        return "".join(part(locale) if callable(part) else part for part in self.parts)


def make_sitemap(site, routes):
    ET.register_namespace("", SITEMAP)
    ET.register_namespace("xhtml", XHTML)
    tree = ET.Element(f"{{{SITEMAP}}}urlset")
    for route in routes:
        for locale in LOCALES:
            entry = ET.SubElement(tree, f"{{{SITEMAP}}}url")
            ET.SubElement(entry, f"{{{SITEMAP}}}loc").text = ORIGIN + localized(route, locale)
            for code, url in links(route):
                ET.SubElement(entry, f"{{{XHTML}}}link", rel="alternate", hreflang=code, href=url)
    ET.ElementTree(tree).write(site / "sitemap.xml", encoding="utf-8", xml_declaration=True)


def generate(site, redirects):
    routes = [urlsplit(node.text).path for node in ET.parse(site / "sitemap.xml").iter(f"{{{SITEMAP}}}loc")]
    all_routes = set(routes) | {"/404/"}
    catalogs = read_catalogs()
    public_assets = site / "ym-lang"
    public_assets.mkdir(exist_ok=True)
    for ext in ("css", "js"):
        shutil.copyfile(HERE / f"language.{ext}", public_assets / f"ui.{ext}")
        if GA4_MEASUREMENT_ID:
            shutil.copyfile(HERE / f"analytics.{ext}", public_assets / f"analytics.{ext}")
    for route in [*routes, "/404/"]:
        relative = route.lstrip("/") + "index.html"
        source = (site / relative).read_text(encoding="utf-8")
        if route == "/404/":
            # The error template has a main area and a home link, but no menu or footer.
            source = re.sub(r'<a class="skip-link" href="#(?:menu|footer)">[^<]*</a>', "", source)
        template = Page(source, route, all_routes, redirects, catalogs)
        for locale in LOCALES:
            path = site / ("" if locale == "en" else locale) / relative
            path.parent.mkdir(parents=True, exist_ok=True)
            path.write_text(enhance_guide_page(template.render(locale), route, locale), encoding="utf-8")
    shutil.copyfile(site / "404/index.html", site / "404.html")
    make_sitemap(site, routes)
    from .site_runtime import install_runtime
    install_runtime(site, catalogs)
