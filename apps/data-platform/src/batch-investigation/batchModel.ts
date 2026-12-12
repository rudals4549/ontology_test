// Pure calculations for the Batch Investigation Workspace (no React, no fetching).

import type { InstanceData } from "../api.ts";

/** Sugar level this far (or more) above the target curve counts as "behind target". */
export const BEHIND_THRESHOLD = 0.008;
/** Deviations below this are on track (green); from here up to BEHIND_THRESHOLD is a warning (amber). */
export const AMBER_THRESHOLD = 0.005;
export const MAINTENANCE_WINDOW_DAYS = 7;

export type Level = "green" | "amber" | "red";

interface CurvePoint {
  day: number;
  value: number;
}

/** Reads a recipe's target_sugar_curve, stored as { "day_1": 1.05, "day_8": 1.012, ... }. */
export function parseCurve(curve: unknown): CurvePoint[] {
  if (!curve || typeof curve !== "object") return [];
  return Object.entries(curve as Record<string, unknown>)
    .flatMap(([key, value]) => {
      const match = /^day_(\d+(?:\.\d+)?)$/.exec(key);
      const n = Number(value);
      return match && Number.isFinite(n) ? [{ day: Number(match[1]), value: n }] : [];
    })
    .sort((a, b) => a.day - b.day);
}

/** Target sugar level on a given fermentation day: linear between curve points, flat outside them. */
export function targetAt(curve: unknown, day: number): number | null {
  const points = parseCurve(curve);
  const first = points[0];
  const last = points.at(-1);
  if (!first || !last) return null;
  if (day <= first.day) return first.value;
  if (day >= last.day) return last.value;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!;
    const b = points[i]!;
    if (day <= b.day) return a.value + ((b.value - a.value) * (day - a.day)) / (b.day - a.day);
  }
  return last.value;
}

/** current − target, rounded to 4 decimals so 1.018 − 1.013 is exactly 0.005 and not 0.00499999…. */
export function deviation(current: number, target: number): number {
  return Math.round((current - target) * 1e4) / 1e4;
}

/** Green < 0.005 <= amber < 0.008 <= red, in either direction. */
export function levelOf(delta: number): Level {
  const size = Math.abs(delta);
  if (size < AMBER_THRESHOLD) return "green";
  if (size < BEHIND_THRESHOLD) return "amber";
  return "red";
}

/** Behind target = sugar level is BEHIND_THRESHOLD or more above the curve (fermentation is slower than planned). */
export function isBehind(delta: number | null): boolean {
  return delta !== null && delta >= BEHIND_THRESHOLD;
}

const asNumber = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const asString = (v: unknown): string | null => (typeof v === "string" ? v : null);

export interface BatchRow {
  id: string;
  recipeName: string;
  status: string;
  daysFermenting: number | null;
  sugarLevel: number | null;
  /** target sugar level for today's fermentation day, from the recipe curve */
  target: number | null;
  /** sugarLevel − target; positive = behind */
  delta: number | null;
  tankId: string | null;
  tankName: string | null;
  recentTankMaintenance: boolean;
}

export function buildRows(
  batches: InstanceData[],
  recipes: InstanceData[],
  tanks: InstanceData[],
  recentlyMaintainedTankIds: Set<string>,
): BatchRow[] {
  const recipeById = new Map(recipes.map((r) => [String(r.id), r]));
  const tankById = new Map(tanks.map((t) => [String(t.id), t]));

  return batches.map((b) => {
    const recipe = recipeById.get(String(b.recipeId));
    const tankId = asString(b.assignedTankId);
    const days = asNumber(b.daysFermenting);
    const sugar = asNumber(b.currentSugarLevel);
    const target = recipe && days !== null ? targetAt(recipe.targetSugarCurve, days) : null;
    return {
      id: String(b.id),
      recipeName: asString(recipe?.name) ?? String(b.recipeId),
      status: String(b.status),
      daysFermenting: days,
      sugarLevel: sugar,
      target,
      delta: sugar !== null && target !== null ? deviation(sugar, target) : null,
      tankId,
      tankName: tankId ? (asString(tankById.get(tankId)?.name) ?? tankId) : null,
      recentTankMaintenance: tankId !== null && recentlyMaintainedTankIds.has(tankId),
    };
  });
}

/**
 * Tanks with maintenance in the `days` days up to `now`. A log's time is when it finished
 * (or started, if it is still open); logs dated after `now` are planned, not done, so they don't count.
 */
export function recentlyMaintainedTankIds(
  logs: InstanceData[],
  now: Date,
  days: number = MAINTENANCE_WINDOW_DAYS,
): { tankIds: Set<string>; windowStart: Date } {
  const windowStart = new Date(now.getTime() - days * 24 * 60 * 60 * 1000);
  const tankIds = new Set<string>();
  for (const log of logs) {
    if (log.targetType !== "tank") continue;
    const when = Date.parse(String(log.completedAt ?? log.startedAt ?? ""));
    if (!Number.isNaN(when) && when >= windowStart.getTime() && when <= now.getTime()) {
      tankIds.add(String(log.targetId));
    }
  }
  return { tankIds, windowStart };
}

export interface Metrics {
  fermenting: number;
  behindTarget: number;
  recentTankMaintenance: number;
}

export function computeMetrics(rows: BatchRow[]): Metrics {
  const fermenting = rows.filter((r) => r.status === "fermenting");
  return {
    fermenting: fermenting.length,
    behindTarget: fermenting.filter((r) => isBehind(r.delta)).length,
    recentTankMaintenance: fermenting.filter((r) => r.recentTankMaintenance).length,
  };
}
