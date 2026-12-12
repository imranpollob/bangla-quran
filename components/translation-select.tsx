"use client";

import { translationOptions, type TranslationId } from '@/lib/translations';

interface Props {
  value: TranslationId;
  onChange: (value: TranslationId) => void;
}

export default function TranslationSelect({ value, onChange }: Props) {
  return (
    <label className="translation-select">
      <span className="sr-only">বাংলা অনুবাদ নির্বাচন করুন</span>
      <select
        className="toggle"
        value={value}
        onChange={(event) => onChange(event.target.value as TranslationId)}
        aria-label="বাংলা অনুবাদ"
      >
        {translationOptions.map((option) => (
          <option key={option.id} value={option.id}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}
