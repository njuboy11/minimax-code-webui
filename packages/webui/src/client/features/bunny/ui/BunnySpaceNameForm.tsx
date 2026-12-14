// The one name field the workbench opens: a new Space, and a rename in place.
//
// The list opens it to create, the detail page opens it to rename, and both
// hand it the same two answers: whether the name was saved, and "never mind".
import { useId, useState, type ReactElement } from "react";

import { WebuiButton } from "../../../ui/button.js";
import { WebuiFieldError, WebuiTextInput } from "../../../ui/field.js";
import { WEBUI_BUNNY_NAME_REQUIRED } from "../application/bunny-owner.js";

export interface BunnySpaceNameFormProps {
  readonly label: string;
  readonly initialValue: string;
  readonly submitLabel: string;
  readonly onSubmit: (name: string) => Promise<boolean>;
  readonly onCancel: () => void;
}

/** One name, typed. Used for both the create row and a rename in place. */
export function BunnySpaceNameForm({
  label,
  initialValue,
  submitLabel,
  onSubmit,
  onCancel,
}: BunnySpaceNameFormProps): ReactElement {
  const [value, setValue] = useState(initialValue);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const inputId = useId();
  const errorId = `${inputId}-error`;
  const submit = async (): Promise<void> => {
    const name = value.trim();
    // A field's own validation error stays with the field: it is true until
    // the reader fixes it, and a toast would have left the row behind.
    if (!name) {
      setError(WEBUI_BUNNY_NAME_REQUIRED);
      return;
    }
    setBusy(true);
    const saved = await onSubmit(name);
    setBusy(false);
    if (saved) onCancel();
  };
  return (
    <div className="webui-bunny-space-form">
      <WebuiTextInput
        id={inputId}
        controlSize="compact"
        aria-label={label}
        {...(error ? { "aria-describedby": errorId, "aria-invalid": true } : {})}
        value={value}
        autoFocus
        onChange={(event) => {
          setValue(event.target.value);
          if (error) setError(undefined);
        }}
        onKeyDown={(event) => {
          if (event.key === "Enter") {
            event.preventDefault();
            void submit();
            return;
          }
          if (event.key !== "Escape") return;
          event.preventDefault();
          onCancel();
        }}
      />
      {error ? <WebuiFieldError id={errorId} message={error} /> : null}
      <div className="webui-bunny-space-form-actions">
        <WebuiButton variant="primary" size="compact" loading={busy} onClick={() => void submit()}>
          {submitLabel}
        </WebuiButton>
        <WebuiButton variant="quiet-secondary" size="compact" onClick={onCancel}>
          取消
        </WebuiButton>
      </div>
    </div>
  );
}
