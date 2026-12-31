#!/usr/bin/env python3
"""Opens the refreshed site in a headless Chrome before it is published. GitHub's runners have Chrome, nothing else is needed.

  python3 site_check.py              # check the site in this folder
  python3 site_check.py <old copy>   # only report what the old copy does not have as well

Every page is opened on a small local server and read back as Chrome rendered it. A page counts as broken if its script stopped with
an error, if it stayed empty, or if something that always has to be there is missing (a course's sections, an instructor's weekly
schedule...). Amounts are not judged: a summer school has far fewer courses than a fall, and the scraper itself already refuses
lists that suddenly shrink."""
import functools
import html
import http.server
import json
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import urllib.parse
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

CHROMES = ('google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome')
MIN_TEXT = 150      # a page with less text than this is empty
MIN_SCHOOLS = 20    # school cards in each list of the Exchange guide
SECONDS = 60        # one page; it normally takes about two
# Errors are written on <html> while the page runs, where the finished page shows them.
WATCH = ("<script>(() => { const all = [], put = m => { all.push(String(m).slice(0, 200)); document.documentElement.setAttribute('data-errors', all.slice(0, 3).join(' | ')); };"
         "addEventListener('error', e => { if (e.message) put(e.message + ' (' + String(e.filename).split('/').pop().split('?')[0] + ':' + e.lineno + ')'); });"
         "addEventListener('unhandledrejection', e => put(e.reason && e.reason.message || e.reason)); })()</script>")


def site_data(folder):
    page = (Path(folder) / 'index.html').read_text(encoding='utf-8')
    return json.loads(re.search(r'<script id="bi-data"[^>]*>(.*?)</script>', page, re.S)[1])


def pages(data):
    """{address: texts that the page has to show}. The course, instructor and room are ones that every current semester has, so it does
    not matter which semester the site is in today."""
    terms = [t for t in data['terms'].values() if t['m']]
    common = lambda lists: sorted(functools.reduce(lambda a, b: {k: a[k] + b[k] for k in a if k in b}, map(Counter, lists or [[]])).items(), key=lambda x: (-x[1], x[0]))
    first = lambda lists: next((name for name, _ in common(lists)), '')
    rooms = [[r for m in t['m'] for r in m[5].split(', ') if re.search(r'\d', r)] for t in terms]
    course = first([[m[0].split('.')[0] for m in t['m']] for t in terms])
    teacher = first([[t['people'][m[2]] for m in t['m'] if m[2] >= 0] for t in terms])
    room = first([r for r in rooms if r])
    out = {'#/bos': ['Boş derslikler'], '#/derslik': ['Derslikler'], '#/hoca': ['Hocalar'], '#/ders': ['Dersler'], '#/plan': ['Ders Planlayıcı'], '#/gno': ['GPA'],
           '#/ring': ['Ring'], '#/yemek': ['Yemek'], '#/takvim': ['Takvim'], '#/basvuru': ['Yatay'], '#/exchange': ['duyuruları'],
           'veri/exchange.html': [], 'veri/exchange.html#erasmus': [], 'veri/exchange.html#puan': ['Toplam puan']}
    for address, name, texts in (('#/ders/', course, [course, "Section'lar", 'Dönem dönem kim verdi']), ('#/hoca/', teacher, ['Haftalık program', 'Dönem dönem verdiği dersler']), ('#/derslik/', room, ['Derslikler'])):   # a new semester can have no rooms yet
        if name:
            out[address + urllib.parse.quote(name)] = texts
    return out


class Handler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *args):
        pass

    def do_GET(self):
        name = urllib.parse.unquote(self.path.split('?')[0]).lstrip('/') or 'index.html'
        file = Path(self.directory) / name
        if name.endswith('.html') and file.is_file():
            body = re.sub(r'(<meta charset=[^>]*>)', lambda m: m[1] + WATCH, file.read_text(encoding='utf-8'), count=1).encode()
            self.send_response(200)
            self.send_header('Content-Type', 'text/html; charset=utf-8')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        else:
            super().do_GET()


class Server(http.server.ThreadingHTTPServer):
    daemon_threads = True

    def handle_error(self, *args):   # Chrome closes connections it no longer needs
        pass


def rendered(chrome, url):
    """The page's HTML after its scripts have run. Other sites are out of reach, so the visitor counter does not count this either."""
    profile = tempfile.mkdtemp()
    command = [chrome, '--headless=new', '--disable-gpu', '--no-first-run', f'--user-data-dir={profile}', '--window-size=1200,900',
               '--host-resolver-rules=MAP * ~NOTFOUND , EXCLUDE 127.0.0.1', '--virtual-time-budget=15000', '--dump-dom', url]
    if sys.platform.startswith('linux'):
        command.insert(1, '--no-sandbox')   # it only opens our own files
    run = subprocess.Popen(command, stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, start_new_session=True)
    try:
        return run.communicate(timeout=SECONDS)[0].decode('utf-8', 'replace')
    except subprocess.TimeoutExpired:
        return ''
    finally:
        try:
            os.killpg(run.pid, signal.SIGKILL)   # Chrome's helper processes too
        except OSError:
            pass
        run.wait()
        shutil.rmtree(profile, ignore_errors=True)


def problem(address, dom, texts):
    """What is wrong with a rendered page, or ''."""
    if '</html>' not in dom:
        return 'sayfa açılmadı'
    errors = re.search(r'<html[^>]*\sdata-errors="([^"]*)"', dom)
    if errors:
        return 'kod hatası: ' + html.unescape(errors[1])
    if address.startswith('veri/exchange.html'):
        lists = {'': 'viewList', 'erasmus': 'viewEras'}
        view = lists.get(address.partition('#')[2])
        cards = len(re.findall(r'<details class="uni"', dom.partition(f'id="{view}"')[2].split('id="view')[0])) if view else MIN_SCHOOLS   # former partners are "uni old"
        if cards < MIN_SCHOOLS:
            return f'listede {cards} güncel okul var'
        body = dom
    else:
        body = dom.partition('id="view"')[2].partition('</main>')[0]
    text = ' '.join(html.unescape(re.sub(r'<(script|style)\b.*?</\1>|<[^>]+>', ' ', body, flags=re.S)).split())
    if len(text) < MIN_TEXT:
        return 'sayfa boş'
    if not address.startswith('veri/') and 'yüklenemedi' in text:   # what the site says when a file in veri/ is unusable
        return 'bir veri dosyası açılmıyor'
    missing = [t for t in texts if t not in text]
    return f'sayfada {missing[0]!r} yok' if missing else ''


def broken(folder, only=None):
    """{address: problem} of the site in a folder; only: look at these addresses."""
    chrome = os.environ.get('CHROME') or next(filter(None, map(shutil.which, CHROMES)), None)
    if not chrome:
        raise FileNotFoundError('Chrome bulunamadı')
    try:
        examples = pages(site_data(folder))
    except Exception as e:
        return {'index.html': f'veri okunamadı ({type(e).__name__})'}
    wanted = {a: t for a, t in examples.items() if only is None or a in only}
    for a in set(only or ()) - set(wanted):   # the old copy may not have the same example course
        wanted[a] = []
    server = Server(('127.0.0.1', 0), functools.partial(Handler, directory=str(folder)))
    threading.Thread(target=server.serve_forever, daemon=True).start()
    look = lambda a: problem(a, rendered(chrome, f'http://127.0.0.1:{server.server_port}/{a}'), wanted[a])
    try:
        with ThreadPoolExecutor(4) as pool:
            found = dict(zip(wanted, pool.map(look, wanted)))
        return {a: again for a, p in found.items() if p and (again := look(a))}   # once more on its own: a busy computer is not a broken page
    finally:
        server.shutdown()
        server.server_close()


def compare(new, old):
    """(pages that only the new version breaks, pages that are broken in both)."""
    now = broken(new)
    before = broken(old, set(now)) if now else {}
    return {a: p for a, p in now.items() if a not in before}, {a: p for a, p in now.items() if a in before}


def listed(problems):
    return '; '.join(f'{urllib.parse.unquote(a)} ({p})' for a, p in problems.items())


if __name__ == '__main__':
    here = Path(__file__).resolve().parent
    bad, both = compare(here, sys.argv[1]) if len(sys.argv) > 1 else (broken(here), {})
    print(f'bozuk: {listed(bad)}' if bad else 'bütün sayfalar açılıyor')
    if both:
        print(f'eskisinde de bozuk: {listed(both)}')
    sys.exit(bool(bad))
