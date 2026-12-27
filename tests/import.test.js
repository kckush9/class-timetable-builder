"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const zlib = require("node:zlib");
const imp = require("../import.js");

const {
  parseCSV,
  normalizeHeader,
  parseTime,
  parseDay,
  parseMode,
  findTeacher,
  findClass,
  findVenue,
  importTeachers,
  importClasses,
  importVenues,
  importLectures,
  templateCSV,
  parseXLSX
} = imp;

function freshState() {
  return {
    settings: {},
    teachers: [
      { id: "t1", name: "Teacher A", alias: "TA", department: "Commerce", maxPerDay: 4 },
      { id: "t2", name: "Teacher B", alias: "TB", department: "Computer Science", maxPerDay: 4 }
    ],
    venues: [
      { id: "v1", code: "Hall-1", name: "Hall 1", type: "hall" },
      { id: "v2", code: "Room-201", name: "Room 201", type: "classroom" }
    ],
    classes: [
      { id: "c1", name: "B.Com Sem 1" },
      { id: "c2", name: "BCA Sem 1" }
    ],
    entries: []
  };
}

function uidFactory() {
  let n = 0;
  return (prefix) => prefix + "-new-" + ++n;
}

const LECTURE_HEADER = [
  "Day", "Class", "Subject Code", "Subject Name", "Teacher", "Venue",
  "Mode", "Start", "End", "Combined Group", "Elective Group", "Notes"
];

/* ---------------- CSV ---------------- */

test("parseCSV handles quoted commas, escaped quotes and quoted newlines", () => {
  const text =
    'Name,Notes\r\n"Teacher A","Commerce, Finance"\r\n"Teacher ""B""","line one\nline two"\r\n';
  assert.deepEqual(parseCSV(text), [
    ["Name", "Notes"],
    ["Teacher A", "Commerce, Finance"],
    ['Teacher "B"', "line one\nline two"]
  ]);
});

test("parseCSV handles BOM, CRLF, blank lines and no trailing newline", () => {
  assert.deepEqual(parseCSV("\uFEFFA,B\r\n1,2"), [["A", "B"], ["1", "2"]]);
  assert.deepEqual(parseCSV("A,B\n\n1,2\n"), [["A", "B"], [""], ["1", "2"]]);
  assert.deepEqual(parseCSV(""), []);
  assert.deepEqual(parseCSV("only"), [["only"]]);
});

test("normalizeHeader strips case, spaces, underscores, hyphens and dots", () => {
  assert.equal(normalizeHeader("Teacher Name"), "teachername");
  assert.equal(normalizeHeader("short_name"), "shortname");
  assert.equal(normalizeHeader("Max-Per.Day"), "maxperday");
  assert.equal(normalizeHeader(" FACULTY "), "faculty");
});

/* ---------------- Scalar parsers ---------------- */

test("parseTime accepts 24h, AM/PM and Excel fractions", () => {
  assert.equal(parseTime("9:15"), "09:15");
  assert.equal(parseTime("09:15"), "09:15");
  assert.equal(parseTime("9:15 AM"), "09:15");
  assert.equal(parseTime("1:30 PM"), "13:30");
  assert.equal(parseTime("12:00 PM"), "12:00");
  assert.equal(parseTime("12:00 AM"), "00:00");
  assert.equal(parseTime("13:30"), "13:30");
  assert.equal(parseTime("09:15:00"), "09:15");
  assert.equal(parseTime(0.3854167), "09:15");
  assert.equal(parseTime("0.3854167"), "09:15");
  assert.equal(parseTime("0.5625"), "13:30");
  assert.equal(parseTime(45000.3854167), "09:15"); // serial with date part
  assert.equal(parseTime(0), "00:00");
});

test("parseTime rejects invalid values", () => {
  for (const bad of ["25:00", "9:60", "13:30 PM", "9", "", "abc", "9:5", null, undefined, -0.5, NaN]) {
    assert.equal(parseTime(bad), null, JSON.stringify(bad));
  }
});

test("parseDay accepts full names and abbreviations, any case", () => {
  assert.equal(parseDay("Monday"), "Monday");
  assert.equal(parseDay("mon"), "Monday");
  assert.equal(parseDay("TUE"), "Tuesday");
  assert.equal(parseDay(" saturday "), "Saturday");
  assert.equal(parseDay("Sun"), "Sunday");
  assert.equal(parseDay("Funday"), null);
  assert.equal(parseDay(""), null);
});

test("parseMode accepts variants; plain online means online-laptop; empty is null", () => {
  assert.equal(parseMode("offline"), "offline");
  assert.equal(parseMode("In Person"), "offline");
  assert.equal(parseMode("classroom"), "offline");
  assert.equal(parseMode("online-studio"), "online-studio");
  assert.equal(parseMode("Online Studio"), "online-studio");
  assert.equal(parseMode("studio"), "online-studio");
  assert.equal(parseMode("from studio"), "online-studio");
  assert.equal(parseMode("online-laptop"), "online-laptop");
  assert.equal(parseMode("own laptop"), "online-laptop");
  assert.equal(parseMode("home"), "online-laptop");
  assert.equal(parseMode("online"), "online-laptop");
  assert.equal(parseMode(""), null);
  assert.equal(parseMode("carrier pigeon"), null);
});

test("findTeacher / findClass / findVenue match name, alias and code case-insensitively", () => {
  const state = freshState();
  assert.equal(findTeacher(state, " teacher a ").id, "t1");
  assert.equal(findTeacher(state, "ta").id, "t1");
  assert.equal(findTeacher(state, "Nobody"), null);
  assert.equal(findClass(state, "b.com sem 1").id, "c1");
  assert.equal(findVenue(state, "hall-1").id, "v1");
  assert.equal(findVenue(state, "Room 201").id, "v2");
  assert.equal(findVenue(state, ""), null);
});

/* ---------------- Teachers ---------------- */

test("importTeachers accepts header variants and adds new teachers", () => {
  const state = freshState();
  const rows = [
    ["Teacher Name", "short_name", "FACULTY", "Max Per Day"],
    ["Teacher C", "TC", "English", "3"],
    ["Teacher D", "", "Punjabi", ""]
  ];
  const result = importTeachers(state, rows, uidFactory());
  assert.deepEqual(result, { added: 2, updated: 0, skipped: [] });
  const c = findTeacher(state, "TC");
  assert.equal(c.name, "Teacher C");
  assert.equal(c.department, "English");
  assert.equal(c.maxPerDay, 3);
  assert.equal(findTeacher(state, "Teacher D").maxPerDay, 0);
});

test("importTeachers updates by alias without duplicating and keeps non-empty fields", () => {
  const state = freshState();
  const rows = [
    ["Name", "Alias", "Department", "Max Lectures Per Day"],
    ["Teacher A Renamed", "ta", "", ""],
    ["Teacher B", "TB2", "Computer Science", "5"]
  ];
  const result = importTeachers(state, rows, uidFactory());
  assert.deepEqual(result, { added: 0, updated: 2, skipped: [] });
  assert.equal(state.teachers.length, 2);
  const a = state.teachers.find((t) => t.id === "t1");
  assert.equal(a.name, "Teacher A Renamed"); // matched via alias TA
  assert.equal(a.department, "Commerce"); // empty cell did not blank it
  assert.equal(a.maxPerDay, 4);
  const b = state.teachers.find((t) => t.id === "t2");
  assert.equal(b.alias, "TB2"); // matched via name, alias updated
  assert.equal(b.maxPerDay, 5);
});

test("importTeachers skips rows missing a name with spreadsheet row number; blank rows silent", () => {
  const state = freshState();
  const rows = [
    ["Name", "Alias"],
    ["Teacher C", "TC"],
    ["", ""],
    ["", "TX"]
  ];
  const result = importTeachers(state, rows, uidFactory());
  assert.equal(result.added, 1);
  assert.equal(result.skipped.length, 1);
  assert.equal(result.skipped[0].row, 4);
  assert.match(result.skipped[0].reason, /name/i);
});

/* ---------------- Classes ---------------- */

test("importClasses appends normalized semester and does not duplicate", () => {
  const state = freshState();
  const rows = [
    ["Programme", "Semester"],
    ["MBA", "1"],
    ["MCA", "Sem 3"],
    ["M.Com", "Semester 2"],
    ["B.Com", "1"], // -> B.Com Sem 1, already exists
    ["BCA Sem 1", "Sem 1"] // already contains it, already exists
  ];
  const result = importClasses(state, rows, uidFactory());
  assert.deepEqual(result, { added: 3, updated: 2, skipped: [] });
  assert.ok(findClass(state, "MBA Sem 1"));
  assert.ok(findClass(state, "MCA Sem 3"));
  assert.ok(findClass(state, "M.Com Sem 2"));
  assert.equal(state.classes.length, 5);
});

test("importClasses skips missing class name", () => {
  const state = freshState();
  const result = importClasses(state, [["Class", "Sem"], ["", "1"]], uidFactory());
  assert.equal(result.added, 0);
  assert.equal(result.skipped[0].row, 2);
});

/* ---------------- Venues ---------------- */

test("importVenues guesses type from code/name when type missing or invalid", () => {
  const state = freshState();
  const rows = [
    ["Room", "Venue Name", "Type"],
    ["Lab-2", "Computer Lab 2", ""],
    ["Studio-1", "Recording Studio 1", "xyz"],
    ["Hall-9", "Hall 9", "Lecture Hall"],
    ["Room-105", "", "classroom"]
  ];
  const result = importVenues(state, rows, uidFactory());
  assert.deepEqual(result, { added: 4, updated: 0, skipped: [] });
  assert.equal(findVenue(state, "Lab-2").type, "lab");
  assert.equal(findVenue(state, "Studio-1").type, "studio");
  assert.equal(findVenue(state, "Hall-9").type, "hall");
  assert.equal(findVenue(state, "Room-105").name, "Room-105"); // name defaults to code
});

test("importVenues updates existing venue by code; bare Venue column works as code", () => {
  const state = freshState();
  let result = importVenues(
    state,
    [["Code", "Venue Name", "Venue Type"], ["hall-1", "Main Hall", ""]],
    uidFactory()
  );
  assert.deepEqual(result, { added: 0, updated: 1, skipped: [] });
  assert.equal(state.venues.length, 2);
  assert.equal(findVenue(state, "Hall-1").name, "Main Hall");
  assert.equal(findVenue(state, "Hall-1").type, "hall"); // not blanked

  result = importVenues(state, [["Venue"], ["Room-301"]], uidFactory());
  assert.equal(result.added, 1);
  assert.equal(findVenue(state, "Room-301").type, "classroom");
});

/* ---------------- Lectures ---------------- */

test("importLectures converts a row and matches teacher by alias", () => {
  const state = freshState();
  const rows = [
    LECTURE_HEADER,
    ["Mon", "B.Com Sem 1", "COM101", "Financial Accounting", "ta", "Hall-1",
     "offline", "9:15 AM", "10:15 AM", "", "", "first week"]
  ];
  const result = importLectures(state, rows, uidFactory());
  assert.equal(result.added, 1);
  assert.equal(result.updated, 0);
  assert.deepEqual(result.skipped, []);
  assert.deepEqual(result.createdMasters, { teachers: 0, classes: 0, venues: 0 });
  const entry = state.entries[0];
  assert.equal(entry.day, "Monday");
  assert.equal(entry.classId, "c1");
  assert.equal(entry.teacherId, "t1"); // matched by alias TA
  assert.equal(entry.venueId, "v1");
  assert.equal(entry.start, "09:15");
  assert.equal(entry.end, "10:15");
  assert.equal(entry.notes, "first week");
});

test("importLectures auto-creates missing class, teacher and venue", () => {
  const state = freshState();
  const rows = [
    LECTURE_HEADER,
    ["Saturday", "MBA Sem 1", "MGT101", "Principles of Management", "Teacher Z",
     "Studio-2", "online studio", "10:15", "11:15", "", "", ""],
    ["Saturday", "MBA Sem 1", "MGT102", "Marketing", "TZ",
     "", "online", "11:20", "12:20", "", "", ""]
  ];
  const result = importLectures(state, rows, uidFactory());
  assert.equal(result.added, 2);
  assert.deepEqual(result.createdMasters, { teachers: 2, classes: 1, venues: 1 });
  assert.ok(findClass(state, "MBA Sem 1"));
  const full = findTeacher(state, "Teacher Z");
  assert.equal(full.alias, ""); // full name -> empty alias
  const short = findTeacher(state, "TZ");
  assert.equal(short.alias, "TZ"); // short token kept as alias
  assert.equal(findVenue(state, "Studio-2").type, "studio");
  assert.equal(state.entries[1].mode, "online-laptop"); // plain "online"
  assert.equal(state.entries[1].venueId, "");
});

test("importLectures updates a duplicate lecture instead of adding", () => {
  const state = freshState();
  const first = [
    LECTURE_HEADER,
    ["Monday", "B.Com Sem 1", "COM101", "Financial Accounting", "Teacher A",
     "Hall-1", "offline", "09:15", "10:15", "", "", ""]
  ];
  importLectures(state, first, uidFactory());
  const second = [
    LECTURE_HEADER,
    ["Monday", "B.Com Sem 1", "com101", "Financial Accounting", "Teacher B",
     "Room-201", "offline", "09:15", "10:30", "", "", "moved"]
  ];
  const result = importLectures(state, second, uidFactory());
  assert.equal(result.added, 0);
  assert.equal(result.updated, 1);
  assert.equal(state.entries.length, 1);
  assert.equal(state.entries[0].teacherId, "t2");
  assert.equal(state.entries[0].venueId, "v2");
  assert.equal(state.entries[0].end, "10:30");
  assert.equal(state.entries[0].notes, "moved");
});

test("importLectures defaults mode to offline and allows empty venue / subject code", () => {
  const state = freshState();
  const rows = [
    LECTURE_HEADER,
    ["Wednesday", "BCA Sem 1", "", "Programming Fundamentals", "Teacher B",
     "", "", "09:15", "10:15", "", "", ""]
  ];
  const result = importLectures(state, rows, uidFactory());
  assert.equal(result.added, 1);
  assert.equal(state.entries[0].mode, "offline");
  assert.equal(state.entries[0].venueId, ""); // clash report flags this
  assert.equal(state.entries[0].subjectCode, "");
});

test("importLectures accepts header variants and Excel fraction times", () => {
  const state = freshState();
  const rows = [
    ["Day", "Class Name", "Code", "Subject", "Teacher Name", "Room", "Type",
     "Start Time", "End Time"],
    ["Thu", "BCA Sem 1", "CS101", "Programming", "Teacher B", "Room-201",
     "in person", "0.3854167", "0.4270833"]
  ];
  const result = importLectures(state, rows, uidFactory());
  assert.equal(result.added, 1);
  assert.equal(state.entries[0].day, "Thursday");
  assert.equal(state.entries[0].start, "09:15");
  assert.equal(state.entries[0].end, "10:15");
  assert.equal(state.entries[0].mode, "offline");
});

test("importLectures skips invalid rows with reasons and creates no masters for them", () => {
  const state = freshState();
  const rows = [
    LECTURE_HEADER,
    ["Funday", "New Class", "X101", "Subject", "Teacher Z", "Hall-9", "offline", "09:15", "10:15", "", "", ""],
    ["Monday", "New Class", "X101", "Subject", "Teacher Z", "Hall-9", "offline", "10:15", "09:15", "", "", ""],
    ["Monday", "New Class", "", "", "Teacher Z", "Hall-9", "offline", "09:15", "10:15", "", "", ""],
    ["Monday", "New Class", "X101", "Subject", "Teacher Z", "Hall-9", "telepathy", "09:15", "10:15", "", "", ""],
    ["Monday", "", "X101", "Subject", "Teacher Z", "Hall-9", "offline", "09:15", "10:15", "", "", ""],
    ["", "", "", "", "", "", "", "", "", "", "", ""] // blank: silent
  ];
  const result = importLectures(state, rows, uidFactory());
  assert.equal(result.added, 0);
  assert.equal(result.skipped.length, 5);
  assert.deepEqual(result.skipped.map((s) => s.row), [2, 3, 4, 5, 6]);
  assert.match(result.skipped[0].reason, /day/i);
  assert.match(result.skipped[1].reason, /after start/i);
  assert.match(result.skipped[2].reason, /subject/i);
  assert.match(result.skipped[3].reason, /mode/i);
  assert.match(result.skipped[4].reason, /class/i);
  assert.deepEqual(result.createdMasters, { teachers: 0, classes: 0, venues: 0 });
  assert.equal(findClass(state, "New Class"), null);
});

/* ---------------- Templates ---------------- */

test("templateCSV headers are importable for every kind", () => {
  const importers = {
    teachers: importTeachers,
    classes: importClasses,
    venues: importVenues,
    lectures: importLectures
  };
  for (const kind of Object.keys(importers)) {
    const state = { settings: {}, teachers: [], venues: [], classes: [], entries: [] };
    const result = importers[kind](state, parseCSV(templateCSV(kind)), uidFactory());
    assert.ok(result.added > 0, kind + " template should add rows");
    assert.deepEqual(result.skipped, [], kind + " template should skip nothing");
  }
  assert.throws(() => templateCSV("bogus"), /Unknown template kind/);
});

test("all four templates import cleanly into one state in order", () => {
  const state = { settings: {}, teachers: [], venues: [], classes: [], entries: [] };
  const uid = uidFactory();
  assert.equal(importTeachers(state, parseCSV(templateCSV("teachers")), uid).added, 2);
  assert.equal(importClasses(state, parseCSV(templateCSV("classes")), uid).added, 2);
  assert.equal(importVenues(state, parseCSV(templateCSV("venues")), uid).added, 2);
  const lectures = importLectures(state, parseCSV(templateCSV("lectures")), uid);
  assert.equal(lectures.added, 2);
  assert.deepEqual(lectures.skipped, []);
  // Template lectures reference the template masters, so nothing is
  // auto-created.
  assert.deepEqual(lectures.createdMasters, { teachers: 0, classes: 0, venues: 0 });
  assert.ok(findClass(state, "B.Com Sem 1"));
});

/* ---------------- XLSX ---------------- */

// Build a minimal ZIP (CRC left as 0; the parser does not verify it).
function buildZip(entries) {
  const locals = [];
  const centrals = [];
  let offset = 0;
  for (const { name, data, method } of entries) {
    const nameBuf = Buffer.from(name, "utf8");
    const raw = Buffer.from(data, "utf8");
    const stored = method === 8 ? zlib.deflateRawSync(raw) : raw;

    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4);
    local.writeUInt16LE(method, 8);
    local.writeUInt32LE(stored.length, 18);
    local.writeUInt32LE(raw.length, 22);
    local.writeUInt16LE(nameBuf.length, 26);
    locals.push(local, nameBuf, stored);

    const central = Buffer.alloc(46);
    central.writeUInt32LE(0x02014b50, 0);
    central.writeUInt16LE(20, 4);
    central.writeUInt16LE(20, 6);
    central.writeUInt16LE(method, 10);
    central.writeUInt32LE(stored.length, 20);
    central.writeUInt32LE(raw.length, 24);
    central.writeUInt16LE(nameBuf.length, 28);
    central.writeUInt32LE(offset, 42);
    centrals.push(central, nameBuf);

    offset += 30 + nameBuf.length + stored.length;
  }
  const centralSize = centrals.reduce((sum, buf) => sum + buf.length, 0);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(entries.length, 8);
  eocd.writeUInt16LE(entries.length, 10);
  eocd.writeUInt32LE(centralSize, 12);
  eocd.writeUInt32LE(offset, 16);
  const zip = Buffer.concat([...locals, ...centrals, eocd]);
  return zip.buffer.slice(zip.byteOffset, zip.byteOffset + zip.byteLength);
}

test("parseXLSX reads shared strings, inline strings, numbers and sparse cells (deflated)", async () => {
  const sharedStrings =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<sst xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" count="3" uniqueCount="3">' +
    "<si><t>Day</t></si>" +
    "<si><t>Class</t></si>" +
    "<si><r><t>Teacher </t></r><r><t>A &amp; Co</t></r></si>" +
    "</sst>";
  const sheet =
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
    "<sheetData>" +
    '<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c>' +
    '<c r="D1" t="inlineStr"><is><t>Start</t></is></c></row>' +
    // Row 2 intentionally absent (blank spreadsheet row).
    '<row r="3"><c r="A3" t="s"><v>2</v></c>' +
    '<c r="C3"><v>0.3854166667</v></c>' +
    '<c r="D3" t="str"><f>TEXT(C3,"hh:mm")</f><v>09:15</v></c>' +
    '<c r="E3"/></row>' +
    "</sheetData></worksheet>";
  const buffer = buildZip([
    { name: "xl/sharedStrings.xml", data: sharedStrings, method: 8 },
    { name: "xl/worksheets/sheet1.xml", data: sheet, method: 8 }
  ]);
  const rows = await parseXLSX(buffer);
  assert.deepEqual(rows, [
    ["Day", "Class", "", "Start", ""],
    ["", "", "", "", ""],
    ["Teacher A & Co", "", "0.3854166667", "09:15", ""]
  ]);
  assert.equal(parseTime(rows[2][2]), "09:15");
});

test("parseXLSX reads a stored (uncompressed) sheet without shared strings", async () => {
  const sheet =
    '<worksheet><sheetData>' +
    '<row r="1"><c r="A1" t="inlineStr"><is><t>Name</t></is></c>' +
    '<c r="B1" t="inlineStr"><is><t>Alias</t></is></c></row>' +
    '<row r="2"><c r="A2" t="inlineStr"><is><t>Teacher A</t></is></c>' +
    '<c r="B2" t="inlineStr"><is><t>TA</t></is></c></row>' +
    "</sheetData></worksheet>";
  const buffer = buildZip([
    { name: "xl/worksheets/sheet1.xml", data: sheet, method: 0 }
  ]);
  const rows = await parseXLSX(buffer);
  assert.deepEqual(rows, [["Name", "Alias"], ["Teacher A", "TA"]]);

  // And those rows feed straight into an importer.
  const state = freshState();
  const result = importTeachers(state, rows, uidFactory());
  assert.equal(result.updated, 1);
});

test("parseXLSX rejects a non-XLSX buffer with CSV guidance", async () => {
  const junk = new TextEncoder().encode("this is not a zip file at all......").buffer;
  await assert.rejects(() => parseXLSX(junk), /save it as CSV/i);
});
