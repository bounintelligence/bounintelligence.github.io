// BOUN Intelligence: the site's interface code. index.html loads this file last. The data is in the
// <script id="bi-data"> block of index.html; the Erasmus guide is in veri/exchange.html (downloaded when its page opens).
'use strict';
// =====================================================================
// Constants
// =====================================================================
const DATA = JSON.parse(document.getElementById('bi-data').textContent || '{}');
DATA.terms ??= {};
DATA.offices ??= {};
const TERMS = Object.keys(DATA.terms);
// Past semesters (planner, Classrooms and Instructors pages): veri/donemler/<2019-2020-1>.json, downloaded when picked. Newest first.
const PAST = DATA.past ?? [];
// Schedules of the past semesters picked on the Classrooms and Instructors pages (downloaded when picked, kept as long as
// the page stays open).
const PASTD = {};
// Semester dates come from the academic calendar ("Derslerin başlaması", classes begin). termFrom: before this day nothing in the
// calendar belongs to the semester. Next year's calendar can be published after the fall class hours, so without a start date
// fall counts as started on 15 September.
const termFrom = t => { const y = +t.slice(0, 4); return { 1: `${y}-08-15`, 2: `${y + 1}-01-01`, 3: `${y + 1}-06-01` }[t.at(-1)]; };
function termStart(t) {
  const y = +t.slice(0, 4), s = t.at(-1), from = termFrom(t), until = { 1: `${y}-10-31`, 2: `${y + 1}-03-31`, 3: `${y + 1}-07-31` }[s];
  const re = s === '3' ? /^Yaz Öğretimi.*derslerinin başlaması/i : /^Derslerin başlaması/i;
  return Object.values(DATA.cal ?? {}).find(e => re.test(e[0]) && e[1] >= from && e[1] <= until)?.[1] ?? (s === '1' ? `${y}-09-15` : undefined);
}
// The semester on a date: the newest one whose class hours are published and whose classes have begun. E.g. if spring starts on
// 18 January, the site moves to spring that day.
function termOn(date) {
  const sch = TERMS.filter(t => DATA.terms[t].m.length).reverse();
  return sch.find(t => !(termStart(t) > date)) ?? sch.at(-1) ?? TERMS[0] ?? null;
}
let CUR_TERM = null;
const curTerm = () => CUR_TERM ??= termOn(isoIST());
// The semester that course pages and the planner open with: between two semesters the next fall or spring, as soon as its hours are
// published, because that is the one students are registering for.
const planTerm = () => {
  const next = TERMS.filter(t => t > curTerm() && !t.endsWith('-3') && DATA.terms[t].m.length).at(-1);
  return next && !classesOn(isoIST()).on ? next : curTerm();
};
// Warning for a date on which a semester's classes have started but registration has not published its hours yet, otherwise null.
const lateNote = (date, shown) => {
  const late = TERMS.find(t => !DATA.terms[t].m.length && termStart(t) <= date);
  return late ? h('span', { class: 'finalnote' }, `${termLong(late)} ders saatleri henüz yayımlanmadı, ${termLong(shown)} programı gösteriliyor`) : null;
};
// "2026/2027-1" -> "2026–27 Güz" (fall), "2025/2026-3" -> "2026 Yaz okulu" (summer school)
const termLong = t => t.endsWith('-3') ? `${t.slice(5, 9)} Yaz okulu` : `${t.slice(0, 4)}–${t.slice(7, 9)} ${TERM_NAME(t)}`;
const DAYS = [['M', 'Pazartesi', 'Pzt'], ['T', 'Salı', 'Sal'], ['W', 'Çarşamba', 'Çar'], ['Th', 'Perşembe', 'Per'], ['F', 'Cuma', 'Cum'], ['St', 'Cumartesi', 'Cmt']];
const DAYNAME = Object.fromEntries(DAYS.map(([k, l]) => [k, l]));
const DAYSHORT = Object.fromEntries(DAYS.map(([k, , s]) => [k, s]));
const OTHER = 'Diğer';
// Source: bogazici.edu.tr/tr/pages/derslik-kisaltmalari-ve-acilimlari/127 (taken from bos-derslik)
const BUILDINGS = {
  HH: ['Hamlin Hall (Eski Erkek Yurdu)', 'Güney'],
  'İB': ['Washburn Hall (İİBF)', 'Güney'],
  JF: ['John Freely Binası', 'Güney'],
  NB: ['Natuk Birkan Binası', 'Güney'],
  SH: ['Sloane Hall (Sosyoloji–Psikoloji)', 'Güney'],
  M: ['Perkins Hall (Mühendislik)', 'Güney'],
  TB: ['Anderson Hall (Fen-Edebiyat)', 'Güney'],
  'BİM': ['Bilgi İşlem', 'Güney'],
  VB: ['Veri Bilimi ve Yapay Zekâ Enstitüsü', 'Güney'],
  KYD: ['YADYOK II', 'Kuzey'],
  EF: ['Eğitim Fakültesi', 'Kuzey'],
  BM: ['Bilgisayar Mühendisliği', 'Kuzey'],
  ET: ['ETA-B Blok', 'Kuzey'],
  KB: ['Kare Blok (Fen ve Mühendislik)', 'Kuzey'],
  KP: ['Kuzey Park Binası', 'Kuzey'],
  NH: ['Yeni Bina', 'Kuzey'],
  YYD: ['YADYOK I', 'Kuzey'],
  HA: ['A Blok', 'Hisar'], HB: ['B Blok', 'Hisar'], HC: ['C Blok', 'Hisar'], HD: ['D Blok', 'Hisar'], HE: ['E Blok', 'Hisar'],
  GKM: ['Garanti Kültür Merkezi', 'Uçaksavar'],
  BME: ['Biyomedikal Mühendisliği Enstitüsü', 'Kandilli'],
  SA: ['YADYOK', 'Kilyos'],
};
const ROOM_NAMES = { ALH: 'Albert Long Hall', 'ATA SEM': 'Atatürk Enstitüsü', 'BEDİ ZİVER SEM': 'Kimya', 'KONF.ENST': 'Konfüçyüs Enstitüsü' };
// Campus of the "Diğer" (other) rooms, by the first word of the room name.
const OTHER_CAMPUS = { ALH: 'Güney', 'GÜNEY': 'Güney', 'HİSAR': 'Hisar', 'UÇAKSAVAR': 'Uçaksavar', ATA: 'Güney', 'MİTHAT': 'Güney', 'HÜLYA': 'Güney', SOC: 'Güney', KGYM: 'Güney', 'BEDİ': 'Kuzey' };
// Rooms that are written with another code but are in a known building.
const ALIASES = { VYKM: 'M', AYHAN: 'GKM', 'KONF.ENST': 'KB' };
const CAMPUS_ORDER = ['Güney', 'Kuzey', 'Hisar', 'Uçaksavar', 'Kandilli', 'Kilyos', OTHER];
// Hour + Turkish dative suffix: 12:00'ye, 16:00'ya …
const SUF = { 9: 'a', 10: 'a', 11: 'e', 12: 'ye', 13: 'e', 14: 'e', 15: 'e', 16: 'ya', 17: 'ye', 18: 'e', 19: 'a', 20: 'ye', 21: 'e', 22: 'ye', 23: 'e' };

// =====================================================================
// Helpers
// =====================================================================
const $ = (s, r = document) => r.querySelector(s);
const pad = n => String(n).padStart(2, '0');
const start = s => `${pad(8 + s)}:00`;
const end = s => `${pad(8 + s)}:50`;
const untilStart = s => `${start(s)}'${SUF[8 + s]} kadar`;
const collator = new Intl.Collator('tr', { numeric: true });
const fold = s => s.toLocaleUpperCase('tr').replace(/[ÇĞİÖŞÜÂÎÛ]/g, c => 'CGIOSUAIU'['ÇĞİÖŞÜÂÎÛ'.indexOf(c)]);
const squash = s => fold(s).replace(/[^A-Z0-9]/g, '');

// =====================================================================
// Search matching, shared by all search boxes (the guide in veri/exchange.html has a smaller one of its own)
// =====================================================================
// Words that mean the same in Turkish and English, one group between two bars. Course names are mostly English and announcements
// mostly Turkish: "muhasebe" finds Financial Accounting, "scholarship" finds "burs". "_" is a space. A word ending with "=" is
// only found as a whole word (veri= is not found in "verilen"), the others also with an ending (burs -> bursları).
const SAME_WORDS = `
  muhasebe accounting | istatistik statistic | pazarlama marketing | finans finansal finance financial | matematik mathematic math calculus
  | fizik physic | kimya chemistry chemical | biyoloji biology biological | psikoloji psychology | sosyoloji sociology
  | felsefe philosophy | tarih= tarihi= history historical | hukuk law legal | edebiyat literature literary | dilbilim linguistic
  | siyaset politika politic policy | ekonomi iktisat economic economy | mikroekonomi microeconomic | makroekonomi macroeconomic
  | ekonometri econometric | işletme business management | yönetim management administration managerial | girişimcilik entrepreneur
  | yazılım software | programlama programming | bilgisayar computer computing | algoritma algorithm | veritabanı database
  | veri= verileri= data | yapı= yapıları= structure structural | olasılık probability | cebir algebra | doğrusal lineer linear
  | diferansiyel differential | denklem equation | analiz analysis analytic | yapay artificial | zeka intelligence | makine machine mechanical
  | öğrenme learning | derin deep | elektrik electric | elektronik electronic | devre= devreler circuit | sinyal signal
  | işletim operating | sistem system | ağlar ağ= network | güvenlik security safety | mekanik mechanic | dinamik dynamic
  | akışkan fluid | ısı= heat thermal | termodinamik thermodynamic | malzeme material | tasarım design | optimizasyon optimization
  | yöneylem operations | üretim production manufacturing | tedarik supply | uluslararası international | ilişkiler relations
  | ticaret trade commerce | bankacılık banking | piyasa market | organik organic | genetik genetic | hücre cell | insan human
  | kaynakları resource | davranış behavior behaviour | iletişim communication | araştırma research | yöntem method
  | giriş introduction introductory | ileri= advanced | seminer seminar | proje project | staj internship traineeship | tez thesis
  | sanat art arts= | müzik music | sinema cinema film | fotoğraf photograph | tiyatro theatre theater drama | resim painting drawing
  | heykel sculpture | seramik ceramic | mimari architecture | arkeoloji archaeology | mantık logic | etik ethic | çocuk child
  | eğitim education training | öğretim teaching instruction | gelişim development | turizm tourism | otel hotel | çeviri translation
  | sözlü oral interpreting | ingilizce english | almanca german | fransızca french | ispanyolca spanish | italyanca italian
  | japonca japanese | çince chinese | rusça russian | korece korean | arapça arabic | farsça persian | yunanca greek
  | portekizce portuguese | osmanlı ottoman | türkçe turkish | çevre environment | iklim climate | enerji energy | deprem earthquake
  | inşaat construction civil | mühendislik engineering | endüstri industrial industry | toplum society | sosyal social
  | kültür culture cultural | cinsiyet gender | oyun game | karar decision | strateji strateg | vergi tax | yatırım investment
  | yüzme swimming | tenis tennis | futbol soccer football | sayısal numerical quantitative | modelleme model | bilim science
  | burs scholarship grant | hibe grant | yurt dorm housing | sınav exam | sonuç result | kayıt kaydı registration enrollment
  | başvuru application apply | tatil holiday break= | bayram holiday | kütüphane library | spor sport | yemek meal cafeteria
  | mezuniyet graduation commencement | değişim exchange | geçiş transfer | takvim calendar schedule | öğrenci student
  | personel staff | duyuru announcement | bahar spring | güz fall= autumn | yaz= summer | yarıyıl dönem semester term=
  | ders course lecture | not= notlar grade | ücret harç fee fees= tuition | yabancı foreign | hazırlık preparatory prep=
  | yeterlik yeterlilik proficiency | sağlık health medical | doktor hekim doctor physician | diş dental dentist | erişim access
  | kampüs campus | güney south | kuzey north | servis ring shuttle | ekleme add | bırakma drop | çekilme withdraw
  | itiraz objection appeal | mülakat interview | yedek waitlist | son_gün deadline | uzatım uzatıl uzatma extend extension
  | çap= çift_ana_dal çift_anadal double_major double | yan_dal yandal minor | lisansüstü graduate | doktora phd doctoral
  | yüksek_lisans master | kitap book | güncelleme update | bakım maintenance | etkinlik event | yarışma competition contest`
  .split('|').map(g => g.trim().split(/\s+/).map(w => ({ w: fold(w.replace('=', '')).replaceAll('_', ' '), whole: w.endsWith('=') })));
const spaced = s => ` ${fold(s).replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
// What a search looks in. topic: text that may also match by meaning; names: text that only matches as typed (people, codes).
function searchText(topic, names = '') {
  const t = spaced(topic), words = t + spaced(names).slice(1);
  return { words, topic: t, joined: words.replaceAll(' ', '') };
}
// The other forms of a typed word: without its ending (yurtlar -> yurt, sınavı -> sınav, exams -> exam) and the same word in the
// other language. Each is looked for at the start of a word; up to three letters only as a whole word (law, not lawn).
function otherForms(w) {
  const roots = [[/L[AE]R[A-Z]{0,4}$/, 3], [/S[IU]$/, 4], [/[IU]$/, 4], [/S$/, 4]].map(([end, min]) => [w.replace(end, ''), min])
    .filter(([r, min]) => r !== w && r.length >= min).map(([r]) => ({ w: r }));
  // The typed word may have an ending (sınavlarımız) or not be finished yet (muhas); a longer rest is another word (datastructures).
  const same = SAME_WORDS.filter(g => g.some(x => x.w === w || (x.w.length > 3 && w.startsWith(x.w) && w.length - x.w.length < 7) || (w.length > 3 && x.w.startsWith(w)))).flat();
  return [...roots, ...same].map(x => ` ${x.w}${x.whole || x.w.length < 4 ? ' ' : ''}`);
}
// The typed text, prepared once per search; null if nothing is typed. meaning: false = names, no other forms.
function searchQuery(text, meaning = true) {
  const words = spaced(text).trim().split(' ').filter(Boolean);
  if (!text.trim()) return null;
  return { words, joined: words.join(''), forms: meaning ? words.map(otherForms) : null };
}
// 2: every typed word is in the text (in any order), or the text contains them written together ("linearalgebra").
// 1: some words only match in another form. 0: no match.
function searchHit(q, text) {
  if (!q.words.length) return 0;
  if (q.words.every(w => text.words.includes(w)) || (q.joined.length > 5 && text.joined.includes(q.joined))) return 2;
  return q.forms && q.words.every((w, i) => text.words.includes(w) || q.forms[i].some(f => text.topic.includes(f))) ? 1 : 0;
}
// Boğaziçi Çim instructor page: the site builds the address from the name. Words are joined with hyphens, Turkish letters
// become plain ones, punctuation at the start or end of a word is dropped, a dot inside a word stays:
// "FAHRETTİN F. ÇAKIR" -> fahrettin-f-cakir, "A.KEREM UĞUZ" -> a.kerem-uguz. If the name has an unexpected character,
// the link goes to the site's instructor search.
const cimSlug = n => n.trim().split(/\s+/).map(w => fold(w).toLowerCase().replace(/^[^a-z0-9]+|[^a-z0-9]+$/g, '')).filter(Boolean).join('-');
const cimUrl = n => !n || /STAFF/.test(n) ? ''
  : /^[A-Za-zÇĞİÖŞÜÂÎÛçğıöşüâîû.\s-]+$/.test(n) ? `https://bogazicicim.com/teachers/${cimSlug(n)}`
  : `https://bogazicicim.com/teachers?q=${encodeURIComponent(n)}`;
// Instructor name + small "Çim" tag: both open the Çim page in a new tab.
const cimHTML = (n, esc) => { const u = cimUrl(n); return u ? `<a class="cimname" href="${esc(u)}" target="_blank" rel="noopener" title="Boğaziçi Çim'de ${esc(n)}">${esc(n)}<span class="cimtag">Çim</span></a>` : esc(n); };
// The instructor name goes to our instructor page, the green "Çim" tag next to it goes to Boğaziçi Çim
const cimLink = n => { const u = cimUrl(n); return u ? h('span', { class: 'pwho' }, h('a', { class: 'cimname', href: `#/hoca/${enc(n)}`, title: `${n} hoca sayfası` }, n), h('a', { class: 'cimtag', href: u, target: '_blank', rel: 'noopener', title: `Boğaziçi Çim'de ${n}` }, 'Çim')) : h('span', { class: 'muted' }, n); };
// Boğaziçi Çim course page: /courses/<CODE> (section and space are dropped: "CHEM 101.01" -> /courses/CHEM101).
// The code is not blue; it is a link with a dotted underline, like the instructor names.
const cimCourseUrl = code => `https://bogazicicim.com/courses/${encodeURIComponent(code.replace(/\.\d+$/, '').replace(/\s+/g, ''))}`;
const codeHTML = (code, esc) => `<a class="cimcode" href="${esc(cimCourseUrl(code))}" target="_blank" rel="noopener" title="Boğaziçi Çim'de ${esc(code.replace(/\.\d+$/, ''))}">${esc(code)}</a>`;
const codeLink = (text, code = text) => h('a', { class: 'cimcode', href: cimCourseUrl(code), target: '_blank', rel: 'noopener', title: `Boğaziçi Çim'de ${code.replace(/\.\d+$/, '')}` }, text);
// Planner: the course code goes to our course page and the instructor name to our instructor page (in a new tab, so the
// planner stays where it is); the green "Çim" tag next to the instructor goes straight to Boğaziçi Çim.
const plCodeHTML = (code, esc) => { const b = code.replace(/\.\d+$/, ''); return `<a class="cimcode" href="#/ders/${esc(enc(b))}" target="_blank" title="${esc(b)} ders sayfası (yeni sekmede)">${esc(code)}</a>`; };
const plPersonHTML = (n, esc) => {
  if (!n || /STAFF/.test(n)) return esc(n || 'STAFF');
  const u = cimUrl(n);
  return `<a class="cimname" href="#/hoca/${esc(enc(n))}" target="_blank" title="${esc(n)} hoca sayfası (yeni sekmede)">${esc(n)}</a>` +
    (u ? `<a class="cimtag" href="${esc(u)}" target="_blank" rel="noopener" title="Boğaziçi Çim'de ${esc(n)}">Çim</a>` : '');
};
const SYL_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h6"/></svg>';
// The section's quota page (registration): department quotas, class-year quotas, the surname restriction and the
// enrollment count at that moment. It changes often, so the data is not copied and we link to the live page.
// Registration only keeps the quotas of the newest semester: an older one's page is empty, or shows the new semester's numbers if
// the section is open again. So only the newest semester has the link.
const QUOTA_TERM = TERMS.filter(t => Object.keys(DATA.terms[t].courses).length).at(-1);
const quotaUrl = (id, term = state.term) => {
  const m = term === QUOTA_TERM && /^([A-Z]+)\s*(\w+)\.(\d+)$/.exec(id);
  return m ? `https://registration.bogazici.edu.tr/scripts/quotasearch.asp?abbr=${m[1]}&code=${m[2]}&section=${m[3]}&donem=${encodeURIComponent(term)}` : '';
};
const QUOTA_ICON = '<svg viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75"/></svg>';
const quotaHTML = (id, esc) => { const u = quotaUrl(id); return u ? `<a class="sylbtn" href="${esc(u)}" target="_blank" rel="noopener" title="Kontenjan, bölüm kısıtı ve o anki kayıt sayısı (registration). Dönem bitince registration bu sayfayı kaldırabiliyor.">${QUOTA_ICON}Kontenjan</a>` : ''; };
const quotaLink = (id, term) => { const u = quotaUrl(id, term); return u ? h('a', { class: 'sylbtn', href: u, target: '_blank', rel: 'noopener', title: 'Kontenjan, bölüm kısıtı ve o anki kayıt sayısı (registration). Dönem bitince registration bu sayfayı kaldırabiliyor.', html: QUOTA_ICON + 'Kontenjan' }) : null; };
const sylHTML = (u, esc) => u ? `<a class="sylbtn" href="${esc(u)}" target="_blank" rel="noopener" title="Hocanın yüklediği syllabus (yeni sekmede)">${SYL_ICON}Syllabus</a>` : '';
const sylLink = u => u ? h('a', { class: 'sylbtn', href: u, target: '_blank', rel: 'noopener', title: 'Hocanın yüklediği syllabus (yeni sekmede)', html: SYL_ICON + 'Syllabus' }) : null;

// ---- Past exams and lecture notes (bounot.com + noteknock.com.tr) ---------------------------
// Data: DATA.notes = { 'note/337/slug': [title, course code, instructor, date] } (Bounot; the scraper adds new ones daily).
//       DATA.noteknock = [[slug, title, price ('' = free), course code, exam type]] (NoteKnock; list collected by hand).
// A note is attached to the course picked for it on Bounot AND to every course code in its title
// (e.g. "MATH101 MT1 çıkmışları" [past exams]). Pool courses (havuz dersi) and department courses are not treated
// differently: every note that mentions a code appears on that course's page. Files are not downloaded, only linked.
const NOTE_ICON = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5M9 12l2 2 4-4"/></svg>';
const NOTE_CODE = /(?<![A-Z])([A-Z]{2,5}) ?-?(\d{3}|\d{2}[A-Z])(?![0-9])/g;
const pname = s => fold(s || '').replace(/\s+/g, ' ').trim();
const escH = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
let NOTES_BY = null;
function notesFor(code) {
  if (!NOTES_BY) {
    NOTES_BY = new Map();
    for (const [p, [t, dc, ho, dt]] of Object.entries(DATA.notes || {})) {
      const n = { url: 'https://www.bounot.com/' + p, t, ho, dt, src: 'Bounot' };
      const codes = new Set([squash(dc)]);
      for (const m of fold(t).matchAll(NOTE_CODE)) codes.add(m[1] + m[2]);
      for (const c of codes) { if (!NOTES_BY.has(c)) NOTES_BY.set(c, []); NOTES_BY.get(c).push(n); }
    }
    for (const [slug, t, price, dc, typ] of DATA.noteknock || []) {
      const n = { url: 'https://noteknock.com.tr/notes/' + slug, t, src: 'NoteKnock', price, typ };
      const codes = new Set([squash(dc)]);
      for (const m of fold(t).matchAll(NOTE_CODE)) codes.add(m[1] + m[2]);
      for (const c of codes) { if (!NOTES_BY.has(c)) NOTES_BY.set(c, []); NOTES_BY.get(c).push(n); }
    }
    for (const l of NOTES_BY.values()) l.sort((a, b) => collator.compare(a.t, b.t));
  }
  return NOTES_BY.get(squash(code)) ?? [];
}
const noteTip = n => `${n.t}${n.typ ? ` · ${n.typ}` : ''}${n.ho ? ` · ${titleCase(n.ho)}` : ''}${n.dt ? ` · ${n.dt}` : ''} — ${n.src}'ta açılır; indirmek için ${n.src} hesabı gerekir${n.price ? ` (ücretli: ${n.price})` : ''}`;
const noteSrcCount = l => [...groupBy(l, n => n.src)].map(([k, v]) => `${k} ${v.length}`).join(' · ');
const noteLinks = (list, hoca) => h('div', { class: 'notes' }, list.map(n => h('a', { class: 'notebtn', href: n.url, target: '_blank', rel: 'noopener', title: noteTip(n) },
  h('span', { html: NOTE_ICON, style: 'display:contents' }), h('span', { class: 't' }, n.t),
  hoca && n.ho && pname(n.ho) === pname(hoca) ? h('span', { class: 'mine' }, 'bu hoca') : null,
  h('span', { class: 'src' }, n.price ? `${n.src} · ${n.price}` : n.src))));
const NOTE_FOOT = "Başlıklar Bounot ve NoteKnock'a yüklendiği haliyle; havuz derslerinde tüm section'ların notları birlikte görünür. Açmak ve indirmek için o sitenin hesabı gerekir; fiyat yazanlar NoteKnock'ta ücretli.";
const noteBtnHTML = code => { const n = notesFor(code).length; return n ? `<button class="notebtn small" type="button" data-notes="${escH(code)}" title="${escH(code)}: ${n} çıkmış soru / ders notu (Bounot, NoteKnock)">${NOTE_ICON}Çıkmış sorular</button>` : ''; };
function openNotes(code) {
  const list = notesFor(code);
  const dlg = h('dialog', { class: 'notesdlg' },
    h('div', { class: 'dh' }, h('h2', null, `${code} · Çıkmış sorular ve ders notları`), h('button', { class: 'btn small', type: 'button', onclick: () => dlg.close() }, 'Kapat')),
    h('div', { class: 'db' }, h('p', { class: 'muted' }, `${list.length} dosya (${noteSrcCount(list)}). ${NOTE_FOOT}`), noteLinks(list), h('p', null, h('a', { href: `#/ders/${enc(code)}` , onclick: () => dlg.close() }, `${code} ders sayfası →`))));
  dlg.addEventListener('close', () => dlg.remove());
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });
  document.body.append(dlg); dlg.showModal();
}
// Planner cards are drawn with innerHTML, so we listen for the button in one place (in the capture phase).
document.addEventListener('click', e => { const b = e.target.closest?.('[data-notes]'); if (!b) return; e.preventDefault(); e.stopPropagation(); openNotes(b.dataset.notes); }, true);
const push = (map, k, v) => (map.get(k) ?? map.set(k, []).get(k)).push(v);
const groupBy = (arr, f) => arr.reduce((m, x) => (push(m, f(x), x), m), new Map());
// Joins consecutive hours of meetings sorted by day and hour into one row: { ...first meeting, a: first hour, b: last hour }.
// Only meetings with the same keyOf are joined, so parallel meetings at the same hour (a lab in two rooms) stay on separate rows.
function joinHours(sorted, keyOf) {
  const runs = [];
  for (const x of sorted) {
    const key = keyOf(x), run = runs.filter(r => r.key === key).at(-1);
    if (run && x.s - run.b <= 1) run.b = x.s;   // the next hour, or the same hour again
    else runs.push({ ...x, key, a: x.s, b: x.s });
  }
  return runs;
}
const enc = encodeURIComponent;
// DOM append does not flatten arrays and writes null as "null"; this wrapper handles both.
const add = (el, ...kids) => el.append(...kids.flat(Infinity).filter(k => k != null && k !== false));
function h(tag, props, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v == null || v === false) continue;
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (k === 'html') e.innerHTML = v;
    else e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat(Infinity)) if (k != null && k !== false) e.append(k instanceof Node ? k : String(k));
  return e;
}
// The number keypad of a phone has "," or "." depending on its region, and type="number" empties the box at the one it does not
// expect. GPA boxes are therefore text boxes with inputmode="decimal": both count as the decimal point, and the box shows a point.
const decimal = v => { const [a, ...b] = v.replace(/,/g, '.').replace(/[^0-9.]/g, '').split('.'); return b.length ? `${a}.${b.join('')}` : a; };
document.addEventListener('input', e => {
  const t = e.target;
  if (t.inputMode !== 'decimal' || decimal(t.value) === t.value) return;
  const at = decimal(t.value.slice(0, t.selectionStart)).length;
  t.value = decimal(t.value);
  t.setSelectionRange(at, at);
}, true);
const icon = (id, cls = 'i') => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('class', cls); s.innerHTML = `<use href="#${id}"/>`; return s; };

const code = r => (c => ALIASES[c] ?? c)(r.split(/[ \d]/)[0]);
const building = r => code(r) in BUILDINGS ? code(r) : OTHER;
const campusOf = r => BUILDINGS[code(r)]?.[1] ?? OTHER_CAMPUS[code(r)] ?? OTHER;
const roomLabel = r => ROOM_NAMES[r] ? `${r} · ${ROOM_NAMES[r]}` : r;
// A room is also found by its building's name and its campus ("hamlin hall", "güney kampüs").
const roomText = r => searchText(`${ROOM_NAMES[r] ?? ''} ${BUILDINGS[code(r)]?.[0] ?? ''} ${campusOf(r)} Kampüs`, r);
const baseCode = c => c.replace(/\.\d+$/, '');
// Titles come in CAPITALS. Lower-case them with the tr rules if they contain a Turkish letter, otherwise with the en rules
// (the I → ı / i problem).
const titleCase = (s, L = /[ÇĞİÖŞÜ]/.test(s) ? 'tr' : 'en') => { return s.toLocaleLowerCase(L).replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase(L))
  .replace(/(?<=\s)(Ve|Ile|İle|Of|And|In|For|To|The|On|At|With)\b/g, w => w === 'İle' ? 'ile' : w.toLowerCase())
  .replace(/\b(Ii|Iii|Iv|Vi|Vii|Viii)\b/g, w => w.toUpperCase()); };

// Slots in use: hours with no classes at all (e.g. 22:00) should not make the table bigger for nothing.
const USED = new Set(Object.values(DATA.terms).flatMap(t => t.m.map(m => m[4])));
const SLOTS = Array.from({ length: 14 }, (_, i) => i + 1).filter(s => USED.has(s));
if (!SLOTS.length) SLOTS.push(...Array.from({ length: 12 }, (_, i) => i + 1));

function nowIST() {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul', weekday: 'short', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' })
    .formatToParts(new Date()).map(x => [x.type, x.value]));
  const day = { Mon: 'M', Tue: 'T', Wed: 'W', Thu: 'Th', Fri: 'F', Sat: 'St' }[p.weekday] ?? null;
  const slot = +p.hour - 8;
  return { day, slot, time: `${pad(+p.hour)}:${pad(+p.minute)}`, live: !!day && slot >= 1 && slot <= 14 };
}

// =====================================================================
// Model: indexes built from the semester data (on first use)
// =====================================================================
const models = {};
function model(term = state.term) {
  if (models[term]) return models[term];
  const t = DATA.terms[term] ?? PASTD[term];
  // room -> "M3" -> [meeting]. Rooms that only the other current semester uses are here too: they exist and have no classes now.
  const at = new Map((DATA.terms[term] ? TERMS.flatMap(x => DATA.terms[x].rooms) : t.rooms).map(r => [r, new Map()]));
  const teach = new Map(), byCode = new Map(), sections = new Map(), taught = new Map(), deptOf = new Map();
  for (const [c, kind, p, d, s, rs] of t.m) {
    const mt = { code: c, kind, p, d, s, rooms: rs ? rs.split(', ') : [] };
    for (const r of mt.rooms) {
      if (!at.has(r)) at.set(r, new Map());
      push(at.get(r), d + s, mt);
    }
    if (p >= 0) push(teach, p, mt);
    push(byCode, c, mt);
  }
  for (const c of Object.keys(t.courses)) push(sections, baseCode(c), c);
  const addTaught = (p, b) => { if (p < 0) return; const l = taught.get(p) ?? taught.set(p, []).get(p); if (!l.includes(b)) l.push(b); };
  for (const [c, [, , , p]] of Object.entries(t.courses)) addTaught(p, baseCode(c));
  for (const m of t.m) addTaught(m[2], baseCode(m[0]));
  for (const [d, ps] of Object.entries(t.depts)) for (const p of ps) push(deptOf, p, d);
  const rooms = [...at.keys()].sort(collator.compare);
  return models[term] = {
    term, live: term === curTerm(),   // live: the current semester (only this one has the "şu an boş/derste" [free / in class right now] indicators)
    t, at, teach, byCode, sections, taught, deptOf, rooms,
    pidx: new Map(t.people.map((n, i) => [n, i])),
    scheduled: t.m.length > 0,
    busy: (r, d, s) => !!at.get(r)?.get(d + s)?.length,
    nextBusy(r, d, after) { for (let s = after + 1; s <= 14; s++) if (this.busy(r, d, s)) return s; return null; },
    nextFree(r, d, from) { for (let s = from; s <= 14; s++) if (!this.busy(r, d, s)) return s; return null; },
    index: null,
  };
}
// Courses are searched across all semesters together (a course missing in fall is still found through spring); each course
// carries the semesters it is offered in.
// Course names. The scraper has the full name of a course whose name registration shortens (DATA.names, from the program pages:
// "LANGUAGE DEVELOPMENT&LITERACY IN EARLY" -> Language Development and Literacy in Early Years). For the others, the usual short
// forms are written out and the missing spaces are added: "SP.TP.SPACE PROPULSION" -> Special Topics: Space Propulsion.
const NAME_CAPS = /\b(Ai|It|Eu|Em|Ms|Phd|Efl|Tefl|Etm|Mis|Its(?=\))|Gis|Gps|Gnss|Mri|Vlsi|Cbt|Emdr|Gpcr|Crispr|Rf|Ic|3d|B2b)\b/g;
function courseTitle(s) {
  if (/\p{Ll}{3}/u.test(s) && !/^\p{Lu}{4}/u.test(s)) return s;   // already a full name
  // An English name with a Turkish letter in it ("SELECTED TOPİCS İN ...", "... IN TÜRKİYE") is lower-cased with the English rules
  const english = /[ÇĞİÖŞÜ]/.test(s) && /(^|[^\p{L}])(OF|AND|[Iİ]N|THE|FOR|TO|WITH|SP|SEL|SPEC[Iİ]AL|SELECTED|\p{L}+(?:[Iİ]NG|'S))(?!\p{L})/u.test(s);
  if (english) s = s.replaceAll('İ', 'I');
  const topic = s.match(/^(SP|SEL)(?:ECIAL|ECTED|\.|(?= ))\s*(TO?P(?:ICS)?|ST(?:UD(?:IES)?)?)(?!\p{L})[.\s]*:?\s*(.*)$/u);
  if (topic) s = `${topic[1] === 'SP' ? 'SPECIAL' : 'SELECTED'} ${topic[2][0] === 'T' ? 'TOPICS' : 'STUDIES'}${/^((IN|ON|FOR|FROM|OF|[IVX]+|\d+)\b|[^\p{L}(]|$)/u.test(topic[3]) ? ' ' : ': '}${topic[3]}`.trim();
  s = s.replace(/(?<!\bR)\s*&\s*|\s*&\s*(?!R\b)/g, ' & ')   // but R&R
    .replace(/\s+([,;:])/g, '$1').replace(/([,;:)])(?=\p{L})/gu, '$1 ').replace(/(?<=\p{L}{2})\((?=\p{L}{2}|\p{L}-)/gu, ' (').replace(/\.(?=\p{L}{2})/gu, '. ');
  return titleCase(s, english ? 'en' : undefined)
    .replace(/: \p{Ll}|\.\p{Ll}(?!\p{L})/gu, m => m.toUpperCase()).replace(/(?<=\p{Ll} )(A|An|As|By|From)(?= \p{L})/gu, m => m.toLowerCase())
    .replace(NAME_CAPS, m => m === 'Phd' ? 'PhD' : m.toUpperCase()).replace(/\bR&r\b/g, 'R&R').replace(/\b([QF])mri\b/g, (m, a) => a.toLowerCase() + 'MRI');
}
// The names of a semester's sections, once when its data arrives; every page then shows them as they are.
function nameCourses(term) {
  const titles = new Map();   // the sections of a course mostly have the same name
  for (const [c, v] of Object.entries(term?.courses ?? {})) {
    const name = v[0];
    v[0] = DATA.names?.[baseCode(c)]?.[name] ?? titles.get(name) ?? titles.set(name, courseTitle(name)).get(name);
  }
  return term;
}
Object.values(DATA.terms).forEach(nameCourses);
// "Financial Management (A-J)": the surnames belong to the section, not to the course
const withoutGroup = name => name.replace(/\s*\(\p{Lu}{1,3}\s*-\s*\p{Lu}{1,3}\)$/u, '');

const TERM_NAME = t => ({ 1: 'Güz', 2: 'Bahar', 3: 'Yaz' })[String(t).at(-1)] ?? t;
let ALLC = null;
function allCourses() {
  if (ALLC) return ALLC;
  ALLC = new Map();
  for (const t of TERMS) for (const [c, v] of Object.entries(DATA.terms[t].courses)) {
    const b = baseCode(c), e = ALLC.get(b) ?? ALLC.set(b, { title: withoutGroup(v[0]), terms: [] }).get(b);
    if (!e.terms.includes(t)) e.terms.push(t);
  }
  return ALLC;
}
const termTags = terms => TERMS.length > 1 ? terms.map(t => h('span', { class: `termtag tt${String(t).at(-1)}`, title: t }, TERM_NAME(t))) : null;
// Redraws the search list when the archive arrives, but only if the text is still the same. Otherwise it would redraw once
// for every key pressed during the download.
const ifUnchanged = (input, draw) => { const typed = input.value; return () => { if (typed.trim() && input.value === typed) draw(); }; };
// The top search also finds instructors from past semesters: the archive (veri/hocalar.json) is downloaded on the first
// search, and the index is rebuilt when it arrives.
let HOCA_ARCH = null;
function loadHocaArch(then) {
  if (HOCA_ARCH) return;
  hocaFile().then(hf => { if (hf?.p) { HOCA_ARCH = hf; then(); } });
}
// The same for courses not offered this year (veri/dersindex.json: code -> [name, last semester it was offered;
// -1 = not offered since 2019-20, only in the catalog]).
let COURSE_ARCH = null;
const courseArchFile = () => veri('dersindex.json');
const archCourseSub = (ca, b) => { const [n, i] = ca.c[b];
  return `${courseTitle(n)} · ${i >= 0 ? `şu an açılmıyor · en son ${termLabel(ca.terms[i])}` : "katalogda var · 2019-20'den beri açılmadı"}`; };
function loadCourseArch(then) {
  if (COURSE_ARCH) return;
  courseArchFile().then(ca => { if (ca?.c) { COURSE_ARCH = ca; then(); } });
}
function searchIndex(m) {
  const arch = `${!!HOCA_ARCH?.p}${!!COURSE_ARCH?.c}`;
  if (m.index && m.indexArch === arch) return m.index;
  m.indexArch = arch;
  const e = [];
  for (const r of m.rooms) e.push({ type: 'Derslik', label: r, sub: ROOM_NAMES[r] ?? BUILDINGS[code(r)]?.[0] ?? campusOf(r), href: `#/derslik/${enc(r)}`, text: roomText(r) });
  m.t.people.forEach((n, i) => e.push({ type: 'Hoca', label: n, sub: (m.taught.get(i) ?? []).slice(0, 3).join(', ') || (DATA.offices[n] ? officeText(DATA.offices[n]) : (m.deptOf.get(i)?.[0] ?? '')), href: `#/hoca/${enc(n)}` }));
  if (HOCA_ARCH?.p) for (const n of Object.keys(HOCA_ARCH.p)) if (!m.pidx.has(n))
    e.push({ type: 'Hoca', label: n, sub: `Bu dönem ders vermiyor · en son ${lastTaught(HOCA_ARCH, n)}`, href: `#/hoca/${enc(n)}`, past: true });
  for (const [b, c] of allCourses()) e.push({ type: 'Ders', label: b, sub: c.title + (TERMS.length > 1 ? ` · ${c.terms.map(TERM_NAME).join(', ')}` : ''), href: `#/ders/${enc(b)}` });
  if (COURSE_ARCH?.c) { const ac = allCourses(); for (const b of Object.keys(COURSE_ARCH.c)) if (!ac.has(b))
    e.push({ type: 'Ders', label: b, sub: archCourseSub(COURSE_ARCH, b), href: `#/ders/${enc(b)}`, past: true }); }
  for (const x of e) {
    x.text ??= x.type === 'Hoca' ? searchText('', `${x.label} ${x.sub}`) : searchText(x.sub, x.label);
    x.fl = fold(x.label); x.sq = squash(x.label);
  }
  return m.index = e;
}
function search(q, m, limit = 6) {
  const f = fold(q.trim()), sq = squash(q), query = searchQuery(q);
  if (!query) return [];
  // "işletme" also finds the AD courses, after the direct matches and before the matches by meaning.
  const depts = new Set(deptsForQuery(q).map(([c]) => c)), hits = [];
  for (const x of searchIndex(m)) {
    const hit = sq.length > 2 && x.sq.includes(sq) ? 2 : searchHit(query, x.text), dept = x.type === 'Ders' && depts.has(x.label.split(' ')[0]);
    if (!hit && !dept) continue;
    const score = hit < 2 ? (dept ? 4 : 5) : x.fl === f || (sq && x.sq === sq) ? 0 : x.fl.startsWith(f) || (sq && x.sq.startsWith(sq)) ? 1
      : x.fl.split(' ').some(w => w.startsWith(query.words[0])) ? 2 : 3;
    hits.push([score, x]);
  }
  hits.sort((a, b) => a[0] - b[0] || !!a[1].past - !!b[1].past || collator.compare(a[1].label, b[1].label));
  const out = new Map();
  for (const [, x] of hits) { const l = out.get(x.type) ?? out.set(x.type, []).get(x.type); if (l.length < limit) l.push(x); }
  return ['Derslik', 'Hoca', 'Ders'].filter(t => out.has(t)).map(t => [t, out.get(t)]);
}

// =====================================================================
// State, routing, shell
// =====================================================================
// term: the current semester picked on the course page and in the planner. The top search and the upcoming finals always
// follow the semester we are in (curTerm), empty classrooms the semester of the selected day.
// plTerm: the past semester picked in the planner (if there is none, the planner shows state.term).
// rt: the semester picked on the Classrooms and Instructors pages (if there is none, the current one; reloading the page goes
// back to the current semester).
const state = { term: null, plTerm: null, rt: null };
let routeTok = 0;
// Pages in the phone's bottom bar (shown in ROUTES order).
const TAB_MAIN = ['bos', 'ders', 'yemek', 'takvim'];
const ROUTES = [['bos', 'Boş derslik', 'Boş'], ['derslik', 'Derslikler', 'Derslik'], ['hoca', 'Hocalar', 'Hoca'], ['ders', 'Dersler', 'Ders'], ['plan', 'Ders planlayıcı', 'Plan'], ['gno', 'GPA hesaplayıcı', 'GPA'], ['ring', 'Ring saatleri', 'Ring'], ['yemek', 'Yemek', 'Yemek'], ['takvim', 'Takvim ve duyurular', 'Takvim'], ['basvuru', 'ÇAP / Yan Dal / Yatay', 'ÇAP'], ['exchange', 'Erasmus/Exchange', 'Erasmus']];
function parseHash() {
  const [path, qs] = location.hash.replace(/^#\/?/, '').split('?');
  const [view, ...rest] = path.split('/');
  return { view: ROUTES.some(r => r[0] === view) ? view : 'bos', arg: rest.length ? decodeURIComponent(rest.join('/')) : '', q: new URLSearchParams(qs ?? '') };
}
function shell() {
  const mk = (cls) => ROUTES.map(([k, long, short]) => h('a', { href: `#/${k}`, 'data-k': k, title: long }, icon(`i-${k}`), h('span', { class: 'lbl' }, cls === 'tab' ? short : long)));
  // Left menu: all pages in order (Erasmus/Exchange last). The main menu has no BounÇim shortcut;
  // the Boğaziçi Çim links on the course and instructor pages are still there.
  $('#nav').replaceChildren(...mk('nav'));
  $('#navBottom').replaceChildren();
  // Phone: the four most used pages and "Tümü" (all) at the bottom; Tümü opens all pages as tiles.
  // People check the meals every day and the planner a few times a semester, so the planner is under Tümü.
  $('#tabbar').replaceChildren(...mk('tab').filter(a => TAB_MAIN.includes(a.dataset.k)),
    h('a', { href: '#', 'data-k': '__all', class: 'tabmore', onclick: e => { e.preventDefault(); openAllSheet(); } }, icon('i-grid'), h('span', { class: 'lbl' }, 'Tümü')));
  // Semester picker (only on the Classrooms and Instructors pages): the current semesters whose class hours are published,
  // and all past semesters.
  const rt = state.rt ?? curTerm(), sel = $('#terms');
  sel.replaceChildren(...[...TERMS.filter(t => DATA.terms[t].m.length).reverse(), ...PAST]
    .map(t => h('option', { value: t }, termLong(t) + (t === curTerm() ? ' · şu an' : ''))));
  sel.value = rt;
  sel.onchange = () => { state.rt = sel.value === curTerm() ? null : sel.value; route(); };
  // Bottom left: the date of the data, the name of the person who made the site and the GitHub link.
  const built = DATA.built ? new Date(DATA.built).toLocaleDateString('tr-TR', { day: 'numeric', month: 'long', year: 'numeric' }) : '—';
  $('#sideFoot').replaceChildren(h('div', null, `Veri: ${built}`), h('div', { class: 'madeby' }, 'Ömer Cem Batırel'),
    h('a', { class: 'howlink', href: 'https://github.com/bounintelligence/bounintelligence.github.io', target: '_blank', rel: 'noopener' }, 'GitHub reposu ↗'));
}
function openAllSheet() {
  document.querySelector('.allsheet')?.remove();
  const cur = parseHash().view;
  const sheet = h('div', { class: 'allsheet', role: 'dialog', 'aria-label': 'Bütün sayfalar', onclick: e => { if (e.target === sheet) sheet.remove(); } },
    h('div', { class: 'allpanel' },
      h('div', { class: 'allhead' }, h('b', null, 'BOUN Intelligence'), h('button', { class: 'btn small', type: 'button', onclick: () => sheet.remove() }, 'Kapat')),
      h('div', { class: 'alltiles' }, ROUTES.map(([k, long]) => h('a', { href: `#/${k}`, class: k === cur ? 'on' : null, onclick: () => sheet.remove() }, icon(`i-${k}`), h('span', null, long)))),
      canAddApp() ? h('button', { class: 'btn alladd', type: 'button', onclick: () => { sheet.remove(); addApp(); } }, 'Telefonuna uygulama olarak ekle') : null));
  document.body.append(sheet);
}
function route() {
  const r = parseHash(), tok = ++routeTok;
  document.querySelector('.allsheet')?.remove();
  for (const a of document.querySelectorAll('#nav a, #navBottom a, #tabbar a'))
    if (a.dataset.k === r.view) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  // On a page that is not in the bottom bar, "Tümü" looks selected.
  const more = document.querySelector('#tabbar .tabmore');
  if (more && !TAB_MAIN.includes(r.view)) more.setAttribute('aria-current', 'page');
  // The general search at the top is only on the empty classroom, classroom, instructor, course and calendar pages. The planner,
  // the guide and the other pages hide it.
  $('#omni').hidden = !['bos', 'derslik', 'hoca', 'ders', 'takvim'].includes(r.view);
  document.querySelector('.top .xstatus')?.remove();   // only on the guide, see renderExchange
  $('#backBtn').hidden = !(IS_APP && r.arg);
  drawAppTip(r.view);
  document.documentElement.classList.toggle('planpage', r.view === 'plan');
  // Semester choice only on the Classrooms and Instructors pages. Boş derslik (empty classrooms) uses the semester
  // of the selected day; the course page has its own choice.
  $('#terms').style.display = ['derslik', 'hoca'].includes(r.view) ? '' : 'none';
  pageSearch = null;
  q.placeholder = r.view === 'takvim' ? 'Duyuru ya da takvimde ara…  (burs, kayıt, final, yurt)' : Q_PH;
  const view = $('#view');
  plListeners.abort();
  view.replaceChildren();
  q.value = '';
  closePop();
  // The title is written first, so it is also right while a past semester is downloading. Pages with their own title (Yemek,
  // Takvim…) overwrite it.
  const title = r.view === 'plan' ? 'Ders planlayıcı' : r.arg;
  document.title = `${title ? title + ' · ' : ''}BOUN Intelligence`;
  if (r.view === 'exchange') return renderExchange(view);
  if (r.view === 'takvim') return renderCalendar(view);
  if (r.view === 'ring') return renderRing(view);
  if (r.view === 'yemek') return renderYemek(view);
  if (r.view === 'gno') return renderGpa(view);
  if (r.view === 'basvuru') return renderApply(view);
  if (!state.term) return view.append(emptyState('Veri yok', 'Bu dosyada henüz veri yok. Depodaki how-it-works.md dosyasındaki adımlarla doldurabilirsin.'));
  if (r.view === 'plan' && state.plTerm) {
    const t = state.plTerm;
    view.append(emptyState(`${t} yükleniyor…`, 'Geçmiş dönemin ders saatleri ve derslikleri iniyor.'));
    pastTerm(t).then(d => {
      if (tok !== routeTok) return;
      view.replaceChildren();
      if (d) return renderPlanner(view, r.arg, r.q, { t: d });
      state.plTerm = null;
      view.append(emptyState(`${t} yüklenemedi`, 'Bağlantını kontrol edip tekrar dene.', h('button', { class: 'btn', type: 'button', onclick: route }, 'Güncel döneme dön')));
    });
    return;
  }
  const rt = state.rt ?? curTerm();
  if ((r.view === 'derslik' || r.view === 'hoca') && !DATA.terms[rt] && !PASTD[rt]) {
    view.append(emptyState(`${termLong(rt)} yükleniyor…`, 'Geçmiş dönemin programı iniyor.'));
    pastTerm(rt).then(d => {
      if (tok !== routeTok) return;
      if (d) { PASTD[rt] = d; return route(); }
      state.rt = null; shell();
      view.replaceChildren(emptyState(`${termLong(rt)} yüklenemedi`, 'Bağlantını kontrol edip tekrar dene.', h('button', { class: 'btn', type: 'button', onclick: route }, 'Şu anki döneme dön')));
    });
    return;
  }
  const m = r.view === 'bos' ? model(curTerm()) : r.view === 'derslik' || r.view === 'hoca' ? model(rt) : model();
  if (m.live && ['derslik', 'hoca'].includes(r.view)) add(view, lateNote(isoIST(), m.term));
  ({ bos: renderFree, derslik: renderRoom, hoca: renderTeacher, ders: renderCourse, plan: renderPlanner })[r.view](view, r.arg, r.q, m);
}
const emptyState = (title, text, extra) => h('div', { class: 'empty-state fade' }, h('b', null, title), h('p', null, text), extra);
// replaceState is forbidden in some embedded viewers; if it fails, carry on without updating the address bar.
const go = (hash, replace = false) => { if (!replace) return void (location.hash = hash); try { history.replaceState(null, '', hash); } catch {} };

// ---------- Search box ----------
let popSel = 0;
const q = $('#q'), pop = $('#pop');
// Some pages use the search bar at the top for their own search (Calendar: announcement and calendar search).
// That page sets pageSearch; route() resets it on every page change.
let pageSearch = null;
const Q_PH = q.placeholder;
function closePop() { pop.hidden = true; }
function renderPop() {
  if (pageSearch) { closePop(); return pageSearch(q.value); }
  const groups = state.term ? search(q.value, model(curTerm())) : [];
  pop.replaceChildren();
  if (!q.value.trim()) return closePop();
  if (!groups.length) pop.append(h('div', { class: 'empty' }, `"${q.value.trim()}" için sonuç yok.`));
  let i = 0;
  for (const [type, items] of groups) {
    pop.append(h('h6', null, type));
    for (const x of items) pop.append(h('a', { href: x.href, class: i++ === popSel ? 'on' : '', onclick: () => { q.value = ''; q.blur(); } }, h('b', null, x.label), h('span', null, x.sub)));
  }
  pop.hidden = false;
}
// The archives are only requested on a user action. If renderPop did it, an archive that arrives would redraw the list and
// the other one that failed would be requested again.
function runSearch() {
  if (q.value.trim() && !pageSearch) {
    const redraw = ifUnchanged(q, renderPop);
    loadHocaArch(redraw); loadCourseArch(redraw);
  }
  renderPop();
}
q.addEventListener('input', () => { popSel = 0; runSearch(); });
q.addEventListener('focus', () => q.value && runSearch());
q.addEventListener('keydown', e => {
  const links = [...pop.querySelectorAll('a')];
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    popSel = (popSel + (e.key === 'ArrowDown' ? 1 : -1) + links.length) % Math.max(links.length, 1);
    links.forEach((a, i) => a.classList.toggle('on', i === popSel));
    links[popSel]?.scrollIntoView({ block: 'nearest' });
  } else if (e.key === 'Enter' && links[popSel]) {
    location.hash = links[popSel].getAttribute('href'); q.value = ''; q.blur(); closePop();
  } else if (e.key === 'Escape') { q.value = ''; q.blur(); closePop(); pageSearch?.(''); }
});
document.addEventListener('click', e => { if (!$('#omni').contains(e.target)) closePop(); });
document.addEventListener('keydown', e => {
  if ($('#omni').hidden) return;
  if ((e.key === '/' && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) || (e.key === 'k' && (e.metaKey || e.ctrlKey))) { e.preventDefault(); q.focus(); q.select(); }
});
$('#theme').addEventListener('click', () => {
  const t = document.documentElement.dataset.theme === 'dark' ? 'light' : 'dark';
  document.documentElement.dataset.theme = t;
  store.set('bi-theme', t);
  syncAppColor();
  document.querySelector('.xframe')?.contentWindow?.postMessage({ biTheme: t }, '*');
});

// =====================================================================
// The site as an app on the phone (name and icons: manifest.webmanifest, opening without internet: sw.js)
// =====================================================================
// Android gives us an event that opens its own "install" window. iPhone has no such thing, so there we show the steps.
const IS_APP = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const IS_PHONE = matchMedia('(max-width: 900px) and (pointer: coarse)').matches;
const IS_IOS = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
let installEvent = null;
const canAddApp = () => !IS_APP && IS_PHONE && (IS_IOS || !!installEvent);
async function addApp() {
  if (!installEvent) return openIosSteps();
  const e = installEvent;
  installEvent = null;   // the browser accepts it only once
  e.prompt();
  await e.userChoice;
  drawAppTip();
}
function openIosSteps() {
  const close = () => sheet.remove(), share = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3M8 7l4-4 4 4M6 11H5v10h14V11h-1"/></svg>';
  const sheet = h('div', { class: 'allsheet', role: 'dialog', 'aria-label': 'Ana ekrana ekle', onclick: e => { if (e.target === sheet) close(); } },
    h('div', { class: 'allpanel' },
      h('div', { class: 'allhead' }, h('b', null, 'Ana ekrana ekle'), h('button', { class: 'btn small', type: 'button', onclick: close }, 'Kapat')),
      h('ol', { class: 'appsteps' },
        /Safari\//.test(navigator.userAgent) ? null : h('li', null, 'Bu sayfayı başka bir uygulamanın içinde açmışsın. Önce Safari\'de aç.'),
        h('li', { html: `Paylaş düğmesine ${share} bas. Göremiyorsan önce ⋯ menüsünü aç.` }),
        h('li', null, 'Listeden "Ana Ekrana Ekle"yi seç.'),
        h('li', null, 'Sağ üstteki "Ekle"ye bas.')),
      h('p', { class: 'appnote' }, 'Uygulama, tarayıcıdaki kayıtlarını görmez. Ders planını ve transkriptini orada bir kez yeniden girmen gerekir.')));
  document.body.append(sheet);
}
// The card on the first page, until it is closed once. After that the button stays in the "Tümü" menu.
function drawAppTip(view = parseHash().view) {
  const tip = $('#appTip');
  tip.hidden = !(view === 'bos' && canAddApp() && !store.get('bi-app-tip'));
  if (tip.hidden || tip.childNodes.length) return;
  tip.append(h('img', { src: 'img/app-192.png', alt: '' }), h('b', null, 'Telefonuna uygulama olarak ekle'),
    h('button', { class: 'btn small', type: 'button', onclick: addApp }, 'Ekle'),
    h('button', { class: 'x', type: 'button', 'aria-label': 'Kapat', onclick: () => { store.set('bi-app-tip', '1'); tip.hidden = true; } }, '×'));
}
addEventListener('beforeinstallprompt', e => {
  if (!IS_PHONE) return;
  e.preventDefault(); installEvent = e; drawAppTip();
});
addEventListener('appinstalled', () => { installEvent = null; drawAppTip(); });
$('#backBtn').addEventListener('click', () => { if (history.length > 1) history.back(); else location.hash = `#/${parseHash().view}`; });
// In the app the phone's status bar has the color of the page.
function syncAppColor() {
  if (!IS_APP) return;
  const meta = $('meta[name="theme-color"]') ?? document.head.appendChild(h('meta', { name: 'theme-color' }));
  meta.content = getComputedStyle(document.documentElement).getPropertyValue('--bg').trim();
}
// The note at the top: the saved copy is open (sw.js marks it with data-saved), or the app was in the background and the site has
// been updated since. Both are checked again when the app comes back to the screen or the connection returns.
const IS_SAVED = document.documentElement.hasAttribute('data-saved');
const appBar = (text, reload) => { const bar = $('#appBar'); bar.replaceChildren(text, reload ? h('button', { class: 'btn small', type: 'button', onclick: () => location.reload() }, 'Yenile') : ''); bar.hidden = false; };
const openedVersion = Date.parse(document.lastModified);
async function checkSite() {
  const res = await fetch('./', { method: 'HEAD', cache: 'no-store' }).catch(() => null);
  if (!res?.ok) return;
  if (IS_SAVED) appBar('İnternet geldi, güncel hali hazır.', true);
  else if (Date.parse(res.headers.get('last-modified')) > openedVersion + 1000) appBar('Site güncellendi.', true);
}
function watchSite() {
  const openedOn = isoIST();
  let hiddenAt = 0;
  if (IS_SAVED) {
    const at = DATA.built ? new Date(DATA.built).toLocaleString('tr-TR', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' }) : '';
    appBar(`Siteye ulaşılamadı, kayıtlı hali açıldı.${at ? ` Son güncelleme: ${at}` : ''}`, false);
    addEventListener('online', checkSite);
    setTimeout(checkSite, 3000);   // the connection may only have been slow
  }
  if (!IS_APP && !IS_SAVED) return;
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    // The phone keeps the app open for days: on another day it starts again, so that "today" is right.
    if (IS_APP && openedOn !== isoIST()) return location.reload();
    if (IS_SAVED || Date.now() - hiddenAt > 30 * 6e4) checkSite();
  });
}
try {
  if (/^http/.test(location.protocol)) navigator.serviceWorker?.register('sw.js').catch(() => {});
  if (IS_APP) navigator.storage?.persist?.().catch(() => {});   // ask the browser not to clear the saved plan and grades
} catch {}   // embedded viewers forbid both

// =====================================================================
// Left menu width (drag its edge) and full screen (focus) mode
// =====================================================================
const appEl = document.querySelector('.app');
let lastSide = 244;
function setSide(w, persist = true) {
  w = w < 56 ? 0 : w < 150 ? 72 : Math.min(380, Math.round(w)); // <56: hide, <150: icons only
  appEl.style.setProperty('--side-w', `${w}px`);
  appEl.classList.toggle('side-mini', w === 72);
  appEl.classList.toggle('side-hidden', w === 0);
  if (w >= 150) lastSide = w;
  if (persist) store.set('bi-side', String(w));
}
{
  const saved = store.get('bi-side');
  setSide(saved === null ? 244 : +saved, false);
  const grip = $('#sideGrip');
  grip.addEventListener('pointerdown', e => {
    e.preventDefault();
    const x0 = e.clientX, w0 = $('.side').getBoundingClientRect().width;
    grip.setPointerCapture(e.pointerId); grip.classList.add('drag'); document.body.classList.add('dragging');
    const move = ev => setSide(w0 + ev.clientX - x0, false);
    const up = ev => {
      grip.removeEventListener('pointermove', move); grip.removeEventListener('pointerup', up); grip.removeEventListener('pointercancel', up);
      grip.classList.remove('drag'); document.body.classList.remove('dragging');
      setSide(w0 + ev.clientX - x0);
    };
    grip.addEventListener('pointermove', move); grip.addEventListener('pointerup', up); grip.addEventListener('pointercancel', up);
  });
  grip.addEventListener('dblclick', () => setSide(0));
  $('#sideOpen').addEventListener('click', () => setSide(lastSide));
}
const isFocus = () => document.documentElement.classList.contains('focus');
function syncFocusButtons() {
  const on = isFocus();
  $('#focusExit').hidden = !on;
  document.querySelectorAll('#pl-focus').forEach(b => { b.querySelector('use').setAttribute('href', on ? '#i-shrink' : '#i-expand'); b.querySelector('span').textContent = on ? 'Tam ekrandan çık' : 'Tam ekran'; });
}
function setFocus(on) {
  document.documentElement.classList.toggle('focus', on);
  syncFocusButtons();
  // The browser's own full screen is tried too; if it is not allowed (e.g. in an embedded preview), only focus mode remains.
  try {
    if (on && !document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
    if (!on && document.fullscreenElement) document.exitFullscreen?.().catch(() => {});
  } catch {}
}
$('#focusBtn').addEventListener('click', () => setFocus(true));
$('#focusExit').addEventListener('click', () => setFocus(false));
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && isFocus()) setFocus(false); });
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && isFocus() && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) setFocus(false);
});

// =====================================================================
// View: Empty classrooms (by hour)
// =====================================================================
function renderFree(view, _arg, qs, m) {
  // Filters: DAY, CAMPUS, START, END. One day is selected (tapping another day moves the selection there, the hours stay).
  // Every choice updates the results at once (no button, the page does not scroll). If the end is set before the start, the
  // start is moved back to it. On phones the results are below the filters, so the bottom of the filters has a
  // "183 boş derslik ↓" (183 empty classrooms) line: the number changes with every choice, and tapping it goes down to the
  // results.
  const now = nowIST();
  const clampSlot = s => SLOTS.includes(s) ? s : s < SLOTS[0] ? SLOTS[0] : s > SLOTS.at(-1) ? SLOTS.at(-1) : SLOTS.find(x => x > s);
  const present = CAMPUS_ORDER.filter(c => m.rooms.some(r => campusOf(r) === c));
  const dayOrder = d => DAYS.findIndex(x => x[0] === d);
  // URL: ?s=T-8-8_W-6-6 (day-start-end). Old ?g=&a=&b= links still open too.
  let sel = (qs.get('s') ?? '').split('_').map(x => x.split('-')).filter(([d, a, b]) => DAYNAME[d] && +a && +b)
    .map(([d, a, b]) => { const A = clampSlot(+a); return { d, a: A, b: Math.max(A, clampSlot(+b)) }; });
  if (!sel.length) {
    const d = DAYNAME[qs.get('g')] ? qs.get('g') : now.day ?? 'M', A = clampSlot(+qs.get('a') || now.slot);
    sel = [{ d, a: A, b: Math.max(A, clampSlot(+qs.get('b') || A)) }];
  }
  sel = sel.slice(0, 1); // old links with several days open with the first day
  const st = { sel, act: sel[0].d, k: qs.get('k') ? qs.get('k').split(',').filter(c => present.includes(c)) : present };
  const cur = () => st.sel.find(x => x.d === st.act);
  const sorted = () => [...st.sel].sort((x, y) => dayOrder(x.d) - dayOrder(y.d));

  const press = (box, on) => { for (const b of box.children) b.setAttribute('aria-pressed', String(on(b.dataset.v))); };
  const days = h('div', { class: 'rpills rdays', role: 'group', 'aria-label': 'Gün' },
    DAYS.map(([k, , short]) => h('button', { type: 'button', 'data-v': k, onclick: () => pickDay(k) }, short)));
  const camps = h('div', { class: 'rpills rcampus', role: 'group', 'aria-label': 'Kampüs' },
    present.map(c => h('button', { type: 'button', 'data-v': c, onclick: () => {
      st.k = st.k.includes(c) ? st.k.filter(x => x !== c) : [...st.k, c];
      press(camps, v => st.k.includes(v));
      show();
    } }, c)));
  const fromSel = h('select', { id: 'from' }, SLOTS.map(s => h('option', { value: s }, start(s))));
  const toSel = h('select', { id: 'to' }, SLOTS.map(s => h('option', { value: s }, end(s))));
  fromSel.onchange = () => { const c = cur(); c.a = +fromSel.value; if (c.b < c.a) c.b = c.a; show(); };
  toSel.onchange = () => { const c = cur(); c.b = +toSel.value; if (c.a > c.b) c.a = c.b; show(); };
  const selLine = h('div', { class: 'rsel' });
  const jump = h('button', { class: 'rjump', type: 'button', onclick: () => count.scrollIntoView({ behavior: 'smooth', block: 'start' }) });

  // Single day: the tapped day is selected, the hour range stays the same.
  function pickDay(d) {
    const c = cur();
    st.sel = [{ d, a: c.a, b: c.b }]; st.act = d;
    show();
  }
  function drawDays() {
    for (const b of days.children) {
      const on = st.sel.some(x => x.d === b.dataset.v);
      b.setAttribute('aria-pressed', String(on));
      b.classList.toggle('act', on && st.sel.length > 1 && b.dataset.v === st.act);
    }
    const c = cur();
    fromSel.value = c.a; toSel.value = c.b;
    selLine.replaceChildren();
  }
  const card = h('section', { class: 'ref ref-hero rfree' },
    h('h1', null, 'Boş derslikler'),
    h('nav', { class: 'rpills rmode', 'aria-label': 'Arama türü' },
      [['bos', 'Saate göre', 'Saat'], ['derslik', 'Dersliğe göre', 'Derslik']].map(([k, lg, sm]) =>
        h('a', { href: `#/${k}`, 'aria-current': k === 'bos' ? 'page' : null }, h('span', { class: 'lg' }, lg), h('span', { class: 'sm' }, sm)))),
    h('span', { class: 'rlegend' }, 'GÜN'), days,
    h('span', { class: 'rlegend', style: 'margin-top:1.5rem' }, 'KAMPÜS'), camps,
    h('div', { class: 'rrow' },
      h('div', { class: 'rfield' }, h('label', { class: 'rlegend', for: 'from' }, 'BAŞLANGIÇ'), fromSel),
      h('div', { class: 'rfield' }, h('label', { class: 'rlegend', for: 'to' }, 'BİTİŞ'), toSel)),
    selLine, jump);
  const count = h('p', { class: 'count', 'aria-live': 'polite' });
  const results = h('div', { class: 'grid-cards' });
  add(view, card, count, results);

  function show() {
    if (!st.k.length) st.k = [...present];
    press(camps, v => st.k.includes(v));
    drawDays();
    const list = sorted();
    const slots = list.flatMap(x => Array.from({ length: x.b - x.a + 1 }, (_, i) => [x.d, x.a + i]));
    const one = list.length === 1 ? list[0] : null;
    // Finals week: if there are finals on the selected day's first date after today, rooms with an exam count as busy in those
    // slots.
    const fdate = one ? dateForDay(one.d) : null, fOn = fdate ? finalsOn(fdate) : new Map();
    // Outside the class period (finals week, holidays) the normal class schedule does not count as busy; only the final exam
    // schedule counts.
    const ses = fdate ? classesOn(fdate) : { on: true, why: '' };
    // The schedule of the semester in session on that date: on the weekend before classes begin, Monday is already the new one.
    const sch = model(fdate ? termOn(fdate) : curTerm());
    const regBusy = (r, d, s) => ses.on && sch.busy(r, d, s);
    const inFinal = r => fOn.size && slots.some(([, s]) => finalAt(fdate, r, s));
    const nextFinal = (r, after) => { for (let s = after + 1; s <= 14; s++) if (finalAt(fdate, r, s)) return s; return null; };
    const camp = sch.rooms.filter(r => st.k.includes(campusOf(r)) && slots.every(([d, s]) => !regBusy(r, d, s)));
    const byFinal = camp.filter(inFinal).length;
    const free = camp.filter(r => !inFinal(r))
      .map(r => { if (!one) return { r }; const a = ses.on ? sch.nextBusy(r, one.d, one.b) : null, b = fOn.size ? nextFinal(r, one.b) : null; return { r, until: a && b ? Math.min(a, b) : a || b }; });
    const groups = [...groupBy(free, x => building(x.r))].sort(([x], [y]) => (x === OTHER) - (y === OTHER) || collator.compare(x, y));
    const isNow = one && now.live && one.d === now.day && one.a === one.b && one.a === clampSlot(now.slot);
    const when = list.map(x => `${one ? DAYNAME[x.d] : DAYSHORT[x.d]} ${start(x.a)}–${end(x.b)}`).join(' + ');
    const late = ses.on && fdate ? lateNote(fdate, sch.term) : null;
    count.replaceChildren(`${when}${isNow ? ' (şu an)' : ''} için `, h('b', null, `${free.length} boş derslik`),
      free.length ? (one ? ' · oda yanındaki saat, dolacağı ilk saat' : ' · hepsi seçili tüm saatlerde boş') : '',
      !ses.on ? h('span', { class: 'finalnote' }, ` · ${fmtISO(fdate)}: ${ses.why}, normal ders programı sayılmıyor`) : '',
      fOn.size ? h('span', { class: 'finalnote' }, ` · final programı dahil: ${byFinal} derslik o saatlerde sınavda`) : '',
      ...(late ? [' · ', late] : []));
    results.replaceChildren(...groups.map(([bld, rooms]) => {
      rooms.sort((x, y) => collator.compare(x.r, y.r));
      const info = BUILDINGS[bld];
      return h('article', { class: 'card bld fade' },
        h('div', { class: 'head' }, h('span', { class: 'badge', 'data-c': bld === OTHER ? OTHER : info[1] }, bld === OTHER ? '…' : bld),
          h('div', null, h('b', null, bld === OTHER ? 'Diğer derslikler' : info[0]), h('small', null, bld === OTHER ? 'Bina kodu tanınmayan odalar' : `${info[1]} Kampüs`)),
          h('span', { class: 'n' }, rooms.length)),
        h('div', { class: 'rooms' }, rooms.map(({ r, until }) => h('a', {
          class: 'room', href: `#/derslik/${enc(r)}`,
          title: !one ? `${roomLabel(r)}: ${when} boş` : until ? `${roomLabel(r)}: ${untilStart(until)} boş` : `${roomLabel(r)}: gün sonuna kadar boş`,
        }, roomLabel(r), one ? h('em', null, until ? `→${start(until)}` : '→ akşam') : null))));
    }));
    if (!free.length) results.replaceChildren(emptyState(one ? 'Bu aralıkta boş derslik yok' : 'Seçili saatlerin hepsinde boş derslik yok',
      one ? 'Aralığı daraltmayı ya da başka kampüs seçmeyi dene.' : 'Bir günü çıkarmayı, aralığı daraltmayı ya da başka kampüs seçmeyi dene.'));
    const p = new URLSearchParams({ s: list.map(x => `${x.d}-${x.a}-${x.b}`).join('_') });
    if (st.k.length !== present.length) p.set('k', st.k.join(','));
    go(`#/bos?${p}`, true);
    jump.textContent = `${free.length} boş derslik ↓`;
  }
  show();
}

// =====================================================================
// Weekly table: shared by the room and instructor pages
// =====================================================================
// cell(d, s) -> { key, cls, nodes, title?, href? }; consecutive hours with the same key merge into one cell.
// Rows are days and columns are hours, on phones too.
// opt.rows: rows as [key, name, short name] (default Mon–Sat); opt.now: { live, day, slot } (in the finals table, day is
// today's date).
function weekTable(cell, live = true, opt = {}) {
  const ROWS = opt.rows ?? DAYS;
  const now = opt.now ?? (live ? nowIST() : { live: false });
  const isCur = (d, s) => now.live && d === now.day && s === now.slot;
  const runs = ROWS.map(([d]) => {
    const out = [];
    SLOTS.forEach((s, i) => {
      const c = cell(d, s), last = out.at(-1);
      if (last && c.key && last.c.key === c.key && SLOTS[i - 1] === s - 1) last.len++;
      else out.push({ i, len: 1, c });
    });
    for (const r of out) {
      const cur = SLOTS.slice(r.i, r.i + r.len).some(s => isCur(d, s));
      const inner = () => r.c.href ? h('a', { href: r.c.href }, r.c.nodes.map(n => n.cloneNode(true))) : r.c.nodes.map(n => n.cloneNode(true));
      const attrs = span => ({ class: `${r.c.cls}${cur ? ' cur' : ''}`, title: r.c.title ?? null, ...span });
      r.wh = h('td', attrs({ colspan: r.len > 1 ? r.len : null }), inner());
    }
    return out;
  });
  const wh = h('table', { class: 'week wh' },
    h('thead', null, h('tr', null, h('td'), SLOTS.map(s => h('th', { class: now.live && s === now.slot ? 'now' : '' }, start(s))))),
    // Rows are days and columns are hours (on phones too): on phones the day name gets shorter and stays fixed on the left,
    // the hours scroll sideways
    h('tbody', null, ROWS.map(([d, name, short], di) => h('tr', null, h('th', { class: d === now.day ? 'now' : '', scope: 'row', title: name },
      h('span', { class: 'dl' }, name), h('span', { class: 'dsh' }, short ?? name)), runs[di].map(r => r.wh)))));
  return h('div', { class: 'scroller' }, wh);
}

// =====================================================================
// View: Classrooms
// =====================================================================
function renderRoom(view, room, _q, m) {
  if (!room || !m.at.has(room)) return renderRoomIndex(view, m, room);
  const now = m.live ? nowIST() : { live: false }, bld = building(room), info = BUILDINGS[bld];
  const rn = m.live ? roomNow(m, room) : null;
  const status = (() => {
    if (!m.live) return h('span', { class: 'pill' }, `${termLong(m.term)} programı`);
    if (rn.st === 'final') return h('span', { class: 'pill busy' }, h('span', { class: 'dot' }), `Şu an ${rn.fin.makeup ? 'mazeret' : 'final'} sınavı · ${rn.fin.code} · bitiş ${pad(Math.floor(rn.fin.b))}:${pad(Math.round(rn.fin.b % 1 * 60))}`);
    if (rn.st === 'off') return h('span', { class: 'pill' }, h('span', { class: 'dot' }), rn.ses.on ? 'Şu an ders saatleri dışında' : `Şu an boş · ${rn.ses.why}`);
    if (rn.st === 'class') {
      const mt = m.at.get(room).get(now.day + now.slot)[0];
      const fr = m.nextFree(room, now.day, now.slot);
      return h('span', { class: 'pill busy' }, h('span', { class: 'dot' }), `Şu an dolu · ${baseCode(mt.code)}${fr ? ` · ${untilStart(fr)}` : ''}`);
    }
    // Free: the next class (if classes are in session) or today's next final
    const nb = rn.ses.on && now.live ? m.nextBusy(room, now.day, now.slot) : null;
    let nf = null; for (let s = now.slot + 1; s <= 14 && !nf; s++) if (finalAt(rn.today, room, s)) nf = s;
    const nx = nb && nf ? Math.min(nb, nf) : nb || nf;
    return h('span', { class: 'pill free' }, h('span', { class: 'dot' }), nx ? `Şu an boş · ${untilStart(nx)}${nx === nf ? ' (final)' : ''}` : 'Şu an boş · gün sonuna kadar');
  })();
  // Final exam schedule tab: all weeks of registration's final exam schedule (Monday to Sunday), with this room's exams in
  // the cells.
  const today = isoIST(), finalPeriod = m.live && !rn.ses.on;
  const hasFinals = m.live && DATA.finals?.term === m.term;
  const allFin = hasFinals ? [...(DATA.finals.rows ?? []), ...(DATA.finals.ex ?? [])] : [];
  const roomFins = hasFinals ? finalsInRoom(room) : [];
  const monday = iso => isoAdd(iso, -((new Date(iso + 'T12:00:00Z').getUTCDay() + 6) % 7));
  const weeks = [...new Set(allFin.map(x => monday(x[0])))].sort();
  let wk = weeks.includes(monday(today)) ? monday(today) : weeks.find(w => w > today) ?? weeks.at(-1);
  let tab = weeks.length && finalPeriod ? 'fin' : 'ders';
  const hm = x => `${pad(Math.floor(x))}:${pad(Math.round(x % 1 * 60))}`;
  const finTable = w => {
    const rows = Array.from({ length: 7 }, (_, i) => { const d = isoAdd(w, i);
      return [d, fmtISO(d, { weekday: 'short', day: 'numeric', month: 'short' }), fmtISO(d, { weekday: 'short', day: 'numeric' })]; });
    const nw = nowIST(), inWeek = today >= w && today <= isoAdd(w, 6);
    return weekTable((d, s) => {
      const ex = (finalsOn(d).get(room) ?? []).filter(x => 8 + s < x.b && 8 + s + 50 / 60 > x.a);
      if (!ex.length) return { key: 'free', cls: 'free', nodes: [] };
      // Make-up exams are marked, otherwise they look like the course's final on another day.
      const codes = [...new Set(ex.map(x => x.code))], t = `${ex.every(x => x.makeup) ? 'mazeret ' : ''}${hm(ex[0].a)}–${hm(ex[0].b)}`;
      return { key: codes.join('|') + t, cls: 'busy', title: `${fmtISO(d, { weekday: 'long', day: 'numeric', month: 'long' })} ${t} · ${codes.join(', ')}`,
        href: `#/ders/${enc(codes[0].replace(/^([A-Z]+)\s*/, '$1 '))}`, nodes: [h('div', { class: 'c' }, codes.join(', ')), h('div', { class: 'r' }, t)] };
    }, true, { rows, now: { live: inWeek && nw.slot >= 1 && nw.slot <= 14, day: today, slot: nw.slot } });
  };
  const finList = w => {
    const list = roomFins.filter(x => x[0] >= w && x[0] <= isoAdd(w, 6));
    return list.length ? h('article', { class: 'card section fade' }, h('dl', { class: 'meet' }, list.map(([d, a, e, code, who, , , tag]) => [
      h('dt', null, fmtISO(d, { day: 'numeric', month: 'short', weekday: 'short' }) + (d === today ? ' · bugün' : '')),
      h('dd', null, `${a}–${e} · `, h('a', { href: `#/ders/${enc(code.replace(/^([A-Z]+)\s*/, '$1 '))}` }, code), who ? ` · ${who}` : '', tag ? h('span', { class: 'muted' }, ` · ${tag}`) : null)])))
      : h('p', { class: 'muted' }, 'Bu hafta bu derslikte sınav yok.');
  };
  const label = mts => [...new Set(mts.map(x => baseCode(x.code) + (x.kind ? ` ${x.kind}` : '')))];
  const table = weekTable((d, s) => {
    const mts = m.at.get(room).get(d + s) ?? [];
    if (!mts.length) return { key: 'free', cls: 'free', nodes: [] };
    const labels = label(mts), people = [...new Set(mts.filter(x => x.p >= 0).map(x => m.t.people[x.p]))];
    const title = `${DAYNAME[d]} ${start(s)} · ${labels.join(', ')}${people.length ? ' · ' + people.join(', ') : ''}\n${m.t.courses[mts[0].code]?.[0] ?? ''}`;
    return { key: labels.join('|'), cls: 'busy', title, href: `#/ders/${enc(baseCode(mts[0].code))}`,
      nodes: [h('div', { class: 'c' }, labels[0]), h('div', { class: 'r' }, labels.length > 1 ? `+${labels.length - 1} ders` : people[0] ? people[0].split(' ').at(-1) : '')] };
  }, m.live);
  const free = DAYS.reduce((n, [d]) => n + SLOTS.filter(s => !m.busy(room, d, s)).length, 0);
  const courses = [...new Set([...m.at.get(room).values()].flat().map(x => baseCode(x.code)))].sort(collator.compare);
  const pngBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    const blob = await roomPng(room, m);
    const a = h('a', { href: URL.createObjectURL(blob), download: `${room} ${m.term.replace('/', '-')}.png` });
    a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  } }, icon('i-dl'), 'PNG');
  const copyBtn = h('button', { class: 'btn', type: 'button', onclick: async () => {
    try { await navigator.clipboard?.write([new ClipboardItem({ 'image/png': roomPng(room, m) })]); copyBtn.lastChild.textContent = 'Kopyalandı'; }
    catch { copyBtn.lastChild.textContent = 'Kopyalanamadı'; }
    setTimeout(() => copyBtn.lastChild.textContent = 'Kopyala', 1500);
  } }, icon('i-copy'), h('span', null, 'Kopyala'));
  // Two tabs: the normal weekly class schedule and the final exam schedule (the default in finals weeks).
  const dersPart = [
    h('h2', { class: 'sec' }, 'Haftalık program', h('small', null, finalPeriod ? `normal ders programı · ${rn.ses.why}, şu an geçerli değil` : 'yeşil = boş, hücreye tıkla → ders')),
    table,
    h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--free-soft);border:1px solid var(--free-line)' }), 'Boş'),
      h('span', null, h('i', { style: 'background:var(--busy)' }), 'Dolu'), h('span', null, h('i', { style: 'outline:2px solid var(--accent)' }), 'Şu an'),
      h('span', { class: 'grow' }), copyBtn, pngBtn),
    courses.length ? h('h2', { class: 'sec' }, 'Bu derslikteki dersler', h('small', null, courses.length)) : null,
    h('div', { class: 'chips' }, courses.map(c => h('a', { class: 'chip', href: `#/ders/${enc(c)}`, title: withoutGroup(m.t.courses[m.sections.get(c)?.[0]]?.[0] ?? '') }, c)))];
  const body = h('div');
  const tabBtn = (k, label) => h('button', { type: 'button', role: 'tab', 'data-k': k, onclick: () => { tab = k; draw(); } }, label);
  const tabs = h('div', { class: 'seg roomtabs', role: 'tablist', 'aria-label': 'Program' }, tabBtn('ders', 'Ders programı'), tabBtn('fin', `Final programı · ${roomFins.length} sınav`));
  function draw() {
    for (const b of tabs.children) { b.setAttribute('aria-pressed', String(b.dataset.k === tab)); b.setAttribute('aria-selected', String(b.dataset.k === tab)); }
    if (tab === 'ders') return body.replaceChildren(...dersPart.filter(Boolean));
    const i = weeks.indexOf(wk), nav = (dir, label) => h('button', { class: 'btn small', type: 'button', disabled: !weeks[i + dir], onclick: () => { wk = weeks[i + dir]; draw(); } }, label);
    body.replaceChildren(
      h('div', { class: 'wknav' }, nav(-1, '‹ Önceki hafta'), h('b', null, fmtRange(wk, isoAdd(wk, 6))), nav(1, 'Sonraki hafta ›')),
      finTable(wk),
      h('div', { class: 'legend' }, h('span', null, h('i', { style: 'background:var(--free-soft);border:1px solid var(--free-line)' }), 'Sınav yok'),
        h('span', null, h('i', { style: 'background:var(--busy)' }), 'Sınav'), h('span', null, h('i', { style: 'outline:2px solid var(--accent)' }), 'Şu an')),
      h('h2', { class: 'sec' }, 'Bu haftanın sınavları', h('small', null, `${DATA.finals.term} final programı`)),
      finList(wk),
      h('p', { class: 'muted', style: 'font-size:13px;margin:6px 0 0' }, 'Kaynak: registration final programı. Saat aralığı slotun tamamı; sınavın kendisi daha kısa sürebilir.'));
  }
  add(view,
    h('nav', { class: 'crumbs' }, h('a', { href: '#/derslik' }, 'Derslikler'), '/', h('span', null, bld === OTHER ? OTHER : `${bld} · ${info[1]}`)),
    h('h1', { class: 'title fade' }, roomLabel(room)),
    h('div', { class: 'meta' }, status, info && h('span', { class: 'pill' }, info[0]),
      h('span', { class: 'pill' }, `Haftada ${free} boş saat / ${DAYS.length * SLOTS.length}`)),
    weeks.length ? tabs : null,
    body,
  );
  draw();
}

let roomCamp = '';
// Some offices are already stored as "Ofis 12", so do not write "Ofis" (office) in front a second time.
const officePill = name => DATA.offices[name] ? h('span', { class: 'pill acc' }, h('b', null, 'Ofis'), ' ', DATA.offices[name]) : null;
function officeText(o) { return /^ofis\b/i.test(o) ? o : `Ofis ${o}`; }
function renderRoomIndex(view, m, missing) {
  // The dots follow the situation right now: in finals week only rooms with an exam at that moment are busy (roomNow).
  const probe = m.live && m.rooms.length ? roomNow(m, m.rooms[0]) : null, showDots = probe && probe.st !== 'off';
  const now = { live: showDots };
  const filter = h('input', { class: 'input', type: 'search', placeholder: 'Oda süz… (A2, 1171, KB)', style: 'width:min(100%,320px)' });
  const body = h('div');
  // Campus choice: to get to a single campus without scrolling through the long list (especially on mobile). The choice lasts
  // for the session.
  const campCount = groupBy(m.rooms, campusOf);
  const campList = CAMPUS_ORDER.filter(c => campCount.has(c));
  if (!campList.includes(roomCamp)) roomCamp = '';
  const camps = h('div', { class: 'chips roomcamps', role: 'group', 'aria-label': 'Kampüs' },
    [['', 'Tümü'], ...campList.map(c => [c, c])].map(([v, label]) => h('button', { type: 'button', class: 'chip', 'data-v': v,
      onclick: () => { roomCamp = v; draw(); } }, label, v ? h('small', null, ` ${campCount.get(v).length}`) : null)));
  add(view,
    h('p', { class: 'eyebrow', style: 'margin-top:22px' }, `${termLong(m.term)} · ${m.rooms.length} derslik`),
    h('h1', { class: 'title' }, 'Derslikler'),
    missing ? h('p', { class: 'muted' }, `"${missing}" bu dönemin programında yok.`) : null,
    h('div', { class: 'meta' }, filter, now.live ? h('span', { class: 'muted', style: 'font-size:13px' }, h('span', { class: 'dot', style: 'display:inline-block;color:var(--free);margin-right:6px' }), showDots && !probe.ses.on ? 'yeşil nokta = şu an boş (final haftası: sadece sınav olan derslikler dolu)' : 'yeşil nokta = şu an boş') : null),
    camps,
    body);
  const draw = () => {
    for (const b of camps.children) b.setAttribute('aria-pressed', String(b.dataset.v === roomCamp));
    const f = searchQuery(filter.value), sq = squash(filter.value);
    const rooms = m.rooms.filter(r => (!f || (sq && squash(roomLabel(r)).includes(sq)) || searchHit(f, roomText(r))) && (!roomCamp || campusOf(r) === roomCamp));
    const byCampus = groupBy(rooms, campusOf);
    body.replaceChildren(...CAMPUS_ORDER.filter(c => byCampus.has(c)).map(c => {
      const blds = [...groupBy(byCampus.get(c), building)].sort(([x], [y]) => (x === OTHER) - (y === OTHER) || collator.compare(x, y));
      return h('section', null, h('h2', { class: 'sec' }, c === OTHER ? OTHER : `${c} Kampüs`, h('small', null, byCampus.get(c).length)),
        h('div', { class: 'grid-cards' }, blds.map(([b, list]) => h('article', { class: 'card bld' },
          h('div', { class: 'head' }, h('span', { class: 'badge', 'data-c': b === OTHER ? OTHER : BUILDINGS[b][1] }, b === OTHER ? '…' : b), h('div', null, h('b', null, b === OTHER ? 'Diğer' : BUILDINGS[b][0])), h('span', { class: 'n muted' }, list.length)),
          h('div', { class: 'rooms' }, list.map(r => h('a', { class: 'room plain', href: `#/derslik/${enc(r)}` },
            now.live ? h('span', { class: `dot${['final', 'class'].includes(roomNow(m, r).st) ? '' : ' on'}` }) : null, roomLabel(r))))))));
    }));
    if (!rooms.length) body.append(emptyState('Eşleşen oda yok', ''));
  };
  filter.addEventListener('input', draw);
  draw();
}

// Draw the room's weekly table as a PNG (for sharing).
async function roomPng(room, m) {
  const css = v => getComputedStyle(document.documentElement).getPropertyValue(v).trim();
  const S = 2, P = 32, LW = 110, CW = 62, CH = 40, G = 6, TOP = 110;
  const w = P * 2 + LW + SLOTS.length * (CW + G) - G, hh = TOP + DAYS.length * (CH + G) - G + 60;
  const cv = h('canvas', { width: w * S, height: hh * S }), ctx = cv.getContext('2d');
  ctx.scale(S, S);
  const font = getComputedStyle(document.body).fontFamily, mono = css('--mono');
  const box = (x, y, bw, bh, c, r = 8) => { ctx.fillStyle = c; ctx.beginPath(); ctx.roundRect(x, y, bw, bh, r); ctx.fill(); };
  ctx.fillStyle = css('--panel'); ctx.fillRect(0, 0, w, hh);
  ctx.fillStyle = css('--text'); ctx.font = `800 26px ${font}`; ctx.fillText(roomLabel(room), P, P + 24);
  ctx.fillStyle = css('--muted'); ctx.font = `600 13px ${font}`; ctx.fillText(`${termLong(m.term)} · haftalık program · BOUN Intelligence`, P, P + 48);
  ctx.textAlign = 'center'; ctx.font = `600 12px ${mono}`;
  SLOTS.forEach((s, i) => ctx.fillText(start(s), P + LW + i * (CW + G) + CW / 2, TOP - 12));
  const freeC = css('--free'), busyC = css('--busy');
  DAYS.forEach(([d, name], row) => {
    const y = TOP + row * (CH + G);
    ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillStyle = css('--muted'); ctx.font = `700 14px ${font}`; ctx.fillText(name, P, y + CH / 2);
    SLOTS.forEach((s, i) => {
      const x = P + LW + i * (CW + G), mts = m.at.get(room).get(d + s);
      ctx.globalAlpha = mts?.length ? 1 : .28; box(x, y, CW, CH, mts?.length ? busyC : freeC); ctx.globalAlpha = 1;
      if (mts?.length) { ctx.fillStyle = css('--text'); ctx.font = `700 10.5px ${mono}`; ctx.textAlign = 'center'; ctx.fillText(baseCode(mts[0].code), x + CW / 2, y + CH / 2, CW - 6); }
    });
    ctx.textBaseline = 'alphabetic';
  });
  ctx.textAlign = 'right'; ctx.fillStyle = css('--muted'); ctx.font = `600 12px ${font}`;
  ctx.fillText('yeşil = boş · gri = dolu', w - P, hh - 24);
  return new Promise(res => cv.toBlob(res, 'image/png'));
}

// =====================================================================
// View: Instructors
// =====================================================================
function renderTeacher(view, name, _q, m) {
  // Someone who only teaches in the other loaded semester: their page shows that one.
  if (name && m.live && !m.pidx.has(name)) m = TERMS.map(t => model(t)).find(x => x.pidx.has(name)) ?? m;
  const p = m.pidx.get(name);
  if (p == null && name) return renderTeacherArchive(view, name, m); // instructor who does not teach this year: their past courses
  if (p == null) return renderTeacherIndex(view, m, name);
  const mts = m.teach.get(p) ?? [];
  const depts = m.deptOf.get(p) ?? [];
  const hours = new Set(mts.map(x => x.d + x.s)).size;
  const taught = (m.taught.get(p) ?? []).sort(collator.compare);
  const now = m.live && classesOn(isoIST()).on ? nowIST() : { live: false };   // no classes in finals week
  let nowLine = null;
  if (now.live) {
    const cur = mts.find(x => x.d === now.day && x.s === now.slot);
    const next = mts.filter(x => x.d === now.day && x.s > now.slot).sort((a, b) => a.s - b.s)[0];
    nowLine = cur ? h('span', { class: 'pill busy' }, h('span', { class: 'dot' }), `Şu an derste · ${baseCode(cur.code)} · ${cur.rooms.join(', ') || 'oda belirsiz'}`)
      : next ? h('span', { class: 'pill' }, h('span', { class: 'dot' }), `Bugün sıradaki: ${start(next.s)} ${baseCode(next.code)} · ${next.rooms.join(', ') || '—'}`) : null;
  }
  const labelOf = x => baseCode(x.code) + (x.kind ? ` ${x.kind}` : '');
  const table = weekTable((d, s) => {
    const here = mts.filter(x => x.d === d && x.s === s);
    if (!here.length) return { key: '', cls: 'none', nodes: [] };
    const lbl = [...new Set(here.map(labelOf))];
    const rooms = [...new Set(here.flatMap(x => x.rooms))];
    return { key: lbl.join('|') + '@' + rooms.join(), cls: 'mine', href: `#/ders/${enc(baseCode(here[0].code))}`,
      title: `${lbl.join(', ')} · ${rooms.join(', ') || 'oda belirsiz'}\n${m.t.courses[here[0].code]?.[0] ?? ''}`,
      nodes: [h('div', { class: 'c' }, lbl.join(', ')), h('div', { class: 'r' }, rooms.join(', ') || '—')] };
  }, m.live);
  // Daily list (easier to read than the table on mobile): consecutive hours of the same course + room take one line.
  const dayList = DAYS.flatMap(([d, dn]) => {
    const runs = joinHours(mts.filter(x => x.d === d).sort((a, b) => a.s - b.s), x => `${labelOf(x)}|${x.rooms}`);
    return runs.map(r => h('a', { href: `#/ders/${enc(baseCode(r.code))}` }, h('span', { class: 'k' }, DAYSHORT[d]), h('span', { class: 'k' }, `${start(r.a)}–${end(r.b)}`), h('span', { class: 'v' }, `${labelOf(r)} · ${titleCase(m.t.courses[r.code]?.[0] ?? '')}`), h('span', { class: 'x' }, r.rooms.join(', ') || '—')));
  });
  add(view,
    h('nav', { class: 'crumbs' }, h('a', { href: '#/hoca' }, 'Hocalar'), '/', h('span', null, depts[0] ?? '')),
    h('h1', { class: 'title fade' }, cimUrl(name) ? h('a', { class: 'cimtitle', href: cimUrl(name), target: '_blank', rel: 'noopener', title: "Boğaziçi Çim'de aç" }, name) : name),
    h('div', { class: 'meta' }, cimUrl(name) ? h('a', { class: 'pill cimpill', href: cimUrl(name), target: '_blank', rel: 'noopener' }, "Boğaziçi Çim'de yorumlar ↗") : null, hocaLinks(name), officePill(name) ?? h('span', { class: 'pill' }, 'Ofis bilgisi yok'),
      DATA.emails?.[name] ? h('a', { class: 'pill', href: `mailto:${DATA.emails[name]}`, title: 'E-posta (bölüm sayfaları ve AVESİS)' }, h('b', null, 'E-posta'), ' ', DATA.emails[name]) : null,
      depts.map(d => h('span', { class: 'pill' }, d)), m.live ? nowLine : h('span', { class: 'pill' }, `${termLong(m.term)} programı`)),
    h('div', { class: 'stats' }, h('div', null, h('b', null, hours), h('span', null, 'saat / hafta')), h('div', null, h('b', null, taught.length), h('span', null, 'ders')),
      h('div', null, h('b', null, new Set(mts.map(x => x.d)).size), h('span', null, 'gün kampüste'))),
    mts.length ? [h('h2', { class: 'sec' }, 'Haftalık program'), table, h('h2', { class: 'sec' }, 'Gün gün'), h('div', { class: 'list' }, dayList)]
      : h('p', { class: 'muted', style: 'margin-top:24px' }, 'Bu dönem programda ders saati görünmüyor.'),
    taught.length ? h('h2', { class: 'sec' }, 'Verdiği dersler') : null,
    h('div', { class: 'list' }, taught.map(b => {
      const secs = (m.sections.get(b) ?? []).filter(c => m.t.courses[c][3] === p || (m.byCode.get(c) ?? []).some(x => x.p === p));
      const exam = examOf(m, secs);
      return h('a', { href: `#/ders/${enc(b)}` }, h('span', { class: 'k' }, b), h('span', { class: 'v' }, withoutGroup(m.t.courses[m.sections.get(b)?.[0]]?.[0] ?? '')),
        h('span', { class: 'x' }, secs.map(c => c.split('.').at(-1)).join(', ') + (exam ? ` · final ${exam}` : '')));
    })),
    teacherHistory(name),
    (() => {
      // Notes of the courses they teach + notes uploaded under this instructor's name for courses they do not teach this semester
      const groups = taught.map(b => [b, notesFor(b)]).filter(([, l]) => l.length);
      const own = new Map();
      for (const [p2, [t, dc, ho, dt]] of Object.entries(DATA.notes || {})) {
        if (!ho || pname(ho) !== pname(name) || taught.some(b => squash(b) === squash(dc))) continue;
        const k = dc.replace(/^([A-Z]+)(\d)/, '$1 $2');
        if (!own.has(k)) own.set(k, []);
        own.get(k).push({ url: 'https://www.bounot.com/' + p2, t, ho, dt, src: 'Bounot' });
      }
      const all = [...groups, ...[...own].sort(([a], [b2]) => collator.compare(a, b2))];
      return all.length ? [h('h2', { class: 'sec' }, 'Çıkmış sorular ve ders notları', h('small', null, `${all.reduce((n, [, l]) => n + l.length, 0)} dosya · ${noteSrcCount(all.flatMap(([, l]) => l))}`)),
        all.map(([b, l]) => h('div', { class: 'notegrp' }, h('h3', null, m.sections.has(b) ? h('a', { href: `#/ders/${enc(b)}` }, b) : b,
          m.sections.has(b) ? h('span', { class: 'muted', style: 'font-weight:500' }, ` · ${withoutGroup(m.t.courses[m.sections.get(b)[0]][0])}`) : null), noteLinks(l, name))),
        h('p', { class: 'muted', style: 'font-size:13px;margin-top:10px' }, '"bu hoca" etiketi, notu yükleyenin bu hocayı seçtiği dosyaları gösterir. ' + NOTE_FOOT)] : null;
    })(),
  );
}

function renderTeacherIndex(view, m, missing) {
  const input = h('input', { class: 'input', type: 'search', placeholder: 'Ad ya da soyad yaz…', style: 'flex:1;min-width:220px', value: missing ?? '' });
  const dept = h('select', { 'aria-label': 'Bölüm' }, h('option', { value: '' }, 'Bölüm seç…'), Object.keys(m.t.depts).sort(collator.compare).map(d => h('option', { value: d }, d)));
  const out = h('div');
  add(view, h('p', { class: 'eyebrow', style: 'margin-top:22px' }, `${termLong(m.term)} · ${m.t.people.length} hoca`), h('h1', { class: 'title' }, 'Hocalar'),
    h('div', { class: 'meta' }, input, dept), out);
  const card = n => {
    const i = m.pidx.get(n), sub = (m.taught.get(i) ?? []).slice(0, 3).join(', ') || (DATA.offices[n] ? officeText(DATA.offices[n]) : '');
    return h('a', { href: `#/hoca/${enc(n)}` }, n, h('small', null, sub || '—'));
  };
  const pastCard = n => h('a', { href: `#/hoca/${enc(n)}`, class: 'past' }, n, h('small', null, `Bu dönem ders vermiyor · en son ${lastTaught(HOCA_ARCH, n)}`));
  const draw = () => {
    // The search also finds instructors who do not teach this semester (archive since 2019–20: veri/hocalar.json).
    loadHocaArch(ifUnchanged(input, draw));
    const f = searchQuery(input.value, false);
    const hit = n => searchHit(f, searchText('', n));
    let names;
    if (f) names = m.t.people.filter(hit);
    else if (dept.value) names = m.t.depts[dept.value].map(i => m.t.people[i]);
    else names = [...m.t.people];  // default: all instructors in alphabetical order
    names.sort(collator.compare);
    const more = names.length > shown ? h('button', { class: 'btn', type: 'button', style: 'margin-top:14px', onclick: () => { shown += 300; draw(); } }, `Daha fazla göster (${names.length - shown} hoca daha)`) : null;
    const past = f && HOCA_ARCH ? Object.keys(HOCA_ARCH.p).filter(n => !m.pidx.has(n) && hit(n)).sort(collator.compare).slice(0, 100) : [];
    if (!names.length && !past.length) return out.replaceChildren(emptyState('Bu adda bir hoca bulunamadı', 'Adını doğru yazdığına emin misin?'));
    out.replaceChildren(...[
      names.length ? h('h2', { class: 'sec' }, f || dept.value ? `${names.length} hoca` : `Bütün hocalar · alfabetik`, f || dept.value ? null : h('small', null, names.length)) : null,
      names.length ? h('div', { class: 'people' }, names.slice(0, shown).map(card)) : null, more,
      past.length ? h('h2', { class: 'sec' }, 'Bu dönem ders vermeyenler', h('small', null, past.length)) : null,
      past.length ? h('div', { class: 'people' }, past.map(pastCard)) : null].filter(Boolean));
  };
  let shown = 300;
  input.addEventListener('input', () => { dept.value = ''; shown = 300; draw(); });
  dept.addEventListener('change', () => { input.value = ''; shown = 300; draw(); });
  draw();
  if (!missing) setTimeout(() => input.focus(), 0);
}

// =====================================================================
// View: Courses
// =====================================================================
// The final date comes from the first section that has one, because the first section's own date can be empty.
const examOf = (m, secs) => secs.map(c => m.t.courses[c][2]).find(Boolean);
function examInfo(str) {
  const mm = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/.exec(str ?? '');
  if (!mm) return null;
  const iso = `${mm[3]}-${pad(mm[2])}-${pad(mm[1])}`, days = isoDiff(iso, isoIST());
  return { text: fmtISO(iso, { day: 'numeric', month: 'long', weekday: 'long' }), rel: days < 0 ? 'geçti' : relDays(days), days };
}

// =====================================================================
// Course history and descriptions: veri/dersler/<DEPT>.json and veri/hocalar.json (the scraper updates them on Mondays, watched and missing semesters every day).
// Not embedded in index.html; when a course or instructor page opens, only the file it needs is downloaded (with ?v=version).
// =====================================================================
const VERI = {};
// A downloaded file is kept while the page is open. A failed one is not kept and is tried again on the next request.
// Result null: the download failed. undefined: the site has no such file (404).
const loadOnce = (url, read = r => r.json()) => VERI[url] ??= fetch(url)
  .then(r => { if (!r.ok) throw r.status; return read(r); })
  .catch(err => { delete VERI[url]; return err === 404 ? undefined : null; });
const veri = f => loadOnce(`veri/${f}?v=${DATA.hv || ''}`);
const deptFile = b => veri(`dersler/${b.split(' ')[0]}.json`);
const hocaFile = () => veri('hocalar.json');
const pastTerm = t => veri(`donemler/${t.replace('/', '-')}.json`).then(nameCourses);
// A page whose file could not be downloaded does not say "bulunamadı" (not found): the button opens the page again and the
// file is requested again.
const retryButton = () => h('button', { class: 'btn', type: 'button', onclick: route }, 'Tekrar dene');
const loadFailed = name => emptyState(`${name} sayfası yüklenemedi`, 'Bağlantını kontrol edip tekrar dene.', retryButton());
// "FATİH F.YILMAZ" -> "Fatih Yılmaz": the repeated initial in registration is dropped, and the full name is written with
// Turkish letter rules.
const personName = n => {
  const t = String(n).replace(/\./g, '. ').split(/\s+/).filter(Boolean), first = t.find(x => !x.endsWith('.')) ?? '';
  return t.filter((x, i) => !(i > 0 && x.endsWith('.') && x[0] === first[0]))
    .map(w => w.toLocaleLowerCase('tr').replace(/^\p{L}/u, c => c.toLocaleUpperCase('tr'))).join(' ');
};
const personLink = n => h('a', { class: 'plink', href: `#/hoca/${enc(n)}`, title: n }, personName(n));
// External links on the instructor page: YÖK Akademik for every instructor (a search link by name, needs no data);
// AVESIS and CV only for those in veri/hocalink.json ({a: {NAME: url}, c: {NAME: url}}), added next to YÖK when the file
// arrives.
const hocaLinks = n => {
  const q = personName(n), f = encodeURIComponent(JSON.stringify({ personelAdiSoyadi: { value: q, matchMode: 'contains' } }));
  const yok = h('a', { class: 'pill extpill', href: `https://akademik.yok.gov.tr/search-results?category=academics&q=${encodeURIComponent(q)}&filters=${f}`, target: '_blank', rel: 'noopener',
    title: "YÖK Akademik'te bu isimle ara: unvan, şu anki üniversite ve bölüm, YÖK özgeçmişi" }, 'YÖK Akademik ↗');
  veri('hocalink.json').then(l => {
    const ok = u => /^https?:\/\//.test(u ?? '') && u, a = ok(l?.a?.[n]), c = ok(l?.c?.[n]);
    yok.after(...[a && h('a', { class: 'pill extpill', href: a, target: '_blank', rel: 'noopener', title: 'AVESIS akademik profil' }, 'AVESIS ↗'),
      c && h('a', { class: 'pill extpill', href: c, target: '_blank', rel: 'noopener', title: 'Özgeçmiş (CV)' }, 'CV ↗')].filter(Boolean));
  });
  return yok;
};
// "2026/2027-1" -> "26/27-1", the form in the archive files
const shortTerm = t => `${t.slice(2, 4)}/${t.slice(7)}`;
// "19/20-1" -> "Güz 2019–20"; summer school uses the calendar year: "19/20-3" -> "Yaz okulu 2020"
const termLabel = s => String(s).endsWith('-3') ? `Yaz okulu 20${s.slice(3, 5)}` : `${TERM_NAME(s)} 20${s.slice(0, 2)}–${s.slice(3, 5)}`;
// Additions to the course page: one card with the catalog description and the prerequisites under it, and who taught the course
// semester by semester. The prerequisites are there at once, the rest fills in when the file arrives.
// "In which semester it is usually offered": from the fall and spring semesters in the archive since 2019–20.
// The archive covers fall, spring and summer schools; the "açıldı" (offered) count uses fall/spring, summer schools are
// counted separately.
// All fall and spring semesters the archive covers, newest to oldest ("26/27-2", "26/27-1", …, "19/20-1")
// Turkish locative suffix for a number: 8'inde, 6'sında, 10'unda
const trIn = n => { const d = n % 10, t = n % 100; const k = t === 0 ? 'ında' : d === 0 ? ({ 10: 'unda', 20: 'sinde', 30: 'unda', 40: 'ında', 50: 'sinde', 60: 'ında', 70: 'inde', 80: 'inde', 90: 'ında' })[t] : ({ 1: 'inde', 2: 'sinde', 3: 'ünde', 4: 'ünde', 5: 'inde', 6: 'sında', 7: 'sinde', 8: 'inde', 9: 'unda' })[d]; return `'${k}`; };
function histTerms(summer = false) {
  const last = TERMS.at(-1), ly = +last.slice(0, 4), ls = +last.at(-1), out = [];
  for (let y = ly; y >= 2019; y--) for (const s of summer ? [3, 2, 1] : [2, 1]) if (y < ly || s <= ls) out.push(`${String(y).slice(2)}/${String(y + 1).slice(2)}-${s}`);
  return out;
}
// Past semester syllabus: registration's file name pattern
// ("24/25-1", "EC 203", "01", "PDF" -> .../2024-2025-1/EC__20301.PDF)
const pastSylUrl = (t, course, sec, ext) => { const [d, n] = course.split(' ');
  return `https://registration.boun.edu.tr/scripts/instructor/coursedescriptions/20${t.slice(0, 2)}-20${t.slice(3, 5)}-${t.at(-1)}/${d.padEnd(4, '_')}${n}${sec}.${ext}`; };
const sylMini = (url, title) => h('a', { class: 'sylmini', href: url, target: '_blank', rel: 'noopener', title, html: SYL_ICON + 'Syllabus' });
function offerSummary(rows) {
  const last = TERMS.at(-1), ly = +last.slice(0, 4), ls = +last.at(-1);
  const avail = { 1: 0, 2: 0 };
  for (let y = 2019; y <= ly; y++) for (const s of [1, 2]) if (y < ly || s <= ls) avail[s]++;
  const got = { 1: new Set(), 2: new Set() };
  for (const [t] of rows) { const s = +t.at(-1); if (got[s]) got[s].add(t.slice(0, 5)); }
  const f = got[1].size, sp = got[2].size, rf = f / (avail[1] || 1), rs = sp / (avail[2] || 1);
  const text = f + sp <= 2 ? 'Nadiren açılır' : rf >= .7 && rs >= .7 ? 'Her dönem açılır' : rf >= .6 && rs <= .3 ? "Genelde Güz'de açılır"
    : rs >= .6 && rf <= .3 ? "Genelde Bahar'da açılır" : 'Düzensiz açılır';
  return { text, tip: `2019–20'den bu yana · Güz: ${avail[1]} dönemin ${f}${trIn(f)} açıldı · Bahar: ${avail[2]} dönemin ${sp}${trIn(sp)} açıldı` };
}

function courseExtra(b, m) {
  const reqs = reqList(b, m), source = h('p', { class: 'muted cdsrc' }, reqSource(b));
  const about = h('article', { class: 'card cdesc fade' }, reqs, source);
  const hist = h('div'), often = h('span', { class: 'pill often', hidden: true });
  deptFile(b).then(f => {
    const c = f?.[b];
    if (!c || !about.isConnected && !hist.isConnected) return;
    const d = c.d;
    // If registration has no prerequisite row but the catalog names one, it is shown instead of "Yok" (none).
    const none = d?.[6] && reqs.querySelector('dd.reqnone');
    if (none) { none.classList.remove('reqnone'); none.replaceChildren(h('span', { class: 'muted' }, "Registration'da yok · katalogda: "), d[6]); }
    if (d) {
      about.prepend(h('div', { class: 'cdh' }, h('b', null, d[0]), d[1] ? h('span', { class: 'muted' }, d[1]) : null,
        h('span', { class: 'muted cdm' }, [d[2] && `${d[2]} saat`, d[3] && `${d[3]} kredi`, d[4] && `${d[4]} AKTS`].filter(Boolean).join(' · '))),
        ...(d[5] ? [h('p', null, d[5])] : []));
      reqs.classList.add('under');
      source.prepend('Açıklama bölümün bogazici.edu.tr sayfasındaki ders kataloğundan. ');
    }
    const rows = c.h ?? [];
    if (rows.length) { const o = offerSummary(rows); often.textContent = o.text; often.title = o.tip; often.hidden = false; }
    if (rows.length) hist.replaceChildren(
      // Fall/spring and summer schools are counted separately. The list has summer school for every year too: "—" in a year it was
      // not offered.
      h('h2', { class: 'sec' }, 'Dönem dönem kim verdi', h('small', null, (() => {
        const ns = rows.filter(r => r[0].endsWith('-3')).length, n = rows.length - ns;
        return `2019–20'den bu yana ${histTerms().length} dönemin ${n}${trIn(n)} açıldı` + (ns ? ` · ${ns} kez yaz okulunda` : '');
      })())),
      // All semesters in order: "—" when the course was not offered (so you see at a glance when it ran and when it did not)
      h('div', { class: 'histrows fade' }, (() => {
        const by = new Map(rows.map(([t, ...ppl]) => [t, ppl]));
        const all = histTerms(true); for (const t of by.keys()) if (!all.includes(t)) all.push(t);
        all.sort((a, b) => b.slice(0, 2) - a.slice(0, 2) || b.at(-1) - a.at(-1));
        return all.map(t => {
          if (!by.has(t)) return [h('span', { class: 'ht off' }, termLabel(t)), h('span', { class: 'hp off' }, '—')];
          const ppl = by.get(t), sy = c.s?.[t] ?? [], used = new Set();
          // Next to each instructor, the syllabus of their section that semester (the first one if they had several; hovering shows
          // the sections)
          const sylFor = n => {
            const mine = sy.filter(r => r[2].split(', ').includes(n)); mine.forEach(r => used.add(r));
            return mine.length ? [' ', sylMini(pastSylUrl(t, b, mine[0][0], mine[0][1]), `${termLabel(t)} · ${mine.map(r => `section ${r[0]}`).join(', ')} syllabusu`)] : null;
          };
          const people = ppl.map((n, i) => [i ? ', ' : '', personLink(n), sylFor(n)]);
          const rest = sy.filter(r => !used.has(r));
          return [h('span', { class: 'ht' }, termLabel(t)),
            h('span', { class: 'hp' }, ppl.length ? people : h('span', { class: 'muted' }, 'hoca belirtilmemiş (STAFF)'),
              rest.map(r => [' ', sylMini(pastSylUrl(t, b, r[0], r[1]), `${termLabel(t)} · section ${r[0]} syllabusu`)]))];
        });
      })()),
      h('p', { class: 'muted', style: 'font-size:12.5px;margin-top:8px' }, "Kaynak: registration ders programı arşivi, bütün section'lar."));
  });
  return { about, hist, often };
}
// A course that is not offered this year but was in the past: archive page (if there is none, falls back to the course list).
function renderCourseArchive(view, b, m) {
  const box = h('div', { class: 'muted', style: 'margin-top:22px' }, 'Yükleniyor…');
  view.append(box);
  deptFile(b).then(f => {
    if (!box.isConnected) return;
    if (f === null) return view.replaceChildren(loadFailed(b));
    const c = f?.[b];
    if (!c) { view.replaceChildren(); return renderCourseIndex(view, b); }
    const ext = courseExtra(b, m), dept = b.split(' ')[0];
    view.replaceChildren();
    add(view,
      h('nav', { class: 'crumbs' }, h('a', { href: '#/ders' }, 'Dersler'), '/', h('a', { href: `#/ders?p=${enc(dept)}` }, dept)),
      h('p', { class: 'eyebrow', style: 'margin:10px 0 0' }, codeLink(b)),
      h('h1', { class: 'title fade' }, c.d?.[0] || courseTitle(c.n || b)),
      h('div', { class: 'meta' }, h('a', { class: 'pill cimpill', href: cimCourseUrl(b), target: '_blank', rel: 'noopener' }, "Boğaziçi Çim'de yorumlar ↗"), h('span', { class: 'pill' }, 'Şu an açılmıyor'), c.h?.length ? h('span', { class: 'pill' }, `En son ${termLabel(c.h[0][0])}`) : null, ext.often),
      ext.about, ext.hist);
  });
}
// Addition to the instructor page: the courses taught in each semester, newest first (hocalar.json + the department files needed for
// the course names). The first semesters are open, the older ones come with the button.
const HISTORY_SHOWN = 6;
// ["01", "02", "03", "05"] -> "section 01–03, 05"
function sectionsText(secs) {
  const runs = [];
  for (const s of secs) if (runs.length && +s === +runs.at(-1).at(-1) + 1) runs.at(-1).push(s); else runs.push([s]);
  return secs.length ? `section ${runs.map(r => r.length > 2 ? `${r[0]}–${r.at(-1)}` : r.join(', ')).join(', ')}` : '';
}
function teacherHistory(name) {
  const box = h('div');
  hocaFile().then(async hf => {
    const list = hf?.p?.[name];
    if (!list?.length || !box.isConnected) return;
    const files = Object.fromEntries(await Promise.all([...new Set(list.map(([b]) => b.split(' ')[0]))].map(async d => [d, await deptFile(d + ' ')])));
    if (!box.isConnected) return;
    // i: place in hf.terms, 0 is the newest. hf.s has the sections in the same order as the list: "01,02|01" for the course's semesters
    const byTerm = groupBy(list.flatMap(([b, ...terms], row) => {
      const secs = hf.s?.[name]?.[row]?.split('|') ?? [];
      return terms.map((i, n) => ({ b, i, secs: (secs[n] ?? '').split(',').filter(Boolean) }));
    }), x => x.i);
    const current = shortTerm(curTerm());
    const blocks = [...byTerm].sort(([x], [y]) => x - y).map(([i, courses]) => {
      const t = hf.terms[i];
      return [h('h3', { class: 'termhead' }, termLabel(t), t === current ? h('span', { class: 'nowtag' }, 'şu an') : null, h('small', null, `${courses.length} ders`)),
        h('div', { class: 'list' }, courses.sort((x, y) => collator.compare(x.b, y.b)).map(({ b, secs }) => {
          const c = files[b.split(' ')[0]]?.[b];
          return h('a', { href: `#/ders/${enc(b)}` }, h('span', { class: 'k' }, b), h('span', { class: 'v' }, c?.d?.[0] || courseTitle(c?.n || '')),
            h('span', { class: 'x' }, sectionsText(secs)));
        }))];
    });
    const older = blocks.slice(HISTORY_SHOWN).flat();
    const more = older.length ? h('button', { class: 'btn', type: 'button', style: 'margin-top:18px', onclick: () => { more.replaceWith(...older); older[0].scrollIntoView({ block: 'nearest' }); } },
      `Daha eski ${blocks.length - HISTORY_SHOWN} dönemi göster`) : null;
    box.replaceChildren(); add(box, h('h2', { class: 'sec' }, 'Dönem dönem verdiği dersler', h('small', null, `2019–20'den bu yana ${blocks.length} dönem · ${list.length} farklı ders`)),
      ...blocks.slice(0, HISTORY_SHOWN), more,
      h('p', { class: 'muted', style: 'font-size:12.5px;margin-top:12px' }, 'Kaynak: registration ders programı arşivi (2019–20 güzünden bu yana).'));
  });
  return box;
}
// The newest semester the instructor taught in, from the archive (like "Bahar 2024–25"). hf.terms is sorted newest to oldest.
function lastTaught(hf, name) {
  const i = Math.min(...(hf?.p?.[name] ?? []).flatMap(([, ...ti]) => ti));
  return Number.isFinite(i) ? termLabel(hf.terms[i]) : '';
}
// An instructor who does not teach this semester but did in the past: archive page (if there is none, falls back to the
// instructor list).
function renderTeacherArchive(view, name, m) {
  const box = h('div', { class: 'muted', style: 'margin-top:22px' }, 'Yükleniyor…');
  view.append(box);
  hocaFile().then(hf => {
    if (!box.isConnected) return;
    if (hf === null) return view.replaceChildren(loadFailed(personName(name)));
    name = name.replace(/\s+/g, ' ');   // registration sometimes has two spaces in a name, the archive has one
    if (!hf?.p?.[name]) { view.replaceChildren(); return renderTeacherIndex(view, m, name); }
    view.replaceChildren();
    add(view,
      h('nav', { class: 'crumbs' }, h('a', { href: '#/hoca' }, 'Hocalar')),
      h('h1', { class: 'title fade' }, personName(name)),
      h('div', { class: 'meta' }, h('span', { class: 'pill' }, `Bu dönem ders vermiyor · en son ${lastTaught(hf, name)}`),
        cimUrl(name) ? h('a', { class: 'pill cimpill', href: cimUrl(name), target: '_blank', rel: 'noopener' }, "Boğaziçi Çim'de yorumlar ↗") : null, hocaLinks(name), officePill(name),
        DATA.emails?.[name] ? h('a', { class: 'pill', href: `mailto:${DATA.emails[name]}` }, h('b', null, 'E-posta'), ' ', DATA.emails[name]) : null),
      teacherHistory(name));
  });
}
// Which departments a section is open to (veri/kota, the same data as "Bölümümün alabildikleri" [what my department can
// take] in the planner).
// Rows: [department index (-1 = all), status U/A/G/O, state u/c/0]. Departments with quota 0 are not listed.
const deptName = n => n.toLocaleLowerCase('en').replace(/\b(\w)(\w*)/g, (w, a, b) => /^(and|of|in|for|the)$/.test(w) ? w : a.toUpperCase() + b);
// Rows that concern undergraduates: 'U' undergraduate, 'A' every status ('O', special undergraduate students, does not count)
const ugRows = rows => rows.filter(r => r[1] === 'U' || r[1] === 'A');
// Can an undergraduate of the department take the section: 'ok' there is a quota for the department or for everyone ·
// 'c' with the instructor's consent · 'no' no quota. A department can have both a quota row and a consent row, and with a
// quota no consent is needed. deptNo: department index (-1 = all)
function quotaState(rows, deptNo) {
  const has = st => ugRows(rows).some(r => (r[0] === deptNo || r[0] < 0) && r[2] === st);
  return has('u') ? 'ok' : has('c') ? 'c' : 'no';
}
function quotaBox(rows, q) {
  const mine = store.get('bi-mydept') || '';
  if (!rows.length) return h('div', { class: 'muted qline' }, 'Bölüm kontenjanları henüz girilmemiş');
  const names = list => { const out = list.map(r => q.d[r[0]]).filter(Boolean);
    return [...new Set(out)].sort((a, b) => a.localeCompare(b, 'en')).map((n, i) => [i ? ', ' : '', n === mine ? h('b', { title: 'Senin bölümün (planlayıcıdaki "Bölümüm")' }, deptName(n)) : deptName(n)]); };
  const ug = ugRows(rows), gr = rows.filter(r => r[1] === 'G' && r[2] === 'u');
  const line = (label, body) => body.length ? h('div', { class: 'muted qline' }, h('span', { class: 'ql' }, label), ' ', body) : null;
  const ugLine = (label, st) => line(label, quotaState(rows, -1) === st ? ['Bütün bölümler'] : names(ug.filter(r => quotaState(rows, r[0]) === st)));
  return [
    ugLine('Açık:', 'ok'),
    ugLine('Hoca onayıyla:', 'c'),
    ug.every(r => r[2] === '0') ? h('div', { class: 'muted qline' }, 'Lisans öğrencilerine kota yok') : null,
    line('Lisansüstü:', [...names(gr), ...(gr.some(r => r[0] < 0) ? ['bütün bölümler'] : [])].flat())];
}
// Changes in the sections of a course, from veri/degisim/<semester>.json: { since, c: { section: [[day, what, old, new], ...] } }.
// The scraper writes it, see note_changes() in boun_refresh.py.
const changeText = (name, known, old, now) => !old ? `${name} ${known}: ${now}` : !now ? `${name} kaldırıldı, eskisi ${old}` : `${name} değişti: ${old} yerine ${now}`;
// "M3 M4 Th2" -> "Pzt 11:00–12:50, Per 10:00–10:50"
function hoursText(hours) {
  const dayNo = d => DAYS.findIndex(([k]) => k === d);
  const ms = [...hours.matchAll(/([A-Z][a-z]?)(\d+)/g)].map(([, d, s]) => ({ d, s: +s })).sort((x, y) => dayNo(x.d) - dayNo(y.d) || x.s - y.s);
  return joinHours(ms, x => x.d).map(r => `${DAYSHORT[r.d] ?? r.d} ${start(r.a)}–${end(r.b)}`).join(', ');
}
const examText = d => examInfo(d)?.text ?? d;
const CHANGES = {
  s: (old, now) => now ? 'açıldı' : 'kapandı',
  h: (old, now) => changeText('saati', 'açıklandı', hoursText(old), hoursText(now)),
  r: (old, now) => changeText('dersliği', 'belli oldu', old, now),
  i: (old, now) => changeText('hocası', 'belli oldu', personName(old), personName(now)),
  f: (old, now) => changeText('finali', 'açıklandı', examText(old), examText(now)),
  x: (old, now) => {   // "LAB W5 | P.S. T3": only the kinds whose options differ
    const [a, b] = [old, now].map(x => x.split(' | ').filter(Boolean)), changed = [...a.filter(o => !b.includes(o)), ...b.filter(o => !a.includes(o))];
    return `${[...new Set(changed.map(o => o.replace(/ \S*\d.*$/, '')))].join(' ve ') || 'LAB/P.S.'} saatleri değişti`;
  },
};
const CHANGES_SHOWN = 8;
function changeList(b, file) {
  const seen = Object.entries(file?.c ?? {}).filter(([c]) => baseCode(c) === b)
    .flatMap(([c, list]) => [...groupBy(list, r => r[0])].map(([day, rs]) => ({ c, day, text: rs.map(([, what, old, now]) => CHANGES[what]?.(old, now)).filter(Boolean).join(', ') })))
    .sort((x, y) => y.day.localeCompare(x.day) || collator.compare(x.c, y.c));
  if (!seen.length) return [];
  // The same change in several sections on one day (16 new sections) is one row
  const rows = [...groupBy(seen, r => `${r.day} ${r.text}`).values()].map(([r, ...same]) => !same.length ? r
    : { ...r, c: `${same.length + 1} section`, text: `${[r, ...same].map(x => x.c.split('.')[1]).join(', ')}: ${r.text}` });
  const table = list => h('div', { class: 'flist' }, list.map(r => [h('b', { class: 'fcode' }, r.c), h('div', null, r.text, h('span', { class: 'muted' }, ` · ${fmtISO(r.day)}`))]));
  const older = rows.slice(CHANGES_SHOWN);
  return [h('h2', { class: 'sec' }, 'Değişiklikler', h('small', null, `${fmtISO(file.since)} sonrası`)),
    h('article', { class: 'card section fade' }, table(rows.slice(0, CHANGES_SHOWN)),
      older.length ? h('details', { class: 'chgmore' }, h('summary', null, `Daha eski ${older.length} değişiklik`), table(older)) : null)];
}
// "Final sınavı" section of a course page. all: the final exam schedule of the page's semester ({ term, rows, ex }).
function courseFinals(b, all) {
  const fr = finalsFor(b, all), t = DATA.terms[all.term];
  return fr.length ? [h('h2', { class: 'sec' }, 'Final sınavı', h('small', null, `${all.term} final programı`)),
    // One line per section: code.section · instructor · final (date time · room) · make-up. The final exam schedule only has
    // surnames, so the rows of two instructors with the same surname cannot be told apart (AD 213: two Erdoğans, two separate
    // rooms): those sections show both rooms joined with "ya da" (or).
    h('article', { class: 'card section fade' }, h('div', { class: 'flist' }, (() => {
      const bySec = new Map(), loose = [];
      for (const r of fr) {
        const w = finalWho(b, r[4], all.term);
        if (!w.secs.length) { loose.push([r, w]); continue; }
        for (const sc of w.secs) { if (!bySec.has(sc)) bySec.set(sc, { w, rows: [] }); bySec.get(sc).rows.push(r); }
      }
      const when = r => `${fmtISO(r[0], { day: 'numeric', month: 'short', weekday: 'short' })} ${r[1]}–${r[2]}`;
      // Rows with many rooms ("TÜM NEW HALL" [all of New Hall] = 21 rooms) show registration's short form; hovering shows the rooms
      const place = r => r[6]?.length > 6 && r[5] ? h('span', { title: r[6].join(', ') }, titleCase(r[5]))
        : r[6]?.length ? r[6].map((x, i) => [i ? ', ' : '', h('a', { href: `#/derslik/${enc(x)}` }, x)]) : (r[5] || 'derslik açıklanmadı');
      // Rows of the same kind (final or make-up): if the time is the same, the rooms are joined with "ya da"; if the times differ,
      // the times are written too
      const part = rows => {
        if (!rows.length) return null;
        const sameTime = rows.every(r => when(r) === when(rows[0]));
        return sameTime ? [when(rows[0]), ' · ', rows.map((r, i) => [i ? h('span', { class: 'muted' }, ' ya da ') : null, place(r)])]
          : rows.map((r, i) => [i ? h('span', { class: 'muted' }, ' ya da ') : null, when(r), ' · ', place(r)]);
      };
      const line = (code, w, rows) => {
        const fin = rows.filter(r => !r[7]), mz = rows.filter(r => r[7]);
        return [h('b', { class: 'fcode' }, code),
          h('div', null, w.name ? [h('span', { class: 'fname', title: w.both ? 'Final programında sadece soyadı yazıyor; bu derste aynı soyadlı birden çok hoca var, salonları ayırt edilemiyor' : null }, w.name), ' · '] : null,
            part(fin) ?? h('span', { class: 'muted' }, 'final programında yok'),
            mz.length ? [h('span', { class: 'muted' }, ' · Mazeret: '), part(mz)] : null)];
      };
      const order = [...bySec.keys()].sort((x, y) => x.localeCompare(y, 'en', { numeric: true }));
      return [...order.map(sc => { const { w, rows } = bySec.get(sc);
          return line(`${b}.${sc}`, { ...w, name: w.both ? personName(t.people[t.courses[`${b}.${sc}`][3]]) : w.name, both: w.both }, rows); }),
        ...loose.map(([r, w]) => line(b, w, [r]))];
    })()),
      h('p', { class: 'muted', style: 'font-size:13px;margin:6px 0 0' }, 'Kaynak: registration final programı. Saat aralığı slotun tamamı; sınavın kendisi daha kısa sürebilir.'))] : null;
}
function renderCourse(view, arg, _q, m) {
  const b = baseCode(arg);
  const ac = b ? allCourses().get(b) : null;
  if (b && !m.sections.has(b) && ac) m = model(ac.terms[0]);   // only in the other semester: this page shows that one, the choice stays for the other pages
  if (b && !m.sections.has(b) && /^[A-Z]{1,6} \w{2,4}$/.test(b)) return renderCourseArchive(view, b, m); // course not offered this year
  if (!b || !m.sections.has(b)) return renderCourseIndex(view, arg);
  const ext = courseExtra(b, m);
  const secs = m.sections.get(b).sort(collator.compare);
  const [title, cr] = m.t.courses[secs[0]];
  const exams = [...new Set(secs.map(c => m.t.courses[c][2]).filter(Boolean))];
  const dept = b.split(' ')[0];
  // Department quotas are in a separate file: when it arrives, the box in each section card is filled (otherwise the short list
  // from the registration schedule stays)
  veri(`kota/${m.term.replace('/', '-')}.json`).then(q => {
    if (!q) return;
    for (const el of view.querySelectorAll('.qbox[data-q]')) { const rows = q.s[el.dataset.q]; if (rows) el.replaceChildren(...[quotaBox(rows, q)].flat(Infinity).filter(Boolean)); }
  });
  const changes = h('div');
  veri(`degisim/${m.term.replace('/', '-')}.json`).then(file => changes.replaceChildren(...changeList(b, file)));
  // Registration only has the newest final exam schedule. Once it is about a later semester, this one's is in veri/finaller.
  const finals = h('div'), showFinals = all => { if (all) finals.replaceChildren(...(courseFinals(b, all) ?? [])); };
  if (DATA.finals?.term === m.term) showFinals(DATA.finals);
  else if (DATA.finals?.term > m.term) veri(`finaller/${m.term.replace('/', '-')}.json`).then(showFinals);
  add(view,
    h('nav', { class: 'crumbs' }, h('a', { href: '#/ders' }, 'Dersler'), '/', h('a', { href: `#/ders?p=${enc(dept)}` }, dept)),
    h('p', { class: 'eyebrow', style: 'margin:10px 0 0' }, codeLink(b)),
    h('h1', { class: 'title fade' }, withoutGroup(title)),
    h('div', { class: 'meta' }, TERMS.length > 1 ? h('div', { class: 'seg termseg', role: 'group', 'aria-label': 'Dönem' }, TERMS.map(t => h('button', {
        type: 'button', 'aria-pressed': String(t === m.term), disabled: !ac.terms.includes(t), title: ac.terms.includes(t) ? t : `${t} döneminde açılmıyor`,
        onclick: () => { state.term = t; store.set('bi-term', t); shell(); route(); } }, TERM_NAME(t) + (ac.terms.includes(t) ? '' : ' · yok')))) : null,
      h('a', { class: 'pill cimpill', href: cimCourseUrl(b), target: '_blank', rel: 'noopener' }, "Boğaziçi Çim'de yorumlar ↗"),
      cr ? h('span', { class: 'pill' }, `${cr} kredi`) : null, h('span', { class: 'pill' }, `${secs.length} section`), ext.often,
      exams.map(e => { const x = examInfo(e); return h('span', { class: `pill ${x && x.days >= 0 && x.days <= 14 ? 'acc' : ''}` }, `Final: ${x ? `${x.text} · ${x.rel}` : e}`); })),
    ext.about,
    h('h2', { class: 'sec' }, "Section'lar"),
    h('div', { class: 'grid-cards' }, secs.map(c => {
      const [, , exam, p] = m.t.courses[c];
      const mts = (m.byCode.get(c) ?? []);
      const kinds = groupBy(mts, x => x.kind);
      const rows = [...kinds].sort(([x], [y]) => (x !== '') - (y !== '') || collator.compare(x, y)).flatMap(([kind, list]) => {
        // Merge consecutive hours: Pzt (Mon) 13:00–14:50 · NH 401
        const sorted = [...list].sort((a, b2) => DAYS.findIndex(d => d[0] === a.d) - DAYS.findIndex(d => d[0] === b2.d) || a.s - b2.s);
        return joinHours(sorted, x => `${x.d}|${x.rooms}|${x.p}`).map(r => [h('dt', null, kind || DAYSHORT[r.d]), h('dd', null, kind ? `${DAYSHORT[r.d]} ` : '', `${start(r.a)}–${end(r.b)} · `,
          r.rooms.length ? r.rooms.map((x, i) => [i ? ', ' : '', h('a', { href: `#/derslik/${enc(x)}` }, x)]) : 'oda belirsiz',
          r.p >= 0 && r.p !== p ? [' · ', cimLink(m.t.people[r.p])] : null)]);
      });
      return h('article', { class: 'card section fade' },
        h('div', { class: 'sh' }, h('b', null, codeLink(c)), p >= 0 ? cimLink(m.t.people[p]) : h('span', { class: 'muted' }, 'STAFF'),
          p >= 0 ? h('a', { class: 'tolink', href: `#/hoca/${enc(m.t.people[p])}`, title: 'Hocanın BOUN Intelligence sayfası (program, ofis)' }, 'program') : null,
          sylLink(m.t.syl?.[c]), quotaLink(c, m.term)),
        rows.length ? h('dl', { class: 'meet' }, rows) : h('p', { class: 'muted', style: 'margin:0' }, 'Ders saati yayımlanmamış / çevrim içi'),
        m.t.dlv?.[c] ? h('div', { class: 'muted', style: 'font-size:13px' }, `İşleniş: ${m.t.dlv[c]}`) : null,
        h('div', { class: 'qbox', 'data-q': c }, m.t.dep?.[c] ? h('div', { class: 'muted qline' }, `Alabilen bölümler: ${m.t.dep[c]}`) : null),
        exam ? h('div', { class: 'muted', style: 'font-size:13px' }, `Final: ${exam}`) : null);
    })),
    changes,
    finals,
    (() => { const l = notesFor(b); return l.length ? [h('h2', { class: 'sec' }, 'Çıkmış sorular ve ders notları', h('small', null, `${l.length} dosya · ${noteSrcCount(l)}`)), noteLinks(l),
      h('p', { class: 'muted', style: 'font-size:13px;margin-top:10px' }, NOTE_FOOT)] : null; })(),
    ext.hist,
  );
}

// The department's semester-by-semester curriculum (on the Courses page, opens above the list). Courses go to the course
// page.
function currPanel(progs) {
  const AC = allCourses();
  const box = h('div', { class: 'currpanel fade' });
  const draw = name => {
    const sems = currSems(name), cr = cs => cs.reduce((t, c) => t + (+c[2] || 0), 0);
    box.replaceChildren(
      h('div', { class: 'cp-head' }, h('b', null, progShort(name)),
        progs.length > 1 ? h('select', { class: 'input', 'aria-label': 'Program', onchange: e => draw(e.target.value) }, progs.map(p => h('option', { value: p, selected: p === name ? true : null }, progShort(p)))) : null,
        h('span', { class: 'muted' }, `${sems.length} dönem · ${sems.reduce((t, [, cs]) => t + cr(cs), 0)} kredi`)),
      h('p', { class: 'muted cp-note' }, 'Bölümün bogazici.edu.tr sayfasındaki dönem dönem ders planı. Yeşil nokta: ' + TERMS.map(termLong).join(' ya da ') + ' programında var. Derse tıklayınca sayfası açılır.'),
      h('div', { class: 'cp-grid' }, sems.map(([no, cs]) => h('div', { class: 'cp-sem' },
        h('div', { class: 'cp-sh' }, h('b', null, `${no}. dönem`), h('span', null, `${cr(cs)} kredi`)),
        cs.map(([cd, nm, k]) => cd
          ? h('a', { class: 'cp-row', href: `#/ders/${enc(cd)}`, title: AC.has(cd) ? 'Şu an açılıyor' : 'Şu an açılmıyor' }, h('span', { class: `dot${AC.has(cd) ? ' on' : ''}` }), h('b', null, cd), h('span', null, nm), h('span', { class: 'cr' }, k))
          : h('div', { class: 'cp-row el' }, h('span', { class: 'dot' }), h('b', null, 'Seçmeli'), h('span', null, nm), h('span', { class: 'cr' }, k)))))));
  };
  draw(mainProg(progs));
  return box;
}

function renderCourseIndex(view, missing) {
  const AC = allCourses();
  const prefixes = [...new Set([...AC.keys()].map(b => b.split(' ')[0]))].sort(collator.compare);
  const qs = parseHash().q;
  const input = h('input', { class: 'input', type: 'search', placeholder: 'Kod ya da ad: cmpe 150, linear algebra…', style: 'flex:1;min-width:240px', value: missing ?? '' });
  let pre = prefixes.includes(qs.get('p')) ? qs.get('p') : '';
  const chips = h('div', { class: 'chips scrollx', style: 'margin-top:14px' });
  const out = h('div');
  const exams = h('div');
  const texts = new Map();   // code -> its search text, prepared once
  // "Bölümün programını gör" (see the department's program): shown if a department is selected, or if the code or the name of a
  // department is typed in the search box
  const currBox = h('div');
  let currOpen = false;
  const drawCurr = () => {
    const progs = pre ? currPrograms(pre) : progsForQuery(input.value);
    if (!progs.length) { currBox.replaceChildren(); currOpen = false; return; }
    currBox.replaceChildren(h('button', { class: `btn currbtn${currOpen ? ' on' : ''}`, type: 'button', 'aria-expanded': String(currOpen),
      onclick: () => { currOpen = !currOpen; drawCurr(); } }, currOpen ? 'Programı kapat' : progButtonText(progs)), ...(currOpen ? [currPanel(progs)] : []));
  };
  add(view, h('p', { class: 'eyebrow', style: 'margin-top:22px' }, `${TERMS.map(t => `${TERM_NAME(t)} ${t.slice(0, 9)}`).join(' + ')} · ${AC.size} ders`),
    h('h1', { class: 'title' }, 'Dersler'), h('div', { class: 'meta' }, input), chips, currBox, out, exams);
  const draw = () => {
    chips.replaceChildren(...prefixes.map(p => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(p === pre), onclick: () => { pre = pre === p ? '' : p; currOpen = false; go(pre ? `#/ders?p=${enc(pre)}` : '#/ders', true); draw(); } }, p)));
    drawCurr();
    const f = searchQuery(input.value), sq = squash(input.value), depts = new Set(deptsForQuery(input.value).map(([c]) => c));
    const textOf = (b, title) => texts.get(b) ?? texts.set(b, searchText(title, b)).get(b);
    // Order: codes that start with the typed text, codes that contain it, the courses of a department typed by name ("işletme"),
    // then matches in the course name, last the matches by meaning ("muhasebe" -> Accounting). -1: no match.
    const rk = (b, title) => {
      if (!f) return 0;
      const c = squash(b), hit = searchHit(f, textOf(b, title));
      return sq && c.startsWith(sq) ? 0 : sq && c.includes(sq) ? 1 : depts.has(b.split(' ')[0]) ? 2 : hit === 2 ? 3 : hit ? 4 : -1;
    };
    // The matching codes in that order; codes are compared character by character (101 < 48S).
    const ranked = (codes, titleOf) => codes.map(b => [rk(b, titleOf(b)), b]).filter(([r]) => r >= 0)
      .sort(([r, x], [s, y]) => r - s || x.localeCompare(y, 'en')).map(([, b]) => b);
    let list = [...AC.keys()];
    if (pre) list = list.filter(b => b.split(' ')[0] === pre);
    list = ranked(list, b => AC.get(b).title);
    // With text in the search, also the courses not offered this year (the archive list is downloaded on the first search):
    // under a separate heading
    if (f) loadCourseArch(ifUnchanged(input, draw));
    const arch = f && COURSE_ARCH?.c ? ranked(Object.keys(COURSE_ARCH.c).filter(b => !AC.has(b) && (!pre || b.split(' ')[0] === pre)), b => COURSE_ARCH.c[b][0]) : [];
    out.replaceChildren(); add(out,
      (f || pre) && !list.length && !arch.length ? emptyState('Bu isimde bir ders bulunamadı', 'Dersin kodunu doğru yazdığına emin misin?') : null,
      (f || pre) && !list.length ? null : f || pre ? h('h2', { class: 'sec' }, `${list.length} ders`) : h('p', { class: 'muted', style: 'margin-top:20px' }, 'Bir kod yaz ya da bölüm kısaltması seç.'),
      (f || pre) && list.length ? h('div', { class: 'list' }, list.slice(0, 200).map(b => {
        const terms = AC.get(b).terms, mm = model(terms.includes(state.term) ? state.term : terms[0]);
        const secs = mm.sections.get(b), [t, cr] = mm.t.courses[secs[0]], ex = examOf(mm, secs);
        const hasSyl = secs.some(c => mm.t.syl?.[c]);
        return h('a', { href: `#/ders/${enc(b)}` }, h('span', { class: 'k' }, b), h('span', { class: 'v' }, withoutGroup(t)), termTags(terms), hasSyl ? h('span', { class: 'sylmark' }, 'Syllabus') : null, notesFor(b).length ? h('span', { class: 'notemark' }, 'Çıkmış') : null, h('span', { class: 'x' }, `${secs.length} section${cr ? ` · ${cr} kr` : ''}${ex ? ` · final ${ex}` : ''}`));
      })) : null,
      arch.length ? [h('h2', { class: 'sec' }, 'Şu an açılmayan dersler', h('small', null, `${arch.length} ders · geçmiş dönemler ve bölüm katalogları`)),
        h('div', { class: 'list' }, arch.slice(0, 100).map(b => h('a', { href: `#/ders/${enc(b)}` }, h('span', { class: 'k' }, b),
          h('span', { class: 'v' }, courseTitle(COURSE_ARCH.c[b][0])), h('span', { class: 'x' }, archCourseSub(COURSE_ARCH, b).split(' · ').slice(1).join(' · ')))))] : null);
    // Upcoming finals (of the selected department, if any), always from the current semester: the picked semester may not have
    // its dates yet
    const m = model(curTerm());
    // The sections of a course can have different dates: the nearest exam that is still ahead is listed.
    // Every date is worked out once, because this list is rebuilt on each key press.
    const ahead = new Map([...new Set(Object.values(m.t.courses).map(v => v[2]))].map(d => [d, examInfo(d)]).filter(([, x]) => x && x.days >= 0 && x.days <= 21));
    const nextExam = secs => secs.map(c => ahead.get(m.t.courses[c][2])).filter(Boolean).sort((x, y) => x.days - y.days)[0];
    const soon = [...m.sections].filter(([b]) => !pre || b.startsWith(pre + ' ')).map(([b, secs]) => [b, nextExam(secs)])
      .filter(([, x]) => x).sort((x, y) => x[1].days - y[1].days || collator.compare(x[0], y[0]));
    exams.replaceChildren(...(soon.length && !f ? [h('h2', { class: 'sec' }, 'Yaklaşan finaller', h('small', null, pre || 'tümü · 3 hafta')),
      h('div', { class: 'list' }, soon.slice(0, pre ? 200 : 40).map(([b, x]) => h('a', { href: `#/ders/${enc(b)}` }, h('span', { class: 'k' }, b), h('span', { class: 'v' }, withoutGroup(m.t.courses[m.sections.get(b)[0]][0])), h('span', { class: 'x' }, `${x.text} · ${x.rel}`))))] : []));
  };
  input.addEventListener('input', draw);
  draw();
}

// =====================================================================
// View: Course planner
// The interface and logic were taken from Ömer Faruk Fidan's "Ders Planlayıcı" (course planner) draft (index.html); the data
// now comes from the embedded semester data (no step for loading JSON). Additions: the schedule bot,
// the warning for finals on the same day, candidate courses.
// =====================================================================
const dataBuilt = () => DATA.built ?? '';
const hasFinals = term => DATA.finals?.term === term && DATA.finals.rows.length > 0;
function plannerData(t, term = state.term) {
  // The planner's section format, built from the embedded semester data:
  // { id, disp, code, prefix, sec, name, cr, ects, instr, exam, req, meetings:[{d,s,r}], extras:[{type,instr,rooms,meetings}] }
  const main = new Map();
  for (const [c, k, , d, s, r] of t.m) if (!k) {
    const l = main.get(c) ?? main.set(c, []).get(c);
    if (!l.some(x => x.d === d && x.s === s)) l.push({ d, s, r });
  }
  const who = p => p >= 0 ? t.people[p] : 'STAFF';
  return {
    semester: term,
    sections: Object.entries(t.courses).map(([id, [name, cr, exam, p, ects, req]]) => {
      const [code, sec = ''] = id.split('.');
      return {
        id, disp: id, code, prefix: code.split(' ')[0], sec, name, cr, ects: ects ?? '', instr: who(p), exam: exam ?? '', req: req ?? '',
        syl: t.syl?.[id] ?? '', // link to the syllabus file the instructor uploaded to registration (if any)
        meetings: main.get(id) ?? [],
        extras: (t.ex?.[id] ?? []).map(([type, pi, ms]) => ({
          type, instr: who(pi), rooms: [...new Set(ms.map(x => x[2]).filter(Boolean))].join(', '),
          meetings: ms.map(([d, s, r]) => ({ d, s, r })),
        })),
      };
    }),
  };
}

// The planner's document and window listeners are tied to this, and route() removes them all when the page changes
let plListeners = new AbortController();
// Department curricula (DATA.curr: program name -> [[semester, [[code, name, credits], ...]], ...]) by department code.
// A program's code is the department code that appears most often among its courses. Mathematics and Science Education
// programs map to SCED, "(2. seçenek)" (2nd option) programs to the main program's code. Codes that are not departments,
// such as HUM and ESC, have no program.
let CURR_BY_CODE = null;
function currPrograms(code) {
  if (!CURR_BY_CODE) {
    CURR_BY_CODE = new Map();
    const pref = {};
    for (const [name, sems] of Object.entries(DATA.curr ?? {})) {
      if (name.startsWith('Matematik ve Fen Bilimleri Eğitimi')) { pref[name] = 'SCED'; continue; }
      const c = {};
      for (const [, cs] of sems) for (const [cd] of cs) if (cd) { const p = cd.split(' ')[0].toUpperCase(); c[p] = (c[p] || 0) + 1; }
      pref[name] = Object.entries(c).sort((a, b) => b[1] - a[1])[0]?.[0];
    }
    for (const name of Object.keys(pref)) {
      const p = pref[name.replace(/\s*\(2\. seçenek\)$/, '')] ?? pref[name];
      if (p) push(CURR_BY_CODE, p, name);
    }
  }
  return CURR_BY_CODE.get(code) ?? [];
}
const currSems = name => DATA.curr?.[name] ?? [];
const progShort = name => name.replace(/^Matematik ve Fen Bilimleri Eğitimi · /, '');
const progButtonText = progs => progs.length === 1 ? `${progShort(progs[0])} programını gör` : 'Bölümün programını gör';
// The program that opens first when there are several
const mainProg = progs => progs.find(p => !/2\. seçenek|Senate Decision|Integrated/.test(p)) ?? progs[0];
// Search by department name ("işletme" -> AD, "iktisat" -> EC, "bil" -> CMPE): from the program names in the curricula
// (program -> most frequent code) and the extra names below. The extra names are Turkish and English names for departments
// that have no program name or are known by another name.
const DEPT_ALIAS = {
  EC: ['İktisat', 'Economics'], AD: ['Management', 'Business Administration'], CMPE: ['Computer Engineering'], EE: ['Elektronik', 'Electrical Engineering'],
  IE: ['Industrial Engineering'], ME: ['Mechanical Engineering'], CE: ['Civil Engineering'], CHE: ['Chemical Engineering'], MATH: ['Mathematics'],
  PHYS: ['Physics'], CHEM: ['Chemistry'], BIO: ['Molecular Biology', 'Genetik'], PSY: ['Psychology'], SOC: ['Sociology'], HIST: ['History'],
  PHIL: ['Philosophy'], POLS: ['Political Science', 'Uluslararası İlişkiler', 'International Relations'], LING: ['Linguistics'],
  MIS: ['Management Information Systems', 'MIS'], INTT: ['International Trade', 'Dış Ticaret'], TR: ['Çeviri', 'Translation'],
  HTR: ['Atatürk İlkeleri', 'İnkılap Tarihi'], TK: ['Türkçe'], LAW: ['Hukuk', 'Law'], ED: ['Eğitim', 'Education'], CET: ['Öğretim Teknolojileri'],
};
let DEPT_NAMES = null;   // [[folded name, code]]
function deptsForQuery(q) {
  const f = fold(q.trim()).replace(/\s+/g, ' ');
  if (f.length < 2 || /\d/.test(f)) return [];
  if (!DEPT_NAMES) {
    DEPT_NAMES = [];
    currPrograms('');   // builds the program -> code map
    for (const [code, names] of CURR_BY_CODE) for (const n of names) DEPT_NAMES.push([fold(n.replace(/\s*\(2\. seçenek\)$/, '')), code]);
    for (const [code, names] of Object.entries(DEPT_ALIAS)) for (const n of names) DEPT_NAMES.push([fold(n), code]);
  }
  // 0: the name starts with the typed text ("bil" -> Bilgisayar Mühendisliği), 1: a word of the name starts with it
  // ("işletme" -> Turizm İşletmeciliği)
  const tier = new Map();
  for (const [n, code] of DEPT_NAMES) {
    const t = n.startsWith(f) ? 0 : n.split(/[\s·,&/-]+/).some(w => w.startsWith(f)) ? 1 : -1;
    if (t >= 0 && (!tier.has(code) || t < tier.get(code))) tier.set(code, t);
  }
  return [...tier].sort((a, b) => a[1] - b[1]).map(([c, t]) => [c, t]);
}

// More names for the "programını gör" button, by department code or by the branch name of a SCED program. They are not used in
// the course search, where "language" or "turkish" has to list the courses with that word in their name first.
const PROG_ALIAS = {
  BIO: ['Molecular Biology and Genetics', 'Biyoloji', 'MBG'], CET: ['Computer Education and Educational Technology', 'BÖTE'],
  ED: ['Educational Sciences', 'Rehberlik ve Psikolojik Danışmanlık', 'PDR', 'Guidance and Psychological Counseling'],
  EE: ['Electrical and Electronics Engineering'], EL: ['Western Languages and Literatures', 'İngiliz Dili ve Edebiyatı', 'İngiliz Edebiyatı', 'English Literature'],
  FLED: ['Foreign Language Education', 'İngilizce Öğretmenliği', 'English Language Teaching'], LAW: ['Faculty of Law'], MIS: ['YBS'],
  POLS: ['Political Science and International Relations'], PRED: ['Primary Education', 'Okul Öncesi Öğretmenliği', 'Early Childhood Education'],
  SCED: ['Mathematics and Science Education'], TKL: ['Turkish Language and Literature', 'Türk Edebiyatı'],
  TR: ['Translation and Interpreting Studies', 'Mütercim Tercümanlık'], TRM: ['Tourism Administration'],
  'Chemistry Education': ['Kimya Öğretmenliği'], 'Physics Education': ['Fizik Öğretmenliği'], 'Science Education': ['Fen Bilgisi Öğretmenliği'],
  'Primary Mathematics Education': ['İlköğretim Matematik Öğretmenliği'], 'Secondary Mathematics Education': ['Ortaöğretim Matematik Öğretmenliği'],
  'Secondary School Mathematics Education': ['Lise Matematik Öğretmenliği'],
};
// "Elektrik-Elektronik Mühendisliği" -> "ELEKTRIK ELEKTRONIK MUHENDISLIGI". "ve" and "and" are left out, so that they match nothing.
const progKey = s => fold(s).replace(/[^A-Z0-9]+/g, ' ').replace(/\b(VE|AND)\b/g, '').replace(/ +/g, ' ').trim();
const unspaced = s => s.replace(/ /g, '');
let PROG_NAMES = null;   // [[name as progKey, its programs]]
function progNames() {
  if (PROG_NAMES) return PROG_NAMES;
  PROG_NAMES = [];
  currPrograms('');   // builds the program -> code map
  const put = (names, progs) => { for (const n of names) PROG_NAMES.push([progKey(n), progs]); };
  for (const [code, progs] of CURR_BY_CODE) {
    put([...(DEPT_ALIAS[code] ?? []), ...(PROG_ALIAS[code] ?? [])], progs);
    for (const p of progs) {
      const [dept, branch] = p.replace(/\s*\([^)]*\)$/, '').replace('Integrated B.S. And M.S. Program In ', '').split(' · ');
      put([dept], progs);
      if (branch) put([branch, ...(PROG_ALIAS[branch] ?? [])], [p]);
    }
  }
  return PROG_NAMES;
}
// The programs of the department typed in a search box, by code ("ad") or by Turkish or English name ("işletme", "management").
// Only the closest matches: the whole name ("kimya" is not Kimya Mühendisliği), then names that start with the text, then
// names with a word that starts with it. The shortest name comes first.
function progsForQuery(q) {
  const code = fold(q.trim()), key = progKey(q), bare = unspaced(key);
  if (/^[A-Z]{2,5}$/.test(code) && currPrograms(code).length) return currPrograms(code);
  if (bare.length < 3) return [];
  const rank = n => unspaced(n) === bare ? 0 : unspaced(n).startsWith(bare) ? 1 : ` ${n}`.includes(` ${key}`) ? 2 : 3;
  const hits = progNames().map(([n, progs]) => ({ r: rank(n), n, progs })), best = Math.min(...hits.map(x => x.r));
  return best > 2 ? [] : [...new Set(hits.filter(x => x.r === best).sort((a, b) => a.n.length - b.n.length).flatMap(x => x.progs))];
}

// Semester picker in the planner header: current and past semesters with their number of sections
function plannerTermOptions(cur = state.term) {
  const opt = (t, d) => {
    const name = { 1: 'Güz', 2: 'Bahar', 3: 'Yaz' }[String(t).at(-1)] ?? '';
    const n = d ? Object.keys(d.courses).length : DATA.pastn?.[t];   // the scraper writes the counts of the past semesters into the data
    const more = n ? ` · ${n} section` : '';
    return `<option value="${escH(t)}"${t === cur ? ' selected' : ''}>${escH(t)} · ${name}${more}</option>`;
  };
  return [...TERMS].reverse().map(t => opt(t, DATA.terms[t])).join('')   // newest to oldest: spring first, then fall
    + PAST.map(t => opt(t)).join('');   // all semesters in one list, newest to oldest
}

function renderPlanner(view, _arg, _q, m) {
  view.append(document.getElementById('planner-tpl').content.cloneNode(true));
  const root = view.querySelector('.planner');
  plListeners = new AbortController();
  const { signal } = plListeners;
  {
    // Column dividers and height handle: dragging changes the width/height, a double click goes back to the default.
    const papp = root.querySelector('.papp');
    // On desktop the planner fits the screen exactly: the height of the navy header (its row can wrap) is passed to CSS
    const ptool = root.querySelector('.ptool');
    new ResizeObserver(() => root.style.setProperty('--pth', ptool.offsetHeight + 'px')).observe(ptool);
    const sz = (() => { try { return JSON.parse(store.get('bi-plsize') || '{}'); } catch { return {}; } })();
    const apply = () => { for (const [k, v] of Object.entries({ lw: sz.lw, rw: sz.rw, ph: sz.ph })) papp.style[v ? 'setProperty' : 'removeProperty'](`--${k}`, v ? v + 'px' : ''); };
    apply();
    const drag = (el, key, calc) => {
      el.addEventListener('pointerdown', e => {
        e.preventDefault(); el.setPointerCapture(e.pointerId); el.classList.add('drag'); root.classList.add('resizing');
        const start = { x: e.clientX, y: e.clientY, lw: root.querySelector('.papp > .left').offsetWidth, rw: root.querySelector('.papp > .right').offsetWidth, ph: papp.offsetHeight };
        const move = ev => { sz[key] = calc(start, ev); apply(); };
        const up = () => { el.classList.remove('drag'); root.classList.remove('resizing'); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); store.set('bi-plsize', JSON.stringify(sz)); window.dispatchEvent(new Event('resize')); };
        el.addEventListener('pointermove', move); el.addEventListener('pointerup', up);
      });
      el.addEventListener('dblclick', () => { delete sz[key]; apply(); store.set('bi-plsize', JSON.stringify(sz)); window.dispatchEvent(new Event('resize')); });
    };
    const cl = (v, a, b) => Math.round(Math.max(a, Math.min(b, v)));
    drag(root.querySelector('.psplit[data-s="l"]'), 'lw', (s, e) => cl(s.lw + e.clientX - s.x, 240, papp.offsetWidth - s.rw - 400));
    drag(root.querySelector('.psplit[data-s="r"]'), 'rw', (s, e) => cl(s.rw - (e.clientX - s.x), 220, papp.offsetWidth - s.lw - 400));
    drag(root.querySelector('.phsplit'), 'ph', (s, e) => cl(s.ph + e.clientY - s.y, 600, 2400));
  }
  const DAYS = [["M","Pzt","Pazartesi"],["T","Sal","Salı"],["W","Çar","Çarşamba"],["Th","Per","Perşembe"],["F","Cum","Cuma"],["St","Cmt","Cumartesi"]];
  const DAYNAME = Object.fromEntries(DAYS.map(d => [d[0], d[1]])); DAYNAME.Su = "Paz";
  const DAYORDER = {M:0,T:1,W:2,Th:3,F:4,St:5,Su:6};
  const SLOTS = Array.from({length:14}, (_, i) => i + 1);
  const hh = s => String(s + 8).padStart(2, "0");
  const tStart = s => `${hh(s)}:00`, tEnd = s => `${hh(s)}:50`;
  const PALETTE = [
    ["#DCEBFA","#2F6DB5"],["#DDF2E6","#2F8A57"],["#FBE9D3","#C77A1E"],["#EDE3F8","#7A4FB8"],
    ["#FADDE6","#BE3F68"],["#D9F1F2","#1F8A8F"],["#F3EFD2","#9A8A1C"],["#E6E9EE","#56657A"],
    ["#FBE1D6","#C4552E"],["#E0F0D8","#5A8A2E"]
  ];
  const $ = id => root.querySelector('#pl-' + id);
  const esc = s => String(s ?? "").replace(/[&<>"']/g, c => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]));

  // ---------- Storage (per semester) ----------
  // Past semesters have no quota link (registration deletes those pages); plans are saved separately for each semester.
  const term = state.plTerm || state.term, isPast = !!state.plTerm;
  const LS_KEY = "boun-planner-state-v1:" + term;
  // Saved plans, or null if there is no record or it is broken
  function readPlans(){
    try { const s = JSON.parse(store.get(LS_KEY)); return Array.isArray(s?.plans) && s.plans.length ? { ...s, cands: s.cands || [], elec: s.elec || [], elecN: s.elecN || 1 } : null; } catch { return null; }
  }
  // cands: candidate courses of the bot, elec: the ones among them that are electives, elecN: how many electives a schedule gets
  let st = { plans: [{ id: "p1", name: "Plan A", items: [] }], active: "p1", cands: [], elec: [], elecN: 1, ...readPlans() };
  function save(){
    for (const p of st.plans) for (const it of p.items) if (!it.was) markSeen(it);
    store.set(LS_KEY, JSON.stringify(st));
  }
  // Reads the plans again when another tab changes them, otherwise the next save in this tab would overwrite them. The plan
  // that is open in this tab stays open
  function syncPlans(){
    const saved = readPlans(); if (!saved) return;
    const { active } = st, candidates = () => JSON.stringify([st.cands, st.elec, st.elecN]), before = candidates();
    st = saved;
    if (st.plans.some(p => p.id === active)) st.active = active; else closePreview();
    if (candidates() !== before) clearDrafts();
    renderAll();
    if (!$("cm").hidden) redrawCurr();
  }
  const plan = () => st.plans.find(p => p.id === st.active) || st.plans[0];

  // ---------- Data ----------
  let DATA = null, SEC = new Map(), LIST = [], noHours = false, secsByPrefix = new Map();   // noHours: no section of the semester has hours (registration has not published them yet)
  const F = { q: "", pref: [], level: "", cells: new Set(), mode: "any", useEx: false, hideConf: false, hideNoTime: true, onlySyl: false, onlyHss: false, noReq: false, elig: "", camps: new Set() };
  const F_DEFAULT = { useEx: false, hideConf: false, hideNoTime: true, onlySyl: false, onlyHss: false, noReq: false, elig: "" };

  // ---------- Bölümüm (my department) ----------
  // Can my department take the section? From registration's quota page, undergraduate rows only.
  // veri/kota/<semester>.json = { d: [department names],
  //   s: { section: [[department index (-1 = ALL), status U/A/G/O, state u/c/0]] } }
  // Answer: what quotaState says ('ok', 'c', 'no') · 'none' the table is empty (department quotas not entered yet; in a new
  // semester close to half of the sections are like this) · null unknown (no data)
  let QD = null, myDept = store.get('bi-mydept') || '';
  function eligOf(s, dept = myDept){
    const rows = QD?.s[s.id];
    if (!dept || !rows) return null;
    if (!rows.length) return 'none';   // empty table: it could mean "no restriction" or "not entered yet", we cannot know, so it is not hidden
    return quotaState(rows, QD.d.indexOf(dept));
  }
  // Options of the department boxes. The saved department stays in the list even if this semester's table does not have it,
  // otherwise the choice could be neither seen nor cleared
  const deptChoices = saved => QD ? [...new Set([...QD.d, saved])].filter(Boolean).sort() : [];
  let previewId = null, shown = 150;

  function loadData(d){
    DATA = d;
    SEC = new Map(d.sections.map(s => [s.id, s]));
    // Course codes always have three characters (101, 48S, 58A): they are sorted character by character, not as numbers,
    // otherwise 48S would come before 101.
    LIST = d.sections.slice().sort((a, b) => a.code.localeCompare(b.code, "en") || a.sec.localeCompare(b.sec, "tr", {numeric:true}));
    noHours = LIST.length > 0 && !LIST.some(s => s.meetings.length);
    secsByPrefix = new Map(); for (const s of LIST) secsByPrefix.set(s.prefix, (secsByPrefix.get(s.prefix) || 0) + 1);
    for (const s of LIST) {
      s._hay = searchText(s.name, [s.disp, s.id, s.id.replace(" ", ""), s.code, s.instr, ...(s.extras || []).map(e => e.instr)].join(" "));
      const num = s.code.slice(s.prefix.length).trim();
      s._lvl = /^[1-4]/.test(num) ? "ug" : /^[5-9]/.test(num) ? "g" : "";
    }
    // Campus filter: campuses that have classes this semester; more than one can be selected
    const present = Object.keys(CAMP_SHORT).filter(c => LIST.some(s => campsOf(s.meetings.map(m => m.r)).includes(c)));
    for (const c of [...F.camps]) if (!present.includes(c)) F.camps.delete(c);
    $("camps").innerHTML = present.map(c => `<button type="button" data-c="${esc(c)}" aria-pressed="${F.camps.has(c)}">${esc(c)}</button>`).join("") || `<span class="hint">Bu dönemin ders saatleri ve derslikleri henüz yok.</span>`;
    $("term").innerHTML = plannerTermOptions(term);
    checkPlans();
    renderAll();
    const n = plan().items.filter(it => changesOf(it).length).length;
    if (n) toast(`Planındaki ${n} dersin bilgisi değişti. Ayrıntısı Programım'da.`);
  }

  // ---------- Helpers ----------
  const key = (d, s) => `${d}-${s}`;
  function mergeRuns(ms){
    const byDay = {};
    for (const m of ms) (byDay[m.d] ||= []).push(m);
    const out = [];
    for (const d of Object.keys(byDay).sort((a, b) => DAYORDER[a] - DAYORDER[b])) {
      const arr = byDay[d].slice().sort((a, b) => a.s - b.s);
      let cur = null;
      for (const m of arr) {
        if (cur && m.s <= cur.end + 1) { cur.end = Math.max(cur.end, m.s); if (m.r && !cur.rooms.includes(m.r)) cur.rooms.push(m.r); }
        else { cur = { d, start: m.s, end: m.s, rooms: m.r ? [m.r] : [] }; out.push(cur); }
      }
    }
    return out;
  }
  const fmt = ms => mergeRuns(ms).map(r => `${DAYNAME[r.d]} ${tStart(r.start)}–${tEnd(r.end)}`).join(", ");

  // ---------- Campus ----------
  // The campus of each meeting comes from its room. There is a warning when two back-to-back classes (with the 10-minute break
  // between them) are on different campuses.
  const CAMP_SHORT = { "Güney": "G", "Kuzey": "K", "Hisar": "H", "Uçaksavar": "U", "Kandilli": "Ka", "Kilyos": "Ki" };
  const campsOf = rooms => [...new Set(rooms.filter(Boolean).flatMap(r => r.split(/,\s*/)).map(campusOf).filter(c => c in CAMP_SHORT))];
  // Time + room + campus: "Pzt 11:00–13:50 · İB 201 · Güney". If no room is given, only the time is left.
  const fmtC = ms => mergeRuns(ms).map(r => {
    const cs = campsOf(r.rooms), rooms = [...new Set(r.rooms.flatMap(x => x.split(/,\s*/)).filter(Boolean))];
    return `${DAYNAME[r.d]} ${tStart(r.start)}–${tEnd(r.end)}${rooms.length ? " · " + rooms.join(", ") : ""}${cs.length ? " · " + cs.join("/") : ""}`;
  }).join(", ");
  function campusHops(items){
    const runs = [];
    for (const it of items) {
      const sec = SEC.get(it.id); if (!sec) continue;
      const parts = [["", sec.meetings]];
      for (const [t, idx] of Object.entries(it.extras || {})) if (sec.extras[idx]) parts.push([t, sec.extras[idx].meetings]);
      for (const [part, ms] of parts) for (const r of mergeRuns(ms)) runs.push({ ...r, id: it.id, part, camps: campsOf(r.rooms) });
    }
    const hops = [];
    for (const a of runs) for (const b of runs) {
      if (a === b || a.d !== b.d || b.start !== a.end + 1) continue;
      if (!a.camps.length || !b.camps.length || a.camps.some(c => b.camps.includes(c))) continue;
      hops.push({ d: a.d, s: a.end, a, b });
    }
    return hops.sort((x, y) => DAYORDER[x.d] - DAYORDER[y.d] || x.s - y.s);
  }
  const hopFar = x => [x.a.camps[0], x.b.camps[0]].sort().join("-") !== "Güney-Kuzey";
  const hopText = x => `${DAYNAME[x.d]} ${tEnd(x.s)} ${disp(x.a.id)}${x.a.part ? " " + x.a.part : ""} (${x.a.camps.join("/")}, ${x.a.rooms.join(", ")}) → ${tStart(x.s + 1)} ${disp(x.b.id)}${x.b.part ? " " + x.b.part : ""} (${x.b.camps.join("/")}, ${x.b.rooms.join(", ")})`;
  const hopNote = x => hopFar(x) ? "10 dakikalık arada yetişmek çok zor" : "10 dakikada yürünür ama sıkı";

  function extraGroups(sec){
    const g = new Map();
    (sec.extras || []).forEach((e, i) => { const t = e.type || "EK"; if (!g.has(t)) g.set(t, []); g.get(t).push(i); });
    return g;
  }
  function itemMeetings(item){
    const sec = SEC.get(item.id); if (!sec) return [];
    const ms = sec.meetings.map(m => ({ ...m, part: "" }));
    for (const [type, idx] of Object.entries(item.extras || {})) {
      const e = sec.extras[idx]; if (e) ms.push(...e.meetings.map(m => ({ ...m, part: type })));
    }
    return ms;
  }
  function occupancy(excludeId){
    const occ = new Map();
    for (const it of plan().items) {
      if (it.id === excludeId) continue;
      for (const m of itemMeetings(it)) { const k = key(m.d, m.s); if (!occ.has(k)) occ.set(k, new Set()); occ.get(k).add(it.id); }
    }
    return occ;
  }
  function conflictsWith(ms, excludeId, occ){
    occ = occ || occupancy(excludeId);
    const out = new Set();
    for (const m of ms) for (const id of occ.get(key(m.d, m.s)) || []) if (id !== excludeId) out.add(id);
    return out;
  }
  function conflictDetail(ms, excludeId, occ){
    occ = occ || occupancy(excludeId);
    const out = new Map();
    for (const m of ms) for (const id of occ.get(key(m.d, m.s)) || []) {
      if (id === excludeId) continue;
      if (!out.has(id)) out.set(id, []);
      if (!out.get(id).some(x => x.d === m.d && x.s === m.s)) out.get(id).push({ d: m.d, s: m.s });
    }
    return out;
  }
  const confText = det => [...det].map(([id, ms]) => `${disp(id)} (${fmt(ms)})`).join(", ");
  const disp = id => (SEC.get(id) || {}).disp || id;
  const colorOf = id => { let h = 0; for (const c of id) h = (h * 31 + c.charCodeAt(0)) >>> 0; return PALETTE[h % PALETTE.length]; };

  let toastT;
  function toast(msg, err){ const t = $("toast"); t.textContent = msg; t.className = "toast show" + (err ? " err" : ""); clearTimeout(toastT); toastT = setTimeout(() => t.className = "toast", 3200); }

  // ---------- What changed since you last looked ----------
  // Every course in a plan keeps the hours, rooms and instructor you last saw:
  // it.was = { ms: meetings, who: instructor, x: { LAB: meetings of the chosen LAB } }
  // When registration changes them, the plan panel shows the old and the new until you press "Tamam".
  const seenExtra = (it, type) => SEC.get(it.id).extras[it.extras[type]]?.meetings;
  function markSeen(it){
    const s = SEC.get(it.id); if (!s) return;
    it.was = { ms: s.meetings, who: s.instr, x: Object.fromEntries(Object.keys(it.extras || {}).map(t => [t, seenExtra(it, t)])) };
  }
  const hoursKey = ms => ms.map(m => key(m.d, m.s)).sort().join();
  const roomsOf = ms => [...new Set(ms.flatMap(m => (m.r || "").split(/,\s*/)).filter(Boolean))].sort().join(", ");
  // Older data than the plans were last checked with (the saved copy without internet, or a tab left open) shows no changes,
  // otherwise it would report them backwards.
  const isCurrent = () => !isPast && !(st.built > dataBuilt());
  // A chosen LAB/P.S. is stored by its place in the section's list, and that list can change. This finds the same hours again;
  // if they are gone from a list with several options, nothing stays chosen and changesOf reports it.
  function findExtras(it){
    const s = SEC.get(it.id); if (!s || !it.was) return;
    for (const [type, was] of Object.entries(it.was.x)) {
      if (!was || !(type in it.extras)) continue;
      const same = extraGroups(s).get(type) || [], hits = same.filter(i => hoursKey(s.extras[i].meetings) === hoursKey(was));
      if (hits.includes(it.extras[type])) continue;
      const i = hits.find(i => roomsOf(s.extras[i].meetings) === roomsOf(was)) ?? hits[0] ?? (same.length === 1 ? same[0] : undefined);
      if (i === undefined) delete it.extras[type]; else it.extras[type] = i;
    }
  }
  function checkPlans(){
    const items = st.plans.flatMap(p => p.items);
    if (!items.length || !isCurrent()) return;
    items.forEach(findExtras);
    st.built = dataBuilt();
    save();
  }
  // The changes of one plan item as sentences
  function changesOf(it){
    const s = SEC.get(it.id), was = it.was, out = [];
    if (!s || !was || !isCurrent()) return out;
    const compare = (what, old, now) => {
      if (hoursKey(old) !== hoursKey(now)) out.push(what + changeText("saati", "açıklandı", fmt(old), now.length ? fmtC(now) : ""));
      else if (roomsOf(old) !== roomsOf(now)) out.push(what + changeText("dersliği", "belli oldu", roomsOf(old), roomsOf(now)));
    };
    compare("", was.ms, s.meetings);
    for (const [type, old] of Object.entries(was.x)) {
      if (!old) continue;
      if (type in it.extras) compare(`${type} `, old, seenExtra(it, type));
      else out.push(`seçtiğin ${type} saati artık yok (${fmt(old)}), yeniden seç`);
    }
    const nameOf = n => !n || n === "STAFF" ? "" : personName(n);
    if (squash(nameOf(was.who)) !== squash(nameOf(s.instr))) out.push(changeText("hocası", "belli oldu", nameOf(was.who), nameOf(s.instr)));
    return out;
  }

  // ---------- Actions ----------
  function addSection(id){
    const p = plan(); if (p.items.some(i => i.id === id)) return;
    const sec = SEC.get(id);
    const conf = conflictsWith(sec.meetings, id);
    p.items.push({ id, extras: {} });
    save(); renderAll();
    toast(conf.size ? `${sec.disp} eklendi (çakışmalı)` : `${sec.disp} eklendi`);
  }
  function removeSection(id){ const p = plan(); p.items = p.items.filter(i => i.id !== id); save(); renderAll(); }
  function toggleExtra(id, type, idx){
    const it = plan().items.find(i => i.id === id); if (!it) return;
    it.extras ||= {};
    if (it.extras[type] === idx) { delete it.extras[type]; delete it.was?.x[type]; save(); renderAll(); return; }
    const e = SEC.get(id).extras[idx];
    const conf = conflictsWith(e.meetings, id);
    it.extras[type] = idx;
    if (it.was) it.was.x[type] = e.meetings;
    save(); renderAll();
    if (conf.size) toast(`Bu ${type} saati ${[...conf].map(disp).join(", ")} ile çakışıyor; takvimde kırmızı görünür.`);
  }
  function toggleCells(keys, force){
    const addMode = force !== undefined ? force : !keys.every(k => F.cells.has(k));
    for (const k of keys) addMode ? F.cells.add(k) : F.cells.delete(k);
    shown = 150; renderCells(); renderResults(); renderDrafts();
  }
  // When the candidates change, the old schedules are no longer valid
  function setCands(codes){ st.cands = codes; st.elec = st.elec.filter(c => codes.includes(c)); clearDrafts(); save(); renderResults(); renderDrafts(); }
  function setElective(code, on){ st.elec = [...st.elec.filter(c => c !== code), ...(on ? [code] : [])]; clearDrafts(); save(); renderDrafts(); }
  const toggleCand = code => setCands(st.cands.includes(code) ? st.cands.filter(c => c !== code) : [...st.cands, code]);
  // When the plan changes, the calendar shows that plan and the bot's preview closes
  function openPlan(id){ st.active = id; icsNote = ""; closePreview(); save(); renderAll(); }

  // ---------- Filtering ----------
  // "TK" matches only TK courses (not TKL), "TK2" the TK courses whose number starts with 2. If the department code is not
  // complete ("CH"), every code that starts with it matches
  function codeHit(s, typed){
    const [, dept, num] = typed.match(/^([A-Z]*)(.*)$/);
    return secsByPrefix.has(dept) ? s.id.startsWith(`${dept} ${num}`) : s.id.replace(" ", "").startsWith(typed);
  }
  function inCells(ms){ return ms.some(m => F.cells.has(key(m.d, m.s))); }
  function allInCells(ms){ return ms.length > 0 && ms.every(m => F.cells.has(key(m.d, m.s))); }
  function matchTime(s){
    if (!F.cells.size) return true;
    const ex = F.useEx ? (s.extras || []) : [];
    if (F.mode === "any") return inCells(s.meetings) || ex.some(e => inCells(e.meetings));
    if (F.mode === "none") {
      // Avoiding the selection: none of the class hours are in the selected cells; if LAB/P.S. are taken into account, at least one
      // option in each group must avoid them too.
      if (inCells(s.meetings)) return false;
      if (!F.useEx) return true;
      for (const idxs of extraGroups(s).values()) if (!idxs.some(i => !inCells(s.extras[i].meetings))) return false;
      return true;
    }
    if (!allInCells(s.meetings)) return false;
    if (!F.useEx) return true;
    for (const idxs of extraGroups(s).values()) {
      if (!idxs.some(i => allInCells(s.extras[i].meetings))) return false;
    }
    return true;
  }
  function filtered(){
    const q = searchQuery(F.q);
    const occ = F.hideConf ? occupancy(null) : null;
    // When a full course code is searched (e.g. MATH 101 clicked in a program), the department code filter is not applied
    const exactQ = /^[a-z]{2,5}\s?\d{3}[a-z0-9]?$|^[a-z]{2,5}\s?\d{2}[a-z]$/i.test(F.q.trim());
    // Order: first the codes that start with the typed text (math -> MATH 101, 102, ...), then those that contain it, last the
    // matches in the name/instructor; each group is in code order (smallest to largest).
    const qq = squash(F.q);
    const rank = s => { const c = squash(s.code); return !qq ? 0 : c.startsWith(qq) ? 0 : c.includes(qq) ? 1 : searchHit(q, s._hay) === 2 ? 2 : 3; };
    // If a department name is typed ("işletme", "iktisat", "bil"), that department's courses are included too, at the top: first
    // the departments whose name starts with the typed text, and at the same level the department with more sections
    // ("bi" -> CMPE). Course name and instructor matches come after them.
    const dh = exactQ ? [] : deptsForQuery(F.q);
    const dRank = new Map(dh.map(([c, t]) => [c, t * 1e6 - (secsByPrefix.get(c) || 0)]));
    const dOrder = new Map([...dRank].sort((a, b) => a[1] - b[1]).map(([c], i) => [c, i]));
    return LIST.filter(s => {
      if (F.hideNoTime && !noHours && !s.meetings.length) return false;   // if no hours are published at all, sections without hours are not hidden
      if (F.onlySyl && !s.syl) return false;
      if (F.onlyHss && !HSS.has(s.code)) return false;
      if (F.noReq && reqPlain(s.code)) return false;
      if (F.elig && myDept) { const e = eligOf(s); if (e === 'no' || (e === 'c' && F.elig === 'ok')) return false; }
      if (F.camps.size && !campsOf(s.meetings.map(m => m.r)).some(c => F.camps.has(c))) return false;
      if (F.level && s._lvl !== F.level) return false;
      if (F.pref.length && !exactQ && !F.pref.some(p => codeHit(s, p))) return false;
      if (q && !searchHit(q, s._hay) && !dOrder.has(s.prefix)) return false;
      if (!matchTime(s)) return false;
      if (occ && !plan().items.some(i => i.id === s.id) && conflictsWith(s.meetings, s.id, occ).size) return false;
      return true;
    }).sort((x, y) => (dOrder.get(x.prefix) ?? 1e9) - (dOrder.get(y.prefix) ?? 1e9) || rank(x) - rank(y));
  }

  // "Bölümün programını gör": the programs of the department in the "Bölüm kodları" (department codes) box, if there is only one.
  // If that box is empty, of the department whose code or name is typed in the search box ("ad", "işletme", "management")
  const shownProgs = () => {
    const d = [...new Set(F.pref.map(p => p.replace(/\d.*$/, "")).filter(Boolean))];
    if (d.length) return d.length === 1 ? currPrograms(d[0]) : [];
    // If a course in the program was clicked (course code in the search box), the button of the last opened program stays
    return /^[A-Z]{2,5}\s?\d\w\w$/.test(fold(F.q.trim())) ? lastProgs : progsForQuery(F.q);
  };
  let lastProgs = [];
  function syncCurrBtn(){
    const progs = shownProgs();
    $("currBtn").hidden = !progs.length;
    if (progs.length) $("currBtn").textContent = progButtonText(progs);
  }
  function openCurr(){
    const progs = shownProgs(); if (!progs.length) return;
    // The same programs again: the one that was picked in the window last time
    const name = progs.join() === lastProgs.join() ? currName : mainProg(progs);
    lastProgs = progs;
    $("cm").hidden = false; drawCurr(name);
  }
  function closeCurr(){ $("cm").hidden = true; $("currBtn").focus(); }
  let currName = "";
  // Redraws the open curriculum window (stars and marks) without losing its scroll position
  function redrawCurr(){ const panel = () => $("cm").querySelector(".cm-panel"), top = panel().scrollTop; drawCurr(currName); panel().scrollTop = top; }
  function drawCurr(name){
    currName = name;
    const progs = shownProgs(), sems = currSems(name);
    const offered = new Set(LIST.map(s => s.code)), mine = new Set(plan().items.map(i => SEC.get(i.id)?.code).filter(Boolean));
    const total = sems.reduce((t, [, cs]) => t + cs.reduce((u, c) => u + (+c[2] || 0), 0), 0);
    $("cm").innerHTML = `<div class="cm-panel" role="dialog" aria-label="${esc(name)} ders programı">
      <div class="cm-head"><b>${esc(progShort(name))}</b>${progs.length > 1 ? `<select id="pl-cmProg" aria-label="Program">${progs.map(p => `<option value="${esc(p)}"${p === name ? " selected" : ""}>${esc(progShort(p))}</option>`).join("")}</select>` : ""}
        <span class="hint">${sems.length} dönem · ${total} kredi</span><button class="btn small" type="button" data-cm-close>Kapat</button></div>
      <p class="cm-note">Bölümün bogazici.edu.tr sayfasındaki dönem dönem ders planı. Yeşil nokta: bu dönem açılıyor. Bir derse tıklayınca section'ları listede gösterilir. ☆ ile dersi program oluşturma botuna aday eklersin, dönem başlığındaki ☆ o dönemin açılan bütün derslerini ekler.</p>
      <div class="cm-grid">${sems.map(([no, cs]) => {
        const open = [...new Set(cs.map(c => (c[0] || "").toUpperCase()).filter(c => c && offered.has(c)))];
        const all = open.length && open.every(c => st.cands.includes(c));
        return `<div class="cm-sem"><div class="cm-sh"><b>${esc(no)}. dönem</b><span>${cs.reduce((t, c) => t + (+c[2] || 0), 0)} kredi</span>${open.length ? `<button type="button" class="cm-star sem${all ? " on" : ""}" data-cm-sem="${esc(open.join(","))}" aria-pressed="${!!all}" title="${all ? "Bu dönemin derslerini adaylardan çıkar" : `Bu dönemin açılan ${open.length} dersini adaylara ekle`}">${all ? "★" : "☆"}</button>` : ""}</div>${cs.map(([cd, nm, cr]) => {
        const code = (cd || "").toUpperCase(), on = st.cands.includes(code);
        const star = offered.has(code) ? `<button type="button" class="cm-star${on ? " on" : ""}" data-cm-star="${esc(code)}" aria-pressed="${on}" title="${on ? "Adaylardan çıkar" : "Program oluşturma botu için adaylara ekle"}">${on ? "★" : "☆"}</button>` : `<span class="cm-star none"></span>`;
        return code ? `<div class="cm-line${mine.has(code) ? " mine" : ""}"><button type="button" class="cm-row" data-code="${esc(code)}" title="${offered.has(code) ? "Bu dönem açılıyor" : "Bu dönem açılmıyor"}"><span class="dot${offered.has(code) ? " on" : ""}"></span><b>${esc(code)}</b><span>${esc(nm)}</span><span class="cr">${esc(cr)}</span></button>${star}</div>`
          : `<div class="cm-line"><div class="cm-row el"><span class="dot"></span><b>Seçmeli</b><span>${esc(nm)}</span><span class="cr">${esc(cr)}</span></div><span class="cm-star none"></span></div>`;
      }).join("")}</div>`; }).join("")}</div></div>`;
    $("cm").querySelector("[data-cm-close]").focus();
  }

  // Number on the "Tüm filtreler" (all filters) button: options that differ from the default + number of selected campuses
  function syncFilterCount(){
    const n = Object.entries(F_DEFAULT).filter(([k, v]) => F[k] !== v).length + F.camps.size;
    $("fcount").hidden = !n; $("fcount").textContent = n;
  }

  // ---------- Render: results ----------
  function renderResults(){
    if (!DATA) return;
    const res = filtered();
    const inPlan = new Set(plan().items.map(i => i.id));
    const occ = occupancy(null);
    if (previewId && !res.slice(0, shown).some(s => s.id === previewId)) { previewId = null; renderCal(); }
    // If sections without hours (thesis, project, online) are hidden, their number is written too, to explain the difference
    // between the total in the picker and the list
    let hid = 0;
    if (F.hideNoTime && !noHours) { F.hideNoTime = false; hid = filtered().length - res.length; F.hideNoTime = true; }
    $("resCount").textContent = `${res.length} section bulundu`;
    $("resCount").title = hid ? `Saati olmayan ${hid} section (tez, proje, çevrim içi) gizli. Göstermek için Tüm filtreler.` : "";
    if (hid) $("resCount").append(h("span", { class: "muted" }, ` · ${hid} saatsiz gizli`));
    const html = res.slice(0, shown).map(s => {
      const has = inPlan.has(s.id), cand = st.cands.includes(s.code);
      const conf = has ? new Map() : conflictDetail(s.meetings, s.id, occ);
      const g = extraGroups(s);
      const ex = [...g].map(([t, a]) => `${a.length} ${esc(t)}`).join(", ");
      return `<div class="card${has ? " inplan" : ""}" data-id="${esc(s.id)}">
        <div class="top"><span class="code">${plCodeHTML(s.disp, esc)}</span><span class="cr">${esc(s.cr || "–")} kr / ${esc(s.ects || "–")} AKTS</span>${sylHTML(s.syl, esc)}${isPast ? '' : quotaHTML(s.id, esc)}${noteBtnHTML(s.code)}</div>
        <div class="act">
          <button class="btn small star${cand ? " on" : ""}" data-act="cand" title="${cand ? "Adaylardan çıkar" : "Program oluşturma botu için adaylara ekle (tüm section'ları)"}" aria-pressed="${cand}">${cand ? "★" : "☆"}</button>
          <button class="btn small ${has ? "danger" : "primary"}" data-act="${has ? "rm" : "add"}">${has ? "Çıkar" : "Ekle"}</button>
        </div>
        <div class="name">${esc(s.name)}</div>
        <div class="ins">${plPersonHTML(s.instr, esc)}</div>
        <div class="when">${s.meetings.length ? esc(fmtC(s.meetings)) : "Saat bilgisi yok"}</div>
        ${(e => e === 'none' && F.elig ? `<div class="ex elig">Kontenjan henüz girilmemiş</div>` : e === 'c' ? `<div class="ex elig" title="Kontenjan sayfasında bölümüne kota yok; bölüm dışından öğrenciler hoca onayıyla (consent) alabiliyor.">Bölümün için hoca onayı gerekir</div>` : e === 'no' ? `<div class="warn" title="Kontenjan sayfasında bölümüne ya da bütün bölümlere lisans kotası yok.">Bölümüne kontenjan yok</div>` : "")(eligOf(s))}
        ${ex ? `<div class="ex">Ek oturum seçenekleri: ${ex}</div>` : ""}
        ${s.exam || s.req ? `<div class="ex">${s.exam ? `Final ${esc(s.exam)}` : ""}${s.exam && s.req ? " · " : ""}${s.req ? `<b class="reqd" title="Bu section registration'da bu bölümler için zorunlu ders olarak işaretli">Zorunlu: ${esc(s.req)}</b>` : ""}</div>` : ""}
        ${reqPlain(s.code) ? `<div class="ex">Ön koşul: ${esc(reqPlain(s.code))}</div>` : ""}
        ${conf.size ? `<div class="warn">Çakışıyor: ${esc(confText(conf))}</div>` : ""}
        ${!has && plan().items.length ? campusHops([...plan().items, { id: s.id }]).filter(x => x.a.id === s.id || x.b.id === s.id).map(x => `<div class="warn hop">Kampüs geçişi: ${esc(hopText(x))}</div>`).join("") : ""}
      </div>`;
    }).join("");
    $("results").innerHTML = (html || `<div class="empty" style="padding:16px">Bu filtrelere uyan ders yok. Saat seçimini genişletmeyi ya da bölüm kodunu kontrol etmeyi dene.</div>`) +
      (res.length > shown ? `<button class="btn more" id="pl-moreBtn">${res.length - shown} section daha göster</button>` : "");
  }

  // ---------- Render: calendar ----------
  function buildCal(){
    const cal = $("cal");
    let h = `<div class="corner"></div>` + DAYS.map(d => `<div class="dh" data-day="${d[0]}" title="${d[2]} gününün tamamını seç">${d[1]}</div>`).join("");
    h += `<div class="times">` + SLOTS.map(s => `<div class="tl" data-slot="${s}" title="Bu saati tüm günlerde seç"><b>${tStart(s)}</b><span>slot ${s}</span></div>`).join("") + `</div>`;
    h += DAYS.map(d => `<div class="day" data-d="${d[0]}">` + SLOTS.map(s => `<div class="cell${s === 4 ? " lunch" : ""}" data-k="${key(d[0], s)}"></div>`).join("") + `</div>`).join("");
    cal.innerHTML = h;
  }
  function renderCells(){
    root.querySelectorAll("#pl-cal .cell").forEach(c => c.classList.toggle("sel", F.cells.has(c.dataset.k)));
    const n = F.cells.size;
    $("selInfo").classList.toggle("off", !n);
    $("selClear").classList.toggle("hidden", !n);
    if (!n) { $("selText").textContent = "Saat seçmek için takvimde hücrelere tıkla ya da sürükle."; return; }
    const ms = [...F.cells].map(k => { const [d, s] = k.split("-"); return { d, s: +s }; });
    const txt = fmt(ms);
    $("selText").textContent = txt.length > 90 ? `${n} saat seçili` : txt;
  }
  function layoutDay(blocks){
    blocks.sort((a, b) => a.start - b.start || b.end - a.end);
    let cluster = [], cEnd = -1;
    const flush = () => { const cols = Math.max(...cluster.map(b => b.col)) + 1; cluster.forEach(b => b.cols = cols); cluster = []; };
    const colEnds = [];
    for (const b of blocks) {
      if (cluster.length && b.start > cEnd) { flush(); colEnds.length = 0; }
      let c = colEnds.findIndex(e => e < b.start);
      if (c < 0) { c = colEnds.length; colEnds.push(b.end); } else colEnds[c] = b.end;
      b.col = c; cluster.push(b); cEnd = Math.max(cEnd, b.end);
    }
    if (cluster.length) flush();
  }
  function renderCal(){
    root.querySelectorAll("#pl-cal .blk").forEach(b => b.remove());
    if (!DATA) return;
    const blocks = [];
    // Schedule bot preview: the courses of that schedule are shown with dashed lines in place of your own plan.
    const items = draftPrev ? draftPrev.items : plan().items;
    for (const it of items) {
      const sec = SEC.get(it.id); if (!sec) continue;
      // Instructor of each block: the section's instructor for the main course, that meeting's instructor for a P.S./LAB
      const parts = [["", sec.meetings, sec.instr]];
      for (const [t, idx] of Object.entries(it.extras || {})) if (sec.extras[idx]) parts.push([t, sec.extras[idx].meetings, sec.extras[idx].instr]);
      for (const [part, ms, ins] of parts) for (const r of mergeRuns(ms)) blocks.push({ ...r, id: it.id, part, sec, ins, prev: !!draftPrev });
    }
    if (!draftPrev && previewId && SEC.get(previewId) && !plan().items.some(i => i.id === previewId)) {
      const sec = SEC.get(previewId);
      for (const r of mergeRuns(sec.meetings)) blocks.push({ ...r, id: previewId, part: "", sec, ins: sec.instr, prev: true });
    }
    const real = blocks.filter(b => !b.prev || draftPrev);
    for (const b of blocks) {
      b.conf = real.some(o => o !== b && o.id !== b.id && o.d === b.d && o.start <= b.end && b.start <= o.end);
    }
    const hops = campusHops(items);
    for (const b of blocks) {
      b.camps = campsOf(b.rooms);
      b.hop = hops.filter(x => x.d === b.d && ((x.a.id === b.id && x.a.part === b.part && x.a.end === b.end) || (x.b.id === b.id && x.b.part === b.part && x.b.start === b.start)));
    }
    const row = parseFloat(getComputedStyle(root).getPropertyValue("--row")) || 40;
    // A day with a conflict gets wider with the number of courses side by side (each block at least 74px); the calendar scrolls
    // sideways if needed.
    const width = {};
    for (const [d] of DAYS) { const bs = blocks.filter(b => b.d === d); if (bs.length) { layoutDay(bs); width[d] = Math.max(...bs.map(b => b.cols)); } }
    $("cal").style.gridTemplateColumns = "62px " + DAYS.map(([d]) => { const n = width[d] || 1; return n > 1 ? `minmax(${n * 74}px, ${1 + (n - 1) / 2}fr)` : "minmax(52px, 1fr)"; }).join(" ");
    // The calendar is at least as wide as its columns together, so that overflowing days are not cut off and the middle panel
    // scrolls sideways.
    $("cal").style.setProperty("--calmin", 64 + DAYS.reduce((s, [d]) => { const n = width[d] || 1; return s + (n > 1 ? n * 74 : 52); }, 0) + "px");
    for (const [d] of DAYS) {
      const bs = blocks.filter(b => b.d === d); if (!bs.length) continue;
      const col = root.querySelector(`#pl-cal .day[data-d="${d}"]`);
      for (const b of bs) {
        const [bg, fg] = colorOf(b.id);
        const el = document.createElement("div");
        el.className = "blk" + (b.conf ? " conf" : "") + (b.hop.length ? " hop" : "") + (b.prev && !draftPrev ? " prev" : "") + (draftPrev ? " drf" : "");
        const w = 100 / b.cols;
        el.title = `${b.sec.disp}${b.part ? " " + b.part : ""}  ${b.sec.name}\n${DAYNAME[b.d]} ${tStart(b.start)}–${tEnd(b.end)}${b.rooms.length ? "  " + b.rooms.join(", ") : ""}\n${b.ins || b.sec.instr}${b.camps.length ? "\nKampüs: " + b.camps.join(", ") : ""}${b.conf ? "\nÇAKIŞIYOR" : ""}${b.hop.map(x => "\nKAMPÜS GEÇİŞİ: " + hopText(x) + " (" + hopNote(x) + ")").join("")}${b.prev ? "" : "\n(Takvimde saat seçmek için tıklayabilirsin)"}`;
        // The box starts right below the hour line and ends at the next hour line (the only gap between boxes is the 1px line).
        el.style.cssText = `top:${(b.start - 1) * row + 1}px;height:${(b.end - b.start + 1) * row - 1}px;left:calc(${b.col * w}% + 2px);width:calc(${w}% - 4px);background:${bg};border-left-color:${fg};color:#1b2430`;
        // Every box (single-hour classes too) has the room and the full name of the campus: "NH 301 · Kuzey"
        // The hour is written on the left of the calendar, so the box does not repeat it; room and campus are on separate lines.
        el.innerHTML = `<b style="color:${b.prev && !draftPrev ? "inherit" : fg}">${esc(b.sec.disp)}${b.part ? " " + esc(b.part) : ""}</b>` +
          (b.ins && b.ins !== "STAFF" ? `<i class="bins">${esc(personName(b.ins))}</i>` : "") +
          // Four lines do not fit in a single-hour box: room and campus share one line ("NH 301 · Kuzey")
          (b.end === b.start && b.rooms.length && b.camps.length
            ? `<i class="brm">${esc(b.rooms.join(", "))} · <span class="camp">${esc(b.camps.join(" / "))}</span></i>`
            : (b.rooms.length ? `<i class="brm">${esc(b.rooms.join(", "))}</i>` : "") +
              (b.camps.length ? `<i class="camp">${esc(b.camps.join(" / "))}</i>` : "")) +
          (b.prev ? "" : `<button class="x" data-rm="${esc(b.id)}" title="${esc(b.sec.disp)} programdan çıkar" aria-label="Çıkar">✕</button>`);
        col.appendChild(el);
      }
    }
    $("calTitle").textContent = draftPrev ? `${draftPrev.name} (önizleme)` : plan().name;
  }

  // ---------- Render: plan panel ----------
  function examClashes(items){
    // Finals on the same day: date -> courses
    const by = new Map();
    for (const it of items) { const s = SEC.get(it.id); if (s?.exam) { if (!by.has(s.exam)) by.set(s.exam, []); by.get(s.exam).push(s.disp); } }
    return [...by].filter(([, l]) => l.length > 1);
  }
  // Phone tabs: Dersler (courses) · Takvim (calendar) · Programım (my plan)
  function setMobileTab(p){
    root.querySelector('.papp').dataset.m = p;
    root.querySelectorAll('.mtabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.p === p)));
    if (p === 'center') renderCal();
    const top = root.querySelector('.mtabs').getBoundingClientRect().top;
    if (top < 0) window.scrollBy(0, top);
  }
  root.querySelector('.mtabs').addEventListener('click', e => { const b = e.target.closest('button[data-p]'); if (b) setMobileTab(b.dataset.p); });

  function renderPlan(){
    const p = plan();
    const mc = root.querySelector('#pl-mcount'); if (mc) mc.textContent = p.items.length;
    const sel = $("planSel");
    const hasNews = x => !!DATA && x.items.some(it => changesOf(it).length);
    sel.innerHTML = st.plans.map(x => `<option value="${esc(x.id)}"${x.id === p.id ? " selected" : ""}>${esc(x.name)} (${x.items.length})${hasNews(x) ? " · değişti" : ""}</option>`).join("");
    mc?.classList.toggle("chg", hasNews(p));
    $("calTitle").textContent = p.name;
    if (!DATA) { $("plan").innerHTML = ""; return; }

    let cr = 0, ects = 0;
    const missing = [];
    for (const it of p.items) {
      const s = SEC.get(it.id);
      if (!s) { missing.push(it.id); continue; }
      cr += parseFloat(s.cr) || 0; ects += parseFloat(s.ects) || 0;
    }
    const items = p.items.filter(i => SEC.has(i.id));
    const slotUse = new Map();
    for (const it of items) for (const m of itemMeetings(it)) {
      const k = key(m.d, m.s); if (!slotUse.has(k)) slotUse.set(k, new Set()); slotUse.get(k).add(it.id);
    }
    const confSlots = [...slotUse].filter(([, ids]) => ids.size > 1);
    const confSummary = mergeRuns(confSlots.map(([k]) => { const [d, s2] = k.split("-"); return { d, s: +s2 }; }))
      .map(r => {
        const ids = new Set();
        for (let x = r.start; x <= r.end; x++) (slotUse.get(key(r.d, x)) || []).forEach(i => ids.add(i));
        return `${DAYNAME[r.d]} ${tStart(r.start)}–${tEnd(r.end)}: ${[...ids].map(disp).join(" ve ")}`;
      });
    const exams = examClashes(items);
    const hops = campusHops(items);
    const news = items.flatMap(it => changesOf(it).map(t => `<div><b>${esc(disp(it.id))}</b> ${esc(t)}</div>`));
    let h = `<h2>Programım</h2>
      ${news.length ? `<div class="confbox chgbox"><b>Planında değişenler</b>${news.join("")}<button class="btn small" id="pl-seen" type="button">Tamam</button></div>` : ""}
      <div class="totals">
        <div><b>${items.length}</b><span>ders</span></div>
        <div><b>${cr}</b><span>kredi</span></div>
        <div><b>${ects}</b><span>AKTS</span></div>
        <div class="${confSlots.length ? "bad" : ""}"><b>${confSlots.length}</b><span>çakışan saat</span></div>
      </div>
      ${confSummary.length ? `<div class="confbox"><b>Çakışmalar</b>${confSummary.map(t => `<div>${esc(t)}</div>`).join("")}</div>` : ""}
      ${hops.length ? `<div class="confbox hopbox"><b>Arka arkaya farklı kampüs</b>${hops.map(x => `<div>${esc(hopText(x))}: ${esc(hopNote(x))}</div>`).join("")}</div>` : ""}
      ${exams.length ? `<div class="confbox exam"><b>Aynı gün final</b>${exams.map(([d, l]) => `<div>${esc(d)}: ${esc(l.join(", "))}</div>`).join("")}</div>` : ""}
      ${items.length && !isPast ? `<button class="btn icsbtn" id="pl-ics" type="button"><svg class="i" aria-hidden="true"><use href="#i-takvim"/></svg> Takvime ekle</button>${icsNote ? `<div class="empty icsnote">${esc(icsNote)}</div>` : ""}` : ""}
`;
    $("clearPlan").disabled = !items.length;
    if (missing.length) h += `<div class="empty" style="color:var(--red)">Bu dönemin verisinde bulunamadı: ${missing.map(esc).join(", ")} <button class="btn small" id="pl-dropMissing">Kaldır</button></div>`;
    if (!items.length) h += `<div class="empty">Henüz ders eklemedin. Soldaki listeden <b>Ekle</b>'ye bas. Üzerine geldiğin ders takvimde kesik çizgiyle önizlenir.</div>`;
    for (const it of items) {
      const s = SEC.get(it.id);
      const [, fg] = colorOf(it.id);
      const conf = conflictDetail(itemMeetings(it), it.id);
      let xg = "";
      for (const [t, idxs] of extraGroups(s)) {
        const occ = occupancy(it.id);
        xg += `<div class="xgroup"><div class="gl">${esc(t)} seç</div><div class="chips">` + idxs.map(i => {
          const e = s.extras[i];
          const on = (it.extras || {})[t] === i;
          const bad = conflictsWith(e.meetings, it.id, occ).size > 0;
          const base = e.meetings.length ? fmt(e.meetings) : "saat yok";
          const dup = idxs.filter(j => (s.extras[j].meetings.length ? fmt(s.extras[j].meetings) : "saat yok") === base).length > 1;
          const label = dup ? `${base} (${e.instr || idxs.indexOf(i) + 1})` : base;
          return `<button class="chip${bad ? " bad" : ""}" aria-pressed="${on}" data-x="${esc(it.id)}" data-t="${esc(t)}" data-i="${i}" title="${esc(e.instr)}${e.rooms ? " / " + esc(e.rooms) : ""}">${esc(label)}</button>`;
        }).join("") + `</div></div>`;
      }
      h += `<div class="item${conf.size ? " conf" : ""}" style="--c:${fg}">
        <div class="ih"><span class="code">${plCodeHTML(s.disp, esc)} ${sylHTML(s.syl, esc)}${noteBtnHTML(s.code)}</span><button class="btn small danger" data-rm="${esc(s.id)}">Çıkar</button></div>
        <div class="nm">${esc(s.name)}</div>
        <div class="meta">${plPersonHTML(s.instr, esc)}</div>
        <div class="meta">${esc(fmtC(s.meetings) || "Saat bilgisi yok")}  (${esc(s.cr || "–")} kr / ${esc(s.ects || "–")} AKTS)${s.exam ? ` · Final ${esc(s.exam)}` : ""}</div>
        ${conf.size ? `<div class="cw">Çakışıyor: ${esc(confText(conf))}</div>` : ""}
        ${hops.filter(x => x.a.id === it.id || x.b.id === it.id).map(x => `<div class="cw hop">Kampüs geçişi: ${esc(hopText(x))}</div>`).join("")}
        ${xg}
      </div>`;
    }
    $("plan").innerHTML = h;
  }

  // ---------- Calendar file ----------
  // One weekly event per block of hours, from the first to the last day of classes, without the holidays. Finals are added once
  // the exam schedule of this semester is out.
  let icsNote = "";
  function calendarEvents(span){
    const events = [], label = (it, part) => disp(it.id) + (part ? " " + part : "");
    for (const it of plan().items) {
      const s = SEC.get(it.id); if (!s) continue;
      const parts = [["", s.meetings, s.instr], ...Object.entries(it.extras || {}).map(([t, i]) => [t, s.extras[i].meetings, s.extras[i].instr])];
      const event = (kind, title, who, rest) => events.push({ uid: `${term}-${s.id}-${kind}`.replace(/[^\w.-]+/g, "-"), title: `${title} · ${s.name}`,
        note: who && who !== "STAFF" ? personName(who) : "", ...rest });
      for (const [part, ms, who] of parts) for (const r of mergeRuns(ms)) {
        const { on, off } = classDates(span, r.d, r.start + 8); if (!on.length) continue;
        event(`${part}-${r.d}${r.start}`, label(it, part), who, { date: on[0], until: on.at(-1), skip: off.filter(d => d > on[0] && d < on.at(-1)),
          from: tStart(r.start), to: tEnd(r.end), place: [r.rooms.join(", "), ...campsOf(r.rooms).map(c => c + " Kampüs")].filter(Boolean).join(", ") });
      }
      const finals = new Map();   // rows at the same time are the possible rooms of one exam
      if (hasFinals(term)) for (const r of finalsOfSection(s.id)) { const k = r.slice(0, 3).join(); finals.set(k, [...(finals.get(k) || []), r]); }
      for (const [k, rows] of finals) {
        const [date, from, to] = k.split(",");
        event(`final-${date}-${from.replace(":", "")}`, `Final: ${label(it, "")}`, s.instr, { date, from, to, place: rows.map(r => r[6]?.length && r[6].length <= 6 ? r[6].join(", ") : r[5]).filter(Boolean).join(" ya da ") });
      }
    }
    return events;
  }
  function addToCalendar(){
    const span = classSpan(term), items = plan().items.filter(it => SEC.has(it.id));
    if (noHours) return toast("Bu dönemin ders saatleri henüz yayımlanmadı.", true);
    if (!span) return toast("Bu dönemin ders başlangıç ve bitiş tarihleri akademik takvimde henüz yok.", true);
    const events = calendarEvents(span);
    if (!events.length) return toast("Planındaki derslerin saati yok.", true);
    download(`${plan().name} ${term.replace("/", "-")}.ics`, "text/calendar;charset=utf-8", icsFile(`${plan().name} · ${termLong(term)}`, events));
    const unpicked = items.flatMap(it => [...extraGroups(SEC.get(it.id)).keys()].filter(t => !(t in (it.extras || {}))).map(t => `${disp(it.id)} ${t}`));
    icsNote = ["Dosya indi. Açınca telefonun ya da bilgisayarın dersleri takvimine eklemeyi sorar. Google Takvim'de bilgisayardan Ayarlar > İçe aktar'a git.",
      unpicked.length ? `Saatini seçmediğin için eklenmeyenler: ${unpicked.join(", ")}.` : "",
      hasFinals(term) ? "" : "Finaller açıklanınca buradan yeniden ekleyebilirsin.",
      span[1] < isoIST() ? "Bu dönemin dersleri bitti, takvimde geçmiş haftalarda görünürler." : ""].filter(Boolean).join(" ");
    renderPlan();
  }

  // ---------- Schedule bot ----------
  // Tries every section and LAB/P.S. option of the candidate courses and goes through all combinations (no AI, plain search).
  // Sections with the same hours and campuses count as one option, which makes the search smaller. A branch is cut when it
  // goes over the conflict budget (0–3 hours).
  // Electives: the search runs for every group of N electives next to the courses that are certain.
  // Filters: earliest start, latest end, free days, only the selected hours, campus changes, department eligibility.
  // draftPrev: the schedule shown on the calendar with dashed lines (while hovering over its card), draftPin: the one pinned
  // with the button (touch screens).
  let drafts = [], draftPrev = null, draftPin = null, draftMsg = "", draftsShown = 6;
  const closePreview = () => { draftPrev = draftPin = null; };
  // The schedules, the "N program bulundu" (N schedules found) line and the preview in the calendar are always cleared together
  function clearDrafts(){ drafts = []; draftMsg = ""; draftsShown = 6; closePreview(); renderCal(); }
  // The bot's department choice is separate from "Bölümüm" (my department) in the course list; it starts from there the first
  // time and is saved on its own after that.
  const DOPT = { inCells: false, keep: true, freeDays: new Set(), conf: 0, confMax: 1, spread: false, minS: 1, maxS: 14, noHop: false, elig: "ok", dept: store.get('bi-botdept') ?? myDept, open: false,
    noIns: new Set((() => { try { return JSON.parse(store.get('bi-botnoins') || '[]'); } catch { return []; } })()) };   // sections of these instructors are not tried
  let insQ = "";   // text of the instructor search box (kept across redraws)
  const saveNoIns = () => store.set('bi-botnoins', JSON.stringify([...DOPT.noIns]));
  // Smart instructor search: for a course code (TK, TK 221, tk221) the instructors who teach it, otherwise names that contain
  // the text. When empty, the instructors of the candidate courses. Each instructor is listed with the matching sections.
  function insSuggest(q){
    const by = new Map(), add = (n, id) => { if (!n || n === "STAFF" || DOPT.noIns.has(n)) return; if (!by.has(n)) by.set(n, []); by.get(n).push(id); };
    const raw = q.trim(), code = fold(raw).replace(/\s+/g, "");
    let mode = "";
    if (!raw) { for (const x of LIST) if (st.cands.includes(x.code)) add(x.instr, x.id); mode = "cand"; }
    else if (/^[A-Z]{2,5}\d{0,3}[A-Z]?$/.test(code) && LIST.some(x => codeHit(x, code))) {
      for (const x of LIST) if (codeHit(x, code)) add(x.instr, x.id); mode = "code";
    } else {
      const name = searchQuery(raw, false);
      for (const x of LIST) if (searchHit(name, searchText("", x.instr || ""))) add(x.instr, x.id); mode = "name";
    }
    const rows = [...by].sort((a, b) => a[0].localeCompare(b[0], "tr"));
    return { mode, rows };
  }
  function insSugHTML(){
    const { mode, rows } = insSuggest(insQ);
    if (!rows.length) return mode === "cand" ? `<div class="empty">Ders kodu (TK, TK 221) ya da hoca adı yaz. Adaylara ders eklediysen o derslerin hocaları burada çıkar.</div>`
      : `<div class="empty">Eşleşen hoca yok.</div>`;
    return `${mode === "cand" ? `<div class="gl" style="margin:0 0 4px">Aday derslerin hocaları</div>` : ""}` + rows.slice(0, 60).map(([n, ids]) =>
      `<button type="button" class="inssug" data-noins="${esc(n)}" title="Bu hocanın section'ları programa girmesin"><b>${esc(n)}</b><span>${esc(ids.slice(0, 4).map(disp).join(", "))}${ids.length > 4 ? ` +${ids.length - 4}` : ""}</span><i>Hariç tut</i></button>`).join("")
      + (rows.length > 60 ? `<div class="empty">${rows.length - 60} hoca daha, aramayı daralt.</div>` : "");
  }
  const NODE_LIMIT = 1500000, DRAFT_KEEP = 1000;   // the best 1000 schedules are kept, all of them in the list and in the CSV
  function draftOptions(s){
    if (DOPT.noIns.has(s.instr)) return [];
    const e = DOPT.dept ? eligOf(s, DOPT.dept) : null;
    if (e === "no" || (e === "c" && DOPT.elig === "ok")) return [];
    const ok = ms => ms.every(m => !DOPT.freeDays.has(m.d) && m.s >= DOPT.minS && m.s <= DOPT.maxS && (!DOPT.inCells || !F.cells.size || F.cells.has(key(m.d, m.s))));
    if (!ok(s.meetings)) return [];
    let combos = [{ extras: {}, ms: s.meetings.slice() }];
    for (const [t, idxs] of extraGroups(s)) {
      const next = [];
      for (const c of combos) for (const i of idxs) {
        const em = s.extras[i].meetings;
        if (!ok(em) || em.some(m => c.ms.some(x => x.d === m.d && x.s === m.s))) continue;
        next.push({ extras: { ...c.extras, [t]: i }, ms: [...c.ms, ...em] });
      }
      combos = next;
    }
    return combos.map(c => {
      const cells = c.ms.map(m => ({ d: m.d, s: m.s, camps: campsOf([m.r]) }));
      return { id: s.id, extras: c.extras, ms: c.ms, cells, keys: cells.map(x => key(x.d, x.s)),
        pat: cells.map(x => `${x.d}${x.s}@${x.camps.join("/")}`).sort().join(","), days: new Set(cells.map(x => x.d)).size };
    });
  }
  // A schedule's number of days, gaps, hours on the busiest day and campus changes.
  function draftStats(cells){
    const byDay = new Map();
    for (const c of cells) { if (!byDay.has(c.d)) byDay.set(c.d, new Map()); const m = byDay.get(c.d); m.set(c.s, [...(m.get(c.s) || []), ...c.camps]); }
    let gaps = 0, maxLoad = 0, hops = 0;
    for (const m of byDay.values()) {
      const ss = [...m.keys()], a = Math.min(...ss), b = Math.max(...ss);
      gaps += b - a + 1 - ss.length; maxLoad = Math.max(maxLoad, ss.length);
      for (const s of ss) { const x = m.get(s), y = m.get(s + 1); if (x?.length && y?.length && !x.some(c => y.includes(c))) hops++; }
    }
    return { days: byDay.size, gaps, maxLoad, hops };
  }
  // Every way to pick n of the list, in order
  function* picks(list, n, from = 0){
    if (!n) return void (yield []);
    for (let i = from; i <= list.length - n; i++) for (const rest of picks(list, n - 1, i + 1)) yield [list[i], ...rest];
  }
  const pickCount = (of, n) => { let c = 1; for (let i = 1; i <= n; i++) c = c * (of - n + i) / i; return c; };
  function generate(){
    clearDrafts();
    const cands = st.cands.filter(c => LIST.some(s => s.code === c));
    if (!cands.length) { draftMsg = "Önce sonuç listesindeki ☆ ile aday ders ekle."; return renderDrafts(); }
    if (noHours) { draftMsg = "Bu dönemin ders saatleri henüz yayımlanmadı, program oluşturulamaz. Saatler gelince tekrar dene."; return renderDrafts(); }
    const keepItems = DOPT.keep ? plan().items.filter(i => SEC.has(i.id) && !cands.includes(SEC.get(i.id).code)) : [];
    const fixedMs = keepItems.flatMap(it => itemMeetings(it));
    const fixedCells = fixedMs.map(m => ({ d: m.d, s: m.s, camps: campsOf([m.r]) }));
    const elR = s => ({ ok: 0, c: 1 }[DOPT.dept ? eligOf(s, DOPT.dept) : "ok"] ?? 0);
    const optionsOf = c => {
      const seen = new Map();
      for (const s of LIST.filter(s => s.code === c).sort((a, b) => elR(a) - elR(b)))
        for (const o of draftOptions(s)) if (!seen.has(o.pat)) seen.set(o.pat, o);   // same layout: the first section (the best fit for your department)
      const list = [...seen.values()].sort((a, b) => DOPT.spread ? b.days - a.days : a.days - b.days);
      return { c, list };
    };
    const codes = list => list.map(o => o.c).join(", ");
    const certain = cands.filter(c => !st.elec.includes(c)).map(optionsOf), none = certain.filter(o => !o.list.length);
    if (none.length) { draftMsg = `Şu dersin filtrelere uyan section'ı yok: ${codes(none)}. Filtreleri gevşet ya da adaylardan çıkar.`; return renderDrafts(); }
    const pool = cands.filter(c => st.elec.includes(c)).map(optionsOf), usable = pool.filter(o => o.list.length), unusable = pool.filter(o => !o.list.length);
    const want = elecCount();
    if (usable.length < want) { draftMsg = `${want} seçmeli istedin ama filtrelere uyan ${usable.length || "hiç"} seçmeli var. Sayıyı azalt, filtreleri gevşet ya da seçmeli ekle.`; return renderDrafts(); }
    const used = new Map(); for (const c of fixedCells) used.set(key(c.d, c.s), (used.get(key(c.d, c.s)) || 0) + 1);
    let res = [], found = 0, nodes = 0, limit = 0, stop = false, capped = false, conf = 0;
    const pick = [];
    const keepBest = () => { res.sort((a, b) => a.score - b.score); res = res.slice(0, DRAFT_KEEP); };
    function search(opts, elec, i = 0){
      if (++nodes > limit) { stop = capped = true; return; }
      if (i === opts.length) {
        const stt = draftStats([...fixedCells, ...pick.flatMap(o => o.cells)]);
        if (DOPT.noHop && stt.hops) return;
        found++;
        const score = conf * 1e6 + (DOPT.spread ? -stt.days * 1000 + stt.maxLoad * 100 : stt.days * 1000) + stt.gaps * 10 + stt.hops;
        res.push({ sol: pick.slice(), elec, conf, ...stt, score });
        if (res.length > 5000) keepBest();
        return;
      }
      for (const o of opts[i].list) {
        let add = 0; for (const k of o.keys) if (used.get(k)) add++;
        if (conf + add > DOPT.conf) continue;
        for (const k of o.keys) used.set(k, (used.get(k) || 0) + 1);
        conf += add; pick.push(o);
        search(opts, elec, i + 1);
        pick.pop(); conf -= add;
        for (const k of o.keys) used.set(k, used.get(k) - 1);
        if (stop) return;
      }
    }
    // Each group of electives gets an equal share of the steps that are left, so a big pool doesn't spend them all on its first groups
    const fitting = new Set();
    let left = pickCount(usable.length, want);
    for (const group of picks(usable, want)) {
      if (nodes >= NODE_LIMIT) { capped = true; break; }
      limit = nodes + Math.max(300, Math.floor((NODE_LIMIT - nodes) / left--)); stop = false;
      const before = found;
      search([...certain, ...group].sort((a, b) => a.list.length - b.list.length), group.map(o => o.c));
      if (found > before) for (const o of group) fitting.add(o);
    }
    keepBest();
    if (!res.length) {
      draftMsg = DOPT.conf ? `En fazla ${DOPT.conf} saat çakışmayla da program bulunamadı. Bir dersi çıkarmayı ya da filtreleri gevşetmeyi dene.`
        : "Çakışmasız program bulunamadı. \"Çakışmaya izin ver\"i açıp en az çakışmalı programlara bakabilir, bir dersi çıkarabilir ya da filtreleri gevşetebilirsin.";
      return renderDrafts();
    }
    drafts = res.map((d, i) => ({ ...d, name: `Program ${i + 1}`,
      items: [...keepItems.map(x => ({ id: x.id, extras: { ...x.extras } })), ...d.sol.map(o => ({ id: o.id, extras: o.extras }))],
      clash: d.conf ? draftClashes(keepItems, d.sol) : [] }));
    const free = res.filter(d => !d.conf).length;
    draftMsg = `${found.toLocaleString("tr-TR")} program bulundu${capped ? " (arama çok büyüdü, en iyi bulunanlar gösteriliyor)" : ""}. `
      + (unusable.length ? `Filtrelere uyan section'ı olmayan seçmeliler: ${codes(unusable)}. ` : "")
      + (!capped && fitting.size < usable.length ? `Hiçbir programa sığmayan seçmeliler: ${codes(usable.filter(o => !fitting.has(o)))}. ` : "")
      + (DOPT.conf ? `${free ? "Önce çakışmasızlar, sonra" : "Çakışmasız yok,"} en fazla ${DOPT.conf} saat çakışanlar sıralı.` : DOPT.spread ? "Her güne en dengeli yayılanlar önce:" : "En az gün ve en az boşluk olanlar önce:");
    renderDrafts();
  }
  // All schedules in one table (separated with ; and with a BOM so that it opens in Excel). One column per day:
  // "09:00 MATH 101.01, 11:00 PHYS 101.02 P.S."
  function draftsCsv(){
    const cell = v => { const t = String(v ?? ""); return /[;"\n]/.test(t) ? `"${t.replace(/"/g, '""')}"` : t; };
    const head = ["Program", "Çakışma (saat)", "Gün", "Boş saat", "Kampüs geçişi", "Kredi", "Section'lar", ...DAYS.map(d => d[2])];
    const rows = drafts.map(d => {
      const by = Object.fromEntries(DAYS.map(x => [x[0], []]));
      for (const it of d.items) for (const m of itemMeetings(it)) by[m.d]?.push([m.s, `${tStart(m.s)} ${disp(it.id)}${m.part ? " " + m.part : ""}`]);
      const cr = d.items.reduce((a, it) => a + (parseFloat(SEC.get(it.id)?.cr) || 0), 0);
      return [d.name, d.conf, d.days, d.gaps, d.hops, cr,
        d.items.map(it => disp(it.id) + Object.keys(it.extras || {}).map(t => ` +${t}`).join("")).join(", "),
        ...DAYS.map(x => by[x[0]].sort((a, b) => a[0] - b[0]).map(r => r[1]).join(", "))];
    });
    download(`programlar ${term.replace("/", "-")}.csv`, "text/csv;charset=utf-8", "\ufeff" + [head, ...rows].map(r => r.map(cell).join(";")).join("\r\n"));
  }
  // Conflicting hours: "Sal 10:00 MATH 101.01 ↔ PHYS 101.02" (Sal = Tue)
  function draftClashes(keepItems, sol){
    const at = new Map();
    const put = (d, s, label, bot) => { const k = key(d, s); if (!at.has(k)) at.set(k, { d, s, l: [], bot: false }); const x = at.get(k); x.l.push(label); x.bot ||= bot; };
    for (const it of keepItems) for (const m of itemMeetings(it)) put(m.d, m.s, disp(it.id) + (m.part ? " " + m.part : ""), false);
    for (const o of sol) {
      const parts = [["", SEC.get(o.id).meetings], ...Object.entries(o.extras).map(([t, i]) => [t, SEC.get(o.id).extras[i].meetings])];
      for (const [t, ms] of parts) for (const m of ms) put(m.d, m.s, disp(o.id) + (t ? " " + t : ""), true);
    }
    // Only the conflicts caused by courses the bot added (courses that already conflict in the plan do not count)
    return [...at.values()].filter(x => x.l.length > 1 && x.bot).sort((a, b) => DAYORDER[a.d] - DAYORDER[b.d] || a.s - b.s)
      .map(x => `${DAYNAME[x.d]} ${tStart(x.s)} ${x.l.join(" ↔ ")}`);
  }
  const draftFilterCount = () => (DOPT.spread ? 1 : 0) + (DOPT.minS > 1 ? 1 : 0) + (DOPT.maxS < 14 ? 1 : 0) + (DOPT.noHop ? 1 : 0) + (DOPT.dept && QD ? 1 : 0) + (DOPT.freeDays.size ? 1 : 0) + (DOPT.noIns.size ? 1 : 0);
  const elecCount = () => Math.min(st.elecN, st.elec.length);
  // Candidate courses: each one is certain (in every schedule) or an elective (the bot picks some of them)
  function candsHTML(){
    if (!st.cands.length) return `<div class="empty">Aday yok.</div>`;
    const btn = (c, elective, label) => `<button type="button" data-kind="${elective ? "elec" : "sure"}" data-code="${esc(c)}" aria-pressed="${st.elec.includes(c) === elective}">${label}</button>`;
    return `<div class="candl">${st.cands.map(c => `<div class="cand"><div class="cn"><b>${esc(c)}</b><span>${esc(LIST.find(s => s.code === c)?.name ?? "bu dönem açılmıyor")}</span></div>
        <div class="seg">${btn(c, false, "Kesin")}${btn(c, true, "Seçmeli")}</div>
        <button type="button" class="cx" data-cand="${esc(c)}" title="Adaylardan çıkar" aria-label="${esc(c)} adaylardan çıkar">✕</button></div>`).join("")}</div>
      ${st.elec.length ? `<label class="elecn">Programa <select id="pl-dElecN" class="inp">${st.elec.map((_, i) => `<option${i + 1 === elecCount() ? " selected" : ""}>${i + 1}</option>`).join("")}</select> seçmeli koy</label>` : ""}`;
  }
  function renderDrafts(){
    const box = $("drafts"); if (!box || !DATA) return;
    const dayBtns = DAYS.map(d => `<button class="chip" data-fd="${d[0]}" aria-pressed="${DOPT.freeDays.has(d[0])}">${d[1]}</button>`).join("");
    const opt = (v, l, cur) => `<option value="${v}"${v === cur ? " selected" : ""}>${l}</option>`;
    const n = draftFilterCount();
    const list = drafts.slice(0, draftsShown);
    const firstConf = list.findIndex(d => d.conf);
    box.innerHTML = `<h2>Program oluşturma botu</h2>
      <p class="empty" style="padding:0 0 8px">Listeden derslerin yanındaki <b>☆</b> ile aday ekle. Kararsız olduklarını <b>Seçmeli</b> yap, bot aralarından istediğin kadarını dener. Her dersin uygun bir section'ını ve LAB/P.S. oturumunu seçer, en uygun 1000 programı listeler.</p>
      ${candsHTML()}
      <div class="checks" style="margin:10px 0 8px">
        <label class="toggle"><input type="checkbox" id="pl-dKeep"${DOPT.keep ? " checked" : ""}> Mevcut programımdaki dersleri koru</label>
        <label class="toggle"><input type="checkbox" id="pl-dCells"${DOPT.inCells ? " checked" : ""}${F.cells.size ? "" : " disabled"}> Sadece takvimde seçili saatleri kullan${F.cells.size ? "" : " (önce saat seç)"}</label>
        <div class="dconf"><label class="toggle"><input type="checkbox" id="pl-dConfOn"${DOPT.conf ? " checked" : ""}> Çakışmaya izin ver</label>
          <select id="pl-dConf" class="inp" aria-label="En fazla çakışma">${[1, 2, 3].map(v => opt(v, `en fazla ${v} saat`, DOPT.confMax)).join("")}</select></div>
      </div>
      <button class="btn fmorebtn" id="pl-dMore" type="button" aria-expanded="${DOPT.open}">Tüm filtreler${n ? ` <b>${n}</b>` : ""} <svg class="chev" viewBox="0 0 24 24" aria-hidden="true"><path d="M6 9l6 6 6-6"/></svg></button>
      <div class="dfil"${DOPT.open ? "" : " hidden"}>
        <div><div class="gl">Dağılım</div><div class="seg"><button type="button" data-spread="0" aria-pressed="${!DOPT.spread}">Dersleri az güne topla</button><button type="button" data-spread="1" aria-pressed="${DOPT.spread}">Her güne yay</button></div></div>
        <div class="dfrow">
          <label><span class="gl">En erken başlangıç</span><select id="pl-dMin" class="inp">${opt(1, "Fark etmez", DOPT.minS)}${[2, 3, 4].map(s => opt(s, tStart(s), DOPT.minS)).join("")}</select></label>
          <label><span class="gl">En geç bitiş</span><select id="pl-dMax" class="inp">${opt(14, "Fark etmez", DOPT.maxS)}${[6, 7, 8, 9].map(s => opt(s, tStart(s + 1), DOPT.maxS)).join("")}</select></label>
        </div>
        <label class="toggle"><input type="checkbox" id="pl-dHop"${DOPT.noHop ? " checked" : ""}> Arka arkaya farklı kampüste ders olmasın</label>
        <div><div class="gl">Bölümümün alabildiği section'lar</div>
          <div class="dstack">
            <select id="pl-dDept" class="inp" aria-label="Bölüm"${QD ? "" : " disabled"}><option value="">Bölüm fark etmez</option>${deptChoices(DOPT.dept).map(n => opt(n, esc(deptName(n)), DOPT.dept)).join("")}</select>
            <select id="pl-dElig" class="inp" aria-label="Uygunluk"${QD && DOPT.dept ? "" : " disabled"}>${opt("ok", "Doğrudan alabildiklerim", DOPT.elig)}${opt("okc", "Hoca onayıyla alabildiklerim de", DOPT.elig)}</select>
          </div>
          ${QD ? "" : `<div class="empty" style="padding:4px 0 0">${isPast ? "Geçmiş dönemde kontenjan bilgisi yok." : "Bu dönemin bölüm kontenjanları henüz yok."}</div>`}</div>
        <div><div class="gl">Bu hocaların section'ları olmasın</div>
          ${DOPT.noIns.size ? `<div class="chips" style="margin-bottom:6px">${[...DOPT.noIns].map(n => `<button type="button" class="chip" aria-pressed="true" data-insrm="${esc(n)}" title="Hariç tutmayı kaldır">${esc(n)} ✕</button>`).join("")}</div>` : ""}
          <input id="pl-dInsQ" class="inp" type="search" autocomplete="off" placeholder="Ders kodu ya da hoca ara (TK, TK 221, Özgür)" value="${esc(insQ)}">
          <div id="pl-dInsSug" class="inssugs">${insSugHTML()}</div></div>
        <div><div class="gl">Boş kalsın</div><div class="chips">${dayBtns}</div></div>
      </div>
      <button class="btn primary" id="pl-gen" style="margin-top:10px"${st.cands.length ? "" : " disabled"}>Program oluştur</button>
      ${draftMsg ? `<div class="empty" style="margin-top:8px">${esc(draftMsg)}</div>` : ""}
      ${drafts.length ? `<button class="btn small" id="pl-dCsv" type="button" style="margin-top:8px" title="Bütün programlar tek tabloda: gün gün saatler, çakışma, boş saat, kampüs geçişi, kredi">${drafts.length.toLocaleString("tr-TR")} programın hepsini CSV olarak indir</button>` : ""}
      <div class="dlist">${list.map((d, i) => {
        const cr = d.items.reduce((a, it) => a + (parseFloat(SEC.get(it.id)?.cr) || 0), 0);
        return `${i === firstConf ? `<div class="gl" style="margin-top:12px;color:var(--red)">Çakışmalı programlar</div>` : ""}<div class="draft${draftPrev === d ? " on" : ""}${d.conf ? " conf" : ""}" data-di="${i}">
          <div class="ih"><b>${esc(d.name)}</b><span class="meta">${d.days} gün · ${d.gaps} boş saat · ${cr} kr${d.hops ? ` · ${d.hops} kampüs geçişi` : ""}</span></div>
          <div class="meta">${d.sol.map(o => esc(SEC.get(o.id).disp) + Object.keys(o.extras).map(t => ` +${esc(t)}`).join("")).join(" · ")}</div>
          ${d.elec.length ? `<div class="meta">Seçmeli: <b>${d.elec.map(esc).join(", ")}</b></div>` : ""}
          ${d.conf ? `<div class="dclash"><b>${d.conf} saat çakışma</b>${d.clash.slice(0, 3).map(t => `<div>${esc(t)}</div>`).join("")}</div>` : ""}
          <div class="pbar" style="margin:6px 0 0"><button class="btn small" data-dprev="${i}">${draftPin === d ? "Önizlemeyi kapat" : "Takvimde gör"}</button><button class="btn small primary" data-dapply="${i}">Yeni plan olarak kaydet</button></div>
        </div>`;
      }).join("")}</div>
      ${drafts.length > draftsShown ? `<button class="btn small" id="pl-dMoreRes" style="margin-top:8px">Daha fazla göster (${drafts.length - draftsShown} program daha)</button>` : ""}`;
  }

  function renderAll(){ renderPlan(); renderCells(); renderCal(); renderResults(); renderDrafts(); }

  // ---------- Events ----------
  let dragging = false, dragMode = true, lastK = null;
  function cellAt(e){
    const day = e.target.closest(".day"); if (!day) return null;
    const row = day.getBoundingClientRect().height / 14;
    const slot = Math.min(14, Math.max(1, Math.floor((e.clientY - day.getBoundingClientRect().top) / row) + 1));
    return key(day.dataset.d, slot);
  }
  function bindCal(){
    const cal = $("cal");
    cal.addEventListener("pointerdown", e => {
      if (e.target.closest(".x")) return;
      if (previewId) { previewId = null; renderCal(); }
      const k = cellAt(e);
      if (k) { e.preventDefault(); dragging = true; lastK = k; dragMode = !F.cells.has(k); toggleCells([k], dragMode); return; }
      const dh = e.target.closest(".dh");
      if (dh) toggleCells(SLOTS.map(s => key(dh.dataset.day, s)));
      const tl = e.target.closest(".tl");
      if (tl) toggleCells(DAYS.map(d => key(d[0], +tl.dataset.slot)));
    });
    cal.addEventListener("pointermove", e => {
      if (!dragging) return;
      // On touch, find the right cell even when the finger moves off the target.
      const el = document.elementFromPoint(e.clientX, e.clientY);
      const k = el && root.contains(el) ? cellAt({ target: el, clientY: e.clientY }) : null;
      if (k && k !== lastK) { lastK = k; if (F.cells.has(k) !== dragMode) toggleCells([k], dragMode); }
    });
    window.addEventListener("pointerup", () => { dragging = false; }, { signal });
    cal.addEventListener("click", e => { const x = e.target.closest(".x"); if (x) removeSection(x.dataset.rm); });
  }

  function bind(){
    window.addEventListener("storage", e => { if (e.key === LS_KEY) { closeMenu(); syncPlans(); } }, { signal });
    let qt;
    $("q").addEventListener("input", e => { clearTimeout(qt); qt = setTimeout(() => { F.q = e.target.value; shown = 150; renderResults(); syncCurrBtn(); }, 120); });
    $("pref").addEventListener("input", e => { F.pref = fold(e.target.value).replace(/([A-Z])\s+(?=\d)/g, '$1').split(/[\s,;]+/).filter(Boolean); shown = 150; renderResults(); syncCurrBtn(); });
    $("currBtn").onclick = () => openCurr();
    $("cm").addEventListener("click", e => {
      if (e.target === $("cm") || e.target.closest("[data-cm-close]")) return closeCurr();
      // Star: adds a single course, or all offered courses of a semester, to the candidates or removes them; the window stays open
      const one = e.target.closest("[data-cm-star]"), sem = e.target.closest("[data-cm-sem]");
      if (one || sem) {
        const codes = one ? [one.dataset.cmStar] : sem.dataset.cmSem.split(",");
        const off = codes.every(c => st.cands.includes(c));
        setCands(off ? st.cands.filter(c => !codes.includes(c)) : [...st.cands, ...codes.filter(c => !st.cands.includes(c))]);
        return redrawCurr();
      }
      const row = e.target.closest("button.cm-row[data-code]");
      if (row) { const c = row.dataset.code; $("q").value = c; F.q = c; shown = 150; renderResults(); syncCurrBtn(); closeCurr(); }
    });
    $("cm").addEventListener("change", e => { if (e.target.id === "pl-cmProg") drawCurr(e.target.value); });
    root.addEventListener("keydown", e => { if (e.key === "Escape" && !$("cm").hidden) closeCurr(); });
    $("level").onchange = e => { F.level = e.target.value; shown = 150; renderResults(); };
    $("useEx").onchange = e => { F.useEx = e.target.checked; syncFilterCount(); renderResults(); };
    $("hideConf").onchange = e => { F.hideConf = e.target.checked; syncFilterCount(); renderResults(); };
    $("hideNoTime").onchange = e => { F.hideNoTime = e.target.checked; syncFilterCount(); renderResults(); };
    for (const k of ["onlySyl", "onlyHss", "noReq"]) $(k).onchange = e => { F[k] = e.target.checked; shown = 150; syncFilterCount(); renderResults(); };
    $("myDept").onchange = e => { myDept = e.target.value; store.set('bi-mydept', myDept); syncElig(); shown = 150; renderResults(); };
    $("elig").onchange = e => { F.elig = e.target.value; syncElig(); shown = 150; syncFilterCount(); renderResults(); };
    $("camps").onclick = e => {
      const b = e.target.closest("button[data-c]"); if (!b) return;
      const c = b.dataset.c; F.camps.has(c) ? F.camps.delete(c) : F.camps.add(c);
      b.setAttribute("aria-pressed", F.camps.has(c)); shown = 150; syncFilterCount(); renderResults();
    };
    const pop = $("fpop"), more = $("fmore");
    const openPop = on => { pop.hidden = !on; more.setAttribute("aria-expanded", on); };
    more.onclick = () => openPop(pop.hidden);
    $("fclose").onclick = () => openPop(false);
    root.addEventListener("pointerdown", e => { if (!pop.hidden && !e.target.closest(".fmore")) openPop(false); });
    root.addEventListener("keydown", e => { if (e.key === "Escape" && !pop.hidden) { openPop(false); more.focus(); } });
    const setMode = m => { F.mode = m; $("mAny").setAttribute("aria-pressed", m === "any"); $("mAll").setAttribute("aria-pressed", m === "all"); $("mNone").setAttribute("aria-pressed", m === "none"); renderResults(); };
    $("mAny").onclick = () => setMode("any"); $("mAll").onclick = () => setMode("all"); $("mNone").onclick = () => setMode("none");
    $("selClear").onclick = () => toggleCells([...F.cells], false);
    $("resetF").onclick = () => {
      Object.assign(F, { q: "", pref: [], level: "", mode: "any" }, F_DEFAULT); F.cells.clear(); F.camps.clear();
      $("q").value = ""; $("pref").value = ""; $("level").value = ""; lastProgs = []; syncCurrBtn();
      for (const [k, v] of Object.entries(F_DEFAULT)) if (k === 'elig') $(k).value = v; else $(k).checked = v;
      syncElig();
      $("camps").querySelectorAll("button").forEach(b => b.setAttribute("aria-pressed", "false"));
      syncFilterCount();
      setMode("any"); renderCells(); renderDrafts();
    };

    const res = $("results");
    res.addEventListener("click", e => {
      if (e.target.id === "pl-moreBtn") { shown += 300; renderResults(); return; }
      const b = e.target.closest("button[data-act]"); if (!b) return;
      const id = b.closest(".card").dataset.id;
      if (b.dataset.act === "cand") return toggleCand(SEC.get(id).code);
      previewId = null;
      b.dataset.act === "add" ? addSection(id) : removeSection(id);
    });
    res.addEventListener("mouseover", e => {
      if (draftPrev) return;
      const c = e.target.closest(".card"); const id = c ? c.dataset.id : null;
      if (id !== previewId) { previewId = id; renderCal(); }
    });
    res.addEventListener("mouseleave", () => { if (previewId) { previewId = null; renderCal(); } });

    $("plan").addEventListener("click", e => {
      const rm = e.target.closest("[data-rm]"); if (rm) return removeSection(rm.dataset.rm);
      const x = e.target.closest("[data-x]"); if (x) return toggleExtra(x.dataset.x, x.dataset.t, +x.dataset.i);
      if (e.target.id === "pl-seen") { plan().items.forEach(markSeen); save(); return renderPlan(); }
      if (e.target.closest("#pl-ics")) return addToCalendar();
      if (e.target.id === "pl-dropMissing") { plan().items = plan().items.filter(i => SEC.has(i.id)); save(); renderAll(); }
    });
    $("clearPlan").onclick = () => { if (plan().items.length && confirm(`"${plan().name}" içindeki tüm dersler kaldırılsın mı?`)) { plan().items = []; closePreview(); save(); renderAll(); } };
    $("drafts").addEventListener("click", e => {
      const c = e.target.closest("[data-cand]"); if (c) return toggleCand(c.dataset.cand);
      const kind = e.target.closest("[data-kind]"); if (kind) return setElective(kind.dataset.code, kind.dataset.kind === "elec");
      const fd = e.target.closest("[data-fd]");
      if (fd) { DOPT.freeDays.has(fd.dataset.fd) ? DOPT.freeDays.delete(fd.dataset.fd) : DOPT.freeDays.add(fd.dataset.fd); return renderDrafts(); }
      if (e.target.id === "pl-gen") return generate();
      if (e.target.id === "pl-dMoreRes") { draftsShown += 6; return renderDrafts(); }
      if (e.target.id === "pl-dCsv") return draftsCsv();
      const ni = e.target.closest("[data-noins]"), nr = e.target.closest("[data-insrm]");
      if (ni || nr) {
        ni ? DOPT.noIns.add(ni.dataset.noins) : DOPT.noIns.delete(nr.dataset.insrm); saveNoIns();
        const sug = $("dInsSug"), top = sug ? sug.scrollTop : 0;
        renderDrafts(); $("dInsSug").scrollTop = top; if (ni) $("dInsQ").focus({ preventScroll: true });
        return;
      }
      if (e.target.closest("#pl-dMore")) { DOPT.open = !DOPT.open; return renderDrafts(); }
      const sp = e.target.closest("[data-spread]"); if (sp) { DOPT.spread = sp.dataset.spread === "1"; return renderDrafts(); }
      const pv = e.target.closest("[data-dprev]");
      if (pv) { const d = drafts[+pv.dataset.dprev]; draftPrev = draftPin = draftPin === d ? null : d; renderCal(); renderDrafts(); return; }
      const ap = e.target.closest("[data-dapply]");
      if (ap) {
        const d = drafts[+ap.dataset.dapply];
        const id = "p" + Date.now();
        st.plans.push({ id, name: d.name, items: JSON.parse(JSON.stringify(d.items)) });
        openPlan(id); toast(`${d.name} yeni plan olarak kaydedildi`);
      }
    });
    // Hovering over a schedule card shows that schedule on the calendar with dashed lines; leaving it goes back to the pinned one
    // (or to the plan if none is pinned).
    const markDraft = () => $("drafts").querySelectorAll(".draft[data-di]").forEach(c => c.classList.toggle("on", drafts[+c.dataset.di] === draftPrev));
    $("drafts").addEventListener("mouseover", e => {
      const card = e.target.closest(".draft[data-di]"); if (!card) return;
      const d = drafts[+card.dataset.di]; if (!d || draftPrev === d) return;
      draftPrev = d; renderCal(); markDraft();
    });
    $("drafts").addEventListener("mouseout", e => {
      // The preview stays open when the pointer moves to the gap between cards or to the heading (otherwise it would close, reopen
      // and flicker); it closes only when the pointer leaves the schedule list.
      const list = e.target.closest(".dlist"); if (!list) return;
      if (list.contains(e.relatedTarget)) return;
      if (draftPrev !== draftPin) { draftPrev = draftPin; renderCal(); markDraft(); }
    });
    $("drafts").addEventListener("input", e => {
      if (e.target.id === "pl-dInsQ") { insQ = e.target.value; $("dInsSug").innerHTML = insSugHTML(); $("dInsSug").scrollTop = 0; }
    });
    $("drafts").addEventListener("change", e => {
      if (e.target.id === "pl-dElecN") { st.elecN = +e.target.value; clearDrafts(); save(); renderDrafts(); }
      if (e.target.id === "pl-dKeep") DOPT.keep = e.target.checked;
      if (e.target.id === "pl-dCells") DOPT.inCells = e.target.checked;
      if (e.target.id === "pl-dConfOn") DOPT.conf = e.target.checked ? DOPT.confMax : 0;
      if (e.target.id === "pl-dConf") { DOPT.confMax = DOPT.conf = +e.target.value; $("dConfOn").checked = true; }   // picking a value also turns on the option that allows conflicts
      if (e.target.id === "pl-dDept") { DOPT.dept = e.target.value; store.set('bi-botdept', DOPT.dept); renderDrafts(); }
      if (e.target.id === "pl-dMin") { DOPT.minS = +e.target.value; renderDrafts(); }
      if (e.target.id === "pl-dMax") { DOPT.maxS = +e.target.value; renderDrafts(); }
      if (e.target.id === "pl-dHop") { DOPT.noHop = e.target.checked; renderDrafts(); }
      if (e.target.id === "pl-dElig") { DOPT.elig = e.target.value; renderDrafts(); }
    });

    // Semester, theme and menu (while the menu is hidden) from the planner's header
    $("term").onchange = e => {
      const v = e.target.value;
      if (PAST.includes(v)) state.plTerm = v;
      else { state.plTerm = null; state.term = v; store.set('bi-term', v); }
      shell(); route();
    };
    $("theme").onclick = () => document.getElementById('theme').click();
    $("menu").onclick = () => document.getElementById('sideOpen').click();
    $("planSel").onchange = e => openPlan(e.target.value);
    $("planNew").onclick = () => {
      const name = prompt("Yeni planın adı:", `Plan ${String.fromCharCode(65 + st.plans.length)}`); if (!name) return;
      const id = "p" + Date.now(); st.plans.push({ id, name, items: [] }); openPlan(id);
    };
    $("focus").onclick = () => setFocus(!isFocus());
    syncFocusButtons();
    // Plan işlemleri (plan actions): small menu that opens under the button (copy, rename, delete). A click outside or Esc
    // closes it.
    const pmenu = h("div", { class: "pmenu", role: "menu", hidden: true },
      h("button", { type: "button", role: "menuitem", "data-pm": "copy" }, "Kopyasını oluştur"),
      h("button", { type: "button", role: "menuitem", "data-pm": "rename" }, "Yeniden adlandır"),
      h("button", { type: "button", role: "menuitem", "data-pm": "delete", class: "danger" }, "Planı sil"));
    $("planMenu").after(pmenu);
    const closeMenu = () => { pmenu.hidden = true; $("planMenu").setAttribute("aria-expanded", "false"); };
    $("planMenu").setAttribute("aria-haspopup", "menu"); $("planMenu").setAttribute("aria-expanded", "false");
    $("planMenu").onclick = e => {
      e.stopPropagation();
      if (!pmenu.hidden) return closeMenu();
      pmenu.querySelector('[data-pm="delete"]').disabled = st.plans.length === 1;
      pmenu.querySelector('[data-pm="delete"]').title = st.plans.length === 1 ? "Son plan silinemez. İçini boşaltmak için Planı boşalt'ı kullan." : "";
      const b = $("planMenu"); pmenu.style.left = Math.max(8, Math.min(b.offsetLeft, b.offsetParent.clientWidth - 216)) + "px"; pmenu.style.top = (b.offsetTop + b.offsetHeight + 6) + "px";
      pmenu.hidden = false; b.setAttribute("aria-expanded", "true"); pmenu.querySelector("button").focus();
    };
    pmenu.onclick = e => {
      const b = e.target.closest("[data-pm]"); if (!b || b.disabled) return;
      closeMenu();
      const c = b.dataset.pm;
      if (c === "copy") { const p = plan(); const id = "p" + Date.now(); st.plans.push({ id, name: p.name + " (kopya)", items: JSON.parse(JSON.stringify(p.items)) }); openPlan(id); }
      else if (c === "rename") { const n = prompt("Planın yeni adı:", plan().name); if (!n || !n.trim()) return; plan().name = n.trim(); save(); renderAll(); }
      else if (c === "delete") {
        if (!confirm(`"${plan().name}" silinsin mi? Bu geri alınamaz.`)) return;
        st.plans = st.plans.filter(p => p.id !== st.active); openPlan(st.plans[0].id);
      }
    };
    document.addEventListener("click", e => { if (!pmenu.hidden && !pmenu.contains(e.target)) closeMenu(); }, { signal });
    root.addEventListener("keydown", e => { if (e.key === "Escape" && !pmenu.hidden) { closeMenu(); $("planMenu").focus(); } });
  }

  // The "Bölümüm" picker and its note (filled in when the quota file arrives)
  function syncElig(){
    const sel = $("myDept"), note = $("eligNote");
    if (QD && sel.options.length === 1) sel.insertAdjacentHTML('beforeend', deptChoices(myDept).map(n => `<option value="${esc(n)}">${esc(deptName(n))}</option>`).join(''));
    sel.value = QD ? myDept : '';
    sel.disabled = $("elig").disabled = !QD;
    note.textContent = isPast ? 'Geçmiş dönemde kontenjan bilgisi yok (registration bu sayfaları siliyor).'
      : !QD ? 'Bu dönemin bölüm kontenjanları henüz yok. Registration yayımlayınca bot ekliyor (sonra her pazartesi güncelliyor).'
      : F.elig && !myDept ? 'Önce bölümünü seç.'
      : myDept ? "Kartlarda bölümüne kapalı ya da hoca onayı gereken section'lar işaretli. Kontenjanı henüz girilmemiş section'lar gizlenmez. " + (term === QUOTA_TERM ? 'Güncel sayılar için Kontenjan linki.' : 'Registration yeni dönem açılınca eskinin kontenjan sayfalarını kaldırıyor, buradaki bilgi son kayıttan.') : '';
  }

  // ---------- Init ----------
  buildCal(); bindCal(); bind(); renderPlan(); syncElig();
  if (!isPast) veri(`kota/${term.replace('/', '-')}.json`).then(q => { if (!q || !root.isConnected) return; QD = q; syncElig(); renderResults(); renderDrafts(); });
  loadData(plannerData(m.t, term));
  // Past semester / summer school note. The length of summer school comes from this year's academic calendar
  // ("Yaz Öğretimi ... derslerinin başlaması" and "... son günü"); in summer school, sections meet for about twice as many
  // hours a week as in a normal semester (median 2× in the archive).
  {
    const note = $("termnote"), parts = [];
    if (isPast) parts.push(`Geçmiş dönem: o dönemin ders saatleri, derslikleri ve hocaları. Kontenjan linki yok.`);
    if (noHours) parts.push(`Bu dönemin ders saatleri registration'da henüz yayımlanmadı. Section'lar ve hocaları listede, saatler yayımlanınca bot ekliyor. Takvim ve program oluşturma botu o zamana kadar boş kalır.`);
    if (term.endsWith('-3')) {
      const sp = classSpan(term), len = sp ? ` Takvime göre ${sp[0].slice(0, 4)} yaz okulu ${fmtRange(sp[0], sp[1])} arası, yaklaşık ${Math.round((isoDiff(sp[1], sp[0]) + 1) / 7)} hafta.` : '';
      parts.push(`Yaz okulu kısa sürdüğü için dersler haftada normal dönemin yaklaşık iki katı saat yapılır.${len} Haftalık plan ve sınavlar dersin syllabus'unda.`);
    }
    note.textContent = parts.join(' '); note.hidden = !parts.length;
  }
}

// =====================================================================
// View: Exchange guide (inside an iframe; its tabs and storage are isolated)
// =====================================================================
// Application state, from the office's "Call for ..." or "Applications for ..." announcement. After a known deadline it says
// "kapandı" (closed). A call with no known deadline counts as open for 3 weeks, then the label points to the announcement.
// Once the results are announced it is closed too. With no call in the last 120 days it says "henüz açılmadı" (not open yet).
const APPLY_CLOSE = { Exchange: '2026-12-11T16:00:00+03:00' };
const NOT_STUDENT_CALL = /staff|traineeship|internship|teaching|personel/i;
function applyState(prog, items) {
  const callFor = '(call|applications) for', re = new RegExp(`${callFor}.*${prog}|${prog}.*${callFor}`, 'i');
  const call = items.find(x => re.test(x[1]) && !NOT_STUDENT_CALL.test(x[1]));
  if (!call) return ['soon', null];
  const now = new Date(), posted = new Date(call[0]), age = (now - posted) / 864e5;
  if (age >= 120) return ['soon', null];
  const results = items.some(x => x[0] > call[0] && x[0] <= isoIST() && x[1].includes(prog) && /results/i.test(x[1]) && !NOT_STUDENT_CALL.test(x[1]));
  if (results) return ['closed', call];
  const close = APPLY_CLOSE[prog] ? new Date(APPLY_CLOSE[prog]) : null;
  if (close && posted <= close) return [now < close ? 'open' : 'closed', call];
  return [age < 21 ? 'open' : 'undated', call];
}
const APPLY_TXT = { open: 'başvuruları açık', closed: 'başvuruları kapandı', undated: 'başvuru tarihleri için duyuruya bak', soon: 'başvuruları henüz açılmadı' };

// The guide is ~1 MB: it is not embedded in index.html but downloaded the first time Erasmus/Exchange is opened (if that
// fails, it is tried again the next time the page is opened).
const exchangeSrc = () => loadOnce(document.querySelector('meta[name="bi-exchange"]').content, r => r.text());
function renderExchange(view) {
  const f = h('iframe', { class: 'xframe', title: 'BOUN Exchange ve Erasmus Rehberi' });
  f.srcdoc = '<p style="font:15px system-ui,sans-serif;color:#888;padding:24px">Rehber yükleniyor…</p>';
  exchangeSrc().then(src => {
    const theme = document.documentElement.dataset.theme || 'light';
    f.srcdoc = src ? src.replace('<html lang="tr">', `<html lang="tr" data-theme="${theme}">`)
      : '<p style="font:15px system-ui,sans-serif;color:#888;padding:24px">Rehber yüklenemedi. Sayfayı yenileyip tekrar dene.</p>';
  });
  const intl = (DATA.news?.items?.intl ?? []).slice(0, 6).map(x => [...x, 'intl']);
  add(view, intl.length ? h('section', { class: 'xnews' },
    h('h2', { class: 'sec', style: 'margin-top:8px' }, 'Uluslararası İlişkiler Ofisi duyuruları', h('small', null, h('a', { href: DATA.news.src.intl[1], target: '_blank', rel: 'noopener' }, 'tümü ↗'))),
    newsList(intl, false)) : null, f);
  document.querySelector('.top .tools').before(exchangeStatus());
  document.title = 'Erasmus/Exchange · BOUN Intelligence';
}
// Application state of both programs, in the top row next to the full screen and theme buttons.
function exchangeStatus() {
  const items = DATA.news?.items?.intl ?? [];
  const pill = prog => {
    const [k, call] = applyState(prog, items), txt = `${prog} ${APPLY_TXT[k]}`;
    return call ? h('a', { class: `xst ${k}`, href: call[2], target: '_blank', rel: 'noopener', title: call[1] }, txt) : h('span', { class: `xst ${k}` }, txt);
  };
  return h('div', { class: 'xstatus' }, pill('Exchange'), pill('Erasmus'));
}
addEventListener('message', e => {
  const f = document.querySelector('.xframe');
  if (f && e.source === f.contentWindow && e.data?.biExchangeHeight) f.style.height = `${e.data.biExchangeHeight}px`;
});

// =====================================================================
// Final exams (registration's final exam schedule) and date helpers
// =====================================================================
// DATA.finals = { term, rows: [[date, start, end, course, instructor (students), room text, [rooms]]],
//                 ex: E/mazeret (make-up exams), same format }
// An exam is assumed to use the whole slot (when it ends is not known).
const isoIST = (d = new Date()) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Istanbul' }).format(d);
const isoAdd = (iso, n) => { const t = new Date(iso + 'T12:00:00Z'); t.setUTCDate(t.getUTCDate() + n); return t.toISOString().slice(0, 10); };
const isoDiff = (a, b) => Math.round((new Date(a + 'T12:00:00Z') - new Date(b + 'T12:00:00Z')) / 864e5);
const fmtISO = (iso, o = { day: 'numeric', month: 'long' }) => new Date(iso + 'T12:00:00Z').toLocaleDateString('tr-TR', { ...o, timeZone: 'UTC' });
const fmtRange = (a, b) => !b || b === a ? fmtISO(a) : a.slice(0, 7) === b.slice(0, 7) ? `${+a.slice(8)}–${fmtISO(b)}` : `${fmtISO(a)} – ${fmtISO(b)}`;
const relDays = n => n === 0 ? 'bugün' : n === 1 ? 'yarın' : n === -1 ? 'dün' : n > 0 ? `${n} gün sonra` : `${-n} gün önce`;
// The first date of the selected weekday, counting from today (today itself if it is that day).
const WDNUM = { M: 1, T: 2, W: 3, Th: 4, F: 5, St: 6 };
const dateForDay = d => { const t = isoIST(); return isoAdd(t, (WDNUM[d] - new Date(t + 'T12:00:00Z').getUTCDay() + 7) % 7); };
let FINAL_AT = null;
function finalsOn(date) {
  if (!FINAL_AT) {
    FINAL_AT = new Map();
    const hm = x => +x.slice(0, 2) + +x.slice(3) / 60;
    const add = (list, makeup) => { for (const [d, a, b, code, , , rooms] of list ?? []) {
      if (!FINAL_AT.has(d)) FINAL_AT.set(d, new Map());
      for (const r of rooms ?? []) push(FINAL_AT.get(d), r, { a: hm(a), b: hm(b), code, makeup });
    } };
    add(DATA.finals?.rows, false); add(DATA.finals?.ex, true);
  }
  return FINAL_AT.get(date) ?? new Map();
}
// Does hourly slot s (8+s:00–8+s:50) overlap with an exam in that room on that day?
const finalAt = (date, r, s) => finalsOn(date).get(r)?.find(x => 8 + s < x.b && 8 + s + 50 / 60 > x.a) ?? null;
// all: the schedule to look in; the course page also passes the stored schedule of a finished semester.
const finalsFor = (code, all = DATA.finals) => [...(all?.rows ?? []).map(x => [...x, '']), ...(all?.ex ?? []).map(x => [...x, 'E / mazeret'])]
  .filter(x => squash(x[3]) === squash(code)).sort((x, y) => (x[0] + x[1]).localeCompare(y[0] + y[1]));

// An exam row only has the instructor's surname and the number of students ("ERDOĞAN (54)"). The number is dropped, and the
// section and the full name come from the class schedule of the exam semester (the sections of the course whose instructor
// has that surname). If nothing matches, the surname is shown.
// A surname can have several words or an initial ("TÜFEKÇİ ASAD", "S.IŞIK"), so it is compared word by word with the end of
// the name.
const nameWords = s => ` ${fold(s).replace(/[^A-Z0-9]+/g, ' ').trim()}`;
const hasSurname = (name, sur) => nameWords(name).endsWith(nameWords(sur));
const finalWho = (code, who, term = DATA.finals?.term) => {
  const sur = (who || '').replace(/\s*\(\d+\)\s*$/, '').trim(), t = DATA.terms[term];
  const secs = [], names = new Set();
  if (t && sur) for (const [c, v] of Object.entries(t.courses)) {
    if (c.split('.')[0] !== code) continue;
    const n = v[3] >= 0 ? t.people[v[3]] : '';
    if (n && hasSurname(n, sur)) { secs.push(c.split('.')[1]); names.add(n); }
  }
  // If two instructors have the same surname (AD 213: Seda Erdoğan, Aysa İpek Erdoğan), the final exam schedule does not tell
  // which one it is: both are shown
  return { secs: secs.sort(), name: names.size ? [...names].map(personName).join(' / ') : sur ? titleCase(sur) : '', both: names.size > 1 };
};
// A room's final exam schedule (finals + E/mazeret), by date and time:
// [date, start, end, course, instructor, raw, [rooms], label]
const finalsInRoom = room => [...(DATA.finals?.rows ?? []).map(x => [...x, '']), ...(DATA.finals?.ex ?? []).map(x => [...x, 'E / mazeret'])]
  .filter(x => (x[6] ?? []).includes(room)).sort((x, y) => (x[0] + x[1]).localeCompare(y[0] + y[1]));
// What is happening in the room right now (for the current semester): first the final exam schedule, then the normal class
// schedule if classes are in session. In finals week (and on holidays) the normal schedule does not count; finals on a
// Sunday do. st: 'final' | 'class' | 'free' | 'off'
function roomNow(m, room) {
  const now = nowIST(), today = isoIST(), ses = classesOn(today), inDay = now.slot >= 1 && now.slot <= 14;
  const fin = inDay ? finalAt(today, room, now.slot) : null;
  if (fin) return { st: 'final', fin, now, ses, today };
  if (ses.on && now.live && m.busy(room, now.day, now.slot)) return { st: 'class', now, ses, today };
  return { st: (ses.on ? now.live : inDay && finalsOn(today).size) ? 'free' : 'off', now, ses, today };
}
// Are classes in session? Worked out from the academic calendar: "Derslerin başlaması" (classes begin) -> classes are on;
// the day after "Derslerin son günü" (last day of classes) and the start of "Yarıyıl sonu sınavları" (final exams) ->
// classes are over; the day after the last exams (E/mazeret, in summer school the finals) -> the break between two semesters;
// "(Tatil)" (holiday) days -> no classes. The latest boundary before the date decides.
// Only boundaries of the semester on that date count, and without any, classes count as on. Rows specific to YADYOK are left out.
function classesOn(date) {
  const evs = Object.values(DATA.cal ?? {});
  const hol = evs.find(([t, a, b]) => /\(tatil\)/i.test(t) && a <= date && date <= (b || a));
  if (hol) return { on: false, why: hol[0].replace(/\s*\(tatil\)/i, '') + ' tatili' };
  const bounds = evs.flatMap(([t, a, b]) => {
    if (/^yadyok/i.test(t)) return [];
    if (/derslerin(in)? başlaması/i.test(t)) return [[a, true, t]];
    if (/derslerin(in)? son günü/i.test(t)) return [[isoAdd(a, 1), false, 'dersler bitti']];
    const exams = [a, false, 'final dönemi, dersler bitti'];
    if (/mazeret sınavları|^yaz .*dönem sonu sınavları/i.test(t)) return [exams, [isoAdd(b || a, 1), false, 'dönem arası']];
    if (/(yarıyıl|dönem) sonu sınavları/i.test(t)) return [exams];
    return [];
  }).filter(x => x[0] >= termFrom(termOn(date)) && x[0] <= date).sort((x, y) => x[0].localeCompare(y[0]));
  const last = bounds.at(-1);
  return last ? { on: last[1], why: last[2] } : { on: true, why: '' };
}

// The first and last day of a semester's classes, or null when the academic calendar does not have them yet. Some semesters
// have no "Derslerin son günü" (last day of classes) row; then classes end the day before the final exams.
function classSpan(t) {
  const first = termStart(t); if (!first) return null;
  const last = Object.values(DATA.cal ?? {}).flatMap(([n, a]) => a <= first || /^yadyok/i.test(n) ? []
    : /derslerin(in)? son günü/i.test(n) ? [a] : /(yarıyıl|dönem) sonu sınavları/i.test(n) ? [isoAdd(a, -1)] : []).sort()[0];
  return last && isoDiff(last, first) < 150 ? [first, last] : null;   // further away: it belongs to the semester after it
}
// Every date from the first to the last day of classes on which a weekly class that starts at `hour` should meet, split into
// the days it does (on) and the days it is cancelled (off: holidays, and afternoons with "Saat 13:00'den sonra tatil").
function classDates([first, last], day, hour) {
  const out = { on: [], off: [] };
  const halfDay = date => Object.values(DATA.cal ?? {}).some(([n, a]) => a === date && /saat 13[:.]00.*sonra tatil/i.test(n));
  const wait = ((WDNUM[day] ?? 0) - new Date(first + 'T12:00:00Z').getUTCDay() + 7) % 7;
  for (let d = isoAdd(first, wait); d <= last; d = isoAdd(d, 7)) out[classesOn(d).on && !(hour >= 13 && halfDay(d)) ? 'on' : 'off'].push(d);
  return out;
}
// The final exam rows of one section, matched by the instructor's surname like on the course page (make-up exams left out).
// A course whose rows match no section has one common exam, which belongs to every section.
function finalsOfSection(id) {
  const [code, sec] = id.split('.'), rows = finalsFor(code).filter(r => !r[7]).map(r => [r, finalWho(code, r[4]).secs]);
  return rows.filter(([, secs]) => !secs.length ? rows.every(x => !x[1].length) : secs.includes(sec)).map(([r]) => r);
}

// =====================================================================
// Calendar file (.ics): opens in Apple Calendar, Google Calendar and Outlook
// =====================================================================
const icsText = t => String(t).replace(/[\\;,]/g, '\\$&').replace(/\n/g, '\\n');
// A line holds at most 75 bytes, a longer one goes on in the next line after a space
function icsLine(line) {
  const out = [''];
  let size = 0;
  for (const ch of line) {
    const n = new TextEncoder().encode(ch).length;
    if (size + n > 75) { out.push(' '); size = 1; }
    out[out.length - 1] += ch; size += n;
  }
  return out.join('\r\n');
}
// events: [{ uid, title, place, note, from: '09:00', to: '10:50', date, until?: last date of a weekly event, skip?: [dates] }]
function icsFile(name, events) {
  const at = (key, date, hm) => `${key};TZID=Europe/Istanbul:${date.replaceAll('-', '')}T${hm.replace(':', '')}00`;
  const stamp = new Date().toISOString().replace(/[-:]|\.\d+/g, '');
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//BOUN Intelligence//Ders Planlayici//TR', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH',
    `X-WR-CALNAME:${icsText(name)}`, 'X-WR-TIMEZONE:Europe/Istanbul',
    'BEGIN:VTIMEZONE', 'TZID:Europe/Istanbul', 'BEGIN:STANDARD', 'DTSTART:19700101T000000', 'TZOFFSETFROM:+0300', 'TZOFFSETTO:+0300', 'TZNAME:+03', 'END:STANDARD', 'END:VTIMEZONE'];
  for (const e of events) lines.push('BEGIN:VEVENT', `UID:${e.uid}@bounintelligence.github.io`, `DTSTAMP:${stamp}`,
    at('DTSTART', e.date, e.from), at('DTEND', e.date, e.to),
    ...(e.until ? [`RRULE:FREQ=WEEKLY;UNTIL=${e.until.replaceAll('-', '')}T205959Z`] : []),   // 23:59:59 in Istanbul
    ...(e.skip ?? []).map(d => at('EXDATE', d, e.from)),
    `SUMMARY:${icsText(e.title)}`, ...(e.place ? [`LOCATION:${icsText(e.place)}`] : []), ...(e.note ? [`DESCRIPTION:${icsText(e.note)}`] : []), 'END:VEVENT');
  return [...lines, 'END:VCALENDAR', ''].map(icsLine).join('\r\n');
}
function download(name, type, text) {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

// =====================================================================
// View: Calendar and announcements
// =====================================================================
// DATA.cal = { id: [title, start, end ('' single day), type, path] } (akademiktakvim.bogazici.edu.tr, refreshed every day)
// DATA.news = { src: { key: [name, list address] }, items: { key: [[date, title, link], ...] } } (refreshed every two hours)
const TAKVIM_URL = 'https://akademiktakvim.bogazici.edu.tr/';
function newsList(items, showSrc = true) {
  const today = isoIST();
  return h('div', { class: 'list wrap' }, items.map(([d, t, u, src]) => h('a', { href: u, target: '_blank', rel: 'noopener', title: `${t} (resmi sayfada açılır)` },
    h('span', { class: 'k' }, d ? fmtISO(d, { day: 'numeric', month: 'short' }) : '—'), h('span', { class: 'v' }, t),
    h('span', { class: 'x' }, [showSrc ? DATA.news.src[src]?.[0] : null, d && isoDiff(d, today) >= -2 ? relDays(isoDiff(d, today)) : null].filter(Boolean).join(' · ')))));
}
// =====================================================================
// Prerequisites (registration's "Online Prerequisite Check" table, every day)
// =====================================================================
// DATA.req = { 'CMPE 250': { p: ['CMPE 160;CMPE 210;IE 201'],
//   g: [GPA, final year, 3rd year, consent AND, consent OR], c: ['BIO 252'] } }
// Separate rows are all required (AND). Inside a row, ';' or "OR" means one of the courses is enough (OR).
const reqFor = code => DATA.req?.[baseCode(code)] ?? null;
// HSS course lists from the registration announcements (the scraper reads them every semester): for the planner's
// "Sadece HSS dersleri" (only HSS courses) filter
const HSS = new Set(DATA.hss?.codes ?? []);
const REQ_CODE = /\b([A-Z]{2,5}) (\d{3}|\d{2}[A-Z])\b/g;
// All rows as one expression: rows and ';' -> "ve" (and), "OR" -> "veya" (or); a row with OR goes in parentheses when there
// are other conditions next to it.
function reqParts(rows) {
  // In registration each row is a separate condition ("and"); ';' or OR inside a row means "or":
  // MATH 202 = (MATH 101;MATH 131) and (MATH 201;MATH 221).
  const groups = rows.map(row => row.split(/\s*;\s*|\s+OR\s+/).filter(Boolean)).filter(g => g.length);
  const out = [];
  groups.forEach((alts, i) => {
    if (i) out.push({ sep: ' ve ' });
    const par = alts.length > 1 && groups.length > 1;
    if (par) out.push({ sep: '(' });
    alts.forEach((t, j) => { if (j) out.push({ sep: ' veya ' }); out.push({ t }); });
    if (par) out.push({ sep: ')' });
  });
  return out;
}
const reqCond = g => !g ? [] : [g[0] > 0 ? `GPA en az ${g[0]}` : '', g[1] ? 'son sınıf olmak' : '', g[2] ? '3. sınıf olmak' : '', g[3] ? 'hoca onayı da gerekli' : '', g[4] ? 'ya da hoca onayıyla' : ''].filter(Boolean);
const reqPlain = code => { const r = reqFor(code); if (!r) return ''; return [r.p?.length ? reqParts(r.p).map(x => x.sep ?? x.t).join('') : '', ...reqCond(r.g)].filter(Boolean).join(' · '); };
let REQ_REV = null;
const reqUnlocks = code => {
  if (!REQ_REV) { REQ_REV = new Map(); for (const [c, r] of Object.entries(DATA.req ?? {})) for (const row of r.p ?? []) for (const m of row.matchAll(REQ_CODE)) push(REQ_REV, `${m[1]} ${m[2]}`, c); }
  return [...new Set(REQ_REV.get(baseCode(code)) ?? [])].sort((a, b) => a.localeCompare(b, 'en'));
};
// The prerequisite rows of the course card
function reqList(code, m) {
  const r = reqFor(code), next = reqUnlocks(code);
  const link = t => t.split(REQ_CODE).length > 1 ? t.replace(REQ_CODE, '\u0000$1 $2\u0000').split('\u0000').filter(Boolean).map(x => /^[A-Z]{2,5} \w{3}$/.test(x) && m.sections.has(x) ? h('a', { href: `#/ders/${enc(x)}` }, x) : x) : t;
  const dl = [];
  // The prerequisites and the courses this one unlocks are always shown, with "Yok" (none) if there are none (so that nobody
  // sees only "Açtığı dersler" [courses it unlocks] and thinks there is a prerequisite).
  const none = () => h('span', { class: 'muted' }, 'Yok');
  dl.push(h('dt', null, 'Ön koşul'), r?.p?.length ? h('dd', null, reqParts(r.p).map(x => x.sep ? h('span', { class: 'muted' }, x.sep) : link(x.t))) : h('dd', { class: 'reqnone' }, none()));
  if (reqCond(r?.g).length) dl.push(h('dt', null, 'Şart'), h('dd', null, reqCond(r.g).join(' · ')));
  for (const c of r?.c ?? []) dl.push(h('dt', null, 'Eş koşul'), h('dd', null, link(c), h('span', { class: 'muted' }, ' · aynı dönemde ya da daha önce')));
  dl.push(h('dt', null, 'Açtığı dersler'), h('dd', null, next.length ? next.flatMap((c, i) => [i ? ', ' : '', m.sections.has(c) ? h('a', { href: `#/ders/${enc(c)}` }, c) : h('span', { class: 'cc' }, c)]) : none()));
  return h('dl', { class: 'meet reqs' }, dl);
}
// Where the rows come from. "ve" / "veya" are only explained when the course has such a condition.
const reqSource = code => 'Ön koşullar registration ön koşul kontrolünden.'
  + (reqParts(reqFor(code)?.p ?? []).some(x => x.sep) ? ' "ve" ile yazılanların hepsi, "veya" ile yazılanlardan biri gerekir.' : '');

// =====================================================================
// View: GPA calculator (several semesters)
// =====================================================================
// The student copies the Academic Records page on OBİKAS and pastes it; semesters, courses, credits and grades are extracted
// here. Everything stays in the browser (only on this device, under the 'bi-gno-v2' key). For repeated courses the last grade
// counts.
const GP = { AA: 4, BA: 3.5, BB: 3, CB: 2.5, CC: 2, DC: 1.5, DD: 1, F: 0 };
const GRADES = [...Object.keys(GP), 'P']; // P: pass; its credits are completed but do not enter the average (Undergraduate Regulation art. 23, 28)
// Marks read as a grade in text without tabs. "I" (incomplete) is left out on purpose: in "PHYSICS I 4 7" the I belongs to
// the course name.
const MARKS = [...GRADES, 'W', 'T', 'NP', 'NC', 'EX', 'S', 'U', '-'];
// Course code: 2-5 letters and 3 characters with at least one digit (MATH 102, SCED 48D, SFL RL1). Without the digit rule
// "Sanat" (art) would count as a code too.
const GPA_CODE = String.raw`[A-Z]{2,5}\s*(?!\D{3})\w{3}`;
const GPA_CODE_RE = new RegExp(`^${GPA_CODE}$`);
const GPA_SECTION_RE = new RegExp(String.raw`^${GPA_CODE}\s*\.\d+$`, 'i');
const GPA_PLAIN_ROW_RE = new RegExp(String.raw`^(${GPA_CODE})\s*\.?\s*\d{1,2}\s+(.+?)\s+(${MARKS.join('|')})?\s*(\d+(?:[.,]\d+)?)\s+(\d+(?:[.,]\d+)?)\b(.*)$`);
// "math102 .02" -> "MATH 102", empty if the text is not a course code
const gpaCode = text => { const code = fold(text.replace(/\s*\.\d+\s*$/, '').trim()); return GPA_CODE_RE.test(code) ? code.replace(/\s*(\w{3})$/, ' $1') : ''; };
const numTR = x => x == null ? null : +String(x).replace(',', '.');
const pendingGrade = g => !g || g === '-';   // the grade column is still empty
function parseTranscript(txt) {
  const sems = []; let cur = null;
  const newSem = term => { cur = { term, gpa: null, spa: null, rows: [] }; sems.push(cur); };
  for (const raw of txt.replace(/ /g, ' ').split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || /^Code\.Section/i.test(line)) continue;
    const sm = /Semester\s*:\s*(\d{4}\/\d{4}-\d)/i.exec(line);
    if (sm) { newSem(sm[1]); cur.gpa = numTR(/GPA\s*:\s*([\d.,]+)/i.exec(line)?.[1]); continue; }
    if (/Status\s*:|SPA\s*:/i.test(line)) { if (cur) cur.spa = numTR(/SPA\s*:\s*([\d.,]+)/i.exec(line)?.[1]); continue; }
    let code, name, grade, credit, rep = '';
    const cols = raw.split('\t').map(x => x.trim());
    if (cols.length >= 5 && GPA_SECTION_RE.test(cols[0])) {
      [code, name, grade, credit] = [cols[0], cols[1], cols[2], cols[3]]; rep = cols[6] ?? '';
    } else {
      const m = GPA_PLAIN_ROW_RE.exec(line);
      if (!m) continue;
      [code, name, grade, credit] = [m[1], m[2], m[3] ?? '', m[4]];
    }
    if (!cur) newSem('');
    cur.rows.push({ code: gpaCode(code), name, grade: (grade || '').toUpperCase(), credit: numTR(credit) || 0, rep });
  }
  // One record per semester, even if a new transcript was pasted next to the old one: a course with a grade wins over one
  // without, and a semester that is over (OBİKAS wrote its GPA) wins over an earlier copy of it.
  const byTerm = new Map();
  for (const sm of sems.filter(x => x.rows.length).sort((a, b) => (a.gpa != null) - (b.gpa != null))) {
    const seen = byTerm.get(sm.term);
    if (!seen) { byTerm.set(sm.term, sm); continue; }
    seen.gpa = sm.gpa ?? seen.gpa; seen.spa = sm.spa ?? seen.spa;
    for (const r of sm.rows) {
      const i = seen.rows.findIndex(x => x.code === r.code);
      if (i < 0) seen.rows.push(r); else if (!pendingGrade(r.grade)) seen.rows[i] = r;
    }
  }
  // OBİKAS shows the newest semester at the top; a group whose header was not copied counts as the newest semester. Sort oldest
  // to newest for the calculation.
  return [...byTerm.values()].sort((a, b) => (a.term || '9999') .localeCompare(b.term || '9999'));
}
// GPA semester by semester: for a repeated course the last grade counts; courses without a letter grade (P, W, I, T...) stay
// out of the calculation.
function gpaRun(sems, edits) {
  const best = new Map(); const out = [];
  sems.forEach((sm, i) => {
    let sc = 0, sp = 0;
    for (const r of sm.rows) {
      const g = edits[`${sm.term}|${r.code}`] ?? r.grade;
      if (!(g in GP) || !r.credit) continue;
      sc += r.credit; sp += r.credit * GP[g];
      best.set(r.code, { c: r.credit, p: r.credit * GP[g] });
    }
    let C = 0, P = 0; for (const v of best.values()) { C += v.c; P += v.p; }
    out.push({ spa: sc ? sp / sc : null, gpa: C ? P / C : null, credits: sc, totalC: C, totalP: P });
  });
  return { per: out, best };
}
// SPA and GPA with three decimals, like registration; short: a number somebody typed (3.8 -> 3.80, 3.785 stays)
const f3 = x => x == null ? '—' : (Math.round(x * 1000) / 1000).toFixed(3);
const short3 = x => f3(x).replace(/0$/, '');
// Reading a screenshot: Tesseract.js is loaded only when needed and reads the image in the browser (the image is not sent
// anywhere).
let tessLoad = null;
const loadTess = () => tessLoad ??= new Promise((ok, no) => { const sc = document.createElement('script'); sc.src = 'https://cdn.jsdelivr.net/npm/tesseract.js@5/dist/tesseract.min.js'; sc.onload = () => ok(window.Tesseract); sc.onerror = () => { tessLoad = null; no(new Error('Yazı tanıma yüklenemedi')); }; document.head.append(sc); });
async function ocrImage(file, onProgress) {
  const T = await loadTess();
  const w = await T.createWorker('eng', 1, { logger: m => m.status === 'recognizing text' && onProgress?.(Math.round(m.progress * 100)) });
  try { return (await w.recognize(file)).data.text; } finally { await w.terminate(); }
}
// The grey example in the box (made-up grades), so that users see what to paste. It never enters the calculation.
const GPA_SAMPLE = [
  'Semester :  2025/2026-2 \tGPA :  3,10 \tOverall Attempted : 35 +0',
  'Status :  COURSE / NORMAL \tSPA :  3,17',
  'Code.Section \tCourse Name \tGrade \tCredit \tEcts \tType \tRepeat',
  'MATH102 .02 \tCALCULUS II \tCB   \t4 \t6 \t\t',
  'PHYS102 .01 \tPHYSICS II \tBB   \t4 \t7 \t\t',
  'CMPE160 .01 \tINTRODUCTION TO OBJECT ORIENTED PROGRAMMING \tBA   \t4 \t7 \t\t',
  'HIST106 .03 \tTHE MAKING OF THE MODERN WORLD II \tAA   \t3 \t5 \t\t',
  'AE 102 .07 \tCRITICAL SKILLS IN ENGLISH II \tBB   \t3 \t4 \t\t',
  '',
  'Semester :  2025/2026-1 \tGPA :  3,03 \tOverall Attempted : 17 +0',
  'Status :  COURSE / NORMAL \tSPA :  3,03',
  'Code.Section \tCourse Name \tGrade \tCredit \tEcts \tType \tRepeat',
  'MATH101 .05 \tCALCULUS I \tCC   \t4 \t6 \t\t',
  'PHYS101 .02 \tPHYSICS I \tBB   \t4 \t7 \t\t',
  'CMPE150 .01 \tINTRODUCTION TO COMPUTING \tAA   \t3 \t5 \t\t',
  'HIST105 .04 \tTHE MAKING OF THE MODERN WORLD I \tBA   \t3 \t5 \t\t',
  'AE 101 .07 \tCRITICAL SKILLS IN ENGLISH I \tBB   \t3 \t4 \t\t',
].join('\n');
function renderGpa(view) {
  document.title = 'GPA hesaplayıcı · BOUN Intelligence';
  // future: the semester cards, "Bu dönem" (this semester) first. Its rows from the transcript have real (the grade that was
  // entered) or open (no grade yet, the user picks the one they expect).
  // taken: codes of the open rows. They are added once per transcript and do not come back if the user deletes them later.
  // Reset when a new transcript is read.
  let st = { txt: '', edits: {}, future: [], target: '', taken: [], currProg: '', currPick: null };   // currProg/currPick: the selection in the box for adding from the department's program
  let currNote = '';   // "6 dönem, 36 ders eklendi" (6 semesters, 36 courses added): shown only during this visit, not saved
  // The old version's record ('bi-gno') is not read and is deleted; the new record is 'bi-gno-v2'.
  try { localStorage.removeItem('bi-gno'); } catch {}
  try { st = { ...st, ...JSON.parse(store.get('bi-gno-v2') || '{}') }; } catch {}
  if (st.sim) { if (!st.future.length && st.sim.length) st.future = [{ rows: st.sim }]; delete st.sim; }
  const save = () => store.set('bi-gno-v2', JSON.stringify(st));
  const movedHere = x => x.open && x.code && x.name;   // a course of the transcript without a grade, not changed by hand
  // Tried grades and moved courses belong to the previous transcript, a new one resets them.
  const loadTranscript = text => {
    Object.assign(st, { txt: text, edits: {}, taken: [] });
    for (const x of st.future[0]?.rows ?? []) if (x.real) x.grade = x.real;
    save(); draw();
  };
  // Program courses with credits (code -> credits), for courses that neither loaded semester offers
  const currCredits = new Map(Object.values(DATA.curr ?? {}).flat().flatMap(([, courses]) => courses.filter(([code]) => code).map(([code, , credit]) => [code, +credit || 0])));
  const credOf = code => { for (const t of [...TERMS].reverse()) { const k = Object.keys(DATA.terms[t].courses).find(c => baseCode(c) === code); if (k) return +DATA.terms[t].courses[k][1] || 0; } return currCredits.get(code) ?? 0; };
  const allCodes = [...new Set([...TERMS.flatMap(t => Object.keys(DATA.terms[t].courses).map(baseCode)), ...currCredits.keys()])].sort((a, b) => a.localeCompare(b, 'en'));
  const ta = h('textarea', { class: 'input gnota', rows: 19, placeholder: 'Yapıştıracağın örnek format:\n\n' + GPA_SAMPLE.replace(/ \t/g, '   ') });
  ta.value = st.txt;
  // If the box is emptied by hand, the saved transcript is deleted too and the box shows the example text again.
  ta.addEventListener('input', () => { if (!ta.value.trim() && st.txt) loadTranscript(''); });
  const out = h('div');
  const ocrMsg = h('span', { class: 'muted', style: 'font-size:13px' });
  const fromImage = async file => {
    if (!file) return;
    ocrMsg.textContent = 'Resim okunuyor…';
    try {
      const txt = await ocrImage(file, p => { ocrMsg.textContent = `Resim okunuyor… %${p}`; });
      ta.value = (ta.value.trim() ? ta.value.trim() + '\n\n' : '') + txt; loadTranscript(ta.value);
      ocrMsg.textContent = 'Okundu. Yazı tanıma hata yapabilir; dersleri ve notları aşağıda kontrol et, gerekirse kutuda düzeltip Oku\'ya bas.';
    } catch (e) { ocrMsg.textContent = `Olmadı: ${e.message}`; }
  };
  const fileIn = h('input', { type: 'file', accept: 'image/*', multiple: true, hidden: true, onchange: async e => { for (const f of e.target.files) await fromImage(f); e.target.value = ''; } });
  const gradeSel = (val, on, blank = false) => {
    const sel = h('select', { class: 'gsel', onchange: e => on(e.target.value) }, blank ? h('option', { value: '' }, 'not seç') : null, ...GRADES.map(g => h('option', { value: g }, g)));
    sel.value = GRADES.includes(val) ? val : (blank ? '' : 'BB'); return sel;
  };
  const draw = () => {
    out.replaceChildren();
    const demo = false;
    // The semester in progress is shown as a whole in the "Bu dönem" card, not among the past semesters: its courses with a
    // grade come with that grade, the others wait for the grade you expect. Letter marks like P, W and NC stay as they are.
    // It is the newest semester, as long as a course has no grade yet or OBİKAS has not written a GPA and SPA next to it.
    const transcript = parseTranscript(st.txt);
    const newest = transcript.at(-1);
    const inProgress = !!newest && (newest.rows.some(r => pendingGrade(r.grade)) || (!!newest.term && newest.gpa == null && newest.spa == null));
    const nowRows = inProgress ? newest.rows : [];
    const nowCodes = nowRows.map(r => r.code);
    const nowGraded = new Map(nowRows.filter(r => !pendingGrade(r.grade)).map(r => [r.code, r]));
    const pending = new Map();
    const sems = transcript.filter(sm => {
      // Semesters come oldest first and the last record of a course counts: a course graded later no longer waits.
      for (const r of sm.rows) {
        pending.delete(r.code);
        if (pendingGrade(r.grade)) pending.set(r.code, { ...r, term: sm.term });
      }
      sm.rows = sm.rows.filter(r => !pendingGrade(r.grade));
      return sm.rows.length > 0 && !(inProgress && sm === newest);
    });
    const curTerm = (inProgress && newest.term) || [...pending.values()].findLast(r => r.term)?.term;
    // A course moved here from the transcript leaves once its semester is over, otherwise the guess would replace the real grade.
    // Courses without a grade that the text does not mention stay (it may be only a part of the transcript), and so do rows added
    // or changed by hand (a changed row loses its code or its name).
    const finished = new Set(sems.flatMap(sm => sm.rows.map(r => r.code)).filter(code => !pending.has(code) && !nowGraded.has(code)));
    for (const fs of st.future) fs.rows = fs.rows.filter(x => !(movedHere(x) && finished.has(x.code)) && !(x.real && !nowGraded.has(x.code)));
    // A course planned for a later semester moves to "Bu dönem" (this semester) once the transcript lists it as in progress.
    for (const fs of st.future.slice(1)) fs.rows = fs.rows.filter(x => !pending.has(x.code) && !nowGraded.has(x.code));
    st.taken ??= [];
    const toAdd = [...pending.values()].filter(r => !st.taken.includes(r.code));
    if (toAdd.length || nowGraded.size) {
      if (!st.future.length) st.future.push({ rows: [] });
      const now = st.future[0];
      for (const r of toAdd) {
        if (!now.rows.some(x => x.code === r.code)) now.rows.push({ code: r.code, name: titleCase(r.name), credit: r.credit, grade: '', open: true });
        st.taken.push(r.code);
      }
      for (const [code, r] of nowGraded) {
        let x = now.rows.find(y => y.code === code);
        if (x?.real === r.grade) continue;   // already here, maybe with a grade the user is trying out
        if (!x) now.rows.push(x = { code });
        const key = `${newest.term}|${code}`;   // a grade tried out when these courses were still listed among the past semesters
        Object.assign(x, { name: titleCase(r.name), credit: r.credit, real: r.grade, grade: st.edits[key] ?? r.grade, open: false });
        delete st.edits[key];
      }
      const place = x => { const i = nowCodes.indexOf(x.code); return i < 0 ? nowCodes.length : i; };   // rows added by hand come last
      now.rows.sort((a, b) => place(a) - place(b));
      save();
    }
    const run = gpaRun(sems, st.edits);
    const last = run.per.at(-1);
    // Future semesters are applied in order; a retaken course replaces its old grade. Rows without a code (electives) are counted
    // separately.
    const keyOf = (x, fi, ri) => x.code || `#${fi}-${ri}`;
    const cur = new Map(run.best);
    const plan = st.future.map((fs, fi) => {
      let sc = 0, sp = 0;
      fs.rows.forEach((x, ri) => { if (!(x.grade in GP) || !x.credit) return; sc += x.credit; sp += x.credit * GP[x.grade]; cur.set(keyOf(x, fi, ri), { c: x.credit, p: x.credit * GP[x.grade] }); });
      let C = 0, P = 0; for (const v of cur.values()) { C += v.c; P += v.p; }
      return { spa: sc ? sp / sc : null, gpa: C ? P / C : null, credits: sc };
    });
    // The target GPA asks for an average in the courses whose grade is not certain yet: everything in the cards with credits,
    // except P and the grades already entered this semester. The old grade of a repeated course is left out.
    const targetCredits = new Map(), certain = new Map(run.best);
    st.future.forEach((fs, fi) => fs.rows.forEach((x, ri) => {
      if (!x.credit) return;
      if (!x.real) { if (x.grade !== 'P') targetCredits.set(keyOf(x, fi, ri), x.credit); }
      else if (x.grade in GP) certain.set(x.code, { c: x.credit, p: x.credit * GP[x.grade] });
    }));
    let Cs = 0; for (const c of targetCredits.values()) Cs += c;
    let Cb = 0, Pb = 0; for (const [k, v] of certain) if (!targetCredits.has(k)) { Cb += v.c; Pb += v.p; }
    // GPA is cumulative: if a grade in an earlier semester was changed, it is not compared with OBİKAS either.
    const editedUpTo = i => sems.slice(0, i + 1).some(sm => Object.keys(st.edits).some(k => k.startsWith(sm.term + '|')));
    const endGpa = plan.some(p => p.credits) ? plan.at(-1).gpa : null;
    const semLabel = i => i === 0 ? `Bu dönem${curTerm ? ` · ${curTerm}` : ''}` : i === 1 ? 'Sonraki dönem' : `${i} dönem sonra`;
    // Adding from the department's program: you pick a department and tick semesters, and each ticked semester is added in order
    // as its own semester card (if the first card is empty, the first semester goes into it). Ticked by default: the semesters
    // after the number of semesters in the transcript, i.e. up to graduation.
    // Courses already in the transcript or in earlier cards are not added again; electives (rows without a code) always are.
    const currBox = () => {
      const progs = Object.keys(DATA.curr ?? {}).sort((a, b) => a.localeCompare(b, 'tr'));
      if (!progs.length) return null;
      if (st.currProg && !DATA.curr[st.currProg]) st.currProg = '';
      const ps = st.currProg ? DATA.curr[st.currProg] : [];
      const nos = ps.map(x => x[0]);
      if (st.currProg && !(Array.isArray(st.currPick) && st.currPick.every(n => nos.includes(n)))) st.currPick = nos.filter(n => n > sems.length + (inProgress ? 1 : 0));
      const pick = new Set(st.currPick ?? []);
      const msg = h('span', { class: 'muted gcmsg' });
      const addBtn = h('button', { class: 'btn small primary', type: 'button', disabled: !pick.size, onclick: () => {
        const order = nos.filter(n => pick.has(n)); let skipped = 0, added = 0;
        const have = new Set([...run.best.keys()].filter(k => !k.startsWith('#')));
        order.forEach((no, k) => {
          const fs = k === 0 && st.future.length && !st.future.at(-1).rows.length ? st.future.at(-1) : (st.future.push({ rows: [] }), st.future.at(-1));
          for (const [code, name, cr] of ps.find(x => x[0] === no)?.[1] ?? []) {
            if (code && (have.has(code) || st.future.some(f => f.rows.some(x => x.code === code)))) { skipped++; continue; }
            fs.rows.push({ code, name: code ? '' : name, credit: cr || credOf(code), grade: 'BB' }); added++;
          }
        });
        currNote = `${order.length} dönem, ${added} ders eklendi` + (skipped ? ` · ${skipped} ders transkriptinde ya da önceki dönemlerde olduğu için eklenmedi` : '');
        save(); draw();
      } }, 'Seçili dönemleri ekle');
      const sync = () => { st.currPick = nos.filter(n => pick.has(n)); addBtn.disabled = !pick.size; save(); };
      return h('article', { class: 'card gcurrbox' },
        h('div', { class: 'gch' }, h('b', null, 'Bölüm programından ekle'),
          h('span', { class: 'muted' }, 'Bölümünü seç, eklemek istediğin dönemleri işaretle. Her dönem ayrı bir kart olur, mezuniyete kadar planlayabilirsin.')),
        h('div', { class: 'gcrow' },
          h('select', { class: 'gsel gcurr', 'aria-label': 'Bölüm', onchange: e => { st.currProg = e.target.value; st.currPick = null; currNote = ''; save(); draw(); } },
            h('option', { value: '' }, 'Bölümünü seç…'), progs.map(pg => h('option', { value: pg, selected: pg === st.currProg }, pg))),
          st.currProg ? h('div', { class: 'gcsems', role: 'group', 'aria-label': 'Dönemler' }, ps.map(([no, cs]) =>
            h('label', { class: 'gcsem', title: `${cs.length} ders · ${cs.reduce((t, c) => t + c[2], 0)} kredi` },
              h('input', { type: 'checkbox', checked: pick.has(no), onchange: e => { e.target.checked ? pick.add(no) : pick.delete(no); sync(); } }), `${no}`))) : null,
          st.currProg ? h('button', { class: 'btn small', type: 'button', onclick: () => {
            const all = nos.every(n => pick.has(n)); pick.clear(); if (!all) nos.forEach(n => pick.add(n));
            for (const cb of document.querySelectorAll('.gcsem input')) cb.checked = !all; sync(); } }, 'Tümü') : null,
          st.currProg ? addBtn : null),
        currNote ? h('div', { class: 'muted gcmsg' }, currNote) : msg);
    };
    const pullPlan = fs => {
      const got = [];
      // The first card is the semester on the transcript, the others are later ones.
      for (const t of [...(fs === st.future[0] && curTerm ? [curTerm] : []), ...[...TERMS].reverse()]) {
        let ps = null; try { ps = JSON.parse(localStorage.getItem('boun-planner-state-v1:' + t) || 'null'); } catch {}
        const pl = ps?.plans?.find(p => p.id === ps.active) ?? ps?.plans?.[0];
        if (pl?.items?.length) { for (const it of pl.items) got.push(baseCode(it.id)); break; }
      }
      if (!got.length) return alert('Planlayıcıda kayıtlı bir plan bulunamadı.');
      for (const c of got) if (!fs.rows.some(x => x.code === c)) fs.rows.push({ code: c, credit: credOf(c), grade: 'BB' });
      save(); draw();
    };
    const prevHas = (fi, code) => !!code && (run.best.has(code) || st.future.slice(0, fi).some(f => f.rows.some(x => x.code === code)));
    // Honor / high honor is given at graduation, by GPA (art. 34): 3.00–3.49 honor, 3.50+ high honor; within the normal duration
    // and without a disciplinary penalty.
    const honor = x => x == null ? null : x >= 3.5 ? h('span', { class: 'pill acc', title: 'Mezuniyette GPA 3.50 ve üstü yüksek onur (normal sürede, disiplin cezası almadan)' }, 'Yüksek onur düzeyi')
      : x >= 3 ? h('span', { class: 'pill', title: 'Mezuniyette GPA 3.00–3.49 onur (normal sürede, disiplin cezası almadan)' }, 'Onur düzeyi') : null;
    add(out,
      transcript.length ? h('div', { class: 'stats' },
        sems.length ? [h('div', null, h('b', null, f3(last.gpa)), h('span', null, 'genel GPA')),
          h('div', null, h('b', null, last.totalC), h('span', null, 'GPA kredisi')),
          h('div', null, h('b', null, sems.length), h('span', null, inProgress ? 'biten dönem' : 'dönem'))] : null,
        endGpa != null ? h('div', null, h('b', null, f3(endGpa)), h('span', null, st.future.length > 1 ? 'planın sonunda' : 'bu dönemle')) : null) : null,
      // ---- This semester and the ones after it
      h('h2', { class: 'sec' }, 'Bu dönem ve sonrası', h('small', null, inProgress ? 'girilen notlar ve beklediklerin' : 'alacağın dersler ve beklediğin notlar')),
      currBox(),
      (st.future.length ? st.future : [{ rows: [] }]).map((fs, fi) => {
        if (!st.future.length) st.future.push(fs);
        const r = plan[fi] ?? {};
        const waiting = fs.rows.filter(x => x.credit && !x.grade).length;
        // The transcript's own courses stay in the card, only what the user added or picked is cleared
        const clear = () => { fs.rows = fs.rows.filter(x => x.real || movedHere(x)); for (const x of fs.rows) x.grade = x.real ?? ''; save(); draw(); };
        const note = x => [x.code && x.name, prevHas(fi, x.code) ? 'tekrar: eski notun yerine geçer' : !x.code ? 'seçmeli' : x.open && !(x.grade in GP) ? 'beklediğin notu seç' : ''].filter(Boolean).join(' · ');
        return h('article', { class: 'card gsim' },
          h('div', { class: 'gsh' }, h('b', null, semLabel(fi)),
            st.future.length > 1 && !(fi === 0 && inProgress) ? h('button', { class: 'btn small', type: 'button', style: 'margin-left:auto', onclick: () => { st.future.splice(fi, 1); save(); draw(); } }, 'Dönemi sil') : null),
          fs.rows.length ? h('div', { class: 'grows' }, fs.rows.map((x, i) => h('div', { class: 'grow' },
            h('input', { class: 'input', readOnly: !!x.real, list: x.real ? null : 'gnoCodes', value: x.code || x.name || '', placeholder: 'Ders kodu (ör. MATH 102)', title: x.name || '',
              onchange: e => {
                const v = e.target.value.trim(); x.code = gpaCode(v); x.name = x.code ? '' : v;
                if (x.code) x.credit = credOf(x.code) || x.credit;
                save(); draw();
              } }),
            h('input', { class: 'input gcr', readOnly: !!x.real, type: 'number', min: 0, step: 1, value: x.credit || '', placeholder: 'kredi', title: 'Kredi', onchange: e => { x.credit = +e.target.value || 0; save(); draw(); } }),
            x.real && !(x.real in GP) ? h('span', { class: 'gmark' }, x.real) : gradeSel(x.grade, g => { x.grade = g; save(); draw(); }, x.open || !x.grade),
            h('span', { class: 'gnote muted', title: note(x) }, x.real && x.grade !== x.real ? h('span', { class: 'gedit' }, `asıl: ${x.real} · `) : null, note(x)),
            // a course with its grade entered cannot be removed; the hidden button keeps the columns in line
            h('button', { class: `btn small${x.real ? ' gkeep' : ''}`, type: 'button', 'aria-label': 'Sil', onclick: () => { fs.rows.splice(i, 1); save(); draw(); } }, '×')))) : h('p', { class: 'muted', style: 'margin:0' }, 'Ders ekle, yukarıdan bölüm programını seç ya da planlayıcıdaki planını getir.'),
          h('div', { class: 'gbtns' },
            h('button', { class: 'btn small', type: 'button', onclick: () => { fs.rows.push({ code: '', credit: 0, grade: 'BB' }); save(); draw(); } }, '+ Ders ekle'),
            fi === 0 ? h('button', { class: 'btn small', type: 'button', onclick: () => pullPlan(fs) }, 'Planımdaki dersleri getir') : null,
            fs.rows.length ? h('button', { class: 'btn small', type: 'button', onclick: clear, title: 'Eklediğin dersleri ve seçtiğin notları siler, transkriptteki dersler kalır' }, 'Temizle') : null),
          r.credits ? h('div', { class: 'gres' },
            h('div', null, h('span', { class: 'muted' }, 'Dönem ortalaması'), h('b', null, f3(r.spa))),
            h('div', null, h('span', { class: 'muted' }, 'Dönem sonunda GPA'), h('b', null, f3(r.gpa)), honor(r.gpa),
              (fi ? plan[fi - 1]?.gpa : last?.gpa) != null && r.gpa != null ? (d => h('span', { class: d >= 0 ? 'gup' : 'gdown' }, `${d >= 0 ? '+' : ''}${f3(d)}`))(r.gpa - (fi ? plan[fi - 1].gpa : last.gpa)) : null),
            waiting ? h('div', { class: 'muted gwait' }, `Notu seçilmeyen ${waiting} ders hesaba girmiyor.`) : null) : null);
      }),
      h('button', { class: 'gaddsem', type: 'button', onclick: () => { st.future.push({ rows: [] }); save(); draw(); } }, '+ Sonraki dönemi ekle'),
      Cs ? (() => {
        const tin = h('input', { class: 'input gcr', type: 'text', inputmode: 'decimal', value: st.target, placeholder: '3.00', onchange: e => { st.target = e.target.value; save(); draw(); } });
        const T = +st.target; const span = st.future.filter(f => f.rows.length).length > 1 ? 'planladığın dönemlerde' : nowGraded.size ? 'notu girilmeyen derslerde' : 'bu dönem';
        let msg = 'Bir hedef GPA yaz.';
        if (T > 0) { const need = Math.ceil((T * (Cb + Cs) - Pb) / Cs * 1000 - 1e-6) / 1000; msg = need > 4 ? `Bu derslerle ${short3(T)} olmuyor (gereken ${f3(need)} > 4.00).` : need <= 0 ? `${span[0].toUpperCase() + span.slice(1)} ne alırsan al ${short3(T)} üstünde kalıyorsun.` : `GPA ${short3(T)} için ${span} en az ${f3(need)} ortalama gerekiyor.`; }
        return h('article', { class: 'card gtarget' }, h('span', { class: 'muted' }, 'Hedef GPA'), tin, h('span', null, msg));
      })() : null,
      // ---- Semesters
      sems.length ? [h('h2', { class: 'sec' }, 'Dönemler', h('small', null, 'notu değiştirip "ya şöyle olsaydı" diye bakabilirsin')),
        ...[...sems].map((sm, i) => [sm, run.per[i], i]).reverse().map(([sm, r, i]) => h('article', { class: 'card gsem' },
          h('div', { class: 'gsh' }, h('b', null, sm.term || 'Son dönem (başlığı kopyalanmamış)'),
            h('span', null, `SPA ${f3(r.spa)} · GPA ${f3(r.gpa)}`), honor(r.gpa),
            sm.gpa != null && r.gpa != null && !editedUpTo(i) ? h('span', { class: Math.abs(sm.gpa - r.gpa) < 0.006 ? 'gok' : 'gwarn', title: 'OBİKAS\'taki GPA ile karşılaştırma' }, Math.abs(sm.gpa - r.gpa) < 0.006 ? 'OBİKAS ile aynı' : `OBİKAS: ${short3(sm.gpa)}`) : null),
          h('div', { class: 'grows' }, sm.rows.map(row => {
            const key = `${sm.term}|${row.code}`, g = st.edits[key] ?? row.grade;
            const later = sems.slice(i + 1).some(s2 => s2.rows.some(x => x.code === row.code && (st.edits[`${s2.term}|${x.code}`] ?? x.grade) in GP));
            return h('div', { class: `grow${later ? ' gold' : ''}`, title: later ? 'Sonra tekrar alındı; GPA\'ya son not giriyor' : '' },
              h('span', { class: 'gcode' }, row.code), h('span', { class: 'gname' }, titleCase(row.name)), h('span', { class: 'muted' }, `${row.credit} kr`),
              !demo && (row.grade in GP || st.edits[key]) ? gradeSel(g, v => { if (v === row.grade) delete st.edits[key]; else st.edits[key] = v; save(); draw(); }) : h('span', { class: 'muted' }, row.grade || 'not yok'),
              st.edits[key] ? h('span', { class: 'gedit' }, `asıl: ${row.grade || '—'}`) : null);
          })))),
        Object.keys(st.edits).length ? h('button', { class: 'btn small', type: 'button', style: 'margin-top:10px', onclick: () => { st.edits = {}; save(); draw(); } }, 'Değiştirdiğim notları geri al') : null] : null,
      h('p', { class: 'muted', style: 'font-size:13px;margin-top:20px' }, 'Notlar: AA 4 · BA 3.5 · BB 3 · CB 2.5 · CC 2 · DC 1.5 · DD 1 · F 0. P (geçer) notu alınan dersin kredisi tamamlanır ama ortalamaya girmez; W ve NC de ortalamaya girmez. Tekrar edilen derste son not geçerlidir. Onur ve yüksek onur mezuniyetteki GPA\'ya göre verilir: 3.00–3.49 onur, 3.50 ve üstü yüksek onur (normal sürede bitirmek ve disiplin cezası almamak şartıyla). Kaynak: Boğaziçi Üniversitesi Lisans Eğitim-Öğretim Yönetmeliği, madde 23, 27, 28 ve 34. Yapıştırdığın transkript sadece bu tarayıcıda kalır, hiçbir yere gönderilmez.'),
      h('datalist', { id: 'gnoCodes' }, allCodes.map(c => h('option', { value: c }))));
  };
  add(view,
    h('h1', { class: 'title', style: 'margin-top:28px' }, 'GPA hesaplayıcı'),
    h('article', { class: 'card gpaste' },
      h('p', { style: 'margin:0 0 8px' }, h('a', { href: 'https://registration.bogazici.edu.tr/', target: '_blank', rel: 'noopener' }, 'registration.bogazici.edu.tr'), "'de (OBİKAS) ", h('b', null, 'Academic Records'), ' sayfasını aç, ', h('b', null, 'Ctrl+A'), ' ile hepsini seç, ', h('b', null, 'Ctrl+C'), ' ile kopyala ve buraya yapıştır. Bütün dönemler, krediler ve notlar kendiliğinden okunur. Ekran görüntüsü de olur: dosyayı seç ya da görüntüyü kutuya yapıştır.'),
      ta,
      h('div', { class: 'gbtns' }, h('button', { class: 'btn primary', type: 'button', onclick: () => loadTranscript(ta.value) }, 'Oku'),
        h('button', { class: 'btn small', type: 'button', onclick: () => fileIn.click(), title: 'Transkriptin ekran görüntüsünü seç ya da kutuya yapıştır' }, 'Ekran görüntüsünden oku'), fileIn,
        h('button', { class: 'btn small', type: 'button', onclick: () => { ta.value = ''; for (const fs of st.future) fs.rows = fs.rows.filter(x => !x.real && !movedHere(x)); loadTranscript(''); } }, 'Transkripti sil')),
      ocrMsg),
    out);
  ta.addEventListener('paste', e => {
    const img = [...(e.clipboardData?.items ?? [])].find(it => it.type.startsWith('image/'));
    if (img) { e.preventDefault(); return fromImage(img.getAsFile()); }
    setTimeout(() => loadTranscript(ta.value), 0);
  });
  draw();
}

// =====================================================================
// View: ÇAP / Yan Dal / Yatay Geçiş (double major / minor / internal transfer)
// =====================================================================
// DATA.apply = { news: [[date, title, link, kind (cap|yandal|yatay), [[name, pdf]], application dates]],
//                transfer: { t: title, url, rows: [{ f, p, u, k2, k3, kt, gno, tno, diger, iletisim }] } } (every day)
// DATA.apply.quota = { cap|yandal|yatay: { src: [date, announcement, announcement link, pdf, application date], rows } }:
// tables the scraper reads from the university's "Kontenjan ve Başvuru Koşulları" (quotas and application requirements) PDFs
// (checked every two hours).
const trT = s => String(s ?? '').toLocaleLowerCase('tr').replace(/(^|[\s(/&-])(\p{L})/gu, (m, a, b) => a + b.toLocaleUpperCase('tr')).replace(/ (Ve|İle) /g, (m, w) => ` ${w.toLocaleLowerCase('tr')} `);
// ÇAP / minor / internal transfer: quota "0" in the PDF = no admission to that program this semester (the data is not
// missing).
const QK0 = "Resmi PDF'te bu dönem için kontenjan 0: bu programa bu dönem başvuru alınmıyor.";
// Last day in an announcement's date text: "22 Aralık 2026 – 3 Ocak 2027" -> "2027-01-03", undefined if there is no date
const MONTH_NAMES = ['Ocak', 'Şubat', 'Mart', 'Nisan', 'Mayıs', 'Haziran', 'Temmuz', 'Ağustos', 'Eylül', 'Ekim', 'Kasım', 'Aralık'];
const lastDay = text => { const [, d, mo, y] = /(\d{1,2}) (\S+) (\d{4})$/.exec(text ?? '') ?? []; return MONTH_NAMES.includes(mo) ? `${y}-${pad(MONTH_NAMES.indexOf(mo) + 1)}-${pad(d)}` : undefined; };
function renderApply(view) {
  document.title = 'ÇAP / Yan Dal / Yatay Geçiş · BOUN Intelligence';
  const A = DATA.apply ?? {}, news = A.news ?? [], tr = A.transfer ?? {}, Q = A.quota ?? {};
  const KIND = { cap: 'Çift Ana Dal', yandal: 'Yan Dal', yatay: 'Yatay Geçiş' };
  const st = { k: '', q: '', f: '', g: store.get('bi-gnomine') || '', m: store.get('bi-anadal') || '', z: store.get('bi-hidezero') === '1' };
  const gnum = x => parseFloat(String(x).replace(',', '.')) || 0;
  const capRows = Q.cap?.rows ?? [], ydRows = Q.yandal?.rows ?? [];
  const yRows = Q.yatay?.rows?.length
    ? Q.yatay.rows.map(r => ({ f: r[0], p: trT(r[1]), from: r[2], k2: r[3], k3: r[4], gno: r[5], yks: r[6], kredi: r[7], tno: r[8], diger: r[9], belge: r[10], iletisim: r[11] }))
    : (tr.rows ?? []);
  const majors = [...new Set([...capRows.flatMap(r => [r[1], ...r[2]]), ...(Q.yatay?.rows ?? []).map(r => r[1])])].filter(x => x && !/^tüm/i.test(x)).sort((a, b) => a.localeCompare(b, 'tr'));
  // If the saved major is not in this semester's list, the filter starts off. The record is kept, so the choice comes back when
  // the list has it again.
  if (!majors.includes(st.m)) st.m = '';
  const facs = [...new Set([...capRows, ...ydRows].map(r => r[0]).concat(yRows.map(r => r.f)))].filter(Boolean);
  const chips = h('div', { class: 'chips scrollx' }), facChips = h('div', { class: 'chips scrollx', style: 'margin-top:8px' });
  const out = h('div'), qBox = h('div');
  const majorSel = h('select', { class: 'gsel', onchange: e => { st.m = e.target.value; store.set('bi-anadal', st.m); drawRows(); } },
    h('option', { value: '' }, 'Hepsi'), majors.map(m => h('option', { value: m }, trT(m))));
  majorSel.value = st.m;
  const ctl = h('div', { class: 'qctl' },
    h('input', { class: 'input', type: 'search', placeholder: 'Program ara', value: st.q, oninput: e => { st.q = e.target.value; drawRows(); } }),
    majors.length ? h('label', { class: 'qlbl' }, 'Ana dalım', majorSel) : null,
    h('label', { class: 'qlbl' }, 'GPA\'m', h('input', { class: 'input', type: 'text', inputmode: 'decimal', value: st.g, style: 'width:90px', oninput: e => { st.g = e.target.value; store.set('bi-gnomine', st.g); drawRows(); } })),
    h('label', { class: 'qlbl qchk' }, h('input', { type: 'checkbox', checked: st.z, onchange: e => { st.z = e.target.checked; store.set('bi-hidezero', st.z ? '1' : ''); drawRows(); } }), 'Kontenjanı 0 olanları gizle'));
  const draw = () => {
    chips.replaceChildren(...[['', 'Hepsi'], ...Object.entries(KIND)].map(([k, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(st.k === k), onclick: () => { st.k = k; draw(); } }, l)));
    facChips.replaceChildren(...[['', 'Bütün fakülteler'], ...facs.map(f => [f, f.replace(' Fakültesi', '')])].map(([f, l]) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(st.f === f), onclick: () => { st.f = f; draw(); } }, l)));
    const list = news.filter(x => !st.k || x[3] === st.k);
    const today = isoIST();
    const fresh = list.filter(x => /koşul|kontenjan|başvuru/i.test(x[1]) && !/sonuç|kabul/i.test(x[1]) && isoDiff(today, x[0]) <= 120 && !(lastDay(x[5]) < today)).slice(0, 6);
    const results = list.filter(x => !fresh.includes(x)).slice(0, 12);
    const card = ([d, t, u, k, pdfs, when]) => h('article', { class: 'card applycard' },
      h('div', { class: 'ahead' }, h('span', { class: 'pill' }, KIND[k]), h('span', { class: 'muted' }, fmtISO(d, { day: 'numeric', month: 'long', year: 'numeric' }))),
      h('a', { class: 'atitle', href: u, target: '_blank', rel: 'noopener' }, t),
      when ? h('div', { class: 'awhen' }, h('b', null, 'Başvuru: '), when) : null,
      pdfs.length ? h('div', { class: 'notes' }, pdfs.map(([l, href]) => h('a', { class: 'sylbtn', href, target: '_blank', rel: 'noopener', html: SYL_ICON + escH(l.replace(/\.pdf$/i, '')) }))) : null);
    out.replaceChildren();
    add(out,
      fresh.length ? [h('h2', { class: 'sec' }, 'Güncel başvurular', h('small', null, 'koşullar ve kontenjanlar, resmi PDF')), h('div', { class: 'grid-cards applygrid' }, fresh.map(card))] : h('p', { class: 'muted' }, 'Şu an açık bir başvuru duyurusu yok.'),
      capRows.length || ydRows.length || yRows.length ? [
        h('h2', { class: 'sec' }, 'Program program kontenjanlar', h('small', null, 'resmi PDF\'lerden otomatik okunur')),
        ctl, facChips, qBox] : null,
      results.length ? [h('h2', { class: 'sec' }, 'Sonuçlar ve önceki duyurular'), h('div', { class: 'list wrap' }, results.map(([d, t, u, k, pdfs]) => h('a', { href: pdfs[0]?.[1] || u, target: '_blank', rel: 'noopener', title: t },
        h('span', { class: 'k' }, fmtISO(d, { day: 'numeric', month: 'short' })), h('span', { class: 'v' }, t), h('span', { class: 'x' }, KIND[k] + (pdfs.length ? ' · PDF' : '')))))] : null,
      h('p', { class: 'muted', style: 'font-size:13px;margin-top:20px' }, 'Duyurular bogazici.edu.tr\'den iki saatte bir kontrol edilir. Yeni bir "Kontenjan ve Başvuru Koşulları" PDF\'i yayımlanınca metne çevrilip yukarıdaki tablolara dökülür. Tablolar PDF\'ten otomatik okunduğu için başvurmadan önce resmi PDF\'e de bak; PDF\'lerin kopyası burada tutulmaz.'));
    drawRows();
  };
  function drawRows() {
    qBox.replaceChildren();
    const my = gnum(st.g), mm = st.m ? fold(st.m) : '';
    const query = searchQuery(st.q);
    const hit = (f, text) => (!st.f || f === st.f) && (!query || searchHit(query, searchText(text)));
    const gtag = need => { const n = gnum(need); return my && n ? h('span', { class: my >= n ? 'gok' : 'gwarn' }, my >= n ? 'GPA yetiyor' : 'GPA yetmiyor') : null; };
    // "0": the official PDF gives a quota of 0 this semester (no admission). If there is no number, the cell in the PDF could not
    // be read.
    const kon = k => +k > 0 ? h('b', { class: 'qk' }, `${k} kişi`)
      : String(k ?? '').trim() === '0' ? h('span', { class: 'qk0', title: QK0 }, '0 · bu dönem alım yok')
      : h('span', { class: 'qk0', title: 'Bu hücre PDF\'ten okunamadı; resmi PDF\'e bak.' }, 'okunamadı, PDF\'e bak');
    const more = (label, text) => text && text.trim() !== '-' ? h('details', { class: 'qmore' }, h('summary', null, label), h('p', null, text)) : null;
    const contact = t => t ? h('p', { class: 'qile' }, t) : null;
    const src = s => s ? h('p', { class: 'muted qsrc' }, h('a', { href: s[3], target: '_blank', rel: 'noopener' }, 'Resmi PDF'), ` · ${fmtISO(s[0], { day: 'numeric', month: 'long', year: 'numeric' })} duyurusu`, s[4] ? [' · ', h('b', null, 'Başvuru: '), s[4]] : null) : null;
    const section = (title, s, cards, note) => add(qBox, h('h3', { class: 'qh' }, title, h('small', null, `${cards.length} program`)), src(s), note,
      cards.length ? h('div', { class: 'grid-cards trgrid' }, cards) : h('p', { class: 'muted' }, 'Eşleşen program yok.'));
    if ((!st.k || st.k === 'cap') && capRows.length) {
      const groups = new Map();
      for (const r of capRows) {
        const key = r[0] + '|' + r[1];
        const g = groups.get(key) ?? (groups.set(key, { f: r[0], p: r[1], rows: [], aci: '', ile: '' }), groups.get(key));
        g.rows.push({ ana: r[2], k: r[3], gno: r[4] });
        g.aci ||= r[5]; g.ile ||= r[6];
      }
      const cards = [...groups.values()].flatMap(g => {
        const rows = g.rows.filter(x => (!mm || x.ana.some(a => fold(a) === mm)) && (!st.z || +x.k > 0));
        if (!rows.length || !hit(g.f, `${g.p} ${g.f} ${g.rows.flatMap(x => x.ana).join(' ')}`)) return [];
        return [h('article', { class: 'card trow qcard' },
          h('div', { class: 'trh' }, h('b', null, trT(g.p)), h('span', { class: 'muted' }, g.f)),
          h('div', { class: 'qrows' }, h('span', { class: 'qhd' }, 'Ana dal'), h('span', { class: 'qhd' }, 'Kontenjan'), h('span', { class: 'qhd' }, 'GPA'),
            rows.map(x => [h('span', null, x.ana.map(trT).join(', ')), kon(x.k), h('span', null, x.gno, ' ', gtag(x.gno))])),
          more('Açıklama ve ek koşullar', g.aci), contact(g.ile))];
      });
      section('Çift ana dal', Q.cap.src, cards, mm ? h('p', { class: 'muted qsrc' }, `${trT(st.m)} öğrencilerinin başvurabildiği programlar.`) : null);
    }
    if ((!st.k || st.k === 'yandal') && ydRows.length) {
      const cards = ydRows.filter(r => (!mm || r[2].some(a => /^tüm/i.test(a) || fold(a) === mm)) && (!st.z || +r[3] > 0) && hit(r[0], `${r[1]} ${r[0]}`))
        .map(r => h('article', { class: `card trow qcard${my && gnum(r[4]) > my ? ' tno' : ''}` },
          h('div', { class: 'trh' }, h('b', null, trT(r[1])), h('span', { class: 'muted' }, r[0]), gtag(r[4])),
          h('div', { class: 'trs' }, kon(r[3]), h('span', null, h('b', null, 'GPA '), r[4] || '—'), h('span', { class: 'muted' }, r[2].map(a => /^tüm/i.test(a) ? 'Bütün ana dallar' : trT(a)).join(', '))),
          more('Açıklama ve ek koşullar', r[5]), contact(r[6])));
      section('Yan dal', Q.yandal.src, cards);
    }
    if ((!st.k || st.k === 'yatay') && yRows.length) {
      const cards = yRows.filter(r => (!st.z || +r.k2 > 0 || +r.k3 > 0) && hit(r.f, `${r.p} ${r.f}`)).map(r => {
        const ok = my && gnum(r.gno) ? my >= gnum(r.gno) : null;
        return h('article', { class: `card trow${ok === false ? ' tno' : ''}` },
          h('div', { class: 'trh' }, r.u ? h('a', { href: r.u, target: '_blank', rel: 'noopener' }, h('b', null, r.p)) : h('b', null, r.p), h('span', { class: 'muted' }, r.f), gtag(r.gno)),
          h('div', { class: 'trs' },
            h('span', null, h('b', null, '2. sınıf '), +r.k2 > 0 ? `${r.k2} kişi` : String(r.k2 ?? '').trim() === '0' ? h('span', { class: 'qk0', title: QK0 }, '0 · bu dönem alım yok') : (r.k2 ?? 'yok')),
            h('span', null, h('b', null, '3. sınıf '), +r.k3 > 0 ? `${r.k3} kişi` : String(r.k3 ?? '').trim() === '0' ? h('span', { class: 'qk0', title: QK0 }, '0 · bu dönem alım yok') : (r.k3 ?? 'yok')),
            h('span', null, h('b', null, 'GPA '), String(r.gno || '—').replace('/4.00', '')),
            r.tno ? h('span', null, h('b', null, 'TNO '), String(r.tno).replace('/4.00', '')) : null,
            r.yks && r.yks !== '-' ? h('span', null, h('b', null, 'YKS sırası '), r.yks) : null),
          r.from ? h('p', { class: 'tdig' }, h('b', null, 'Kimler başvurabilir: '), r.from) : null,
          more('Ek koşullar ve belgeler', [r.diger, r.kredi, r.belge].filter(x => x && x !== '-').join('\n\n')),
          contact(r.iletisim));
      });
      section('Kurum içi yatay geçiş', Q.yatay?.rows?.length ? Q.yatay.src : null, cards, Q.yatay?.rows?.length ? null
        : h('p', { class: 'muted qsrc' }, 'Bu tablo ', h('a', { href: tr.url, target: '_blank', rel: 'noopener' }, 'adaylar.bogazici.edu.tr'), ' arşivindeki son listeden; bu dönemin kesin koşulları için yukarıdaki güncel PDF\'e bak.'));
    }
  }
  add(view,
    h('p', { class: 'eyebrow', style: 'margin-top:22px' }, 'Başvuru koşulları ve kontenjanlar'),
    h('h1', { class: 'title' }, 'ÇAP, Yan Dal ve Yatay Geçiş'),
    h('div', { class: 'calfilters' }, h('div', { class: 'frow' }, h('span', { class: 'flbl' }, 'Göster'), chips)),
    out);
  draw();
}

// =====================================================================
// View: Ring (shuttle) times
// =====================================================================
// DATA.ring = [{ id, t, stops: [[type, stop]], times: [[HH:MM, [day]]], rings: [[start, end, minutes]] }]
// (mekik.bogazici.edu.tr, every day)
const MEKIK_URL = 'https://mekik.bogazici.edu.tr/';
const RING_ORDER = ['Güney Meydan', 'Etiler Kapı', 'Kuzey Kampüs', 'Hisar Kampüs', 'Anadolu Hisarı Kampüs', 'Kandilli Kampüs', 'Kilyos Kampüs', 'Zekeriyaköy'];
const TRDAY = ['Paz', 'Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt'];
const hmMin = x => +x.slice(0, 2) * 60 + +x.slice(3);
const minHm = n => `${pad(Math.floor(n / 60))}:${pad(n % 60)}`;
const durTxt = n => n <= 0 ? 'şimdi' : n < 60 ? `${n} dk` : `${Math.floor(n / 60)} sa${n % 60 ? ` ${n % 60} dk` : ''}`;
// All departures of a route: [{ m: minute, days: [day] }]; "every 5 minutes" ranges are expanded one by one.
function ringTimes(r) {
  const out = new Map();
  for (const [a, b, step] of r.rings) for (let m = hmMin(a); m <= hmMin(b); m += step) out.set(m, out.get(m) ?? []);
  for (const [t, days] of r.times) out.set(hmMin(t), days);
  return [...out].map(([m, days]) => ({ m, days })).sort((x, y) => x.m - y.m);
}
let ringTimer = null;
function renderRing(view) {
  document.title = 'Ring saatleri · BOUN Intelligence';
  const routes = DATA.ring ?? [];
  const origin = r => r.stops[0]?.[1] ?? '';
  const camps = [...new Set(routes.flatMap(r => r.stops.map(x => x[1])))].sort((a, b) => (RING_ORDER.indexOf(a) + 1 || 99) - (RING_ORDER.indexOf(b) + 1 || 99));
  let cur = camps.includes(store.get('bi-ring')) ? store.get('bi-ring') : camps[0];
  const chips = h('div', { class: 'chips scrollx ringcamps' });
  const out = h('div', { id: 'ringPage' });
  const card = (r, passing) => {
    const now = new Date(), nowM = now.getHours() * 60 + now.getMinutes();
    const ist = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul', hour: 'numeric', minute: 'numeric', weekday: 'short', hourCycle: 'h23' }).formatToParts(now).reduce((o, x) => (o[x.type] = x.value, o), {});
    const nm = +ist.hour * 60 + +ist.minute, today = TRDAY[['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(ist.weekday)];
    void nowM;
    const all = ringTimes(r), runs = x => !x.days.length || x.days.includes(today);
    const nextI = all.findIndex(x => x.m >= nm && runs(x));
    const next = all[nextI], after = all.slice(nextI + 1).find(runs);
    const dest = r.stops.at(-1)[1], via = r.stops.slice(1, -1).map(x => x[1]);
    const times = h('div', { class: 'rtimes' });
    all.forEach((x, i) => {
      const prev = all[i - 1];
      if (prev && x.m - prev.m >= 60) times.append(h('span', { class: 'rgap' }, `ara · ${minHm(prev.m)} → ${minHm(x.m)} arası servis yok`));
      times.append(h('span', { class: `rt${x.m < nm ? ' past' : ''}${x === next ? ' next' : ''}${runs(x) ? '' : ' off'}`, title: x.days.length ? `Sadece ${x.days.join(', ')}` : '' }, minHm(x.m), x.days.length ? h('small', null, ` ${x.days.length === 5 && x.days[0] === 'Pzt' ? 'hafta içi' : x.days.join(' ')}`) : null));
    });
    return h('article', { class: 'card ringcard' },
      h('div', { class: 'rhead' }, h('b', null, passing ? `${origin(r)} → ${dest}` : `→ ${dest}`),
        h('span', { class: 'muted' }, passing ? `${cur} buradan geçer (saatler ${origin(r)} kalkışı)` : via.length ? `${via.join(', ')} üzerinden` : 'aktarmasız')),
      h('div', { class: 'rnext' }, next
        ? [h('span', { class: 'rbig' }, minHm(next.m)), h('span', { class: 'rin' }, durTxt(next.m - nm) + (next.m - nm > 0 ? ' sonra' : '')), after ? h('span', { class: 'muted' }, `sonraki ${minHm(after.m)}`) : null]
        : [h('span', { class: 'rbig off' }, 'Bugün servis kalmadı'), all.length ? h('span', { class: 'muted' }, `ilk sefer ${minHm(all[0].m)}${all[0].days.length ? ` (${all[0].days.join(', ')})` : ''}`) : null]),
      r.rings.length ? h('p', { class: 'muted rnote' }, r.rings.map(([a, b, st]) => `${a}–${b} arası her ${st} dakikada bir`).join(' · ')) : null,
      times);
  };
  const draw = () => {
    chips.replaceChildren(...camps.map(c => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === cur), onclick: () => { cur = c; store.set('bi-ring', c); draw(); } }, c.replace(/ Kampüs$/, ''))));
    const from = routes.filter(r => origin(r) === cur), pass = routes.filter(r => origin(r) !== cur && r.stops.slice(1, -1).some(x => x[1] === cur));
    out.replaceChildren();
    add(out,
      from.length ? h('div', { class: 'grid-cards ringgrid' }, from.map(r => card(r, false))) : h('p', { class: 'muted' }, `${cur} kalkışlı servis yok.`),
      pass.length ? [h('h2', { class: 'sec' }, 'Buradan geçenler', h('small', null, 'ara durak')), h('div', { class: 'grid-cards ringgrid' }, pass.map(r => card(r, true)))] : null);
  };
  add(view,
    h('h1', { class: 'title', style: 'margin-top:28px' }, 'Ring saatleri'),
    routes.length ? [h('p', { class: 'muted', style: 'margin:4px 0 10px' }, 'Nereden biniyorsun?'), chips, out] : h('p', { class: 'muted' }, 'Ring saatleri henüz yok; yenileyici bir sonraki çalışmasında ekleyecek.'),
    h('p', { class: 'muted', style: 'font-size:13px;margin-top:24px' }, 'Saatler ', h('a', { href: MEKIK_URL, target: '_blank', rel: 'noopener' }, 'mekik.bogazici.edu.tr'),
      " adresinden her gün alınır. Gün yazmayan seferler her gün gösterilir; hafta sonu, tatil ve sınav dönemlerinde değişebilir, emin olmak için mekik sitesine bak."));
  if (routes.length) draw();
  clearInterval(ringTimer);
  ringTimer = setInterval(() => { if (!document.getElementById('ringPage')) return clearInterval(ringTimer); draw(); }, 30000);
}

// =====================================================================
// Meals: veri/yemek.json (yemekhane.bogazici.edu.tr, every morning) = {
//   hours: { weekday, weekend: [[campus, breakfast, lunch, dinner]] },
//   days: { 'YYYY-MM-DD': { k, o, ov, op, a, av, ap: [dish id] } }, dish: { id: [name, kcal, ingredients] } }
const YEMEK_URL = 'https://yemekhane.bogazici.edu.tr/tr/';
const MEALS = [['k', 'Kahvaltı', 1], ['o', 'Öğle yemeği', 2], ['a', 'Akşam yemeği', 3]];
const DIETS = [['', 'Normal'], ['v', 'Vegan'], ['p', 'Paket']];
let yemekTimer = null;
const campIn = c => ({ Kuzey: "Kuzey'de", Güney: "Güney'de", Kilyos: "Kilyos'ta", Kandilli: "Kandilli'de", Hisar: "Hisar'da", 'Anadolu Hisarı': "Anadolu Hisarı'nda" })[c] ?? `${c} kampüsünde`;
const yemekFile = () => loadOnce(`veri/yemek.json?v=${DATA.yv || ''}`);
function renderYemek(view) {
  document.title = 'Yemek · BOUN Intelligence';
  const box = h('div', { id: 'yemekPage' }, h('p', { class: 'muted' }, 'Menü yükleniyor…'));
  add(view, h('h1', { class: 'title', style: 'margin-top:28px' }, 'Yemek'), box);
  yemekFile().then(Y => {
    if (!document.getElementById('yemekPage')) return;
    if (!Y) return box.replaceChildren(h('p', { class: 'muted' }, 'Menü şu an yüklenemedi. ', h('a', { href: YEMEK_URL, target: '_blank', rel: 'noopener' }, 'Yemekhane sitesine bak ↗')), retryButton());
    drawYemek(box, Y);
  });
}
function drawYemek(box, Y) {
  const camps = [...new Set([...(Y.hours?.weekday ?? []), ...(Y.hours?.weekend ?? [])].map(r => r[0]))];
  // Campus: the one picked before; if none, the campus picked on the Ring page; if that is missing too, the first in the list
  const ringCamp = (store.get('bi-ring') || '').replace(/ Kampüs$/, '');
  const st = {
    camp: [store.get('bi-yemek'), ringCamp].find(c => camps.includes(c)) ?? camps[0],
    diet: DIETS.some(d => d[0] === store.get('bi-diyet')) ? store.get('bi-diyet') : '',
    day: null, wk: null, open: new Set(),
  };
  const ist = () => {
    const p = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Istanbul', hour: 'numeric', minute: 'numeric', hourCycle: 'h23' }).formatToParts(new Date()).reduce((o, x) => (o[x.type] = x.value, o), {});
    return { day: isoIST(), m: +p.hour * 60 + +p.minute };
  };
  const weekend = iso => [0, 6].includes(new Date(iso + 'T12:00:00Z').getUTCDay());
  // Meal times for a day and campus: [start min, end min] or null (that meal is not served)
  const slots = (iso, camp) => {
    const row = (Y.hours?.[weekend(iso) ? 'weekend' : 'weekday'] ?? []).find(r => r[0] === camp);
    return [1, 2, 3].map(i => row?.[i] ? row[i].split('–').map(hmMin) : null);
  };
  const days = Object.keys(Y.days ?? {}).filter(d => d >= ist().day).sort();
  st.day = days[0] ?? null;
  // If today's last meal is over, tomorrow's menu opens directly
  { const { day, m } = ist(), last = slots(day, st.camp).filter(Boolean).at(-1);
    if (st.day === day && (!last || m >= last[1]) && days[1]) st.day = days[1]; }
  const dayName = iso => { const n = isoDiff(iso, ist().day); return n === 0 ? 'Bugün' : n === 1 ? 'Yarın' : fmtISO(iso, { weekday: 'long' }); };

  const nowEl = h('div', { class: 'ynow' }), campEl = h('div', { class: 'chips scrollx' }), dayEl = h('div', { class: 'chips scrollx ydays' });
  // The days are wider than the page. On a computer there is an arrow at each end that has more (the CSS hides them on phones).
  const arrow = (cls, label, path, by) => h('button', { class: `yarrow ${cls}`, type: 'button', 'aria-label': label, html: `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg>`,
    onclick: () => dayEl.scrollBy({ left: by * dayEl.clientWidth * .7, behavior: 'smooth' }) });
  const strip = h('div', { class: 'ystrip' }, arrow('prev', 'Önceki günler', 'M15 5l-7 7 7 7', -1), dayEl, arrow('next', 'Sonraki günler', 'M9 5l7 7-7 7', 1));
  const drawArrows = () => {
    strip.classList.toggle('left', dayEl.scrollLeft > 4);
    strip.classList.toggle('right', dayEl.scrollLeft + dayEl.clientWidth < dayEl.scrollWidth - 4);
  };
  dayEl.addEventListener('scroll', drawArrows, { passive: true });
  new ResizeObserver(drawArrows).observe(dayEl);
  const mealsEl = h('div', { class: 'ymeals' }), dietEl = h('div', { class: 'seg', role: 'group', 'aria-label': 'Menü türü' }), hoursEl = h('div');

  // "What's on now": the meal being served at the selected campus right now, or the next one
  const drawNow = () => {
    const { day, m } = ist(), sl = slots(day, st.camp);
    const cur = sl.findIndex(s => s && m >= s[0] && m < s[1]);
    const nxt = sl.findIndex(s => s && m < s[0]);
    let main, sub, cls = '';
    if (!sl.some(Boolean)) { main = weekend(day) ? `Hafta sonu ${campIn(st.camp)} yemek yok` : `Bugün ${campIn(st.camp)} yemek yok`; sub = 'Başka bir kampüs seç'; cls = 'off'; }
    else if (cur >= 0) { main = `${MEALS[cur][1]} şu an açık`; sub = `Kapanış ${minHm(sl[cur][1])} · ${durTxt(sl[cur][1] - m)} kaldı`; cls = 'on'; }
    else if (nxt >= 0) { main = `Sıradaki: ${MEALS[nxt][1].toLocaleLowerCase('tr')}`; sub = `Açılış ${minHm(sl[nxt][0])} · ${durTxt(sl[nxt][0] - m)} sonra`; }
    else {
      const tm = isoAdd(day, 1), s2 = slots(tm, st.camp), f = s2.findIndex(Boolean);
      main = 'Bugünlük servis bitti'; sub = f >= 0 ? `Yarın ${MEALS[f][1].toLocaleLowerCase('tr')}: ${minHm(s2[f][0])}` : ''; cls = 'off';
    }
    nowEl.className = `ynow ${cls}`;
    nowEl.replaceChildren(h('i', { class: 'ydot' }), h('div', null, h('b', null, main), sub ? h('span', null, sub) : null), h('span', { class: 'ycamp' }, st.camp));
  };
  const drawCamps = () => campEl.replaceChildren(...camps.map(c => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(c === st.camp),
    onclick: () => { st.camp = c; store.set('bi-yemek', c); drawAll(); } }, c)));
  const drawDays = () => dayEl.replaceChildren(...days.slice(0, 14).map(d => h('button', { class: 'chip yday', type: 'button', 'aria-pressed': String(d === st.day),
    onclick: () => { st.day = d; drawDays(); drawMeals(); } }, h('b', null, dayName(d)), h('small', null, fmtISO(d, { day: 'numeric', month: 'short' })))));
  const drawDiet = () => dietEl.replaceChildren(...DIETS.map(([k, label]) => h('button', { type: 'button', 'aria-pressed': String(k === st.diet),
    onclick: () => { st.diet = k; store.set('bi-diyet', k); drawDiet(); drawMeals(); } }, label)));

  const dishRow = id => {
    const [name, kcal, ing] = Y.dish?.[id] ?? ['?', null, ''], open = st.open.has(id);
    return h('li', { class: `ydish${ing ? ' has' : ''}${open ? ' open' : ''}` },
      h('button', { type: 'button', disabled: !ing, 'aria-expanded': ing ? String(open) : null, title: ing ? 'İçeriği göster' : '',
        onclick: () => { open ? st.open.delete(id) : st.open.add(id); drawMeals(); } },
        h('span', { class: 'yn' }, name), kcal ? h('span', { class: 'yk' }, `${kcal} kcal`) : null),
      open && ing ? h('p', { class: 'ying' }, ing) : null);
  };
  const drawMeals = () => {
    const d = Y.days?.[st.day] ?? {}, { day, m } = ist(), isToday = st.day === day, sl = slots(st.day, st.camp);
    mealsEl.replaceChildren(...MEALS.map(([k, label], i) => {
      const key = k === 'k' ? 'k' : k + st.diet, ids = d[key] ?? [], s = sl[i];
      const state = !isToday || !s ? '' : m >= s[1] ? 'past' : m >= s[0] ? 'now' : '';
      const tag = !s ? h('span', { class: 'ytag off' }, 'Bu kampüste yok') : state === 'now' ? h('span', { class: 'ytag now' }, 'Şu an açık')
        : state === 'past' ? h('span', { class: 'ytag' }, 'Bitti') : isToday ? h('span', { class: 'ytag soon' }, `${durTxt(s[0] - m)} sonra`) : null;
      const total = ids.reduce((t, id) => t + (Y.dish?.[id]?.[1] ?? 0), 0);
      return h('article', { class: `card ymeal ${state}${s ? '' : ' closed'}` },
        h('div', { class: 'yhead' }, h('div', null, h('b', null, k === 'k' ? label : st.diet === 'p' ? `Paket ${label.split(' ')[0].toLocaleLowerCase('tr')}` : st.diet === 'v' ? `${label.split(' ')[0]} · vegan` : label),
          h('span', { class: 'ytime' }, k !== 'k' && st.diet === 'p' ? 'Paket saatleri farklı' : s ? `${minHm(s[0])} – ${minHm(s[1])}` : '—')), tag),
        ids.length ? h('ul', { class: 'ylist' }, ids.map(dishRow)) : h('p', { class: 'muted' }, 'Bu öğün için menü girilmemiş.'),
        total ? h('div', { class: 'ytotal' }, `Hepsi yaklaşık ${total.toLocaleString('tr-TR')} kcal`) : null);
    }));
  };
  // Hours of all campuses: weekdays / weekend; the selected campus is highlighted
  const drawHours = () => {
    const wk = st.wk ?? (weekend(ist().day) ? 'weekend' : 'weekday'), rows = Y.hours?.[wk] ?? [];
    const sw = h('div', { class: 'seg' }, [['weekday', 'Hafta içi'], ['weekend', 'Hafta sonu']].map(([k, l]) =>
      h('button', { type: 'button', 'aria-pressed': String(k === wk), onclick: () => { st.wk = k; drawHours(); } }, l)));
    hoursEl.replaceChildren(h('div', { class: 'yhrow' }, h('h2', { class: 'sec' }, 'Bütün kampüslerin saatleri'), sw),
      h('div', { class: 'card yhours' }, h('table', null,
        h('thead', null, h('tr', null, h('th', null, 'Kampüs'), MEALS.map(x => h('th', null, x[1].split(' ')[0])))),
        h('tbody', null, rows.map(r => h('tr', { class: r[0] === st.camp ? 'me' : null }, h('td', null, r[0]), r.slice(1).map(t => h('td', null, t ? t.replace('–', ' – ') : 'Yok'))))))),
      wk === 'weekend' && camps.some(c => !rows.some(r => r[0] === c)) ? h('p', { class: 'muted', style: 'font-size:13px' }, `Hafta sonu ${camps.filter(c => !rows.some(r => r[0] === c)).join(', ')} yemekhanesi kapalı.`) : '');
  };
  const drawAll = () => { drawNow(); drawCamps(); drawMeals(); drawHours(); };

  box.replaceChildren();
  add(box,
    nowEl,
    h('p', { class: 'ylabel' }, 'Kampüs'), campEl,
    days.length ? [h('p', { class: 'ylabel' }, 'Gün'), strip, h('div', { class: 'ydiet' }, dietEl), mealsEl]
      : h('p', { class: 'muted' }, 'Yemekhane bu günler için henüz menü yayımlamadı.'),
    hoursEl,
    h('p', { class: 'muted', style: 'font-size:13px;margin-top:24px' }, 'Menü ve saatler ', h('a', { href: YEMEK_URL, target: '_blank', rel: 'noopener' }, 'yemekhane.bogazici.edu.tr'),
      " adresinden her sabah alınır. Yemeğe dokununca içeriği açılır. Tatil ve sınav dönemlerinde saatler değişebilir; paket yemek saatleri ayrıdır, yemekhaneye sor."));
  drawDays(); drawDiet(); drawAll(); drawArrows();
  document.fonts?.ready.then(drawArrows);   // the days get wider or narrower with the site's own font
  clearInterval(yemekTimer);
  yemekTimer = setInterval(() => { if (!document.getElementById('yemekPage')) return clearInterval(yemekTimer); drawNow(); drawMeals(); }, 30000);
}

const CAL_COLOR = { 'Eğitim-Öğretim': 'green', 'Kayıt': 'blue', 'İdari': 'gray', 'Başvuru': 'amber', 'YADYOK': 'purple' };
const evTime = t => { const m = /\((?:saat\s*)?(\d{1,2})[:.](\d{2})(?:\s*[–-]\s*(\d{1,2})[:.](\d{2}))?\)|saat\s*(\d{1,2})[:.](\d{2})/i.exec(t);
  return !m ? '' : m[5] ? `${pad(+m[5])}:${m[6]}` : `${pad(+m[1])}:${m[2]}` + (m[3] ? `–${pad(+m[3])}:${m[4]}` : ''); };
function renderCalendar(view) {
  document.title = 'Takvim ve duyurular · BOUN Intelligence';
  const today = isoIST();
  const evs = Object.values(DATA.cal ?? {}).map(([t, a, b, k, p]) => ({ t, a, b: b || a, k, u: TAKVIM_URL + p, tm: evTime(t), hol: /\(tatil\)/i.test(t) }))
    .sort((x, y) => x.a.localeCompare(y.a) || (isoDiff(y.b, y.a) - isoDiff(x.b, x.a)) || x.t.localeCompare(y.t, 'tr'));
  const kinds = [...new Set(evs.map(e => e.k).filter(Boolean))].sort((x, y) => x.localeCompare(y, 'tr'));
  const srcKeys = Object.keys(DATA.news?.items ?? {}).filter(k => DATA.news.items[k].length);
  const st = { k: '', s: '', sel: today, mo: today.slice(0, 7), q: '' };
  const shown = () => evs.filter(e => !st.k || e.k === st.k);
  // Announcements of the picked source (all sources if none is picked): the month picker also shows that month's announcements.
  const allNews = () => (st.s ? [st.s] : srcKeys).flatMap(k => DATA.news.items[k].map(x => [...x, k]));
  const moName = mo => fmtISO(mo + '-15', { month: 'long', year: 'numeric' });
  // Months without gaps: from the first event we have (at least 12 months ago, the announcement archive) to the last one
  const MONTHS = (() => {
    const last = evs.reduce((m, e) => e.b.slice(0, 7) > m ? e.b.slice(0, 7) : m, today.slice(0, 7));
    const out = []; let mo = [isoAdd(today.slice(0, 7) + '-15', -365), ...evs.map(e => e.a)].sort()[0].slice(0, 7);
    while (mo <= last) { out.push(mo); mo = isoAdd(mo + '-15', 31).slice(0, 7); }
    return out;
  })();
  const setMo = mo => { st.mo = mo; drawGrid(); if (srcKeys.length) drawNews(); applyView(); };
  const phase = (e, day) => {
    if (e.a === e.b) return e.tm || 'tüm gün';
    const n = isoDiff(e.b, e.a) + 1;
    return day === e.b ? 'son gün' : day === e.a ? `ilk gün · ${n} gün` : `${isoDiff(day, e.a) + 1}. gün · ${isoDiff(e.b, day)} gün kaldı`;
  };
  const evRow = (e, x) => h('a', { href: e.u, target: '_blank', rel: 'noopener', title: `${e.t} (akademik takvimde açılır)` },
    h('span', { class: `k calk t-${e.hol ? 'hol' : CAL_COLOR[e.k] ?? 'pink'}` }, fmtRange(e.a, e.b === e.a ? '' : e.b)), h('span', { class: 'v' }, e.t), h('span', { class: 'x' }, x));

  // ---- Filters (at the very top): calendar type and announcement source
  const fTypes = h('div', { class: 'chips scrollx' }), fSrc = h('div', { class: 'chips scrollx' });
  const chip = (on, label, cls, fn) => h('button', { class: 'chip', type: 'button', 'aria-pressed': String(on), onclick: fn }, cls ? h('i', { class: `dot t-${cls}` }) : null, label);
  // One filter at a time: picking an announcement source leaves only that source's announcements on the page; picking a
  // calendar type leaves only that type's calendar; "Hepsi" (all) shows both.
  const setF = (k, s) => { st.k = k; st.s = s; drawAll(); if (srcKeys.length) drawNews(); applyView(); };
  const drawFilters = () => {
    fTypes.replaceChildren(chip(!st.k && !st.s, 'Hepsi', '', () => setF('', '')),
      ...kinds.map(k => chip(st.k === k, k, CAL_COLOR[k] ?? 'pink', () => setF(st.k === k ? '' : k, ''))));
    fSrc.replaceChildren(chip(!st.s && !st.k, 'Hepsi', '', () => setF('', '')),
      ...srcKeys.map(k => chip(st.s === k, DATA.news.src[k][0], '', () => setF('', st.s === k ? '' : k))));
  };

  // ---- Monthly calendar
  const grid = h('div', { class: 'calwrap' });
  const MAXL = matchMedia('(max-width: 700px)').matches ? 2 : 3;
  const drawGrid = () => {
    const first = st.mo + '-01', fdow = (new Date(first + 'T12:00:00Z').getUTCDay() + 6) % 7, start0 = isoAdd(first, -fdow);
    const next = isoAdd(first, 32).slice(0, 7) + '-01', weeks = Math.ceil((fdow + isoDiff(next, first)) / 7);
    const list = shown();
    const rows = [];
    for (let w = 0; w < weeks; w++) {
      const ws = isoAdd(start0, w * 7), we = isoAdd(ws, 6);
      // Periods longer than two weeks (applications) go last, otherwise they fill the rows and hide the events of the day.
      const long = e => isoDiff(e.b, e.a) > 14, inWeek = list.filter(e => e.a <= we && e.b >= ws).sort((x, y) => long(x) - long(y));
      const lanes = [], placed = [], more = Array(7).fill(0);
      for (const e of inWeek) {
        const c0 = Math.max(0, isoDiff(e.a, ws)), c1 = Math.min(6, isoDiff(e.b, ws));
        let L = lanes.findIndex(end => end < c0);
        if (L < 0) { L = lanes.length; lanes.push(-1); }
        lanes[L] = c1;
        if (L < MAXL) placed.push({ e, c0, c1, L }); else for (let c = c0; c <= c1; c++) more[c]++;
      }
      const nl = Math.min(lanes.length, MAXL);
      const wk = h('div', { class: 'cal-week', style: `grid-template-rows: 26px ${nl ? `repeat(${nl}, 20px)` : ''} 8px` });
      for (let i = 0; i < 7; i++) {
        const d = isoAdd(ws, i);
        wk.append(h('button', { type: 'button', class: `cal-day c${i + 1}${d.slice(0, 7) !== st.mo ? ' out' : ''}${d === today ? ' today' : ''}${d === st.sel ? ' sel' : ''}${list.some(e => e.hol && e.a <= d && d <= e.b) ? ' hol' : ''}`,
          style: `grid-column:${i + 1};grid-row:1 / -1`, 'aria-label': fmtISO(d, { day: 'numeric', month: 'long', weekday: 'long' }),
          onclick: () => { st.sel = d; if (d.slice(0, 7) !== st.mo) setMo(d.slice(0, 7)); else drawGrid(); drawDay(); } },
          h('span', { class: 'n' }, +d.slice(8)), more[i] ? h('span', { class: 'more' }, `+${more[i]}`) : null));
      }
      for (const { e, c0, c1, L } of placed)
        wk.append(h('div', { class: `cal-bar t-${e.hol ? 'hol' : CAL_COLOR[e.k] ?? 'pink'}${e.a < ws ? ' cl' : ''}${e.b > we ? ' cr' : ''}`,
          style: `grid-column:${c0 + 1} / ${c1 + 2};grid-row:${L + 2}`, title: `${e.t} · ${fmtRange(e.a, e.b === e.a ? '' : e.b)}` },
          e.a >= ws || c0 === 0 ? `${e.tm && e.a === e.b ? e.tm + ' ' : ''}${e.t}` : ''));
      rows.push(wk);
    }
    const shift = n => setMo(isoAdd(st.mo + '-15', n * 30).slice(0, 7));
    const mos = [...new Set([...MONTHS, st.mo])].sort();
    const moSel = h('select', { class: 'cal-mosel', 'aria-label': 'Ay seç', onchange: e => setMo(e.target.value) },
      mos.map(mo => h('option', { value: mo, selected: mo === st.mo ? true : null }, moName(mo))));
    grid.replaceChildren(
      h('div', { class: 'cal-head' }, h('button', { class: 'btn small', type: 'button', 'aria-label': 'Önceki ay', onclick: () => shift(-1) }, '‹'),
        moSel, h('button', { class: 'btn small', type: 'button', 'aria-label': 'Sonraki ay', onclick: () => shift(1) }, '›'),
        h('button', { class: 'btn small', type: 'button', style: 'margin-left:auto', onclick: () => { st.sel = today; setMo(today.slice(0, 7)); drawDay(); } }, 'Bugün')),
      h('div', { class: 'cal-dow' }, ['Pzt', 'Sal', 'Çar', 'Per', 'Cum', 'Cmt', 'Paz'].map(x => h('span', null, x))), ...rows);
  };

  // ---- Selected day
  const dayBox = h('div');
  const drawDay = () => {
    const l = shown().filter(e => e.a <= st.sel && st.sel <= e.b).sort((x, y) => (x.tm || '99').localeCompare(y.tm || '99'));
    const rel = isoDiff(st.sel, today);
    dayBox.replaceChildren(h('h2', { class: 'sec' }, fmtISO(st.sel, { day: 'numeric', month: 'long', weekday: 'long' }), h('small', null, rel ? relDays(rel) : 'bugün')),
      l.length ? h('div', { class: 'list wrap caltoday' }, l.map(e => evRow(e, phase(e, st.sel)))) : h('p', { class: 'muted' }, st.k ? `Bu gün ${st.k} türünde etkinlik yok.` : 'Bu gün akademik takvimde bir şey yok.'));
  };

  // ---- Latest announcements
  const nOut = h('div');
  const drawNews = () => {
    // If a source is selected, all of its announcements; if not, all announcements of the month selected in the calendar
    const items = allNews().filter(x => st.s || (x[0] || '').startsWith(st.mo)).sort((x, y) => (y[0] || '').localeCompare(x[0] || ''));
    nOut.replaceChildren(items.length ? newsList(items, !st.s) : h('p', { class: 'muted' }, `${moName(st.mo)} için kayıtlı duyuru yok.`));
  };

  // ---- Upcoming
  const soonBox = h('div');
  const drawSoon = () => {
    const soon = shown().filter(e => e.a > today && isoDiff(e.a, today) <= 30);
    soonBox.replaceChildren(...(soon.length ? [h('h2', { class: 'sec' }, 'Yaklaşanlar', h('small', null, '30 gün')), h('div', { class: 'list wrap' }, soon.map(e => evRow(e, `${relDays(isoDiff(e.a, today))}${e.tm ? ' · ' + e.tm : ''}`)))] : []));
  };
  const drawAll = () => { drawFilters(); drawGrid(); drawDay(); drawSoon(); };
  const newsHead = h('h2', { class: 'sec' });
  const calPart = h('div', null, ...(evs.length ? [grid, dayBox, soonBox] : [h('p', { class: 'muted' }, 'Akademik takvim verisi henüz yok; yenileyici bir sonraki çalışmasında ekleyecek.')]));
  const newsPart = h('div', null, newsHead, nOut);
  // ---- Search (the bar at the top): searches the titles of all announcements and the calendar; follows the selected filter.
  const resBox = h('div');
  const drawSearch = () => {
    const query = searchQuery(st.q);
    if (!query) return resBox.replaceChildren();
    const hit = t => searchHit(query, searchText(t));
    const news = st.k ? [] : (st.s ? [st.s] : srcKeys).flatMap(k => DATA.news.items[k].map(x => [...x, k]))
      .filter(x => hit(`${x[1]} ${DATA.news.src[x.at(-1)]?.[0] ?? ''}`)).sort((x, y) => (y[0] || '').localeCompare(x[0] || ''));
    const cal = st.s ? [] : shown().filter(e => hit(`${e.t} ${e.k}`)).sort((x, y) => (x.b < today) - (y.b < today) || x.a.localeCompare(y.a));
    resBox.replaceChildren();
    add(resBox,
      h('h2', { class: 'sec' }, `"${st.q.trim()}" için sonuçlar`, h('small', null, `${news.length} duyuru · ${cal.length} takvim kaydı`)),
      news.length ? [h('h2', { class: 'sec' }, 'Duyurular', h('small', null, st.s ? DATA.news.src[st.s][0] : 'bütün kaynaklar')), newsList(news.slice(0, 120), !st.s)] : null,
      cal.length ? [h('h2', { class: 'sec' }, 'Akademik takvim', h('small', null, 'önce yaklaşanlar')), h('div', { class: 'list wrap' }, cal.map(e => evRow(e, e.b < today ? 'geçti' : e.a <= today ? 'sürüyor' : relDays(isoDiff(e.a, today)))))] : null,
      !news.length && !cal.length ? h('p', { class: 'muted' }, 'Sonuç yok. Başka bir kelime dene ya da yukarıdaki filtreyi kaldır.') : null);
  };
  pageSearch = text => { st.q = text; applyView(); };
  const applyView = () => {
    const searching = !!st.q.trim();
    drawSearch(); resBox.hidden = !searching;
    if (searching) { calPart.hidden = true; newsPart.hidden = true; return; }
    calPart.hidden = !!st.s; newsPart.hidden = !!st.k || !srcKeys.length;
    newsHead.replaceChildren(st.s ? `${DATA.news.src[st.s][0]} duyuruları` : `${moName(st.mo)} duyuruları`,
      h('small', null, st.s ? h('a', { href: DATA.news.src[st.s][1], target: '_blank', rel: 'noopener' }, `${DATA.news.src[st.s][0]} duyurularının tamamı ↗`) : 'bütün resmi sitelerden · iki saatte bir yenilenir'));
  };

  add(view,
    h('p', { class: 'eyebrow', style: 'margin-top:22px' }, fmtISO(today, { day: 'numeric', month: 'long', year: 'numeric', weekday: 'long' })),
    h('h1', { class: 'title' }, 'Takvim ve duyurular'),
    h('div', { class: 'calfilters' },
      evs.length ? h('div', { class: 'frow' }, h('span', { class: 'flbl' }, 'Takvim'), fTypes) : null,
      srcKeys.length ? h('div', { class: 'frow' }, h('span', { class: 'flbl' }, 'Duyurular'), fSrc) : null),
    resBox, calPart, newsPart,
    h('p', { class: 'muted', style: 'font-size:13px;margin-top:24px' }, 'Başlıklar ve tarihler üniversitenin resmi sitelerinden alınır; içerik için bağlantıya tıkla. Kaynak: ',
      h('a', { href: TAKVIM_URL, target: '_blank', rel: 'noopener' }, 'akademiktakvim.bogazici.edu.tr'), '. Duyurular iki saatte bir, takvim her gün yenilenir.'),
  );
  drawAll(); if (srcKeys.length) drawNews(); applyView();
}

// =====================================================================
// Start. A saved choice counts until its semester is over, otherwise the semester students plan for. It is set here because
// planTerm() uses functions that are defined above.
{
  const saved = store.get('bi-term');
  state.term = TERMS.includes(saved) && saved >= planTerm() ? saved : planTerm();
}
shell();
syncAppColor();
watchSite();
addEventListener('hashchange', () => { route(); scrollTo(0, 0); });
route();
