# BOUN Intelligence

https://bounintelligence.github.io

An open-source all-in-one toolkit for Boğaziçi University students, built by Ömer Cem Batırel.

This site is not official and is not affiliated with Boğaziçi University. For important issues, please double-check https://registration.bogazici.edu.tr (OBİKAS) and the official Boğaziçi announcement pages.

## Why I built this

I was using many different tools at school, and I wanted to bring them together in one open-source site that everyone can use. Seeing every source for course selection in one place was hard, and so was finding an empty classroom. Researching Erasmus and Exchange schools took a long time. Following announcements was hard too, because every office has its own page. I wanted to gather all of this in one place.

## What's inside

**Empty Classrooms.** You pick a day, and the site lists the rooms that are free, with the time each room fills up next. You can filter by campus and hours.

**Classrooms.** You can search by room and see the room's weekly class schedule.

**Instructors.** You can see instructors' weekly schedules, their e-mail and office. I also added relevant links, such as their Boğaziçi Çim page.

**Courses.** You can see a short description of each course, its prerequisites and co-requisites, and its sections. You can also see who taught the course in each past semester. If past exams or notes for the course were shared on https://www.bounot.com or https://noteknock.com.tr, I tried to link them as well.

**Course Planner.** I kept going back and forth between Course List Planner, the Search Course page and BOUN Course Planner (https://kilicbaran.github.io/boun-course-planner/). I wanted to add filters to the course list, so that I could filter it easily and find suitable courses quickly. I also wanted to bring scattered information together in one place: the syllabus, the course quota, the prerequisites, the required courses and where the class is held. I think it really speeds up finding courses and putting together different plan drafts, and I think it is the heart of this site.

**GPA Calculator.** The GPA calculator on registration works very badly while final grades come in. Grades are uploaded late, and a course can still count as an F for a day even after its grade is entered. This is a simple GPA calculator. You paste the Academic Records page from registration, and you can see your GPA for past semesters, this semester and next semester by changing different grades. Ready-made department and semester curricula are included too.

**Shuttle Times.** Pick the campus you are at and where you are going, and you quickly see the times of that shuttle.

**Meals.** The campus app already shows the meals, but I wanted them on the site too for quick access. You can see the meals served on different days.

**Calendar and Announcements.** An interface that regularly pulls the school's different announcement pages and lets you filter and search them.

**ÇAP, Minor and Internal Transfer.** The announcements and requirements for double majors (ÇAP), minors (yan dal) and internal transfers (yatay geçiş). I also added the direct phone numbers and e-mail addresses of the people you can contact.

**Erasmus/Exchange.** International Office announcements and the school's Exchange and Erasmus partner schools, with filters. For each school I tried to add its QS and Times Higher Education world rankings, its quota, how many students went there in past years and with what scores, the cost of living, scholarship and housing information, and any extra language requirements. I also summarized the stories on https://www.bounpassport.com for the schools that have one and added them to the site.

## Keeping it up to date and how it works

A Python script runs on GitHub Actions and pulls the relevant information. You can find how it works in [how-it-works.md](how-it-works.md).

## Data sources

I've pulled the data from public pages. Files such as notes and PDFs are linked, so they take you to the other site.

- Course schedule, rooms, sections and the instructor history: https://registration.boun.edu.tr/scripts/schdepsel.asp
- List of semesters: https://registration.bogazici.edu.tr/buis/general/schedule.aspx
- Final exam schedule: https://registration.bogazici.edu.tr/buis/general/coursefinalprogram.aspx
- Prerequisites: https://registration.bogazici.edu.tr/requisiteframe.htm
- Syllabi: the course description ("Desc.") pages on https://registration.boun.edu.tr
- HSS course lists: https://registration.bogazici.edu.tr/buis/Login.aspx
- Course descriptions and department curricula: https://bogazici.edu.tr/tr/pages/lisans-programlari/301 and https://bogazici.edu.tr/tr/pages/lisansustu-programlari/302
- Academic calendar: https://akademiktakvim.bogazici.edu.tr
- Announcements:
  - https://bogazici.edu.tr/tr/announcements
  - https://oidb.bogazici.edu.tr/tr/announcements
  - https://intl.bogazici.edu.tr/en/announcements
  - https://sks.bogazici.edu.tr/tr/announcements
  - https://yurtlar.bogazici.edu.tr/tr/announcements
  - https://yadyok.bogazici.edu.tr/tr/announcements
  - https://library.bogazici.edu.tr/tr/announcements
  - https://bilgiislem.bogazici.edu.tr/tr/announcements
  - https://mediko.bogazici.edu.tr/tr/announcements
  - https://sporsube.bogazici.edu.tr/tr/announcements
- ÇAP, minor and internal transfer: https://bogazici.edu.tr/tr/announcements and https://adaylar.bogazici.edu.tr
- Shuttle times: https://mekik.bogazici.edu.tr
- Meals and cafeteria hours: https://yemekhane.bogazici.edu.tr
- Instructor e-mails and offices: department pages, https://avesis.bogazici.edu.tr, the bogazici.edu.tr staff pages and the syllabi on registration
- Past exams and notes: https://www.bounot.com and https://noteknock.com.tr
- Erasmus/Exchange partner lists: https://intl.bogazici.edu.tr
- University rankings: https://www.topuniversities.com/world-university-rankings and https://www.timeshighereducation.com/world-university-rankings
- Cost of living: https://livingcost.org and https://www.numbeo.com/cost-of-living/
- Erasmus/Exchange stories: https://www.bounpassport.com
- Instructor and course reviews: https://bogazicicim.com (only linked)

## Removal requests

On the site, I especially tried to link to note sites and past exam sites instead of copying them. Some of these sites have memberships or paid notes, and I did not want to bring their PDFs and details onto this site, especially from sites with a membership system. I understand the owners of these sites. That is why I only link to them: when you click, the note opens on their own site, whether it is a paid note or something only the school's students can access. But if you would like something removed, let me know on [GitHub Issues](https://github.com/bounintelligence/bounintelligence.github.io/issues), and I will try to remove it as soon as possible.

## Thanks

- I would like to thank Ömer Faruk Fidan for the "Ders Planlayıcı" draft that the course planner started from.
- I built the empty classroom search on top of [verusferro/bos-derslik](https://github.com/verusferro/bos-derslik).
- I would like to thank Muhammed Polat for [BOUN Passport](https://www.bounpassport.com), where the Erasmus/Exchange stories come from.
