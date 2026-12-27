"use strict";

/* Class Timetable Builder — app logic.
 * Data is stored locally in IndexedDB (database "class-timetable-builder"),
 * with a localStorage fallback. Nothing leaves the browser.
 * Shipped seed data is dummy only; every user enters their own data.
 */

const DAYS = window.TimetableClash.DAYS;
const MODE_LABELS = {
  "offline": "Offline",
  "online-studio": "Online (Studio)",
  "online-laptop": "Online (Laptop)"
};

/* ---------------- Dummy seed data (no real names) ---------------- */

function seedState() {
  const teachers = [
    { id: "t-a", name: "Teacher A", alias: "TA", department: "Commerce", maxPerDay: 4 },
    { id: "t-b", name: "Teacher B", alias: "TB", department: "Commerce", maxPerDay: 4 },
    { id: "t-c", name: "Teacher C", alias: "TC", department: "Computer Science", maxPerDay: 4 },
    { id: "t-d", name: "Teacher D", alias: "TD", department: "Computer Science", maxPerDay: 4 },
    { id: "t-e", name: "Teacher E", alias: "TE", department: "English", maxPerDay: 4 },
    { id: "t-f", name: "Teacher F", alias: "TF", department: "Punjabi", maxPerDay: 4 },
    { id: "t-g", name: "Teacher G", alias: "TG", department: "Commerce", maxPerDay: 4 },
    { id: "t-h", name: "Teacher H", alias: "TH", department: "Computer Science", maxPerDay: 4 }
  ];
  const venues = [
    { id: "v-hall1", code: "Hall-1", name: "Main Hall 1", type: "hall" },
    { id: "v-hall2", code: "Hall-2", name: "Main Hall 2", type: "hall" },
    { id: "v-room201", code: "Room-201", name: "Classroom 201", type: "classroom" },
    { id: "v-room202", code: "Room-202", name: "Classroom 202", type: "classroom" },
    { id: "v-lab1", code: "Computer Lab-1", name: "Computer Laboratory 1", type: "lab" },
    { id: "v-studio1", code: "Studio-1", name: "Recording Studio 1", type: "studio" },
    { id: "v-studio2", code: "Studio-2", name: "Recording Studio 2", type: "studio" }
  ];
  const classes = [
    { id: "c-bcom", name: "B.Com Sem 1" },
    { id: "c-bca", name: "BCA Sem 1" },
    { id: "c-mba", name: "MBA Sem 1" },
    { id: "c-mca", name: "MCA Sem 1" },
    { id: "c-ba", name: "BA Sem 1" },
    { id: "c-maeng", name: "MA English Sem 1" }
  ];
  let n = 0;
  const e = (day, classId, subjectCode, subjectName, teacherId, venueId, mode, start, end, extra) =>
    Object.assign(
      {
        id: "seed-" + (++n), day, classId, subjectCode, subjectName,
        teacherId, venueId, mode, start, end,
        combinedGroup: "", electiveGroup: "", notes: ""
      },
      extra || {}
    );

  const entries = [
    /* Saturday — online from studio / laptop */
    e("Saturday", "c-bcom", "COM101", "Financial Accounting", "t-a", "v-studio1", "online-studio", "09:10", "10:10"),
    e("Saturday", "c-bca", "CS101", "Programming Fundamentals", "t-c", "v-studio2", "online-studio", "09:10", "10:10"),
    e("Saturday", "c-ba", "PUN101", "Punjabi Literature", "t-f", "", "online-laptop", "09:10", "10:10"),
    e("Saturday", "c-mba", "COM201", "Marketing Management", "t-b", "v-studio1", "online-studio", "10:15", "11:15"),
    e("Saturday", "c-mca", "CS201", "Data Structures", "t-d", "v-studio2", "online-studio", "10:15", "11:15"),
    e("Saturday", "c-maeng", "ENG201", "British Poetry", "t-e", "", "online-laptop", "10:15", "11:15"),
    e("Saturday", "c-bcom", "COM102", "Business Law", "t-g", "v-studio1", "online-studio", "11:20", "12:20"),
    e("Saturday", "c-bca", "CS102", "Computer Fundamentals", "t-h", "v-studio2", "online-studio", "11:20", "12:20"),
    e("Saturday", "c-ba", "ENG102", "English Communication", "t-e", "", "online-laptop", "11:20", "12:20"),

    /* Sunday — offline in venues */
    e("Sunday", "c-bcom", "COM103", "Micro Economics", "t-a", "v-hall1", "offline", "09:15", "10:15"),
    e("Sunday", "c-bca", "CS103", "Digital Logic", "t-c", "v-lab1", "offline", "09:15", "10:15"),
    e("Sunday", "c-ba", "ENG103", "English Literature", "t-e", "v-room201", "offline", "09:15", "10:15"),
    e("Sunday", "c-mba", "COM203", "Human Resource Management", "t-b", "v-hall1", "offline", "10:15", "11:15"),
    e("Sunday", "c-mca", "CS203", "Database Systems", "t-d", "v-lab1", "offline", "10:15", "11:15"),
    e("Sunday", "c-maeng", "ENG203", "Modern Drama", "t-e", "v-room201", "offline", "10:15", "11:15"),
    /* Combined class: two classes together, same teacher/subject/venue/time */
    e("Sunday", "c-ba", "ENG204", "Academic Writing", "t-e", "v-hall2", "offline", "11:30", "12:30",
      { combinedGroup: "COMB-ENG-1", notes: "Combined class example" }),
    e("Sunday", "c-maeng", "ENG204", "Academic Writing", "t-e", "v-hall2", "offline", "11:30", "12:30",
      { combinedGroup: "COMB-ENG-1", notes: "Combined class example" }),
    e("Sunday", "c-bcom", "COM104", "Business Statistics", "t-g", "v-room202", "offline", "11:30", "12:30"),
    e("Sunday", "c-bca", "CS104", "Web Basics", "t-h", "v-lab1", "offline", "11:30", "12:30"),
    /* Elective split: one class, two subjects at the same time */
    e("Sunday", "c-bcom", "COM105", "E-Commerce (Elective)", "t-a", "v-room201", "offline", "12:30", "13:30",
      { electiveGroup: "ELE-BCOM-1", notes: "Elective split example" }),
    e("Sunday", "c-bcom", "COM106", "Banking (Elective)", "t-b", "v-room202", "offline", "12:30", "13:30",
      { electiveGroup: "ELE-BCOM-1", notes: "Elective split example" }),
    e("Sunday", "c-mca", "CS204", "Operating Systems", "t-d", "v-lab1", "offline", "12:30", "13:30"),
    e("Sunday", "c-bca", "CS105", "Programming Practice", "t-c", "v-room202", "offline", "13:30", "14:30"),
    e("Sunday", "c-mca", "CS205", "Software Engineering", "t-d", "v-lab1", "offline", "13:30", "14:30"),
    e("Sunday", "c-ba", "PUN102", "Punjabi Grammar", "t-f", "v-room201", "offline", "13:30", "14:30")
  ];

  return {
    settings: {
      institutionName: "Demo Institute",
      title: "Weekend PCP Timetable (Dummy Data)",
      session: "2026-27",
      datesText: "Saturdays (online) and Sundays (offline)",
      reportingTime: "Teachers are requested to report 15 minutes before their first class.",
      notes: "Eh dummy sample data hai. Step 1 vich apne Teachers, Classes te Venues Excel ton upload karo, fer Step 2 vich lectures pao.",
      maxClassesPerTeacherPerDay: 4
    },
    teachers, venues, classes, entries
  };
}

function emptyState() {
  return {
    settings: {
      institutionName: "", title: "", session: "", datesText: "",
      reportingTime: "", notes: "", maxClassesPerTeacherPerDay: 4
    },
    teachers: [], venues: [], classes: [], entries: []
  };
}

/* ---------------- Storage: IndexedDB with localStorage fallback ---------------- */

const DB_NAME = "class-timetable-builder";
const DB_STORE = "kv";
const DB_KEY = "state";
const LS_KEY = "class-timetable-builder-state";
let storageMode = "indexeddb";

function idbOpen() {
  return new Promise((resolve, reject) => {
    if (!("indexedDB" in window)) { reject(new Error("IndexedDB unavailable")); return; }
    const request = indexedDB.open(DB_NAME, 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(DB_STORE)) {
        request.result.createObjectStore(DB_STORE);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function storageLoad() {
  try {
    const db = await idbOpen();
    const value = await new Promise((resolve, reject) => {
      const tx = db.transaction(DB_STORE, "readonly");
      const req = tx.objectStore(DB_STORE).get(DB_KEY);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    db.close();
    return value || null;
  } catch (err) {
    storageMode = "localstorage";
    try {
      const raw = localStorage.getItem(LS_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (e) {
      return null;
    }
  }
}

async function storageSave(state) {
  if (storageMode === "indexeddb") {
    try {
      const db = await idbOpen();
      await new Promise((resolve, reject) => {
        const tx = db.transaction(DB_STORE, "readwrite");
        tx.objectStore(DB_STORE).put(state, DB_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => reject(tx.error);
      });
      db.close();
      return;
    } catch (err) {
      storageMode = "localstorage";
    }
  }
  localStorage.setItem(LS_KEY, JSON.stringify(state));
}

/* ---------------- App state & helpers ---------------- */

let state = emptyState();
let selectedDay = "Saturday";
let lectureClassId = "";
let rotationDay = "Saturday";
let rotationStart = "09:15";
let rotationEnd = "10:15";
let clashResult = { errors: [], warnings: [] };

const $ = (id) => document.getElementById(id);
const esc = (value) =>
  String(value == null ? "" : value)
    .replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#39;");
const uid = (prefix) =>
  prefix + "-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8);
const byId = (list, id) => (list || []).find((item) => item.id === id) || null;
const teacherOf = (entry) => byId(state.teachers, entry.teacherId);
const venueOf = (entry) => byId(state.venues, entry.venueId);
const classOf = (entry) => byId(state.classes, entry.classId);

function modeVenueText(entry) {
  if (entry.mode === "online-laptop") return MODE_LABELS[entry.mode];
  const venue = venueOf(entry);
  return (venue ? venue.code : "No venue") + " · " + MODE_LABELS[entry.mode];
}

function setSaveIndicator(text) {
  $("saveIndicator").textContent = text;
}

let saveTimer = null;
function persist() {
  setSaveIndicator("Saving…");
  clearTimeout(saveTimer);
  saveTimer = setTimeout(async () => {
    try {
      await storageSave(state);
      const now = new Date();
      const hh = String(now.getHours()).padStart(2, "0");
      const mm = String(now.getMinutes()).padStart(2, "0");
      setSaveIndicator(
        "Saved " + hh + ":" + mm +
        (storageMode === "localstorage" ? " (browser storage)" : " (database)")
      );
    } catch (err) {
      setSaveIndicator("Save failed — export a backup");
    }
  }, 150);
}

function update(mutator) {
  mutator();
  clashResult = window.TimetableClash.detectClashes(state);
  renderAll();
  persist();
}

/* ---------------- Rendering ---------------- */

function renderAll() {
  renderDataCounts();
  renderLectureEntry();
  renderRotation();
  renderPrintHeader();
  renderDaySelector();
  renderGrid();
  renderReport();
  renderEntryFormOptions();
  renderEntriesTable();
  renderMasters();
  renderWorkload();
  renderPrintLists();
  renderClashSummary();
}

function renderClashSummary() {
  const el = $("clashSummary");
  const e = clashResult.errors.length;
  const w = clashResult.warnings.length;
  if (e > 0) {
    el.textContent = e + " clash error(s), " + w + " warning(s)";
    el.className = "clash-summary has-errors";
  } else if (w > 0) {
    el.textContent = "No clashes · " + w + " warning(s)";
    el.className = "clash-summary";
  } else {
    el.textContent = "No clashes";
    el.className = "clash-summary ok";
  }
}

function renderPrintHeader() {
  const s = state.settings || {};
  $("printInstitution").textContent = s.institutionName || "Timetable";
  $("printTitle").textContent = s.title || "";
  const meta = [s.session, s.datesText, s.reportingTime].filter(Boolean).join("  ·  ");
  $("printMeta").textContent = meta;
}

function renderDaySelector() {
  const wrap = $("daySelector");
  wrap.innerHTML = DAYS.map((day) => {
    const count = state.entries.filter((entry) => entry.day === day).length;
    return (
      '<button type="button" class="day-btn" data-day="' + esc(day) + '" aria-pressed="' +
      (day === selectedDay) + '">' + esc(day) +
      ' <span class="count">(' + count + ")</span></button>"
    );
  }).join("");
  wrap.querySelectorAll(".day-btn").forEach((btn) => {
    btn.addEventListener("click", () => {
      selectedDay = btn.dataset.day;
      rotationDay = selectedDay;
      $("entryDay").value = selectedDay;
      renderAll();
    });
  });
}

function clashEntrySets() {
  const errorIds = new Set();
  const warningIds = new Set();
  clashResult.errors.forEach((item) => item.entryIds.forEach((id) => errorIds.add(id)));
  clashResult.warnings.forEach((item) => item.entryIds.forEach((id) => warningIds.add(id)));
  return { errorIds, warningIds };
}

function renderGrid() {
  $("gridDayHeading").textContent = selectedDay;
  const table = $("gridTable");
  const dayEntries = state.entries.filter((entry) => entry.day === selectedDay);
  const slots = [];
  const slotKeys = new Set();
  dayEntries
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
    .forEach((entry) => {
      const key = entry.start + "-" + entry.end;
      if (!slotKeys.has(key)) {
        slotKeys.add(key);
        slots.push({ start: entry.start, end: entry.end, key });
      }
    });

  if (state.classes.length === 0 || slots.length === 0) {
    table.querySelector("thead").innerHTML = "";
    table.querySelector("tbody").innerHTML =
      '<tr><td class="empty-cell">No lectures on ' + esc(selectedDay) +
      " yet. Step 2 vich class chuno te lecture add karo.</td></tr>";
    return;
  }

  const { errorIds, warningIds } = clashEntrySets();
  table.querySelector("thead").innerHTML =
    "<tr><th scope=\"col\" class=\"class-col\">Class</th>" +
    slots.map((slot) => "<th scope=\"col\">" + esc(slot.start) + "–" + esc(slot.end) + "</th>").join("") +
    "</tr>";

  table.querySelector("tbody").innerHTML = state.classes.map((cls) => {
    const cells = slots.map((slot) => {
      const cellEntries = dayEntries.filter(
        (entry) => entry.classId === cls.id && entry.start === slot.start && entry.end === slot.end
      );
      if (cellEntries.length === 0) return '<td class="grid-cell empty-cell">—</td>';
      const hasError = cellEntries.some((entry) => errorIds.has(entry.id));
      const hasWarning = !hasError && cellEntries.some((entry) => warningIds.has(entry.id));
      const clsName = "grid-cell" + (hasError ? " cell-error" : hasWarning ? " cell-warning" : "");
      const inner = cellEntries.map((entry) => {
        const teacher = teacherOf(entry);
        return (
          '<div class="cell-entry">' +
          '<span class="cell-subject">' + esc(entry.subjectCode) + "</span>" +
          (entry.subjectName
            ? '<span class="cell-subject-name">' + esc(entry.subjectName) + "</span>" : "") +
          '<span class="cell-meta">' +
          esc(teacher ? (teacher.alias || teacher.name) : "No teacher") +
          " · " + esc(modeVenueText(entry)) + "</span>" +
          '<span class="cell-mode">' + esc(MODE_LABELS[entry.mode] || entry.mode) + "</span>" +
          "</div>"
        );
      }).join("");
      return '<td class="' + clsName + '">' + inner + "</td>";
    }).join("");
    return '<tr><th scope="row" class="class-col">' + esc(cls.name) + "</th>" + cells + "</tr>";
  }).join("");
}

function renderReport() {
  const body = $("reportBody");
  const { errors, warnings } = clashResult;
  if (errors.length === 0 && warnings.length === 0) {
    body.innerHTML = '<p class="report-ok">No clashes or warnings. This timetable is clean.</p>';
    return;
  }
  let html = "";
  if (errors.length > 0) {
    html += '<div class="report-group"><h3>Errors (' + errors.length + ')</h3>' +
      '<ul class="report-list report-errors">' +
      errors.map((item) => "<li>" + esc(item.message) + "</li>").join("") +
      "</ul></div>";
  }
  if (warnings.length > 0) {
    html += '<div class="report-group"><h3>Warnings (' + warnings.length + ')</h3>' +
      '<ul class="report-list report-warnings">' +
      warnings.map((item) => "<li>" + esc(item.message) + "</li>").join("") +
      "</ul></div>";
  }
  body.innerHTML = html;
}

function optionsHtml(items, valueFn, labelFn, placeholder) {
  let html = placeholder ? '<option value="">' + esc(placeholder) + "</option>" : "";
  html += items.map((item) =>
    '<option value="' + esc(valueFn(item)) + '">' + esc(labelFn(item)) + "</option>"
  ).join("");
  return html;
}

function renderEntryFormOptions() {
  const keep = {
    day: $("entryDay").value || selectedDay,
    classId: $("entryClass").value,
    teacherId: $("entryTeacher").value,
    venueId: $("entryVenue").value
  };
  $("entryDay").innerHTML = optionsHtml(DAYS, (d) => d, (d) => d, "");
  $("entryDay").value = DAYS.includes(keep.day) ? keep.day : selectedDay;
  $("entryClass").innerHTML =
    optionsHtml(state.classes, (c) => c.id, (c) => c.name, "Select class");
  $("entryTeacher").innerHTML = optionsHtml(
    state.teachers, (t) => t.id,
    (t) => t.name + (t.alias ? " (" + t.alias + ")" : "") + (t.department ? " — " + t.department : ""),
    "Select teacher"
  );
  $("entryVenue").innerHTML = optionsHtml(
    state.venues, (v) => v.id, (v) => v.code + (v.name ? " — " + v.name : ""), "No venue"
  );
  if (keep.classId) $("entryClass").value = keep.classId;
  if (keep.teacherId) $("entryTeacher").value = keep.teacherId;
  if (keep.venueId) $("entryVenue").value = keep.venueId;
  updateVenueRequirement();
}

function updateVenueRequirement() {
  const mode = $("entryMode").value;
  const venueSelect = $("entryVenue");
  const required = mode !== "online-laptop";
  venueSelect.required = required;
  venueSelect.disabled = !required;
  if (!required) venueSelect.value = "";
  $("venueHint").textContent = required
    ? "Required for offline and online-studio classes."
    : "Not needed: the teacher teaches online from their own laptop.";
}

function renderEntriesTable() {
  $("entriesListHeading").textContent = "Lectures — " + selectedDay;
  const { errorIds } = clashEntrySets();
  const rows = state.entries
    .filter((entry) => entry.day === selectedDay)
    .slice()
    .sort((a, b) =>
      a.start.localeCompare(b.start) ||
      String(classOf(a)?.name || "").localeCompare(String(classOf(b)?.name || ""))
    );
  const tbody = $("entriesTable").querySelector("tbody");
  if (rows.length === 0) {
    tbody.innerHTML = '<tr><td colspan="7" class="empty-cell">No lectures on ' +
      esc(selectedDay) + ".</td></tr>";
    return;
  }
  tbody.innerHTML = rows.map((entry) => {
    const teacher = teacherOf(entry);
    const cls = classOf(entry);
    const groups = [
      entry.combinedGroup ? "Combined: " + entry.combinedGroup : "",
      entry.electiveGroup ? "Elective: " + entry.electiveGroup : ""
    ].filter(Boolean).join("; ");
    return (
      '<tr' + (errorIds.has(entry.id) ? ' class="row-error"' : "") + ">" +
      "<td>" + esc(entry.start) + "–" + esc(entry.end) + "</td>" +
      "<td>" + esc(cls ? cls.name : "Unknown class") + "</td>" +
      "<td><strong>" + esc(entry.subjectCode) + "</strong>" +
      (entry.subjectName ? "<br>" + esc(entry.subjectName) : "") + "</td>" +
      "<td>" + esc(teacher ? teacher.name + (teacher.alias ? " (" + teacher.alias + ")" : "") : "—") + "</td>" +
      "<td>" + esc(modeVenueText(entry)) + "</td>" +
      "<td>" + esc(groups || "—") + "</td>" +
      '<td><div class="row-actions">' +
      '<button type="button" class="btn btn-small" data-action="edit-entry" data-id="' + esc(entry.id) + '">Edit</button>' +
      '<button type="button" class="btn btn-small" data-action="duplicate-entry" data-id="' + esc(entry.id) + '">Duplicate</button>' +
      '<button type="button" class="btn btn-small btn-danger" data-action="delete-entry" data-id="' + esc(entry.id) + '">Delete</button>' +
      "</div></td></tr>"
    );
  }).join("");
}

function masterListHtml(items, mainFn, subFn, kind) {
  if (items.length === 0) return '<li><span class="master-main">None yet.</span></li>';
  return items.map((item) =>
    "<li><span class=\"master-main\">" + esc(mainFn(item)) +
    (subFn(item) ? '<span class="master-sub">' + esc(subFn(item)) + "</span>" : "") +
    '</span><span class="master-actions">' +
    '<button type="button" class="btn btn-small" data-action="edit-' + kind + '" data-id="' + esc(item.id) + '">Edit</button>' +
    '<button type="button" class="btn btn-small btn-danger" data-action="delete-' + kind + '" data-id="' + esc(item.id) + '">Delete</button>' +
    "</span></li>"
  ).join("");
}

function renderMasters() {
  $("teacherList").innerHTML = masterListHtml(
    state.teachers,
    (t) => t.name + (t.alias ? " (" + t.alias + ")" : ""),
    (t) => [t.department, t.maxPerDay > 0 ? "max " + t.maxPerDay + "/day" : ""].filter(Boolean).join(" · "),
    "teacher"
  );
  $("venueList").innerHTML = masterListHtml(
    state.venues,
    (v) => v.code,
    (v) => [v.name, v.type].filter(Boolean).join(" · "),
    "venue"
  );
  $("classList").innerHTML = masterListHtml(state.classes, (c) => c.name, () => "", "class");
}

function workloadCounts(teacherId, dayOrNull) {
  const counts = { "offline": 0, "online-studio": 0, "online-laptop": 0, total: 0 };
  const seenCombined = new Set();
  state.entries.forEach((entry) => {
    if (entry.teacherId !== teacherId) return;
    if (dayOrNull && entry.day !== dayOrNull) return;
    const group = (entry.combinedGroup || "").trim();
    if (group) {
      const key = entry.day + "|" + group + "|" + entry.start + "|" + entry.end;
      if (seenCombined.has(key)) return;
      seenCombined.add(key);
    }
    if (counts[entry.mode] !== undefined) counts[entry.mode] += 1;
    counts.total += 1;
  });
  return counts;
}

function renderWorkload() {
  $("workloadDayHead").textContent = selectedDay;
  $("workloadNote").textContent =
    "Combined classes count once per teacher. Showing " + selectedDay + " and the whole week.";
  const tbody = $("workloadTable").querySelector("tbody");
  if (state.teachers.length === 0) {
    tbody.innerHTML = '<tr><td colspan="9" class="empty-cell">No teachers yet.</td></tr>';
    return;
  }
  tbody.innerHTML = state.teachers.map((teacher) => {
    const day = workloadCounts(teacher.id, selectedDay);
    const week = workloadCounts(teacher.id, null);
    const cells = [day, week].map((c) =>
      "<td>" + c["offline"] + "</td><td>" + c["online-studio"] + "</td><td>" +
      c["online-laptop"] + "</td><td><strong>" + c.total + "</strong></td>"
    ).join("");
    return "<tr><th scope=\"row\">" +
      esc(teacher.name + (teacher.alias ? " (" + teacher.alias + ")" : "")) +
      (teacher.department ? '<span class="master-sub">' + esc(teacher.department) + "</span>" : "") +
      "</th>" + cells + "</tr>";
  }).join("");
}

function renderPrintLists() {
  $("printTeachers").innerHTML =
    "<table><thead><tr><th>Alias</th><th>Teacher</th><th>Department</th></tr></thead><tbody>" +
    state.teachers.map((t) =>
      "<tr><td>" + esc(t.alias || "") + "</td><td>" + esc(t.name) + "</td><td>" +
      esc(t.department || "") + "</td></tr>"
    ).join("") + "</tbody></table>";
  $("printVenues").innerHTML =
    "<table><thead><tr><th>Code</th><th>Venue</th><th>Type</th></tr></thead><tbody>" +
    state.venues.map((v) =>
      "<tr><td>" + esc(v.code) + "</td><td>" + esc(v.name || "") + "</td><td>" +
      esc(v.type || "") + "</td></tr>"
    ).join("") + "</tbody></table>";
  $("printNotes").textContent = (state.settings && state.settings.notes) || "";
}

function fillSettingsForm() {
  const s = state.settings || {};
  $("setInstitution").value = s.institutionName || "";
  $("setTitle").value = s.title || "";
  $("setSession").value = s.session || "";
  $("setDates").value = s.datesText || "";
  $("setReporting").value = s.reportingTime || "";
  $("setNotes").value = s.notes || "";
  $("setMaxPerDay").value = s.maxClassesPerTeacherPerDay || 0;
}

/* ---------------- Entry form & actions ---------------- */

function setEntryFormStatus(message, isError) {
  const el = $("entryFormStatus");
  el.textContent = message || "";
  el.className = "form-status" + (isError ? " error" : "");
}

function resetEntryForm(keepDay) {
  $("entryForm").reset();
  $("entryId").value = "";
  $("entryDay").value = keepDay || selectedDay;
  $("entryMode").value = "offline";
  $("entrySubmit").textContent = "Lecture add karo";
  $("entryCancel").hidden = true;
  renderEntryFormOptions();
  setEntryFormStatus("");
}

function fillEntryForm(entry) {
  $("entryId").value = entry.id;
  $("entryDay").value = entry.day;
  renderEntryFormOptions();
  $("entryClass").value = entry.classId;
  $("entrySubjectCode").value = entry.subjectCode || "";
  $("entrySubjectName").value = entry.subjectName || "";
  $("entryTeacher").value = entry.teacherId;
  $("entryMode").value = entry.mode;
  updateVenueRequirement();
  $("entryVenue").value = entry.venueId || "";
  $("entryStart").value = entry.start;
  $("entryEnd").value = entry.end;
  $("entryCombined").value = entry.combinedGroup || "";
  $("entryElective").value = entry.electiveGroup || "";
  $("entryNotes").value = entry.notes || "";
  $("entrySubmit").textContent = "Lecture save karo";
  $("entryCancel").hidden = false;
  $("entriesSection").scrollIntoView({ behavior: "smooth", block: "start" });
  $("entrySubjectCode").focus();
}

function initEntryForm() {
  $("entryMode").addEventListener("change", updateVenueRequirement);
  $("entryCancel").addEventListener("click", () => resetEntryForm());
  $("entryForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const mode = $("entryMode").value;
    const entry = {
      id: $("entryId").value || uid("entry"),
      day: $("entryDay").value,
      classId: $("entryClass").value,
      subjectCode: $("entrySubjectCode").value.trim(),
      subjectName: $("entrySubjectName").value.trim(),
      teacherId: $("entryTeacher").value,
      venueId: mode === "online-laptop" ? "" : $("entryVenue").value,
      mode,
      start: $("entryStart").value,
      end: $("entryEnd").value,
      combinedGroup: $("entryCombined").value.trim(),
      electiveGroup: $("entryElective").value.trim(),
      notes: $("entryNotes").value.trim()
    };
    if (!entry.classId) { setEntryFormStatus("Select a class first (add one under Classes if needed).", true); return; }
    if (!entry.teacherId) { setEntryFormStatus("Select a teacher first (add one under Teachers if needed).", true); return; }
    if (mode !== "online-laptop" && !entry.venueId) {
      setEntryFormStatus("Select a venue — only online-laptop classes may have no venue.", true);
      return;
    }
    if (!entry.start || !entry.end || entry.end <= entry.start) {
      setEntryFormStatus("End time must be after start time.", true);
      return;
    }
    const isEdit = Boolean($("entryId").value);
    selectedDay = entry.day;
    update(() => {
      if (isEdit) {
        const index = state.entries.findIndex((item) => item.id === entry.id);
        if (index >= 0) state.entries[index] = entry;
      } else {
        state.entries.push(entry);
      }
    });
    resetEntryForm(entry.day);
    setEntryFormStatus(isEdit ? "Lecture save ho gaya." : "Lecture add ho gaya. Step 3 vich clash check karo.");
  });
}

/* ---------------- Masters forms & actions ---------------- */

function setMasterStatus(message, isError) {
  const el = $("masterStatus");
  el.textContent = message || "";
  el.className = "form-status" + (isError ? " error" : "");
}

function usageCount(kind, id) {
  const field = kind === "teacher" ? "teacherId" : kind === "venue" ? "venueId" : "classId";
  return state.entries.filter((entry) => entry[field] === id).length;
}

function initMasterForms() {
  $("teacherForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const id = $("teacherId").value || uid("teacher");
    const teacher = {
      id,
      name: $("teacherName").value.trim(),
      alias: $("teacherAlias").value.trim(),
      department: $("teacherDepartment").value.trim(),
      maxPerDay: Math.max(0, Number($("teacherMax").value) || 0)
    };
    if (!teacher.name) return;
    update(() => {
      const index = state.teachers.findIndex((t) => t.id === id);
      if (index >= 0) state.teachers[index] = teacher; else state.teachers.push(teacher);
    });
    event.target.reset();
    $("teacherId").value = "";
    $("teacherMax").value = "0";
    $("teacherSubmit").textContent = "Add teacher";
    $("teacherCancel").hidden = true;
    setMasterStatus("Teacher saved.");
  });
  $("teacherCancel").addEventListener("click", () => {
    $("teacherForm").reset(); $("teacherId").value = ""; $("teacherMax").value = "0";
    $("teacherSubmit").textContent = "Add teacher"; $("teacherCancel").hidden = true;
  });

  $("venueForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const id = $("venueId").value || uid("venue");
    const venue = {
      id,
      code: $("venueCode").value.trim(),
      name: $("venueName").value.trim(),
      type: $("venueType").value
    };
    if (!venue.code) return;
    update(() => {
      const index = state.venues.findIndex((v) => v.id === id);
      if (index >= 0) state.venues[index] = venue; else state.venues.push(venue);
    });
    event.target.reset();
    $("venueId").value = "";
    $("venueSubmit").textContent = "Add venue";
    $("venueCancel").hidden = true;
    setMasterStatus("Venue saved.");
  });
  $("venueCancel").addEventListener("click", () => {
    $("venueForm").reset(); $("venueId").value = "";
    $("venueSubmit").textContent = "Add venue"; $("venueCancel").hidden = true;
  });

  $("classForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const id = $("classId").value || uid("class");
    const cls = { id, name: $("className").value.trim() };
    if (!cls.name) return;
    update(() => {
      const index = state.classes.findIndex((c) => c.id === id);
      if (index >= 0) state.classes[index] = cls; else state.classes.push(cls);
    });
    event.target.reset();
    $("classId").value = "";
    $("classSubmit").textContent = "Add class";
    $("classCancel").hidden = true;
    setMasterStatus("Class saved.");
  });
  $("classCancel").addEventListener("click", () => {
    $("classForm").reset(); $("classId").value = "";
    $("classSubmit").textContent = "Add class"; $("classCancel").hidden = true;
  });
}

/* Delegated edit / duplicate / delete buttons */
function initListActions() {
  document.addEventListener("click", (event) => {
    const button = event.target.closest("[data-action]");
    if (!button) return;
    const action = button.dataset.action;
    const id = button.dataset.id;

    if (action === "edit-entry") {
      const entry = byId(state.entries, id);
      if (entry) fillEntryForm(entry);
    } else if (action === "duplicate-entry") {
      const entry = byId(state.entries, id);
      if (!entry) return;
      const copy = Object.assign({}, entry, { id: uid("entry") });
      update(() => state.entries.push(copy));
      setEntryFormStatus("Lecture duplicate ho gaya — copy nu edit kar lavo. Clash check karo.");
    } else if (action === "delete-entry") {
      const entry = byId(state.entries, id);
      if (!entry) return;
      if (!window.confirm("Delete this entry (" + entry.day + " " + entry.start + " " +
          entry.subjectCode + ")?")) return;
      update(() => { state.entries = state.entries.filter((item) => item.id !== id); });
    } else if (action === "edit-teacher") {
      const t = byId(state.teachers, id);
      if (!t) return;
      $("teacherId").value = t.id;
      $("teacherName").value = t.name;
      $("teacherAlias").value = t.alias || "";
      $("teacherDepartment").value = t.department || "";
      $("teacherMax").value = t.maxPerDay || 0;
      $("teacherSubmit").textContent = "Save teacher";
      $("teacherCancel").hidden = false;
      $("teacherName").focus();
    } else if (action === "edit-venue") {
      const v = byId(state.venues, id);
      if (!v) return;
      $("venueId").value = v.id;
      $("venueCode").value = v.code;
      $("venueName").value = v.name || "";
      $("venueType").value = v.type || "classroom";
      $("venueSubmit").textContent = "Save venue";
      $("venueCancel").hidden = false;
      $("venueCode").focus();
    } else if (action === "edit-class") {
      const c = byId(state.classes, id);
      if (!c) return;
      $("classId").value = c.id;
      $("className").value = c.name;
      $("classSubmit").textContent = "Save class";
      $("classCancel").hidden = false;
      $("className").focus();
    } else if (action.startsWith("delete-")) {
      const kind = action.slice("delete-".length);
      const listName = kind === "teacher" ? "teachers" : kind === "venue" ? "venues" : "classes";
      const item = byId(state[listName], id);
      if (!item) return;
      const used = usageCount(kind, id);
      const label = item.name || item.code || kind;
      if (used > 0) {
        setMasterStatus(
          "Cannot delete " + label + ": eh " + used +
          " lecture" + (used === 1 ? "" : "s") +
          " vich use ho reha hai. Pehlan oh lectures change/delete karo.",
          true
        );
        return;
      }
      if (!window.confirm("Delete " + label + "?")) return;
      update(() => { state[listName] = state[listName].filter((x) => x.id !== id); });
      setMasterStatus(label + " deleted.");
    }
  });
}

/* ---------------- Settings, backup, export, reset ---------------- */

function download(filename, content, type) {
  const blob = new Blob([content], { type });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function csvCell(value) {
  const text = String(value == null ? "" : value);
  return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

function validateImportedState(data) {
  if (!data || typeof data !== "object") return "Backup file is not a valid Class Timetable Builder backup.";
  if (!data.settings || typeof data.settings !== "object") return "Backup is missing settings.";
  for (const key of ["teachers", "venues", "classes", "entries"]) {
    if (!Array.isArray(data[key])) return "Backup is missing the " + key + " list.";
  }
  for (const entry of data.entries) {
    if (!entry || typeof entry !== "object" || !entry.day || !entry.start || !entry.end) {
      return "Backup contains an entry without day/start/end.";
    }
  }
  return null;
}

function setDataStatus(message, isError) {
  const el = $("dataStatus");
  el.textContent = message || "";
  el.className = "form-status" + (isError ? " error" : "");
}

function initSettingsAndData() {
  $("settingsForm").addEventListener("submit", (event) => {
    event.preventDefault();
    update(() => {
      state.settings = {
        institutionName: $("setInstitution").value.trim(),
        title: $("setTitle").value.trim(),
        session: $("setSession").value.trim(),
        datesText: $("setDates").value.trim(),
        reportingTime: $("setReporting").value.trim(),
        notes: $("setNotes").value.trim(),
        maxClassesPerTeacherPerDay: Math.max(0, Number($("setMaxPerDay").value) || 0)
      };
    });
    $("settingsStatus").textContent = "Settings saved.";
  });

  $("exportJsonButton").addEventListener("click", () => {
    download(
      "class-timetable-builder-backup.json",
      JSON.stringify(state, null, 2),
      "application/json"
    );
    setDataStatus("Backup downloaded. Keep it somewhere safe — it contains your timetable data.");
  });

  $("importJsonInput").addEventListener("change", async (event) => {
    const file = event.target.files && event.target.files[0];
    event.target.value = "";
    if (!file) return;
    try {
      const text = await file.text();
      const data = JSON.parse(text);
      const problem = validateImportedState(data);
      if (problem) { setDataStatus(problem, true); return; }
      if (!window.confirm("Import this backup? It will replace the current timetable on this device.")) return;
      state = data;
      clashResult = window.TimetableClash.detectClashes(state);
      fillSettingsForm();
      resetEntryForm();
      renderAll();
      persist();
      setDataStatus("Backup imported and saved in this browser.");
    } catch (err) {
      setDataStatus("Could not read that file. Choose a Class Timetable Builder backup JSON file.", true);
    }
  });

  $("exportCsvButton").addEventListener("click", () => {
    const header = ["Day", "Class", "Subject Code", "Subject Name", "Teacher", "Teacher Alias",
      "Venue", "Mode", "Start", "End", "Combined Group", "Elective Group", "Notes"];
    const lines = [header.map(csvCell).join(",")];
    const sorted = state.entries.slice().sort((a, b) =>
      DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || a.start.localeCompare(b.start));
    sorted.forEach((entry) => {
      const teacher = teacherOf(entry);
      const venue = venueOf(entry);
      const cls = classOf(entry);
      lines.push([
        entry.day, cls ? cls.name : "", entry.subjectCode, entry.subjectName,
        teacher ? teacher.name : "", teacher ? teacher.alias : "",
        entry.mode === "online-laptop" ? "" : venue ? venue.code : "",
        MODE_LABELS[entry.mode] || entry.mode, entry.start, entry.end,
        entry.combinedGroup || "", entry.electiveGroup || "", entry.notes || ""
      ].map(csvCell).join(","));
    });
    download("timetable-entries.csv", lines.join("\n"), "text/csv");
    setDataStatus("Lectures CSV download ho gaya (" + sorted.length + " lectures). Excel vich khul jayega.");
  });

  $("resetDemoButton").addEventListener("click", () => {
    if (!window.confirm("Reset to dummy sample data? Your current timetable on this device will be replaced. Export a backup first if needed.")) return;
    state = seedState();
    selectedDay = "Saturday";
    clashResult = window.TimetableClash.detectClashes(state);
    fillSettingsForm();
    resetEntryForm();
    renderAll();
    persist();
    setDataStatus("Dummy sample data restored.");
  });

  $("clearAllButton").addEventListener("click", () => {
    if (!window.confirm("Clear ALL timetable data on this device? This cannot be undone. Export a backup first if needed.")) return;
    state = emptyState();
    clashResult = window.TimetableClash.detectClashes(state);
    fillSettingsForm();
    resetEntryForm();
    renderAll();
    persist();
    setDataStatus("Saara data clear ho gaya. Step 1 vich Excel ton teachers/classes/venues upload karo.");
  });

  $("printButton").addEventListener("click", () => window.print());
}

/* ---------------- Step 1: Excel / CSV upload ---------------- */

function renderDataCounts() {
  const el = $("dataCounts");
  if (!el) return;
  el.textContent =
    "Hun app vich: " + state.teachers.length + " teachers · " +
    state.classes.length + " classes · " + state.venues.length +
    " venues · " + state.entries.length + " lectures";
}

function setUploadStatus(message, isError) {
  const el = $("uploadStatus");
  el.textContent = message || "";
  el.className = "form-status" + (isError ? " error" : "");
}

async function handleUpload(kind, file) {
  const Imp = window.TimetableImport;
  if (!Imp) { setUploadStatus("Upload feature load nahi hoya. Page refresh karo.", true); return; }
  const name = (file.name || "").toLowerCase();
  setUploadStatus("File padh reha haan: " + file.name + " …");
  try {
    let rows;
    if (name.endsWith(".csv") || file.type === "text/csv") {
      rows = Imp.parseCSV(await file.text());
    } else if (name.endsWith(".xlsx")) {
      rows = await Imp.parseXLSX(await file.arrayBuffer());
    } else {
      setUploadStatus("Sirf .xlsx ya .csv file upload karo. Excel vich Save As karke CSV vi bana sakde ho.", true);
      return;
    }
    if (!rows || rows.length < 2) {
      setUploadStatus("File vich data nahi milya. Pehli row vich column naam (Name, Class, Code…) te thalle data hona chahida hai.", true);
      return;
    }
    const fn = {
      teachers: Imp.importTeachers,
      classes: Imp.importClasses,
      venues: Imp.importVenues,
      lectures: Imp.importLectures
    }[kind];
    const result = fn(state, rows, uid);
    update(() => {});
    const label = { teachers: "teachers", classes: "classes", venues: "venues", lectures: "lectures" }[kind];
    let message = "Ho gaya: " + result.added + " " + label + " add hoye, " +
      result.updated + " update hoye";
    if (result.createdMasters) {
      const c = result.createdMasters;
      const parts = [];
      if (c.teachers) parts.push(c.teachers + " nave teachers");
      if (c.classes) parts.push(c.classes + " naviya classes");
      if (c.venues) parts.push(c.venues + " nave venues");
      if (parts.length) message += " (" + parts.join(", ") + " aap ban gaye)";
    }
    if (result.skipped && result.skipped.length) {
      message += ". " + result.skipped.length + " rows skip hoyiya: " +
        result.skipped.slice(0, 5)
          .map((s) => "row " + s.row + " (" + s.reason + ")").join("; ");
    }
    message += ". Hun Step 2 vich lectures pao, Step 3 vich clash check karo.";
    setUploadStatus(message, result.added + result.updated === 0);
  } catch (err) {
    setUploadStatus(
      "File padhi nahi gayi: " + (err && err.message ? err.message : err) +
      " — Excel vich file nu Save As → CSV karke fer upload kar ke dekho.",
      true
    );
  }
}

function initUpload() {
  const inputs = {
    teachers: "uploadTeachersInput",
    classes: "uploadClassesInput",
    venues: "uploadVenuesInput",
    lectures: "uploadLecturesInput"
  };
  Object.keys(inputs).forEach((kind) => {
    const input = $(inputs[kind]);
    if (!input) return;
    input.addEventListener("change", () => {
      const file = input.files && input.files[0];
      input.value = "";
      if (file) handleUpload(kind, file);
    });
  });
  document.querySelectorAll("[data-template]").forEach((button) => {
    button.addEventListener("click", () => {
      const kind = button.dataset.template;
      const Imp = window.TimetableImport;
      if (!Imp || !Imp.templateCSV) {
        setUploadStatus("Template load nahi hoya. Page refresh karo.", true);
        return;
      }
      download("class-timetable-builder-" + kind + "-template.csv", Imp.templateCSV(kind), "text/csv");
      setUploadStatus(
        "Template download ho gaya. Excel vich kholo, apna data bharo, save karo, fer upar wale button naal upload kar do."
      );
    });
  });
  document.querySelectorAll("[data-scroll]").forEach((button) => {
    button.addEventListener("click", () => {
      const target = $(button.dataset.scroll);
      if (target) target.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  });
}

/* ---------------- Shared slot / availability helpers ---------------- */

function minutesToHHMM(total) {
  const clamped = Math.max(0, Math.min(23 * 60 + 59, total));
  return String(Math.floor(clamped / 60)).padStart(2, "0") + ":" +
    String(clamped % 60).padStart(2, "0");
}

function slotOverlaps(day, start, end, entry) {
  return entry.day === day &&
    window.TimetableClash.overlaps({ start, end }, entry);
}

function busyEntryForTeacher(teacherId, day, start, end, excludeId) {
  return state.entries.find((entry) =>
    entry.id !== excludeId && entry.teacherId === teacherId &&
    slotOverlaps(day, start, end, entry)) || null;
}

function busyEntryForVenue(venueId, day, start, end, excludeId) {
  if (!venueId) return null;
  return state.entries.find((entry) =>
    entry.id !== excludeId && entry.venueId === venueId &&
    entry.mode !== "online-laptop" &&
    slotOverlaps(day, start, end, entry)) || null;
}

function busyLabel(entry) {
  const cls = classOf(entry);
  return "Busy (" + (cls ? cls.name : "other class") + ")";
}

function daySlots(day) {
  const seen = new Set();
  const slots = [];
  state.entries
    .filter((entry) => entry.day === day)
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
    .forEach((entry) => {
      const key = entry.start + "-" + entry.end;
      if (!seen.has(key)) {
        seen.add(key);
        slots.push({ start: entry.start, end: entry.end, key });
      }
    });
  return slots;
}

/* ---------------- Step 2: Lecture-wise entry per class ---------------- */

function setLectureStatus(message, isError) {
  const el = $("lectureStatus");
  if (!el) return;
  el.textContent = message || "";
  el.className = "form-status" + (isError ? " error" : "");
}

function lectureTeacherOptions(entry) {
  let html = '<option value="">Teacher chuno</option>';
  html += state.teachers.map((teacher) => {
    const busy = busyEntryForTeacher(teacher.id, entry.day, entry.start, entry.end, entry.id);
    const label = teacher.name + (teacher.alias ? " (" + teacher.alias + ")" : "") +
      " — " + (busy ? busyLabel(busy) : "Free");
    return '<option value="' + esc(teacher.id) + '"' +
      (teacher.id === entry.teacherId ? " selected" : "") + ">" + esc(label) + "</option>";
  }).join("");
  return html;
}

function lectureVenueOptions(entry) {
  let html = '<option value="">Venue chuno</option>';
  html += state.venues.map((venue) => {
    const busy = busyEntryForVenue(venue.id, entry.day, entry.start, entry.end, entry.id);
    const label = venue.code + (venue.name ? " — " + venue.name : "") +
      " — " + (busy ? busyLabel(busy) : "Free");
    return '<option value="' + esc(venue.id) + '"' +
      (venue.id === entry.venueId ? " selected" : "") + ">" + esc(label) + "</option>";
  }).join("");
  return html;
}

function renderLectureEntry() {
  const daySelect = $("lectureDay");
  const classSelect = $("lectureClass");
  const rowsWrap = $("lectureRows");
  if (!daySelect || !classSelect || !rowsWrap) return;

  const active = document.activeElement;
  const focusKey = active && active.dataset && active.dataset.lectureId
    ? active.dataset.lectureId + "|" + active.dataset.field : null;

  daySelect.innerHTML = optionsHtml(DAYS, (d) => d, (d) => d, "");
  daySelect.value = selectedDay;
  if (!byId(state.classes, lectureClassId)) {
    lectureClassId = state.classes.length ? state.classes[0].id : "";
  }
  classSelect.innerHTML = optionsHtml(
    state.classes, (c) => c.id, (c) => c.name, "Class chuno");
  classSelect.value = lectureClassId;

  if (!lectureClassId) {
    rowsWrap.innerHTML =
      '<p class="empty-note">Pehla Step 1 vich classes upload karo, ya thalle ' +
      '"Teachers, Venues &amp; Classes" vich ik class add karo.</p>';
    return;
  }
  const cls = byId(state.classes, lectureClassId);
  const lectures = state.entries
    .filter((entry) => entry.day === selectedDay && entry.classId === lectureClassId)
    .slice()
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end));
  const { errorIds } = clashEntrySets();

  if (lectures.length === 0) {
    rowsWrap.innerHTML =
      '<p class="empty-note">' + esc(cls ? cls.name : "") + " — " + esc(selectedDay) +
      ' nu haje koi lecture nahi. Thalle "+ Lecture add karo" dabao.</p>';
    return;
  }

  rowsWrap.innerHTML = lectures.map((entry, index) => {
    const laptop = entry.mode === "online-laptop";
    const field = (name) =>
      'data-lecture-id="' + esc(entry.id) + '" data-field="' + name + '"';
    return (
      '<div class="lecture-row' + (errorIds.has(entry.id) ? " lecture-row-error" : "") + '">' +
      '<div class="lecture-number">Lecture ' + (index + 1) +
      (errorIds.has(entry.id) ? '<span class="lecture-clash">Clash hai — Step 3 dekho</span>' : "") +
      "</div>" +
      '<div class="lecture-fields">' +
      '<div class="field field-time"><label>Start</label>' +
      '<input type="time" ' + field("start") + ' value="' + esc(entry.start) + '"></div>' +
      '<div class="field field-time"><label>End</label>' +
      '<input type="time" ' + field("end") + ' value="' + esc(entry.end) + '"></div>' +
      '<div class="field"><label>Subject code</label>' +
      '<input type="text" ' + field("subjectCode") + ' value="' + esc(entry.subjectCode) +
      '" placeholder="e.g. COM101"></div>' +
      '<div class="field"><label>Subject name</label>' +
      '<input type="text" ' + field("subjectName") + ' value="' + esc(entry.subjectName) +
      '" placeholder="Optional"></div>' +
      '<div class="field"><label>Teacher</label>' +
      '<select ' + field("teacherId") + ">" + lectureTeacherOptions(entry) + "</select></div>" +
      '<div class="field"><label>Venue</label>' +
      '<select ' + field("venueId") + (laptop ? " disabled" : "") + ">" +
      lectureVenueOptions(entry) + "</select>" +
      (laptop ? '<small>Laptop class layi venue nahi chahida.</small>' : "") + "</div>" +
      '<div class="field"><label>Mode</label>' +
      '<select ' + field("mode") + ">" +
      '<option value="offline"' + (entry.mode === "offline" ? " selected" : "") + ">Offline (venue vich)</option>" +
      '<option value="online-studio"' + (entry.mode === "online-studio" ? " selected" : "") + ">Online — studio ton</option>" +
      '<option value="online-laptop"' + (laptop ? " selected" : "") + ">Online — laptop ton</option>" +
      "</select></div>" +
      '<div class="field lecture-delete-field"><label>&nbsp;</label>' +
      '<button type="button" class="btn btn-danger" data-delete-lecture="' + esc(entry.id) +
      '">Delete</button></div>' +
      "</div></div>"
    );
  }).join("");

  if (focusKey) {
    const parts = focusKey.split("|");
    const target = rowsWrap.querySelector(
      '[data-lecture-id="' + parts[0] + '"][data-field="' + parts[1] + '"]');
    if (target && document.activeElement !== target) target.focus();
  }
}

function initLectureEntry() {
  $("lectureDay").addEventListener("change", () => {
    selectedDay = $("lectureDay").value;
    rotationDay = selectedDay;
    renderAll();
  });
  $("lectureClass").addEventListener("change", () => {
    lectureClassId = $("lectureClass").value;
    renderLectureEntry();
  });
  $("lectureRows").addEventListener("change", (event) => {
    const input = event.target.closest("[data-lecture-id]");
    if (!input) return;
    const entry = byId(state.entries, input.dataset.lectureId);
    if (!entry) return;
    const fieldName = input.dataset.field;
    const value = input.value;
    if ((fieldName === "start" || fieldName === "end")) {
      const start = fieldName === "start" ? value : entry.start;
      const end = fieldName === "end" ? value : entry.end;
      if (!start || !end || end <= start) {
        setLectureStatus("End time start ton baad hona chahida hai.", true);
        renderLectureEntry();
        return;
      }
    }
    update(() => {
      entry[fieldName] = typeof value === "string" ? value.trim() : value;
      if (entry.mode === "online-laptop") entry.venueId = "";
    });
    setLectureStatus("Save ho gaya. Clash hai taan Step 3 vich dikhega.");
  });
  $("lectureRows").addEventListener("click", (event) => {
    const button = event.target.closest("[data-delete-lecture]");
    if (!button) return;
    const entry = byId(state.entries, button.dataset.deleteLecture);
    if (!entry) return;
    if (!window.confirm("Eh lecture delete karna hai? (" + entry.start + " " +
        (entry.subjectCode || "") + ")")) return;
    update(() => {
      state.entries = state.entries.filter((item) => item.id !== entry.id);
    });
    setLectureStatus("Lecture delete ho gaya.");
  });
  $("addLectureButton").addEventListener("click", () => {
    if (!lectureClassId) {
      setLectureStatus("Pehla class chuno (Step 1 vich classes upload karo).", true);
      return;
    }
    const existing = state.entries
      .filter((entry) => entry.day === selectedDay && entry.classId === lectureClassId)
      .slice()
      .sort((a, b) => a.end.localeCompare(b.end));
    let startMinutes = 9 * 60 + 15;
    if (existing.length) {
      const lastEnd = window.TimetableClash.timeToMinutes(existing[existing.length - 1].end);
      if (!Number.isNaN(lastEnd)) startMinutes = lastEnd + 5;
    }
    const start = minutesToHHMM(startMinutes);
    const end = minutesToHHMM(startMinutes + 60);
    const freeTeacher = state.teachers.find(
      (t) => !busyEntryForTeacher(t.id, selectedDay, start, end, ""));
    const freeVenue = state.venues.find(
      (v) => !busyEntryForVenue(v.id, selectedDay, start, end, ""));
    const entry = {
      id: uid("entry"), day: selectedDay, classId: lectureClassId,
      subjectCode: "", subjectName: "",
      teacherId: freeTeacher ? freeTeacher.id : "",
      venueId: freeVenue ? freeVenue.id : "",
      mode: "offline", start, end,
      combinedGroup: "", electiveGroup: "", notes: ""
    };
    update(() => state.entries.push(entry));
    setLectureStatus(
      "Nava lecture add ho gaya (" + start + "–" + end + "). Subject code bharo, teacher te venue check kar lavo.");
    const codeInput = $("lectureRows").querySelector(
      '[data-lecture-id="' + entry.id + '"][data-field="subjectCode"]');
    if (codeInput) codeInput.focus();
  });
}

/* ---------------- Free venue / rotation ---------------- */

function rotationAvailability() {
  const day = rotationDay;
  const start = rotationStart;
  const end = rotationEnd;
  const valid = start && end && end > start;
  const freeVenues = [];
  const busyVenues = [];
  state.venues.forEach((venue) => {
    const busy = valid ? busyEntryForVenue(venue.id, day, start, end, "") : null;
    if (busy) busyVenues.push({ venue, entry: busy });
    else freeVenues.push(venue);
  });
  const roomlessClasses = state.classes.filter((cls) =>
    !state.entries.some((entry) =>
      entry.classId === cls.id && valid && slotOverlaps(day, start, end, entry)));
  const busyClasses = state.classes.filter((cls) => !roomlessClasses.includes(cls));
  const freeTeachers = state.teachers.filter((teacher) =>
    !(valid && busyEntryForTeacher(teacher.id, day, start, end, "")));
  const busyTeachers = state.teachers.filter((t) => !freeTeachers.includes(t));
  return { valid, freeVenues, busyVenues, roomlessClasses, busyClasses, freeTeachers, busyTeachers };
}

function simpleList(items, emptyText) {
  if (!items.length) return '<li class="empty-note">' + esc(emptyText) + "</li>";
  return items.map((html) => "<li>" + html + "</li>").join("");
}

function renderRotation() {
  const daySelect = $("rotationDay");
  if (!daySelect) return;
  daySelect.innerHTML = optionsHtml(DAYS, (d) => d, (d) => d, "");
  daySelect.value = rotationDay;

  const slots = daySlots(rotationDay);
  const slotSelect = $("rotationSlot");
  const currentKey = rotationStart + "-" + rotationEnd;
  slotSelect.innerHTML =
    slots.map((slot) =>
      '<option value="' + esc(slot.key) + '"' +
      (slot.key === currentKey ? " selected" : "") + ">" +
      esc(slot.start) + "–" + esc(slot.end) + "</option>").join("") +
    '<option value="custom"' +
    (slots.some((s) => s.key === currentKey) ? "" : " selected") +
    ">Apna time (custom)</option>";
  $("rotationStart").value = rotationStart;
  $("rotationEnd").value = rotationEnd;

  const avail = rotationAvailability();
  $("freeVenuesList").innerHTML = simpleList(
    avail.freeVenues.map((v) =>
      "<strong>" + esc(v.code) + "</strong>" +
      (v.name ? " — " + esc(v.name) : "") +
      ' <span class="tag tag-free">FREE</span>'),
    "Is time koi venue free nahi hai."
  );
  $("busyVenuesList").innerHTML = simpleList(
    avail.busyVenues.map(({ venue, entry }) => {
      const cls = classOf(entry);
      return "<strong>" + esc(venue.code) + "</strong> — " +
        esc(cls ? cls.name : "") + " (" + esc(entry.subjectCode || "") + ") " +
        esc(entry.start) + "–" + esc(entry.end);
    }),
    "Koi venue busy nahi hai."
  );
  $("roomlessClassesList").innerHTML = simpleList(
    avail.roomlessClasses.map((cls) => "<strong>" + esc(cls.name) + "</strong>"),
    "Saariyan classes kol is time lecture hai."
  );
  $("freeTeachersList").innerHTML = simpleList(
    avail.freeTeachers.map((t) =>
      "<strong>" + esc(t.name) + "</strong>" +
      (t.alias ? " (" + esc(t.alias) + ")" : "") +
      (t.department ? " — " + esc(t.department) : "")),
    "Is time koi teacher free nahi hai."
  );

  const keepQa = {
    classId: $("qaClass").value,
    venueId: $("qaVenue").value,
    teacherId: $("qaTeacher").value
  };
  $("qaClass").innerHTML =
    avail.roomlessClasses.map((cls) =>
      '<option value="' + esc(cls.id) + '">' + esc(cls.name) + " — room nahi hai</option>").join("") +
    avail.busyClasses.map((cls) =>
      '<option value="' + esc(cls.id) + '">' + esc(cls.name) + " — lecture hai is time</option>").join("");
  $("qaVenue").innerHTML =
    '<option value="">Venue chuno</option>' +
    avail.freeVenues.map((v) =>
      '<option value="' + esc(v.id) + '">' + esc(v.code) + " — FREE</option>").join("") +
    avail.busyVenues.map(({ venue, entry }) =>
      '<option value="' + esc(venue.id) + '">' + esc(venue.code) + " — " +
      esc(busyLabel(entry)) + "</option>").join("");
  $("qaTeacher").innerHTML =
    '<option value="">Teacher chuno</option>' +
    avail.freeTeachers.map((t) =>
      '<option value="' + esc(t.id) + '">' + esc(t.name) +
      (t.alias ? " (" + esc(t.alias) + ")" : "") + " — Free</option>").join("") +
    avail.busyTeachers.map((t) => {
      const busy = busyEntryForTeacher(t.id, rotationDay, rotationStart, rotationEnd, "");
      return '<option value="' + esc(t.id) + '">' + esc(t.name) +
        (t.alias ? " (" + esc(t.alias) + ")" : "") + " — " +
        esc(busy ? busyLabel(busy) : "Busy") + "</option>";
    }).join("");
  /* Keep the previous quick-assign picks only if they still fit this slot:
     a class that now has a lecture, or a venue/teacher that is now busy,
     must not stay pre-selected when the day or slot changes. */
  if (keepQa.classId && avail.roomlessClasses.some((cls) => cls.id === keepQa.classId)) {
    $("qaClass").value = keepQa.classId;
  } else if (avail.roomlessClasses.length) {
    $("qaClass").value = avail.roomlessClasses[0].id;
  }
  if (keepQa.venueId && avail.freeVenues.some((v) => v.id === keepQa.venueId)) {
    $("qaVenue").value = keepQa.venueId;
  } else if (avail.freeVenues.length) {
    $("qaVenue").value = avail.freeVenues[0].id;
  }
  if (keepQa.teacherId && avail.freeTeachers.some((t) => t.id === keepQa.teacherId)) {
    $("qaTeacher").value = keepQa.teacherId;
  } else if (avail.freeTeachers.length) {
    $("qaTeacher").value = avail.freeTeachers[0].id;
  }
  updateQaVenueRequirement();

  renderRotationOverview(slots);
}

function updateQaVenueRequirement() {
  const mode = $("qaMode").value;
  const venueSelect = $("qaVenue");
  venueSelect.disabled = mode === "online-laptop";
  venueSelect.required = mode !== "online-laptop";
}

function renderRotationOverview(slots) {
  const table = $("rotationTable");
  if (!table) return;
  if (!slots.length || !state.venues.length) {
    table.querySelector("thead").innerHTML = "";
    table.querySelector("tbody").innerHTML =
      '<tr><td class="empty-cell">' + esc(rotationDay) +
      " nu haje koi lecture/venue nahi hai.</td></tr>";
    return;
  }
  table.querySelector("thead").innerHTML =
    "<tr><th scope=\"col\">Time</th>" +
    state.venues.map((v) => "<th scope=\"col\">" + esc(v.code) + "</th>").join("") +
    "<th scope=\"col\">Online (Laptop)</th></tr>";
  table.querySelector("tbody").innerHTML = slots.map((slot) => {
    const venueCells = state.venues.map((venue) => {
      const using = state.entries.filter((entry) =>
        entry.venueId === venue.id && entry.mode !== "online-laptop" &&
        slotOverlaps(rotationDay, slot.start, slot.end, entry));
      if (!using.length) return '<td class="free-cell">FREE</td>';
      return "<td>" + using.map((entry) => {
        const cls = classOf(entry);
        return "<strong>" + esc(cls ? cls.name : "") + "</strong><br>" +
          esc(entry.subjectCode || "");
      }).join("<hr>") + "</td>";
    }).join("");
    const laptop = state.entries.filter((entry) =>
      entry.mode === "online-laptop" &&
      slotOverlaps(rotationDay, slot.start, slot.end, entry));
    const laptopCell = laptop.length
      ? "<td>" + laptop.map((entry) => {
          const cls = classOf(entry);
          return "<strong>" + esc(cls ? cls.name : "") + "</strong><br>" +
            esc(entry.subjectCode || "");
        }).join("<hr>") + "</td>"
      : '<td class="empty-cell">—</td>';
    return "<tr><th scope=\"row\">" + esc(slot.start) + "–" + esc(slot.end) +
      "</th>" + venueCells + laptopCell + "</tr>";
  }).join("");
}

function setQaStatus(message, isError) {
  const el = $("qaStatus");
  el.textContent = message || "";
  el.className = "form-status" + (isError ? " error" : "");
}

function initRotation() {
  $("rotationDay").addEventListener("change", () => {
    rotationDay = $("rotationDay").value;
    const slots = daySlots(rotationDay);
    if (slots.length && !slots.some((s) => s.start === rotationStart && s.end === rotationEnd)) {
      rotationStart = slots[0].start;
      rotationEnd = slots[0].end;
    }
    renderRotation();
  });
  $("rotationSlot").addEventListener("change", () => {
    const value = $("rotationSlot").value;
    if (value !== "custom") {
      const parts = value.split("-");
      rotationStart = parts[0];
      rotationEnd = parts[1];
    }
    renderRotation();
  });
  const onCustomTime = () => {
    rotationStart = $("rotationStart").value || rotationStart;
    rotationEnd = $("rotationEnd").value || rotationEnd;
    renderRotation();
  };
  $("rotationStart").addEventListener("change", onCustomTime);
  $("rotationEnd").addEventListener("change", onCustomTime);
  $("qaMode").addEventListener("change", updateQaVenueRequirement);
  $("qaForm").addEventListener("submit", (event) => {
    event.preventDefault();
    if (!rotationStart || !rotationEnd || rotationEnd <= rotationStart) {
      setQaStatus("Time theek karo: end time start ton baad hona chahida hai.", true);
      return;
    }
    const mode = $("qaMode").value;
    const entry = {
      id: uid("entry"),
      day: rotationDay,
      classId: $("qaClass").value,
      subjectCode: $("qaSubjectCode").value.trim(),
      subjectName: $("qaSubjectName").value.trim(),
      teacherId: $("qaTeacher").value,
      venueId: mode === "online-laptop" ? "" : $("qaVenue").value,
      mode,
      start: rotationStart,
      end: rotationEnd,
      combinedGroup: "", electiveGroup: "", notes: "Rotation lecture"
    };
    if (!entry.classId) { setQaStatus("Pehla class chuno.", true); return; }
    if (!entry.teacherId) { setQaStatus("Pehla teacher chuno.", true); return; }
    if (mode !== "online-laptop" && !entry.venueId) {
      setQaStatus("Free venue chuno, ya mode laptop kar do.", true);
      return;
    }
    update(() => state.entries.push(entry));
    const cls = classOf(entry);
    setQaStatus(
      "Lecture lag gaya: " + (cls ? cls.name : "") + ", " + rotationDay + " " +
      rotationStart + "–" + rotationEnd + ". Step 3 vich clash check kar lavo.");
    $("qaSubjectCode").value = "";
    $("qaSubjectName").value = "";
  });
}


/* ---------------- Init ---------------- */

async function init() {
  const saved = await storageLoad();
  if (saved && !validateImportedState(saved)) {
    state = saved;
  } else {
    state = seedState();
    await storageSave(state);
  }
  if (!state.entries.some((entry) => entry.day === selectedDay)) {
    const firstDay = DAYS.find((day) => state.entries.some((entry) => entry.day === day));
    if (firstDay) selectedDay = firstDay;
  }
  clashResult = window.TimetableClash.detectClashes(state);
  rotationDay = selectedDay;
  const firstSlots = daySlots(selectedDay);
  if (firstSlots.length) {
    rotationStart = firstSlots[0].start;
    rotationEnd = firstSlots[0].end;
  }
  lectureClassId = state.classes.length ? state.classes[0].id : "";
  initUpload();
  initLectureEntry();
  initRotation();
  initEntryForm();
  initMasterForms();
  initListActions();
  initSettingsAndData();
  fillSettingsForm();
  resetEntryForm();
  renderAll();
  setSaveIndicator(
    storageMode === "localstorage" ? "Saved (browser storage)" : "Saved (database)"
  );
}

document.addEventListener("DOMContentLoaded", init);
