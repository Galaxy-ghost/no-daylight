import { CREAM, INK, NAVY, sewLine, sewPatch, textWidth } from "./lettering.ts";

// These two patches float above the dive, which owns the entire WebGL framebuffer.
/** `share` is how much of the patch is sewn, 0 to 1. The rest stays pale. */
export function stitchLabel(canvas: HTMLCanvasElement, text: string, primary: boolean, share: number) {
  const width = 162,
    height = 62;
  canvas.width = width * 3;
  canvas.height = height * 3;
  const context = canvas.getContext("2d")!;
  context.scale(3, 3);
  context.lineCap = "round";
  function stitch(lines: number[], color: string, thread: number) {
    context.beginPath();
    for (let i = 0; i < lines.length; i += 4) {
      context.moveTo(lines[i], lines[i + 1]);
      context.lineTo(lines[i + 2], lines[i + 3]);
    }
    context.lineWidth = thread;
    context.strokeStyle = color;
    context.stroke();
  }
  const pad: number[] = [],
    letters: number[] = [];
  sewPatch(9, 5, width - 18, height - 10, 2.6, pad);
  if (share < 1) stitch(pad, "#5b6a94", 2.9);
  stitch(pad.slice(0, Math.round((pad.length / 4) * share) * 4), primary ? NAVY : CREAM, 2.9);
  stitch(pad, primary ? "#ffffff18" : "#591d001a", 0.7);
  const size = Math.min(23, (width - 32) / textWidth(text, 1, 0.02));
  sewLine(
    text,
    (width - textWidth(text, size, 0.02)) / 2,
    height / 2 + size * 0.33,
    size,
    { thread: 2, track: 0.02 },
    letters,
  );
  stitch(letters, primary ? CREAM : INK, 2);
}
