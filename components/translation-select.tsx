"use client";

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { translationOptions, type TranslationId } from '@/lib/translations';

interface Props {
  value: TranslationId;
  onChange: (value: TranslationId) => void;
  /**
   * dropdown: a button that opens a list (the toolbar).
   * list: every option shown at once, for settings panels and the phone menu.
   */
  variant?: 'dropdown' | 'list';
}

const CheckIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M5 12.5l4.5 4.5L19 7.5" />
  </svg>
);

const ChevronIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M6 9l6 6 6-6" />
  </svg>
);

export default function TranslationSelect({ value, onChange, variant = 'dropdown' }: Props) {
  if (variant === 'list') {
    return (
      <div className="translation-select translation-select-list">
        <span className="translation-select-label">অনুবাদ</span>
        <div className="translation-options" role="radiogroup" aria-label="অনুবাদ">
          {translationOptions.map((option) => {
            const selected = option.id === value;
            return (
              <button
                key={option.id}
                type="button"
                role="radio"
                aria-checked={selected}
                className={`translation-option ${selected ? 'selected' : ''}`}
                onClick={() => onChange(option.id)}
              >
                <span className="translation-option-label">{option.label}</span>
                {selected && <CheckIcon />}
              </button>
            );
          })}
        </div>
      </div>
    );
  }

  return <TranslationDropdown value={value} onChange={onChange} />;
}

function TranslationDropdown({ value, onChange }: Omit<Props, 'variant'>) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const optionRefs = useRef<(HTMLButtonElement | null)[]>([]);
  const current = translationOptions.find((option) => option.id === value) ?? translationOptions[0];

  useEffect(() => {
    if (!open) return;
    // Focus the chosen option so arrow keys start from it.
    const index = translationOptions.findIndex((option) => option.id === value);
    optionRefs.current[Math.max(index, 0)]?.focus();
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    return () => document.removeEventListener('pointerdown', onPointer);
  }, [open, value]);

  const close = () => {
    setOpen(false);
    triggerRef.current?.focus();
  };

  const onListKey = (event: KeyboardEvent<HTMLDivElement>) => {
    const items = optionRefs.current.filter(Boolean) as HTMLButtonElement[];
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    } else if (event.key === 'ArrowDown') {
      event.preventDefault();
      items[(index + 1) % items.length]?.focus();
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      items[(index - 1 + items.length) % items.length]?.focus();
    } else if (event.key === 'Tab') {
      setOpen(false);
    }
  };

  return (
    <div className="translation-select translation-dropdown" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={`toggle translation-trigger ${open ? 'active' : ''}`}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => setOpen((isOpen) => !isOpen)}
        onKeyDown={(event) => {
          if (event.key === 'ArrowDown' && !open) {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <span className="translation-select-label">অনুবাদ</span>
        <span className="translation-trigger-value">{current.label}</span>
        <ChevronIcon />
      </button>
      {open && (
        <div className="translation-menu" role="listbox" aria-label="অনুবাদ বেছে নিন" onKeyDown={onListKey}>
          {translationOptions.map((option, index) => {
            const selected = option.id === value;
            return (
              <button
                key={option.id}
                ref={(node) => {
                  optionRefs.current[index] = node;
                }}
                type="button"
                role="option"
                aria-selected={selected}
                className={`translation-option ${selected ? 'selected' : ''}`}
                onClick={() => {
                  onChange(option.id);
                  close();
                }}
              >
                <span className="translation-option-label">{option.label}</span>
                {selected && <CheckIcon />}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
