'use client';

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react';
import SiteHeader from '@/components/site-header';
import TafsirModal from '@/components/tafsir-modal';
import { getSuraById } from '@/lib/data/suras';
import {
  CARD_HEIGHT,
  CARD_WIDTH,
  drawCard,
  layoutCard,
  loadCardFont,
  quoteReference
} from '@/lib/quote-card';
import { QuoteDeck } from '@/lib/quote-deck';
import { parseQuoteKey, quoteChunkOf, quoteKey, type Quote, type QuoteTafsir } from '@/lib/quotes';

const Icon = ({ children }: { children: ReactNode }) => (
  <svg
    width="24"
    height="24"
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.8"
    strokeLinecap="round"
    strokeLinejoin="round"
    aria-hidden="true"
  >
    {children}
  </svg>
);

function readAyahParam(): string | null {
  return new URLSearchParams(window.location.search).get('ayah');
}

export default function QuotePage() {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const deckRef = useRef<QuoteDeck | null>(null);
  /** Goes up with every request, so a slow older one cannot replace a newer card. */
  const requestRef = useRef(0);
  const [quote, setQuote] = useState<Quote | null>(null);
  // Made ahead of time: browsers only allow sharing directly inside a tap.
  const [image, setImage] = useState<File | null>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState('');
  const [tafsir, setTafsir] = useState<QuoteTafsir | null>(null);

  /** Shows the ayah named by `key`, or a random one when there is none (or it has no card). */
  const show = useCallback(async (key: string | null, history: 'push' | 'replace') => {
    const request = ++requestRef.current;
    setLoading(true);
    setMessage('');
    setTafsir(null);
    try {
      deckRef.current ??= new QuoteDeck();
      const deck = deckRef.current;
      const ctx = canvasRef.current?.getContext('2d');
      if (!ctx) throw new Error('Canvas is not available');
      await loadCardFont();

      const linked = parseQuoteKey(key);
      let next = linked ? await deck.find(linked.suraId, linked.ayah) : undefined;
      let layout = next ? layoutCard(ctx, next) : null;
      while (!next || !layout) {
        next = await deck.next();
        if (request !== requestRef.current) return;
        layout = layoutCard(ctx, next);
        if (!layout) deck.markSeen(next);
      }
      if (request !== requestRef.current) return;

      const shown = next;
      drawCard(ctx, shown, layout);
      deck.markSeen(shown);
      deck.prefetch();
      setQuote(shown);
      setImage(null);
      const url = `/quotes?ayah=${quoteKey(shown)}`;
      if (history === 'push') window.history.pushState(null, '', url);
      else window.history.replaceState(null, '', url);

      canvasRef.current?.toBlob((blob) => {
        if (!blob || request !== requestRef.current) return;
        setImage(new File([blob], `quran-${quoteKey(shown)}.png`, { type: 'image/png' }));
      }, 'image/png');
    } catch {
      if (request === requestRef.current) {
        setMessage('আয়াত লোড করা যায়নি। ইন্টারনেট সংযোগ দেখে আবার চেষ্টা করুন।');
      }
    } finally {
      if (request === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    show(readAyahParam(), 'replace');
    const onPopState = () => {
      if (window.location.pathname === '/quotes') show(readAyahParam(), 'replace');
    };
    window.addEventListener('popstate', onPopState);
    return () => {
      requestRef.current += 1;
      window.removeEventListener('popstate', onPopState);
    };
  }, [show]);

  const download = () => {
    if (!image) return;
    const url = URL.createObjectURL(image);
    const link = document.createElement('a');
    link.href = url;
    link.download = image.name;
    link.click();
    window.setTimeout(() => URL.revokeObjectURL(url), 10000);
  };

  const share = async () => {
    if (!image) return;
    const data = { files: [image] };
    if (!navigator.canShare?.(data)) {
      download();
      setMessage('এই ব্রাউজারে সরাসরি শেয়ার করা যায় না, তাই ছবিটি ডাউনলোড করা হয়েছে।');
      return;
    }
    try {
      await navigator.share(data);
    } catch (error) {
      // AbortError only means the reader closed the share menu.
      if ((error as Error).name !== 'AbortError') {
        setMessage('শেয়ার করা যায়নি। ছবিটি ডাউনলোড করে শেয়ার করুন।');
      }
    }
  };

  const openTafsir = async () => {
    if (!quote) return;
    const request = requestRef.current;
    setMessage('');
    try {
      const response = await fetch(
        `/data/quote-tafsir/${quoteChunkOf(quote.suraId, quote.ayah)}`
      );
      if (!response.ok) throw new Error(`Tafsir: ${response.status}`);
      const entries = (await response.json()) as Record<string, QuoteTafsir>;
      if (request === requestRef.current) setTafsir(entries[quoteKey(quote)] ?? { tafsir: '' });
    } catch {
      if (request === requestRef.current) setMessage('তাফসির লোড করা যায়নি। আবার চেষ্টা করুন।');
    }
  };

  const closeTafsir = useCallback(() => setTafsir(null), []);

  const sura = quote ? getSuraById(quote.suraId) : undefined;
  const ayahHref = quote && sura ? `/sura/${sura.id}/${sura.slug}#ayah-${quote.ayah}` : undefined;

  return (
    <div className="quote-page">
      <div className="page-shell">
        <SiteHeader />
        <main className="quote-main">
          <h1 className="quote-title">কোরআনের বাণী</h1>
          <div className="quote-card" aria-busy={loading}>
            <canvas ref={canvasRef} width={CARD_WIDTH} height={CARD_HEIGHT} aria-hidden="true" />
            {!quote && loading && <span className="quote-loading">আয়াত লোড হচ্ছে...</span>}
            {/* The card is a picture, so screen readers get the same ayah as text. */}
            <div className="sr-only" aria-live="polite">
              {quote && (
                <>
                  <p>{quote.bangla}</p>
                  <p>{quoteReference(quote)}</p>
                </>
              )}
            </div>
          </div>

          <div className="quote-actions">
            <button type="button" className="quote-action" onClick={download} disabled={!image}>
              <Icon>
                <path d="M12 4v11" />
                <path d="M7.5 11 12 15.5 16.5 11" />
                <path d="M5 20h14" />
              </Icon>
              ডাউনলোড
            </button>
            <button type="button" className="quote-action" onClick={share} disabled={!image}>
              <Icon>
                <path d="M12 15V4" />
                <path d="M8 7.5 12 3.5l4 4" />
                <path d="M6 11H5v9h14v-9h-1" />
              </Icon>
              শেয়ার
            </button>
            <a className="quote-action" href={ayahHref} aria-disabled={!ayahHref}>
              <Icon>
                <path d="M12 6.5C10 5 7 4.5 4 5v13.5c3-.5 6 0 8 1.5 2-1.5 5-2 8-1.5V5c-3-.5-6 0-8 1.5z" />
                <path d="M12 6.5V20" />
              </Icon>
              আয়াতে যান
            </a>
            <button type="button" className="quote-action" onClick={openTafsir} disabled={!quote}>
              <Icon>
                <path d="M5 5h14" />
                <path d="M5 10h14" />
                <path d="M5 15h9" />
                <path d="M5 20h6" />
              </Icon>
              তাফসির
            </button>
          </div>

          <button
            type="button"
            className="quote-another"
            onClick={() => show(null, 'push')}
            disabled={loading}
          >
            কোরআন থেকে আরেকটি বাণী
          </button>
          <p className="quote-message" role="status">
            {message}
          </p>
        </main>
      </div>
      <TafsirModal
        isOpen={tafsir !== null}
        onClose={closeTafsir}
        suraName={sura?.nameBn ?? ''}
        ayahNumber={quote ? String(quote.ayah) : ''}
        tafsirText={tafsir?.tafsir || '<p>এই আয়াতের তাফসির পাওয়া যায়নি।</p>'}
        intro={
          tafsir && quote ? (
            <div className="quote-context">
              {tafsir.previous && <p className="quote-context-near">{tafsir.previous}</p>}
              <p>{quote.bangla}</p>
              {tafsir.next && <p className="quote-context-near">{tafsir.next}</p>}
            </div>
          ) : undefined
        }
      />
    </div>
  );
}
