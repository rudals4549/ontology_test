import { Icon, Menu, MenuItem, NonIdealState, Spinner } from "@blueprintjs/core";
import type { ObjectType } from "../api.ts";
import "./type-rail.css";

interface TypeRailProps {
  types: ObjectType[] | null;
  error: string | null;
  selected: string | null;
  onSelect: (apiName: string) => void;
}

export function TypeRail({ types, error, selected, onSelect }: TypeRailProps) {
  return (
    <nav className="om-rail">
      <div className="om-rail-header">
        <Icon icon="cube" />
        <span>Object types</span>
        {types && <span className="om-rail-total">{types.length}</span>}
      </div>
      {error && <NonIdealState icon="error" title="Could not load types" description={error} />}
      {!types && !error && <Spinner size={24} className="om-rail-spinner" />}
      {types && (
        <Menu className="om-rail-menu">
          {[...types]
            .sort((a, b) => a.name.localeCompare(b.name))
            .map((t) => (
              <MenuItem
                key={t.api_name}
                icon="cube"
                text={t.name}
                label={t.instance_count === null ? "–" : t.instance_count.toLocaleString()}
                active={t.api_name === selected}
                onClick={() => onSelect(t.api_name)}
              />
            ))}
        </Menu>
      )}
    </nav>
  );
}
