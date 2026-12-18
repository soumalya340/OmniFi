"use client";

import type { ChangeEvent, InputHTMLAttributes, ReactNode } from "react";
import { InfoButton } from "./info";

// The terminal-style building blocks shared by the live pages.

/** A panel whose title sits in the top border, with an optional control in the top right. */
export function Panel({
  id,
  title,
  info,
  infoLabel = "this section",
  aside,
  right,
  className = "",
  children,
  ...rest
}: {
  id?: string;
  title: ReactNode;
  info?: ReactNode;
  infoLabel?: string;
  aside?: ReactNode;
  right?: ReactNode;
  className?: string;
  children?: ReactNode;
  "aria-labelledby"?: string;
}) {
  return (
    <section className={`t-panel ${className}`.trim()} id={id} {...rest}>
      <div className="t-ttl">
        {title}
        {info ? <InfoButton label={infoLabel}>{info}</InfoButton> : null}
        {aside}
      </div>
      {right ? <div className="t-ttl-r">{right}</div> : null}
      {children}
    </section>
  );
}

export type Option<T> = { value: T; label: ReactNode; className?: string; disabled?: boolean; title?: string };

/** Mutually exclusive text chips; the pressed one is filled. */
export function Opts<T extends string | number>({
  label,
  value,
  onChange,
  options,
  className = "",
}: {
  label: string;
  value: T | null | undefined;
  onChange: (value: T) => void;
  options: Option<T>[];
  className?: string;
}) {
  return (
    <span className={`t-chips ${className}`.trim()} role="group" aria-label={label}>
      {options.map((option) => (
        <button
          key={String(option.value)}
          type="button"
          className={`t-opt ${option.className ?? ""}`.trim()}
          aria-pressed={value === option.value}
          disabled={option.disabled}
          title={option.title}
          onClick={() => onChange(option.value)}
        >
          {option.label}
        </button>
      ))}
    </span>
  );
}

/** A label above a dashed-underline input with its unit. */
export function Fld({
  label,
  name,
  value,
  onChange,
  unit,
  error,
  readOnly,
  ...rest
}: {
  label?: string;
  name: string;
  value: string;
  onChange?: (name: string, value: string) => void;
  unit?: string;
  error?: string;
  readOnly?: boolean;
} & Omit<InputHTMLAttributes<HTMLInputElement>, "onChange" | "value" | "name">) {
  const id = `field-${name}`;
  return (
    <div className="t-fldwrap">
      {label ? (
        <label className="t-lbl" htmlFor={id}>
          {label}
        </label>
      ) : null}
      <div className={`t-fld${error ? " is-invalid" : ""}${readOnly ? " is-readonly" : ""}`}>
        <input
          id={id}
          name={name}
          type="number"
          inputMode="decimal"
          step="any"
          value={value}
          readOnly={readOnly}
          aria-invalid={!!error}
          autoComplete="off"
          className="num"
          onChange={(event: ChangeEvent<HTMLInputElement>) => onChange?.(name, event.target.value)}
          {...rest}
        />
        {unit ? <span className="unit">{unit}</span> : null}
      </div>
      {error ? (
        <p className="t-note r" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  );
}

export const Skeleton = ({ className = "", style }: { className?: string; style?: React.CSSProperties }) => (
  <span className={`sk ${className}`.trim()} style={style} aria-hidden="true" />
);
