import { createInterface } from "node:readline";
import type { BlueReturn, TaxInput } from "../core/types.js";
import { InputError } from "../core/validate.js";
import { parseAmount } from "./amount.js";
import { cliMessages, type CliMessages } from "./messages.js";

type Mutable<T> = { -readonly [K in keyof T]: T[K] };

/** 端末で質問しながら入力を集める。 */
export async function askInteractively(
  input: NodeJS.ReadableStream,
  output: NodeJS.WritableStream,
  t: CliMessages = cliMessages(),
): Promise<TaxInput> {
  // readline の question() はパイプ入力だと行を取りこぼすので、行をキューに貯めて順に渡す
  const rl = createInterface({ input, terminal: false });
  const lines: string[] = [];
  const waiters: ((line: string | null) => void)[] = [];
  let closed = false;
  rl.on("line", (line) => {
    const waiter = waiters.shift();
    if (waiter) waiter(line);
    else lines.push(line);
  });
  rl.on("close", () => {
    closed = true;
    for (const waiter of waiters.splice(0)) waiter(null);
  });
  const ask = async (prompt: string): Promise<string> => {
    output.write(prompt);
    const line = lines.shift() ?? (closed ? null : await new Promise<string | null>((resolve) => waiters.push(resolve)));
    if (line === null) {
      output.write("\n");
      throw new InputError([t.askEnded]);
    }
    return line;
  };
  const say = (text: string): void => void output.write(`${text}\n`);

  const amount = async (question: string): Promise<number> => {
    for (;;) {
      const answer = (await ask(`${question} [0]: `)).trim();
      if (answer === "") return 0;
      const value = parseAmount(answer);
      if (value !== null) return value;
      say(t.askAmountHint);
    }
  };
  const choice = async <T extends string>(question: string, choices: readonly T[], fallback: T): Promise<T> => {
    for (;;) {
      const answer = (await ask(`${question} (${choices.join(" / ")}) [${fallback}]: `)).trim();
      if (answer === "") return fallback;
      if ((choices as readonly string[]).includes(answer)) return answer as T;
      say(t.askChoiceHint(choices));
    }
  };
  const yesNo = async (question: string): Promise<boolean> => (await choice(question, ["y", "n"], "n")) === "y";

  try {
    for (const line of t.askIntro) say(line);
    say("");
    const result: Mutable<TaxInput> = {};

    result.salaryRevenue = await amount(t.askSalary);
    result.businessRevenue = await amount(t.askRevenue);
    if (result.businessRevenue > 0) {
      result.businessExpenses = await amount(t.askExpenses);
      const type = await choice(t.askIncomeType, ["1", "2"], "1");
      result.businessIncomeType = type === "1" ? "business" : "misc";
      if (result.businessIncomeType === "business") {
        result.blueReturn = await choice<BlueReturn>(
          t.askBlue,
          ["none", "10", "55", "65"],
          "none",
        );
      }
    }
    result.socialInsurance = await amount(t.askSocialInsurance);
    result.idecoPaid = await amount(t.askIdeco);
    if (result.businessRevenue > 0 && result.salaryRevenue === 0) {
      result.kyosaiPaid = await amount(t.askKyosai);
    }
    result.furusatoPaid = await amount(t.askFurusato);
    if (await yesNo(t.askHasSpouse)) {
      const income = await amount(t.askSpouseIncome);
      const age70OrOlder = await yesNo(t.askSpouse70);
      result.spouse = { income, age70OrOlder };
    }
    if (await yesNo(t.askHasDependents)) {
      const count = async (q: string): Promise<number> => await amount(t.askCount(q));
      result.dependents = {
        under16: await count(t.askUnder16),
        general: await count(t.askGeneral),
        specific: await count(t.askSpecific),
        elderlyCohabiting: await count(t.askElderlyCohabiting),
        elderly: await count(t.askElderly),
      };
    }
    if (
      result.salaryRevenue > 8_500_000 &&
      !((result.dependents?.specific ?? 0) > 0 || (result.dependents?.under16 ?? 0) > 0)
    ) {
      result.incomeAdjustment = await yesNo(
        t.askIncomeAdjustment,
      );
    }
    result.otherDeductions = await amount(t.askOtherDeductions);
    say("");
    return result;
  } finally {
    rl.close();
  }
}
