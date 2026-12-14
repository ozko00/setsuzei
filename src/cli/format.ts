import { CORE_MESSAGES, type Locale } from "../core/messages.js";
import type { CombinedMeasure, Saving, SetsuzeiResult } from "../core/types.js";
import { cliMessages, type CliMessages } from "./messages.js";

export { GLOSSARY, GLOSSARY_EN } from "./messages.js";

/** 端末上の表示幅（全角 = 2）。 */
function width(text: string): number {
  let w = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) ?? 0;
    const wide =
      (code >= 0x1100 && code <= 0x115f) ||
      (code >= 0x2e80 && code <= 0xa4cf) ||
      (code >= 0xac00 && code <= 0xd7a3) ||
      (code >= 0xf900 && code <= 0xfaff) ||
      (code >= 0xfe30 && code <= 0xfe4f) ||
      (code >= 0xff00 && code <= 0xff60) ||
      (code >= 0xffe0 && code <= 0xffe6);
    w += wide ? 2 : 1;
  }
  return w;
}

const padEnd = (text: string, w: number): string => text + " ".repeat(Math.max(0, w - width(text)));
const padStart = (text: string, w: number): string => " ".repeat(Math.max(0, w - width(text))) + text;

/** 1 列目は左寄せ、2 列目以降は右寄せの表。 */
function table(rows: readonly (readonly string[])[], indent = "  "): string[] {
  const columns = Math.max(...rows.map((r) => r.length));
  const widths = Array.from({ length: columns }, (_, i) => Math.max(...rows.map((r) => width(r[i] ?? ""))));
  return rows.map((row) =>
    (
      indent +
      row.map((cell, i) => (i === 0 ? padEnd(cell, widths[i] ?? 0) : padStart(cell, widths[i] ?? 0))).join("  ")
    ).trimEnd(),
  );
}

/** まとめて実行した場合に含まれる策の名前（「ふるさと納税 + 小規模企業共済」）。 */
export function combinedParts(c: CombinedMeasure, locale: Locale = "ja"): string[] {
  const t = cliMessages(locale);
  return [
    ...(c.furusatoAdditional > 0 ? [t.furusato] : []),
    ...(c.kyosaiAdditional > 0 ? [t.kyosai] : []),
    ...(c.idecoAdditional > 0 ? [t.ideco] : []),
  ];
}

/**
 * 人が読むための出力を組み立てる。
 * locale は、表の見出しや行の名前の言語（既定は日本語）。結果の注記（notes・warnings）の言語は、計算したときの言語
 * （`calculate(input, { locale })`）で決まるので、同じ言語で計算した結果を渡す。数字は言語で変わらない。
 */
export function formatResult(r: SetsuzeiResult, version: string, options: { filing?: boolean; locale?: Locale } = {}): string {
  const locale = options.locale ?? "ja";
  const t: CliMessages = cliMessages(locale);
  const yen = t.yen;
  const b = r.baseline;
  const m = r.measures;
  const out: string[] = [];
  const savingCells = (s: Saving): string[] => [yen(s.total), yen(s.incomeTax), yen(s.residentTax)];
  const bullet = (notes: readonly string[]): string[] => notes.map((n) => `    ${t.bullet}${n}`);
  const note = (text: string): string => `  ${t.noteMark}${text}`;
  const combinedSection = (title: string, c: CombinedMeasure): string[] => {
    const lines = [t.h2(t.withParts(title, combinedParts(c, locale)))];
    const parts: string[][] = [];
    if (c.furusatoAdditional > 0) parts.push([t.furusatoExtra, yen(c.furusatoAdditional)]);
    if (c.kyosaiAdditional > 0) parts.push([t.kyosaiExtra, yen(c.kyosaiAdditional)]);
    if (c.idecoAdditional > 0) parts.push([t.idecoExtra, yen(c.idecoAdditional)]);
    parts.push([t.totalExtraPayment, yen(c.totalPayment)]);
    parts.push([t.totalSaving, yen(c.saving.total)]);
    if (c.furusatoAdditional > 0) {
      parts.push([t.fromContributions, yen(c.savingFromContributions.total)]);
      parts.push([t.fromFurusato, yen(c.savingFromFurusato.total)]);
    }
    parts.push([t.ofIncomeTax, yen(c.saving.incomeTax)]);
    parts.push([t.ofResidentTax, yen(c.saving.residentTax)]);
    parts.push([t.totalTaxAfter, yen(c.totalTax)]);
    lines.push(...table(parts, "    "));
    lines.push(...bullet(c.notes));
    lines.push("");
    return lines;
  };
  const diffText = (isCurrent: boolean, diff: number): string => (isCurrent ? t.current : diff >= 0 ? t.less(diff) : t.more(-diff));

  out.push(t.title(version, r.label, r.year));
  out.push("");
  out.push(t.h1(t.baseline));
  const income: string[][] = [];
  if (r.input.salaryRevenue > 0) income.push([t.salaryIncome(b.incomeAdjustment), yen(b.salaryIncome)]);
  if (r.input.businessRevenue > 0 || r.input.businessExpenses > 0) {
    income.push([t.businessIncome(r.input.businessIncomeType === "business", b.blueDeductionApplied), yen(b.businessIncome)]);
  }
  income.push([t.totalIncome, yen(b.totalIncome)]);
  income.push([t.taxableIncome(b.incomeTax.marginalRatePercent), yen(b.incomeTax.taxableIncome)]);
  income.push([t.incomeTaxLine, yen(b.incomeTax.total)]);
  income.push([t.residentTaxLine(r.residentTaxLabel), yen(b.residentTax.total)]);
  income.push([t.totalTax, yen(b.totalTax)]);
  out.push(...table(income));
  out.push("");

  out.push(t.h1(t.measures));
  const rows: string[][] = [[...t.measureColumns]];
  const f = m.furusato;
  const idecoIncluded = m.combined.includesIdeco;
  if (f.remaining > 0 && f.saving.total > 0) rows.push([t.furusato, yen(f.remaining), ...savingCells(f.saving)]);
  if (m.kyosai.applicable && m.kyosai.additional > 0) {
    rows.push([t.kyosai, yen(m.kyosai.additional), ...savingCells(m.kyosai.saving)]);
  }
  if (m.ideco.applicable && m.ideco.additional > 0) {
    rows.push([idecoIncluded ? t.ideco : t.idecoIfPossible, yen(m.ideco.additional), ...savingCells(m.ideco.saving)]);
  }
  if (rows.length > 1) {
    out.push(...table(rows));
    out.push(note(t.eachAlone));
    if (f.remaining > 0 && f.saving.total > 0) out.push(note(t.furusatoExchange));
    if (m.ideco.applicable && m.ideco.additional > 0) out.push(note(idecoIncluded ? t.idecoLockAsk : t.idecoLockOnce));
  } else {
    out.push(`  ${t.nothingToDo}`);
  }
  out.push("");

  const c = m.combined;
  // 上の表に、まとめの対象になる行が 2 つ以上あるときは、足し算されないようにまとめを必ず出す
  const planRows = rows.length - 1 - (m.ideco.applicable && m.ideco.additional > 0 && !idecoIncluded ? 1 : 0);
  const showCombined = c.totalPayment > 0 && (combinedParts(c).length >= 2 || planRows >= 2);
  if (showCombined) out.push(...combinedSection(t.combinedAll, c));
  const withIdeco = m.combinedWithIdeco;
  if (withIdeco && (combinedParts(withIdeco).length >= 2 || planRows >= 1)) {
    out.push(...combinedSection(t.combinedIfIdeco, withIdeco));
  } else if (!showCombined && !idecoIncluded && m.ideco.additional > 0 && c.totalPayment > 0) {
    // まとめの欄を出さないときも、iDeCo を合計に含めていない理由は伝える（その注記は、計算コアの文面と同じもの）
    const excluded: readonly string[] = [CORE_MESSAGES.ja.combinedIdecoExcluded, CORE_MESSAGES.en.combinedIdecoExcluded];
    out.push(...c.notes.filter((n) => excluded.includes(n)).map((n) => `  ${t.bullet}${n}`));
    out.push("");
  }

  out.push(t.h2(t.furusato));
  if (f.limit > 0) {
    out.push(
      ...table(
        [
          [t.furusatoLimitYear, yen(f.limit)],
          [t.donated, yen(f.paid)],
          [t.furusatoRemaining, yen(f.remaining)],
          [t.furusatoSavingRest, yen(f.saving.total)],
          [t.furusatoOutOfPocket, yen(f.outOfPocket)],
          ...(f.limitAfterOtherMeasures !== f.limit ? [[t.furusatoLimitAfter, yen(f.limitAfterOtherMeasures)]] : []),
        ],
        "    ",
      ),
    );
  }
  out.push(...bullet(f.notes));
  out.push("");

  for (const [name, k] of [
    [t.idecoTitle, m.ideco],
    [t.kyosai, m.kyosai],
  ] as const) {
    out.push(t.h2(name));
    if (k.applicable) {
      out.push(
        ...table(
          [
            [t.annualLimit, yen(k.annualLimit)],
            [t.paid, yen(k.paid)],
            [t.remaining, yen(k.remaining)],
            [t.additionalTried, yen(k.additional)],
            [t.savingThen, yen(k.saving.total)],
          ],
          "    ",
        ),
      );
    }
    out.push(...bullet(k.notes));
    out.push("");
  }

  out.push(t.h2(t.blueTitle));
  if (m.blueReturn.applicable) {
    const blueRows: string[][] = [[...t.blueColumns]];
    for (const o of m.blueReturn.options) blueRows.push([t.blueLabel[o.level], yen(o.totalTax), diffText(o.current, o.savingVsCurrent.total)]);
    out.push(...table(blueRows, "    "));
  }
  out.push(...bullet(m.blueReturn.notes));
  out.push("");

  const nhi = m.nationalHealthInsurance;
  if (nhi) {
    out.push(t.h2(t.nhiTitle(nhi.ratePercent)));
    out.push(
      ...table(
        [
          [t.nhiBase, yen(nhi.baseIncome)],
          [t.nhiLevy, yen(nhi.incomeLevy)],
        ],
        "    ",
      ),
    );
    if (nhi.blueReturnOptions.length > 0) {
      const nhiRows: string[][] = [[...t.nhiColumns]];
      for (const o of nhi.blueReturnOptions) nhiRows.push([t.blueLabel[o.level], yen(o.incomeLevy), diffText(o.current, o.reductionVsCurrent)]);
      out.push(...table(nhiRows, "    "));
    }
    out.push(...bullet(nhi.notes));
    out.push("");
  }

  const med = r.deductionDetails.medical;
  if (med.applicable) {
    out.push(t.h2(t.medTitle));
    const medRows: string[][] = [[...t.medColumns]];
    if (med.normal.netExpenses > 0) {
      medRows.push([`${t.medNormal}${med.method === "normal" ? t.medUsed : ""}`, yen(med.normal.deduction), yen(med.normal.totalTax)]);
    }
    if (med.selfMedication.expenses > 0) {
      medRows.push([`${t.medSelf}${med.method === "selfMedication" ? t.medUsed : ""}`, yen(med.selfMedication.deduction), yen(med.selfMedication.totalTax)]);
    }
    out.push(...table(medRows, "    "));
    out.push(...table([[t.medSaving, yen(med.saving.total)]], "    "));
    out.push(...bullet(med.notes));
    out.push("");
  }
  const life = r.deductionDetails.lifeInsurance;
  if (life.applicable) {
    out.push(t.h2(t.lifeTitle));
    out.push(
      ...table(
        [
          [...t.lifeColumns],
          [t.lifeLife, yen(life.incomeTax.life), yen(life.residentTax.life)],
          [t.lifeCare, yen(life.incomeTax.medicalCare), yen(life.residentTax.medicalCare)],
          [t.lifePension, yen(life.incomeTax.pension), yen(life.residentTax.pension)],
          [t.lifeTotal, yen(life.incomeTax.total), yen(life.residentTax.total)],
          [t.lifeSaving, yen(life.saving.total), ""],
        ],
        "    ",
      ),
    );
    out.push(...bullet(life.notes));
    out.push("");
  }

  if (options.filing) {
    const g = r.filing;
    out.push(t.h1(t.filingTitle(g.form)));
    for (const sheet of ["first", "second", "resident", "blue"] as const) {
      const entries = g.entries.filter((e) => e.sheet === sheet);
      if (entries.length === 0) continue;
      out.push(t.h2(t.filingSheet[sheet]));
      // 欄の番号・名前と金額の行のすぐ下に、その欄の説明（「区分」に 1 を書く、など）を添える
      const lines = table(
        entries.map((e) => [`${e.field ? `${e.field} ` : ""}${e.label}`, e.amount === null ? (e.field === "㊾" ? t.filingNotCalculated : t.filingNoAmount) : yen(e.amount)]),
        "    ",
      );
      entries.forEach((e, i) => out.push(lines[i] ?? "", `        ${e.note}`));
    }
    out.push(...g.notes.map(note));
    out.push("");
  }

  if (r.warnings.length > 0) {
    out.push(t.h1(t.cautions));
    out.push(...r.warnings.map((w) => `  ${t.bullet}${w}`));
    out.push("");
  }

  out.push(t.h1(t.glossaryTitle));
  out.push(...t.glossary.map(([term, text]) => `  ${t.bullet}${term}: ${text}`));
  out.push("");

  out.push(t.h1(t.disclaimerTitle));
  out.push(`  ${r.disclaimer}`);
  out.push(`  ${t.notCalculated}`);
  out.push(`  ${t.sourcesHint}`);
  if (!options.filing) out.push(`  ${t.filingHint}`);
  return out.join("\n");
}
