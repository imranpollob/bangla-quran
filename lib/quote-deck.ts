import { quoteKey, type Quote } from '@/lib/quotes';

const STORAGE_KEY = 'bq-quotes-seen';

function readSeen(): string[] {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(stored)) return stored;
  } catch {}
  return [];
}

/** Deals random quotes without repeating one until every quote has been seen. */
export class QuoteDeck {
  private quotes: Promise<Quote[]> | null = null;
  private seen = new Set(readSeen());
  private last = '';

  private load(): Promise<Quote[]> {
    if (!this.quotes) {
      this.quotes = fetch('/data/quotes').then((response) => {
        if (!response.ok) throw new Error(`Quotes: ${response.status}`);
        return response.json() as Promise<Quote[]>;
      });
      // Let a failed download be tried again.
      this.quotes.catch(() => {
        this.quotes = null;
      });
    }
    return this.quotes;
  }

  async find(suraId: number, ayah: number): Promise<Quote | undefined> {
    return (await this.load()).find((quote) => quote.suraId === suraId && quote.ayah === ayah);
  }

  markSeen(quote: Quote) {
    this.last = quoteKey(quote);
    this.seen.add(this.last);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(Array.from(this.seen)));
    } catch {}
  }

  async next(): Promise<Quote> {
    const quotes = await this.load();
    let unseen = quotes.filter((quote) => !this.seen.has(quoteKey(quote)));
    if (unseen.length === 0) {
      this.seen.clear();
      // Starting over must not show the same card twice in a row.
      unseen = quotes.filter((quote) => quoteKey(quote) !== this.last);
    }
    return unseen[Math.floor(Math.random() * unseen.length)];
  }
}
