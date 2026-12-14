"""Build the multilingual GitHub Pages artifact from the verified release."""
import argparse
import html
import json
import re
from pathlib import Path
import shutil

from l10n.generate import GA4_MEASUREMENT_ID, LOCALES, ORIGIN, generate, localized

root = Path(__file__).parent
# The homepage can fetch ranges of this MP4 from the two mirrors.
alpine_path = "/ym-assets/alpine-uq80/ym-bridge-alpine-static-1080p.mp4"
alpine_sources = (
    f"https://media.ymbridge.app{alpine_path} "
    f"https://ymbridge-alpine-9686f6d8.storage.yandexcloud.net{alpine_path}"
)
analytics_script = " https://www.googletagmanager.com" if GA4_MEASUREMENT_ID else ""
analytics_data = " https://www.googletagmanager.com https://*.google-analytics.com https://*.analytics.google.com" if GA4_MEASUREMENT_ID else ""
policy = (
    f"default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:{analytics_script}; "
    f"style-src 'self' 'unsafe-inline'; connect-src 'self' {alpine_sources}{analytics_data}; img-src 'self' data: blob:{analytics_data}; "
    "font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; "
    "frame-src 'none'; form-action 'none'; base-uri 'self'"
)
meta = '<meta http-equiv="Content-Security-Policy" content="' + html.escape(policy) + '">'


def build(site):
    shutil.copytree(root / "site", site)
    for page in site.rglob("*.html"):
        source = page.read_text(encoding="utf-8")
        output, count = re.subn(r"(<head\b[^>]*>)", r"\g<1>" + meta, source, count=1, flags=re.I)
        if count != 1:
            raise ValueError(f"Missing head in {page}")
        page.write_text(output, encoding="utf-8")

    redirects = json.loads((root / "redirects.json").read_text(encoding="utf-8"))
    generate(site, redirects)
    for locale in LOCALES:
        for alias, target in redirects.items():
            path = localized(alias, locale)
            if alias.endswith("/"):
                path += "index.html"
            elif not alias.endswith(".html"):
                continue
            filename = site / path.lstrip("/")
            if filename.exists():
                continue
            filename.parent.mkdir(parents=True, exist_ok=True)
            dest = localized(target, locale)
            safe = html.escape(dest, quote=True)
            filename.write_text(
                f'<!doctype html><html lang="{locale}"><head><meta charset="utf-8">'
                '<meta name="robots" content="noindex,follow">'
                f'<link rel="canonical" href="{ORIGIN}{safe}">'
                f'<script>location.replace({json.dumps(dest)}+location.search+location.hash)</script>'
                f'<meta http-equiv="refresh" content="0;url={safe}"><title>YM Bridge</title>'
                f'</head><body><a href="{safe}">YM Bridge</a></body></html>',
                encoding="utf-8",
            )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, default=root / "_site", help="New directory for the built site")
    build(parser.parse_args().output)
