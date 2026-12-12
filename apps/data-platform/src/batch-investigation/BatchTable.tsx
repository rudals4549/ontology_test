import { HTMLTable, NonIdealState, Tag } from "@blueprintjs/core";
import { levelOf, type BatchRow, type Level } from "./batchModel.ts";

const LEVEL_INTENT: Record<Level, "success" | "warning" | "danger"> = {
  green: "success",
  amber: "warning",
  red: "danger",
};
const LEVEL_LABEL: Record<Level, string> = { green: "On track", amber: "Drifting", red: "Off target" };

const sugar = (n: number) => n.toFixed(3);
const signed = (n: number) => `${n > 0 ? "+" : n < 0 ? "−" : ""}${Math.abs(n).toFixed(3)}`;

function SugarCell({ row }: { row: BatchRow }) {
  if (row.sugarLevel === null) return <span className="bi-empty">—</span>;
  if (row.target === null || row.delta === null) return <>{sugar(row.sugarLevel)}</>;
  const level = levelOf(row.delta);
  return (
    <div className="bi-sugar">
      <Tag minimal intent={LEVEL_INTENT[level]} title={LEVEL_LABEL[level]}>
        {signed(row.delta)}
      </Tag>
      <span>
        {sugar(row.sugarLevel)} <span className="bi-muted">vs {sugar(row.target)}</span>
      </span>
    </div>
  );
}

interface BatchTableProps {
  rows: BatchRow[];
  selectedId: string | null;
  onSelect: (id: string) => void;
}

export function BatchTable({ rows, selectedId, onSelect }: BatchTableProps) {
  if (rows.length === 0) {
    return <NonIdealState icon="search" title="No batches match" description="Try changing or clearing the filters." />;
  }
  return (
    <HTMLTable interactive className="bi-table">
      <thead>
        <tr>
          <th>Batch</th>
          <th>Recipe</th>
          <th>Sugar vs target</th>
          <th>Days</th>
          <th>Tank</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr
            key={r.id}
            className={r.id === selectedId ? "bi-selected" : undefined}
            tabIndex={0}
            aria-selected={r.id === selectedId}
            onClick={() => onSelect(r.id)}
            onKeyDown={(e) => e.key === "Enter" && onSelect(r.id)}
          >
            <td className="bi-id">{r.id}</td>
            <td>{r.recipeName}</td>
            <td>
              <SugarCell row={r} />
            </td>
            <td>{r.daysFermenting ?? <span className="bi-empty">—</span>}</td>
            <td>
              {r.tankName ? (
                <>
                  {r.tankName} <span className="bi-muted">{r.tankId}</span>
                </>
              ) : (
                <span className="bi-empty">—</span>
              )}
            </td>
            <td>
              <Tag minimal intent={r.status === "fermenting" ? "success" : undefined}>
                {r.status}
              </Tag>
            </td>
          </tr>
        ))}
      </tbody>
    </HTMLTable>
  );
}
