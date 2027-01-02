"""Optional development-only Chromium browser test (Playwright).

Run directly: python scripts/browser_i18n.py
The PWA uses no browser testing dependency at runtime.
"""
from functools import partial
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
import os
from datetime import datetime, timezone
import threading
import time
from playwright.sync_api import sync_playwright, expect

ROOT=Path(__file__).resolve().parents[1]
class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self,*args): pass

def layout(page, label):
    result=page.evaluate("""() => {
      const w=document.documentElement.clientWidth;
      const outside=[...document.querySelectorAll('button, input, select, dialog, main, section')]
       .filter(e=>e.getClientRects().length && getComputedStyle(e).visibility!=='hidden' && !e.closest('[hidden]'))
       .filter(e=>{const r=e.getBoundingClientRect();return r.width>0 && (r.right>w+2||r.left< -2)})
       .map(e=>[e.id||e.className,e.getBoundingClientRect().right]);
      const clipped=[...document.querySelectorAll('button:not(.stoprow):not(.line-row):not(.departure-click), .travel-mode span, .dialog-header h2')]
       .filter(e=>e.getClientRects().length && e.clientWidth>0 && e.scrollWidth>e.clientWidth+3 && !e.closest('[hidden]'))
       .map(e=>[e.id||e.className,e.innerText]);
      return {width:w,scroll:document.documentElement.scrollWidth,outside,clipped};
    }""")
    assert result['scroll']<=result['width']+2 and not result['outside'] and not result['clipped'], (label,result)

def wait_for_service_worker(page):
    deadline=time.monotonic()+60
    while time.monotonic()<deadline:
        if page.evaluate("() => navigator.serviceWorker.controller !== null"):
            return
        time.sleep(0.1)
    raise AssertionError("Service worker did not assume control")

def run():
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    url=f'http://127.0.0.1:{server.server_port}/'
    names={'en':'Plan a journey','lb':'Eng Rees plangen','fr':'Planifier un trajet','de':'Fahrt planen'}
    try:
        with sync_playwright() as pw:
            chromium=os.environ.get('CHROMIUM_PATH')
            browser=pw.chromium.launch(executable_path=chromium,headless=True,args=['--no-sandbox'])
            for locale,expected in [('lb-LU','lb'),('fr-FR','fr'),('de-DE','de'),('es-ES','en')]:
                ctx=browser.new_context(locale=locale,viewport={'width':375,'height':812})
                ctx.route('https://luxtransit-api.joachimordonez.workers.dev/**', lambda route: route.abort())
                page=ctx.new_page()
                page.clock.install(time=datetime(2026,12,31,11,tzinfo=timezone.utc))
                page.goto(url,wait_until='domcontentloaded')
                page.locator(f'html[lang="{expected}"]').wait_for(state='attached')
                assert page.locator('#page-title').inner_text()==names[expected]
                ctx.close()
            ctx=browser.new_context(locale='en-GB',viewport={'width':375,'height':812})
            ctx.route('https://luxtransit-api.joachimordonez.workers.dev/**', lambda route: route.abort())
            page=ctx.new_page()
            page.clock.install(time=datetime(2026,12,31,11,tzinfo=timezone.utc))
            errors=[]
            page.on('pageerror', lambda error: errors.append(str(error)))
            page.goto(url,wait_until='domcontentloaded')
            wait_for_service_worker(page)
            expect(page.locator('#j-find')).to_be_enabled(timeout=60000)
            # Load public timetable resources once, then prove all languages and cached data work offline.
            page.locator('#view-departures').click()
            page.locator('#departures .departure-click').first.wait_for(timeout=60000)
            expected_stop=page.locator('#board-name').inner_text()
            page.locator('#departures .departure-click').first.click()
            page.locator('#trip-contents').wait_for(timeout=60000)
            page.locator('#trip-close').click()
            page.locator('#view-lines').click()
            page.locator('#line-list .line-row').first.wait_for(timeout=60000)
            page.locator('#line-list .line-row').first.click()
            page.locator('#line-times .line-time').first.wait_for(timeout=60000)
            ctx.set_offline(True)
            for lang in ['lb','fr','de','en']:
                page.locator('#settings').click()
                with page.expect_navigation(wait_until='domcontentloaded'):
                    page.locator('#language-choice').select_option(lang)
                page.locator(f'html[lang="{lang}"]').wait_for(state='attached')
                assert page.locator('#page-title').inner_text()==names[lang]
                expect(page.locator('#j-find')).to_be_enabled(timeout=60000)
                assert page.evaluate("JSON.parse(localStorage.getItem('luxtransit.language'))")==lang
                for width in [320,375,768,1280]:
                    page.set_viewport_size({'width':width,'height':900})
                    page.locator('#view-journey').click()
                    layout(page,f'{lang}/{width}/journey')
                    page.locator('#j-later').click()
                    layout(page,f'{lang}/{width}/time dialog')
                    page.locator('#j-time-cancel').click()
                    page.locator('#settings').click()
                    assert page.locator('#language-choice').input_value()==lang
                    layout(page,f'{lang}/{width}/settings')
                    page.locator('#close').click()
                    page.locator('#view-departures').click()
                    page.locator('#departures .departure-click').first.wait_for(timeout=60000)
                    assert page.locator('#board-name').inner_text()==expected_stop
                    layout(page,f'{lang}/{width}/departures')
                    page.locator('#departures .departure-click').first.click()
                    page.locator('#trip-contents').wait_for(timeout=60000)
                    layout(page,f'{lang}/{width}/route')
                    page.locator('#trip-close').click()
                    page.locator('#view-lines').click()
                    page.locator('#line-list .line-row').first.wait_for(timeout=60000)
                    page.locator('#line-list .line-row').first.click()
                    page.locator('#line-times .line-time').first.wait_for(timeout=60000)
                    layout(page,f'{lang}/{width}/lines')
                print(f'{lang}: offline, preference, official stop name and 4 viewport sizes passed',flush=True)
            assert not errors,errors
            ctx.close()
            browser.close()
    finally:
        server.shutdown()
        server.server_close()
if __name__=='__main__': run()
