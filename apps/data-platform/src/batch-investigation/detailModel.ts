// Pure helpers for the batch detail panel.

import type { InstanceData } from "../api.ts";
import { parseCurve, targetAt } from "./batchModel.ts";

const DAY_MS = 24 * 60 * 60 * 1000;

export interface CurveRow {
  day: number;
  value: number;
  /** this row is the batch's current fermentation day */
  isToday: boolean;
  /** the value was interpolated because the curve has no point on that exact day */
  interpolated: boolean;
}

/**
 * The recipe's target curve as table rows, with the batch's current day marked. When the curve has
 * no point on that day, an interpolated row is inserted in the right place so the "today" value is always visible.
 */
export function curveRows(curve: unknown, today: number | null): CurveRow[] {
  const rows: CurveRow[] = parseCurve(curve).map((p) => ({
    day: p.day,
    value: p.value,
    isToday: today !== null && p.day === today,
    interpolated: false,
  }));
  if (today !== null && !rows.some((r) => r.isToday)) {
    const value = targetAt(curve, today);
    if (value !== null) {
      rows.push({ day: today, value, isToday: true, interpolated: true });
      rows.sort((a, b) => a.day - b.day);
    }
  }
  return rows;
}

export interface FermentationWindow {
  start: Date;
  end: Date;
}

/**
 * When the batch ferments: from its planned start for the recipe's fermentation days.
 * Without a recipe duration the window is open-ended up to `now`. Null if there is no start date.
 */
export function fermentationWindow(
  plannedStart: unknown,
  fermentationDays: unknown,
  now: Date,
): FermentationWindow | null {
  const startMs = typeof plannedStart === "string" ? Date.parse(plannedStart) : Number.NaN;
  if (Number.isNaN(startMs)) return null;
  const days = typeof fermentationDays === "number" && fermentationDays > 0 ? fermentationDays : null;
  const endMs = days !== null ? startMs + days * DAY_MS : Math.max(now.getTime(), startMs);
  return { start: new Date(startMs), end: new Date(endMs) };
}

/** A maintenance log counts when its time span overlaps the window (a log with only one timestamp is a point in time). */
export function maintenanceInWindow(log: InstanceData, window: FermentationWindow | null): boolean {
  if (!window) return false;
  const started = Date.parse(String(log.startedAt ?? log.completedAt ?? ""));
  const finished = Date.parse(String(log.completedAt ?? log.startedAt ?? ""));
  if (Number.isNaN(started) || Number.isNaN(finished)) return false;
  return started <= window.end.getTime() && finished >= window.start.getTime();
}

/** Newest first by the log's most relevant timestamp. */
export function sortMaintenanceNewestFirst(logs: InstanceData[]): InstanceData[] {
  const time = (l: InstanceData) => Date.parse(String(l.completedAt ?? l.startedAt ?? "")) || 0;
  return [...logs].sort((a, b) => time(b) - time(a));
}
