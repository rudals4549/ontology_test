import { Card, HTMLSelect, Icon, NonIdealState, Spinner, Switch } from "@blueprintjs/core";
import { useMemo, useState } from "react";
import { courseClockActive } from "../courseClock.ts";
import { BatchDetail } from "./BatchDetail.tsx";
import { BatchTable } from "./BatchTable.tsx";
import { computeMetrics, isBehind } from "./batchModel.ts";
import { MetricCards } from "./MetricCards.tsx";
import { useBatchData } from "./useBatchData.ts";
import "./batch-investigation.css";

const ALL = "";
const UNASSIGNED = "__unassigned__";

const asOfFormat = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

export function BatchInvestigation() {
  const { data, error } = useBatchData();
  const [status, setStatus] = useState(ALL);
  const [tank, setTank] = useState(ALL);
  const [behindOnly, setBehindOnly] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const selectedRow = data?.rows.find((r) => r.id === selectedId) ?? null;

  const metrics = useMemo(() => (data ? computeMetrics(data.rows) : null), [data]);

  const statuses = useMemo(() => [...new Set(data?.rows.map((r) => r.status))].sort(), [data]);
  const tanks = useMemo(() => {
    const byId = new Map<string, string>();
    for (const r of data?.rows ?? []) if (r.tankId) byId.set(r.tankId, r.tankName ?? r.tankId);
    return [...byId].sort((a, b) => a[1].localeCompare(b[1], undefined, { numeric: true }));
  }, [data]);

  const visible = useMemo(
    () =>
      (data?.rows ?? []).filter(
        (r) =>
          (status === ALL || r.status === status) &&
          (tank === ALL || (tank === UNASSIGNED ? r.tankId === null : r.tankId === tank)) &&
          (!behindOnly || isBehind(r.delta)),
      ),
    [data, status, tank, behindOnly],
  );

  if (error) return <NonIdealState icon="error" title="Could not load batches" description={error} className="bi-root" />;
  if (!data || !metrics) return <Spinner className="bi-root bi-spinner" />;

  return (
    <div className="bi-root">
      <header className="bi-header">
        <div className="bi-tile">
          <Icon icon="timeline-line-chart" size={24} />
        </div>
        <div>
          <div className="bi-title">Batch Investigation</div>
          <div className="bi-subtitle">
            {courseClockActive ? `As of ${asOfFormat.format(data.asOf)} UTC` : "As of now"}
          </div>
        </div>
      </header>

      <div className="bi-body">
        <MetricCards metrics={metrics} maintenanceSince={data.maintenanceSince} />

        <div className="bi-workspace">
          <Card className="bi-card" elevation={0}>
            <div className="bi-filters">
              <HTMLSelect aria-label="Status" value={status} onChange={(e) => setStatus(e.currentTarget.value)}>
                <option value={ALL}>All statuses</option>
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </HTMLSelect>
              <HTMLSelect aria-label="Tank" value={tank} onChange={(e) => setTank(e.currentTarget.value)}>
                <option value={ALL}>All tanks</option>
                <option value={UNASSIGNED}>Unassigned</option>
                {tanks.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name} ({id})
                  </option>
                ))}
              </HTMLSelect>
              <Switch
                className="bi-switch"
                label="Behind target only"
                checked={behindOnly}
                onChange={(e) => setBehindOnly(e.currentTarget.checked)}
              />
              <span className="bi-count">
                {visible.length} of {data.rows.length} batches
              </span>
            </div>
            <BatchTable rows={visible} selectedId={selectedId} onSelect={setSelectedId} />
          </Card>

          {selectedRow ? (
            <BatchDetail key={selectedRow.id} row={selectedRow} asOf={data.asOf} onClose={() => setSelectedId(null)} />
          ) : (
            <Card className="bi-card bi-detail" elevation={0}>
              <NonIdealState
                icon="document-open"
                title="No batch selected"
                description="Select a batch to investigate it here."
              />
            </Card>
          )}
        </div>
      </div>
    </div>
  );
}
