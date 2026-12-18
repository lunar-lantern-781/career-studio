"use client"; // Error boundaries must be Client Components

/**
 * The last resort: shown when the frame every page sits in fails, so none of the application's own styles or
 * parts can be relied on. It is a whole document of its own with a few plain styles, following the device's
 * light or dark setting.
 */
export default function GlobalError({ retry }: { error: unknown; retry: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, fontFamily: "system-ui, -apple-system, 'Segoe UI', sans-serif", colorScheme: "light dark" }}>
        <title>Something went wrong · Career Studio</title>
        <main style={{ maxWidth: 520, margin: "12vh auto", padding: "0 20px", lineHeight: 1.5 }} role="alert">
          <h1 style={{ fontSize: 24 }}>Career Studio ran into a problem</h1>
          <p>It is a fault on our side, not something you did. What you have saved is safe.</p>
          <p>
            <button type="button" onClick={() => retry()} style={{ font: "inherit", padding: "8px 16px", cursor: "pointer" }}>
              Try again
            </button>
          </p>
          <p>
            <a href="/today">Go to the start page</a>
          </p>
        </main>
      </body>
    </html>
  );
}
