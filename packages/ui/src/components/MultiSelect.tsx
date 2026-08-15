"use client";

import { useEffect, useRef, useState } from "react";
import type * as React from "react";

/**
 * A checkbox dropdown: several values, one control, and a summary that
 * says what is actually selected rather than making you open it to find
 * out.
 *
 * It serialises as repeated hidden inputs under one name, so a plain GET
 * form round-trips `?capability=dns&capability=git_transport` with no
 * client state to keep in sync.
 */
export interface MultiSelectOption {
  value: string;
  label: string;
  /** Rendered dim beside the label — how many things match. */
  count?: number;
}

export interface MultiSelectProps {
  name: string;
  label?: string;
  options: readonly MultiSelectOption[];
  /** Initial selection; the control owns it afterwards. */
  selected?: readonly string[];
  /** Summary text when nothing is selected. */
  placeholder?: string;
  /** Submit the enclosing form on every change. */
  submitOnChange?: boolean;
  onChange?: (next: string[]) => void;
  className?: string;
  style?: React.CSSProperties;
}

export function MultiSelect({
  name,
  label,
  options,
  selected = [],
  placeholder = "any",
  submitOnChange = false,
  onChange,
  className = "",
  style,
}: MultiSelectProps) {
  const [open, setOpen] = useState(false);
  const [values, setValues] = useState<string[]>([...selected]);
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onPointerDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onPointerDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  const commit = (next: string[]) => {
    setValues(next);
    onChange?.(next);
    if (submitOnChange) {
      // Let the hidden inputs render before the form reads them.
      requestAnimationFrame(() => root.current?.closest("form")?.requestSubmit());
    }
  };

  const toggle = (value: string) => {
    commit(
      values.includes(value)
        ? values.filter((entry) => entry !== value)
        : [...values, value],
    );
  };

  const summary =
    values.length === 0
      ? placeholder
      : values.length <= 2
        ? values
            .map(
              (value) =>
                options.find((option) => option.value === value)?.label ?? value,
            )
            .join(", ")
        : `${values.length} selected`;

  const control = (
    <div className={`tpx-multi ${className}`} ref={root} style={style}>
      {values.map((value) => (
        <input key={value} type="hidden" name={name} value={value} />
      ))}
      <button
        type="button"
        className={`tpx-multi-button ${values.length > 0 ? "tpx-multi-button--active" : ""}`}
        aria-expanded={open}
        aria-haspopup="true"
        onClick={() => setOpen((previous) => !previous)}
      >
        <span className="tpx-multi-summary">{summary}</span>
        <span className="tpx-multi-chev">▾</span>
      </button>
      {open ? (
        <div className="tpx-multi-panel" role="group">
          {options.length === 0 ? (
            <span className="tpx-multi-empty">Nothing to filter by.</span>
          ) : null}
          {options.map((option) => (
            <label key={option.value} className="tpx-multi-option">
              <input
                type="checkbox"
                checked={values.includes(option.value)}
                onChange={() => toggle(option.value)}
              />
              <span className="tpx-check-box">
                <svg viewBox="0 0 12 12">
                  <path d="M2 6.5L4.5 9L10 3" />
                </svg>
              </span>
              <span className="tpx-multi-label">{option.label}</span>
              {option.count === undefined ? null : (
                <span className="tpx-multi-count">{option.count}</span>
              )}
            </label>
          ))}
          {values.length > 0 ? (
            <button
              type="button"
              className="tpx-multi-clear"
              onClick={() => commit([])}
            >
              Clear
            </button>
          ) : null}
        </div>
      ) : null}
    </div>
  );

  if (!label) return control;
  return (
    <span className="tpx-field">
      <span className="tpx-field-label">{label}</span>
      {control}
    </span>
  );
}
