import io
import sys
from pathlib import Path

from PIL import Image
from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[1]
CONSOLE = (ROOT / "console").as_uri()
OUT = ROOT / "docs/images"
SHOTS = [
    ("overview", "index.html#overview", 1440, 1000, "light", None),
    ("monitor", "index.html#monitor", 1440, 1000, "dark", None),
    ("settings", "index.html#settings/wifi", 1440, 1000, "light", None),
    ("health", "index.html#settings/system", 1440, 1000, "dark", "#health-run"),
    ("setup", "setup.html", 1440, 900, "light", None),
    ("sign-in", "login.html", 1440, 900, "dark", None),
    ("phone", "index.html#overview", 390, 844, "dark", None),
]


def main():
    OUT.mkdir(parents=True, exist_ok=True)
    wanted = set(sys.argv[1:])
    with sync_playwright() as p:
        browser = p.chromium.launch()
        for name, page_name, width, height, scheme, click in SHOTS:
            if wanted and name not in wanted:
                continue
            context = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=2, color_scheme="dark" if scheme == "dark" else "light", reduced_motion="reduce")
            page = context.new_page()
            page.goto(f"{CONSOLE}/{page_name}")
            page.wait_for_timeout(1200)
            if click:
                page.click(click)
                page.wait_for_timeout(2500)
            image = Image.open(io.BytesIO(page.screenshot()))
            image.save(OUT / f"{name}.webp", "WEBP", quality=82, method=6)
            print(f"{name}.webp {(OUT / f'{name}.webp').stat().st_size // 1024} KB")
            context.close()
        browser.close()


main()
