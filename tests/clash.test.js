"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const { detectClashes, overlaps, timeToMinutes } = require("../clash.js");

let counter = 0;
function entry(overrides) {
  counter += 1;
  return Object.assign(
    {
      id: "e" + counter,
      day: "Saturday",
      classId: "c1",
      subjectCode: "COM101",
      subjectName: "Dummy Subject",
      teacherId: "t1",
      venueId: "v1",
      mode: "offline",
      start: "09:15",
      end: "10:15",
      combinedGroup: "",
      electiveGroup: "",
      notes: ""
    },
    overrides || {}
  );
}

function state(entries, extra) {
  return Object.assign(
    {
      settings: { maxClassesPerTeacherPerDay: 4 },
      teachers: [
        { id: "t1", name: "Teacher A", alias: "TA", department: "Commerce", maxPerDay: 4 },
        { id: "t2", name: "Teacher B", alias: "TB", department: "Commerce", maxPerDay: 4 }
      ],
      venues: [
        { id: "v1", code: "Hall-1", name: "Hall 1", type: "hall" },
        { id: "v2", code: "Room-201", name: "Room 201", type: "classroom" }
      ],
      classes: [
        { id: "c1", name: "B.Com Sem 1" },
        { id: "c2", name: "BCA Sem 1" }
      ],
      entries
    },
    extra || {}
  );
}

function types(list) {
  return list.map((item) => item.type);
}

test("timeToMinutes and overlaps basics", () => {
  assert.equal(timeToMinutes("09:15"), 555);
  assert.equal(timeToMinutes("bad"), NaN);
  assert.equal(overlaps({ start: "09:15", end: "10:15" }, { start: "10:15", end: "11:15" }), false);
  assert.equal(overlaps({ start: "09:15", end: "10:15" }, { start: "10:00", end: "11:00" }), true);
});

test("teacher clash is an error", () => {
  const result = detectClashes(
    state([
      entry({ classId: "c1", venueId: "v1" }),
      entry({ classId: "c2", venueId: "v2", subjectCode: "CS101" })
    ])
  );
  assert.ok(types(result.errors).includes("teacher-clash"));
});

test("combined group exempts teacher, venue and class clashes", () => {
  const result = detectClashes(
    state([
      entry({ classId: "c1", combinedGroup: "COMB-1" }),
      entry({ classId: "c2", combinedGroup: "COMB-1" })
    ])
  );
  assert.deepEqual(result.errors, []);
});

test("venue clash is an error", () => {
  const result = detectClashes(
    state([
      entry({ classId: "c1", teacherId: "t1", venueId: "v1" }),
      entry({ classId: "c2", teacherId: "t2", venueId: "v1", subjectCode: "CS101" })
    ])
  );
  assert.ok(types(result.errors).includes("venue-clash"));
});

test("online-laptop entries never venue-clash and need no venue", () => {
  const result = detectClashes(
    state([
      entry({ classId: "c1", teacherId: "t1", venueId: "", mode: "online-laptop" }),
      entry({ classId: "c2", teacherId: "t2", venueId: "", mode: "online-laptop", subjectCode: "CS101" })
    ])
  );
  assert.deepEqual(result.errors, []);
});

test("class clash is an error", () => {
  const result = detectClashes(
    state([
      entry({ classId: "c1", teacherId: "t1", venueId: "v1" }),
      entry({ classId: "c1", teacherId: "t2", venueId: "v2", subjectCode: "COM102" })
    ])
  );
  assert.ok(types(result.errors).includes("class-clash"));
});

test("elective group exempts class clash for split groups", () => {
  const result = detectClashes(
    state([
      entry({ classId: "c1", teacherId: "t1", venueId: "v1", electiveGroup: "ELE-1" }),
      entry({
        classId: "c1",
        teacherId: "t2",
        venueId: "v2",
        subjectCode: "COM102",
        electiveGroup: "ELE-1"
      })
    ])
  );
  assert.deepEqual(result.errors, []);
});

test("touching slots do not clash", () => {
  const result = detectClashes(
    state([
      entry({ start: "09:15", end: "10:15" }),
      entry({ start: "10:15", end: "11:15", subjectCode: "COM102" })
    ])
  );
  assert.deepEqual(result.errors, []);
});

test("teacher overload is a warning", () => {
  const slots = [
    ["08:00", "09:00"],
    ["09:30", "10:30"],
    ["11:00", "12:00"],
    ["12:30", "13:30"],
    ["14:00", "15:00"]
  ];
  const entries = slots.map(([start, end], i) =>
    entry({ start, end, subjectCode: "COM10" + i, classId: i % 2 ? "c2" : "c1" })
  );
  const result = detectClashes(state(entries));
  assert.ok(types(result.warnings).includes("teacher-overload"));
});

test("missing venue for offline class is an error", () => {
  const result = detectClashes(state([entry({ venueId: "", mode: "offline" })]));
  assert.ok(types(result.errors).includes("missing-venue"));
});

test("missing venue for online-studio class is an error", () => {
  const result = detectClashes(state([entry({ venueId: "", mode: "online-studio" })]));
  assert.ok(types(result.errors).includes("missing-venue"));
});

test("missing teacher and invalid time are errors", () => {
  const result = detectClashes(
    state([entry({ teacherId: "", start: "11:00", end: "10:00" })])
  );
  assert.ok(types(result.errors).includes("missing-teacher"));
  assert.ok(types(result.errors).includes("invalid-time"));
});

test("tight venue changeover is a warning", () => {
  const result = detectClashes(
    state([
      entry({ start: "09:15", end: "10:15", venueId: "v1", classId: "c1" }),
      entry({ start: "10:20", end: "11:20", venueId: "v2", classId: "c2", subjectCode: "CS101" })
    ])
  );
  assert.ok(types(result.warnings).includes("tight-changeover"));
});

test("same subject repeated for a class on one day is a warning", () => {
  const result = detectClashes(
    state([
      entry({ start: "09:15", end: "10:15" }),
      entry({ start: "11:30", end: "12:30" })
    ])
  );
  assert.ok(types(result.warnings).includes("subject-repeated"));
});

test("different days never clash", () => {
  const result = detectClashes(
    state([entry({ day: "Saturday" }), entry({ day: "Sunday" })])
  );
  assert.deepEqual(result.errors, []);
});
