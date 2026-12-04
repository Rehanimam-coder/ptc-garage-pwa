"use client";

import { useEffect, useState } from "react";
import { formatDate } from "@/lib/date-format";

type Props = {
  value: string;
  onChange: (value: string) => void;
  required?: boolean;
  disabled?: boolean;
  min?: string;
  max?: string;
  className?: string;
  style?: React.CSSProperties;
};

function parseDisplayDate(value: string): string | null {
  const match = value.trim().match(/^(\d{2})-(\d{2})-(\d{2})$/);
  if (!match) return null;
  const day = Number(match[1]);
  const month = Number(match[2]);
  const year = 2000 + Number(match[3]);
  const date = new Date(year, month - 1, day);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day) return null;
  return [year, String(month).padStart(2, "0"), String(day).padStart(2, "0")].join("-");
}

export default function DateInput({ value, onChange, required, disabled, min, max, className, style }: Props) {
  const [draft, setDraft] = useState(formatDate(value).replace("—", ""));
  useEffect(() => setDraft(formatDate(value).replace("—", "")), [value]);

  function commit() {
    if (!draft.trim()) {
      if (!required) onChange("");
      else setDraft(formatDate(value).replace("—", ""));
      return;
    }
    const iso = parseDisplayDate(draft);
    if (iso && (!min || iso >= min) && (!max || iso <= max)) onChange(iso);
    else setDraft(formatDate(value).replace("—", ""));
  }

  return <input
    type="text"
    inputMode="numeric"
    placeholder="DD-MM-YY"
    aria-label="Date (DD-MM-YY)"
    autoComplete="off"
    value={draft}
    required={required}
    disabled={disabled}
    minLength={8}
    maxLength={8}
    className={className}
    style={style}
    onChange={event => setDraft(event.target.value)}
    onBlur={commit}
    onKeyDown={event => { if (event.key === "Enter") { event.currentTarget.blur(); } }}
  />;
}
