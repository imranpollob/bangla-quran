"use client";

import { Fragment, useCallback, useEffect, useRef, useState } from 'react';
import AyahAudioButton from '@/components/ayah-audio-button';
import BookmarkButton from '@/components/bookmark-button';
import {
  ControlGroup,
  DisplayPopover,
  DisplaySettings,
  GearIcon,
  ModeSwitch
} from '@/components/reading-controls';
import SuraSidebar from '@/components/sura-sidebar';
import TafsirButton from '@/components/tafsir-button';
import TafsirModal from '@/components/tafsir-modal';
import TranslationSelect from '@/components/translation-select';
import { suraList, type Mode, type SuraMeta } from '@/lib/data/suras';
import type { Ayah } from '@/lib/data/types';
import { toBnDigits } from '@/lib/format';
import { saveLastRead } from '@/lib/last-read';
import {
  TRANSLATION_QUERY_KEY,
  TRANSLATION_STORAGE_KEY,
  isTranslationId,
  type TranslationId,
  type TranslationMap
} from '@/lib/translations';

interface Props {
  sura: SuraMeta;
  ayahs: Ayah[];
  tafsirs: Record<number, string>;
  mode: Mode;
  slug: string;
}

type AudioLang = 'ar' | 'bn';

function getAyahNumberFromAnchorId(anchorId: string) {
  const prefix = 'ayah-';
  if (!anchorId.startsWith(prefix)) return null;
  return anchorId.slice(prefix.length) || null;
}

function getModeLabel(mode: Mode) {
  if (mode === 'arabic') return 'আরবি';
  if (mode === 'bangla') return 'বাংলা অনুবাদ';
  return 'আরবি, বাংলা অনুবাদ';
}

function getRevelationLabel(revelationPlace?: SuraMeta['revelationPlace']) {
  if (!revelationPlace) return '';
  return revelationPlace === 'makki' ? 'মাক্কী সূরা' : 'মাদানী সূরা';
}

/** Split the text into word spans when word timings exist, so one can be highlighted. */
function renderBangla(
  text: string,
  words: Array<[number, number] | null> | undefined,
  active: number | null
) {
  const tokens = text.trim().split(/\s+/);
  if (!words || words.length !== tokens.length) return text;
  return tokens.map((token, i) => (
    <Fragment key={i}>
      <span className={i === active ? 'word-active' : undefined}>{token}</span>
      {i < tokens.length - 1 ? ' ' : ''}
    </Fragment>
  ));
}

export default function SuraPage({ sura, ayahs, tafsirs, mode, slug }: Props) {
  const showArabic = mode !== 'bangla';
  const showBangla = mode !== 'arabic';
  const basePath = `/sura/${sura.id}/${slug}`;
  const modeLabel = getModeLabel(mode);
  const revelationLabel = getRevelationLabel(sura.revelationPlace);
  const suraIndex = suraList.findIndex((item) => item.id === sura.id);
  const previousSura = suraIndex > 0 ? suraList[suraIndex - 1] : null;
  const nextSura = suraIndex >= 0 && suraIndex < suraList.length - 1 ? suraList[suraIndex + 1] : null;
  // Keep the reading mode (Arabic only / Bangla only / both) when moving between surahs.
  const modeSuffix = mode === 'both' ? '' : `/${mode}`;
  const suraHref = (target: SuraMeta) => `/sura/${target.id}/${target.slug}${modeSuffix}`;
  const [menuOpen, setMenuOpen] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const closeSidebar = useCallback(() => setSidebarOpen(false), []);
  const [currentTrack, setCurrentTrack] = useState<{ index: number; lang: AudioLang } | null>(
    null
  );
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [tafsirModal, setTafsirModal] = useState<{ ayahNumber: string; text: string } | null>(
    null
  );
  const [translation, setTranslation] = useState<TranslationId>('default');
  const [translationMap, setTranslationMap] = useState<TranslationMap | null>(null);
  const [activeWord, setActiveWord] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ayahRefs = useRef<(HTMLElement | null)[]>([]);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const lastSavedAyahRef = useRef<string | null>(null);

  useEffect(() => {
    const handleResize = () => {
      if (window.innerWidth > 720) {
        setMenuOpen(false);
      }
    };
    handleResize();
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  useEffect(() => {
    const handleOutsideClick = (event: PointerEvent) => {
      if (!menuOpen) return;
      const target = event.target as Node | null;
      if (menuRef.current && target && menuRef.current.contains(target)) {
        return;
      }
      setMenuOpen(false);
    };

    document.addEventListener('pointerdown', handleOutsideClick);
    return () => document.removeEventListener('pointerdown', handleOutsideClick);
  }, [menuOpen]);

  // Pick up the reader's translation from ?tr= or their saved choice.
  useEffect(() => {
    const fromUrl = new URLSearchParams(window.location.search).get(TRANSLATION_QUERY_KEY);
    let saved: string | null = null;
    try {
      saved = window.localStorage.getItem(TRANSLATION_STORAGE_KEY);
    } catch {}
    const initial = isTranslationId(fromUrl) ? fromUrl : isTranslationId(saved) ? saved : 'default';
    setTranslation(initial);
  }, []);

  // Load the selected translation for this surah (a small pre-built JSON file).
  useEffect(() => {
    if (translation === 'default') {
      setTranslationMap(null);
      return;
    }
    let cancelled = false;
    fetch(`/data/translations/${translation}/${sura.id}`)
      .then((res) => (res.ok ? res.json() : null))
      .then((data: TranslationMap | null) => {
        if (!cancelled) setTranslationMap(data);
      })
      .catch(() => {
        if (!cancelled) setTranslationMap(null);
      });
    return () => {
      cancelled = true;
    };
  }, [translation, sura.id]);

  const banglaFor = useCallback(
    (
      index: number
    ): { text: string | null; audio?: string; note?: string; words?: Array<[number, number] | null> } => {
      const ayah = ayahs[index];
      if (!ayah) return { text: null };
      if (translation !== 'default' && translationMap?.[ayah.number]) {
        const t = translationMap[ayah.number];
        return { text: t.bangla, audio: t.audio, note: t.note, words: t.words };
      }
      return { text: ayah.bangla, audio: ayah.audio.bn };
    },
    [ayahs, translation, translationMap]
  );

  const changeTranslation = useCallback((next: TranslationId) => {
    setTranslation(next);
    try {
      window.localStorage.setItem(TRANSLATION_STORAGE_KEY, next);
    } catch {}
    const url = new URL(window.location.href);
    if (next === 'default') url.searchParams.delete(TRANSLATION_QUERY_KEY);
    else url.searchParams.set(TRANSLATION_QUERY_KEY, next);
    window.history.replaceState(null, '', url.toString());
    // stop Bangla audio from the previous translation
    if (audioRef.current && !audioRef.current.paused) audioRef.current.pause();
    setCurrentTrack((track) => (track?.lang === 'bn' ? null : track));
  }, []);

  // Highlight the word being read, using the word timings of the Bangla audio.
  useEffect(() => {
    setActiveWord(null);
  }, [currentTrack]);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !currentTrack || currentTrack.lang !== 'bn' || !isAudioPlaying) return;
    const words = banglaFor(currentTrack.index).words;
    if (!words) return;
    let frame = 0;
    const tick = () => {
      const t = audio.currentTime;
      let found: number | null = null;
      for (let i = 0; i < words.length; i++) {
        const w = words[i];
        if (w && t >= w[0] - 0.05 && t < w[1] + 0.05) {
          found = i;
          break;
        }
      }
      // keep the last word lit through the short gaps between words
      if (found !== null) setActiveWord(found);
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [currentTrack, isAudioPlaying, banglaFor]);

  const scrollToAyah = useCallback((index: number) => {
    const node = ayahRefs.current[index];
    if (node) {
      node.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const startPlayback = useCallback(
    (index: number, lang: AudioLang) => {
      const audio = audioRef.current;
      const src = lang === 'bn' ? banglaFor(index).audio : ayahs[index]?.audio?.ar;
      if (!audio || !src) return;

      audio.src = src;
      audio.currentTime = 0;
      audio.play().catch(() => { });
      setCurrentTrack({ index, lang });
      scrollToAyah(index);
    },
    [ayahs, banglaFor, scrollToAyah]
  );

  const togglePlay = useCallback(
    (index: number, lang: AudioLang) => {
      const audio = audioRef.current;
      if (!audio) return;

      const isSameTrack = currentTrack?.index === index && currentTrack?.lang === lang;
      if (isSameTrack) {
        if (audio.paused) {
          if (audio.ended) {
            audio.currentTime = 0;
          }
          audio.play().catch(() => { });
        } else {
          audio.pause();
        }
        return;
      }

      startPlayback(index, lang);
    },
    [currentTrack, startPlayback]
  );

  const getNextTrack = useCallback(
    (index: number, lang: AudioLang): { index: number; lang: AudioLang } | null => {
      const currentAyah = ayahs[index];
      if (!currentAyah) return null;

      const hasBangla = Boolean(banglaFor(index).audio);

      // In both mode, play Arabic then Bangla of the same ayah before moving on.
      if (mode === 'both' && lang === 'ar' && showBangla && hasBangla) {
        return { index, lang: 'bn' };
      }

      const nextIndex = index + 1;
      const nextAyah = ayahs[nextIndex];
      if (!nextAyah) return null;

      const nextHasArabic = Boolean(nextAyah.audio.ar);
      const nextHasBangla = Boolean(banglaFor(nextIndex).audio);

      if (showArabic && nextHasArabic) {
        return { index: nextIndex, lang: 'ar' };
      }

      if (showBangla && nextHasBangla) {
        return { index: nextIndex, lang: 'bn' };
      }

      return null;
    },
    [ayahs, banglaFor, mode, showArabic, showBangla]
  );

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio) return;

    const handlePlay = () => setIsAudioPlaying(true);
    const handlePause = () => setIsAudioPlaying(false);
    const handleEnded = () => {
      setIsAudioPlaying(false);
      if (!currentTrack) return;

      const nextTrack = getNextTrack(currentTrack.index, currentTrack.lang);
      if (!nextTrack) {
        setCurrentTrack(null);
        return;
      }

      startPlayback(nextTrack.index, nextTrack.lang);
    };

    audio.addEventListener('play', handlePlay);
    audio.addEventListener('pause', handlePause);
    audio.addEventListener('ended', handleEnded);

    return () => {
      audio.removeEventListener('play', handlePlay);
      audio.removeEventListener('pause', handlePause);
      audio.removeEventListener('ended', handleEnded);
    };
  }, [currentTrack, getNextTrack, startPlayback]);

  // The first ayah showing at least 60px below the sticky toolbar (a sliver of the previous one doesn't count): where mode switching and "play surah" start from.
  const currentAyahIndex = useCallback(() => {
    const barBottom = document.querySelector('.sura-sticky-nav')?.getBoundingClientRect().bottom ?? 0;
    const index = ayahRefs.current.findIndex(
      (node) => node !== null && node.getBoundingClientRect().bottom > barBottom + 60
    );
    return index >= 0 ? index : 0;
  }, []);
  const currentAyahNumber = useCallback(
    () => ayahs[currentAyahIndex()]?.number ?? null,
    [ayahs, currentAyahIndex]
  );

  // Ayah 0 (the Bismillah) reuses Al-Fatiha's recording, so it doesn't count as this surah having audio.
  const hasBanglaAudio = ayahs.some((ayah, index) => ayah.number !== '0' && Boolean(banglaFor(index).audio));

  const translationPicker = showBangla ? (
    <TranslationSelect value={translation} onChange={changeTranslation} />
  ) : null;
  const translationList = showBangla ? (
    <TranslationSelect
      variant="list"
      value={translation}
      onChange={changeTranslation}
    />
  ) : null;

  // The sidebar sticks just under the toolbar, whose height changes with the screen width.
  useEffect(() => {
    const bar = document.querySelector<HTMLElement>('.sura-sticky-nav');
    if (!bar) return;
    const update = () =>
      document.documentElement.style.setProperty('--sura-nav-h', `${bar.offsetHeight}px`);
    update();
    const observer = new ResizeObserver(update);
    observer.observe(bar);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const saveCurrentAyah = (ayahNumber: string) => {
      if (!ayahNumber || ayahNumber === lastSavedAyahRef.current) return;
      lastSavedAyahRef.current = ayahNumber;
      saveLastRead({
        suraId: sura.id,
        suraSlug: slug,
        suraNameBn: sura.nameBn,
        ayahNumber,
        mode
      });
    };

    const saveFromHash = () => {
      const ayahNumber = getAyahNumberFromAnchorId(window.location.hash.replace('#', ''));
      if (ayahNumber) {
        saveCurrentAyah(ayahNumber);
      }
    };

    saveFromHash();

    if (!window.location.hash && ayahs.length > 0) {
      saveCurrentAyah(ayahs[0].number);
    }

    window.addEventListener('hashchange', saveFromHash);

    const observer = new IntersectionObserver(
      (entries) => {
        let best: { ayahNumber: string; ratio: number } | null = null;
        for (const entry of entries) {
          if (!entry.isIntersecting) continue;
          const target = entry.target as HTMLElement;
          const ayahNumber = getAyahNumberFromAnchorId(target.id);
          if (!ayahNumber) continue;
          if (!best || entry.intersectionRatio > best.ratio) {
            best = { ayahNumber, ratio: entry.intersectionRatio };
          }
        }
        if (best) {
          saveCurrentAyah(best.ayahNumber);
        }
      },
      {
        root: null,
        rootMargin: '-45% 0px -45% 0px',
        threshold: [0, 0.25, 0.5, 0.75, 1]
      }
    );

    for (const node of ayahRefs.current) {
      if (node) observer.observe(node);
    }

    return () => {
      window.removeEventListener('hashchange', saveFromHash);
      observer.disconnect();
    };
  }, [ayahs, mode, slug, sura.id, sura.nameBn]);

  return (
    <>
      <div className="sura-sticky-nav">
        <div className="page-shell sura-nav-bar" ref={menuRef}>
          <button
            type="button"
            className="toggle sura-list-button"
            aria-label="সূরা তালিকা"
            title="সূরা তালিকা"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen((isOpen) => !isOpen)}
          >
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
              <path d="M4 6h16M4 12h16M4 18h10" />
            </svg>
          </button>
          <div className="sura-nav-title">
            <a href={`${basePath}${modeSuffix}`} className="sura-title-link">
              {toBnDigits(sura.id)}. {sura.nameBn}
            </a>
            <p className="sura-meta" style={{ margin: 0 }}>
              {sura.revelationPlace
                ? `${sura.revelationPlace === 'makki' ? 'মাক্কী' : 'মাদানী'} · `
                : ''}
              {toBnDigits(sura.ayahCount)} আয়াত
            </p>
          </div>
          <a href="/" className="toggle home-button" aria-label="হোম" title="হোম">
            <svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M3 10.5 12 3l9 7.5" />
              <path d="M5 9.5V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.5" />
            </svg>
          </a>
          <div className="sura-toolbar">
            <ModeSwitch basePath={basePath} mode={mode} currentAyah={currentAyahNumber} />
            {translationPicker && <div className="toolbar-translation">{translationPicker}</div>}
            <DisplayPopover translation={translationList} />
          </div>
          <button
            type="button"
            className="sura-menu-button"
            aria-label="সেটিংস"
            title="সেটিংস"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <GearIcon />
          </button>
          {menuOpen && (
            <div className="sura-menu-panel">
              <ControlGroup label="পড়ার ধরন">
                <ModeSwitch basePath={basePath} mode={mode} currentAyah={currentAyahNumber} />
              </ControlGroup>
              {translationList}
              <DisplaySettings />
            </div>
          )}
        </div>
      </div>

      <SuraSidebar
          currentId={sura.id}
          modeSuffix={modeSuffix}
          open={sidebarOpen}
          onClose={closeSidebar}
        />
      <main className="page-shell">
        <div className="sura-hero sura-hero-content">
          <div className="sura-heading-block">
            <p className="sura-kicker">
              <span className="sr-only">আরবি নাম </span>
              {sura.nameAr}
              {revelationLabel ? ` · ${revelationLabel}` : ''}
              {' · '}
              {toBnDigits(sura.ayahCount)} আয়াত
            </p>
            <h1 className="sura-heading">
              {toBnDigits(sura.id)}. {sura.nameBn}
            </h1>
            <p className="sura-lead">
              {modeLabel}, তাফসির ও অডিও তিলাওয়াতসহ সূরা {sura.nameBn} পড়ুন ও শুনুন
            </p>
          </div>
        </div>

        <section aria-labelledby="ayah-list-title">
          <h2 id="ayah-list-title" className="sr-only">
            সূরা {sura.nameBn} এর আয়াতসমূহ
          </h2>
          <div className="ayah-list" style={{ marginTop: 24 }}>
            {ayahs.map((ayah, index) => {
              const anchor = `ayah-${ayah.number}`;
              const label = ayah.number === '0' ? 'বিসমিল্লাহ' : `আয়াত ${toBnDigits(ayah.number)}`;
              const isPlayingAyah = currentTrack?.index === index && isAudioPlaying;
              const bangla = banglaFor(index);
              const hasBanglaAudio = Boolean(bangla.audio);
              const ayahNum = parseInt(ayah.number, 10);

              return (
                <article
                  className={`ayah-card ${isPlayingAyah ? 'ayah-card-playing' : ''}`}
                  id={anchor}
                  key={anchor}
                  ref={(node) => {
                    ayahRefs.current[index] = node;
                  }}
                >
                  <div className="ayah-top">
                    <div className="ayah-number">
                      <a href={`#${anchor}`} aria-label="Permalink">
                        {label}
                      </a>
                    </div>
                    <div className="ayah-actions">
                      {tafsirs[ayahNum] && (
                        <TafsirButton
                          onClick={() =>
                            setTafsirModal({ ayahNumber: ayah.number, text: tafsirs[ayahNum] })
                          }
                        />
                      )}
                      <BookmarkButton
                        suraId={sura.id}
                        ayahNumber={ayah.number}
                        mode={mode}
                      />
                    </div>
                  </div>
                  {showArabic && (
                    <div className="ayah-line ayah-line-arabic">
                      <AyahAudioButton
                        label="Arabic audio"
                        isActive={currentTrack?.index === index && currentTrack?.lang === 'ar'}
                        isPlaying={isAudioPlaying}
                        onToggle={() => togglePlay(index, 'ar')}
                      />
                      <div className="arabic-text">{ayah.arabic}</div>
                    </div>
                  )}
                  {showBangla && (
                    <div className="ayah-line ayah-line-bangla">
                      {hasBanglaAudio && (
                        <AyahAudioButton
                          label="Bangla audio"
                          isActive={currentTrack?.index === index && currentTrack?.lang === 'bn'}
                          isPlaying={isAudioPlaying}
                          onToggle={() => togglePlay(index, 'bn')}
                        />
                      )}
                      {bangla.text !== null ? (
                        <div className="bangla-text">
                          {renderBangla(
                            bangla.text,
                            bangla.words,
                            currentTrack?.index === index && currentTrack?.lang === 'bn'
                              ? activeWord
                              : null
                          )}
                        </div>
                      ) : (
                        <div className="bangla-text bangla-note">{bangla.note}</div>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </div>
        </section>

        <nav className="sura-pager" aria-label="সূরা নেভিগেশন">
          {previousSura ? (
            <a className="sura-pager-link prev" href={suraHref(previousSura)} rel="prev">
              <svg className="sura-pager-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M15 18l-6-6 6-6" />
              </svg>
              <span className="sura-pager-text">
                <span className="sura-pager-label">আগের সূরা</span>
                <span className="sura-pager-name">
                  {toBnDigits(previousSura.id)}. {previousSura.nameBn}
                </span>
              </span>
            </a>
          ) : (
            <span />
          )}
          {nextSura && (
            <a className="sura-pager-link next" href={suraHref(nextSura)} rel="next">
              <span className="sura-pager-text">
                <span className="sura-pager-label">পরের সূরা</span>
                <span className="sura-pager-name">
                  {toBnDigits(nextSura.id)}. {nextSura.nameBn}
                </span>
              </span>
              <svg className="sura-pager-icon" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M9 18l6-6-6-6" />
              </svg>
            </a>
          )}
        </nav>
      </main>
      <audio ref={audioRef} preload="none" />
      <TafsirModal
        isOpen={tafsirModal !== null}
        onClose={() => setTafsirModal(null)}
        suraName={sura.nameBn}
        ayahNumber={tafsirModal?.ayahNumber || ''}
        tafsirText={tafsirModal?.text || ''}
      />
    </>
  );
}
