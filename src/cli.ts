#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { calculate } from "./core/calculate.js";
import { isLocale, setLocale, type Locale } from "./core/messages.js";
import type { TaxInput } from "./core/types.js";
import { InputError, validateInput } from "./core/validate.js";
import { flagsToInput, INPUT_BOOLEAN_FLAGS, INPUT_STRING_FLAGS, issueWithFlagName } from "./cli/flags.js";
import { formatResult } from "./cli/format.js";
import { askInteractively } from "./cli/interactive.js";
import { cliMessages, type CliMessages } from "./cli/messages.js";
import { DEFAULT_YEAR, getSources, supportedYears } from "./data/index.js";
import { runStdioServer } from "./mcp/server.js";
import { VERSION } from "./version.js";

const HELP_JA = `setsuzei ${VERSION}
年末までに、あと何をすればいくら税金が減るかを概算します（令和8年分・フリーランス / 副業向け）。

使い方:
  setsuzei                       対話形式で入力
  setsuzei [オプション]          フラグで入力
  setsuzei --input FILE          JSON ファイルで入力（- で標準入力）。フラグを併用するとフラグが優先
  setsuzei mcp                   MCP サーバーとして起動（stdio）。AI エージェントから、計算をツールとして呼べる

金額は円。600万 / 6,000,000 / 6000000 のどの書き方でも指定できます。

収入:
  --salary 金額                  給与収入（源泉徴収票の支払金額の年間見込み）
  --revenue 金額                 フリーランス・副業の売上
  --expenses 金額                その必要経費
  --misc                         売上を雑所得として扱う（既定は事業所得）
  --blue none|10|55|65           現在見込んでいる青色申告特別控除（既定 none = 白色申告）

所得控除:
  --social-insurance 金額        社会保険料（国民健康保険・国民年金・給与天引き分など）
  --ideco-paid 金額              iDeCo の掛金（年末までの拠出見込み）
  --kyosai-paid 金額             小規模企業共済の掛金（年末までの支払見込み）
  --furusato-paid 金額           ふるさと納税の寄附済み額
  --other-deductions 金額        その他の所得控除の合計（地震保険料控除など。医療費・生命保険料は下の項目で）
  --other-deductions-resident 金額   同・住民税での金額（省略時は所得税と同額）

医療費控除（通常の控除とセルフメディケーション税制の、税額が少なくなるほうで計算）:
  --medical 金額                 支払った医療費（自分と生計を一にする家族の分）
  --medical-reimbursed 金額      そのうち保険金・高額療養費などで補てんされる額（給付ごとに、その対象の
                                 医療費の額が上限。超えた分は入れない）
  --self-medication 金額         セルフメディケーション税制の対象の医薬品の購入費（健康診断などを受けた人だけ）

生命保険料控除（保険会社の控除証明書の額。新契約 = 平成24年以後、旧契約 = 平成23年以前）:
  --life-new 金額                一般の生命保険料（新契約）
  --life-old 金額                一般の生命保険料（旧契約）
  --care-medical 金額            介護医療保険料
  --pension-new 金額             個人年金保険料（新契約）
  --pension-old 金額             個人年金保険料（旧契約）

家族:
  --spouse-income 金額           配偶者の合計所得金額（配偶者がいる場合のみ。所得なしは 0）
  --spouse-70                    配偶者が 70 歳以上
  --dependents-under16 人数      16 歳未満の扶養親族（扶養控除はないが、住民税の所得割がかからなくなる
                                 所得の上限に関わる）
  --dependents 人数              扶養親族（16〜18 歳、23〜69 歳）
  --dependents-specific 人数     特定扶養親族（19〜22 歳）
  --dependents-elderly 人数      老人扶養親族（70 歳以上、同居老親等以外）
  --dependents-elderly-cohabiting 人数   同居老親等
  --income-adjustment            所得金額調整控除の対象（給与収入 850 万円超で、23 歳未満の扶養親族
                                 ＜16 歳未満の子を含む＞か特別障害者がいる場合。16 歳未満か 19〜22 歳の
                                 扶養親族を入力したときは自動で対象）
  --dependent-under23            23 歳未満の扶養親族がいる（令和8年分の生命保険料控除の特例と、
                                 所得金額調整控除に使う。16 歳未満か 19〜22 歳の扶養親族を入力したときは自動）

試算の条件:
  --ideco-limit 金額             iDeCo の年間拠出限度額（省略時は就業形態から推定）
  --ideco-add 金額               iDeCo に年内に追加できる額。指定したときだけ「まとめて実行した場合」の
                                 合計に含める（省略時は残り枠で単独の試算だけを出す。掛金額の変更は
                                 年 1 回で、年内に増やせるかは加入先と時期しだいのため）
  --kyosai-add 金額              小規模企業共済に追加する額（省略時は年間上限までの残り枠）
                                 どちらも、税額が減らなくなる額を超える分は計算に含めない
  --nhi-rate パーセント          国民健康保険料の所得割の料率の合計（例: 11.5）。指定すると、
                                 青色申告の区分による翌年度の国保料（所得割）の差の目安を出す
  --year 年                      年分（西暦）。対応: ${supportedYears().join(", ")}（既定 ${DEFAULT_YEAR}）

出力:
  --json                         JSON で出力（確定申告書の欄の対応表 filing を含む）
  --filing                       確定申告書（第一表・第二表）のどの欄に書くかの表も出す
  --sources                      根拠にした一次情報の一覧を表示
  --lang ja|en                   結果・エラー・このヘルプの言語（既定 ja）。en にしても数字は変わらない
  -i, --interactive              対話形式で入力
  -h, --help                     このヘルプ
  -v, --version                  バージョン

例:
  setsuzei --revenue 800万 --expenses 150万 --blue 65 --social-insurance 90万
  setsuzei --salary 600万 --revenue 120万 --expenses 20万 --misc --social-insurance 88万 --json
  setsuzei --revenue 800万 --expenses 150万 --blue 65 --social-insurance 90万 --medical 15万 --life-new 8万 --filing

結果は概算です。税理士や税務署・市区町村の判断に代わるものではありません。
`;

const HELP_EN = `setsuzei ${VERSION}
Estimates how much tax you can still save before year-end in Japan (tax year 2026 / Reiwa 8, for freelancers and side-job workers).

Usage:
  setsuzei --lang en               answer questions interactively
  setsuzei --lang en [options]     give the figures as flags
  setsuzei --lang en --input FILE  read a JSON file (- for standard input). Flags given as well take priority
  setsuzei mcp                     start as an MCP server (stdio), so an AI agent can call the calculation as tools

Amounts are in yen, for the whole year. 6000000, 6,000,000, 6m and 750k are all accepted.

Income:
  --salary AMOUNT                salary before deductions (the 支払金額 box of your withholding slip, projected for the year)
  --revenue AMOUNT               freelance or side-business revenue
  --expenses AMOUNT              its business expenses
  --misc                         treat the revenue as miscellaneous income (default: business income)
  --blue none|10|55|65           special deduction for blue returns you expect (default none = white return;
                                 10 / 55 / 65 = 100,000 / 550,000 / 650,000 yen)

Deductions from income:
  --social-insurance AMOUNT      social insurance premiums (National Health Insurance, National Pension, amounts taken from salary)
  --ideco-paid AMOUNT            iDeCo contributions (expected total by year-end)
  --kyosai-paid AMOUNT           Small Business Mutual Aid contributions (expected total by year-end)
  --furusato-paid AMOUNT         furusato nozei already donated
  --other-deductions AMOUNT      other deductions in total (earthquake insurance and so on; medical expenses and
                                 life insurance premiums have their own flags below)
  --other-deductions-resident AMOUNT   the same total for resident tax (default: same as for income tax)

Medical expenses (the regular deduction or the self-medication tax system, whichever leaves less tax):
  --medical AMOUNT               medical expenses paid (for you and family members in the same household)
  --medical-reimbursed AMOUNT    the part reimbursed by insurance or the high-cost medical care benefit (cap each
                                 payout at the expense it covers; leave out any excess)
  --self-medication AMOUNT       spending on medicines eligible for the self-medication tax system (only if you had
                                 a health check, vaccination or similar this year)

Life insurance premiums (amounts on the insurers' certificates; new contract = 2012 on, old contract = up to 2011):
  --life-new AMOUNT              general life insurance (new contracts)
  --life-old AMOUNT              general life insurance (old contracts)
  --care-medical AMOUNT          medical and long-term care insurance
  --pension-new AMOUNT           individual pension insurance (new contracts)
  --pension-old AMOUNT           individual pension insurance (old contracts)

Family:
  --spouse-income AMOUNT         spouse's total income (only if you have a spouse; 0 if they have no income)
  --spouse-70                    the spouse is 70 or older
  --dependents-under16 N         dependents under 16 (no exemption for dependents, but they raise the income level
                                 below which the income-based part of resident tax is waived)
  --dependents N                 dependents aged 16 to 18 or 23 to 69
  --dependents-specific N        dependents aged 19 to 22
  --dependents-elderly N         dependents aged 70 or older (other than parents or grandparents living with you)
  --dependents-elderly-cohabiting N    parents or grandparents aged 70 or older living with you
  --income-adjustment            eligible for the income adjustment deduction (salary above 8,500,000 yen with a
                                 dependent under 23, including children under 16, or a person with a severe
                                 disability; set automatically when you give dependents under 16 or aged 19 to 22)
  --dependent-under23            you have a dependent under 23 (used for the tax year 2026 life insurance rule and the
                                 income adjustment deduction; set automatically as above)

Conditions for the estimate:
  --ideco-limit AMOUNT           your annual iDeCo contribution limit (default: assumed from how you work)
  --ideco-add AMOUNT             how much more you can pay into iDeCo this year. Only when given is iDeCo included in
                                 the “if you do all of it” total (otherwise it is shown on its own for the room left,
                                 because the monthly amount can be changed only once a year and whether you can add
                                 more this year depends on your provider and the date)
  --kyosai-add AMOUNT            extra Small Business Mutual Aid contribution (default: the room left under the annual limit)
                                 For both, anything beyond the point where tax stops going down is left out
  --nhi-rate PERCENT             total income-based rate of your National Health Insurance premium (e.g. 11.5). When
                                 given, shows how the blue-return level changes next fiscal year's premium (income-based part)
  --year YEAR                    tax year (calendar year). Supported: ${supportedYears().join(", ")} (default ${DEFAULT_YEAR})

Output:
  --json                         print JSON (includes filing, the table of tax return boxes)
  --filing                       also show which box of the final tax return (pages 1 and 2) each amount goes in
  --sources                      list the primary sources behind the numbers
  --lang ja|en                   language of the result, errors and this help (default ja). The numbers are the same in both
  -i, --interactive              answer questions interactively
  -h, --help                     this help
  -v, --version                  version

Examples:
  setsuzei --lang en --revenue 8m --expenses 1.5m --blue 65 --social-insurance 900k
  setsuzei --lang en --salary 6m --revenue 1.2m --expenses 200k --misc --social-insurance 880k --json
  setsuzei --lang en --revenue 8m --expenses 1.5m --blue 65 --social-insurance 900k --medical 150k --life-new 80k --filing

The result is an estimate. It does not replace the judgment of a tax accountant (zeirishi), the tax office or your city office.
`;

const STRING_FLAGS = [...INPUT_STRING_FLAGS, "input", "lang"] as const;
const BOOLEAN_FLAGS = [...INPUT_BOOLEAN_FLAGS, "json", "filing", "sources", "interactive", "help", "version"] as const;

type Flags = Partial<Record<(typeof STRING_FLAGS)[number], string>> &
  Partial<Record<(typeof BOOLEAN_FLAGS)[number], boolean>>;

/**
 * `--lang` を、ほかのオプションを読む前に取り出す（オプションの読み違いのエラーも、その言語で出すため）。
 * 指定がなければ日本語。知らない値は、あとで parseFlags のあとにエラーにする。
 */
function langOf(argv: readonly string[]): string | undefined {
  let value: string | undefined;
  for (const [i, arg] of argv.entries()) {
    if (arg === "--lang") value = argv[i + 1];
    else if (arg.startsWith("--lang=")) value = arg.slice("--lang=".length);
  }
  return value;
}

function parseFlags(argv: readonly string[], t: CliMessages): Flags {
  const options: Record<string, { type: "string" | "boolean"; short?: string }> = {};
  for (const name of STRING_FLAGS) options[name] = { type: "string" };
  for (const name of BOOLEAN_FLAGS) options[name] = { type: "boolean" };
  options["help"] = { type: "boolean", short: "h" };
  options["version"] = { type: "boolean", short: "v" };
  options["interactive"] = { type: "boolean", short: "i" };
  // 「--revenue -100万」は、Node の parseArgs が値をオプションと取り違えて英語のエラーにするので先に弾く
  for (const [i, arg] of argv.entries()) {
    const next = argv[i + 1];
    if (!arg.startsWith("--") || next === undefined) continue;
    if (!(STRING_FLAGS as readonly string[]).includes(arg.slice(2))) continue;
    if (/^[-−ー－]\s*[0-9０-９.,，]/.test(next)) {
      throw new InputError([t.negativeValue(arg, next)]);
    }
  }
  try {
    return parseArgs({ args: [...argv], options, strict: true, allowPositionals: false }).values as Flags;
  } catch (error) {
    throw new InputError([t.seeHelp(describeParseError(error, t))]);
  }
}

/** Node の parseArgs のエラー（英語）を、利用者の言語の決まった文面にする。 */
function describeParseError(error: unknown, t: CliMessages): string {
  const message = error instanceof Error ? error.message : String(error);
  const code = typeof error === "object" && error !== null && "code" in error ? String(error.code) : "";
  const option = /'(-{1,2}[^\s'=<]+)/.exec(message)?.[1];
  if (code === "ERR_PARSE_ARGS_UNKNOWN_OPTION" && option) return t.unknownOption(option);
  if (code === "ERR_PARSE_ARGS_INVALID_OPTION_VALUE" && option) {
    return /does not take an argument/.test(message) ? t.optionTakesNoValue(option) : t.optionNeedsValue(option);
  }
  if (code === "ERR_PARSE_ARGS_UNEXPECTED_POSITIONAL") return t.unexpectedPositional(/'([^']*)'/.exec(message)?.[1]);
  return t.unreadableOptions(message);
}

function readJsonInput(path: string, t: CliMessages): Record<string, unknown> {
  let text: string;
  try {
    text = readFileSync(path === "-" ? 0 : path, "utf8");
  } catch (error) {
    throw new InputError([t.inputUnreadable(path, error instanceof Error ? error.message : String(error))]);
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch (error) {
    throw new InputError([t.inputNotJson(error instanceof Error ? error.message : String(error))]);
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    throw new InputError([t.inputNotObject]);
  }
  return parsed as Record<string, unknown>;
}

async function main(argv: readonly string[]): Promise<number> {
  if (argv[0] === "mcp") {
    if (argv.length > 1) {
      // MCP のツールの結果の言語は、起動のオプションではなく、ツールの引数 lang で呼び出しごとに決める
      process.stderr.write(`${cliMessages(isLocale(langOf(argv)) ? (langOf(argv) as Locale) : "ja").mcpNoOptions}\n`);
      return 2;
    }
    // 標準出力には MCP のメッセージだけを書く。標準入力が閉じたら終わる
    await runStdioServer(process.stdin, process.stdout);
    return 0;
  }
  const wantsJson = argv.includes("--json");
  // 結果・エラー・ヘルプの言語。1 回の実行は 1 つの言語で終わるので、プロセス全体で切り替える
  const requested = langOf(argv);
  const locale: Locale = isLocale(requested) ? requested : "ja";
  setLocale(locale);
  const t = cliMessages(locale);
  try {
    const flags = parseFlags(argv, t);
    if (flags.lang !== undefined && !isLocale(flags.lang)) throw new InputError([t.langFlag(flags.lang)]);
    if (flags.help) {
      process.stdout.write(locale === "en" ? HELP_EN : HELP_JA);
      return 0;
    }
    if (flags.version) {
      process.stdout.write(`${VERSION}\n`);
      return 0;
    }
    const fromFlags = flagsToInput(flags);
    if (flags.sources) {
      const year = typeof fromFlags["year"] === "number" ? fromFlags["year"] : DEFAULT_YEAR;
      const sources = getSources(year, locale);
      process.stdout.write(
        flags.json
          ? `${JSON.stringify({ year, sources }, null, 2)}\n`
          : `${sources.map((s) => `${s.title}\n  ${s.url}`).join("\n")}\n`,
      );
      return 0;
    }

    let input: TaxInput;
    const hasInputFlags = Object.keys(fromFlags).some((key) => key !== "year");
    if (flags.input !== undefined) {
      input = validateInput({ ...readJsonInput(flags.input, t), ...fromFlags });
    } else if (hasInputFlags && !flags.interactive) {
      input = validateInput(fromFlags);
    } else if (flags.interactive || (process.stdin.isTTY && process.stdout.isTTY)) {
      const answers = await askInteractively(process.stdin, process.stderr, t);
      input = validateInput({ ...answers, ...fromFlags });
    } else {
      throw new InputError([t.noInput]);
    }

    const result = calculate(input);
    process.stdout.write(
      flags.json ? `${JSON.stringify({ version: VERSION, ...result }, null, 2)}\n` : `${formatResult(result, VERSION, { filing: flags.filing === true, locale })}\n`,
    );
    return 0;
  } catch (error) {
    const known = error instanceof InputError || error instanceof RangeError;
    // フラグで入力した人には、項目名を JSON のキーではなくフラグ名で伝える（--input の JSON はキーのまま）
    const usesJsonInput = argv.some((arg) => arg === "--input" || arg.startsWith("--input="));
    const shown =
      error instanceof InputError && !usesJsonInput ? new InputError(error.issues.map(issueWithFlagName)) : error;
    const message = shown instanceof Error ? shown.message : String(shown);
    if (wantsJson) {
      const issues = shown instanceof InputError ? shown.issues : [message];
      process.stderr.write(`${JSON.stringify({ error: { message, issues } }, null, 2)}\n`);
    } else {
      process.stderr.write(`${known ? message : t.unexpectedError(message)}\n`);
    }
    return known ? 2 : 1;
  }
}

process.exitCode = await main(process.argv.slice(2));
