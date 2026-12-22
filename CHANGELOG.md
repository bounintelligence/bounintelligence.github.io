# Changelog

The main features in each version of BOUN Intelligence. Everything done on the same day counts as one update. The data itself (schedules, finals, announcements and so on) updates automatically, so it is not listed here.

## v1.3 (22 December 2026)

A large bug fix release. The whole site and the scraper were reviewed line by line, and a full academic year was simulated to check that everything keeps updating on its own.

**Semester changes**

- The site moves through fall, spring, summer school and the next fall by itself. During the break, course pages and the planner open with the semester you are registering for.
- The empty classroom search uses the semester of the day you pick, and it knows that a semester is over after the finals.
- If a semester has begun but registration hasn't published its hours yet, the site says so.
- Finals are only shown on the pages of their own semester.
- Around registration, department quotas are read every day instead of only on Mondays.

**Calendar**

- Past months stay. Events since September 2025 were added back, and events that end are no longer deleted.
- Long application periods no longer hide the last day of classes, finals and holidays.

**Fixes on the site**

- Make-up exams are marked in the classroom finals table, so they no longer look like a course's final.
- GPA calculator: a new transcript replaces your old guesses, the target GPA counts courses without a grade yet, and names like "Sanat" are no longer read as course codes.
- Course planner: courses added in one tab are no longer lost in another, "My plan" no longer shrinks at medium window widths, and typing CHE no longer lists CHEM courses.
- Dark mode: the course preview and the messages in the planner are readable.
- Search finds classrooms again after you pick spring on a course page.
- If a file fails to download, trying again now works without reloading the page.
- Exams of instructors with two surnames or an initial are matched to their sections.
- The Erasmus label opens when the call is published and closes when the results are out.
- Applications that have closed move out of "Güncel başvurular" (current applications).

**Scraper**

- A half, empty or wrong page from a university site never replaces good data.
- When a site blocks the scraper, long scans stop at once.
- Every long scan has a time limit, so one slow site can't cancel the whole day's update.
- More instructor offices are read from Word syllabi, and offices stay when a semester ends.
- All code comments are now in English.

## v1.2 (13 December 2026)

- New Meals page: what is open right now on your campus and until when, and the day's breakfast, lunch and dinner with normal, vegan and packed menus, calories and ingredients. On phones it takes the course planner's place in the bottom bar.
- Past syllabi: in "Who taught it, semester by semester", each instructor links to the syllabus they uploaded that semester, from Fall 2020–21 on.
- Course pages say when a course is usually offered (fall, spring, every semester), and the instructor list shows a dash for semesters the course was not offered.
- Department programs: picking a department on the Courses page or typing its code in the course planner opens its semester-by-semester curriculum, with this semester's courses marked.
- The course planner fills the whole page, has an "All filters" menu (syllabus, HSS, no prerequisites, campus) and splits into Courses · Calendar · My plan tabs on phones.
- Every section links to its live quota page on registration.
- Instructor offices are also read from the syllabi that instructors upload.
- Erasmus/Exchange guide: a world ranking filter, and subject rankings for schools that are not in the overall QS or THE rankings.
- The original Course Planner look across the whole site, in light and dark mode.

## v1.1 (12 December 2026)

- The site went live at bounintelligence.github.io and updates itself every day.
- New pages: classrooms, instructors and courses, with syllabi, final exam dates, prerequisites and the courses each course unlocks.
- The course planner, built on Ömer Faruk Fidan's draft: search, time selection on the calendar, clash-free plan suggestions and campus warnings.
- Who taught each course in every semester since 2019–20.
- Past exams and notes from Bounot and NoteKnock, and instructor e-mail addresses.
- The Erasmus/Exchange guide, with BOUN Passport stories and International Office announcements.
- New page: Calendar and Announcements, with announcements from many university offices in one searchable list.
- The empty classroom search uses the final exam schedule during finals.
- New pages: GPA calculator, ÇAP / minor / internal transfer, and shuttle times.

## v1.0 (11 December 2026)

- First version: the empty classroom search. Pick a day, the hours you need and a campus, and see which rooms are free.
