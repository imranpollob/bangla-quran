'use client';

import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import AyahTextSizeControls from '@/components/ayah-text-size-controls';
import ThemeSwitch from '@/components/theme-switch';
import type { Mode } from '@/lib/data/suras';

/** Arabic + Bangla / Arabic / Bangla. Switching keeps the reader at the ayah they were on. */
export function ModeSwitch({
  basePath,
  mode,
  currentAyah
}: {
  basePath: string;
  mode: Mode;
  currentAyah: () => string | null;
}) {
  const options: { id: Mode; label: string; href: string }[] = [
    { id: 'both', label: 'আরবি + বাংলা', href: basePath },
    { id: 'arabic', label: 'আরবি', href: `${basePath}/arabic` },
    { id: 'bangla', label: 'বাংলা', href: `${basePath}/bangla` }
  ];

  const keepPlace = (event: MouseEvent<HTMLAnchorElement>, href: string) => {
    const ayah = currentAyah();
    const url = new URL(href, window.location.origin);
    url.search = window.location.search;
    if (ayah && ayah !== '0') url.hash = `ayah-${ayah}`;
    event.currentTarget.href = url.toString();
  };

  return (
    <nav className="seg" aria-label="পড়ার ধরন">
      {options.map((option) => (
        <a
          key={option.id}
          href={option.href}
          className={option.id === mode ? 'active' : undefined}
          aria-current={option.id === mode ? 'page' : undefined}
          onClick={(event) => keepPlace(event, option.href)}
        >
          {option.label}
        </a>
      ))}
    </nav>
  );
}

export type PlayAllState = 'idle' | 'playing' | 'paused';

/** Play the whole surah from the ayah on screen; pause / resume while it plays. */
export function PlayAllButton({
  state,
  disabled,
  onClick
}: {
  state: PlayAllState;
  disabled?: boolean;
  onClick: () => void;
}) {
  const label = state === 'playing' ? 'বিরতি' : state === 'paused' ? 'চালিয়ে যান' : 'সূরা শুনুন';
  return (
    <button
      type="button"
      className={`toggle play-all ${state === 'playing' ? 'active' : ''}`}
      onClick={onClick}
      disabled={disabled}
      aria-label={disabled ? 'এই সূরার অডিও নেই' : label}
      title={disabled ? 'এই সূরার অডিও নেই' : label}
    >
      {state === 'playing' ? (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5h3v14H8zM13 5h3v14h-3z" />
        </svg>
      ) : (
        <svg viewBox="0 0 24 24" aria-hidden="true">
          <path d="M8 5v14l11-7z" />
        </svg>
      )}
      <span className="play-all-text">{label}</span>
    </button>
  );
}

const BookmarkIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
    <path d="M6 4h12v17l-6-4-6 4z" />
  </svg>
);

export function SavedAyahsLink({ withText = false }: { withText?: boolean }) {
  return (
    <a
      href="/saved-ayahs"
      className={`toggle saved-link ${withText ? 'saved-link-wide' : ''}`}
      aria-label="সংরক্ষিত আয়াত"
      title="সংরক্ষিত আয়াত"
    >
      <BookmarkIcon />
      {withText && <span>সংরক্ষিত আয়াত</span>}
    </a>
  );
}

/** One labelled group inside a settings panel. */
export function ControlGroup({
  label,
  className,
  children
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <div className={`control-group ${className ?? ''}`}>
      <span className="control-group-label">{label}</span>
      {children}
    </div>
  );
}

/** Theme and text size: settings for the whole site, not this surah. */
export function DisplaySettings() {
  return (
    <>
      <ControlGroup label="থিম">
        <ThemeSwitch />
      </ControlGroup>
      <ControlGroup label="লেখার আকার">
        <AyahTextSizeControls />
      </ControlGroup>
    </>
  );
}

/**
 * The "Aa" button and its panel. On narrower desktops the translation choice
 * moves in here (passed as `translation`) so the bar stays on one row.
 */
export function DisplayPopover({ translation }: { translation?: ReactNode }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) setOpen(false);
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setOpen(false);
    };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', onPointer);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div className="display-popover" ref={ref}>
      <button
        type="button"
        className={`toggle display-button ${open ? 'active' : ''}`}
        aria-label="পড়ার সেটিংস"
        title="পড়ার সেটিংস"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        Aa
      </button>
      {open && (
        <div className="display-panel" role="dialog" aria-label="পড়ার সেটিংস">
          {translation && <div className="display-panel-translation">{translation}</div>}
          <DisplaySettings />
        </div>
      )}
    </div>
  );
}
