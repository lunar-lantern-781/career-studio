#!/usr/bin/env python3
"""Writes compare.html: round 2 directions side by side (light, dark, phone). Rerun to pick up new shots."""
import os, html
screens = [("Home (visitor)", "home-visitor", "home"), ("Find jobs", "find-jobs", "find-jobs"), ("My jobs + Tailor panel", "my-jobs", "my-jobs"),
           ("Job page (Match)", "job-match", "job-match"), ("Network", "network", "network")]
names = {"d": "D · Soft and colourful", "e": "E · Elegant and minimal", "f": "F · Polished modern SaaS"}
dirs = [d for d in "def" if any(f.startswith(d + "-") for f in os.listdir("shots"))]
def find(d, a, b):
    for stem in (a, b):
        if os.path.exists(f"shots/{d}-{stem}.png"): return stem
    return None
def pitch(d):
    p = f"{d}/notes.md"
    if os.path.exists(p):
        for line in open(p):
            t = line.strip().lstrip("#").strip()
            if t: return t
    return ""
body = []
for d in dirs:
    body.append(f"<section><h2>{names[d]}</h2><p class='pitch'>{html.escape(pitch(d))}</p>")
    for title, a, b in screens:
        stem = find(d, a, b)
        if not stem: continue
        page = f"{d}/{stem}.html" if os.path.exists(f"{d}/{stem}.html") else f"{d}/{a}.html"
        imgs = "".join(f"<figure><figcaption>{cap}</figcaption><a href='shots/{d}-{stem}{suf}.png'><img src='shots/{d}-{stem}{suf}.png' alt='{names[d]} {title} {cap}'></a></figure>"
                       for cap, suf in (("Light", ""), ("Dark", "-dark"), ("Phone", "-phone")) if os.path.exists(f"shots/{d}-{stem}{suf}.png"))
        body.append(f"<div class='screen'><h3>{title} <a href='{page}'>open live mockup</a></h3><div class='row'>{imgs}</div></div>")
    body.append("</section>")
open("compare.html", "w").write(f"""<!doctype html><html lang="en"><meta charset="utf-8"><title>Redesign round 2</title>
<style>body{{font:14px -apple-system,system-ui,sans-serif;margin:24px;background:#f1f2f5;color:#1b2130}}h1{{margin:0 0 4px}}
section{{background:#fff;border:1px solid #d8dbe3;border-radius:14px;padding:16px 20px;margin:0 0 22px}}h2{{margin:0}}.pitch{{color:#555;margin:4px 0 12px}}
.screen{{margin:0 0 16px}}h3{{font-size:14px;margin:0 0 6px}}h3 a{{font-weight:400;font-size:13px;margin-left:8px}}
.row{{display:grid;grid-template-columns:2fr 2fr 1fr;gap:10px;align-items:start}}figure{{margin:0}}figcaption{{font-size:12px;color:#666;margin-bottom:3px}}
img{{width:100%;border:1px solid #ccd;border-radius:6px;display:block}}</style>
<h1>Redesign round 2</h1><p>Each direction: light, dark and phone. Click a picture for full size, or "open live mockup" to click around (add ?dark for dark mode).</p>
{''.join(body)}</html>""")
print("directions:", dirs)
