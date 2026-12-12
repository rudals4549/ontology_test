// Turns an action's parameter_schema (JSON Schema) into form fields, and form values back into
// the JSON body the action route expects: { [propertyName]: value }.

export type FieldKind = "datetime" | "string" | "enum" | "number" | "unsupported";

export interface FieldSpec {
  key: string;
  label: string;
  kind: FieldKind;
  required: boolean;
  description?: string;
  options: string[];
  integer: boolean;
  minimum?: number;
  maximum?: number;
}

/** Form state: text for string/number/enum fields, an ISO string for datetime fields. */
export type FormValues = Record<string, string | null>;

interface SchemaProperty {
  type?: string | string[];
  format?: string;
  enum?: unknown[];
  title?: string;
  description?: string;
  default?: unknown;
  minimum?: number;
  maximum?: number;
}

interface ObjectSchema {
  properties?: Record<string, SchemaProperty>;
  required?: string[];
}

function humanize(key: string): string {
  const spaced = key.replace(/([A-Z])/g, " $1").replace(/[_-]+/g, " ").trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

function kindOf(prop: SchemaProperty): FieldKind {
  if (Array.isArray(prop.enum) && prop.enum.length > 0) return "enum";
  const type = Array.isArray(prop.type) ? prop.type.find((t) => t !== "null") : prop.type;
  if (type === "string") return prop.format === "date-time" ? "datetime" : "string";
  if (type === "number" || type === "integer") return "number";
  return "unsupported";
}

export function fieldsFromSchema(schema: unknown): FieldSpec[] {
  const { properties = {}, required = [] } = (schema ?? {}) as ObjectSchema;
  return Object.entries(properties).map(([key, prop]) => {
    const type = Array.isArray(prop.type) ? prop.type.find((t) => t !== "null") : prop.type;
    return {
      key,
      label: prop.title ?? humanize(key),
      kind: kindOf(prop),
      required: required.includes(key),
      description: prop.description,
      options: (prop.enum ?? []).map(String),
      integer: type === "integer",
      minimum: prop.minimum,
      maximum: prop.maximum,
    };
  });
}

export function initialValues(schema: unknown, fields: FieldSpec[]): FormValues {
  const properties = ((schema ?? {}) as ObjectSchema).properties ?? {};
  return Object.fromEntries(
    fields.map((f) => {
      const def = properties[f.key]?.default;
      return [f.key, def === undefined || def === null ? (f.kind === "datetime" ? null : "") : String(def)];
    }),
  );
}

/** Validates the form and builds the request body. Empty optional fields are left out of the body. */
export function buildParams(
  fields: FieldSpec[],
  values: FormValues,
): { params: Record<string, unknown>; errors: Record<string, string> } {
  const params: Record<string, unknown> = {};
  const errors: Record<string, string> = {};

  for (const f of fields) {
    const raw = values[f.key] ?? "";
    const empty = raw.trim() === "";

    if (f.kind === "unsupported") {
      if (f.required) errors[f.key] = "This field type is not supported by the form";
      continue;
    }
    if (empty) {
      if (f.required) errors[f.key] = "Required";
      continue;
    }

    switch (f.kind) {
      case "number": {
        const n = Number(raw);
        if (!Number.isFinite(n)) errors[f.key] = "Enter a number";
        else if (f.integer && !Number.isInteger(n)) errors[f.key] = "Enter a whole number";
        else if (f.minimum !== undefined && n < f.minimum) errors[f.key] = `Must be at least ${f.minimum}`;
        else if (f.maximum !== undefined && n > f.maximum) errors[f.key] = `Must be at most ${f.maximum}`;
        else params[f.key] = n;
        break;
      }
      case "datetime": {
        const d = new Date(raw);
        if (Number.isNaN(d.getTime())) errors[f.key] = "Enter a valid date and time";
        else params[f.key] = d.toISOString(); // RFC 3339 date-time, what the schema's format expects
        break;
      }
      default:
        params[f.key] = raw;
    }
  }
  return { params, errors };
}
