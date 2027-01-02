"""Development-only live-board integration test; no requests to the real API."""
from functools import partial
from http.server import ThreadingHTTPServer
import os
import re
import threading
from datetime import datetime, timezone
from urllib.parse import urlparse, parse_qs
from playwright.sync_api import sync_playwright, expect
from browser_i18n import ROOT, QuietHandler, layout
from check_spelling import catalog

API='https://luxtransit-api.joachimordonez.workers.dev/api/departures'
DATE='2026-12-31'
def departure(name, direction, time, **extra):
    return dict(name=name, direction=direction, date=DATE, time=time, **extra)

def run():
    server=ThreadingHTTPServer(('127.0.0.1',0),partial(QuietHandler,directory=str(ROOT/'dist')))
    threading.Thread(target=server.serve_forever,daemon=True).start()
    try:
        with sync_playwright() as pw:
            browser=pw.chromium.launch(executable_path=os.environ.get('CHROMIUM_PATH'),headless=True,args=['--no-sandbox'])
            context=browser.new_context(locale='en-GB',viewport={'width':320,'height':812})
            requests=[]
            mode='predictions'
            def mock(route):
                parsed=urlparse(route.request.url)
                assert parse_qs(parsed.query)=={'stopId':['200405060']}, parsed.query
                requests.append(parsed.path)
                if mode=='quota':
                    route.fulfill(status=429,content_type='application/json',headers={'Access-Control-Allow-Origin':'*','Access-Control-Expose-Headers':'Retry-After','Retry-After':'60'},json={})
                elif mode=='failure':
                    route.fulfill(status=503,content_type='application/json',headers={'Access-Control-Allow-Origin':'*'},json={})
                else:
                    rows=[
                        departure('RE 6814','Pétange, Gare','12:03:00',rtTime='12:08:00',ProductAtStop={'line':'RE'}),
                        departure('RE 1234','Longwy, Gare','12:04:00',cancelled=True),
                        departure('RE 6839','Mersch, Gare','12:06:00'),
                        departure('RB 5637','Trier, Hafenstrasse','12:10:00',rtTime='12:02:00'),
                    ] if mode=='predictions' else [departure('RE 6814','Pétange, Gare','12:03:00')]
                    route.fulfill(status=200,content_type='application/json',headers={'Access-Control-Allow-Origin':'*'},json={'Departure':rows})
            context.route(API+'?*',mock)
            page=context.new_page()
            errors=[]
            page.on('pageerror',lambda error: errors.append(str(error)))
            page.clock.install(time=datetime(2026,12,31,11,tzinfo=timezone.utc))
            page.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
            expect(page.locator('#j-find')).to_be_enabled(timeout=60000)
            assert not requests
            page.locator('#view-departures').click()
            expect(page.locator('#board-sub')).to_contain_text('Live data · checked at',timeout=20000)
            rows=page.locator('#departures .departure-click')
            expect(rows.first).to_contain_text('Trier, Hafenstrasse')
            expect(rows.first).to_contain_text('8 min early')
            cancelled=rows.filter(has_text='Longwy, Gare').first
            expect(cancelled).to_contain_text('Cancelled')
            expect(cancelled).to_have_attribute('aria-label',re.compile('Cancelled, scheduled 12:04'))
            delayed=rows.filter(has_text='Pétange, Gare').first
            expect(delayed).to_contain_text('12:08')
            expect(delayed).to_contain_text('5 min late')
            expect(rows.filter(has_text='Mersch, Gare').first).not_to_contain_text('Live')
            expect(page.locator('#board-live-summary')).to_contain_text('1 delayed · 1 cancelled')
            page.locator('#board-delayed-only').check()
            expect(rows).to_have_count(2)
            expect(rows.filter(has_text='Pétange, Gare').first).to_contain_text('5 min late')
            expect(rows.filter(has_text='Longwy, Gare').first).to_contain_text('Cancelled')
            page.locator('#board-delayed-only').uncheck()
            expect(rows.first).to_contain_text('Trier, Hafenstrasse')
            page.locator('[data-kind=late]').click()
            expect(rows.first.locator('.deptime strong')).to_have_text(re.compile(r'^(22|23|0[0-5]):[0-5]\d$'),timeout=20000)
            expect(page.locator('[data-kind=late]')).to_contain_text('22:00–06:00')
            page.locator('[data-kind=all]').click()
            expect(rows.first).to_contain_text('Trier, Hafenstrasse')
            layout(page,'en/live/320')
            assert len(requests)==1
            mode='scheduled'
            page.locator('#refresh').click()
            expect(page.locator('#board-sub')).to_have_text('Scheduled departures · live updates unavailable',timeout=20000)
            expect(rows.first).to_contain_text('Pétange, Gare')
            page.locator('#board-delayed-only').check()
            expect(page.locator('#departures')).to_contain_text('No verified delayed departures can be shown.')
            page.locator('#board-delayed-only').uncheck()
            assert len(requests)==2
            mode='failure'
            page.locator('#refresh').click()
            expect(page.locator('#board-sub')).to_have_text('Scheduled departures · live updates unavailable',timeout=20000)
            assert len(requests)==3
            expect(rows.first).to_contain_text('Pétange, Gare')
            mode='quota'
            page.locator('#refresh').click()
            expect(page.locator('#board-sub')).to_have_text('Scheduled departures · live updates unavailable',timeout=20000)
            expect(rows.first).to_contain_text('Pétange, Gare')
            assert len(requests)==4
            # Explicit refresh must not bypass the server's 60-second cooldown.
            page.locator('#refresh').click()
            expect(page.locator('#board-sub')).to_have_text('Scheduled departures · live updates unavailable',timeout=20000)
            expect(rows.first).to_contain_text('Pétange, Gare')
            assert len(requests)==4, 'manual refresh bypassed Retry-After'
            page.locator('#plan').click()
            expect(page.locator('#board-sub')).to_have_text('Scheduled departures')
            expect(page.locator('#board-delayed-only')).to_be_disabled()
            page.locator('#refresh').click()
            expect(rows.first).to_be_visible(timeout=20000)
            assert len(requests)==4, 'planned board queried live API'
            assert not errors, errors
            context.close()
            # Fresh context: journey searches are scheduled until the user opts in.
            mode='predictions'
            requests.clear()
            ctx=browser.new_context(locale='en-GB',viewport={'width':320,'height':812})
            ctx.route(API+'?*',mock)
            planner=ctx.new_page()
            planner.clock.install(time=datetime(2026,12,31,11,tzinfo=timezone.utc))
            planner.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
            expect(planner.locator('#j-find')).to_be_enabled(timeout=60000)
            planner.locator('#j-train-mode').click()
            for selector, name in [('#j-from','Luxembourg, Gare Centrale'),('#j-to','Pétange, Gare')]:
                planner.locator(selector).fill(name)
                planner.locator(selector+'-option-0').click()
            planner.locator('#j-find').click()
            cards=planner.locator('.j-card')
            expect(cards.first).to_be_visible(timeout=60000)
            expect(cards.first).to_contain_text('12:03')
            expect(cards.first).to_contain_text('12:56')
            assert not requests
            planner.locator('#j-check-live').click()
            expect(planner.locator('#j-live-status')).to_contain_text('Live departure updates found',timeout=20000)
            expect(cards.first).to_contain_text('12:08')
            expect(cards.first).to_contain_text('5 min late')
            expect(cards.first).to_contain_text('12:56')
            expect(cards.nth(1)).to_contain_text('Cancelled')
            assert len(requests)==1
            planner.locator('#j-check-live').click()
            expect(planner.locator('#j-live-status')).to_contain_text('Live departure updates found',timeout=20000)
            assert len(requests)==1, 'duplicate planner live request'
            cards.first.locator('summary').click()
            expect(cards.first.locator('.j-details')).to_contain_text('5 min late')
            layout(planner,'en/journey-live/320')
            planner.locator('#j-late').check()
            planner.locator('#j-find').click()
            expect(cards.first).to_be_visible(timeout=60000)
            expect(planner.locator('#j-live-panel')).to_be_visible()
            expect(planner.locator('#j-check-live')).to_be_disabled()
            expect(planner.locator('#j-live-status')).to_contain_text('These journeys are scheduled only.')
            assert len(requests)==1
            ctx.close()
            # A fresh context per language proves translated dynamic labels, not just
            # catalog completeness; the existing i18n suite checks offline persistence.
            mode='predictions'
            for lang in ('fr','de','lb'):
                ctx=browser.new_context(locale=lang,viewport={'width':320,'height':812})
                ctx.route(API+'?*',mock)
                localized=ctx.new_page()
                localized.clock.install(time=datetime(2026,12,31,11,tzinfo=timezone.utc))
                localized.goto(f'http://127.0.0.1:{server.server_port}/',wait_until='domcontentloaded')
                expect(localized.locator('#j-find')).to_be_enabled(timeout=60000)
                expect(localized.locator('html')).to_have_attribute('lang',lang)
                localized.locator('#view-departures').click()
                strings=catalog(lang)
                expect(localized.locator('#board-sub')).to_contain_text(strings['Live data · checked at {time}'].split('{time}')[0].strip(),timeout=20000)
                rows=localized.locator('#departures .departure-click')
                expect(rows.first).to_contain_text('Trier, Hafenstrasse')
                expect(rows.first).to_contain_text(strings['{minutes} min early'].format(minutes=8))
                expect(rows.filter(has_text='Longwy, Gare').first).to_contain_text(strings['Cancelled'])
                expect(rows.filter(has_text='Pétange, Gare').first).to_contain_text(strings['{minutes} min late'].format(minutes=5))
                for width in (320,375,768,1280):
                    localized.set_viewport_size({'width':width,'height':900})
                    layout(localized,f'{lang}/live/{width}')
                ctx.close()
            browser.close()
        print('Live board: prediction, destination matching, early/late ordering, cancellation, scheduled-only and HTTP fallback, HTTP 429 cooldown, planned-board isolation, mobile layout and no startup request passed.')
    finally:
        server.shutdown()
if __name__=='__main__': run()
