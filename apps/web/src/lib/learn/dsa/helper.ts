import { ALGORITHMS, exampleFrames, type AlgoFrame, type AlgoInput, type AlgoKey, type Algorithm } from "../algo";
import type { CodeScene } from "../course";

/**
 * The pictures for a lesson on an algorithm, taken from really running it. A lesson asks for a moment by
 * name ("the second time the middle is looked at") and gets the program, the running line, the variables
 * and the cells as they were at that moment. Asking for a moment that never happens fails loudly.
 */
export function pictures(key: AlgoKey, input?: Partial<AlgoInput>) {
  const algorithm: Algorithm = ALGORITHMS[key];
  const frames = exampleFrames(key, input);
  const code = algorithm.code.JavaScript;
  const scene = (frame: AlgoFrame): CodeScene => ({
    code: code.text,
    line: code.points[frame.point],
    variables: frame.variables,
    cells: { items: frame.items, marks: frame.marks, pointers: frame.pointers, stack: frame.stack, tree: frame.tree, queue: frame.queue, list: frame.list, bars: algorithm.bars, label: algorithm.cellsLabel, stackLabel: algorithm.stackLabel },
  });
  return {
    /** The program with the cells as they start, before any line runs. */
    whole: { code: code.text, cells: { items: frames[0]!.items, marks: {}, pointers: [], stack: frames[0]!.stack, tree: frames[0]!.tree?.map((n) => ({ ...n, mark: undefined })), queue: frames[0]!.queue && [], list: frames[0]!.list && { ...frames[0]!.list, nodes: frames[0]!.list.nodes.map((n) => ({ ...n, mark: undefined })) }, bars: algorithm.bars, label: algorithm.cellsLabel, stackLabel: algorithm.stackLabel } } satisfies CodeScene,
    /** The nth time (0 first) the program is at this point. */
    at(point: string, nth = 0): CodeScene {
      const frame = frames.filter((f) => f.point === point)[nth];
      if (!frame) throw new Error(`${key}: there is no moment "${point}" number ${nth + 1} in this run`);
      return scene(frame);
    },
    last: scene(frames.at(-1)!),
  };
}
