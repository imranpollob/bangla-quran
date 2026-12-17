"use client";

import { useEffect, useMemo, useRef, useState } from 'react';
import { suraList } from '@/lib/data/suras';
import { toBnDigits } from '@/lib/format';

interface Props {
  currentId: number;
  /** Keeps the reading mode ('' | '/arabic' | '/bangla') when moving to another surah. */
  modeSuffix: string;
  /** Below the desktop breakpoint the sidebar is a drawer; these control it. */
  open: boolean;
  onClose: () => void;
}

const BN_DIGITS = '০১২৩৪৫৬৭৮৯';
const toLatinDigits = (text: string) =>
  text.replace(/[০-৯]/g, (digit) => String(BN_DIGITS.indexOf(digit)));

export default function SuraSidebar({ currentId, modeSuffix, open, onClose }: Props) {
  const [query, setQuery] = useState('');
  const listRef = useRef<HTMLUListElement | null>(null);

  const suras = useMemo(() => {
    const raw = query.trim();
    if (!raw) return suraList;
    const q = toLatinDigits(raw).toLowerCase();
    return suraList.filter(
      (sura) =>
        String(sura.id) === q ||
        (/^\d+$/.test(q) && String(sura.id).startsWith(q)) ||
        sura.nameBn.includes(raw) ||
        sura.nameAr.includes(raw) ||
        sura.slug.includes(q) ||
        sura.keywords.some((keyword) => keyword.toLowerCase().includes(q))
    );
  }, [query]);

  // Scroll the list (not the page) so the current surah sits in the middle.
  useEffect(() => {
    const list = listRef.current;
    const current = list?.querySelector<HTMLElement>('[aria-current="page"]');
    if (list && current) {
      list.scrollTop = current.offsetTop - list.clientHeight / 2 + current.clientHeight / 2;
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  return (
    <>
      {open && <div className="sura-sidebar-backdrop" onClick={onClose} aria-hidden="true" />}
      <aside className={`sura-sidebar ${open ? 'open' : ''}`} aria-label="সূরা তালিকা">
        <div className="sura-sidebar-head">
          <span className="sura-sidebar-title">সূরা তালিকা</span>
          <button type="button" className="sura-sidebar-close" onClick={onClose} aria-label="তালিকা বন্ধ করুন">
            ✕
          </button>
        </div>
        <input
          type="search"
          className="sura-sidebar-search"
          placeholder="নাম বা নম্বর দিয়ে খুঁজুন"
          aria-label="সূরা খুঁজুন"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <ul className="sura-sidebar-list" ref={listRef}>
          {suras.map((sura) => {
            const isCurrent = sura.id === currentId;
            return (
              <li key={sura.id}>
                <a
                  href={`/sura/${sura.id}/${sura.slug}${modeSuffix}`}
                  className={`sura-sidebar-link ${isCurrent ? 'current' : ''}`}
                  aria-current={isCurrent ? 'page' : undefined}
                  onClick={onClose}
                >
                  <span className="sura-sidebar-num">{toBnDigits(sura.id)}</span>
                  <span className="sura-sidebar-text">
                    <span className="sura-sidebar-name">{sura.nameBn}</span>
                    <span className="sura-sidebar-meta">{toBnDigits(sura.ayahCount)} আয়াত</span>
                  </span>
                  <span className="sura-sidebar-ar" lang="ar" dir="rtl">
                    {sura.nameAr}
                  </span>
                </a>
              </li>
            );
          })}
          {suras.length === 0 && <li className="sura-sidebar-empty">কোনো সূরা পাওয়া যায়নি</li>}
        </ul>
      </aside>
    </>
  );
}
