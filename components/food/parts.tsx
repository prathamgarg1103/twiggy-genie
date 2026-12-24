import { Fragment, type ReactNode } from "react";
import { blob, curve, dice, scatter } from "./draw";

/** Three tones of one colour: the side in shadow, the body, and the side facing the lamp at the top left. */
export type Tones = [shade: string, base: string, light: string];
export type Place = { x: number; y: number; turn?: number; size?: number };

export const SHADOW = "rgb(45 12 4 / 0.2)";

/**
 * One piece of food: the same shape four times. Its shadow, its dark side, a light edge towards the lamp and its own
 * colour on top, each a little smaller. Turning a piece turns the shape but never the light.
 */
export function Cut({ d, tones: [shade, base, light], x, y, turn = 0, size = 1 }: Place & { d: string; tones: Tones }) {
  const layer = (right: number, down: number, scale: number, fill: string) => (
    <path d={d} transform={`translate(${right} ${down}) rotate(${turn}) scale(${size * scale})`} fill={fill} />
  );
  return (
    <g transform={`translate(${x} ${y})`}>
      {layer(1.8, 2.6, 1, SHADOW)}
      {layer(0, 0, 1, shade)}
      {layer(-0.7, -1, 0.93, light)}
      {layer(-0.3, -0.3, 0.86, base)}
    </g>
  );
}

/**
 * Many small things: rice, lentils, sev, seeds. Each grain is a short line with round ends, and all grains of one
 * colour are a single path. `colours` go from dark to light: grains near the lamp get the light ones and grains on the
 * far side the dark ones, which is what turns a flat circle into a heap.
 */
export function Grains({
  count,
  radius,
  length,
  width,
  colours,
  seed,
}: {
  count: number;
  radius: number;
  length: number;
  width: number;
  colours: string[];
  seed: number;
}) {
  const random = dice(seed + 1);
  const paths = colours.map(() => "");
  for (const [x, y] of scatter(count, radius, seed)) {
    const light = 0.5 - ((x + y) / radius) * 0.3 + (random() - 0.5) * 0.65;
    const tone = Math.min(Math.max(Math.floor(light * colours.length), 0), colours.length - 1);
    const angle = random() * Math.PI;
    const [dx, dy] = [(Math.cos(angle) * length) / 2, (Math.sin(angle) * length) / 2];
    paths[tone] += curve([
      [x - dx, y - dy],
      [x + dx, y + dy],
    ]);
  }
  return (
    <g fill="none" strokeLinecap="round" strokeWidth={width}>
      {paths.map((d, tone) => (
        <path key={tone} d={d} stroke={colours[tone]} />
      ))}
    </g>
  );
}

/** Lays the same piece on several spots. The places are chosen by hand, so nothing important gets covered. */
export type Spot = [x: number, y: number, turn?: number, size?: number];
export const lay = (spots: Spot[], piece: (place: Place) => ReactNode) =>
  spots.map(([x, y, turn, size], i) => <Fragment key={i}>{piece({ x, y, turn, size })}</Fragment>);

const CORIANDER = blob([
  [0, 6], [-2.6, 2.6], [-6.4, 3.4], [-5.6, 0.4], [-7.4, -1.8], [-3.2, -1.6], [-3.6, -5.4], [-1, -4.6],
  [0, -7.6], [1, -4.6], [3.6, -5.4], [3.2, -1.6], [7.4, -1.8], [5.6, 0.4], [6.4, 3.4], [2.6, 2.6],
]);

export function Coriander({ x, y, turn = 0, size = 1 }: Place) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
      <path d={CORIANDER} fill={SHADOW} transform="translate(.8 1.2)" />
      <path d={CORIANDER} fill="#3b8a3a" />
      <path d="M0 9V-5M0 3L-4.5 -.5M0 3L4.5 -.5" stroke="#7fbb55" strokeWidth=".9" fill="none" />
    </g>
  );
}

export function CurryLeaf({ x, y, turn = 0, size = 1 }: Place) {
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
      <path d="M0 -8C5 -3 4 4 0 8C-4 4 -5 -3 0 -8Z" fill={SHADOW} transform="translate(.8 1.2)" />
      <path d="M0 -8C5 -3 4 4 0 8C-4 4 -5 -3 0 -8Z" fill="#1f5f2b" />
      <path d="M0 -8C-5 -3 -4 4 0 8Z" fill="#3b8a3a" />
      <path d="M0 -7V9" stroke="#7fbb55" strokeWidth=".8" />
    </g>
  );
}

const RIM: Record<"steel" | "copper" | "iron" | "china", Tones> = {
  steel: ["#77858c", "#c3cdd1", "#fbfdfe"],
  copper: ["#83401f", "#c9743f", "#f6bd8d"],
  iron: ["#131618", "#33393d", "#737e84"],
  china: ["#b9b4a6", "#f1eee6", "#ffffff"],
};

/**
 * A bowl seen from above. The rim catches the light at the top left. Inside it is the other way round: the wall at the
 * top left lies in its own shadow. `food` is its colour at the edge and in the
 * middle. `children` are placed from the middle of the bowl.
 */
export function Bowl({
  x = 60,
  y = 60,
  r,
  metal = "steel",
  food,
  handles = false,
  children,
}: {
  x?: number;
  y?: number;
  r: number;
  metal?: keyof typeof RIM;
  food: [edge: string, middle: string];
  handles?: boolean;
  children?: ReactNode;
}) {
  const [dark, body, light] = RIM[metal];
  const handle = `M${r - 1} -9C${r + 12} -10 ${r + 12} 10 ${r - 1} 9`;
  return (
    <g transform={`translate(${x} ${y})`}>
      {handles && (
        <g fill="none" strokeLinecap="round">
          <path d={handle} stroke={dark} strokeWidth="5" />
          <path d={handle} stroke={body} strokeWidth="2.6" transform="translate(-.6 -.8)" />
          <path d={handle} stroke={dark} strokeWidth="5" transform="scale(-1 1)" />
          <path d={handle} stroke={light} strokeWidth="2.6" transform="translate(-.6 -.8) scale(-1 1)" />
        </g>
      )}
      <circle cx="2" cy="3" r={r} fill={SHADOW} />
      <circle r={r} fill={dark} />
      <circle cx="-.5" cy="-.7" r={r - 0.7} fill={light} />
      <circle cx=".4" cy=".6" r={r - 1.4} fill={body} />
      <circle r={r - 3} fill={dark} />
      <circle cx=".7" cy=".9" r={r - 4} fill={food[0]} />
      <circle cx="1.2" cy="1.6" r={r - 5} fill={food[1]} />
      {children}
    </g>
  );
}
