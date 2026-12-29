/** What the machine does to reach a point. */
export const Move = {
  /** Carry the thread to the point and put the needle down. */
  Sew: 0,
  /** Travel to the point with the needle up. */
  Jump: 1,
  /** Cut the thread. The needle stays where it is. */
  Trim: 2,
  /** Stop for the next thread. The needle stays where it is. */
  Colour: 3,
} as const;
export type Move = (typeof Move)[keyof typeof Move];

export interface Thread {
  /** "#rrggbb" */
  hex: string;
  /** The name the file or its thread chart gives, or "". */
  name: string;
}

/**
 * One machine file, record by record, in sewing order.
 * `x`, `y` and `move` have the same length. Millimetres, x to the right, y down, on a 0.1 mm grid.
 */
export interface Design {
  /** The name written inside the file, or the file name without its extension. */
  label: string;
  x: Float32Array;
  y: Float32Array;
  move: Uint8Array;
  /** One thread per colour block, so there is one more thread than there are `Colour` records. */
  threads: Thread[];
}

export interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/** The smallest box around every point the needle enters. */
export function sewnBox(design: Pick<Design, "x" | "y" | "move">): Box {
  const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
  for (let i = 0; i < design.x.length; i++) {
    if (design.move[i] !== Move.Sew) continue;
    box.left = Math.min(box.left, design.x[i]);
    box.right = Math.max(box.right, design.x[i]);
    box.top = Math.min(box.top, design.y[i]);
    box.bottom = Math.max(box.bottom, design.y[i]);
  }
  return box;
}
