// Puts the TypeScript compiler where a learner's browser can fetch it, for the exercises of the TypeScript
// course (ADR 0030). The project itself is compiled with TypeScript 7, which is a native program and cannot run
// in a browser; version 6 is the last written in JavaScript, and is installed beside it as "typescript-6" for
// this one purpose. Runs before "dev" and "build". What it writes (public/ts) is generated and not committed.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const web = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(web, "node_modules", "typescript-6", "lib");
const to = join(web, "public", "ts");
mkdirSync(to, { recursive: true });
cpSync(join(from, "typescript.js"), join(to, "typescript.js"));
// The compiler is redistributed to browsers, so its licence and notices go with it (Apache-2.0).
for (const name of ["LICENSE.txt", "ThirdPartyNoticeText.txt"]) cpSync(join(from, "..", name), join(to, name));

// The standard library's type declarations for ES2020, without the browser's (lessons use console and timers
// only, declared by the checker itself). One file refers to others; follow those references.
const libs = {};
const wanted = ["lib.es2020.d.ts"];
while (wanted.length > 0) {
  const name = wanted.pop();
  if (libs[name]) continue;
  const text = readFileSync(join(from, name), "utf8");
  libs[name] = text;
  for (const match of text.matchAll(/\/\/\/\s*<reference\s+lib="([^"]+)"\s*\/>/g)) wanted.push(`lib.${match[1]}.d.ts`);
}
writeFileSync(join(to, "libs.json"), JSON.stringify(libs));
const version = JSON.parse(readFileSync(join(web, "node_modules", "typescript-6", "package.json"), "utf8")).version;
writeFileSync(join(to, "version.json"), JSON.stringify({ version }));
console.log(`TypeScript ${version} for the browser: compiler and ${Object.keys(libs).length} library files copied to public/ts`);
