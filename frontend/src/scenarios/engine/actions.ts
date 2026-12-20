// The action list: turns the officer brief into jobs that can be given to a team and ticked off.
// Status and names are kept on this device only (localStorage); nothing is sent anywhere.
import type { Action, Brief, BriefItem } from "./brief";

export type Team = "drain" | "pump" | "access" | "inspect";
export type Status = "todo" | "doing" | "done";
export const STATUSES: Status[] = ["todo", "doing", "done"];
export const TASKS_KEY = "prithvi.tasks.v1";
/** A worst-case storm can flag over a hundred places; "maybe" places only fill the list up to this many. */
export const PLACE_LIMIT = 20;

export interface Task { id: string; team: Team; action: Action; item: BriefItem }
export interface TaskState { status: Status; owner: string; updatedAt: string }
export type TaskStates = Record<string, TaskState>;

const TEAM: Record<Action["kind"], Team> = { clear: "drain", pump: "pump", prepump: "pump", access: "access", inspect: "inspect" };

/** Places worth acting on: every place flagged for certain, then possible ones (in priority order) up to `limit`.
 * The rest of the possible places are counted as standby rather than dropped silently. */
export function actionPlaces(brief: Brief, limit = PLACE_LIMIT): { places: BriefItem[]; standby: number } {
  const byRank = (c: BriefItem["certainty"]) => brief.items.filter((i) => i.certainty === c).sort((a, b) => a.rank - b.rank);
  const sure = byRank("sure"), maybe = byRank("maybe");
  const added = maybe.slice(0, Math.max(0, limit - sure.length));
  return { places: [...sure, ...added], standby: maybe.length - added.length };
}

/** The id stays the same while the job stays the same, so a tick survives a re-run of the same storm. */
function taskId(zoneId: string, a: Action): string {
  return a.kind === "clear" ? `${zoneId}:clear:${[...a.inlets].sort().join("+")}` : `${zoneId}:${a.kind}`;
}

export function buildTasks(places: BriefItem[]): Task[] {
  return places.flatMap((item) => item.actions.map((action) => ({ id: taskId(item.zoneId, action), team: TEAM[action.kind], action, item })));
}

export function taskSummary(tasks: Task[], states: TaskStates) {
  const done = tasks.filter((t) => states[t.id]?.status === "done").length;
  const doing = tasks.filter((t) => states[t.id]?.status === "doing").length;
  const drains = new Set(tasks.flatMap((t) => (t.action.kind === "clear" ? t.action.inlets : [])));
  const facilities = new Set(tasks.flatMap((t) => (t.action.kind === "access" ? t.item.facilities.map((f) => f.id) : [])));
  return { total: tasks.length, done, doing, drains: drains.size, pumps: tasks.filter((t) => t.team === "pump").length, facilities: facilities.size };
}

export function loadTaskStates(): TaskStates {
  try {
    const raw = JSON.parse(localStorage.getItem(TASKS_KEY) ?? "{}") as unknown;
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw as TaskStates).filter(([, v]) => v && STATUSES.includes(v.status) && typeof v.owner === "string"));
  } catch { return {}; }
}

export function saveTaskStates(s: TaskStates): boolean {
  try { localStorage.setItem(TASKS_KEY, JSON.stringify(s)); return true; } catch { return false; }
}

export function updateTask(states: TaskStates, id: string, patch: Partial<Pick<TaskState, "status" | "owner">>, now: string): TaskStates {
  const old = states[id] ?? { status: "todo" as Status, owner: "", updatedAt: now };
  return { ...states, [id]: { ...old, ...patch, updatedAt: now } };
}

/** One CSV cell. Text starting like a spreadsheet formula gets a leading quote so Excel shows it as text. */
export function csvCell(v: string | number): string {
  let s = String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replaceAll('"', '""')}"` : s;
}

export interface CsvLabels { head: string[]; place: (i: BriefItem) => string; team: (t: Team) => string; job: (a: Action) => string; certainty: (c: BriefItem["certainty"]) => string; status: (s: Status) => string }

/** The action list for Excel. Starts with a byte-order mark so Excel reads Telugu text correctly. */
export function tasksCsv(ref: string, tasks: Task[], states: TaskStates, l: CsvLabels): string {
  const rows = tasks.map((t) => {
    const s = states[t.id];
    return [ref, t.item.rank, l.place(t.item), t.item.zoneId, t.item.lat, t.item.lon, l.team(t.team), l.job(t.action),
      l.certainty(t.item.certainty), s?.owner ?? "", l.status(s?.status ?? "todo"), s?.updatedAt ?? ""].map(csvCell).join(",");
  });
  return "\uFEFF" + [l.head.map(csvCell).join(","), ...rows].join("\r\n") + "\r\n";
}
