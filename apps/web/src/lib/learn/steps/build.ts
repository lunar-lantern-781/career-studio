import type { Flow, NodeKind, NodeState, SceneLink, SceneNode } from "../course";

/** Short ways to write a picture, so a lesson's steps stay readable. */
export const node = (id: string, label: string, kind: NodeKind, col: SceneNode["col"], state?: NodeState, note?: string): SceneNode => ({ id, label, kind, col, ...(state ? { state } : {}), ...(note ? { note } : {}) });
export const link = (from: string, to: string, flow?: Flow, label?: string): SceneLink => ({ from, to, ...(flow ? { flow } : {}), ...(label ? { label } : {}) });
export const stat = (label: string, value: string, tone?: "good" | "bad") => ({ label, value, ...(tone ? { tone } : {}) });
