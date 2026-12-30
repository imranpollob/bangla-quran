import { QUOTE_CHUNK_COUNT, quoteChunkOf, quoteKey, type Quote } from '@/lib/quotes';

const STORAGE_KEY = 'bq-quotes-seen';

interface Seen {
  keys: string[];
  /** Chunks with nothing new left, so they are not downloaded again. */
  finishedChunks: number[];
}

function readSeen(): Seen {
  try {
    const stored = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? 'null');
    if (Array.isArray(stored?.keys) && Array.isArray(stored?.finishedChunks)) return stored;
  } catch {}
  return { keys: [], finishedChunks: [] };
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];
  for (let i = result.length - 1; i > 0; i -= 1) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

/** Deals random quotes without repeating one until every quote has been seen. */
export class QuoteDeck {
  private chunks = new Map<number, Promise<Quote[]>>();
  private seen = readSeen();
  private seenKeys = new Set(this.seen.keys);
  private queue: Quote[] = [];
  private upcoming: number | null = null;

  private fetchChunk(chunk: number): Promise<Quote[]> {
    let request = this.chunks.get(chunk);
    if (!request) {
      request = fetch(`/data/quotes/${chunk}`).then((response) => {
        if (!response.ok) throw new Error(`Quotes ${chunk}: ${response.status}`);
        return response.json() as Promise<Quote[]>;
      });
      // Let a failed download be tried again.
      request.catch(() => this.chunks.delete(chunk));
      this.chunks.set(chunk, request);
    }
    return request;
  }

  private save() {
    this.seen.keys = Array.from(this.seenKeys);
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(this.seen));
    } catch {}
  }

  private pickChunk(): number {
    if (this.seen.finishedChunks.length >= QUOTE_CHUNK_COUNT) {
      this.seenKeys.clear();
      this.seen.finishedChunks = [];
    }
    const open: number[] = [];
    for (let chunk = 0; chunk < QUOTE_CHUNK_COUNT; chunk += 1) {
      if (!this.seen.finishedChunks.includes(chunk)) open.push(chunk);
    }
    return open[Math.floor(Math.random() * open.length)];
  }

  async find(suraId: number, ayah: number): Promise<Quote | undefined> {
    const quotes = await this.fetchChunk(quoteChunkOf(suraId, ayah));
    return quotes.find((quote) => quote.suraId === suraId && quote.ayah === ayah);
  }

  markSeen(quote: Quote) {
    this.seenKeys.add(quoteKey(quote));
    this.save();
  }

  async next(): Promise<Quote> {
    for (;;) {
      while (this.queue.length > 0) {
        const quote = this.queue.pop()!;
        // It may have been opened from a link since the queue was filled.
        if (!this.seenKeys.has(quoteKey(quote))) return quote;
      }
      const chunk = this.upcoming ?? this.pickChunk();
      const quotes = await this.fetchChunk(chunk);
      this.upcoming = null;
      this.queue = shuffle(quotes.filter((quote) => !this.seenKeys.has(quoteKey(quote))));
      if (this.queue.length === 0 && !this.seen.finishedChunks.includes(chunk)) {
        this.seen.finishedChunks.push(chunk);
        this.save();
      }
    }
  }

  /** Downloads the next file early, so running out of quotes never causes a wait. */
  prefetch() {
    if (this.queue.length > 5 || this.upcoming !== null) return;
    this.upcoming = this.pickChunk();
    this.fetchChunk(this.upcoming).catch(() => {});
  }
}
