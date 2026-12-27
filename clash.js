/*
 * Class Timetable Builder — clash detection (pure logic, no DOM, no storage).
 *
 * Works in the browser (exposes window.TimetableClash) and in Node
 * (module.exports) so the same rules can be unit-tested with `node --test`.
 *
 * Overlap rule: start < otherEnd && otherStart < end.
 * Touching slots (one ends 10:15, the next starts 10:15) do NOT clash.
 */
(function (global) {
  "use strict";

  var DAYS = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

  function timeToMinutes(value) {
    if (typeof value !== "string") return NaN;
    var match = /^(\d{1,2}):(\d{2})$/.exec(value.trim());
    if (!match) return NaN;
    var hours = Number(match[1]);
    var minutes = Number(match[2]);
    if (hours > 23 || minutes > 59) return NaN;
    return hours * 60 + minutes;
  }

  function overlaps(a, b) {
    var aStart = timeToMinutes(a.start);
    var aEnd = timeToMinutes(a.end);
    var bStart = timeToMinutes(b.start);
    var bEnd = timeToMinutes(b.end);
    if ([aStart, aEnd, bStart, bEnd].some(Number.isNaN)) return false;
    return aStart < bEnd && bStart < aEnd;
  }

  function sameGroup(a, b, field) {
    var av = (a[field] || "").trim();
    var bv = (b[field] || "").trim();
    return av !== "" && av === bv;
  }

  function indexById(list) {
    var map = {};
    (list || []).forEach(function (item) {
      if (item && item.id) map[item.id] = item;
    });
    return map;
  }

  function detectClashes(state) {
    var errors = [];
    var warnings = [];
    state = state || {};
    var settings = state.settings || {};
    var teachers = indexById(state.teachers);
    var venues = indexById(state.venues);
    var classes = indexById(state.classes);
    var entries = (state.entries || []).filter(Boolean);

    function teacherName(entry) {
      var t = teachers[entry.teacherId];
      return t ? t.name + (t.alias ? " (" + t.alias + ")" : "") : "Unknown teacher";
    }
    function venueName(entry) {
      if (entry.mode === "online-laptop") return "Online (Laptop)";
      var v = venues[entry.venueId];
      return v ? v.code : "No venue";
    }
    function className(entry) {
      var c = classes[entry.classId];
      return c ? c.name : "Unknown class";
    }
    function describe(entry) {
      return (
        entry.day + " " + entry.start + "-" + entry.end + ", " +
        className(entry) + ", " + (entry.subjectCode || "no subject code") +
        ", " + teacherName(entry) + ", " + venueName(entry)
      );
    }

    /* ---- Per-entry validity errors ---- */
    entries.forEach(function (entry) {
      var start = timeToMinutes(entry.start);
      var end = timeToMinutes(entry.end);
      if (Number.isNaN(start) || Number.isNaN(end) || end <= start) {
        errors.push({
          type: "invalid-time",
          message: "Invalid time (" + describe(entry) + "): end time must be after start time.",
          entryIds: [entry.id]
        });
      }
      if (!entry.teacherId || !teachers[entry.teacherId]) {
        errors.push({
          type: "missing-teacher",
          message: "Missing teacher (" + describe(entry) + "): assign a teacher to this entry.",
          entryIds: [entry.id]
        });
      }
      if (entry.mode !== "online-laptop" && (!entry.venueId || !venues[entry.venueId])) {
        errors.push({
          type: "missing-venue",
          message:
            "Missing venue (" + describe(entry) + "): offline and online-studio " +
            "classes need a venue. Only online-laptop classes may have no venue.",
          entryIds: [entry.id]
        });
      }
    });

    /* ---- Pairwise clash errors ---- */
    for (var i = 0; i < entries.length; i++) {
      for (var j = i + 1; j < entries.length; j++) {
        var a = entries[i];
        var b = entries[j];
        if (a.day !== b.day || !overlaps(a, b)) continue;
        var combined = sameGroup(a, b, "combinedGroup");
        var elective = sameGroup(a, b, "electiveGroup");

        if (!combined && a.teacherId && a.teacherId === b.teacherId) {
          errors.push({
            type: "teacher-clash",
            message:
              "Teacher clash: " + teacherName(a) + " is booked twice on " + a.day +
              " at overlapping times — " + describe(a) + " and " + describe(b) + ".",
            entryIds: [a.id, b.id]
          });
        }

        if (
          !combined &&
          a.mode !== "online-laptop" &&
          b.mode !== "online-laptop" &&
          a.venueId &&
          a.venueId === b.venueId
        ) {
          errors.push({
            type: "venue-clash",
            message:
              "Venue clash: " + venueName(a) + " is booked twice on " + a.day +
              " at overlapping times — " + describe(a) + " and " + describe(b) + ".",
            entryIds: [a.id, b.id]
          });
        }

        if (!combined && !elective && a.classId && a.classId === b.classId) {
          errors.push({
            type: "class-clash",
            message:
              "Class clash: " + className(a) + " has two classes at overlapping times on " +
              a.day + " — " + describe(a) + " and " + describe(b) +
              ". If this is an elective split, give both entries the same elective group.",
            entryIds: [a.id, b.id]
          });
        }
      }
    }

    /* ---- Teacher sessions (combined entries count as one session) ---- */
    function teacherSessions() {
      var seen = {};
      var sessions = [];
      entries.forEach(function (entry) {
        if (!entry.teacherId) return;
        var group = (entry.combinedGroup || "").trim();
        var key = group
          ? entry.teacherId + "|" + entry.day + "|" + group + "|" + entry.start + "|" + entry.end
          : entry.id;
        if (seen[key]) return;
        seen[key] = true;
        sessions.push(entry);
      });
      return sessions;
    }
    var sessions = teacherSessions();

    /* ---- Overload warnings ---- */
    var defaultMax = Number(settings.maxClassesPerTeacherPerDay) || 0;
    var loadByTeacherDay = {};
    sessions.forEach(function (entry) {
      var key = entry.teacherId + "|" + entry.day;
      if (!loadByTeacherDay[key]) loadByTeacherDay[key] = [];
      loadByTeacherDay[key].push(entry);
    });
    Object.keys(loadByTeacherDay).forEach(function (key) {
      var list = loadByTeacherDay[key];
      var teacher = teachers[list[0].teacherId];
      var max = teacher && Number(teacher.maxPerDay) > 0 ? Number(teacher.maxPerDay) : defaultMax;
      if (max > 0 && list.length > max) {
        warnings.push({
          type: "teacher-overload",
          message:
            "Teacher overload: " + teacherName(list[0]) + " has " + list.length +
            " classes on " + list[0].day + " (limit " + max + ").",
          entryIds: list.map(function (e) { return e.id; })
        });
      }
    });

    /* ---- Back-to-back venue / mode change warnings ---- */
    var sessionsByTeacherDay = {};
    sessions.forEach(function (entry) {
      var key = entry.teacherId + "|" + entry.day;
      if (!sessionsByTeacherDay[key]) sessionsByTeacherDay[key] = [];
      sessionsByTeacherDay[key].push(entry);
    });
    Object.keys(sessionsByTeacherDay).forEach(function (key) {
      var list = sessionsByTeacherDay[key].slice().sort(function (x, y) {
        return timeToMinutes(x.start) - timeToMinutes(y.start);
      });
      for (var k = 1; k < list.length; k++) {
        var prev = list[k - 1];
        var next = list[k];
        var gap = timeToMinutes(next.start) - timeToMinutes(prev.end);
        if (Number.isNaN(gap) || gap < 0 || gap >= 15) continue;
        var venueChanged = (prev.venueId || "") !== (next.venueId || "");
        var modeChanged = prev.mode !== next.mode;
        if (!venueChanged && !modeChanged) continue;
        warnings.push({
          type: "tight-changeover",
          message:
            "Tight changeover: " + teacherName(next) + " has only " + gap +
            " minute(s) on " + next.day + " between " + describe(prev) +
            " and " + describe(next) + " — venue/mode change may be difficult.",
          entryIds: [prev.id, next.id]
        });
      }
    });

    /* ---- Same class + subject repeated on the same day ---- */
    var subjectGroups = {};
    entries.forEach(function (entry) {
      var code = (entry.subjectCode || "").trim().toUpperCase();
      if (!code || !entry.classId) return;
      var key = entry.classId + "|" + entry.day + "|" + code;
      if (!subjectGroups[key]) subjectGroups[key] = [];
      subjectGroups[key].push(entry);
    });
    Object.keys(subjectGroups).forEach(function (key) {
      var list = subjectGroups[key];
      if (list.length < 2) return;
      var hasNonOverlappingPair = false;
      for (var x = 0; x < list.length && !hasNonOverlappingPair; x++) {
        for (var y = x + 1; y < list.length; y++) {
          if (!overlaps(list[x], list[y])) hasNonOverlappingPair = true;
        }
      }
      if (!hasNonOverlappingPair) return;
      warnings.push({
        type: "subject-repeated",
        message:
          "Subject repeated: " + className(list[0]) + " has " +
          (list[0].subjectCode || "") + " " + list.length + " times on " + list[0].day +
          " (" + list.map(function (e) { return e.start + "-" + e.end; }).join(", ") +
          "). Check this is intended.",
        entryIds: list.map(function (e) { return e.id; })
      });
    });

    return { errors: errors, warnings: warnings };
  }

  var api = {
    DAYS: DAYS,
    timeToMinutes: timeToMinutes,
    overlaps: overlaps,
    detectClashes: detectClashes
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.TimetableClash = api;
})(typeof window !== "undefined" ? window : globalThis);
