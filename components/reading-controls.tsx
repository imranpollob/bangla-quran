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

/** Settings gear, used for the settings button on every screen size. */
export const GearIcon = () => (
  <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="3" />
    <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06A1.65 1.65 0 0 0 4.68 15a1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06A1.65 1.65 0 0 0 9 4.68a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06A1.65 1.65 0 0 0 19.4 9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
  </svg>
);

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
 * The settings (gear) button and its panel. On narrower desktops the translation choice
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
        aria-label="সেটিংস"
        title="সেটিংস: থিম ও লেখার আকার"
        aria-expanded={open}
        aria-haspopup="dialog"
        onClick={() => setOpen((value) => !value)}
      >
        <GearIcon />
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
