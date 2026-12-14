/**
 * MCP のツール。どれも計算コア（calculate / compareFurusatoLimit / validateInput）をそのまま呼ぶだけで、
 * ここで税の計算はしない。外部とは通信しない。
 */
import { calculate, compareFurusatoLimit } from "../core/calculate.js";
import { currentLocale, isLocale, m, withLocale, type Locale } from "../core/messages.js";
import { InputError, validateInput } from "../core/validate.js";
import { DEFAULT_YEAR, getSources } from "../data/index.js";
import { VERSION } from "../version.js";
import { langSchema, outputSchemas, taxInputSchema, type JsonSchema } from "./schema.js";

/**
 * 結果の言語。どのツールも、省略可能な引数 `lang`（"ja" | "en"、既定 "ja"）で決める。
 * 変わるのは文面（注記・注意・免責・前提・出典の題名・入力エラー・申告書の欄の英語の呼び名）だけで、数字は 1 つも変わらない。
 */

/** 計算の前提（どの結果にも付ける） */
const ASSUMPTIONS_JA: readonly string[] = [
  "入力はすべて、年末までの年間の見込み額として扱う。社会保険料は入力された額をそのまま控除する。",
  "令和8年分（2026年分）の所得税・復興特別所得税と、令和9年度の住民税を計算する。",
  "住民税は標準税率（所得割 10%、均等割と森林環境税で 5,000 円）で計算する。",
  "ふるさと納税の上限の目安は、確定申告をする前提で、自己負担がおおむね 2,000 円で済む寄附額（1,000 円未満切り捨て）。",
  "iDeCo の年間の限度額は、指定がなければ、給与収入がなければ月額 68,000 円、あれば企業年金のない会社員の月額 23,000 円とする。",
  "各策の軽減額は、その策だけを実行した場合の額。まとめて実行した場合（combined）は、足し算ではなく計算し直した額。",
  "医療費控除は、通常の控除とセルフメディケーション税制のうち、税額が少なくなるほうで計算する（併用はできない）。",
  "確定申告書の欄の対応（filing）は、国税庁が公開している令和8年分の確定申告書（案）の第一表・第二表の欄の番号に当てはめたもの。源泉徴収税額・予定納税額・税額控除は含めない。",
];

const ASSUMPTIONS_EN: readonly string[] = [
  "Every input is treated as a projected amount for the whole year, up to December 31. Social insurance premiums are deducted as entered.",
  "The figures are income tax and special income tax for reconstruction for tax year 2026 (Reiwa 8), and resident tax for fiscal 2027.",
  "Resident tax uses the standard rates: 10% for the income-based part, and ¥5,000 for the per-person part plus the forest environment tax.",
  "The furusato nozei limit assumes you file a final tax return (kakutei shinkoku). It is the donation amount at which the out-of-pocket cost stays at about ¥2,000, rounded down to ¥1,000.",
  "Unless given, the annual iDeCo limit is ¥68,000 a month for people with no salary, and ¥23,000 a month (an employee whose company has no corporate pension) for people with a salary.",
  "The saving shown for each measure is for that measure done on its own. The combined plan (combined) is recomputed with everything together, not added up.",
  "The deduction for medical expenses uses whichever of the regular deduction and the self-medication tax system leaves less tax (they cannot be combined).",
  "The tax return boxes (filing) follow the box numbers on pages 1 and 2 of the draft final return for tax year 2026 published by the National Tax Agency. Withheld tax, prepaid tax and tax credits are not included.",
];

/** 計算していないもの */
const NOT_CALCULATED_JA: readonly string[] = [
  "国民健康保険料の全体額",
  "個人事業税",
  "消費税",
  "住民税の均等割の非課税判定（基準が自治体によって異なる）",
  "分離課税の所得（株式・不動産の譲渡など）",
  "住宅ローン控除などの税額控除",
  "加入資格や要件の判定（小規模企業共済に加入できるか、青色申告の要件を満たすか、扶養親族に当たるか）",
];

const NOT_CALCULATED_EN: readonly string[] = [
  "The full National Health Insurance premium",
  "Enterprise tax on individuals (kojin jigyo zei)",
  "Consumption tax",
  "Whether the per-person part of resident tax is waived (the threshold differs by municipality)",
  "Separately taxed income (sales of shares or real estate, for example)",
  "Tax credits such as the housing loan credit",
  "Eligibility and requirements (whether you can join Small Business Mutual Aid, meet the conditions for a blue return, or whether someone counts as a dependent)",
];

export const ASSUMPTIONS: Readonly<Record<Locale, readonly string[]>> = { ja: ASSUMPTIONS_JA, en: ASSUMPTIONS_EN };
export const NOT_CALCULATED: Readonly<Record<Locale, readonly string[]>> = { ja: NOT_CALCULATED_JA, en: NOT_CALCULATED_EN };

/** どの結果にも付ける: 概算である旨・前提・計算していないもの・出典。locale を省くと、いまの言語（既定は日本語） */
export function meta(year: number = DEFAULT_YEAR, locale: Locale = currentLocale()): Record<string, unknown> {
  return {
    engine: { name: "setsuzei", version: VERSION },
    taxYear: year,
    estimate: true,
    disclaimer: withLocale(locale, () => m().disclaimer),
    assumptions: ASSUMPTIONS[locale],
    notCalculated: NOT_CALCULATED[locale],
    sources: getSources(year, locale),
  };
}

/** 引数から `lang` を取り出し、残りを、その言語で fn に渡す（計算コアの入力に `lang` という項目はないので、ここで外す） */
function inLanguage(args: Record<string, unknown>, fn: (rest: Record<string, unknown>) => Record<string, unknown>): Record<string, unknown> {
  const { lang, ...rest } = args;
  if (lang === undefined) return fn(rest);
  if (!isLocale(lang)) throw new InputError([m().langInvalid(lang)]);
  return withLocale(lang, () => fn(rest));
}

export interface Tool {
  readonly name: string;
  readonly title: string;
  readonly description: string;
  readonly inputSchema: JsonSchema;
  readonly outputSchema: JsonSchema;
  /** 入力の誤り（InputError）は、呼び出し側がツールの実行エラーにする */
  readonly run: (args: Record<string, unknown>) => Record<string, unknown>;
}

const COMMON =
  " Amounts are annual, in whole Japanese yen. Pass the user's own projected figures; do not invent missing ones (omitted fields count as 0). " +
  "The numbers come from a tested calculation engine whose rates and thresholds are cited from primary sources; do not recompute or adjust them yourself. " +
  "Results are estimates: always pass on `meta.disclaimer`. " +
  'Text in the result (notes, warnings, disclaimer, assumptions, source titles, input errors) is in Japanese by default: pass `lang: "en"` when the user reads English, and it comes back in English with the same numbers. ' +
  "Runs locally and sends nothing over the network.";

/** 計算のツールの入力: 税の入力（taxInputSchema）に、結果の言語 lang を足したもの */
const taxInputWithLang: JsonSchema = { ...taxInputSchema, properties: { ...(taxInputSchema["properties"] as Record<string, JsonSchema>), lang: langSchema } };

export const TOOLS: readonly Tool[] = [
  {
    name: "estimate_tax_savings",
    title: "Estimate Japanese income/resident tax and year-end savings",
    description:
      "Estimate a freelancer's or side-job worker's Japanese income tax (tax year 2026 / Reiwa 8) and resident tax, and how much each year-end measure would still reduce them: " +
      "furusato nozei (hometown tax donation) limit, iDeCo, Small Business Mutual Aid (小規模企業共済), and the blue-return special deduction (青色申告特別控除). " +
      "Returns the current tax, each measure's limit / remaining room / tax reduction, and a combined plan with the extra payment and the reduction recomputed together. " +
      "It also handles the medical expense deduction (compared with the self-medication tax system) and the life insurance premium deduction, and returns `filing`: which box of the final tax return (確定申告書, pages 1 and 2, tax year 2026 draft form) each figure goes in. Use it for filing-season questions such as where to write an amount." +
      COMMON,
    inputSchema: taxInputWithLang,
    outputSchema: outputSchemas.estimate,
    run: (args) =>
      inLanguage(args, (input) => {
        const result = calculate(validateInput(input));
        return { result, meta: meta(result.year) };
      }),
  },
  {
    name: "furusato_nozei_limit",
    title: "Furusato nozei (hometown tax donation) limit",
    description:
      "Compute only the furusato nozei limit for tax year 2026: the annual donation amount at which the out-of-pocket cost stays at about 2,000 yen, " +
      "the remaining room after donations already made, and the tax reduction for donating up to the limit. " +
      "Use `estimate_tax_savings` instead when the user also asks about iDeCo, mutual aid or the blue-return deduction (contributions lower the limit)." +
      COMMON,
    inputSchema: taxInputWithLang,
    outputSchema: outputSchemas.furusato,
    run: (args) =>
      inLanguage(args, (input) => {
        const r = calculate(validateInput(input));
        const b = r.baseline;
        return {
          year: r.year,
          label: r.label,
          residentTaxLabel: r.residentTaxLabel,
          furusato: r.measures.furusato,
          baseline: {
            totalIncome: b.totalIncome,
            incomeTax: b.incomeTax.total,
            residentTax: b.residentTax.total,
            totalTax: b.totalTax,
            residentIncomeLevyExempt: b.residentTax.incomeLevyExempt,
          },
          warnings: r.warnings,
          meta: meta(r.year),
        };
      }),
  },
  {
    name: "compare_furusato_limit_with_2025",
    title: "Compare the furusato nozei limit: tax year 2025 vs 2026",
    description:
      "Compare the furusato nozei limit for the same input between tax year 2025 (Reiwa 7) and 2026 (Reiwa 8), with the intermediate values and the reason for any change. " +
      "The 2026 increase of the income-tax basic deduction lowers the limit for some income bands and leaves most unchanged. " +
      "Only supports a spouse with zero income (the spouse income requirement differs between the two years)." +
      COMMON,
    inputSchema: taxInputWithLang,
    outputSchema: outputSchemas.comparison,
    run: (args) =>
      inLanguage(args, (raw) => {
        const input = validateInput(raw);
        return { comparison: compareFurusatoLimit(input), meta: meta(input.year ?? DEFAULT_YEAR) };
      }),
  },
  {
    name: "validate_tax_input",
    title: "Validate an input without calculating",
    description:
      "Check an input object for `estimate_tax_savings` without returning tax figures: unknown fields, non-integer or negative amounts, unsupported values. " +
      "Returns `valid`, the list of problems (prefixed with the field name), and the normalized input with defaults filled in (it can be passed to the other tools as is)." +
      COMMON,
    inputSchema: {
      type: "object",
      description: "The input object to check. Any shape is accepted; problems are reported in the result. `lang` is not part of the input: it only sets the language of the reply.",
      properties: { lang: langSchema },
      additionalProperties: true,
    },
    outputSchema: outputSchemas.validation,
    run: (all) =>
      inLanguage(all, (args) => {
        try {
          const input = validateInput(args);
          // 既定値を埋めた入力。試算の条件（限度額・追加額・国保の料率）は、指定されたものをそのまま残す
          // （落とすと、この値を計算のツールに渡したときに、利用者の条件が変わってしまう）
          // 配偶者がいないときは、項目ごと省く（入力のスキーマでは、配偶者は「省くか、オブジェクト」）
          const { spouse, ...filled } = calculate(input).input;
          const normalized = {
            ...filled,
            ...(spouse ? { spouse } : {}),
            ...(input.idecoAnnualLimit !== undefined ? { idecoAnnualLimit: input.idecoAnnualLimit } : {}),
            ...(input.idecoAdditional !== undefined ? { idecoAdditional: input.idecoAdditional } : {}),
            ...(input.kyosaiAdditional !== undefined ? { kyosaiAdditional: input.kyosaiAdditional } : {}),
            ...(input.nhiIncomeRatePercent !== undefined ? { nhiIncomeRatePercent: input.nhiIncomeRatePercent } : {}),
          };
          return { valid: true, issues: [], normalized, meta: meta(input.year ?? DEFAULT_YEAR) };
        } catch (error) {
          if (error instanceof InputError) return { valid: false, issues: [...error.issues], normalized: null, meta: meta() };
          if (error instanceof RangeError) return { valid: false, issues: [error.message], normalized: null, meta: meta() };
          throw error;
        }
      }),
  },
  {
    name: "list_tax_sources",
    title: "List the primary sources behind the numbers",
    description:
      "List the primary sources (National Tax Agency tax answers, ministry pages, statutes on e-Gov, scheme operators) that every rate, deduction and threshold in the engine was checked against, for tax year 2026. " +
      'Use it to cite where a figure comes from. The sources are Japanese pages; titles are in Japanese by default, and `lang: "en"` returns English titles for the same URLs. Runs locally and sends nothing over the network.',
    inputSchema: {
      type: "object",
      properties: { year: { type: "integer", enum: [2026], description: "Tax year. Only 2026 is supported." }, lang: langSchema },
      additionalProperties: false,
    },
    outputSchema: outputSchemas.sources,
    run: (all) =>
      inLanguage(all, (args) => {
        const year = args["year"] === undefined ? DEFAULT_YEAR : args["year"];
        if (typeof year !== "number") throw new InputError([m().yearInteger]);
        return { year, sources: getSources(year, currentLocale()), meta: meta(year) };
      }),
  },
];
