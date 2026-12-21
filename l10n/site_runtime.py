"""Localize resources that are read after the initial HTML response."""

import hashlib
import json
from pathlib import Path
import re
from xml.sax.saxutils import escape


STATION = "ym-assets/station-v3/station.json"
BADGE = "ym-assets/playback/icons/playback-badge.svg"
MANIFEST = "ym-assets/brand/icons/site.webmanifest"
OPEN_MENU = "Открыть меню"
CLOSE_MENU = "Закрыть меню"
CYRILLIC = re.compile("[А-Яа-яЁё]")


def translated(value, locale, catalog):
    if locale == "ru" or not CYRILLIC.search(value):
        return value
    result = catalog.get(" ".join(value.split()))
    if not result:
        raise ValueError(f"{locale}: missing dynamic translation for {value!r}")
    return result


def emit(site, relative, variant, content):
    """Keep relative imports and manifest icon URLs working in generated assets."""
    data = content.encode("utf-8")
    digest = hashlib.sha256(data).hexdigest()[:12]
    original = Path(relative)
    path = original.with_name(f"{original.stem}.{variant}.{digest}{original.suffix}")
    (site / path).write_bytes(data)
    return "/" + path.as_posix()


def dumps(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"))


def patch_text(text, old, new, count=1):
    if text.count(old) != count:
        raise ValueError(f"Unexpected source while localizing the runtime: {old[:80]!r}")
    return text.replace(old, new)


def localize_bundle(site, bundle, catalogs):
    text = (site / bundle).read_text(encoding="utf-8")
    labels = {
        locale: [translated(key, locale, catalog) for key in (OPEN_MENU, CLOSE_MENU)]
        for locale, catalog in catalogs.items()
    }
    labels["ru"] = [OPEN_MENU, CLOSE_MENU]
    for index, (key, count) in enumerate(((OPEN_MENU, 2), (CLOSE_MENU, 1))):
        text = patch_text(text, f'"aria-label","{key}"', f'"aria-label",ymMenuLabels()[{index}]', count)
    text = patch_text(text, "const sample = 'Яндекс Музыка Всегда под рукой';",
                      "const sample = document.querySelector('h1')?.textContent || document.title;")
    text = patch_text(text, "new Jf(s,{type:h,...c})", "ymSplitText(s,{type:h,...c})")
    # The card grid grows left in RTL. Reverse the translation for the initial
    # position, each click and both wraparound jumps, keeping DOM order intact.
    text = patch_text(text, "this.track,{x:-", "this.track,{x:ymCardDirection()*", 4)
    # Only the pull-up carousel switches to native scrolling on small screens.
    text = patch_text(text, "s===0&&q.set(this.controls,{autoAlpha:0})}on(){this.isMobile||",
                      "ymResizeCards(this,q)}on(){this.isMobile||")
    # Taxi replaces the view and document.title but leaves the previous page's metadata.
    text = patch_text(text, 'n.renderer.update(),Js.emit("NAVIGATE_IN"',
                      'n.renderer.update(),ymSyncPageHead(n.page),Js.emit("NAVIGATE_IN"')
    helper = "\n".join((Path(__file__).parent / name).read_text(encoding="utf-8")
                       for name in ("taxi-head.js", "cards.js"))
    return emit(site, bundle, "i18n", f"const ymLabels = {dumps(labels)};\n{helper}\n{text}")


def install_runtime(site: Path, catalogs: dict[str, dict[str, str]]) -> None:
    """Run on a prepared artifact, after every language's HTML has been written."""
    bundle, = [p.relative_to(site).as_posix() for p in (site / "_astro").glob("Base.*.js")
               if ".i18n." not in p.name]
    module_url = localize_bundle(site, bundle, catalogs)
    station_source = (site / STATION).read_text(encoding="utf-8")
    manifest_source = (site / MANIFEST).read_text(encoding="utf-8")
    badge_source = (site / BADGE).read_text(encoding="utf-8")
    hero_css_version = hashlib.sha256((site / "ym-hero.css").read_bytes()).hexdigest()[:12]
    urls = {}
    for locale, catalog in {**catalogs, "ru": {}}.items():
        station = json.loads(station_source)
        for item in station["tabs"] + station["hotspots"]:
            for key in ("label", "title", "description"):
                if key in item:
                    item[key] = translated(item[key], locale, catalog)
        manifest = json.loads(manifest_source)
        manifest.update(lang=locale, start_url="/" if locale == "en" else f"/{locale}/")
        # A localized manifest describes the same installed application.
        manifest["id"] = "/"
        badge = patch_text(badge_source, ">Управление воспроизведением<",
                           ">" + escape(translated("Управление воспроизведением", locale, catalog)) + "<")
        urls[locale] = {
            "/" + bundle: module_url,
            "/ym-hero.css": "/ym-hero.css?v=" + hero_css_version,
            "/" + STATION: emit(site, STATION, locale, dumps(station)),
            "/" + MANIFEST: emit(site, MANIFEST, locale, dumps(manifest)),
            "/" + BADGE: emit(site, BADGE, locale, badge),
        }
    # Rewrite just these asset URLs. Avoid reserializing inline SVG and CSS in pages.
    originals = "|".join(re.escape("/" + asset) for asset in (bundle, STATION, BADGE, MANIFEST, "ym-hero.css"))
    asset_url = re.compile(r"""(?P<q>["'])(?P<path>""" + originals + r""")(?:\?[^"']*)?(?P=q)""")
    page_lang = re.compile(r"""<html\b[^>]*\blang=["']([^"']+)["']""", re.I)
    for page in site.rglob("*.html"):
        source = page.read_text(encoding="utf-8")
        if not asset_url.search(source):
            continue
        lang = page_lang.search(source)
        if not lang or lang[1] not in urls:
            raise ValueError(f"Expected a known page language in {page}")
        mapped = urls[lang[1]]
        output = asset_url.sub(lambda m: m["q"] + mapped[m["path"]] + m["q"], source)
        page.write_text(output, encoding="utf-8")
