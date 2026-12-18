import { describe, expect, it } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Every var(--name) a stylesheet uses must be defined somewhere: in a stylesheet, or set inline by a component.
// A misspelt name (Sprint 04 used --s4 for --s-4) silently turns padding and gaps into nothing.
const root = path.resolve(__dirname, "..");

function files(dir: string, ext: RegExp): string[] {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = path.join(dir, e.name);
    return e.isDirectory() ? files(p, ext) : ext.test(e.name) ? [p] : [];
  });
}

const css = files(root, /\.css$/);
const code = files(root, /\.tsx?$/);
const defined = new Set<string>();
for (const f of [...css, ...code]) {
  const text = fs.readFileSync(f, "utf8");
  for (const m of text.matchAll(/["'\s{;(](--[a-zA-Z0-9_-]+)["']?\s*:/g)) defined.add(m[1]!);
  // next/font declares its own: variable: "--font-name".
  for (const m of text.matchAll(/variable:\s*["'](--[a-zA-Z0-9_-]+)["']/g)) defined.add(m[1]!);
}

describe("stylesheet custom properties", () => {
  it.each(css.map((f) => [path.relative(root, f), f]))("%s uses only names that are defined", (_name, file) => {
    const text = fs.readFileSync(file, "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
    // A var() with a fallback is allowed to name something optional.
    const used = [...text.matchAll(/var\(\s*(--[a-zA-Z0-9_-]+)\s*\)/g)].map((m) => m[1]!);
    const missing = [...new Set(used.filter((v) => !defined.has(v)))].sort();
    expect(missing).toEqual([]);
  });
});
