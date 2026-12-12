import { Button, ButtonGroup, Callout, Card, HTMLTable, Icon, InputGroup, NonIdealState, Spinner, Switch } from "@blueprintjs/core";
import { useEffect, useState } from "react";
import {
  listInstances,
  loadBundle,
  searchAllTypes,
  type InstanceData,
  type InstanceList as InstanceListData,
  type SearchGroup,
  type TypeBundle,
} from "../api.ts";
import { FormattedValue, instanceTitle, matchedPropertyNames, primaryKeyProperty, titleProperty } from "../shared/format.tsx";

const PAGE_SIZE = 50;
const DEBOUNCE_MS = 250;

export interface SearchState {
  text: string;
  /** search every object type instead of just the selected one */
  allTypes: boolean;
}

interface InstanceListProps {
  type: string;
  search: SearchState;
  onSearchChange: (search: SearchState) => void;
  onOpen: (type: string, id: string) => void;
  /** open the full list of a type (keeps the search text) */
  onOpenList: (type: string) => void;
}

export function InstanceList({ type, search, onSearchChange, onOpen, onOpenList }: InstanceListProps) {
  const [bundle, setBundle] = useState<TypeBundle | null>(null);
  const [bundleError, setBundleError] = useState<string | null>(null);

  useEffect(() => {
    loadBundle(type).then(setBundle, (err: Error) => setBundleError(err.message));
  }, [type]);

  // Search as you type: the box updates immediately, the request follows once typing pauses.
  const [debounced, setDebounced] = useState(search.text.trim());
  const [offset, setOffset] = useState(0);
  useEffect(() => {
    const timer = setTimeout(() => {
      setDebounced(search.text.trim());
      setOffset(0);
    }, DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [search.text]);

  if (bundleError) return <NonIdealState icon="error" title="Could not load objects" description={bundleError} />;
  if (!bundle) return <Spinner className="oe-spinner" />;

  const searchingAll = search.allTypes && debounced !== "";
  const pending = search.text.trim() !== debounced;

  return (
    <div className="oe-view">
      <header className="oe-header">
        <div className="oe-tile">
          <Icon icon="cube" size={24} />
        </div>
        <div>
          <div className="oe-title">{bundle.objectType.name}</div>
          <div className="oe-subtitle">
            Object type
            {bundle.objectType.instance_count !== null && ` - ${bundle.objectType.instance_count.toLocaleString()} objects`}
          </div>
        </div>
      </header>

      <div className="oe-search">
        <InputGroup
          large
          leftIcon="search"
          autoFocus
          value={search.text}
          placeholder={search.allTypes ? "Search all object types…" : `Search ${bundle.objectType.name}…`}
          onChange={(e) => onSearchChange({ ...search, text: e.currentTarget.value })}
          rightElement={
            search.text ? (
              <Button minimal icon="cross" aria-label="Clear search" onClick={() => onSearchChange({ ...search, text: "" })} />
            ) : undefined
          }
        />
        <Switch
          className="oe-search-toggle"
          label="Search all types"
          checked={search.allTypes}
          onChange={(e) => onSearchChange({ ...search, allTypes: e.currentTarget.checked })}
        />
      </div>

      {searchingAll ? (
        <AllTypesResults query={debounced} pending={pending} onOpen={onOpen} onOpenList={onOpenList} />
      ) : (
        <TypeResults
          type={type}
          bundle={bundle}
          query={debounced}
          pending={pending}
          offset={offset}
          setOffset={setOffset}
          onOpen={(id) => onOpen(type, id)}
        />
      )}
    </div>
  );
}

/** Instances of one type, optionally narrowed by the search text. */
function TypeResults({
  type,
  bundle,
  query,
  pending,
  offset,
  setOffset,
  onOpen,
}: {
  type: string;
  bundle: TypeBundle;
  query: string;
  pending: boolean;
  offset: number;
  setOffset: (offset: number) => void;
  onOpen: (id: string) => void;
}) {
  const [page, setPage] = useState<InstanceListData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    listInstances(type, PAGE_SIZE, offset, query || undefined).then(
      (p) => {
        if (cancelled) return;
        setPage(p); // the previous page stays on screen until this one arrives
        setError(null);
        setLoading(false);
      },
      (err: Error) => {
        if (cancelled) return;
        setError(err.message);
        setLoading(false);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [type, offset, query]);

  if (error) return <Callout intent="danger" icon="error" title="Could not load objects">{error}</Callout>;
  if (!page) return <Spinner className="oe-spinner" />;

  const title = titleProperty(bundle.properties);
  const pk = primaryKeyProperty(bundle.properties);
  const status = bundle.properties.find((p) => p.api_name === "status");
  const searching = query !== "";
  // with a search the total is unknown until the last page, so "next" is based on a full page
  const total = searching ? null : bundle.objectType.instance_count;
  const from = page.count === 0 ? 0 : page.offset + 1;
  const to = page.offset + page.count;
  const hasNext = total !== null ? to < total : page.count === PAGE_SIZE;

  return (
    <Card className={`oe-card${loading || pending ? " oe-stale" : ""}`} elevation={0}>
      {page.count === 0 ? (
        <NonIdealState
          icon="search"
          title={searching ? "No matches" : "No objects"}
          description={
            searching
              ? `No ${bundle.objectType.name} property contains “${query}”.`
              : `There are no ${bundle.objectType.name} objects yet.`
          }
        />
      ) : (
        <HTMLTable interactive className="oe-table">
          <thead>
            <tr>
              <th>{title?.name ?? "Name"}</th>
              {status && <th>{status.name}</th>}
            </tr>
          </thead>
          <tbody>
            {page.data.map((row, i) => {
              const id = pk ? String(row[pk.api_name]) : String(i);
              const matched = searching ? matchedPropertyNames(bundle.properties, row, query) : [];
              return (
                <tr key={id} onClick={() => onOpen(id)}>
                  <td>
                    <div className="oe-row-title">{instanceTitle(bundle.properties, row)}</div>
                    {pk && title && pk.api_name !== title.api_name && <div className="oe-row-sub">{id}</div>}
                    {matched.length > 0 && <div className="oe-row-sub">Matches in {matched.join(", ")}</div>}
                  </td>
                  {status && (
                    <td>
                      <FormattedValue property={status} value={row[status.api_name]} />
                    </td>
                  )}
                </tr>
              );
            })}
          </tbody>
        </HTMLTable>
      )}
      {(offset > 0 || hasNext) && (
        <div className="oe-pager">
          <span className="oe-subtitle">
            {from}–{to}
            {total !== null && ` of ${total.toLocaleString()}`}
          </span>
          <ButtonGroup minimal>
            <Button icon="chevron-left" disabled={offset === 0} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))} />
            <Button icon="chevron-right" disabled={!hasNext} onClick={() => setOffset(offset + PAGE_SIZE)} />
          </ButtonGroup>
        </div>
      )}
    </Card>
  );
}

/** Matches across all object types, one section per type. */
function AllTypesResults({
  query,
  pending,
  onOpen,
  onOpenList,
}: {
  query: string;
  pending: boolean;
  onOpen: (type: string, id: string) => void;
  onOpenList: (type: string) => void;
}) {
  const [groups, setGroups] = useState<{ group: SearchGroup; bundle: TypeBundle }[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    (async () => {
      const found = await searchAllTypes(query);
      // metadata of each matching type tells us which property is the title and the primary key
      const withBundles = await Promise.all(found.map(async (group) => ({ group, bundle: await loadBundle(group.objectType) })));
      if (cancelled) return;
      setGroups(withBundles);
      setError(null);
      setLoading(false);
    })().catch((err: Error) => {
      if (cancelled) return;
      setError(err.message);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [query]);

  if (error) return <Callout intent="danger" icon="error" title="Search failed">{error}</Callout>;
  if (!groups) return <Spinner className="oe-spinner" />;
  if (groups.length === 0) {
    return (
      <Card className={`oe-card${loading || pending ? " oe-stale" : ""}`} elevation={0}>
        <NonIdealState icon="search" title="No matches" description={`No object contains “${query}”.`} />
      </Card>
    );
  }

  return (
    <div className={`oe-groups${loading || pending ? " oe-stale" : ""}`}>
      {groups.map(({ group, bundle }) => {
        const pk = primaryKeyProperty(bundle.properties);
        return (
          <Card key={group.objectType} className="oe-card" elevation={0}>
            <div className="oe-card-header">
              <Icon icon="cube" />
              <span>{group.objectTypeName}</span>
              <span className="oe-count">{group.total.toLocaleString()} {group.total === 1 ? "match" : "matches"}</span>
            </div>
            <HTMLTable interactive className="oe-table">
              <tbody>
                {group.data.map((row: InstanceData, i) => {
                  const id = pk ? String(row[pk.api_name]) : String(i);
                  const matched = matchedPropertyNames(bundle.properties, row, query);
                  return (
                    <tr key={id} onClick={() => onOpen(group.objectType, id)}>
                      <td>
                        <div className="oe-row-title">{instanceTitle(bundle.properties, row)}</div>
                        {matched.length > 0 && <div className="oe-row-sub">Matches in {matched.join(", ")}</div>}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </HTMLTable>
            {group.total > group.data.length && (
              <div className="oe-pager">
                <span className="oe-subtitle">
                  Showing {group.data.length} of {group.total.toLocaleString()}
                </span>
                <Button minimal intent="primary" rightIcon="arrow-right" onClick={() => onOpenList(group.objectType)}>
                  Show all in {group.objectTypeName}
                </Button>
              </div>
            )}
          </Card>
        );
      })}
    </div>
  );
}
