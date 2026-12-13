# Changelog

Every version of BOUN Intelligence and what changed in it. The data itself (schedules, finals, announcements and so on) updates automatically every day, so it is not listed here. This file only covers new features and design changes.

## v1.9 (December 2026)

- New Meals page: what is open right now on your campus and until when, the day's breakfast, lunch and dinner with normal, vegan and packed menus, calories, and the ingredients of a dish when you tap it. Pick any day of the published month, and see every campus's weekday and weekend hours in one table. After dinner it opens tomorrow's menu.
- On phones, Meals takes the course planner's place in the bottom bar, since people check it every day. The planner moves under All (Tümü). The desktop menu order is unchanged.
- Back to the original Course Planner look across the whole site: the Figtree font, the navy and amber palette and the grey-blue background, in light and dark mode. The course planner looks like it first did.
- Fixed missing syllabi: departments with two- or three-letter codes (EC, AD, PSY and many more) never got their syllabus links, because registration expects the code padded with spaces. Every section was rescanned, and only real uploaded files count as syllabi now.
- how-it-works.md was rewritten as a technical walkthrough: architecture, data model, refresh pipeline and every parser.
- The GPA calculator's grey example is now headed "Yapıştıracağın örnek format:".
- The Fall/Spring switch only shows on pages that depend on the semester (empty classrooms, classrooms, instructors, courses).
- Calendar and Announcements: the month name is a dropdown with every month of the last year and of the academic calendar, and picking a month lists all of that month's announcements. The bot now keeps twelve months of announcements per office (it used to read only the first two pages, so September to November were missing).
- Past syllabi: in "Who taught it, semester by semester", every instructor has a small Syllabus link to the file they uploaded that semester, so last year's syllabus is one click away when this semester's isn't up yet. Only files that still open are linked. Registration no longer has the 2019–20 files. Fall 2020–21 through Fall 2024–25 are filled in (about 8,000 links); the last three past semesters follow.
- "Who taught it, semester by semester" lists every fall and spring since 2019–20, with a dash for the semesters the course was not offered, so gaps are visible at a glance.
- Course pages say when a course is usually offered ("usually in Fall", "every semester", "irregularly"), worked out from every fall and spring since 2019–20. Hovering shows the counts.
- Courses page: picking a department (or typing just its code in the search box) shows a "See the department's program" button above the list. It opens the semester-by-semester curriculum on the page, with this year's courses marked and every course linking to its page.
- Course planner: typing a department code (AD, CMPE, CHE…) in either box shows the same "See the department's program" button. It opens the department's semester-by-semester curriculum, marks the courses offered this semester, and clicking a course lists its sections. Departments with several programs (like Science and Mathematics Education) get a program picker. Codes that are not departments (HUM, ESC) get no button.
- Curricula: mixed-case codes such as "ChE 110" are now read, and credit total rows no longer show up as courses.
- New link preview card in the navy and amber palette.
- Planner calendar: every class block shows its classroom and campus by name on their own lines ("NH 301", "Kuzey"), one-hour classes included, instead of a one-letter campus badge. The hour rows are taller and the side panels a bit narrower, so the calendar has more room.
- Course planner: a course code opens our course page and an instructor's name opens our instructor page (in a new tab, so the planner stays put). The small green "Çim" tag next to the name still goes straight to Boğaziçi Çim. Course pages got the same green "Boğaziçi Çim reviews" button as instructor pages, and instructor names on course pages follow the same pattern.
- Course planner on phones: the course list, calendar and plan are three tabs (Courses · Calendar · My plan) instead of three squeezed boxes that each scrolled on their own. The page itself scrolls, and the tabs stay on top.
- The course planner fills the whole page next to the menu instead of sitting in a box. The semester is picked from a dropdown in its navy header, where the full-screen and theme buttons are too. The "Unofficial" badge and the "Allow conflicts" checkbox are gone: conflicting sections can always be added and show up red on the calendar, and "Hide sections that clash with my plan" stays in All filters.
- The course planner has an "All filters" menu: only courses with a syllabus, only HSS courses, courses without prerequisites, and one or more campuses. The LAB/P.S., conflict and no-hours options moved into it too, and the button shows how many filters are on.
- HSS courses come from the HSS lists that registration publishes in its announcements each semester. The bot reads every new list once.
- The planner's "add time range" picker is gone. Time slots are picked directly on the calendar, which leaves more room for the course list.
- "GPA" instead of "GNO" everywhere on the site.
- The weekly timetables on instructor and classroom pages are drawn as a lined grid again, so every class lines up with its day and hour.
- The Erasmus tab of the guide starts straight with the search: the heading, intro paragraph and number boxes are gone.
- Erasmus/Exchange guide: the big "better / worse than Boğaziçi / unranked" tiles became a "World ranking" filter next to the search, on both the Exchange and Erasmus lists, with the counts in the options. The Exchange schools, Erasmus schools and past placements tabs are bigger and show how many schools each list has.
- The Erasmus/Exchange guide uses the same look. Its header band is gone: the Exchange schools, Erasmus schools and past placements tabs come right after the International Office announcements, with one line showing whether Exchange and Erasmus applications are open and Boğaziçi's QS and THE ranks.
- The GPA calculator moves courses that have no grade yet into the current semester, where you can pick the grade you expect, instead of listing them as "no grade".
- Every section on course pages and in the course planner links to its live quota page on registration (capacity, department quotas and current enrollment).
- Fixed the search results opening behind the Empty Classrooms card.
- The course planner shows the classroom next to each class time and campus.
- Course registration watch mode: when a new semester is being published, its schedule refreshes every two hours and its syllabi and instructor history every day.
- Instructor offices are also read from the syllabi that instructors upload, and staff profiles are rescanned every month.
- More course descriptions: departments that write course codes in mixed case (such as ChE) are now read correctly.
- The Erasmus/Exchange guide shows subject rankings for schools that are not in the overall QS or THE rankings, for example "QS İşletme 10" for Bocconi.

## v1.8 (December 2026)

- Announcement search on the Calendar and Announcements page: the search bar at the top finds a specific announcement or calendar date.
- The site now keeps the last 60 announcements from each office instead of the last 14, so search reaches further back and keeps growing over time.
- The README was rewritten in English, with the story behind the project and every data source.
- This changelog was added.
- The technical notes were rewritten in plain English as how-it-works.md.
- Fixed the "BOUN Intelligence" logo text being cut off when the sidebar is narrow.

## v1.7 (December 2026)

- New look across the whole site: a warm paper theme in light and dark mode, Inter for the interface, EB Garamond for course descriptions, JetBrains Mono for course codes and times, sharp 4px corners and blue links.
- The Erasmus/Exchange guide uses the same theme and has a slimmer header.
- A playful brain icon for the browser tab, the logo, phone home screens and link previews.
- The Python updater became its own file (`boun_refresh.py`) and the interface code moved to `app.js`.

## v1.6 (December 2026)

- Course pages show the official catalog description, plus a term-by-term list of who taught the course since 2019–20.
- Instructor pages list every course the instructor has taught since 2019–20. Instructors who no longer teach get their own page as well.
- Name variants of the same person in the registration archive are merged, and names are shown as first and last name.
- This data lives in small per-department files and only downloads when a page needs it, so the first load stays light.

## v1.5 (December 2026)

- Course search covers the fall and spring catalogs at the same time, and every course is tagged with the terms it is offered in.
- The course planner shows the campus of every class and warns about back-to-back classes on different campuses.
- New planner time filter: "avoids the selection", for leaving out the hours you don't want.
- Resizable planner panels and an adjustable planner height. Days with overlapping classes get wider columns so nothing gets squeezed.

## v1.4 (December 2026)

- The GPA calculator can plan any number of future semesters, fill a semester from your department's curriculum in one click, and follows the regulation for P (pass) grades and honor levels.
- The GPA input box shows a made-up example transcript as a placeholder, so nobody's real grades are ever shown as a sample.
- ÇAP, minor and internal transfer quota PDFs are read automatically and turned into program-by-program tables, with major and GPA filters. New PDFs are picked up within two hours.

## v1.3 (December 2026)

- New page: GPA calculator. Paste your Academic Records page or upload a screenshot, and it calculates semester and overall averages and the average needed for a target GPA.
- New page: ÇAP, minor and internal transfer applications, with announcements, deadlines and official PDFs.
- New page: shuttle times, with the next departure from each campus.
- Mobile tab bar with the most used pages, plus a tile menu for all pages.
- Anonymous visitor counts with Cloudflare Web Analytics.

## v1.2 (December 2026)

- New page: Calendar and Announcements, with the academic calendar as a monthly grid and announcements from many university offices, refreshed every two hours.
- The empty classroom search uses the final exam schedule during finals and reads the academic calendar to know when classes are over.
- Course pages show the final exam date, time and rooms, the prerequisites, and the courses each course unlocks.
- International Office announcements on the Erasmus/Exchange page.
- Course search results start with the codes that match what you typed.

## v1.1 (December 2026)

- Past exams and notes from Bounot and NoteKnock, linked on course pages, on instructor pages and inside the course planner.
- Instructor e-mail addresses.
- BOUN Passport stories and new filters on the Erasmus/Exchange guide (language, housing, scholarship), plus housing and scholarship information for the Erasmus partner schools.

## v1.0

- First version: empty classrooms, classroom schedules, instructor pages, course pages with syllabi, the course planner and the Erasmus/Exchange guide, with the course data refreshed every day.
