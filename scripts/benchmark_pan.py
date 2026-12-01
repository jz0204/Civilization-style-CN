"""Measure JavaScript time spent drawing the atlas while panning a fixed route."""
import argparse
import json

from playwright.sync_api import sync_playwright

PAN = """
async () => {
  const {AtlasMap} = await import('./map.js');
  const {loadData} = await import('./atlas-data.js');
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'display:block;width:1280px;height:720px';
  document.body.replaceChildren(canvas);
  const map = new AtlasMap(canvas, await loadData(), {status() {}, hover() {}, select() {}});
  await map.init();
  map.zoom = 2.2;
  map.lens = 'energy';
  map.flags.plants = true;
  const nextFrame = () => new Promise(resolve => requestAnimationFrame(resolve));
  await nextFrame();
  const timings = [];
  for (let i = 0; i < 65; i++) {
    await nextFrame();
    map.center = map.project(107 + i * .09, 33 + Math.sin(i * .15) * 1.5);
    const start = performance.now();
    map.draw();
    const elapsed = performance.now() - start;
    if (i >= 5) timings.push(elapsed);
  }
  timings.sort((a, b) => a - b);
  return {frames: timings.length, median_ms: timings[30], p95_ms: timings[56]};
}
"""


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:3000/')
    parser.add_argument('--chromium', help='Path to a system Chromium executable, if desired')
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=args.chromium)
        page = browser.new_page(viewport={'width': 1280, 'height': 800}, device_scale_factor=1)
        page.goto(args.url, wait_until='networkidle')
        page.locator('#dossier h2').wait_for()
        print(json.dumps(page.evaluate(PAN)))
        browser.close()


if __name__ == '__main__':
    main()
