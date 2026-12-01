"""Check startup inside a sandboxed preview that permits only HTML navigations."""
import argparse
import json
import math
import re
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from threading import Event, Thread
from urllib.parse import urlsplit, parse_qs

from playwright.sync_api import expect, sync_playwright


def check(browser, root, portable=None, inline=False):
    page = browser.new_page(viewport={'width': 1350, 'height': 900})
    shell = root + '__preview_test__'
    start = root + '__offline__.html' if portable else root
    errors, extra_requests, documents = [], [], []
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
            documents.append(request.url)
            route.fulfill(path=portable, content_type='text/html')
        else:
            documents.append(request.url)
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
    frame.get_by_role('button', name='Explore city footprint').click()
    expect(frame.locator('#city-cell-number')).to_contain_text('Hex 1 of')
    frame.get_by_role('button', name='Next city hex').click()
    expect(frame.locator('#city-cell-number')).to_contain_text('Hex 2 of')
    frame.get_by_role('button', name='Return to atlas').click()
    expect(frame.locator('#open-city')).to_be_visible()
    for theme in ('density', 'terrain'):
        frame.locator('#lens').select_option(theme)
        expect(frame.locator('#theme-state')).to_be_hidden()
    frame.get_by_role('button', name='Passenger rail atlas', exact=True).click()
    frame.get_by_role('button', name='Find a connection').click()
    expect(frame.locator('.rail-plan-count')).to_have_text('3 corridors · 2 transfers')
    expect(frame.locator('.rail-plan-legs')).to_contain_text('Guangzhou South')
    with app_frame.expect_navigation(wait_until='domcontentloaded'):
        app_frame.evaluate('location.reload()')
    expect(frame.locator('.rail-plan-count')).to_have_text('3 corridors · 2 transfers')
    app_frame.evaluate("window.originalMap = document.querySelector('#map')")
    previous_zoom = frame.locator('#zoom-value').inner_text()
    frame.get_by_role('button', name='Zoom in', exact=True).click()
    expect(frame.locator('#zoom-value')).not_to_have_text(previous_zoom)
    zoom = frame.locator('#zoom-value').inner_text()
    before = len(documents)
    frame.get_by_role('link', name='Gazetteer', exact=True).click()
    expect(frame.locator('#directory tbody tr')).to_have_count(15)
    frame.get_by_role('button', name='Rail stations', exact=True).click()
    frame.locator('#filter-input').fill('Beijing')
    expect(frame.locator('tbody tr').first).to_contain_text('Beijing')
    assert 'category=stations' in app_frame.url and 'q=Beijing' in app_frame.url
    if not portable and not inline:
        assert urlsplit(app_frame.url).path.endswith('/gazetteer/')
    frame.get_by_role('link', name='Sources', exact=True).click()
    expect(frame.locator('#corridors .source-links a')).to_have_count(9)
    app_frame.evaluate('history.back()')
    expect(frame.locator('#filter-input')).to_have_value('Beijing')
    frame.get_by_role('link', name='Map explorer', exact=True).click()
    expect(frame.locator('.rail-plan-count')).to_have_text('3 corridors · 2 transfers')
    expect(frame.locator('#zoom-value')).to_have_text(zoom)
    assert app_frame.evaluate("window.originalMap === document.querySelector('#map')")
    assert len(documents) == before
    frame.get_by_role('button', name='Share map view').click()
    bookmark = frame.locator('#view-link').input_value()
    assert 'view=' in bookmark and 'layers=' in bookmark and 'rail=planner' in bookmark
    frame.get_by_role('button', name='Close share dialog').click()
    frame.get_by_role('button', name='Zoom out', exact=True).click()
    expect(frame.locator('#zoom-value')).not_to_have_text(zoom)
    app_frame.evaluate("link => location.assign(new URL(link, location.href))", bookmark)
    expect(frame.locator('#zoom-value')).to_have_text(zoom)
    expect(frame.locator('.rail-plan-legs')).to_contain_text('Guangzhou South')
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


def check_map_controls(browser, root):
    """New selections supersede a flight, and route playback follows the active view."""
    page = browser.new_page(viewport={'width': 1350, 'height': 850})
    page.goto(root)
    dock = page.locator('#landmark-dock')
    expect(dock.get_by_role('button')).to_have_count(5)
    dock.get_by_role('button', name='Fly to Beijing').click()
    dock.get_by_role('button', name='Fly to Shanghai').click()
    expect(page.locator('#dossier h2')).to_contain_text('Shanghai')
    expect(dock.locator('[aria-current="location"]')).to_have_text('Shanghai')
    expect(page.locator('#city-cell-title')).to_contain_text('Shanghai · City center')
    expect(page.locator('#city-cell-number')).to_have_text('Hex 1 of 52')

    page.get_by_role('button', name='Passenger rail atlas', exact=True).click()
    page.locator('#route-choice').select_option('jinghu')
    page.get_by_role('button', name='Trace corridor').click()
    token = page.locator('.rail-token')
    expect(token).to_be_visible()
    page.wait_for_function("document.querySelector('.rail-token').getAnimations()[0]?.currentTime > 100")
    page.get_by_role('button', name='Pause trace').click()
    expect(page.get_by_role('button', name='Resume trace')).to_be_visible()
    assert token.evaluate("el => el.getAnimations()[0].playState") == 'paused'
    page.get_by_role('button', name='Resume trace').click()
    page.get_by_role('link', name='Gazetteer', exact=True).click()
    page.get_by_role('link', name='Map explorer', exact=True).click()
    expect(page.get_by_role('button', name='Resume trace')).to_be_visible()
    page.get_by_role('button', name='Next station').click()
    expect(token).to_be_hidden()
    expect(page.get_by_role('button', name='Trace corridor')).to_be_visible()

    page.set_viewport_size({'width': 390, 'height': 844})
    page.emulate_media(reduced_motion='reduce')
    expect(page.locator('[data-trace]')).to_be_hidden()
    page.get_by_role('button', name='Close rail atlas').click()
    dock.locator('summary').click()
    dock.get_by_role('button', name='Fly to Lhasa').click()
    expect(page.locator('#dossier h2')).to_contain_text('Lhasa')
    expect(dock.locator('summary')).to_be_focused()
    expect(page.locator('.selection-beacon')).to_be_hidden()
    assert page.evaluate('document.documentElement.scrollWidth === innerWidth')
    page.close()


def check_city_picking(browser, root, mobile):
    viewport = {'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}
    page = browser.new_page(viewport=viewport, has_touch=mobile, is_mobile=mobile, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(root)
    map_canvas = page.locator('#map')
    expect(page.locator('#open-city')).to_be_visible()
    data_dir = Path(__file__).resolve().parents[1] / 'data'
    grid = json.loads((data_dir/'grid.json').read_text())
    footprints = json.loads((data_dir/'city-hexes.json').read_text())
    city = next(p for p in json.loads((data_dir/'places.json').read_text())['cities'] if p['id']=='1790630')
    cells = footprints['cities'][city['id']]
    radius = footprints['radius']
    box = map_canvas.bounding_box()
    width, height = round(box['width']), round(box['height'])
    base = max(12,min((width-205)/51,(height-45)/36.5)) if width>900 else max(width/51,height/32,21)

    def bookmark():
        page.get_by_role('button', name='Share map view').click()
        link = page.locator('#view-link').input_value()
        page.get_by_role('button', name='Close share dialog').click()
        return link

    def camera(link):
        return [float(v) for v in parse_qs(urlsplit(link).query)['view'][0].split(',')]

    def click_geo(camera_position, lon, lat):
        cx,cy,zoom = camera_position
        x = box['x']+width/2+(lon-cx)*grid['aspect']*base*zoom
        y = box['y']+height/2+(cy-lat)*base*zoom
        if mobile:
            page.touchscreen.tap(x,y)
        else:
            page.mouse.click(x,y)

    previous = camera(bookmark())
    if not mobile:
        # Miniatures on the national board are enlarged around the city point.
        cx,cy,zoom=previous
        x=box['x']+width/2+(city['lon']-cx)*grid['aspect']*base*zoom
        y=box['y']+height/2+(cy-city['lat'])*base*zoom
        q0,r0,_=cells[0]
        for index,(q,r,_) in reversed(list(enumerate(cells[1:],1))):
            mx=x+math.sqrt(3)*6*((q-q0)+(r-r0)/2)
            my=y+1.5*6*(r-r0)
            page.mouse.move(mx,my)
            tip=page.locator('#map-tip')
            if tip.is_visible() and tip.inner_text().endswith(' · Hex '+str(index+1)):
                page.mouse.click(mx,my)
                expect(page.locator('#city-cell-number')).to_have_text(f'Hex {index+1} of {len(cells)}')
                page.keyboard.press('Escape')
                expect(page.locator('#open-city')).to_be_visible()
                break
        else:
            raise AssertionError('No exposed city footprint tile responded on the national board')
    click_geo(previous, city['lon'], city['lat'])
    expect(page.locator('#city-cell-number')).to_have_text(f'Hex 1 of {len(cells)}')
    focused = camera(bookmark())
    assert focused[2]>previous[2]*10
    q,r,density = cells[1]
    click_geo(focused, grid['bounds'][0]+math.sqrt(3)*radius*(q+r/2)/grid['aspect'],grid['bounds'][3]-1.5*radius*r)
    expect(page.locator('#city-cell-number')).to_have_text(f'Hex 2 of {len(cells)}')
    expect(page.locator('#city-cell-density')).to_have_text(f'{density:,} people/km²')
    link = bookmark()
    assert parse_qs(urlsplit(link).query)['hex']==['1']
    page.go_back()
    expect(page.locator('#open-city')).to_be_visible()
    assert camera(bookmark())==previous
    page.go_forward()
    expect(page.locator('#city-cell-number')).to_have_text(f'Hex 2 of {len(cells)}')
    page.keyboard.press('Escape')
    expect(page.locator('#open-city')).to_be_visible()
    page.goto(link)
    expect(page.locator('#city-cell-number')).to_have_text(f'Hex 2 of {len(cells)}')
    expect(page.locator('#city-cell-density')).to_have_text(f'{density:,} people/km²')
    page.get_by_role('button', name='Return to atlas').click()
    expect(page.locator('#open-city')).to_be_visible()
    assert not errors,errors
    page.close()


def check_city_sites(browser, root, mobile):
    size = {'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}
    page = browser.new_page(viewport=size, has_touch=mobile, is_mobile=mobile, reduced_motion='reduce')
    page.goto(root+'?place=cities:1796236&cityview=1')
    expect(page.locator('#city-cell-cover')).to_contain_text('WorldCover 2021')
    board_zoom=page.locator('#zoom-value').inner_text()
    page.get_by_role('button',name='Explore city sites').click()
    expect(page.locator('#zoom-value')).to_have_text(board_zoom)
    expect(page.locator('.city-site-list button')).to_have_count(10)
    page.get_by_role('button',name='Show all sites on map').click()
    page.get_by_role('button',name='Share map view').click()
    link = page.locator('#view-link').input_value()
    page.get_by_role('button',name='Close share dialog').click()
    params = parse_qs(urlsplit(link).query)
    assert params['site']==['all']
    cx,cy,zoom = [float(v) for v in params['view'][0].split(',')]
    box = page.locator('#map').bounding_box()
    w,h = round(box['width']),round(box['height'])
    base = max(12,min((w-205)/51,(h-45)/36.5)) if w>900 else max(w/51,h/32,21)
    data_dir = Path(__file__).resolve().parents[1]/'data'
    grid = json.loads((data_dir/'grid.json').read_text())
    sites = json.loads((data_dir/'city-sites.json').read_text())['1796236']['places']
    airport = next(p for p in sites if p['id']=='pvg')
    x = box['x']+w/2+(airport['lon']-cx)*grid['aspect']*base*zoom
    y = box['y']+h/2+(cy-airport['lat'])*base*zoom
    if mobile:
        page.touchscreen.tap(x,y)
    else:
        page.mouse.click(x,y)
    expect(page.locator('.site-description h3')).to_have_text(airport['name'])
    page.reload()
    expect(page.locator('.site-description h3')).to_have_text(airport['name'])
    page.get_by_role('button',name='Locate Hongqiao').click()
    expect(page.locator('.site-description h3')).to_have_text('Shanghai Hongqiao International Airport')
    page.get_by_role('button',name='All city sites').click()
    page.get_by_role('button',name='Yangshan Port').click()
    expect(page.locator('.site-description')).to_contain_text('Zhejiang')
    page.get_by_role('button',name='Return to city hexes').click()
    expect(page.locator('#city-cell-number')).to_have_text('Hex 1 of 52')
    page.keyboard.press('/')
    page.locator('#search-input').fill('SHA')
    page.locator('#search-input').press('Enter')
    expect(page.locator('.site-description h3')).to_have_text('Shanghai Hongqiao International Airport')
    page.close()



def check_national_city_sites(browser, root, mobile):
    size = {'width': 390, 'height': 844} if mobile else {'width': 1440, 'height': 900}
    page = browser.new_page(viewport=size, has_touch=mobile, is_mobile=mobile, reduced_motion='reduce')
    errors = []
    page.on('pageerror', lambda error: errors.append(str(error)))
    page.goto(root+'?place=cities:1815286&cityview=1')
    expect(page.locator('#city-cell-cover')).to_contain_text('WorldCover 2021')
    page.get_by_role('button', name='Explore city sites').click()
    for airport in ('ctu','tfu'):
        page.locator(f'.city-site-list [data-city-site="{airport}"]').click()
        expect(page.locator('.site-description')).to_contain_text('from the Chengdu city point')
        expect(page.locator('.site-description a').first).to_have_attribute('href', re.compile('ourairports.com'))
        page.get_by_role('button', name='All city sites').click()
    page.keyboard.press('/')
    page.locator('#search-input').fill('HKG')
    page.locator('#search-input').press('Enter')
    expect(page.locator('.site-description h3')).to_have_text('Hong Kong International Airport')
    expect(page.locator('#dossier h2')).to_contain_text('Hong Kong')
    page.goto(root+'?place=cities:1814693&cityview=1')
    expect(page.locator('#city-cell-number')).to_have_text('Hex 1 of 3')
    expect(page.locator('#city-cell-cover')).to_contain_text('WorldCover 2021')
    page.get_by_role('button', name='Explore city sites').click()
    expect(page.locator('.site-range')).to_have_text('No cataloged sites within 25 km.')
    expect(page.locator('.city-site-list h4')).to_have_text('Farther from Cuijiaji')
    page.locator('.city-site-list button').first.click()
    expect(page.locator('.site-description')).to_contain_text('31 km from the Cuijiaji city point')
    expect(page.locator('.site-description a').first).to_have_attribute('href', re.compile('geonames.org'))
    assert not errors,errors
    page.close()


def check_province_board(browser, root):
    page=browser.new_page(viewport={'width':1400,'height':900},reduced_motion='reduce')
    page.add_init_script("""window.provinceLabels=new Set();
        const paint=CanvasRenderingContext2D.prototype.fillText;
        CanvasRenderingContext2D.prototype.fillText=function(value,...args){
            if(this.canvas.id==='map')window.provinceLabels.add(value);
            return paint.call(this,value,...args);
        };""")
    page.goto(root+'?place=none&view=84,40,2')
    toggle=page.get_by_role('switch',name='Provinces',exact=True)
    expect(toggle).to_have_attribute('aria-checked','true')
    page.wait_for_function("window.provinceLabels.has('XINJIANG')")
    toggle.click()
    expect(toggle).to_have_attribute('aria-checked','false')
    page.evaluate("window.provinceLabels.clear()")
    page.locator('#zoom-in').click()
    page.evaluate("new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)))")
    assert not page.evaluate("window.provinceLabels.has('XINJIANG')")
    toggle.click()
    page.wait_for_function("window.provinceLabels.has('XINJIANG')")
    page.close()


def check_streaming(browser, root):
    page = browser.new_page()
    html = page.request.get(root).body()
    marker = b'<script type="application/json" id="atlas-extra-media">'
    primary, separator, tail = html.partition(marker)
    assert separator, 'The optional media segment is missing'
    release = Event()

    class PausedResponse(BaseHTTPRequestHandler):
        def do_GET(self):
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(html)))
            self.end_headers()
            self.wfile.write(primary)
            self.wfile.flush()
            release.wait(20)
            self.wfile.write(separator + tail)

        def log_message(self, *args):
            pass

    with ThreadingHTTPServer(('127.0.0.1', 0), PausedResponse) as server:
        worker = Thread(target=server.serve_forever, daemon=True)
        worker.start()
        try:
            page.goto(f'http://127.0.0.1:{server.server_port}/', wait_until='commit')
            expect(page.locator('#atlas-cover')).to_have_count(0)
            expect(page.locator('#dossier h2')).to_contain_text('Xi’an')
            assert page.evaluate('document.readyState') == 'loading'
            page.locator('#lens').select_option('density')
            expect(page.locator('#theme-state')).to_contain_text('Loading population grid')
            release.set()
            expect(page.locator('#theme-state')).to_be_hidden()
            expect(page.locator('#legend-note')).to_contain_text('0.05°')
        finally:
            release.set()
            server.shutdown()
            worker.join()
            page.close()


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
        check_streaming(browser, root_url)
        check_map_controls(browser, root_url)
        check_province_board(browser, root_url)
        for mobile in (False, True):
            check_city_picking(browser, root_url, mobile)
            check_city_sites(browser, root_url, mobile)
            check_national_city_sites(browser, root_url, mobile)
        if args.portable:
            check(browser, root_url, args.portable)
        browser.close()
    print('Embedded map, rail transfers and playback, nationwide city footprints and site directories, mouse and touch picking, landmark navigation, reduced motion, and script-free terrain passed.')
