import { Card, HTMLTable, Icon, Tag, type IconName } from "@blueprintjs/core";
import type { ActionType, InboundLink, ObjectType, OutboundLink, Property, TypeBundle } from "../api.ts";
import { InlineEdit } from "./InlineEdit.tsx";

const DATA_TYPE_ICONS: Record<string, IconName> = {
  string: "citation",
  number: "numerical",
  datetime: "calendar",
  json: "code",
  "string[]": "array",
  enum: "tag",
};

const CARDINALITY_LABELS: Record<string, string> = {
  one_to_one: "One to one",
  one_to_many: "One to many",
  many_to_one: "Many to one",
  many_to_many: "Many to many",
};

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function CardHeader({ title, count }: { title: string; count: number }) {
  return (
    <div className="om-card-header">
      <span className="om-card-title">{title}</span>
      <Tag minimal round>
        {count}
      </Tag>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="om-field">
      <div className="om-field-label">{label}</div>
      <div className="om-field-value">{children}</div>
    </div>
  );
}

function PropertyRow({ property }: { property: Property }) {
  return (
    <div className="om-property-row">
      <span className="om-type-icon">
        <Icon icon={DATA_TYPE_ICONS[property.data_type] ?? "properties"} size={12} />
      </span>
      <span className="om-property-name">{property.name}</span>
      {property.is_title && (
        <Tag minimal className="om-tag-title">
          Title
        </Tag>
      )}
      {property.is_primary_key && (
        <Tag minimal className="om-tag-pk">
          Primary key
        </Tag>
      )}
    </div>
  );
}

function PropertiesCard({ properties }: { properties: Property[] }) {
  // title / primary key first, like the reference design, then the rest
  const key = properties.filter((p) => p.is_title || p.is_primary_key);
  const rest = properties.filter((p) => !p.is_title && !p.is_primary_key);
  return (
    <Card className="om-card" elevation={0}>
      <CardHeader title="Properties" count={properties.length} />
      <div className="om-card-body">
        {key.map((p) => (
          <PropertyRow key={p.id} property={p} />
        ))}
        {key.length > 0 && rest.length > 0 && <div className="om-divider" />}
        {rest.map((p) => (
          <PropertyRow key={p.id} property={p} />
        ))}
      </div>
    </Card>
  );
}

function ActionsCard({ actions }: { actions: ActionType[] }) {
  return (
    <Card className="om-card" elevation={0}>
      <CardHeader title="Action types" count={actions.length} />
      <div className="om-card-body">
        {actions.length === 0 && <div className="om-empty">No action types</div>}
        {actions.map((a) => (
          <div key={a.id} className="om-action-row">
            <span className="om-action-icon">
              <Icon icon="edit" size={12} />
            </span>
            <div>
              <div className="om-action-name">{a.name}</div>
              {a.description && <div className="om-muted">{a.description}</div>}
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}

interface LinkRowData {
  key: string;
  direction: "Outbound" | "Inbound";
  name: string;
  relatedType: string;
  cardinality: string;
  via: string;
}

function LinksCard({
  outbound,
  inbound,
  typeNames,
  onSelect,
}: {
  outbound: OutboundLink[];
  inbound: InboundLink[];
  typeNames: Map<string, string>;
  onSelect: (apiName: string) => void;
}) {
  const rows: LinkRowData[] = [
    ...outbound.map((l) => ({
      key: `out-${l.id}`,
      direction: "Outbound" as const,
      name: l.name,
      relatedType: l.target_type_api_name,
      cardinality: l.cardinality,
      via: l.via_property_api_name,
    })),
    ...inbound.map((l) => ({
      key: `in-${l.id}`,
      direction: "Inbound" as const,
      name: l.inverse_name,
      relatedType: l.source_type_api_name,
      cardinality: l.cardinality,
      via: l.via_property_api_name,
    })),
  ];

  return (
    <Card className="om-card om-links" elevation={0}>
      <CardHeader title="Link types" count={rows.length} />
      {rows.length === 0 ? (
        <div className="om-empty om-card-body">No link types</div>
      ) : (
        <HTMLTable compact className="om-links-table">
          <thead>
            <tr>
              <th>Link</th>
              <th>Direction</th>
              <th>Related type</th>
              <th>Cardinality</th>
              <th>Foreign key property</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.key}>
                <td>{r.name}</td>
                <td>
                  <Tag minimal icon={r.direction === "Outbound" ? "arrow-right" : "arrow-left"}>
                    {r.direction}
                  </Tag>
                </td>
                <td>
                  <button type="button" className="om-link-button" onClick={() => onSelect(r.relatedType)}>
                    <Icon icon="cube" size={12} />
                    {typeNames.get(r.relatedType) ?? r.relatedType}
                  </button>
                </td>
                <td>{CARDINALITY_LABELS[r.cardinality] ?? r.cardinality}</td>
                <td>
                  <code>{r.via}</code>
                </td>
              </tr>
            ))}
          </tbody>
        </HTMLTable>
      )}
    </Card>
  );
}

interface TypeDetailProps {
  bundle: TypeBundle;
  typeNames: Map<string, string>;
  onSelectType: (apiName: string) => void;
  onSave: (patch: { name?: string; description?: string | null }) => Promise<void>;
}

export function TypeDetail({ bundle, typeNames, onSelectType, onSave }: TypeDetailProps) {
  const t: ObjectType = bundle.objectType;
  return (
    <div className="om-detail">
      <header className="om-header">
        <div className="om-header-tile">
          <Icon icon="cube" size={28} />
        </div>
        <div>
          <InlineEdit
            className="om-title"
            value={t.name}
            placeholder="Display name"
            onSave={(name) => onSave({ name })}
          />
          <div className="om-muted">
            Object type
            {t.instance_count !== null && ` - ${t.instance_count.toLocaleString()} objects`}
          </div>
        </div>
      </header>

      <Card className="om-card om-info" elevation={0}>
        <div className="om-info-main">
          <Field label="Description">
            <InlineEdit
              multiline
              value={t.description ?? ""}
              placeholder="Add a description"
              onSave={(description) => onSave({ description })}
            />
          </Field>
          <Field label="Point of contact">
            {t.point_of_contact ?? <span className="om-muted">None</span>}
          </Field>
          <Field label="API name">
            <code className="om-ellipsis">{t.api_name}</code>
          </Field>
          <Field label="Datasource">
            <code className="om-ellipsis">
              {t.schema}.{t.datasource_table}
            </code>
          </Field>
        </div>
        <div className="om-info-side">
          <div className="om-side-section">
            <Field label="Status">
              <Tag minimal>{capitalize(t.status)}</Tag>
            </Field>
            <Field label="Visibility">
              <Tag minimal intent="primary" icon="eye-open">
                {capitalize(t.visibility)}
              </Tag>
            </Field>
            <Field label="Edits">
              <Tag minimal>{t.edits_enabled ? "Enabled" : "Disabled"}</Tag>
            </Field>
          </div>
          <div className="om-side-section">
            <Field label="ID">
              <code className="om-ellipsis">{t.id}</code>
            </Field>
          </div>
        </div>
      </Card>

      <div className="om-two-col">
        <PropertiesCard properties={bundle.properties} />
        <ActionsCard actions={bundle.actions} />
      </div>

      <LinksCard
        outbound={bundle.links.outbound}
        inbound={bundle.links.inbound}
        typeNames={typeNames}
        onSelect={onSelectType}
      />
    </div>
  );
}
