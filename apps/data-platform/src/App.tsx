import { useState } from "react";
import { AppSidebar, type AppId } from "./AppSidebar.tsx";
import { ObjectExplorer } from "./object-explorer/ObjectExplorer.tsx";
import { OntologyManager } from "./ontology-manager/OntologyManager.tsx";

export function App() {
  const [app, setApp] = useState<AppId>("ontology-manager");
  return (
    <div className="app-shell">
      <AppSidebar active={app} onSelect={setApp} />
      {app === "ontology-manager" ? <OntologyManager /> : <ObjectExplorer />}
    </div>
  );
}
