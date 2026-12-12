import { Card, Icon, type IconName } from "@blueprintjs/core";
import type { Metrics } from "./batchModel.ts";
import { BEHIND_THRESHOLD, MAINTENANCE_WINDOW_DAYS } from "./batchModel.ts";

const dateOnly = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

function MetricCard({
  icon,
  tone,
  label,
  value,
  caption,
}: {
  icon: IconName;
  tone: "blue" | "red" | "amber";
  label: string;
  value: number;
  caption: string;
}) {
  return (
    <Card className="bi-metric" elevation={0}>
      <div className={`bi-metric-icon bi-tone-${tone}`}>
        <Icon icon={icon} size={20} />
      </div>
      <div>
        <div className="bi-metric-value">{value}</div>
        <div className="bi-metric-label">{label}</div>
        <div className="bi-metric-caption">{caption}</div>
      </div>
    </Card>
  );
}

export function MetricCards({ metrics, maintenanceSince }: { metrics: Metrics; maintenanceSince: Date }) {
  return (
    <div className="bi-metrics">
      <MetricCard
        icon="flame"
        tone="blue"
        label="Fermenting Batches"
        value={metrics.fermenting}
        caption="status is fermenting"
      />
      <MetricCard
        icon="warning-sign"
        tone="red"
        label="Behind Target"
        value={metrics.behindTarget}
        caption={`fermenting, sugar ${BEHIND_THRESHOLD} or more above target`}
      />
      <MetricCard
        icon="wrench"
        tone="amber"
        label="Recent Tank Maintenance"
        value={metrics.recentTankMaintenance}
        caption={`fermenting, tank serviced in the last ${MAINTENANCE_WINDOW_DAYS} days (since ${dateOnly.format(maintenanceSince)})`}
      />
    </div>
  );
}
