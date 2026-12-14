/**
 * 結果の言語（CLI の `--lang`、MCP のツールの `lang`）。
 *
 * - 既定（指定なし・`ja`）の出力は、`lang` を足す前と 1 文字も変わらないこと（test/snapshots/ja-output.json と比べる）。
 * - `en` にしても、数字・真偽値・構造は 1 つも変わらないこと。変わってよいのは文面だけ。
 * - `en` の出力に、日本語の文が残らないこと（申告書に印刷されている欄・書類の名前を添える所を除く）。
 *
 * スナップショットを作り直すとき（日本語の文面を意図して変えたとき）:
 *   UPDATE_SNAPSHOTS=1 npm test
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync } from "node:fs";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { formatResult } from "../src/cli/format.js";
import { cliMessages } from "../src/cli/messages.js";
import { calculate } from "../src/core/calculate.js";
import { currentLocale, FILING_BOX_EN } from "../src/core/messages.js";
import type { TaxInput } from "../src/core/types.js";
import { getSources } from "../src/data/index.js";
import { SOURCE_TITLES_EN } from "../src/data/sources-en.js";
import { McpServer } from "../src/mcp/server.js";
import { ASSUMPTIONS, meta, NOT_CALCULATED, TOOLS } from "../src/mcp/tools.js";
import { VERSION } from "../src/version.js";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
// コンパイル後は .test-dist/test/ にあるので、リポジトリのルートは 2 つ上
const root = new URL("../../", import.meta.url);
const SNAPSHOT = new URL("test/snapshots/ja-output.json", root);
type Json = Record<string, any>;

/** 版の番号は版を上げるたびに変わるので、印に置き換えて比べる */
/** 版番号と、Node の版で文面が変わる JSON.parse のエラー文を、決まった印に置き換える */
const unversioned = (text: string): string =>
  text.split(VERSION).join("<VERSION>").replace(/JSON として読めません（.*）/g, "JSON として読めません（<JSON.parse のエラー文>）");

function run(args: readonly string[], stdin = ""): { code: number | null; stdout: string; stderr: string } {
  const r = spawnSync(process.execPath, [cli, ...args], { encoding: "utf8", input: stdin });
  return { code: r.status, stdout: r.stdout, stderr: r.stderr };
}

const INIT = { jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "0" } } };

/** MCP のツールを順に呼んで、結果（result）を返す */
function callTools(calls: readonly (readonly [string, Json])[]): Json[] {
  const messages = [INIT, ...calls.map(([name, args], i) => ({ jsonrpc: "2.0", id: 10 + i, method: "tools/call", params: { name, arguments: args } }))];
  const r = spawnSync(process.execPath, [cli, "mcp"], { input: messages.map((m) => JSON.stringify(m)).join("\n") + "\n", encoding: "utf8" });
  assert.equal(r.stderr, "");
  return r.stdout
    .split("\n")
    .filter((line) => line !== "")
    .slice(1)
    .map((line) => (JSON.parse(line) as Json)["result"] as Json);
}

/** CLI に渡す引数の組（表の分岐をひととおり踏むように選ぶ）。[名前, 引数, 標準入力] */
const CLI_CASES: readonly (readonly [string, readonly string[], string?])[] = [
  ["freelancer", ["--revenue", "800万", "--expenses", "150万", "--blue", "65", "--social-insurance", "90万"]],
  ["freelancer-filing", ["--revenue", "800万", "--expenses", "150万", "--blue", "65", "--social-insurance", "90万", "--medical", "15万", "--life-new", "8万", "--furusato-paid", "3万", "--filing"]],
  ["side-job", ["--salary", "600万", "--revenue", "120万", "--expenses", "20万", "--misc", "--social-insurance", "88万", "--filing"]],
  ["side-job-json", ["--salary", "600万", "--revenue", "120万", "--expenses", "20万", "--misc", "--social-insurance", "88万", "--json"]],
  ["ideco-kyosai-nhi", ["--revenue", "600万", "--blue", "10", "--social-insurance", "80万", "--ideco-add", "90万", "--kyosai-add", "10万", "--nhi-rate", "11.5", "--ideco-paid", "10万", "--kyosai-paid", "12万"]],
  ["low-income-family", ["--revenue", "185万", "--spouse-income", "0", "--dependents-under16", "2", "--filing"]],
  ["high-salary-family", ["--salary", "1200万", "--social-insurance", "150万", "--spouse-income", "200万", "--dependents-specific", "1", "--self-medication", "5万", "--medical", "6万", "--life-old", "7万", "--pension-new", "9万", "--care-medical", "4万", "--other-deductions", "5万", "--filing"]],
  ["ideco-only", ["--salary", "400万", "--social-insurance", "60万", "--ideco-paid", "10万"]],
  ["nothing-to-do", ["--revenue", "50万", "--expenses", "50万"]],
  ["stdin-json", ["--input", "-", "--json"], JSON.stringify({ businessRevenue: 8_000_000, businessExpenses: 1_500_000, blueReturn: "65", socialInsurance: 900_000, medicalExpenses: 150_000 })],
  ["sources", ["--sources"]],
  ["sources-json", ["--sources", "--json"]],
  ["error-unknown-flag", ["--revenu", "1"]],
  ["error-amount", ["--revenue", "abc", "--expenses", "-5", "--dependents", "x", "--spouse-70", "--nhi-rate", "high"]],
  ["error-values", ["--revenue", "100万", "--blue", "99", "--year", "2020", "--misc"]],
  ["error-json", ["--revenue", "100万", "--blue", "99", "--json"]],
  ["error-no-input", []],
  ["error-input-file", ["--input", "-"], "{ not json"],
  ["error-input-key", ["--input", "-"], JSON.stringify({ businessRevenue: -1, typo: 1 })],
];

/** MCP のツールの呼び出しの組。[ツール, 引数] */
const MCP_CASES: readonly (readonly [string, Json])[] = [
  ["estimate_tax_savings", { businessRevenue: 8_000_000, businessExpenses: 1_500_000, blueReturn: "65", socialInsurance: 900_000, idecoPaid: 276_000, furusatoPaid: 30_000, medicalExpenses: 150_000, lifeInsuranceNew: 80_000 }],
  ["estimate_tax_savings", { salaryRevenue: 6_000_000, businessRevenue: 1_200_000, businessExpenses: 200_000, businessIncomeType: "misc", socialInsurance: 880_000, spouse: { income: 0 }, dependents: { general: 1 } }],
  ["estimate_tax_savings", { businessRevenue: 1_850_000, spouse: { income: 0 }, dependents: { under16: 2 }, nhiIncomeRatePercent: 11.5 }],
  ["furusato_nozei_limit", { salaryRevenue: 5_000_000, socialInsurance: 750_000 }],
  ["compare_furusato_limit_with_2025", { salaryRevenue: 5_000_000, socialInsurance: 750_000 }],
  ["compare_furusato_limit_with_2025", { salaryRevenue: 5_000_000, socialInsurance: 750_000, spouse: { income: 500_000 } }],
  ["validate_tax_input", { businessRevenue: "800万", blueReturn: "60", evil: 1 }],
  ["validate_tax_input", { businessRevenue: 8_000_000, idecoAdditional: 100_000, spouse: { income: 0 } }],
  ["list_tax_sources", {}],
  ["list_tax_sources", { year: "2026" }],
  ["estimate_tax_savings", { businessRevenue: "800万", x: 1 }],
];

/** いまのコードで、日本語（既定）の出力を集める */
function collectJa(extraArgs: readonly string[] = [], extraMcp: Json = {}): Json {
  const out: Json = { cli: {}, mcp: [] };
  for (const [name, args, stdin] of CLI_CASES) {
    const r = run([...args, ...extraArgs], stdin);
    out["cli"][name] = { code: r.code, stdout: unversioned(r.stdout), stderr: unversioned(r.stderr) };
  }
  out["mcp"] = JSON.parse(unversioned(JSON.stringify(callTools(MCP_CASES.map(([tool, args]) => [tool, { ...args, ...extraMcp }])).map(compact))));
  return out;
}

/**
 * MCP の結果を、比べるのに必要な分だけに縮める（スナップショットを小さく保つ）。
 * - 文章の出力（content）が structuredContent と同じ JSON なら、印に置き換える。
 * - どの結果にも付く出典の一覧（meta.sources。40 件あまり）は、ハッシュに置き換える（一覧そのものは list_tax_sources の結果で比べる）。
 */
function compact(result: Json): Json {
  const structured = result["structuredContent"] as Json | undefined;
  if (!structured) return result;
  const sameText = result["content"]?.[0]?.text === JSON.stringify(structured);
  const meta = structured["meta"] as Json;
  return {
    ...result,
    ...(sameText ? { content: "<structuredContent と同じ JSON>" } : {}),
    structuredContent: { ...structured, meta: { ...meta, sources: `sha256:${createHash("sha256").update(JSON.stringify(meta["sources"])).digest("hex")}` } },
  };
}

describe("結果の言語: 既定（日本語）の出力は、lang を足す前と変わらない", () => {
  if (process.env["UPDATE_SNAPSHOTS"] === "1") writeFileSync(SNAPSHOT, `${JSON.stringify(collectJa(), null, 2)}\n`);
  const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Json;

  it("スナップショットは、CLI と MCP の組をすべて含む", () => {
    assert.deepEqual(Object.keys(snapshot["cli"]), CLI_CASES.map(([name]) => name));
    assert.equal(snapshot["mcp"].length, MCP_CASES.length);
    // 成功も、入力の誤りも入っている
    assert.ok(Object.values(snapshot["cli"] as Json).some((c) => c.code === 0) && Object.values(snapshot["cli"] as Json).some((c) => c.code === 2));
  });

  it("指定なし: CLI の標準出力・標準エラー・終了コードと、MCP のツールの結果が、スナップショットと同じ", () => {
    const now = collectJa();
    for (const [name] of CLI_CASES) assert.deepEqual(now["cli"][name], snapshot["cli"][name], name);
    for (const [i, [tool]] of MCP_CASES.entries()) assert.deepEqual(now["mcp"][i], snapshot["mcp"][i], `${i}: ${tool}`);
  });
});

const JAPANESE = /[ぁ-んァ-ヶ一-龥]/;

/** 文字列をすべて同じ印に置き換える（文面は言語で変わってよいので、それ以外が同じかを比べる） */
function withoutText(value: unknown): unknown {
  if (typeof value === "string") return "<text>";
  if (Array.isArray(value)) return value.map(withoutText);
  if (value !== null && typeof value === "object") return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, withoutText(v)]));
  return value;
}

/** 値の中の文字列を全部集める */
function texts(value: unknown, out: string[] = []): string[] {
  if (typeof value === "string") out.push(value);
  else if (Array.isArray(value)) for (const v of value) texts(v, out);
  else if (value !== null && typeof value === "object") for (const v of Object.values(value)) texts(v, out);
  return out;
}

/**
 * 英語の結果に残してよい日本語: 申告書・証明書に印刷されている名前（紙の申告書や e-Tax の画面で探すのに要る）。
 * 欄の英語の呼び名のあとの [印刷されている名前] と、説明の中で書類・欄の名前を添えている所だけ。長い語から消す。
 */
const PRINTED_NAMES = [
  "令和８年分の所得税等の確定申告書（案）", "住民税・事業税に関する事項", "セルフメディケーション税制の明細書", "小規模企業共済等掛金払込証明書", "給与所得控除後の金額",
  "確定申告書等作成コーナー", "医療費控除の明細書", "個人型確定拠出年金", "青色申告特別控除額", "青色申告決算書", "小規模企業共済", "源泉徴収票", "確定申告書",
  "特別徴収", "自分で納付", "支払金額", "予定納税", "同一・16", "第一表", "第二表", "住民税", "区分",
];
function withoutPrintedNames(text: string): string {
  // 入力エラーが添える「受け取った値」は、利用者が書いたものなので除く
  let rest = text.replace(/\[[^\]\n]*\]/g, "").replace(/\(received: [^)\n]*\)/g, "");
  for (const word of PRINTED_NAMES) rest = rest.split(word).join("");
  return rest;
}

/**
 * 表の行の金額（右に寄せたセル）を、出てくる順に集める。「1,234 円」「¥1,234」「1,234 円 減」「¥1,234 less」を同じ形にする。
 * 注記などの文章の中の金額は、言語で書き方が違う（「65 万円」と「¥650,000」）ので数えない。
 */
function tableAmounts(output: string): string[] {
  const amounts: string[] = [];
  for (const line of output.split("\n")) {
    for (const cell of line.trim().split(/\s{2,}/).slice(1)) {
      const match = /^(?:¥([\d,]+)|([\d,]+) 円)(?: (減|増|less|more))?$/.exec(cell);
      if (!match) continue;
      const sign = match[3] === undefined ? "" : match[3] === "減" || match[3] === "less" ? "-" : "+";
      amounts.push(`${sign}${match[1] ?? match[2]}`);
    }
  }
  return amounts;
}

describe("結果の言語: CLI の --lang", () => {
  const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Json;

  it("--lang ja は、指定なしと同じ出力（スナップショットと同じ）", () => {
    const now = collectJa(["--lang", "ja"]);
    for (const [name] of CLI_CASES) assert.deepEqual(now["cli"][name], snapshot["cli"][name], name);
  });

  it("--lang en: 表は英語になり、金額は日本語のときと同じものが同じ順に並ぶ。日本語は、申告書に印刷されている名前だけ", () => {
    let rows = 0;
    for (const [name, args, stdin] of CLI_CASES) {
      const ja = snapshot["cli"][name] as Json;
      if (ja["code"] !== 0 || args.includes("--json") || args.includes("--sources")) continue;
      const en = run([...args, "--lang", "en"], stdin);
      assert.equal(en.code, 0, `${name}: ${en.stderr}`);
      assert.equal(en.stderr, "");
      const amounts = tableAmounts(en.stdout);
      assert.deepEqual(amounts, tableAmounts(ja["stdout"]), name);
      assert.ok(amounts.length >= 10, name);
      rows += amounts.length;
      assert.match(en.stdout, new RegExp(`^setsuzei ${VERSION.replaceAll(".", "\\.")} \\| Estimate for tax year 2026 \\(Reiwa 8\\)\\n`), name);
      for (const heading of ["== Where you stand now ==", "== Terms ==", "== Disclaimer ==", "This is an estimate based on the figures you entered"]) assert.ok(en.stdout.includes(heading), `${name}: ${heading}`);
      // 行の数も同じ（英語のことばの説明は 2 項目多い）
      assert.equal(en.stdout.split("\n").length, (ja["stdout"] as string).split("\n").length + 2, name);
      if (args.includes("--filing")) {
        assert.match(en.stdout, /== Where each amount goes on your tax return: Final income tax return for tax year 2026/);
        // 欄は「番号 英語の呼び名 [印刷されている名前]」
        assert.match(en.stdout, /^ {4}㉛ Taxable income \(⑫ − ㉚\) \[課税される所得金額（⑫－㉚）\] +¥[\d,]+$/m, name);
        for (const line of en.stdout.split("\n")) assert.doesNotMatch(withoutPrintedNames(line), JAPANESE, `${name}: ${line}`);
      } else {
        assert.doesNotMatch(en.stdout, JAPANESE, name);
      }
    }
    assert.ok(rows > 300);
  });

  it("--lang en --json: 数字・真偽値・構造は日本語のときと同じで、文面だけが英語", () => {
    for (const [name, args, stdin] of CLI_CASES) {
      const ja = snapshot["cli"][name] as Json;
      if (ja["code"] !== 0 || !args.includes("--json") || args.includes("--sources")) continue;
      const en = run([...args, "--lang", "en"], stdin);
      assert.equal(en.code, 0, en.stderr);
      const enJson = JSON.parse(unversioned(en.stdout)) as Json;
      const jaJson = JSON.parse(ja["stdout"]) as Json;
      assert.deepEqual(withoutText(enJson), withoutText(jaJson), name);
      assert.equal(texts(enJson).length, texts(jaJson).length, name);
      assert.equal(enJson["label"], "tax year 2026 (Reiwa 8)");
      for (const text of texts(enJson)) assert.doesNotMatch(withoutPrintedNames(text), JAPANESE, `${name}: ${text}`);
    }
  });

  it("--lang en --sources: URL と並びは同じで、題名が英語（リンク先は日本語のページだと添える）", () => {
    const ja = JSON.parse(snapshot["cli"]["sources-json"].stdout) as Json;
    const en = JSON.parse(run(["--sources", "--json", "--lang", "en"]).stdout) as Json;
    assert.equal(en["year"], ja["year"]);
    assert.deepEqual(en["sources"].map((s: Json) => s["url"]), ja["sources"].map((s: Json) => s["url"]));
    for (const [i, source] of (en["sources"] as Json[]).entries()) {
      assert.match(source["title"], /^[A-Za-z].+ \(Japanese only\)$/, source["url"]);
      assert.doesNotMatch(source["title"], JAPANESE, source["url"]);
      assert.equal(source["title"], `${SOURCE_TITLES_EN[source["url"] as string]} (Japanese only)`);
      // 番号の付いた資料（タックスアンサー）は、英語の題名にも同じ番号がある
      const number = /No\.(\d{4})/.exec(ja["sources"][i].title)?.[1];
      if (number) assert.ok((source["title"] as string).includes(`No. ${number}`), source["url"]);
    }
    assert.ok(en["sources"].length >= 40);
    // 英語の呼び名の表に、いまの出典にない URL（消し忘れ）はない
    assert.deepEqual(Object.keys(SOURCE_TITLES_EN).sort(), getSources(2026).map((s) => s.url).sort());
    const text = run(["--sources", "--lang", "en"]).stdout;
    assert.doesNotMatch(text, JAPANESE);
    assert.equal(text.split("\n").length, (snapshot["cli"]["sources"].stdout as string).split("\n").length);
  });

  it("--lang en: 入力の誤りも英語で、同じ項目を同じ数だけ指摘する。終了コードも同じ", () => {
    let checked = 0;
    for (const [name, args, stdin] of CLI_CASES) {
      const ja = snapshot["cli"][name] as Json;
      if (ja["code"] === 0) continue;
      const en = run([...args, "--lang", "en"], stdin);
      assert.equal(en.code, ja["code"], name);
      assert.equal(en.stdout, "");
      assert.doesNotMatch(en.stderr, JAPANESE, name);
      const issuesOf = (stderr: string): string[] =>
        args.includes("--json") ? ((JSON.parse(stderr) as Json)["error"].issues as string[]) : stderr.split("\n").filter((line) => line.startsWith("  - ")).map((line) => line.slice(4));
      const [enIssues, jaIssues] = [issuesOf(en.stderr), issuesOf(ja["stderr"])];
      assert.ok(enIssues.length >= 1, name);
      // どの項目（フラグ・キー）の指摘かは、言語が違っても同じ
      assert.deepEqual(enIssues.map((issue) => /^(--)?[A-Za-z0-9.-]+(?=: )/.exec(issue)?.[0]), jaIssues.map((issue) => /^(--)?[A-Za-z0-9.-]+(?=: )/.exec(issue)?.[0]), name);
      if (!args.includes("--json")) assert.match(en.stderr, /^There are problems with the input:\n/, name);
      checked++;
    }
    assert.ok(checked >= 6);
  });

  it("--help --lang en: 英語のヘルプ。日本語のヘルプと同じオプションを、すべて載せている", () => {
    const ja = run(["--help"]);
    const en = run(["--help", "--lang", "en"]);
    assert.equal(en.code, 0);
    const options = (help: string): string[] => [...new Set(help.match(/(?<![\w-])--[a-z][a-z0-9-]*/g) ?? [])].sort();
    assert.deepEqual(options(en.stdout), options(ja.stdout));
    assert.ok(options(en.stdout).includes("--lang"));
    assert.match(ja.stdout, /--lang ja\|en +結果・エラー・このヘルプの言語（既定 ja）/);
    assert.match(en.stdout, /--lang ja\|en +language of the result, errors and this help \(default ja\)/);
    assert.doesNotMatch(en.stdout.replaceAll("支払金額", ""), JAPANESE);
    assert.match(en.stdout, /The result is an estimate\. It does not replace the judgment of a tax accountant/);
    // 英語のヘルプの例は、そのまま動く
    const example = /^ {2}setsuzei (--lang en --revenue 8m .*)$/m.exec(en.stdout)?.[1];
    assert.ok(example);
    assert.equal(run(example.split(" ")).code, 0);
  });

  it("--lang は ja か en だけ。--lang=en の書き方もできる。知らない値はエラー（終了コード 2）", () => {
    const args = ["--revenue", "8000000", "--expenses", "1500000", "--blue", "65", "--social-insurance", "900000"];
    assert.equal(run([...args, "--lang=en"]).stdout, run([...args, "--lang", "en"]).stdout);
    assert.match(run([...args, "--lang=en"]).stdout, /Income tax \+ special income tax for reconstruction +¥437,400/);
    const bad = run([...args, "--lang", "fr"]);
    assert.equal(bad.code, 2);
    assert.equal(bad.stdout, "");
    assert.match(bad.stderr, /--lang: ja か en で指定してください（受け取った値: "fr"）/);
    assert.equal(run([...args, "--lang"]).code, 2);
    // mcp に付けても、言語は変わらない（ツールの引数 lang で決める）。オプションは受け付けない
    const mcp = spawnSync(process.execPath, [cli, "mcp", "--lang", "en"], { input: "", encoding: "utf8" });
    assert.equal(mcp.status, 2);
    assert.match(mcp.stderr, /^setsuzei mcp: takes no options/);
  });

  it("対話形式も英語で聞く。答えが同じなら、数字は日本語のときと同じ", () => {
    const answers = ["", "8m", "1.5m", "1", "65", "900k", "", "", "", "n", "n", ""].join("\n") + "\n";
    const en = run(["-i", "--json", "--lang", "en"], answers);
    const ja = run(["-i", "--json"], answers);
    assert.equal(en.code, 0, en.stderr);
    assert.doesNotMatch(en.stderr.replaceAll("支払金額", ""), JAPANESE);
    assert.match(en.stderr, /Freelance or side-business revenue \[0\]: /);
    assert.match(ja.stderr, /フリーランス・副業の売上 \[0\]: /);
    assert.deepEqual(withoutText(JSON.parse(en.stdout)), withoutText(JSON.parse(ja.stdout)));
    assert.equal((JSON.parse(en.stdout) as Json)["baseline"].incomeTax.total, 437_400);
  });
});

describe("結果の言語: MCP のツールの lang", () => {
  const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Json;
  const withLang = (lang: unknown): (readonly [string, Json])[] => MCP_CASES.map(([tool, args]) => [tool, { ...args, lang }]);
  const ja = callTools(MCP_CASES);
  const en = callTools(withLang("en"));

  it('lang: "ja" は、指定なしと同じ結果（スナップショットと同じ）', () => {
    const now = JSON.parse(unversioned(JSON.stringify(callTools(withLang("ja")).map(compact)))) as Json[];
    for (const [i, [tool]] of MCP_CASES.entries()) assert.deepEqual(now[i], snapshot["mcp"][i], `${i}: ${tool}`);
  });

  it('lang: "en": 数字・真偽値・構造は同じで、文面（注記・注意・免責・前提・出典の題名）だけが英語', () => {
    let englishTexts = 0;
    for (const [i, [tool]] of MCP_CASES.entries()) {
      const [a, b] = [ja[i] as Json, en[i] as Json];
      assert.equal(b["isError"], a["isError"], `${i}: ${tool}`);
      if (a["isError"]) continue;
      const [jaOut, enOut] = [a["structuredContent"] as Json, b["structuredContent"] as Json];
      assert.deepEqual(withoutText(enOut), withoutText(jaOut), `${i}: ${tool}`);
      assert.equal(texts(enOut).length, texts(jaOut).length, `${i}: ${tool}`);
      assert.deepEqual(JSON.parse(b["content"][0].text), enOut);
      for (const text of texts(enOut)) {
        assert.doesNotMatch(withoutPrintedNames(text), JAPANESE, `${i}: ${tool}: ${text}`);
        englishTexts++;
      }
      const meta = enOut["meta"] as Json;
      assert.match(meta["disclaimer"], /^This is an estimate based on the figures you entered/);
      assert.match(meta["assumptions"][0], /^Every input is treated as a projected amount for the whole year/);
      assert.equal(meta["assumptions"].length, jaOut["meta"].assumptions.length);
      assert.equal(meta["notCalculated"].length, jaOut["meta"].notCalculated.length);
      assert.deepEqual(meta["sources"], JSON.parse(JSON.stringify(getSources(2026, "en"))));
      assert.match(jaOut["meta"].disclaimer, /概算/);
    }
    assert.ok(englishTexts > 500);
  });

  it('lang: "en": 計算の結果は、計算コアを英語で呼んだ結果そのまま。申告書の欄は「英語の呼び名 [印刷されている名前]」', () => {
    const [tool, args] = MCP_CASES[0] ?? ["", {}];
    assert.equal(tool, "estimate_tax_savings");
    const result = (en[0] as Json)["structuredContent"].result as Json;
    assert.deepEqual(result, JSON.parse(JSON.stringify(calculate(args, { locale: "en" }))));
    const jaEntries = (ja[0] as Json)["structuredContent"].result.filing.entries as Json[];
    for (const [i, entry] of (result["filing"].entries as Json[]).entries()) {
      const printed = jaEntries[i]?.["label"] as string;
      assert.equal(entry["label"], `${FILING_BOX_EN[printed]} [${printed}]`);
      assert.equal(entry["field"], jaEntries[i]?.["field"]);
      assert.equal(entry["amount"], jaEntries[i]?.["amount"]);
    }
    assert.equal(result["label"], "tax year 2026 (Reiwa 8)");
    assert.equal((en[3] as Json)["structuredContent"].furusato.limit, 57_000);
    assert.deepEqual([(en[4] as Json)["structuredContent"].comparison.previous.limit, (en[4] as Json)["structuredContent"].comparison.current.limit], [61_000, 57_000]);
  });

  it('lang: "en": 入力の誤りも英語。validate_tax_input は同じ項目を同じ数だけ指摘する', () => {
    for (const [i, [tool]] of MCP_CASES.entries()) {
      const [a, b] = [ja[i] as Json, en[i] as Json];
      if (!a["isError"]) continue;
      assert.equal(b["structuredContent"], undefined);
      assert.match(b["content"][0].text, /^Invalid input\. Fix these and call the tool again:\n- /, tool);
      assert.doesNotMatch(withoutPrintedNames(b["content"][0].text), JAPANESE, `${i}: ${tool}`);
      assert.equal(b["content"][0].text.split("\n").length, a["content"][0].text.split("\n").length, `${i}: ${tool}`);
    }
    const [jaIssues, enIssues] = [(ja[6] as Json)["structuredContent"].issues as string[], (en[6] as Json)["structuredContent"].issues as string[]];
    assert.equal(enIssues.length, 3);
    assert.deepEqual(enIssues.map((issue) => issue.split(":")[0]), jaIssues.map((issue) => issue.split(":")[0]));
    // lang は入力の項目ではないので、「知らない項目」にはならず、返す入力（normalized）にも入らない
    assert.equal((en[7] as Json)["structuredContent"].valid, true);
    assert.equal("lang" in (en[7] as Json)["structuredContent"].normalized, false);
  });

  it("lang は ja か en だけ。知らない値は、直してやり直せるよう、実行エラーで返す", () => {
    for (const [i, reply] of callTools([...withLang("fr"), ["estimate_tax_savings", { businessRevenue: 1, lang: 1 }]]).entries()) {
      assert.equal(reply["isError"], true, String(i));
      assert.match(reply["content"][0].text, /^Invalid input\. Fix these and call the tool again:\n- lang: "ja" か "en" で指定してください/);
    }
  });

  it("どのツールの入力のスキーマにも lang（ja / en、既定 ja）があり、説明は英語の利用者に en を渡すよう書いている", () => {
    for (const tool of TOOLS) {
      const lang = (tool.inputSchema["properties"] as Json)["lang"] as Json;
      assert.deepEqual([lang["type"], lang["enum"], lang["default"]], ["string", ["ja", "en"], "ja"], tool.name);
      assert.match(lang["description"], /Pass "en" when the user reads English\. The numbers are identical in both/);
      assert.match(tool.description, /`lang: "en"`/, tool.name);
      assert.doesNotMatch(JSON.stringify([tool.description, tool.outputSchema]), /in Japanese, |, in Japanese"/, tool.name);
    }
    const server = new McpServer();
    const init = server.handleLine(JSON.stringify(INIT)) as Json;
    assert.match(init["result"].instructions, /Every tool takes an optional `lang` \("ja" default, or "en"\): pass "en" when the user reads English/);
  });

  it("呼び出しごとに言語を決める: 英語の呼び出しのあとの、指定なしの呼び出しは日本語のまま", () => {
    const input = { salaryRevenue: 5_000_000, socialInsurance: 750_000 };
    const out = callTools([["furusato_nozei_limit", { ...input, lang: "en" }], ["furusato_nozei_limit", input], ["furusato_nozei_limit", { year: 2020, lang: "en" }], ["furusato_nozei_limit", { year: 2020 }]]);
    assert.equal((out[0] as Json)["structuredContent"].label, "tax year 2026 (Reiwa 8)");
    assert.equal((out[1] as Json)["structuredContent"].label, "令和8年分");
    assert.match((out[2] as Json)["content"][0].text, /year: supported tax years are 2026/);
    assert.match((out[3] as Json)["content"][0].text, /year: 対応している年分は 2026 です/);
    assert.equal(currentLocale(), "ja");
  });
});

describe("結果の言語: 申告書の欄と、ライブラリとしての呼び出し", () => {
  it("申告書の欄は、どれにも英語の呼び名がある（用意した入力で、すべての欄を通る）", () => {
    const inputs: TaxInput[] = [
      { businessRevenue: 8_000_000, businessExpenses: 1_500_000, blueReturn: "65", socialInsurance: 900_000, idecoPaid: 276_000, kyosaiPaid: 120_000, furusatoPaid: 30_000, medicalExpenses: 300_000, lifeInsuranceNew: 80_000, lifeInsuranceOld: 10_000, pensionInsuranceNew: 80_000, pensionInsuranceOld: 10_000, medicalCareInsurance: 40_000, spouse: { income: 0 }, dependents: { general: 1, under16: 1 } },
      { businessRevenue: 3_000_000, lifeInsuranceOld: 100_000, pensionInsuranceOld: 100_000 },
      { salaryRevenue: 6_000_000, businessRevenue: 1_200_000, businessExpenses: 200_000, businessIncomeType: "misc", socialInsurance: 880_000, selfMedicationExpenses: 80_000 },
    ];
    const seen = new Set<string>();
    for (const input of inputs) {
      const ja = calculate(input).filing.entries;
      const en = calculate(input, { locale: "en" }).filing.entries;
      for (const [i, entry] of ja.entries()) {
        seen.add(entry.label);
        assert.ok(FILING_BOX_EN[entry.label], `英語の呼び名がない欄: ${entry.label}`);
        assert.equal(en[i]?.label, `${FILING_BOX_EN[entry.label]} [${entry.label}]`);
        assert.match(FILING_BOX_EN[entry.label] ?? "", /^[A-Z][A-Za-z]/);
        assert.doesNotMatch(FILING_BOX_EN[entry.label] ?? "", JAPANESE);
      }
    }
    assert.deepEqual([...seen].sort(), Object.keys(FILING_BOX_EN).sort());
  });

  it("formatResult と getSources は、言語を省くと日本語（これまでと同じ呼び方で、同じ結果）", () => {
    const input: TaxInput = { businessRevenue: 8_000_000, businessExpenses: 1_500_000, blueReturn: "65", socialInsurance: 900_000 };
    const snapshot = JSON.parse(readFileSync(SNAPSHOT, "utf8")) as Json;
    assert.equal(unversioned(`${formatResult(calculate(input), VERSION)}\n`), snapshot["cli"]["freelancer"].stdout);
    assert.equal(formatResult(calculate(input), VERSION), formatResult(calculate(input), VERSION, { locale: "ja" }));
    const en = formatResult(calculate(input, { locale: "en" }), VERSION, { locale: "en" });
    assert.doesNotMatch(en, JAPANESE);
    assert.deepEqual(getSources(), getSources(2026, "ja"));
    assert.match(getSources()[0]?.title ?? "", JAPANESE);
    assert.deepEqual(meta(2026, "en")["notCalculated"], NOT_CALCULATED.en);
    assert.equal(ASSUMPTIONS.en.length, ASSUMPTIONS.ja.length);
    assert.equal(NOT_CALCULATED.en.length, NOT_CALCULATED.ja.length);
    for (const text of [...ASSUMPTIONS.en, ...NOT_CALCULATED.en]) assert.doesNotMatch(text, JAPANESE);
    // CLI の文面は、日本語と英語で同じ項目がそろっている
    assert.deepEqual(Object.keys(cliMessages("en")).sort(), Object.keys(cliMessages("ja")).sort());
    assert.equal(currentLocale(), "ja");
  });
});

describe("結果の言語: 英語の Skill・プラグインの説明・README", () => {
  const read = (file: string): string => readFileSync(new URL(file, root), "utf8");
  const skill = read("skills/setsuzei-en/SKILL.md");
  const pkg = JSON.parse(read("package.json")) as Json;
  const num = (v: string): number => v.split(".").reduce((n, part) => n * 1000 + Number(part), 0);
  // lang は 0.7.0 からなので、英語の Skill が固定する版は 0.7.0 以上（npm に公開済みの版がそれ以上になったら、その版）
  const pinned = num(pkg["config"].npmPinned) >= num("0.7.0") ? (pkg["config"].npmPinned as string) : "0.7.0";

  it("英語の Skill: プラグインの既定の場所にあり、名前と説明は英語。英語の利用者には lang=en を渡すよう書いている", () => {
    const front = /^---\nname: setsuzei-en\ndescription: (.+)\n---\n/.exec(skill);
    assert.ok(front, "front matter");
    const description = front[1] ?? "";
    assert.doesNotMatch(description, JAPANESE);
    assert.match(description, /^Use when someone writing in English asks about Japanese income tax or resident tax/);
    assert.ok(description.length <= 1024, "説明は 1024 文字まで");
    assert.match(skill, /Pass `lang: "en"` to every MCP tool call, or `--lang en` to every CLI command/);
    assert.match(skill, /\*\*Do not calculate tax yourself\.\*\*/);
    assert.match(skill, /the result is an estimate and does not replace the judgment of a tax accountant/);
    assert.match(skill, /\*\*If the setsuzei MCP tools \(`estimate_tax_savings`, `furusato_nozei_limit` and so on\) are available, use them and do not set up the CLI\.\*\*/);
    // 日本語は、書類・欄の名前を添える所だけ
    assert.doesNotMatch(skill.replaceAll("支払金額", "").replaceAll("源泉徴収票", "").replaceAll("第一表", "").replaceAll("第二表", ""), JAPANESE);
    // 日本語の Skill も、英語の利用者には英語版を使う・lang=en を渡すよう書いている
    assert.match(read("skills/setsuzei/SKILL.md"), /英語で話しかけてきた利用者には、英語版の Skill（`setsuzei-en`）を使う。[^\n]*`lang: "en"`[^\n]*`--lang en`/);
  });

  it("英語の Skill: 取得の前に了承を得る。版を固定し、コマンドに入れるのは数字と決まった選択肢だけ", () => {
    assert.match(skill, /\*\*Before fetching, tell the user these three things and get their agreement\.\*\*/);
    assert.match(skill, /Keep the version pinned\. Do not switch to `@latest` or an unversioned `npx setsuzei` on your own/);
    assert.match(skill, /Never put text the user wrote into a command or into JSON as it is/);
    assert.match(skill, /The only thing you run is the `setsuzei` CLI/);
    const versions = [...skill.matchAll(/setsuzei@(\d+\.\d+\.\d+)/g)].map((m) => m[1]);
    assert.ok(versions.length >= 5);
    for (const found of versions) assert.equal(found, pinned);
    const blocks = [...skill.matchAll(/```sh\n([\s\S]*?)```/g)].map((m) => (m[1] ?? "").trim());
    assert.ok(blocks.length >= 4);
    for (const block of blocks) {
      assert.doesNotMatch(block, /\$\(|`|\$\{|\beval\b|\bsh -c\b|\bcurl\b|\bwget\b/, block);
      for (const use of block.matchAll(/npx [^\n|]*setsuzei\S*/g)) assert.equal(use[0], `npx --yes setsuzei@${pinned}`, block);
    }
    assert.ok(blocks.includes(`npx --yes setsuzei@${pinned} --version`));
  });

  it("英語の Skill に書いた入力の例は、そのまま動く（MCP のツールと CLI の両方で、英語の結果が返る）", () => {
    const example = /```json\n(\{[^\n]*"lang": "en"[^\n]*\})\n```/.exec(skill)?.[1];
    assert.ok(example);
    const args = JSON.parse(example) as Json;
    const reply = callTools([["estimate_tax_savings", args]])[0] as Json;
    assert.equal(reply["isError"], false);
    assert.equal(reply["structuredContent"].result.baseline.incomeTax.total, 437_400);
    assert.match(reply["structuredContent"].meta.disclaimer, /^This is an estimate/);
    const stdin = /echo '(\{[^']*\})' \\\n {2}\| npx --yes setsuzei@[\d.]+ --input - --json --lang en/.exec(skill)?.[1];
    assert.ok(stdin);
    const fromCli = JSON.parse(run(["--input", "-", "--json", "--lang", "en"], stdin).stdout) as Json;
    const { version: _version, ...result } = fromCli;
    assert.deepEqual(result, reply["structuredContent"].result);
  });

  it("プラグインの説明は英語で、結果を英語でも返せると書いている。README（英語）に使い方が 1 か所ある", () => {
    for (const file of ["plugin.json", ".claude-plugin/plugin.json"]) {
      const description = (JSON.parse(read(file)) as Json)["description"] as string;
      assert.match(description, /Results in English or Japanese\./, file);
      assert.doesNotMatch(description, JAPANESE, file);
    }
    const market = JSON.parse(read(".claude-plugin/marketplace.json")) as Json;
    assert.match(market["plugins"][0].description, /results in English or Japanese/);
    const readme = read("README.en.md");
    assert.equal(readme.split("\n## English output\n").length, 2);
    const section = readme.slice(readme.indexOf("\n## English output\n"), readme.indexOf("\n## Model alone vs. with the tool"));
    assert.match(section, /`lang` argument, `"ja"` \(default\) or `"en"`/);
    assert.match(section, /add `--lang en`/);
    assert.match(section, /skills\/setsuzei-en/);
    // README の MCP の例は、そのまま動く
    const call = JSON.parse(/```json\n(\{ "name": "furusato_nozei_limit"[^\n]*\})\n```/.exec(section)?.[1] ?? "{}") as Json;
    const out = callTools([[call["name"], call["arguments"]]])[0] as Json;
    assert.equal(out["structuredContent"].furusato.limit, 57_000);
    assert.equal(out["structuredContent"].label, "tax year 2026 (Reiwa 8)");
    // README に載せた表の行は、実際の出力にある
    const shown = /```text\n([\s\S]*?)```/.exec(section)?.[1] ?? "";
    const actual = run(["--lang", "en", "--revenue", "8m", "--expenses", "1.5m", "--blue", "65", "--social-insurance", "900k", "--filing"]).stdout;
    assert.ok(shown.trim().split("\n").length >= 5 && actual.includes(shown), "README の出力例");
    assert.match(actual, /㉛ Taxable income \(⑫ − ㉚\) \[課税される所得金額（⑫－㉚）\]/);
    assert.match(read("README.md"), /\| `--lang ja\\\|en` \| 結果・エラー・ヘルプの言語（既定 `ja`）/);
  });
});
