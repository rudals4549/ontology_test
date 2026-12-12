import { Button, Card, Icon, NonIdealState, Spinner, Tooltip } from "@blueprintjs/core";
import { useEffect, useState } from "react";
import {
  getInstance,
  loadBundle,
  type ActionType,
  type InstanceData,
  type InstanceDetail,
  type ResolvedLink,
  type TypeBundle,
} from "../api.ts";
import { FormattedValue, instanceTitle, primaryKeyProperty } from "../shared/format.tsx";
import { ActionDialog } from "./ActionDialog.tsx";

interface Loaded {
  detail: InstanceDetail;
  bundle: TypeBundle;
  /** metadata of every type this object links to, to label and address the linked objects */
  related: Map<string, TypeBundle>;
}

interface ObjectDetailProps {
  type: string;
  id: string;
  canGoBack: boolean;
  onBack: () => void;
  onOpen: (type: string, id: string) => void;
}

export function ObjectDetail({ type, id, canGoBack, onBack, onOpen }: ObjectDetailProps) {
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeAction, setActiveAction] = useState<ActionType | null>(null);
  // bumped after an action succeeds; the old data stays on screen until the refetch lands
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const [detail, bundle] = await Promise.all([getInstance(type, id), loadBundle(type)]);
      const linkedTypes = new Set(
        [...Object.values(detail.links.outbound), ...Object.values(detail.links.inbound)].map((l) => l.targetType),
      );
      const bundles = await Promise.all([...linkedTypes].map(async (t) => [t, await loadBundle(t)] as const));
      if (!cancelled) setLoaded({ detail, bundle, related: new Map(bundles) });
    })().catch((err: Error) => !cancelled && setError(err.message));
    return () => {
      cancelled = true;
    };
  }, [type, id, reloadKey]);

  if (error) {
    return (
      <div className="oe-view">
        {canGoBack && <Button minimal icon="arrow-left" text="Back" onClick={onBack} />}
        <NonIdealState icon="error" title="Could not load object" description={error} />
      </div>
    );
  }
  if (!loaded) return <Spinner className="oe-spinner" />;

  const { detail, bundle, related } = loaded;
  const title = instanceTitle(bundle.properties, detail.properties);

  // title and primary key first, the rest alphabetical by display name
  const properties = [...bundle.properties].sort(
    (a, b) =>
      Number(b.is_title || b.is_primary_key) - Number(a.is_title || a.is_primary_key) || a.name.localeCompare(b.name),
  );

  return (
    <div className="oe-view">
      <header className="oe-header">
        {canGoBack && <Button minimal large icon="arrow-left" aria-label="Back" onClick={onBack} />}
        <div className="oe-tile">
          <Icon icon="cube" size={24} />
        </div>
        <div className="oe-header-text">
          <div className="oe-title">{title}</div>
          <div className="oe-subtitle">{bundle.objectType.name}</div>
        </div>
        <div className="oe-actions">
          {bundle.actions.map((a) => (
            <Tooltip key={a.id} content={a.description ?? a.name} placement="bottom">
              <Button text={a.name} onClick={() => setActiveAction(a)} />
            </Tooltip>
          ))}
        </div>
      </header>

      {activeAction && (
        <ActionDialog
          key={activeAction.id}
          action={activeAction}
          typeApiName={type}
          instanceId={id}
          onClose={() => setActiveAction(null)}
          onSuccess={() => setReloadKey((k) => k + 1)}
        />
      )}

      <div className="oe-columns">
        <Card className="oe-card" elevation={0}>
          <div className="oe-card-header">
            <Icon icon="properties" />
            <span>Properties</span>
          </div>
          <div className="oe-properties">
            {properties.map((p) => (
              <div key={p.id} className="oe-property">
                <div className="oe-property-label">{p.name}</div>
                <div className="oe-property-value">
                  <FormattedValue property={p} value={detail.properties[p.api_name]} />
                </div>
              </div>
            ))}
          </div>
        </Card>

        <Card className="oe-card" elevation={0}>
          <div className="oe-card-header">
            <Icon icon="link" />
            <span>Links</span>
          </div>
          <div className="oe-links">
            <LinkGroups direction="outbound" links={detail.links.outbound} related={related} onOpen={onOpen} />
            <LinkGroups direction="inbound" links={detail.links.inbound} related={related} onOpen={onOpen} />
            {Object.keys(detail.links.outbound).length + Object.keys(detail.links.inbound).length === 0 && (
              <div className="oe-subtitle">This object type has no links.</div>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
}

function LinkGroups({
  direction,
  links,
  related,
  onOpen,
}: {
  direction: "outbound" | "inbound";
  links: Record<string, ResolvedLink>;
  related: Map<string, TypeBundle>;
  onOpen: (type: string, id: string) => void;
}) {
  return (
    <>
      {Object.entries(links).map(([apiName, link]) => {
        const target = related.get(link.targetType);
        const items: InstanceData[] = Array.isArray(link.data) ? link.data : link.data ? [link.data] : [];
        const pk = target && primaryKeyProperty(target.properties);
        return (
          <div key={`${direction}-${apiName}`} className="oe-link-group">
            <div className="oe-link-group-header">
              <Icon icon={direction === "outbound" ? "arrow-right" : "arrow-left"} size={12} />
              <span>{link.name}</span>
              {target && <span className="oe-subtitle">· {target.objectType.name}</span>}
              {Array.isArray(link.data) && <span className="oe-count">{items.length}</span>}
            </div>
            {items.length === 0 && <div className="oe-subtitle oe-link-none">None</div>}
            <div className="oe-link-items">
              {items.map((item, i) => {
                const id = pk ? String(item[pk.api_name]) : "";
                return (
                  <button
                    key={id || i}
                    type="button"
                    className="oe-link-chip"
                    disabled={!id}
                    onClick={() => onOpen(link.targetType, id)}
                  >
                    {target ? instanceTitle(target.properties, item) : id}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </>
  );
}
