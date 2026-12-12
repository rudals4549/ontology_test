import { Tag } from "@blueprintjs/core";
import type { InstanceData, Property } from "../api.ts";

export function titleProperty(properties: Property[]): Property | undefined {
  return properties.find((p) => p.is_title) ?? properties.find((p) => p.is_primary_key);
}

export function primaryKeyProperty(properties: Property[]): Property | undefined {
  return properties.find((p) => p.is_primary_key);
}

/** Text shown for an instance: its title property, falling back to the primary key. */
export function instanceTitle(properties: Property[], row: InstanceData): string {
  const title = titleProperty(properties);
  const pk = primaryKeyProperty(properties);
  const value = (title && row[title.api_name]) ?? (pk && row[pk.api_name]);
  return value === null || value === undefined ? "Untitled" : String(value);
}

/**
 * Names of the properties whose value contains the search text. Mirrors what the server searches
 * (every property except booleans); used to show why a row matched when it is not visible in the row.
 */
export function matchedPropertyNames(properties: Property[], row: InstanceData, text: string): string[] {
  const needle = text.trim().toLowerCase();
  if (!needle) return [];
  return properties
    .filter((p) => String(p.data_type) !== "boolean")
    .filter((p) => {
      const v = row[p.api_name];
      if (v === null || v === undefined) return false;
      return (typeof v === "object" ? JSON.stringify(v) : String(v)).toLowerCase().includes(needle);
    })
    .map((p) => p.name);
}

const dateTime = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const dateOnlyUtc = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeZone: "UTC" });

function formatDatetime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  // date-only values are stored as midnight UTC; don't invent a time of day for them
  const isMidnightUtc = d.getUTCHours() === 0 && d.getUTCMinutes() === 0 && d.getUTCSeconds() === 0;
  return isMidnightUtc ? dateOnlyUtc.format(d) : dateTime.format(d);
}

/** Renders a property value according to its metadata data_type. */
export function FormattedValue({ property, value }: { property: Property; value: unknown }) {
  if (value === null || value === undefined || value === "") {
    return <span className="fmt-empty">—</span>;
  }
  switch (property.data_type) {
    case "number":
      return <>{typeof value === "number" ? value.toLocaleString(undefined, { maximumFractionDigits: 6 }) : String(value)}</>;
    case "datetime":
      return <>{formatDatetime(String(value))}</>;
    case "enum":
      return (
        <Tag minimal intent="success" className="fmt-enum">
          {String(value)}
        </Tag>
      );
    case "string[]":
      return Array.isArray(value) && value.length > 0 ? (
        <span className="fmt-tags">
          {value.map((v, i) => (
            <Tag key={`${String(v)}-${i}`} minimal>
              {String(v)}
            </Tag>
          ))}
        </span>
      ) : (
        <span className="fmt-empty">—</span>
      );
    case "json":
      return <code className="fmt-json">{JSON.stringify(value)}</code>;
    default:
      return <>{String(value)}</>;
  }
}
