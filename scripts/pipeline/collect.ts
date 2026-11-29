// Feed collection with per-source error capture and injectable fetch.

import type { RawFeedItem, SourceFetchResult, SourceSpec } from "../../shared/types.ts";
import { parseFeed } from "./feeds.ts";
import { XmlParseError } from "./xml.ts";
import { nowIsoInstant } from "./normalize.ts";

export type FetchLike = (url: string, init?: RequestInit) => Promise<Response>;

export const USER_AGENT =
  "Mozilla/5.0 (compatible; OpenScienceMonitor/0.1; +https://github.com/qtan-tran/open-science-monitor)";

const FEED_HEADERS: Record<string, string> = {
  "user-agent": USER_AGENT,
  accept: "application/rss+xml, application/atom+xml, application/xml, text/xml, */*",
};

export class FeedFetchError extends Error {
  readonly sourceId: string;

  constructor(sourceId: string, message: string) {
    super(message);
    this.name = "FeedFetchError";
    this.sourceId = sourceId;
  }
}

// Some sites' WAFs reject the monitor UA from cloud IPs (the GitHub Actions
// runner saw HTTP 403/415 from anr/ardc/oaspa while the same requests succeed
// from elsewhere), so retry once with plain browser headers before recording
// a failure.
const BROWSER_HEADERS: Record<string, string> = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) Gecko/20100101 Firefox/133.0",
  accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
};
const RETRYABLE_STATUSES = new Set([401, 403, 415, 429, 503]);

async function fetchFeedResponse(
  fetchFn: FetchLike,
  url: string,
  headers: Record<string, string>,
  timeoutMs: number,
): Promise<Response> {
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    return await fetchFn(url, { signal: ctl.signal, redirect: "follow", headers });
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Collect one source feed. Never throws for per-source problems: failures
 * are returned in the result record so the run report can list them.
 */
export async function collectSource(
  source: SourceSpec,
  fetchFn: FetchLike = defaultFetch,
  timeoutMs = 20000,
): Promise<SourceFetchResult> {
  const base: SourceFetchResult = {
    id: source.id,
    ok: false,
    items: [],
  };
  if (!source.feed) {
    return { ...base, error: "no feed URL configured" };
  }
  try {
    let res = await fetchFeedResponse(fetchFn, source.feed, FEED_HEADERS, timeoutMs);
    if (!res.ok && RETRYABLE_STATUSES.has(res.status)) {
      res = await fetchFeedResponse(fetchFn, source.feed, BROWSER_HEADERS, timeoutMs);
    }
    if (!res.ok) {
      return { ...base, error: `HTTP ${res.status} ${res.statusText}`.trim() };
    }
    const body = await res.text();
    if (!body.includes("<")) {
      return { ...base, error: "response is not XML" };
    }
    const items = parseFeed(body, source.id, nowIsoInstant());
    return { id: source.id, ok: true, items };
  } catch (e) {
    if (e instanceof XmlParseError) {
      return { ...base, error: `malformed XML: ${e.message}` };
    }
    const msg = e instanceof Error ? e.message : String(e);
    return { ...base, error: `${e instanceof Error && e.name === "AbortError" ? "timeout" : "network"}: ${msg}` };
  }
}

/** Collect all feed sources concurrently (bounded). */
export async function collectAll(
  sources: SourceSpec[],
  fetchFn: FetchLike = defaultFetch,
  concurrency = 6,
): Promise<SourceFetchResult[]> {
  const feeds = sources.filter((s) => s.enabled && s.method !== "page");
  const out: SourceFetchResult[] = [];
  let cursor = 0;
  async function worker(): Promise<void> {
    while (cursor < feeds.length) {
      const s = feeds[cursor++]!;
      out.push(await collectSource(s, fetchFn));
    }
  }
  await Promise.all(Array.from({ length: Math.min(concurrency, feeds.length) }, worker));
  return out;
}

function defaultFetch(url: string, init?: RequestInit): Promise<Response> {
  return fetch(url, init);
}

export type { RawFeedItem };
