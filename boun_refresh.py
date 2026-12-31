#!/usr/bin/env python3
"""BOUN Intelligence: the scraper that refreshes the site's data.

GitHub Actions runs this file, which is in the root of the repository, every day and every two hours
(.github/workflows/refresh.yml).
The Python 3.8+ standard library is enough; pdfplumber (pip install pdfplumber) is only needed to read PDFs: the quota tables
for double majors (ÇAP), minors and internal transfers, the HSS course lists, the Exchange and Erasmus placement lists and the
offices in syllabi. Without it those stay as they were and the rest still works.

  python3 boun_refresh.py index.html                      # fetch the semester open for registration in BUIS + the current one, update the HTML
  python3 boun_refresh.py index.html --term 2027/2028-1   # specific semester(s); --term can be given more than once
  python3 boun_refresh.py index.html --keep               # do not delete the other semesters in the file
  python3 boun_refresh.py index.html --offices            # + scan the staff profiles for instructor offices (~1 hour)
  python3 boun_refresh.py index.html --syllabus           # + scan the sections' syllabus links and quotas (~1 hour)
  python3 boun_refresh.py index.html --notes-all          # re-read every Bounot note (normally only new ones are read)
  python3 boun_refresh.py index.html --no-notes           # do not look at Bounot at all
  python3 boun_refresh.py index.html --only-news          # refresh only the official announcements (fast; runs every two hours)
  python3 boun_refresh.py index.html --due                # what scheduled runs start: the daily run (on Mondays with the weekly scans) if it is due, otherwise the two-hourly one
  python3 boun_refresh.py index.html --due --daily        # the daily run now, with the same safety net (what "Run workflow" on GitHub does)
  python3 boun_refresh.py index.html --burehber oda.json  # import a hand-matched {"AD SOYAD": "BM 38"} (full name: room) office list
  python3 boun_refresh.py index.html --exchange "Exchange 28-29.html"  # embed the new year's Exchange guide
  python3 boun_refresh.py --test                          # parser tests, no network needed

Semester list: https://registration.bogazici.edu.tr/buis/general/schedule.aspx (selected = open for registration).
Older, public version of the same table: https://registration.boun.edu.tr/scripts/schdepsel.asp (the semester is POSTed) ->
one sch.asp?donem=...&kisaadi=CMPE&bolum=COMPUTER+ENGINEERING page per department.
The parsing logic is adapted from build.py in github.com/verusferro/bos-derslik.
Past exams and lecture notes: the public note pages in bounot.com's sitemap (robots.txt allows it,
1.2 s between requests). Files are not downloaded; only the title, course code, instructor and link are stored.
"""
import argparse
import datetime as dt
import hashlib
import html as H
import io
import json
import os
import random
import re
import shutil
import sys
import time
import traceback
import urllib.error
import urllib.parse
import urllib.request
from collections import Counter, defaultdict
from concurrent.futures import ThreadPoolExecutor
from contextlib import contextmanager, redirect_stderr
from difflib import SequenceMatcher
from pathlib import Path
from tempfile import TemporaryDirectory
from unicodedata import combining, normalize

BASE = 'https://registration.boun.edu.tr/scripts/'
# Split so that these markers never appear verbatim in this file.
OPEN = '<scr' + 'ipt id="bi-data" type="application/json">'
CLOSE = '</scr' + 'ipt>'


# ---------------------------------------------------------------- network

MAX_FAILS = 20   # this many failed requests in a row mean the site is down


def blocked(error):
    return getattr(error, 'code', None) in (403, 429)


def must_stop(error, streak):
    """Should a long scan end after this error: the site blocked us, or MAX_FAILS requests in a row failed (streak counts them)."""
    return blocked(error) or streak >= MAX_FAILS


def warn(text):
    """Log line that GitHub also shows as a warning on the page of the run, for sources the whole site depends on."""
    print(f'::warning::{text}', file=sys.stderr)


def get(url, data=None, tries=3):
    body = data and urllib.parse.urlencode(data).encode()
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(url, data=body, timeout=60) as r:
                return r.read().decode('iso8859-9')  # the registration site returns Turkish Latin-5 text
        except Exception as e:
            if attempt == tries - 1 or blocked(e):
                raise
            time.sleep(2 * (attempt + 1))


def get_bytes(url, tries=3):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; BOUN Intelligence)'})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=90) as r:
                return r.read()
        except Exception as e:
            if attempt == tries - 1 or blocked(e):
                raise
            time.sleep(2 * (attempt + 1))


# ---------------------------------------------------------------- sources that stay unreadable
# When a source fails, the old data stays and the run goes on. A source that is broken for good (a page with a new layout, a moved
# address) would then go unnoticed, so every source of the daily run leaves its result in HEALTH. The failures are kept in the
# page's data, and one that lasts turns the run red in the end: GitHub sends an e-mail about a red run.
HEALTH = {}        # source -> why this run could not read it ('' = it was read)
ALARM_AFTER = 2    # days after the first failure: the third daily run in a row without the source
ALARM_AGAIN = 7    # days until the next reminder, if the source is still broken


def unread(source, why):
    HEALTH[source] = re.sub(r'\s+', ' ', str(why) or type(why).__name__).strip()[:150]


@contextmanager
def reading(source, kept='eski liste korunuyor', say=None):
    """One source of a run. If it cannot be read, the run goes on; kept tells the log what stays instead."""
    try:
        yield
        HEALTH.setdefault(source, '')
    except Exception as e:
        unread(source, e)
        text = f'{source} okunamadı ({e}); {kept}'
        say(text) if say else print(f'  {text}', file=sys.stderr)


def filled(x):
    """x, if there is anything in it. An empty answer from a source that always has something means that its page has changed."""
    if not x:
        raise ValueError('boş geldi')
    return x


def broken_sources(old, today=None):
    """({source: [day of its first failure, reason, day of the last alarm]}, sentences to raise an alarm with). A source that
    this run did not look at (weekly and monthly scans) keeps its entry."""
    today = today or dt.date.today()
    days = lambda since: (today - dt.date.fromisoformat(since)).days
    out, alarm = {k: v for k, v in old.items() if k not in HEALTH}, []
    for source, why in HEALTH.items():
        if not why:
            continue
        since, _, told = old.get(source, [today.isoformat(), '', ''])
        if days(since) >= ALARM_AFTER and (not told or days(told) >= ALARM_AGAIN):
            told = today.isoformat()
            alarm.append(f'{source} {days(since) + 1} gündür okunamıyor ({why})')
        out[source] = [since, why, told]
    return out, alarm


def raise_alarm(alarm):
    """Hands the alarm to the workflow. Its last step fails with it, after the data of the run has been committed."""
    if alarm and os.environ.get('GITHUB_OUTPUT'):
        with open(os.environ['GITHUB_OUTPUT'], 'a', encoding='utf-8') as f:
            f.write(f'alarm={"; ".join(alarm)}\n')


BOUNOT = 'https://www.bounot.com/'
NOTE_FIELDS = ['Not Başlığı', 'Ders', 'Bölüm', 'Hoca', 'Dosya Sayısı', 'Toplam Boyut', 'Yükleyen', 'Yükleme Tarihi', 'Dosya İçeriği']


def get_utf8(url, tries=3):
    req = urllib.request.Request(url, headers={'User-Agent': 'Mozilla/5.0 (compatible; BOUN Intelligence)'})
    for attempt in range(tries):
        try:
            with urllib.request.urlopen(req, timeout=60) as r:
                return r.read().decode('utf-8', 'replace')
        except Exception as e:
            if attempt == tries - 1 or blocked(e):
                raise
            time.sleep(2 * (attempt + 1))


def parse_note(page):
    """Bounot note page -> [title, course code, instructor, upload date] ('' if there is no instructor).
    "Ders" (course) can appear in the title too, so the course code is taken as the single word right before
    "Bölüm" (department)."""
    t = re.sub(r'<(script|style)\b.*?</\1\s*>', '', page, flags=re.S | re.I)  # (the tag name is written only once)
    t = re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', t)))
    a = t.find('Not Başlığı ')
    t = t[a:t.find('Dosya İçeriği', a)] if a >= 0 else ''
    m = re.search(r'Not Başlığı (.*) Ders (\S+) Bölüm (.*?) Hoca (.*?) Dosya Sayısı .*? Yükleme Tarihi (\S+)', t)
    if not m:
        return ['', '', '', '']
    hoca = '' if m.group(4).strip() in ('', 'Belirtilmemiş') else m.group(4).strip()
    return [m.group(1).strip(), m.group(2).upper(), hoca, m.group(5)[:10]]


def fetch_notes(old, full=False, delay=1.2):
    """{path: [title, course, instructor, date]}; path = 'note/337/math111-...'. Only notes that are new in the sitemap
    are read."""
    paths = [u.split('bounot.com/', 1)[1] for u in re.findall(r'<loc>([^<]+)</loc>', get_utf8(BOUNOT + 'sitemap.xml')) if '/note/' in u]
    if not paths:   # a maintenance page can also answer 200: an empty list would delete every stored note
        raise ValueError('sitemap boş geldi')
    out, new = {}, 0
    for p in paths:
        if p in old and not full:
            out[p] = old[p]
            continue
        try:
            rec = parse_note(get_utf8(BOUNOT + p))
            if not rec[0]:   # another page came instead of the note, or the page layout changed
                raise ValueError('not bilgisi yok')
            out[p], new = rec, new + 1
        except Exception as e:
            if blocked(e):
                raise
            print(f'  Bounot notu okunamadı: {p} ({e})', file=sys.stderr)
            if p in old:
                out[p] = old[p]
        time.sleep(delay)
    return out, new


# ---------------------------------------------------------------- academic calendar and official announcements

TAKVIM = 'https://akademiktakvim.bogazici.edu.tr/'
AYLAR = ['ocak', 'şubat', 'mart', 'nisan', 'mayıs', 'haziran', 'temmuz', 'ağustos', 'eylül', 'ekim', 'kasım', 'aralık']
# Announcements: in the university's content system, every office's /announcements list has the same structure. Only the
# title, date and link are taken.
NEWS_SOURCES = [
    ('genel', 'Boğaziçi', 'https://bogazici.edu.tr/tr/announcements'),
    ('oidb', 'Öğrenci İşleri', 'https://oidb.bogazici.edu.tr/tr/announcements'),
    ('intl', 'Uluslararası İlişkiler', 'https://intl.bogazici.edu.tr/en/announcements'),
    ('sks', 'SKS', 'https://sks.bogazici.edu.tr/tr/announcements'),
    ('yurtlar', 'Yurtlar', 'https://yurtlar.bogazici.edu.tr/tr/announcements'),
    ('yadyok', 'YADYOK', 'https://yadyok.bogazici.edu.tr/tr/announcements'),
    ('library', 'Kütüphane', 'https://library.bogazici.edu.tr/tr/announcements'),
    ('bilgiislem', 'Bilgi İşlem', 'https://bilgiislem.bogazici.edu.tr/tr/announcements'),
    ('mediko', 'Mediko', 'https://mediko.bogazici.edu.tr/tr/announcements'),
    ('spor', 'Spor', 'https://sporsube.bogazici.edu.tr/tr/announcements'),
]


FINALS = 'https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx'


def parse_finals(page):
    """Final exam schedule page -> (semester, [[date, start, end, course, instructor (students), room text], ...]).
    Slot times can change from day to day (e.g. Friday), so every row carries its own times."""
    term = re.search(r'<small>(\d{4}/\d{4}-\d)</small>', page)
    rows, day, slot = [], None, None
    for m in re.finditer(r'<h2>\s*(\d{2})/(\d{2})/(\d{4})[^<]*</h2>|<h2 class="box_head">\s*SLOT (\d+) \((\d\d:\d\d)-(\d\d:\d\d)\)'
                         r'|<tr><td[^>]*>(.*?)</td><td[^>]*>(.*?)</td><td[^>]*>(.*?)</td></tr>', page, re.S):
        if m.group(1):
            day = f'{m.group(3)}-{m.group(2)}-{m.group(1)}'
        elif m.group(4):
            slot = [m.group(5), m.group(6)]
        elif day and slot:
            rows.append([day] + slot + [_clean(x) for x in m.group(7, 8, 9)])
    return (term.group(1) if term else ''), rows


def final_rooms(raw, rooms):
    """'EF106,116,206' / 'BMA2,A3' / 'M1170,1171' / 'TÜM NEW HALL' -> our room names (those that do not match are skipped).
    In the list, the rooms after the first one are written without the building; the building is taken from the first
    room that matches."""
    key = lambda r: re.sub(r'(?<=[A-Z])0+(?=\d)', '', re.sub(r'[^A-Z0-9]', '', r.upper().replace('İ', 'I')))
    by = {}
    for r in rooms:
        by.setdefault(key(r), r)
    raw = raw.upper()
    if 'TÜM NEW HALL' in raw or 'TUM NEW HALL' in raw:
        return [r for r in rooms if r.startswith('NH ')]
    out, bld = [], ''
    for i, tok in enumerate(t.strip() for t in raw.split(',') if t.strip()):
        hit = by.get(key(bld + tok)) if i and bld else None
        hit = hit or by.get(key(tok))
        if hit:
            bld = bld or hit.split()[0]
            if hit not in out:
                out.append(hit)
        elif not i:
            bld = re.match(r'^[^\d]*', tok).group(0).strip()
    return out


def fetch_finals(rooms, old):
    """Final and make-up exam schedule (one page each). The matching classrooms are added to every row.
    An empty list (e.g. a maintenance page) does not replace a stored list, unless the page has moved on to a new semester."""
    term, lists = '', {}
    for k, url in (('rows', FINALS), ('ex', FINALS + '?p=ex')):
        page = get_utf8(url)
        if '</html>' not in page:
            raise ValueError('yarım sayfa geldi')
        page_term, rows = parse_finals(page)
        term = term or page_term
        if page_term and page_term != term:   # one of the two pages can move on to the new semester before the other
            rows = []
        lists[k] = [r + [final_rooms(r[5], rooms)] for r in rows]
        time.sleep(1)
    if not term:
        unread('final programı', 'sayfada dönem yok')
    if not any(lists.values()):
        term = term or old.get('term', '')
    for k, name in (('rows', 'sınav'), ('ex', 'E/mazeret')):
        if not lists[k] and old.get(k) and term == old['term']:
            print(f'  final programı: {name} listesi boş geldi; eski liste korunuyor', file=sys.stderr)
            lists[k] = old[k]
    return {'term': term, **lists}


def finals_file(vdir, term):
    return vdir / 'finaller' / (term.replace('/', '-') + '.json')   # 2026/2027-1 -> veri/finaller/2026-2027-1.json


def refresh_finals(vdir, terms, old):
    """The exam schedule matched to the classrooms of these semesters, or the old schedule if it cannot be read. Registration has one
    page, for the newest semester: when it moves on, the finished schedule goes to veri/finaller and stays on the course pages."""
    finals = old
    with reading('final programı', 'eski program korunuyor'):
        finals = fetch_finals(sorted(set().union(*(t['rooms'] for t in terms.values()))), old)
        print(f'  final programı: {len(finals["rows"])} sınav, {len(finals["ex"])} E/mazeret', file=sys.stderr)
    if old.get('rows') and finals['term'] != old['term']:
        f = finals_file(vdir, old['term'])
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(old, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
        print(f'  final programı: {old["term"]} saklandı, sayfa {finals["term"]} dönemine geçti', file=sys.stderr)
    return finals


FINALS_SOON = 3   # days before the first exam


def exams_near(finals, today=None):
    """Are the exams in the schedule about to start or in progress? Their hours and rooms can still change on the same day."""
    today = today or dt.date.today()
    days = [r[0] for k in ('rows', 'ex') for r in finals.get(k, [])]
    return bool(days) and min(days) <= (today + dt.timedelta(FINALS_SOON)).isoformat() and today.isoformat() <= max(days)


REQS = 'https://registration.bogazici.edu.tr/scripts/prerequisitecheck.asp'


def _code(c):
    """'CMPE250' / 'AD 132' -> 'CMPE 250'."""
    m = re.match(r'^([A-Z]{2,5})\s*(\w{3})$', c.strip().upper())
    return f'{m.group(1)} {m.group(2)}' if m else c.strip()


def parse_requisites(page):
    """Registration prerequisite page -> {'CMPE 250': {'p': [row, ...],
    'g': [GPA, final year, 3rd year, consent AND, consent OR], 'c': [corequisite]}}.
    Prerequisite rows are kept as written in registration (course codes with a space, ';' as separator)."""
    rows = lambda sec: [[re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', td))).strip() for td in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]
                        for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', sec, re.S)]
    secs = {re.sub(r'<[^>]+>', '', x.split('</big>')[0]).strip().lower(): x for x in re.split(r'<strong><big>', page)[1:]}
    out = {}
    fix = lambda t: re.sub(r'\b([A-Z]{2,5})\s*(\d{3}|\d{2}[A-Z])\b', r'\1 \2', t).strip().rstrip(';').strip()
    for k, sec in secs.items():
        for r in rows(sec):
            if len(r) < 2 or r[0] in ('', 'Course'):
                continue
            c = _code(r[0])
            if k.startswith('course prerequisites') and fix(r[1]):
                out.setdefault(c, {}).setdefault('p', []).append(fix(r[1]))
            elif k.startswith('gpa') and len(r) >= 6:
                g = [float(r[1] or 0), r[2] == 'YES', r[3] == 'YES', r[4] == 'YES', r[5] == 'YES']
                if any(g):
                    out.setdefault(c, {})['g'] = g
            elif k.startswith('corequisites') and fix(r[1]):
                out.setdefault(c, {}).setdefault('c', []).append(fix(r[1]))
    return out


def fetch_requisites():
    """The whole prerequisite / corequisite table in one request (an empty course query returns the full list)."""
    body = urllib.parse.urlencode({'abbr': '', 'code': ''}).encode()
    req = urllib.request.Request(REQS, data=body, headers={'User-Agent': 'Mozilla/5.0 (compatible; BOUN Intelligence)'})
    with urllib.request.urlopen(req, timeout=90) as r:
        return parse_requisites(r.read().decode('iso8859-9', 'replace'))


ADAYLAR = 'https://adaylar.bogazici.edu.tr/tr-TR/'
AYLAR_URL = ['Aralik', 'Kasim', 'Ekim', 'Eylul', 'Agustos', 'Temmuz', 'Haziran', 'Mayis', 'Nisan', 'Mart', 'Subat', 'Ocak']


def parse_transfer(page):
    """Internal transfer page in the adaylar.bogazici.edu.tr archive -> (title, [{f: faculty, p: program, u: program page,
    k2, k3: 2nd and 3rd year quota (None = not opened), gno, tno, diger, iletisim}])."""
    t = re.search(r'<div class="programkontenjan">\s*<h2>(.*?)</h2>', page, re.S)
    out, fac = [], ''
    marks = [(m.start(), m.group(1)) for m in re.finditer(r'<li data-id="[^"]*"><a>(.*?)</a>', page)]
    for i, (pos, name) in enumerate(marks):
        end = marks[i + 1][0] if i + 1 < len(marks) else len(page)
        block = page[pos:end]
        if 'class="insinfo"' in block[:400]:
            fac = _clean(name)
            continue
        if 'class="subcontext"' not in block[:400]:
            continue
        rows = {_clean(a).rstrip('*'): b for a, b in re.findall(r'<td width="30%">\s*(.*?)<td>\s*<td>(.*?)<td>\s*</tr>', block, re.S)}
        kont = _clean(rows.get('Kontenjan', ''))
        k = lambda n: (lambda m: int(m.group(1)) if m else None)(re.search(rf'{n}\.\s*Sınıf\s*:\s*(\d+)', kont))
        on = rows.get('Ön Değerlendirme Koşulları', '')
        tno = re.search(r'TNO\)?\*?\s*(?:</strong>)?\s*(?:<br[^>]*>)?\s*([\d.,]+\s*/\s*4[.,]00)', on)
        dig = re.search(r'Diğer\*?(.*?)(?:<small|\* Bu koşul|$)', on, re.S)
        u = re.search(r'<div class="plink">\s*<a href="([^"]+)"', block)
        out.append({'f': fac, 'p': _clean(name), 'u': u.group(1) if u else '', 'k2': k(2), 'k3': k(3), 'kt': kont,
                     'gno': _clean(rows.get('GNO', '')), 'tno': _clean(tno.group(1)) if tno else '',
                     'diger': _clean(dig.group(1)).strip(' :') if dig else '', 'iletisim': _clean(rows.get('İletişim Bilgileri', ''))})
    return (_clean(t.group(1)) if t else ''), out


def fetch_transfer(today=None):
    """The most recently published internal transfer archive page (tried month by month, going back; empty if there is none)."""
    y = (today or dt.date.today()).year
    for yy in (y + 1, y, y - 1):
        for m in AYLAR_URL:
            url = f'{ADAYLAR}Arsiv/{m}{yy}/Kurum_Ici_Yatay_Gecis/iktisat'
            try:
                page = get_utf8(url, tries=1)
            except Exception as e:
                if blocked(e):
                    return {}
                continue
            finally:
                time.sleep(0.4)
            title, rows = parse_transfer(page)
            if rows:
                return {'t': title, 'url': url, 'rows': rows}
    return {}


CONTENT_BOX = 'inner-page__content-description'   # every bogazici.edu.tr announcement and program page has it


def fetch_apply_news(prev=(), delay=0.8):
    """ÇAP, minor and internal transfer announcements (bogazici.edu.tr): title, date, link, PDF attachments and the
    sentence with the application dates. The page of an announcement that was read before is not opened again (the
    attachments and dates in prev are used)."""
    known = {x[2]: x for x in prev}
    seen, out = set(), []
    for q in ('Çift Ana Dal', 'Yan Dal', 'Yatay Geçiş'):
        items = [x[:3] for x in prev]
        with reading(f'"{q}" duyuruları', 'eldekiler korunuyor'):
            items = filled(parse_announcements(get_utf8('https://bogazici.edu.tr/tr/announcements?Keyword=' + urllib.parse.quote(q))))
        time.sleep(delay)
        for d, t, u in items:
            if u in seen or not re.search(r'(?i)çift ana dal|çap|yan dal|yatay geçiş', t):
                continue
            seen.add(u)
            out.append([d, t, u])
    out.sort(key=lambda x: x[0], reverse=True)
    res = []
    for d, t, u in out[:24]:
        pdfs, when = [], None   # None: the page could not be read, the next run tries again
        if u in known and known[u][5] is not None:
            res.append([d, t, u, known[u][3], [x for x in known[u][4] if x[1].startswith('http')], known[u][5]])
            continue
        try:
            page = get_utf8(u)
            start = page.find(CONTENT_BOX)
            if start < 0:
                raise ValueError('beklenmeyen sayfa')
            body = page[start:]
            body = body[:body.find('Güncel Duyurular')] if 'Güncel Duyurular' in body else body[:30000]
            for href, txt in re.findall(r'<a [^>]*href="([^"]+\.(?:pdf|xlsx?|docx?))"[^>]*>(.*?)</a>', body, re.S | re.I):
                if href.startswith('http') and href not in [x[1] for x in pdfs]:  # skip relative/broken links
                    pdfs.append([_clean(txt) or 'Dosya', href])
            ay = r'(?:Ocak|Şubat|Mart|Nisan|Mayıs|Haziran|Temmuz|Ağustos|Eylül|Ekim|Kasım|Aralık)'
            m = re.search(rf'(\d{{1,2}}(?:\s+{ay})?(?:\s+\d{{4}})?\s*[-–]\s*\d{{1,2}}\s+{ay}\s+\d{{4}})\s+tarihleri arasında', _clean(body))
            when = re.sub(r'\s*[-–]\s*', ' – ', m.group(1)) if m else ''
        except Exception as e:
            print(f'  duyuru okunamadı, sonraki çalışmada yeniden denenecek: {u} ({e})', file=sys.stderr)
        time.sleep(delay)
        kind = 'cap' if re.search(r'(?i)çift ana dal|çap', t) else 'yandal' if re.search(r'(?i)yan dal', t) else 'yatay'
        res.append([d, t, u, kind, pdfs, when])
    return res


def _c(x):
    return re.sub(r'\s+', ' ', (x or '').replace(' ', ' ')).strip()

YATAY_LABELS = [('Program', 'prog'), ('Başvuran program', 'from'), ('2. sınıf kontenjanı', 'k2'), ('3. sınıf kontenjanı', 'k3'),
                ('Asgari GNO', 'gno'), ('Aynı puan türünde asgari YKS sıralaması', 'yks'), ('Asgari transfer kredisi', 'kredi'),
                ('Asgari TNO', 'tno'), ('Diğer koşullar', 'diger'), ('Ek belgeler', 'belge'), ('İletişim bilgileri', 'iletisim')]


_TAIL = ('İLİŞKİLER', 'DANIŞMANLIK', 'EDEBİYATLARI', 'MÜHENDİSLİĞİ', 'GENETİK', 'ÖĞRETMENLİĞİ', 'TEKNOLOJİLERİ', 'SİSTEMLERİ', 'TİCARET', 'İŞLETMECİLİĞİ', 'ARAŞTIRMASI')


def split_majors(cell):
    """Major names written one below the other in a cell -> list; joins names that wrapped to the next line."""
    out = []
    for line in (l.strip() for l in (cell or '').split('\n')):
        if not line:
            continue
        if out and (re.search(r'(&|\bVE|ULUSLARARASI|PSİKOLOJİK|ELEKTRONİK|:)$', out[-1]) or line.split()[0] in _TAIL):
            out[-1] += ' ' + line
        else:
            out.append(line)
    return [_c(x) for x in out]


def tr_title(x):
    """'İKTİSADİ VE İDARİ BİLİMLER FAKÜLTESİ' -> 'İktisadi ve İdari Bilimler Fakültesi' (with the Turkish I/İ rule)."""
    low = x.replace('I', 'ı').replace('İ', 'i').lower()
    words = [w if w in ('ve', 'ile') else (w[:1].replace('i', 'İ').upper() + w[1:]) for w in low.split()]
    return ' '.join(words)


def parse_quota_pdf(data):
    """Quota and application requirements PDF -> ('cap'|'yandal', rows) or ('yatay', rows).
    ÇAP/minor: [faculty, program, major, quota, gno, explanation, contact]
    Transfer:  [faculty, program, applying program, 2nd year, 3rd year, gno, yks, credits, tno, other, documents, contact]"""
    import pdfplumber
    rows, kind, fak, prog = [], None, '', ''
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            lines = [l.strip() for l in (page.extract_text() or '').split('\n') if l.strip()]
            f = next((l for l in lines[:4] if re.search(r'FAKÜLTESİ|YÜKSEKOKULU', l) and 'KONTENJAN' not in l), '')
            if f:  # continuation pages have no faculty title: carry on with the previous one
                fak, prog = tr_title(_c(f)), ''
            for t in page.extract_tables():
                cells = [[_c(c) for c in r] for r in t]
                head = ' '.join(' '.join(r) for r in cells[:3])
                if 'Kontenjan' in head and ('Ana Dal' in head):
                    kind = kind or ('cap' if 'ÇAP' in head else 'yandal')
                    for raw in t:
                        r = [_c(c) for c in raw]
                        v = [x for x in r if x]
                        if not v or 'Ana Dal Programı' in v:
                            continue
                        # columns: program, major, quota, gno, explanation, contact (an empty program continues the one above)
                        nz = [(i, x) for i, x in enumerate(r) if x]
                        cols = sorted({i for i, _ in nz})
                        if len(r) >= 16:
                            g = lambda k: _c(' '.join(x for i, x in enumerate(r) if k * 3 <= i < k * 3 + 3))
                            p, ana, kon, gno, aci, ile = (g(k) for k in range(6))
                            ana = [y for k in range(3, 6) if k < len(raw) for y in split_majors(raw[k])]
                        else:
                            continue
                        if p:
                            prog = p
                        if not ana and not kon:
                            continue
                        rows.append([fak, prog, ana, kon, gno, aci, ile])
                elif any(x == 'Program' for r in cells for x in r):
                    kind = kind or 'yatay'
                    progs, pend = {}, None
                    for r in cells:
                        lab = next((key for x in r for name, key in YATAY_LABELS if x == name), None)
                        vals = [x for x in r if x and not any(x == n for n, _ in YATAY_LABELS)]
                        if lab is None:
                            if vals:
                                pend = vals
                            continue
                        use = vals if vals else (pend or [])
                        pend = None
                        for j, x in enumerate(use):
                            progs.setdefault(j, {})[lab] = x
                    for j in sorted(progs):
                        d = progs[j]
                        if d.get('prog'):
                            rows.append([fak] + [d.get(k, '') for _, k in YATAY_LABELS])
    return kind, rows


# ---------------------------------------------------------------- HSS course list
# Every semester, HSS PDFs are published in the "Announcements" box on registration's login page
# ("HSS 2026 FALL COURSE LIST", "HSS COURSE FULL LIST"). Each PDF is read once; the first course code in the first
# lines of a table row is that row's course (the code is sometimes written without a space: "FILM302").
BUIS_LOGIN = 'https://registration.bogazici.edu.tr/buis/Login.aspx'
HSS_CODE = re.compile(r'(?<![A-Z])([A-Z]{2,5}) ?(\d{3}|\d{2}[A-Z])(?![A-Za-z0-9])')


def hss_code(cell):
    """A cell of the HSS table -> 'FILM 302' or None (rows where the department name is split over two lines have no code)."""
    for line in (cell or '').split('\n')[:3]:
        m = HSS_CODE.search(line)
        if m:
            return f'{m.group(1)} {m.group(2)}'
    return None


def parse_hss_pdf(data):
    import pdfplumber
    codes = set()
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        for page in pdf.pages:
            for table in page.extract_tables():
                for row in table:
                    if row and row[0] and not row[0].startswith('DEPARTMENT'):
                        c = hss_code(row[0])
                        if c:
                            codes.add(c)
    return codes


def fetch_hss(prev=None):
    """{'files': {pdf: [title, [codes]]}, 'codes': [union of all]}. A PDF that was already read is not downloaded again;
    if the list disappears or cannot be read, the old data is kept."""
    prev = prev or {}
    page = get_utf8(BUIS_LOGIN)
    a = page.find('id="duyhaber"')
    if a < 0:
        raise ValueError('duyuru kutusu yok')
    body = page[a:page.find('</ul>', a)]
    links = []
    for href, txt in re.findall(r"<a[^>]*href=['\"]([^'\"]+)['\"][^>]*>(.*?)</a>", body, re.S):
        title = _clean(txt)
        if re.search(r'(?i)\bHSS\b', title) and href.lower().endswith('.pdf'):
            links.append((title, urllib.parse.urljoin(BUIS_LOGIN, href)))
    old = prev.get('files', {})
    files = {}
    for title, url in links:
        if old.get(url, [None, []])[1]:
            files[url] = [title, old[url][1]]
            continue
        try:
            codes = sorted(parse_hss_pdf(get_bytes(url)))
        except Exception as e:
            print(f'  HSS PDF okunamadı ({e})', file=sys.stderr)
            unread('HSS listesi', e)
            codes = []
        if codes:
            files[url] = [title, codes]
    if not files:
        return prev
    return {'files': files, 'codes': sorted(set().union(*(set(v[1]) for v in files.values())))}


QUOTA_KINDS = {'cap': r'çift ana dal|\bçap\b', 'yandal': r'yan dal', 'yatay': r'kurum içi yatay'}


def fetch_quotas(news, prev=None):
    """Turns the newest 'Kontenjan ve Başvuru Koşulları' (quotas and application requirements) PDFs in the announcements
    into text and then into tables.
    Per kind: {'src': [date, announcement, announcement link, pdf link, application date], 'rows': [...]}.
    A PDF that was read before is not downloaded again; if a PDF cannot be read, the old table is kept."""
    prev = prev or {}
    out = {}
    for kind, pat in QUOTA_KINDS.items():
        cands = []
        for d, t, u, _k, pdfs, when in news:
            for name, href in pdfs:
                key = urllib.parse.unquote(name + ' ' + href).replace('_', ' ')
                if not href.lower().endswith('.pdf') or not re.search(r'(?i)kontenjan', key) or not re.search(r'(?i)' + pat, key):
                    continue
                if kind == 'yandal' and re.search(r'(?i)çift ana dal', key):
                    continue
                cands.append([d, t, u, urllib.parse.urljoin(u, href), when])
        cands.sort(key=lambda x: x[0], reverse=True)
        old = prev.get(kind)
        for src in cands[:3]:
            if old and old.get('src', [None] * 4)[2:4] == src[2:4] and old.get('rows'):   # the same file name in a new announcement is a new file
                out[kind] = {'src': src, 'rows': old['rows']}
                break
            try:
                got, rows = parse_quota_pdf(get_bytes(src[3]))
            except Exception as e:
                print(f'  {kind} PDF okunamadı ({e})', file=sys.stderr)
                unread('kontenjan tabloları', e)
                continue
            if rows and got == kind:
                out[kind] = {'src': src, 'rows': rows}
                break
            unread('kontenjan tabloları', f'{kind} PDF\'inde beklenen tablo yok')
        else:
            if old:
                out[kind] = old
    return out


# ---------------------------------------------------------------------
# Course history (who taught it in which semester since 2019/20) and course descriptions.
# Not embedded in index.html: veri/dersler/<DEPT>.json (opening a course page downloads only that department)
# and veri/hocalar.json (instructor -> courses taught and their semesters). Past semesters are scanned once;
# the Monday run rescans the current semesters (watched ones are rescanned every day), adds any missing semester and refreshes the descriptions.
# ---------------------------------------------------------------------
HIST_FROM = 2019
short_term = lambda t: f'{t[2:4]}/{t[7:9]}-{t[-1]}'          # 2019/2020-1 -> 19/20-1
long_term = lambda t: f'20{t[:2]}/20{t[3:5]}-{t[-1]}'


def parse_hist(page):
    """Department page -> {course.section: [name, instructor]}. Columns are found from the header (older semesters have no
    Quota column)."""
    m = re.search(r'<tr[^>]*>((?:(?!</tr>).)*Code\.Sec(?:(?!</tr>).)*)</tr>', page, re.S)
    if not m:
        return {}
    hdr = [_clean(x) for x in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', m.group(1), re.S)]
    col = {k: next((i for i, x in enumerate(hdr) if x.startswith(k)), None) for k in ('Code', 'Name', 'Instr')}
    if None in col.values():
        return {}
    out = {}
    for tr in re.findall(r'<tr class="schtd[^"]*">(.*?)</tr>', page, re.S):
        td = cells(tr)
        if len(td) <= max(col.values()) or not td[col['Code']]:
            continue
        code = re.sub(r'^([A-Z]+)\s*', r'\1 ', td[col['Code']])
        if code not in out:
            out[code] = [td[col['Name']], '' if 'STAFF' in td[col['Instr']] else td[col['Instr']]]
    return out


def dept_links(term):
    """Links of the semester's department pages. Half a list or another page is an error, because departments missing from it would be deleted."""
    sel = get(BASE + 'schdepsel.asp', {'semester': term})
    if 'Course Schedule' not in sel or '</html>' not in sel:
        raise ValueError('beklenmeyen bölüm listesi')
    return sorted(set(re.findall(r"sch\.asp\?[^\"']*", sel)))


def dept_page(link):
    """Schedule page of a department. Under load registration sometimes returns half a page or another page: it is requested again
    a few times, slowly, and then it is an error, so that a partial list never replaces the stored data. The page of a department
    without courses stops after the title. A page cut off early looks the same, so it is accepted only if every try is empty."""
    always_empty = True
    for wait in (0, 3, 6):
        time.sleep(wait)
        page = get(BASE + H.unescape(link))
        if 'Code.Sec' in page and '</html>' in page:
            return page
        always_empty = always_empty and 'Course Schedule' in page and not _clean(page.partition('Course Schedule')[2])
    if not always_empty:
        raise ValueError(f'beklenmeyen bölüm sayfası: {link}')
    return page


def dept_pages(links, workers, budget=10 * 60):
    """Pages of all departments, in the order of links. The first page that cannot be read ends the scan (so does running out of
    budget seconds), because without it the semester would be incomplete."""
    deadline, stop = time.time() + budget, []

    def one(link):
        if stop:
            raise stop[0]
        try:
            if time.time() > deadline:
                raise TimeoutError('süre doldu')
            return dept_page(link)
        except Exception as e:
            stop.append(e)
            raise
    with ThreadPoolExecutor(workers) as ex:
        return list(ex.map(one, links))


def scan_history_term(term, budget=10 * 60):
    """Courses of the semester: {course.section: [name, instructor]}. None if it is empty or a page cannot be read, so that half a
    semester never replaces the stored one."""
    try:
        pages = [parse_hist(page) for page in dept_pages(dept_links(term), 4, budget)]
    except Exception as e:
        print(f'  ders geçmişi: {term} ({e})', file=sys.stderr)
        return None
    res = {}
    for p in pages:
        res.update(p)
    return res or None


# Some departments write course codes in mixed case ("ChE 110"): the letter part is case-insensitive and upper-cased later.
# Spelling differences are accepted too: "( 3+0+0 )", "ECTS: 4", "3 / ECTS: 7", "AKTS 8", "0 Pass/Fail ECTS 3".
_HEAD = (r'([A-Za-z]{2,5})\s?(\d{2,3}[A-Za-z0-9]?)\s+(.+?)\s*\(\s*(\d+\s*\+\s*\d+\s*\+\s*\d+)\s*\)\s*(\d+(?:[.,]\d+)?)?'
         r'\s*(?:Pass\s*/\s*Fail|P\s*/\s*F|Non-?credit)?\s*(?:/\s*)?(?:(?:ECTS|AKTS)\s*:?\s*(\d+(?:[.,]\d+)?))?'
         r'(?:\s*(?:Pass\s*/\s*Fail|P\s*/\s*F|Non-?credit))?')
DESC_HEAD = re.compile('^' + _HEAD + r'\s*$')
# On some pages a heading is not at the start of a line but inside the previous course's paragraph ("... English. FLED 316
# Varieties of English (3+0+0) 3 ECTS: 4 (İngilizcenin Türleri) Development ..."). Such headings are moved to their own line,
# otherwise the description sticks to the previous course and this course loses its own. A course name in a prerequisite
# sentence ("Prerequisite: CMPE 150 ... (3+0+2)") is not split off.
_HEAD_INLINE = re.compile(r'(?<![A-Za-z0-9])' + _HEAD.replace('(.+?)', r'([A-ZÇĞİÖŞÜ][^()\n]{1,160}?)', 1))


def split_inline_heads(line):
    out, rest = [], line
    while True:
        m = next((m for m in _HEAD_INLINE.finditer(rest)
                  if (m.start() == 0 or rest[:m.start()].rstrip()[-1:] in '.;:!?)]"”')
                  and not re.search(r'(?i)(pre-?requisites?|co-?requisites?|ön\s*koşul|önkoşul)\W*$', rest[max(0, m.start() - 40):m.start()].rstrip(' .,;:'))
                  and m.end() - m.start() < 220), None)
        if not m:
            out.append(rest)
            return [x for x in (y.strip() for y in out) if x]
        if m.start():
            out.append(rest[:m.start()])
        out.append(rest[m.start():m.end()])
        rest = rest[m.end():].lstrip()
        tm = re.match(r'\([^()]{2,120}\)', rest)   # the Turkish name right after the heading: "(İngilizcenin Türleri)"
        if tm:
            out.append(tm.group(0)); rest = rest[tm.end():].lstrip()


# Headings the two patterns above do not cover. If such a line is not seen as a heading, it and the text under it stick to the
# course before it (about 400 lines on the program pages):
#   several courses at once     "AE 480-499 Special Topics (3+0+0) 3 ECTS 5", "IE 490, IE 493 - IE 499 ...", "PSY 48A-Z ..."
#   no hours                    "AD 790 Ph.D. Thesis in Management ECTS 120", "HTR 311 History of the Turkish Republic I 2 ECTS 3"
#   hours on the next line      "PRED 214 Language Development" / "(Dil Gelişimi) (3+0+0) 3 ECTS 5"
#   odd signs after the code    "ED540: Social Contexts ...", "SCED 663- Fundamental Research ..."
_CODE = r'[A-Za-z]{2,5}\s?\d{2,3}[A-Za-z0-9]?'
_ODD_HEAD = re.compile(rf'\W*({_CODE})\b((?:\s*(?:[-–,/&]|and\b)\s*(?:(?:[A-Za-z]{{2,5}}\s?)?\d{{2,3}}[A-Z0-9]?|[A-Z])\b|\s+[A-Z]{{2,5}}\s?\d{{2,3}}[A-Z0-9]?\b)*)'
                       r'\s*[-–:]?\s+(["“A-ZÇĞİÖŞÜ0-9].+)')
_HOURS = re.compile(r'\(\s*(\d+)\s*\+\s*(\d+)\s*\+?\s*(\d+)\s*\)')
# ECTS is misspelled on some pages ("ETCS 8", "ECST 6", "ECS 2", "EC 6", and once with Cyrillic letters)
_ECTS = r'(?:ECTS|AKTS|ETCS|ECST|ECS|EC|\u0410\u041aTS)\b\W*'
_ECTS_NUM = re.compile(rf'(?i)\b{_ECTS}(\d+(?:[.,]\d+)?)')
_NO_GRADE = r'\(?\s*(?:pass\s*/\s*fail|p\s*/\s*f|non-?credit|NC\b)\s*\)?'
# What can be left of a heading at the start of the description: "Pass / Fail", "(ECTS 5)", "> ECTS 8", "- Pass/Fail"
_HEAD_REST = re.compile(rf'(?i)[\s>,/–-]*(?:{_NO_GRADE}|\(?\s*{_ECTS}(\d+(?:[.,]\d+)?)\s*\)?|ECTS(?=\s*(?:\(|$)))\s*')


def odd_head(lines, i):
    """The heading that starts at lines[i] in one of the forms above -> (code, fields, number of lines), or None. code is '' if the
    heading is about several courses: its text belongs to none of them."""
    m = _ODD_HEAD.match(lines[i])
    if not m or DESC_HEAD.match(lines[i]) or _HEAD_INLINE.match(lines[i]):
        return None
    text, used = m[3], 1
    if len(text) > 200 or not (_HOURS.search(text) or _ECTS_NUM.search(text)):
        # The rest of the heading is on the next one or two lines: the Turkish name in parentheses, the hours
        if len(text) > 130 or text.endswith('.'):
            return None
        for n in lines[i + 1:i + 3]:
            if len(n) > 200 or _ODD_HEAD.match(n) or not (n.startswith('(') or _HOURS.search(n)):
                break
            name = n[:_HOURS.search(n).start()].strip() if _HOURS.search(n) else ''
            text = text + n[len(name):] if name and text.endswith(name) else f'{text} {n}'   # the name written twice
            used += 1
            if _HOURS.search(n):
                break
        if used == 1 and not m[2]:
            return None
    if m[2]:
        return '', None, used
    h = _HOURS.search(text)
    e = _ECTS_NUM.search(text, h.end() if h else 0)
    if h:
        name, rest = text[:h.start()], text[h.end():]
    else:   # "History of the Turkish Republic I 2 ECTS 3", "M.S. Thesis (Yüksek Lisans Tezi) ECTS 60"
        c = re.search(r'\s(\d+)\s*$', text[:e.start()]) if e else None
        name, rest = (text[:c.start()], text[c.start():]) if c else (text[:e.start()], text[e.start():]) if e else (text, '')
    credit = re.match(r'\s*(\d+(?:[.,]\d+)?)', rest)
    # The Turkish name before the hours, unless it is on its own line after the heading
    tr = None if lines[i + used:] and re.fullmatch(r'\(.*\)', lines[i + used]) else re.search(r'\(((?:[^()]|\([^()]*\))+)\)\s*$', name)
    return re.sub(r'([A-Z]+) ?', r'\1 ', m[1].upper(), count=1), [(name[:tr.start()] if tr else name).strip(' -–'), tr[1].strip() if tr else '',
        '+'.join(h.groups()) if h else '', credit[1] if credit else '', e[1] if e else '', '', ''], used


def section_title(line):
    """A title between the courses ("SUMMER TRAINING", "(ii) Caucasian Languages") or an elective without a code ("HSS HSS Elective
    3 ECTS 4", "Department / Complementary Elective (3+0+0) 3 ECTS 6"): what follows is not about the course above."""
    return (len(line) < 120 and line == line.upper() and len(re.findall(r'[^\W\d_]{4,}', line)) > 1 and line[-1] not in '.,;:'
            or bool(re.fullmatch(r'\([ivx]+\) [A-Z][\w ]{3,60}', line)
                    or re.fullmatch(r'[A-Z][^().]{3,80}\s(?:\([\d+ ]+\)\s*)?\d+\s*ECTS\s*:?\s*\d+', line)
                    or re.match(r'Courses offered (?:for|by) ', line)))


def heading_lines(text):
    """Lines of the section, with the typing accidents around the headings repaired."""
    out = []
    for l in text.split('\n'):
        l = re.sub(r'\s+', ' ', l).strip()
        if not re.search(r'\w', l) and l != '(':   # "." on its own
            continue
        l = re.sub(r'^([A-Z]{2,5}) (?=\1 ?\d)', '', l)                         # "HIST HIST 336 History of ..."
        l = re.sub(r'^([A-Z]{2,5} ?\d{3})(?=[A-ZÇĞİÖŞÜ][a-zçğıöşü]{3})', r'\1 ', l)   # "HIST 213History of ..."
        # The Turkish name broken in the middle: "... ECTS 5 (" / "Çeviri I)", "(... Beklentileri (AOKA=Avrupa," / "Ortadoğu))"
        if out and len(out[-1]) < 200 and (out[-1].endswith('(') or out[-1].startswith('(') and l.endswith(')')
                                           and (out[-1] + l).count('(') == (out[-1] + l).count(')') and out[-1].count('(') > out[-1].count(')')):
            out[-1] += ' ' + l
        else:
            out.append(l)
    return out


def heading_name(s):
    """English name in a heading without what belongs to the code or the hours: "- 494 Special Topics" (HIST 489 - 494),
    "/ ED 566 Counseling Practice", "Methods of Analysis ("."""
    s = re.sub(r'^(?:[-–/]|to\b)\s*(?:[A-Z]{2,5}\s?)?\d{2,3}[A-Z]?\s+', '', s.strip()).rstrip(' (')
    return s.rstrip(' )') if s.count(')') > s.count('(') else s


def parse_desc(page):
    """COURSE DESCRIPTIONS section of a program page ->
    {code: [English name, Turkish name, hours, credits, ECTS, description, prerequisite]}."""
    out = {}
    # Removed courses are still in the page inside an HTML comment (<!--<strong>CMPE 200 ...--><strong>CMPE 210 ...);
    # if the comment is not dropped, the heading of the next course stays inside it and that course's description sticks to the
    # previous one.
    page = re.sub(r'<!--.*?-->', '', page, flags=re.S)
    for m in re.finditer(r'accordion-title[^>]*>\s*(?:COURSES? DESCRIPTIONS?|DERS TANIMLARI)[^<]*</a>.*?<dd[^>]*>(.*?)</dd>', page, re.S | re.I):
        x = re.sub(r'(?i)<br\s*/?>|</p>|</li>|</h\d>|</div>', '\n', m.group(1))
        raw = heading_lines(H.unescape(re.sub(r'<[^>]+>', '', x)).replace('\xa0', ' '))
        lines, i = [], 0
        while i < len(raw):
            odd = odd_head(raw, i)
            lines += [odd] if odd else split_inline_heads(raw[i])
            i += odd[2] if odd else 1
        cur = None
        for l in lines:
            if isinstance(l, tuple):
                cur = l[1]
                if cur:
                    out[l[0]] = cur
                continue
            hm = DESC_HEAD.match(l)
            if hm:
                cur = out[f'{hm.group(1).upper()} {hm.group(2).upper()}'] = [heading_name(hm.group(3)), '', hm.group(4).replace(' ', ''), hm.group(5) or '', hm.group(6) or '', '', '']
                continue
            if section_title(l):
                cur = None
            if not cur:
                continue
            if not cur[5]:
                # Extras after the heading that ended up on their own line
                while em := _HEAD_REST.match(l):
                    if em[1] and not cur[4]:
                        cur[4] = em[1]
                    l = l[em.end():]
                if not l:
                    continue
            # The Turkish name is in parentheses below the heading (it can contain another pair of parentheses:
            # "(Akıllı Ulaşım Sistemlerine (AUS) Giriş)"); sometimes it is on the same line as the description:
            # "(Psikodilbilimin Temelleri) Introduction ..."
            tm = re.match(r'\(((?:[^()]|\([^()]*\)){2,160})\)\s*(.*)', l) if not cur[1] and not cur[5] else None
            if tm:
                cur[1] = tm.group(1).strip()
                l = tm.group(2).lstrip(' )')
                if not l:
                    continue
            elif not cur[1] and not cur[5] and l[0] == '(' and ')' not in l and len(l) < 120:   # not closed: "(Sismolojiye Giriş"
                cur[1] = l[1:].strip()
                continue
            pm = re.match(r'(?i)pre-?requisites?\s*:?\s*(.*)', l)
            if pm:
                cur[6] = pm.group(1).strip().rstrip('.') if re.search(r'\w', pm.group(1)) else ''   # "Prerequisite: -"
                continue
            cur[5] = (cur[5] + ' ' + l).strip()
    return out


def program_page(kind, i):
    """Page of an undergraduate (lisans) or graduate (lisansustu) program. A maintenance or cut-off page is an error."""
    page = get_utf8(f'https://bogazici.edu.tr/tr/pages/{kind}-programlari/{i}')
    if CONTENT_BOX not in page or '</html>' not in page:
        raise ValueError('beklenmeyen sayfa')
    return page


def program_ids(kind, url):
    """Page numbers of the programs in the list at url."""
    ids = sorted(set(re.findall(rf'/tr/pages/{kind}-programlari/(\d+)', get_utf8(url))), key=int)
    if not ids:
        raise ValueError(f'{kind} programlarının listesi boş geldi')
    return ids


def fetch_descriptions(old, delay=0.6):
    """Course descriptions from every undergraduate and graduate program page (~110 pages). Of the entries of a course, one with
    hours and then the longest text wins; what it lacks (Turkish name, text, ...) comes from the other pages.
    If even one page cannot be read, the old descriptions stay too: we do not know which page a missing course came from."""
    out, failed = {}, False

    def add(found):
        for k, v in found.items():
            a, b = (v, out.get(k, v)) if k not in out or (v[2] > '', len(v[5])) > (out[k][2] > '', len(out[k][5])) else (out[k], v)
            out[k] = [x or y for x, y in zip(a, b)]
    for kind, list_url in [('lisans', PROGRAMS), ('lisansustu', 'https://bogazici.edu.tr/tr/pages/lisansustu-programlari/302')]:
        for i in program_ids(kind, list_url):
            time.sleep(delay)
            try:
                add(parse_desc(program_page(kind, i)))
            except Exception as e:
                if blocked(e):
                    raise
                print(f'  ders açıklamaları: {kind} programı {i} okunamadı ({e})', file=sys.stderr)
                failed = True
    if failed:
        if not out:
            unread('ders açıklamaları', 'hiçbir program sayfası okunamadı')
        add(old)
    return out


def _fold(s):
    return ''.join(c for c in normalize('NFD', s.replace('İ', 'I').replace('ı', 'i')) if not combining(c)).upper()


def _given(n):
    t = [x for x in re.sub(r'\.', '. ', n).split() if not x.endswith('.') and len(x) > 1]
    return (_fold(t[-1]), frozenset(_fold(x) for x in t[:-1])) if t else (None, frozenset())


def canon_names(names, current):
    """Merges different spellings of the same person: same surname, and the given names are a subset of the other
    spelling's given names ('UĞUR AKDOĞAN' -> 'MUSTAFA UĞUR AKDOĞAN'). Does not merge unless there is exactly one
    candidate. For someone who teaches this semester, registration's spelling is preferred (it is the address of the
    instructor page)."""
    by = defaultdict(list)
    for n in names:
        sur, g = _given(n)
        if sur:
            by[sur].append((n, g))
    canon = {n: n for n in names}
    for lst in by.values():
        for n, g in lst:
            sup = [m for m, g2 in lst if m != n and g and g < g2]
            if len(sup) == 1:
                canon[n] = sup[0]
    for n, c in list(canon.items()):   # chain: the spelling used this semester goes first
        group = [x for x, y in canon.items() if y == c]
        # If both spellings are used this semester, the choice has to be stable (set order changes from run to run): the longer one,
        # then alphabetical.
        cur = sorted((x for x in group if x in current), key=lambda x: (-len(x), x))
        if cur:
            for x in group:
                canon[x] = cur[0]
    return canon


# Registration shortens the course names: "LANGUAGE DEVELOPMENT&LITERACY IN EARLY" (cut at 40 characters), "SP.TOP.IN ...",
# "PROBABILITY&STATISTICS FOR ME". The program pages have the full names.
NAME_LIMIT = 40
NAME_SMALL = {'AND', 'OF', 'THE', 'IN', 'TO', 'FOR', 'ON', 'A', 'AN', 'WITH', 'VE'}
NAME_GROUP = re.compile(r'\s*(\([A-ZÇĞİÖŞÜ]{1,3}\s*-\s*[A-ZÇĞİÖŞÜ]{1,3}\))$')   # "(A-J)": the section is for these surnames


def name_words(s):
    """The words that count in a course name; a dot stays on a shortened word ("HIST.")"""
    return [w for w in re.findall(r'[A-Z0-9]+\.?', re.sub(r"['’]", '', _fold(s))) if w.rstrip('.') not in NAME_SMALL]


def full_name(raw, full):
    """The full name for registration's spelling, '' if raw is not a short form of it. The words have to match in order: a course can
    have another name this semester (its special topic, "ATTIC CLASSICS" for Ancient Greek V), and that one stays."""
    group = NAME_GROUP.search(raw)
    base = (raw[:group.start()] if group else raw).replace('?ICS', '&ETHICS')   # registration loses "&ETH", the code of a letter
    a, b = name_words(base), [w.rstrip('.') for w in name_words(full)]
    i = j = 0
    short, same = False, True
    while i < len(a) and j < len(b):
        x, y, dot = a[i].rstrip('.'), b[j], a[i].endswith('.')
        cut = i == len(a) - 1 and len(base) > NAME_LIMIT - 5
        initials = ''.join(w[0] for w in b[j:j + len(x)])
        if x != y:
            same = False
            if re.fullmatch(r'[IVX]+|\d+', x) or re.fullmatch(r'[IVX]+|\d+', y):
                return ''
            if y.startswith(x) and (len(x) > 2 or dot or cut):
                short |= len(y) - len(x) > 1 or dot or cut
            elif dot and len(x) < 5 and x[0] == y[0] and re.search('.*'.join(x), y):   # "TP." = Topics
                short = True
            elif len(x) > 1 and x == initials:   # "FOR ME" = for Mechanical Engineers
                short, j = True, j + len(x) - 1
            elif min(len(x), len(y)) < 6 or SequenceMatcher(None, x, y).ratio() < .85:   # a typing mistake is not another word
                return ''
        i, j = i + 1, j + 1
    if i < len(a):
        return ''
    if j < len(b):   # words are missing at the end: only because there was no room for the next one
        if not short and len(base) + 1 + len(b[j]) <= NAME_LIMIT:
            return ''
        short = True
    if not (short or same and re.search(r'&|[,.:;)]\w', base)):
        return ''
    return full + (' ' + group[1] if group else '')


def course_names(vdir, terms):
    """{course: {registration's spelling: full name}} for the courses of these semesters whose name is shortened"""
    desc, out = read_history(vdir)[2], {}
    for code, v in ((c, v) for t in terms.values() for c, v in t.get('courses', {}).items()):
        b = code.split('.')[0]
        full = full_name(v[0], desc[b][0]) if b in desc else ''
        if full:
            out.setdefault(b, {})[v[0]] = full
    return dict(sorted(out.items()))


def read_history(vdir, with_syl=False):
    """veri/dersler/*.json -> ({semester: {course: [instructors]}}, {course: name}, {course: description}[,
    {course: {semester: [[section, extension, instructor]]}}])."""
    terms, titles, desc, syl = defaultdict(dict), {}, {}, {}
    for f in sorted((vdir / 'dersler').glob('*.json')):
        for b, v in json.loads(f.read_text(encoding='utf-8')).items():
            if v.get('n'):
                titles[b] = v['n']
            if v.get('d'):
                desc[b] = v['d']
            for row in v.get('h', []):
                terms[long_term(row[0])][b] = row[1:]
            if v.get('s'):
                syl[b] = v['s']
    return (terms, titles, desc, syl) if with_syl else (terms, titles, desc)


def teacher_names(cell):
    """Names in an instructor cell of registration ("DR. ALİ X,  VELİ Y"), spelled as in the history"""
    names = (re.sub(r'\s+', ' ', re.sub(r'\bDR\.\s*', '', one)).strip() for one in cell.split(','))
    return [n for n in names if n]


def teacher_sections(vdir, terms):
    """{(short semester, course, instructor): {section}} from the full schedules of the past semesters and of these ones. A section
    where the instructor only has a LAB or P.S. counts if they have no section of their own in the course."""
    schedules = {long_term(short_term(f.stem)): f for f in (vdir / 'donemler').glob('*.json')}
    own, extra = defaultdict(set), defaultdict(set)
    for t in schedules.keys() | terms.keys():
        data = terms[t] if t in terms else json.loads(schedules[t].read_text(encoding='utf-8'))
        rows = [(c, v[3], '') for c, v in data.get('courses', {}).items()] + [(c, p, kind) for c, kind, p, *_ in data.get('m', []) if c in data['courses']]
        for code, p, kind in rows:
            course, _, sec = code.partition('.')
            for n in teacher_names(data['people'][p]) if p >= 0 else ():
                (extra if kind else own)[short_term(t), course, n].add(sec)
    return {**extra, **own}


def write_history(vdir, terms, titles, desc, current, syl=None, sections=None):
    names = {n for t in terms.values() for l in t.values() for n in l} | {x for d in (syl or {}).values() for rows in d.values() for r in rows for x in re.split(r'\s*,\s*', r[2]) if x}
    canon = canon_names(names, current)
    order = sorted(terms, reverse=True)
    depts, rev = defaultdict(dict), defaultdict(lambda: defaultdict(list))
    # The history already has the merged names, the schedules still have registration's own spellings
    taught, spelled = defaultdict(set), canon_names(names | {n for _, _, n in sections or ()}, current)
    for (t, b, n), secs in (sections or {}).items():
        taught[t, b, canon.get(n, spelled[n])] |= secs
    for b in sorted(set(titles) | set(desc) | {b for t in terms.values() for b in t}):
        hist = []
        for t in order:
            if b in terms[t]:
                ppl = list(dict.fromkeys(canon[n] for n in terms[t][b]))
                hist.append([short_term(t)] + ppl)
                for n in ppl:
                    rev[n][b].append(short_term(t))
        # Past syllabi: semester -> [[section, extension, instructor]] (instructor names are merged so that they match the spelling
        # in the history)
        sy = {t: [[sec, ext, ', '.join(canon.get(x, x) for x in re.split(r'\s*,\s*', ins) if x)] for sec, ext, ins in rows]
              for t, rows in (syl or {}).get(b, {}).items() if rows}
        e = {k: v for k, v in (('n', titles.get(b)), ('d', desc.get(b)), ('h', hist), ('s', sy)) if v}
        depts[b.split(' ')[0]][b] = e
    (vdir / 'dersler').mkdir(parents=True, exist_ok=True)
    keep = set()
    for dp, obj in depts.items():
        if not re.fullmatch(r'[A-Z]{1,6}', dp):
            continue
        keep.add(f'{dp}.json')
        (vdir / 'dersler' / f'{dp}.json').write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':'), sort_keys=True), encoding='utf-8')
    for f in (vdir / 'dersler').glob('*.json'):
        if f.name not in keep:
            f.unlink()
    tl = [short_term(t) for t in order]
    ti = {t: i for i, t in enumerate(tl)}  # in hocalar.json, semesters are in the order of this list (0 = newest)
    # s: the sections, in the order of p: one text per course, "01,02|01" for its semesters
    hoc = {'terms': tl, 'p': {n: [[b] + [ti[t] for t in ts] for b, ts in sorted(v.items())] for n, v in sorted(rev.items())},
           's': {n: ['|'.join(','.join(sorted(taught.get((t, b, n), ()))) for t in ts) for b, ts in sorted(v.items())] for n, v in sorted(rev.items())}}
    (vdir / 'hocalar.json').write_text(json.dumps(hoc, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    # So that the search also finds courses not offered this year: code -> [name, index of the last semester it was offered
    # (-1 = not offered since 2019-20, only in the catalog)]
    idx = {}
    for dp, obj in depts.items():
        for b, e in obj.items():
            full = (e.get('d') or [''])[0]
            name = full_name(e['n'], full) or e['n'] if e.get('n') else full
            if name:
                idx[b] = [name, ti.get(e['h'][0][0], -1) if e.get('h') else -1]
    (vdir / 'dersindex.json').write_text(json.dumps({'terms': tl, 'c': dict(sorted(idx.items()))}, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    import hashlib
    h = hashlib.sha1()
    for f in sorted(vdir.rglob('*.json')):
        h.update(f.read_bytes())
    return h.hexdigest()[:10], len(depts), len(rev)


def past_file(vdir, term):
    return vdir / 'donemler' / (term.replace('/', '-') + '.json')   # 2025/2026-1 -> veri/donemler/2025-2026-1.json


def past_counts(vdir, past):
    """Past semester -> number of sections (to show it in the semester list without downloading the file)."""
    out = {}
    for t in past:
        try:
            out[t] = len(json.loads(past_file(vdir, t).read_text(encoding='utf-8')).get('courses', {}))
        except (OSError, ValueError):
            pass
    return out


def archive_terms(vdir, old, fresh):
    """Writes the last data of a semester that dropped off the current list to veri/donemler (it can be picked as a past
    semester in the planner and is never scanned again). Returns the list of past semesters (newest to oldest)."""
    for t, v in old.items():
        if t not in fresh and v.get('m'):
            f = past_file(vdir, t)
            f.parent.mkdir(parents=True, exist_ok=True)
            f.write_text(json.dumps(v, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
            print(f'  {t} geçmiş dönemlere eklendi', file=sys.stderr)
    d = vdir / 'donemler'
    have = [re.sub(r'^(\d{4})-(\d{4})-(\d)$', r'\1/\2-\3', f.stem) for f in d.glob('*.json')] if d.exists() else []
    return sorted((t for t in have if t not in fresh), reverse=True)


def update_history(vdir, data, rescan=(), descs=False):
    """Scans the missing semesters (and those in rescan), refreshes the descriptions if asked, and writes the files.
    Returns what write_history returns, the version hash first."""
    terms, titles, desc, syl = read_history(vdir, with_syl=True)
    # The syllabi of these semesters go into the archive too (when a semester ends, they stay on the course page as past syllabi)
    for t, td in data.get('terms', {}).items():
        st = short_term(t)
        per = defaultdict(list)
        for code, url in td.get('syl', {}).items():
            course, sec = code.split('.')
            p = td['courses'].get(code, [None] * 4)[3]
            ins = td['people'][p] if isinstance(p, int) and p >= 0 else ''
            ins = re.sub(r'\s+', ' ', re.sub(r'\bDR\.\s*', '', ins)).strip()   # same spelling as in the history
            if is_syllabus_file(url):
                per[course].append([sec, url.rsplit('.', 1)[-1].upper(), ins])
        for course in {c.split('.')[0] for c in td.get('courses', {})}:
            if per.get(course):
                syl.setdefault(course, {})[st] = sorted(per[course])
            elif st in syl.get(course, {}):
                del syl[course][st]
    last = max([t for t in data.get('terms', {})] or [f'{dt.date.today().year}/{dt.date.today().year + 1}-1'])
    # Fall, spring and summer school (-3): summer schools are also in the "kim verdi" (who taught it) list on the course page and
    # in the syllabus archive.
    want = [f'{y}/{y + 1}-{s}' for y in range(HIST_FROM, int(last[:4]) + 1) for s in (1, 2, 3) if f'{y}/{y + 1}-{s}' <= last]
    todo = [t for t in want if t not in terms or t in rescan]
    if todo:
        HEALTH.setdefault('geçmiş dönem taraması', '')
    for t in todo:
        got = scan_history_term(t)
        if got is None:
            print(f'  ders geçmişi: {t} okunamadı, eski hâli korunuyor', file=sys.stderr)
            unread('geçmiş dönem taraması', f'{t} okunamadı')
            continue
        per = defaultdict(list)
        for code, (name, ins) in got.items():
            b = code.split('.')[0]
            if t == max(want) or b not in titles:  # course name: as written in the newest semester
                titles[b] = name
            per.setdefault(b, [])
            per[b] += [one for one in dict.fromkeys(teacher_names(ins)) if one not in per[b]]
        terms[t] = dict(per)
        print(f'  ders geçmişi: {t} {len(per)} ders', file=sys.stderr)
    if descs or not desc:
        with reading('ders açıklamaları', 'eskileri korunuyor'):
            desc = filled(fetch_descriptions(desc))
            print(f'  ders açıklamaları: {len(desc)}', file=sys.stderr)
    current = {p for t in data.get('terms', {}).values() for p in t.get('people', [])}
    return write_history(vdir, terms, titles, desc, current, syl, teacher_sections(vdir, data.get('terms', {})))


PROGRAMS = 'https://bogazici.edu.tr/tr/pages/lisans-programlari/301'
SEM_WORDS = ['first', 'second', 'third', 'fourth', 'fifth', 'sixth', 'seventh', 'eighth', 'ninth', 'tenth']
SEM_TR = ['birinci', 'ikinci', 'üçüncü', 'dördüncü', 'beşinci', 'altıncı', 'yedinci', 'sekizinci', 'dokuzuncu', 'onuncu']


def parse_curriculum(page):
    """Undergraduate program page -> [(program name, [[semester no, [[code, name, credits]]]]), ...].
    One page can have several programs (each under its own heading); if the semester number
    restarts or goes back, that part is listed as a separate option."""
    t = re.search(r'<title>(.*?)</title>', page, re.S)
    dept = (_clean(t.group(1)) if t else '').replace(' Bölümü', '').strip()
    titles = [(m.start(), _clean(m.group(1))) for m in re.finditer(r'accordion-title[^>]*>(.*?)</', page, re.S)]
    groups = []  # [heading, [[no, courses]]]
    for m in re.finditer(r'<table.*?</table>', page, re.S):
        rows = [[_clean(td) for td in re.findall(r'<t[dh][^>]*>(.*?)</t[dh]>', tr, re.S)] for tr in re.findall(r'<tr[^>]*>(.*?)</tr>', m.group(0), re.S)]
        if not rows or not rows[0]:
            continue
        head = rows[0][0].lower()
        no = next((i + 1 for i, w in enumerate(SEM_WORDS) if re.match(rf'{w}\s*semester', head)), None) \
            or (8 if re.match(r'eight\s*semester', head) else None) \
            or next((i + 1 for i, w in enumerate(SEM_TR) if re.match(rf'{w}\s*(yarıyıl|dönem)', head)), None)
        if not no:
            continue
        courses = []
        for r in rows[1:]:
            if len(r) < 3 or r[0].upper().startswith(('TOPLAM', 'TOTAL')):
                continue
            # Credit total row: no code and no name, or a name that is only numbers ("17", "18/19")
            if not r[0].strip() and (not r[1].strip() or re.fullmatch(r'[\d.,/\s]+', r[1])):   # "17", "18/19"
                continue
            cr = re.match(r'^(\d+(?:[.,]\d+)?)', r[2] or '')
            code = re.sub(r'\s+', ' ', r[0].replace('*', '')).strip()
            # Some departments write the code in mixed case ("ChE 110"): it is upper-cased. Without a digit in the last three characters
            # it is not a code (so that "Science" in an elective row is not read as "SCIE NCE").
            ok = re.match(r'^([A-Za-z]{2,5}) ?(?!\D{3})(\w{3})$', code)
            courses.append([f'{ok.group(1).upper()} {ok.group(2).upper()}' if ok else '', r[1] or r[0], float(cr.group(1).replace(',', '.')) if cr else 0])
        if not courses:
            continue
        ttl = ([x for p, x in titles if p < m.start()] or [''])[-1]
        g = groups[-1] if groups and groups[-1][0] == ttl and groups[-1][1][-1][0] < no else None
        if g:
            g[1].append([no, courses])
        else:
            groups.append([ttl, [[no, courses]]])
    named = {}
    distinct = len({g[0] for g in groups}) > 1
    for ttl, sems in groups:
        sub = re.sub(r'^\(?[ivx]+\)\s*', '', ttl, flags=re.I)
        sub = re.sub(r'(?i)^undergraduate program( in)?\s*', '', sub).strip()
        name = f'{dept} · {sub.title()}' if distinct and sub else dept
        if name in named:  # second option under the same heading (e.g. a separate track for the last semesters)
            k = 2
            while f'{name} ({k}. seçenek)' in named:
                k += 1
            name = f'{name} ({k}. seçenek)'
        named[name] = sems
    return list(named.items())


def clean_curricula(curr, terms):
    """Two source errors in the curricula: rows with no code and only a credit total as the name ("18/19") are dropped; in
    programs with no credit column (all courses 0, e.g. Law), credits are filled in from the course's credits in
    registration."""
    cr = {}
    for t in terms.values():
        for sec, c in t.get('courses', {}).items():
            k = sec.split('.')[0]
            if k not in cr and c[1] and re.fullmatch(r'\d+(?:\.\d+)?', str(c[1])):
                cr[k] = float(c[1])
    out = {}
    for name, sems in curr.items():
        sems = [[no, [r for r in rows if r[0] or not re.fullmatch(r'[\d.,/\s]+', r[1] or '')]] for no, rows in sems]
        if all(r[2] == 0 for _, rows in sems for r in rows):
            sems = [[no, [[r[0], r[1], cr.get(r[0], 0)] for r in rows]] for no, rows in sems]
        out[name] = sems
    return out


def fetch_curricula(old, delay=0.6):
    """Curriculum of every undergraduate program by semester: {program: [[semester, [[code, name, credits]]]]} (~45 pages).
    If even one page cannot be read, the old curricula stay too (a program that was removed leaves when every page is read)."""
    out, failed = {}, False
    for i in program_ids('lisans', PROGRAMS):
        time.sleep(delay)
        try:
            progs = parse_curriculum(program_page('lisans', i))
        except Exception as e:
            if blocked(e):
                raise
            print(f'  müfredat: program {i} okunamadı ({e})', file=sys.stderr)
            failed = True
            continue
        for name, sems in progs:
            if name and sems:
                out[name] = sems
    if failed and not out:
        unread('müfredat', 'hiçbir program sayfası okunamadı')
    return {**old, **out} if failed else out


MEKIK = 'https://mekik.bogazici.edu.tr/'


def parse_route(page):
    """Shuttle route page -> {t: title, stops: [[type, stop]], times: [[HH:MM, [day]]], rings: [[start, end, minutes]]}.
    An empty day list means that the page gives no day restriction."""
    t = re.search(r'<title>(.*?)</title>', page, re.S)
    stops = [[_clean(a), _clean(b)] for a, b in re.findall(r'<div class="stop-type">(.*?)</div>\s*<div class="stop-name">(.*?)</div>', page, re.S)]
    a = page.find('<div class="schedule-wrapper">')
    sec = page[a:page.find('</main>', a)] if a >= 0 else ''
    times, rings = [], []
    for chunk in re.split(r'<div class="schedule-chip', sec)[1:]:
        text = _clean('<x' + chunk)
        r = re.search(r'(\d\d:\d\d) ile (\d\d:\d\d) arası her (\d+) dakika', text)
        if r:
            rings.append([r.group(1), r.group(2), int(r.group(3))])
            continue
        m = re.search(r'\b(\d\d:\d\d)\b', text)
        if m:
            times.append([m.group(1), re.findall(r'class="day-pill">\s*(.*?)\s*<', chunk)])
    return {'t': _clean(t.group(1)).replace(' - Mekik Servisleri', '') if t else '', 'stops': stops, 'times': times, 'rings': rings}


# ---------------------------------------------------------------- cafeteria

YEMEK = 'https://yemekhane.bogazici.edu.tr/tr/'
YEMEK_HOURS = YEMEK + 'pages/yemek-servis-saatleri/10950'
# Meal name in the calendar -> short key (this is also the display order on the site)
MEAL_KEYS = {'Kahvaltı': 'k', 'Öğle': 'o', 'Öğle Vegan': 'ov', 'Öğle Paket': 'op', 'Akşam': 'a', 'Akşam Vegan': 'av', 'Akşam Paket': 'ap'}
DISH_BATCH = 400  # at most this many new dishes get their calorie/ingredient page read in one run


def _cells(row):
    return [re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', c))).strip() for c in re.findall(r'(?s)<t[dh][^>]*>(.*?)</t[dh]>', row)]


def parse_meal_hours(page):
    """Meal service hours page -> {'weekday': [[campus, breakfast, lunch, dinner]], 'weekend': [...]}.
    Hours are in the form '07:30–09:30'; a meal that is not served is ''. The first table is weekdays, the second one
    the weekend."""
    out = []
    for tb in re.findall(r'(?is)<table.*?</table>', page)[:2]:
        rows = []
        for r in re.findall(r'(?is)<tr.*?</tr>', tb):
            c = _cells(r)
            if len(c) < 4 or not re.search(r'\d', ''.join(c[1:4])):
                continue
            camp = re.sub(r'\s*Kampüs(ü)?$', '', c[0]).strip()
            t = [(lambda m: f'{m[1]:0>5}–{m[2]:0>5}' if m else '')(re.search(r'(\d{1,2}[:.]\d{2})\s*[–-]\s*(\d{1,2}[:.]\d{2})', x)) for x in c[1:4]]
            rows.append([camp] + [x.replace('.', ':') for x in t])
        out.append(rows)
    if len(out) < 2 or not out[0]:
        raise ValueError('saat tabloları bulunamadı')
    return {'weekday': out[0], 'weekend': out[1]}


def parse_dish(page):
    """Dish page -> [calories or None, ingredients text]."""
    m = re.search(r'(\d+(?:[.,]\d+)?)\s*kcal', page)
    d = re.search(r'(?s)class="inner-page__content-description">(.*?)</div>', page)
    ing = re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', d[1]))).strip() if d else ''
    return [round(float(m[1].replace(',', '.'))) if m else None, ing]


def fetch_yemek(vdir, today=None):
    """Cafeteria: campus hours + daily menus for this month and next month (normal, vegan, packed) + the calories and
    ingredients of the dishes. Written to veri/yemek.json; the return value is the file's version ('yv' in index.html)."""
    import hashlib
    f = Path(vdir) / 'yemek.json'
    old = json.loads(f.read_text(encoding='utf-8')) if f.exists() else {}
    today = today or dt.date.today()
    hours = old.get('hours', {})
    with reading('yemek saatleri', 'eskileri korunuyor'):
        hours = parse_meal_hours(get_utf8(YEMEK_HOURS))
    days = {d: v for d, v in old.get('days', {}).items() if d >= (today - dt.timedelta(days=1)).isoformat()}
    dishes = dict(old.get('dish', {}))
    names = {}
    first = today.replace(day=1)
    for mo in (first, (first + dt.timedelta(days=32)).replace(day=1)):
        last = ((mo + dt.timedelta(days=32)).replace(day=1) - dt.timedelta(days=1))
        rows = json.loads(get_utf8(f'{YEMEK}json_calendar?type=3&date={mo.isoformat()}&last_date={last.isoformat()}') or '[]')
        if rows and not any(x.get('start_date') for x in rows):
            raise ValueError('menüde tarih yok')
        got = {}
        for x in rows:
            d = (x.get('start_date') or '')[:10]
            if not d or d < (today - dt.timedelta(days=1)).isoformat():
                continue
            k = MEAL_KEYS.get(x.get('ogun', '').strip(), x.get('ogun', '').strip())
            got.setdefault(d, {}).setdefault(k, []).append(str(x['id']))
            names[str(x['id'])] = (x.get('adi') or '').strip(), x.get('link') or ''
        days.update(got)
        time.sleep(0.5)
    used = {i for v in days.values() for ids in v.values() for i in ids}
    # New dishes, dishes whose name changed, and dishes whose details could not be read yet (ingredients None)
    new = [i for i in sorted(used) if i not in dishes or dishes[i][2] is None or dishes[i][0] != names.get(i, (dishes[i][0],))[0]]
    for i in new[:DISH_BATCH]:
        name, link = names.get(i, ('', ''))
        try:
            kcal, ing = parse_dish(get_utf8(link)) if link else (None, '')
        except Exception:
            kcal, ing = None, None  # tried again in the next run
        dishes[i] = [name, kcal, ing]
        time.sleep(0.25)
    for i in new[DISH_BATCH:]:  # details are read in the next run; only the name for now
        dishes[i] = [names.get(i, (dishes.get(i, [''])[0],))[0], None, None]
    dishes = {i: dishes[i] for i in sorted(used, key=int) if i in dishes}
    out = {'hours': hours, 'hsrc': YEMEK_HOURS, 'days': dict(sorted(days.items())), 'dish': dishes}
    body = json.dumps(out, ensure_ascii=False, separators=(',', ':'), sort_keys=False)
    f.write_text(body, encoding='utf-8')
    return hashlib.sha1(body.encode()).hexdigest()[:10], len(days), len(new)


def fetch_shuttles():
    """All shuttle (ring) routes: the list on the home page + the page of each route (~14 requests)."""
    ids = re.findall(r'route\.php\?id=(\d+)&(?:amp;)?lang=tr', get_utf8(MEKIK + '?lang=tr'))
    out = []
    for i in dict.fromkeys(ids):
        time.sleep(0.8)
        r = parse_route(get_utf8(f'{MEKIK}route.php?id={i}&lang=tr'))
        if r['stops'] and (r['times'] or r['rings']):
            out.append({'id': int(i), **r})
    return out


def _clean(x):
    return re.sub(r'\s+', ' ', H.unescape(re.sub(r'<[^>]+>', ' ', x))).strip()


def tr_date(s):
    """'13 Aralık 2026' -> '2026-12-13' ('' if not recognized)."""
    m = re.match(r'\s*(\d{1,2})\s+(\S+)\s+(\d{4})', s or '')
    if not m or m.group(2).lower() not in AYLAR:
        return ''
    return f'{m.group(3)}-{AYLAR.index(m.group(2).lower()) + 1:02d}-{int(m.group(1)):02d}'


def parse_event(page):
    """Academic calendar event page -> [title, start, end ('' single day), type] or None."""
    t = re.search(r'<h2[^>]*class="title"[^>]*>(.*?)</h2>\s*</div>\s*<div class="etkinlik-detay-info-bar"', page, re.S)
    a = re.search(r'class="etkinlik-full-dates">(.*?)<', page)
    b = re.search(r'BİTİŞ TARİHİ</div>\s*<div class="etkinlik-saat">(.*?)<', page)
    k = re.search(r'TÜRÜ</div>\s*<div[^>]*class="tag">(.*?)<', page)
    if not (t and a and tr_date(_clean(a.group(1)))):
        return None
    start = tr_date(_clean(a.group(1)))
    end = tr_date(_clean(b.group(1))) if b else ''
    return [_clean(t.group(1)), start, end if end and end > start else '', _clean(k.group(1)) if k else '']


def fetch_calendar(old, delay=0.8):
    """{id: [title, start, end, type, path]}: all academic calendar events in the sitemap (~200 pages, ~4 min)."""
    sm = get_utf8(TAKVIM + 'tr/site/events')
    if '</urlset>' not in sm:
        raise ValueError('yarım ya da başka bir sayfa geldi')
    out, fresh = {}, 0
    for u, i in re.findall(r'<loc>\s*(https://akademiktakvim\.bogazici\.edu\.tr/[^<\s]+/(\d+))\s*</loc>', sm):
        try:
            ev = parse_event(get_utf8(u))
        except Exception as e:
            if blocked(e):
                raise
            ev = None
        if ev:
            out[i], fresh = ev + [u.split('bogazici.edu.tr/', 1)[1]], fresh + 1
        elif i in old:
            out[i] = old[i]
        time.sleep(delay)
    if out and not fresh:
        raise ValueError('hiçbir etkinlik sayfası okunamadı')
    # The calendar site removes an event the day after it ends. Ended events are kept, for the past months in the calendar and because
    # the site works out from the last day of classes and the finals whether classes are in session.
    today = dt.date.today().isoformat()
    ended = {i: ev for i, ev in old.items() if i not in out and (ev[2] or ev[1]) < today}
    return {**ended, **out} if out else {}


def parse_announcements(page):
    """An office's announcement list -> [[YYYY-MM-DD, title, link], ...]."""
    out = []
    for u, t, body in re.findall(r'<a href="(https://[^"]+/announcements/[^"]+/\d+)"[^>]*title="([^"]*)"[^>]*class="full-link-item">(.*?)</a>', page, re.S):
        d = re.search(r'(\d{2})\.(\d{2})\.(\d{4})\s*$', _clean(body))
        out.append([f'{d.group(3)}-{d.group(2)}-{d.group(1)}' if d else '', H.unescape(t).strip(), u])
    return out


NEWS_MONTHS = 12      # announcement history kept on the site (can be browsed month by month in the calendar)
NEWS_MIN_KEEP = 60    # for offices that post few announcements, this many are kept regardless of date
NEWS_MAX_PAGES = 40


def fetch_news(old, delay=0.7, today=None):
    """{'src': {key: [name, list]}, 'items': {key: announcements of the last 12 months}, 'deep': {key: True}}.
    An office's history is read once, page by page, back to 12 months ago ('deep'); later runs read
    only until they reach an announcement that is already known. If an office cannot be read, its old list is kept."""
    today = today or dt.date.today()
    cutoff = (today - dt.timedelta(days=round(NEWS_MONTHS * 30.5))).isoformat()
    items, deep = {}, dict(old.get('deep', {}))
    for key, name, url in NEWS_SOURCES:
        prev = old.get('items', {}).get(key, [])
        known = {x[2] for x in prev}
        got, seen, reached, why = [], set(), False, 'liste boş geldi'
        try:
            for n in range(1, NEWS_MAX_PAGES + 1):
                page = parse_announcements(get_utf8(url if n == 1 else f'{url}?page={n}'))
                time.sleep(delay)
                new = [x for x in page if x[2] not in seen]
                if not new:            # last page (empty, or the same page again)
                    reached = True
                    break
                seen.update(x[2] for x in new)
                got += new
                dates = [x[0] for x in new if x[0]]
                if dates and min(dates) < cutoff:
                    reached = True
                    break
                if deep.get(key) and n >= 2 and any(x[2] in known for x in new):
                    break              # its history is already stored; the new announcements have been reached
        except Exception as e:
            why = e
        if not got:
            print(f'  {name} duyuruları okunamadı ({why}); eski liste korunuyor', file=sys.stderr)
            unread(f'{name} duyuruları', why)
            items[key] = prev
            continue
        HEALTH[f'{name} duyuruları'] = ''
        if reached:
            deep[key] = True
        merged = got + [x for x in prev if x[2] not in seen]
        merged.sort(key=lambda x: x[0] or '', reverse=True)
        items[key] = [x for i, x in enumerate(merged) if i < NEWS_MIN_KEEP or (x[0] and x[0] >= cutoff)]
    return {'src': {k: [n, u] for k, n, u in NEWS_SOURCES}, 'items': items, 'deep': deep}


# ---------------------------------------------------------------- parsing

def splits(s, n):
    """All ways to split an hour string such as '111213' into n slot numbers between 1 and 14."""
    if n == 0:
        return [[]] if s == '' else []
    return [[int(s[:k])] + rest for k in (1, 2)
            if len(s) >= k and s[0] != '0' and 1 <= int(s[:k]) <= 14
            for rest in splits(s[k:], n - 1)]


def norm(room):
    room = room.replace('TBA', '').strip().rstrip('.').replace(' (LAB)', '').upper()
    return None if room in ('', 'N/A', 'LAB') else room


def cells(tr):
    return [H.unescape(re.sub(r'<[^>]*>', '', t)).replace('\xa0', ' ').strip()
            for t in re.findall(r'<td[^>]*>(.*?)</td>', tr, re.S)]


# Today's column layout. Older semesters (e.g. 2019/2020) have no "Quota" column; columns are found by their names in the
# header row and converted to this layout, so nothing shifts when a column is added or removed.
SCH_COLS = ['Code.Sec', 'Desc.', 'Name', 'Cr.', 'Ects', 'Quota', 'Instr.', 'Days', 'Hours', 'Course Delivery Method',
            'Final Exam Location', 'Rooms', 'Exam', 'Sl.', 'Required for Dept.(*)', 'Departments']


def sch_columns(page):
    """Column names in the header row -> position on the page of each column, in SCH_COLS order (None if missing)."""
    i = page.find('Code.Sec')
    if i < 0:
        return list(range(len(SCH_COLS)))
    head = cells(page[page.rfind('<tr', 0, i):page.find('</tr>', i)])
    norm_ = lambda x: re.sub(r'[^a-z]', '', x.lower())
    pos = {norm_(x): k for k, x in enumerate(head)}
    return [pos.get(norm_(c)) for c in SCH_COLS]


def parse_page(page, sink):
    """Adds the rows of a department page to sink. Rows are converted to the SCH_COLS layout:
    0 Code.Sec | 1 Desc | 2 Name | 3 Cr | 4 Ects | 5 Quota | 6 Instr | 7 Days | 8 Hours |
    9 Delivery | 10 Final Exam Location | 11 Rooms | 12 Exam | 13 Sl | 14 Required | 15 Departments"""
    course, teachers, own = '', set(), set()  # own: sections seen for the first time on this page (LAB/P.S. groups are taken once)
    cols = sch_columns(page)
    for tr in re.findall(r'<tr class="schtd[^"]*">(.*?)</tr>', page, re.S):
        raw = cells(tr)
        if len(raw) < 11:
            continue
        td = [raw[k] if k is not None and k < len(raw) else '' for k in cols]
        # LAB / P.S. rows have no code; they are part of the course above them.
        if td[0]:
            course = re.sub(r'^([A-Z]+)\s*', r'\1 ', td[0])
            kind = ''
        else:
            kind = td[2]
        if not course:
            continue
        teacher = '' if 'STAFF' in td[6] else td[6]
        if teacher:
            teachers.add(teacher)
        if td[0] and course not in sink['courses']:
            # code -> [name, credits, exam, instructor, ECTS, departments it is required for]
            sink['courses'][course] = [td[2], td[3], td[12] if len(td) > 12 else '', teacher, td[4], td[14] if len(td) > 14 else '']
            own.add(course)
            # Delivery method (in person / online / hybrid) and the departments that can take the course: empty in most semesters; only
            # meaningful values are kept (the Departments column sometimes has random text such as "hdjhkhk").
            delivery = td[9].strip() if len(td) > 9 else ''
            if delivery:
                sink.setdefault('dlv', {})[course] = delivery
            allowed = td[15].strip() if len(td) > 15 else ''
            if re.fullmatch(r'[A-Z]{2,5}(\s*[;,]\s*[A-Z]{2,5})*', allowed):
                sink.setdefault('dep', {})[course] = ', '.join(re.split(r'\s*[;,]\s*', allowed))
        days, hours = td[7], td[8]
        rooms = [x.strip() for x in td[11].split('|')]
        for x in rooms:
            sink['rooms'].update(filter(None, map(norm, x.split(','))))
        d = re.findall(r'Th|St|Su|M|T|W|F', days)
        cands = splits(hours, len(d))
        slots = max(cands, key=lambda h: len(set(zip(d, h)))) if cands else []  # pick the one with no repeated day+slot
        row = []
        for i, (day, slot) in enumerate(zip(d, slots)):
            room = rooms[0] if len(set(rooms)) == 1 else rooms[i] if i < len(rooms) else ''
            names = ', '.join(dict.fromkeys(filter(None, map(norm, room.split(',')))))
            sink['meets'].add((course, kind, teacher, day, slot, names))
            row.append((day, slot, names))
        # Each LAB / P.S. row is a separate option that can be picked in the planner (e.g. LAB 1, LAB 2).
        if kind and course in own:
            opt = (kind, teacher, tuple(row))
            if opt not in sink['ex'][course]:
                sink['ex'][course].append(opt)
    return teachers


def term_data(term):
    deps = dept_links(term)
    query = lambda q: urllib.parse.parse_qs(urllib.parse.urlsplit(H.unescape(q)).query)
    dept_names = {}
    for q in deps:  # variants such as "... WITH THESIS" share the same short code; keep the shortest name
        a = query(q)
        code, name = a['kisaadi'][0].strip(), a['bolum'][0].strip().title()
        if code not in dept_names or len(name) < len(dept_names[code]):
            dept_names[code] = name
    pages = dept_pages(deps, 12)
    sink = {'rooms': set(), 'courses': {}, 'meets': set(), 'ex': defaultdict(list)}
    depts = defaultdict(set)
    for q, page in zip(deps, pages):
        depts[dept_names[query(q)['kisaadi'][0].strip()]] |= parse_page(page, sink)
    if deps and not sink['courses']:
        raise ValueError('bölümler listede ama hiçbirinin dersi gelmedi')
    return pack(sink, depts)


LOST_DAYS = 3        # days a department that vanished from registration keeps its old courses
LOST_SHARE = 0.2     # a department also counts as vanished if this share of its sections or less is left...
LOST_MIN = 15        # ...and it had at least this many


def keep_lost_depts(term, new, old, lost, today=None):
    """The new data of a semester. A department (course code prefix) whose sections are suddenly all or nearly all gone keeps its old
    ones, because registration sometimes returns an empty page. After LOST_DAYS days it is believed. lost remembers the first
    day: {semester: {department: day}}; a department that comes back is dropped from it."""
    today = today or dt.date.today()
    dept = lambda code: code.split(' ')[0]
    before, now = (Counter(map(dept, data.get('courses', {}))) for data in (old, new))
    since = {d: lost.get(term, {}).get(d, today.isoformat()) for d, n in sorted(before.items())
             if not now[d] or (n >= LOST_MIN and now[d] <= n * LOST_SHARE)}
    kept = {d: day for d, day in since.items() if (today - dt.date.fromisoformat(day)).days < LOST_DAYS}
    lost.pop(term, None)
    if kept:
        lost[term] = kept
        warn(f'{term}: şu bölümlerin dersleri registration\'da birden kayboldu, eski dersleri korunuyor: {", ".join(kept)}')
    if since.keys() - kept.keys():
        print(f'  {term}: {LOST_DAYS} gündür dersi gelmeyen bölümler siliniyor: {", ".join(sorted(since.keys() - kept.keys()))}', file=sys.stderr)
    back = {c for c in old.get('courses', {}) if dept(c) in kept and c not in new['courses']}
    if not back:
        return new
    (sink, depts), (was, was_depts) = unpack(new), unpack(old)
    for part in ('courses', 'ex', 'dlv', 'dep'):
        sink[part].update({c: v for c, v in was[part].items() if c in back})
    meets = {m for m in was['meets'] if m[0] in back}
    sink['meets'] |= meets
    teachers = {m[2] for m in meets} | {was['courses'][c][3] for c in back}
    for name, people in was_depts.items():
        depts[name] = depts.get(name, set()) | people & teachers
    return {**new, **pack(sink, depts)}


SYL = BASE + 'schedule/coursedescription.asp'


def syllabus_url(term, code):
    """The section's "Desc." page. Registration pads the department code with spaces to 4 characters ("AD  211", "ATA 510",
    "CMPE150"); without the spaces, the page says "No Syllabus" for departments with a short code."""
    course, sec = code.split('.')
    dept, num = course.split(' ', 1)
    return f'{SYL}?course={urllib.parse.quote(dept.ljust(4) + num.strip())}&section={sec}&term={term}'


SYL_FILE = re.compile(r'(?i)/instructor/coursedescriptions/|\.(pdf|docx?|xlsx?|pptx?|odt|rtf|txt|zip)$')


def is_syllabus_file(link):
    """Only a file uploaded by the instructor counts as a syllabus; a catalog link or the page itself (e.g. href="#") does not."""
    path = urllib.parse.urlsplit(link).path
    return bool(SYL_FILE.search(path)) and 'Lisans_Katalogu' not in link and not path.lower().endswith('.asp')


def syllabus_link(term, code):
    """Link to the syllabus file on the section's "Desc." page (coursedescription.asp); '' if there is none.
    If the page says "No Syllabus File found", the instructor has not uploaded a file. The catalog link
    ("Course Description") is skipped."""
    url = syllabus_url(term, code)
    page = get(url)
    a = page.find('CONTENT')
    end = page.find('CONTENT', a + 10)
    if a < 0 or end < 0:  # under load registration sometimes returns another page or half a page: an error, so the old link stays
        raise ValueError('beklenmeyen sayfa')
    body = page[a:end]
    if 'No Syllabus' in body:
        return ''
    for href, text in re.findall(r'<a[^>]*href=["\']?([^"\' >]+)[^>]*>(.*?)</a>', body, re.S | re.I):
        link = urllib.parse.urljoin(url, H.unescape(href).strip())
        if is_syllabus_file(link):
            return link
    return ''


SYL_MAGIC = (b'%PDF', b'PK\x03\x04', b'\xd0\xcf\x11\xe0', b'{\\rtf')   # PDF, DOCX/XLSX/PPTX (zip), DOC/XLS, RTF


def syllabus_file_ok(url):
    """Does the file really exist: are the first 8 bytes a document signature? For old semesters, registration also gives links
    to deleted files and returns a short error page with status 200."""
    req = urllib.request.Request(url, headers={'Range': 'bytes=0-7', 'User-Agent': 'Mozilla/5.0 (compatible; BOUN Intelligence)'})
    with urllib.request.urlopen(req, timeout=30) as r:
        return r.read(8).startswith(SYL_MAGIC)


def scan_past_syllabi(term, workers=3, delay=0.15):
    """Syllabi of all sections of a past semester: {course: [[section, extension, instructor], ...]}.
    The link pattern is fixed (coursedescriptions/2024-2025-1/EC__20301.PDF), so only the extension is stored.
    Broken (deleted) files are left out. Also returns the number of sections that could not be read."""
    sel = get(BASE + 'schdepsel.asp', {'semester': term})
    deps = sorted(set(re.findall(r"sch\.asp\?[^\"']*", sel)))
    secs = {}
    for q in deps:
        for i in range(3):
            try:
                secs.update(parse_hist(get(BASE + H.unescape(q))))
                break
            except Exception:
                time.sleep(3 * (i + 1))
    def one(item):
        code, (_, ins) = item
        for i in range(4):
            try:
                url = syllabus_link(term, code)
                if url and not syllabus_file_ok(url):
                    url = ''
                time.sleep(delay)
                return code, ins, url
            except Exception:
                time.sleep(2 * (i + 1))
        return code, ins, None
    out, failed = defaultdict(list), 0
    with ThreadPoolExecutor(workers) as ex:
        for code, ins, url in ex.map(one, sorted(secs.items())):
            if url is None:
                failed += 1
            elif url:
                course, sec = code.split('.')
                ext = url.rsplit('.', 1)[-1].upper()
                out[course].append([sec, ext, re.sub(r'\s+', ' ', re.sub(r'\bDR\.\s*', '', ins)).strip()])
    return dict(out), len(secs), failed


def syllabus_archive_url(short, course, sec, ext):
    """('24/25-1', 'EC 203', '01', 'PDF') -> registration file link (the department code is padded to 4 characters with '_')."""
    dept, num = course.split(' ', 1)
    return f'{BASE}instructor/coursedescriptions/{long_term(short).replace("/", "-")}/{dept.ljust(4, "_")}{num}{sec}.{ext}'


# ---------------------------------------------------------------- department quotas (who can take it)

QUOTA_PAGE = BASE + 'quotasearch.asp'
QUOTA_WIPED = 20    # sections with a quota that have to be asked before their emptiness means anything


def quota_page_url(term, code):
    course, sec = code.split('.')
    dept, num = course.split(' ', 1)
    return f'{QUOTA_PAGE}?abbr={dept}&code={num}&section={sec}&donem={urllib.parse.quote(term, safe="")}'


class NoSuchSection(Exception):
    """Quota page "No Such Course In This Semester": the semester's quotas are not published yet, or the section was closed."""


def parse_dept_quota(page):
    """The section's quota page -> [[department, status, state]]. The numbers are not taken (we link to the live page):
    state 'u' = has a quota (Unlimited or > 0), 'c' = with the instructor's consent (Consent Of Instructor), '0' = quota 0.
    Status 'U' undergraduate, 'A' all statuses ("ALL" on the page), 'G' graduate (MASTER, PHD, ÖZEL MASTER...), 'O' special
    undergraduate student (OZELLISANS). Department "ALL" = all departments.
    Without a department quota table: [] (no restriction). If the section does not exist: NoSuchSection. For an
    unexpected page (warning, error): ValueError.
    (The pages of graduate sections have no "Max. Classroom Capacity" line; a valid page is recognized by its
    "..., if any, for <section>" heading.)"""
    if 'No Such Course' in page:
        raise NoSuchSection
    if 'Quota Information' not in page or 'if any, for' not in page or '</html>' not in page.lower():
        raise ValueError('beklenmeyen kontenjan sayfası')
    a = page.find('Departmental Quotas')
    if a < 0:
        return []
    rows = []
    for tr in re.findall(r"""<tr class=['"]schtd[^'"]*['"]>(.*?)</tr>""", page[a:page.find('</table>', a)], re.S | re.I):
        c = cells(tr)
        if len(c) < 3 or not c[0]:
            continue
        st, q = c[1].upper(), c[2].lower()
        rows.append([c[0].upper(), 'U' if st == 'UNDERGRADUATE' else 'A' if st == 'ALL' else 'O' if 'LISANS' in st else 'G',
                     'c' if 'consent' in q else 'u' if 'unlimited' in q or (q.isdigit() and int(q) > 0) else '0'])
    return rows


def fetch_dept_quotas(term, codes, todo=None, old=None, deadline=None, workers=6):
    """Department quotas of the sections: {'d': [department names], 's': {section: [[department index (-1 = ALL), status, state]]}}.
    Only the sections in todo are requested (all of them if it is not given); the others and those that cannot be read keep their old record.
    Returns (result, number not readable, not in registration, left for later because of time or a block).
    Stops when registration blocks us or does not answer (must_stop), when none of the first 60 sections exist (the quotas of the
    semester are not published yet) and at the deadline. The order is random so that the same sections are not left out every time."""
    todo = list(codes if todo is None else todo)
    streak, ok, gone, stop = [0], [0], [0], []

    def one(code):
        if stop or (gone[0] >= 60 and not ok[0]):
            return code, 'later'
        for i in range(3):
            if deadline and time.time() > deadline:
                return code, 'later'
            try:
                rows = parse_dept_quota(get(quota_page_url(term, code)))
                streak[0] = 0
                ok[0] += 1
                return code, rows
            except NoSuchSection:
                streak[0] = 0
                gone[0] += 1
                return code, 'gone'
            except Exception as e:
                error = e
                if blocked(e):
                    break
                time.sleep(2 * (i + 1))
        streak[0] += 1
        if must_stop(error, streak[0]):
            stop.append(error)
        return code, None
    with ThreadPoolExecutor(workers) as ex:
        res = dict(ex.map(one, random.sample(todo, len(todo))))
    if stop:
        print(f'  kontenjan taraması durdu ({stop[0]})', file=sys.stderr)
        unread('bölüm kontenjanları', stop[0])
    oldn = (old or {}).get('d', [])
    olds = {c: [[oldn[i] if i >= 0 else 'ALL', st, k] for i, st, k in rows] for c, rows in (old or {}).get('s', {}).items()}
    got = {}
    for c in codes:
        r = res.get(c, 'later')
        if r == 'gone':
            continue                      # section closed or semester not published: no record is kept
        rows = olds.get(c) if r in (None, 'later') else r
        if rows is not None:
            got[c] = rows
    names = sorted({r[0] for rows in got.values() for r in rows if r[0] != 'ALL'})
    idx = {n: i for i, n in enumerate(names)}
    out = {c: [[idx.get(n, -1), st, k] for n, st, k in rows] for c, rows in sorted(got.items())}
    vals = list(res.values())
    return {'d': names, 's': out}, vals.count(None), vals.count('gone'), vals.count('later')


def update_dept_quotas(vdir, fresh, full=False, budget=20 * 60):
    """veri/kota/<semester>.json of the newest semester: with full every section is read again, otherwise only those without a record (a
    new section, or one that could not be read before). A section that cannot be read or is not reached in budget seconds keeps its
    old record until the next full scan. Registration only keeps the quotas of the newest semester: for an older one its pages are
    empty or have the new semester's rows. So an older file stays as it is, and it is deleted when its semester leaves the list."""
    for f in (vdir / 'kota').glob('*.json') if (vdir / 'kota').exists() else []:
        if f.stem.replace('-', '/', 1) not in fresh:
            f.unlink()
    k = max((t for t, v in fresh.items() if v.get('courses')), default=None)
    if not k:
        return
    codes, f = list(fresh[k]['courses']), quota_file(vdir, k)
    try:
        old = json.loads(f.read_text(encoding='utf-8')) if f.exists() else None
    except Exception:
        old = None
    known = (old or {}).get('s', {})
    todo = codes if full or not old else [c for c in codes if c not in known]
    if not todo:
        print(f'  {k}: bölüm kontenjanları tamam ({len(known)} şube)', file=sys.stderr)
        return
    try:
        q, failed, gone, later = fetch_dept_quotas(k, codes, todo, old, time.time() + budget)
    except Exception as e:
        print(f'  {k}: bölüm kontenjanları okunamadı ({e}); eski dosya korunuyor', file=sys.stderr)
        unread('bölüm kontenjanları', e)
        return
    HEALTH.setdefault('bölüm kontenjanları', '')
    had = [c for c in todo if known.get(c)]
    if len(had) >= QUOTA_WIPED and sum(not q['s'].get(c) for c in had) > len(had) / 2:   # the semester is over and the next one is not in the list yet
        print(f'  {k}: registration kontenjanları kaldırmış; eldeki kayıt korunuyor', file=sys.stderr)
        return
    if q['s']:   # with no data at all (not published yet), no file is written: the next run tries again
        f.parent.mkdir(parents=True, exist_ok=True)
        f.write_text(json.dumps(q, ensure_ascii=False, separators=(',', ':')), encoding='utf-8')
    print(f'  {k}: bölüm kontenjanları {len(q["s"])}/{len(codes)} şube ({len(todo)} istendi'
          + (f', {failed} okunamadı' if failed else '') + (f', {gone} registration\'da yok' if gone else '')
          + (f', {later} sonraya kaldı' if later else '') + ')', file=sys.stderr)


def quota_file(vdir, term):
    return vdir / 'kota' / (term.replace('/', '-') + '.json')   # 2026/2027-2 -> veri/kota/2026-2027-2.json


def fetch_syllabi(term, codes, budget=30 * 60):
    """Syllabus links of a semester, one request per section (~3000 requests).
    Returns (sections read {section: url, '' if it has no syllabus}, number not readable, number left for later). It stops when
    registration blocks us or does not answer, and after budget seconds, so a slow registration cannot use up the time of the
    whole run. The order is random so that the same sections are not left out every time."""
    deadline, streak, stop = time.time() + budget, [0], []

    def one(code):
        if stop or time.time() > deadline:
            return code, 'later'
        try:
            link = syllabus_link(term, code)
        except Exception as e:
            streak[0] += 1
            if must_stop(e, streak[0]):
                stop.append(e)
            return code, None
        streak[0] = 0
        return code, link
    with ThreadPoolExecutor(8) as ex:
        res = dict(ex.map(one, random.sample(codes, len(codes))))
    HEALTH.setdefault('syllabus linkleri', '')
    if stop:
        print(f'  syllabus taraması durdu ({stop[0]})', file=sys.stderr)
        unread('syllabus linkleri', stop[0])
    vals = list(res.values())
    return {c: u for c, u in res.items() if u not in (None, 'later')}, vals.count(None), vals.count('later')


def pack(sink, depts):
    people = sorted({m[2] for m in sink['meets'] if m[2]} | {c[3] for c in sink['courses'].values() if c[3]}
                    | set().union(set(), *depts.values()))
    idx = {p: i for i, p in enumerate(people)}
    pi = lambda p: idx.get(p, -1)
    return {
        'rooms': sorted(sink['rooms'] | {r for m in sink['meets'] for r in m[5].split(', ') if r}),
        'people': people,
        'courses': {c: v[:3] + [pi(v[3])] + v[4:6] for c, v in sorted(sink['courses'].items())},  # code -> [name, credits, exam, instructor, ECTS, required]
        'm': [[c, k, pi(t), d, s, r] for c, k, t, d, s, r in sorted(sink['meets'])],  # [code, kind, instructor, day, slot, room(s)]
        'depts': {d: sorted(idx[p] for p in ps) for d, ps in sorted(depts.items()) if ps},
        # code -> [[kind, instructor, [[day, slot, room], ...]], ...]: the section's LAB / P.S. meetings that can be picked
        'ex': {c: [[k, pi(t), [list(x) for x in r]] for k, t, r in v] for c, v in sorted(sink.get('ex', {}).items()) if v},
        'dlv': dict(sorted(sink.get('dlv', {}).items())),  # section -> delivery method (if given)
        'dep': dict(sorted(sink.get('dep', {}).items())),  # section -> departments that can take the course (if given)
    }


def unpack(data):
    """(sink, depts) that pack() turns into this data."""
    who = lambda i: data['people'][i] if i >= 0 else ''
    return {
        'rooms': set(data['rooms']),
        'courses': {c: v[:3] + [who(v[3])] + v[4:6] for c, v in data['courses'].items()},
        'meets': {(c, k, who(p), d, s, r) for c, k, p, d, s, r in data['m']},
        'ex': {c: [(k, who(p), tuple(map(tuple, rows))) for k, p, rows in v] for c, v in data.get('ex', {}).items()},
        'dlv': dict(data.get('dlv', {})),
        'dep': dict(data.get('dep', {})),
    }, {d: {who(p) for p in ps} for d, ps in data['depts'].items()}


# ---------------------------------------------------------------- offices

OFFICE_CODES = {
    'ETA-B': 'ET B', 'ETB': 'ET B', 'ET B': 'ET B',
    'HKB': 'HB', 'HKC': 'HC', 'NATUK BIRKAN': 'NB', 'WASHBURN HALL': 'İB', 'IIBF': 'İB', 'IB': 'İB',
    'PSB': 'SH', 'PSIKOLOJI-SOSYOLOJI BINASI': 'SH',
    **{code: code for code in 'BM EF HB HC JF KB M NB SH TB'.split()},
}


def office_label(location):
    def format_room(part):
        part = ' '.join(part.split())
        sloane = re.fullmatch(r'(?:Office: Room )?(\d+), Second Floor, Sloane? Hall', part, re.I)
        if sloane:
            return f'SH {sloane[1]} (2. kat)'
        room = re.sub(r'^(?:Kuzey|Güney) Kampüs(?:ü)?[\s,-]+', '', part)
        room = re.sub(r'^Natuk Birkan Binası \(([^()]+)\)$', r'Natuk Birkan \1', room, flags=re.I)
        room = re.sub(r'^Hisar Kampüs(?:ü)? B Blok \((HKB \d+)\)$', r'\1', room, flags=re.I)
        match = re.fullmatch(r'([^\d]+?)[ -]*(\d[\d A-Z-]*)', room)
        if match:
            building, number = match.groups()
            code = OFFICE_CODES.get(building.upper().replace('İ', 'I'))
            if code:
                number = re.sub(r'(?<=\d) (?=[A-Z]$)', '', number)
                return code + ('' if code == 'ET B' else ' ') + number
        return part
    return ' / '.join(map(format_room, location.split('/')))


def parse_profile(page):
    """Staff profile page -> {name, office, cv, avesis} or None (if it is not a profile). Only the person block is read
    (between person-detail-module2 and the footer); the rest of the page is the site menu. CV: a .pdf/.doc/.docx file or
    a link that says "CV / Özgeçmiş"; AVESIS: avesis.bogazici.edu.tr. Relative links are completed with
    bogazici.edu.tr."""
    name = re.search(r'<div class="person-name">\s*(.*?)\s*</div>', page, re.S)
    if not name:
        return None
    office = re.search(r'<strong>Office :</strong>\s*(.*?)\s*</a>', page, re.S)
    k = page.find('person-detail-module2'); e = page.find('<footer', k)
    blk = page[k:e if e > 0 else k + 20000] if k >= 0 else ''
    # CV: first the profile's official "CV" button (class="person-button"), otherwise a link with CV / Özgeçmiş in its name or
    # text. PDFs of papers in the "Hakkında" (about) text do not count as a CV.
    word = re.compile(r'(?i)(?:^|[^a-zçğıöşü])(cv|özgeçmiş|ozgecmis|curriculum|resume)(?:[^a-zçğıöşü]|$)')
    btn, cv, av = [], [], []
    for a, u, t in re.findall(r'(<a[^>]+href="([^"#][^"]*)"[^>]*>)(.*?)</a>', blk, re.S):
        u = H.unescape(u).strip()
        if u.startswith(('mailto:', 'tel:')) or not u.startswith(('http', '/')):
            continue
        if u.startswith('/'):
            u = 'https://bogazici.edu.tr' + u
        t = ' '.join(re.sub(r'<[^>]+>', ' ', H.unescape(t)).split())
        if re.match(r'https?://avesis\.bogazici\.edu\.tr/', u, re.I):
            av.append(u)
        elif 'person-button' in a and word.search(t):
            btn.append(u)
        elif word.search(t) or word.search(urllib.parse.unquote(u.rsplit('/', 1)[-1])):
            cv.append(u)
    mail = re.search(r'<a href="mailto:([\w.+-]+@(?:bogazici|boun)\.edu\.tr)"[^>]*class="contact-item"', page[name.end():name.end() + 3000])   # only the university's own addresses
    return {'name': ' '.join(H.unescape(name[1]).split()), 'mail': mail[1].lower() if mail else '', 'office': H.unescape(office[1]).strip() if office else '',
            'cv': list(dict.fromkeys(btn + cv)), 'avesis': list(dict.fromkeys(av))}


def profile(i):
    """Profile with this number, or None if the number has no person. For an empty number the site also answers 200, with a site page
    without a person. A page without the site's footer is not a page of the site (a block, maintenance) and counts as not readable."""
    time.sleep(0.5)   # to go easy on bogazici.edu.tr (at most 2 requests at the same time)
    try:
        with urllib.request.urlopen(f'https://bogazici.edu.tr/en/personel/x/{i}', timeout=30) as r:
            page = r.read().decode('utf-8', 'replace')
    except urllib.error.HTTPError as e:
        if e.code == 404:
            return None
        raise
    if '<footer' not in page:
        raise ValueError('beklenmeyen sayfa')
    return parse_profile(page)


def name_parts(name):
    folded = ''.join(ch for ch in normalize('NFKD', name.upper()) if not combining(ch))
    return tuple(re.findall(r'[^\W_]+', folded))


TITLES = set('PROFESSOR ASSOCIATE ASSISTANT RESEARCH INSTRUCTOR LECTURER ASSOC ASST RES ASSIST PROF DR PHD MSC PI '
             'DEPARTMENT CHAIR LECT STUDENT'.split())


# Job titles at the end of a profile name ("Professor Dilek Altun Bölüm Başkanı" [head of department]): dropped when matching.
ROLE_TAIL = {'BOLUM', 'BASKANI', 'DEKAN', 'DEKANI', 'YARDIMCISI', 'MUDUR', 'MUDURU', 'CHAIR', 'HEAD', 'DEAN', 'DIRECTOR', 'VICE', 'RECTOR', 'REKTOR'}


def match_name(parts, roster):
    """Parts of the profile name -> (the single matching name in registration or None, is it exact). Titles at the start and job
    titles at the end are dropped (not when the name matches with the title, e.g. the surname "Dean"). If nothing matches,
    single-letter initials ("FATİH F.YILMAZ") are ignored on both sides. More than one candidate means no match."""
    parts = list(parts)
    while parts and parts[0] in TITLES:
        parts = parts[1:]
    while parts and parts[-1] in ROLE_TAIL and tuple(parts) not in roster['full']:
        parts = parts[:-1]
    exact = roster['full'].get(tuple(parts), ())
    names = exact or roster['short'].get(tuple(x for x in parts if len(x) > 1), ())
    return (names[0] if len(names) == 1 else None), bool(exact)


def name_roster(instructors):
    full, short = defaultdict(list), defaultdict(list)
    for n in instructors:
        p = name_parts(n)
        full[p].append(n)
        short[tuple(x for x in p if len(x) > 1)].append(n)
    return {'full': full, 'short': short}


def match_profiles(profiles, instructors):
    """[(instructor, profile)]. If a profile has exactly the same name, one that only fits without its initial ("Ali T. Kaya" next to
    "Ali Kaya") is another person and is left out."""
    roster, exact, short = name_roster(instructors), defaultdict(list), defaultdict(list)
    for p in profiles:
        name, is_exact = match_name(name_parts(p['name']), roster)
        if name:
            (exact if is_exact else short)[name].append(p)
    return [(name, p) for name, found in {**short, **exact}.items() for p in found]


def match_links(profiles, instructors):
    """AVESIS and CV links in the profiles -> {'a': {instructor: AVESIS}, 'c': {instructor: CV}}. An instructor who gets
    different links is skipped."""
    got = {'a': defaultdict(set), 'c': defaultdict(set)}
    for n, p in match_profiles(profiles, instructors):
        if p.get('avesis'):
            got['a'][n].add(p['avesis'][0])
        if p.get('cv'):
            got['c'][n].add(p['cv'][0])
    return {k: {n: next(iter(v)) for n, v in sorted(d.items()) if len(v) == 1} for k, d in got.items()}


def match_mails(profiles, instructors):
    """{instructor: e-mail} from the profiles. An instructor who gets different addresses is skipped."""
    got = defaultdict(set)
    for name, p in match_profiles(profiles, instructors):
        if p.get('mail'):
            got[name].add(p['mail'])
    return {n: next(iter(m)) for n, m in sorted(got.items()) if len(m) == 1}


def match_offices(profiles, instructors):
    candidates = defaultdict(set)
    for name, p in match_profiles(profiles, instructors):
        if re.search(r'\d', p['office']):
            candidates[name].add(p['office'])
    return {n: next(iter(r)) for n, r in sorted(candidates.items()) if len(r) == 1}


def fetch_profiles(ids=range(1, 8501), budget=90 * 60):
    """(profiles, number of pages that could not be read or not reached in budget seconds). If the site blocks us or is down, the
    scan ends there and that error is raised."""
    print(f'  {len(ids)} profil taranıyor (yavaş, ~1 saat)...', file=sys.stderr)
    deadline, streak, failed, stop = time.time() + budget, [0], [], []

    def one(i):
        if stop:
            return None
        if time.time() > deadline:
            failed.append(i)
            return None
        try:
            person = profile(i)
        except Exception as e:
            failed.append(i)
            streak[0] += 1
            if must_stop(e, streak[0]):
                stop.append(e)
            time.sleep(5)   # so that a short outage does not use up MAX_FAILS at once
            return None
        streak[0] = 0
        return person
    with ThreadPoolExecutor(2) as ex:
        people = [p for p in ex.map(one, ids) if p]
    if stop:
        raise stop[0]
    return people, len(failed)


def keep_unread(old, new, failed):
    """The result of the profile scan replaces the old one, and an instructor who left drops out. If some pages could not be read we
    cannot know who left, and if nothing came out the layout of the site has changed: then the new records are added on top of the
    old ones and nobody is deleted."""
    if old and not new:
        print('  profillerde beklenen bilgi çıkmadı; eski liste korunuyor', file=sys.stderr)
    return {**old, **new} if failed or not new else new


# ---------------------------------------------------------------- semesters and HTML

BUIS = [f'https://registration.{host}/buis/general/schedule.aspx' for host in ('bogazici.edu.tr', 'boun.edu.tr')]


def buis_terms(url):
    """From the semester list on the BUIS schedule page at url: the semester selected for registration + the one before it (the
    current one)."""
    page = get_utf8(url)
    opts = re.findall(r'<option( selected="selected")? value="(\d{4}/\d{4}-\d)"', page)
    values = [v for _, v in opts]
    chosen = [v for sel, v in opts if sel]
    if not chosen:   # the start of the page goes into the log, to see what came instead of the list
        raise ValueError(f'seçili dönem yok, gelen sayfa: {_clean(page)[:80]!r}')
    pair = values[values.index(chosen[0]):][:2]
    if len(pair) < 2:   # the list always goes on with older semesters
        raise ValueError('yarım dönem listesi')
    return sorted(pair)


def opened_terms(terms):
    """Those of terms that have courses in registration. A semester that cannot be read counts as not open yet."""
    out = []
    for t in terms:
        try:
            if any(found['courses'] for found in probe(t)):
                out.append(t)
        except Exception as e:
            print(f'  {t} açık mı bilinmiyor ({e})', file=sys.stderr)
    return out


def current_terms(data):
    """Semesters in BUIS, from either of its two addresses. If the list cannot be read, the semesters we already have stay, and a newer
    one (guessed from the date) is added once its courses are in registration, so the site moves on without BUIS too. The guess
    alone would drop a full semester from the site, it is only used when there is no semester at all (the first run)."""
    for url in BUIS:
        try:
            terms = buis_terms(url)
            HEALTH['BUIS dönem listesi'] = ''   # one of the two addresses is enough
            return terms
        except Exception as e:
            warn(f'BUIS dönem listesi okunamadı ({urllib.parse.urlsplit(url).hostname}: {e})')
            unread('BUIS dönem listesi', e)
    kept = sorted(data.get('terms', {}))
    if not kept:
        return guess_terms()
    return sorted(kept + opened_terms([t for t in guess_terms() if t > kept[-1]]))[-2:]


# ---------------------------------------------------------------- course registration period: watch mode
# The class hours, rooms and syllabi of a new semester are entered piece by piece in the days before registration.
# While a semester is "watched", the check that runs every two hours (--only-news --watch) also refreshes its schedule,
# and the daily run refreshes its syllabus links and instructor history (normally weekly) every day.
WATCH_DAYS = 14            # a semester stays watched if its data changed within this many days
REG_WINDOW = (-3, 10)      # all semesters are watched from 10 days before academic registration or add-drop starts until 3 days after it ends
PROBE_DEPTS = ('MATH', 'EC', 'CMPE', 'HIST')   # a few large departments, for a cheap check on a semester that has no hours yet


def registration_soon(cal, today=None):
    """Is an academic registration or course add/drop period close (or in progress) in the academic calendar?"""
    today = today or dt.date.today()
    for title, start, end, kind, *_ in cal.values():
        if kind != 'Kayıt' or not start or not re.search(r'(?i)akademik kayıt|ekleme/bırakma', title):
            continue
        try:
            a = (dt.date.fromisoformat(start) - today).days
            b = (dt.date.fromisoformat(end or start) - today).days
        except ValueError:
            continue
        if a <= REG_WINDOW[1] and b >= REG_WINDOW[0]:
            return True
    return False


def watched_terms(data, terms, today=None):
    """Watched semesters: no class hours yet, data changed in the last WATCH_DAYS days, or a registration period is close."""
    today = today or dt.date.today()
    tchg, reg = data.get('tchg', {}), registration_soon(data.get('cal', {}), today)
    out = []
    for t in terms:
        cur = data.get('terms', {}).get(t) or {}
        recent = False
        if t in tchg:
            try:
                recent = (today - dt.date.fromisoformat(tchg[t])).days <= WATCH_DAYS
            except ValueError:
                pass
        if not cur.get('m') or recent or (reg and t == max(terms)):
            out.append(t)
    return out


def probe(term):
    """Reads a few large departments of a semester one by one (much cheaper than the whole semester) and yields what each page has."""
    for q in dept_links(term):
        if re.search(r'kisaadi=(%s)&' % '|'.join(PROBE_DEPTS), q):
            sink = {'rooms': set(), 'courses': {}, 'meets': set(), 'ex': defaultdict(list)}
            parse_page(dept_page(q), sink)
            yield sink


def term_has_hours(term):
    """Has registration published class hours for a semester thought to have none yet?"""
    return any(m[4] for found in probe(term) for m in found['meets'])


def term_signature(t):
    """Hash of a semester's course, hour and room data, to check whether it changed."""
    import hashlib
    keep = {k: t.get(k) for k in ('courses', 'm', 'rooms', 'ex')} if t else {}
    return hashlib.sha1(json.dumps(keep, sort_keys=True, ensure_ascii=False).encode()).hexdigest()


# ---------------------------------------------------------------- offices from the syllabi
# The office can be on the next line, unless that line is a field of its own ("Location: ...").
OFFICE_LINE = re.compile(r'(?i)\b(?:office|ofis)(?!\s*hours?)(?:\s*(?:room|no\.?|number))?\s*[:：][^\S\n]*(?:\n\s*(?![^\n\d:：]*[:：]))?([^\n|]{2,40})')
SYL_OFFICE_BATCH = 1200    # at most this many new syllabus files are downloaded in one run; the rest wait for the next run
SYL_READER = 2             # raise it when reading offices improves: the files without an office are read once more


def can_read_pdf():
    """Is pdfplumber installed. GitHub Actions installs it, a computer that runs this by hand may not have it."""
    try:
        import pdfplumber
    except ImportError as e:
        print(f'  PDF syllabuslar okunmuyor ({e})', file=sys.stderr)
        return False
    return True


def syllabus_text(data, url):
    """Text of a syllabus: the first two pages of a PDF (if pdfplumber is installed) or a whole DOCX; '' if it cannot be read."""
    low = url.lower()
    try:
        if low.endswith('.pdf'):
            import pdfplumber
            with pdfplumber.open(io.BytesIO(data)) as pdf:
                return '\n'.join((p.extract_text() or '') for p in pdf.pages[:2])
        if low.endswith('.docx'):
            import zipfile
            from xml.etree import ElementTree
            # Word splits a line into pieces (w:t) but keeps the spaces inside them, so nothing is put between the pieces.
            # A tab becomes two spaces, which is how office_from_text tells columns apart.
            breaks = {'p': '\n', 'br': '\n', 'tab': '  '}
            doc = ElementTree.fromstring(zipfile.ZipFile(io.BytesIO(data)).read('word/document.xml'))
            tags = [(el.tag.rsplit('}', 1)[-1], el.text or '') for el in doc.iter()]
            return ''.join(text if tag == 't' else breaks.get(tag, '') for tag, text in tags)
    except Exception:
        return ''
    return ''


# Syllabi write the buildings in different ways ("Washburn Hall, 501", "ETAB-608", "Room TB #140 B"); all are converted to
# the building codes on the site. A line that does not give a building code and a room number of at least two digits is
# not used.
SYL_OFFICE_BUILDINGS = {
    'WASHBURN HALL': 'İB', 'WASHBURNHALL': 'İB', 'JOHN FREELY HALL': 'JF', 'JOHN FREELY': 'JF', 'PERKINS HALL': 'M',
    'ANDERSON HALL': 'TB', 'SLOANE HALL': 'SH', 'HAMLIN HALL': 'HH', 'NATUK BIRKAN': 'NB', 'NATUK BİRKAN': 'NB',
    'KARE BLOK': 'KB', 'NEW HALL': 'NH', 'YENİ BİNA': 'NH', 'ETA-B': 'ETB', 'ETA / B': 'ETB', 'ETA B': 'ETB', 'ETAB': 'ETB', 'ET B': 'ETB',
    'HKB': 'HB', 'HKC': 'HC', 'IB': 'İB', 'İİBF': 'İB', 'IIBF': 'İB', 'BIM': 'BİM',
}
# Every code in BUILDINGS of app.js must be here too (selftest checks it)
SYL_OFFICE_CODES = ['ETB', 'GKM', 'KB', 'TB', 'İB', 'JF', 'BM', 'BME', 'BİM', 'NB', 'SH', 'HH', 'EF', 'NH', 'KP', 'YD', 'KYD', 'YYD', 'VB', 'SA',
                    'HA', 'HB', 'HC', 'HD', 'HE', 'M']


def office_code(raw):
    """Office written in free form -> "TB 140B" / "ET B601"; '' if not recognized."""
    t = raw.upper()
    for k, v in sorted(SYL_OFFICE_BUILDINGS.items(), key=lambda kv: -len(kv[0])):
        t = re.sub(r'(?<![A-ZÇĞİÖŞÜ])' + re.escape(k) + r'(?![A-ZÇĞİÖŞÜ])', v, t)
    t = re.sub(r'NORTH CAMPUS|SOUTH CAMPUS|KUZEY KAMPÜS|GÜNEY KAMPÜS|ROOM|OFFICE|\bNO\b\.?|#|,', ' ', t)
    # A two-digit number followed by :00, .00 or -16 is an hour and not a room ("Sa 10:00", "M 14-16").
    m = re.search(r'(?<![A-ZÇĞİÖŞÜ])(' + '|'.join(SYL_OFFICE_CODES) + r')\s*-?\s*(\d{3,4}|\d{2}(?!\s*[:.–-]\s*\d{1,2}\b))\s?([A-Z](?![A-Z]))?((?:-[A-Z])?)', t)
    if not m:
        return ''
    code = m.group(1)
    room = m.group(2) + (m.group(3) or '') + (m.group(4) or '')
    return f'ET B{room}' if code == 'ETB' else f'{code} {room}'


def office_from_text(text):
    """Office code from the "Office: KB 331" line in the syllabus text; '' if not recognized. After "Office: No office" the search
    stops: the next office line belongs to someone else, such as the assistant."""
    for m in OFFICE_LINE.finditer(text):
        raw = re.split(r'(?i)\s{2,}|\b(?:office hours?|phone|tel|e-?mail|ext)\b', m.group(1))[0].strip(' ,;.-')
        if re.match(r'(?i)(?:no office|none|yok)\b', raw):
            return ''
        code = office_code(raw) if raw else ''
        if code:
            return code
    return ''


def mentions(text, instructor):
    """Is any part of the instructor's name in the text? The syllabus of a section can be someone else's, with their office."""
    words = {_fold(w) for w in re.findall(r'[^\W\d_]{3,}', instructor)}
    return not words or any(w in _fold(text) for w in words)


def syllabus_cache(src):
    """The {url: office or ''} record in offices_src (each file is read once). If an older reader wrote it, the files without an office
    are forgotten and read once more."""
    if src.get('sylv') != SYL_READER:
        src['sylo'] = {url: office for url, office in src.get('sylo', {}).items() if office}
        src['sylv'] = SYL_READER
    return src['sylo']


def offices_from_syllabi(terms, cache, budget=15 * 60):
    """Instructor offices from the syllabus files of the sections: ({instructor: office}, files read, files left for the next run).
    cache (syllabus_cache) only holds files that were really read: a file that failed to download does not count as "no office"."""
    pdf_ok, todo, streak, deadline = can_read_pdf(), [], 0, time.time() + budget
    owner = {}
    for t in terms.values():
        for code, url in t.get('syl', {}).items():
            p = t['courses'].get(code, [None] * 4)[3]
            owner[url] = t['people'][p] if isinstance(p, int) and p >= 0 else ''
            if url not in cache and (pdf_ok or not url.lower().endswith('.pdf')):
                todo.append(url)
    random.shuffle(todo)   # a file that always fails must not hold back the same files on every run
    for url in todo[:SYL_OFFICE_BATCH]:
        if time.time() > deadline:
            break
        time.sleep(0.3)
        try:
            data = get_bytes(url, tries=1)   # if it fails, the next run tries again
            if data.lstrip()[:1] == b'<':   # when registration blocks us it answers 200 with a warning page
                raise ValueError('belge değil')
        except Exception as e:
            if getattr(e, 'code', None) == 404:   # deleted (some deleted files answer 200 with an error page, that looks like a block, so they are asked again)
                cache[url] = ''
                continue
            print(f'  syllabus dosyası inmedi ({e}): {url}', file=sys.stderr)
            streak += 1
            if must_stop(e, streak):
                break
            continue
        streak = 0
        text = syllabus_text(data, url)
        cache[url] = office_from_text(text) if mentions(text, owner[url]) else ''
    left = sum(url not in cache for url in todo)
    found = defaultdict(Counter)
    for t in terms.values():
        for code, url in t.get('syl', {}).items():
            p = t['courses'].get(code, [None] * 4)[3]
            if cache.get(url) and isinstance(p, int) and p >= 0:
                found[t['people'][p]][cache[url]] += 1
    return {name: c.most_common(1)[0][0] for name, c in found.items()}, len(todo) - left, left


def guess_terms(today=None):
    """From today's date, the current + the next semester. -1 fall, -2 spring, -3 summer."""
    t = today or dt.date.today()
    if t.month >= 8:
        y = t.year
        return [f'{y}/{y + 1}-1', f'{y}/{y + 1}-2']
    y = t.year - 1
    return [f'{y}/{y + 1}-1', f'{y}/{y + 1}-2'] if t.month == 1 else [f'{y}/{y + 1}-2', f'{y}/{y + 1}-3']


def read_data(page):
    a = page.index(OPEN) + len(OPEN)
    b = page.index(CLOSE, a)
    return json.loads(page[a:b] or '{}'), a, b


def write_data(page, data):
    _, a, b = read_data(page)
    blob = json.dumps(data, ensure_ascii=False, separators=(',', ':')).replace('<', '\\u003c')
    return page[:a] + blob + page[b:]


# ---------------------------------------------------------------- Exchange guide

EXCHANGE_SKIN = """
/* ===== BOUN Intelligence katmanı: Ders Planlayıcı paleti ve Figtree (iframe içinde, BOUN Intelligence temasıyla senkron) ===== */
:root, :root[data-theme="light"] {
  --bg: #edf0f3; --surface: #ffffff; --sunk: #eef1f4; --ink: #17202b; --muted: #5e6a78; --line: #d9dfe6;
  --accent: #1c4e80; --accent-ink: #ffffff; --band: #1c4e80; --band-ink: #ffffff; --band-muted: #c6d5e6; --band-line: #2f6296;
  --warm: #e9a92e;
  --up: #2f7d55; --up-bg: #ddf2e6; --down: #c23b35; --down-bg: #fbe6e4; --mid: #8a6d0b; --mid-bg: #fcefd0; --na: #5e6a78; --na-bg: #e6e9ee;
  --f-display: "Figtree", system-ui, sans-serif; --f-body: "Figtree", system-ui, -apple-system, "Segoe UI", Roboto, sans-serif;
  color-scheme: light;
}
:root[data-theme="dark"] {
  --bg: #0f1620; --surface: #17202b; --sunk: #121a25; --ink: #e3e9f0; --muted: #9aa7b5; --line: #2a3644;
  --accent: #6fa3da; --accent-ink: #0f1620; --band: #16324f; --band-ink: #e3e9f0; --band-muted: #9fb4cc; --band-line: #2a4a6e;
  --warm: #e9a92e;
  --up: #5cc48c; --up-bg: #173326; --down: #e8665f; --down-bg: #3a1d1c; --mid: #e2c35b; --mid-bg: #3a2e12; --na: #9aa7b5; --na-bg: #222d3a;
  color-scheme: dark;
}
html, body { background: var(--bg); }
body { -webkit-font-smoothing: antialiased; font-variant-numeric: tabular-nums; }
h1, h2, h3 { font-family: var(--f-display); font-weight: 800 !important; letter-spacing: -.01em !important; }
h3 { font-weight: 700 !important; }
"""
EXCHANGE_BRIDGE = ('<scr' + 'ipt>\n(function () {\n'
    # The height is measured from where the content really ends (scrollHeight does not go back down when the frame gets smaller).
    "  var send = function () { var b = 0, k = document.body.children; for (var i = 0; i < k.length; i++) { var r = k[i].getBoundingClientRect(); if (r.height) b = Math.max(b, r.bottom); } parent.postMessage({ biExchangeHeight: Math.ceil(b + window.scrollY + 8) }, '*'); };\n"
    "  new ResizeObserver(send).observe(document.body);\n"
    "  addEventListener('load', send); addEventListener('hashchange', function () { setTimeout(send, 50); });\n"
    "  addEventListener('message', function (e) { if (e.data && e.data.biTheme) document.documentElement.setAttribute('data-theme', e.data.biTheme); });\n"
    # In the embedded frame, links like "#erasmus" resolve against the main site's address and load the site into the frame,
    # so we turn links that start with # into the frame's own address hash (the guide's own click handlers run first).
    "  document.addEventListener('click', function (e) { var a = e.target.closest && e.target.closest('a[href^=\"#\"]'); if (!a || e.defaultPrevented) return; e.preventDefault(); var t = a.getAttribute('href'); if (t === '#') t = ''; if (location.hash !== t) location.hash = t; });\n"
    '})();\n</scr' + 'ipt>\n')
EXCHANGE_SCORE = """
<div id="viewScore" hidden><section class="scorecalc" aria-labelledby="scTitle">
<style>
.scorecalc { margin-top: 0; }
/* Telefonda dört sekme tek satırda, yana kayar (alt alta üç satıra bölünmesin) */
@media (max-width: 600px) { nav.tabs { flex-wrap: nowrap; overflow-x: auto; scrollbar-width: none; } nav.tabs::-webkit-scrollbar { display: none; } nav.tabs a { flex: none; white-space: nowrap; } }
.scorecalc h2 { font-size: 1.35rem; margin: 0 0 6px; }
.scorecalc .lead { color: var(--muted); font-size: 14px; margin: 0 0 16px; max-width: 70ch; }
.sc-card { background: var(--surface); border: 1px solid var(--line); border-radius: var(--r); padding: 18px; display: grid; gap: 16px; }
.sc-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px 12px; align-items: start; }
@media (max-width: 600px) { .sc-grid { grid-template-columns: 1fr; } }
.sc-f { display: grid; gap: 5px; align-content: start; font-size: 13px; font-weight: 600; color: var(--muted); }
.sc-f input { box-sizing: border-box; height: 42px; font: 600 15px var(--f-body); padding: 0 10px; border: 1px solid var(--line); border-radius: 8px; background: var(--surface); color: var(--ink); width: 100%; }
.sc-f small { font-weight: 500; }
.sc-seg { display: flex; flex-wrap: wrap; gap: 6px; }
.sc-seg button { font: 700 13px var(--f-body); padding: 7px 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); color: var(--ink); cursor: pointer; }
.sc-seg button[aria-pressed="true"] { background: var(--accent); border-color: var(--accent); color: var(--accent-ink); }
.sc-lbl { font-size: 12px; font-weight: 700; letter-spacing: .06em; text-transform: uppercase; color: var(--muted); margin-bottom: 6px; }
.sc-checks { display: grid; gap: 6px; font-size: 14px; }
.sc-checks label { display: flex; gap: 8px; align-items: flex-start; }
.sc-checks b { font-variant-numeric: tabular-nums; min-width: 34px; display: inline-block; }
.sc-res { display: grid; grid-template-columns: repeat(auto-fit, minmax(120px, 1fr)); gap: 10px; }
.sc-res div { background: var(--sunk); border-radius: 8px; padding: 10px 12px; }
.sc-res span { display: block; font-size: 12px; color: var(--muted); font-weight: 600; }
.sc-res b { font: 700 1.3rem var(--f-mono); }
.sc-res .tot { background: var(--accent); color: var(--accent-ink); }
.sc-res .tot span { color: inherit; opacity: .85; }
.sc-warn { color: var(--down); font-size: 13px; font-weight: 600; }
.scorecalc details summary { cursor: pointer; font-weight: 600; font-size: 14px; }
.scorecalc .note a { color: inherit; }
</style>
<h2 id="scTitle" style="margin-bottom:14px">Başvuru puanı hesaplayıcı</h2>
<div class="sc-card">
  <div><div class="sc-lbl">Program</div><div class="sc-seg" id="scProg"><button type="button" data-v="erasmus" aria-pressed="true">Erasmus</button><button type="button" data-v="exchange" aria-pressed="false">Exchange</button></div></div>
  <div class="sc-grid">
    <label class="sc-f">Not ortalaman (GNO)<input id="scG" type="text" placeholder="3.45" inputmode="decimal"></label>
    <label class="sc-f">Başvuranlar arasındaki en yüksek GNO<input id="scMax" type="text" value="4.00" inputmode="decimal"></label>
    <label class="sc-f">Bölüm GNO ortalaması (tahmini)<input id="scAvg" type="text" value="3.10" inputmode="decimal"></label>
    <label class="sc-f">Bölüm standart sapması (tahmini)<input id="scSd" type="text" value="0.35" inputmode="decimal"></label>
  </div>
  <div><div class="sc-lbl">Dil (BUEPT; IELTS/TOEFL denkliği)</div><div class="sc-seg" id="scLang"><button type="button" data-v="100" aria-pressed="false">A · 100</button><button type="button" data-v="96" aria-pressed="false">B · 96</button><button type="button" data-v="92" aria-pressed="true">C / C+ · 92</button></div></div>
  <div><div class="sc-lbl">Ek puanlar ve kesintiler</div><div class="sc-checks" id="scAdj"></div></div>
  <div class="sc-warn" id="scWarn" hidden></div>
  <div class="sc-res">
    <div><span>Akademik (50)</span><b id="scA">–</b></div>
    <div><span>Dil (50)</span><b id="scL">–</b></div>
    <div><span>Ek / kesinti</span><b id="scX">0</b></div>
    <div class="tot"><span>Toplam puan</span><b id="scT">–</b></div>
  </div>
</div>
<p class="note">Erasmus ve Exchange yerleştirmesinde sıralama üniversite puanıyla yapılır: akademik başarı yüzde 50, dil seviyesi yüzde 50, üstüne ek puanlar ve kesintiler. Dil puanı ve ek puan/kesinti tablosu resmi; akademik kısmın iç hesabı resmi olarak yayımlanmadığı için tahmindir.</p>
<p class="note">Başvuranlar arasındaki en yüksek GNO sonuçlar açıklanmadan bilinmez; 4.00 temkinli bir tahmin. Bölüm ortalaması ve standart sapma da tahmini: bölümünün gerçek değerlerini biliyorsan değiştir, akademik puanın 12.5'lik kısmını bu iki sayı belirliyor.</p>
<p class="note">Hesap: akademik = (GNO − 2.50) / (en yüksek GNO − 2.50) × 37.5 + bölüm içi z-puanının (−2 ile 2.5 arası) 0–12.5'e ölçeklenmiş hâli; dil = dil puanı × 0.5. Akademik kısmın bu bölünmesi resmi olarak yayımlanmadı (Uluslararası İlişkiler Ofisi'nin eski "Puan Hesaplama Yöntemi" sayfası kaldırıldı); bilgilendirme toplantılarında anlatılan ve <a href="https://exchange.boun101.com/" target="_blank" rel="noopener">boun101</a>'in kullandığı yöntem. Yüzde 50 / 50 ağırlık, dil puanları (A = 100, B = 96, C = 92) ve ek puan/kesinti tablosu Uluslararası İlişkiler Ofisi'nin <a href="https://web.archive.org/web/20250520220249/https://intl.bogazici.edu.tr/sites/intl.bogazici.edu.tr/files/erasmus_staj_basvuru_ilani_2024_-_ka131_0.pdf" target="_blank" rel="noopener">Erasmus ilanından</a>; Exchange kesintileri <a href="https://intl.bogazici.edu.tr/en/announcements/call-for-online-applications-for-20272028-exc/9839" target="_blank" rel="noopener">2027–28 Exchange duyurusundan</a>. Gerçek puan ancak sonuçlarda belli olur.</p>
</section></div>
<script>
(function () {
  // "Puan hesaplama" sekmesi: rehberin sekmelerine eklenir, #puan adresinde diğer görünümler gizlenir.
  // Rehberin kendi yönlendirmesi #puan'ı tanımaz (okul listesini açar), o yüzden ondan sonra çalışır.
  var nav = document.querySelector('nav.tabs');
  if (nav && !document.getElementById('tabScore')) nav.insertAdjacentHTML('beforeend', '<a href="#puan" id="tabScore">Puan hesaplama</a>');
  function showScore() {
    var on = location.hash === '#puan', v = document.getElementById('viewScore');
    if (v) v.hidden = !on;
    var t = document.getElementById('tabScore'); if (t) t.setAttribute('aria-current', on ? 'page' : 'false');
    if (on && t && t.parentNode) t.parentNode.scrollLeft = t.offsetLeft - 16;   // telefonda kayan sekme satırında görünür kalsın
    if (!on) return;
    ['viewList', 'viewBiz', 'viewEras'].forEach(function (id) { var e = document.getElementById(id); if (e) e.hidden = true; });
    ['tabList', 'tabBiz', 'tabEras'].forEach(function (id) { var e = document.getElementById(id); if (e) e.setAttribute('aria-current', 'false'); });
    window.scrollTo(0, 0);
  }
  addEventListener('hashchange', function () { setTimeout(showScore, 0); });
  setTimeout(showScore, 0); addEventListener('load', showScore);
  var ADJ = {
    erasmus: [[15, 'Şehit ya da gazi çocuğuyum'], [10, 'Engelli öğrenciyim (engellilik raporu ile)'], [10, '2828 / 5395 sayılı kanunlar kapsamında koruma, bakım ya da barınma kararım var'],
      [10, 'Ben ya da 1. derece yakınım AFAD\\'dan afetzede yardımı aldık'], [-10, 'Daha önce Erasmus öğrenim hareketliliğine katıldım'], [-10, 'Vatandaşı olduğum ülkeye gidiyorum'],
      [-10, 'Daha önce seçildim, süresinde feragat etmeden katılmadım'], [-5, 'Seçildiğim önceki başvuruda toplantılara mazeretsiz katılmadım']],
    exchange: [[-10, 'Daha önce bir Exchange programına katıldım'], [-10, 'Önceki başvuruda taahhütnameyi imzaladıktan sonra vazgeçtim']]
  };
  var $ = function (id) { return document.getElementById(id); };
  var st = { prog: 'erasmus', lang: 92 };
  function seg(box, key) {
    box.addEventListener('click', function (e) {
      var b = e.target.closest('button'); if (!b) return;
      st[key] = key === 'lang' ? +b.dataset.v : b.dataset.v;
      [].forEach.call(box.children, function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      if (key === 'prog') drawAdj();
      calc();
    });
  }
  function drawAdj() {
    $('scAdj').innerHTML = ADJ[st.prog].map(function (a, i) {
      return '<label><input type="checkbox" data-p="' + a[0] + '"><span><b>' + (a[0] > 0 ? '+' : '') + a[0] + '</b> ' + a[1] + '</span></label>';
    }).join('');
  }
  // Telefonun sayı klavyesinde ülkeye göre virgül ya da nokta çıkıyor. İkisi de ondalık ayırıcı sayılır, kutuda nokta olarak durur.
  // (type="number" virgülü görünce kutuyu boş sayıyordu, o yüzden bu kutular type="text".)
  function decimal(v) { var p = v.replace(/,/g, '.').replace(/[^0-9.]/g, '').split('.'); return p.length > 1 ? p[0] + '.' + p.slice(1).join('') : p[0]; }
  document.addEventListener('input', function (e) {
    var t = e.target; if (t.inputMode !== 'decimal' || decimal(t.value) === t.value) return;
    var at = decimal(t.value.slice(0, t.selectionStart)).length;
    t.value = decimal(t.value); t.setSelectionRange(at, at);
  }, true);
  function num(id) { var v = parseFloat($(id).value); return isNaN(v) ? null : v; }
  function calc() {
    var g = num('scG'), mx = num('scMax'), avg = num('scAvg'), sd = num('scSd'), w = $('scWarn');
    var x = [].reduce.call($('scAdj').querySelectorAll('input:checked'), function (t, c) { return t + +c.dataset.p; }, 0);
    var L = st.lang * 0.5;
    $('scL').textContent = L.toFixed(2); $('scX').textContent = (x > 0 ? '+' : '') + x;
    w.hidden = true;
    if (g == null) { $('scA').textContent = '–'; $('scT').textContent = '–'; return; }
    var msg = g < 2.5 || g > 4 ? 'GNO 2.50 ile 4.00 arasında olmalı (lisans için başvuru alt sınırı 2.50).' : mx == null || mx <= 2.5 || mx > 4 ? 'En yüksek GNO 2.50 ile 4.00 arasında olmalı.' : g > mx ? 'GNO, en yüksek GNO\\'dan büyük olamaz.' : '';
    if (msg) { w.textContent = msg; w.hidden = false; $('scA').textContent = '–'; $('scT').textContent = '–'; return; }
    var p1 = (g - 2.5) / (mx - 2.5) * 37.5, p2 = 0;
    if (avg != null && sd > 0) { var z = (g - avg) / sd; p2 = Math.max(0, Math.min(1, (z + 2) / 4.5)) * 12.5; }
    var A = p1 + p2;
    $('scA').textContent = A.toFixed(2); $('scT').textContent = (A + L + x).toFixed(2);
  }
  seg($('scProg'), 'prog'); seg($('scLang'), 'lang'); drawAdj();
  ['scG', 'scMax', 'scAvg', 'scSd'].forEach(function (id) { $(id).addEventListener('input', calc); });
  $('scAdj').addEventListener('change', calc);
  calc();
})();
</script>
"""

X_META = re.compile(r'<meta name="bi-exchange" content="veri/exchange\.html\?v=[0-9a-f]*">')


def embed_exchange(page, path, out):
    """Writes a finished Exchange guide HTML file, with the BOUN Intelligence look added, to out (veri/exchange.html);
    updates the ?v= version in the bi-exchange tag of index.html (the site downloads the guide when Erasmus/Exchange is
    opened)."""
    x = Path(path).read_text(encoding='utf-8')
    x = re.sub(r'<link rel="stylesheet" href="https://fonts.googleapis.com/css2\?family=Bricolage[^"]*">',
               '<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Figtree:wght@400;500;600;700;800&display=swap">', x)
    x = x.replace('</style>', EXCHANGE_SKIN + '</style>', 1)
    # A phone keypad has "," or "." as the decimal separator, and type="number" empties the box at the wrong one: plain text boxes
    # (and their CSS rule) instead; the calculator's script below turns "," into "."
    x = x.replace('type="number"', 'type="text"')
    # Score calculator at the very bottom of the page (before "Kaynaklar" [sources]); it is added again when the guide is
    # replaced with a new file
    i = x.rfind('</main>')
    x = x[:i] + EXCHANGE_SCORE + x[i:] if i >= 0 and 'id="scTitle"' not in x else x
    x = x.replace('</body>', EXCHANGE_BRIDGE + '</body>', 1) if '</body>' in x else x.replace('</html>', EXCHANGE_BRIDGE + '</html>', 1)
    return save_guide(page, x, out)


def save_guide(page, text, out):
    """Writes the guide; returns index.html with the guide's new version number."""
    if not X_META.search(page):
        raise SystemExit('index.html içinde <meta name="bi-exchange"> etiketi yok')
    Path(out).write_text(text, encoding='utf-8')
    v = hashlib.sha1(text.encode()).hexdigest()[:10]
    return X_META.sub(f'<meta name="bi-exchange" content="veri/exchange.html?v={v}">', page, count=1)


# ---------------------------------------------------------------- Exchange and Erasmus placement lists
# The International Office announces every placement with PDF lists: Exchange has one ruled table for everybody, Erasmus has
# one list for the placed and one for the unplaced applicants, without ruling lines. The lists are found through the
# announcements, read by their header row and stored in the guide's own data ("Geçmiş yerleştirmeler").
# Student numbers are only used in memory to tell the rows apart; they are never written or logged.
PLC_DAYS = 60      # a results announcement is followed this long: it can be read late, and the office sometimes corrects a list
PLC_LOST = 0.02    # a list is rejected if a larger share of it than this cannot be read or is missing
GUIDE_DATA = re.compile(r'(<script type="application/json" id="data">)(.*?)(</script>)', re.S)
PLC_COLS = [('id', r'STUDENT ID|OGRENCI NO'), ('pts', r'POINTS|PUAN'), ('dbl', r'DOUBLE MAJOR|CIFT ANA ?DAL|\bCAP\b'),
            ('level', r'STATUS|SEVIYE'), ('code', r'AGREEMENT|ERASMUS (CODE|KODU)'), ('sem', r'SEMESTER|DONEM'), ('ctry', r'COUNTRY|ULKE'),
            ('res', r'SONUC'), ('fac', r'FACULTY|FAKULTE'), ('dept', r'DEPARTMENT|BIRIM|BOLUM'), ('uni', r'UNIVERSITY|KURUM')]
STUDENT_ID = re.compile(r'\d{8,12}')
PLC_NONE = re.compile(r'NOT (NOMINATED|PLACED)|YERLESEMEDI|KAZANAMADI')
# Spellings in the lists that are neither the guide's department key nor its Turkish name.
DEPT_ALIAS = {'LAW': 'LAW PR.', 'ÇEVİRİBİLİMİ': 'TRANSLATION AND INTERPRETING STUDIES', 'DİLBİLİMİ': 'LINGUISTICS',
              'MAKİNA MÜHENDİSLİĞİ': 'MECHANICAL ENGINEERING', 'ELEKTRONİK MÜHENDİSLİĞİ': 'ELECTRICAL & ELECTRONICS ENGINEERING',
              'TÜRKİYE CUMHURİYETİ TARİHİ': 'ATATURK INSTITUTE FOR MODERN TURKISH HISTORY',
              'ATATÜRK İLKELERİ': 'ATATURK INSTITUTE FOR MODERN TURKISH HISTORY'}
COUNTRY_TR = {'U.S.A': 'ABD', 'USA': 'ABD', 'UNITED STATES': 'ABD', 'CANADA': 'Kanada', 'MEXICO': 'Meksika', 'BRAZIL': 'Brezilya', 'CHILE': 'Şili',
              'ARGENTINA': 'Arjantin', 'COLOMBIA': 'Kolombiya', 'PERU': 'Peru', 'AUSTRALIA': 'Avustralya', 'NEW ZEALAND': 'Yeni Zelanda',
              'CHINA': 'Çin', 'HONG KONG': 'Hong Kong', 'MACAU': 'Makao', 'TAIWAN': 'Tayvan', 'JAPAN': 'Japonya', 'KOREA': 'Güney Kore',
              'SOUTH KOREA': 'Güney Kore', 'SINGAPORE': 'Singapur', 'MALAYSIA': 'Malezya', 'INDONESIA': 'Endonezya', 'THAILAND': 'Tayland',
              'VIETNAM': 'Vietnam', 'PHILIPPINES': 'Filipinler', 'INDIA': 'Hindistan', 'NEPAL': 'Nepal', 'PAKISTAN': 'Pakistan',
              'KAZAKHSTAN': 'Kazakistan', 'UZBEKISTAN': 'Özbekistan', 'KYRGYZSTAN': 'Kırgızistan', 'MONGOLIA': 'Moğolistan',
              'AZERBAIJAN': 'Azerbaycan', 'GEORGIA': 'Gürcistan', 'RUSSIAN FEDERATION': 'Rusya', 'RUSSIA': 'Rusya', 'UKRAINE': 'Ukrayna',
              'IRAN': 'İran', 'ISRAEL': 'İsrail', 'JORDAN': 'Ürdün', 'LEBANON': 'Lübnan', 'QATAR': 'Katar', 'OMAN': 'Umman',
              'UNITED ARAB EMIRATES': 'BAE', 'EGYPT': 'Mısır', 'MOROCCO': 'Fas', 'TUNISIA': 'Tunus', 'SOUTH AFRICA': 'Güney Afrika',
              'UNITED KINGDOM': 'Birleşik Krallık', 'SWITZERLAND': 'İsviçre', 'TURKEY': 'Türkiye', 'KOSOVO': 'Kosova', 'ALBANIA': 'Arnavutluk',
              'SERBIA': 'Sırbistan', 'MONTENEGRO': 'Karadağ', 'NORTH MACEDONIA': 'Kuzey Makedonya', 'BOSNIA-HERZEGOVINA': 'Bosna-Hersek',
              'BOSNIA AND HERZEGOVINA': 'Bosna-Hersek',
              'GERMANY': 'Almanya', 'AUSTRIA': 'Avusturya', 'BELGIUM': 'Belçika', 'BULGARIA': 'Bulgaristan', 'CROATIA': 'Hırvatistan', 'CZECH REPUBLIC': 'Çekya',
              'CZECHIA': 'Çekya', 'DENMARK': 'Danimarka', 'ESTONIA': 'Estonya', 'FINLAND': 'Finlandiya', 'FRANCE': 'Fransa', 'GREECE': 'Yunanistan',
              'HUNGARY': 'Macaristan', 'ICELAND': 'İzlanda', 'IRELAND': 'İrlanda', 'ITALY': 'İtalya', 'LATVIA': 'Letonya', 'LITHUANIA': 'Litvanya',
              'LUXEMBOURG': 'Lüksemburg', 'MALTA': 'Malta', 'NETHERLANDS': 'Hollanda', 'NORWAY': 'Norveç', 'POLAND': 'Polonya', 'PORTUGAL': 'Portekiz',
              'ROMANIA': 'Romanya', 'SLOVAKIA': 'Slovakya', 'SLOVENIA': 'Slovenya', 'SPAIN': 'İspanya', 'SWEDEN': 'İsveç'}


def placement_result(title):
    """Which results an announcement title is about: ('ex' or 'er', round), or None if it is not a placement result."""
    t = _fold(title)
    if (re.search(r'GRANT|HIBE|INTERNSHIP|TRAINEESHIP|STAJ|STAFF|PERSONEL|TEACHING|COMMITMENT|TAAHHUT|KA171|SESSION|CALL FOR', t)
            or not re.search(r'RESULT|SONUC|PLACEMENT|YERLESTIRME', t)):
        return None
    prog = 'er' if 'ERASMUS' in t else 'ex' if re.search(r'EXCHANGE|DEGISIM', t) else None
    rnd = 3 if re.search(r'THIRD|3RD|UCUNCU', t) else 2 if re.search(r'SECOND|2ND|IKINCI', t) else 1
    return prog and (prog, rnd)


def placement_year(text, date):
    """First academic year in a text, as the guide writes it ('2027–28'), or None. A year that does not fit the date of the
    announcement does not count."""
    for a, b in re.findall(r'\b(20\d\d) ?[-–/] ?(20\d\d)\b', text):
        if int(b) == int(a) + 1 and 0 <= int(a) - int(date[:4]) <= 1:
            return f'{a}–{b[2:]}'
    return None


def header_columns(cells):
    """Header row of a placement list -> {field: column index}; {} for any other row."""
    cols = {}
    for i, c in enumerate(cells):
        field = next((f for f, pat in PLC_COLS if re.search(pat, _fold(c))), None)
        if field:
            cols.setdefault(field, i)
    known = {'id', 'dept', 'pts'} <= set(cols) and ('uni' in cols or 'res' in cols)
    return cols if known else {}


def drawn_rows(pdf, header):
    """Student rows of a placement list, as lists of cells. header: the boxes of the header cells. Only the header is sure
    to have ruling lines, and long texts run into the next column, so the characters are followed in the order in which
    they were drawn (cell by cell). A cell belongs to the column whose header it starts under."""

    def new_cell(ch, prev):
        if not prev or abs(ch['top'] - prev['top']) > 1:
            return True
        if ch.get('mcid') is not None:   # a tagged PDF (Exchange) numbers its cells
            return ch['mcid'] != prev.get('mcid')
        return abs(ch['x0'] - prev['x1']) > 0.04 * ch['size']   # otherwise (Erasmus) the characters of a cell touch each other

    lefts = [c[0] for c in header if c]
    rows = []
    for page in pdf.pages:
        cells, prev = [], None
        for ch in page.chars:
            if new_cell(ch, prev):
                cells.append([ch['x0'], ch['top'], ch['size'], ''])
            cells[-1][3] += ch['text']
            prev = ch
        students = [(top, [[] for _ in lefts]) for _, top, _, text in cells if STUDENT_ID.fullmatch(text.strip())]
        for x, top, size, text in cells:
            near = min(students, key=lambda s: abs(s[0] - top), default=None)
            if near and abs(near[0] - top) < 0.9 * size:
                col = max((i for i, left in enumerate(lefts) if left <= x + 1), default=0)
                near[1][col].append((top, text))
        for _, row in students:   # pieces on the same line belong together; a wrapped line starts a new word
            rows.append([_c(' '.join(''.join(text for t, text in part if t == line) for line in sorted({t for t, _ in part}))) for part in row])
    return rows


def parse_placement_pdf(data):
    """Placement list PDF -> (rows, number of students in the list). A row: {id, dept, dbl, level, pts, uni, code, sem, ctry};
    an empty uni means not placed. A PDF that is not a placement list gives ([], 0)."""
    import pdfplumber
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        cols = {}
        for table in pdf.pages[0].find_tables():
            titles = [_c(c) for c, box in zip(table.extract()[0], table.rows[0].cells) if box]
            cols = header_columns(titles)
            if cols:
                break
        else:
            return [], 0
        rows = drawn_rows(pdf, table.rows[0].cells)
        total = sum(1 for page in pdf.pages for w in page.extract_words() if STUDENT_ID.fullmatch(w['text']))
    out, faculties = [], {r[cols['fac']] for r in rows if 'fac' in cols} - {''}
    for r in rows:
        x = {f: r[i] for f, i in cols.items()}
        if x.get('fac') == '':   # a program name that ends right where the faculty starts
            x['fac'] = max((f for f in faculties if x['dept'].endswith(f) and x['dept'] != f), key=len, default='')
            x['dept'] = x['dept'][:len(x['dept']) - len(x['fac'])].strip()
        pts = re.fullmatch(r'(\d{1,3})(?:[.,](\d+))?', x['pts'])
        if not pts or not x['dept']:
            continue
        sem = _fold(x.get('sem', ''))
        out.append({'id': x['id'], 'dept': x['dept'], 'dbl': x.get('dbl', ''), 'level': placement_level(x), 'pts': round(float(f'{pts[1]}.{pts[2] or 0}'), 2),
                    'uni': '' if PLC_NONE.search(_fold(x.get('uni', ''))) else x.get('uni', '').strip(' *'), 'code': x.get('code', ''),
                    'sem': 'G' if re.search('FALL|GUZ', sem) else 'B' if re.search('SPRING|BAHAR', sem) else '', 'ctry': x.get('ctry', '')})
    return out, max(total, len(rows))


def placement_level(x):
    """L (undergraduate), YL (master's) or D (doctorate). Exchange lists have a status column; in Erasmus lists the level
    is a part of the program's name."""
    t = _fold(x.get('level') or x['dept'])
    if re.search(r'PHD|DOCTOR|DOKTORA|\(DR\)', t):
        return 'D'
    graduate = not x.get('level') and 'ENSTITU' in _fold(x.get('fac', '')) and 'PR.' not in t
    return 'YL' if graduate or re.search(r'MASTER|YUKSEK LISANS|\(YL\)|TEZLI|TEZSIZ', t) else 'L'


def _words(s, drop):
    """A name reduced to its folded words, for comparing different spellings of it."""
    return ' '.join(w for w in re.findall(r'[A-Z0-9]+', _fold(re.sub(r'\(.*?\)', ' ', s))) if w not in drop)


DEPT_DROP = {'VE', 'AND', 'PR', 'P', 'TEZLI', 'TEZSIZ', 'BOLUMU'}
UNI_DROP = {'THE', 'OF', 'AT', 'AND', 'UNIVERSITY', 'UNIV', 'UNIVERSITAS', 'UNIVERSITI'}


def dept_lookup(guide):
    """{reduced name: department key}, from the guide's own department lists: the keys, their Turkish names and what is
    written in brackets after a Turkish name ('eski adı ...')."""
    names = {**{d['k']: d['tr'] for d in guide['depts'] + guide['eras']['depts']}, **guide['plcDepts']}
    used = Counter(guide['plcData']['depts'][r[3]] for plc in (guide['plcData'], guide['eras']['plc']) for r in plc['rows'] if r[0] < 4)
    out = {_words(raw, DEPT_DROP): key for raw, key in DEPT_ALIAS.items()}
    # old lists left more than one key for some departments: the one used most in the last lists counts
    for key in sorted(names, key=lambda k: (-used[k], k)):
        turkish = names[key]
        for name in [key, turkish] + [re.sub('^eski adı ', '', x) for x in re.findall(r'\((.*?)\)', turkish)]:
            out.setdefault(_words(name, DEPT_DROP), key)
    return out


def same_school(a, b):
    """Are two reduced school names the same up to a typing mistake ('SUNGYUNKWAN' and 'SUNGKYUNKWAN')."""
    return a == b or SequenceMatcher(None, a, b).ratio() >= 0.95


def exchange_school(rec, guide):
    """The guide's partner entry of an Exchange placement, or None. If a school has more than one agreement, the one that is
    open to the student's department or double major counts."""
    by_code = {r['code']: r for r in guide['rows']}
    if rec['code'] in by_code:
        return by_code[rec['code']]
    name = _words(rec['uni'], UNI_DROP)
    country = COUNTRY_TR.get(rec['ctry'].upper(), rec['ctry'])
    found = [r for r in guide['rows'] if r['country'] == country and same_school(_words(r['name'], UNI_DROP), name)]
    level = {'L': 'L', 'YL': 'Y', 'D': 'D'}[rec['level']]
    for dept in (rec['dept'], rec['dbl']):
        key = f'{dept}|{level}'
        fit = [r for r in found if (r['all'] or key in r['inc']) and key not in r['exc']]
        if fit:
            return fit[0]
    return found[0] if found else None


def erasmus_school(rec, guide):
    """The guide's Erasmus school with the code in the list ('IRL DUBLIN01' and 'IRLDUBLIN01' are the same), or None."""
    code = rec['code'].replace(' ', '')
    return next((i for i in guide['eras']['inst'] if i['ec'].replace(' ', '') == code), None)


def merge_placements(guide, prog, year, rnd, recs):
    """Puts one placement list into the guide's data; an older version of the same list is replaced."""
    plc, depts = guide['plcData'] if prog == 'ex' else guide['eras']['plc'], guide['plcData']['depts']
    if year not in plc['years']:
        years = sorted(plc['years'] + [year], reverse=True)
        moved = [years.index(y) for y in plc['years']]
        for r in plc['rows']:
            r[0] = moved[r[0]]
        plc['years'] = years
    y = plc['years'].index(year)
    ids = {(r[8], '' if r[8] else _words(plc['unis'][r[7]], UNI_DROP)): r[7] for r in plc['rows'] if r[7] >= 0}
    plc['rows'] = [r for r in plc['rows'] if r[:2] != [y, rnd]]
    known = dept_lookup(guide)

    def dept(raw):
        if not raw:
            return ''
        base = re.sub(r'\((İngilizce|Türkçe|Yl|Dr|Tezli|Tezsiz)\)', ' ', raw, flags=re.I)
        key = known.get(_words(base, DEPT_DROP)) or _c(base).replace('i', 'İ').upper()
        if key not in guide['plcDepts']:
            guide['plcDepts'][key] = tr_title(raw) if re.search('[ÇĞİÖŞÜçğıöşü]', raw) else raw.title()
        if key not in depts:
            depts.append(key)
        return key

    def uni(rec):
        """(index in the list of schools, partner code) of a placement."""
        if not rec['uni']:
            return -1, ''
        s = exchange_school(rec, guide) if prog == 'ex' else erasmus_school(rec, guide)
        if s:
            code, name, country = s['code' if prog == 'ex' else 'ec'], s['name'], s['country']
        else:
            by_prefix = {i['ec'].split(' ')[0]: i['country'] for i in guide['eras']['inst']}
            country = COUNTRY_TR.get(rec['ctry'].upper()) or (prog == 'er' and by_prefix.get(rec['code'].split(' ')[0])) or rec['ctry'].title()
            code, name = '', rec['uni'] if prog == 'ex' else rec['uni'].title()
        key = (code, '' if code else _words(name, UNI_DROP))
        if key not in ids:
            ids[key] = len(plc['unis'])
            plc['unis'].append(name)
            plc['ctry'].append(country)
        return ids[key], code

    for rec in recs:
        rec = {**rec, 'dept': dept(rec['dept']), 'dbl': dept(rec['dbl'])}
        school, code = uni(rec)
        plc['rows'].append([y, rnd, rec['level'], depts.index(rec['dept']), depts.index(rec['dbl']) if rec['dbl'] else -1, rec['pts'],
                            rec['sem'] if school >= 0 else '', school, code, 0])


def announced_counts(text):
    """(applicants, placed) that the announcement itself mentions, or None."""
    m = (re.search(r'total of (\d+) applications.*?(\d+) were placed', text)
         or re.search(r'başvuru yapmış olan (\d+) katılımcıdan (\d+) katılımcı', text))
    return m and (int(m[1]), int(m[2]))


def announcement_body(url):
    """The text of an announcement (HTML), without the site's menu and the list of other announcements."""
    page = get_utf8(url)
    if CONTENT_BOX not in page:
        raise ValueError('beklenmeyen sayfa')
    return re.split('Güncel Duyurular|Other Announcements', page[page.index(CONTENT_BOX):])[0]


def read_placements(body, url):
    """Reads the lists linked in an announcement -> (rows, digest of the PDFs). Raises ValueError if they cannot be trusted."""
    links = [(_clean(txt), urllib.parse.urljoin(url, H.unescape(href)))
             for href, txt in re.findall(r'<a [^>]*href="([^"]+\.pdf)"[^>]*>(.*?)</a>', body, re.S | re.I)]
    links = [(txt, href) for txt, href in dict((h, (t, h)) for t, h in links).values()
             if re.search(r'\.(bogazici|boun)\.edu\.tr$', urllib.parse.urlparse(href).hostname or '')]
    # "Güncel" lists follow the placement for months (withdrawals, waiting list); the guide shows the placement itself.
    first = [x for x in links if not re.search('GUNCEL', _fold(urllib.parse.unquote(' '.join(x))))]
    digest, recs, total = hashlib.sha1(), {}, 0
    for _, href in (first or links)[:6]:
        data = get_bytes(urllib.parse.quote(href, safe="%/:=&?~#+!$,;'@()*[]"))
        rows, n = parse_placement_pdf(data)
        if n:
            digest.update(data)
            total += n
            for r in rows:
                recs.setdefault(r['id'], r)
    recs = list(recs.values())
    if not recs:
        raise ValueError('yerleştirme listesi bulunamadı')
    placed = sum(1 for r in recs if r['uni'])
    for name, got, want in [('okunan satır', len(recs), total)] + [
            (name, got, want) for name, got, want in zip(('başvuru', 'yerleşen'), (len(recs), placed), announced_counts(_clean(body)) or ())]:
        if abs(got - want) > PLC_LOST * want:
            raise ValueError(f'{name} sayısı tutmuyor ({got}, beklenen {want})')
    return recs, digest.hexdigest()[:10]


def read_guide(path):
    """The Exchange guide -> (its text, the data in it)."""
    text = path.read_text(encoding='utf-8')
    return text, json.loads(GUIDE_DATA.search(text)[2])


def write_guide(page, text, guide, path):
    """Puts the data back into the guide; returns index.html with the guide's new version number."""
    blob = json.dumps(guide, ensure_ascii=False, separators=(',', ':')).replace('</', '<\\/')
    return save_guide(page, GUIDE_DATA.sub(lambda m: m[1] + blob + m[3], text, count=1), path)


def has_placements(guide, prog, year, rnd):
    plc = guide['plcData'] if prog == 'ex' else guide['eras']['plc']
    return year in plc['years'] and any(r[:2] == [plc['years'].index(year), rnd] for r in plc['rows'])


def add_placements(guide, item, recheck):
    """The guide with the lists of one results announcement added, or None if there is nothing new in it."""
    date, title, url = item
    prog, rnd = placement_result(title)
    source = guide.get('plcSrc', {})   # {list: its announcement (link, date), digest of its PDFs, number of students}, for lists added here
    body, year = '', placement_year(title, date)
    if not year:
        body = announcement_body(url)
        year = placement_year(_clean(body), date)
        if not year:
            raise ValueError('akademik yıl bulunamadı')
    key = f'{prog} {year} {rnd}'
    old = source.get(key)
    have = has_placements(guide, prog, year, rnd)
    if have and not (old and recheck and date >= old['d']):   # an older announcement of a list no longer counts
        return None
    recs, digest = read_placements(body or announcement_body(url), url)
    if have and old and old['sha'] == digest:
        return None
    if old and len(recs) < 0.9 * old['n']:
        raise ValueError(f'liste küçülmüş ({old["n"]} yerine {len(recs)} kayıt)')
    new = json.loads(json.dumps(guide))   # a list that fails halfway must not leave anything behind
    merge_placements(new, prog, year, rnd, recs)
    new['plcSrc'] = {**source, key: {'u': url, 'd': date, 'sha': digest, 'n': len(recs)}}
    print(f'  yerleştirme: {key}. tur {"yenilendi" if old else "eklendi"} ({len(recs)} başvuru, {sum(1 for r in recs if r["uni"])} yerleşen)',
          file=sys.stderr)
    return new


def refresh_placements(page, guide_path, news, recheck=False, today=None):
    """Adds new Exchange and Erasmus placement results to the guide (veri/exchange.html); returns index.html, with the
    guide's new version number if something was added. A list that is already in the guide is left alone; with recheck (the
    daily run) the lists added here are compared with the office's PDFs and replaced if the office changed them."""
    today = today or dt.date.today()
    HEALTH.setdefault('yerleştirme listeleri', '')
    recent = sorted(x for x in news if x[0] and 0 <= (today - dt.date.fromisoformat(x[0])).days <= PLC_DAYS and placement_result(x[1]))
    if not recent:
        return page
    try:
        text, guide = read_guide(guide_path)
        before = guide
    except Exception as e:
        warn(f'Exchange rehberi okunamadı ({e}); yerleştirmeler eklenmedi')
        unread('yerleştirme listeleri', e)
        return page
    for item in recent:
        try:
            guide = add_placements(guide, item, recheck) or guide
        except Exception as e:
            # GitHub shows the warning of the daily run; the runs in between only log it
            (warn if recheck else lambda t: print(f'  {t}', file=sys.stderr))(f'yerleştirme listesi eklenemedi: {item[1]} ({e})')
            unread('yerleştirme listeleri', e)
    return page if guide is before else write_guide(page, text, guide, guide_path)


# ---------------------------------------------------------------- Exchange and Erasmus partner lists
# The International Office publishes its two partner lists every year as Excel files, exported from the university's agreement
# database: one row per agreement, always the same columns. The lists fill in what changes every year (which schools, departments,
# levels, quotas, conditions). What was collected by hand (rankings, housing, scholarships, stories) stays with the school. A
# school that leaves the list moves to the guide's former partners together with its last conditions.
# The files are found the way a student finds them, because their addresses change: from the office's calls for applications.
PARTNER_PAGE = 'https://intl.bogazici.edu.tr/en/pages/list-of-partners/11459'   # where the lists were in December 2026, only a last resort
PARTNER_DAYS = 400   # last year's call still leads to the office's menu and its page of lists
CALL = re.compile(r'\bCALL\b|APPLICATION|BASVURU|PARTNER|ANLASMA|KONTENJAN|QUOTA')
NOT_CALL = re.compile(r'STAFF|PERSONEL|TEACHING|DERS VERME|INTERN|TRAINEE|\bSTAJ|SESSION|TOPLANTI|RESULT|SONUC|GRANT|HIBE|COMMITMENT|TAAHHUT|KA171|SCHOLARSHIP')
SECOND_ROUND = re.compile(r'SECOND|\b2ND|IKINCI|SPRING|BAHAR')
PARTNER_WORD = re.compile(r'PARTNER|ANLASMA|AGREEMENT')
PARTNER_COLS = {'Agreement Code', 'University', 'Country', 'Level', 'Total Quota', 'Areas', 'Criteria', 'Notes', 'Website'}
PARTNER_MIN = {False: 0.8, True: 0.5}   # smallest accepted size against the stored list; True: the list of a new year
PARTNER_LEVELS = {'UNDERGRADUATE': ('Lisans', 'L'), 'UNDERGRADUATE + MASTER': ('Lisans + YL', 'LY'), 'ALL': ('Tüm seviyeler', 'LYD'),
                  'GRADUATE': ('Lisansüstü', 'YD'), 'MASTER': ('Yüksek lisans', 'Y'), 'PHD': ('Doktora', 'D'),
                  'UNDERGRADUATE + PHD': ('Lisans + doktora', 'LD'), 'MASTER + PHD': ('Lisansüstü', 'YD')}
AREA_LEVEL, STATUS_LEVEL = {'BS/BA': 'L', 'MS/MA': 'Y', 'PHD': 'D'}, {'LISANS': 'L', 'MASTER': 'Y', 'PHD': 'D'}
# Names that the Erasmus list uses next to the department's own name; the guide has one entry for both.
AREA_SAME = {'MANAGEMENT (WITH THESIS)': 'MANAGEMENT', 'TRANSLATION & INTERPRETING': 'TRANSLATION AND INTERPRETING STUDIES',
             'ENGLISH LITERATURE': 'WESTERN LANGUAGES & LITERATURES', 'TEACHING CHEMISTRY': 'TEACHING CHEMISTRY PR.',
             'TEACHING PHYSICS': 'TEACHING PHYSICS PR.', 'TEACHING MATHEMATICS': 'TEACHING MATHEMATICS PR.'}
LANG_TR = {'ENGLISH': 'İngilizce', 'GERMAN': 'Almanca', 'FRENCH': 'Fransızca', 'SPANISH': 'İspanyolca', 'ITALIAN': 'İtalyanca', 'GREEK': 'Yunanca',
           'JAPANESE': 'Japonca', 'CHINESE': 'Çince', 'KOREAN': 'Korece', 'PORTUGUESE': 'Portekizce', 'RUSSIAN': 'Rusça', 'ARABIC': 'Arapça'}
LANG_KEY = {'JAPANESE': 'JA', 'CHINESE': 'ZH', 'FRENCH': 'FR'}   # languages with a filter of their own in the guide
NO_HOUSE = {'s': 'n', 'n': 'Bu okul için konaklama bilgisi bulunamadı; okulun incoming exchange sayfasına bak.'}
NO_BURS = {'r': 'n', 'n': 'Bu okul için ek burs bilgisi bulunamadı.'}


def list_year(text):
    """The academic year in a file name or link text ('2027-2028', '2025-26') as the guide writes it, or ''."""
    m = re.search(r'(?<!\d)20(\d\d) ?[-–_/] ?(?:20)?(\d\d)(?!\d)', text)
    return f'20{m[1]}–{m[2]}' if m and int(m[2]) == int(m[1]) + 1 else ''


def list_program(text):
    """'er', 'ex' or '' for a folded text."""
    return 'er' if 'ERASMUS' in text else 'ex' if re.search('EXCHANGE|DEGISIM', text) else ''


def office_links(part, base):
    """[(text, address)] of the links to the university's own sites in a piece of HTML. A link without a text is a leftover that a
    visitor does not see."""
    out = []
    for href, txt in re.findall(r'<a [^>]*href="([^"#][^"]*)"[^>]*>(.*?)</a>', part, re.S | re.I):
        url = urllib.parse.urljoin(base, H.unescape(href).strip())
        if _clean(txt) and re.search(r'(^|\.)(bogazici|boun)\.edu\.tr$', urllib.parse.urlparse(url).hostname or ''):
            out.append((_clean(txt), url))
    return out


def pdf_links(data):
    """[(address, address)] of the links in a PDF, in the form of office_links()."""
    import pdfplumber
    with pdfplumber.open(io.BytesIO(data)) as pdf:
        return [(u, u) for u in dict.fromkeys(h.get('uri') or '' for page in pdf.pages for h in page.hyperlinks) if re.search(r'//[^/]*\.(bogazici|boun)\.edu\.tr', u)]


def partner_calls(news, days, today):
    """The office's newest two calls for applications for each program: [(program, date, title, address)]."""
    out = []
    for date, title, url in sorted((x[:3] for x in news if x[0]), reverse=True):
        t = _fold(title)
        prog = list_program(t)
        if (prog and CALL.search(t) and not NOT_CALL.search(t) and not SECOND_ROUND.search(t) and 0 <= (today - dt.date.fromisoformat(date)).days <= days
                and sum(c[0] == prog for c in out) < 2):
            out.append((prog, date, title, url))
    return out


def find_partner_files(news, guide, thorough, today=None):
    """Looks for Excel files with a partner list -> [{prog, url, year, date, page}]. From each call for applications: the files linked
    in it, the pages it links as a partner list, such pages in the office's menu and, if the list of that year is not there, the
    links in the call's PDF. date is the day of the call for a file linked in it, '' for a file on a page of lists (page), which
    always has the current version. A file whose name does not tell the program is listed for both. thorough=False (the two-hourly
    run) only follows new calls and the page where the last list was."""
    today = today or dt.date.today()
    source, found, pages, pdfs, years = guide.get('src', {}), {}, [], [], {}

    def collect(links, year, date, page=''):
        for text, url in links:
            name = _fold(f'{text} {urllib.parse.unquote(urllib.parse.urlparse(url).path)}')
            if re.search(r'\.xlsx?$', urllib.parse.urlparse(url).path, re.I):
                if (PARTNER_WORD.search(name) or list_program(name)) and not SECOND_ROUND.search(name) and 'LOCAL NAME' not in name and url not in found:
                    found[url] = {'url': url, 'prog': list_program(name), 'year': list_year(name) or year, 'date': date, 'page': page}
            elif PARTNER_WORD.search(name) and not re.search(r'\.\w{2,4}$', urllib.parse.urlparse(url).path):
                pages.append(url)

    for prog, date, title, url in partner_calls(news, PARTNER_DAYS if thorough else 45, today):
        try:
            page = get_utf8(url)
            body = page[page.index(CONTENT_BOX):]
        except Exception as e:
            print(f'  başvuru duyurusu okunamadı: {title[:60]} ({e})', file=sys.stderr)
            continue
        body = re.split('Güncel Duyurular|Other Announcements', body)[0]
        year = placement_year(title, date) or placement_year(_clean(body), date) or ''
        years.setdefault(prog, year)
        collect(office_links(body, url), year, date)
        pdfs += [(prog, year, date, u) for _, u in office_links(body, url) if u.lower().endswith('.pdf')]
        pages += [u for text, u in office_links(page, url) if re.search('PARTNER', _fold(text)) and not re.search(r'\.\w{2,4}$', urllib.parse.urlparse(u).path)]

    done = set()

    def read_pages():
        for url in [u for u in dict.fromkeys(pages) if u not in done][:8]:
            done.add(url)
            try:
                page = get_utf8(url)
            except Exception as e:
                print(f'  liste sayfası okunamadı: {url} ({e})', file=sys.stderr)
                continue
            collect(office_links(page[max(page.find(CONTENT_BOX), 0):], url), '', '', url)
            time.sleep(0.5)

    pages += [s['p'] for s in source.values() if s.get('p')] or [PARTNER_PAGE]
    if thorough:   # the menu also leads to the lists when no call can be read
        pages += [PARTNER_PAGE, urllib.parse.urljoin(PARTNER_PAGE, '/en')]
    read_pages()
    read_pages()   # pages that the first ones link
    if thorough and can_read_pdf():
        for prog, year, date, url in pdfs[:4]:
            if not any(f['prog'] == prog and f['year'] >= year for f in found.values()):
                with reading('başvuru ilanı PDF\'i'):
                    collect(pdf_links(get_bytes(urllib.parse.quote(url, safe="%/:=&?~#+!$,;'@()*[]"))), year, date)
        read_pages()
    now = {'ex': guide['list'], 'er': guide['eras']['list']}
    return [{**f, 'prog': prog, 'year': f['year'] or years.get(prog) or now[prog]} for f in found.values() for prog in ('ex', 'er') if f['prog'] in (prog, '')]


def sheet_rows(data):
    """An Excel file (.xls or .xlsx) -> its rows as {column: text}."""
    if data[:2] == b'PK':
        import openpyxl
        sheets = [[list(r) for r in s.iter_rows(values_only=True)] for s in openpyxl.load_workbook(io.BytesIO(data), read_only=True, data_only=True)]
    else:
        import xlrd
        sheets = [[s.row_values(i) for i in range(s.nrows)] for s in xlrd.open_workbook(file_contents=data).sheets()]
    cell = lambda c: '' if c is None else str(int(c)) if isinstance(c, float) and c == int(c) else re.sub(r'\s+', ' ', str(c)).strip()
    for rows in sheets:
        rows = [[cell(c) for c in r] for r in rows]
        head = next((i for i, r in enumerate(rows) if PARTNER_COLS <= set(r)), None)
        if head is not None:
            return [dict(zip(rows[head], r)) for r in rows[head + 1:] if any(r)]
    raise ValueError('partner listesinin sütunları bulunamadı')


def parse_agreement(row, same={}):
    """One row of a partner list -> the agreement as the guide stores it. Departments are written as 'KEY|L'; same has
    the names that become another key."""
    inc, exc, every = [], [], False
    for part in filter(None, re.split(r'/(?!(?:BA|MA)\))', row['Areas'])):   # "/" also stands in (BS/BA) and (MS/MA)
        out, name = part.startswith('(Excluding)'), part.replace('(Excluding)', '').strip()
        m = re.fullmatch(r'(.+?) ?\((BS/BA|MS/MA|PHD)\)', name)
        if name == 'BOĞAZİÇİ UNIVERSITY' and not out:
            every = True
        elif m:
            (exc if out else inc).append(f'{same.get(m[1], m[1])}|{AREA_LEVEL[m[2]]}')
        else:
            raise ValueError(f'anlaşılmayan bölüm: {part[:60]!r}')
    level, lv = PARTNER_LEVELS[row['Level']]
    status = re.findall(r'(\(Excluding\) )?Status -> (\w+)', row['Criteria'])
    only = ''.join(STATUS_LEVEL[s] for no, s in status if not no)
    left = [x for x in lv if (not only or x in only) and x not in ''.join(STATUS_LEVEL[s] for no, s in status if no)]
    gpa = re.search(r'GPA -> (\d(?:\.\d+)?)', row['Criteria'])
    return {'code': row['Agreement Code'], 'level': level, 'lv': left or list(lv), 'quota': int(row['Total Quota'] or 0), 'all': every,
            'inc': sorted(set(inc)), 'exc': sorted(set(exc)), 'gpa': float(gpa[1]) if gpa else None, 'notes': row['Notes']}


def partner_links(row, old=None):
    """The school's links: its website, and the links in the notes under the name of their site. The links of the entry the guide
    already has (old) stay, some were corrected by hand; only those that came from its note change together with the note."""
    urls = [('Web sitesi', row['Website']), ('2. web sitesi', row.get('2. Website', ''))]
    urls += [('', u.rstrip('.,;)')) for u in re.findall(r'https?://[^\s"<>]+', row['Notes'])]
    out = {}
    for label, u in urls:
        if u.startswith('http') and u not in out:
            out[u] = label or re.sub('^www[.]', '', urllib.parse.urlparse(u).hostname or 'Bağlantı')
    links = [{'l': label, 'u': u} for u, label in out.items()]
    if not old:
        return links
    keep = [x for x in old['links'] if x['u'] not in old['notes'] or x['u'] in row['Notes']]
    return keep + [x for x in links if x['u'] in row['Notes'] and x['u'] not in old['notes'] and x not in keep]


def partner_country(row, guide):
    """Turkish name of the country in a row; for Erasmus the country part of the code also tells it."""
    prefix = row.get('Erasmus Code', '').split(' ')[0]
    known = {i['ec'].split(' ')[0]: i['country'] for i in guide['eras']['inst'] + [{**o, 'ec': o['code']} for o in guide['eras']['old']]}
    return (prefix and known.get(prefix)) or COUNTRY_TR.get(row['Country'].upper()) or tr_title(row['Country'])


def same_conditions(old, new):
    """Does a note still say the same: only small changes of wording and no other numbers."""
    old, new = (re.sub(r'https?://\S+', '', t).strip() for t in (old, new))
    numbers = lambda t: sorted(re.findall(r'\d+(?:[.,]\d+)?', t))
    return old == new or (numbers(old) == numbers(new) and SequenceMatcher(None, old, new).ratio() >= 0.8)


def exchange_conditions(row, ag):
    """GPA, language and warnings of an Exchange agreement, read from its row (used when nobody has written them by hand)."""
    text, language = row['Notes'], re.search(r'(?<!\) )Language -> (\w+)', row['Criteria'])
    gpa = re.search(r'\b([23][.,]\d{1,2}|4[.,]0)\b(?: ?/ ?4(?:[.,]0+)?)? ?(?:C?GPA)|(?:C?GPA)\D{0,25}?\b([23][.,]\d{1,2})\b', text, re.I)
    tests = [f'{name} {m[1]}' for name, pat in (('TOEFL iBT', r'TOEFL\D{0,20}(\d{2,3})\b'), ('IELTS', r'IELTS\D{0,20}(\d(?:[.,]\d)?)\b')) if (m := re.search(pat, text, re.I))]
    cefr = re.search(r'\b(B1|B2|C1|C2)\b', text)
    jlpt = re.search(r'JLPT ?(N\d)', text, re.I)
    lang = ([LANG_TR.get(language[1], language[1].title()) + (f': JLPT {jlpt[1].upper()}' if jlpt else '')] if language and language[1] != 'ENGLISH' else []) + ([' / '.join(tests)] if tests else [])
    lang += [f'En az {cefr[1]}'] if cefr and not tests else []
    lang += ['BUEPT kabul'] if re.search(r'BUEPT', text) else []
    return {'gpa': ag['gpa'] or (float((gpa[1] or gpa[2]).replace(',', '.')) if gpa else None), 'gpaNote': '',
            'lang': ', '.join(lang) or ('Listedeki nota bak' if re.search('language|english', text, re.I) else 'Belirtilmemiş'),
            'lk': LANG_KEY.get(language[1] if language else '', 'EN')}


def exchange_warnings(ag):
    return ([f'Sadece {ag["level"].lower()}'] if len(ag['lv']) == 1 else []) + (['Hukuk hariç'] if ag['all'] and 'LAW PR.|L' in ag['exc'] else []) \
        + (['Kontenjan sadece 1'] if ag['quota'] == 1 else [])


HAND = ('house', 'burs', 'hsrc', 'rname')   # collected by hand, only shown for current partners; a former partner keeps them under 'hand'


def find_school(name, country, schools):
    """The school with this name in the country, also under another spelling, or None."""
    key = _words(name, UNI_DROP)
    return next((s for s in schools if s['country'] == country and any(same_school(_words(n, UNI_DROP), key) for n in [s['name'], *s.get('also', [])])), None)


def move_codes(plc, gone, back):
    """Placements point to a school by its code in the current list. gone: {code that is not in the list any more: its new code or ''},
    back: {school that is in the list again: its code}."""
    for r in plc['rows']:
        if r[8] in gone:
            r[8] = gone[r[8]]
        elif not r[8] and r[7] >= 0 and plc['unis'][r[7]] in back:
            r[8] = back[plc['unis'][r[7]]]


def add_departments(depts, names, ags):
    """Departments that a list names for the first time also go to the department filter."""
    for key in dict.fromkeys(k.split('|')[0] for a in ags for k in a['inc'] + a['exc']):
        if all(d['k'] != key for d in depts):
            depts.append({'k': key, 'tr': names.get(key) or key.title()})


def merge_exchange_partners(guide, rows, year):
    """Puts a new Exchange partner list into the guide. Every agreement is an entry of its own there."""
    before, was, new = {r['code']: r for r in guide['rows']}, guide['list'], []
    names = Counter(r['name'] for r in guide['rows'])
    for row in rows:
        ag, country = parse_agreement(row), partner_country(row, guide)
        old = before.get(ag['code'])
        if old and not same_school(_words(old['name'], UNI_DROP), _words(row['University'], UNI_DROP)):
            old = None   # the code belongs to another school now
        school = old or find_school(row['University'], country, guide['rows']) or find_school(row['University'], country, guide['old']) or {}
        known = {**school, **school.get('hand', {})}
        keep = {k: known[k] for k in ('name', 'cost', 'qs', 'the', 'rk', 'qsSub', 'theSub', *HAND) if k in known and k != 'hsrc'}
        entry = {'burs': NO_BURS, 'code': ag['code'], 'name': row['University'], 'country': country,
                 'region': school.get('region') or next((r['region'] for r in guide['rows'] + guide['old'] if r['country'] == country), 'Diğer'),
                 'cost': None, 'house': NO_HOUSE, 'level': ag['level'], 'lv': ag['lv'], 'quota': ag['quota'], 'qs': '', 'the': '', 'rname': '',
                 **({} if school else {'rk': 'Sıralama eklenmedi'}), **keep}
        twin = next((r for r in guide['rows'] if ag['notes'] and same_conditions(r['notes'], ag['notes'])), None)
        written = old and (old['crit'], set(old['lv'])) == (row['Criteria'], set(ag['lv'])) and same_conditions(old['notes'], ag['notes'])
        entry.update({k: old[k] for k in ('gpa', 'gpaNote', 'lang', 'lk')} if written else {**exchange_conditions(row, ag), **({k: twin[k] for k in ('lang', 'lk')} if twin else {})})
        auto = exchange_warnings(ag)
        entry['tr'] = [t for t in old['tr'] if t in auto or t not in exchange_warnings(old)] if written else []
        entry['tr'] += [t for t in auto if t not in entry['tr'] and not (written and t in exchange_warnings(old))]
        entry.update({'all': ag['all'], 'inc': ag['inc'], 'exc': ag['exc'], 'buDept': ' / '.join(filter(None, [row.get('BU Dept'), row.get('BU Dept 2')])), 'notes': ag['notes'], 'crit': row['Criteria'],
                      'links': partner_links(row, old)})
        new.append(entry)
    codes, now = {r['code'] for r in new}, {r['name']: r['code'] for r in reversed(new)}
    gone = {c: now.get(r['name'], '') for c, r in before.items() if c not in codes}
    for story in guide['stories']:
        story['code'] = list(dict.fromkeys(filter(None, (gone.get(c, c) for c in story['code'])))) or story['code']
    for name in dict.fromkeys(before[c]['name'] for c, to in gone.items() if not to):
        ags = [r for r in guide['rows'] if r['name'] == name]
        kept, r = next((o for o in guide['old'] if o['name'] == name), {}), ags[0]
        stories = [{k: s[k] for k in ('who', 'term', 'gpa', 'cost', 'url')} for s in guide['stories'] if {a['code'] for a in ags} & set(s['code'])]
        entry = {**kept, **{k: r[k] for k in ('name', 'country', 'region', 'qs', 'the', 'cost', 'lk', 'rk') if k in r},
                 'hand': {k: r[k] for k in HAND if r.get(k)},
                 'ag': [{'code': a['code'], 'y': was, **{k: a[k] for k in ('level', 'lv', 'quota', 'all', 'inc', 'exc', 'gpa', 'lang', 'notes')}} for a in ags],
                 'web': next((x['u'] for x in r['links']), ''), 'st': stories or kept.get('st', [])}
        guide['old'] = [o for o in guide['old'] if o['name'] != name] + [entry]
    move_codes(guide['plcData'], gone, {n: c for n, c in now.items() if n not in names})
    add_departments(guide['depts'], guide['plcDepts'], new)
    guide['rows'], guide['list'] = new, year


def merge_erasmus_partners(guide, rows, year):
    """Puts a new Erasmus partner list into the guide. There a school has one entry with all of its agreements."""
    eras = guide['eras']
    plain = lambda code: code.replace(' ', '')
    before, was, new, first = {plain(i['ec']): i for i in eras['inst']}, eras['list'], {}, {}
    for row in rows:
        ec = plain(row['Erasmus Code'])
        if not ec:
            raise ValueError(f'Erasmus kodu yok: {row["University"][:60]}')
        language = re.findall(r'(?<!\) )Language -> (\w+)', row['Criteria'])
        ag = parse_agreement(row, AREA_SAME)
        first.setdefault(ec, row)
        new.setdefault(ec, []).append({**{k: ag[k] for k in ('code', 'level', 'lv', 'quota', 'all', 'inc', 'exc')},
                                       'lang': ', '.join(LANG_TR.get(x, x.title()) for x in language), 'gpa': ag['gpa'], 'notes': ag['notes']})
    inst = []
    for ec, ags in new.items():
        row, country = first[ec], partner_country(first[ec], guide)
        old = before.get(ec)
        school = old or next((o for o in eras['old'] if plain(o['code']) == ec), None) or find_school(row['University'], country, eras['old']) or {}
        entry = {'ec': row['Erasmus Code'], 'name': row['University'], 'country': country, 'city': '', 'cost': None, 'qs': '', 'the': '', 'rname': '', 'rk': False,
                 'ag': ags, 'links': partner_links(row), 'quota': 0, 'langs': [], 'house': NO_HOUSE, 'burs': NO_BURS, 'hsrc': ''}
        entry.update({k: v for k, v in {**school, **school.get('hand', {})}.items() if k not in ('ag', 'code', 'y', 'also', 'hand')})
        place = {a['code']: n for n, a in enumerate(old['ag'])} if old else {}
        ags.sort(key=lambda a: place.get(a['code'], len(place)))   # the order the guide already has; new ones go last
        inst.append({**entry, 'ag': ags, 'quota': sum(a['quota'] for a in ags), 'langs': sorted({a['lang'] for a in ags if a['lang']}, key=_fold)})
    place = {ec: n for n, ec in enumerate(before)}
    inst.sort(key=lambda i: place.get(plain(i['ec']), len(place)))
    gone = {i['ec']: '' for ec, i in before.items() if ec not in new}
    for i in (before[plain(ec)] for ec in gone):
        kept = next((o for o in eras['old'] if o['name'] == i['name']), {})
        entry = {**kept, **{k: v for k, v in i.items() if k not in ('ec', *HAND)}, 'rname': i['rname'], 'hand': {k: i[k] for k in HAND if i.get(k)},
                 'code': i['ec'], 'y': was, 'also': kept.get('also', [])}
        eras['old'] = [o for o in eras['old'] if o['name'] != i['name']] + [entry]
    move_codes(eras['plc'], gone, {i['name']: i['ec'] for i in inst if plain(i['ec']) not in before})
    add_departments(eras['depts'], guide['plcDepts'], [a for i in inst for a in i['ag']])
    eras.update(inst=inst, total=len(rows), list=year)


def partner_rows(data, prog):
    """The agreements of a program in an Excel file. What the file is shows in its content, not in its name: the type of the
    agreements, and for a second application round the places that are already taken. [] if it is not a list of this program."""
    kind = {'ex': 'EXCHANGE', 'er': 'ERASMUS'}[prog]
    rows = [r for r in sheet_rows(data) if r['Agreement Code'] and kind in r.get('Agreement Type', kind).upper() and r.get('Movement Type', '') in ('Student', '')]
    places = lambda column: sum(int(r.get(column) or 0) for r in rows)
    left = next((c for c in rows[0] if re.fullmatch(r'Rema\w+ Quota', c)), None) if rows else None
    return [] if left and places(left) < 0.9 * places('Total Quota') else rows


def add_partners(guide, prog, files, recheck, today=None):
    """The guide with the newest of these files put in as the program's partner list, or None if there is nothing new in them."""
    source, now, kind = guide.get('src', {}), guide['list'] if prog == 'ex' else guide['eras']['list'], {'ex': 'Exchange', 'er': 'Erasmus'}[prog]
    old = source.get(prog, {})
    fresh = lambda f: f['date'] > old.get('d', '')   # linked in a call that is newer than the list the guide has
    for f in sorted(files, key=lambda f: (f['year'], fresh(f), not f['date']), reverse=True):
        url, year = f['url'], f['year']
        if year < now or (year == now and f['date'] and not fresh(f) and url != old.get('u')):
            continue
        if year == now and url == old.get('u') and not recheck:
            return None
        data = get_bytes(urllib.parse.quote(url, safe="%/:=&?~#+!$,;'@()*[]"))
        digest = hashlib.sha1(data).hexdigest()[:10]
        entry = {'u': url, 'p': f['page'], 'sha': digest, 'd': f['date'] or (today or dt.date.today()).isoformat(), 'seen': [*old.get('seen', []), *([old['sha']] if old else [])][-6:]}
        if digest == old.get('sha'):   # the same file, maybe at a new address
            moved = {**old, 'u': url, 'p': f['page'] or old.get('p', '')}
            return None if moved == old else {**guide, 'src': {**source, prog: moved}}
        rows = [] if digest in old.get('seen', []) else partner_rows(data, prog)
        if not rows:   # an older version of the list, the list of a second round or of the other program
            continue
        count = len(guide['rows']) if prog == 'ex' else guide['eras']['total']
        if len(rows) < PARTNER_MIN[year > now] * count:
            raise ValueError(f'liste çok küçük ({count} yerine {len(rows)} anlaşma)')
        if len({r['Agreement Code'] for r in rows}) < len(rows):
            raise ValueError('aynı anlaşma iki kez yazılmış')
        if sum(not r['Areas'] for r in rows) > 0.05 * len(rows):
            raise ValueError('bölümler boş geldi')
        new = json.loads(json.dumps(guide))   # a list that fails halfway must not leave anything behind
        (merge_exchange_partners if prog == 'ex' else merge_erasmus_partners)(new, rows, year)
        new['src'] = {**source, prog: entry}
        print(f'  partner listesi: {kind} {year} {"eklendi" if year > now else "yenilendi"} ({len(rows)} anlaşma, {url})', file=sys.stderr)
        return new
    return None


def refresh_partners(page, guide_path, news, recheck=False, today=None):
    """Puts the office's newest partner lists into the guide; returns index.html, with the guide's new version number if something
    changed. news: the office's announcements. The two-hourly run only downloads a list with a new address; with recheck (the daily
    run) the search goes deeper and the files are compared too."""
    HEALTH.setdefault('partner listesi', '')
    text, guide = read_guide(guide_path)
    today = today or dt.date.today()
    before, files = guide, find_partner_files(news, guide, recheck, today)
    for prog in ('ex', 'er'):
        try:
            mine = [f for f in files if f['prog'] == prog]
            if not mine:
                raise ValueError('duyurularda ve liste sayfalarında dosya bulunamadı')
            guide = add_partners(guide, prog, mine, recheck, today) or guide
            called = max((placement_year(title, date) or '' for call, date, title, _ in partner_calls(news, PARTNER_DAYS, today) if call == prog), default='')
            if recheck and called > (guide['list'] if prog == 'ex' else guide['eras']['list']):
                raise ValueError(f'{called} başvuru duyurusu çıktı ama listesi bulunamadı')
        except Exception as e:
            (warn if recheck else lambda t: print(f'  {t}', file=sys.stderr))(f'{"Erasmus" if prog == "er" else "Exchange"} partner listesi yenilenemedi ({e})')
            unread('partner listesi', e)
    return page if guide is before else write_guide(page, text, guide, guide_path)


# ---------------------------------------------------------------- living costs in the guide
COST_SITE = 'https://livingcost.org/cost/'
ECB_RATES = 'https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml'
COST_FIELDS = {'total': 'Total with rent', 'norent': 'Without rent', 'rent': 'Rent & Utilities', 'food': 'Food', 'transport': 'Transport'}
COST_LOST = 0.1    # the refresh is given up if a larger share of the city pages than this cannot be read


def parse_cost(page):
    """A city page -> (day of its last update as written there, {field: US dollars a month for one person})."""
    text = re.sub(r'(?:\s*\|)+\s*', '|', re.sub(r'<[^>]+>', '|', re.sub(r'<(script|style)\b.*?</\1>', '', H.unescape(page), flags=re.S)))
    day = re.search(r'Updated:\|([A-Z][a-z]+ \d+, \d{4})\|', text)
    found = {k: re.search(re.escape(label) + r'\|\$([\d,]+(?:\.\d+)?)\|', text) for k, label in COST_FIELDS.items()}
    if not day or not all(found.values()):
        raise ValueError('şehir sayfası okunamadı')
    return day[1], {k: float(m[1].replace(',', '')) for k, m in found.items()}


def euro_rates():
    """The European Central Bank's rates of the day, as the guide stores them."""
    x = get_utf8(ECB_RATES)
    rate = {c: float(v) for c, v in re.findall(r"currency='([A-Z]{3})' rate='([\d.]+)'", x)}
    y, m, d = map(int, re.search(r"time='(\d+)-(\d+)-(\d+)'", x).groups())
    return {'date': f'{d} {AYLAR[m - 1].capitalize()} {y}', 'usdcad': round(rate['CAD'] / rate['USD'], 3), 'eurusd': round(rate['USD'], 4), 'usdtry': round(rate['TRY'] / rate['USD'], 2)}


def refresh_costs(page, guide_path, delay=0.7):
    """The living costs of every city in the guide, when livingcost.org has published new ones (it updates all of its pages on the
    same day, a few times a year). Its prices are in US dollars; those that the guide shows in euros use that day's rate."""
    text, guide = read_guide(guide_path)
    eras = guide['eras']
    costs = [(s['cost'], prog) for prog, schools in (('ex', guide['rows'] + guide['old']), ('er', eras['inst'] + eras['old'])) for s in schools if s.get('cost')]
    urls = sorted({c['url'] for c, _ in costs if c['url'].startswith(COST_SITE)})
    day, _ = parse_cost(get_utf8(urls[0]))
    if day == eras['lcUpdated']:
        print(f'  yaşam maliyetleri: {day} gününden beri yeni veri yok', file=sys.stderr)
        return page
    rates, got = euro_rates(), {}
    for u in urls:
        try:
            got[u] = parse_cost(get_utf8(u))[1]
        except Exception as e:
            if blocked(e):
                raise
        time.sleep(delay)
    for c, prog in costs:
        new = got.get(c['url'])
        old = c['usd'] if prog == 'er' else c['total'] * (eras['eurusd'] if c['cur'] == 'EUR' else 1)
        if not new or not 0.5 < new['total'] / old < 2:   # a jump like that is a mistake on the page
            got.pop(c['url'], None)
            continue
        euro = rates['eurusd'] if prog == 'er' or c['cur'] == 'EUR' else 1
        c.update({k: round(v / euro) for k, v in new.items()})
        if prog == 'er':
            c['usd'] = round(new['total'])
        else:
            other = (c.get('nb') or {}).get('total')
            c['avg'] = round((c['total'] + other) / 2) if other is not None else c['total']
            c['usd'] = round(c['avg'] * euro)
    if len(got) < (1 - COST_LOST) * len(urls):
        raise ValueError(f'{len(urls)} şehirden {len(got)} tanesi okunabildi')
    guide['rates'], eras['eurusd'], eras['lcUpdated'] = rates, rates['eurusd'], day
    print(f'  yaşam maliyetleri: {len(got)} şehir yenilendi ({day})', file=sys.stderr)
    return write_guide(page, text, guide, guide_path)


def watch_refresh(data, today=None):
    """Fetches the schedules of the watched semesters again; if something changed, data['terms'], data['tchg'] and data['lost'] are
    updated."""
    today = today or dt.date.today()
    lost, before = data.setdefault('lost', {}), json.dumps(data.get('lost'))
    changed = False
    for t in watched_terms(data, current_terms(data), today):
        cur = data.get('terms', {}).get(t)
        try:
            if not (cur or {}).get('m') and not term_has_hours(t):
                print(f'  takip: {t} ders saatleri henüz yok', file=sys.stderr)
                continue
            new = term_data(t)
        except Exception as e:
            print(f'  takip: {t} okunamadı ({e}); eski veri korunuyor', file=sys.stderr)
            continue
        if not new['m'] and (cur or {}).get('m'):
            continue
        new = keep_lost_depts(t, new, cur or {}, lost, today)
        new['syl'] = {c: u for c, u in (cur or {}).get('syl', {}).items() if c in new['courses']}
        if term_signature(new) != term_signature(cur):
            data['terms'] = dict(sorted({**data.get('terms', {}), t: new}.items()))
            data.setdefault('tchg', {})[t] = today.isoformat()
            changed = True
            print(f'  takip: {t} güncellendi ({len(new["courses"])} şube, {len(new["m"])} ders saati)', file=sys.stderr)
        else:
            print(f'  takip: {t} değişmemiş', file=sys.stderr)
    return changed or json.dumps(lost) != before


# ---------------------------------------------------------------- what changed in the sections
# veri/degisim/<semester>.json, shown on the course page: {'since': first day, 'c': {section: [[day, what, old, new], ...]}},
# oldest first. what: s = the section itself (1 = offered), h = class hours, r = rooms, i = instructor, f = final exam,
# x = hours of the LAB / P.S. options.
CHANGES_KEPT = 12   # newest changes kept per section
PUBLISHED = 0.1     # share of the sections that must have a value before one more counts as a change


def section_facts(data):
    """section -> {what: value}, the values that are compared from run to run"""
    hours, rooms = defaultdict(set), defaultdict(set)
    for c, kind, _, day, slot, room in data.get('m', []):
        if not kind:
            hours[c].add(f'{day}{slot}')
            rooms[c].update(filter(None, room.split(', ')))
    options = lambda c: sorted(f'{kind} ' + ' '.join(sorted(f'{r[0]}{r[1]}' for r in rows)) for kind, _, rows in data.get('ex', {}).get(c, []) if rows)
    return {c: {'h': ' '.join(sorted(hours[c])), 'r': ', '.join(sorted(rooms[c])), 'i': data['people'][v[3]] if v[3] >= 0 else '',
                'f': v[2], 'x': ' | '.join(options(c))} for c, v in data.get('courses', {}).items()}


def section_changes(old, new):
    """[(section, what, old value, new value), ...] between two versions of a semester. Registration publishes the instructors, the hours
    and the exams of a whole semester at once: as long as nearly no section has them, getting them is not a change."""
    a, b = section_facts(old), section_facts(new)
    unpublished = {what for what in 'hrif' if sum(bool(v[what]) for v in a.values()) < PUBLISHED * len(a)}
    if 'h' in unpublished:   # LAB / P.S. hours come with the class hours; few sections have any
        unpublished.add('x')
    out = [(c, 's', int(c in a), int(c in b)) for c in sorted(a.keys() ^ b.keys())]
    for c in sorted(a.keys() & b.keys()):
        out += [(c, what, a[c][what], b[c][what]) for what in 'hrifx' if a[c][what] != b[c][what] and (a[c][what] or what not in unpublished)]
    return out


def add_changes(log, changes, day):
    """Adds the changes seen on this day to log ('c' of the file). What changes twice in a day is one change, and none if it is back
    to what it was."""
    for c, what, old, new in changes:
        rows = log.setdefault(c, [])
        same = next((r for r in rows if r[:2] == [day, what]), None)
        if same:
            same[3] = new
        else:
            rows.append([day, what, old, new])
        log[c] = [r for r in rows if r[2] != r[3]][-CHANGES_KEPT:]
        if not log[c]:
            del log[c]


def note_changes(vdir, old, new, today=None):
    """Writes what changed between two versions of the semesters ({semester: data}). A semester's file starts with its first data."""
    day = (today or dt.datetime.now(ISTANBUL).date()).isoformat()
    for term, data in new.items():
        file = vdir / 'degisim' / (term.replace('/', '-') + '.json')
        saved = json.loads(file.read_text(encoding='utf-8')) if file.exists() else {'since': day, 'c': {}}
        changes = section_changes(old[term], data) if old.get(term, {}).get('courses') else []
        add_changes(saved['c'], changes, day)
        if changes or not file.exists():
            file.parent.mkdir(parents=True, exist_ok=True)
            file.write_text(json.dumps(saved, ensure_ascii=False, separators=(',', ':'), sort_keys=True), encoding='utf-8')
            print(f'  {term}: {len(changes)} değişiklik geçmişe yazıldı', file=sys.stderr)


# ---------------------------------------------------------------- scheduled runs
# GitHub starts scheduled runs late when it is busy and drops some of them, so the daily run is not tied to its own cron: the
# first scheduled run after DAILY_AT does it, whichever cron started that run.
ISTANBUL = dt.timezone(dt.timedelta(hours=3))
DAILY_AT = dt.time(7, 10)   # the time of the daily cron in refresh.yml; the weekly and monthly scans belong to Monday's daily run


def stamp(now=None):
    return (now or dt.datetime.now(ISTANBUL)).isoformat(timespec='minutes')


def last_due(now, on=lambda day: True):
    """The latest DAILY_AT that has passed, on a day that fits"""
    times = (dt.datetime.combine(now.date() - dt.timedelta(days=n), DAILY_AT, ISTANBUL) for n in range(40))
    return next(t for t in times if t <= now and on(t))


def done_since(data, key, time):
    return bool(data.get(key)) and dt.datetime.fromisoformat(data[key]) >= time


def daily_due(data, now=None):
    """Has there been no daily run since the last DAILY_AT? One that broke off ('tried') counts too, it is not repeated all day."""
    due = last_due(now or dt.datetime.now(ISTANBUL))
    return not any(done_since(data, key, due) for key in ('built', 'tried'))


def weekly_scans(data, now=None):
    """The long scans that the daily run has to do as well: the weekly ones if there were none since Monday, and the staff profiles
    if they were not read since the first Monday of the month."""
    now = now or dt.datetime.now(ISTANBUL)
    if done_since(data, 'weekly', last_due(now, lambda day: day.weekday() == 0)):
        return []
    staff = done_since(data, 'staff', last_due(now, lambda day: day.weekday() == 0 and day.day <= 7))
    return ['--syllabus', '--notes-all'] + ([] if staff else ['--offices'])


def checked_site(site, old):
    """Raises RuntimeError if the refreshed site has a page that does not work and did work in the old copy. A page that is broken in
    both is not the new data's fault: the data is published and the problem returned as a text, like one of the check itself."""
    try:
        import site_check
        bad, both = site_check.compare(site, old)
    except Exception as e:
        return f'site yayından önce denenemedi ({type(e).__name__}: {e})'
    if bad:
        raise RuntimeError(f'yenilenen sitede bozuk sayfa var, yayınlanmadı: {site_check.listed(bad)}')
    return f'sitede bozuk sayfa var: {site_check.listed(both)}' if both else ''


def scheduled_run(path, run, now=None, check=checked_site, daily=False):
    """The daily run if it is due (or asked for with daily), otherwise the two-hourly one; run is main(). The first daily run of the week
    does the weekly scans too. After every run the refreshed site is opened and looked at (check). If a run breaks off or breaks a
    page, the files go back to what they were and the next smaller one follows: weekly, daily, two-hourly. The next day tries the
    long scans again. The alarm is raised every time a long scan fails, for the rest once a day."""
    site, page = path.parent, path.read_text(encoding='utf-8')
    data, _, _ = read_data(page)
    now = now or dt.datetime.now(ISTANBUL)
    runs, alarm, warned = [], [], done_since(data, 'warned', now - dt.timedelta(hours=20))
    if daily or daily_due(data, now):
        extra = [] if daily else weekly_scans(data, now)
        runs = [('haftalık', extra)] * bool(extra) + [('günlük', [])]
        print(f'günlük tarama zamanı (önceki günlük: {data.get("built", "yok")}, haftalık: {data.get("weekly", "yok")})', file=sys.stderr)
    with TemporaryDirectory() as tmp:
        old = shutil.copytree(site, Path(tmp) / 'site', ignore=shutil.ignore_patterns('.git', '__pycache__', '*.bak'))
        for name, args in runs + [('iki saatlik', ['--only-news', '--watch'])]:
            try:
                run([str(path), *args])
                trouble = check(site, old)
                if trouble:
                    print(f'  {trouble}', file=sys.stderr)
                    if not warned:
                        alarm.append(trouble)
                        fresh = path.read_text(encoding='utf-8')
                        path.write_text(write_data(fresh, {**read_data(fresh)[0], 'warned': stamp(now)}), encoding='utf-8')
                break
            except Exception as e:
                traceback.print_exc()
                shutil.rmtree(site / 'veri')
                shutil.copytree(old / 'veri', site / 'veri')
                if name != 'iki saatlik' or not warned:
                    alarm.append(re.sub(r'\s+', ' ', f'{name} tarama yarıda kaldı ({type(e).__name__}: {e})')[:300])
                if name == 'günlük':
                    data['tried'] = stamp(now)
                elif name == 'iki saatlik' and not warned:
                    data['warned'] = stamp(now)
                path.write_text(write_data(page, data), encoding='utf-8')
    raise_alarm(alarm)


def main(argv=None):
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('html', nargs='?', help='güncellenecek index.html')
    ap.add_argument('--term', action='append', help='ör. 2027/2028-1 (birden çok kez verilebilir)')
    ap.add_argument('--keep', action='store_true', help='dosyadaki diğer dönemleri koru')
    ap.add_argument('--offices', action='store_true', help='personel profillerini yeniden tara: ofisler, CV ve AVESIS linkleri (~1 saat)')
    ap.add_argument('--profiles-raw', type=Path, help='daha önce taranmış profil listesi (JSON: [{name, office, cv, avesis}]); taramadan ofis ve linkleri günceller')
    ap.add_argument('--burehber', type=Path, help='{"AD SOYAD": "oda"} JSON; profillere göre önceliklidir')
    ap.add_argument('--profiles', type=Path, help='{"AD SOYAD": "oda"} JSON; profil eşleşmelerinin yerine geçer')
    ap.add_argument('--syllabus', action='store_true', help='şubelerin syllabus linklerini ve kontenjanlarını tara (yavaş, ~1 saat)')
    ap.add_argument('--notes-all', action='store_true', help="Bounot notlarının hepsini baştan oku (~7 dk)")
    ap.add_argument('--no-notes', action='store_true', help="Bounot'a bakma, eldeki not listesini koru")
    ap.add_argument('--only-news', action='store_true', help='sadece resmi duyuruları ve yeni açıklanan Exchange/Erasmus yerleştirmelerini yenile (ders verisine dokunmaz)')
    ap.add_argument('--watch', action='store_true', help='--only-news ile: takipteki (yeni açılan) dönemlerin ders programını ve sınav döneminde final programını da yenile')
    ap.add_argument('--due', action='store_true', help='zamanı geldiyse günlük taramayı (haftada bir uzun taramalarla), gelmediyse iki saatlik taramayı yap (zamanlanmış çalışmalar bunu kullanır)')
    ap.add_argument('--daily', action='store_true', help='--due ile: zamanı gelmese de günlük taramayı yap')
    ap.add_argument('--exchange', type=Path, help='yeni Exchange rehberi HTML dosyasını göm (veri çekmeden)')
    ap.add_argument('--test', action='store_true', help='ağsız testleri çalıştır')
    args = ap.parse_args(argv)
    if args.test:
        return selftest()
    if not args.html:
        ap.error('index.html yolunu verin')

    path = Path(args.html)
    if args.due:
        return scheduled_run(path, main, daily=args.daily)
    page = path.read_text(encoding='utf-8')
    if args.exchange:
        shutil.copyfile(path, path.with_suffix(path.suffix + '.bak'))
        path.write_text(embed_exchange(page, args.exchange, path.parent / 'veri' / 'exchange.html'), encoding='utf-8')
        print(f'{args.exchange.name} veri/exchange.html olarak yazıldı. Yedek: {path.name}.bak', file=sys.stderr)
        return
    data, _, _ = read_data(page)
    if args.only_news:
        # every two hours: general announcements, new Exchange/Erasmus placement results, ÇAP/minor/transfer announcements; a new
        # quota PDF is turned into text and then into a table. With --watch also the schedules of the watched semesters and, around the exams, the exam schedule.
        news = fetch_news(data.get('news', {}))
        guide = path.parent / 'veri' / 'exchange.html'
        new_page = refresh_placements(refresh_partners(page, guide, news['items'].get('intl', [])), guide, news['items'].get('intl', []))
        apply_ = dict(data.get('apply', {}))
        try:
            an = fetch_apply_news(apply_.get('news', [])) or apply_.get('news', [])
            apply_.update(news=an, quota=fetch_quotas(an, apply_.get('quota')))
        except Exception as e:
            print(f'  ÇAP/yan dal/yatay okunamadı ({e}); eski veri korunuyor', file=sys.stderr)
        terms_changed, finals, old = False, data.get('finals', {}), data.get('terms', {})
        if args.watch:
            terms_changed = watch_refresh(data)
            if exams_near(finals):
                finals = refresh_finals(path.parent / 'veri', data.get('terms', {}), finals)
        if new_page != page or terms_changed or news != data.get('news') or apply_ != data.get('apply') or finals != data.get('finals', {}):
            data['news'], data['apply'], data['finals'] = news, apply_, finals
            note_changes(path.parent / 'veri', old, data.get('terms', {}))
            if terms_changed:
                data['names'] = course_names(path.parent / 'veri', data['terms'])
            path.write_text(write_data(new_page, data), encoding='utf-8')
        print(f'duyurular: {sum(map(len, news["items"].values()))} kayıt; kontenjan tabloları: '
              + ', '.join(f'{k} {len(v["rows"])}' for k, v in apply_.get('quota', {}).items()), file=sys.stderr)
        return
    HEALTH.clear()
    src = data.get('offices_src', {'profiles': {}, 'burehber': {}})

    terms = args.term
    if not terms:
        terms = current_terms(data)
        print('dönemler:', ', '.join(terms), file=sys.stderr)
    watch = set(watched_terms(data, terms))
    if watch:
        print('takipteki dönemler (syllabus ve hoca geçmişi her gün):', ', '.join(sorted(watch)), file=sys.stderr)
    fresh = {}
    old = data.get('terms', {})
    for t in terms:
        print(f'{t} çekiliyor...', file=sys.stderr)
        try:
            fresh[t] = term_data(t)
        except Exception as e:
            # If registration does not answer at that moment (timeout etc.), the whole run should not stop:
            # this semester keeps its old data, and announcements, meals, shuttles etc. are still refreshed.
            warn(f'{t} okunamadı ({e}); eski veri korunuyor')
            unread('ders programı', f'{t}: {e}')
            if t in old:
                fresh[t] = old[t]
            continue
        HEALTH.setdefault('ders programı', '')
        v = fresh[t]
        print(f'  {len(v["rooms"])} derslik, {len(v["people"])} hoca, {len(v["courses"])} şube, {len(v["m"])} ders saati',
              file=sys.stderr)
    if args.keep:
        fresh = {**{k: v for k, v in old.items() if k not in fresh}, **fresh}
    # Do not overwrite old, filled data with an empty semester (not published yet) or an empty department.
    lost = {k: v for k, v in data.get('lost', {}).items() if k in fresh}
    for k, v in fresh.items():
        if not v['m'] and old.get(k, {}).get('m'):
            print(f'  {k}: sitede veri yok, eski veri korunuyor', file=sys.stderr)
            unread('ders programı', f'{k} boş geldi')
            fresh[k] = old[k]
        elif v is not old.get(k):
            fresh[k] = keep_lost_depts(k, v, old.get(k, {}), lost)

    # Syllabus links: scanned with --syllabus and for watched semesters; otherwise the old links in the file are kept (for sections that still exist).
    for k, v in fresh.items():
        if v is old.get(k):
            continue
        if (args.syllabus or k in watch) and v['courses']:
            print(f'  {k}: syllabus linkleri taranıyor ({len(v["courses"])} şube)...', file=sys.stderr)
            found, failed, later = fetch_syllabi(k, list(v['courses']))
            syl = {**old.get(k, {}).get('syl', {}), **found}   # sections that failed or are left for later keep their old link
            v['syl'] = {c: syl[c] for c in v['courses'] if syl.get(c)}
            print(f'  {len(v["syl"])} şubede syllabus var' + (f', {failed} sayfa okunamadı' if failed else '')
                  + (f', {later} şube sonraya kaldı' if later else ''), file=sys.stderr)
        else:
            v['syl'] = {c: u for c, u in old.get(k, {}).get('syl', {}).items() if c in v['courses']}

    # Department quotas (the planner's "my department can take it" filter): all on Mondays, missing ones on other days; 20 min
    # at most.
    # Every Monday, and every day around registration: departments enter their quotas until the last day.
    update_dept_quotas(path.parent / 'veri', fresh, full=args.syllabus or registration_soon(data.get('cal', {})))

    # Which semesters' data changed today: watch mode looks at this date.
    tchg = dict(data.get('tchg', {}))
    for k, v in fresh.items():
        if term_signature(v) != term_signature(old.get(k)):
            tchg[k] = dt.date.today().isoformat()

    everyone = set().union(*(v['people'] for v in fresh.values())) if fresh else set()
    if args.profiles:
        src['profiles'] = json.loads(args.profiles.read_text(encoding='utf-8'))
    staff, emails = data.get('staff', ''), data.get('emails', {})
    if args.offices or args.profiles_raw:
        vd = path.parent / 'veri'
        load = lambda name: json.loads((vd / name).read_text(encoding='utf-8')) if (vd / name).exists() else {}
        with reading('hoca profilleri', 'eski ofisler ve linkler korunuyor'):
            past, old_links = set(load('hocalar.json').get('p', ())), load('hocalink.json')
            profs, failed = (json.loads(args.profiles_raw.read_text(encoding='utf-8')), 0) if args.profiles_raw else fetch_profiles()
            if not profs:
                raise ValueError('hiç profil bulunamadı')
            offices = {**match_offices(profs, past), **match_offices(profs, everyone)}
            # AVESIS and CV links on the instructor pages: every instructor of this semester and the past (veri/hocalink.json, downloaded when a page opens)
            links = match_links(profs, everyone | past)
            print(f'  profillerden {len(offices)} ofis, {len(links["a"])} AVESIS ve {len(links["c"])} CV linki çıktı'
                  + (f', {failed} sayfa okunamadı' if failed else ''), file=sys.stderr)
            offices = keep_unread(src.get('profiles', {}), offices, failed)
            links = {k: keep_unread(old_links.get(k, {}), new, failed) for k, new in links.items()}
            (vd / 'hocalink.json').write_text(json.dumps(links, ensure_ascii=False, separators=(',', ':'), sort_keys=True), encoding='utf-8')
            src['profiles'] = offices
            mails = {n: m for n, m in match_mails(profs, everyone).items() if n not in emails}   # the ones checked by hand stay
            emails = dict(sorted({**emails, **mails}.items()))
            print(f'  profillerden {len(mails)} yeni e-posta', file=sys.stderr)
            staff = stamp()
    if args.burehber:
        src['burehber'] = json.loads(args.burehber.read_text(encoding='utf-8'))
    # "Office:" lines in the syllabi: they fill in the office of instructors who have no profile and no entry in the hand-made
    # list.
    if args.syllabus or watch:
        with reading('syllabus ofisleri'):
            found, read, left = offices_from_syllabi(fresh, syllabus_cache(src))
            src['syllabus'] = {**src.get('syllabus', {}), **found}   # an office read in an earlier semester stays until a newer one is found
            print(f'  syllabus ofisleri: {len(src["syllabus"])} hoca ({read} dosya okundu' + (f', {left} sonraki çalışmaya' if left else '') + ')',
                  file=sys.stderr)
    merged = {**src.get('syllabus', {}), **src.get('profiles', {}), **src.get('burehber', {})}

    cal, news = data.get('cal', {}), data.get('news', {})
    with reading('akademik takvim', say=warn):
        cal = filled(fetch_calendar(cal))
        print(f'  akademik takvim: {len(cal)} etkinlik', file=sys.stderr)
    news = fetch_news(news)
    guide = path.parent / 'veri' / 'exchange.html'
    page = refresh_placements(refresh_partners(page, guide, news['items'].get('intl', []), recheck=True), guide, news['items'].get('intl', []), recheck=True)
    if args.syllabus and not args.offices:   # once a week, but not on top of the longest run of the month
        with reading('yaşam maliyetleri', 'eskileri korunuyor'):
            page = refresh_costs(page, guide)
    finals = refresh_finals(path.parent / 'veri', fresh, data.get('finals', {}))

    reqs = data.get('req', {})
    with reading('ön koşullar'):
        reqs = filled(fetch_requisites())
        print(f'  ön koşul: {len(reqs)} ders', file=sys.stderr)

    apply_ = data.get('apply', {})
    with reading('kontenjan tabloları', 'eski veri korunuyor'):
        news_ = fetch_apply_news(apply_.get('news', [])) or apply_.get('news', [])
        tr_ = apply_.get('transfer', {})
        with reading('yatay geçiş arşivi'):
            tr_ = filled(fetch_transfer())
        quota = fetch_quotas(news_, apply_.get('quota'))
        apply_ = {'news': news_, 'transfer': tr_, 'quota': quota}
        print(f'  ÇAP/yan dal/yatay: {len(news_)} duyuru, {len(tr_.get("rows", []))} program; PDF tabloları: '
              + ', '.join(f'{k} {len(v["rows"])}' for k, v in quota.items()), file=sys.stderr)

    hss = data.get('hss', {})
    with reading('HSS listesi'):
        hss = fetch_hss(hss)
        print(f'  HSS: {len(hss.get("codes", []))} ders ({len(hss.get("files", {}))} PDF)', file=sys.stderr)

    curr = data.get('curr', {})
    if args.syllabus or not curr:  # curricula rarely change: refreshed once a week (Monday)
        with reading('müfredat'):
            curr = filled(fetch_curricula(curr))
            print(f'  müfredat: {len(curr)} program', file=sys.stderr)

    ring = data.get('ring', [])
    with reading('ring saatleri'):
        ring = filled(fetch_shuttles())
        print(f'  ring: {len(ring)} güzergâh', file=sys.stderr)

    yv = data.get('yv', '')
    with reading('yemekhane', 'eski menü korunuyor'):
        yv, nd, nn = fetch_yemek(path.parent / 'veri')
        print(f'  yemekhane: {nd} günlük menü, {nn} yeni yemek, sürüm {yv}', file=sys.stderr)

    past = data.get('past', [])
    with reading('geçmiş dönemler'):
        past = archive_terms(path.parent / 'veri', old, fresh)

    # Course history and descriptions are in the veri/ folder (not embedded in index.html). Monday: the current semesters are
    # rescanned and the descriptions refreshed; other days: only watched and missing semesters are scanned.
    hv = data.get('hv', '')
    with reading('ders geçmişi dosyaları', 'eskileri korunuyor'):
        hv = update_history(path.parent / 'veri', {'terms': fresh}, rescan=set(fresh) if args.syllabus else watch & set(fresh), descs=args.syllabus)
        hv = hv[0]
        print(f'  ders geçmişi: sürüm {hv}', file=sys.stderr)

    notes = data.get('notes', {})
    if not args.no_notes:
        with reading('Bounot'):
            notes, new = fetch_notes(notes, full=args.notes_all)
            print(f'  Bounot: {len(notes)} not ({new} yeni/güncel okundu)', file=sys.stderr)

    broken, alarm = broken_sources(data.get('broken', {}))
    if broken:
        print('okunamayan kaynaklar: ' + ', '.join(f'{k} ({v[0]} gününden beri)' for k, v in broken.items()), file=sys.stderr)
    data = {
        'v': 2,
        'built': stamp(),
        'weekly': stamp() if args.syllabus else data.get('weekly', ''),  # last weekly scans, see weekly_scans()
        'staff': staff,  # last scan of the staff profiles (monthly)
        'terms': dict(sorted(fresh.items(), key=lambda kv: kv[0])),
        'names': course_names(path.parent / 'veri', fresh),  # full names of the courses registration shortens
        'past': past,  # past semesters in veri/donemler (planner), newest to oldest
        'pastn': past_counts(path.parent / 'veri', past),  # section counts of the past semesters (shown in the planner's semester list)
        'offices': {n: office_label(merged[n]) for n in sorted(everyone) if n in merged},
        'offices_src': src,
        'notes': notes,
        # The NoteKnock list is not fetched automatically (the site is closed to bots); the hand-made list is kept as it is.
        'noteknock': data.get('noteknock', []),
        'emails': emails,  # collected by hand in December 2026 (department pages + AVESİS); new instructors get theirs from the staff profiles
        'cal': cal,
        'news': news,
        'finals': finals,
        'ring': ring,
        'req': reqs,
        'apply': apply_,
        'curr': clean_curricula(curr, fresh),
        'hss': hss,  # HSS course lists from the registration announcements (codes per PDF + their union)
        'yv': yv,  # version of veri/yemek.json (cafeteria hours and menu)
        'hv': hv,  # version of the veri/ files: the browser requests them with ?v=hv, so an old cache does not get mixed in
        'tchg': tchg,  # semester -> the day its data last changed (for watch mode)
        'lost': lost,  # semester -> departments that vanished from registration and keep their old courses for now, see keep_lost_depts()
        'broken': broken,  # sources that could not be read lately, see broken_sources()
    }
    note_changes(path.parent / 'veri', old, data['terms'])
    shutil.copyfile(path, path.with_suffix(path.suffix + '.bak'))
    path.write_text(write_data(page, data), encoding='utf-8')
    print(f'{path} güncellendi ({len(data["offices"])} ofis). Yedek: {path.name}.bak', file=sys.stderr)
    raise_alarm(alarm)


def selftest():
    assert office_from_text('Instructor: X\nOffice: KB 331-L\nOffice Hours: Mon') == 'KB 331-L', office_from_text('Office: KB 331-L')
    assert office_from_text('Office hours: Monday 10:00') == ''
    assert office_from_text('Office: Chemistry Department') == ''
    assert office_from_text('Instructor: X\nOffice: No office\nResearch Assistant: Y\nOffice: EF 208') == ''
    assert office_from_text('Office: TBA\nInstructor: X\nOffice: IB 305') == 'İB 305'
    assert mentions('Gizem S\u0327eng\u0308or', 'GİZEM ŞENGÖR ERÖNCEL') and mentions('Office: KB 331', 'A') and not mentions('Reydan Yaşar', 'ASLIHAN NASIR')
    assert is_syllabus_file('https://registration.boun.edu.tr/scripts/instructor/coursedescriptions/2026-2027-1/EC__10101.PDF')
    assert not is_syllabus_file('https://registration.boun.edu.tr/scripts/schedule/coursedescription.asp?course=SOC%20101&section=01')
    assert not is_syllabus_file('http://www.bogazici.edu.tr/tr-TR/Content/Akademik/Lisans_Katalogu')
    assert hss_code('FILM AND MEDIA FILM302 FILM HISTORY I 3 6 The history') == 'FILM 302'
    assert hss_code('MANAGEMENT AD 409 BUSINESS ETHICS 3 6 Senior standing') == 'AD 409'
    assert hss_code('WESTERN CL 48G 3 6') == 'CL 48G' and hss_code('ENVIRONMENTAL\nSCIENCES') is None
    assert syllabus_archive_url('24/25-1', 'EC 203', '01', 'PDF') == BASE + 'instructor/coursedescriptions/2024-2025-1/EC__20301.PDF'
    assert syllabus_archive_url('25/26-2', 'CMPE 150', '01', 'PDF').endswith('/2025-2026-2/CMPE15001.PDF')
    assert syllabus_url('2026/2027-1', 'EC 101.01').endswith('?course=EC%20%20101&section=01&term=2026/2027-1')
    assert 'course=ATA%20510&' in syllabus_url('2026/2027-1', 'ATA 510.01') and 'course=CMPE150&' in syllabus_url('2026/2027-1', 'CMPE 150.02')
    for raw, want in [('Washburn Hall, 501', 'İB 501'), ('ETAB-608', 'ET B608'), ('Room TB #140 B', 'TB 140B'), ('North Campus BM16C', 'BM 16C'),
                      ('TB 140B Class Room: TB 130', 'TB 140B'), ('KB 331-L', 'KB 331-L'), ('CMPE Building, 2nd Floor', ''), ('KB 3, Chemistry', '')]:
        assert office_code(raw) == want, (raw, office_code(raw), want)
    # Every building code of the site (app.js) is recognised in syllabi too. Short codes do not clash with hours and day names.
    app = (Path(__file__).parent / 'app.js').read_text(encoding='utf-8')
    site_codes = re.findall(r"(\w+)'?: \[", re.search(r'const BUILDINGS = \{(.*?)\n\};', app, re.S)[1])
    for code in site_codes:
        room = 'ET B203' if code == 'ET' else f'{code} 203'
        assert office_code(room) == room, f'{code} app.js BUILDINGS listesinde var, SYL_OFFICE_CODES listesinde yok'
    assert {'BM', 'BME', 'BİM', 'KYD'} <= set(site_codes), site_codes
    assert office_code('BM 38 - 2nd floor') == office_code('BM 38 - 7084') == 'BM 38'
    for raw in ('Salı 10:00', 'Sa 10:00-12:00', 'Sa 14–16', 'Sa 10 - 12', 'M 14-16', 'MUSA 104', 'randevu ile, vb.'):
        assert office_code(raw) == '', (raw, office_code(raw))
    # Word file: read even if a line is split into pieces, and "Office Hours" is not an office.
    import zipfile
    def word(*paragraphs):
        out = io.BytesIO()
        with zipfile.ZipFile(out, 'w') as z:
            z.writestr('word/document.xml', '<w:document xmlns:w="w">' + ''.join(
                '<w:p>' + ''.join('<w:r><w:tab/></w:r>' if run == '\t' else f'<w:r><w:t>{run}</w:t></w:r>' for run in runs) + '</w:p>' for runs in paragraphs) + '</w:document>')
        return out.getvalue()
    for doc, want in [(word(['Of', 'fice: ', 'KB ', '331', '-L'], ['Office Hours: Mon']), 'KB 331-L'), (word(['Office:', '\t', 'TB 140', '\t', 'TB 130 WWW']), 'TB 140'),
                      (word(['Office:'], ['Wash', 'burn Hall, 501']), 'İB 501'), (word(['Office', ' Hours: ', 'TB 130 10:00']), ''),
                      (word(['Office:'], ['Location: ', 'NH ', '101']), ''), (b'bozuk', '')]:
        assert office_from_text(syllabus_text(doc, 'EC__10101.DOCX')) == want, (syllabus_text(doc, 'EC__10101.DOCX'), want)
    # Syllabus files are read once: one that fails waits for the next run, a block (403) stops the scan, and a file that an older
    # reader found no office in is read again.
    st = {'x': {'people': ['A', 'B', 'C'], 'courses': {f'X {i}.01': ['', '', '', i] for i in range(3)}, 'syl': {f'X {i}.01': f'{i}.docx' for i in range(3)}}}
    files = {'0.docx': word(['Office: KB 331']), '1.docx': OSError('kopuk'), '2.docx': word(['Syllabus'])}
    def fake_bytes(url, tries=3):
        if isinstance(files[url], Exception):
            raise files[url]
        return files[url]
    real_bytes, real_sleep = globals()['get_bytes'], time.sleep
    globals()['get_bytes'], time.sleep = fake_bytes, (lambda s: None)
    try:
        src = {'sylo': {'2.docx': '', '3.docx': 'TB 1'}}
        assert offices_from_syllabi(st, syllabus_cache(src)) == ({'A': 'KB 331'}, 2, 1)
        assert src == {'sylo': {'0.docx': 'KB 331', '2.docx': '', '3.docx': 'TB 1'}, 'sylv': SYL_READER}, src
        files['1.docx'] = files['0.docx']
        assert offices_from_syllabi(st, syllabus_cache(src)) == ({'A': 'KB 331', 'B': 'KB 331'}, 1, 0)
        for bad in (b'<html>Alert ! Close</html>', urllib.error.HTTPError('', 403, 'engel', {}, None)):   # a warning page or a block is not a file without an office
            files, cache = dict.fromkeys(files, bad), {}
            assert offices_from_syllabi(st, cache) == ({}, 0, 3) and not cache, cache
        assert offices_from_syllabi(st, {}, budget=-1) == ({}, 0, 3)
    finally:
        globals()['get_bytes'], time.sleep = real_bytes, real_sleep
    # Calendar: an event that ended stays after the site removes it, a cancelled one does not. Without an answer the caller keeps the old list.
    day = lambda n: (dt.date.today() + dt.timedelta(days=n)).isoformat()
    old_cal = {'1': ['Finaller', day(-9), day(-1), '', 'x'], '2': ['İptal', day(5), '', '', 'x']}
    real = {name: globals()[name] for name in ('get_utf8', 'parse_event')}
    real_sleep, time.sleep = time.sleep, lambda s: None
    try:
        globals().update(get_utf8=lambda url: '<loc>https://akademiktakvim.bogazici.edu.tr/tr/x/4</loc></urlset>', parse_event=lambda page: ['Yeni', day(1), '', ''])
        assert sorted(fetch_calendar(old_cal)) == ['1', '4']
        globals()['get_utf8'] = lambda url: '</urlset>'
        assert fetch_calendar(old_cal) == {}
    finally:
        globals().update(real)
        time.sleep = real_sleep
    with redirect_stderr(io.StringIO()):   # its made-up lost departments would show as warnings on GitHub
        selftest_changes()
    cal = {'1': ['Akademik kayıt sisteminin açılışı (10:00)', '2027-01-13', '', 'Kayıt', 'x']}
    assert registration_soon(cal, dt.date(2027, 1, 8)) and not registration_soon(cal, dt.date(2026, 12, 13))
    d = {'terms': {'2026/2027-1': {'m': [1]}, '2026/2027-2': {'m': []}}, 'tchg': {'2026/2027-1': '2026-12-01'}, 'cal': cal}
    assert watched_terms(d, ['2026/2027-1', '2026/2027-2'], dt.date(2026, 12, 20)) == ['2026/2027-2']
    assert watched_terms(d, ['2026/2027-1', '2026/2027-2'], dt.date(2026, 12, 5)) == ['2026/2027-1', '2026/2027-2']
    assert short_term('2019/2020-1') == '19/20-1' and long_term('19/20-1') == '2019/2020-1'
    c = canon_names({'UĞUR AKDOĞAN', 'MUSTAFA UĞUR AKDOĞAN', 'EMİNE AYBİKE YILMAZ', 'EMİNE CEYLAN YILMAZ'}, set())
    assert c['UĞUR AKDOĞAN'] == 'MUSTAFA UĞUR AKDOĞAN' and c['EMİNE AYBİKE YILMAZ'] == 'EMİNE AYBİKE YILMAZ', c
    d = parse_desc('<a class="accordion-title">COURSE DESCRIPTIONS</a><dd><p><strong>AD 101 Introduction to Management (3+0+0) 3 ECTS 5</strong><br />'
                   '<strong>(Yönetime Giriş)</strong><br />An introductory survey.<br /><strong>Prerequisite: AD 100.</strong></p></dd>')
    assert d == {'AD 101': ['Introduction to Management', 'Yönetime Giriş', '3+0+0', '3', '5', 'An introductory survey.', 'AD 100']}, d
    # Sections in the instructor history: their own ones, or the LAB if they only teach that; other spellings of the name count too.
    import tempfile
    with tempfile.TemporaryDirectory() as tmp:
        vd = Path(tmp)
        past_file(vd, '2025/2026-2').parent.mkdir()
        past_file(vd, '2025/2026-2').write_text(json.dumps({'people': ['DR. UĞUR  AKDOĞAN, ALİ X'], 'courses': {'AD 101.02': ['', '', '', 0], 'AD 101.01': ['', '', '', 0]}, 'm': []}), encoding='utf-8')
        now_ = {'people': ['ALİ X', 'EMİNE Y'], 'courses': {'AD 101.01': ['', '', '', 0], 'AD 101.03': ['', '', '', -1]},
                'm': [['AD 101.01', 'LAB', 1, 'M', 1, ''], ['AD 101.03', 'LAB', 0, 'M', 1, ''], ['AD 101.03', 'P.S.', 1, 'M', 2, '']]}
        found = teacher_sections(vd, {'2026/2027-1': now_})
        assert found == {('25/26-2', 'AD 101', 'UĞUR AKDOĞAN'): {'01', '02'}, ('25/26-2', 'AD 101', 'ALİ X'): {'01', '02'},
                         ('26/27-1', 'AD 101', 'ALİ X'): {'01'}, ('26/27-1', 'AD 101', 'EMİNE Y'): {'01', '03'}}, found
        write_history(vd, {'2025/2026-2': {'AD 101': ['MUSTAFA UĞUR AKDOĞAN', 'ALİ X']}, '2026/2027-1': {'AD 101': ['ALİ X', 'VELİ Z']}}, {}, {}, set(), {}, found)
        hoc = json.loads((vd / 'hocalar.json').read_text(encoding='utf-8'))
        assert hoc == {'terms': ['26/27-1', '25/26-2'], 'p': {'ALİ X': [['AD 101', 0, 1]], 'MUSTAFA UĞUR AKDOĞAN': [['AD 101', 1]], 'VELİ Z': [['AD 101', 0]]},
                       's': {'ALİ X': ['01|01,02'], 'MUSTAFA UĞUR AKDOĞAN': ['01,02'], 'VELİ Z': ['']}}, hoc
    # A finished semester is written to the archive; current semesters do not appear in the list.
    with tempfile.TemporaryDirectory() as tmp:
        vd = Path(tmp)
        got = archive_terms(vd, {'2025/2026-2': {'m': [1]}, '2026/2027-1': {'m': [1]}}, {'2026/2027-1': {}, '2026/2027-2': {}})
        assert got == ['2025/2026-2'] and past_file(vd, '2025/2026-2').name == '2025-2026-2.json', got
    # Quota page: department, status and state (the numbers are not taken).
    qp = ("Quota Information, if any, for TRM 223.01 <b>Max. Classroom Capacity:</b> 71<td>Departmental Quotas:</td><tr class='schtd'><td><p>ALL&nbsp;</td><td><p>UNDERGRADUATE&nbsp;</td>"
          "<td><p>Consent Of Instructor&nbsp;</td><td><p>1&nbsp;</td></tr><tr class='schtd'><td><p>TOURISM MANAGEMENT&nbsp;</td>"
          "<td><p>UNDERGRADUATE&nbsp;</td><td><p>Unlimited&nbsp;</td><td><p>60&nbsp;</td></tr><tr class='schtd'><td><p>TOURISM MANAGEMENT&nbsp;</td>"
          "<td><p>OZELLISANS&nbsp;</td><td><p>0&nbsp;</td><td><p>0&nbsp;</td></tr></table></HTML>")
    assert parse_dept_quota(qp) == [['ALL', 'U', 'c'], ['TOURISM MANAGEMENT', 'U', 'u'], ['TOURISM MANAGEMENT', 'O', '0']], parse_dept_quota(qp)
    assert parse_dept_quota('Quota Information ... Restriction(s), if any, for <b>CMPE 150.01</b> <b>Max. Classroom Capacity:</b> 40 </HTML>') == []
    for bad, exc in (('Quota Information No Such Course In This Semester...', NoSuchSection), ('<b>Alert</b>', ValueError), (qp[:-60], ValueError)):   # the last one is cut off
        try:
            parse_dept_quota(bad)
            raise AssertionError(bad)
        except exc:
            pass
    assert quota_page_url('2026/2027-2', 'MIS 233.01').endswith('abbr=MIS&code=233&section=01&donem=2026%2F2027-2')
    # Quota scan from start to end (no network, with the real page formats): undergraduate, graduate, unpublished section,
    # warning page.
    def qpage(code, rows):
        return (f"Quota Information ... Restriction(s), if any, for <strong>{code}</strong> Departmental Quotas:"
                + ''.join(f"<tr class='schtd'><td><p>{a}&nbsp;</td><td><p>{b}&nbsp;</td><td><p>{c}&nbsp;</td><td><p>0&nbsp;</td></tr>" for a, b, c in rows)
                + '</tbody></table></HTML>')
    T = '2026/2027-1'
    pages = {'CMPE 300.01': qpage('CMPE 300.01', [('COMPUTER ENGINEERING', 'UNDERGRADUATE', 'Unlimited')]),
             'AD 501.01': qpage('AD 501.01', [('MANAGEMENT', 'MASTER', 'Consent Of Instructor'), ('MANAGEMENT', 'OZELLISANS', 'Consent Of Instructor')]),
             'TRM 223.01': qpage('TRM 223.01', [('ALL', 'UNDERGRADUATE', 'Consent Of Instructor'), ('TOURISM MANAGEMENT', 'UNDERGRADUATE', 'Unlimited')]),
             'EE 271.02': qpage('EE 271.02', [('ALL', 'ALL', 'Unlimited')]),
             'HIST 105.01': 'Quota Information No Such Course In This Semester...',
             'MIS 233.01': '<html>Alert ! Close</html>'}
    asked = []
    def fake_get(url, *a, **k):
        code = next(c for c in pages if quota_page_url(T, c) == url or quota_page_url('2026/2027-2', c) == url)
        asked.append(code)
        return pages[code]
    real_get, real_sleep = globals()['get'], time.sleep
    globals()['get'], time.sleep = fake_get, (lambda s: None)
    try:
        with tempfile.TemporaryDirectory() as tmp:
            vd = Path(tmp)
            update_dept_quotas(vd, {T: {'courses': dict.fromkeys(pages)}})
            q = json.loads(quota_file(vd, T).read_text(encoding='utf-8'))
            named = {c: [[q['d'][i] if i >= 0 else 'ALL', st, k] for i, st, k in rows] for c, rows in q['s'].items()}
            assert named == {'AD 501.01': [['MANAGEMENT', 'G', 'c'], ['MANAGEMENT', 'O', 'c']],
                             'CMPE 300.01': [['COMPUTER ENGINEERING', 'U', 'u']], 'EE 271.02': [['ALL', 'A', 'u']],
                             'TRM 223.01': [['ALL', 'U', 'c'], ['TOURISM MANAGEMENT', 'U', 'u']]}, named
            # Next day: only those without a record are requested (MIS, which could not be read, and HIST, which did not exist); MIS now
            # opens.
            asked.clear()
            pages['MIS 233.01'] = qpage('MIS 233.01', [('MANAGEMENT INFORMATION SYSTEMS', 'UNDERGRADUATE', 'Unlimited')])
            update_dept_quotas(vd, {T: {'courses': dict.fromkeys(pages)}})
            q = json.loads(quota_file(vd, T).read_text(encoding='utf-8'))
            assert sorted(asked) == ['HIST 105.01', 'MIS 233.01'] and 'MIS 233.01' in q['s'] and len(q['s']) == 5, (asked, q)
            # Monday (full): all are requested again. If the time is already up, no request is sent and the file is not damaged.
            asked.clear()
            update_dept_quotas(vd, {T: {'courses': dict.fromkeys(pages)}}, full=True)
            assert len(asked) == 6, asked
            asked.clear()
            update_dept_quotas(vd, {T: {'courses': dict.fromkeys(pages)}}, full=True, budget=0)
            assert not asked and len(json.loads(quota_file(vd, T).read_text(encoding='utf-8'))['s']) == 5
            # The next semester is open but its quotas are not published: given up after ~60 requests, no file is written. The older semester
            # is not asked any more and keeps its record.
            asked.clear()
            fall, kept = dict.fromkeys(pages), quota_file(vd, T).read_text(encoding='utf-8')
            many = {f'HIST {100 + i}.01': None for i in range(200)}
            for c in many:
                pages[c] = 'Quota Information No Such Course In This Semester...'
            update_dept_quotas(vd, {T: {'courses': fall}, '2026/2027-2': {'courses': many}}, full=True)
            assert 60 <= len(asked) <= 80 and set(asked) <= set(many) and not quota_file(vd, '2026/2027-2').exists(), len(asked)
            assert quota_file(vd, T).read_text(encoding='utf-8') == kept
            # Published, then wiped at the end of the semester: the record stays. A few sections without a quota are normal.
            some = dict(list(many.items())[:40])
            for wiped, stays in (((), False), (list(some)[:3], False), (some, True)):
                was = quota_file(vd, '2026/2027-2').read_text(encoding='utf-8') if stays else ''
                for c in some:
                    pages[c] = qpage(c, [('HISTORY', 'UNDERGRADUATE', 'Unlimited')]) if c not in wiped else 'Quota Information ... if any, for ' + c + '</HTML>'
                update_dept_quotas(vd, {T: {'courses': fall}, '2026/2027-2': {'courses': some}}, full=True)
                now = json.loads(quota_file(vd, '2026/2027-2').read_text(encoding='utf-8'))['s']
                assert (json.dumps(now) == json.dumps(json.loads(was)['s'])) if stays else sum(not r for r in now.values()) == len(wiped), (len(wiped), now)
            # Finished semester: its file is deleted.
            update_dept_quotas(vd, {'2026/2027-2': {'courses': {}}})
            assert not quota_file(vd, T).exists()
        # Syllabus scan: sections without a syllabus (''), not readable and not reached in time are kept apart.
        syl = {'EC 101.01': 'CONTENT <a href="x/EC__10101.PDF">Syllabus</a> CONTENT', 'EC 102.01': 'CONTENT No Syllabus CONTENT', 'EC 203.01': 'Alert !'}
        globals()['get'] = lambda url: next(p for c, p in syl.items() if syllabus_url(T, c) == url)
        assert fetch_syllabi(T, list(syl)) == ({'EC 101.01': BASE + 'schedule/x/EC__10101.PDF', 'EC 102.01': ''}, 1, 0), fetch_syllabi(T, list(syl))
        assert fetch_syllabi(T, list(syl), budget=-1) == ({}, 0, 3)
        syl['EC 102.01'] = 'CONTENT <table><tr><td>Cour'   # half a page is not "no syllabus"
        assert fetch_syllabi(T, list(syl))[1:] == (2, 0)
        def refuse(url):
            raise urllib.error.HTTPError(url, 403, 'engel', {}, None)
        globals()['get'] = refuse   # blocked: the scan stops, the sections it did not reach are left for later
        assert fetch_syllabi(T, [f'X {i}.01' for i in range(100, 400)])[2] > 250
        # Course history: if time runs out, half a semester is not written.
        globals()['get'] = lambda url, data=None: ('Course Schedule<a href="sch.asp?kisaadi=EC">EC</a><tr><td>Code.Sec</td><td>Name</td><td>Instr.</td></tr>'
                                                   '<tr class="schtd"><td>EC101.01</td><td>MICRO</td><td>ADA LOVELACE</td></tr></html>')
        assert scan_history_term(T) == {'EC 101.01': ['MICRO', 'ADA LOVELACE']} and scan_history_term(T, budget=-1) is None
    finally:
        globals()['get'], time.sleep = real_get, real_sleep
    # A partial or wrong answer never replaces stored data (no network). Department page: complete, without courses, cut off, another page.
    full = '<html>Course Schedule<table><tr><td>Code.Sec</td></tr></table></html>'
    empty, cut, other = full[:full.index('<table')], full[:-len('</html>')], '<html>Alert ! Close</html>'
    real = {name: globals()[name] for name in ('get', 'get_utf8', 'warn')}
    warned = []   # not printed: GitHub would show the test's fake failures as warnings of the run
    globals()['warn'] = warned.append
    time.sleep = lambda s: None
    try:
        for answers, want in (([full], full), ([other, cut, full], full), ([empty] * 3, empty), ([cut] * 3, None), ([empty, other, empty], None), ([empty + 'Query timeout expired'] * 3, None)):
            globals()['get'] = lambda url, left=iter(answers): next(left)
            try:
                got = dept_page('sch.asp')
            except ValueError:
                got = None
            assert got == want, (answers, got)
        globals()['get'] = lambda url, data=None: full.replace('Code.Sec', '<a href="sch.asp?kisaadi=EC&bolum=ECONOMICS">EC</a>') if data else empty
        try:
            term_data('2026/2027-2')   # every department page empty: the semester is not wiped
            raise AssertionError('boş dönem kabul edildi')
        except ValueError:
            pass
        # Semester list: BUIS from either address. Without it the semesters we have stay, and a newer one joins once it has courses.
        have = {'terms': {'2026/2027-2': {}, '2026/2027-1': {}}}
        options = ''.join(f'<option{" selected=" + chr(34) + "selected" + chr(34) if t.endswith("-3") else ""} value="{t}">' for t in ('2026/2027-3', '2026/2027-2', '2026/2027-1'))
        globals()['get_utf8'] = lambda url: options if '//registration.boun.' in url else other
        assert current_terms(have) == ['2026/2027-2', '2026/2027-3']
        globals()['get_utf8'] = lambda url: other
        real.update(guess_terms=guess_terms, probe=probe)
        globals()['guess_terms'] = lambda: ['2026/2027-2', '2026/2027-3']
        for courses, want in (({}, ['2026/2027-1', '2026/2027-2']), ({'MATH 101.01': []}, ['2026/2027-2', '2026/2027-3'])):
            globals()['probe'] = lambda term, courses=courses: iter([{'courses': courses}])
            assert current_terms(have) == want
        assert len(warned) == 5   # one for every address that could not be read
        globals()['get_utf8'] = lambda url: other   # final exam schedule: an empty list for the same semester does not delete the old one
        finals = {'term': '2026/2027-1', 'rows': [['x']], 'ex': []}
        assert fetch_finals([], finals) == finals
        assert fetch_apply_news([['2026-12-01', 'Çift Ana Dal', 'https://x/1', 'cap', [], '']])[0][2] == 'https://x/1'   # an empty search result keeps the stored ones
        globals()['get_utf8'] = lambda url: '/tr/pages/lisans-programlari/55' if url == PROGRAMS else other   # the program's page is down: it keeps its curriculum
        assert fetch_curricula({'Fizik': [1]}) == {'Fizik': [1]}
        globals()['get_utf8'] = lambda url: '<small>2026/2027-2</small></html>'   # a new semester started: the old list is dropped
        assert fetch_finals([], finals) == {'term': '2026/2027-2', 'rows': [], 'ex': []}
        with TemporaryDirectory() as tmp:   # ...from the page's data, but it is kept in veri/finaller
            kept, room = finals_file(Path(tmp), '2026/2027-1'), {'t': {'rooms': []}}
            assert refresh_finals(Path(tmp), room, finals)['term'] == '2026/2027-2' and json.loads(kept.read_text(encoding='utf-8')) == finals
            kept.unlink()
            globals()['get_utf8'] = lambda url: '<small>2026/2027-1</small></html>'   # same semester: nothing to keep yet
            assert refresh_finals(Path(tmp), room, finals) == finals and not kept.exists()
            globals()['get_utf8'] = lambda url: 'yarım'   # half a page: the old schedule stays
            assert refresh_finals(Path(tmp), room, finals) == finals and not kept.exists()
        # Bounot: a note whose page is broken stays, a note that left the sitemap drops out.
        globals()['get_utf8'] = lambda url: '<loc>https://www.bounot.com/note/1/a</loc>' if url.endswith('.xml') else other
        assert fetch_notes({'note/1/a': ['A'], 'note/2/b': ['B']}, full=True) == ({'note/1/a': ['A']}, 0)
    finally:
        globals().update(real)
        time.sleep = real_sleep
    # Old semester page: no "Quota" column, the columns are found from the header.
    old = ('<tr><td>Code.Sec</td><td>Desc.</td><td>Name</td><td>Cr.</td><td>Ects</td><td>Instr.</td><td>Days</td><td>Hours</td>'
           '<td>Course Delivery Method</td><td>Final Exam Location</td><td>Rooms</td><td>Exam</td><td>Sl.</td><td>Required for Dept.(*)</td><td>Departments</td></tr>'
           '<tr class="schtd"><td>CMPE140.01</td><td>Desc.</td><td>INTRO</td><td>3</td><td>5</td><td>KAAN ÖZTÜRK</td><td>WW</td><td>56</td>'
           '<td></td><td></td><td>NH 401 | NH 401</td><td></td><td></td><td>AD</td><td></td></tr>')
    sk = {'rooms': set(), 'courses': {}, 'meets': set(), 'ex': defaultdict(list)}
    parse_page(old, sk)
    assert sk['courses']['CMPE 140.01'][3] == 'KAAN ÖZTÜRK' and ('CMPE 140.01', '', 'KAAN ÖZTÜRK', 'W', 6, 'NH 401') in sk['meets'], sk
    # A removed course inside a comment is skipped, and the description of the course after it does not stick to it.
    d = parse_desc('<a class="accordion-title">COURSE DESCRIPTIONS</a><dd><p><!--<strong>CMPE 200 Old Course (3+0+0) 3 ECTS 5</strong><br />'
                   'Old text.<br />--><strong>CMPE 210 New Course (3+0+2) 4 ECTS 5</strong><br />New text.</p></dd>')
    assert list(d) == ['CMPE 210'] and d['CMPE 210'][5] == 'New text.', d
    # Profile: CV and AVESIS links in the person block; links in the menu do not count. Matching ignores titles and initials.
    pg = ('<a href="/cv_menu.pdf">menu</a><div class="person-detail-module2"><div class="person-name"> Professor Dilek Altun Bölüm Başkanı </div>'
          '<a href="mailto:Dilek.Altun@bogazici.edu.tr" title="E-mail" class="contact-item"></a><a href="mailto:x@y"><strong>Office :</strong> ETA 210 </a><a href="/media/web/userfiles/files/cv_daltun_2025.pdf">CV</a>'
          '<a href="https://avesis.bogazici.edu.tr/dilek.altun">AVESIS</a><a href="/files/makale_2019.pdf">Bir makale</a></div><footer><a href="https://x.com/u">x</a></footer>')
    pr = parse_profile(pg)
    assert pr == {'name': 'Professor Dilek Altun Bölüm Başkanı', 'mail': 'dilek.altun@bogazici.edu.tr', 'office': 'ETA 210', 'cv': ['https://bogazici.edu.tr/media/web/userfiles/files/cv_daltun_2025.pdf'],
                  'avesis': ['https://avesis.bogazici.edu.tr/dilek.altun']}, pr
    assert parse_profile('<html>no profile</html>') is None
    assert match_mails([pr, {'name': 'Ali Kaya', 'mail': 'a@boun.edu.tr'}, {'name': 'ALİ KAYA', 'mail': 'b@boun.edu.tr'}], {'DİLEK ALTUN', 'ALİ KAYA'}) == {'DİLEK ALTUN': pr['mail']}
    lk = match_links([pr, {'name': 'Fatih Yılmaz', 'cv': ['c.pdf'], 'avesis': []}, {'name': 'Ali Kaya', 'cv': ['k.pdf'], 'avesis': []}],
                     {'DİLEK ALTUN', 'FATİH F.YILMAZ', 'ALİ KAYA', 'ALİ R.KAYA'})
    assert lk == {'a': {'DİLEK ALTUN': 'https://avesis.bogazici.edu.tr/dilek.altun'}, 'c': {'ALİ KAYA': 'k.pdf', 'DİLEK ALTUN': pr['cv'][0], 'FATİH F.YILMAZ': 'c.pdf'}}, lk
    # Offices are matched with the same rule as links. A namesake with an initial ("Ali T. Kaya") neither takes nor deletes Ali Kaya's office.
    of = match_offices([pr, {'name': 'Fatih Yılmaz', 'office': 'KB 331'}, {'name': 'Dr. Ali Kaya', 'office': 'TB 240'}, {'name': 'Ali T. Kaya', 'office': 'EF 12'},
                        {'name': 'James Dean', 'office': 'JF 501'}, {'name': 'Can Er', 'office': 'KB 11'}, {'name': 'Can Er', 'office': 'KB 12'}],
                       {'DİLEK ALTUN', 'FATİH F.YILMAZ', 'ALİ KAYA', 'JAMES DEAN', 'CAN ER'})
    assert of == {'ALİ KAYA': 'TB 240', 'DİLEK ALTUN': 'ETA 210', 'FATİH F.YILMAZ': 'KB 331', 'JAMES DEAN': 'JF 501'}, of
    # Profile scan: a number without a person is not an error, unreadable pages are counted, a block (403) ends the scan at once.
    answers, asked = {1: pg, 2: '<footer></footer>', 3: urllib.error.HTTPError('', 404, 'yok', {}, None), 4: 'bakım'}, []
    def fake_open(url, timeout):
        i = int(url.rsplit('/', 1)[1])
        asked.append(i)
        if isinstance(answers.get(i), Exception):
            raise answers[i]
        return io.BytesIO(answers.get(i, '<footer></footer>').encode('utf-8'))
    real_open, real_sleep = urllib.request.urlopen, time.sleep
    urllib.request.urlopen, time.sleep = fake_open, (lambda s: None)
    try:
        assert fetch_profiles(range(1, 5)) == ([pr], 1)
        answers[4] = urllib.error.HTTPError('', 403, 'engel', {}, None)
        asked.clear()
        try:
            fetch_profiles()
            raise AssertionError('403 taramayı durdurmadı')
        except urllib.error.HTTPError:
            assert len(asked) < 4000, len(asked)   # the order of the threads can change, so no exact number is expected
    finally:
        urllib.request.urlopen, time.sleep = real_open, real_sleep
    assert keep_unread({'A': 1, 'B': 2}, {'A': 3}, 0) == {'A': 3} and keep_unread({'A': 1, 'B': 2}, {'A': 3}, 1) == {'A': 3, 'B': 2}
    assert keep_unread({'A': 1}, {}, 0) == {'A': 1}
    # Curriculum: the "18/19" total row is dropped; the credits of a program with no credit column come from registration.
    cc = clean_curricula({'Ç': [[2, [['TR 106', 'Research', 3.0], ['', '18/19', 32.0], ['', 'Departmental Elective', 3.0]]]],
                          'Hukuk': [[1, [['LAW 101', 'Hukuka Giriş', 0], ['', 'Seçmeli', 0]]]]},
                         {'x': {'courses': {'LAW 101.01': ['INTRO', '4', '', 0]}}})
    assert cc == {'Ç': [[2, [['TR 106', 'Research', 3.0], ['', 'Departmental Elective', 3.0]]]], 'Hukuk': [[1, [['LAW 101', 'Hukuka Giriş', 4.0], ['', 'Seçmeli', 0]]]]}, cc
    # Headings left inside a paragraph are split off; spelling differences are accepted; a course name in a prerequisite is not
    # split off.
    d = parse_desc('<a class="accordion-title">COURSE DESCRIPTIONS</a><dd><p><strong>FLED 315 Old English (3+0+0) 3 ECTS 4</strong><br />'
                   'Teaching English. FLED 316 Varieties of English (3+0+0) 3 ECTS: 4 (İngilizcenin Türleri) Development of varieties. '
                   'PRED 350 Teaching Geometry (3+0+0 ) 3 ECTS 8 (Geometri Öğretimi) Teaching undefined terms. '
                   'EQE 579 Graduate Seminar (0+1+0) 0 Pass/Fail ECTS 3 (Lisansüstü Seminer) Seminars. Prerequisite: CMPE 150 Introduction to Computing (3+0+2).</p></dd>')
    assert list(d) == ['FLED 315', 'FLED 316', 'PRED 350', 'EQE 579'], list(d)
    assert d['FLED 315'][5] == 'Teaching English.' and d['FLED 316'][1:5] == ['İngilizcenin Türleri', '3+0+0', '3', '4'], d
    assert d['FLED 316'][5] == 'Development of varieties.' and d['PRED 350'][2:5] == ['3+0+0', '3', '8'], d
    assert d['EQE 579'][4] == '3' and d['EQE 579'][5].startswith('Seminars. Prerequisite: CMPE 150') and 'CMPE 150' not in d, d
    d = parse_desc('<a class="accordion-title">COURSE DESCRIPTIONS</a><dd><p><strong>INCT 536 Competition and Strategy (3+0+0) 3 / ECTS: 7</strong><br />'
                   '(Rekabet ve Strateji) An evaluation.<br /><strong>PRED 107 Children (3+0+0) 3 AKTS 8</strong><br />(Çocuk Fizyolojisi)<br />Current status.</p></dd>')
    assert d['INCT 536'][1:] == ['Rekabet ve Strateji', '3+0+0', '3', '7', 'An evaluation.', ''], d
    assert d['PRED 107'][1:] == ['Çocuk Fizyolojisi', '3+0+0', '3', '8', 'Current status.', ''], d
    d = parse_desc('<a class="accordion-title">COURSE DESCRIPTIONS</a><dd><p><strong>INCT 590 Term Project I (0+2+0) 0 ECTS 8 Pass/Fail</strong><br />'
                   '(Dönem Projesi I) Directed research.<br /><strong>AD 594 Industry Project II (0+2+0) 0</strong><br />(Pass/Fail) ECTS 5 (Endüstri Projesi II) Real-life.<br />'
                   '<strong>CAU 101 Elementary Laz I (3+0+0) 3</strong><br />(ECTS 5)<br />(Başlangıç Düzeyi Lazca) Sound system.<br />'
                   '<strong>CE 463 Intro to ITS (3+0+0) 3 ECTS 5</strong><br />(Akıllı Ulaşım Sistemlerine (AUS) Giriş) Sensors.<br />'
                   '<strong>HIST 690 Thesis (0+0+0) 0 ECTS 60</strong><br />Pass / Fail Research.</p></dd>')
    assert d['INCT 590'][1:] == ['Dönem Projesi I', '0+2+0', '0', '8', 'Directed research.', ''], d
    assert d['AD 594'][1:] == ['Endüstri Projesi II', '0+2+0', '0', '5', 'Real-life.', ''], d
    assert d['CAU 101'][1:] == ['Başlangıç Düzeyi Lazca', '3+0+0', '3', '5', 'Sound system.', ''], d
    assert d['CE 463'][1] == 'Akıllı Ulaşım Sistemlerine (AUS) Giriş' and d['CE 463'][5] == 'Sensors.', d
    assert d['HIST 690'][5] == 'Research.', d
    # Full names: only for a short form of the same name
    for raw, full, want in (('LANGUAGE DEVELOPMENT&LITERACY IN EARLY', 'Language Development and Literacy in Early Years', True),
                            ('RESEARCH METHODS IN EDUCATIONAL TECHNOLO', 'Research Methods in Educational Technology', True),
                            ('REGIONAL&GLOBAL CONTEXT OF TURKISH', 'Regional and Global Context of Turkish Foreign Policy', True),
                            ('ADV.SIMUL.INTER.IN CONFER.SITUATIONS III', 'Advanced Simultaneous Interpreting in Conference Situations III', True),
                            ('SP.TP. IN MARKETING RESEARCH', 'Special Topics in Marketing Research', True), ('PROBABILITY&STATISTICS FOR ME', 'Probability and Statistics for Mechanical Engineers', True),
                            ('MONEY & BANKING', 'Money and Banking', True), ('CORPORATE SOCIAL RESPONSIBILITY?ICS', 'Corporate Social Responsibility and Ethics', True),
                            ('ATTIC CLASSICS', 'Ancient Greek V', False), ('SP.TP.NUMERICAL MODELING OF EARTHQUAKES', 'Special Topics in Geodesy I', False), ('PROJECT', 'Project I', False),
                            ('SOCIOLOGICAL THEORY II', 'Sociological Theory II: Contemporary Sociological Theory', False), ('CHEMISTRY SEMINAR I', 'Chemistry Seminar', False),
                            ('ELECTRICAL CIRCUITS I', 'Electrical Circuits II', False), ('LITERARY THEORY & PRACTICAL CRITICISM I', 'Literary Theory and Practical Criticsm I', False),
                            ('DATA MINING', 'Data Mining and Knowledge Acquisition', False), ('3D COMPUTER VISION', '3D Computer Visions', False), ('CORPORATE FINANCE', 'Corporate Finance', False)):
        assert full_name(raw, full) == (full if want else ''), (raw, full_name(raw, full))
    assert full_name('GLOBALIZATION&INTERNATIONAL MANAGEMENT(A-J)', 'Globalization and International Management') == 'Globalization and International Management (A-J)'
    assert [heading_name(x) for x in ('- 494 Special Topics in History', '– 48Z Special Topics', '/ ED 566 Counseling Practice I / II', 'Methods of Analysis (', "Children's Behavior)", '3D Computer Vision',
                                      'Surveying (20 days)')] == ['Special Topics in History', 'Special Topics', 'Counseling Practice I / II', 'Methods of Analysis', "Children's Behavior", '3D Computer Vision',
                                                                  'Surveying (20 days)']
    # The other forms of a heading (odd_head): the text under it never sticks to the course above.
    def section(*ls):
        return parse_desc('<a class="accordion-title">COURSE DESCRIPTIONS</a><dd><p>' + '<br />'.join(ls) + '</p></dd>')
    first = ('PRED 212 Curriculum Development (3+0+2) 4 ECTS 8', '(Program Geliştirme)', 'The role of the teacher.')
    d = section(*first, 'PRED 214 Language Development', '(Dil Gelişimi ) (3+0+0) 3 ECTS 5', 'Early literacy.', 'Prerequisite: PRED 203.')
    assert d['PRED 212'][5:] == ['The role of the teacher.', ''], d
    assert d['PRED 214'] == ['Language Development', 'Dil Gelişimi', '3+0+0', '3', '5', 'Early literacy.', 'PRED 203'], d
    for several in ('AE 480-499 Special Topics (3+0+0) 3 ECTS 5', 'IE 490, IE 493 - IE 499 Special Studies (3+0+0) 3 ECTS 6', 'PSY 48A-Z Selected Topics (3+0+0) 3 ECTS 6',
                    'PRED 480,481,482 Special Topics (3+0+0) 3 ECTS 5', 'BIO 480-490 and BIO 493-499 Special Topics', 'PHYS 683-689, 691-699 PHYS 68A-69Z Special Topics (4+1+0) 4 ECTS 10',
                    'ATA 611/612 Topics in History (2+2+0) 3 ECTS 6', 'ED 49A – 49Z Special Studies (3+0+0) 3 ECTS 5-6', 'SUMMER TRAINING', 'HSS HSS Elective 3 ECTS 4',
                    'Department / Complementary Elective (3+0+0) 3 ECTS 6'):
        d = section(*first, several, '(Özel Konular)', 'Any other text.', 'Prerequisite: Consent of the instructor.')
        assert list(d) == ['PRED 212'] and d['PRED 212'][5:] == ['The role of the teacher.', ''], (several, d)
    for line, code, want in (('AD 790 Ph.D. Thesis in Management ECTS 120', 'AD 790', ['Ph.D. Thesis in Management', 'Özel', '', '', '120']),
                             ('HTR 311 Turkish Republic I 2 ECTS 3', 'HTR 311', ['Turkish Republic I', 'Özel', '', '2', '3']),
                             ('CE 200 Surveying (Summer Course (20 days)) 3 ECTS 5', 'CE 200', ['Surveying (Summer Course (20 days))', 'Özel', '', '3', '5']),
                             ('ED540: Social Contexts (2+0+2) 3 ECTS 8', 'ED 540', ['Social Contexts', 'Özel', '2+0+2', '3', '8']),
                             ('SCED 663- Research II (3+0+2) 4 ECTS 10', 'SCED 663', ['Research II', 'Özel', '3+0+2', '4', '10']),
                             ('HIST HIST 336 Byzantine Empire (3+0+0) 3 ECTS 5', 'HIST 336', ['Byzantine Empire', 'Özel', '3+0+0', '3', '5']),
                             ('HIST 213History of Europe (3+0+0) 3 ECTS 5', 'HIST 213', ['History of Europe', 'Özel', '3+0+0', '3', '5']),
                             ('EE 553 Nonlinear Control (3+0+0) 3 ETCS 8', 'EE 553', ['Nonlinear Control', 'Özel', '3+0+0', '3', '8']),
                             ('ME 602 Continua II (3+0+0) 3> ECTS 8', 'ME 602', ['Continua II', 'Özel', '3+0+0', '3', '8'])):
        d = section(*first, line, '(Özel)', 'Own text.')
        assert d['PRED 212'][5] == 'The role of the teacher.' and d[code] == want + ['Own text.', ''], (line, d)
    # Sentences that begin with a course code are not headings; "Prerequisite: -" means none.
    d = section(*first, 'HUM 101 is the first course of a series.', 'MATH 101, MATH 102 or consent of the instructor.', 'Prerequisite: -')
    assert list(d) == ['PRED 212'] and d['PRED 212'][5].endswith('consent of the instructor.') and d['PRED 212'][6] == '', d
    assert split_majors('FELSEFE\nSİYASET BİLİMİ & ULUSLARARASI\nİLİŞKİLER\nREHBERLİK VE PSİKOLOJİK\nDANIŞMANLIK') == \
        ['FELSEFE', 'SİYASET BİLİMİ & ULUSLARARASI İLİŞKİLER', 'REHBERLİK VE PSİKOLOJİK DANIŞMANLIK']
    assert tr_title('İKTİSADİ VE İDARİ BİLİMLER FAKÜLTESİ') == 'İktisadi ve İdari Bilimler Fakültesi'
    for raw, want in [
        ('EF211', 'EF 211'), ('TB - 360', 'TB 360'), ('Natuk Birkan 205 A', 'NB 205A'), ('KB 400 C7', 'KB 400 C7'),
        ('Kuzey Kampüs, ETA-B 605', 'ET B605'), ('ETB 507', 'ET B507'), ('PSB 209', 'SH 209'),
        ('218, Second Floor, Sloan Hall', 'SH 218 (2. kat)'), ('Güney Kampüs - İİBF 202', 'İB 202'),
        ('Güney Kampüs Natuk Birkan Binası (106 A) / Hisar Kampüsü B Blok (HKB 314)', 'NB 106A / HB 314'),
        ('CHEM 11, KB 313B', 'CHEM 11, KB 313B'), ('4215', '4215'),
    ]:
        assert office_label(raw) == want, (raw, office_label(raw), want)
    assert splits('111213', 3) == [[11, 12, 13]]
    assert [1, 2, 3] in splits('123', 3) and splits('34', 2) == [[3, 4]]
    assert norm('BM A2 (LAB).') == 'BM A2' and norm('TBA') is None
    row = lambda *c: '<tr class="schtd">' + ''.join(f'<td>{x}</td>' for x in c) + '</tr>'
    page = (row('CMPE101.01', 'Desc.', 'INTRO', '4', '6', 'Info', 'ADA LOVELACE', 'MMT', '123', '', '', 'BM A2 | BM A2 | BM A2', '22.12.2026')
            + row('', '', 'LAB', '', '', '', 'ADA LOVELACE', 'FF', '34', '', '', 'BM A4 | BM A4', '')
            + row('', '', 'LAB', '', '', '', 'ADA LOVELACE', 'FF', '34', '', '', 'BM A4 | BM A4', '')
            + row('CMPE150.01', 'Desc.', 'COMPUTING', '3', '5', 'Info', 'STAFF STAFF', 'M', '5', '', '', 'NH 401', ''))
    sink = {'rooms': set(), 'courses': {}, 'meets': set(), 'ex': defaultdict(list)}
    p = pack(sink, {'Computer Engineering': parse_page(page, sink)})
    assert p['rooms'] == ['BM A2', 'BM A4', 'NH 401'], p['rooms']
    assert p['people'] == ['ADA LOVELACE'] and p['courses']['CMPE 101.01'] == ['INTRO', '4', '22.12.2026', 0, '6', '']
    assert ['CMPE 101.01', 'LAB', 0, 'F', 3, 'BM A4'] in p['m'] and len(p['m']) == 6, p['m']
    assert ['CMPE 150.01', '', -1, 'M', 5, 'NH 401'] in p['m']
    assert p['ex'] == {'CMPE 101.01': [['LAB', 0, [['F', 3, 'BM A4'], ['F', 4, 'BM A4']]]]}, p['ex']
    note = ('<html><title>x</title><body><div>Not Başlığı</div><div>Math111 Final çıkmışlar (2004-2025)</div><div>Ders</div><div>MATH111</div>'
            '<div>Bölüm</div><div>MATHEMATICS</div><div>Hoca</div><div>Belirtilmemiş</div><div>Dosya Sayısı</div><div>1 dosya</div>'
            '<div>Toplam Boyut</div><div>47.06 MB</div><div>Yükleyen</div><div>x</div><div>Yükleme Tarihi</div><div>11.12.2026 16:25</div>'
            '<div>Dosya İçeriği</div></body></html>')
    assert parse_note(note) == ['Math111 Final çıkmışlar (2004-2025)', 'MATH111', '', '11.12.2026'], parse_note(note)
    tricky = note.replace('Math111 Final çıkmışlar (2004-2025)', 'Ders Notları Part 1').replace('Belirtilmemiş', 'ADA LOVELACE')
    assert parse_note(tricky) == ['Ders Notları Part 1', 'MATH111', 'ADA LOVELACE', '11.12.2026'], parse_note(tricky)
    assert tr_date('13 Aralık 2026 ') == '2026-12-13' and tr_date('1 Şubat 2027') == '2027-02-01' and tr_date('-') == ''
    ev = ('<h2 class="title">\n Yarıyıl sonu sınavları </h2>\n</div>\n<div class="etkinlik-detay-info-bar">'
          '<div class="title">ETKİNLİK BAŞLANGIÇ TARİHİ</div><div class="etkinlik-full-dates">13 Aralık 2026 </div>'
          '<div class="title">ETKİNLİK BİTİŞ TARİHİ</div>\n <div class="etkinlik-saat">22 Aralık 2026 </div>'
          '<div class="title">ETKİNLİK TÜRÜ</div>\n <div style="color: #209C85;" class="tag">Eğitim-Öğretim</div>')
    assert parse_event(ev) == ['Yarıyıl sonu sınavları', '2026-12-13', '2026-12-22', 'Eğitim-Öğretim'], parse_event(ev)
    ann = ('<a href="https://intl.bogazici.edu.tr/en/announcements/call-for/9839" target="_self" title="Call &amp; more" tabindex="1" class="full-link-item">'
           '<div class="text"> Call </div><div class="date"> 23.11.2026 </div></a>')
    assert parse_announcements(ann) == [['2026-11-23', 'Call & more', 'https://intl.bogazici.edu.tr/en/announcements/call-for/9839']], parse_announcements(ann)
    fp = ('<small>2026/2027-1</small><h2>12/12/2026 Saturday </h2><h2 class="box_head">SLOT 1 (09:00-12:00)</h2>'
          '<tr><td style="w">EC 101</td><td>AKIN (357)</td><td>TÜM NEW HALL</td></tr><tr><td>CMPE400</td><td>ALAGÖZ (20)</td><td>BMA5</td></tr>')
    assert parse_finals(fp) == ('2026/2027-1', [['2026-12-12', '09:00', '12:00', 'EC 101', 'AKIN (357)', 'TÜM NEW HALL'],
                                                ['2026-12-12', '09:00', '12:00', 'CMPE400', 'ALAGÖZ (20)', 'BMA5']]), parse_finals(fp)
    rs = ['BM A5', 'EF 106', 'EF 116', 'EF 206', 'KP 1', 'M 1170', 'M 1171', 'NH 101', 'NH 102', 'İB 102']
    exams = {'rows': [['2026-12-12'], ['2026-12-22']], 'ex': [['2026-12-25']]}   # read every two hours from 3 days before until the last exam
    assert [exams_near(exams, dt.date(2026, 12, d)) for d in (8, 9, 23, 25, 26)] == [False, True, True, True, False] and not exams_near({})
    assert final_rooms('EF106,116,206', rs) == ['EF 106', 'EF 116', 'EF 206'] and final_rooms('M1170,1171', rs) == ['M 1170', 'M 1171']
    assert final_rooms('TÜM NEW HALL', rs) == ['NH 101', 'NH 102'] and final_rooms('BMA5', rs) == ['BM A5'] and final_rooms('KP01', rs) == ['KP 1']
    assert final_rooms('İB102', rs) == ['İB 102'] and final_rooms('', rs) == []
    assert final_rooms('BMA5,EF106', rs) == ['BM A5', 'EF 106'] and final_rooms('EF106,206', rs) == ['EF 106', 'EF 206']
    rp = ('<title>Güney Meydan Kalkışlı (Hisar Kampüs Yönü) - Mekik Servisleri</title><div class="stop-type"> Kalkış </div> <div class="stop-name"> Güney Meydan </div>'
          '<div class="stop-type">Varış</div><div class="stop-name">Hisar Kampüs</div><div class="schedule-wrapper">'
          '<div class="schedule-chip ring-chip" style="x"> 🔄 &nbsp; 08:30 ile 19:00 arası her 5 dakikada bir </div>'
          '<div class="schedule-item"><div class="schedule-chip active-next" style="y"> 14:00 <div class="schedule-days"><span class="day-pill">Pzt</span> <span class="day-pill">Cum</span></div></div></div>'
          '<div class="schedule-chip"> 08:35 </div></div></main>')
    assert parse_route(rp) == {'t': 'Güney Meydan Kalkışlı (Hisar Kampüs Yönü)', 'stops': [['Kalkış', 'Güney Meydan'], ['Varış', 'Hisar Kampüs']],
                               'times': [['14:00', ['Pzt', 'Cum']], ['08:35', []]], 'rings': [['08:30', '19:00', 5]]}, parse_route(rp)
    rq = ('<strong><big>Course Prerequisites:</big></strong><table><tr><td>Course</td><td>Prerequisite</td></tr>'
          '<tr><td>CMPE250&nbsp;</td><td>CMPE160;CMPE210;IE 201;&nbsp;</td></tr><tr><td>PHYS201</td><td>PHYS101 OR PHYS121</td></tr></table>'
          '<strong><big>GPA, Being Senior or Junior Student and Consent of Instructor Prerequisites:</big></strong><table>'
          '<tr><td></td><td>Consent Of Instructor</td></tr><tr><td>Course</td><td>GPA Limit</td><td>To Be Senior</td><td>To Be Junior</td><td>AND</td><td>OR</td></tr>'
          '<tr><td>HIST450</td><td>0</td><td>NO</td><td>NO</td><td>YES</td><td>NO</td></tr><tr><td>ME 210</td><td>0</td><td>NO</td><td>NO</td><td>NO</td><td>NO</td></tr></table>'
          '<strong><big>Corequisites:</big></strong><table><tr><td>Course</td><td>Corequisite Course</td></tr><tr><td>BIO 254</td><td>BIO 252</td></tr></table>')
    assert parse_requisites(rq) == {'CMPE 250': {'p': ['CMPE 160;CMPE 210;IE 201']}, 'PHYS 201': {'p': ['PHYS 101 OR PHYS 121']},
                                    'HIST 450': {'g': [0.0, False, False, True, False]}, 'BIO 254': {'c': ['BIO 252']}}, parse_requisites(rq)
    cp = ('<title>Fizik Bölümü</title><table><tr><td colspan="2">First Semester</td><td>Cr.</td><td>ECTS</td></tr>'
          '<tr><td>AE 111*</td><td>Critical Skills</td><td>3</td><td>3</td></tr><tr><td>HSS Elective</td><td>Humanities</td><td>3</td><td>5</td></tr>'
          '<tr><td>Science</td><td>Science Elective Course</td><td>3</td><td>5</td></tr><tr><td>SFL RL1</td><td>Reading</td><td>1</td><td>2</td></tr>'
          '<tr><td>TOTAL</td><td></td><td>6</td><td>8</td></tr></table>')
    assert parse_curriculum(cp) == [('Fizik', [[1, [['AE 111', 'Critical Skills', 3.0], ['', 'Humanities', 3.0], ['', 'Science Elective Course', 3.0],
                                                    ['SFL RL1', 'Reading', 1.0]]]])], parse_curriculum(cp)
    hp = ('<table><tr><th></th><th>Sabah Kahvaltısı</th><th>Öğle Yemeği</th><th>Akşam Yemeği</th></tr>'
          '<tr><td>Kuzey Kampüs</td><td>07:30 – 09:30</td><td>11:30 – 14:30</td><td>17:00 – 19:15</td></tr>'
          '<tr><td>Hisar Kampüs</td><td>Verilmemektedir</td><td>11:30 – 14:30</td><td>Verilmemektedir</td></tr></table>'
          '<table><tr><td>Anadolu Hisarı Kampüs</td><td>8.30 - 10.00</td><td>12:00 – 13:45</td><td>17:30 – 19:30</td></tr></table>')
    assert parse_meal_hours(hp) == {'weekday': [['Kuzey', '07:30–09:30', '11:30–14:30', '17:00–19:15'], ['Hisar', '', '11:30–14:30', '']],
                                    'weekend': [['Anadolu Hisarı', '08:30–10:00', '12:00–13:45', '17:30–19:30']]}, parse_meal_hours(hp)
    dp = ('<div class="title">457 kcal</div></div><div class="inner-page__content-description">\n<p>Dana Kuşbaşı; Arpa Şehriye;'
          ' Tuz</p>\n</div>')
    assert parse_dish(dp) == [457, 'Dana Kuşbaşı; Arpa Şehriye; Tuz'], parse_dish(dp)
    assert parse_dish('<h2>Ayran</h2>') == [None, '']
    selftest_placements()
    selftest_partners()
    selftest_alarm()
    selftest_schedule()
    selftest_site_check()
    assert guess_terms(dt.date(2027, 3, 1)) == ['2026/2027-2', '2026/2027-3']
    assert guess_terms(dt.date(2027, 9, 1)) == ['2027/2028-1', '2027/2028-2']
    print('tüm testler geçti')


def selftest_changes():
    """Departments that vanish from registration, and the change history of the sections."""
    from tempfile import TemporaryDirectory

    def term(sections, lab=()):
        """{section: (instructor, 'M3 M4', room)} -> semester data; each department page has the department's name"""
        sink, depts = {'rooms': set(), 'courses': {}, 'meets': set(), 'ex': dict(lab)}, defaultdict(set)
        for c, (who, hours, room) in sections.items():
            sink['courses'][c] = ['X', '3', '', who, '5', '']
            sink['meets'] |= {(c, '', who, h[:-1], int(h[-1]), room) for h in hours.split()}
            depts[c.split(' ')[0]].add(who)
        return pack(sink, depts)

    day, lost = dt.date(2027, 1, 12), {}
    t = '2026/2027-2'
    full = {**{f'AD {n}.01': (f'A{n}', 'M3 M4', 'M 1171') for n in range(101, 121)}, 'EC 101.01': ('E', 'T1', 'NH 101'), 'HIST 105.01': ('H', '', '')}
    lab = {'EC 101.01': [('LAB', 'E', (('W', 5, 'NH 102'),))]}
    old = term(full, lab)
    assert pack(*unpack(old)) == old
    assert keep_lost_depts(t, old, {}, lost, day) is old and not lost, lost   # the first data of a semester
    # EC is gone and only two of the 20 AD sections are left, one of them with a new room: the old sections come back, the new room stays.
    partial = {c: v for c, v in full.items() if c in ('AD 101.01', 'AD 102.01', 'HIST 105.01')} | {'AD 101.01': ('A101', 'M3 M4', 'NH 401')}
    for n in range(3):
        got = keep_lost_depts(t, term(partial), old, lost, day + dt.timedelta(days=n))
        assert got == term({**full, 'AD 101.01': partial['AD 101.01']}, lab), got
        assert lost == {t: {'AD': '2027-01-12', 'EC': '2027-01-12'}}, lost
    assert keep_lost_depts(t, term(partial), old, lost, day + dt.timedelta(days=3)) == term(partial) and not lost, lost
    few = {c: v for c, v in full.items() if c != 'AD 101.01'}   # a single section that closes is no lost department
    assert keep_lost_depts(t, term(few), old, lost, day) == term(few) and not lost, lost
    keep_lost_depts(t, term(partial), old, lost, day)
    assert lost and keep_lost_depts(t, old, old, lost, day) is old and not lost, lost   # it is back

    now = term({**few, 'AD 102.01': ('B', 'M3 M4', 'M 1171'), 'EC 101.01': ('E', 'T2', 'NH 105'), 'EC 101.02': ('E', 'T1', '')})
    assert section_changes(old, now) == [('AD 101.01', 's', 1, 0), ('EC 101.02', 's', 0, 1), ('AD 102.01', 'i', 'A102', 'B'),
                                         ('EC 101.01', 'h', 'T1', 'T2'), ('EC 101.01', 'r', 'NH 101', 'NH 105'), ('EC 101.01', 'x', 'LAB W5', '')], section_changes(old, now)
    bare = term({c: ('', '', '') for c in full})
    assert section_changes(bare, old) == [] and len(section_changes(old, bare)) == 65, section_changes(old, bare)
    with TemporaryDirectory() as tmp:
        read = lambda: json.loads((Path(tmp) / 'degisim' / '2026-2027-2.json').read_text(encoding='utf-8'))
        note_changes(Path(tmp), {}, {t: old}, day)
        assert read() == {'since': '2027-01-12', 'c': {}}, read()
        moved = lambda hours: term({**full, 'EC 101.01': ('E', hours, 'NH 101')}, lab)
        note_changes(Path(tmp), {t: old}, {t: moved('T2')}, day)
        note_changes(Path(tmp), {t: moved('T2')}, {t: moved('T3')}, day)   # two changes on one day are one
        assert read()['c'] == {'EC 101.01': [['2027-01-12', 'h', 'T1', 'T3']]}, read()
        note_changes(Path(tmp), {t: moved('T3')}, {t: moved('T4')}, day + dt.timedelta(days=1))
        assert read()['c'] == {'EC 101.01': [['2027-01-12', 'h', 'T1', 'T3'], ['2027-01-13', 'h', 'T3', 'T4']]}, read()
        note_changes(Path(tmp), {t: moved('T4')}, {t: moved('T3')}, day + dt.timedelta(days=1))   # taken back the same day
        assert read() == {'since': '2027-01-12', 'c': {'EC 101.01': [['2027-01-12', 'h', 'T1', 'T3']]}}, read()


def selftest_placements():
    """Exchange and Erasmus placement lists, with made-up students and schools."""
    from types import SimpleNamespace as NS
    T = 'Exchange Program Placement Results for Outgoing Students 2028–2029'
    results = {T: ('ex', 1), 'Second Exchange Placement Results': ('ex', 2), '2027-2028 Erasmus+ Öğrenci Öğrenim Hareketliliği Başvuru Sonuçları': ('er', 1),
               'Grant Results for 2027-2028 Erasmus+ Student Mobility': None, 'Erasmus+ Öğrenci Staj Hareketliliği Sonuçları': None,
               'Exchange Program Online Commitment Form Student List': None, 'Call for Online Applications for 2027–2028 Exchange Program': None}
    assert {t: placement_result(t) for t in results} == results, {t: placement_result(t) for t in results}
    assert placement_year(T, '2027-12-20') == '2028–29' and placement_year('2026-1-TR01, 2027-2028', '2027-03-01') == '2027–28'
    assert placement_year(T, '2026-01-01') is None and placement_year('2028-2030', '2028-01-01') is None

    # A long program name runs into the next column; the cells still come out whole because they are drawn one after the other
    def draw(cells, top, tagged):
        for n, (x, text) in enumerate(cells):
            for c in text:
                yield {'text': c, 'x0': x, 'x1': x + 2, 'top': top, 'size': 4, 'mcid': n if tagged else None}
                x += 2
    header = [(0, 0, 0, 0), (30, 0, 0, 0), (50, 0, 0, 0), (70, 0, 0, 0)]
    lines = [[(1, '2099000001'), (31, 'Bilgisayar Mühendisliği'), (51, 'Güz'), (71, '91,5')], [(1, '2099000002'), (31, 'Tarih'), (71, '80')]]
    for tagged in (True, False):
        chars = [c for i, cells in enumerate([[(1, 'Öğrenci No')]] + lines) for c in draw(cells, i * 6, tagged)]
        assert drawn_rows(NS(pages=[NS(chars=chars)]), header) == [['2099000001', 'Bilgisayar Mühendisliği', 'Güz', '91,5'], ['2099000002', 'Tarih', '', '80']]
    assert header_columns(['Oğrenci No', 'Birim', 'Fakülte', 'Erasmus Kodu', 'Yerleştiği Kurum', 'Yerleştiği Yer Ülke', 'Tercih Dönem', 'Puan']) == {
        'id': 0, 'dept': 1, 'fac': 2, 'code': 3, 'uni': 4, 'ctry': 5, 'sem': 6, 'pts': 7}
    assert header_columns(['Student ID', 'Status', 'Department', 'Faculty', 'Double Major', 'University Points', 'Nominated University', 'Nominated Semester']) == {
        'id': 0, 'level': 1, 'dept': 2, 'fac': 3, 'dbl': 4, 'pts': 5, 'uni': 6, 'sem': 7}
    assert header_columns(['Student ID', 'Department']) == {}
    levels = {('', 'Tarih Pr.', 'Fen Fakültesi'): 'L', ('', 'Tarih (Yl) (Tezli)', ''): 'YL', ('', 'Tarih (Dr)', ''): 'D', ('PHD', 'HISTORY', ''): 'D',
              ('', 'Çevre Bilimleri', 'Çevre Bilimleri Enstitüsü'): 'YL', ('UNDERGRADUATE', 'HISTORY', ''): 'L'}
    assert {k: placement_level(dict(zip(('level', 'dept', 'fac'), k))) for k in levels} == levels

    partner = lambda code, name, *inc: {'code': code, 'name': name, 'country': 'Kanada', 'all': False, 'inc': list(inc), 'exc': []}
    names = {'HISTORY': 'Tarih', 'TARİH P': 'Tarih P', 'MANAGEMENT': 'İşletme', 'LAW PR.': 'Hukuk'}
    guide = {'rows': [partner('1', 'Kuzey University', 'HISTORY|L'), partner('2', 'Kuzey University', 'MANAGEMENT|L')], 'depts': [{'k': 'HISTORY', 'tr': 'Tarih'}],
             'plcDepts': names, 'plcData': {'years': ['2027–28'], 'depts': list(names), 'unis': ['Kuzey University'], 'ctry': ['Kanada'], 'rows': [[0, 1, 'L', 0, -1, 90.0, 'G', 0, '1', 0]]},
             'eras': {'depts': [], 'inst': [{'ec': 'NL DELFT99', 'name': 'Delft', 'country': 'Hollanda'}], 'plc': {'years': ['2026–27'], 'unis': [], 'ctry': [], 'rows': []}}}
    rec = lambda i, dept, pts, uni='', code='', dbl='', ctry='CANADA': {'id': i, 'dept': dept, 'dbl': dbl, 'level': 'L', 'pts': pts, 'uni': uni, 'code': code, 'sem': 'B', 'ctry': ctry}
    recs = [rec('a', 'LAW', 70.0), rec('b', 'MANAGEMENT', 95.5, 'University of Kuzey'), rec('c', 'LAW', 80.0, 'Kuzey University', dbl='HISTORY'),
            rec('d', 'YENİ BÖLÜM', 75.0, 'Güney College', ctry='JAPAN')]
    g = json.loads(json.dumps(guide))
    merge_placements(g, 'ex', '2028–29', 1, recs)
    P = g['plcData']
    assert (P['years'], P['unis'], P['ctry']) == (['2028–29', '2027–28'], ['Kuzey University', 'Kuzey University', 'Güney College'], ['Kanada', 'Kanada', 'Japonya']), P
    assert P['rows'] == [[1, 1, 'L', 0, -1, 90.0, 'G', 0, '1', 0], [0, 1, 'L', 3, -1, 70.0, '', -1, '', 0], [0, 1, 'L', 2, -1, 95.5, 'B', 1, '2', 0],
                         [0, 1, 'L', 3, 0, 80.0, 'B', 0, '1', 0], [0, 1, 'L', 4, -1, 75.0, 'B', 2, '', 0]], P['rows']
    assert g['plcDepts']['YENİ BÖLÜM'] == 'Yeni Bölüm'
    merge_placements(g, 'er', '2026–27', 1, [rec('a', 'Tarih Pr. (İngilizce)', 88.0, 'TU DELFT', 'NLDELFT99', ctry='Hollanda')])
    assert (g['eras']['plc']['rows'], g['eras']['plc']['unis']) == ([[0, 1, 'L', 0, -1, 88.0, 'B', 0, 'NL DELFT99', 0]], ['Delft']), g['eras']['plc']

    # The whole way: a new list is added once, a corrected one replaces it only in the daily run, and a doubtful one is refused
    body = ('We received a total of 4 applications. Out of 4 students, 3 were placed. <a href="https://files.bogazici.edu.tr/a%20b.pdf">here</a>'
            '<a href="https://example.com/x.pdf">x</a><a href="https://files.bogazici.edu.tr/2028_guncel.pdf">Güncel liste</a>')
    lists = {'https://files.bogazici.edu.tr/a%20b.pdf': b'1'}
    now = {'recs': recs}
    real = {name: globals()[name] for name in ('get_utf8', 'get_bytes', 'parse_placement_pdf', 'warn')}
    warned = []
    news = [['2027-12-20', T, 'https://intl.bogazici.edu.tr/en/announcements/t/1'], ['2027-12-19', 'Erasmus+ Staff Mobility Results', 'https://y']]
    meta = '<meta name="bi-exchange" content="veri/exchange.html?v=0">'
    try:
        globals().update(get_utf8=lambda url: f'<div class="{CONTENT_BOX}">{body}</div>', get_bytes=lambda url: lists[url],
                         parse_placement_pdf=lambda data: (now['recs'], len(now['recs'])), warn=warned.append)
        with TemporaryDirectory() as tmp:
            path = Path(tmp) / 'exchange.html'
            path.write_text('<script type="application/json" id="data">' + json.dumps(guide) + '</script>', encoding='utf-8')
            run = lambda page, **k: refresh_placements(page, path, news, today=dt.date(2027, 12, 21), **k)
            first = run(meta)
            stored = json.loads(GUIDE_DATA.search(path.read_text(encoding='utf-8'))[2])
            assert first != meta and stored['plcData'] == P and stored['plcSrc']['ex 2028–29 1']['n'] == 4, stored
            assert run(first) == first and run(first, recheck=True) == first
            lists = {k: b'2' for k in lists}
            assert run(first) == first
            second = run(first, recheck=True)
            assert second != first and not warned, warned
            news.append(['2027-12-15', T, 'https://intl.bogazici.edu.tr/en/announcements/t/0'])   # an older announcement of the same list
            assert run(second, recheck=True) == second
            lists, now['recs'] = {k: b'3' for k in lists}, recs[:2]
            assert run(second, recheck=True) == second and 'başvuru sayısı tutmuyor (2, beklenen 4)' in warned[0], warned
    finally:
        globals().update(real)


def selftest_partners():
    """Partner lists and living costs of the guide, with made-up schools."""
    real = {k: globals()[k] for k in ('get_utf8', 'get_bytes', 'sheet_rows', 'can_read_pdf', 'pdf_links', 'warn')}
    m, office = 'https://m.bogazici.edu.tr/f/', 'https://intl.bogazici.edu.tr/en/'
    page = lambda *links, menu='': menu + f'<div class="{CONTENT_BOX}">' + ''.join(f'<a class="x" href="{u}">{t}</a>' for t, u in links) + '</div>Other Announcements<a href="/en/partners-of-the-week">Partners</a>'
    menu = '<a href="/en/yeni/okullar">List of Partners</a>'
    site = {office + 'a/1': page(('Partner List', '/en/brand/new-page'), ('announcement', m + 'ilan.pdf'), menu=menu), office + 'a/2': page(('başvuru ilanı', m + 'ilan2.pdf')),
            office + 'brand/new-page': page(('Exchange list', m + 'partnerlist_2028-2029.xls'), ('', m + 'partnerlist_2027-2028.xls'), ('Exchange 2nd list', m + 'second.xls'), ('Local names', m + 'local-names.xlsx')),
            office + 'pdf/partner-page': page(('Kurumlar (partner)', m + 'kurumlar.xls'))}
    news = [['2028-01-10', 'Applications for Erasmus+ Mobility for Studies 2028-2029', office + 'a/2'], ['2027-11-20', 'Call for Online Applications for 2028–2029 Exchange Program', office + 'a/1'],
            ['2028-01-12', 'Erasmus+ Staff Mobility Applications', office + 'a/9'], ['2028-04-20', 'Call for 2028-2029 Second Exchange Online Applications', office + 'a/8'], ['2027-12-24', 'Exchange Program Placement Results', office + 'a/7']]
    have = {'list': '2027–28', 'eras': {'list': '2027–28'}, 'src': {'ex': {'u': m + 'x.xls', 'p': office + 'old/address', 'sha': '1', 'd': '2026-12-31'}}}

    def fake(url):
        if url not in site:
            raise OSError('404')
        return site[url]
    try:
        assert [c[3][-1] for c in partner_calls(news, 400, dt.date(2028, 4, 25))] == ['2', '1']
        globals().update(get_utf8=fake, warn=lambda text: None, can_read_pdf=lambda: True, get_bytes=lambda url: url.encode(), pdf_links=lambda data: [(office + 'pdf/partner-page',) * 2] if b'ilan2' in data else [])
        with redirect_stderr(io.StringIO()):   # the dead addresses are part of the test
            files = {(f['prog'], f['url'].rsplit('/', 1)[1]): (f['year'], f['page']) for f in find_partner_files(news, have, True, dt.date(2028, 1, 15))}
        # every old address is dead: the Exchange list comes from the link in its call, the Erasmus one from the PDF of its call
        assert files == {('ex', 'partnerlist_2028-2029.xls'): ('2028–29', office + 'brand/new-page'), ('ex', 'kurumlar.xls'): ('2028–29', office + 'pdf/partner-page'),
                         ('er', 'kurumlar.xls'): ('2028–29', office + 'pdf/partner-page')}, files
        with redirect_stderr(io.StringIO()):
            assert find_partner_files(news, have, False, dt.date(2028, 4, 25)) == []   # two-hourly, no new call, the known page is gone: left to the daily run
        # the call of a new year is out but its list is nowhere: that raises the alarm after a few days
        with TemporaryDirectory() as tmp:
            guide_file = Path(tmp) / 'g.html'
            guide_file.write_text('<script type="application/json" id="data">' + json.dumps({**have, 'rows': [], 'src': {}}) + '</script>', encoding='utf-8')
            globals()['get_bytes'] = lambda url: b'x'
            globals()['sheet_rows'] = lambda data: []
            for calls, want in ((news, '2028–29 başvuru duyurusu çıktı ama listesi bulunamadı'), (news[2:], '')):
                HEALTH.clear()
                site[PARTNER_PAGE] = page(('Exchange', m + 'exchange.xls'), ('Erasmus', m + 'erasmus.xls'))
                with redirect_stderr(io.StringIO()):
                    assert refresh_partners('', guide_file, calls, True, dt.date(2028, 1, 15)) == '' and HEALTH['partner listesi'] == want, HEALTH
        # what a file is shows in its content
        line = lambda kind, total, left: {'Agreement Code': '1', 'Agreement Type': kind, 'Total Quota': total, 'Remaning Quota': left}
        globals()['sheet_rows'] = lambda data: data
        assert [len(partner_rows([line('Erasmus', '2', '2'), line('Exchange', '3', '3')], p)) for p in ('ex', 'er')] == [1, 1] and partner_rows([line('Exchange', '3', '1')], 'ex') == []
    finally:
        globals().update(real)
    row = lambda code, uni, **k: {'Agreement Code': code, 'Erasmus Code': '', 'University': uni, 'Country': 'JAPAN', 'Level': 'ALL', 'Total Quota': '2', 'Areas': 'BOĞAZİÇİ UNIVERSITY',
                                  'Criteria': '', 'Notes': '', 'Website': 'http://x.jp', **{a.replace('_', ' '): v for a, v in k.items()}}
    ag = parse_agreement(row('1', 'A', Areas='MANAGEMENT (BS/BA)/MANAGEMENT (WITH THESIS) (MS/MA)/(Excluding) LAW PR. (BS/BA)', Criteria='GPA -> 2.75/Status -> LISANS/(Excluding) Status -> PHD'), AREA_SAME)
    assert (ag['inc'], ag['exc'], ag['lv'], ag['gpa'], ag['all']) == (['MANAGEMENT|L', 'MANAGEMENT|Y'], ['LAW PR.|L'], ['L'], 2.75, False), ag
    told = exchange_conditions(row('1', 'A', Notes='Min 3.0 GPA. JLPT n4. TOEFL iBT 80, BUEPT accepted', Criteria='Language -> JAPANESE'), {**ag, 'gpa': None})
    assert told == {'gpa': 3.0, 'gpaNote': '', 'lang': 'Japonca: JLPT N4, TOEFL iBT 80, BUEPT kabul', 'lk': 'JA'}, told
    plc = lambda *rows: {'years': ['2026–27'], 'depts': ['MANAGEMENT'], 'unis': ['Kyoto College', 'Osaka Institute', 'Nara School'], 'ctry': ['Japonya'] * 3, 'rows': [list(r) for r in rows]}
    guide = {'rows': [], 'old': [{'name': 'Nara School', 'country': 'Japonya', 'region': 'Doğu Asya', 'qs': '50', 'the': '', 'cost': {'total': 1}, 'ag': [], 'also': ['Nara Sch.']}], 'list': '2025–26',
             'stories': [{'code': ['10'], 'who': 'İşletme', 'term': 'Güz', 'gpa': '3', 'cost': '1', 'url': 'u'}], 'depts': [], 'plcDepts': {'MANAGEMENT': 'İşletme'},
             'plcData': plc([0, 1, 'L', 0, -1, 80, 'G', 0, '', 0], [0, 1, 'L', 0, -1, 80, 'G', 2, '', 0]), 'eras': {'inst': [], 'old': [], 'list': '2025–26', 'depts': [], 'plc': plc(), 'total': 0}}
    merge_exchange_partners(guide, [row('10', 'Kyoto College'), row('11', 'Osaka Institute', Total_Quota='1')], '2026–27')
    kyoto = guide['rows'][0]
    assert (kyoto['rk'], kyoto['cost'], kyoto['region'], guide['rows'][1]['tr'], guide['list']) == ('Sıralama eklenmedi', None, 'Doğu Asya', ['Kontenjan sadece 1'], '2026–27'), guide['rows']
    kyoto.update(house={'s': 'v', 'n': 'Yurt var'}, lang='Elle yazılmış', tr=['Elle yazılmış uyarı'])
    del kyoto['rk']
    merge_exchange_partners(guide, [row('10', 'Kyoto College', Total_Quota='1'), row('11', 'Osaka Institute')], '2026–27')   # same conditions, other quotas
    assert (guide['rows'][0]['lang'], guide['rows'][0]['quota'], guide['rows'][0]['tr'], guide['rows'][1]['tr']) == ('Elle yazılmış', 1, ['Elle yazılmış uyarı', 'Kontenjan sadece 1'], []), guide['rows']
    merge_exchange_partners(guide, [row('12', 'Nara School'), row('11', 'Osaka Institute')], '2027–28')   # Kyoto leaves, Nara comes back
    left = next(o for o in guide['old'] if o['name'] == 'Kyoto College')
    assert (left['ag'][0]['y'], left['ag'][0]['lang'], left['st'][0]['url'], left['hand']['house']['s']) == ('2026–27', 'Elle yazılmış', 'u', 'v'), left
    assert (guide['rows'][0]['qs'], guide['rows'][0]['cost'], [r[8] for r in guide['plcData']['rows']]) == ('50', {'total': 1}, ['', '12']), guide
    merge_exchange_partners(guide, [row('13', 'Kyoto College'), row('11', 'Osaka Institute')], '2028–29')   # and comes back with a new code
    assert (guide['rows'][0]['house']['n'], [r[8] for r in guide['plcData']['rows']]) == ('Yurt var', ['13', '']), guide['rows'][0]
    bonn = {'Erasmus_Code': 'D BONN01', 'Country': 'GERMANY', 'Criteria': 'Language -> GERMAN'}
    merge_erasmus_partners(guide, [row('20', 'Bonn', **bonn), row('21', 'Bonn', **{**bonn, 'Criteria': 'Language -> ENGLISH'}), row('22', 'Wien', Erasmus_Code='A WIEN01', Country='AUSTRIA')], '2026–27')
    e = guide['eras']['inst'][0]
    assert (e['country'], e['quota'], sorted(e['langs']), e['rk'], guide['eras']['total']) == ('Almanya', 4, ['Almanca', 'İngilizce'], False, 3), e
    merge_erasmus_partners(guide, [row('22', 'Wien', Erasmus_Code='A WIEN01', Country='AUSTRIA')], '2027–28')
    assert [(o['code'], o['y'], len(o['ag'])) for o in guide['eras']['old']] == [('D BONN01', '2026–27', 2)], guide['eras']['old']
    city = 'Updated: <b>June 21, 2026</b>' + ''.join(f'<p>{label}<b>${v}</b><b>$9,999</b></p>' for label, v in zip(COST_FIELDS.values(), ('1,254', '663', '592', '454', '86.7')))
    assert parse_cost(city) == ('June 21, 2026', {'total': 1254, 'norent': 663, 'rent': 592, 'food': 454, 'transport': 86.7})


def selftest_alarm():
    """A source that stays unreadable raises an alarm on the third day and then once a week, until it can be read again."""
    said, day, before = [], lambda n: dt.date(2027, 3, 1) + dt.timedelta(days=n), dict(HEALTH)

    def run(n, broken, *failing, skip=()):
        HEALTH.clear()
        for source in ('ring', 'takvim', 'profil'):
            if source not in skip:
                with reading(source, say=said.append):
                    filled(source not in failing)
        return broken_sources(broken, day(n))
    try:
        broken, alarms = {}, []
        for n in range(13):   # the profiles fail on day 0 and are not read again until day 12, the calendar fails for one day
            broken, alarm = run(n, broken, 'ring', *['takvim'] * (n == 1), *['profil'] * (n in (0, 12)), skip=() if n in (0, 12) else ('profil',))
            alarms += [(n, a) for a in alarm]
        assert alarms == [(2, 'ring 3 gündür okunamıyor (boş geldi)'), (9, 'ring 10 gündür okunamıyor (boş geldi)'),
                          (12, 'profil 13 gündür okunamıyor (boş geldi)')], alarms
        assert broken == {'ring': ['2027-03-01', 'boş geldi', '2027-03-10'], 'profil': ['2027-03-01', 'boş geldi', '2027-03-13']}, broken
        assert run(13, broken) == ({}, []) and said[0] == 'ring okunamadı (boş geldi); eski liste korunuyor', said
        HEALTH.clear()
        unread('a', ValueError('iki\nsatır'))
        with reading('a'):   # a part of the source that works does not hide the part that failed
            pass
        assert HEALTH == {'a': 'iki satır'}
    finally:
        HEALTH.clear()
        HEALTH.update(before)
    old = os.environ.get('GITHUB_OUTPUT')
    try:
        with TemporaryDirectory() as tmp:
            os.environ['GITHUB_OUTPUT'] = str(Path(tmp) / 'out')
            raise_alarm([])
            assert not (Path(tmp) / 'out').exists()
            raise_alarm(['a 3 gündür okunamıyor (x)', 'b'])
            assert (Path(tmp) / 'out').read_text(encoding='utf-8') == 'alarm=a 3 gündür okunamıyor (x); b\n'
    finally:
        del os.environ['GITHUB_OUTPUT']
        if old is not None:
            os.environ['GITHUB_OUTPUT'] = old


def selftest_site_check():
    """How the check before publishing reads a rendered page (Chrome itself is not needed here)."""
    from site_check import MIN_SCHOOLS, pages, problem
    shown = lambda text, errors='': f'<html lang="tr"{errors}><body><main><div id="view">{text}</div></main><script>"yüklenemedi"</script></body></html>'
    long = '<p>Boş derslikler</p>' + '<i>oda</i> ' * 60
    assert problem('#/bos', shown(long), ['Boş derslikler']) == '' and problem('#/bos', shown(long), ['Ring']) == "sayfada 'Ring' yok"
    assert problem('#/bos', '', []) == 'sayfa açılmadı' and problem('#/bos', shown('kısa'), []) == 'sayfa boş'
    assert problem('#/bos', shown(long, ' data-errors="x &lt; y (app.js:3)"'), []) == 'kod hatası: x < y (app.js:3)'
    assert problem('#/yemek', shown(long + 'Menü şu an yüklenemedi.'), []) == 'bir veri dosyası açılmıyor'
    card, old = '<details class="uni" id="u">okul bilgisi</details>', '<details class="uni old">okul</details>'
    guide = lambda n: f'<html><div id="viewList">{card * n}{old * 90}</div><div id="viewEras">{card * 90}</div></html>'
    assert problem('veri/exchange.html', guide(MIN_SCHOOLS), []) == '' and problem('veri/exchange.html', guide(3), []) == 'listede 3 güncel okul var'
    term = lambda rows: {'people': ['A B', 'C D'], 'm': rows}   # the examples are in every semester that has class hours
    asked = pages({'terms': {'1': term([['X 1.01', '', 0, 'M', 1, 'ALH'], ['Y 1.01', '', 1, 'M', 1, 'NH 101']]), '2': term([['Y 1.02', '', 1, 'T', 1, '']]), '3': term([])}})
    assert [a for a in asked if a.count('/') == 2] == ['#/ders/Y%201', '#/hoca/C%20D', '#/derslik/NH%20101'], asked


def selftest_schedule():
    """The first scheduled run after DAILY_AT does the daily run, and one that breaks off leaves the files as they were."""
    at = lambda day, hour, minute=0: dt.datetime(2027, 3, day, hour, minute, tzinfo=ISTANBUL)
    due = lambda now, built=None, tried=None: daily_due({k: stamp(v) for k, v in (('built', built), ('tried', tried)) if v}, now)
    assert due(at(2, 7, 12), at(1, 7, 25)) and not due(at(2, 8), at(2, 7, 25))
    assert not due(at(2, 2, 47), at(1, 7, 25))       # the daily run of the 2nd is not due at night
    assert due(at(2, 2, 47), at(1, 6, 50))           # nothing came on the 1st after 07:10
    assert due(at(2, 19, 37), at(1, 7, 25)) and not due(at(2, 21), at(2, 19, 48)) and due(at(3, 7, 15), at(2, 19, 48))
    assert not due(at(2, 12), at(1, 7, 25), at(2, 10)) and due(at(3, 8), at(1, 7, 25), at(2, 10))
    assert due(at(2, 12))                            # no date at all: the first run
    # 1 March 2027 is the first Monday of the month, 8 March the next one.
    long = lambda now, weekly=None, staff=None: ' '.join(weekly_scans({k: stamp(v) for k, v in (('weekly', weekly), ('staff', staff)) if v}, now))
    week, month = '--syllabus --notes-all', '--syllabus --notes-all --offices'
    before = dt.datetime(2027, 2, 22, 9, tzinfo=ISTANBUL)
    assert long(at(1, 7), before, before) == '' and long(at(1, 7, 15), before, before) == month and long(at(1, 7, 15), before) == month
    assert long(at(4, 9), before, before) == month                  # Monday's run was dropped: Thursday makes up for it
    assert long(at(2, 9), at(1, 9), at(1, 9)) == '' and long(at(8, 9), at(1, 9), at(1, 9)) == week
    assert long(at(8, 9), at(1, 9), before) == month                # the profiles could not be read on the 1st
    assert long(at(28, 9), at(23, 9), at(4, 9)) == '' and long(at(29, 9), at(23, 9), at(4, 9)) == week
    crons = (Path(__file__).parent / '.github' / 'workflows' / 'refresh.yml').read_text(encoding='utf-8')
    assert f"cron: '{DAILY_AT.minute} {DAILY_AT.hour - 3} * * *'" in crons, 'refresh.yml ile DAILY_AT aynı saat değil'
    old = os.environ.pop('GITHUB_OUTPUT', None)
    try:
        with TemporaryDirectory() as tmp:
            path, note, out = Path(tmp) / 'index.html', Path(tmp) / 'veri' / 'x.json', Path(tmp) / 'out'
            note.parent.mkdir()
            os.environ['GITHUB_OUTPUT'] = str(out)
            calls = []

            def run(argv, broken):
                args = ' '.join(argv[1:])
                calls.append(args)
                if args in broken:
                    note.write_text('half', encoding='utf-8')
                    (note.parent / 'new.json').write_text('{}', encoding='utf-8')
                    path.write_text('half', encoding='utf-8')
                    raise KeyError('a\nb')

            def scheduled(now, *broken, check=lambda site, old: '', **options):
                calls.clear()
                with redirect_stderr(io.StringIO()):
                    scheduled_run(path, lambda argv: run(argv, broken), now, check, **options)
                return calls, read_data(path.read_text(encoding='utf-8'))[0]
            news, was = '--only-news --watch', {'built': stamp(at(1, 7, 25)), 'weekly': stamp(at(1, 7, 25)), 'staff': stamp(at(1, 7, 25))}
            path.write_text(OPEN + json.dumps(was) + CLOSE, encoding='utf-8')
            note.write_text('whole', encoding='utf-8')
            whole = lambda: note.read_text(encoding='utf-8') == 'whole' and [f.name for f in note.parent.iterdir()] == ['x.json']
            alarms = lambda: out.read_text(encoding='utf-8').splitlines()
            assert scheduled(at(2, 5)) == ([news], was) and scheduled(at(2, 10)) == ([''], was) and scheduled(at(8, 10)) == ([week], was)
            assert not out.exists()
            assert scheduled(at(8, 10), week) == ([week, ''], was) and whole()   # the weekly scans break off: a plain daily run follows
            assert len(alarms()) == 1 and alarms()[0].startswith('alarm=haftalık tarama yarıda kaldı (KeyError: '), alarms()
            assert scheduled(at(2, 10), '') == (['', news], {**was, 'tried': stamp(at(2, 10))}) and whole()
            assert len(alarms()) == 2 and alarms()[1].startswith('alarm=günlük tarama yarıda kaldı (KeyError: '), alarms()
            assert scheduled(at(2, 12))[0] == [news] and scheduled(at(3, 8))[0] == ['']
            assert scheduled(at(2, 12), daily=True)[0] == ['']   # started by hand: the daily run although it is not due
            # A run that ends well but breaks a page is taken back too; the next one down the line gets its chance.
            path.write_text(OPEN + json.dumps(was) + CLOSE, encoding='utf-8')
            out.unlink()

            def spoil(site, old):
                assert (old / 'veri' / 'x.json').read_text(encoding='utf-8') == 'whole'
                if calls[-1] in bad:
                    note.write_text('spoiled', encoding='utf-8')
                    raise RuntimeError('sayfa bozuk')
                return ''
            bad = ['']
            assert scheduled(at(2, 10), check=spoil) == (['', news], {**was, 'tried': stamp(at(2, 10))}) and whole() and 'günlük tarama yarıda kaldı (RuntimeError: sayfa bozuk)' in alarms()[0]
            bad = [news]   # the alarm of the two-hourly run comes once a day
            assert scheduled(at(2, 12), check=spoil)[1]['warned'] == stamp(at(2, 12)) and whole() and len(alarms()) == 2
            assert scheduled(at(2, 14), check=spoil)[1]['warned'] == stamp(at(2, 12)) and whole() and len(alarms()) == 2
            assert scheduled(at(3, 6), check=lambda site, old: 'Chrome yok')[1]['warned'] == stamp(at(2, 12)) and len(alarms()) == 2
            assert scheduled(at(3, 9), check=lambda site, old: 'Chrome yok')[1]['warned'] == stamp(at(3, 9)) and alarms()[2] == 'alarm=Chrome yok'
    finally:
        os.environ.pop('GITHUB_OUTPUT', None)
        if old is not None:
            os.environ['GITHUB_OUTPUT'] = old


if __name__ == '__main__':
    main()
