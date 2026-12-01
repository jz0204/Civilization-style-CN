"""Check startup inside a sandboxed preview that permits only HTML navigations."""
import argparse
from pathlib import Path
from urllib.parse import urlsplit

from playwright.sync_api import expect, sync_playwright


def check(browser, root, portable=None, inline=False):
    page = browser.new_page(viewport={'width': 1350, 'height': 900})
    shell = root + '__preview_test__'
    start = root + '__offline__.html' if portable else root
    errors, extra_requests = [], []
    page.on('pageerror', lambda error: errors.append(str(error)))

    def serve(route):
        request = route.request
        if request.url == shell:
            source = '' if inline else f' src="{start}"'
            route.fulfill(content_type='text/html', body=(
                f'<iframe sandbox="allow-scripts" width="1280" height="840"{source}></iframe>'
            ))
        elif request.resource_type != 'document':
            extra_requests.append(request.url)
            route.abort()
        elif portable:
            assert request.url == start
            route.fulfill(path=portable, content_type='text/html')
        else:
            route.continue_()

    page.route('**/*', serve)
    page.goto(shell)
    if inline:
        html = page.request.get(root).text()
        page.locator('iframe').evaluate('(frame, html) => frame.srcdoc = html', html)
    frame = page.frame_locator('iframe')
    expect(frame.locator('#dossier h2')).to_contain_text('Xi’an')
    expect(frame.locator('#atlas-cover')).to_have_count(0)
    expect(frame.locator('#lens option')).to_have_count(26)
    app_frame = next(child for child in page.frames if child.parent_frame)
    assert app_frame.evaluate('self.origin') == 'null'
    for theme in ('density', 'terrain'):
        frame.locator('#lens').select_option(theme)
        expect(frame.locator('#theme-state')).to_be_hidden()
    frame.get_by_role('button', name='Passenger rail atlas', exact=True).click()
    frame.get_by_role('button', name='Find a connection').click()
    expect(frame.locator('.rail-plan-count')).to_have_text('3 corridors · 2 transfers')
    expect(frame.locator('.rail-plan-legs')).to_contain_text('Guangzhou South')
    app_frame.evaluate('location.reload()')
    expect(frame.locator('.rail-plan-count')).to_have_text('3 corridors · 2 transfers')
    frame.get_by_role('link', name='Gazetteer', exact=True).click()
    expect(frame.locator('#directory tbody tr')).to_have_count(15)
    if not portable and not inline:
        assert urlsplit(app_frame.url).path.endswith('/gazetteer/')
    frame.get_by_role('link', name='Sources', exact=True).click()
    expect(frame.locator('#corridors .source-links a')).to_have_count(9)
    assert not errors, errors
    assert not extra_requests, extra_requests
    page.close()


def check_without_script(browser, root):
    context = browser.new_context(java_script_enabled=False)
    page = context.new_page()
    page.goto(root, wait_until='load')
    cover = page.locator('#atlas-cover')
    expect(cover).to_be_visible()
    expect(cover.get_by_text('Interactive layers and railway routes require JavaScript.')).to_be_visible()
    assert cover.locator('img').evaluate('img => img.complete && img.naturalWidth >= 1000')
    context.close()


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--url', default='http://127.0.0.1:3000/')
    parser.add_argument('--chromium', default='/usr/bin/chromium')
    parser.add_argument('--portable', type=Path)
    args = parser.parse_args()
    root_url = args.url.rstrip('/') + '/'
    with sync_playwright() as playwright:
        browser = playwright.chromium.launch(executable_path=args.chromium, args=['--no-sandbox'])
        check(browser, root_url)
        check(browser, root_url, inline=True)
        check_without_script(browser, root_url)
        if args.portable:
            check(browser, root_url, args.portable)
        browser.close()
    print('Embedded map, rail transfers, navigation, and the script-free terrain map passed.')
