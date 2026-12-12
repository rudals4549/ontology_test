import { useEffect, useState } from "react";
import { listTypes, type ObjectType } from "../api.ts";

/** Loads the object type list once on mount (both apps share the same left rail). */
export function useTypes() {
  const [types, setTypes] = useState<ObjectType[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    listTypes().then(setTypes, (err: Error) => setError(err.message));
  }, []);

  return { types, setTypes, error };
}

/** First type in display order, used as the default selection. */
export function firstTypeName(types: ObjectType[]): string | null {
  return [...types].sort((a, b) => a.name.localeCompare(b.name))[0]?.api_name ?? null;
}
