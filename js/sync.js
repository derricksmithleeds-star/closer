// Keeps this device and the person's own Google Sheet in step.
// The address and key of the Sheet live only in this browser. They must never be put in the repository.
import { AREAS, MIN, blank, normalise, dateKey, addDays, clock, firstDay, daySummary, targetAt, targetSteps } from "./store.js";
import { addPage, takeRows } from "./rows.js";

export const SYNC_KEY = "closer.sync";
const FORMAT = 6; // raise this when the saved data gains something older versions would drop
const URL_RULE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[\w.-]+|macros)\/s\/[\w-]+\/exec$/;

/* ---------- what is shared ---------- */
/** A running timer stays on the device that started it. Everything else is shared. */
export const shared = (s) => {
  const { v, createdOn, welcomed, settings, tasks, targets, archive, days, labels, entries, asked, reviewed } = normalise(structuredClone(s));
  return ({ v, createdOn, welcomed, settings, tasks, ...(targets ? { targets } : {}), ...(archive ? { archive } : {}), days, labels, entries, asked, reviewed });
};
const isMap = (x) => x !== null && typeof x === "object" && !Array.isArray(x);
/** The same text for the same data, whatever order its keys are in. */
export const canon = (x) => JSON.stringify(x, (_, v) => (isMap(v) ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, v[k]])) : v)) ?? "";
const same = (a, b) => canon(a) === canon(b);
const hasIds = (a) => a.some((x) => isMap(x) && x.id !== undefined);
const byId = (a) => Object.fromEntries((a || []).map((x) => [x.id, x]));

/**
 * Three-way merge: `base` is what both sides last agreed on. A change on one side is kept;
 * if both changed the same thing, this device wins, but a change always beats a deletion.
 */
export function merge(base, mine, theirs) {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (mine === undefined || theirs === undefined) return mine ?? theirs;
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const old = Array.isArray(base) ? base : [];
    if (hasIds([...mine, ...theirs, ...old])) {
      const a = byId(old), b = byId(mine), c = byId(theirs);
      return [...new Set([...theirs, ...mine].map((x) => x.id))].map((id) => merge(a[id], b[id], c[id])).filter((x) => x !== undefined);
    }
    return [...theirs.filter((x) => mine.includes(x) || !old.includes(x)), ...mine.filter((x) => !theirs.includes(x) && !old.includes(x))];
  }
  if (isMap(mine) && isMap(theirs)) {
    const old = isMap(base) ? base : {}, out = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge(old[k], mine[k], theirs[k]);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  return mine;
}
/** A device still running an older version drops what it doesn't know (notes, subtask dates, targets) when it saves. Put them back. */
export function keepNotes(merged, ...known) {
  const tasks = merged.tasks.map((t) => {
    const was = known.map((k) => k?.tasks?.find((x) => x.id === t.id)).filter(Boolean);
    const fill = (x, from, keys) => ({ ...Object.fromEntries(keys.flatMap((k) => { const y = from.find((o) => k in o); return y && !(k in x) ? [[k, y[k]]] : []; })), ...x });
    return { ...fill(t, was, ["root", "target", "every", "details", "cut"]), subs: t.subs.map((x) => fill(x, was.flatMap((w) => w.subs).filter((y) => y.id === x.id), ["start", "date", "target", "details"])) };
  });
  const targets = merged.targets || known.find((k) => k?.targets)?.targets;
  const archive = merged.archive || known.find((k) => k?.archive)?.archive;
  return { ...merged, ...(targets ? { targets } : {}), ...(archive ? { archive } : {}), tasks, labels: merged.labels.map((l) => (l.notes ? l : { ...l, ...known.flatMap((k) => k?.labels || []).filter((x) => x.id === l.id && x.notes).slice(0, 1).map((x) => ({ notes: x.notes }))[0] })) };
}
/** First contact between this device and a Sheet that already has data: keep both, and use the Sheet's settings. */
export function firstMerge(mine, theirs) {
  const out = merge({ ...blank(), settings: mine.settings, createdOn: mine.createdOn, welcomed: mine.welcomed, days: {}, asked: {}, reviewed: {} }, mine, theirs);
  return { ...out, welcomed: true, createdOn: mine.entries.length || mine.tasks.length ? [mine.createdOn, theirs.createdOn].sort()[0] : theirs.createdOn };
}

/* ---------- pages people can read in the Sheet ---------- */
const text = (v) => "'" + v; // the apostrophe tells Sheets it's words, never a formula
const minutes = (ms) => Math.round((ms / MIN) * 10) / 10;
const seconds = (ms) => Math.round(ms / 1000);
export function pages(s, now) {
  const when = (t) => (t.repeat ? t.repeat.map((d) => ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][d]).join(", ") + (t.every === 2 ? " every 2 weeks" : "") : t.date);
  const days = [];
  for (let k = firstDay(s), end = dateKey(now); k <= end; k = addDays(k, 1)) {
    const d = daySummary(s, k, now);
    days.push([k, d.planned, d.done, ...AREAS.map((a) => minutes(d.areas[a])), minutes(d.lost), minutes(d.rest), d.total ? Math.round((d.good / d.total) * 100) : 0, d.total ? Math.round((d.lost / d.total) * 100) : 0, seconds(d.lost), d.times]);
  }
  const gone = (kind) => (s.archive || []).filter((x) => x.kind === kind).map((x) => x.item), deleted = new Set((s.archive || []).map((x) => x.id));
  const status = (t, done) => { const d = s.days[t.date]?.[t.id] || {}; return deleted.has(t.id) ? "Deleted" : t.repeat ? (t.until && t.until <= dateKey(now) ? (t.cut ? "Deleted" : "Stopped") : "Repeats") : done.length ? "Finished" : d.moved ? "Moved" : d.letGo ? "Let go" : d.removed ? "Deleted" : "To do"; };
  const targetName = (id) => id && (s.targets || []).find((t) => t.id === id)?.title;
  const doneOn = (id) => Object.keys(s.days).filter((k) => s.days[k]?.[id]?.done).sort();
  return {
    "Closer tasks": [["Task", "Area", "When", "Start", "Minutes", "Subtasks", "Times done", "Last done", "Status", "Time spent (min)", "Target"],
      ...[...s.tasks, ...gone("task")].map((t) => { const d = doneOn(t.id); return [text(t.title), t.area, text(when(t)), text(t.start), t.mins, text(t.subs.map((x) => x.title + (x.date || x.start ? ` (${[x.date, x.start].filter(Boolean).join(" ")})` : "")).join(", ")), d.length, d.at(-1) || "", status(t, d), minutes(s.entries.reduce((n, e) => n + (e.kind === "task" && e.ref === t.id ? e.end - e.start : 0), 0)), text([...new Set([t, ...t.subs].map((x) => targetName(x.target)).filter(Boolean))].join(", "))]; })],
    "Closer targets": [["Target", "Area", "Due date", "Due time", "Status", "Reached on", "Steps done", "Steps", "Time spent (min)", "Times rescheduled", "Reasons"],
      ...[...(s.targets || []), ...gone("target")].map((t) => { const r = targetSteps(s, t.id, dateKey(now)); return [text(t.title), t.area, t.date, text(t.time), deleted.has(t.id) ? "Deleted" : t.reached ? "Reached" : targetAt(t) < now ? "Past its date" : "In progress", t.reached ? dateKey(t.reached) : "", r.done, r.done + r.open.length, minutes(r.ms), (t.moves || []).length, text((t.moves || []).map((m) => m.reason).join(", "))]; })],
    "Closer time": [["Date", "Started", "Ended", "Minutes", "What", "Kind", "Area", "Seconds"],
      ...[...s.entries].sort((a, b) => b.start - a.start).map((e) => [dateKey(e.start), text(clock(e.start)), text(clock(e.end)), minutes(e.end - e.start), text((e.kind === "label" && s.labels.find((l) => l.id === e.ref)?.name) || (e.kind === "task" && s.tasks.find((t) => t.id === e.ref)?.title) || e.name), { task: "Task", label: "Distraction", break: "Break" }[e.kind], e.area || "", seconds(e.end - e.start)])],
    "Closer notes": [["Label", "Note to myself"], ...s.labels.flatMap((l) => (l.notes || []).map((n) => [text(l.name), text(n.text)]))],
    "Closer days": [["Date", "Planned", "Done", ...AREAS.map((a) => a + " (min)"), "Distracted (min)", "Breaks (min)", "What matters %", "Distracted %", "Distracted (sec)", "Times distracted"], ...days.reverse()],
  };
}

/* ---------- the script that goes in the Sheet ---------- */
export const newKey = () => [...crypto.getRandomValues(new Uint8Array(20))].map((b) => b.toString(16).padStart(2, "0")).join("");
export const sheetScript = (key) => `/**
 * Saves Closer to this Google Sheet. Keep this code private: the key below opens your data.
 * @OnlyCurrentDoc
 */
const KEY = "${key}";
const DATA = "Closer data (don't edit)";
const SCRIPT = 2;

function doGet() {
  return ContentService.createTextOutput("Your Sheet is ready. Copy this page's address and paste it into Closer.");
}

function doPost(e) {
  const lock = LockService.getScriptLock();
  let reply;
  try {
    lock.waitLock(20000);
    const ask = JSON.parse(e.postData.contents);
    reply = ask.key === KEY ? answer(ask) : { error: "key" };
    if (!reply.error) {
      reply.script = SCRIPT;
      const saved = !reply.conflict && reply.data === undefined;
      try { if (ask.add) reply.rows = added(ask.add, (saved && ask.marks) || []); } catch (err) { reply.addError = String(err); } // saving must work whatever happens on that page
    }
  } catch (err) {
    reply = { error: String(err) };
  } finally {
    lock.releaseLock();
  }
  return ContentService.createTextOutput(JSON.stringify(reply)).setMimeType(ContentService.MimeType.JSON);
}

function answer(ask) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  const sheet = book.getSheetByName(DATA) || book.insertSheet(DATA, book.getNumSheets());
  const rows = sheet.getLastRow() ? sheet.getRange(1, 1, sheet.getLastRow(), 1).getValues() : [];
  const rev = rows.length ? Number(String(rows[0][0]).slice(1)) : 0;
  if (rows.length && !(rev > 0)) return { error: "data" };
  const data = () => rows.slice(1).map((r) => String(r[0]).slice(1)).join("");
  if (ask.op !== "save") return ask.rev === rev ? { rev: rev } : { rev: rev, data: data() };
  if (ask.rev !== rev) return { rev: rev, data: data(), conflict: true };

  // Each cell holds up to 50,000 characters, so the data is cut into pieces. "~" keeps Sheets from reading them as numbers.
  const next = [["~" + (rev + 1)]];
  for (let i = 0; i < ask.data.length; i += 40000) next.push(["~" + ask.data.slice(i, i + 40000)]);
  fit(sheet, next);
  Object.keys(ask.pages || {}).forEach((name) => {
    const page = book.getSheetByName(name) || book.insertSheet(name, 0);
    fit(page, ask.pages[name]);
    page.setFrozenRows(1);
    page.getRange(1, 1, 1, ask.pages[name][0].length).setFontWeight("bold");
  });
  return { rev: rev + 1 };
}

/**
 * The page for adding tasks and targets. It belongs to the person: only the Ready, Status and hidden cells of a row are ever written.
 * Returns the rows that are ticked and not added yet.
 */
function added(spec, marks) {
  const book = SpreadsheetApp.getActiveSpreadsheet();
  let page = book.getSheetByName(spec.name);
  const fresh = !page;
  if (fresh) page = book.insertSheet(spec.name, 0);
  const wide = page.getLastColumn(), have = wide ? page.getRange(1, 1, 1, wide).getValues()[0].map((v) => String(v).trim()) : [];
  spec.columns.forEach((c) => { if (have.indexOf(c.name) < 0) { have.push(c.name); column(page, have.length, c); } });
  if (fresh) {
    page.setFrozenRows(1);
    page.getRange(2, 1, spec.examples.length, have.length).setValues(spec.examples.map((x) => have.map((name) => (name === "Ready" ? false : x[name] || ""))));
  }
  const last = page.getLastRow();
  if (last < 2) return [];
  const at = (name) => have.indexOf(name), range = page.getRange(2, 1, last - 1, have.length), values = range.getValues(), shown = range.getDisplayValues(), zone = book.getSpreadsheetTimeZone();
  const seen = {}, found = [];
  values.forEach((v, i) => {
    let id = String(v[at("Closer ID")]), status = String(v[at("Status")]), was = String(v[at("Added as")]);
    if (!id && v[at("Ready")] !== true) return;
    const put = (name, value) => page.getRange(i + 2, at(name) + 1).setValue(value), cells = {};
    spec.columns.forEach((c) => {
      if (c.own || c.name === "Ready") return;
      const x = v[at(c.name)];
      cells[c.name] = x instanceof Date ? (c.kind === "date" ? Utilities.formatDate(x, zone, "yyyy-MM-dd") : shown[i][at(c.name)]) : String(x).trim();
    });
    const typed = JSON.stringify(cells), mark = !seen[id] && marks.filter((m) => m.id === id)[0];
    if (mark) {
      put("Status", status = mark.status);
      if (mark.was) put("Added as", was = mark.was);
    }
    const done = status.indexOf("Added") === 0;
    if (id && (seen[id] || (done && was !== typed))) { // a copied row, or one changed after it was added
      put("Closer ID", ""); put("Added as", ""); put("Ready", false);
      put("Status", seen[id] ? "Copied. Tick Ready when you've changed it." : "Changed after it was added. Make changes in Closer, or tick Ready to add this as a new one.");
      return;
    }
    if (id) seen[id] = true;
    if (done || v[at("Ready")] !== true || !cells.Name) return;
    if (!id) put("Closer ID", id = "row-" + Utilities.getUuid().slice(0, 13));
    found.push({ id: id, status: status, was: typed, cells: cells });
  });
  return found;
}

function column(page, n, c) {
  if (page.getMaxColumns() < n) page.insertColumnsAfter(page.getMaxColumns(), n - page.getMaxColumns());
  page.getRange(1, n).setValue(c.name).setNote(c.note || "").setFontWeight("bold");
  if (c.width) page.setColumnWidth(n, c.width);
  const cells = page.getRange(2, n, page.getMaxRows() - 1, 1), rule = SpreadsheetApp.newDataValidation();
  if (c.kind === "check") cells.insertCheckboxes();
  if (c.kind === "list") cells.setDataValidation(rule.requireValueInList(c.list, true).build());
  if (c.kind === "date") cells.setNumberFormat("ddd d mmm yyyy").setDataValidation(rule.requireDate().setAllowInvalid(true).build());
  if (c.kind === "text") cells.setNumberFormat("@").setWrap(true); // plain text, so nothing typed is turned into something else
  if (c.hidden) page.hideColumns(n);
}

/** Writes the rows first and clears what's left over after, so the page is never empty in between. */
function fit(sheet, rows) {
  const width = rows[0].length, before = sheet.getLastRow();
  if (sheet.getMaxRows() < rows.length) sheet.insertRowsAfter(sheet.getMaxRows(), rows.length - sheet.getMaxRows());
  if (sheet.getMaxColumns() < width) sheet.insertColumnsAfter(sheet.getMaxColumns(), width - sheet.getMaxColumns());
  sheet.getRange(1, 1, rows.length, width).setValues(rows);
  if (before > rows.length) sheet.getRange(rows.length + 1, 1, before - rows.length, width).clearContent();
}
`;

/* ---------- connection details ---------- */
export const cleanUrl = (v) => { const u = String(v).trim().split(/[?#]/)[0]; return URL_RULE.test(u) ? u : null; };
export const makeCode = (c) => `closer:${c.key}:${c.url}`;
export function readCode(v) {
  const m = String(v).trim().match(/^closer:([0-9a-f]{40}):(.+)$/), url = m && cleanUrl(m[2]);
  return url ? { key: m[1], url } : null;
}

export const PROBLEMS = {
  reach: "Closer can't reach your Sheet. Check you're online, and that the deployment says Anyone under Who has access.",
  key: "The Sheet has a different key. Paste Closer's script into it again, then deploy it as a new version.",
  data: "The data page in your Sheet has been changed by hand. In Google Sheets, use File, Version history to put it back.",
  other: "Your Sheet gave an error. Closer will keep trying, and nothing on this device is lost.",
};
class Problem extends Error {}

/**
 * @param app { get(): state, set(shared): void, changed(): void } how to read, replace and announce the app's data
 * @param store localStorage, or something like it
 */
export function createSync(app, store, send = post) {
  let conf = read(), running = null, again = false, timer = null;
  const me = {
    problem: "", busy: false,
    get on() { return !!conf?.url; },
    get key() { return conf?.key; },
    get url() { return conf?.url; },
    /** True once the Sheet runs a script that can read the page for adding. */
    get canAdd() { return conf?.script >= 2; },
    get wrong() { return conf?.wrong || 0; },
    get savedAt() { return conf?.savedAt || 0; },
    get waiting() { return me.on && !same(shared(app.get()), conf.base); },
    prepare() { if (!conf) { conf = { key: newKey(), format: FORMAT }; keep(); } return conf.key; },
    connect(c) { conf = { ...conf, ...c, format: FORMAT, rev: -1, base: null, savedAt: 0 }; keep(); return me.now(); },
    disconnect() { clearTimeout(timer); conf = null; me.problem = ""; store.removeItem(SYNC_KEY); },
    /** A connection that never worked: keep the key, because the script may already hold it. */
    unlink() { clearTimeout(timer); conf = { key: conf.key, format: FORMAT }; me.problem = ""; keep(); },
    /** Another tab on this device has moved on. */
    reload() { conf = read(); },
    /** Forget what was last agreed, so an empty device is never mistaken for one where everything was deleted. */
    fresh() { if (conf?.url) { conf.base = null; conf.rev = -1; keep(); } },
    later() { if (me.on) { clearTimeout(timer); timer = setTimeout(me.now, 2500); } },
    now() {
      clearTimeout(timer);
      if (!me.on || app.get().example) return Promise.resolve(false);
      if (running) { again = true; return running; }
      me.busy = true; app.changed();
      running = round(conf).then(() => { me.problem = ""; return true; }, (e) => { me.problem = e instanceof Problem ? e.message : PROBLEMS.other; if (!(e instanceof Problem)) console.warn("Closer sync:", e); return false; })
        .finally(() => { running = null; me.busy = false; app.changed(); if (again) { again = false; me.later(); } });
      return running;
    },
  };
  function read() {
    let c = null;
    try { c = JSON.parse(store.getItem(SYNC_KEY)); } catch { return null; }
    if (c && c.format !== FORMAT) { c.format = FORMAT; if (c.url) c.rev = -1; } // this version understands more, so read the Sheet afresh
    return c;
  }
  function keep() { try { store.setItem(SYNC_KEY, JSON.stringify(conf)); } catch { /* the app already warns when saving fails */ } }

  async function ask(c, body) {
    const r = await send(c.url, { key: c.key, ...body });
    if (r.error) throw new Problem(PROBLEMS[r.error] || PROBLEMS.other);
    if (!(r.rev >= 0)) throw new Problem(PROBLEMS.other);
    return r;
  }
  async function round(c) {
    let marks = [];
    for (let i = 0; i < 6; i++) {
      const sent = shared(app.get()), dirty = !same(sent, c.base) && c.rev >= 0;
      const r = await ask(c, { ...(dirty ? { op: "save", rev: c.rev, data: JSON.stringify(sent), pages: pages(app.get(), Date.now()) } : { op: "load", rev: c.rev }), add: addPage(Date.now()), ...(marks.length ? { marks } : {}) });
      if (c !== conf) return; // disconnected, or connected to another Sheet, while waiting
      if (r.data === undefined) { // saved, or nothing new
        if (dirty) c.base = sent;
        c.rev = r.rev;
      } else if (r.data === "") c.rev = r.rev; // a new, empty Sheet: the next turn fills it
      else {
        let theirs = null;
        try { theirs = normalise(JSON.parse(r.data)); } catch { /* handled below */ }
        if (!theirs) throw new Problem(PROBLEMS.data);
        theirs = shared(theirs);
        const mine = shared(app.get());
        app.set(structuredClone(keepNotes(c.base ? merge(c.base, mine, theirs) : firstMerge(mine, theirs), mine, c.base))); // a copy: the app changes its data in place, and `base` must not move with it
        c.base = theirs; c.rev = r.rev;
      }
      c.script = r.script || 1;
      marks = [];
      if (r.rows) { // what was added on the Sheet is saved first and marked in the same step, so a row is never taken twice
        const got = takeRows(app.get(), r.rows, Date.now());
        marks = got.marks; c.wrong = got.wrong;
        if (got.tasks.length || got.targets.length) {
          const s = shared(app.get());
          app.set(structuredClone({ ...s, tasks: [...s.tasks, ...got.tasks], ...(got.targets.length ? { targets: [...(s.targets || []), ...got.targets] } : {}) }));
          app.added?.(got.tasks.length, got.targets.length);
        }
      }
      if (!marks.length && same(shared(app.get()), c.base)) { c.savedAt = Date.now(); keep(); return; }
      keep();
    }
    again = true;
  }
  return me;
}

async function post(url, body) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), 45000);
  try {
    // Plain text keeps this a simple request, which is the only kind a Google script accepts from another site.
    const r = await fetch(url, { method: "POST", body: JSON.stringify(body), headers: { "Content-Type": "text/plain;charset=utf-8" }, redirect: "follow", credentials: "omit", signal: stop.signal });
    return await r.json();
  } catch { throw new Problem(PROBLEMS.reach); } finally { clearTimeout(t); }
}
