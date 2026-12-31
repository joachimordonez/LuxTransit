"""Development-only Hunspell check using local dictionaries and libhunspell.

Prints exact unmatched tokens and message locations. A dictionary match is not
proof of grammar, translation accuracy, or Luxembourgish n-Reegel compliance.
No network requests. Dictionaries are not bundled in the PWA.
"""
import argparse
import ctypes
import ctypes.util
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
DICTIONARIES = {'en': 'en_GB', 'lb': 'lb_LU', 'fr': 'fr_FR', 'de': 'de_DE'}

def catalog(lang):
    source = (ROOT / 'dist' / 'locales' / (lang + '.js')).read_text(encoding='utf-8')
    return json.loads(source.split('export default ', 1)[1].rstrip().removesuffix(';'))

def check(directory):
    lib = ctypes.CDLL(ctypes.util.find_library('hunspell-1.7') or ctypes.util.find_library('hunspell') or 'libhunspell-1.7.so.0')
    lib.Hunspell_create.argtypes = [ctypes.c_char_p, ctypes.c_char_p]
    lib.Hunspell_create.restype = ctypes.c_void_p
    lib.Hunspell_get_dic_encoding.argtypes = [ctypes.c_void_p]
    lib.Hunspell_get_dic_encoding.restype = ctypes.c_char_p
    lib.Hunspell_spell.argtypes = [ctypes.c_void_p, ctypes.c_char_p]
    lib.Hunspell_spell.restype = ctypes.c_int
    lib.Hunspell_destroy.argtypes = [ctypes.c_void_p]
    # Word fragments around punctuation are checked separately; placeholders,
    # numbers and emoji are not spelling candidates.
    word_pattern = re.compile(r"[^\W\d_]+(?:['’][^\W\d_]+)*", re.UNICODE)
    result = {}
    for lang, name in DICTIONARIES.items():
        aff, dic = (directory / (name + suffix) for suffix in ('.aff', '.dic'))
        if not aff.is_file() or not dic.is_file():
            raise FileNotFoundError(f'Missing local dictionary: {aff} or {dic}')
        handle = lib.Hunspell_create(str(aff).encode(), str(dic).encode())
        if not handle:
            raise RuntimeError(f'Could not open {name}')
        encoding = lib.Hunspell_get_dic_encoding(handle).decode()
        unmatched, total = {}, set()
        try:
            def accepted(word):
                try:
                    return bool(lib.Hunspell_spell(handle, word.encode(encoding)))
                except UnicodeEncodeError:
                    return False
            manifest_path = ROOT / 'dist' / ('manifest.webmanifest' if lang == 'en' else 'manifest-' + lang + '.webmanifest')
            manifest = json.loads(manifest_path.read_text(encoding='utf-8'))
            items = {**catalog(lang),'[manifest name]':manifest['name'],'[manifest description]':manifest['description']}
            for key, message in items.items():
                for word in word_pattern.findall(re.sub(r'\{\w+\}', '', message)):
                    word = word.replace('’', "'")
                    total.add(word)
                    if accepted(word):
                        continue
                    # Some dictionaries have explicit elision rules but reject
                    # joined tokens (e.g. French l’arrêt). Check lexical suffixes.
                    if "'" in word and word.split("'")[0].lower() in {'l','d','n','s','j','m','t','c','qu'} and accepted(word.split("'",1)[1]):
                        continue
                    unmatched.setdefault(word, []).append(key)
        finally:
            lib.Hunspell_destroy(handle)
        result[lang] = {'unique_words': len(total), 'unmatched': unmatched}
    return result

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--dict-dir', type=Path, required=True)
    parser.add_argument('--json', action='store_true', help='include full message locations')
    args = parser.parse_args()
    result = check(args.dict_dir)
    if args.json:
        print(json.dumps(result, indent=2, ensure_ascii=False))
    else:
        for lang, data in result.items():
            print(f"{lang}: {data['unique_words']} unique tokens; {len(data['unmatched'])} unmatched")
            print(', '.join(sorted(data['unmatched'], key=str.casefold)))
