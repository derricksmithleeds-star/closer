// Made-up data for looking around. Nobody's real entries.
import { blank, atTime, addDays, dateKey, tasksOn, setDay, MIN, uid } from "./store.js";

export function exampleState(now = Date.now()) {
  const s = blank(now), today = dateKey(now), first = addDays(today, -20);
  Object.assign(s, { createdOn: first, welcomed: true, example: true });
  const every = [0, 1, 2, 3, 4, 5, 6], work = [1, 2, 3, 4, 5];
  const add = (id, title, area, start, mins, repeat, subs = []) =>
    s.tasks.push({ id, title, area, start, mins, repeat, date: null, from: first, until: null, subs: subs.map((t, i) => ({ id: id + i, title: t })) });
  add("pray", "Prayer and Bible reading", "Jesus", "07:15", 30, every);
  add("gym", "Exercise", "Health", "08:00", 60, [1, 3, 5, 6], ["Pack gym bag", "Workout at the gym", "Stretch", "Protein and water"]);
  add("deep", "Side hustle: one real step", "Productivity", "10:00", 90, work, ["Pick the one thing", "Do it", "Send or publish it"]);
  add("learn", "Learn something useful", "Productivity", "14:00", 45, [2, 4]);
  add("call", "Ring a friend or family", "Relationships", "18:30", 30, [0, 2, 4, 6]);
  add("walk", "Walk without my phone", "Health", "", 30, every);
  s.targets = [{ id: "g1", title: "First paying customer", area: "Productivity", date: addDays(today, 40), time: "", reached: null, moves: [] }];
  s.tasks.find((t) => t.id === "deep").target = "g1";
  s.labels = [
    { id: "l1", name: "An old relationship", about: "relationship", notes: [{ id: "n1", text: "It ended for good reasons, and I wrote them down when I was calm." }, { id: "n2", text: "I'm remembering the best days, not the ordinary ones." }] },
    { id: "l2", name: "Football", about: "scrolling" },
    { id: "l3", name: "What if I'd…", about: "mistake" },
  ];
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647; // the same example every time
  const put = (kind, ref, name, area, start, mins) => {
    const end = start + Math.round(mins) * MIN;
    if (end <= now) s.entries.push({ id: uid(), kind, ref, name, area, start, end, back: kind === "label" });
    return end <= now;
  };
  for (let k = first, n = 0; k <= today; k = addDays(k, 1), n++) {
    for (const t of tasksOn(s, k)) {
      if (rnd() > 0.62 + n * 0.012) continue;
      const begin = t.start || "20:00";
      if (put("task", t.id, t.title, t.area, atTime(k, begin), t.mins * (0.7 + rnd() * 0.35))) setDay(s, k, t.id, { done: true, subs: t.subs.map((x) => x.id) });
    }
    put("label", "l1", "An old relationship", null, atTime(k, "21:00"), 12 + rnd() * (70 - n * 2.4));
    if (rnd() > 0.35) put("label", "l2", "Football", null, atTime(k, "13:00"), 10 + rnd() * 40);
    if (rnd() > 0.7) put("label", "l3", "What if I'd…", null, atTime(k, "16:00"), 8 + rnd() * 25);
    put("break", "", "Break", null, atTime(k, "12:00"), 30);
  }
  s.reviewed[addDays(today, -1)] = true;
  return s;
}
