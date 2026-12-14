/**
 * CLI が端末に出す文面（表の見出し・行の名前・ヘルプ・エラー・対話の質問）。日本語と英語を持つ。
 *
 * - 既定は日本語。英語にするのは `--lang en` を付けたときだけ。数字は言語で変わらない（テストで確かめる）。
 * - 日本語の文面は、`--lang` を足す前の出力と 1 文字も変えない（test/snapshots/ja-output.json と比べている）。
 * - 英語の用語は、ブラウザ版の英語（web/messages.ts）と /en/ の説明ページの言い方に合わせる。
 *   金額は円のまま（¥）。日本語の制度の名前は、英語圏の利用者がふだん使う言い方（furusato nozei、iDeCo、resident tax）にする。
 */
import type { Locale } from "../core/messages.js";

const yenJa = (n: number): string => `${n.toLocaleString("ja-JP")} 円`;
const yenEn = (n: number): string => `¥${n.toLocaleString("en-US")}`;

type Blue = "none" | "10" | "55" | "65";
type Sheet = "first" | "second" | "resident" | "blue";

/** 結果に出てくることばの短い説明（CLI とブラウザ版の両方で出す） */
export const GLOSSARY: readonly (readonly [string, string])[] = [
  ["所得", "収入から、経費（給与の場合は給与所得控除）を引いた額。合計所得金額は、その合計"],
  ["控除", "税金を計算する前に、所得から引けるもの（社会保険料、掛金、家族の分など）"],
  ["課税所得", "所得から控除を引いた残り。この額に税率を掛けて所得税を計算する"],
  ["住民税の所得割・均等割", "住民税のうち、所得に応じてかかる部分が所得割、所得にかかわらず定額でかかる部分が均等割"],
  ["事業所得・雑所得", "開業して続けている仕事の所得が事業所得。それに当たらない副業などの所得が雑所得（青色申告特別控除は使えない）"],
];

/** 同じ説明の英語版。日本の税の制度を知らない人向けに、項目を足している */
export const GLOSSARY_EN: readonly (readonly [string, string])[] = [
  ["Income (shotoku)", "Revenue minus expenses. For a salary, pay minus the employment income deduction. “Total income” is the sum of these"],
  ["Deductions and exemptions (kojo)", "Amounts taken off your income before tax is worked out: social insurance premiums, pension contributions, family members and so on"],
  ["Taxable income", "Income minus deductions. Income tax is this amount times the rate for its bracket (5% to 45%)"],
  [
    "Resident tax (juminzei)",
    "Local tax paid to your city and prefecture, billed from the following June. NTA's English guide calls it “inhabitant tax”. The income-based part is 10% of taxable income; the per-person part is a flat amount of about ¥5,000",
  ],
  [
    "Business income and miscellaneous income",
    "Income from work you run as an ongoing business (with an opening notice filed and books kept) is business income (jigyo shotoku). Side income that does not amount to that is miscellaneous income (zatsu shotoku), which cannot use the blue-return deduction",
  ],
  ["Final tax return (kakutei shinkoku)", "The yearly income tax return, filed between February 16 and March 15 of the following year at the tax office or online with e-Tax"],
  ["Blue return (aoiro shinkoku)", "A return type for business owners who keep proper books, approved in advance by the tax office. It gives a special deduction of up to ¥650,000. Everyone else files a “white return”"],
];

const ja = {
  yen: yenJa,

  // --- 表の組み立て ---
  title: (version: string, label: string, year: number): string => `setsuzei ${version} ｜ ${label}（${year}年分）の概算`,
  h1: (text: string): string => `■ ${text}`,
  h2: (text: string): string => `  ◆ ${text}`,
  bullet: "・",
  noteMark: "※ ",
  withParts: (title: string, parts: readonly string[]): string => `${title}（${parts.join(" + ")}）`,

  // --- 現状の見込み ---
  baseline: "現状の見込み",
  salaryIncome: (adjustment: number): string => `給与所得${adjustment > 0 ? `（所得金額調整控除 ${yenJa(adjustment)}を控除後）` : ""}`,
  businessIncome: (business: boolean, blue: number): string =>
    `${business ? "事業所得" : "雑所得"}${blue > 0 ? `（青色申告特別控除 ${yenJa(blue)}を控除後）` : ""}`,
  totalIncome: "合計所得金額",
  taxableIncome: (rate: number): string => `所得税の課税所得（税率 ${rate}%）`,
  incomeTaxLine: "所得税 + 復興特別所得税",
  residentTaxLine: (label: string): string => `住民税（${label}・均等割と森林環境税を含む）`,
  totalTax: "税額の合計",

  // --- 年末までにできること ---
  measures: "年末までにできることと、支払う額・減る税額の目安",
  measureColumns: ["", "追加で支払う額", "減る税額", "うち所得税", "うち住民税"] as readonly string[],
  furusato: "ふるさと納税",
  kyosai: "小規模企業共済",
  ideco: "iDeCo",
  idecoIfPossible: "iDeCo（年内に増やせる場合）",
  eachAlone: "それぞれ単独で実行した場合です。減る税額は、追加で支払う額と引き換えです。",
  furusatoExchange: "ふるさと納税は、寄附した額とほぼ同じだけ税が減る仕組みです。手元のお金は増えません（得になるのは返礼品の分）。",
  idecoLockAsk: "iDeCo は原則 60 歳まで引き出せません。年内に増やせるかどうかは加入先に確認してください。",
  idecoLockOnce: "iDeCo は原則 60 歳まで引き出せません。掛金額の変更は年 1 回で、年内に増やせるかどうかは加入先と時期しだいです。",
  nothingToDo: "いまの見込みでは、年内に追加して税額が減る策はありません（下の各項目に理由があります）。",

  // --- まとめて実行した場合 ---
  combinedAll: "まとめて実行した場合",
  combinedIfIdeco: "iDeCo の追加も年内に間に合う場合",
  furusatoExtra: "ふるさと納税の追加",
  kyosaiExtra: "小規模企業共済の追加",
  idecoExtra: "iDeCo の追加",
  totalExtraPayment: "追加で支払う額の合計",
  totalSaving: "減る税額の合計",
  fromContributions: "　うち掛金の追加による分",
  fromFurusato: "　うちふるさと納税による分",
  ofIncomeTax: "　（所得税）",
  ofResidentTax: "　（住民税）",
  totalTaxAfter: "税額の合計（実行後）",

  // --- 策ごとの欄 ---
  furusatoLimitYear: "控除上限額の目安（年間）",
  donated: "寄附済み",
  furusatoRemaining: "上限までの残り",
  furusatoSavingRest: "上限まで寄附した場合に減る税額（残りの分）",
  furusatoOutOfPocket: "上限まで寄附した場合の自己負担",
  furusatoLimitAfter: "掛金を追加した場合の上限（まとめて実行した場合）",
  idecoTitle: "iDeCo（個人型確定拠出年金）",
  annualLimit: "年間上限",
  paid: "支払済み",
  remaining: "残り枠",
  additionalTried: "試算した追加額（追加で支払う額）",
  savingThen: "その場合に減る税額",
  blueTitle: "青色申告特別控除",
  blueColumns: ["", "税額の合計", "現在との差"] as readonly string[],
  blueLabel: { none: "白色申告（控除なし）", "10": "青色 10万円", "55": "青色 55万円", "65": "青色 65万円" } as Readonly<Record<Blue, string>>,
  current: "（現在）",
  less: (n: number): string => `${yenJa(n)} 減`,
  more: (n: number): string => `${yenJa(n)} 増`,
  nhiTitle: (rate: number): string => `国民健康保険料（所得割 ${rate}% として・翌年度の目安）`,
  nhiBase: "所得割の算定基礎（総所得金額等 − 基礎控除）",
  nhiLevy: "所得割額の目安",
  nhiColumns: ["", "所得割額の目安", "現在との差"] as readonly string[],

  // --- 医療費控除・生命保険料控除 ---
  medTitle: "医療費控除（通常）とセルフメディケーション税制",
  medColumns: ["", "控除額", "税額の合計"] as readonly string[],
  medNormal: "通常の医療費控除",
  medSelf: "セルフメディケーション税制",
  medUsed: "（こちらで計算）",
  medSaving: "医療費控除で減る税額",
  lifeTitle: "生命保険料控除",
  lifeColumns: ["", "所得税", "住民税"] as readonly string[],
  lifeLife: "一般の生命保険料",
  lifeCare: "介護医療保険料",
  lifePension: "個人年金保険料",
  lifeTotal: "控除額の合計",
  lifeSaving: "生命保険料控除で減る税額",

  // --- 確定申告書のどの欄に書くか ---
  filingTitle: (form: string): string => `確定申告書のどの欄に書くか（${form}）`,
  filingSheet: { first: "第一表", second: "第二表", resident: "第二表 住民税・事業税に関する事項", blue: "青色申告決算書" } as Readonly<Record<Sheet, string>>,
  filingNotCalculated: "（計算していません）",
  filingNoAmount: "（金額ではない）",

  // --- 注意・ことばの説明・免責 ---
  cautions: "注意",
  glossaryTitle: "ことばの説明",
  glossary: GLOSSARY,
  disclaimerTitle: "免責",
  notCalculated: "計算していないもの: 国民健康保険料の全体額、個人事業税、消費税、住民税の均等割の非課税判定、分離課税の所得、住宅ローン控除など。",
  sourcesHint: "根拠にした一次情報の一覧は `setsuzei --sources` で表示できます。",
  filingHint: "確定申告書のどの欄に書くかは `--filing` を付けると表示します。",

  // --- CLI のエラー（src/cli.ts）---
  negativeValue: (flag: string, value: string): string => `${flag}: 0 以上の値で指定してください（受け取った値: ${JSON.stringify(value)}）`,
  seeHelp: (text: string): string => `${text}（--help で使い方を表示）`,
  unknownOption: (option: string): string => `${option}: 知らないオプションです`,
  optionTakesNoValue: (option: string): string => `${option}: 値を取らないオプションです`,
  optionNeedsValue: (option: string): string => `${option}: 値を指定してください`,
  unexpectedPositional: (value: string | undefined): string => `オプションの付いていない値は指定できません${value === undefined ? "" : `（${JSON.stringify(value)}）`}`,
  unreadableOptions: (message: string): string => `オプションを読めません（${message}）`,
  inputUnreadable: (path: string, message: string): string => `--input: ${path} を読めません（${message}）`,
  inputNotJson: (message: string): string => `--input: JSON として読めません（${message}）`,
  inputNotObject: "--input: JSON オブジェクトを指定してください",
  mcpNoOptions: "setsuzei mcp: オプションはありません（標準入出力で MCP のメッセージをやり取りします）",
  noInput: "入力がありません。--revenue などのフラグか --input FILE（標準入力は --input -）で指定してください（--help で使い方を表示）",
  unexpectedError: (message: string): string => `予期しないエラー: ${message}`,
  langFlag: (value: string): string => `--lang: ja か en で指定してください（受け取った値: ${JSON.stringify(value)}）`,

  // --- 対話形式（src/cli/interactive.ts）---
  askEnded: "入力が途中で終わりました",
  askAmountHint: "  金額は 6000000 / 6,000,000 / 600万 のように入力してください。",
  askChoiceHint: (choices: readonly string[]): string => `  ${choices.join(" / ")} のいずれかを入力してください。`,
  askIntro: ["令和8年分（2026年分）の年間見込みを入力してください。金額は「600万」のようにも書けます。", "わからない項目は Enter で 0 のまま進められます。"] as readonly string[],
  askSalary: "給与収入（会社員・副業の方。源泉徴収票の支払金額の見込み）",
  askRevenue: "フリーランス・副業の売上",
  askExpenses: "その必要経費",
  askIncomeType: "所得区分 1=事業所得 2=雑所得",
  askBlue: "青色申告特別控除の見込み（none は白色申告）",
  askSocialInsurance: "社会保険料（国民健康保険・国民年金・給与天引き分などの年額）",
  askIdeco: "iDeCo の掛金（年末までの拠出見込み）",
  askKyosai: "小規模企業共済の掛金（年末までの支払見込み）",
  askFurusato: "ふるさと納税の寄附済み額",
  askHasSpouse: "生計を一にする配偶者はいますか",
  askSpouseIncome: "配偶者の合計所得金額（給与のみなら 収入 − 給与所得控除）",
  askSpouse70: "配偶者は 70 歳以上ですか",
  askHasDependents: "扶養親族（お子さんを含む）はいますか",
  askCount: (question: string): string => `${question}（人数）`,
  askUnder16: "16 歳未満",
  askGeneral: "16〜18 歳・23〜69 歳",
  askSpecific: "19〜22 歳",
  askElderlyCohabiting: "70 歳以上で同居している父母・祖父母など",
  askElderly: "70 歳以上（上記以外）",
  askIncomeAdjustment: "23 歳未満の扶養親族（16〜18 歳の子など）か、特別障害者（本人・同一生計配偶者・扶養親族）はいますか",
  askOtherDeductions: "その他の所得控除の合計（医療費控除・生命保険料控除など）",
};

export type CliMessages = typeof ja;

const en: CliMessages = {
  yen: yenEn,

  title: (version: string, label: string): string => `setsuzei ${version} | Estimate for ${label}`,
  h1: (text: string): string => `== ${text} ==`,
  h2: (text: string): string => `  -- ${text}`,
  bullet: "- ",
  noteMark: "Note: ",
  withParts: (title: string, parts: readonly string[]): string => `${title} (${parts.join(" + ")})`,

  baseline: "Where you stand now",
  salaryIncome: (adjustment: number): string => `Employment income${adjustment > 0 ? ` (after a ${yenEn(adjustment)} adjustment deduction)` : ""}`,
  businessIncome: (business: boolean, blue: number): string =>
    `${business ? "Business income" : "Miscellaneous income"}${blue > 0 ? ` (after the ${yenEn(blue)} special deduction for blue returns)` : ""}`,
  totalIncome: "Total income",
  taxableIncome: (rate: number): string => `Taxable income for income tax (${rate}% bracket)`,
  incomeTaxLine: "Income tax + special income tax for reconstruction",
  residentTaxLine: (label: string): string => `Resident tax (${label}, incl. the per-person part and the forest environment tax)`,
  totalTax: "Total tax",

  measures: "What you can still do by year-end: what you pay and the tax saved (estimate)",
  measureColumns: ["", "You pay", "Tax saved", "income tax", "resident tax"],
  furusato: "Furusato nozei",
  kyosai: "Small Business Mutual Aid",
  ideco: "iDeCo",
  idecoIfPossible: "iDeCo (if you can still add this year)",
  eachAlone: "Each row is that measure done on its own. The tax saved comes in exchange for the amount you pay.",
  furusatoExchange: "Furusato nozei lowers your tax by almost as much as you donate. You do not end up with more cash; what you gain is the return gifts.",
  idecoLockAsk: "As a rule iDeCo cannot be withdrawn before age 60. Ask your provider whether you can still add contributions this year.",
  idecoLockOnce:
    "As a rule iDeCo cannot be withdrawn before age 60. The monthly amount can be changed only once a year, and whether you can add more this year depends on your provider and the date.",
  nothingToDo: "On these figures, nothing you add this year would lower your tax (each item below says why).",

  combinedAll: "If you do all of it",
  combinedIfIdeco: "If the extra iDeCo contribution also makes it this year",
  furusatoExtra: "Extra furusato nozei donation",
  kyosaiExtra: "Extra Small Business Mutual Aid contribution",
  idecoExtra: "Extra iDeCo contribution",
  totalExtraPayment: "Total you would pay",
  totalSaving: "Total tax saved",
  fromContributions: "  from the extra contributions",
  fromFurusato: "  from furusato nozei",
  ofIncomeTax: "  (income tax)",
  ofResidentTax: "  (resident tax)",
  totalTaxAfter: "Total tax afterwards",

  furusatoLimitYear: "Donation limit for the year (estimate)",
  donated: "Already donated",
  furusatoRemaining: "Left before the limit",
  furusatoSavingRest: "Tax saved if you donate up to the limit (the remaining part)",
  furusatoOutOfPocket: "Out-of-pocket cost if you donate up to the limit",
  furusatoLimitAfter: "Limit after the extra contributions (if you do all of it)",
  idecoTitle: "iDeCo (individual-type defined contribution pension)",
  annualLimit: "Annual limit",
  paid: "Already paid this year",
  remaining: "Room left this year",
  additionalTried: "Extra amount used in this estimate (what you would pay)",
  savingThen: "Tax saved in that case",
  blueTitle: "Special deduction for blue returns",
  blueColumns: ["", "Total tax", "Compared with now"],
  blueLabel: { none: "White return (no deduction)", "10": "Blue return, ¥100,000", "55": "Blue return, ¥550,000", "65": "Blue return, ¥650,000" },
  current: "(now)",
  less: (n: number): string => `${yenEn(n)} less`,
  more: (n: number): string => `${yenEn(n)} more`,
  nhiTitle: (rate: number): string => `National Health Insurance, income-based part at ${rate}% (next fiscal year, estimate)`,
  nhiBase: "Income the premium is charged on (total income − basic deduction)",
  nhiLevy: "Income-based part (estimate)",
  nhiColumns: ["", "Income-based part (estimate)", "Compared with now"],

  medTitle: "Medical expenses: regular deduction or self-medication",
  medColumns: ["", "Deduction", "Total tax"],
  medNormal: "Regular deduction for medical expenses",
  medSelf: "Self-medication tax system",
  medUsed: " (used)",
  medSaving: "Tax saved by the medical deduction",
  lifeTitle: "Deduction for life insurance premiums",
  lifeColumns: ["", "Income tax", "Resident tax"],
  lifeLife: "General life insurance",
  lifeCare: "Medical and long-term care insurance",
  lifePension: "Individual pension insurance",
  lifeTotal: "Total deduction",
  lifeSaving: "Tax saved by the life insurance deduction",

  filingTitle: (form: string): string => `Where each amount goes on your tax return: ${form}`,
  filingSheet: {
    first: "Page 1 (第一表)",
    second: "Page 2 (第二表)",
    resident: "Page 2, resident tax section (住民税・事業税に関する事項)",
    blue: "Blue-return financial statement (青色申告決算書)",
  },
  filingNotCalculated: "(not calculated)",
  filingNoAmount: "(not an amount)",

  cautions: "Things to note",
  glossaryTitle: "Terms",
  glossary: GLOSSARY_EN,
  disclaimerTitle: "Disclaimer",
  notCalculated:
    "Not calculated: the full National Health Insurance premium, enterprise tax on individuals, consumption tax, whether the per-person part of resident tax is waived, separately taxed income, tax credits such as the housing loan credit, and so on.",
  sourcesHint: "Run `setsuzei --sources --lang en` to list the primary sources behind the numbers.",
  filingHint: "Add `--filing` to see which box of the final tax return each amount goes in.",

  negativeValue: (flag: string, value: string): string => `${flag}: enter a value of 0 or more (received: ${JSON.stringify(value)})`,
  seeHelp: (text: string): string => `${text} (run --help --lang en for usage)`,
  unknownOption: (option: string): string => `${option}: unknown option`,
  optionTakesNoValue: (option: string): string => `${option}: this option does not take a value`,
  optionNeedsValue: (option: string): string => `${option}: this option needs a value`,
  unexpectedPositional: (value: string | undefined): string => `Values without an option are not accepted${value === undefined ? "" : ` (${JSON.stringify(value)})`}`,
  unreadableOptions: (message: string): string => `Could not read the options (${message})`,
  inputUnreadable: (path: string, message: string): string => `--input: could not read ${path} (${message})`,
  inputNotJson: (message: string): string => `--input: not valid JSON (${message})`,
  inputNotObject: "--input: must be a JSON object",
  mcpNoOptions: "setsuzei mcp: takes no options (it exchanges MCP messages over standard input and output)",
  noInput: "No input. Give flags such as --revenue, or --input FILE (--input - for standard input). Run --help --lang en for usage",
  unexpectedError: (message: string): string => `Unexpected error: ${message}`,
  langFlag: (value: string): string => `--lang: must be ja or en (received: ${JSON.stringify(value)})`,

  askEnded: "The input ended before all questions were answered",
  askAmountHint: "  Enter an amount such as 6000000, 6,000,000 or 6m.",
  askChoiceHint: (choices: readonly string[]): string => `  Enter one of ${choices.join(" / ")}.`,
  askIntro: ["Enter your projected figures for the whole of tax year 2026 (Reiwa 8), in yen. You can write 6m or 750k.", "Press Enter to leave anything you do not know at 0."],
  askSalary: "Salary before deductions (employees and side-job workers; the 支払金額 box of your withholding slip)",
  askRevenue: "Freelance or side-business revenue",
  askExpenses: "Its business expenses",
  askIncomeType: "Type of income: 1 = business income, 2 = miscellaneous income",
  askBlue: "Special deduction for blue returns you expect (none = white return)",
  askSocialInsurance: "Social insurance premiums for the year (National Health Insurance, National Pension, amounts taken from salary)",
  askIdeco: "iDeCo contributions (expected total by year-end)",
  askKyosai: "Small Business Mutual Aid contributions (expected total by year-end)",
  askFurusato: "Furusato nozei already donated",
  askHasSpouse: "Do you have a spouse living in the same household?",
  askSpouseIncome: "Spouse's total income (for salary only: pay minus the employment income deduction)",
  askSpouse70: "Is your spouse 70 or older?",
  askHasDependents: "Do you have dependents (including children)?",
  askCount: (question: string): string => `${question} (number of people)`,
  askUnder16: "Under 16",
  askGeneral: "16 to 18, or 23 to 69",
  askSpecific: "19 to 22",
  askElderlyCohabiting: "70 or older, parent or grandparent living with you",
  askElderly: "70 or older, other",
  askIncomeAdjustment: "Do you have a dependent under 23 (such as a child aged 16 to 18), or a person with a severe disability (you, a spouse in the same household or a dependent)?",
  askOtherDeductions: "Other deductions from income in total (medical expenses, life insurance premiums and so on)",
};

const CLI_MESSAGES: Readonly<Record<Locale, CliMessages>> = { ja, en };

export function cliMessages(locale: Locale = "ja"): CliMessages {
  return CLI_MESSAGES[locale];
}
