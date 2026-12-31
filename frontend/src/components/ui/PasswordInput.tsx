import { useId, useState } from "react";
import { useI18n } from "@/i18n/context";
import type { InputProps } from "./Input";

export function PasswordInput({ label, hint, id: suppliedId, className = "", ...props }: Omit<InputProps, "type">) {
  const { t } = useI18n();
  const [visible, setVisible] = useState(false);
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  const describedBy = [props["aria-describedby"], hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="pub-field">
      <label htmlFor={id}>{label}</label>
      <div className="pub-password">
        <input {...props} id={id} type={visible ? "text" : "password"} aria-describedby={describedBy} className={`pub-input ${className}`} />
        <button
          type="button"
          className="pub-password-toggle"
          aria-label={t(visible ? "auth.hidePassword" : "auth.showPassword")}
          aria-controls={id}
          aria-pressed={visible}
          disabled={props.disabled}
          onClick={() => setVisible((current) => !current)}
        >
          {t(visible ? "auth.hide" : "auth.show")}
        </button>
      </div>
      {hint && <p id={`${id}-hint`} className="pub-field-hint">{hint}</p>}
    </div>
  );
}
