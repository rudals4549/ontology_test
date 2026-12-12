import { EditableText } from "@blueprintjs/core";
import { useEffect, useState } from "react";

interface InlineEditProps {
  value: string;
  placeholder: string;
  multiline?: boolean;
  className?: string;
  /** Persist the new value; reject to revert. */
  onSave: (next: string) => Promise<void>;
}

/** Click-to-edit text. Enter (or blur) saves; Escape cancels; failures revert to the saved value. */
export function InlineEdit({ value, placeholder, multiline, className, onSave }: InlineEditProps) {
  const [draft, setDraft] = useState(value);

  // follow the saved value when it changes from outside (type switch, successful save)
  useEffect(() => setDraft(value), [value]);

  return (
    <EditableText
      className={className}
      value={draft}
      placeholder={placeholder}
      multiline={multiline}
      minLines={1}
      confirmOnEnterKey={multiline}
      selectAllOnFocus={!multiline}
      onChange={setDraft}
      onCancel={() => setDraft(value)}
      onConfirm={(next) => {
        if (next.trim() === value.trim()) {
          setDraft(value);
          return;
        }
        onSave(next).catch(() => setDraft(value));
      }}
    />
  );
}
