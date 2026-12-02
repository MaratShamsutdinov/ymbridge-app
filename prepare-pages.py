"""Apply browser policy and preserve old URLs on a static GitHub Pages deployment."""
import html
import json
import re
from pathlib import Path

root = Path(__file__).parent
site = root / "site"
# GitHub Pages supports CSP via HTML metadata. All media ships in the same artifact.
policy = (
    "default-src 'self' data: blob:; script-src 'self' 'unsafe-inline' 'unsafe-eval' blob:; "
    "style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data: blob:; "
    "font-src 'self' data:; media-src 'self' blob:; worker-src 'self' blob:; "
    "frame-src 'none'; form-action 'none'; base-uri 'self'"
)
meta = '<meta http-equiv="Content-Security-Policy" content="' + html.escape(policy) + '">'
for page in site.rglob("*.html"):
    source = page.read_text(encoding="utf-8")
    output, count = re.subn(r"(<head\b[^>]*>)", r"\g<1>" + meta, source, count=1, flags=re.I)
    if count != 1:
        raise ValueError(f"Missing head in {page}")
    page.write_text(output, encoding="utf-8")

redirects = json.loads((root / "redirects.json").read_text(encoding="utf-8"))
for alias, target in redirects.items():
    # Pages resolves /directory and /directory/index.html itself.
    if alias.endswith("/"):
        filename = site / alias.lstrip("/") / "index.html"
    elif alias.endswith(".html"):
        filename = site / alias.lstrip("/")
    else:
        continue
    if filename.exists():
        continue
    filename.parent.mkdir(parents=True, exist_ok=True)
    safe = html.escape(target, quote=True)
    filename.write_text(
        '<!doctype html><html lang="ru"><head><meta charset="utf-8">'
        '<meta name="robots" content="noindex,follow">'
        f'<link rel="canonical" href="https://ymbridge.app{safe}">'
        f'<script>location.replace({json.dumps(target)}+location.search+location.hash)</script>'
        f'<meta http-equiv="refresh" content="0;url={safe}"><title>YM Bridge</title>'
        f'</head><body><a href="{safe}">YM Bridge</a></body></html>',
        encoding="utf-8",
    )
