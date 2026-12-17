'use client';

import { useEffect, useState } from 'react';

type Theme = 'light' | 'dark';

/** Day / night choice that shows the current theme (used in the reading settings). */
export default function ThemeSwitch() {
  const [theme, setTheme] = useState<Theme | null>(null);

  useEffect(() => {
    const current = document.documentElement.dataset.theme;
    setTheme(current === 'dark' ? 'dark' : 'light');
  }, []);

  const choose = (next: Theme) => {
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem('theme', next);
    } catch {}
  };

  return (
    <div className="seg" role="radiogroup" aria-label="থিম">
      <button
        type="button"
        role="radio"
        aria-checked={theme === 'light'}
        className={theme === 'light' ? 'active' : undefined}
        onClick={() => choose('light')}
      >
        ☀️ দিন
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={theme === 'dark'}
        className={theme === 'dark' ? 'active' : undefined}
        onClick={() => choose('dark')}
      >
        🌙 রাত
      </button>
    </div>
  );
}
