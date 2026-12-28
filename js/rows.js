// Turns what the person typed on the Sheet's "Add to Closer" page into tasks and targets.
// The Sheet's script only passes rows along, so the page can change here without a new script.
import { AREAS, DAY_NAMES, addDays, atTime, dateKey, occursOn, openTargets, targetAt } from "./store.js";

const EXAMPLES = "Example. Type over it, or tick Ready to add it.";
export const addPage = (now) => ({
  name: "Add to Closer",
  columns: [
    { name: "Ready", kind: "check", width: 60, note: "Tick this when the row is finished. Closer only takes rows that are ticked." },
    { name: "Type", kind: "list", list: ["Task", "Target"], width: 80, note: "Task or Target. Left empty, it's a task." },
    { name: "Name", kind: "text", width: 230, note: "Anything on a new line under the name is kept as instructions." },
    { name: "Area", kind: "list", list: AREAS, width: 120, note: "A task with a target can leave this empty. It takes the target's area." },
    { name: "Date", kind: "date", width: 130, note: "The day of the task, or when the target is due. For a repeating task it's the first day, and can be left empty to start today." },
    { name: "Repeat on", kind: "text", width: 150, note: "Leave empty for one day only. Otherwise: Mon, Wed, Fri. Or: Every day, Weekdays, Weekends, Every 2 weeks on Saturday." },
    { name: "Until", kind: "date", width: 130, note: "The last day of a repeating task. Leave empty to carry on." },
    { name: "Start time", kind: "text", width: 90, note: "Like 07:30. Can be left empty." },
    { name: "Minutes", kind: "text", width: 80, note: "How long it should take. Left empty, it's 30." },
    { name: "Subtasks", kind: "text", width: 260, note: "Separate them with commas. For subtasks with instructions, leave an empty line between subtasks: the first line of each is its name, and the rest is kept as instructions." },
    { name: "Target", kind: "text", width: 180, note: "The name of the target this task belongs to, in Closer or on this page." },
    { name: "Status", kind: "text", own: true, width: 300, note: "Closer fills this in. Once a row says Added, make changes in Closer." },
    { name: "Closer ID", kind: "text", own: true, hidden: true },
    { name: "Added as", kind: "text", own: true, hidden: true },
  ],
  examples: [
    { Type: "Target", Name: "Run 5k without stopping", Area: "Health", Date: addDays(dateKey(now), 90), Status: EXAMPLES },
    { Type: "Task", Name: "Training run", Date: "", "Repeat on": "Mon, Wed, Fri", Until: addDays(dateKey(now), 90), "Start time": "07:30", Minutes: "40", Subtasks: "Warm up, Run, Stretch", Target: "Run 5k without stopping", Status: EXAMPLES },
    { Type: "Task", Name: "Bible study: Psalm 23", Area: "Jesus", Date: addDays(dateKey(now), 7), "Start time": "20:00", Minutes: "20", Status: EXAMPLES },
  ],
});

/* ---------- reading what was typed ---------- */
/** "7", "7.30", "07:30", "7:30 pm" and so on. Null when it can't be a time. */
export function readTime(v) {
  const m = String(v).trim().toLowerCase().match(/^(\d{1,2})(?:[:.](\d{2}))?(?:[:.]\d{2})?\s*([ap])?\.?(?:m\.?)?$/);
  if (!m) return null;
  let h = +m[1];
  if (m[3]) { if (h < 1 || h > 12) return null; h = (h % 12) + (m[3] === "p" ? 12 : 0); }
  return h < 24 && +(m[2] || 0) < 60 ? `${String(h).padStart(2, "0")}:${m[2] || "00"}` : null;
}
/** Weekday numbers, with Sunday as 0. Null when a word isn't a day. */
export function readDays(v) {
  const t = String(v).trim().toLowerCase();
  if (/^(every ?day|daily|all|each day)$/.test(t)) return [0, 1, 2, 3, 4, 5, 6];
  if (/^weekdays?$/.test(t)) return [1, 2, 3, 4, 5];
  if (/^weekends?$/.test(t)) return [0, 6];
  const names = DAY_NAMES.map((d) => d.toLowerCase());
  const days = t.split(/[\s,;/&+]+|\band\b/).filter(Boolean).map((w) => (w.length < 2 ? -1 : names.findIndex((d) => d.startsWith(w) || d.startsWith(w.replace(/s$/, "")))));
  return days.length && !days.includes(-1) ? [...new Set(days)].sort() : null;
}
/** How a task repeats: { days, every }. Days is undefined for one day only, and null when it can't be read. */
export function readRepeat(v, date) {
  const t = String(v ?? "").trim().toLowerCase();
  if (!t || /^(does not repeat|doesn't repeat|no|none|never|once)$/.test(t)) return { every: 1 };
  const two = t.match(/^(?:every (?:2|two|other|second) weeks?|fortnightly)(?: on)?\b/), one = t.match(/^(?:weekly|every week)(?: on)?\b/), rest = t.slice((two || one || [""])[0].length).trim();
  return { every: two ? 2 : 1, days: rest || !(two || one) ? readDays(rest) : date ? [new Date(atTime(date, "12:00")).getDay()] : null };
}
/** A real date in the Sheet arrives as year-month-day. Typed text in another form is refused, never guessed at. */
const readDate = (v) => (/^\d{4}-\d\d-\d\d$/.test(v) && dateKey(atTime(v)) === v ? v : null);
/** The first line is the name. Whatever is under it is kept exactly as it was written. */
const named = (v) => { const [first, ...rest] = String(v ?? "").trim().split("\n"); return { title: first.trim().slice(0, 80), details: rest.join("\n").trim() }; };
export const readSubs = (v) => {
  const t = String(v ?? "").replace(/\r\n?/g, "\n").trim();
  if (/\n[ \t]*\n/.test(t)) return t.split(/\n[ \t]*\n\s*/).map(named);
  return t.split(/\n|;/.test(t) ? /\n|;/ : ",").map(named).filter((x) => x.title);
};
const plain = (v) => String(v ?? "").trim();
const low = (v) => plain(v).toLowerCase().replace(/\s+/g, " ");

/**
 * @param rows what the script found: { id, status, was, cells }. The id stays with a row, so two devices reading it make the same task.
 * @returns new targets and tasks, and what to write back in each row's Status
 */
export function takeRows(s, rows, now) {
  const today = dateKey(now), out = { targets: [], tasks: [], marks: [], wrong: 0 }, goals = openTargets(s);
  const mark = (r, status, ok) => { if (!ok) out.wrong++; if (ok || r.status !== status) out.marks.push({ id: r.id, status, ...(ok ? { was: r.was } : {}) }); };
  const added = (r) => mark(r, `Added ${new Date(now).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}`, true);
  const isTarget = (r) => /^(target|goal|milestone)/.test(low(r.cells.Type));
  // Targets first, so a task can belong to one on the same page.
  for (const r of [...rows].sort((a, b) => isTarget(b) - isTarget(a))) {
    const c = r.cells, wrong = [];
    if ((s.targets || []).some((t) => t.id === r.id) || s.tasks.some((t) => t.id === r.id) || (s.archive || []).some((x) => x.id === r.id)) { added(r); continue; } // another device got here first
    const area = AREAS.find((a) => low(a) === low(c.Area)), date = readDate(plain(c.Date)), time = plain(c["Start time"]) ? readTime(c["Start time"]) : "", { title, details } = named(c.Name);
    if (plain(c.Area) && !area) wrong.push(`Area must be ${AREAS.slice(0, -1).join(", ")} or ${AREAS.at(-1)}.`);
    if (plain(c.Date) && !date) wrong.push("Double-click Date and pick it from the calendar.");
    if (time === null) wrong.push("Start time should look like 07:30.");

    if (isTarget(r)) {
      if (!plain(c.Area)) wrong.push("Choose an Area.");
      if (!plain(c.Date)) wrong.push("Choose the Date it's due.");
      if (date && time !== null && targetAt({ date, time }) <= now) wrong.push("That date has passed.");
      if (wrong.length) { mark(r, "To fix: " + wrong.join(" ")); continue; }
      const t = { id: r.id, title, area, date, time, reached: null, moves: [] };
      out.targets.push(t); goals.push(t); added(r);
      continue;
    }
    if (low(c.Type) && low(c.Type) !== "task") wrong.push("Type must be Task or Target.");
    const goal = plain(c.Target) ? goals.find((t) => low(t.title) === low(c.Target)) : null, mins = plain(c.Minutes) ? Math.round(+c.Minutes) : 30;
    if (plain(c.Target) && !goal) wrong.push(`There's no target called "${plain(c.Target).slice(0, 80)}". Check the spelling, or add it as a target first.`);
    if (!plain(c.Area) && !goal && !plain(c.Target)) wrong.push("Choose an Area.");
    if (!(mins >= 1 && mins <= 960)) wrong.push("Minutes should be a number from 1 to 960.");
    const { days: repeat, every } = readRepeat(c["Repeat on"], date), last = plain(c.Until) ? readDate(plain(c.Until)) : "", first = date || today;
    if (repeat === null) wrong.push("Repeat on should look like Mon, Wed, Fri. Or: Every day.");
    if (last === null) wrong.push("Double-click Until and pick it from the calendar.");
    if (repeat === undefined) {
      if (!plain(c.Date)) wrong.push("Choose a Date, or days to Repeat on.");
      if (date && date < today) wrong.push("That date has passed.");
      if (last && last !== date) wrong.push("Until needs days to Repeat on.");
    }
    const until = repeat && last ? addDays(last, 1) : null;
    let from = first; // starts on its first day from now on, which keeps every other week in step with the date given
    if (repeat && last !== null) {
      if (from < today) from = today;
      for (let i = 0; i < 14 && !occursOn({ repeat, every, from: first }, from); i++) from = addDays(from, 1);
      if (until && from >= until) wrong.push("None of those days come before Until.");
    }
    if (wrong.length) { mark(r, "To fix: " + wrong.join(" ")); continue; }
    out.tasks.push({ id: r.id, title, details, area: area || goal.area, mins, start: time, repeat: repeat || null, every, date: repeat ? null : date, from: repeat ? from : date, until, target: goal?.id || null,
      subs: readSubs(c.Subtasks).map((x, i) => ({ id: `${r.id}-${i}`, ...x, start: "", date: null, target: null })) });
    added(r);
  }
  return out;
}
