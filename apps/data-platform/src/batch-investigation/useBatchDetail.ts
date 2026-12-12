import { useEffect, useState } from "react";
import { getAudit, getInstance, listFiltered, type AuditEntry, type InstanceData, type InstanceDetail } from "../api.ts";

export interface BatchDetailData {
  /** the batch with its links resolved one hop (recipe, tank, operator, quality tests, bottling runs) */
  batch: InstanceDetail;
  /** maintenance logs of the batch's tank (empty when it has none) */
  maintenance: InstanceData[];
  audit: AuditEntry[];
}

/** Loads the three sources the detail panel needs, in parallel. */
export function useBatchDetail(batchId: string, tankId: string | null) {
  const [data, setData] = useState<BatchDetailData | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setData(null);
    setError(null);
    Promise.all([
      getInstance("batch", batchId),
      tankId ? listFiltered("maintenanceLog", { targetType: "tank", targetId: tankId }) : Promise.resolve([]),
      getAudit("batch", batchId),
    ]).then(
      ([batch, maintenance, audit]) => !cancelled && setData({ batch, maintenance, audit }),
      (err: Error) => !cancelled && setError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [batchId, tankId]);

  return { data, error };
}
