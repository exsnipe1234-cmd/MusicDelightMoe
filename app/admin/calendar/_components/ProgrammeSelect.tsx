'use client';

import { useId } from 'react';
import { DEFAULT_PROGRAMMES } from './calendarUtils';

type Props = {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  id?: string;
  label?: string;
};

export default function ProgrammeSelect({
  value,
  onChange,
  options,
  id,
  label = 'Programme',
}: Props) {
  const generatedId = useId();
  const fieldId = id ?? generatedId;
  const choices = Array.from(
    new Set([...DEFAULT_PROGRAMMES, ...options.filter(Boolean), value].filter(Boolean)),
  ).sort((a, b) => a.localeCompare(b));

  return (
    <label htmlFor={fieldId}>
      {label}
      <select
        id={fieldId}
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          if (next === '__add__') {
            const name = window.prompt('New programme name');
            if (name?.trim()) onChange(name.trim());
            return;
          }
          onChange(next);
        }}
      >
        <option value="">No programme</option>
        {choices.map((choice) => (
          <option key={choice} value={choice}>
            {choice}
          </option>
        ))}
        <option value="__add__">+ Add programme…</option>
      </select>
    </label>
  );
}
