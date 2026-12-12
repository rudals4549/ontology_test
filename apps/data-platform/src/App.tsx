import { useState } from "react";
import { AppSidebar, type AppId } from "./AppSidebar.tsx";
import { BatchInvestigation } from "./batch-investigation/BatchInvestigation.tsx";
import { ObjectExplorer } from "./object-explorer/ObjectExplorer.tsx";
import { OntologyManager } from "./ontology-manager/OntologyManager.tsx";
import { ProposalsQueue } from "./proposals-queue/ProposalsQueue.tsx";

export function App() {
  const [app, setApp] = useState<AppId>("ontology-manager");
  return (
    <div className="app-shell">
      <AppSidebar active={app} onSelect={setApp} />
      {app === "ontology-manager" && <OntologyManager />}
      {app === "object-explorer" && <ObjectExplorer />}
      {app === "batch-investigation" && <BatchInvestigation />}
      {app === "proposals-queue" && <ProposalsQueue />}
    </div>
  );
}
