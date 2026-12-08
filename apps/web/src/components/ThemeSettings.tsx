"use client";

import { useEffect, useState } from "react";
import { DEFAULT_PREFS, MODES, THEMES, WASHES, loadPrefs, savePrefs, type Mode, type ThemePrefs } from "@/lib/theme";

const MODE_LABEL: Record<Mode, { name: string; blurb: string }> = {
  system: { name: "System", blurb: "Follow this computer’s setting" },
  light: { name: "Light", blurb: "Always light" },
  dark: { name: "Dark", blurb: "Always dark" },
};

/**
 * Theme controls shown in the top-right menu. Changes apply immediately and are remembered in this browser.
 * `basic` is for someone who is not signed in: light, dark or the system's, and nothing more.
 */
export function ThemeSettings({ basic = false }: { basic?: boolean }) {
  const [prefs, setPrefs] = useState<ThemePrefs>(DEFAULT_PREFS);
  const [status, setStatus] = useState("");

  useEffect(() => setPrefs(loadPrefs()), []);

  const update = (patch: Partial<ThemePrefs>, announcement: string) => {
    const next = { ...prefs, ...patch };
    setPrefs(next);
    savePrefs(next);
    setStatus(announcement);
  };

  const isDefault = prefs.mode === DEFAULT_PREFS.mode && prefs.theme === DEFAULT_PREFS.theme && prefs.wash === DEFAULT_PREFS.wash;
  const swatchOf = THEMES.find((t) => t.id === prefs.theme) ?? THEMES[0];

  return (
    <section className="theme-controls" aria-labelledby="theme-heading">
      <h2 id="theme-heading">Theme</h2>

      <fieldset className="plain">
        <legend>Appearance</legend>
        <div className="radio-cards">
          {MODES.map((mode) => (
            <label className="radio-card" key={mode}>
              <input
                type="radio"
                name="theme-mode"
                value={mode}
                checked={prefs.mode === mode}
                onChange={() => update({ mode }, `Appearance set to ${MODE_LABEL[mode].name}.`)}
              />
              <span>
                <strong>{MODE_LABEL[mode].name}</strong>
                <span className="hint">{MODE_LABEL[mode].blurb}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {!basic && (
        <>
      <fieldset className="plain">
        <legend>Colour theme</legend>
        <div className="radio-cards">
          {THEMES.map((theme) => (
            <label className="radio-card" key={theme.id}>
              <input
                type="radio"
                name="theme-colour"
                value={theme.id}
                checked={prefs.theme === theme.id}
                onChange={() => update({ theme: theme.id }, `Colour theme set to ${theme.name}.`)}
              />
              <span
                className="swatch"
                aria-hidden="true"
                style={{ background: `linear-gradient(135deg, ${theme.colors[0]}, ${theme.colors[1]} 55%, ${theme.colors[2]})` }}
              />
              <span>
                <strong>{theme.name}</strong>
                <span className="hint">{theme.blurb}</span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <fieldset className="plain">
        <legend>Background colour</legend>
        <div className="radio-cards">
          {WASHES.map((wash, i) => (
            <label className="radio-card" key={wash.id}>
              <input
                type="radio"
                name="theme-wash"
                value={wash.id}
                checked={prefs.wash === wash.id}
                disabled={prefs.theme === "plain"}
                onChange={() => update({ wash: wash.id }, `Background colour set to ${wash.name}.`)}
              />
              {/* The chosen theme's colours at this strength, as a small preview. */}
              <span className="swatch swatch-wash" aria-hidden="true">
                <span style={{ opacity: [0.22, 0.5, 0.85][i], background: `linear-gradient(135deg, ${swatchOf.colors[0]}, ${swatchOf.colors[1]} 55%, ${swatchOf.colors[2]})` }} />
              </span>
              <span>
                <strong>{wash.name}</strong>
                <span className="hint">{wash.blurb}</span>
              </span>
            </label>
          ))}
        </div>
        {prefs.theme === "plain" && <p className="hint">The Plain theme has no background colour. Choose another theme to use this.</p>}
      </fieldset>

      <div>
        <button type="button" className="btn btn-sm" disabled={isDefault} onClick={() => update(DEFAULT_PREFS, "Theme reset to the default.")}>
          Reset to default
        </button>
      </div>
        </>
      )}
      <p className="sr-only" role="status">
        {status}
      </p>
    </section>
  );
}
