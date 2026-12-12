import { NonIdealState, OverlayToaster, Spinner } from "@blueprintjs/core";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { getTypeBundle, patchType, type TypeBundle } from "../api.ts";
import { TypeRail } from "../shared/TypeRail.tsx";
import { firstTypeName, useTypes } from "../shared/useTypes.ts";
import { TypeDetail } from "./TypeDetail.tsx";
import "./ontology-manager.css";

export function OntologyManager() {
  const toaster = useRef<OverlayToaster>(null);
  const { types, setTypes, error: typesError } = useTypes();
  const [selected, setSelected] = useState<string | null>(null);
  const [bundle, setBundle] = useState<TypeBundle | null>(null);
  const [bundleError, setBundleError] = useState<string | null>(null);

  // default to the first type once the list is in
  useEffect(() => {
    if (types && selected === null) setSelected(firstTypeName(types));
  }, [types, selected]);

  useEffect(() => {
    if (!selected) return;
    let cancelled = false;
    setBundle(null);
    setBundleError(null);
    getTypeBundle(selected).then(
      (b) => !cancelled && setBundle(b),
      (err: Error) => !cancelled && setBundleError(err.message),
    );
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const typeNames = useMemo(() => new Map((types ?? []).map((t) => [t.api_name, t.name])), [types]);

  const save = useCallback(
    async (patch: { name?: string; description?: string | null }) => {
      if (!selected) return;
      try {
        const updated = await patchType(selected, patch);
        setBundle((b) => (b && b.objectType.api_name === updated.api_name ? { ...b, objectType: updated } : b));
        setTypes((list) => list && list.map((t) => (t.api_name === updated.api_name ? updated : t)));
      } catch (err) {
        toaster.current?.show({ message: `Could not save: ${(err as Error).message}`, intent: "danger", icon: "error" });
        throw err; // lets the inline editor revert
      }
    },
    [selected, setTypes],
  );

  return (
    <div className="om-root">
      <OverlayToaster ref={toaster} position="top" />
      <TypeRail types={types} error={typesError} selected={selected} onSelect={setSelected} />
      <main className="om-main">
        {bundleError && <NonIdealState icon="error" title="Could not load object type" description={bundleError} />}
        {!bundle && !bundleError && <Spinner className="om-main-spinner" />}
        {bundle && <TypeDetail bundle={bundle} typeNames={typeNames} onSelectType={setSelected} onSave={save} />}
      </main>
    </div>
  );
}
