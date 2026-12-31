# How BOUN Intelligence works

This is the technical walkthrough: how the site is built, how the data is modelled, how a Python script and GitHub Actions keep it fresh, and how each source is scraped and parsed. Function names refer to `boun_refresh.py` and `app.js`, so you can jump straight into the code.

## Architecture

BOUN Intelligence is a static site on GitHub Pages. There is no backend, no database, no framework and no build step. Everything the site knows ships inside the files it serves, and every query, from "which rooms are free at 14:00?" to a GPA calculation, runs in the browser.

| Path | What it is |
| --- | --- |
| `index.html` | Layout, CSS, SVG icons and the main dataset as an inline JSON block (about 1.7 MB). |
| `app.js` | The whole interface in vanilla JavaScript, around 4,000 lines. |
| `sw.js`, `manifest.webmanifest`, `img/app-*.png` | The site as an app on the phone: the saved copy that opens without internet, and the app's name, icons and shortcuts. |
| `veri/dersler/<DEPT>.json`, `veri/hocalar.json` | Course descriptions and instructor history since 2019–20, split per department and loaded on demand. |
| `veri/donemler/<YYYY-YYYY-S>.json` | Past semesters' full schedules (hours, rooms, instructors, syllabus links) since 2019–20, one file per semester. Only the course planner uses them, and a file downloads when that semester is picked. |
| `veri/hocalink.json` | AVESIS and CV links per instructor (`{a: {name: url}, c: {name: url}}`), current and past, matched from the public staff profiles on bogazici.edu.tr. Written by `--offices` (full profile scan, 2 requests at a time, about an hour) or `--profiles-raw` (an earlier scan's JSON, no network). A CV is the profile's own "CV" button or a link named CV/Özgeçmiş; other PDFs on the profile (papers) are ignored. Instructor pages also show a "YÖK Akademik" link for everyone, built from the name as a search URL; YÖK's API only allows access from its own pages, so it is not scraped. |
| `veri/dersindex.json` | Every course in the archive and the catalogs: code, name and the last term it was offered (`-1` when it has not been offered since 2019–20 and only appears in a department catalog). The top search and the Courses page search download it on the first keystroke, so courses not offered this year can be found too. |
| `veri/kota/<YYYY-YYYY-S>.json` | For each current section, which departments may take it according to registration's quota page: department, status and whether it has quota, needs the instructor's consent or is closed. The numbers are not copied; the planner links to the live page for those. The course page uses the same file to list, under each section, the departments it is open to, those that need the instructor's consent and the graduate programs (`quotaBox()`). |
| `veri/degisim/<YYYY-YYYY-S>.json` | What changed in each section of a current semester and on which day: section opened or closed, hours, rooms, instructor, final date, LAB / P.S. hours. The course page downloads it. The file of a finished semester stays as it is. |
| `veri/finaller/<YYYY-YYYY-S>.json` | The final exam schedule of a finished semester, in the same format as `finals`. Registration only shows the newest one, so the scraper stores the old one here when the page moves on. The course page downloads it. |
| `veri/yemek.json` | Cafeteria hours, the daily menus and every dish's calories and ingredients, loaded when the Meals page opens. Versioned by its own hash, `yv`. |
| `boun_refresh.py` | The scraper, around 4,400 lines. It uses only the standard library, plus `pdfplumber` for PDFs and `xlrd` and `openpyxl` for the partner lists. |
| `site_check.py` | Opens the refreshed site in a headless Chrome before it is published. |
| `requirements.txt` | The packages the scraper gets on GitHub, with fixed versions. |
| `.github/workflows/refresh.yml` | The schedule that runs the scraper and commits its output. |

A few design decisions shape everything else:

- **Data lives inside the page.** The dataset sits in `<script id="bi-data" type="application/json">` and is read with a single `JSON.parse` at startup. One request brings the page and its data together, there is no CORS to deal with, and a cached copy works offline. Before writing the blob, the scraper escapes every `<` as `<` so the JSON can never close its own script tag. For the same reason, the script spells its own markers as `'<scr' + 'ipt'`.
- **Cache busting by content hash.** `index.html` loads `app.js?v=<first 10 hex characters of its SHA-1>`, so a new deploy is never mixed with a stale script. The `veri/` files are requested as `veri/<file>?v=<hv>`, where `hv` is a SHA-1 over all of the `veri/` JSON, written into the dataset by the scraper.
- **The Erasmus/Exchange guide is isolated and loaded on demand.** It is a complete HTML document of its own, stored in `veri/exchange.html` (about 1 MB), so visitors who never open it don't download it. `index.html` points to it with `<meta name="bi-exchange" content="veri/exchange.html?v=<SHA-1 of the file>">`; `app.js` fetches it the first time the page is opened and mounts it in an `iframe` through `srcdoc`, so its CSS, scripts and `localStorage` keys never collide with the main app. The two sides talk through `postMessage`. The parent sends the current theme, and the guide reports its content height with a `ResizeObserver` so the iframe grows to fit without its own scrollbar. The guide has a fourth tab, "Puan hesaplama" (`#puan`), with an application score calculator (`EXCHANGE_SCORE` in the scraper, inserted before `</main>` by `embed_exchange()` so a new guide version keeps it; its own script adds the tab and hides the guide's other views on `#puan`). Academic achievement and language count 50% each; the language points (A = 100, B = 96, C/C+ = 92) and the bonus/deduction table come from the International Relations Office's Erasmus notice, the Exchange deductions from the 2027–28 Exchange call. The split of the academic half (37.5 for GPA relative to the highest applicant GPA, 12.5 for the department z-score) is not published officially and is labelled as an estimate.

## The data model

The scraper writes one JSON object. Its top-level keys are:

| Key | Contents |
| --- | --- |
| `v`, `built` | Schema version and build time (Istanbul time). |
| `terms` | One entry per semester, e.g. `"2026/2027-1"`. The ending is 1 for fall, 2 for spring and 3 for summer. |
| `past` | The past semesters in `veri/donemler/`, newest first. When a semester drops out of `terms`, the scraper writes its last data there once, so it is never scraped again. |
| `pastn` | Section count of each past semester, so the planner's semester menu can show it without downloading the file. |
| `offices`, `offices_src`, `emails` | Instructor offices, the raw per-source office tables behind them, and e-mails. |
| `cal`, `news` | Academic calendar events and the announcements of ten university offices. |
| `finals` | The final and make-up exam schedule, with rooms resolved to the site's room codes. |
| `req` | Prerequisites, corequisites and GPA or class-standing requirements per course. |
| `apply` | ÇAP, minor and internal transfer announcements, plus quota tables rebuilt from PDFs. |
| `curr` | Semester-by-semester curricula for every undergraduate program. |
| `ring` | Shuttle routes, stops and departures. |
| `notes`, `noteknock` | Past exam and lecture-note listings. |
| `hv`, `tchg` | The `veri/` version hash, and the last date each semester's data changed (used by watch mode). |
| `weekly`, `staff`, `tried`, `warned` | The last weekly scans, the last staff profile scan, the last daily scan that broke off, and the last alarm of the check before publishing. |
| `lost` | Departments that vanished from registration and keep their old courses for now, with the first day. |

A semester entry is built for size. Instructor names are interned into a `people` array and referenced by index everywhere else:

```jsonc
{
  "rooms":   ["BM A2", "NH 101", "TB 130", ...],
  "people":  ["AHMET YILMAZ", ...],
  "courses": { "CMPE 150.01": ["INTRO. TO COMPUTING", "3", "", 17, "6", "CMPE"] },
  //                           name                  credits exam teacher ECTS  required for
  "m":       [["CMPE 150.01", "", 17, "M", 3, "BM A2"]],
  //           section       kind teacher day slot rooms
  "ex":      { "CMPE 150.01": [["LAB", 42, [["W", 7, "BM B5"]]]] },
  "depts":   { "Computer Engineering": [17, 42] },
  "syl":     { "CMPE 150.01": "https://registration.../syllabus.pdf" },
  "dlv":     {}, "dep": {}
}
```

Days use registration's codes (`M T W Th F St Su`). Slot `s` runs from `(8+s):00` to `(8+s):50`, so slot 1 is 09:00 and slot 14 is 22:00. `m` holds one row per weekly meeting. `kind` is empty for the lecture itself and `LAB` or `P.S.` for problem sessions and labs, which are also listed in `ex` as separate options the planner can pick between. `dlv` (delivery method) and `dep` (departments allowed to take a section) only hold the sections where registration actually fills those columns.

The `veri/` files hold everything that is too big to embed:

```jsonc
// veri/dersler/CMPE.json
{ "CMPE 150": { "n": "INTRO. TO COMPUTING", "d": "Description text…",
                "h": [["26/27-1", "AHMET YILMAZ", "AYŞE KAYA"], ["25/26-2", "AHMET YILMAZ"]] } }
// veri/hocalar.json
{ "terms": ["26/27-1", "25/26-2", ...],
  "p": { "AHMET YILMAZ": [["CMPE 150", 0, 1], ["CMPE 250", 3]] },   // indexes into terms, 0 = newest
  "s": { "AHMET YILMAZ": ["01,02|01", "03"] } }                      // sections, in the order of p
```

A course page fetches only its department's file, and an instructor page fetches only `hocalar.json`. The fetch promise is memoised, so each file downloads at most once per visit.

## The interface

`app.js` is organised around a few small pieces.

- **Routing.** Routing is hash-based (`#/bos`, `#/derslik/<room>`, `#/hoca/<name>`, `#/ders/<code>`, `#/plan`, `#/gno` and so on). `route()` parses the hash, picks the renderer from `ROUTES` and redraws the main view. Query strings carry view state, for example `#/bos?s=M-3-5` for Monday, slots 3 to 5.
- **DOM.** Elements are created with a tiny `h(tag, props, ...children)` helper, so there is no templating and no virtual DOM. Text is always inserted as text nodes, never as HTML, unless a renderer asks for HTML on purpose.
- **Indexes.** `model(term)` builds the per-semester indexes the first time a page needs them, then caches them. The main one is `room → day+slot → [meetings]`. There are also meetings per instructor, sections per course, courses per instructor and departments per instructor. A room is free in slot `s` on day `d` when `at.get(room).get(d + s)` is empty, so a free-room query is a loop over rooms and slots with constant-time lookups. On the free-room page every change of day, campus, start or end re-runs that query at once; there is no search button. On phones the results sit below the filters, so a line under them shows the current count ("183 boş derslik ↓") and scrolls to the results when tapped.
- **Current semester and the semester picker.** `curTerm()` is the newest semester with published hours whose "Derslerin başlaması" date in the academic calendar has passed (without a calendar for the new year, fall counts as started on 15 September), so the site moves to spring on its own on the first day of classes. Empty classrooms use the semester of the selected day (`termOn(date)`), so on the weekend before classes begin, Monday already shows the new one. If a semester has begun but registration hasn't published its hours yet, those pages say so. Course pages and the planner open with `planTerm()`: during the break it is the next fall or spring semester, as soon as its hours are out, because that is the one students are registering for. A semester you picked yourself is remembered until it is over. The Classrooms and Instructors pages have a picker with every semester since fall 2019–20, summer schools included; a past semester's file comes from `veri/donemler/`, and the "right now" indicators are hidden for it. The course page has its own fall/spring switch.
- **Search.** All search boxes share one rule. `searchText()` prepares what is searched and `searchQuery()` what is typed: folded (upper-cased with Turkish rules, Turkish letters made plain) and split into words, so `cmpe150`, `CMPE 150` and `özgür`/`ozgur` all match. `searchHit()` returns 2 when every typed word is in the text, in any order, or when they are there written together (`linearalgebra`, from six letters on). It returns 1 when a word only matches in another form: without its ending (`yurtlar` → yurt, `exams` → exam) or in the other language, from the list `SAME_WORDS` (`muhasebe` → Accounting, `scholarship` → burs). Those matches always come last. Names of people are only searched as typed.
- **Top search.** `searchIndex()` collects rooms, instructors and courses (fall and spring together) into one list. Results rank exact matches first, then prefix matches, word-prefix matches and plain matches, then the courses of a department typed by name (`işletme`), last the matches by meaning, with at most six results per type.
- **On the phone.** The site can be added to the home screen and opens there without the browser's bars. On Android, a card on the first page and a button in the "Tümü" menu open the browser's own install window (`beforeinstallprompt`). iPhone has no such window, so `openIosSteps()` shows the steps. In the app, detail pages have a back button. If the app comes back after more than 30 minutes and the site has been updated since, a note offers to reload, and on another day it reloads by itself.
- **Without internet.** `sw.js` is a service worker that keeps a copy of the page, its `app.js`, the meals and every `veri/` file that was opened. The internet always comes first; the copy only opens when the site can't be reached or doesn't answer in 4 seconds, and a note at the top gives the date of its data. A page is only saved together with the `app.js` whose SHA-1 matches its `?v=`, so the two never get mixed. Nothing in `sw.js` depends on the data or on a version number. To switch it off for everyone, replace its content with `self.addEventListener('install', () => self.skipWaiting()); self.addEventListener('activate', async () => { for (const n of await caches.keys()) await caches.delete(n); await self.registration.unregister(); });` and remove the `register('sw.js')` line from `app.js`.
- **Themes.** Light and dark are two sets of CSS custom properties on `:root[data-theme]`, saved in `localStorage` and passed to the guide iframe.
- **Fonts and palette.** The site uses Figtree and the navy and amber palette of the original Course Planner.

## The refresh pipeline

`refresh.yml` runs `boun_refresh.py --due` on GitHub's Ubuntu runners with Python 3.12, and `scheduled_run()` decides which scan is due (times are Istanbul time):

| Scan | When | Options | What it covers |
| --- | --- | --- | --- |
| Daily | First run after 07:10 (`DAILY_AT`) | none | Schedules, finals, prerequisites, calendar, announcements, Exchange and Erasmus partner lists and placement results, shuttles, new Bounot notes and any missing history semesters. |
| Weekly | With the first daily scan after Monday 07:10 | `--syllabus --notes-all` | Syllabus links, department quotas, descriptions, curricula, a rescan of the current semesters' history, a full Bounot rescan and new living costs for the Exchange guide (not together with the monthly scan). |
| Monthly | With the first weekly scan after the month's first Monday | `--offices` | The staff profile scan: offices, CV and AVESIS links, and e-mails of new instructors. |
| Two-hourly | Every other run | `--only-news --watch` | Announcements, new Exchange and Erasmus partner lists and placement results, ÇAP/minor/transfer PDFs, the schedules of watched semesters and, from 3 days before the first exam until the last one, the exam schedule. |

**What starts a run.** GitHub doesn't guarantee its own schedule: when it is busy, a run can start hours late or never (on 30 December 2026, only 1 of 9 had come by the evening). Runs started by hand or through the API haven't been dropped so far, so a job on [cron-job.org](https://cron-job.org) also starts the workflow every two hours: a `POST` to `/repos/<owner>/<repo>/actions/workflows/refresh.yml/dispatches` with `{"ref": "main", "inputs": {"mod": "zamanli"}}` and a fine-grained token that only has the Actions permission of this repository. The token expires after a year. Without it the site falls back to the two crons in `refresh.yml`. Starting the workflow by hand on GitHub always does the full daily scan.

**Dropped and broken runs.** Because no scan is tied to its own cron, a dropped run is made up for by the next one. `daily_due()` and `weekly_scans()` look at the dates in the embedded JSON: `built` (last daily scan), `weekly` and `staff` (last staff profile scan). If a scan breaks off, `scheduled_run()` puts the files back and the next smaller one follows: weekly, daily, two-hourly. The next day tries the weekly scans again. When the daily scan has failed, the day is noted under `tried`, so the long scan isn't repeated all day.

**A look at the site before publishing.** A run can end well and still leave data that a page can't handle. So after every scan `site_check.py` serves the refreshed folder on the runner and opens every page in headless Chrome (there is one on GitHub's runners), plus a course, an instructor and a classroom that all current semesters have. A page counts as broken if its script stopped with an error, if it stayed empty, if a file in `veri/` can't be used, or if something that always has to be there is missing. Broken pages are opened once more, then in the version that is online now. If a page works there and not in the new version, the scan is treated like one that broke off: nothing of it is published. If it is broken in both, or Chrome doesn't start, the data isn't to blame and is published. Either way the alarm is raised, for the two-hourly run once a day (`warned`). The check doesn't judge amounts, because a summer school has far fewer courses than a fall. `python3 site_check.py` checks the folder it is in.

Every run starts with `boun_refresh.py --test`, an offline test suite over the parsers, and a failing test stops the run before anything is written. A `concurrency` group keeps runs from overlapping, and `queue: max` lets waiting runs take their turn instead of being cancelled by a newer one. The job times out after 240 minutes: the first Monday run, with the staff profile scan, takes about two hours, and more when registration is slow. The last step stages `index.html` and `veri/` and commits only if `git diff --cached` is not empty. The two-hourly run rewrites the file only when its data actually changed. The daily run always stamps a new build time, so it commits once a day.

**Failure handling** follows one rule: never replace good data with worse data. Each source is fetched in its own `try` block, and on failure the previous value from the embedded JSON is kept and a warning goes to the log. More specifically:

- A semester that comes back with no meetings never overwrites one that has meetings. This happens when registration has published a term but not its hours yet.
- A semester is read all-or-nothing, both for the schedule (`term_data()`) and for the history (`scan_history_term()`): if any department page fails, the old data stays. The history scan also gives up after 10 minutes. Under load registration can answer with a cut-off or unrelated page instead of an error, so `dept_page()` accepts only a complete page and asks for it up to three times, a few seconds apart. The page of a department without courses stops after the title, so it counts as empty only when nothing follows the title on every try. A semester whose departments all come back empty is an error too.
- A department whose sections are suddenly all gone (or 80% of them, if it had at least 15) keeps its old ones, because registration sometimes answers with an empty page. `keep_lost_depts()` believes it after three days (`LOST_DAYS`), and the run shows a warning until then.
- A section whose syllabus page fails to load, or isn't reached in time, keeps its previous link. A syllabus file that fails to download is not recorded as having no office, the next run asks for it again.
- A staff profile scan replaces the old offices and links only when every page could be read. If some pages fail, the new results are added on top of the old ones and nobody is removed. If no office, AVESIS link or CV comes out at all, the old list of that kind stays and the log says so. If the site blocks the bot (HTTP 403 or 429) or 20 pages in a row fail, the scan ends and everything old stays.
- A program page that fails to load keeps its curriculum and descriptions.
- An announcement source that fails keeps its previous list.
- A quota PDF is matched by URL, so a PDF that was already parsed is never downloaded again.
- A placement list is added only as a whole. It is refused if more than 2% of its rows can't be read, or if the number of applicants or placed students differs by more than 2% from what the announcement says. The next run tries again.

**Change history.** Before a run saves the page, `note_changes()` compares the new semesters with the old ones and adds the differences to `veri/degisim/`. Several changes of the same thing on one day count as one, and one that is taken back the same day is dropped. Registration publishes the instructors, hours and exams of a whole semester at once, so while fewer than 10% of the sections have one of these (`PUBLISHED`), getting it is not a change. The first entries (from 12 December 2026) were worked out from the earlier versions of `index.html` in git.

**Alarm.** Because a failure never stops a run, a source that breaks for good (a new page layout, a moved address) would go unnoticed. Every source of the daily run therefore reports to `HEALTH`, most of them through `reading()`, and an empty answer from a source that always has something counts as a failure too. `broken_sources()` keeps the failures in the embedded JSON under `broken`, with the day each one started. When a source can't be read for the third day in a row, `raise_alarm()` hands a sentence to the workflow, and the last step of the workflow fails with it. The data that could be read has already been committed by then. GitHub sends an e-mail about the failed run, and the reminder repeats once a week until the source works again. A daily run that breaks off raises the same alarm on the same day. Weekly and monthly scans raise the alarm when they fail for the second time.

**Networking** uses `urllib` with three attempts and linear backoff. A blocked request (HTTP 403 or 429) is not repeated, and the long registration and profile scans stop there. Registration pages are decoded as ISO-8859-9 (Turkish Latin-5). Department pages are fetched with 12 threads, syllabus pages with 8, quota pages with 6, history semesters with 4 and staff profiles with 2. Sources that are rate-sensitive, such as the calendar, announcements, Bounot and the shuttle site, are fetched one by one with a 0.7 to 1.2 second delay between requests.

**Choosing semesters.** `buis_terms()` reads the semester dropdown of the BUIS schedule page and takes the semester that is selected for registration plus the one before it. `current_terms()` tries both addresses of that page. If neither can be read, the semesters already in the data stay, and the next one (guessed from the date with `guess_terms()`) is added as soon as `probe()` finds courses for it in registration, so the site moves to the new semester without BUIS too. The guess alone is used only on the first run, when there is no data yet. A list that can't be read shows up as a warning on the page of the run, with the start of the page that came instead.

### Watch mode

In the week before course registration, a new semester's courses, hours, rooms and syllabi appear piece by piece. Watch mode follows that semester much more closely. `watched_terms()` marks a semester as watched when any of these is true:

1. It has no meetings yet, meaning registration lists it but has no hours.
2. Its `tchg` date is less than 14 days old (`WATCH_DAYS`).
3. An academic calendar event matching *akademik kayıt* or *ekleme/bırakma* starts between 3 days ago and 10 days from now (`REG_WINDOW`). In that case the newest semester is watched, and its department quotas are read again every day.

During the two-hourly run, `watch_refresh()` re-scrapes each watched semester. To keep the cost low, a semester without hours is first probed with `term_has_hours()` on four large departments (`MATH`, `EC`, `CMPE`, `HIST`), and the full scrape of about 120 department pages only happens once hours appear. `term_signature()` hashes the courses, meetings, rooms and LAB/P.S. options. If the hash changed, the semester is replaced and `tchg` is set to today. While a semester is watched, the daily run also refreshes its syllabus links, syllabus offices and instructor history, which otherwise refresh weekly.

## Sources and parsers

Everything comes from public pages. Notes, PDFs and syllabus files are linked, never re-hosted.

**Course schedule.** `term_data()` posts the semester to [schdepsel.asp](https://registration.boun.edu.tr/scripts/schdepsel.asp), collects every department's `sch.asp` link and parses each page with `parse_page()`. That function relies on fixed column positions:

`0 Code.Sec · 1 Desc · 2 Name · 3 Cr · 4 Ects · 5 Quota · 6 Instr · 7 Days · 8 Hours · 9 Delivery · 10 Final Exam Location · 11 Rooms · 12 Exam · 13 Sl · 14 Required · 15 Departments`

- A row with an empty code is a LAB or P.S. that belongs to the section above it.
- An instructor written as `STAFF` is stored as no instructor.
- The `Departments` column sometimes holds junk such as `hdjhkhk`, so it is only kept when it matches `[A-Z]{2,5}(\s*[;,]\s*[A-Z]{2,5})*`.

The hard part is the hours. Registration concatenates the slot numbers without separators, so Monday, Monday and Tuesday at slots 11, 12 and 13 come out as `MMT` and `111213`. `splits(s, n)` recursively enumerates every way to cut the string into `n` numbers between 1 and 14, and the parser keeps the candidate with the most distinct (day, slot) pairs, since a section never meets twice in the same slot. The `Rooms` cell is split on `|`, one room per meeting. If only one room is listed, it applies to every meeting.

**Rooms and campuses.** A room's building is the prefix of its code. `ALIASES` folds alternative spellings into one code, `BUILDINGS` maps each building to its name and campus, and `OTHER_CAMPUS` handles venues outside the main buildings. A room in an unknown building falls into "Other" until it is added there.

**Final exams.** `parse_finals()` walks [coursefinalprogram.aspx](https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx) and its `?p=ex` make-up page as a stream of date headers, slot headers and rows. Slot times are taken from each slot header, because they differ on some days. `final_rooms()` resolves compressed room lists such as `EF106,116,206`, `BMA2,A3` or `TÜM NEW HALL` to real room codes by carrying the building prefix forward and comparing normalised keys. In the browser, `classesOn(date)` uses the academic calendar to decide whether regular classes are in session. From the last day of classes until the next semester begins, the free-room finder stops using the weekly schedule and uses `finalsOn(date)` instead. The day after the last make-up exams counts as the start of the break between two semesters. Exam hours and rooms can change on the day itself, so `exams_near()` lets the two-hourly run read the exam schedule too while the exams are on. The page always shows one semester. When it moves on to the next one, `refresh_finals()` first stores the finished schedule in `veri/finaller/`, so the course pages of that semester keep their exam hours and rooms.

**Prerequisites.** Posting an empty query to [prerequisitecheck.asp](https://registration.bogazici.edu.tr/scripts/prerequisitecheck.asp) returns the whole table in one response. `parse_requisites()` splits it into its sections (course prerequisites, GPA and class-standing conditions, corequisites) and normalises codes to the `DEPT 123` form. Each stored row is one requirement, and all rows must be met. Inside a row, `;` or `OR` separates alternatives, so `["MATH 101;MATH 131", "MATH 201;MATH 221"]` reads (MATH 101 or MATH 131) and (MATH 201 or MATH 221). When registration lists nothing for a course but the catalog names a prerequisite, the course page says so and shows the catalog's text: "Registration'da yok · katalogda: POLS 101". The same data is inverted to show which courses a course unlocks.

**Syllabi.** For each section, `syllabus_link()` opens `coursedescription.asp?course=…&section=…&term=…`, skips the catalog link and returns the first uploaded file, or nothing if the page says "No Syllabus". The `course` parameter has to match registration's own spelling: the department code is padded with spaces to four characters (`AD  211`, `ATA 510`, `CMPE150`), which `syllabus_url()` reproduces. Unpadded, the page answers "No Syllabus" for every department with a code shorter than four letters. With about 3,000 sections per semester, this is one of the slowest parts of the weekly run, so `fetch_syllabi()` stops after 30 minutes per semester. The sections are asked in random order, so the ones left out are not the same every time.

**Past syllabi.** `scan_past_syllabi()` reads every section of a past semester, asks its course description page for the uploaded file, and checks the first eight bytes of the file (`syllabus_file_ok()`): registration still links to files that were deleted, and those return a short error page instead of a PDF, DOC or DOCX. File names follow a fixed pattern (`coursedescriptions/2024-2025-1/EC__20301.PDF`), so the history files only keep the section, the extension and the instructor: `"s": {"24/25-1": [["01", "PDF", "ORHAN AYGÜN"]]}`. Past semesters were scanned once. After that, `update_history()` copies each current semester's syllabus links into the archive on every run, so a semester's syllabi stay on the course page after it ends. The course page puts each link next to the instructor who uploaded it.

**Instructor history.** `scan_history_term()` reads every department page of every semester since fall 2019–20, summer schools (`-3`) included. Summer schools show up in a course's history only in the years they ran, and the "usually offered" label still counts fall and spring only. `parse_hist()` finds the columns from the header row, because older semesters lack the Quota column and the fixed positions don't hold. Past semesters never change, so each is scanned once. Only the current semesters are rescanned on Mondays, and every day while they are watched.

`canon_names()` merges spellings of the same person. Two names are merged when the surnames match after folding and one set of given names is a strict subset of the other, for example `UĞUR AKDOĞAN` and `MUSTAFA UĞUR AKDOĞAN`. The merge only happens when there is exactly one candidate. A looser rule merged different people, so the rule stays strict. When the merged group includes a current instructor, the current registration spelling wins, because instructor URLs are built from it.

**Course descriptions and curricula.** `fetch_descriptions()` reads the "Course Descriptions" section of every program page listed under [lisans-programlari](https://bogazici.edu.tr/tr/pages/lisans-programlari/301) and [lisansustu-programlari](https://bogazici.edu.tr/tr/pages/lisansustu-programlari/302). Each entry is recognised by `DESC_HEAD`, a regex for a heading like `CMPE 150 Introduction to Computing (2+0+2) 3 ECTS 6`. The code part is case-insensitive, because some departments write `ChE 110`, and codes are upper-cased afterwards. Variants such as `( 3+0+0 )`, `ECTS: 4` and `0 Pass/Fail ECTS 3` are accepted. On some pages a heading sits inside the previous course's paragraph instead of on its own line; `split_inline_heads()` moves such headings (and the Turkish name in parentheses right after them) onto their own lines, otherwise the description would stick to the previous course. A course name inside a prerequisite sentence is not treated as a heading. Some units, such as the Faculty of Law, publish only course names, so their courses have no description. `parse_curriculum()` reads the semester-by-semester tables in both Turkish and English (`first semester` or `birinci yarıyıl`). It also upper-cases mixed-case codes. A code needs a digit in its last three characters, so an elective row that starts with a word like `Science` has no code. Credit total rows (`17`, `18/19`) are skipped. `clean_curricula()` drops such total rows from stored data too and fills credits from registration for programs whose page has no credit column (the Faculty of Law). The GPA calculator uses the curricula for forecasting: you pick a program, tick the semesters you want (by default every semester after the ones on your transcript, i.e. up to graduation) and add them in one go. Each ticked semester becomes its own semester card in order, so the last card shows the GPA at graduation. Courses already on the transcript or in an earlier card are skipped and counted in a short note; electives (rows without a code) are always added. The planner uses them for "See the department's program". In that window each course offered this term has a star that adds it to the schedule bot's candidates, and each semester header has a star that adds all of that semester's offered courses at once. The Courses page shows the same tables without stars. Department mapping: `currPrograms()` maps each program to the department code that appears most often among its courses, with two exceptions. Every Mathematics and Science Education program maps to `SCED`, and "(2nd option)" tracks map to their main program's code.

**Instructor offices** come from three sources, merged with a clear precedence:

1. **A hand-checked list**, which wins over everything else.
2. **Staff profiles.** `fetch_profiles()` requests `bogazici.edu.tr/en/personel/x/<id>` for ids 1 to 8500. That takes about an hour, so it runs on the first Monday of each month. `match_offices()` folds names, strips academic titles and accepts a match only when exactly one current instructor has that name and exactly one office comes out of it. If no name fits, single-letter initials are ignored (`Fatih Yılmaz` fits `FATİH F.YILMAZ`), but a profile with the exact name always wins. CV and AVESIS links use the same matching (`match_profiles()`). Only about one profile in eight has an office at all, which is why the next source exists.
3. **Syllabi.** `offices_from_syllabi()` downloads syllabus files, at most 1,200 new ones per run, and caches the result per URL in `offices_src.sylo`, so a file is read once. When the instructor's line says "No office", the lines after it are ignored, because they belong to someone else, such as the assistant. A file that doesn't mention the instructor's name at all gives no office either: it was written by someone else. `offices_src.sylv` is the version of the reader that filled the cache. When the parsing improves, raise `SYL_READER` and the files without an office are read once more. `syllabus_text()` reads the first two pages of a PDF with `pdfplumber`, or `word/document.xml` of a DOCX, where it joins the pieces Word splits a line into. `office_from_text()` looks for `Office:` lines but skips `Office hours`. `office_code()` then maps free-form building names to site codes (`Washburn Hall, 501` → `İB 501`, `ETAB-608` → `ET B608`, `Room TB #140 B` → `TB 140B`) and rejects anything without a known building and a room number of at least two digits. It has to know every building in the `BUILDINGS` list of `app.js`, and `--test` fails if one is missing. When an instructor's syllabi disagree, the most common office wins.

An office found in an earlier semester's syllabus stays until a newer one is found, so offices don't disappear when a semester leaves the list.

`office_label()` gives every office the same format before it reaches the site. E-mails were first collected by hand from department pages and [AVESİS](https://avesis.bogazici.edu.tr). `match_mails()` adds the ones that are missing from the staff profiles in the monthly scan. Only the university's own addresses count, and an address that is already there isn't changed.

**Academic calendar.** `fetch_calendar()` reads the sitemap of [akademiktakvim.bogazici.edu.tr](https://akademiktakvim.bogazici.edu.tr), which lists about 200 events. For each event it takes the title, start, end and type, and turns Turkish dates like `13 Aralık 2026` into ISO dates. The calendar site removes an event the day after it ends, so ended events are kept from the old data. The months before December 2026 were collected once from the site's list of all events. `classesOn()` needs the ended ones too: the last day of classes and the finals tell it that a semester is over.

**Announcements.** `fetch_news()` reads the list pages of ten offices (`NEWS_SOURCES`). The first time it sees an office, it pages backwards until it passes twelve months ago (`NEWS_MONTHS`) or runs out of pages, and marks the office as `deep`. After that, each run only pages until it meets an announcement it already has. Items are merged by URL and sorted by date. The site keeps everything from the last twelve months, plus at least the newest 60 per office (`NEWS_MIN_KEEP`) for offices that rarely post. Only the date, title and link are stored. The calendar page lists a month's announcements when that month is picked.

**ÇAP, minor and internal transfer.** `fetch_apply_news()` filters university announcements for double major, minor and transfer news and collects their PDF attachments and application dates. `fetch_quotas()` picks the newest "Kontenjan" PDF of each kind. `parse_quota_pdf()` then rebuilds its table from `pdfplumber`'s `extract_tables()`:

- The faculty title is carried over from earlier pages, because continuation pages don't repeat it.
- Empty program cells continue the row above.
- `split_majors()` separates major names that the PDF wraps across lines.
- The internal-transfer PDF is laid out with fields as rows and programs as columns, so its table is transposed.

Older transfer data from [adaylar.bogazici.edu.tr](https://adaylar.bogazici.edu.tr) is kept as a fallback.

**Shuttles.** `fetch_shuttles()` reads every route on [mekik.bogazici.edu.tr](https://mekik.bogazici.edu.tr). Fixed departures are stored with their day restrictions, and patterns like "every 5 minutes between 08:30 and 19:00" are stored as `[start, end, minutes]`. The browser expands those patterns and finds the next departure using `Intl.DateTimeFormat` with `Europe/Istanbul`, so the answer is right in any time zone.

**Notes.** [Bounot](https://www.bounot.com) allows crawling. `fetch_notes()` walks its sitemap and parses only note pages it hasn't seen before, unless `--notes-all` is given, with a 1.2-second delay between requests. [NoteKnock](https://noteknock.com.tr) disallows bots, so its list was collected by hand and is never refreshed automatically. A note is attached to its course and to any other course whose code appears in its title.

**Meals.** The cafeteria site's calendar is filled from a JSON endpoint, `json_calendar?type=3&date=…&last_date=…`, which returns every dish of a month with its date and meal (`Kahvaltı`, `Öğle`, `Öğle Vegan`, `Öğle Paket`, `Akşam`, `Akşam Vegan`, `Akşam Paket`). `fetch_yemek()` asks for this month and next month, keeps the days from yesterday on, and stores each day as meal key → dish ids, in the site's order. Each dish page is read once for its calories and ingredients (`parse_dish()`), at most `DISH_BATCH` new dishes per run, and kept by id. `parse_meal_hours()` reads the weekday and weekend tables of the service hours page; a meal a campus does not serve is stored as an empty string. Packed meals have their own hours, which the cafeteria does not publish, so the page shows none for them. In the browser the current meal comes from the Istanbul clock and the weekday or weekend table, and the selected campus and menu type are kept in `localStorage`.

**HSS lists.** Registration publishes its HSS course lists as PDFs in the Announcements box of [its login page](https://registration.bogazici.edu.tr/buis/Login.aspx) (the new login screen reads the same box). `fetch_hss()` collects every link in that box whose title mentions HSS, and `parse_hss_pdf()` reads each new PDF once with `pdfplumber`. Every table row is one course, and `hss_code()` takes the first course code in the row's first lines, because 4-letter codes are sometimes written without a space (`FILM302`). The union of all lists is stored in `hss.codes`. The planner's HSS filter uses it.

**Erasmus/Exchange guide.** The guide's data was compiled from the partner-school lists and [BOUN Passport](https://www.bounpassport.com), with QS and THE 2027 ranks added. For specialised schools that are missing from the overall tables, a subject rank is shown instead, such as QS Business & Management for Bocconi. The scraper keeps the partner lists, living costs and placement results up to date, see below. The ranks, housing and scholarship notes and stories are updated by hand. `--exchange <file>` embeds a new version, escaping it and adding the theme and height bridge. On the parent page, `applyState()` reads the International Office announcements and shows whether Exchange and Erasmus applications are open, closed or not yet open. It finds the latest "Call for …" or "Applications for …" item for each program and checks it against a known deadline when there is one. A call without a known deadline counts as open for three weeks, then the label sends the student to the announcement. Its school search also accepts the initials of a name (`nus`, `iitbombay`) and countries and cities in other languages (`germany`, `wien`); the country names come from the browser's `Intl.DisplayNames`.

**Former partners.** Both lists also show the schools that took students since 2013–14 but aren't in the current partner list. `oldSchools()` (Exchange) and `E_OLD` (Erasmus) in the guide build them from the placement records: a school without a current agreement is an old one, and it counts as open if somebody was placed there in the newest list. Its departments, quota and conditions are in the guide's JSON under `old` and `eras.old`. They come from the newest partner list I could find with the school in it (the lists between 2012 and 2026, from the office's own server and the Wayback Machine; 2020–21, 2021–22 and 2023–24 are missing), and the card says which year that is. A school that leaves the partner list moves there by itself. A school the bot adds from a new placement list shows up right away with its scores, and its other details stay empty until it is in a partner list. `also` and `plcSame` map other spellings of a school's name. `list` and `eras.list` say which year's partner list the guide has.

**Partner lists.** The International Office publishes both lists every year as Excel files, exported from the university's agreement database: one row per agreement, with the same columns for years. Their addresses change (the page of lists moved in 2026), so `find_partner_files()` looks for them the way a student does. It starts from the office's calls for applications (`partner_calls()`) and follows the Excel files linked in them, the pages they link as a partner list, the partner pages in the office's menu and, if the list of that year still isn't there, the links in the call's PDF. The address that worked last time is only one more place to look.

What a file is shows in its content (`partner_rows()`): the agreement type tells Exchange from Erasmus, and a list where places are already taken belongs to a second application round and is skipped. The two-hourly run follows new calls and the last known page and downloads a list when its address is new. The daily run searches everywhere and compares the files too, because the office sometimes corrects a list without renaming it (`src` in the guide's JSON has the address, page and hash of each list). If the call of a new year is out but its list can't be found, the alarm is raised after 3 days.

- `parse_agreement()` reads the departments, levels, quota and criteria of a row. A department or level it doesn't know stops the update, so a changed format can't put wrong data on the site.
- `merge_exchange_partners()` and `merge_erasmus_partners()` match a row to a school by its code, then by its name. Ranks, living costs, housing and scholarship notes stay with the school. The GPA and language conditions written by hand stay as long as the note in the list still says the same (`same_conditions()`), otherwise `exchange_conditions()` reads them from the new note.
- A school that leaves the list moves to `old` with its last conditions, and gets everything back if it returns. `move_codes()` keeps its placements attached.
- A new school starts without a rank and living cost, and its card says so.
- A list with less than 80% of the agreements the guide has (50% for a new year) is rejected.

**Living costs.** [livingcost.org](https://livingcost.org) updates all of its city pages on the same day, a few times a year. `refresh_costs()` checks one page a week and reads the other 280 or so only when that date has changed. Its prices are in US dollars, so the euro amounts use the European Central Bank's rate of the same day (`euro_rates()`), and the rates shown under the guide change with them. The Numbeo half of the Exchange averages is not refreshed.

**Exchange and Erasmus placements.** `refresh_placements()` looks for results in the International Office's announcements of the last 60 days. `placement_result()` and `placement_year()` read the program, the round and the academic year from the title; grant, internship and staff results are left out. `read_placements()` downloads the linked PDFs. Exchange has one list for everybody, Erasmus has one for the placed and one for the unplaced students.

- `header_columns()` recognises the columns by their titles, so their order can change from year to year.
- Long names run over into the next column, so `drawn_rows()` doesn't cut the page at the column edges. It follows the characters in the order in which they were drawn, cell by cell.
- `merge_placements()` turns departments and schools into the guide's own names. A school with two agreements, such as McGill, gets the one that is open to the student's department or double major. A school that isn't in the partner list is added by its name.

The records go into the guide's own JSON in `veri/exchange.html`, and `plcSrc` there remembers which announcement each list came from. The two-hourly run only adds new lists. The daily run also downloads the lists it added in the last 60 days again and replaces one if the office changed it. Student numbers only tell the rows apart in memory, they are never stored or logged. A guide embedded with `--exchange` has to bring the older placements with it.

## Feature internals

**Usually offered.** `offerSummary()` counts the fall and spring semesters since 2019–20 in which a course had at least one section, out of the semesters the archive covers. Offered in at least 70% of both terms, it is "every semester". At least 60% of one term and at most 30% of the other gives "usually in Fall" or "usually in Spring". Two semesters or fewer is "rarely", and anything else is "irregularly".

**Quotas** are deliberately not scraped. Enrollment counts change by the minute, so every section of the newest semester links to its live `quotasearch.asp?abbr=…&code=…&section=…&donem=…` page. Registration only keeps the quotas of the newest semester. For an older one the page is empty, or shows the new semester's numbers if the section is open again, so older semesters have no link (`QUOTA_TERM`). The list of departments a section was open to stays from the last scan: `update_dept_quotas()` only reads the newest semester, and it keeps its record too if most of its quotas are gone at once.

**Course planner.**

- **Saving.** Plans are stored in `localStorage` under `boun-planner-state-v1:<term>`, one key per semester, so fall and spring plans never collide. "Plan işlemleri" opens a small menu under the button to copy, rename or delete the active plan; the last plan cannot be deleted.
- **My department.** In All filters you pick your department (the list comes from the quota pages) and choose between showing everything, only sections you can take directly, or those plus the ones that need the instructor's consent. `eligOf()` reads the rows whose status is `UNDERGRADUATE` or `ALL`: your department or `ALL` with a quota means direct, a "Consent Of Instructor" row means consent, anything else means closed. Sections without quota data, or with an empty quota table (at the start of a semester registration often hasn't entered the quotas yet), are never hidden. The scraper reads every section's [quotasearch.asp](https://registration.bogazici.edu.tr/scripts/quotasearch.asp) page on Mondays, and on the first run after a semester appears. It stops early if registration stops answering, and after 20 minutes. The newest semester is read first, and a section that wasn't reached keeps its old record and is asked again the next Monday. Around registration the watched semester's quotas are read every day.
- **Past semesters.** The semester menu also lists every semester in `past`. Picking one loads its file from `veri/donemler/` into the same planner, without quota links, and the rest of the site stays on the current semester.
- **Time filter.** It works on a set of (day, slot) cells picked on the calendar by clicking or dragging, or a whole day or hour from the headers. It has three modes: sections that touch the selection, sections that fit inside it, and sections that avoid it.
- **Department names in the search.** The planner's "Ders, isim veya hoca" box also understands department names: `deptsForQuery()` matches the typed text against the curriculum program names (each mapped to its most frequent course code) plus a small alias table (`DEPT_ALIAS`: İktisat, English names and so on). Departments whose name starts with the text rank first, then those with a word starting with it, and among equals the department with more sections; so `işletme` lists AD, `iktisat` EC and `bil` or `bi` CMPE first. Their sections come before course-name and instructor matches.
- **Curriculum button.** "… programını gör" appears in the planner and on the Courses page when a department is picked, or when its code or its Turkish or English name is typed (`ad`, `işletme`, `management`). `progsForQuery()` compares the text with the program names, `DEPT_ALIAS` and `PROG_ALIAS`, and keeps only the closest matches: the whole name, then names that start with the text, then names with a word that starts with it. If several programs match equally (`bilgisayar`), the window has a picker. `PROG_ALIAS` is not used for the course list, where `language` or `turkish` has to list the courses with that word in their name first.
- **All filters.** The menu holds the rarer filters: sections with a syllabus link, HSS courses, courses without prerequisites (`reqPlain()` is empty), campuses (a section matches when any of its meetings is on a selected campus), plus the LAB/P.S., conflict and no-hours toggles. The button counts the filters that differ from the defaults. Sections without hours are hidden by default, and the result count says how many ("1628 section bulundu · 1232 saatsiz gizli"). When a term has no hours at all yet (registration publishes the schedule late), the toggle is ignored, the list shows every section and a note explains it; the schedule bot refuses to run until hours exist.
- **Schedule bot.** "Program oluşturma botu" builds full schedules from the starred courses with a plain depth-first search, no AI involved:
  - Each starred course is either certain (*Kesin*, in every schedule) or an elective (*Seçmeli*), and you say how many electives a schedule should get. The search then runs once for every group of that many electives, and each group gets an equal share of the step limit, so a big pool isn't cut off after its first groups. The message above the list names the electives that fit into no schedule.
  - Each section is expanded into all of its compatible LAB/P.S. combinations. Options with the same hours and campuses are merged, so equivalent sections don't multiply the search.
  - Options are dropped up front when they break a filter: free days, earliest start, latest end, only the selected calendar cells, or the department filter (sections closed to the chosen department, and optionally those that need the instructor's consent, are skipped). The bot has its own department picker, separate from the course list's "My department". Sections taught by instructors on the exclusion list are skipped too. That list is picked with a search box: a course code (`TK`, `TK 221`, `tk221`) lists the instructors teaching it this term, anything else matches instructor names, and an empty box lists the instructors of the starred courses. The list is saved in the browser.
  - The search goes through every combination, with a safety limit of 1.5 million nodes. Each option adds its occupied cells to a counter, and a branch is cut once its overlapping hours exceed the allowed conflict budget (0 by default, up to 3 hours).
  - Every finished schedule is scored. Conflict hours come first, so conflict-free schedules always rank above conflicting ones. Then "compact" ranks by days on campus and gap slots, while "spread" prefers more days and a lighter busiest day. Back-to-back campus changes add a small penalty, or remove the schedule entirely when that filter is on.
  - The best 1,000 are kept and shown six at a time. A button downloads all of them as one CSV (semicolon-separated, with a BOM so Excel opens it): one row per schedule with conflict hours, days, gaps, campus changes, credits, sections and a column per weekday. Conflicting schedules sit under their own heading and list exactly which courses overlap and when.
  - Hovering over a schedule card draws it on the calendar with dashed blocks, like the course list's preview. On touch screens a "Takvimde gör" button does the same.
- **Semesters on the instructor page.** `teacherHistory()` lists what the instructor taught semester by semester since 2019–20, newest first. Six semesters are open (`HISTORY_SHOWN`), a button shows the older ones. The section numbers (`s` in `hocalar.json`) come from the full schedules in `veri/donemler/` and `terms`, see `teacher_sections()`.
- **Changes on the course page.** `changeList()` lists the changes of the course's sections under the section cards, newest first: the last 8, the rest behind "Daha eski". The same change in several sections on one day is one row.
- **Changes in the plan.** Every course in a plan keeps the hours, rooms and instructor you last saw (`was`). When the planner opens, `changesOf()` compares them with the current data, and the plan panel lists what is different with the old and the new value until you press "Tamam". Hours that are published for the first time count as a change too. A plan is never compared with data older than the data it was last checked with (the saved copy without internet, or a tab left open), which would report the changes backwards. A chosen LAB/P.S. is stored by its place in the section's list, so `findExtras()` looks for the same hours again when that list changes; if they are gone, nothing stays chosen and the panel says so.
- **Calendar file.** "Takvime ekle" downloads the plan as an `.ics` file for Apple Calendar, Google Calendar or Outlook. Each block of hours becomes a weekly event from the first to the last day of classes in the academic calendar (`classSpan()`). Holidays are left out, and so are the classes from 13:00 on in half-day holidays (`classDates()`). If the calendar has no "Derslerin son günü" row for a semester, classes end the day before the final exams. Once the final exam schedule is out, the finals of the plan's sections are added with their rooms. The file is a copy: when hours change later, it has to be added again.
- **Campus warnings.** Every meeting gets a campus from its room. Two consecutive slots on different campuses trigger a warning, since only the 10-minute break separates them. South to North is labelled tight but walkable. Any other pair is labelled very hard.

**GPA calculator.** Everything stays on the device.

- **Pasted transcripts.** `parseTranscript()` handles both the tab-separated text you get when copying the OBİKAS table and a space-separated fallback for messier pastes. It finds semesters from `Semester: YYYY/YYYY-N` lines.
- **Screenshots.** They are read with Tesseract.js, which is loaded from a CDN only when you upload an image.
- **Grading rules.** `gpaRun()` follows the undergraduate regulation:
  - For a repeated course, only the last attempt counts.
  - `P` adds credits but doesn't change the average, and `W`, `I`, `T` and the other non-letter grades are ignored.
  - Honor (3.00–3.49) and high honor (3.50 and above) are based on the cumulative GPA.
- **The semester in progress** is the newest one in the transcript, as long as a course in it has no grade or OBİKAS hasn't written a GPA and SPA next to it. The whole semester goes into the "this semester" card: courses with a grade come with that grade (`real` on the row), and the others wait with an empty grade picker (`open`). You can try another grade on both; the card then shows the original one. When the semester closes, it moves down to the past semesters by itself. `st.taken` remembers which ungraded courses were already imported, so a course you removed doesn't come back.
- **The target GPA** asks for an average only in courses whose grade isn't entered yet.
- **The grey example in the box** only shows the format to paste. It is a placeholder and never counts toward anything.

**Calendar search.** The search bar on the calendar page queries the stored announcements and calendar events together, with the same rule as the other search boxes: `burslar` and `scholarship` both find the burs announcements. The source's name counts as part of the title, and upcoming events rank first.

## Running it yourself

You need Python 3.8 or newer. Install `pdfplumber` if you want the quota PDFs, the placement lists and syllabus offices, and `xlrd` and `openpyxl` for the partner lists. Everything else runs without it.

```bash
python3 boun_refresh.py --test
```

```bash
python3 boun_refresh.py index.html
```

The second command updates `index.html` and `veri/` in place and keeps the previous page as `index.html.bak`. To preview the result, serve the folder with any static server, for example `python3 -m http.server`. Opening the file directly won't work, because the `veri/` files are loaded with `fetch`.

| Option | Effect |
| --- | --- |
| `--only-news` | Only announcements, new placement results and the ÇAP/minor/transfer data. Course data is left alone. |
| `--watch` | Together with `--only-news`, also refreshes watched semesters. |
| `--syllabus` | Also syllabus links, syllabus offices, every section's quota page, descriptions and curricula. Takes about an hour. |
| `--offices` | Rescans every staff profile for offices. Takes about an hour. |
| `--notes-all` | Re-reads every Bounot note instead of only new ones. |
| `--no-notes` | Skips Bounot and keeps the current note list. |
| `--term 2027/2028-1` | Scrapes a specific semester. Can be repeated. Add `--keep` to keep the other semesters in the file. |
| `--profiles <json>`, `--burehber <json>` | Load office tables from a file. `--burehber` is the hand-checked list and has the highest precedence. |
| `--exchange <file>` | Writes a new version of the Erasmus/Exchange guide to `veri/exchange.html` and updates its version in `index.html`, without scraping anything. |
