import { describe, it, expect, vi } from "vitest";
import { recentBaseYms, formatBaseYm, fetchRelatedWithFallback } from "../web/src/relatedFallback";
import type { RelatedEnvelope } from "../web/src/proxyClient";

function envelope(items: RelatedEnvelope["items"], empty: boolean): RelatedEnvelope {
  return {
    items,
    empty,
    totalCount: items.length,
    fetchedAt: 1700000000000,
    cacheHit: false,
  };
}

const sampleItems = [
  { rank: 1, name: "서울역", category: "교통시설", signguName: "용산구" },
  { rank: 2, name: "만복기사식당/[한식]", category: "음식", signguName: "종로구" },
];

describe("recentBaseYms — M-1~M-3 기준월 계산", () => {
  it("평월(2026-06-15) 기준으로 직전 3개월을 최신순 반환한다", () => {
    expect(recentBaseYms(new Date(2026, 5, 15), 3)).toEqual(["202605", "202604", "202603"]);
  });

  it("12월(2026-12-04) 기준으로 202611, 202610, 202609를 반환한다", () => {
    expect(recentBaseYms(new Date(2026, 11, 4), 3)).toEqual(["202611", "202610", "202609"]);
  });

  it("1월(2026-01-10)에 연도 경계를 넘어 전년 12, 11, 10월을 반환한다", () => {
    expect(recentBaseYms(new Date(2026, 0, 10), 3)).toEqual(["202512", "202511", "202510"]);
  });

  it("2월(2026-02-01)에 연도 경계를 포함해 202601, 202512, 202511을 반환한다", () => {
    expect(recentBaseYms(new Date(2026, 1, 1), 3)).toEqual(["202601", "202512", "202511"]);
  });

  it("말일(2026-03-31)에서도 2월 일수 넘침 없이 202602, 202601, 202512를 반환한다", () => {
    expect(recentBaseYms(new Date(2026, 2, 31), 3)).toEqual(["202602", "202601", "202512"]);
  });
});

describe("formatBaseYm — UI 표시용 기준월 포맷", () => {
  it("YYYYMM을 'YYYY년 M월'로 변환한다", () => {
    expect(formatBaseYm("202610")).toBe("2026년 10월");
    expect(formatBaseYm("202601")).toBe("2026년 1월");
  });

  it("6자리 형식이 아니면 입력을 그대로 반환한다", () => {
    expect(formatBaseYm("bad")).toBe("bad");
  });
});

describe("fetchRelatedWithFallback — 순차 월별 폴백", () => {
  const now = new Date(2026, 11, 4); // 2026-12-04

  it("M-1(202611)에 데이터가 있으면 1회만 호출하고 M-2/M-3은 호출하지 않는다", async () => {
    const fetcher = vi.fn().mockResolvedValueOnce(envelope(sampleItems, false));

    const result = await fetchRelatedWithFallback("11", "11110", fetcher, now, 3);

    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith("11", "11110", "202611");
    expect(result).toEqual({
      items: sampleItems,
      empty: false,
      baseYm: "202611",
      triedMonths: ["202611"],
    });
  });

  it("M-1이 비어 있고 M-2(202610)에 데이터가 있으면 M-2 결과를 반환하고 M-3은 호출하지 않는다", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(envelope([], true))
      .mockResolvedValueOnce(envelope(sampleItems, false));

    const result = await fetchRelatedWithFallback("11", "11110", fetcher, now, 3);

    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls.map((c) => c[2])).toEqual(["202611", "202610"]);
    expect(result).toEqual({
      items: sampleItems,
      empty: false,
      baseYm: "202610",
      triedMonths: ["202611", "202610"],
    });
  });

  it("M-1과 M-2가 비어 있고 M-3(202609)에 데이터가 있으면 M-3 결과를 반환한다", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(envelope([], true))
      .mockResolvedValueOnce(envelope([], true))
      .mockResolvedValueOnce(envelope(sampleItems, false));

    const result = await fetchRelatedWithFallback("11", "11110", fetcher, now, 3);

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.map((c) => c[2])).toEqual(["202611", "202610", "202609"]);
    expect(result).toEqual({
      items: sampleItems,
      empty: false,
      baseYm: "202609",
      triedMonths: ["202611", "202610", "202609"],
    });
  });

  it("화성시처럼 3개월 모두 비어 있으면 empty:true, baseYm:null을 반환한다", async () => {
    const fetcher = vi.fn().mockResolvedValue(envelope([], true));

    const result = await fetchRelatedWithFallback("41", "41590", fetcher, now, 3);

    expect(fetcher).toHaveBeenCalledTimes(3);
    expect(fetcher.mock.calls.map((c) => c[2])).toEqual(["202611", "202610", "202609"]);
    expect(result).toEqual({
      items: [],
      empty: true,
      baseYm: null,
      triedMonths: ["202611", "202610", "202609"],
    });
  });

  it("네트워크/프록시 오류는 삼키지 않고 그대로 전파한다", async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(envelope([], true))
      .mockRejectedValueOnce(new Error("upstream_error"));

    await expect(fetchRelatedWithFallback("11", "11110", fetcher, now, 3)).rejects.toThrow("upstream_error");
  });
});
