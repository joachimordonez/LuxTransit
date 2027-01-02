"""Development-only Chromium smoke and accessibility layout tests; no runtime dependency."""
from datetime import datetime, timezone
from functools import partial
from http.server import ThreadingHTTPServer
import os
from pathlib import Path
import threading
import time
from playwright.sync_api import sync_playwright, expect
from browser_i18n import QuietHandler, layout, wait_for_service_worker

ROOT = Path(__file__).resolve().parents[1]
FIXED = datetime(2026, 12, 31, 11, 0, tzinfo=timezone.utc)

def run():
    server = ThreadingHTTPServer(('127.0.0.1', 0), partial(QuietHandler, directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    try:
        with sync_playwright() as pw:
            # Use Playwright-managed browser in CI; optional system path for development.
            browser = pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'), args=['--no-sandbox'])
            for width in [320, 390, 1280]:
                ctx = browser.new_context(locale='en-GB', viewport={'width': width, 'height': 850}, reduced_motion='reduce')
                ctx.route('https://luxtransit-api.joachimordonez.workers.dev/**', lambda route: route.abort())
                p = ctx.new_page()
                p.clock.install(time=FIXED)
                errors = []
                paths = []
                p.on('pageerror', lambda e: errors.append(str(e)))
                p.on('request', lambda r: paths.append(r.url))
                p.on('dialog', lambda d: d.accept())
                start = time.perf_counter()
                p.goto(f'http://127.0.0.1:{server.server_port}/', wait_until='domcontentloaded')
                expect(p.locator('#j-find')).to_be_enabled(timeout=60000)
                print(f'{width}px startup to planner ready: {(time.perf_counter()-start)*1000:.0f} ms')
                assert not any('/data/board-' in url for url in paths), paths
                wait_for_service_worker(p)
                p.locator('#settings').click()
                p.locator('#save-journey-history').uncheck()
                p.locator('#close').click()
                for selector, text in [('#j-from', 'Luxembourg, Gare Centrale'), ('#j-to','Kleinbettingen, Gare')]:
                    p.locator(selector).fill(text)
                    p.locator(selector+'-option-0').click()
                for name in ['Example journey', 'Second journey']:
                    p.locator('#j-save').click()
                    p.locator('#saved-journey-name').fill(name)
                    p.locator('#saved-journey-form button[type=submit]').click()
                p.locator('#manage-journeys').click()
                p.get_by_role('button', name='Move Second journey up').click()
                assert p.locator('.saved-journey-launch').first.inner_text().startswith('Second journey')
                p.get_by_role('button', name='Rename Example journey').click()
                p.locator('#saved-journey-name').fill('Example renamed')
                p.locator('#saved-journey-form button[type=submit]').click()
                p.get_by_role('button', name='Search Example renamed now').click()
                p.locator('.j-cards').wait_for(timeout=60000)
                assert p.evaluate("localStorage.getItem('luxtransit.lastJourney')") is None
                layout(p, f'{width}px saved journeys')
                p.reload(wait_until='domcontentloaded')
                p.get_by_role('button', name='Search Example renamed now').wait_for()
                ctx.set_offline(True)
                p.get_by_role('button', name='Search Example renamed now').click()
                p.locator('.j-cards').wait_for(timeout=60000)
                for theme in ['light','dark','og','auto']:
                    p.locator('#settings').click()
                    p.locator('#theme-choice').select_option(theme)
                    layout(p, f'{width}px {theme} settings')
                    p.locator('#close').click()
                    layout(p, f'{width}px {theme} planner')
                    assert p.evaluate("localStorage.getItem('luxtransit.theme')")==theme
                p.locator('#manage-journeys').click()
                p.get_by_role('button',name='Delete Second journey').click()
                assert p.locator('.saved-journey-launch').count()==1
                p.locator('#settings').click()
                p.locator('#clear-personal').click()
                assert p.evaluate("localStorage.getItem('luxtransit.savedJourneys')") is None
                assert not p.locator('#save-journey-history').is_checked()
                p.locator('#close').click()
                assert p.locator('.saved-journey-launch').count()==0
                assert not errors, errors
                ctx.close()
                print(f'{width}px: saves, reorder, rename, offline launch, recall opt-out, theme and deletion passed')
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
if __name__ == '__main__': run()
