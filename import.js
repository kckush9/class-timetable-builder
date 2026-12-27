/*
 * Class Timetable Builder — CSV / XLSX import (pure logic, no DOM, no storage,
 * no external dependencies).
 *
 * Works in the browser (exposes window.TimetableImport) and in Node
 * (module.exports) so the same rules can be unit-tested with `node --test`.
 *
 * Import functions mutate the passed state object (pushing/updating items
 * in state.teachers / state.classes / state.venues / state.entries) and
 * return a summary: { added, updated, skipped: [{ row, reason }] } where
 * `row` is the 1-based spreadsheet row number (the header is row 1).
 * Lecture imports also return createdMasters counts for any
 * teacher/class/venue that had to be auto-created.
 *
 * Merge rule: an incoming row that matches an existing record (by name,
 * alias or code, case-insensitive) updates it instead of duplicating it.
 * Empty cells never blank out existing fields.
 */
(function (global) {
  "use strict";

  /* ------------------------------------------------------------------ */
  /* Small helpers                                                       */
  /* ------------------------------------------------------------------ */

  function asText(value) {
    if (value === null || value === undefined) return "";
    return String(value).trim();
  }

  // Comparison key: trimmed, inner whitespace collapsed, lowercased.
  function normText(value) {
    return asText(value).replace(/\s+/g, " ").toLowerCase();
  }

  function isBlankRow(row) {
    if (!row || !row.length) return true;
    return row.every(function (cell) { return asText(cell) === ""; });
  }

  var fallbackCounter = 0;
  function makeId(uidFn, prefix) {
    if (typeof uidFn === "function") return uidFn(prefix);
    fallbackCounter += 1;
    return prefix + "-import-" + fallbackCounter;
  }

  function ensureArrays(state) {
    ["teachers", "venues", "classes", "entries"].forEach(function (key) {
      if (!Array.isArray(state[key])) state[key] = [];
    });
  }

  /* ------------------------------------------------------------------ */
  /* CSV parsing                                                         */
  /* ------------------------------------------------------------------ */

  /*
   * parseCSV(text) -> array of rows (arrays of strings).
   * Handles a UTF-8 BOM, CRLF / CR / LF line endings, quoted fields,
   * quoted commas, escaped double-quotes ("") and quoted newlines.
   * A trailing newline does not produce an extra empty row; a blank line
   * in the middle yields a single-cell row [""] so spreadsheet row
   * numbers stay aligned (importers skip blank rows silently).
   */
  function parseCSV(text) {
    if (text === null || text === undefined) return [];
    var input = String(text);
    if (input.charCodeAt(0) === 0xfeff) input = input.slice(1);
    if (input === "") return [];

    var rows = [];
    var row = [];
    var field = "";
    var fieldStarted = false; // any char (or opening quote) seen for this field
    var inQuotes = false;

    function endField() {
      row.push(field);
      field = "";
      fieldStarted = false;
    }
    function endRow() {
      endField();
      rows.push(row);
      row = [];
    }

    for (var i = 0; i < input.length; i++) {
      var ch = input[i];
      if (inQuotes) {
        if (ch === '"') {
          if (input[i + 1] === '"') {
            field += '"';
            i += 1;
          } else {
            inQuotes = false;
          }
        } else {
          field += ch;
        }
      } else if (ch === '"' && !fieldStarted && field === "") {
        inQuotes = true;
        fieldStarted = true;
      } else if (ch === ",") {
        endField();
      } else if (ch === "\r") {
        if (input[i + 1] === "\n") i += 1;
        endRow();
      } else if (ch === "\n") {
        endRow();
      } else {
        field += ch;
        fieldStarted = true;
      }
    }
    // Flush the final row unless the text ended exactly on a line break.
    if (fieldStarted || field !== "" || row.length > 0) {
      endRow();
    }
    return rows;
  }

  function csvEscape(value) {
    var text = value === null || value === undefined ? "" : String(value);
    if (/[",\r\n]/.test(text)) {
      return '"' + text.replace(/"/g, '""') + '"';
    }
    return text;
  }

  /* ------------------------------------------------------------------ */
  /* Header / value normalisation                                        */
  /* ------------------------------------------------------------------ */

  // "Teacher Name" / "short_name" / "Max-Per.Day" -> "teachername" etc.
  function normalizeHeader(header) {
    return asText(header)
      .replace(/^\uFEFF/, "")
      .toLowerCase()
      .replace(/[\s_\-.]+/g, "");
  }

  /*
   * Map a header row to field indexes using alias lists.
   * spec: { fieldName: ["alias1", "alias2", ...] } with aliases already
   * in normalized form. The first column claiming a field wins.
   */
  function mapHeaders(headerRow, spec) {
    var index = {};
    (headerRow || []).forEach(function (header, col) {
      var normalized = normalizeHeader(header);
      if (!normalized) return;
      Object.keys(spec).forEach(function (field) {
        if (index[field] !== undefined) return;
        if (spec[field].indexOf(normalized) !== -1) index[field] = col;
      });
    });
    return index;
  }

  function cell(row, index, field) {
    var col = index[field];
    if (col === undefined || !row) return "";
    return asText(row[col]);
  }

  /*
   * parseTime(value) -> "HH:MM" (24h) or null.
   * Accepts "9:15", "09:15", "9:15 AM", "1:30 PM", "13:30", optional
   * seconds ("09:15:00"), and Excel day-fractions given as a number or a
   * numeric string (0.3854167 -> "09:15"). A full Excel serial with a
   * date part (e.g. 45000.3854167) uses only its fractional part.
   * A bare integer string like "9" is rejected as ambiguous.
   */
  function parseTime(value) {
    if (typeof value === "number") {
      return timeFromFraction(value);
    }
    var text = asText(value);
    if (!text) return null;

    var match = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(text);
    if (match) {
      var hours = Number(match[1]);
      var minutes = Number(match[2]);
      var seconds = match[3] === undefined ? 0 : Number(match[3]);
      if (minutes > 59 || seconds > 59) return null;
      if (match[4]) {
        if (hours < 1 || hours > 12) return null;
        var pm = match[4].toUpperCase() === "PM";
        if (pm && hours !== 12) hours += 12;
        if (!pm && hours === 12) hours = 0;
      } else if (hours > 23) {
        return null;
      }
      return formatTime(hours, minutes);
    }

    match = /^(\d{1,2})\s*([AaPp][Mm])$/.exec(text);
    if (match) {
      var h = Number(match[1]);
      if (h < 1 || h > 12) return null;
      var isPm = match[2].toUpperCase() === "PM";
      if (isPm && h !== 12) h += 12;
      if (!isPm && h === 12) h = 0;
      return formatTime(h, 0);
    }

    // Excel day-fraction / serial as a numeric string. Require a decimal
    // point or exponent so a bare "9" is not read as midnight.
    if (/^\d+\.\d+([eE][+-]?\d+)?$/.test(text) || /^\d+[eE][+-]?\d+$/.test(text)) {
      return timeFromFraction(Number(text));
    }
    return null;
  }

  function timeFromFraction(value) {
    if (typeof value !== "number" || !isFinite(value) || value < 0) return null;
    var fraction = value - Math.floor(value);
    var totalMinutes = Math.round(fraction * 24 * 60);
    if (totalMinutes >= 24 * 60) return null; // rounds up to 24:00
    return formatTime(Math.floor(totalMinutes / 60), totalMinutes % 60);
  }

  function formatTime(hours, minutes) {
    return (hours < 10 ? "0" : "") + hours + ":" + (minutes < 10 ? "0" : "") + minutes;
  }

  function timeToMinutes(hhmm) {
    var parts = hhmm.split(":");
    return Number(parts[0]) * 60 + Number(parts[1]);
  }

  var DAY_MAP = {
    monday: "Monday", mon: "Monday",
    tuesday: "Tuesday", tue: "Tuesday", tues: "Tuesday",
    wednesday: "Wednesday", wed: "Wednesday",
    thursday: "Thursday", thu: "Thursday", thur: "Thursday", thurs: "Thursday",
    friday: "Friday", fri: "Friday",
    saturday: "Saturday", sat: "Saturday",
    sunday: "Sunday", sun: "Sunday"
  };

  function parseDay(value) {
    var key = asText(value).toLowerCase().replace(/\.$/, "");
    return DAY_MAP[key] || null;
  }

  /*
   * parseMode(value) -> "offline" | "online-studio" | "online-laptop" | null.
   * Plain "online" maps to "online-laptop": when a sheet just says
   * "online" there is no studio booking implied, and the teacher is
   * assumed to teach from their own laptop. Empty input returns null;
   * the lecture importer applies the "offline" default itself.
   */
  function parseMode(value) {
    var key = asText(value)
      .toLowerCase()
      .replace(/[_-]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
    if (!key) return null;
    var modes = {
      "offline": "offline",
      "in person": "offline",
      "classroom": "offline",
      "physical": "offline",
      "face to face": "offline",
      "on campus": "offline",
      "online studio": "online-studio",
      "studio": "online-studio",
      "from studio": "online-studio",
      "online from studio": "online-studio",
      "studio online": "online-studio",
      "online laptop": "online-laptop",
      "laptop": "online-laptop",
      "own laptop": "online-laptop",
      "online from laptop": "online-laptop",
      "online from own laptop": "online-laptop",
      "home": "online-laptop",
      "from home": "online-laptop",
      "online from home": "online-laptop",
      "online": "online-laptop" // see note above
    };
    return modes[key] || null;
  }

  /* ------------------------------------------------------------------ */
  /* Lookups                                                             */
  /* ------------------------------------------------------------------ */

  function findTeacher(state, text) {
    var key = normText(text);
    if (!key || !state || !Array.isArray(state.teachers)) return null;
    var byName = null;
    var byAlias = null;
    state.teachers.forEach(function (teacher) {
      if (!teacher) return;
      if (!byName && normText(teacher.name) === key) byName = teacher;
      if (!byAlias && teacher.alias && normText(teacher.alias) === key) byAlias = teacher;
    });
    return byName || byAlias;
  }

  function findClass(state, text) {
    var key = normText(text);
    if (!key || !state || !Array.isArray(state.classes)) return null;
    var found = null;
    state.classes.forEach(function (cls) {
      if (!found && cls && normText(cls.name) === key) found = cls;
    });
    return found;
  }

  function findVenue(state, text) {
    var key = normText(text);
    if (!key || !state || !Array.isArray(state.venues)) return null;
    var byCode = null;
    var byName = null;
    state.venues.forEach(function (venue) {
      if (!venue) return;
      if (!byCode && normText(venue.code) === key) byCode = venue;
      if (!byName && normText(venue.name) === key) byName = venue;
    });
    return byCode || byName;
  }

  /* ------------------------------------------------------------------ */
  /* Shared import scaffolding                                           */
  /* ------------------------------------------------------------------ */

  function newResult() {
    return { added: 0, updated: 0, skipped: [] };
  }

  /*
   * If a required column is missing from the header, every non-blank
   * data row is skipped with the same reason. Returns true when the
   * caller should stop.
   */
  function missingColumn(rows, index, field, label, result) {
    if (index[field] !== undefined) return false;
    for (var i = 1; i < rows.length; i++) {
      if (isBlankRow(rows[i])) continue;
      result.skipped.push({
        row: i + 1,
        reason: 'Missing required "' + label + '" column in the header row.'
      });
    }
    return true;
  }

  /* ------------------------------------------------------------------ */
  /* Teachers                                                            */
  /* ------------------------------------------------------------------ */

  var TEACHER_HEADERS = {
    name: ["name", "teacher", "teachername"],
    alias: ["alias", "shortname", "shortform", "teacheralias", "teachershortname"],
    department: ["department", "faculty", "dept", "teacherdepartment"],
    maxPerDay: ["maxlecturesperday", "maxperday", "maxclassesperday", "maxlectures", "maxclasses"]
  };

  function parseMaxPerDay(text) {
    if (!text) return null;
    var value = Number(text);
    if (!isFinite(value) || value < 0) return null;
    return Math.round(value);
  }

  function importTeachers(state, rows, uidFn) {
    var result = newResult();
    if (!state || !Array.isArray(rows) || rows.length === 0) return result;
    ensureArrays(state);
    var index = mapHeaders(rows[0], TEACHER_HEADERS);
    if (missingColumn(rows, index, "name", "Name", result)) return result;

    for (var i = 1; i < rows.length; i++) {
      var row = rows[i];
      if (isBlankRow(row)) continue;
      var name = cell(row, index, "name");
      var alias = cell(row, index, "alias");
      var department = cell(row, index, "department");
      var maxPerDay = parseMaxPerDay(cell(row, index, "maxPerDay"));

      if (!name) {
        result.skipped.push({ row: i + 1, reason: "Missing teacher name." });
        continue;
      }

      // Match by name first, then by the alias column, then by treating
      // the name cell itself as an alias (sheets that list only "TA").
      var existing = null;
      var matchedViaNameCellAlias = false;
      state.teachers.forEach(function (teacher) {
        if (!existing && teacher && normText(teacher.name) === normText(name)) existing = teacher;
      });
      if (!existing && alias) {
        state.teachers.forEach(function (teacher) {
          if (!existing && teacher && teacher.alias && normText(teacher.alias) === normText(alias)) {
            existing = teacher;
          }
        });
      }
      if (!existing && !alias) {
        state.teachers.forEach(function (teacher) {
          if (!existing && teacher && teacher.alias && normText(teacher.alias) === normText(name)) {
            existing = teacher;
            matchedViaNameCellAlias = true;
          }
        });
      }

      if (existing) {
        if (!matchedViaNameCellAlias) existing.name = name;
        if (alias) existing.alias = alias;
        if (department) existing.department = department;
        if (maxPerDay !== null) existing.maxPerDay = maxPerDay;
        result.updated += 1;
      } else {
        state.teachers.push({
          id: makeId(uidFn, "teacher"),
          name: name,
          alias: alias,
          department: department,
          maxPerDay: maxPerDay === null ? 0 : maxPerDay
        });
        result.added += 1;
      }
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Classes                                                             */
  /* ------------------------------------------------------------------ */

  var CLASS_HEADERS = {
    name: ["class", "classname", "programme", "program"],
    semester: ["semester", "sem"]
  };

  // "1" / "Sem 1" / "Semester 1" -> "Sem 1"; "" when unusable.
  function semesterLabel(value) {
    var text = asText(value);
    if (!text) return "";
    var match = /(\d+)/.exec(text);
    if (match) return "Sem " + parseInt(match[1], 10);
    return text;
  }

  function classNameWithSemester(name, semesterValue) {
    var label = semesterLabel(semesterValue);
    if (!label) return name;
    var numberMatch = /^Sem (\d+)$/.exec(label);
    if (numberMatch) {
      var already = new RegExp("\\bsem(?:ester)?\\.?\\s*0*" + numberMatch[1] + "\\b", "i");
      if (already.test(name)) return name;
    } else if (normText(name).indexOf(normText(label)) !== -1) {
      return name;
    }
    return name + " " + label;
  }

  function importClasses(state, rows, uidFn) {
    var result = newResult();
    if (!state || !Array.isArray(rows) || rows.length === 0) return result;
    ensureArrays(state);
    var index = mapHeaders(rows[0], CLASS_HEADERS);
    if (missingColumn(rows, index, "name", "Class", result)) return result;

    for (var i = 1; i < rows.length; i++) {
      var row = rows[i];
      if (isBlankRow(row)) continue;
      var name = cell(row, index, "name");
      if (!name) {
        result.skipped.push({ row: i + 1, reason: "Missing class name." });
        continue;
      }
      var finalName = classNameWithSemester(name, cell(row, index, "semester"));
      if (findClass(state, finalName)) {
        result.updated += 1; // already known; classes carry no other fields
      } else {
        state.classes.push({ id: makeId(uidFn, "class"), name: finalName });
        result.added += 1;
      }
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Venues                                                              */
  /* ------------------------------------------------------------------ */

  var VENUE_TYPES = ["classroom", "hall", "lab", "studio", "other"];

  // Normalize a stated type; returns null when missing/unrecognisable.
  function normalizeVenueType(value) {
    var key = normText(value);
    if (!key) return null;
    if (VENUE_TYPES.indexOf(key) !== -1) return key;
    if (key.indexOf("studio") !== -1) return "studio";
    if (key.indexOf("lab") !== -1) return "lab";
    if (key.indexOf("hall") !== -1) return "hall";
    if (key.indexOf("class") !== -1 || key.indexOf("room") !== -1) return "classroom";
    return null;
  }

  // Guess from code/name text; defaults to "classroom".
  function guessVenueType(code, name) {
    var text = normText((code || "") + " " + (name || ""));
    if (text.indexOf("studio") !== -1) return "studio";
    if (text.indexOf("lab") !== -1) return "lab";
    if (text.indexOf("hall") !== -1) return "hall";
    return "classroom";
  }

  function importVenues(state, rows, uidFn) {
    var result = newResult();
    if (!state || !Array.isArray(rows) || rows.length === 0) return result;
    ensureArrays(state);

    // "Venue" alone is ambiguous: it is the code when there is no other
    // code column, otherwise it can serve as the name.
    var index = mapHeaders(rows[0], {
      code: ["code", "venuecode", "room", "roomcode"],
      name: ["venuename", "name", "fullname"],
      type: ["type", "venuetype"]
    });
    var venueCol = -1;
    (rows[0] || []).forEach(function (header, col) {
      if (venueCol === -1 && normalizeHeader(header) === "venue") venueCol = col;
    });
    if (venueCol !== -1) {
      if (index.code === undefined) index.code = venueCol;
      else if (index.name === undefined) index.name = venueCol;
    }
    if (index.code === undefined && index.name === undefined) {
      missingColumn(rows, index, "code", "Code", result);
      return result;
    }

    for (var i = 1; i < rows.length; i++) {
      var row = rows[i];
      if (isBlankRow(row)) continue;
      var code = cell(row, index, "code");
      var name = cell(row, index, "name");
      var typeText = cell(row, index, "type");
      if (!code && !name) {
        result.skipped.push({ row: i + 1, reason: "Missing venue code/name." });
        continue;
      }

      var existing = null;
      if (code) {
        state.venues.forEach(function (venue) {
          if (!existing && venue && normText(venue.code) === normText(code)) existing = venue;
        });
      }
      if (!existing && name) {
        state.venues.forEach(function (venue) {
          if (!existing && venue && normText(venue.name) === normText(name)) existing = venue;
        });
      }

      if (existing) {
        if (code) existing.code = code;
        if (name) existing.name = name;
        var statedType = normalizeVenueType(typeText);
        if (statedType) existing.type = statedType;
        result.updated += 1;
      } else {
        state.venues.push({
          id: makeId(uidFn, "venue"),
          code: code || name,
          name: name || code,
          type: normalizeVenueType(typeText) || guessVenueType(code, name)
        });
        result.added += 1;
      }
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Lectures                                                            */
  /* ------------------------------------------------------------------ */

  var LECTURE_HEADERS = {
    day: ["day", "weekday"],
    className: ["class", "classname", "programme", "program"],
    subjectCode: ["subjectcode", "code"],
    subjectName: ["subjectname", "subject"],
    teacher: ["teacher", "teachername", "alias", "teacheralias"],
    venue: ["venue", "venuecode", "room", "roomcode", "venuename"],
    mode: ["mode", "type", "classmode", "lecturemode", "deliverymode"],
    start: ["start", "starttime", "from", "fromtime"],
    end: ["end", "endtime", "to", "totime"],
    combinedGroup: ["combinedgroup", "combined"],
    electiveGroup: ["electivegroup", "elective"],
    notes: ["notes", "note", "remarks", "remark"]
  };

  function importLectures(state, rows, uidFn) {
    var result = newResult();
    result.createdMasters = { teachers: 0, classes: 0, venues: 0 };
    if (!state || !Array.isArray(rows) || rows.length === 0) return result;
    ensureArrays(state);
    var index = mapHeaders(rows[0], LECTURE_HEADERS);
    if (missingColumn(rows, index, "day", "Day", result)) return result;
    if (missingColumn(rows, index, "className", "Class", result)) return result;

    for (var i = 1; i < rows.length; i++) {
      var row = rows[i];
      if (isBlankRow(row)) continue;
      var rowNumber = i + 1;

      var dayText = cell(row, index, "day");
      var classText = cell(row, index, "className");
      var subjectCode = cell(row, index, "subjectCode");
      var subjectName = cell(row, index, "subjectName");
      var teacherText = cell(row, index, "teacher");
      var venueText = cell(row, index, "venue");
      var modeText = cell(row, index, "mode");
      var startText = cell(row, index, "start");
      var endText = cell(row, index, "end");
      var combinedGroup = cell(row, index, "combinedGroup");
      var electiveGroup = cell(row, index, "electiveGroup");
      var notes = cell(row, index, "notes");

      var day = parseDay(dayText);
      if (!day) {
        result.skipped.push({
          row: rowNumber,
          reason: dayText ? 'Invalid day: "' + dayText + '".' : "Missing day."
        });
        continue;
      }
      if (!classText) {
        result.skipped.push({ row: rowNumber, reason: "Missing class." });
        continue;
      }
      if (!subjectCode && !subjectName) {
        result.skipped.push({
          row: rowNumber,
          reason: "Missing subject code and subject name."
        });
        continue;
      }
      var start = parseTime(startText);
      if (!start) {
        result.skipped.push({
          row: rowNumber,
          reason: startText ? 'Invalid start time: "' + startText + '".' : "Missing start time."
        });
        continue;
      }
      var end = parseTime(endText);
      if (!end) {
        result.skipped.push({
          row: rowNumber,
          reason: endText ? 'Invalid end time: "' + endText + '".' : "Missing end time."
        });
        continue;
      }
      if (timeToMinutes(end) <= timeToMinutes(start)) {
        result.skipped.push({
          row: rowNumber,
          reason: "End time (" + end + ") must be after start time (" + start + ")."
        });
        continue;
      }
      var mode = null;
      if (modeText) {
        mode = parseMode(modeText);
        if (!mode) {
          result.skipped.push({
            row: rowNumber,
            reason: 'Invalid mode: "' + modeText + '". Use offline, online-studio or online-laptop.'
          });
          continue;
        }
      }

      /* Row is valid: resolve (and if needed auto-create) masters. */

      var cls = findClass(state, classText);
      if (!cls) {
        cls = { id: makeId(uidFn, "class"), name: classText };
        state.classes.push(cls);
        result.createdMasters.classes += 1;
      }

      var teacher = null;
      if (teacherText) {
        teacher = findTeacher(state, teacherText);
        if (!teacher) {
          // Short single token (e.g. "TA") is kept as both name and
          // alias; a full name gets an empty alias.
          var isShort = !/\s/.test(teacherText) && teacherText.length <= 4;
          teacher = {
            id: makeId(uidFn, "teacher"),
            name: teacherText,
            alias: isShort ? teacherText : "",
            department: "",
            maxPerDay: 0
          };
          state.teachers.push(teacher);
          result.createdMasters.teachers += 1;
        }
      }

      var venue = null;
      if (venueText) {
        venue = findVenue(state, venueText);
        if (!venue) {
          venue = {
            id: makeId(uidFn, "venue"),
            code: venueText,
            name: venueText,
            type: guessVenueType(venueText, venueText)
          };
          state.venues.push(venue);
          result.createdMasters.venues += 1;
        }
      }

      // Duplicate = same day + class + subject + start. The subject key
      // is the code, falling back to the name when no code is given.
      var subjectKey = normText(subjectCode || subjectName);
      var existing = null;
      state.entries.forEach(function (entry) {
        if (existing || !entry) return;
        if (
          entry.day === day &&
          entry.classId === cls.id &&
          entry.start === start &&
          normText(entry.subjectCode || entry.subjectName) === subjectKey
        ) {
          existing = entry;
        }
      });

      if (existing) {
        if (subjectCode) existing.subjectCode = subjectCode;
        if (subjectName) existing.subjectName = subjectName;
        if (teacher) existing.teacherId = teacher.id;
        if (venue) existing.venueId = venue.id;
        else if (mode === "online-laptop") existing.venueId = "";
        if (mode) existing.mode = mode;
        existing.end = end;
        if (combinedGroup) existing.combinedGroup = combinedGroup;
        if (electiveGroup) existing.electiveGroup = electiveGroup;
        if (notes) existing.notes = notes;
        result.updated += 1;
      } else {
        state.entries.push({
          id: makeId(uidFn, "entry"),
          day: day,
          classId: cls.id,
          subjectCode: subjectCode,
          subjectName: subjectName,
          teacherId: teacher ? teacher.id : "",
          // Empty venue is allowed through even for offline/studio;
          // the clash report flags it as a missing venue.
          venueId: venue ? venue.id : "",
          mode: mode || "offline",
          start: start,
          end: end,
          combinedGroup: combinedGroup,
          electiveGroup: electiveGroup,
          notes: notes
        });
        result.added += 1;
      }
    }
    return result;
  }

  /* ------------------------------------------------------------------ */
  /* Templates                                                           */
  /* ------------------------------------------------------------------ */

  var TEMPLATES = {
    teachers: [
      ["Name", "Alias", "Department", "Max Lectures Per Day"],
      ["Teacher A", "TA", "Commerce", "4"],
      ["Teacher B", "TB", "Computer Science", "4"]
    ],
    classes: [
      ["Class", "Semester"],
      ["B.Com", "1"],
      ["BCA", "1"]
    ],
    venues: [
      ["Code", "Venue Name", "Type"],
      ["Hall-1", "Hall 1", "hall"],
      ["Room-201", "Room 201", "classroom"]
    ],
    lectures: [
      ["Day", "Class", "Subject Code", "Subject Name", "Teacher", "Venue",
       "Mode", "Start", "End", "Combined Group", "Elective Group", "Notes"],
      ["Monday", "B.Com Sem 1", "COM101", "Financial Accounting", "Teacher A",
       "Hall-1", "offline", "09:15", "10:15", "", "", ""],
      ["Tuesday", "BCA Sem 1", "CS101", "Programming Fundamentals", "Teacher B",
       "", "online-laptop", "10:15", "11:15", "", "", ""]
    ]
  };

  function templateCSV(kind) {
    var rows = TEMPLATES[kind];
    if (!rows) {
      throw new Error(
        'Unknown template kind: "' + kind + '". Use teachers, classes, venues or lectures.'
      );
    }
    return rows
      .map(function (row) { return row.map(csvEscape).join(","); })
      .join("\r\n") + "\r\n";
  }

  /* ------------------------------------------------------------------ */
  /* Minimal XLSX reader (no libraries)                                  */
  /*                                                                     */
  /* An .xlsx file is a ZIP of XML parts. We read the ZIP central       */
  /* directory, extract xl/sharedStrings.xml (if present) and the       */
  /* first worksheet, and parse the sheet XML with string handling     */
  /* only (no DOMParser, so this also runs in Node).                     */
  /*                                                                     */
  /* Limitations: first worksheet only (xl/worksheets/sheet1.xml, else  */
  /* the first sheet part — workbook sheet order/names are not          */
  /* resolved); no ZIP64; only stored/deflate compression; formulas     */
  /* use their cached value; date-formatted cells come back as Excel    */
  /* serial-number strings (time fractions still parse via parseTime);  */
  /* merged cells only carry a value in their top-left cell.            */
  /* ------------------------------------------------------------------ */

  function decodeXmlEntities(text) {
    return String(text).replace(
      /&(#x[0-9a-fA-F]+|#\d+|amp|lt|gt|quot|apos);/g,
      function (whole, entity) {
        if (entity === "amp") return "&";
        if (entity === "lt") return "<";
        if (entity === "gt") return ">";
        if (entity === "quot") return '"';
        if (entity === "apos") return "'";
        var code = entity[1] === "x" || entity[1] === "X"
          ? parseInt(entity.slice(2), 16)
          : parseInt(entity.slice(1), 10);
        if (!isFinite(code) || code < 0 || code > 0x10ffff) return whole;
        return String.fromCodePoint(code);
      }
    );
  }

  // Text content of an XML fragment: unwrap CDATA, decode entities.
  function xmlText(fragment) {
    var cdata = /<!\[CDATA\[([\s\S]*?)\]\]>/.exec(fragment);
    if (cdata) return cdata[1];
    return decodeXmlEntities(fragment);
  }

  // Concatenate every <t> run in a fragment (shared-string / inlineStr).
  function concatTextRuns(fragment) {
    var withoutPhonetic = fragment.replace(/<rPh[\s\S]*?<\/rPh>/g, "");
    var parts = [];
    var re = /<t(?:\s[^>]*)?>([\s\S]*?)<\/t>/g;
    var match;
    while ((match = re.exec(withoutPhonetic)) !== null) {
      parts.push(xmlText(match[1]));
    }
    return parts.join("");
  }

  function parseSharedStrings(xml) {
    var strings = [];
    var re = /<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g;
    var match;
    while ((match = re.exec(xml)) !== null) {
      strings.push(match[1] === undefined ? "" : concatTextRuns(match[1]));
    }
    return strings;
  }

  function parseAttributes(attrText) {
    var attrs = {};
    var re = /([\w:.-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g;
    var match;
    while ((match = re.exec(attrText || "")) !== null) {
      attrs[match[1]] = decodeXmlEntities(match[2] !== undefined ? match[2] : match[3]);
    }
    return attrs;
  }

  function columnLettersToIndex(letters) {
    var index = 0;
    for (var i = 0; i < letters.length; i++) {
      index = index * 26 + (letters.charCodeAt(i) - 64); // A=1
    }
    return index - 1; // zero-based
  }

  function cellValue(innerXml, type, sharedStrings) {
    if (innerXml === undefined || innerXml === null) return "";
    if (type === "inlineStr") {
      var isMatch = /<is(?:\s[^>]*)?>([\s\S]*?)<\/is>/.exec(innerXml);
      return isMatch ? concatTextRuns(isMatch[1]) : "";
    }
    var vMatch = /<v(?:\s[^>]*)?>([\s\S]*?)<\/v>/.exec(innerXml);
    if (!vMatch) return "";
    var raw = xmlText(vMatch[1]).trim();
    if (type === "s") {
      var idx = parseInt(raw, 10);
      return idx >= 0 && idx < sharedStrings.length ? sharedStrings[idx] : "";
    }
    if (type === "b") return raw === "1" || raw.toLowerCase() === "true" ? "TRUE" : "FALSE";
    if (type === "e") return ""; // error cell
    // t="str" (formula string) and plain numbers: keep as-is. Numeric
    // time fractions stay numeric strings for parseTime.
    return raw;
  }

  function parseSheetXml(xml, sharedStrings) {
    var grid = {}; // "row,col" (zero-based) -> string
    var maxRow = -1;
    var maxCol = -1;
    var sequentialRow = 0;

    var rowRe = /<row\b([^>]*?)(?:\/>|>([\s\S]*?)<\/row>)/g;
    var rowMatch;
    while ((rowMatch = rowRe.exec(xml)) !== null) {
      var rowAttrs = parseAttributes(rowMatch[1]);
      var rowIndex = rowAttrs.r ? parseInt(rowAttrs.r, 10) - 1 : sequentialRow;
      if (!isFinite(rowIndex) || rowIndex < 0) rowIndex = sequentialRow;
      sequentialRow = rowIndex + 1;

      var inner = rowMatch[2];
      if (inner === undefined) continue; // self-closing empty row

      var sequentialCol = 0;
      var cellRe = /<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g;
      var cellMatch;
      while ((cellMatch = cellRe.exec(inner)) !== null) {
        var attrs = parseAttributes(cellMatch[1]);
        var colIndex = sequentialCol;
        var cellRowIndex = rowIndex;
        if (attrs.r) {
          var ref = /^([A-Za-z]+)(\d+)$/.exec(attrs.r.trim());
          if (ref) {
            colIndex = columnLettersToIndex(ref[1].toUpperCase());
            cellRowIndex = parseInt(ref[2], 10) - 1;
          }
        }
        sequentialCol = colIndex + 1;
        grid[cellRowIndex + "," + colIndex] = cellValue(cellMatch[2], attrs.t, sharedStrings);
        if (cellRowIndex > maxRow) maxRow = cellRowIndex;
        if (colIndex > maxCol) maxCol = colIndex;
      }
    }

    if (maxRow < 0) return [];
    var rows = [];
    for (var r = 0; r <= maxRow; r++) {
      var row = [];
      for (var c = 0; c <= maxCol; c++) {
        var value = grid[r + "," + c];
        row.push(value === undefined ? "" : value);
      }
      rows.push(row);
    }
    // Drop trailing fully-empty rows (interior blanks are kept so that
    // spreadsheet row numbers stay aligned).
    while (rows.length && isBlankRow(rows[rows.length - 1])) rows.pop();
    return rows;
  }

  /* ---- ZIP layer ---- */

  function toUint8Array(input) {
    if (input instanceof Uint8Array) return input;
    if (input instanceof ArrayBuffer) return new Uint8Array(input);
    if (typeof ArrayBuffer !== "undefined" && ArrayBuffer.isView && ArrayBuffer.isView(input)) {
      return new Uint8Array(input.buffer, input.byteOffset, input.byteLength);
    }
    throw new Error("parseXLSX expects an ArrayBuffer (or Uint8Array).");
  }

  function readUint16(bytes, offset) {
    return bytes[offset] | (bytes[offset + 1] << 8);
  }
  function readUint32(bytes, offset) {
    return (
      (bytes[offset] |
        (bytes[offset + 1] << 8) |
        (bytes[offset + 2] << 16) |
        (bytes[offset + 3] << 24)) >>> 0
    );
  }

  function decodeUtf8(bytes) {
    if (typeof TextDecoder !== "undefined") {
      return new TextDecoder("utf-8").decode(bytes);
    }
    var text = "";
    for (var i = 0; i < bytes.length; i += 8192) {
      text += String.fromCharCode.apply(null, bytes.subarray(i, i + 8192));
    }
    try {
      return decodeURIComponent(escape(text));
    } catch (err) {
      return text;
    }
  }

  function readZipEntries(bytes) {
    var invalid = new Error(
      "This does not look like a valid .xlsx file. Please check the file, " +
      "or save it as CSV and upload that instead."
    );
    if (bytes.length < 22) throw invalid;

    // Find the End Of Central Directory record (scan from the end,
    // allowing for a ZIP comment of up to 65535 bytes).
    var eocd = -1;
    var scanStart = Math.max(0, bytes.length - 22 - 65535);
    for (var i = bytes.length - 22; i >= scanStart; i--) {
      if (readUint32(bytes, i) === 0x06054b50) {
        var commentLength = readUint16(bytes, i + 20);
        if (i + 22 + commentLength === bytes.length) {
          eocd = i;
          break;
        }
      }
    }
    if (eocd === -1) throw invalid;

    var totalEntries = readUint16(bytes, eocd + 10);
    var centralOffset = readUint32(bytes, eocd + 16);
    if (totalEntries === 0xffff || centralOffset === 0xffffffff) {
      throw new Error(
        "This .xlsx file uses ZIP64, which is not supported. " +
        "Please save it as CSV and upload that instead."
      );
    }

    var entries = {};
    var order = [];
    var offset = centralOffset;
    for (var n = 0; n < totalEntries; n++) {
      if (offset + 46 > bytes.length || readUint32(bytes, offset) !== 0x02014b50) {
        throw invalid;
      }
      var method = readUint16(bytes, offset + 10);
      var compressedSize = readUint32(bytes, offset + 20);
      var nameLength = readUint16(bytes, offset + 28);
      var extraLength = readUint16(bytes, offset + 30);
      var commentLen = readUint16(bytes, offset + 32);
      var localOffset = readUint32(bytes, offset + 42);
      var name = decodeUtf8(bytes.subarray(offset + 46, offset + 46 + nameLength))
        .replace(/\\/g, "/")
        .replace(/^\.\//, "")
        .replace(/^\//, "");
      entries[name] = {
        method: method,
        compressedSize: compressedSize,
        localOffset: localOffset
      };
      order.push(name);
      offset += 46 + nameLength + extraLength + commentLen;
    }
    return { entries: entries, order: order };
  }

  function inflateRaw(bytes) {
    if (typeof DecompressionStream === "undefined") {
      throw new Error(
        "This browser cannot decompress .xlsx files. " +
        "Please save the file as CSV and upload that instead."
      );
    }
    var stream = new DecompressionStream("deflate-raw");
    var writer = stream.writable.getWriter();
    var reader = stream.readable.getReader();
    var chunks = [];
    var total = 0;

    function readAll() {
      return reader.read().then(function (result) {
        if (result.done) return null;
        chunks.push(result.value);
        total += result.value.length;
        return readAll();
      });
    }
    var reading = readAll();
    return writer
      .write(bytes)
      .then(function () { return writer.close(); })
      .then(function () { return reading; })
      .then(function () {
        var out = new Uint8Array(total);
        var pos = 0;
        chunks.forEach(function (chunk) {
          out.set(chunk, pos);
          pos += chunk.length;
        });
        return out;
      });
  }

  function extractEntry(bytes, entry) {
    var offset = entry.localOffset;
    if (offset + 30 > bytes.length || readUint32(bytes, offset) !== 0x04034b50) {
      throw new Error(
        "This .xlsx file appears to be damaged. " +
        "Please save it as CSV and upload that instead."
      );
    }
    var nameLength = readUint16(bytes, offset + 26);
    var extraLength = readUint16(bytes, offset + 28);
    var dataStart = offset + 30 + nameLength + extraLength;
    var compressed = bytes.subarray(dataStart, dataStart + entry.compressedSize);
    if (entry.method === 0) {
      return Promise.resolve(compressed);
    }
    if (entry.method === 8) {
      return inflateRaw(compressed);
    }
    throw new Error(
      "This .xlsx file uses an unsupported compression method (" + entry.method + "). " +
      "Please save it as CSV and upload that instead."
    );
  }

  /*
   * parseXLSX(arrayBuffer) -> Promise<rows> for the first worksheet.
   * Rows are dense arrays of strings starting at spreadsheet row 1.
   */
  function parseXLSX(arrayBuffer) {
    var bytes;
    var zip;
    try {
      bytes = toUint8Array(arrayBuffer);
      zip = readZipEntries(bytes);
    } catch (err) {
      return Promise.reject(err);
    }

    var sheetName = null;
    if (zip.entries["xl/worksheets/sheet1.xml"]) {
      sheetName = "xl/worksheets/sheet1.xml";
    } else {
      for (var i = 0; i < zip.order.length; i++) {
        if (/^xl\/worksheets\/[^/]+\.xml$/i.test(zip.order[i])) {
          sheetName = zip.order[i];
          break;
        }
      }
    }
    if (!sheetName) {
      return Promise.reject(new Error(
        "No worksheet was found in this .xlsx file. " +
        "Please save it as CSV and upload that instead."
      ));
    }

    var sharedEntry = zip.entries["xl/sharedStrings.xml"];
    var sharedPromise = sharedEntry
      ? extractEntry(bytes, sharedEntry).then(function (data) {
          return parseSharedStrings(decodeUtf8(data));
        })
      : Promise.resolve([]);

    return sharedPromise.then(function (sharedStrings) {
      return extractEntry(bytes, zip.entries[sheetName]).then(function (data) {
        return parseSheetXml(decodeUtf8(data), sharedStrings);
      });
    });
  }

  /* ------------------------------------------------------------------ */

  var api = {
    parseCSV: parseCSV,
    normalizeHeader: normalizeHeader,
    parseTime: parseTime,
    parseDay: parseDay,
    parseMode: parseMode,
    findTeacher: findTeacher,
    findClass: findClass,
    findVenue: findVenue,
    importTeachers: importTeachers,
    importClasses: importClasses,
    importVenues: importVenues,
    importLectures: importLectures,
    templateCSV: templateCSV,
    parseXLSX: parseXLSX
  };

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
  global.TimetableImport = api;
})(typeof window !== "undefined" ? window : globalThis);
