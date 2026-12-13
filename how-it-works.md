# How BOUN Intelligence works

This page explains how the site is put together, where every piece of data comes from, and how it keeps itself up to date. I tried to write it so that you can follow it even if you have never built a website.

## The big picture

BOUN Intelligence has no server and no database. It is a set of plain files that GitHub Pages serves for free. When you open the site, your browser downloads these files and does all the work itself. That is why it is fast and why nothing you type, such as your transcript, ever leaves your device.

The repository has five main parts:

- `index.html` is the page itself. It holds the layout, the styles and most of the data. The data sits inside the page as one big block of JSON, so the site can answer questions like "which rooms are free at 14:00?" without asking any server.
- `app.js` is all of the code that makes the pages work: the search, the empty classroom finder, the course planner, the GPA calculator, the calendar and so on.
- `veri/` holds two kinds of extra data: course descriptions, and which instructor taught which course in every semester since 2019–20. There is one small file per department. Your browser only downloads a file when you open a page that needs it, so the first load stays light.
- `boun_refresh.py` is a Python script that collects the data from Boğaziçi's public pages and writes it into `index.html` and `veri/`.
- `.github/workflows/refresh.yml` tells GitHub when to run that script.

## How the data stays fresh

I don't update anything by hand. GitHub Actions runs the Python script on a schedule and saves the result back to the repository, and GitHub Pages publishes the new version a minute later.

- **Every morning at 07:00 (Istanbul time)**, the script collects the course schedule, the final exam schedule, prerequisites, the academic calendar, shuttle times, new notes from Bounot and the latest announcements.
- **Every Monday morning**, it also collects the syllabus links, the course descriptions and the department curricula, which change much less often. It also rescans the current semesters for the instructor history.
- **Every two hours**, it checks the announcement pages and the ÇAP, minor and internal transfer pages. If a new quota PDF has been published, it reads it right away.
- **Around course registration**, the bot switches to a watch mode for the new semester. A semester is watched while its class hours haven't been published yet, while its data has changed in the last two weeks, or when academic registration or add/drop is less than ten days away. While a semester is watched, its course schedule is refreshed every two hours, and its syllabus links and instructor history every day. To keep this light, a semester without any class hours is first checked on a few large departments, and the full schedule is only downloaded once hours appear.
- **On the first Monday of each month**, it also rescans the staff profile pages for office numbers.

If nothing changed, nothing is saved. If a source is down or its page cannot be read, the script keeps the old data instead of wiping it, so a broken page at school never empties the site.

## Where each piece of data comes from

Everything comes from public pages. The site only keeps what it shows. Notes, PDFs and syllabus files are always linked, never copied.

**Course schedule.** The registration site lists every course in every department, with its sections, instructors, days, hours and rooms: https://registration.boun.edu.tr/scripts/schdepsel.asp. The script reads one page per department. One tricky part is that the hours are written without separators. For example, a class on Monday, Monday and Tuesday at slots 11, 12 and 13 shows up as "MMT" and "111213". The script tries every way of splitting the numbers and picks the one that makes sense.

**Empty classrooms.** A room counts as empty when no class is scheduled in it at that hour. Club events, make-up classes and locked doors are not in any official data, so the site cannot know about them. During finals, regular classes are over, so the site stops using the weekly schedule and uses the final exam schedule instead (https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx). To know when classes start and end, it reads the academic calendar: classes are on from "start of classes" until "last day of classes", and holidays are skipped. This switch happens automatically every semester.

**Prerequisites.** The registration site has a prerequisite checker that returns the whole table at once: https://registration.bogazici.edu.tr/requisiteframe.htm. When several courses are listed, you need all of them. When "OR" is written, you need only one. Course pages show both a course's prerequisites and the courses it unlocks.

**Instructor history.** The same registration schedule page also keeps old semesters, so the script went back to fall 2019–20 and read every department in every semester. The same person is sometimes written in different ways, for example "UĞUR AKDOĞAN" in one semester and "MUSTAFA UĞUR AKDOĞAN" in another. The script merges two names only when the last names match and one set of first names fits inside the other, and only when there is exactly one possible match. A looser rule merged different people, so I kept it strict. Names are shown as normal first and last names, so "FATİH F.YILMAZ" becomes "Fatih Yılmaz". Past semesters never change, so they are only scanned once.

**Course descriptions and curricula.** Each department's page on bogazici.edu.tr has a "Course Descriptions" section and a semester-by-semester curriculum: https://bogazici.edu.tr/tr/pages/lisans-programlari/301 and https://bogazici.edu.tr/tr/pages/lisansustu-programlari/302. The script reads both. Some departments write their codes in mixed case ("ChE 110"), which the reader handles. Some units, such as the Faculty of Law, publish only course names, so those courses have no description. The descriptions appear on course pages, and the curricula feed the "add your department's semester" option in the GPA calculator.

**Academic calendar.** Every event on https://akademiktakvim.bogazici.edu.tr is read with its title, start and end dates and type, and shown as a monthly calendar.

**Announcements.** The site reads the announcement lists of bogazici.edu.tr and of the Registrar's Office, International Relations, SKS, Dormitories, YADYOK, Library, IT, Medical Center and Sports. It keeps only the title, date and link of each one, and it keeps the last 60 announcements from each office, so the search on the calendar page can reach back in time.

**ÇAP, minor and internal transfer.** The script searches the university announcements for double major, minor and transfer news (https://bogazici.edu.tr/tr/announcements) and picks up the official PDFs and application dates. For the quota and requirements PDFs, it goes one step further: it turns each PDF into text and rebuilds the table inside it, so the site can show program-by-program tables with quotas, GPA requirements and contacts. A PDF is read only once. If a PDF can't be read, the old table stays. An older table from https://adaylar.bogazici.edu.tr is kept as a backup for internal transfers.

**Shuttle times.** The shuttle site, https://mekik.bogazici.edu.tr, lists every route with its stops and departure times. Some routes say things like "every 5 minutes between 08:30 and 19:00", so the site expands those into real times and calculates the next departure using Istanbul time.

**Instructor offices and e-mails.** The university publishes an office number on only about one in eight staff profiles, so offices come from three places. The staff profiles on bogazici.edu.tr are read every month. A hand-checked list comes next. The syllabi instructors upload are the third source: many contain a line like "Office: KB 331", and these are turned into the site's building codes ("Washburn Hall, 501" becomes İB 501). A syllabus office is only used when a building code and a room number can be recognised, and only for instructors who have no office from the first two sources. E-mails come from department pages and https://avesis.bogazici.edu.tr. An e-mail is only added when the name clearly matches, and this list is updated by hand.

**Past exams and notes.** Bounot (https://www.bounot.com) allows automated reading, so new notes are picked up every day. NoteKnock (https://noteknock.com.tr) does not allow bots, so its list was collected by hand and is not refreshed automatically. Only the title, course code and link are kept. A note is linked to its course, and also to any other course whose code appears in its title.

**Other links.** Syllabi are links to the files instructors uploaded on registration. Boğaziçi Çim (https://bogazicicim.com) is only linked from course and instructor names. No data is taken from it.

## How some of the features work

**Course search.** The fall and spring catalogs are searched together, and every course is tagged with the semesters it is offered in. If you open a course that is not offered in the semester you selected, the site switches to the semester that has it.

**Quotas.** Every section on course pages and in the planner links to its quota page on registration, which shows the classroom capacity, department and class quotas and the current enrollment. Quotas change by the minute, so the site links to the live page instead of copying it. Registration removes these pages after the semester ends, but the link is kept anyway.

**Course planner.** Plans are saved in your own browser, separately for each semester. Class times are shown with the classroom and the campus. The time filter has three modes: courses that touch the hours you selected, courses that fit completely inside them, and courses that avoid them. The draft generator tries every combination of sections, LABs and P.S.s for your starred courses, throws away the ones with clashes, and ranks the rest by the fewest days on campus and the fewest gaps. Every class gets a campus label from its building. When two classes are back to back on different campuses, the planner warns you. South and North Campus count as "tight but walkable", and anything else counts as "very hard to make in ten minutes".

**GPA calculator.** Everything happens in your browser. When you paste the Academic Records page from OBİKAS, the calculator finds each semester and each course line by itself. If you upload a screenshot instead, the text is read on your device with an open-source reading tool (Tesseract.js) that only downloads when you use it. The rules follow the university's undergraduate regulation. For a repeated course, only the last grade counts. A P (pass) grade adds to your completed credits but not to your average. Honor (3.00–3.49) and high honor (3.50 and above) are based on your overall GPA. Courses that have no grade yet belong to the semester in progress, so they are moved into the "this semester" card with a grade picker, where you choose the grade you expect. The grey example in the box uses made-up grades, so nobody's real transcript is ever shown.

**Calendar search.** On the calendar page, the top search bar looks through all saved announcements and the whole academic calendar. Every word you type has to appear in the title. Turkish letters are matched loosely, so "kayit" also finds "kayıt". Upcoming calendar events come first.

## Running it yourself

You need Python 3.8 or newer. The script only uses Python's standard library, with one exception: reading the quota PDFs needs `pdfplumber`. Without it, everything else still works.

First run the built-in tests. They don't use the internet:

```bash
python3 boun_refresh.py --test
```

Then update the site's data in place:

```bash
python3 boun_refresh.py index.html
```

The script leaves a backup of the old file as `index.html.bak`. A few useful options:

- `--only-news` updates only the announcements and the ÇAP, minor and transfer data.
- `--syllabus` also collects syllabus links, descriptions and curricula. This takes a few minutes.
- `--term 2027/2028-1` collects a specific semester. The ending is 1 for fall, 2 for spring and 3 for summer.
- `--exchange <file>` replaces the Erasmus/Exchange guide with a new version.

If a semester has not been published yet and has no class hours, the script does not overwrite the existing data.

## If something breaks

Most problems come from a school page changing its layout.

- If the empty classroom page shows zero rooms, the semester is probably wrong or not published yet.
- If hours or rooms look shifted, a column was probably added to the registration schedule.
- If a room shows up under "Other", it is in a new building that the site doesn't know yet.
- If the calendar or the announcements are empty, the calendar or announcement page probably changed its layout.

If you spot something like this, please open an issue on GitHub. That is the fastest way for me to find out.

## Thanks

- The course planner started from Ömer Faruk Fidan's "Ders Planlayıcı" draft. I added the daily data, the draft generator, the final and campus warnings, syllabi, past exams and everything else on top of it.
- The way the schedule is read, the room abbreviations and the office matching build on [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik).
- The Erasmus/Exchange stories come from [BOUN Passport](https://www.bounpassport.com) and are summarized in my own words.
