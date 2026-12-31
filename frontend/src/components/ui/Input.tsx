import { useId, type InputHTMLAttributes, type ReactNode } from "react";

export type InputProps = InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: ReactNode };

export function Input({ label, hint, id: suppliedId, className = "", ...props }: InputProps) {
  const generatedId = useId();
  const id = suppliedId ?? generatedId;
  const describedBy = [props["aria-describedby"], hint ? `${id}-hint` : null].filter(Boolean).join(" ") || undefined;
  return (
    <div className="pub-field">
      <label htmlFor={id}>{label}</label>
      <input {...props} id={id} aria-describedby={describedBy} className={`pub-input ${className}`} />
      {hint && <p id={`${id}-hint`} className="pub-field-hint">{hint}</p>}
    </div>
  );
}
