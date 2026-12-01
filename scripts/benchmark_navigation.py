"""Measure first map readiness and internal navigation with a fresh Chromium cache."""
import argparse
import json
from statistics import median
from time import perf_counter

from playwright.sync_api import sync_playwright


def sample(browser, url, mbps, latency):
    context = browser.new_context(viewport={'width': 1280, 'height': 800}, device_scale_factor=1)
    page = context.new_page()
    session = context.new_cdp_session(page)
    session.send('Network.enable')
    speed = mbps * 1_000_000 / 8
    session.send('Network.emulateNetworkConditions', {
        'offline': False, 'latency': latency, 'downloadThroughput': speed, 'uploadThroughput': speed,
    })
    navigations = []
    page.on('request', lambda request: navigations.append(request.url) if request.is_navigation_request() else None)

    def ready(selector):
        page.wait_for_function('(selector) => !!document.querySelector(selector) && !document.querySelector("#atlas-cover")', arg=selector)

    start = perf_counter()
    response = page.goto(url, wait_until='commit')
    first_bytes = int(response.headers.get('content-length', 0))
    ready('#dossier h2')
    record = {'cold_map_ms': (perf_counter() - start) * 1000}
    # The browser may still be receiving the optional media when the map is ready.
    record['first_document_bytes'] = first_bytes or page.evaluate("performance.getEntriesByType('navigation')[0].encodedBodySize")
    start = perf_counter()
    page.get_by_role('button', name='Map pin key', exact=True).click()
    page.locator('.landmark-gallery [data-city]').first.wait_for()
    record['landmark_gallery_ms'] = (perf_counter() - start) * 1000
    record['gallery_markup_chars'] = page.locator('.landmark-gallery').evaluate('gallery => gallery.innerHTML.length')
    page.get_by_role('button', name='Close pin key').click()
    for label, selector, key in [
        ('Gazetteer', '#directory tbody tr', 'gazetteer_ms'),
        ('Sources', '#corridors .source-links a', 'sources_ms'),
        ('Map explorer', '#dossier h2', 'return_to_map_ms'),
    ]:
        start = perf_counter()
        page.get_by_role('link', name=label, exact=True).click()
        ready(selector)
        record[key] = (perf_counter() - start) * 1000
    record['documents'] = len(navigations)
    context.close()
    return record


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:3000/')
    parser.add_argument('--chromium', default='/usr/bin/chromium')
    parser.add_argument('--runs', type=int, default=5)
    parser.add_argument('--mbps', type=float, default=20)
    parser.add_argument('--latency', type=int, default=40, help='Simulated network latency in milliseconds')
    args = parser.parse_args()
    with sync_playwright() as driver:
        browser = driver.chromium.launch(executable_path=args.chromium)
        samples = [sample(browser, args.url, args.mbps, args.latency) for _ in range(args.runs)]
        browser.close()
    print(json.dumps({k: round(median(s[k] for s in samples)) for k in samples[0]}))
