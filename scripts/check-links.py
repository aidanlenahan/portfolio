"""
Checks that every internal link and asset referenced from the site's HTML exists. Standard library only.

    python scripts/check-links.py

Resolves URLs the way the production server does: /about -> about.html, /blog/ -> blog/index.html.
External links (http, mailto, tel, ...) are skipped. Exits 1 and lists each broken reference if any.
"""

import os
import sys
from html.parser import HTMLParser
from urllib.parse import unquote, urlsplit

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SKIP_DIRS = {'.git', '.github', '.claude', 'node_modules', '__pycache__'}
ATTRS = {'href', 'src', 'poster', 'data-src'}


class Refs(HTMLParser):
    def __init__(self):
        super().__init__()
        self.refs = []

    def handle_starttag(self, tag, attrs):
        for name, value in attrs:
            if not value:
                continue
            if name in ATTRS:
                self.refs.append(value)
            elif name == 'srcset':
                self.refs.extend(part.strip().split(' ')[0] for part in value.split(',') if part.strip())


def resolve(page, ref):
    """Path on disk the reference points to, or None when it's external or same-page."""
    parts = urlsplit(ref)
    if parts.scheme or parts.netloc or ref.startswith(('#', 'javascript:', 'data:')):
        return None
    path = unquote(parts.path)
    if not path:
        return None
    base = ROOT if path.startswith('/') else os.path.dirname(page)
    return os.path.normpath(os.path.join(base, path.lstrip('/')))


def exists(target):
    if os.path.isfile(target):
        return True
    if os.path.isdir(target):
        return os.path.isfile(os.path.join(target, 'index.html'))
    return os.path.isfile(target + '.html')


def main():
    broken = []
    pages = 0
    for dirpath, dirnames, filenames in os.walk(ROOT):
        dirnames[:] = [d for d in dirnames if d not in SKIP_DIRS]
        for name in filenames:
            if not name.endswith('.html'):
                continue
            page = os.path.join(dirpath, name)
            pages += 1
            parser = Refs()
            with open(page, encoding='utf-8') as f:
                parser.feed(f.read())
            for ref in parser.refs:
                target = resolve(page, ref)
                if target and not exists(target):
                    broken.append(f'{os.path.relpath(page, ROOT)}: {ref}')
    for line in broken:
        print(line)
    print(f'{pages} pages checked, {len(broken)} broken link(s)')
    return 1 if broken else 0


if __name__ == '__main__':
    sys.exit(main())
