// My name in one stroke, set with Hobby's splines, the ones METAFONT draws with.
// Baseline at 0, x-height 100. A knot with two directions is a kink, where the
// pen stops and leaves another way.

type Knot = [x: number, y: number, into?: number, out?: number];
type Point = [number, number];

const KNOTS: Knot[] = [
  [-34, 6, 8],
  [34, 92], [62, 188], [46, 234, 180], [23, 186], [18, 96, 270],
  [24, 24], [50, 0, 0], [88, 46, 90], [70, 92, 190], [66, 74], [92, 72, 14],
  [132, 100, 40, 270],
  [133, 40], [156, 0, 0], [196, 58], [203, 100, 78, 268],
  [203, 34], [220, 0, 0], [250, 56], [262, 101, 72, 268],
  [261, 0, 270, 88],
  [264, 52], [292, 96, 12], [318, 92, -14],
  [342, 90, 8], [398, 95, 6, 160],
  [366, 101, 184], [334, 46, 268], [358, 0, 0], [392, 50], [402, 98, 78, 268],
  [401, 34], [420, 0, 0], [456, 76], [492, 190], [478, 235, 180], [455, 188], [449, 96, 270],
  [448, 0, 270, 88],
  [452, 44], [482, 96, 18], [506, 80, 270], [484, 56, 188], [466, 54, 200, -48],
  [494, 18], [530, 0, 4], [580, 12, 18],
];

const RAD = Math.PI / 180;
const wrap = (a: number) => a - 2 * Math.PI * Math.ceil((a - Math.PI) / (2 * Math.PI));

function velocity(a: number, b: number) {
  const [sa, sb, ca, cb] = [Math.sin(a), Math.sin(b), Math.cos(a), Math.cos(b)];
  return (2 + Math.SQRT2 * (sa - sb / 16) * (sb - sa / 16) * (ca - cb)) / (3 * (1 + 0.5 * (Math.sqrt(5) - 1) * ca + 0.5 * (3 - Math.sqrt(5)) * cb));
}

/** One smooth run between two kinks, as cubic curves. */
function run(points: Knot[], start: number | undefined, end: number | undefined) {
  const n = points.length - 1;
  const step = points.slice(1).map((p, k) => [p[0] - points[k]![0], p[1] - points[k]![1]] as Point);
  const far = step.map(([x, y]) => Math.hypot(x, y)), way = step.map(([x, y]) => Math.atan2(y, x));
  const turn = [0, ...way.slice(1).map((w, k) => wrap(w - way[k]!)), 0];

  const a = new Array<number>(n + 1).fill(0), b = new Array<number>(n + 1).fill(1), c = new Array<number>(n + 1).fill(0), r = new Array<number>(n + 1).fill(0);
  if (start === undefined) [c[0], r[0]] = [1, -turn[1]!];
  else r[0] = wrap(start * RAD - way[0]!);
  for (let k = 1; k < n; k++) {
    a[k] = 1 / far[k - 1]!;
    b[k] = 2 * (1 / far[k - 1]! + 1 / far[k]!);
    c[k] = 1 / far[k]!;
    r[k] = -(2 * turn[k]! / far[k - 1]! + turn[k + 1]! / far[k]!);
  }
  if (end === undefined) a[n] = 1;
  else r[n] = wrap(end * RAD - way[n - 1]!);

  for (let k = 1; k <= n; k++) {
    const m = a[k]! / b[k - 1]!;
    b[k]! -= m * c[k - 1]!;
    r[k]! -= m * r[k - 1]!;
  }
  const theta = new Array<number>(n + 1);
  theta[n] = r[n]! / b[n]!;
  for (let k = n - 1; k >= 0; k--) theta[k] = (r[k]! - c[k]! * theta[k + 1]!) / b[k]!;

  return step.map((_, k): [Point, Point, Point, Point] => {
    const t = theta[k]!, f = k + 1 === n ? -theta[n]! : -turn[k + 1]! - theta[k + 1]!;
    const u = velocity(t, f) * far[k]!, v = velocity(f, t) * far[k]!;
    const [p, q] = [points[k]!, points[k + 1]!];
    return [
      [p[0], p[1]],
      [p[0] + u * Math.cos(way[k]! + t), p[1] + u * Math.sin(way[k]! + t)],
      [q[0] - v * Math.cos(way[k]! - f), q[1] - v * Math.sin(way[k]! - f)],
      [q[0], q[1]],
    ];
  });
}

/** The signature as `count` points, evenly spaced along the stroke. */
export function signature(count: number, slant = 10): Point[] {
  const curves: [Point, Point, Point, Point][] = [];
  let from = 0;
  for (let k = 1; k < KNOTS.length; k++) {
    if (k < KNOTS.length - 1 && KNOTS[k]!.length < 3) continue;
    const part = KNOTS.slice(from, k + 1);
    curves.push(...run(part, part[0]![3] ?? part[0]![2], part.at(-1)![2]));
    from = k;
  }
  const lean = Math.tan(slant * RAD), dense: Point[] = [];
  for (const [p, q, r, s] of curves) {
    for (let i = 0; i < 200; i++) {
      const t = i / 200, w = 1 - t;
      const [a, b, c, d] = [w * w * w, 3 * w * w * t, 3 * w * t * t, t * t * t];
      const y = a * p[1] + b * q[1] + c * r[1] + d * s[1];
      dense.push([a * p[0] + b * q[0] + c * r[0] + d * s[0] + y * lean, y]);
    }
  }
  const walked = [0];
  for (let i = 1; i < dense.length; i++) walked.push(walked[i - 1]! + Math.hypot(dense[i]![0] - dense[i - 1]![0], dense[i]![1] - dense[i - 1]![1]));
  let at = 0;
  return Array.from({ length: count }, (_, i) => {
    const want = (walked.at(-1)! * i) / (count - 1);
    while (at < walked.length - 2 && walked[at + 1]! < want) at++;
    const f = (want - walked[at]!) / (walked[at + 1]! - walked[at]! || 1);
    return [dense[at]![0] + (dense[at + 1]![0] - dense[at]![0]) * f, dense[at]![1] + (dense[at + 1]![1] - dense[at]![1]) * f];
  });
}
