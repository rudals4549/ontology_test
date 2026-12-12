import { Button, Tooltip, type IconName } from "@blueprintjs/core";

export type AppId = "ontology-manager" | "object-explorer" | "batch-investigation" | "proposals-queue";

export const APPS: { id: AppId; label: string; icon: IconName }[] = [
  { id: "ontology-manager", label: "Ontology Manager", icon: "cube" },
  { id: "object-explorer", label: "Object Explorer", icon: "search-template" },
  { id: "batch-investigation", label: "Batch Investigation", icon: "timeline-line-chart" },
  { id: "proposals-queue", label: "Proposals Queue", icon: "inbox" },
];

/** Thin rail for switching between apps. */
export function AppSidebar({ active, onSelect }: { active: AppId; onSelect: (id: AppId) => void }) {
  return (
    <nav className="app-sidebar" aria-label="Apps">
      {APPS.map((app) => (
        <Tooltip key={app.id} content={app.label} placement="right">
          <Button
            large
            minimal
            icon={app.icon}
            active={app.id === active}
            aria-label={app.label}
            aria-current={app.id === active ? "page" : undefined}
            onClick={() => onSelect(app.id)}
          />
        </Tooltip>
      ))}
    </nav>
  );
}
