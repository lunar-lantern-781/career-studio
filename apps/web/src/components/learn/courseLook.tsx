import type { CSSProperties } from "react";

/**
 * How a course looks wherever it appears: one colour and one small picture, the same on the list of courses
 * and on the course's own page. A course added later without an entry here gets the plain one.
 */
const LOOKS: Record<string, { colour: string; paths: string[] }> = {
  // Boxes joined by lines: parts of a system.
  "system-design": { colour: "#7c3aed", paths: ["M4 4h6v5H4zM14 4h6v5h-6zM9 15h6v5H9z", "M7 9v3h10V9M12 12v3"] },
  // Curly braces.
  javascript: { colour: "#b45309", paths: ["M9 4c-2 0-3 1-3 3v2c0 1.5-.8 3-2 3 1.200 0 2 1.500 2 3v2c0 2 1 3 3 3", "M15 4c2 0 3 1 3 3v2c0 1.500.8 3 2 3-1.200 0-2 1.500-2 3v2c0 2-1 3-3 3"] },
  // Angle brackets: types.
  typescript: { colour: "#2563eb", paths: ["M8 7l-5 5 5 5M16 7l5 5-5 5", "M13.500 5l-3 14"] },
  // A hash sign.
  csharp: { colour: "#059669", paths: ["M9 4L7 20M17 4l-2 16M4 9h17M3 15h17"] },
  // A small tree of nodes.
  dsa: { colour: "#db2777", paths: ["M12 3a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM6 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM18 16a2 2 0 1 0 0 4 2 2 0 0 0 0-4Z", "M11 7l-4 9M13 7l4 9"] },
  // Bars on a plan, one after another.
  "project-management": { colour: "#0891b2", paths: ["M4 6h9M8 12h10M6 18h7", "M3 3v18"] },
  angular: { colour: "#dc2626", paths: ["M12 3l8 3-1.200 11L12 21l-6.800-4L4 6z", "M9 15l3-7 3 7M10 13h4"] },
};
const PLAIN = { colour: "#4f46e5", paths: ["M4 6h16M4 12h16M4 18h10"] };

/** The course's colour, for CSS to use as <code>--course</code>. */
export const courseStyle = (key: string): CSSProperties => ({ "--course": (LOOKS[key] ?? PLAIN).colour }) as CSSProperties;

/** The course's small picture, in a tile of its colour. Decorative: the course's name is always beside it. */
export function CourseIcon({ course, size = 22 }: { course: string; size?: number }) {
  const look = LOOKS[course] ?? PLAIN;
  return (
    <span className="course-icon" aria-hidden="true">
      <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
        {look.paths.map((d) => (
          <path key={d} d={d} />
        ))}
      </svg>
    </span>
  );
}
