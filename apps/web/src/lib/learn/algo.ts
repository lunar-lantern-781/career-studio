/**
 * Algorithms as something to watch. Each one here is really run, on whatever input it is given, and every
 * moment worth seeing is written down as a frame: where the pointers are, which cells are being looked at,
 * what the variables hold, and which part of the program is running. The pictures in the lessons and the
 * player on the page are both drawn from these frames, so a picture cannot disagree with the algorithm.
 *
 * No part of this touches the page or the network; it is plain data in, plain data out, and is tested as such.
 */
export type CellMark = "active" | "match" | "out" | "done" | "swap" | "queued";
export const MARK_WORDS: Record<CellMark, string> = { active: "being looked at", match: "the answer", out: "ruled out", done: "finished", swap: "just swapped", queued: "waiting in the queue" };

/** One box of a tree: where it hangs (how deep, and which place across that level, 0 first) and what it hangs from. */
export interface TreeNode {
  id: number;
  value: string;
  depth: number;
  slot: number;
  parent?: number;
  mark?: CellMark;
}
/** One node of a linked list: its value, and which node its arrow points at (none for the end of the chain). */
export interface ListNode {
  id: number;
  value: string;
  next: number | null;
  mark?: CellMark;
}

/** A tree is drawn at most this many levels deep, so that every box can be read. */
export const TREE_LEVELS = 4;

export interface AlgoFrame {
  /** Which part of the program is running: a name that each language's listing maps to a line. */
  point: string;
  /** The cells, in the order they now stand. An item keeps its id as it moves, so a swap can be seen to happen. */
  items: { id: number; value: string }[];
  /** Marks by position, 0 first. */
  marks: Partial<Record<number, CellMark>>;
  /** Named arrows under the cells. One outside the cells (-1, or one past the end) is not drawn. */
  pointers: { name: string; at: number }[];
  variables: { name: string; value: string; changed?: boolean }[];
  /** For algorithms that use a stack: what is on it, the bottom first. */
  stack?: string[];
  /** For algorithms on a tree: its boxes, in the order they were added. */
  tree?: TreeNode[];
  /** For algorithms that use a queue: who is waiting, the front first. */
  queue?: string[];
  /** For algorithms on a linked list: its nodes where they were made, and which one the head points at. Arrows named in `pointers` point at these. */
  list?: { nodes: ListNode[]; head: number | null };
  /** One sentence saying what just happened and why. */
  note: string;
  /** On the last frame: what the function returns. */
  result?: string;
}

export type AlgoLanguage = "JavaScript" | "C#";
export const ALGO_LANGUAGES: AlgoLanguage[] = ["JavaScript", "C#"];

export interface AlgoInput {
  list: string;
  target: string;
}

export interface Algorithm {
  key: AlgoKey;
  title: string;
  /** The same algorithm in each language, with the line each named point is on. */
  code: Record<AlgoLanguage, { text: string; points: Record<string, number> }>;
  /** What the person may change. `list` is numbers separated by commas, or text for an algorithm over characters. */
  fields: { key: keyof AlgoInput; label: string; hint: string }[];
  example: AlgoInput;
  /** What the row of cells is, written above it: "Array", "Text", "Numbers to add". */
  cellsLabel: string;
  /** What the stack is, written above it, when it is not simply "Stack". */
  stackLabel?: string;
  /** Cells drawn as bars whose height is the value: for sorting, where size is the point. */
  bars?: boolean;
  /** The frames for this input, or what is wrong with the input. */
  run(input: AlgoInput): { frames: AlgoFrame[] } | { error: string };
}

export const ALGO_LIMITS = { numbers: 10, min: -99, max: 999, text: 14 } as const;

/** Numbers typed as "3, 8, 12". Says plainly what is wrong rather than guessing. */
export function parseNumbers(text: string, most: number = ALGO_LIMITS.numbers): number[] | string {
  const parts = text.split(/[,\s]+/).filter((p) => p.length > 0);
  if (parts.length < 2) return "Give at least two numbers, separated by commas.";
  if (parts.length > most) return `Give at most ${most} numbers, so that each step can be seen.`;
  const numbers = parts.map(Number);
  if (parts.some((p, i) => !/^-?\d+$/.test(p) || numbers[i]! < ALGO_LIMITS.min || numbers[i]! > ALGO_LIMITS.max)) return `Use whole numbers from ${ALGO_LIMITS.min} to ${ALGO_LIMITS.max}.`;
  return numbers;
}

function parseTarget(text: string): number | string {
  if (!/^\s*-?\d+\s*$/.test(text)) return "The number to find must be a whole number.";
  const n = Number(text);
  return n < -9999 || n > 9999 ? "The number to find is too large." : n;
}

const cells = (values: (number | string)[]) => values.map((v, id) => ({ id, value: String(v) }));

/** Marks the positions from `from` to `to` (inclusive) on top of what is already marked. */
const range = (marks: Partial<Record<number, CellMark>>, from: number, to: number, mark: CellMark) => {
  const next = { ...marks };
  for (let i = from; i <= to; i++) next[i] = mark;
  return next;
};

const binarySearch: Algorithm = {
  key: "binary-search",
  title: "Binary search",
  cellsLabel: "Sorted array",
  code: {
    JavaScript: {
      text: `function search(list, target) {
  let lo = 0;
  let hi = list.length - 1;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (list[mid] === target) return mid;
    if (list[mid] < target) lo = mid + 1;
    else hi = mid - 1;
  }
  return -1;
}`,
      points: { init: 3, mid: 5, found: 6, right: 7, left: 8, missing: 10 },
    },
    "C#": {
      text: `int Search(int[] list, int target)
{
    int lo = 0;
    int hi = list.Length - 1;
    while (lo <= hi)
    {
        int mid = lo + (hi - lo) / 2;
        if (list[mid] == target) return mid;
        if (list[mid] < target) lo = mid + 1;
        else hi = mid - 1;
    }
    return -1;
}`,
      points: { init: 4, mid: 7, found: 8, right: 9, left: 10, missing: 12 },
    },
  },
  fields: [
    { key: "list", label: "Numbers", hint: "They are put in order for you: binary search only works on a sorted list." },
    { key: "target", label: "Number to find", hint: "Try one that is not in the list too." },
  ],
  example: { list: "3, 8, 12, 17, 21, 30, 42", target: "30" },
  run(input) {
    const parsed = parseNumbers(input.list);
    if (typeof parsed === "string") return { error: parsed };
    const target = parseTarget(input.target);
    if (typeof target === "string") return { error: target };
    const list = [...parsed].sort((a, b) => a - b);
    const items = cells(list);
    const frames: AlgoFrame[] = [];
    let marks: Partial<Record<number, CellMark>> = {};
    let lo = 0;
    let hi = list.length - 1;
    const vars = (mid?: number, changed?: string) => [
      { name: "target", value: String(target) },
      { name: "lo", value: String(lo), changed: changed === "lo" },
      { name: "hi", value: String(hi), changed: changed === "hi" },
      ...(mid === undefined ? [] : [{ name: "mid", value: String(mid), changed: changed === "mid" }]),
    ];
    const arrows = (mid?: number) => [{ name: "lo", at: lo }, { name: "hi", at: hi }, ...(mid === undefined ? [] : [{ name: "mid", at: mid }])];
    frames.push({ point: "init", items, marks, pointers: arrows(), variables: vars(), note: `The answer, if it is here, is somewhere between lo and hi: all ${list.length} cells.` });
    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      frames.push({ point: "mid", items, marks: { ...marks, [mid]: "active" }, pointers: arrows(mid), variables: vars(mid, "mid"), note: `Look at the middle of what is left: position ${mid}, which holds ${list[mid]}.` });
      if (list[mid] === target) {
        frames.push({ point: "found", items, marks: { ...marks, [mid]: "match" }, pointers: arrows(mid), variables: vars(mid), note: `${list[mid]} is the target. Found at position ${mid}.`, result: String(mid) });
        return { frames };
      }
      if (list[mid]! < target) {
        marks = range(marks, lo, mid, "out");
        lo = mid + 1;
        frames.push({ point: "right", items, marks, pointers: arrows(), variables: vars(mid, "lo"), note: `${list[mid]} is too small, and so is everything to its left. Move lo past the middle.` });
      } else {
        marks = range(marks, mid, hi, "out");
        hi = mid - 1;
        frames.push({ point: "left", items, marks, pointers: arrows(), variables: vars(mid, "hi"), note: `${list[mid]} is too big, and so is everything to its right. Move hi before the middle.` });
      }
    }
    frames.push({ point: "missing", items, marks, pointers: [], variables: vars(), note: `lo has passed hi: nothing is left to look at, so ${target} is not in the list.`, result: "-1" });
    return { frames };
  },
};

const pairSum: Algorithm = {
  key: "pair-sum",
  title: "Two pointers: a pair that adds up",
  cellsLabel: "Sorted array",
  code: {
    JavaScript: {
      text: `function pairSum(list, target) {
  let left = 0;
  let right = list.length - 1;
  while (left < right) {
    const sum = list[left] + list[right];
    if (sum === target) return [left, right];
    if (sum < target) left++;
    else right--;
  }
  return null;
}`,
      points: { init: 3, sum: 5, found: 6, more: 7, less: 8, missing: 10 },
    },
    "C#": {
      text: `(int, int)? PairSum(int[] list, int target)
{
    int left = 0;
    int right = list.Length - 1;
    while (left < right)
    {
        int sum = list[left] + list[right];
        if (sum == target) return (left, right);
        if (sum < target) left++;
        else right--;
    }
    return null;
}`,
      points: { init: 4, sum: 7, found: 8, more: 9, less: 10, missing: 12 },
    },
  },
  fields: [
    { key: "list", label: "Numbers", hint: "They are put in order for you: the two pointers rely on it." },
    { key: "target", label: "Sum to find", hint: "Two different cells must add up to this." },
  ],
  example: { list: "1, 3, 4, 6, 8, 11", target: "10" },
  run(input) {
    const parsed = parseNumbers(input.list);
    if (typeof parsed === "string") return { error: parsed };
    const target = parseTarget(input.target);
    if (typeof target === "string") return { error: target };
    const list = [...parsed].sort((a, b) => a - b);
    const items = cells(list);
    const frames: AlgoFrame[] = [];
    let marks: Partial<Record<number, CellMark>> = {};
    let left = 0;
    let right = list.length - 1;
    const vars = (sum?: number, changed?: string) => [
      { name: "target", value: String(target) },
      { name: "left", value: String(left), changed: changed === "left" },
      { name: "right", value: String(right), changed: changed === "right" },
      ...(sum === undefined ? [] : [{ name: "sum", value: String(sum), changed: changed === "sum" }]),
    ];
    const arrows = () => [{ name: "left", at: left }, { name: "right", at: right }];
    frames.push({ point: "init", items, marks, pointers: arrows(), variables: vars(), note: "One pointer on the smallest number, one on the largest." });
    while (left < right) {
      const sum = list[left]! + list[right]!;
      frames.push({ point: "sum", items, marks: { ...marks, [left]: "active", [right]: "active" }, pointers: arrows(), variables: vars(sum, "sum"), note: `${list[left]} + ${list[right]} = ${sum}. The target is ${target}.` });
      if (sum === target) {
        frames.push({ point: "found", items, marks: { ...marks, [left]: "match", [right]: "match" }, pointers: arrows(), variables: vars(sum), note: `${list[left]} + ${list[right]} is the target. Found at positions ${left} and ${right}.`, result: `[${left}, ${right}]` });
        return { frames };
      }
      if (sum < target) {
        marks = { ...marks, [left]: "out" };
        left++;
        frames.push({ point: "more", items, marks, pointers: arrows(), variables: vars(sum, "left"), note: `${sum} is too small. The only way to a bigger sum is a bigger small number: move left up.` });
      } else {
        marks = { ...marks, [right]: "out" };
        right--;
        frames.push({ point: "less", items, marks, pointers: arrows(), variables: vars(sum, "right"), note: `${sum} is too big. The only way to a smaller sum is a smaller big number: move right down.` });
      }
    }
    frames.push({ point: "missing", items, marks, pointers: arrows(), variables: vars(), note: `The pointers have met: no two cells add up to ${target}.`, result: "null" });
    return { frames };
  },
};

const bubbleSort: Algorithm = {
  key: "bubble-sort",
  title: "Bubble sort",
  cellsLabel: "Array",
  bars: true,
  code: {
    JavaScript: {
      text: `function bubbleSort(list) {
  for (let end = list.length - 1; end > 0; end--) {
    let swapped = false;
    for (let i = 0; i < end; i++) {
      if (list[i] > list[i + 1]) {
        [list[i], list[i + 1]] = [list[i + 1], list[i]];
        swapped = true;
      }
    }
    if (!swapped) break;
  }
  return list;
}`,
      points: { pass: 3, compare: 5, swap: 6, settled: 2, early: 10, done: 12 },
    },
    "C#": {
      text: `int[] BubbleSort(int[] list)
{
    for (int end = list.Length - 1; end > 0; end--)
    {
        bool swapped = false;
        for (int i = 0; i < end; i++)
        {
            if (list[i] > list[i + 1])
            {
                (list[i], list[i + 1]) = (list[i + 1], list[i]);
                swapped = true;
            }
        }
        if (!swapped) break;
    }
    return list;
}`,
      points: { pass: 5, compare: 8, swap: 10, settled: 3, early: 14, done: 16 },
    },
  },
  fields: [{ key: "list", label: "Numbers", hint: "Up to 8, in any order. Try a list that is already sorted." }],
  example: { list: "5, 2, 8, 1, 4", target: "" },
  run(input) {
    const parsed = parseNumbers(input.list, 8);
    if (typeof parsed === "string") return { error: parsed };
    if (parsed.some((n) => n < 0)) return { error: "Use numbers from 0 up here, so that each can be drawn as a bar." };
    let items = cells(parsed);
    const frames: AlgoFrame[] = [];
    const n = items.length;
    let marks: Partial<Record<number, CellMark>> = {};
    let comparisons = 0;
    let swaps = 0;
    const num = (i: number) => Number(items[i]!.value);
    const vars = (end: number, swapped: boolean, i?: number, changed?: string) => [
      { name: "end", value: String(end), changed: changed === "end" },
      ...(i === undefined ? [] : [{ name: "i", value: String(i), changed: changed === "i" }]),
      { name: "swapped", value: String(swapped), changed: changed === "swapped" },
      { name: "comparisons", value: String(comparisons) },
      { name: "swaps", value: String(swaps) },
    ];
    let early = false;
    for (let end = n - 1; end > 0; end--) {
      let swapped = false;
      frames.push({ point: "pass", items, marks, pointers: [{ name: "end", at: end }], variables: vars(end, swapped, undefined, "end"), note: `A new pass over positions 0 to ${end}. The biggest number in them will end up at position ${end}.` });
      for (let i = 0; i < end; i++) {
        comparisons++;
        const bigger = num(i) > num(i + 1);
        frames.push({ point: "compare", items, marks: { ...marks, [i]: "active", [i + 1]: "active" }, pointers: [{ name: "i", at: i }, { name: "end", at: end }], variables: vars(end, swapped, i, "i"), note: `Compare neighbours: ${num(i)} and ${num(i + 1)}. ${bigger ? "The left one is bigger, so they are in the wrong order." : "They are already in order: leave them."}` });
        if (bigger) {
          items = items.map((item, at) => (at === i ? items[i + 1]! : at === i + 1 ? items[i]! : item));
          swaps++;
          swapped = true;
          frames.push({ point: "swap", items, marks: { ...marks, [i]: "swap", [i + 1]: "swap" }, pointers: [{ name: "i", at: i }, { name: "end", at: end }], variables: vars(end, swapped, i, "swapped"), note: `Swap them. ${num(i + 1)} moves one place to the right.` });
        }
      }
      if (!swapped) {
        marks = range(marks, 0, end, "done");
        frames.push({ point: "early", items, marks, pointers: [], variables: vars(end, swapped), note: "A whole pass with no swap: everything is already in order, so stop early." });
        early = true;
        break;
      }
      marks = { ...marks, [end]: "done" };
      frames.push({ point: "settled", items, marks, pointers: [{ name: "end", at: end }], variables: vars(end, swapped), note: `${num(end)} has bubbled to position ${end}, where it belongs. The next pass can stop one short.` });
    }
    marks = range(marks, 0, n - 1, "done");
    frames.push({ point: "done", items, marks, pointers: [], variables: [{ name: "comparisons", value: String(comparisons) }, { name: "swaps", value: String(swaps) }], note: `Sorted${early ? "" : ": one number is left, and one number is always in order"}. ${comparisons} comparisons and ${swaps} swaps for ${n} numbers.`, result: `[${items.map((i) => i.value).join(", ")}]` });
    return { frames };
  },
};

const OPEN = "([{";
const PAIRS: Record<string, string> = { ")": "(", "]": "[", "}": "{" };

const brackets: Algorithm = {
  key: "brackets",
  title: "A stack: matching brackets",
  cellsLabel: "Text, read left to right",
  code: {
    JavaScript: {
      text: `function balanced(text) {
  const pairs = { ")": "(", "]": "[", "}": "{" };
  const stack = [];
  for (const ch of text) {
    if ("([{".includes(ch)) stack.push(ch);
    else if (ch in pairs) {
      if (stack.pop() !== pairs[ch]) return false;
    }
  }
  return stack.length === 0;
}`,
      points: { init: 3, skip: 4, push: 5, pop: 7, wrong: 7, end: 10 },
    },
    "C#": {
      text: `bool Balanced(string text)
{
    var pairs = new Dictionary<char, char> { [')'] = '(', [']'] = '[', ['}'] = '{' };
    var stack = new Stack<char>();
    foreach (char ch in text)
    {
        if ("([{".Contains(ch)) stack.Push(ch);
        else if (pairs.ContainsKey(ch))
        {
            if (stack.Count == 0 || stack.Pop() != pairs[ch]) return false;
        }
    }
    return stack.Count == 0;
}`,
      points: { init: 4, skip: 5, push: 7, pop: 10, wrong: 10, end: 13 },
    },
  },
  fields: [{ key: "list", label: "Text with brackets", hint: `Up to ${ALGO_LIMITS.text} characters. Try "(]" and "((".` }],
  example: { list: "{[()]}", target: "" },
  run(input) {
    const text = input.list.trim();
    if (text.length === 0) return { error: "Type some text with brackets in it." };
    if (text.length > ALGO_LIMITS.text) return { error: `Use at most ${ALGO_LIMITS.text} characters, so that each step can be seen.` };
    const items = cells([...text]);
    const frames: AlgoFrame[] = [];
    let marks: Partial<Record<number, CellMark>> = {};
    const stack: string[] = [];
    const show = () => [{ name: "stack", value: `[${stack.join(", ")}]` }];
    frames.push({ point: "init", items, marks, pointers: [], variables: show(), stack: [], note: "An empty stack. Every opening bracket will wait on it for its partner." });
    for (let i = 0; i < items.length; i++) {
      const ch = items[i]!.value;
      const at = [{ name: "ch", at: i }];
      const vars = () => [{ name: "ch", value: ch, changed: true }, ...show()];
      if (OPEN.includes(ch)) {
        stack.push(ch);
        marks = { ...marks, [i]: "active" };
        frames.push({ point: "push", items, marks, pointers: at, variables: vars(), stack: [...stack], note: `${ch} opens. Push it: it must be closed before anything under it.` });
      } else if (ch in PAIRS) {
        const top = stack.pop();
        if (top !== PAIRS[ch]) {
          frames.push({ point: "wrong", items, marks: { ...marks, [i]: "out" }, pointers: at, variables: vars(), stack: [...stack], note: top === undefined ? `${ch} closes, but the stack is empty: nothing is open. Not balanced.` : `${ch} closes, but the last one opened was ${top}. They do not match. Not balanced.`, result: "false" });
          return { frames };
        }
        // The opening bracket this one closes is the last one still waiting.
        const opener = Number(Object.keys(marks).reverse().find((k) => marks[Number(k)] === "active"));
        marks = { ...marks, [opener]: "done", [i]: "done" };
        frames.push({ point: "pop", items, marks, pointers: at, variables: vars(), stack: [...stack], note: `${ch} closes. Pop the top of the stack: it is ${top}, its partner. A pair is done.` });
      } else {
        frames.push({ point: "skip", items, marks, pointers: at, variables: vars(), stack: [...stack], note: `${ch} is not a bracket: skip it.` });
      }
    }
    const ok = stack.length === 0;
    frames.push({ point: "end", items, marks: ok ? marks : Object.fromEntries(Object.entries(marks).map(([k, v]) => [k, v === "active" ? "out" : v])), pointers: [], variables: show(), stack: [...stack], note: ok ? "The text has ended and the stack is empty: every bracket found its partner. Balanced." : `The text has ended, but ${stack.join(" ")} ${stack.length === 1 ? "is" : "are"} still waiting to be closed. Not balanced.`, result: String(ok) });
    return { frames };
  },
};

interface Branch {
  id: number;
  value: number;
  depth: number;
  slot: number;
  parent?: number;
  left?: Branch;
  right?: Branch;
}

const searchTree: Algorithm = {
  key: "bst",
  title: "Binary search tree",
  cellsLabel: "Numbers to add, in this order",
  code: {
    JavaScript: {
      text: `function insert(node, value) {
  if (!node) return { value, left: null, right: null };
  if (value < node.value) {
    node.left = insert(node.left, value);
  } else {
    node.right = insert(node.right, value);
  }
  return node;
}
function contains(node, target) {
  while (node) {
    if (target === node.value) return true;
    node = target < node.value ? node.left : node.right;
  }
  return false;
}`,
      points: { begin: 1, place: 2, left: 4, right: 6, search: 10, found: 12, down: 13, missing: 15 },
    },
    "C#": {
      text: `Node Insert(Node? node, int value)
{
    if (node is null) return new Node(value);
    if (value < node.Value) node.Left = Insert(node.Left, value);
    else node.Right = Insert(node.Right, value);
    return node;
}

bool Contains(Node? node, int target)
{
    while (node is not null)
    {
        if (target == node.Value) return true;
        node = target < node.Value ? node.Left : node.Right;
    }
    return false;
}

class Node(int value)
{
    public int Value = value;
    public Node? Left, Right;
}`,
      points: { begin: 1, place: 3, left: 4, right: 5, search: 9, found: 13, down: 14, missing: 16 },
    },
  },
  fields: [
    { key: "list", label: "Numbers to add, in order", hint: "The order shapes the tree. Try 1, 2, 3, 4 and see what goes wrong." },
    { key: "target", label: "Number to look for", hint: "Looked for once the tree is built." },
  ],
  example: { list: "8, 3, 10, 1, 6, 14", target: "6" },
  run(input) {
    const parsed = parseNumbers(input.list);
    if (typeof parsed === "string") return { error: parsed };
    if (new Set(parsed).size !== parsed.length) return { error: "Use each number once, so that every box in the tree is different." };
    const target = parseTarget(input.target);
    if (typeof target === "string") return { error: target };
    const items = cells(parsed);
    const frames: AlgoFrame[] = [];
    const all: Branch[] = [];
    let root: Branch | undefined;
    let added: Partial<Record<number, CellMark>> = {};
    const tree = (marks: Partial<Record<number, CellMark>> = {}): TreeNode[] => all.map((b) => ({ id: b.id, value: String(b.value), depth: b.depth, slot: b.slot, parent: b.parent, mark: marks[b.id] }));
    frames.push({ point: "begin", items, marks: {}, pointers: [], variables: [], tree: [], note: "An empty tree. Each number will be dropped in at the top and find its own place." });
    for (let i = 0; i < parsed.length; i++) {
      const value = parsed[i]!;
      const marks = { ...added, [i]: "active" as CellMark };
      const at = [{ name: "value", at: i }];
      let parent: Branch | undefined;
      let side: "left" | "right" = "left";
      for (let node = root; node; node = node[side]) {
        side = value < node.value ? "left" : "right";
        parent = node;
        frames.push({ point: side, items, marks, pointers: at, variables: [{ name: "value", value: String(value) }, { name: "node", value: String(node.value), changed: true }], tree: tree({ [node.id]: "active" }), note: `${value} is ${side === "left" ? "smaller than" : "bigger than"} ${node.value}: go ${side}.` });
      }
      const depth = parent ? parent.depth + 1 : 0;
      if (depth >= TREE_LEVELS) return { error: `Adding ${value} would make the tree more than ${TREE_LEVELS} levels deep, too tall to draw. Mix the order up: numbers given in sorted order make one long line.` };
      const made: Branch = { id: i, value, depth, slot: parent ? parent.slot * 2 + (side === "left" ? 0 : 1) : 0, parent: parent?.id };
      if (parent) parent[side] = made;
      else root = made;
      all.push(made);
      added = { ...added, [i]: "done" };
      frames.push({ point: "place", items, marks: added, pointers: at, variables: [{ name: "value", value: String(value) }, { name: "node", value: "null", changed: true }], tree: tree({ [made.id]: "done" }), note: parent ? `Nothing is there yet, so ${value} becomes the ${side} child of ${parent.value}.` : `The tree is empty, so ${value} becomes the root: the box at the top.` });
    }
    const vars = (node?: Branch) => [{ name: "target", value: String(target) }, { name: "node", value: node ? String(node.value) : "null", changed: true }];
    frames.push({ point: "search", items, marks: added, pointers: [], variables: vars(root), tree: tree(root ? { [root.id]: "active" } : {}), note: `The tree is built. Now look for ${target}, starting at the root.` });
    const passed: Partial<Record<number, CellMark>> = {};
    let looks = 0;
    for (let node = root; node; ) {
      looks++;
      if (target === node.value) {
        frames.push({ point: "found", items, marks: added, pointers: [], variables: vars(node), tree: tree({ ...passed, [node.id]: "match" }), note: `${node.value} is the target. Found after looking at ${looks} of ${all.length} boxes.`, result: "true" });
        return { frames };
      }
      const side = target < node.value ? "left" : "right";
      passed[node.id] = "out";
      const next = node[side];
      frames.push({ point: "down", items, marks: added, pointers: [], variables: vars(next), tree: tree(next ? { ...passed, [next.id]: "active" } : passed), note: `${target} is ${side === "left" ? "smaller than" : "bigger than"} ${node.value}, so it can only be on the ${side}. Everything on the other side is skipped.` });
      node = next;
    }
    frames.push({ point: "missing", items, marks: added, pointers: [], variables: vars(), tree: tree(passed), note: `There is no box where ${target} would have to be, so it is not in the tree.`, result: "false" });
    return { frames };
  },
};

/** Builds a binary search tree from numbers, or says why it cannot be drawn. */
function grow(numbers: number[]): Branch[] | string {
  if (new Set(numbers).size !== numbers.length) return "Use each number once, so that every box in the tree is different.";
  const all: Branch[] = [];
  for (const [id, value] of numbers.entries()) {
    let parent: Branch | undefined;
    let side: "left" | "right" = "left";
    for (let node: Branch | undefined = all[0]; node; node = node[side]) {
      side = value < node.value ? "left" : "right";
      parent = node;
    }
    const depth = parent ? parent.depth + 1 : 0;
    if (depth >= TREE_LEVELS) return `Adding ${value} would make the tree more than ${TREE_LEVELS} levels deep, too tall to draw. Mix the order up: numbers given in sorted order make one long line.`;
    const made: Branch = { id, value, depth, slot: parent ? parent.slot * 2 + (side === "left" ? 0 : 1) : 0, parent: parent?.id };
    if (parent) parent[side] = made;
    all.push(made);
  }
  return all;
}

const levelOrder: Algorithm = {
  key: "level-order",
  title: "A queue: a tree, level by level",
  cellsLabel: "Visited, in order",
  code: {
    JavaScript: {
      text: `function levels(root) {
  const seen = [];
  const queue = [root];
  while (queue.length > 0) {
    const node = queue.shift();
    seen.push(node.value);
    if (node.left) queue.push(node.left);
    if (node.right) queue.push(node.right);
  }
  return seen;
}`,
      points: { init: 3, take: 5, visit: 6, left: 7, right: 8, done: 10 },
    },
    "C#": {
      text: `List<int> Levels(Node root)
{
    var seen = new List<int>();
    var queue = new Queue<Node>();
    queue.Enqueue(root);
    while (queue.Count > 0)
    {
        Node node = queue.Dequeue();
        seen.Add(node.Value);
        if (node.Left is not null) queue.Enqueue(node.Left);
        if (node.Right is not null) queue.Enqueue(node.Right);
    }
    return seen;
}`,
      points: { init: 5, take: 8, visit: 9, left: 10, right: 11, done: 13 },
    },
  },
  fields: [{ key: "list", label: "Numbers to build the tree from", hint: "The first is the root; each other one finds its place, smaller left and bigger right." }],
  example: { list: "8, 3, 10, 1, 6, 14", target: "" },
  run(input) {
    const parsed = parseNumbers(input.list);
    if (typeof parsed === "string") return { error: parsed };
    const all = grow(parsed);
    if (typeof all === "string") return { error: all };
    const frames: AlgoFrame[] = [];
    const state: Partial<Record<number, CellMark>> = {};
    const seen: number[] = [];
    const queue: Branch[] = [all[0]!];
    state[all[0]!.id] = "queued";
    const snap = (point: string, note: string, node?: Branch, result?: string): AlgoFrame => ({
      point,
      items: cells(seen),
      marks: range({}, 0, seen.length - 1, "done"),
      pointers: [],
      variables: [...(node ? [{ name: "node", value: String(node.value), changed: point === "take" }] : []), { name: "queue", value: `[${queue.map((b) => b.value).join(", ")}]`, changed: point !== "visit" }],
      tree: all.map((b) => ({ id: b.id, value: String(b.value), depth: b.depth, slot: b.slot, parent: b.parent, mark: state[b.id] })),
      queue: queue.map((b) => String(b.value)),
      note,
      result,
    });
    frames.push(snap("init", `The root, ${all[0]!.value}, is put in the queue. Everything else will be found from it.`));
    while (queue.length > 0) {
      const node = queue.shift()!;
      state[node.id] = "active";
      frames.push(snap("take", `Take from the front of the queue: ${node.value}. It has waited longest.`, node));
      seen.push(node.value);
      frames.push(snap("visit", `Visit ${node.value}: it is number ${seen.length} in the order.`, node));
      for (const side of ["left", "right"] as const) {
        const child = node[side];
        if (!child) continue;
        queue.push(child);
        state[child.id] = "queued";
        frames.push(snap(side, `${node.value} has a ${side} child, ${child.value}. It joins the back of the queue, behind everyone already waiting.`, node));
      }
      state[node.id] = "done";
    }
    frames.push(snap("done", "The queue is empty: every box has been visited, top level first, each level left to right.", undefined, `[${seen.join(", ")}]`));
    return { frames };
  },
};

const linkedList: Algorithm = {
  key: "linked-list",
  title: "Linked list: removing a node",
  cellsLabel: "",
  code: {
    JavaScript: {
      text: `function remove(head, target) {
  if (head.value === target) return head.next;
  let prev = head;
  while (prev.next !== null) {
    if (prev.next.value === target) {
      prev.next = prev.next.next;
      return head;
    }
    prev = prev.next;
  }
  return head;
}`,
      points: { start: 2, first: 2, init: 3, look: 5, unlink: 6, walk: 9, missing: 11 },
    },
    "C#": {
      text: `Link? Remove(Link head, int target)
{
    if (head.Value == target) return head.Next;
    Link prev = head;
    while (prev.Next is not null)
    {
        if (prev.Next.Value == target)
        {
            prev.Next = prev.Next.Next;
            return head;
        }
        prev = prev.Next;
    }
    return head;
}

class Link(int value)
{
    public int Value = value;
    public Link? Next;
}`,
      points: { start: 3, first: 3, init: 4, look: 7, unlink: 9, walk: 12, missing: 14 },
    },
  },
  fields: [
    { key: "list", label: "Values in the list, in order", hint: "Up to 6. The first is the head." },
    { key: "target", label: "Value to remove", hint: "Try the first one, the last one, and one that is not there." },
  ],
  example: { list: "8, 3, 10, 6", target: "10" },
  run(input) {
    const parsed = parseNumbers(input.list, 6);
    if (typeof parsed === "string") return { error: parsed };
    const target = parseTarget(input.target);
    if (typeof target === "string") return { error: target };
    const next: (number | null)[] = parsed.map((_, i) => (i + 1 < parsed.length ? i + 1 : null));
    const marks: Partial<Record<number, CellMark>> = {};
    let head: number | null = 0;
    const frames: AlgoFrame[] = [];
    const chain = () => {
      const values: number[] = [];
      for (let at = head; at !== null; at = next[at]!) values.push(parsed[at]!);
      return values.length > 0 ? values.join(" → ") : "empty";
    };
    const snap = (point: string, note: string, prev?: number, extra: Partial<Record<number, CellMark>> = {}, done = false): AlgoFrame => ({
      point,
      items: [],
      marks: {},
      pointers: prev === undefined ? [] : [{ name: "prev", at: prev }],
      variables: [{ name: "target", value: String(target) }, { name: "head", value: head === null ? "null" : `node ${parsed[head]}`, changed: point === "first" }, ...(prev === undefined ? [] : [{ name: "prev", value: `node ${parsed[prev]}`, changed: point === "init" || point === "walk" }])],
      list: { nodes: parsed.map((value, id) => ({ id, value: String(value), next: next[id]!, mark: extra[id] ?? marks[id] })), head },
      note,
      result: done ? chain() : undefined,
    });
    frames.push(snap("start", `head points at the first node, ${parsed[0]}. Is that the one to remove?`, undefined, { 0: "active" }));
    if (parsed[0] === target) {
      marks[0] = "out";
      head = next[0]!;
      frames.push(snap("first", `It is. Nothing points at the first node except head, so head simply moves on to ${parsed[head!]}. ${target} is out of the list.`, undefined, {}, true));
      return { frames };
    }
    let prev = 0;
    frames.push(snap("init", "It is not. prev starts on the head and will walk forward, always looking one node ahead.", prev));
    while (next[prev] !== null) {
      const ahead: number = next[prev]!;
      frames.push(snap("look", `prev is on ${parsed[prev]}. The node after it holds ${parsed[ahead]}: is that the target?`, prev, { [ahead]: "active" }));
      if (parsed[ahead] === target) {
        next[prev] = next[ahead]!;
        marks[ahead] = "out";
        frames.push(snap("unlink", `Yes. Point ${parsed[prev]}'s arrow past it, at ${next[prev] === null ? "nothing (null)" : parsed[next[prev]!]}. Nothing points at ${target} any more, so it is out of the list.`, prev, {}, true));
        return { frames };
      }
      prev = ahead;
      frames.push(snap("walk", "No. Move prev forward one node.", prev));
    }
    frames.push(snap("missing", `prev is on the last node and there is nothing after it. ${target} is not in the list, which is left as it was.`, prev, {}, true));
    return { frames };
  },
};

const reverseList: Algorithm = {
  key: "reverse-list",
  title: "Linked list: reversing it",
  cellsLabel: "",
  code: {
    JavaScript: {
      text: `function reverse(head) {
  let prev = null;
  let cur = head;
  while (cur !== null) {
    const next = cur.next;
    cur.next = prev;
    prev = cur;
    cur = next;
  }
  return prev;
}`,
      points: { init: 3, save: 5, flip: 6, movePrev: 7, moveCur: 8, done: 10 },
    },
    "C#": {
      text: `Link? Reverse(Link? head)
{
    Link? prev = null;
    Link? cur = head;
    while (cur is not null)
    {
        Link? next = cur.Next;
        cur.Next = prev;
        prev = cur;
        cur = next;
    }
    return prev;
}`,
      points: { init: 4, save: 7, flip: 8, movePrev: 9, moveCur: 10, done: 12 },
    },
  },
  fields: [{ key: "list", label: "Values in the list, in order", hint: "Up to 6. The first is the head." }],
  example: { list: "1, 2, 3, 4", target: "" },
  run(input) {
    const parsed = parseNumbers(input.list, 6);
    if (typeof parsed === "string") return { error: parsed };
    const n = parsed.length;
    const links: (number | null)[] = parsed.map((_, i) => (i + 1 < n ? i + 1 : null));
    const frames: AlgoFrame[] = [];
    let head = 0;
    let prev: number | null = null;
    let cur: number | null = 0;
    let next: number | null | undefined;
    const name = (at: number | null | undefined) => (at === null || at === undefined ? "null" : `node ${parsed[at]}`);
    const snap = (point: string, note: string, changed: string, result?: string): AlgoFrame => ({
      point,
      items: [],
      marks: {},
      // An arrow that points at nothing is not drawn; the variables say it is null.
      pointers: [{ name: "prev", at: prev ?? -1 }, { name: "cur", at: cur ?? -1 }, ...(next === undefined ? [] : [{ name: "next", at: next ?? -1 }])],
      variables: [{ name: "prev", value: name(prev), changed: changed === "prev" }, { name: "cur", value: name(cur), changed: changed === "cur" }, ...(next === undefined ? [] : [{ name: "next", value: name(next), changed: changed === "next" }])],
      list: { nodes: parsed.map((value, id) => ({ id, value: String(value), next: links[id]!, mark: id === cur ? "active" : prev !== null && id <= prev ? "done" : undefined })), head },
      note,
      result,
    });
    frames.push(snap("init", "prev is nothing yet, and cur is on the head. One node at a time, each arrow will be turned to point backwards.", "cur"));
    while (cur !== null) {
      next = links[cur]!;
      frames.push(snap("save", `Before touching ${parsed[cur]}'s arrow, remember where it leads: next is ${next === null ? "nothing, because this is the last node" : parsed[next]}.`, "next"));
      links[cur] = prev;
      frames.push(snap("flip", `Turn ${parsed[cur]}'s arrow round to point at prev: ${prev === null ? "nothing (null), because it will be the new end" : parsed[prev]}.${next === null ? "" : ` The chain is cut here; only next still knows where ${parsed[next]} is.`}`, ""));
      prev = cur;
      frames.push(snap("movePrev", `prev steps up to ${parsed[prev]}: the front of the part that is already reversed.`, "prev"));
      cur = next;
      frames.push(snap("moveCur", cur === null ? "cur steps on to nothing: there are no more nodes to turn." : `cur steps on to ${parsed[cur]}, found through the arrow that was saved.`, "cur"));
    }
    next = undefined;
    head = prev!;
    const chain: number[] = [];
    for (let at: number | null = head; at !== null; at = links[at]!) chain.push(parsed[at]!);
    frames.push(snap("done", `Every arrow now points backwards. prev is on ${parsed[head]}, which was last and is now first: it is returned as the new head.`, "", chain.join(" → ")));
    return { frames };
  },
};

const RECURSION_MAX = 6;

const recursion: Algorithm = {
  key: "recursion",
  title: "Recursion: factorial on the call stack",
  cellsLabel: "",
  stackLabel: "Call stack",
  code: {
    JavaScript: {
      text: `function factorial(n) {
  if (n <= 1) return 1;
  const rest = factorial(n - 1);
  return n * rest;
}`,
      points: { call: 1, base: 2, down: 3, back: 4, done: 4 },
    },
    "C#": {
      text: `long Factorial(int n)
{
    if (n <= 1) return 1;
    long rest = Factorial(n - 1);
    return n * rest;
}`,
      points: { call: 1, base: 3, down: 4, back: 5, done: 5 },
    },
  },
  fields: [{ key: "target", label: "Number (n)", hint: `From 1 to ${RECURSION_MAX}, so the whole stack fits on the screen.` }],
  example: { list: "", target: "4" },
  run(input) {
    if (!/^\s*\d+\s*$/.test(input.target) || Number(input.target) < 1 || Number(input.target) > RECURSION_MAX) return { error: `Give a whole number from 1 to ${RECURSION_MAX}.` };
    const top = Number(input.target);
    const frames: AlgoFrame[] = [];
    const stack: string[] = [];
    const snap = (point: string, note: string, n: number, rest?: number, result?: string): AlgoFrame => ({
      point,
      items: [],
      marks: {},
      pointers: [],
      variables: [...(stack.length > 0 ? [{ name: "n", value: String(n), changed: point === "call" }] : []), ...(rest === undefined ? [] : [{ name: "rest", value: String(rest), changed: true }]), { name: "frames on the stack", value: String(stack.length), changed: point === "call" || point === "back" || point === "done" }],
      stack: [...stack],
      note,
      result,
    });
    for (let n = top; n >= 1; n--) {
      stack.push(`factorial(${n})`);
      frames.push(snap("call", `factorial(${n}) is called. A new frame goes on top of the call stack, with its own n = ${n}.`, n));
      if (n > 1) {
        stack[stack.length - 1] = `${n} × factorial(${n - 1}) = ?`;
        frames.push(snap("down", `${n} is more than 1, so it needs factorial(${n - 1}) first. This frame stops on line 3 and waits for the answer.`, n));
      }
    }
    stack[stack.length - 1] = "factorial(1) returns 1";
    frames.push(snap("base", `n is 1: the base case. No further call is made. It returns 1 ${top === 1 ? "straight away" : "to whoever is waiting below"}.`, 1));
    let value = 1;
    for (let n = 2; n <= top; n++) {
      stack.pop();
      const rest = value;
      value = n * rest;
      stack[stack.length - 1] = `${n} × ${rest} returns ${value}`;
      frames.push(snap("back", `The frame on top has finished and is removed. factorial(${n}) wakes up with rest = ${rest}, and returns ${n} × ${rest} = ${value}.`, n, rest));
    }
    stack.pop();
    frames.push(snap("done", `The last frame returns ${value} to whoever called factorial(${top}). The call stack is empty again.`, top, undefined, String(value)));
    return { frames };
  },
};

export const ALGORITHMS = { "binary-search": binarySearch, "pair-sum": pairSum, "bubble-sort": bubbleSort, brackets, bst: searchTree, "level-order": levelOrder, "linked-list": linkedList, "reverse-list": reverseList, recursion } as const;
export type AlgoKey = "binary-search" | "pair-sum" | "bubble-sort" | "brackets" | "bst" | "level-order" | "linked-list" | "reverse-list" | "recursion";

/** The frames for an algorithm's own example. Its example is always valid; the tests hold that true. */
export function exampleFrames(key: AlgoKey, input?: Partial<AlgoInput>): AlgoFrame[] {
  const algorithm: Algorithm = ALGORITHMS[key];
  const ran = algorithm.run({ ...algorithm.example, ...input });
  if ("error" in ran) throw new Error(`${key}: ${ran.error}`);
  return ran.frames;
}

/** A frame in words, for people who cannot see the cells. */
export function describeFrame(frame: Pick<AlgoFrame, "items" | "marks" | "pointers" | "stack" | "tree" | "queue" | "list">): string {
  const list = frame.list;
  const named = (id: number) => list!.nodes.find((n) => n.id === id)!.value;
  // An arrow that points at nothing (null) is on no node, and is left out.
  const pointers = list ? frame.pointers.filter((p) => p.at >= 0 && p.at < list.nodes.length) : frame.pointers;
  const tree = frame.tree;
  const box = (id: number) => tree!.find((n) => n.id === id)!;
  const parts = [
    list ? `Linked list: head points at ${list.head === null ? "nothing" : named(list.head)}. ${list.nodes.map((n) => `${n.value} points at ${n.next === null ? "nothing" : named(n.next)}${n.mark ? ` (${MARK_WORDS[n.mark]})` : ""}`).join("; ")}.` : "",
    list || frame.items.length === 0 ? "" : `Cells: ${frame.items.map((item, i) => `${item.value}${frame.marks[i] ? ` (${MARK_WORDS[frame.marks[i]!]})` : ""}`).join(", ")}.`,
    pointers.length > 0 ? `Pointers: ${pointers.map((p) => (list ? `${p.name} on ${named(p.at)}` : `${p.name} at position ${p.at}`)).join(", ")}.` : "",
    frame.queue ? `Queue, front first: ${frame.queue.join(", ") || "empty"}.` : "",
    frame.stack ? `Stack, bottom first: ${frame.stack.join("; ") || "empty"}.` : "",
    tree ? (tree.length === 0 ? "Tree: empty." : `Tree: ${tree.map((n) => `${n.value}${n.parent === undefined ? " at the root" : ` ${n.slot % 2 === 0 ? "left" : "right"} of ${box(n.parent).value}`}${n.mark ? ` (${MARK_WORDS[n.mark]})` : ""}`).join("; ")}.`) : "",
  ];
  return parts.filter(Boolean).join(" ");
}
