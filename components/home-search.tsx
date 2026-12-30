'use client';

import { useMemo, useState } from 'react';
import { toBnDigits } from '@/lib/format';
import { searchSuras } from '@/lib/search-suras';
import type { SuraMeta } from '@/lib/data/suras';

interface Props {
  suras: SuraMeta[];
}

export default function HomeSearch({ suras }: Props) {
  const [query, setQuery] = useState('');

  const filtered = useMemo(() => searchSuras(suras, query), [query, suras]);

  return (
    <section id="sura-list" className="home-sura-section">
      <div className="home-section-copy">
        <h2 className="home-section-title">সব সূরার তালিকা</h2>
      </div>
      <div className="home-search-wrap">
        <label className="home-search-label" htmlFor="sura-search">
          সূরা খুঁজুন
        </label>
        <input
          id="sura-search"
          className="home-search-input"
          placeholder="নাম বা নম্বর লিখুন - যেমনঃ ইয়াসিন / yasin / ৩৬"
          aria-label="সূরা খুঁজুন"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <div className="home-search-hint">
          {filtered.length > 0
            ? `${toBnDigits(filtered.length)} টি সূরা পাওয়া গেছে`
            : 'কোনো সূরা পাওয়া যায়নি'}
        </div>
      </div>
      <div className="sura-grid home-grid">
        {filtered.map((sura) => (
          <div className="card home-sura-card" key={sura.id}>
            <a
              className="sura-card-link"
              href={`/sura/${sura.id}/${sura.slug}`}
            >
              <div className="sura-caligraphy" aria-hidden="true">
                <div className="sura-icon sura-icon-base">{`surah-icon`}</div>
                <div className="sura-icon sura-icon-number">
                  {`surah${String(sura.id).padStart(3, '0')}`}
                </div>
              </div>
              <div className="sura-info">
                <h3 className="sura-name">
                  {toBnDigits(sura.id)}. {sura.nameBn}
                </h3>
                <div className="sura-meta">
                  {sura.revelationPlace
                    ? `${sura.revelationPlace === 'makki' ? 'মাক্কী' : 'মাদানী'} · `
                    : ''}
                  {toBnDigits(sura.ayahCount)} আয়াত
                </div>
              </div>
            </a>
            <div className="sura-actions">
              <div className="sura-modes">
                <a
                  className="sura-mode-chip"
                  href={`/sura/${sura.id}/${sura.slug}`}
                >
                  আরবি + বাংলা
                </a>
                <span className="sura-mode-sep" aria-hidden="true">
                  |
                </span>
                <a
                  className="sura-mode-chip"
                  href={`/sura/${sura.id}/${sura.slug}/arabic`}
                >
                  আরবি
                </a>
                <span className="sura-mode-sep" aria-hidden="true">
                  |
                </span>
                <a
                  className="sura-mode-chip"
                  href={`/sura/${sura.id}/${sura.slug}/bangla`}
                >
                  বাংলা
                </a>
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>
  );
}
