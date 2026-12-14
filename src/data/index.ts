import { sourcesFurusatoComparison } from "./2025-furusato.js";
import { sources2026, taxYear2026 } from "./2026.js";
import { SOURCE_TITLES_EN } from "./sources-en.js";
import type { Source, TaxYearData } from "./types.js";

export type { IncomeTaxBracket, Source, TaxYearData, Tier } from "./types.js";

const years: ReadonlyMap<number, { data: TaxYearData; sources: readonly Source[] }> = new Map([
  // 令和 7 年分との上限の比較（compareFurusatoLimit）で根拠にした資料も、出典の一覧に含める
  [2026, { data: taxYear2026, sources: [...sources2026, ...sourcesFurusatoComparison] }],
]);

/** 既定の年分 */
export const DEFAULT_YEAR = 2026;

/** 対応している年分（西暦）の一覧 */
export function supportedYears(): number[] {
  return [...years.keys()].sort((a, b) => a - b);
}

/** 年分の税制データを返す。未対応の年分は例外。 */
export function getTaxYear(year: number = DEFAULT_YEAR): TaxYearData {
  const entry = years.get(year);
  if (!entry) {
    throw new RangeError(
      `${year} 年分には対応していません（対応している年分: ${supportedYears().join(", ")}）`,
    );
  }
  return entry.data;
}

/**
 * 年分の税制データの出典一覧を返す。
 * locale を "en" にすると、題名を英語の呼び名にする（リンク先は日本語のページなので「(Japanese only)」と添える）。URL と並び順は同じ。
 */
export function getSources(year: number = DEFAULT_YEAR, locale: "ja" | "en" = "ja"): readonly Source[] {
  getTaxYear(year);
  const sources = years.get(year)?.sources ?? [];
  if (locale !== "en") return sources;
  // 英語の呼び名がまだない出典は、日本語の題名のまま返す（抜けがないことはテストで確かめている）
  return sources.map((s) => ({ title: `${SOURCE_TITLES_EN[s.url] ?? s.title} (Japanese only)`, url: s.url }));
}
