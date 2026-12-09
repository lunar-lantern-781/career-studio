import { describe, expect, it } from "vitest";
import { ALGO_LANGUAGES, ALGORITHMS, describeFrame, exampleFrames, parseNumbers, type AlgoKey, type Algorithm } from "./algo";
import { lessonsIn } from "./catalog";
import { LESSONS } from "./lessons";

const keys = Object.keys(ALGORITHMS) as AlgoKey[];
const run = (key: AlgoKey, list: string, target = "") => {
  const ran = (ALGORITHMS[key] as Algorithm).run({ list, target });
  if ("error" in ran) throw new Error(ran.error);
  return ran.frames;
};
const result = (key: AlgoKey, list: string, target = "") => run(key, list, target).at(-1)!.result;

/** Numbers that are the same on every run, so a failure can be reproduced. */
function* random(seed: number) {
  let s = seed;
  for (;;) {
    s = (s * 1103515245 + 12345) % 2147483648;
    yield s;
  }
}

describe("algorithms to watch", () => {
  it("every frame points at a real line of the program in every language, and says something", () => {
    for (const key of keys) {
      const algorithm: Algorithm = ALGORITHMS[key];
      const frames = exampleFrames(key);
      expect(frames.length).toBeGreaterThanOrEqual(4);
      expect(frames.at(-1)!.result).toBeDefined();
      for (const frame of frames) {
        expect(frame.note.length).toBeGreaterThan(10);
        for (const language of ALGO_LANGUAGES) {
          const { text, points } = algorithm.code[language];
          const line = points[frame.point];
          expect([key, language, frame.point, typeof line === "number" && line >= 1 && line <= text.split("\n").length]).toEqual([key, language, frame.point, true]);
        }
        // Marks and arrows never point outside what a learner can be shown, and items keep their identity.
        expect(Object.keys(frame.marks).every((k) => Number(k) >= 0 && Number(k) < frame.items.length)).toBe(true);
        expect(new Set(frame.items.map((i) => i.id)).size).toBe(frame.items.length);
      }
    }
  });

  it("the JavaScript shown is the algorithm that is traced: it gives the same answers", () => {
    const fn = (key: AlgoKey, name: string) => new Function(`${(ALGORITHMS[key] as Algorithm).code.JavaScript.text}; return ${name};`)() as (...args: unknown[]) => unknown;
    const [search, pairSum, bubbleSort, balanced] = [fn("binary-search", "search"), fn("pair-sum", "pairSum"), fn("bubble-sort", "bubbleSort"), fn("brackets", "balanced")];
    const [levels, remove, reverse] = [fn("level-order", "levels"), fn("linked-list", "remove"), fn("reverse-list", "reverse")];
    const tree = fn("bst", "{ insert, contains }") as unknown as { insert: (node: unknown, value: number) => unknown; contains: (node: unknown, target: number) => boolean };
    const next = random(7);
    const pick = (n: number) => next.next().value! % n;
    for (let round = 0; round < 200; round++) {
      const list = Array.from({ length: 2 + pick(7) }, () => pick(40));
      const sortedList = [...list].sort((a, b) => a - b);
      const target = pick(45);
      expect(result("binary-search", list.join(","), String(target))).toBe(String(search(sortedList, target)));
      // Repeats make more than one right answer for a search, so that the position is right is checked too.
      const at = Number(result("binary-search", list.join(","), String(target)));
      expect(at === -1 ? !sortedList.includes(target) : sortedList[at] === target).toBe(true);
      const pair = pairSum(sortedList, target) as [number, number] | null;
      expect(result("pair-sum", list.join(","), String(target))).toBe(pair === null ? "null" : `[${pair[0]}, ${pair[1]}]`);
      expect(result("bubble-sort", list.join(","))).toBe(`[${sortedList.join(", ")}]`);
      expect(result("bubble-sort", list.join(","))).toBe(`[${(bubbleSort([...list]) as number[]).join(", ")}]`);
      // A tree from numbers that are all different. One too tall to draw is refused, which is checked further down.
      const unique = [...new Set(list)];
      const built = (ALGORITHMS.bst as Algorithm).run({ list: unique.join(","), target: String(target) });
      if (unique.length >= 2 && "frames" in built) {
        expect(built.frames.at(-1)!.result).toBe(String(tree.contains(unique.reduce<unknown>((root, v) => tree.insert(root, v), null), target)));
        // Every box hangs where the rule puts it: left children are smaller than their parent, right ones bigger.
        const boxes = built.frames.at(-1)!.tree!;
        for (const b of boxes.filter((b) => b.parent !== undefined)) {
          const parent = boxes.find((p) => p.id === b.parent)!;
          expect([b.depth, Math.floor(b.slot / 2), b.slot % 2 === 0]).toEqual([parent.depth + 1, parent.slot, Number(b.value) < Number(parent.value)]);
        }
      }
      if (unique.length >= 2 && "frames" in built) {
        // Level by level, from the same tree, by the JavaScript that is shown.
        expect(result("level-order", unique.join(","))).toBe(`[${(levels(unique.reduce<unknown>((root, v) => tree.insert(root, v), null)) as number[]).join(", ")}]`);
      }
      // A linked list of up to six values, with one removed (sometimes one that is not there).
      const values = list.slice(0, 6);
      const chain = values.reduceRight<unknown>((next, value) => ({ value, next }), null);
      const left: number[] = [];
      for (let node = remove(chain, target) as { value: number; next: unknown } | null; node; node = node.next as typeof node) left.push(node.value);
      expect([values, target, result("linked-list", values.join(","), String(target))]).toEqual([values, target, left.join(" → ") || "empty"]);
      const turned: number[] = [];
      for (let node = reverse(values.reduceRight<unknown>((next, value) => ({ value, next }), null)) as { value: number; next: unknown } | null; node; node = node.next as typeof node) turned.push(node.value);
      expect([values, result("reverse-list", values.join(","))]).toEqual([values, turned.join(" → ")]);
      expect(turned).toEqual([...values].reverse());
      const text = Array.from({ length: 1 + pick(9) }, () => "()[]{}a"[pick(7)]).join("");
      expect([text, result("brackets", text)]).toEqual([text, String(balanced(text))]);
    }
  });

  it("known cases come out right", () => {
    expect(result("binary-search", "3, 8, 12, 17, 21, 30, 42", "30")).toBe("5");
    expect(result("binary-search", "42, 3, 30, 8", "30")).toBe("2"); // put in order first: 3, 8, 30, 42
    expect(result("binary-search", "3, 8, 12", "10")).toBe("-1");
    expect(result("pair-sum", "1, 3, 4, 6, 8, 11", "10")).toBe("[2, 3]");
    expect(result("pair-sum", "1, 2, 3", "100")).toBe("null");
    expect(result("bubble-sort", "5, 2, 8, 1, 4")).toBe("[1, 2, 4, 5, 8]");
    expect([result("bst", "8, 3, 10, 1, 6, 14", "6"), result("bst", "8, 3, 10, 1, 6, 14", "7")]).toEqual(["true", "false"]);
    expect(result("level-order", "8, 3, 10, 1, 6, 14")).toBe("[8, 3, 10, 1, 6, 14]");
    expect([result("linked-list", "8, 3, 10, 6", "10"), result("linked-list", "8, 3, 10, 6", "8"), result("linked-list", "8, 3, 10, 6", "6"), result("linked-list", "8, 3, 10, 6", "99")]).toEqual(["8 → 3 → 6", "3 → 10 → 6", "8 → 3 → 10", "8 → 3 → 10 → 6"]);
    // Factorial, against the JavaScript that is shown; the stack is as deep as n at its deepest, and empty at the end.
    const factorial = new Function(`${(ALGORITHMS.recursion as Algorithm).code.JavaScript.text}; return factorial;`)() as (n: number) => number;
    for (let n = 1; n <= 6; n++) {
      const frames = run("recursion", "", String(n));
      expect([n, frames.at(-1)!.result, Math.max(...frames.map((f) => f.stack!.length)), frames.at(-1)!.stack]).toEqual([n, String(factorial(n)), n, []]);
    }
    expect(run("recursion", "", "4").find((f) => f.point === "base")!.stack).toEqual(["4 × factorial(3) = ?", "3 × factorial(2) = ?", "2 × factorial(1) = ?", "factorial(1) returns 1"]);
    for (const [text, ok] of [["{[()]}", "true"], ["([)]", "false"], ["(()", "false"], [")(", "false"], ["f(a[0])", "true"], ["abc", "true"]] as const) expect([text, result("brackets", text)]).toEqual([text, ok]);
  });

  it("binary search looks at about log n cells, and bubble sort stops early on a sorted list", () => {
    expect(run("binary-search", "1,2,3,4,5,6,7,8,9,10", "10").filter((f) => f.point === "mid").length).toBeLessThanOrEqual(4);
    const sorted = run("bubble-sort", "1, 2, 3, 4, 5");
    expect([sorted.filter((f) => f.point === "compare").length, sorted.some((f) => f.point === "early")]).toEqual([4, true]);
    // The worst case: every pair, n(n-1)/2 comparisons and as many swaps.
    const worst = run("bubble-sort", "5, 4, 3, 2, 1");
    expect([worst.filter((f) => f.point === "compare").length, worst.filter((f) => f.point === "swap").length]).toEqual([10, 10]);
    // A swap moves the two items and keeps who they are.
    const swap = run("bubble-sort", "5, 2").find((f) => f.point === "swap")!;
    expect(swap.items).toEqual([{ id: 1, value: "2" }, { id: 0, value: "5" }]);
  });

  it("input that cannot be shown is refused with a reason", () => {
    const error = (key: AlgoKey, list: string, target = "1") => {
      const ran = (ALGORITHMS[key] as Algorithm).run({ list, target });
      return "error" in ran ? ran.error : null;
    };
    expect(error("binary-search", "5")).toContain("at least two");
    expect(error("binary-search", "1,2,3,4,5,6,7,8,9,10,11")).toContain("at most 10");
    expect(error("binary-search", "1, two, 3")).toContain("whole numbers");
    expect(error("binary-search", "1, 2.5")).toContain("whole numbers");
    expect(error("binary-search", "1, 99999")).toContain("whole numbers");
    expect(error("binary-search", "1, 2", "x")).toContain("whole number");
    expect(error("bubble-sort", "1,2,3,4,5,6,7,8,9")).toContain("at most 8");
    expect(error("bubble-sort", "3, -1")).toContain("from 0 up");
    expect(error("bst", "4, 4, 2")).toContain("each number once");
    expect(error("bst", "1, 2, 3, 4, 5")).toContain("more than 4 levels deep");
    expect(error("bst", "1, 2, 3, 4")).toBeNull();
    expect(error("level-order", "4, 4, 2")).toContain("each number once");
    expect(error("linked-list", "1,2,3,4,5,6,7")).toContain("at most 6");
    for (const bad of ["0", "7", "2.5", "-1", "x", ""]) expect([bad, error("recursion", "", bad)]).toEqual([bad, "Give a whole number from 1 to 6."]);
    expect(error("brackets", "   ")).toContain("Type some text");
    expect(error("brackets", "(".repeat(15))).toContain("at most 14");
    expect(parseNumbers(" 3,8  12 ")).toEqual([3, 8, 12]);
    for (const key of keys) expect(error(key, (ALGORITHMS[key] as Algorithm).example.list, (ALGORITHMS[key] as Algorithm).example.target)).toBeNull();
  });

  it("a frame can be said in words", () => {
    const frame = exampleFrames("binary-search")[1]!;
    expect(describeFrame(frame)).toBe("Cells: 3, 8, 12, 17 (being looked at), 21, 30, 42. Pointers: lo at position 0, hi at position 6, mid at position 3.");
    expect(describeFrame(exampleFrames("brackets")[2]!)).toContain("Stack, bottom first: {; [.");
    expect(describeFrame(exampleFrames("recursion")[2]!)).toBe("Stack, bottom first: 4 × factorial(3) = ?; factorial(3).");
    expect(describeFrame(exampleFrames("linked-list").at(-1)!)).toBe("Linked list: head points at 8. 8 points at 3; 3 points at 6; 10 points at 6 (ruled out); 6 points at nothing. Pointers: prev on 3.");
    // Half way through a reversal: 1 points at nothing, 2 points back at 1, and the rest still point forwards.
    const half = exampleFrames("reverse-list").filter((f) => f.point === "flip")[1]!;
    expect(describeFrame(half)).toBe("Linked list: head points at 1. 1 points at nothing (finished); 2 points at 1 (being looked at); 3 points at 4; 4 points at nothing. Pointers: prev on 1, cur on 2, next on 3.");
    expect(describeFrame(exampleFrames("level-order")[4]!)).toContain("Queue, front first: 3, 10.");
    expect(describeFrame(exampleFrames("bst").at(-1)!)).toContain("Tree: 8 at the root (ruled out); 3 left of 8 (ruled out); 10 right of 8; 1 left of 3; 6 right of 3 (the answer); 14 right of 10.");
  });
});

describe("the DSA course", () => {
  const lessons = lessonsIn("dsa", LESSONS);

  it("each lesson shows the real algorithm, has a player to watch and an exercise to write", () => {
    expect(lessons).toHaveLength(9);
    for (const lesson of lessons) {
      expect(lesson.steps.filter((s) => s.simulation?.startsWith("algo_")).length).toBe(1);
      expect(lesson.steps.filter((s) => s.exercise).length).toBe(1);
      expect(lesson.steps.filter((s) => s.code?.cells).length).toBe(lesson.steps.length);
      // The simulation comes before the exercise: watch, then write.
      expect(lesson.steps.findIndex((s) => s.simulation)).toBeLessThan(lesson.steps.findIndex((s) => s.exercise));
    }
  });

  it("each exercise's solution passes its checks, and its starting code does not", () => {
    const attempt = (code: string, tests: { expr: string; expected: unknown }[]) =>
      tests.map((t) => {
        try {
          return JSON.stringify(new Function(`${code}\nreturn (${t.expr});`)()) === JSON.stringify(t.expected);
        } catch {
          return false;
        }
      });
    for (const lesson of lessons) {
      const x = lesson.steps.find((s) => s.exercise)!.exercise!;
      expect(x.tests.length).toBeGreaterThanOrEqual(4);
      expect([lesson.slug, attempt(x.solution, x.tests)]).toEqual([lesson.slug, x.tests.map(() => true)]);
      expect([lesson.slug, attempt(x.starter, x.tests).every(Boolean)]).toEqual([lesson.slug, false]);
    }
  });
});
