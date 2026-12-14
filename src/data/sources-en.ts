/**
 * 出典（一次情報。どれも日本語のページ）の、英語での呼び名。URL をキーにする。
 *
 * 英語で結果を返すとき（CLI の `--lang en`、MCP のツールの `lang: "en"`）に、出典の題名をこれに置き換える。
 * リンク先は日本語のページのままなので、題名の終わりに「(Japanese only)」と添える（/en/ の説明ページと同じ書き方）。
 * 呼び名は、/en/ の説明ページの出典一覧（site/pages-en.ts の SRC_EN）と同じ言い方にそろえる。
 * 出典を足したら、ここにも足す（test/lang.test.ts が、抜けがないことを確かめる）。
 */
export const SOURCE_TITLES_EN: Readonly<Record<string, string>> = {
  "https://www.nta.go.jp/users/gensen/2026kiso/index.htm": "NTA: the 2026 increase of the basic exemption for income tax",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2260.htm": "NTA Tax Answer No. 2260: income tax rates",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1199.htm": "NTA Tax Answer No. 1199: basic exemption",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1410.htm": "NTA Tax Answer No. 1410: employment income deduction",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2072.htm": "NTA Tax Answer No. 2072: special deduction for blue returns",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1135.htm": "NTA Tax Answer No. 1135: deduction for small business mutual aid premiums",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1155.htm": "NTA Tax Answer No. 1155: furusato nozei (deduction for donations)",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/2070.htm":
    "NTA Tax Answer No. 2070: the blue return system (deadline for the application for approval; cited on the web pages)",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1411.htm":
    "NTA Tax Answer No. 1411: income adjustment deduction (basis: Act on Special Measures Concerning Taxation, Article 41-3-11; resident tax uses the same calculation under Local Tax Act, Article 313(2))",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1191.htm": "NTA Tax Answer No. 1191: exemption for spouses",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1195.htm": "NTA Tax Answer No. 1195: special exemption for spouses",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1180.htm": "NTA Tax Answer No. 1180: exemption for dependents",
  "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/150790_06.html": "Ministry of Internal Affairs and Communications: individual resident tax",
  "https://www.soumu.go.jp/main_sosiki/jichi_zeisei/czaisei/czaisei_seido/furusato/mechanism/deduction.html":
    "Ministry of Internal Affairs and Communications: furusato nozei portal, how the deduction works",
  "https://laws.e-gov.go.jp/law/325AC0000000226":
    "e-Gov: Local Tax Act (Articles 20-4-2, 314-2, 314-3, 314-6 and 314-7; Supplementary Provisions, Article 5-6)",
  "https://laws.e-gov.go.jp/law/325AC0000000226/20270101_508AC0000000002":
    "e-Gov: Local Tax Act, text in force from January 1, 2027 (Article 292(1)(vii) and (ix): the ¥620,000 income test for spouses and dependents; Article 295: scope of the exemption; Supplementary Provisions, Article 3-3: the threshold below which the income-based part is waived) and the Supplementary Provisions of Act No. 2 of 2026",
  "https://laws.e-gov.go.jp/law/325CO0000000245/20270101_508CO0000000083":
    "e-Gov: Order for Enforcement of the Local Tax Act, text in force from January 1, 2027 (Article 47-3: standard for the threshold below which the per-person part is waived; used only for a warning)",
  "https://laws.e-gov.go.jp/law/423AC0000000117": "e-Gov: Act on Special Measures for Securing Financial Resources for Reconstruction (Article 13)",
  "https://laws.e-gov.go.jp/law/333CO0000000362":
    "e-Gov: Order for Enforcement of the National Health Insurance Act (Article 29-7: the income-based part of the premium is charged on total income after the basic deduction; National Health Insurance tax: Local Tax Act, Article 703-4)",
  "https://www.city.edogawa.tokyo.jp/e013/kurashi/zeikin/juminzei/r9kaisei.html":
    "Edogawa City: main changes to resident tax for fiscal 2027 (reference for converting income thresholds into salary amounts)",
  "https://www.mhlw.go.jp/web_magazine/column/20261020.html": "Ministry of Health, Labour and Welfare: iDeCo changes from December 2026",
  "https://www.ideco-koushiki.jp/start/": "iDeCo official site: four points before you start",
  "https://www.ideco-koushiki.jp/guide/":
    "iDeCo official site: features of iDeCo (as a rule no withdrawal before age 60, fees apply, no deduction without taxable income)",
  "https://www.ideco-koushiki.jp/guide/structure.html":
    "iDeCo official site: eligibility, contributions and benefits (the contribution amount can be changed once per year, December to November)",
  "https://www.ideco-koushiki.jp/library/pdf/annual_unit_contribution_291201revision.pdf":
    "National Pension Fund Association: paying contributions on an annual schedule (needs a form filed in advance, takes effect from the month after the application, no prepayment or back payment)",
  "https://www.ideco-koushiki.jp/library/pdf/notice202612-02.pdf":
    "National Pension Fund Association: notice on changing contributions for the higher limit (raised from the December 2026 contribution, debited in January 2027)",
  "https://www.ideco-koushiki.jp/guide/good.html":
    "iDeCo official site: tax advantages (payouts qualify for the public pension deduction or the retirement income deduction)",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1420.htm":
    "NTA Tax Answer No. 1420: retirement income (a lump-sum old-age benefit from a defined contribution pension is retirement income)",
  "https://kyosai-web.smrj.go.jp/customer/skyosai/claim/index.html":
    "SMRJ: claiming Small Business Mutual Aid benefits (tax treatment on receipt; voluntary cancellation with fewer than 240 months of contributions returns less than the total paid)",
  "https://www.mof.go.jp/tax_policy/summary/tins/r8kaiseinoukan.pdf":
    "Ministry of Finance: FY2026 tax reform materials (tax administration): revision of the special deduction for blue returns (from tax year 2027; not reflected here because this calculation is for tax year 2026)",
  "https://www.nta.go.jp/taxes/shiraberu/shinkoku/kojin_jigyo/0026004-012.pdf":
    "NTA: changes to the requirements for the ¥100,000 special deduction for blue returns from tax year 2027 (leaflet)",
  "https://kyosai-web.smrj.go.jp/customer/skyosai/installment/index.html": "SMRJ: Small Business Mutual Aid contributions",
  "https://kyosai-web.smrj.go.jp/skyosai/entry/index_02.html": "SMRJ: who can join Small Business Mutual Aid",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1120.htm": "NTA Tax Answer No. 1120: deduction for medical expenses",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1129.htm": "NTA Tax Answer No. 1129: the self-medication tax system (special rule for the deduction for medical expenses)",
  "https://www.nta.go.jp/taxes/shiraberu/taxanswer/shotoku/1140.htm":
    "NTA Tax Answer No. 1140: deduction for life insurance premiums (including the tax year 2026 and 2027 rule for people with a dependent under 23)",
  "https://www.nta.go.jp/taxes/tetsuzuki/shinsei/annai/gensen/pdf/2026bun_04.pdf":
    "NTA: tax year 2026 application for the deduction for insurance premiums for salaried employees (fractions of a yen in the deduction are rounded up)",
  "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tebiki/2025/03/order3/3-3_24.htm":
    "NTA filing guide (tax year 2025): deduction for medical expenses (write 1 in the classification box when choosing the self-medication tax system)",
  "https://www.nta.go.jp/taxes/shiraberu/shinkoku/tebiki/2025/03/order3/3-3_12.htm":
    "NTA filing guide (tax year 2025): deduction for life insurance premiums (calculation with both new and old contracts; fractions of a yen)",
  "https://www.city.komaki.aichi.jp/admin/soshiki/soumu/kazei/7/1/48422.html":
    "Komaki City: how individual resident tax is calculated (life insurance deduction for resident tax: with both new and old contracts, the old-contract amount alone is used when it exceeds ¥28,000)",
  "https://www.nta.go.jp/taxes/shiraberu/shinkoku/pdf/0026006-063.pdf":
    "NTA: draft final income tax return form for tax year 2026 (box numbers on pages 1 and 2)",
  "https://laws.e-gov.go.jp/law/325AC0000000226/20260401_508AC0000000002":
    "e-Gov: Local Tax Act, text in force from April 1, 2026 (Articles 314-7(11)(i) and 37-2(11)(i): the personal-deduction adjustment gains “basic exemption for income tax − ¥480,000”) and Act No. 2 of 2026, Supplementary Provisions, Article 11(1) (applies from fiscal 2026)",
  "https://www.mof.go.jp/tax_policy/tax_reform/outline/fy2026/explanation/PDF/p0921-0989.pdf":
    "Ministry of Finance: commentary on the FY2026 tax reform, Local Tax Act (pp. 931-932: revised formula for the special portion of the furusato nozei credit, applies from fiscal 2026)",
  "https://laws.e-gov.go.jp/law/340AC0000000033":
    "e-Gov: Income Tax Act (Article 86: basic exemption; Appended Table 5: employment income after the employment income deduction)",
  "https://www.city.nerima.tokyo.jp/kurashi/zei/jyuminzei/zeigakukojo/kifukinzeigakukojo.html":
    "Nerima City: tax credit for donations, how furusato nozei works (explains the personal-deduction adjustment; applies from fiscal 2026 resident tax)",
  "https://www.city.ikoma.lg.jp/0000038581.html":
    "Ikoma City: main changes to individual resident tax from fiscal 2026 (revised calculation of the special portion of the tax credit for donations)",
};
