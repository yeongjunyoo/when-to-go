import { fetchRelatedTop5, type RelatedAttractionRow, type RelatedEnvelope } from "./proxyClient";

export type RelatedFetcher = (areaCd: string, signguCd: string, baseYm: string) => Promise<RelatedEnvelope>;

export interface RelatedFallbackResult {
  items: RelatedAttractionRow[];
  empty: boolean;
  baseYm: string | null;
  triedMonths: string[];
}

/**
 * Computes candidate YYYYMM strings in descending recency starting from M-1.
 * Anchors at day 1 to avoid month-end rollover overflow (e.g. Mar 31 - 1 month -> Feb 28/29, not Mar 3).
 */
export function recentBaseYms(now: Date = new Date(), count: number = 3): string[] {
  const months: string[] = [];
  for (let offset = 1; offset <= count; offset++) {
    const d = new Date(now.getFullYear(), now.getMonth() - offset, 1);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, "0");
    months.push(`${yyyy}${mm}`);
  }
  return months;
}

/** Formats YYYYMM (e.g. "202610") into "2026년 10월" for UI captions. */
export function formatBaseYm(baseYm: string): string {
  if (!/^\d{6}$/.test(baseYm)) return baseYm;
  const yyyy = baseYm.slice(0, 4);
  const mm = Number(baseYm.slice(4, 6));
  if (mm < 1 || mm > 12) return baseYm;
  return `${yyyy}년 ${mm}월`;
}

/**
 * Fetches top-5 related attractions with M-1 -> M-2 -> M-3 sequential fallback.
 * Monthly snapshots are published with a 1-2 month lag, so M-1 may legitimately
 * return `empty: true` across all districts before publication. Stops on the first
 * non-empty response to save API quota; propagates upstream/network errors directly.
 */
export async function fetchRelatedWithFallback(
  areaCd: string,
  signguCd: string,
  fetcher: RelatedFetcher = fetchRelatedTop5,
  now: Date = new Date(),
  maxMonths: number = 3
): Promise<RelatedFallbackResult> {
  const candidates = recentBaseYms(now, maxMonths);
  const triedMonths: string[] = [];

  for (const ym of candidates) {
    triedMonths.push(ym);
    const envelope = await fetcher(areaCd, signguCd, ym);
    if (!envelope.empty && envelope.items.length > 0) {
      return { items: envelope.items, empty: false, baseYm: ym, triedMonths };
    }
  }

  return { items: [], empty: true, baseYm: null, triedMonths };
}
