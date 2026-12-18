// Shared by every flow-v2 mockup: the icon sprite (D's hand-drawn set plus a few new ones), the desktop top bar,
// the phone bar (four places), ?dark for dark mode, and simple tab switching. Mockup only: no data, no network.
(() => {
  if (/[?&]dark/.test(location.search)) document.documentElement.dataset.mode = "dark";
  const P = {
    today: '<circle cx="12" cy="12.2" r="4.3"/><path d="M12 3.1v2.3M12 18.8v2.2M3.2 12.1h2.3M18.6 12.3h2.2M5.7 5.8l1.6 1.6M16.8 16.9l1.5 1.5M5.8 18.3l1.6-1.6M16.7 7.4l1.6-1.6"/>',
    jobs: '<path d="M4.1 8.6c0-1 .6-1.7 1.6-1.7h12.6c1 0 1.7.7 1.7 1.7v9.1c0 1-.7 1.6-1.7 1.6H5.7c-1 0-1.6-.6-1.6-1.6z"/><path d="M9 6.8V5.7c0-.8.5-1.3 1.3-1.3h3.4c.8 0 1.3.5 1.3 1.3v1.1M4.3 12.3c5.1 1.9 10.4 1.9 15.4 0"/>',
    prepare: '<path d="M5 5.6c4.6-1.4 9.4-1.4 14 0 .8 2.9.8 5.8 0 8.6-2.8.8-5.6 1.1-8.4.8l-4.3 3.5.4-3.9c-.7-.2-1.3-.3-1.7-.5-.8-2.8-.8-5.6 0-8.5z"/><path d="M9 10h.01M12 10h.01M15 10h.01"/>',
    me: '<circle cx="12" cy="8.2" r="3.9"/><path d="M4.4 20.4c1.4-3.9 4.3-5.8 7.6-5.8s6.3 1.9 7.7 5.8"/>',
    search: '<circle cx="10.6" cy="10.4" r="6.3"/><path d="M15.3 15.4c1.7 1.5 3.1 3 4.5 4.6"/>',
    mail: '<path d="M3.8 7.2c0-1 .7-1.7 1.7-1.7h13c1 0 1.7.7 1.7 1.7v9.6c0 1-.7 1.7-1.7 1.7h-13c-1 0-1.7-.7-1.7-1.7z"/><path d="M4.4 6.8c2.6 2.3 5 4 7.6 5.6 2.6-1.6 5-3.3 7.6-5.6"/>',
    paste: '<path d="M8.4 5.2H7c-1 0-1.7.7-1.7 1.7v11.6c0 1 .7 1.7 1.7 1.7h10c1 0 1.7-.7 1.7-1.7V6.9c0-1-.7-1.7-1.7-1.7h-1.4"/><rect x="8.6" y="3.6" width="6.8" height="3.4" rx="1.2"/><path d="M9 12h6M9 15.4h4"/>',
    back: '<path d="M19.4 12.2c-4.9-.3-9.6-.2-14.4 0M10.3 6.3c-1.9 2-3.6 3.9-5.3 5.9 1.7 1.9 3.4 3.8 5.3 5.6"/>',
    chev: '<path d="M9.6 5.8c2.1 2 4.2 4.1 6 6.2-1.8 2.1-3.9 4.2-6 6.2"/>',
    x: '<path d="M6.6 6.5c3.6 3.7 7.2 7.3 10.8 11M17.4 6.6c-3.7 3.6-7.3 7.2-10.9 10.8"/>',
    more: '<path d="M6 12h.01M12 12h.01M18 12h.01" stroke-width="3"/>',
    check: '<path d="M5.4 12.6l4 4 9.2-9.6"/>',
    bookmark: '<path d="M7 4.6h10c.6 0 1 .4 1 1v14l-6-3.9-6 3.9v-14c0-.6.4-1 1-1z"/>',
    filter: '<path d="M4.5 7h15M7.5 12h9M10.5 17h3"/>',
    download: '<path d="M12 4.2v11M7.6 11c1.5 1.5 2.9 3 4.4 4.3 1.5-1.3 2.9-2.8 4.4-4.3M5 19.6h14"/>',
    cal: '<rect x="4.2" y="5.4" width="15.6" height="14.2" rx="2.4"/><path d="M8 3.6v3.4M16 3.6v3.4M4.6 10h14.8"/>',
    people: '<circle cx="9" cy="9" r="3.2"/><path d="M3.4 19.2c.9-3.2 3-5 5.6-5s4.7 1.8 5.6 5"/><circle cx="16.6" cy="8.2" r="2.5"/><path d="M15.9 13.3c2.3-.2 4.1 1.3 4.8 4.2"/>',
    doc: '<path d="M7 3.8h7.2l4 4V19c0 .7-.6 1.3-1.3 1.3H7c-.7 0-1.3-.6-1.3-1.3V5.1c0-.7.6-1.3 1.3-1.3z"/><path d="M14 4v4h4M8.8 12.4h6.4M8.8 15.8h4.4"/>',
    learn: '<path d="M12 6.6C10 5.1 7 4.6 4 5.1v12.8c3-.4 6 .1 8 1.6 2-1.5 5-2 8-1.6V5.1c-3-.5-6 0-8 1.5zM12 6.6v12.6"/>',
    portfolio: '<rect x="4" y="4.6" width="16" height="14.8" rx="2.6"/><path d="M4.6 16.1l4.3-4.4 3.3 3.1 2.6-2.4 4.7 4.3"/><circle cx="15.4" cy="8.9" r="1.4"/>',
    gear: '<circle cx="12" cy="12" r="3"/><path d="M12 2.8v3M12 18.2v3M2.8 12h3M18.2 12h3M5.4 5.4l2.1 2.1M16.5 16.5l2.1 2.1M5.4 18.6l2.1-2.1M16.5 7.5l2.1-2.1"/>',
    moon: '<path d="M18.6 14.6c-4.8 1.6-9.7-2.3-8.9-7.4.2-1.1.6-2 1.2-2.8-4.4.5-7.3 4.8-6.2 9.2 1.1 4.4 5.7 6.8 9.9 5.2 1.7-.7 3.1-2.1 4-4.2z"/>',
    out: '<path d="M14 4.6h3.6c.8 0 1.4.6 1.4 1.4v12c0 .8-.6 1.4-1.4 1.4H14M10.4 8.2C9 9.4 7.7 10.7 6.4 12c1.3 1.3 2.6 2.6 4 3.8M6.8 12H15"/>',
    sparkpen: '<path d="M15.6 4.8l3.6 3.6-9.8 9.8-4.4.8.8-4.4z"/><path d="M13.6 6.8l3.6 3.6"/>',
    lock: '<rect x="5.4" y="10.4" width="13.2" height="9.4" rx="2.2"/><path d="M8.4 10.4V8c0-2 1.6-3.6 3.6-3.6S15.6 6 15.6 8v2.4"/>'
  };
  const sprite = '<svg xmlns="http://www.w3.org/2000/svg" style="display:none">' + Object.entries(P).map(([k, v]) => `<symbol id="i-${k}" viewBox="0 0 24 24">${v}</symbol>`).join("") + "</svg>";
  document.body.insertAdjacentHTML("afterbegin", sprite);
  const ic = (n) => `<svg class="ic" aria-hidden="true"><use href="#i-${n}"/></svg>`;
  window.ic = ic;
  document.querySelectorAll("[data-ic]").forEach((el) => el.insertAdjacentHTML("afterbegin", ic(el.dataset.ic)));

  const place = document.body.dataset.place;
  const badge = document.body.dataset.todayCount || "4";
  const items = [["today", "Today"], ["jobs", "Jobs"], ["prepare", "Prepare"]];
  const cur = (k) => (k === place ? ' aria-current="page"' : "");
  const dot = (k) => (k === "today" && badge !== "0" ? `<span class="dot" aria-label="${badge} need you">${badge}</span>` : "");
  const top = `<header class="bar"><a class="brand" href="today.html"><span class="brand-mark" aria-hidden="true"><svg viewBox="0 0 32 32"><path d="M9 6.5h10l5 5V24c0 1-.8 1.8-1.8 1.8H9.8C8.8 25.8 8 25 8 24V8.3c0-1 .6-1.8 1-1.8z"/><path d="M12.2 17.4l2.8 2.8 5-5.4"/></svg></span>Career Studio</a>
    <nav class="nav" aria-label="Primary">${items.map(([k, l]) => `<a href="${k}.html"${cur(k)}>${ic(k)}${l}${dot(k)}</a>`).join("")}</nav>
    <div class="bar-end"><a class="me-pill" href="me.html"${cur("me")}><span class="av t-mint">AE</span>Me</a></div></header>`;
  const bottom = `<nav class="tabbar" aria-label="Primary">${[...items, ["me", "Me"]].map(([k, l]) => `<a href="${k}.html"${cur(k)}>${ic(k)}<span>${l}</span>${dot(k)}</a>`).join("")}</nav>`;
  if (place) { document.body.insertAdjacentHTML("afterbegin", top); document.body.insertAdjacentHTML("beforeend", bottom); }

  document.querySelectorAll("[role=tablist]").forEach((list) => {
    list.addEventListener("click", (e) => {
      const t = e.target.closest("[role=tab]");
      if (!t) return;
      list.querySelectorAll("[role=tab]").forEach((b) => {
        const on = b === t;
        b.setAttribute("aria-selected", on);
        const p = document.getElementById(b.getAttribute("aria-controls"));
        if (p) p.hidden = !on;
      });
    });
  });
})();
