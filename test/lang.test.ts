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
import { VERSION } from "../src/version.js";

const cli = fileURLToPath(new URL("../src/cli.js", import.meta.url));
// コンパイル後は .test-dist/test/ にあるので、リポジトリのルートは 2 つ上
const root = new URL("../../", import.meta.url);
const SNAPSHOT = new URL("test/snapshots/ja-output.json", root);
type Json = Record<string, any>;

/** 版の番号は版を上げるたびに変わるので、印に置き換えて比べる */
const unversioned = (text: string): string => text.split(VERSION).join("<VERSION>");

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
