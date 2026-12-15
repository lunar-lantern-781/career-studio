// Builds the redesign mockups for directions a and b into self-contained files, redesign/<dir>/<name>.html.
// Run from the project root:  node .squadwright/design/tools/build-redesign.mjs
//
// Screen files start with a front-matter comment:  <!-- title: Find jobs | nav: find | shell: visitor -->
// The shell holds {{TITLE}}, {{CONTENT}}, {{STYLE}} and {{SCRIPT}}; a nav link marked data-nav="find" gets
// aria-current="page" when the screen's nav is "find". No network requests: fonts are local() system faces.
import { readFileSync, writeFileSync, readdirSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, "..", "redesign");

// Light/dark and theme switching for every mockup. ?mode=dark|light and ?theme=<id> drive screenshots.
const SCRIPT = `<script>
(function(){
  var d=document.documentElement, q=new URLSearchParams(location.search);
  var m=q.get("mode"), t=q.get("theme");
  if(m==="dark"||m==="light") d.dataset.mode=m;
  else if(!d.dataset.mode) d.dataset.mode=(window.matchMedia&&matchMedia("(prefers-color-scheme: dark)").matches)?"dark":"light";
  if(t) d.dataset.theme=t;
  function sync(){document.querySelectorAll("[data-mode-toggle]").forEach(function(b){b.setAttribute("aria-pressed", d.dataset.mode==="dark"?"true":"false");});
    document.querySelectorAll("[data-theme-pick]").forEach(function(b){b.setAttribute("aria-pressed", (d.dataset.theme||"")===b.dataset.themePick?"true":"false");});}
  document.addEventListener("click",function(e){
    var b=e.target.closest&&e.target.closest("[data-mode-toggle]");
    if(b){d.dataset.mode=d.dataset.mode==="dark"?"light":"dark";sync();}
    var p=e.target.closest&&e.target.closest("[data-theme-pick]");
    if(p){if(p.dataset.themePick)d.dataset.theme=p.dataset.themePick;else delete d.dataset.theme;sync();}
    var tab=e.target.closest&&e.target.closest("[role=tab]");
    if(tab){var list=tab.closest("[role=tablist]");list.querySelectorAll("[role=tab]").forEach(function(x){x.setAttribute("aria-selected",x===tab?"true":"false");x.tabIndex=x===tab?0:-1;var pn=document.getElementById(x.getAttribute("aria-controls")||"");if(pn)pn.hidden=x!==tab;});}
  });
  document.addEventListener("keydown",function(e){
    var tab=e.target.closest&&e.target.closest("[role=tab]"); if(!tab) return;
    var tabs=[].slice.call(tab.closest("[role=tablist]").querySelectorAll("[role=tab]")), i=tabs.indexOf(tab);
    var n=e.key==="ArrowRight"?i+1:e.key==="ArrowLeft"?i-1:e.key==="Home"?0:e.key==="End"?tabs.length-1:null;
    if(n===null) return; e.preventDefault(); var to=tabs[(n+tabs.length)%tabs.length]; to.click(); to.focus();
  });
  sync();
})();
</script>`;

// One shared base (shared/base.css, shared/shell*.html, shared/screens/*.html); each direction adds only its
// own <d>/style.css (tokens and layout). The direction's CSS comes after the base so it wins.
const shared = join(root, "shared");
const base = readFileSync(join(shared, "base.css"), "utf8");
const shells = { app: readFileSync(join(shared, "shell.html"), "utf8"), visitor: readFileSync(join(shared, "shell-visitor.html"), "utf8") };
for (const dir of ["a", "b"]) {
  if (!existsSync(join(root, dir, "style.css"))) continue;
  const style = base + "\n/* ---- direction " + dir + " ---- */\n" + readFileSync(join(root, dir, "style.css"), "utf8");
  for (const file of readdirSync(join(shared, "screens")).filter((f) => f.endsWith(".html"))) {
    const body = readFileSync(join(shared, "screens", file), "utf8");
    const fm = Object.fromEntries(
      (body.match(/^<!--(.*?)-->/s)?.[1] ?? "")
        .split("|")
        .map((s) => s.split(":").map((x) => x.trim()))
        .filter((p) => p.length === 2),
    );
    const shell = shells[fm.shell] ?? shells.app;
    let html = shell
      .replace("{{STYLE}}", () => `<style>\n${style}\n</style>`)
      .replace("{{SCRIPT}}", () => SCRIPT)
      .replace(/\{\{DIR\}\}/g, dir)
      .replace(/\{\{TITLE\}\}/g, () => fm.title ?? file)
      .replace("{{CONTENT}}", () => body.replace(/^<!--.*?-->\s*/s, ""));
    if (fm.nav) html = html.replace(new RegExp(`data-nav="${fm.nav}"`, "g"), `data-nav="${fm.nav}" aria-current="page"`);
    writeFileSync(join(root, dir, file), html);
    console.log(`built ${dir}/${file}`);
  }
}
