import type { ReactNode } from "react";

/**
 * The hand-drawn line icon set (redesign D): 24px grid, 1.75 stroke, round caps, slightly uneven curves.
 * Inline SVG, no package, no image request. Always decorative: the control that holds an icon carries its name.
 */
const PATHS = {
  today: (
    <>
      <path d="M4.6 11.2l7.4-6.4 7.4 6.4" />
      <path d="M6.4 9.9v8.1c0 .9.7 1.6 1.6 1.6h8c.9 0 1.6-.7 1.6-1.6V9.9" />
      <path d="M10 19.4v-4.6c0-.6.4-1 1-1h2c.6 0 1 .4 1 1v4.6" />
    </>
  ),
  find: (
    <>
      <circle cx="10.6" cy="10.4" r="6.3" />
      <path d="M15.3 15.4c1.7 1.5 3.1 3 4.5 4.6" />
    </>
  ),
  myjobs: (
    <>
      <path d="M4.4 8.6c0-.9.7-1.6 1.6-1.6h12c.9 0 1.6.7 1.6 1.6v9.8c0 .9-.7 1.6-1.6 1.6H6c-.9 0-1.6-.7-1.6-1.6z" />
      <path d="M9.2 7V5.6c0-.8.6-1.4 1.4-1.4h2.8c.8 0 1.4.6 1.4 1.4V7M4.6 13c4.9 1.4 9.9 1.4 14.8 0" />
    </>
  ),
  prep: (
    <>
      <path d="M20.2 11.6c0 4.1-3.6 7-8 7-1 0-1.9-.1-2.8-.4L5.2 20l1.1-3.6c-1.4-1.2-2.4-2.9-2.4-4.8 0-3.9 3.6-6.9 8.1-6.9s8.2 3 8.2 6.9z" />
      <path d="M8.9 11.8l2.1 2.1 4.2-4.4" />
    </>
  ),
  network: (
    <>
      <circle cx="9" cy="8.4" r="3.3" />
      <path d="M2.9 19.6c.3-3.4 2.8-5.5 6.1-5.5s5.8 2.1 6.1 5.5" />
      <circle cx="17.2" cy="9.6" r="2.5" />
      <path d="M16.4 14.4c2.6-.2 4.5 1.5 4.8 4.2" />
    </>
  ),
  learn: <path d="M12 6.6C10 5.1 7 4.6 4 5.1v12.8c3-.4 6 .1 8 1.6 2-1.5 5-2 8-1.6V5.1c-3-.5-6 0-8 1.5zM12 6.6v12.6" />,
  portfolio: (
    <>
      <path d="M4.2 6.4c0-.9.7-1.6 1.6-1.6h12.4c.9 0 1.6.7 1.6 1.6v11.2c0 .9-.7 1.6-1.6 1.6H5.8c-.9 0-1.6-.7-1.6-1.6z" />
      <path d="M4.4 9.4h15.2M8.2 14.2c2.5-.3 5.1-.3 7.6 0" />
    </>
  ),
  profile: (
    <>
      <circle cx="12" cy="8.2" r="3.9" />
      <path d="M4.6 20c.4-3.7 3.4-6 7.4-6s7 2.3 7.4 6" />
    </>
  ),
  more: (
    <>
      <circle cx="6" cy="12" r="1.1" />
      <circle cx="12" cy="12" r="1.1" />
      <circle cx="18" cy="12" r="1.1" />
    </>
  ),
  mail: (
    <>
      <path d="M3.8 7.2c0-1 .7-1.7 1.7-1.7h13c1 0 1.7.7 1.7 1.7v9.6c0 1-.7 1.7-1.7 1.7h-13c-1 0-1.7-.7-1.7-1.7z" />
      <path d="M4.4 6.8c2.6 2.3 5 4 7.6 5.6 2.6-1.6 5-3.3 7.6-5.6" />
    </>
  ),
  lock: (
    <>
      <path d="M5.6 11.6c0-.9.7-1.6 1.6-1.6h9.6c.9 0 1.6.7 1.6 1.6v6.8c0 .9-.7 1.6-1.6 1.6H7.2c-.9 0-1.6-.7-1.6-1.6z" />
      <path d="M8.4 10V7.6c0-2.1 1.6-3.6 3.6-3.6s3.6 1.5 3.6 3.6V10" />
      <path d="M12 14.2v2" />
    </>
  ),
  paste: (
    <>
      <path d="M8.4 5.2H6.6c-.9 0-1.6.7-1.6 1.6v12.6c0 .9.7 1.6 1.6 1.6h10.8c.9 0 1.6-.7 1.6-1.6V6.8c0-.9-.7-1.6-1.6-1.6h-1.8" />
      <rect x="8.4" y="3.4" width="7.2" height="3.6" rx="1.4" />
      <path d="M8.6 11.4h6.8M8.6 14.6h4.6" />
    </>
  ),
  upload: (
    <>
      <path d="M6.5 3.8h7.4l4.6 4.6v11.2c0 .9-.7 1.6-1.6 1.6H6.5c-.9 0-1.6-.7-1.6-1.6V5.4c0-.9.7-1.6 1.6-1.6z" />
      <path d="M13.6 4v4.6h4.6M12 17.6v-6.4M9.4 13.6 12 11l2.6 2.6" />
    </>
  ),
  download: (
    <>
      <path d="M6.5 3.8h7.4l4.6 4.6v11.2c0 .9-.7 1.6-1.6 1.6H6.5c-.9 0-1.6-.7-1.6-1.6V5.4c0-.9.7-1.6 1.6-1.6z" />
      <path d="M13.6 4v4.6h4.6M8.8 14.6l2.2 2.2 4.2-4.6" />
    </>
  ),
  arrow: <path d="M5 12.2c4.6-.3 9.3-.2 13.6 0M13.8 7.4c1.7 1.7 3.3 3.2 4.9 4.8-1.6 1.6-3.2 3.2-4.9 4.8" />,
  check: <path d="M5.4 12.6l4 4 9.2-9.6" />,
  cog: (
    <>
      <circle cx="12" cy="12" r="3.1" />
      <path d="M12 3.6v2.2M12 18.2v2.2M3.6 12h2.2M18.2 12h2.2M6.1 6.1l1.6 1.6M16.3 16.3l1.6 1.6M17.9 6.1l-1.6 1.6M7.7 16.3l-1.6 1.6" />
    </>
  ),
  contrast: (
    <>
      <circle cx="12" cy="12" r="8.4" />
      <path d="M12 3.6v16.8a8.4 8.4 0 0 0 0-16.8Z" fill="currentColor" />
    </>
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof PATHS;

export function Icon({ name, size = 20, className }: { name: IconName; size?: number; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={className ? `ic ${className}` : "ic"}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      {PATHS[name]}
    </svg>
  );
}

/** The logo mark: a sheet with a tick, on the peach tile (the tile is drawn by the shell's CSS). */
export function LogoMark() {
  return (
    <svg aria-hidden="true" focusable="false" viewBox="0 0 32 32" width="26" height="26" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M9 6.5h10l5 5V24c0 1-.8 1.8-1.8 1.8H9.8C8.8 25.8 8 25 8 24V8.3c0-1 .6-1.8 1-1.8z" />
      <path d="M12.2 17.4l2.8 2.8 5-5.4" />
    </svg>
  );
}
