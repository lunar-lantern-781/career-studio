import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { ALGORITHMS, type AlgoKey, type Algorithm } from "./algo";

/**
 * The C# shown in the algorithm player is checked against the .NET SDK: it compiles, and gives the same
 * answers as the trace the player draws. Needs the SDK, so it runs only when asked for:
 *   CS_TRUTH=1 npx vitest run src/lib/learn/algo.cs.test.ts
 */
const wanted = process.env.CS_TRUTH === "1";
const result = (key: AlgoKey, list: string, target = "") => {
  const ran = (ALGORITHMS[key] as Algorithm).run({ list, target });
  if ("error" in ran) throw new Error(ran.error);
  return ran.frames.at(-1)!.result!;
};
const sorted = (list: string) => list.split(",").map(Number).sort((a, b) => a - b).join(", ");

describe.runIf(wanted)("the C# in the algorithm player", () => {
  it("compiles and agrees with what the player shows", { timeout: 240_000 }, () => {
    const searches = [["3,8,12,17,21,30,42", "30"], ["3,8,12,17,21,30,42", "10"], ["5,1", "5"], ["1,2,3,4,5,6,7,8,9,10", "1"], ["4,4,4", "9"]] as const;
    const sums = [["1,3,4,6,8,11", "10"], ["1,2,3", "100"], ["2,2", "4"], ["9,1,5,3", "8"]] as const;
    const sorts = ["5,2,8,1,4", "1,2,3", "9,7,5,3,1", "2,2,1"];
    const texts = ["{[()]}", "([)]", "(()", ")(", "f(a[0])", "abc"];
    const lines = [
      ...searches.map(([l, t]) => `Console.WriteLine(Search(new[] { ${sorted(l)} }, ${t}));`),
      ...sums.map(([l, t]) => `Console.WriteLine(Pair(PairSum(new[] { ${sorted(l)} }, ${t})));`),
      ...sorts.map((l) => `Console.WriteLine("[" + string.Join(", ", BubbleSort(new[] { ${l} })) + "]");`),
      ...texts.map((t) => `Console.WriteLine(Balanced("${t}") ? "true" : "false");`),
    ];
    const trees = [["8,3,10,1,6,14", "6"], ["8,3,10,1,6,14", "7"], ["1,2,3,4", "4"], ["5,2", "9"]] as const;
    lines.push(...trees.map(([l, t]) => `{ Node? root = null; foreach (var v in new[] { ${l} }) root = Insert(root, v); Console.WriteLine(Contains(root, ${t}) ? "true" : "false"); }`));
    lines.push(...trees.slice(0, 3).map(([l]) => `{ Node? root = null; foreach (var v in new[] { ${l} }) root = Insert(root, v); Console.WriteLine("[" + string.Join(", ", Levels(root!)) + "]"); }`));
    const removals = [["8,3,10,6", "10"], ["8,3,10,6", "8"], ["8,3,10,6", "6"], ["8,3,10,6", "99"], ["5,5", "5"]] as const;
    lines.push(...removals.map(([l, t]) => `Console.WriteLine(Chain(Remove(Make(${l}), ${t})));`));
    const reversals = ["1,2,3,4", "7,9", "5,5,2"];
    lines.push(...reversals.map((l) => `Console.WriteLine(Chain(Reverse(Make(${l}))));`));
    lines.push(...[1, 4, 6].map((n) => `Console.WriteLine(Factorial(${n}));`));
    lines.push("Link Make(params int[] values) { Link? head = null; for (int i = values.Length - 1; i >= 0; i--) head = new Link(values[i]) { Next = head }; return head!; }");
    lines.push('string Chain(Link? head) { var parts = new List<int>(); for (var n = head; n is not null; n = n.Next) parts.Add(n.Value); return parts.Count == 0 ? "empty" : string.Join(" \u2192 ", parts); }');
    lines.push('string Pair((int, int)? p) => p is null ? "null" : $"[{p.Value.Item1}, {p.Value.Item2}]";');
    // C# wants every function before any class, so each listing's classes are moved to the end of the file.
    const listings = (Object.keys(ALGORITHMS) as AlgoKey[]).map((k) => (ALGORITHMS[k] as Algorithm).code["C#"].text.split(/\n(?=class )/));
    const program = [...lines, ...listings.map((l) => l[0]), ...listings.flatMap((l) => l.slice(1))].join("\n");
    const expected = [...searches.map(([l, t]) => result("binary-search", l, t)), ...sums.map(([l, t]) => result("pair-sum", l, t)), ...sorts.map((l) => result("bubble-sort", l)), ...texts.map((t) => result("brackets", t)), ...trees.map(([l, t]) => result("bst", l, t)), ...trees.slice(0, 3).map(([l]) => result("level-order", l)), ...removals.map(([l, t]) => result("linked-list", l, t)), ...reversals.map((l) => result("reverse-list", l)), ...[1, 4, 6].map((n) => result("recursion", "", String(n)))];

    const dir = mkdtempSync(join(tmpdir(), "cs-algo-"));
    try {
      const file = join(dir, "algo.cs");
      writeFileSync(file, program);
      let out: string;
      try {
        out = execFileSync(resolve(__dirname, "../../../../../scripts/dotnet"), ["run", file], { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"], timeout: 200_000 });
      } catch (e) {
        // The compiler's own words, or the failure says nothing.
        const failed = e as { stdout?: string; stderr?: string };
        throw new Error(`${failed.stdout ?? ""}\n${failed.stderr ?? ""}`.slice(0, 2000));
      }
      expect(out.trim().split("\n")).toEqual(expected);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
