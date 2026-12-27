# Class Timetable Builder

**Timetable builder & clash finder for weekend and online/offline classes.**

Free, open source, and privacy-first: it runs entirely in your browser,
works offline, needs no account and no server, and your timetable data
never leaves your device.

Built for the real weekend-class pattern many institutes run:

- **Saturday:** online classes — some teachers teach from a **studio**,
  some from their **own laptop**.
- **Sunday:** offline classes in halls, classrooms and labs, each with a
  **venue code**.
- The **same teachers** appear in both, so teacher clashes, venue clashes
  and daily workload all have to be checked together.

> **Dummy data only.** Class Timetable Builder ships with sample data
> ("Demo Institute", "Teacher A", "Hall-1", subject codes like `COM101`).
> No real institution, teacher or venue names are included. Every user
> enters their own institution, teachers, venues and classes.

## Simple 4-step flow (for a teacher using it first time)

The top of the page is a 4-step flow with plain English + Roman Punjabi
labels, designed so you can share the link with a teacher and they can
make the timetable without training:

1. **Data upload karo** — upload Teachers, Classes, Venues (and even the
   full Lectures list) from an Excel file. Templates are downloadable.
2. **Class chuno, lecture pao** — pick a day and a class, then fill
   Lecture 1, Lecture 2, … with time, subject, teacher and venue.
   Teacher/venue dropdowns show **Free** or **Busy (class)** for that slot.
3. **Clash check karo** — teacher/venue/class clashes are listed live.
4. **Print / Save karo** — print the day's timetable; everything
   auto-saves in the browser database.

## Excel upload

- Buttons for **Teachers, Classes, Venues and Lectures**, accepting
  **.xlsx and .csv**, parsed fully in the browser (no library, no upload
  to any server). Download a template, fill it in Excel, save, upload.
- Flexible column names (case-insensitive): e.g. Teachers accept
  `Name`, `Alias`/`Short Name`, `Department`/`Faculty`; Lectures accept
  `Day, Class, Subject Code, Subject Name, Teacher, Venue, Mode, Start,
  End` with times like `9:15`, `09:15`, `1:30 PM` and modes like
  `Offline`, `Studio`, `Laptop`.
- Import **merges**: same teacher/class/venue updates instead of
  duplicating, new ones are added, and a lectures file auto-creates any
  missing class/teacher/venue. Existing data is never wiped. The result
  message says how many were added/updated/skipped and why.
- XLSX reading supports the first worksheet, shared/inline strings and
  stored/deflated entries. Very old browsers without
  `DecompressionStream` get a clear message to save as CSV instead.

## Lecture-wise entry & venue rotation

- **Lecture-wise entry:** select Day + Class; lectures appear in time
  order with start/end, subject code/name, teacher, venue and mode.
  "+ Lecture add karo" adds the next slot (previous end + 5 minutes,
  1 hour). Every change auto-saves and re-checks clashes.
- **Free Venue / Rotation:** venues are often fewer than classes, so
  classes rotate into rooms as slots free up. Pick a day and lecture
  time to see free venues, busy venues (with the class in them),
  **classes with no room in that slot**, and free teachers — then use
  the quick form to put a room-less class into a free venue in one
  click. A rotation overview table (time slots × venues, FREE cells
  highlighted) shows the gaps for the whole day.

## Features

- **Timetable grid** — pick a day; rows are classes, columns are the time
  slots used that day. Each cell shows subject code, teacher alias and
  venue/mode. Clash cells are highlighted.
- **Lectures list** — add, edit, duplicate and delete lectures
  (day, class, subject code/name, teacher, venue, mode, start/end,
  combined group, elective group, notes).
- **Three modes** — `Offline (in venue)`, `Online — from studio`,
  `Online — teacher's laptop` (venue optional only for laptop classes).
- **Combined classes** — give entries the same *combined group* when two
  or more classes are taught together by one teacher in one venue.
- **Elective splits** — give entries the same *elective group* when one
  class splits into elective subjects at the same time.
- **Live clash report** — errors and warnings with plain-language
  messages naming the day, time, class, teacher and venue.
- **Teacher workload** — per-teacher counts by mode (offline / studio /
  laptop) and total, for the selected day and the whole week. Combined
  classes count once.
- **Teachers / Venues / Classes** — manage teachers (name, alias, department, max classes
  per day), venues (code, name, type) and classes. A teacher/venue/class
  still used by entries cannot be deleted.
- **Database** — everything auto-saves in the browser's IndexedDB
  database (`class-timetable-builder`) on every change, with a "Saved" indicator.
  If IndexedDB is unavailable it falls back to `localStorage`.
- **Backup & export** — export/import a JSON backup (validated on
  import), export lectures as CSV, reset to dummy data, or clear all data.
- **Print view** — prints the institution/title/dates heading, the grid
  for the selected day, teacher alias list, venue list and notes
  (A4 landscape).
- **Responsive & accessible** — labelled forms, keyboard-usable controls,
  works on phone and desktop. No external fonts, CDNs or network calls.

## How to use

1. Open `index.html` in a browser (or serve the folder with any static
   host, e.g. GitHub Pages). No build step.
2. **Step 1:** download the templates, fill your Teachers, Classes and
   Venues in Excel, and upload the files (or upload a full Lectures
   file). In **Settings**, enter your institution name, title, session
   and dates.
3. **Step 2:** pick a day and class and add lectures one by one,
   choosing teacher and venue (Free/Busy is shown). Use
   **Free Venue / Rotation** when a class has no room in a slot.
4. **Step 3:** check the clash list and fix anything red.
5. **Step 4:** print the day, and download a JSON backup regularly to
   move your timetable to another computer.

To start from a blank slate instead of the dummy data, use
**Saara data clear karo** (clear all data) in Settings.

## Clash rules

Overlap means `start < otherEnd && otherStart < end`. Touching slots
(one ends 10:15, the next starts 10:15) do **not** clash.

**Errors**

- **Teacher clash** — same teacher, same day, overlapping times
  (unless both entries share a combined group).
- **Venue clash** — same venue, same day, overlapping times
  (unless combined). Online-laptop classes never venue-clash.
- **Class clash** — same class, same day, overlapping times
  (unless combined, or both share an elective group).
- **Missing teacher**, **missing venue** for offline/online-studio
  classes, and **end time not after start time**.

**Warnings**

- **Teacher overload** — more classes in a day than the teacher's limit
  (or the default in Settings). Combined classes count once.
- **Tight changeover** — under 15 minutes between a teacher's consecutive
  classes with a venue or mode change (travel/setup risk).
- **Subject repeated** — same class and subject code more than once on
  the same day (non-overlapping).

The rules live in [`clash.js`](clash.js) as pure logic and are covered by
tests in [`tests/clash.test.js`](tests/clash.test.js):

```sh
node --test
```

## Database & privacy

- All data is stored **locally in your browser** (IndexedDB database
  `class-timetable-builder`, key `state`; `localStorage` fallback).
- Nothing is uploaded, tracked or sent anywhere. The app makes **no
  network requests** and has **no external dependencies**.
- Because data is per-browser/per-device, use the JSON backup to move or
  safeguard your timetable. Clearing browser site data deletes it.
- Never commit real timetable backups (with real teacher/student details)
  to a public repository. `.gitignore` already ignores backup files.

## Project structure

```
index.html          Page structure (simple 4-step flow)
styles.css          Styles, including print stylesheet
app.js              App logic, dummy seed data, IndexedDB storage
clash.js            Pure clash-detection logic (browser + Node)
import.js           Excel/CSV parsing + import matching (browser + Node)
tests/              Node built-in test-runner tests (clash + import)
```

## Roadmap

- Copy a whole day / week to new dates
- Teacher-wise and venue-wise printable views
- Subject master list with default teacher suggestions
- Optional PWA install for offline use on phones

## Contributing

Issues and pull requests are welcome. Please:

- Use **dummy data only** in issues, screenshots and tests — never real
  institution, teacher or student details.
- Run `node --test` before submitting; add tests for new clash rules.
- Keep the app dependency-free and offline-capable.

## Licence

MIT — see [LICENSE](LICENSE).
