// Runs the real script from js/sync.js against a small stand-in for Google Sheets.
import { sheetScript } from "../js/sync.js";

export function fakeSheet(key, script = sheetScript(key)) {
  const tabs = new Map();
  const store = (v) => { // what Sheets does to a value that's written to a cell
    if (typeof v !== "string") return v;
    if (v.length > 50000) throw new Error("Your input contains more than the maximum of 50000 characters in a single cell.");
    if (v[0] === "'") return v.slice(1);
    if (v[0] === "=") return "#ERROR!";
    return v !== "" && !isNaN(v) ? Number(v) : v;
  };
  const tab = (name) => {
    const cells = [], formats = {}; let rows = 1000, cols = 26;
    const t = {
      cells, name, hidden: [],
      getLastColumn: () => Math.max(0, ...cells.map((r) => (r || []).reduce((n, c, i) => (c !== "" && c !== undefined ? i + 1 : n), 0))),
      setColumnWidth() {}, hideColumns(n) { t.hidden.push(n); },
      getLastRow: () => { let n = cells.length; while (n && !(cells[n - 1] || []).some((c) => c !== "" && c !== undefined)) n--; return n; },
      getMaxRows: () => rows, getMaxColumns: () => cols,
      insertRowsAfter: (_, n) => { rows += n; }, insertColumnsAfter: (_, n) => { cols += n; },
      setFrozenRows() {},
      getRange: (r, c, h = 1, w = 1) => {
        if (r + h - 1 > rows || c + w - 1 > cols) throw new Error("Those cells are out of bounds");
        const range = {
          getValues: () => Array.from({ length: h }, (_, i) => Array.from({ length: w }, (_, j) => cells[r - 1 + i]?.[c - 1 + j] ?? "")),
          setValues: (v) => { if (v.length !== h || v.some((x) => x.length !== w)) throw new Error("The number of columns does not match"); v.forEach((row, i) => { cells[r - 1 + i] ??= []; row.forEach((x, j) => (cells[r - 1 + i][c - 1 + j] = typeof x === "string" && formats[c + j] === "@" ? x : /^\d{4}-\d\d-\d\d$/.test(x) && formats[c + j] ? new Date(x + "T00:00") : store(x))); }); },
          clearContent: () => { for (let i = 0; i < h; i++) if (cells[r - 1 + i]) cells[r - 1 + i].fill(""); },
          getDisplayValues: () => range.getValues().map((row) => row.map((x) => (x instanceof Date ? x.toLocaleDateString("en-GB") : String(x)))),
          setValue: (x) => { range.setValues([[x]]); return range; },
          insertCheckboxes: () => range.setValues(Array.from({ length: h }, () => [false])),
          setNumberFormat: (f) => { formats[c] = f; return range; },
          setNote: () => range, setFontWeight: () => range, setWrap: () => range, setDataValidation: () => range,
        };
        return range;
      },
    };
    return t;
  };
  const book = { getSheetByName: (n) => tabs.get(n) || null, insertSheet: (n) => { const t = tab(n); tabs.set(n, t); return t; }, getNumSheets: () => tabs.size, getSpreadsheetTimeZone: () => "here" };
  const rule = { requireValueInList: () => rule, requireDate: () => rule, setAllowInvalid: () => rule, build: () => ({}) };
  const p = (n) => String(n).padStart(2, "0"); let ids = 0;
  const Utilities = { getUuid: () => String(++ids).padStart(12, "0") + "-0000", formatDate: (d) => `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}` };
  const out = (s) => ({ s, setMimeType() { return this; } });
  const { doPost } = new Function("SpreadsheetApp", "LockService", "ContentService", "Utilities", script + "\nreturn { doPost };")(
    { getActiveSpreadsheet: () => book, newDataValidation: () => rule }, { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) }, { createTextOutput: out, MimeType: { JSON: 1 } }, Utilities);
  return { tabs, post: (contents) => doPost({ postData: { contents } }).s };
}
