#!/usr/bin/env node
/**
 * 公開ページの URL を IndexNow（Bing などが使う「この URL を更新した」という通知の仕組み）に送る。
 * Google は IndexNow を使わないので、これは Bing などに向けた経路。
 *
 *   node scripts/indexnow.mjs             docs/sitemap.txt の URL をすべて送る
 *   node scripts/indexnow.mjs --dry-run   送る内容を出すだけ（通信しない）
 *   node scripts/indexnow.mjs --wait      公開ページが docs/ と同じ内容になるのを待ってから送る（CI 用。最長 10 分）
 *
 * 仕組み（https://www.indexnow.org/documentation）:
 * - キーは docs/<キー>.txt（中身もキー）。github.io ではホスト直下にファイルを置けないので、
 *   keyLocation でキーファイルの場所（/setsuzei/ の下）を伝える。このとき送れるのは、キーファイルと同じフォルダの下の URL だけ。
 * - 応答: 200 = 受け取った、202 = 受け取った（キーの確認はこれから）、400 = 形式が違う、403 = キーが確かめられない、
 *   422 = URL がホストやキーの場所に合わない、429 = 送りすぎ。200 と 202 だけを成功とする。
 * - 1 つの検索エンジンに送れば、IndexNow に参加しているほかの検索エンジンにも共有される。
 *
 * 依存パッケージは使わない。送るのは公開している URL とキー（どちらも公開ファイルにある）だけ。
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const ENDPOINT = "https://www.bing.com/indexnow";
const docs = join(fileURLToPath(new URL("../", import.meta.url)), "docs");

/** 送る内容を docs/ から組み立てる。キーファイルの場所の下にない URL があれば止める */
export function buildPayload(dir = docs) {
  const keys = readdirSync(dir).filter((name) => /^[0-9a-f]{32}\.txt$/.test(name));
  if (keys.length !== 1) throw new Error(`IndexNow のキーファイルが 1 つではありません: ${keys.join(", ") || "なし"}`);
  const key = keys[0].replace(".txt", "");
  if (readFileSync(join(dir, keys[0]), "utf8").trim() !== key) throw new Error("キーファイルの中身がファイル名と違います");
  const urlList = readFileSync(join(dir, "sitemap.txt"), "utf8").split("\n").filter(Boolean);
  if (urlList.length === 0) throw new Error("sitemap.txt に URL がありません");
  const root = urlList[0];
  const outside = urlList.filter((u) => !u.startsWith(root));
  if (!root.endsWith("/") || outside.length > 0) throw new Error(`キーファイルの場所（${root}）の下にない URL があります: ${outside.join(", ")}`);
  return { host: new URL(root).host, key, keyLocation: `${root}${key}.txt`, urlList };
}

/** URL に対応する docs/ の中のファイル（末尾が / なら index.html） */
function localFile(payload, url) {
  const rel = url.slice(payload.urlList[0].length);
  return join(docs, rel.endsWith("/") || rel === "" ? `${rel}index.html` : rel);
}

/** 公開されている内容が docs/ と同じかを確かめる。違う URL の一覧を返す */
async function staleUrls(payload) {
  const targets = [...payload.urlList, payload.keyLocation];
  const results = await Promise.all(
    targets.map(async (url) => {
      try {
        const res = await fetch(url, { cache: "no-store" });
        return res.ok && Buffer.from(await res.arrayBuffer()).equals(readFileSync(localFile(payload, url))) ? null : url;
      } catch {
        return url;
      }
    }),
  );
  return results.filter((url) => url !== null);
}

async function main() {
  const args = new Set(process.argv.slice(2));
  const payload = buildPayload();
  if (args.has("--dry-run")) {
    console.log(JSON.stringify({ endpoint: ENDPOINT, ...payload }, null, 2));
    return;
  }
  if (args.has("--wait")) {
    const deadline = Date.now() + 10 * 60_000;
    for (;;) {
      const stale = await staleUrls(payload);
      if (stale.length === 0) break;
      if (Date.now() > deadline) throw new Error(`公開ページが docs/ と同じ内容になりませんでした（10 分待った）: ${stale.join(", ")}`);
      console.log(`公開を待っています（まだ古い: ${stale.length} 件）`);
      await new Promise((resolve) => setTimeout(resolve, 20_000));
    }
    console.log("公開ページは docs/ と同じ内容です");
  }
  const res = await fetch(ENDPOINT, {
    method: "POST",
    headers: { "Content-Type": "application/json; charset=utf-8" },
    body: JSON.stringify(payload),
  });
  const text = (await res.text()).slice(0, 500);
  console.log(`IndexNow: ${ENDPOINT} → ${res.status}（${payload.urlList.length} 件）${text ? ` ${text}` : ""}`);
  if (res.status !== 200 && res.status !== 202) throw new Error(`IndexNow が受け取りませんでした（${res.status}）`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((error) => {
    console.error(`::error::${error instanceof Error ? error.message : error}`);
    process.exit(1);
  });
}
