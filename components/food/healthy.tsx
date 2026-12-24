import type { ReactNode } from "react";
import { blob, brush, round } from "./draw";
import { Bowl, Coriander, Cut, Grains, lay, type Place, type Tones } from "./parts";
import { Cucumber, Dice, Lemon, ONION, OnionRing, Paneer, Pea, Tomato } from "./pieces";
import { POMEGRANATE } from "./street";

const LETTUCE = blob([
  [0, 13], [-6, 9], [-11, 10], [-11, 3], [-15, -2], [-10, -6], [-9, -12], [-3, -11], [1, -15], [5, -11], [11, -11],
  [11, -5], [15, 0], [11, 4], [10, 10], [5, 9],
]);

const Lettuce = ({ x, y, turn = 0, size = 1 }: Place) => (
  <>
    <Cut d={LETTUCE} tones={["#3d7a25", "#7db63f", "#c3e283"]} x={x} y={y} turn={turn} size={size} />
    <path
      d="M0 11V-9M0 4L-7 -1M0 4L7 -1M0 -2L-5 -7M0 -2L5 -7"
      transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}
      stroke="#cfeb98"
      strokeWidth="1.3"
      strokeLinecap="round"
    />
  </>
);

/** Every salad is this white bowl, lined with leaves. */
const SaladBowl = ({ children }: { children: ReactNode }) => (
  <Bowl r={46} metal="china" food={["#28571a", "#4a8a2b"]}>
    {lay(
      [[-25, -14, -60], [-7, -27, -15], [16, -24, 30], [28, -5, 85], [22, 18, 130], [1, 28, 180], [-21, 18, 230], [0, 0, 20, 1.2]],
      Lettuce,
    )}
    {children}
  </Bowl>
);

const TANDOORI: Tones = ["#8c3208", "#ee8a2a", "#ffc678"];

export const paneerTikkaSalad = (
  <SaladBowl>
    {lay([[-27, 2, 0, 0.95], [6, -28, 30, 0.95], [27, 13, 60, 0.95]], Cucumber)}
    {lay([[25, -14], [-14, 26, 40], [-20, -22, 80, 0.85]], Tomato)}
    {lay([[14, 24], [-4, -9]], OnionRing)}
    {lay([[-11, -11, 12, 1.3], [12, -11, -18, 1.3], [-10, 11, -12, 1.3], [12, 9, 24, 1.3]], (p) => (
      <Paneer tones={TANDOORI} charred {...p} />
    ))}
    <Coriander x={1} y={0} turn={20} size={0.9} />
  </SaladBowl>
);

export const quinoaSalad = (
  <SaladBowl>
    <path d={round(35, 4)} fill="#b99a5c" />
    <Grains count={330} radius={35} length={0.9} width={2.9} colours={["#b08a4a", "#d3b878", "#eedcae", "#fbf2d6"]} seed={4} />
    <Grains count={40} radius={33} length={0.4} width={2.6} colours={["#8c2f22", "#b34a38"]} seed={10} />
    {lay([[-17, -13], [15, 14, 30], [18, -14, 80, 0.9], [-12, 18, 50, 0.9]], Tomato)}
    {lay([[0, -21, 20, 0.95], [-23, 6, 60, 0.95], [23, 1, 10, 0.95], [2, 23, 0, 0.9]], Cucumber)}
    {lay([[-6, -7], [7, -9], [10, 4], [-9, 7], [0, 10]], (p) => <Pea tones={POMEGRANATE} {...p} size={1.2} />)}
    <Coriander x={0} y={-1} turn={-20} size={1.2} />
  </SaladBowl>
);

/** A moong bean with its white tail. */
const Sprout = ({ x, y, turn = 0 }: Place) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d="M3 0Q9 -1 10 5" fill="none" stroke="#b9b48c" strokeWidth="3.4" strokeLinecap="round" />
    <path d="M3 -.4Q9 -1.4 10 4.4" fill="none" stroke="#fffdf0" strokeWidth="2.2" strokeLinecap="round" />
    <ellipse rx="4.8" ry="3.6" fill="#4b6f1c" />
    <ellipse cx="-.4" cy="-.5" rx="4" ry="2.8" fill="#8fb23c" />
    <ellipse cx="-1.4" cy="-1.2" rx="1.6" ry=".9" fill="#d3e58c" />
  </g>
);

export const sproutsChaat = (
  <Bowl r={46} food={["#4b5a1c", "#8a9a3c"]}>
    <Grains count={110} radius={36} length={4} width={5} colours={["#6f8a2a", "#8fae3e", "#a9c455", "#e9ebc4"]} seed={4} />
    {lay(
      [
        [-29, -12, 10], [-19, -25, 80], [-3, -31, 200], [13, -28, 40], [27, -16, 120], [32, 0, 60], [28, 16, 170], [14, 28, 20],
        [-3, 31, 100], [-19, 25, 250], [-30, 9, 300], [-16, -11, 150], [-2, -19, 330], [13, -13, 220], [19, 3, 280],
        [11, 15, 70], [-6, 17, 190], [-18, 9, 30], [-7, -4, 60], [5, 2, 130],
      ],
      Sprout,
    )}
    {lay([[-24, -2, 20, 0.6], [6, -24, 60, 0.6], [25, 9, 10, 0.6], [-12, 24, 40, 0.6], [4, 9, 0, 0.55]], (p) => (
      <Dice tones={ONION} {...p} />
    ))}
    {lay([[-10, -14, 0, 0.75], [20, -8, 40, 0.75], [4, 23, 80, 0.75], [-22, 16, 10, 0.7]], Tomato)}
    {lay([[-9, 6], [11, -4], [-17, -19], [18, 20]], (p) => <Pea tones={POMEGRANATE} {...p} size={1.2} />)}
    <Coriander x={0} y={-2} turn={-20} size={1.2} />
    <Lemon x={26} y={-27} turn={40} size={0.9} />
  </Bowl>
);

const SLICE = blob([[-17, -3], [-13, -5.4], [0, -6], [13, -5], [17, -1], [14, 4], [0, 6], [-13, 5], [-17, 2]]);

/** A slice of grilled breast: pale inside, dark lines from the grill. */
const Slice = ({ x, y, turn = 0 }: Place) => (
  <>
    <Cut d={SLICE} tones={["#8a4a18", "#e2ab68", "#fbdcae"]} x={x} y={y} turn={turn} />
    <g transform={`translate(${x} ${y}) rotate(${turn})`} stroke="#6b300d" strokeWidth="2.2" strokeLinecap="round">
      <path d="M-10 -3.6L-8 3.4M-3 -4L-1 4M4 -4L6 3.8M10.6 -3L12 2" />
    </g>
  </>
);

const Broccoli = ({ x, y, size = 1 }: Place) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    {lay([[-5, 2, 0, 1], [5, 3, 0, 1], [0, -4, 0, 1.15]], (p) => (
      <Cut d={round(6.4, 3)} tones={["#17491d", "#35802f", "#77b64f"]} {...p} />
    ))}
    <Grains count={36} radius={9} length={0.2} width={2} colours={["#1f5a22", "#4f9a3c", "#93c964"]} seed={5} />
  </g>
);

export const grilledChickenBowl = (
  <Bowl r={46} metal="china" food={["#a8935e", "#e9dcb6"]}>
    <Grains count={230} radius={38} length={5} width={2.3} colours={["#c9b176", "#e3d2a2", "#f7eccd", "#fffaf0"]} seed={4} />
    {lay([[-22, -20, -30], [-4, -29, 10, 0.95], [-31, -4, -80, 0.9]], Lettuce)}
    {lay([[22, -21, 0, 1.15], [31, -5, 0, 0.95]], Broccoli)}
    {lay([[-26, 16], [-13, 27, 50], [-28, 2, 20, 0.8]], Tomato)}
    <g transform="translate(18 25)">
      <Grains count={36} radius={11} length={1} width={3.4} colours={["#d99a0c", "#f5c22c", "#ffe680"]} seed={6} />
    </g>
    {lay([[-8, -15, -28], [-3, -6, -28], [2, 3, -28], [7, 12, -28]], Slice)}
    <path d={brush([[-18, 2], [-6, 0], [4, 10]], 1.4)} fill="#fff3d8" />
    <Coriander x={-9} y={13} turn={30} />
  </Bowl>
);
