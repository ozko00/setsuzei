import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  blueRows,
  contributionRows,
  CROSS_CHECKS,
  EXAMPLE_INCOMES,
  exampleInput,
  furusatoRows,
  IDECO_FULL,
  KYOSAI_FULL,
  pageLinks,
  renderSite,
  REPO_URL,
  SITE_URL,
  scanYear,
  siteUrls,
  YEAR_FAMILIES,
  YEAR_SALARIES,
  YEAR_SCAN,
  yearCell,
  yearOutOfPocket,
  yearSalaryInput,
  yearSalaryRows,
  yen,
} from "../site/pages.js";
import { renderSiteEn } from "../site/pages-en.js";
import { flagsToInput, INPUT_BOOLEAN_FLAGS, INPUT_STRING_FLAGS, type InputFlags } from "../src/cli/flags.js";
import { calculate, compareFurusatoLimit, getSources, type TaxInput } from "../src/index.js";

// コンパイル後は .test-dist/test/ にあるので、リポジトリのルートは 2 つ上
const docs = join(fileURLToPath(new URL("../../", import.meta.url)), "docs");
const site = renderSite();
const pages = [...site].filter(([path]) => path.endsWith("/index.html"));
const index = readFileSync(join(docs, "index.html"), "utf8");

const manLabel = (n: number): string => `${(n / 10_000).toLocaleString("en-US")} 万円`;

const KEYWORDS: Record<string, string> = {
  "furusato-nozei-freelance": "ふるさと納税 上限 計算 フリーランス",
  "ideco-kojin-jigyonushi": "iDeCo 節税 シミュレーション 個人事業主",
  "shokibo-kyosai-setsuzei": "小規模企業共済 節税額 シミュレーション",
  "aoiro-shinkoku-65-55-10": "青色申告特別控除 65万 55万 10万 違い",
  "furusato-nozei-jogen-reiwa8": "ふるさと納税 上限 下がる 令和8年 基礎控除",
  "iryohi-kojo-self-medication": "医療費控除 セルフメディケーション どっちが得 計算",
  "kakutei-shinkokusho-kakikata": "確定申告書 どこに書く 第一表 第二表",
};

/** 計算例の表が「所得別の 7 行」になっているページ（ほかのページは、表の作りがページごとに違う） */
const INCOME_TABLE_SLUGS = ["furusato-nozei-freelance", "ideco-kojin-jigyonushi", "shokibo-kyosai-setsuzei", "aoiro-shinkoku-65-55-10"];

/** 令和 7 年分と令和 8 年分を比べるページ（表の作りがほかのページと違う） */
const YEAR_SLUG = "furusato-nozei-jogen-reiwa8";

describe("検索語ごとのページ: 生成結果とコミット済みのファイル", () => {
  it("docs/ のファイルは、いまの計算コアから生成した結果と一致する（npm run build:site の実行漏れを検出）", () => {
    assert.equal(pages.length, 7);
    for (const [path, content] of site) {
      assert.equal(readFileSync(join(docs, path), "utf8"), content, path);
    }
  });

  it("題名・h1・説明文に検索語がそのまま入っていて、説明文は検索語の先頭の語で始まる", () => {
    for (const [path, html] of pages) {
      const slug = path.replace("/index.html", "");
      const words = (KEYWORDS[slug] ?? "").split(" ");
      assert.ok(words.length >= 3, slug);
      const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
      const h1 = /<h1>([^<]*)<\/h1>/.exec(html)?.[1] ?? "";
      const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? "";
      for (const text of [title, h1, description]) {
        for (const word of words) assert.ok(text.includes(word), `${slug}: 「${word}」がない: ${text}`);
      }
      const first = words[0] ?? "";
      assert.ok(title.startsWith(first) && h1.startsWith(first) && description.startsWith(first), slug);
      assert.ok(description.length >= 80 && description.length <= 160, `${slug}: 説明文 ${description.length} 文字`);
    }
  });

  it("ページごとに題名・h1・説明文が違う（言い換えの量産になっていない）", () => {
    for (const pattern of [/<title>([^<]*)<\/title>/, /<h1>([^<]*)<\/h1>/, /<meta name="description" content="([^"]*)"/]) {
      const values = [index, ...pages.map(([, html]) => html)].map((html) => pattern.exec(html)?.[1]);
      assert.equal(new Set(values).size, values.length);
    }
  });

  it("計算式と根拠・計算例の表・よくある質問・出典が、JavaScript なしで読める HTML 本文にある", () => {
    for (const [path, html] of pages) {
      const body = html.replace(/<script[\s\S]*?<\/script>/g, "");
      const isYear = path === `${YEAR_SLUG}/index.html`;
      const examplesHeading = isYear ? "年収別の比較表" : path.startsWith("kakutei-shinkokusho-kakikata/") ? "記入例（所得 500 万円のフリーランス）" : "計算例";
      for (const heading of ["計算式と根拠", examplesHeading, "よくある質問", "根拠にした一次情報"]) {
        assert.ok(body.includes(`<h2>${heading}</h2>`), `${path}: ${heading}`);
      }
      assert.match(body, /<table class="examples">/);
      if (INCOME_TABLE_SLUGS.some((slug) => path === `${slug}/index.html`)) {
        assert.equal((body.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0].match(/<tr>/g) ?? []).length, EXAMPLE_INCOMES.length, path);
      }
      assert.ok((body.match(/<h3>/g) ?? []).length >= 4, path);
      assert.match(body, /概算です/);
      assert.match(body, /税理士や税務署/);
    }
  });
});

describe("検索語ごとのページ: 計算例の表の数字は計算コアの結果そのもの", () => {
  const page = (slug: string): string => site.get(`${slug}/index.html`) ?? "";
  /** 表の本体から、行ごとのセルの文字列を取り出す */
  const cells = (html: string): string[][] =>
    [...(html.match(/<tbody>[\s\S]*?<\/tbody>/)?.[0] ?? "").matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
      [...(row[1] ?? "").matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((c) => c[1] ?? ""),
    );

  it("ふるさと納税: 独身・家族あり・iDeCo 満額の上限を、表とは別に calculate で求めた値と比べる", () => {
    const table = cells(page("furusato-nozei-freelance"));
    EXAMPLE_INCOMES.forEach((income, i) => {
      const common = { businessRevenue: income, blueReturn: "65", socialInsurance: income * 0.15 } as const;
      assert.deepEqual(table[i], [
        manLabel(income),
        yen(calculate(common).measures.furusato.limit),
        yen(calculate({ ...common, spouse: { income: 0 }, dependents: { general: 1 } }).measures.furusato.limit),
        yen(calculate({ ...common, idecoPaid: 816_000 }).measures.furusato.limit),
      ]);
    });
    // 家族がいる・掛金を払うと、上限は下がる
    for (const r of furusatoRows()) assert.ok(r.family < r.single && r.withIdeco < r.single, String(r.income));
  });

  it("iDeCo・小規模企業共済: 節税額は「掛金あり・なしの税額の差」と一致し、掛金 ×（税率 × 1.021 + 10%）を超えない", () => {
    for (const [slug, kind, monthly] of [
      ["ideco-kojin-jigyonushi", "ideco", [10_000, 23_000, 50_000, 68_000]],
      ["shokibo-kyosai-setsuzei", "kyosai", [10_000, 30_000, 50_000, 70_000]],
    ] as const) {
      const table = cells(page(slug));
      const rows = contributionRows(kind);
      EXAMPLE_INCOMES.forEach((income, i) => {
        const base = { businessRevenue: income, blueReturn: "65", socialInsurance: income * 0.15 } as const;
        const before = calculate(base).baseline;
        const expected = monthly.map((m) => {
          const paid = kind === "ideco" ? { idecoPaid: m * 12 } : { kyosaiPaid: m * 12 };
          return before.totalTax - calculate({ ...base, ...paid }).baseline.totalTax;
        });
        assert.deepEqual(rows[i]?.savings, expected, `${kind} ${income}`);
        assert.deepEqual(table[i], [manLabel(income), `${before.incomeTax.marginalRatePercent}%`, ...expected.map(yen)]);
        expected.forEach((saving, j) => {
          const upper = ((monthly[j] ?? 0) * 12 * (before.incomeTax.marginalRatePercent * 1.021 + 10)) / 100;
          assert.ok(saving > 0 && saving <= upper + 200, `${kind} ${income} ${monthly[j]}: ${saving} > ${upper}`);
        });
      });
    }
    assert.equal(IDECO_FULL, 816_000);
    assert.equal(KYOSAI_FULL, 840_000);
  });

  it("青色申告特別控除: 白色との差は区分ごとの税額の差と一致し、控除が大きいほど減る", () => {
    const table = cells(page("aoiro-shinkoku-65-55-10"));
    const rows = blueRows();
    EXAMPLE_INCOMES.forEach((income, i) => {
      const tax = (blueReturn: "none" | "10" | "55" | "65"): number =>
        calculate({ businessRevenue: income, blueReturn, socialInsurance: income * 0.15 }).baseline.totalTax;
      const r = rows[i];
      assert.ok(r);
      assert.deepEqual([r.s10, r.s55, r.s65, r.diff65vs55], [tax("none") - tax("10"), tax("none") - tax("55"), tax("none") - tax("65"), tax("55") - tax("65")]);
      assert.deepEqual(table[i], [manLabel(income), yen(r.s10), yen(r.s55), yen(r.s65), yen(r.diff65vs55)]);
      assert.ok(0 < r.s10 && r.s10 < r.s55 && r.s55 < r.s65);
    });
  });

  it("本文で引いている例（所得 500 万円、所得 120 万円）の金額も計算コアの結果", () => {
    const e500 = calculate(exampleInput(5_000_000));
    assert.ok(page("furusato-nozei-freelance").includes(`上限の目安は ${yen(e500.measures.furusato.limit)} ですが`));
    const ideco500 = calculate(exampleInput(5_000_000, { idecoAdditional: IDECO_FULL })).measures.ideco.saving.total;
    assert.ok(page("ideco-kojin-jigyonushi").includes(`合わせて年 ${yen(ideco500)} 減ります`));
    const kyosai500 = calculate(exampleInput(5_000_000, { kyosaiAdditional: KYOSAI_FULL })).measures.kyosai.saving.total;
    assert.ok(page("shokibo-kyosai-setsuzei").includes(`合わせて年 ${yen(kyosai500)} 減ります`));
    // 「課税所得がなければ減らない」の例は、実際に 0 円になる入力を使っている
    const low = calculate(exampleInput(1_200_000, { idecoAdditional: IDECO_FULL }));
    assert.equal(low.baseline.incomeTax.taxableIncome, 0);
    assert.equal(low.measures.ideco.saving.total, 0);
  });
});

describe("令和7年分と令和8年分の比較のページ: 表と本文の数字は計算コアの結果そのもの", () => {
  const html = site.get(`${YEAR_SLUG}/index.html`) ?? "";
  /** caption で表を選び、行ごとのセルの文字列を取り出す */
  const tableCells = (caption: string): string[][] => {
    const table = new RegExp(`<caption>${caption}</caption>[\\s\\S]*?<tbody>([\\s\\S]*?)</tbody>`).exec(html)?.[1] ?? "";
    return [...table.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
      [...(row[1] ?? "").matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((c) => c[1] ?? ""),
    );
  };

  it("給与収入別の表: 表とは別に compareFurusatoLimit で求めた値と一致する", () => {
    const table = tableCells("給与収入別のふるさと納税の上限の目安（令和7年分 → 令和8年分）");
    assert.equal(table.length, YEAR_SALARIES.length);
    YEAR_SALARIES.forEach((salary, i) => {
      const expected = YEAR_FAMILIES.map((f) => yearCell(compareFurusatoLimit({ salaryRevenue: salary, socialInsurance: salary * 0.15, ...f.input })));
      assert.deepEqual(table[i], [manLabel(salary), ...expected]);
    });
    // 下がる行も、変わらない行も載っている（下がる人だけを並べていない）
    const all = yearSalaryRows().flatMap((r) => r.cells);
    assert.ok(all.some((c) => c.difference < 0) && all.filter((c) => c.difference === 0).length > all.length / 2);
    assert.ok(all.every((c) => c.difference <= 0));
  });

  it("内訳の表: 1 万円きざみの走査の件数と一致し、上がる収入は 1 つもない", () => {
    const table = tableCells("上限の目安が下がる人・変わらない人・上がる人の内訳");
    assert.equal(table.length, YEAR_FAMILIES.length + 1);
    YEAR_FAMILIES.forEach((f, i) => {
      // 走査は、ページの関数を使わずに数え直す
      let lower = 0;
      let same = 0;
      let higher = 0;
      for (let salary: number = YEAR_SCAN.from; salary <= YEAR_SCAN.to; salary += YEAR_SCAN.step) {
        const d = compareFurusatoLimit({ salaryRevenue: salary, socialInsurance: salary * 0.15, ...f.input }).difference;
        if (d < 0) lower++;
        else if (d === 0) same++;
        else higher++;
      }
      const count = (n: number): string => `${n.toLocaleString("en-US")} 通り`;
      assert.deepEqual(table[i]?.slice(1, 4), [count(lower), count(same), count(higher)], f.label);
      assert.equal(higher, 0);
      assert.ok(same > lower * 5, `${f.label}: 変わらない収入のほうがずっと多い`);
      const scan = scanYear((amount) => yearSalaryInput(amount, f.input));
      assert.deepEqual([scan.lower, scan.same, scan.higher, scan.total], [lower, same, higher, lower + same + higher]);
    });
  });

  it("本文で引いている例（給与収入 500 万円・600 万円・200 万円、自己負担）の金額も計算コアの結果", () => {
    const c500 = compareFurusatoLimit({ salaryRevenue: 5_000_000, socialInsurance: 750_000 });
    assert.deepEqual([c500.previous.limit, c500.current.limit], [61_000, 57_000]);
    assert.ok(html.includes(`給与収入 500 万円・独身は ${yen(61_000)} → ${yen(57_000)}`));
    const c600 = compareFurusatoLimit({ salaryRevenue: 6_000_000, socialInsurance: 900_000 });
    assert.equal(c600.difference, 0);
    assert.ok(html.includes(`600 万円・独身は ${yen(c600.current.limit)} のまま`));
    const c200 = compareFurusatoLimit({ salaryRevenue: 2_000_000, socialInsurance: 300_000 });
    assert.ok(html.includes(`${yen(c200.previous.limit)} → ${yen(c200.current.limit)} です`));
    // 自己負担: 寄附額 −（寄附なしの税額 − 寄附ありの税額）
    const input = { salaryRevenue: 5_000_000, socialInsurance: 750_000 };
    const burden = (donation: number): number =>
      donation - (calculate(input).baseline.totalTax - calculate({ ...input, furusatoPaid: donation }).baseline.totalTax);
    assert.equal(yearOutOfPocket(input, 57_000), burden(57_000));
    assert.equal(burden(57_000), 2_000);
    assert.ok(burden(61_000) > burden(57_000));
    assert.ok(html.includes(`を令和8年分（2026年中）に寄附すると、自己負担は ${yen(burden(61_000))} になります`));
  });

  it("題名・見出し・冒頭で、影響が一部の所得帯に限られることを述べている（全員が下がると読める書き方をしない）", () => {
    const lead = /<p class="lead">([^<]*)<\/p>/.exec(html)?.[1] ?? "";
    assert.match(lead, /一部の所得帯/);
    assert.match(lead, /多くの人は変わらず/);
    const description = /<meta name="description" content="([^"]*)"/.exec(html)?.[1] ?? "";
    assert.match(description, /一部の所得帯だけ/);
    const title = /<title>([^<]*)<\/title>/.exec(html)?.[1] ?? "";
    const h1 = /<h1>([^<]*)<\/h1>/.exec(html)?.[1] ?? "";
    for (const text of [title, h1]) assert.doesNotMatch(text, /全員|必ず|大幅|激減|損/);
    // 公的な早見表は改正前のもので、数字は条文からの計算であることを明記している
    assert.match(html, /令和8年分を反映した公的な早見表は、確認した範囲では見つかりませんでした。このページの令和8年分の数字は、上の条文から計算したものです。/);
    // 根拠: 条文と財務省の解説
    assert.ok(html.includes("https://laws.e-gov.go.jp/law/325AC0000000226/20260401_508AC0000000002"));
    assert.ok(html.includes("https://www.mof.go.jp/tax_policy/tax_reform/outline/fy2026/explanation/PDF/p0921-0989.pdf"));
  });
});

describe("早見表と冒頭の結論: 数字は計算コアの結果で、ページに書いたコマンドで同じ値が出る", () => {
  const YEAR = site.get(`${YEAR_SLUG}/index.html`) ?? "";
  const IDECO = site.get("ideco-kojin-jigyonushi/index.html") ?? "";
  const siteEn = renderSiteEn();
  const YEAR_EN = siteEn.get("en/furusato-nozei-limit-2026/index.html") ?? "";
  const IDECO_EN = siteEn.get("en/ideco-tax-savings-self-employed/index.html") ?? "";
  const tableCells = (html: string, caption: string): string[][] => {
    const start = html.indexOf(`<caption>${caption}`);
    assert.ok(start >= 0, caption);
    const body = /<tbody>([\s\S]*?)<\/tbody>/.exec(html.slice(start))?.[1] ?? "";
    return [...body.matchAll(/<tr>([\s\S]*?)<\/tr>/g)].map((row) =>
      [...(row[1] ?? "").matchAll(/<t[hd][^>]*>([^<]*)<\/t[hd]>/g)].map((c) => c[1] ?? ""),
    );
  };
  /** ページに書いたコマンドを、CLI と同じ変換（flagsToInput）に通して計算する */
  const run = (command: string): ReturnType<typeof calculate> => {
    const words = command.split(" ");
    assert.deepEqual(words.slice(0, 2), ["npx", "setsuzei"]);
    const flags: Record<string, string> = {};
    for (let i = 2; i < words.length; i += 2) {
      const flag = words[i] ?? "";
      assert.match(flag, /^--[a-z-]+$/);
      flags[flag.slice(2)] = words[i + 1] ?? "";
    }
    return calculate(flagsToInput(flags as InputFlags) as TaxInput);
  };
  const SALARIES = [300, 350, 400, 450, 500, 550, 600, 650, 700, 750, 800, 850, 900, 950, 1000, 1200, 1500, 2000, 2500].map((n) => n * 10_000);
  const FAMILIES: TaxInput[] = [{}, { spouse: { income: 0 } }, { dependents: { general: 1 } }, { spouse: { income: 0 }, dependents: { general: 1 } }];

  it("ふるさと納税の早見表: 給与収入 × 家族構成の上限を、表とは別に calculate で求めた値と比べる", () => {
    const table = tableCells(YEAR, "給与収入・家族構成別のふるさと納税の上限の目安（令和8年分・2026年中の寄附）");
    assert.equal(table.length, SALARIES.length);
    SALARIES.forEach((salary, i) => {
      const limits = FAMILIES.map((family) => calculate({ salaryRevenue: salary, socialInsurance: salary * 0.15, ...family }).measures.furusato.limit);
      assert.deepEqual(table[i], [manLabel(salary), ...limits.map(yen)]);
      // 令和 7 年分との比較（compareFurusatoLimit）の令和 8 年分の額とも同じ
      FAMILIES.forEach((family, j) => {
        assert.equal(compareFurusatoLimit({ salaryRevenue: salary, socialInsurance: salary * 0.15, ...family }).current.limit, limits[j]);
      });
      // 家族がいると上限は上がらない。どの欄も目安が出ている
      const [single = 0, couple = 0, workingChild = 0, coupleChild = 0] = limits;
      assert.ok(coupleChild > 0 && coupleChild <= couple && couple <= single && coupleChild <= workingChild && workingChild <= single, String(salary));
    });
  });

  it("iDeCo の早見表: 上限まで拠出したときの所得税・住民税の減る額は、掛金あり・なしの税額の差", () => {
    const table = tableCells(IDECO, "所得別: iDeCo を上限（月 68,000 円・年 81.6 万円）まで拠出したときの節税額");
    assert.equal(table.length, EXAMPLE_INCOMES.length);
    EXAMPLE_INCOMES.forEach((income, i) => {
      const base = { businessRevenue: income, blueReturn: "65", socialInsurance: income * 0.15 } as const;
      const before = calculate(base).baseline;
      const after = calculate({ ...base, idecoPaid: 816_000 }).baseline;
      const incomeTax = before.incomeTax.total - after.incomeTax.total;
      const residentTax = before.residentTax.total - after.residentTax.total;
      const total = before.totalTax - after.totalTax;
      assert.equal(incomeTax + residentTax, total);
      assert.deepEqual(table[i], [manLabel(income), yen(816_000), yen(incomeTax), yen(residentTax), yen(total), `${Math.round((total / 816_000) * 1000) / 10}%`]);
      assert.equal(residentTax, 81_600, "住民税は掛金の 10%");
    });
  });

  it("ページに書いたコマンドを実行すると、横に書いた金額になる（日本語版と英語版）", () => {
    const jaCommands = (html: string): [string, string][] =>
      [...html.matchAll(/<code>(npx setsuzei [^<]*)<\/code> → ([\d,]+ 円)<\/li>/g)].map((m) => [m[1] ?? "", m[2] ?? ""]);
    const year = jaCommands(YEAR);
    assert.equal(year.length, FAMILIES.length);
    const row500 = tableCells(YEAR, "給与収入・家族構成別のふるさと納税の上限の目安（令和8年分・2026年中の寄附）")[4] ?? [];
    year.forEach(([command, amount], i) => {
      assert.equal(yen(run(command).measures.furusato.limit), amount, command);
      assert.equal(row500[i + 1], amount, command);
    });
    assert.equal(year[0]?.[0], "npx setsuzei --salary 500万 --social-insurance 75万");
    const ideco = jaCommands(IDECO);
    assert.equal(ideco.length, 1);
    assert.equal(ideco[0]?.[0], "npx setsuzei --revenue 500万 --blue 65 --social-insurance 75万 --ideco-add 81.6万");
    assert.equal(yen(run(ideco[0]?.[0] ?? "").measures.ideco.saving.total), ideco[0]?.[1]);

    // 英語版: --json を付けて、項目名で読む
    const enYear = [...YEAR_EN.matchAll(/<code>(npx setsuzei [^<]*) --json<\/code> → ([\d,]+)<\/li>/g)];
    assert.equal(enYear.length, FAMILIES.length);
    enYear.forEach((m, i) => {
      assert.equal(run(m[1] ?? "").measures.furusato.limit, Number((m[2] ?? "").replace(/,/g, "")));
      assert.equal(run(m[1] ?? "").measures.furusato.limit, run(year[i]?.[0] ?? "").measures.furusato.limit);
    });
    const enIdeco = /<li><code>(npx setsuzei [^<]*) --json<\/code> → <code>measures\.ideco\.saving\.total<\/code> is ([\d,]+)</.exec(IDECO_EN);
    assert.ok(enIdeco);
    assert.equal(run(enIdeco[1] ?? "").measures.ideco.saving.total, Number((enIdeco[2] ?? "").replace(/,/g, "")));
  });

  it("冒頭の結論: h1 のすぐあと（説明文より前）に、誰がいくらまでかを金額で書いている", () => {
    const answer = (html: string): string => /<h1>[^<]*<\/h1>\n  <p class="answer">([\s\S]*?)<\/p>\n  <p class="lead">/.exec(html)?.[1] ?? "";
    const limit = (salary: number): string => yen(calculate({ salaryRevenue: salary, socialInsurance: salary * 0.15 }).measures.furusato.limit);
    assert.ok(
      answer(YEAR).includes(`給与収入 300 万円・独身で ${limit(3_000_000)}、500 万円で ${limit(5_000_000)}、700 万円で ${limit(7_000_000)}、1,000 万円で ${limit(10_000_000)} です。`),
      answer(YEAR),
    );
    const saving = (income: number): string =>
      yen(calculate(exampleInput(income, { idecoAdditional: IDECO_FULL })).measures.ideco.saving.total);
    assert.ok(answer(IDECO).includes("月 5,000 円から月 68,000 円（年 81.6 万円）までです。"), answer(IDECO));
    assert.ok(answer(IDECO).includes(`所得 300 万円で年 ${saving(3_000_000)}、500 万円で年 ${saving(5_000_000)}、800 万円で年 ${saving(8_000_000)} 減ります`), answer(IDECO));
    for (const html of [YEAR_EN, IDECO_EN]) assert.match(answer(html), /^<strong>/);
    // よくある質問で引いている例（iDeCo・その他の所得控除があるときの上限）
    const input = { salaryRevenue: 5_000_000, socialInsurance: 750_000 };
    const withIdeco = calculate({ ...input, idecoPaid: 276_000 }).measures.furusato.limit;
    const withOther = calculate({ ...input, otherDeductions: 100_000 }).measures.furusato.limit;
    assert.ok(withIdeco < 57_000 && withOther < 57_000);
    assert.ok(YEAR.includes(`（月 23,000 円）あると ${yen(withIdeco)}、医療費控除などの所得控除が 10 万円あると ${yen(withOther)} です`));
  });
});

describe("検索語ごとのページ: リンクと公開まわり", () => {
  it("外部へのリンクは、出典一覧にある一次情報と、このリポジトリだけ", () => {
    const allowed = new Set(getSources().map((s) => s.url));
    // 令和 7 年分との比較のページだけは、独立した計算との突き合わせとして第三者の解説にも張る
    const crossChecks = new Set<string>(CROSS_CHECKS.map((x) => x.url));
    for (const [path, html] of pages) {
      const body = html.replace(/<head>[\s\S]*?<\/head>/, "");
      const external = [...body.matchAll(/href="(https?:[^"]+)"/g)].map((m) => (m[1] ?? "").replace(/&amp;/g, "&"));
      assert.ok(external.length >= 5, path);
      for (const url of external) {
        const crossCheck = path === `${YEAR_SLUG}/index.html` && crossChecks.has(url);
        assert.ok(allowed.has(url) || url.startsWith(REPO_URL) || crossCheck, `${path}: 出典一覧にない外部リンク ${url}`);
      }
    }
  });

  it("内部リンク: 各ページはトップとほかのすべてのページへ、トップはすべてのページへ張っている", () => {
    const slugs = pages.map(([path]) => path.replace("/index.html", ""));
    for (const [path, html] of pages) {
      const self = path.replace("/index.html", "");
      assert.match(html, /<a [^>]*href="\.\.\/"/);
      for (const slug of slugs) {
        if (slug !== self) assert.ok(html.includes(`href="../${slug}/"`), `${path} → ${slug}`);
      }
    }
    for (const { slug, label } of pageLinks()) {
      assert.ok(index.includes(`<a href="${slug}/">${label}</a>`), `トップ → ${slug}`);
      assert.ok(existsSync(join(docs, slug, "index.html")));
    }
  });

  it("sitemap.xml に全ページ、robots.txt に sitemap の場所がある", () => {
    const sitemap = site.get("sitemap.xml") ?? "";
    const locs = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    assert.deepEqual(locs, siteUrls());
    assert.equal(locs.length, 16);
    assert.equal(locs[0], SITE_URL);
    assert.match(site.get("robots.txt") ?? "", new RegExp(`^Sitemap: ${SITE_URL}sitemap\\.xml$`, "m"));
    // テキスト形式のサイトマップ: sitemap.xml と同じ URL を、1 行に 1 つ（ほかの文字を入れない）
    const text = site.get("sitemap.txt") ?? "";
    assert.deepEqual(text.trimEnd().split("\n"), locs);
    assert.ok(text.endsWith("\n") && !/[<>\s]/.test(text.replace(/\n/g, "")));
    assert.match(site.get("robots.txt") ?? "", new RegExp(`^Sitemap: ${SITE_URL}sitemap\\.txt$`, "m"));
    // canonical は sitemap の URL と同じ
    for (const [path, html] of pages) {
      assert.ok(html.includes(`<link rel="canonical" href="${SITE_URL}${path.replace("index.html", "")}">`), path);
    }
  });

  it("構造化データ（JSON-LD）: トップと各ページに WebApplication、各ページに FAQPage とパンくず", () => {
    const blocks = (html: string): Record<string, unknown>[] =>
      [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map(
        (m) => JSON.parse(m[1] ?? "") as Record<string, unknown>,
      );
    const top = blocks(index);
    assert.equal(top.length, 1);
    assert.equal(top[0]?.["@type"], "WebApplication");
    assert.equal(top[0]?.["url"], SITE_URL);
    for (const [path, html] of pages) {
      const types = blocks(html).map((b) => b["@type"]);
      assert.deepEqual(types, ["WebApplication", "FAQPage", "BreadcrumbList"], path);
      const faq = blocks(html)[1]?.["mainEntity"] as { name: string; acceptedAnswer: { text: string } }[];
      // FAQ の構造化データは、本文に見えている質問と同じ
      for (const item of faq) {
        assert.ok(html.includes(`<h3>${item.name}</h3>`), `${path}: ${item.name}`);
        assert.doesNotMatch(item.acceptedAnswer.text, /<|\$\{/);
      }
    }
  });

  it("外部への通信をしない: CSP は同じで、読み込むのは同じサイトのファイルだけ。入力名は CLI のフラグ名", () => {
    const known = new Set<string>([...INPUT_STRING_FLAGS, ...INPUT_BOOLEAN_FLAGS]);
    for (const [path, html] of pages) {
      assert.match(html, /Content-Security-Policy[^>]*default-src 'none'[^>]*connect-src 'none'[^>]*form-action 'none'/);
      const loaded = [...html.matchAll(/<(?:script|link|img)(?![^>]*rel="(?:canonical|alternate)")[^>]*\b(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
      assert.deepEqual(loaded.sort(), ["../img/favicon.svg", "../js/web/page.js", "../style.css"], path);
      for (const m of html.matchAll(/<(?:input|select)[^>]*\bname="([^"]+)"/g)) assert.ok(known.has(m[1] ?? ""), `${path}: ${m[1]}`);
      assert.doesNotMatch(html, /\$\{|undefined|NaN/, path);
    }
    assert.ok(existsSync(join(docs, "js/web/page.js")));
  });

  it("IndexNow のキーファイル: ファイル名と中身が同じ 32 桁の 16 進数", () => {
    const keys = readdirSync(docs).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
    assert.equal(keys.length, 1);
    assert.equal(readFileSync(join(docs, keys[0] ?? ""), "utf8"), (keys[0] ?? "").replace(".txt", ""));
  });

  it("IndexNow に送る内容（scripts/indexnow.mjs --dry-run）: sitemap と同じ URL で、すべてキーファイルの場所の下にある", () => {
    // github.io ではホスト直下にキーを置けないので keyLocation を使う。このとき送れるのは、キーファイルと同じフォルダの下の URL だけ
    const script = join(docs, "..", "scripts", "indexnow.mjs");
    const sent = JSON.parse(execFileSync(process.execPath, [script, "--dry-run"], { encoding: "utf8" })) as {
      endpoint: string;
      host: string;
      key: string;
      keyLocation: string;
      urlList: string[];
    };
    assert.equal(sent.endpoint, "https://www.bing.com/indexnow");
    assert.equal(sent.host, new URL(SITE_URL).host);
    assert.equal(sent.keyLocation, `${SITE_URL}${sent.key}.txt`);
    assert.ok(existsSync(join(docs, `${sent.key}.txt`)));
    assert.deepEqual(sent.urlList, siteUrls());
    for (const url of sent.urlList) assert.ok(url.startsWith(SITE_URL), url);
  });

  it("Search Console の所有権の確認ファイルを消していない", () => {
    assert.equal(readFileSync(join(docs, "google3e8f2c28f251b9fb.html"), "utf8").trim(), "google-site-verification: google3e8f2c28f251b9fb.html");
  });
});
