// Type-checks a learner's TypeScript and turns it into JavaScript, for the TypeScript course's exercises.
// This only reads the code as text: nothing the learner wrote is run here. The JavaScript it returns is run
// elsewhere, in the sandbox (src/lib/learn/runCode.ts). It runs in a worker so that loading the compiler
// (several megabytes) and checking do not freeze the page.
/* global importScripts, ts */
let ready = null;

// What the lessons may use that the language itself does not define: printing and timers.
const ENVIRONMENT = `
declare const console: { log(...data: any[]): void; info(...data: any[]): void; warn(...data: any[]): void; error(...data: any[]): void };
declare function setTimeout(handler: (...args: any[]) => void, ms?: number): number;
declare function clearTimeout(id: number | undefined): void;
`;

function load() {
  if (!ready)
    ready = (async () => {
      importScripts("/ts/typescript.js");
      const libs = await (await fetch("/ts/libs.json")).json();
      return { libs };
    })();
  return ready;
}

self.onmessage = async (event) => {
  const { id, code } = event.data;
  try {
    const { libs } = await load();
    const files = { "/main.ts": String(code), "/environment.d.ts": ENVIRONMENT };
    for (const [name, text] of Object.entries(libs)) files["/" + name] = text;
    const options = {
      strict: true,
      target: ts.ScriptTarget.ES2020,
      module: ts.ModuleKind.None,
      lib: ["lib.es2020.d.ts"],
      noEmitOnError: false,
      skipLibCheck: true,
      types: [],
    };
    let js = "";
    const host = {
      fileExists: (name) => name in files,
      readFile: (name) => files[name],
      getSourceFile: (name, target) => (name in files ? ts.createSourceFile(name, files[name], target, true) : undefined),
      getDefaultLibFileName: () => "/lib.es2020.d.ts",
      getDefaultLibLocation: () => "/",
      writeFile: (name, text) => {
        if (name.endsWith("main.js")) js = text;
      },
      getCurrentDirectory: () => "/",
      getCanonicalFileName: (name) => name,
      useCaseSensitiveFileNames: () => true,
      getNewLine: () => "\n",
      directoryExists: () => true,
      getDirectories: () => [],
    };
    const program = ts.createProgram(["/main.ts", "/environment.d.ts"], options, host);
    const source = program.getSourceFile("/main.ts");
    const found = [...program.getSyntacticDiagnostics(source), ...program.getSemanticDiagnostics(source)];
    program.emit(source);
    const diagnostics = found.slice(0, 20).map((d) => {
      const at = d.file && d.start !== undefined ? d.file.getLineAndCharacterOfPosition(d.start) : { line: 0, character: 0 };
      return { line: at.line + 1, column: at.character + 1, code: d.code, message: ts.flattenDiagnosticMessageText(d.messageText, " ").slice(0, 400) };
    });
    self.postMessage({ id, diagnostics, js, version: ts.version });
  } catch (error) {
    self.postMessage({ id, failed: String((error && error.message) || error).slice(0, 300) });
  }
};
