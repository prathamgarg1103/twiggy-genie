/**
 * The geometry behind the food drawings. Every drawing is flat shapes laid over each other, like cut paper.
 * Nothing here is random: the server and the browser must draw exactly the same picture.
 */

export type Point = [x: number, y: number];

/** One decimal is finer than a pixel, and it hides rounding differences between the server and the browser. */
const short = (value: number) => Math.round(value * 10) / 10;

/** A line through all points that never has a corner (a Catmull-Rom spline, written as Bézier curves). */
function smooth(at: (i: number) => Point, segments: number): string {
  let d = `M${at(0).map(short).join(" ")}`;
  for (let i = 0; i < segments; i++) {
    const [ax, ay] = at(i - 1);
    const [bx, by] = at(i);
    const [cx, cy] = at(i + 1);
    const [dx, dy] = at(i + 2);
    const numbers = [bx + (cx - ax) / 6, by + (cy - ay) / 6, cx - (dx - bx) / 6, cy - (dy - by) / 6, cx, cy];
    d += `C${numbers.map(short).join(" ")}`;
  }
  return d;
}

/** A closed shape through a few points placed by hand. Two points close together make a corner. */
export const blob = (points: Point[]) => `${smooth((i) => points.at(i % points.length)!, points.length)}Z`;

/** An open line through a few points: a noodle, a stem, a drizzle. */
export const curve = (points: Point[]) =>
  smooth((i) => points[Math.min(Math.max(i, 0), points.length - 1)]!, points.length - 1);

/** A brush stroke through a few points: `width` thick in the middle, thin at both ends. */
export function brush(points: Point[], width: number): string {
  const side = (sign: 1 | -1) =>
    points.map(([x, y], i): Point => {
      const [ax, ay] = points[i - 1] ?? [x, y];
      const [bx, by] = points[i + 1] ?? [x, y];
      const thickness = width * Math.sin((Math.PI * (i + 0.3)) / (points.length - 0.4));
      const half = (sign * thickness) / 2 / Math.hypot(bx - ax, by - ay);
      return [x - (by - ay) * half, y + (bx - ax) * half];
    });
  return blob([...side(1), ...side(-1).reverse()]);
}

/** Stands in for Math.random(): the same seed always gives the same numbers. */
export function dice(seed: number): () => number {
  let state = seed * 7919;
  return () => (state = (state * 16807) % 2147483647) / 2147483647;
}

/** Points spread evenly over a disc, like the seeds of a sunflower, each pushed a little off its place. */
export function scatter(count: number, radius: number, seed: number): Point[] {
  const random = dice(seed);
  const gap = radius / Math.sqrt(count);
  return Array.from({ length: count }, (_, i): Point => {
    const distance = radius * Math.sqrt((i + 0.5) / count);
    const angle = i * 2.4; // close to the golden angle, so the points never line up in rows
    return [
      Math.cos(angle) * distance + (random() - 0.5) * gap,
      Math.sin(angle) * distance + (random() - 0.5) * gap,
    ];
  });
}

/** A hand-cut circle: round, but not perfectly. */
export function round(radius: number, seed: number): string {
  const random = dice(seed);
  return blob(
    Array.from({ length: 9 }, (_, i): Point => {
      const reach = radius * (0.97 + random() * 0.06);
      return [Math.cos((i * Math.PI) / 4.5) * reach, Math.sin((i * Math.PI) / 4.5) * reach];
    }),
  );
}
