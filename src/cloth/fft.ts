// Two radix-2 stages at once, in bit-reversed order. Keep rows contiguous in both passes.
function transform(n: number) {
  const cos = new Float64Array(n),
    sin = new Float64Array(n);
  const reverse = new Int32Array(n);
  for (let i = 0; i < n; i++) {
    cos[i] = Math.cos((2 * Math.PI * i) / n);
    sin[i] = Math.sin((2 * Math.PI * i) / n);
    reverse[i] = (reverse[i >> 1] >> 1) | ((i & 1) * n);
  }
  const odd = Math.log2(n) % 2;
  return (a: Float64Array, start: number, inverse: boolean) => {
    const sign = inverse ? 1 : -1,
      end = start + 2 * n;
    for (let i = 0; i < n; i++) {
      const p = start + 2 * i,
        q = start + reverse[i];
      if (q <= p) continue;
      const r = a[q],
        s = a[q + 1];
      a[q] = a[p];
      a[q + 1] = a[p + 1];
      a[p] = r;
      a[p + 1] = s;
    }
    if (odd)
      for (let j = start; j < end; j += 4) {
        const u = a[j + 2],
          v = a[j + 3];
        a[j + 2] = a[j] - u;
        a[j + 3] = a[j + 1] - v;
        a[j] += u;
        a[j + 1] += v;
      }
    for (let span = odd ? 4 : 2; span < 2 * n; span *= 4) {
      const stride = n / (2 * span);
      for (let first = start; first < end; first += 4 * span) {
        for (let i = first, k = 0; i < first + span; i += 2, k += stride) {
          const b = i + span,
            c = b + span,
            d = c + span;
          const u = cos[k],
            v = sign * sin[k],
            w = cos[k * 2],
            z = sign * sin[k * 2],
            r = cos[k * 3],
            s = sign * sin[k * 3];
          const br = a[b] * w - a[b + 1] * z,
            bi = a[b] * z + a[b + 1] * w;
          const cr = a[c] * u - a[c + 1] * v,
            ci = a[c] * v + a[c + 1] * u;
          const dr = a[d] * r - a[d + 1] * s,
            di = a[d] * s + a[d + 1] * r;
          const x = a[i] + br,
            y = a[i + 1] + bi,
            h = a[i] - br,
            l = a[i + 1] - bi;
          a[i] = x + (cr + dr);
          a[i + 1] = y + (ci + di);
          a[b] = h - sign * (ci - di);
          a[b + 1] = l + sign * (cr - dr);
          a[c] = x - (cr + dr);
          a[c + 1] = y - (ci + di);
          a[d] = h + sign * (ci - di);
          a[d + 1] = l - sign * (cr - dr);
        }
      }
    }
  };
}
// Transform two real rows at once. A(k) and conj(A(-k)) separate them.
// Transpose on the way out so the second pass is contiguous too.
export function realFFT(columns: number, rows: number) {
  const horizontal = transform(columns),
    vertical = transform(rows);
  const line = new Float64Array(columns * 2);
  function forward(grid: Float64Array, frequencies: Float64Array) {
    frequencies.fill(0);
    for (let y = 0; y < rows; y += 2) {
      const base = columns * y;
      let j = base;
      while (j < base + columns * 2 && grid[j] === 0) j++;
      if (j === base + columns * 2) continue;
      for (let x = 0; x < columns; x++) {
        line[2 * x] = grid[base + x];
        line[2 * x + 1] = grid[base + columns + x];
      }
      horizontal(line, 0, false);
      for (let x = 0; x <= columns / 2; x++) {
        const i = 2 * (x * rows + y),
          a = x * 2,
          b = 2 * ((columns - x) % columns);
        frequencies[i] = (line[a] + line[b]) * 0.5;
        frequencies[i + 1] = (line[a + 1] - line[b + 1]) * 0.5;
        frequencies[i + 2] = (line[a + 1] + line[b + 1]) * 0.5;
        frequencies[i + 3] = (line[b] - line[a]) * 0.5;
      }
    }
    for (let x = 0; x <= columns / 2; x++) vertical(frequencies, x * rows * 2, false);
  }
  function inverse(frequencies: Float64Array, grid: Float64Array) {
    for (let x = 0; x <= columns / 2; x++) vertical(frequencies, x * rows * 2, true);
    const scale = 1 / (columns * rows);
    for (let y = 0; y < rows; y += 2) {
      for (let x = 0; x <= columns / 2; x++) {
        const i = 2 * (x * rows + y),
          a = x * 2,
          b = 2 * ((columns - x) % columns);
        const r = frequencies[i],
          s = frequencies[i + 2];
        const im = x === 0 || x === columns / 2 ? 0 : frequencies[i + 1],
          t = x === 0 || x === columns / 2 ? 0 : frequencies[i + 3];
        line[a] = r - t;
        line[a + 1] = s + im;
        line[b] = r + t;
        line[b + 1] = s - im;
      }
      horizontal(line, 0, true);
      const base = columns * y;
      for (let x = 0; x < columns; x++) {
        grid[base + x] = line[2 * x] * scale;
        grid[base + columns + x] = line[2 * x + 1] * scale;
      }
    }
  }
  return { forward, inverse };
}
