import { Button, Callout, Collapse, HTMLTable, Icon, Section, Spinner, Tag, Tooltip } from "@blueprintjs/core";
import { useMemo, useState, type ReactNode } from "react";
import type { AuditEntry, InstanceData } from "../api.ts";
import { levelOf, type BatchRow, type Level } from "./batchModel.ts";
import { curveRows, fermentationWindow, maintenanceInWindow, sortMaintenanceNewestFirst } from "./detailModel.ts";
import { useBatchDetail, type BatchDetailData } from "./useBatchDetail.ts";

const utcDate = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });
const utcDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const localDateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "medium" });

/** Date only for midnight-UTC values (dates are stored that way), otherwise date and time. */
function fmtDate(value: unknown): string {
  const d = new Date(String(value ?? ""));
  if (Number.isNaN(d.getTime())) return "—";
  const midnight = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  return (midnight ? utcDate : utcDateTime).format(d);
}

const num = (v: unknown, digits?: number) =>
  typeof v === "number" ? (digits === undefined ? String(v) : v.toFixed(digits)) : "—";
const LEVEL_INTENT: Record<Level, "success" | "warning" | "danger"> = { green: "success", amber: "warning", red: "danger" };
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(3)}`;

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="bi-field">
      <div className="bi-field-label">{label}</div>
      <div className="bi-field-value">{children}</div>
    </div>
  );
}

const Empty = ({ children }: { children: ReactNode }) => <div className="bi-empty-note">{children}</div>;

interface BatchDetailProps {
  row: BatchRow;
  /** COURSE_NOW-based current time */
  asOf: Date;
  onClose: () => void;
}

export function BatchDetail({ row, asOf, onClose }: BatchDetailProps) {
  const { data, error } = useBatchDetail(row.id, row.tankId);

  return (
    <div className="bi-panel">
      <div className="bi-panel-header">
        <div>
          <div className="bi-panel-title">{row.id}</div>
          <div className="bi-subtitle">{row.recipeName}</div>
        </div>
        <Tag minimal intent={row.status === "fermenting" ? "success" : undefined}>
          {row.status}
        </Tag>
        <Button minimal icon="cross" aria-label="Close detail panel" className="bi-panel-close" onClick={onClose} />
      </div>

      {error && (
        <Callout intent="danger" icon="error" title="Could not load batch details">
          {error}
        </Callout>
      )}
      {!data && !error && <Spinner className="bi-panel-spinner" />}
      {data && <Sections row={row} data={data} asOf={asOf} />}
    </div>
  );
}

function Sections({ row, data, asOf }: { row: BatchRow; data: BatchDetailData; asOf: Date }) {
  const { batch, maintenance, audit } = data;
  const props = batch.properties;
  const recipe = (batch.links.outbound.recipe?.data ?? null) as InstanceData | null;
  const tank = (batch.links.outbound.assignedTank?.data ?? null) as InstanceData | null;
  const tests = (batch.links.inbound.qualityTests?.data ?? []) as InstanceData[];

  const today = typeof props.daysFermenting === "number" ? props.daysFermenting : null;
  const window = useMemo(
    () => fermentationWindow(props.plannedStart, recipe?.fermentationDays, asOf),
    [props.plannedStart, recipe?.fermentationDays, asOf],
  );

  return (
    <>
      <Section title="Batch" icon="cube" compact collapsible className="bi-section">
        <div className="bi-section-body">
          <Field label="Sugar level">
            {row.sugarLevel === null ? (
              "—"
            ) : (
              <span className="bi-inline">
                {row.sugarLevel.toFixed(3)}
                {row.target !== null && row.delta !== null && (
                  <>
                    <span className="bi-muted">target {row.target.toFixed(3)}</span>
                    <Tag minimal intent={LEVEL_INTENT[levelOf(row.delta)]}>
                      {signed(row.delta)}
                    </Tag>
                  </>
                )}
              </span>
            )}
          </Field>
          <Field label="Temperature">{typeof props.currentTemperature === "number" ? `${props.currentTemperature} °C` : "—"}</Field>
          <Field label="Days fermenting">{num(props.daysFermenting)}</Field>
          <Field label="Planned start">{fmtDate(props.plannedStart)}</Field>
          <Field label="Last operator note">
            {props.lastOperatorNote ? <span className="bi-note">{String(props.lastOperatorNote)}</span> : "—"}
          </Field>
        </div>
      </Section>

      <Section title="Recipe" icon="properties" compact collapsible className="bi-section">
        <div className="bi-section-body">
          {!recipe ? (
            <Empty>No recipe linked.</Empty>
          ) : (
            <>
              <Field label="Name">{String(recipe.name)}</Field>
              <Field label="Fermentation days">{num(recipe.fermentationDays)}</Field>
              <Field label="Sensitivity notes">
                {recipe.notes ? <span className="bi-note">{String(recipe.notes)}</span> : <span className="bi-muted">None recorded</span>}
              </Field>
              <div className="bi-subhead">Target sugar curve</div>
              <CurveTable curve={recipe.targetSugarCurve} today={today} />
            </>
          )}
        </div>
      </Section>

      <Section title="Tank & Maintenance" icon="wrench" compact collapsible className="bi-section">
        <div className="bi-section-body">
          {!tank ? (
            <Empty>No tank assigned.</Empty>
          ) : (
            <>
              <Field label="Tank">
                <span className="bi-inline">
                  {String(tank.name)} <span className="bi-muted">{String(tank.id)}</span>
                  <Tag minimal intent={tank.status === "fermenting" ? "success" : undefined}>
                    {String(tank.status)}
                  </Tag>
                </span>
              </Field>
              <Field label="Fermentation window">
                {window ? `${utcDate.format(window.start)} – ${utcDate.format(window.end)}` : <span className="bi-muted">No start date</span>}
              </Field>
              <div className="bi-subhead">Maintenance history</div>
              <MaintenanceTable logs={maintenance} window={window} />
            </>
          )}
        </div>
      </Section>

      <Section
        title="Quality Tests"
        icon="lab-test"
        compact
        collapsible
        className="bi-section"
        rightElement={<Tag minimal round>{tests.length}</Tag>}
      >
        <div className="bi-section-body">
          <QualityTests tests={tests} />
        </div>
      </Section>

      <Section
        title="Audit"
        icon="history"
        compact
        collapsible
        className="bi-section"
        rightElement={<Tag minimal round>{audit.length}</Tag>}
      >
        <div className="bi-section-body">
          <AuditList entries={audit} />
        </div>
      </Section>
    </>
  );
}

function CurveTable({ curve, today }: { curve: unknown; today: number | null }) {
  const rows = curveRows(curve, today);
  if (rows.length === 0) return <Empty>No target curve.</Empty>;
  return (
    <HTMLTable compact className="bi-mini-table">
      <thead>
        <tr>
          <th>Day</th>
          <th>Target sugar level</th>
          <th />
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={`${r.day}-${r.interpolated}`} className={r.isToday ? "bi-today" : undefined}>
            <td>{r.day}</td>
            <td>{r.value.toFixed(3)}</td>
            <td>
              {r.isToday && (
                <Tag intent="primary" minimal>
                  {r.interpolated ? "Today (interpolated)" : "Today"}
                </Tag>
              )}
            </td>
          </tr>
        ))}
      </tbody>
    </HTMLTable>
  );
}

function MaintenanceTable({ logs, window }: { logs: InstanceData[]; window: ReturnType<typeof fermentationWindow> }) {
  if (logs.length === 0) return <Empty>No maintenance recorded for this tank.</Empty>;
  return (
    <div className="bi-list">
      {sortMaintenanceNewestFirst(logs).map((log) => {
        const during = maintenanceInWindow(log, window);
        const finished = log.completedAt ? fmtDate(log.completedAt) : null;
        const started = log.startedAt ? fmtDate(log.startedAt) : null;
        return (
          <div key={String(log.id)} className={`bi-list-item${during ? " bi-flagged" : ""}`}>
            <div className="bi-list-head">
              <span className="bi-strong">{String(log.type)}</span>
              <Tag minimal>{String(log.status)}</Tag>
              {during && window && (
                <Tooltip
                  content={`Happened during this batch's fermentation window (${utcDate.format(window.start)} – ${utcDate.format(window.end)})`}
                  placement="top"
                >
                  <Tag intent="warning" icon="warning-sign">
                    Warning
                  </Tag>
                </Tooltip>
              )}
              <span className="bi-muted bi-right">
                {started && finished && started !== finished ? `${started} → ${finished}` : (finished ?? started ?? "—")}
              </span>
            </div>
            {log.notes ? <div className="bi-note">{String(log.notes)}</div> : null}
          </div>
        );
      })}
    </div>
  );
}

function QualityTests({ tests }: { tests: InstanceData[] }) {
  if (tests.length === 0) return <Empty>No quality tests yet.</Empty>;
  const newestFirst = [...tests].sort((a, b) => Date.parse(String(b.testDate)) - Date.parse(String(a.testDate)));
  return (
    <div className="bi-list">
      {newestFirst.map((t) => (
        <div key={String(t.id)} className="bi-list-item">
          <div className="bi-list-head">
            <span className="bi-strong">{fmtDate(t.testDate)}</span>
            <span className="bi-muted">by {t.testedBy ? String(t.testedBy) : "unknown"}</span>
          </div>
          <div className="bi-inline">
            <span>
              <span className="bi-muted">pH</span> {num(t.pH)}
            </span>
            <span>
              <span className="bi-muted">Sugar</span> {num(t.sugarLevel, 3)}
            </span>
          </div>
          {t.notes ? <div className="bi-note">{String(t.notes)}</div> : null}
        </div>
      ))}
    </div>
  );
}

function AuditList({ entries }: { entries: AuditEntry[] }) {
  const [open, setOpen] = useState<Set<string>>(new Set());
  if (entries.length === 0) return <Empty>No audit entries for this batch.</Empty>;
  const toggle = (id: string) =>
    setOpen((cur) => {
      const next = new Set(cur);
      if (!next.delete(id)) next.add(id);
      return next;
    });

  return (
    <div className="bi-list">
      {entries.map((e) => {
        const isOpen = open.has(e.id);
        return (
          <div key={e.id} className="bi-list-item bi-audit">
            <button type="button" className="bi-audit-head" aria-expanded={isOpen} onClick={() => toggle(e.id)}>
              <Icon icon={isOpen ? "chevron-down" : "chevron-right"} size={14} />
              <span className="bi-strong">{e.actionName ?? e.action}</span>
              <span className="bi-muted">{e.actor}</span>
              <span className="bi-muted bi-right">{localDateTime.format(new Date(e.createdAt))}</span>
            </button>
            <Collapse isOpen={isOpen}>
              <div className="bi-audit-body">
                <div className="bi-subhead">Params</div>
                <pre className="bi-json">{JSON.stringify(e.params, null, 2)}</pre>
                {e.result != null && (
                  <>
                    <div className="bi-subhead">Result</div>
                    <pre className="bi-json">{JSON.stringify(e.result, null, 2)}</pre>
                  </>
                )}
              </div>
            </Collapse>
          </div>
        );
      })}
    </div>
  );
}
