import json, pathlib, unittest
from url_policy import approved_url, require_url, validate_urls
ROOT=pathlib.Path(__file__).resolve().parents[1]
class URLPolicyTests(unittest.TestCase):
    def test_allowed(self):
        for url in ('https://www.mobiliteit.lu/en/','https://data.public.lu/a?b=c','https://creativecommons.org:443/licenses/'):
            self.assertEqual(approved_url(url),url)
    def test_rejected(self):
        for url in ('javascript:alert(1)','http://www.mobiliteit.lu/','//www.mobiliteit.lu','https://evil.example/','https://www.mobiliteit.lu.evil.example','https://www.mobiliteit.lu@evil.example','https://evil@www.mobiliteit.lu','https://www.mobiliteit.lu:8443','https://www.mobiliteit.lu\\@evil.example','https://%77ww.mobiliteit.lu/','https://www.mobiliteit.lu./','https://www.mobiliteit.lu/\n',' https://www.mobiliteit.lu/'):
            with self.subTest(url=url):
                self.assertIsNone(approved_url(url))
                with self.assertRaises(ValueError):require_url(url)
    def test_metadata(self):
        for name in ('scripts/official-lines.json','dist/data/catalog.json','dist/data/lines.json'):
            validate_urls(json.loads((ROOT/name).read_text()))
        with self.assertRaises(ValueError):validate_urls({'pages':{'sample':{'lines':[{'url':'javascript:alert(1)'}]}}})
