import type { Thread } from "../design/design.ts";

// PEC and JEF store a one-based thread chart index per colour block.
// Use red-mean colour distance as in pyembroidery (MIT).
export function palette(threads: Thread[], chart: Thread[]) {
  let last = 0;
  return threads.map(({ hex }, i) => {
    const rgb = Number.parseInt(hex.slice(1), 16);
    let best = Infinity,
      index = 0;
    for (let j = 1; j < chart.length; j++) {
      // Adjacent identical PEC indices can be interpreted as a stop.
      if (j === last && threads[i - 1].hex !== hex) continue;
      const other = Number.parseInt(chart[j].hex.slice(1), 16);
      const red = (rgb >> 16) - (other >> 16);
      const green = ((rgb >> 8) & 255) - ((other >> 8) & 255);
      const blue = (rgb & 255) - (other & 255);
      const mean = ((rgb >> 16) + (other >> 16)) / 2;
      const distance = (2 + mean / 256) * red * red + 4 * green * green + (2 + (255 - mean) / 256) * blue * blue;
      if (distance <= best) {
        best = distance;
        index = j;
      }
    }
    last = index;
    return index;
  });
}

/* Thread chart data in pes.ts and jef.ts from EmbroidePy/pyembroidery.
MIT License

Copyright (c) 2018

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
