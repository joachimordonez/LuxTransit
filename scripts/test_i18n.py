"""Ensure static UI text and accessibility attributes have catalog entries."""
import unittest
from html.parser import HTMLParser
from pathlib import Path
from check_spelling import catalog

ROOT = Path(__file__).resolve().parents[1]
class StaticUI(HTMLParser):
    def __init__(self):
        super().__init__()
        self.visible = set()
    def handle_data(self, data):
        if data.strip():
            self.visible.add(data.strip())
    def handle_starttag(self, tag, attrs):
        values = dict(attrs)
        for key in ('title','aria-label','placeholder'):
            if values.get(key):
                self.visible.add(values[key])
        if tag == 'meta' and values.get('name') == 'description':
            self.visible.add(values['content'])

class StaticTranslations(unittest.TestCase):
    def test_all_initial_ui_messages(self):
        parser = StaticUI()
        parser.feed((ROOT / 'dist' / 'index.html').read_text())
        excluded = {'Lux','Transit','OG Fuchsia','Lëtzebuergesch','Français','Deutsch','English',
                    'Administration des transports publics','opendata-api@atp.etat.lu','--:--','×','✕','⌄','.'}
        self.assertEqual(parser.visible - excluded - set(catalog('en')) - {catalog(lang)['This app needs JavaScript to calculate departures.'] for lang in ('lb','fr','de')}, set())
