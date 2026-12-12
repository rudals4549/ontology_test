import {
  Button,
  Callout,
  Dialog,
  DialogBody,
  DialogFooter,
  FormGroup,
  HTMLSelect,
  InputGroup,
  Intent,
  NumericInput,
} from "@blueprintjs/core";
import { DateInput } from "@blueprintjs/datetime";
import { useMemo, useState, type FormEvent } from "react";
import { ApiError, runAction, type ActionType } from "../api.ts";
import { buildParams, fieldsFromSchema, initialValues, type FieldSpec, type FormValues } from "./schemaForm.ts";

interface ActionDialogProps {
  action: ActionType;
  typeApiName: string;
  instanceId: string;
  onClose: () => void;
  /** called as soon as the action succeeded, so the caller can refresh what is behind the dialog */
  onSuccess: () => void;
}

export function ActionDialog({ action, typeApiName, instanceId, onClose, onSuccess }: ActionDialogProps) {
  const fields = useMemo(() => fieldsFromSchema(action.parameter_schema), [action.parameter_schema]);
  const [values, setValues] = useState<FormValues>(() => initialValues(action.parameter_schema, fields));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<ApiError | Error | null>(null);
  const [result, setResult] = useState<unknown>(undefined);
  const done = result !== undefined;

  const setValue = (key: string, value: string | null) => {
    setValues((v) => ({ ...v, [key]: value }));
    setFieldErrors((e) => ({ ...e, [key]: "" }));
  };

  async function submit(e: FormEvent) {
    e.preventDefault();
    const { params, errors } = buildParams(fields, values);
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) return;

    setSubmitting(true);
    setError(null);
    try {
      const res = await runAction(typeApiName, instanceId, action.api_name, params);
      setResult(res.result ?? null);
      onSuccess();
    } catch (err) {
      setError(err as Error);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <Dialog isOpen title={action.name} icon="flash" onClose={onClose} canOutsideClickClose={!submitting}>
      <form onSubmit={submit}>
        <DialogBody>
          {action.description && <p className="oe-dialog-description">{action.description}</p>}

          {!done && fields.length === 0 && <p className="oe-subtitle">This action takes no parameters.</p>}
          {!done &&
            fields.map((f) => (
              <FormGroup
                key={f.key}
                label={f.label}
                labelInfo={f.required ? "(required)" : undefined}
                helperText={fieldErrors[f.key] || f.description}
                intent={fieldErrors[f.key] ? Intent.DANGER : Intent.NONE}
              >
                <FieldInput
                  field={f}
                  value={values[f.key] ?? null}
                  invalid={Boolean(fieldErrors[f.key])}
                  onChange={(v) => setValue(f.key, v)}
                />
              </FormGroup>
            ))}

          {error && (
            <Callout intent="danger" icon="error" title="Action failed">
              {error.message}
              {error instanceof ApiError && error.details.length > 0 && (
                <ul className="oe-dialog-errors">
                  {error.details.map((d, i) => (
                    <li key={i}>
                      <code>{d.path}</code> {d.message}
                    </li>
                  ))}
                </ul>
              )}
            </Callout>
          )}

          {done && (
            <Callout intent="success" icon="tick-circle" title={`${action.name} completed`}>
              <pre className="oe-result">{JSON.stringify(result, null, 2)}</pre>
            </Callout>
          )}
        </DialogBody>
        <DialogFooter
          actions={
            done ? (
              <Button intent="primary" text="Close" onClick={onClose} />
            ) : (
              <>
                <Button text="Cancel" onClick={onClose} disabled={submitting} />
                <Button intent="primary" type="submit" text="Run" loading={submitting} />
              </>
            )
          }
        />
      </form>
    </Dialog>
  );
}

function FieldInput({
  field,
  value,
  invalid,
  onChange,
}: {
  field: FieldSpec;
  value: string | null;
  invalid: boolean;
  onChange: (value: string | null) => void;
}) {
  const intent = invalid ? Intent.DANGER : Intent.NONE;
  switch (field.kind) {
    case "datetime":
      return (
        <DateInput
          fill
          value={value}
          onChange={(v) => onChange(v)}
          dateFnsFormat="yyyy-MM-dd HH:mm"
          timePrecision="minute"
          placeholder="YYYY-MM-DD HH:mm"
          inputProps={{ intent }}
        />
      );
    case "enum":
      return (
        <HTMLSelect
          fill
          value={value ?? ""}
          onChange={(e) => onChange(e.currentTarget.value)}
          options={[{ value: "", label: "Select…" }, ...field.options.map((o) => ({ value: o, label: o }))]}
        />
      );
    case "number":
      return (
        <NumericInput
          fill
          value={value ?? ""}
          intent={intent}
          min={field.minimum}
          max={field.maximum}
          onValueChange={(_, asString) => onChange(asString)}
        />
      );
    case "string":
      return <InputGroup value={value ?? ""} intent={intent} onChange={(e) => onChange(e.currentTarget.value)} />;
    default:
      return <span className="oe-subtitle">Unsupported field type</span>;
  }
}
