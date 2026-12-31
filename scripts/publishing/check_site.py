"""Check static references in a Pages artifact mounted below a URL prefix."""
import argparse
from html.parser import HTMLParser
from pathlib import Path
import re
from urllib.parse import unquote, urljoin, urlsplit

PREFIX = "/letherel/"
CSS_URL = re.compile(r"url\(\s*(['\"]?)([^)'\"]+)\1\s*\)")
MEDIA_LITERAL = re.compile(r"(['\"`])(\./media/[^'\"`<>\r\n]+)\1")


class HtmlReferences(HTMLParser):
    def __init__(self):
        super().__init__()
        self.urls = []

    def handle_starttag(self, tag, attrs):
        self.urls.extend(value for name, value in attrs if value and name in ("src", "href", "poster"))


def check_site(root):
    root = root.resolve()
    missing, checked = [], 0

    def check(document, base, url):
        nonlocal checked
        parts = urlsplit(url)
        if parts.scheme or parts.netloc or not parts.path:
            return
        path = unquote(urlsplit(urljoin(base, url)).path)
        if path.startswith(PREFIX):
            target = (root / path.removeprefix(PREFIX)).resolve()
            if target.is_dir():
                target /= "index.html"
            if target.is_relative_to(root) and target.is_file():
                checked += 1
                return
        missing.append(f"{document} → {url}")

    for path in sorted(root.rglob("*")):
        document = path.relative_to(root).as_posix()
        base = PREFIX + document
        if path.suffix == ".html":
            parser = HtmlReferences()
            parser.feed(path.read_text(encoding="utf-8-sig"))
            for url in parser.urls:
                check(document, base, url)
        elif path.suffix == ".css":
            for _, url in CSS_URL.findall(path.read_text(encoding="utf-8-sig")):
                check(document, base, url.strip())
        elif path.suffix == ".js" and document.startswith(("assets/js/", "assets/content/")):
            for _, url in MEDIA_LITERAL.findall(path.read_text(encoding="utf-8-sig")):
                if "${" not in url and not url.endswith("/"):
                    check(document, PREFIX + "index.html", url)
    if not (root / "index.html").is_file():
        missing.append("index.html mancante")
    if missing:
        raise ValueError("Riferimenti dell’artefatto non validi:\n" + "\n".join(dict.fromkeys(missing)))
    return checked


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("root", type=Path)
    args = parser.parse_args()
    print(f"{check_site(args.root)} URL verificati sotto {PREFIX}")
