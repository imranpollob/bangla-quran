"use client";

import { translationOptions, type TranslationId } from '@/lib/translations';

interface Props {
  value: TranslationId;
  onChange: (value: TranslationId) => void;
  /** Shown under the select, e.g. that this translation has no audio for the surah yet. */
  note?: string | null;
}

export default function TranslationSelect({ value, onChange, note }: Props) {
  return (
    <div className="translation-select">
      <label className="translation-select-field">
        <span className="translation-select-label">অনুবাদ</span>
        <select
          className="toggle"
          value={value}
          onChange={(event) => onChange(event.target.value as TranslationId)}
        >
          {translationOptions.map((option) => (
            <option key={option.id} value={option.id}>
              {option.label}
            </option>
          ))}
        </select>
      </label>
      {note && <span className="translation-select-note">{note}</span>}
    </div>
  );
}
