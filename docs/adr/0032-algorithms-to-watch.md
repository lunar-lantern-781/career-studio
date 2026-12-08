# ADR 0032: DSA lessons: pictures and animation come from running the real algorithm

## Status
Accepted (2026-12-07). Nine lessons so far.

## Context
The owner asked for data structures and algorithms taught "in an animated way, in a practical view". The
coding lessons so far (ADR 0030) show a program with hand-written state for each step. For an algorithm that
is both too much to write by hand (a small bubble sort has 25 moments) and too easy to get wrong.

## Decision
- **Each algorithm is really run, and writes down what it did** (`apps/web/src/lib/learn/algo.ts`): a list of
  frames, each with the cells in their current order, marks (being looked at, ruled out, swapped, finished,
  the answer), named pointers, variables, a stack where there is one, a sentence saying what happened, and the
  name of the part of the program that is running. Plain data, no page, no network.
- **Lessons take their step pictures from those frames** (`dsa/helper.ts`: "the second time the middle is
  looked at"), so a picture cannot disagree with the algorithm. `CodeScene` gains an optional `cells`.
- **A player on the page** (`AlgoPlayer`, a "try" step) plays the frames or steps through them, on the example
  or on the learner's own input, at three speeds. It only plays when asked. The input is small on purpose
  (10 numbers, 8 for sorting, 14 characters) so every step can be seen, and bad input is refused with a reason.
- **It is laid out like a video**, at the owner's request: a screen where the structure is drawn as labelled
  boxes (an array with its arrows, a stack growing from its bottom with its top marked, a tree hanging from
  its root), a caption under it, and a bar to play, pause, step and drag to any moment. It is not a recorded
  video: it is drawn live, so it can run on the learner's own input and be read by a screen reader.
- **A queue** is drawn as a lane with its front (out) and back (in) named, and is taught by walking a tree
  level by level, so the boxes waiting can be seen in the tree as well. **A linked list** is drawn as boxes
  with an arrow each: a straight arrow to the node next door, an arc over any it skips, so removing a node is
  seen as one arrow jumping. Nodes stay where they were made; only arrows change, as in memory.
- **A tree is drawn at most four levels deep**, each box at a fixed place for its position in the tree, so
  boxes never jump as others arrive. Input that would grow taller is refused, and says why.
- **The stage has depth**, at the owner's request ("3D, with a premium background"): a dark backdrop with
  coloured light and a grid floor that recedes, boxes drawn as solid blocks with a lit face, a darker side and
  a shadow, tree nodes as spheres, rows tipped back in perspective. All CSS (gradients, layered shadows,
  `perspective`), not a 3D engine: nothing to download, text stays text, and the same markup is read by
  screen readers. The stage is dark in both themes, like a screen.
- **The animation is CSS**: each item keeps its own element and is placed by where it now stands, so a swap is
  seen as two cells sliding past each other. With reduced motion asked for, they change places at once. No
  animation library.
- **Two languages in the player**, JavaScript and C#: each listing maps the named parts to its own lines.
  Step pictures and exercises are JavaScript, because that runs in the browser today; C# exercises wait for
  the code runner to be connected (ADR 0031).
- **Not seen is still told**: every picture has the same content in words for screen readers, the note is
  read out when stepping (and kept quiet while playing), and every mark differs by border style as well as colour.

## How it is kept true
- The traced answers are compared with the JavaScript that is shown, over 200 generated inputs per algorithm.
- The C# that is shown is compiled with the .NET SDK and compared with the same answers (`CS_TRUTH=1`).
- Each exercise's solution passes its checks and its starting code does not.

## Not done
- Nine lessons: binary search, two pointers, bubble sort, stacks, queues, linked lists, reversing a linked list, recursion (factorial on the call stack), binary search trees. The course page lists what is to come.
- The AI lesson writer does not write DSA lessons: it cannot produce a trace, and a new algorithm is code.
- No way yet for the owner to see learners' progress through the course.
