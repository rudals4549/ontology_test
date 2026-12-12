import { useEffect, useState } from "react";
import { TypeRail } from "../shared/TypeRail.tsx";
import { firstTypeName, useTypes } from "../shared/useTypes.ts";
import { InstanceList, type SearchState } from "./InstanceList.tsx";
import { ObjectDetail } from "./ObjectDetail.tsx";
import "./object-explorer.css";

type Route = { kind: "list"; type: string } | { kind: "detail"; type: string; id: string };

export function ObjectExplorer() {
  const { types, error } = useTypes();
  // Search state lives here so it survives switching types and opening/closing objects.
  const [search, setSearch] = useState<SearchState>({ text: "", allTypes: false });
  // Navigation stack: the last entry is what is on screen, "Back" pops it.
  const [stack, setStack] = useState<Route[]>([]);
  const current = stack.at(-1) ?? null;

  useEffect(() => {
    if (types && stack.length === 0) {
      const first = firstTypeName(types);
      if (first) setStack([{ kind: "list", type: first }]);
    }
  }, [types, stack.length]);

  const openList = (type: string) => setStack([{ kind: "list", type }]);
  const openObject = (type: string, id: string) => setStack((s) => [...s, { kind: "detail", type, id }]);
  const back = () => setStack((s) => (s.length > 1 ? s.slice(0, -1) : s));

  return (
    <div className="oe-root">
      <TypeRail types={types} error={error} selected={current?.type ?? null} onSelect={openList} />
      <main className="oe-main">
        {current?.kind === "list" && (
          <InstanceList
            key={current.type}
            type={current.type}
            search={search}
            onSearchChange={setSearch}
            onOpen={openObject}
            onOpenList={(type) => {
              setSearch((s) => ({ ...s, allTypes: false })); // keep the text, narrow to that type
              openList(type);
            }}
          />
        )}
        {current?.kind === "detail" && (
          <ObjectDetail
            key={`${current.type}/${current.id}`}
            type={current.type}
            id={current.id}
            canGoBack={stack.length > 1}
            onBack={back}
            onOpen={openObject}
          />
        )}
      </main>
    </div>
  );
}
