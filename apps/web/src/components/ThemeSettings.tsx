"use client";

import { useEffect, useState } from "react";
import { DEFAULT_PREFS, MODES, THEMES, loadPrefs, savePrefs, type Mode, type ThemePrefs } from "@/lib/theme";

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

  const isDefault = prefs.mode === DEFAULT_PREFS.mode && prefs.theme === DEFAULT_PREFS.theme;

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
                style={{ background: `linear-gradient(90deg, ${theme.colors[0]} 50%, ${theme.colors[1]} 50%)` }}
              />
              <span>
                <strong>{theme.name}</strong>
                <span className="hint">{theme.blurb}</span>
              </span>
            </label>
          ))}
        </div>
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
