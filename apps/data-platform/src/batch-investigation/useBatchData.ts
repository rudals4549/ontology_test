import { useEffect, useState } from "react";
import { listAllInstances } from "../api.ts";
import { courseNow } from "../courseClock.ts";
import { buildRows, recentlyMaintainedTankIds, type BatchRow } from "./batchModel.ts";

export interface BatchData {
  rows: BatchRow[];
  /** the COURSE_NOW-based moment the metrics were computed at */
  asOf: Date;
  /** start of the "recent maintenance" window */
  maintenanceSince: Date;
}

/** Loads all batches plus what is needed to judge them: recipes (target curves), tanks and maintenance logs. */
export function useBatchData() {
  const [data, setData] = useState<BatchData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    Promise.all([
      listAllInstances("batch"),
      listAllInstances("recipe"),
      listAllInstances("tank"),
      listAllInstances("maintenanceLog"),
    ]).then(
      ([batches, recipes, tanks, logs]) => {
        if (cancelled) return;
        const asOf = courseNow();
        const { tankIds, windowStart } = recentlyMaintainedTankIds(logs, asOf);
        setData({ rows: buildRows(batches, recipes, tanks, tankIds), asOf, maintenanceSince: windowStart });
      },
      (err: Error) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, []);

  return { data, error };
}
