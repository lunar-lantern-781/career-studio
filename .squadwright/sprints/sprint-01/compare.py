#!/usr/bin/env python3
"""Writes compare.html: each screen before and after, side by side. Run from this folder; reruns pick up new shots."""
import os, html
names = sorted(os.listdir("shots/before"))
rows = []
for n in names:
    screen = n[:-4]
    after = os.path.exists(f"shots/after/{n}")
    rows.append(f"""<section><h2>{html.escape(screen.replace('-', ' '))}</h2><div class="pair">
<figure><figcaption>Before</figcaption><a href="shots/before/{n}"><img src="shots/before/{n}" alt="Before: {html.escape(screen)}"></a></figure>
<figure><figcaption>After</figcaption>{f'<a href="shots/after/{n}"><img src="shots/after/{n}" alt="After: {html.escape(screen)}"></a>' if after else '<p class="none">Not taken yet</p>'}</figure>
</div></section>""")
done = sum(os.path.exists(f"shots/after/{n}") for n in names)
extra = sorted(f for f in os.listdir("shots/after") if f.endswith(".png") and f not in names) if os.path.isdir("shots/after") else []
if extra:
    rows.insert(0, '<section><h2>Theme checks (after only: the hero in each theme)</h2><div class="pair">' + "".join(
        f'<figure><figcaption>{html.escape(f[:-4].replace("-", " "))}</figcaption><a href="shots/after/{f}"><img src="shots/after/{f}" alt="{html.escape(f[:-4])}"></a></figure>' for f in extra) + "</div></section>")
open("compare.html", "w").write(f"""<!doctype html><html lang="en"><meta charset="utf-8"><meta http-equiv="refresh" content="60">
<title>Sprint 01: before and after</title>
<style>body{{font:15px system-ui,sans-serif;margin:24px;background:#f4f5f7;color:#1c2230}}h1{{margin:0 0 4px}}p.lead{{margin:0 0 20px;color:#555}}
section{{background:#fff;border:1px solid #ddd;border-radius:10px;padding:12px 16px;margin:0 0 16px}}h2{{margin:0 0 8px;font-size:16px;text-transform:capitalize}}
.pair{{display:grid;grid-template-columns:1fr 1fr;gap:12px;align-items:start}}figure{{margin:0}}figcaption{{font-weight:600;margin-bottom:4px}}
img{{width:100%;border:1px solid #ccc;border-radius:6px}}.none{{padding:40px;text-align:center;color:#888;border:1px dashed #bbb;border-radius:6px}}</style>
<h1>Sprint 01: before and after</h1><p class="lead">{done} of {len(names)} after screenshots taken. Click a picture to see it full size. This page reloads every minute.</p>
{''.join(rows)}</html>""")
print(done, len(names))
