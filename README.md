# BOUN Intelligence

https://bounintelligence.github.io

An open-source helper site for Boğaziçi University students, built by Ömer Cem Batırel.

## Why I built this

A few things kept annoying me at school. Picking courses every semester meant jumping between the registration schedule, prerequisite pages and old exam folders. Finding an empty classroom to jump on a voice call between classes was mostly guesswork. Researching Erasmus and Exchange schools took days of reading PDFs. Keeping track of announcements for double majors (ÇAP), minors (yan dal) and internal transfers (yatay geçiş) meant checking several pages every week. And the school's own GPA calculator was broken.

The data to answer all of these questions already exists. It is just spread across many different Boğaziçi pages, in many formats, and most of it is hard to search. I wanted one place that pulls it together, keeps itself up to date, and stays fast on a phone. I made it open source so that it could be useful to my friends and to anyone else at Boğaziçi, and so that anyone can check how it works.

The site is not official. For anything that really matters, always double-check OBİKAS and the official page that the site links to.

## What's inside

**Empty Classrooms.** You pick a day, a time range and a campus, and the site lists the rooms that are free, with the time each room fills up next. I set it up around the way I actually look for a room: first the day, then the hours I need, then the campus I am on. During finals, regular classes are over, so the site stops using the weekly schedule and uses the final exam schedule instead. It reads the academic calendar to know when the semester starts and ends, so nobody has to switch this by hand.

**Classrooms.** If you already have a room in mind, you can search by room and see its full weekly schedule. This is useful when you want the same room at the same hour every week.

**Instructors.** Each instructor page shows their weekly schedule, the courses they teach this semester, their office and e-mail, and a link to their Boğaziçi Çim page. I also pulled every semester of the registration archive back to 2019–20, so each page lists every course the instructor has taught and when. Instructors who no longer teach still get a page with their past courses.

**Courses.** One search box looks through both the fall and spring catalogs at the same time, and every result is tagged with the terms it is offered in. A course page has the catalog description, the final exam date, time and rooms, the syllabus, all sections, the prerequisites and the courses it unlocks. Each section links to its live quota page on registration. It says when the course is usually offered (fall, spring or both), and has a term-by-term list of who taught it since 2019–20, where every name links to the instructor's page. If someone shared past exams or notes for the course on Bounot or NoteKnock, they are linked at the bottom.

**Course Planner.** This is the heart of the project. I added every filter I could think of and wanted to use myself:

- Search by course code, course name or instructor, and filter by department code or level.
- Select hours right on the calendar (click a cell, drag, or click a day or hour header) and choose how they are used: courses that touch the selection, courses fully inside it, or courses that avoid it completely. The last one is for days like "I don't want anything at 9 a.m."
- An "All filters" menu: only courses with a syllabus, only HSS courses (from the HSS lists registration publishes every semester), courses without prerequisites, and one or more campuses. LAB and P.S. sessions in the time filter, hiding courses that clash with your plan and hiding courses without a set time are there too.
- Type a department code and open that department's semester-by-semester curriculum, with the courses offered this semester marked. The Courses page has the same button when you pick a department.
- Star candidate courses, and the planner generates every clash-free combination of their sections, LABs and P.S.s. It ranks them by the fewest days on campus and the fewest gaps. You can keep your current plan fixed, stay inside the hours you selected, and choose days you want completely free.
- Warnings for overlapping classes, two finals on the same day, and back-to-back classes on different campuses, because ten minutes is not enough to get from South Campus to Hisar.
- Every class shows its campus on the calendar, and you can resize the panels and the calendar height.
- Several plans side by side (Plan A, Plan B and so on), each course's syllabus, prerequisites and past exams opened right inside the planner, and a one-click copy of your course list.

The planner started from a draft by Ömer Faruk Fidan, and I built the rest on top of it.

**GPA Calculator.** Copy and paste the Academic Records page from registration.bogazici.edu.tr (OBİKAS), or upload a screenshot of it, and the calculator reads every semester, course, credit and grade by itself. It follows the university's regulation: for a repeated course only the last grade counts, and a P (pass) grade counts toward your completed credits but not toward your average. Courses that have no grade yet, from the semester in progress, are moved into this semester's plan so you can pick the grade you expect. You can also change past grades to try different scenarios. You can also add this semester and any number of future semesters, either course by course or by picking a semester from your department's curriculum, and see your GPA at the end of each one and the average you need to reach a target GPA. Your transcript never leaves your browser. The screenshot is read on your own device too.

**Meals.** Pick your campus and the site says what is being served right now and until when, or what comes next. Below that is the day's breakfast, lunch and dinner, with normal, vegan and packed menus, calories, and the ingredients when you tap a dish. You can look ahead to any day of the month, and a table shows every campus's weekday and weekend hours.

**Shuttle Times.** Pick the campus you are at, and the site shows every shuttle leaving from there and how many minutes until the next one.

**Calendar and Announcements.** The academic calendar as a monthly grid, plus announcements from many university offices in a single list, each linking to the original page. A search box at the top finds a specific announcement or calendar date.

**ÇAP, Minor and Internal Transfer.** Current application announcements with their dates and official PDFs. The site also reads the official quota and requirements PDFs and turns them into program-by-program tables. If you select your major, it shows the double majors you can apply to. If you enter your GPA, it marks the programs where you meet the requirement.

**Erasmus/Exchange.** International Office announcements and every Exchange and Erasmus partner school, with filters for ranking, country, department and language. Specialised schools that are not in the overall QS or THE rankings show their subject ranking instead, such as Bocconi's place in QS Business & Management. Each school shows housing, cost of living, the scores of students placed there in past years, and short summaries of BOUN Passport stories with links.

## Keeping it up to date

All of this updates itself. A Python script, `boun_refresh.py`, runs on GitHub Actions every morning. It pulls the course schedule, finals, prerequisites, calendar, shuttle times and notes from the sources below. Announcements and the ÇAP, minor and transfer PDFs are checked every two hours. Course descriptions, curricula and syllabus links are refreshed every Monday. When a new semester opens, its instructors are added to the history automatically.

I keep working on it, adding new filters and new data whenever I or my friends need something. Ideas and bug reports are welcome on [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues). Every version and what changed in it is listed in [CHANGELOG.md](CHANGELOG.md).

## How it works

There is no server. `index.html` holds the page layout, the styles and most of the data as a JSON block. `app.js` holds all of the interface code. Course descriptions and past instructor data live in `veri/`, one small file per department, and a file is only downloaded when you open a course or instructor page that needs it. That keeps the first load light. The site is hosted on GitHub Pages. A plain-language walkthrough of how everything works, including where each piece of data comes from, is in [how-it-works.md](how-it-works.md).

## Data sources

Everything comes from public pages. Only the information shown on the site is stored. Files such as notes and PDFs are linked, never downloaded or re-hosted.

- Course schedule, rooms and sections: https://registration.boun.edu.tr/scripts/schdepsel.asp. The instructor history comes from the same page's archive, back to 2019–20.
- List of semesters: https://registration.bogazici.edu.tr/buis/general/schedule.aspx
- Final exam schedule: https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx
- Prerequisites: https://registration.bogazici.edu.tr/requisiteframe.htm
- Syllabi: the course description ("Desc.") pages on registration. Only the link to the file is kept.
- HSS course lists: the PDFs in the Announcements box of https://registration.bogazici.edu.tr/buis/Login.aspx
- Course descriptions and department curricula: the program pages at https://bogazici.edu.tr/tr/pages/lisans-programlari/301 and https://bogazici.edu.tr/tr/pages/lisansustu-programlari/302
- Academic calendar: https://akademiktakvim.bogazici.edu.tr
- Announcements: the announcement pages of bogazici.edu.tr and of the Registrar's Office, International Relations, SKS, Dormitories, YADYOK, Library, IT, Medical Center and Sports units. Only the title, date and link are kept.
- ÇAP, minor and internal transfer: https://bogazici.edu.tr/tr/announcements and https://adaylar.bogazici.edu.tr
- Shuttle times: https://mekik.bogazici.edu.tr
- Meals and cafeteria hours: https://yemekhane.bogazici.edu.tr
- Instructor e-mails and offices: department pages, https://avesis.bogazici.edu.tr and the bogazici.edu.tr staff pages.
- Past exams and notes: https://www.bounot.com and https://noteknock.com.tr. Only the title, course code and link are kept.
- Erasmus/Exchange stories: https://www.bounpassport.com, as short summaries with links.
- Instructor and course reviews: https://bogazicicim.com is only linked. No data is taken from it.
- Visitor counts: Cloudflare Web Analytics, which uses no cookies and collects no personal data.

## Removal requests

If something about you appears on the site and you would like it removed or corrected, please open an issue on [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues). I will take it down as soon as I can.

## Thanks

- The course planner started from Ömer Faruk Fidan's "Ders Planlayıcı" draft.
- The empty classroom search and the way the schedule is scraped build on [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik).
- The Erasmus/Exchange stories come from [BOUN Passport](https://www.bounpassport.com).
