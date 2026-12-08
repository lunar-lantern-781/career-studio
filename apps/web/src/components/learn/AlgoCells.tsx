"use client";

import type { CSSProperties } from "react";
import { describeFrame, TREE_LEVELS, type AlgoFrame } from "@/lib/learn/algo";

type Picture = Pick<
  AlgoFrame,
  "items" | "marks" | "pointers" | "stack" | "tree" | "queue" | "list"
>;

/** A linked list is drawn to these sizes, in pixels: how far apart nodes are, and how big each is. */
const LINK = { step: 98, width: 60, height: 44, top: 48 } as const;

/**
 * The thing being taught, drawn as labelled boxes: a row of cells with the arrows that point into it, a
 * stack that grows upward from its base, a tree hanging from its root. Each box keeps its own element and
 * is placed by where it now stands, so when two swap they are seen to slide past each other, and a new box
 * is seen to arrive. With reduced motion asked for, things simply change places.
 */
export function AlgoCells({
  picture,
  bars,
  label,
  stackLabel,
  quiet,
}: {
  picture: Picture;
  bars?: boolean;
  label?: string;
  stackLabel?: string;
  quiet?: boolean;
}) {
  const n = picture.items.length;
  const biggest = Math.max(
    1,
    ...picture.items.map((i) => Number(i.value) || 0),
  );
  const drawn = picture.pointers.filter((p) => p.at >= 0 && p.at < n);
  // Arrows on the same cell sit one under another.
  const row = (index: number) =>
    drawn.slice(0, index).filter((p) => p.at === drawn[index]!.at).length;
  const rows = Math.max(1, ...drawn.map((_, i) => row(i) + 1));
  const order = picture.items
    .map((item, at) => ({ item, at }))
    .sort((a, b) => a.item.id - b.item.id);
  const tree = picture.tree;
  const list = picture.list;
  // Arrows under a linked list: only those that point at a node, and one under another where they share one.
  const onList = list ? picture.pointers.filter((p) => p.at >= 0 && p.at < list.nodes.length) : [];
  const listRows = Math.max(1, ...onList.map((p) => onList.filter((o) => o.at === p.at).length));
  // Where a box of the tree is, as parts of the width and of the height.
  const x = (node: { depth: number; slot: number }) =>
    ((node.slot + 0.5) / 2 ** node.depth) * 100;
  const y = (node: { depth: number }) =>
    ((node.depth + 0.5) / TREE_LEVELS) * 100;
  return (
    <div
      className={`algo-picture${tree ? " has-tree" : ""}${picture.queue ? " has-queue" : ""}`}
    >
      {!quiet && <p className="sr-only">{describeFrame(picture)}</p>}
      {list && (
        <div className="algo-part" aria-hidden="true">
          <span className="algo-label">Linked list</span>
          <div
            className="algo-list"
            style={{
              width: list.nodes.length * LINK.step,
              height: LINK.top + LINK.height + 8 + listRows * 30,
            }}
          >
            <svg
              width={list.nodes.length * LINK.step}
              height={LINK.top + LINK.height + 8 + listRows * 30}
            >
              <defs>
                <marker
                  id="algo-arrowhead"
                  viewBox="0 0 10 10"
                  refX="9"
                  refY="5"
                  markerWidth="7"
                  markerHeight="7"
                  orient="auto-start-reverse"
                >
                  <path d="M 0 0 L 10 5 L 0 10 z" />
                </marker>
              </defs>
              {list.nodes.map((node, i) => {
                if (node.next === null) return null;
                const to = list.nodes.findIndex((n) => n.id === node.next);
                const middle = LINK.top + LINK.height / 2;
                // The node next door is reached by a straight arrow; any other by an arc over the ones between.
                const d =
                  to === i + 1
                    ? `M ${i * LINK.step + LINK.width - 9} ${middle} L ${to * LINK.step - 4} ${middle}`
                    : to === i - 1
                      ? // Turned round: back to the node before, along the same gap.
                        `M ${i * LINK.step - 2} ${middle} L ${to * LINK.step + LINK.width + 5} ${middle}`
                      : `M ${i * LINK.step + LINK.width - 9} ${LINK.top + 8} Q ${((i + to) / 2) * LINK.step + LINK.width / 2} ${LINK.top - 62} ${to * LINK.step + 14} ${LINK.top - 4}`;
                return (
                  <path
                    key={`${node.id}-${node.next}`}
                    d={d}
                    className={node.mark === "out" ? "is-out" : undefined}
                    markerEnd="url(#algo-arrowhead)"
                  />
                );
              })}
            </svg>
            {list.nodes.map((node, i) => (
              <span
                key={node.id}
                className={`algo-link${node.mark ? ` is-${node.mark}` : ""}`}
                style={{
                  left: i * LINK.step,
                  top: LINK.top,
                  width: LINK.width,
                  height: LINK.height,
                }}
              >
                <span className="algo-link-value">{node.value}</span>
                <span className="algo-link-next">
                  {node.next === null ? "∅" : "•"}
                </span>
                {/* Written out only at the end of the row, where there is room; elsewhere the ∅ in the box says it. */}
                {node.next === null && node.mark !== "out" && i === list.nodes.length - 1 && (
                  <span className="algo-null">null</span>
                )}
              </span>
            ))}
            {list.head !== null && (
              <span
                className="algo-head"
                style={{
                  left:
                    list.nodes.findIndex((n) => n.id === list.head) * LINK.step,
                  width: LINK.width,
                  top: LINK.top - 22,
                }}
              >
                head ▼
              </span>
            )}
            {onList.map((p, i) => (
              <span
                key={p.name}
                className={`algo-pointer is-${p.name}`}
                style={{
                  left: p.at * LINK.step,
                  width: LINK.width,
                  top: LINK.top + LINK.height + 4 + onList.slice(0, i).filter((o) => o.at === p.at).length * 30,
                }}
              >
                <span className="algo-arrow">▲</span>
                {p.name}
              </span>
            ))}
          </div>
        </div>
      )}
      {/* A picture that is only a stack (or a list) has no row of cells to show. */}
      {!list && (n > 0 || Boolean(label)) && (
        <div className="algo-part algo-cells-part" aria-hidden="true">
          {label && <span className="algo-label">{label}</span>}
          <div
            className={`algo-cells${bars ? " is-bars" : ""}`}
            style={{ "--n": n, "--rows": rows } as CSSProperties}
          >
            <div className="algo-row">
              {/* Always written in the same order (by item) and placed by where the item now stands: the same
                element stays put in the page and only its position changes, which is what makes the slide. */}
              {order.map(({ item, at }) => (
                <span
                  key={item.id}
                  className={`algo-cell${picture.marks[at] ? ` is-${picture.marks[at]}` : ""}`}
                  style={
                    {
                      "--at": at,
                      "--h": bars
                        ? Math.max(0.3, (Number(item.value) || 0) / biggest)
                        : 1,
                    } as CSSProperties
                  }
                >
                  <span className="algo-value">{item.value}</span>
                </span>
              ))}
              {picture.items.map((_, at) => (
                <span
                  key={`index-${at}`}
                  className="algo-index"
                  style={{ "--at": at } as CSSProperties}
                >
                  {at}
                </span>
              ))}
            </div>
            <div className="algo-pointers">
              {drawn.map((p, i) => (
                <span
                  key={p.name}
                  className={`algo-pointer is-${p.name}`}
                  style={{ "--at": p.at, "--row": row(i) } as CSSProperties}
                >
                  <span className="algo-arrow">▲</span>
                  {p.name}
                </span>
              ))}
            </div>
          </div>
        </div>
      )}
      {picture.queue && (
        <div className="algo-part algo-queue" aria-hidden="true">
          <span className="algo-label">Queue</span>
          <div className="algo-queue-row">
            <span className="algo-queue-end">out ◀ front</span>
            <ol>
              {picture.queue.length === 0 && (
                <li className="is-empty">empty</li>
              )}
              {picture.queue.map((value, i) => (
                <li key={value} className={i === 0 ? "is-front" : undefined}>
                  {value}
                </li>
              ))}
            </ol>
            <span className="algo-queue-end">back ◀ in</span>
          </div>
        </div>
      )}
      {picture.stack && (
        <div className="algo-part algo-stack" aria-hidden="true">
          <span className="algo-label">{stackLabel ?? "Stack"}</span>
          <ol>
            {picture.stack.length === 0 && <li className="is-empty">empty</li>}
            {[...picture.stack].reverse().map((value, i) => (
              <li
                key={picture.stack!.length - i}
                className={i === 0 ? "is-top" : undefined}
              >
                {value}
                {i === 0 && <span className="algo-top">◀ top</span>}
              </li>
            ))}
          </ol>
          <span className="algo-base">bottom</span>
        </div>
      )}
      {tree && (
        <div className="algo-part algo-tree-part" aria-hidden="true">
          <span className="algo-label">Tree</span>
          <div
            className="algo-tree"
            style={{ "--levels": TREE_LEVELS } as CSSProperties}
          >
            <svg viewBox="0 0 100 100" preserveAspectRatio="none">
              {tree
                .filter((node) => node.parent !== undefined)
                .map((node) => {
                  const parent = tree.find((p) => p.id === node.parent)!;
                  return (
                    <line
                      key={node.id}
                      x1={x(parent)}
                      y1={y(parent)}
                      x2={x(node)}
                      y2={y(node)}
                      vectorEffect="non-scaling-stroke"
                    />
                  );
                })}
            </svg>
            {tree.length === 0 && (
              <span className="algo-tree-empty">empty</span>
            )}
            {tree.map((node) => (
              <span
                key={node.id}
                className={`algo-node${node.mark ? ` is-${node.mark}` : ""}`}
                style={{ left: `${x(node)}%`, top: `${y(node)}%` }}
              >
                {node.value}
                {node.parent === undefined && (
                  <span className="algo-root">root</span>
                )}
              </span>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
