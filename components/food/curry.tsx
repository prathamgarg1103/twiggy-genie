import type { ReactNode } from "react";
import { blob, brush, round, type Point } from "./draw";
import { Bowl, Coriander, CurryLeaf, Grains, lay, SHADOW, type Place, type Tones } from "./parts";
import {
  Butter, CAPSICUM, Chicken, Chilli, Dice, GLAZED, Lamb, ONION, Paneer, Peanut, PEPPER, Prawn, SpringOnion,
} from "./pieces";

/** Every curry is this pan: a gravy, two lighter patches where the light falls, and then its own pieces. */
function Pan({
  metal,
  gravy: [edge, middle, sheen],
  children,
}: {
  metal: "steel" | "copper" | "iron" | "china";
  gravy: [edge: string, middle: string, sheen: string];
  children: ReactNode;
}) {
  const handles = metal === "copper" || metal === "iron";
  return (
    <Bowl r={handles ? 42 : 45} metal={metal} handles={handles} food={[edge, middle]}>
      <path d={blob([[-28, 4], [-20, 22], [-4, 30], [10, 28], [-2, 18], [-16, 8]])} fill={sheen} />
      <path d={blob([[-4, -29], [16, -26], [28, -10], [28, 2], [18, -10], [6, -18]])} fill={sheen} />
      {children}
    </Bowl>
  );
}

const SPIRAL = Array.from({ length: 12 }, (_, i): Point => {
  const reach = 1 + i * 1.15;
  return [Math.cos(i * 0.85 + 2) * reach, Math.sin(i * 0.85 + 2) * reach];
});

/** A spoon of cream, poured in a spiral. `melt` is the colour where it runs into the gravy. */
const Cream = ({ melt }: { melt: string }) => (
  <g transform="translate(-2 5)">
    <path d={brush(SPIRAL, 6)} fill={melt} />
    <path d={brush(SPIRAL, 3.4)} fill="#fff4e0" />
  </g>
);

export const butterChicken = (
  <Pan metal="copper" gravy={["#a63a0f", "#e2701f", "#ec8534"]}>
    {lay([[-18, -14, 12, 1.35], [5, -23, -30, 1.2], [23, -5, 48, 1.3], [-22, 11, -22, 1.2], [14, 18, 100, 1.35]], Chicken)}
    <Cream melt="#f3a765" />
    <Coriander x={-1} y={3} turn={20} />
  </Pan>
);

export const paneerButterMasala = (
  <Pan metal="copper" gravy={["#a02a0c", "#d8501c", "#e66c30"]}>
    {lay(
      [[-20, -14, 12, 1.2], [1, -24, -20, 1.15], [21, -12, 28, 1.2], [-23, 9, -14, 1.15], [-5, 27, 20, 1.1], [19, 16, -8, 1.2]],
      Paneer,
    )}
    <Cream melt="#f0905a" />
    <Coriander x={-1} y={3} turn={20} />
  </Pan>
);

export const kadaiPaneer = (
  <Pan metal="iron" gravy={["#7a2408", "#b8481a", "#cc622a"]}>
    <Grains count={60} radius={34} length={1.6} width={2} colours={["#8f3210", "#d9702f", "#eb9450"]} seed={6} />
    {lay([[-27, -3, 30, 0.95], [6, -27, 60, 0.95], [28, 4, 10, 0.95], [-2, 28, 80, 0.95], [1, 1, 40, 0.9]], (p) => (
      <Dice tones={CAPSICUM} {...p} />
    ))}
    {lay([[-3, -14, 15, 0.8], [18, 24, 35, 0.8], [-25, 14, 60, 0.75]], (p) => <Dice tones={PEPPER} {...p} />)}
    {lay([[26, -13, 20, 0.8], [-12, 2, 70, 0.75]], (p) => <Dice tones={ONION} {...p} />)}
    {lay([[-17, -18, 12, 1.2], [13, -12, -18, 1.2], [-12, 17, -12, 1.2], [14, 12, 24, 1.2]], Paneer)}
    <Coriander x={2} y={3} turn={-20} size={0.9} />
  </Pan>
);

export const roganJosh = (
  <Pan metal="copper" gravy={["#5c0d06", "#9c2011", "#b83219"]}>
    <Grains count={26} radius={35} length={0.6} width={3} colours={["#d9531f", "#e8702c"]} seed={11} />
    {lay([[-15, -15, 10, 1.6], [13, -17, 70, 1.5], [21, 9, 130, 1.5], [-1, 20, -20, 1.6], [-24, 8, 200, 1.35]], Lamb)}
    <Coriander x={1} y={0} turn={15} />
    <Coriander x={10} y={-1} turn={80} size={0.7} />
  </Pan>
);

const DARK_ROAST: Tones = ["#4a1a08", "#94431a", "#cc7f45"];

export const chettinadChicken = (
  <Pan metal="iron" gravy={["#3a1606", "#71330f", "#8a4517"]}>
    <Grains count={70} radius={35} length={1} width={1.6} colours={["#2c1004", "#9c5a20", "#c98a3d"]} seed={3} />
    {lay([[-17, -16, 12, 1.5], [12, -20, -30, 1.4], [22, 7, 48, 1.4], [-21, 12, -22, 1.4], [3, 23, 100, 1.3]], (p) => (
      <Chicken tones={DARK_ROAST} {...p} />
    ))}
    <Chilli x={0} y={-3} turn={-28} />
    <Chilli x={-4} y={8} turn={24} size={0.85} />
    {lay([[10, 3, 50], [-4, -28, 100], [27, -10, 10]], CurryLeaf)}
  </Pan>
);

/** Whole black lentils, cream and a pat of butter. */
export const dalMakhani = (
  <Pan metal="copper" gravy={["#35130a", "#64291a", "#793624"]}>
    <Grains count={90} radius={34} length={2.4} width={3.6} colours={["#3f160c", "#54200f", "#8a4630", "#a65f45"]} seed={5} />
    <Cream melt="#a4644a" />
    <Butter x={-2} y={4} turn={14} size={0.95} />
    <Coriander x={17} y={-15} turn={40} />
    <Coriander x={-19} y={-13} turn={-30} size={0.8} />
  </Pan>
);

export const prawnCurry = (
  <Pan metal="steel" gravy={["#a86a08", "#e6a628", "#f0b944"]}>
    <Grains count={30} radius={37} length={0.4} width={2.2} colours={["#d5801a", "#f9d374"]} seed={8} />
    {lay([[-17, -18, 10, 1.4], [15, -18, 95, 1.35], [23, 13, 170, 1.35], [-4, 24, 230, 1.35], [-26, 9, -50, 1.2]], Prawn)}
    {lay([[2, -5, 60, 1.2], [5, 6, 110, 1.2], [-7, 3, 10, 1.2]], CurryLeaf)}
  </Pan>
);

const CLAW = blob([[0, 5], [-6, 2], [-7, -6], [-2, -13], [1, -14], [-1, -7], [2, -5], [6, -11], [7, -4], [5, 3]]);
const SHELL = blob([[-19, -3], [-13, -11], [0, -14], [13, -11], [19, -3], [14, 7], [6, 12], [-6, 12], [-14, 7]]);
const LEGS = "M-15 -3Q-27 -8 -30 0M-15 1Q-27 0 -29 9M-13 5Q-23 8 -23 17M-9 8Q-15 14 -13 22";

/** Half a crab, mirrored: legs and claw on both sides, then the shell over the middle. */
function Crab({ x, y, turn = 0 }: Place) {
  const half = (
    <>
      <path d={LEGS} fill="none" stroke="#8e2009" strokeWidth="4.4" strokeLinecap="round" />
      <path d={LEGS} fill="none" stroke="#e5562a" strokeWidth="2.6" strokeLinecap="round" />
      <path d="M-13 -8Q-22 -13 -20 -18" fill="none" stroke="#b5330f" strokeWidth="5.4" strokeLinecap="round" />
      <g transform="translate(-18 -20) rotate(14)">
        <path d={CLAW} fill="#8e2009" />
        <path d={CLAW} fill="#ea5b2d" transform="translate(-.4 -.6) scale(.84)" />
      </g>
    </>
  );
  return (
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      {half}
      <g transform="scale(-1 1)">{half}</g>
      <path d={SHELL} fill={SHADOW} transform="translate(1.6 3)" />
      <path d={SHELL} fill="#8e2009" />
      <path d={SHELL} fill="#ff9a66" transform="translate(-.6 -.9) scale(.94)" />
      <path d={SHELL} fill="#e5562a" transform="scale(.87)" />
      <path d={brush([[-13, -3], [-7, -8.6], [3, -9.6]], 3)} fill="#ffb084" />
      <path d="M-10 1Q-6 -3 -2 0M10 1Q6 -3 2 0M-4 6h.1M4 6h.1M0 -5h.1" fill="none" stroke="#a62c10" strokeWidth="1.8" strokeLinecap="round" />
      <path d="M-4 -13.4v-1.6M4 -13.4v-1.6" stroke="#2a0c04" strokeWidth="2.4" strokeLinecap="round" />
    </g>
  );
}

export const crabMasala = (
  <Pan metal="iron" gravy={["#4f1d06", "#8a4a12", "#a0601f"]}>
    <Grains count={80} radius={35} length={1.4} width={2} colours={["#5f2708", "#b9742a", "#dca04c"]} seed={9} />
    <Crab x={0} y={3} turn={-10} />
    {lay([[-26, 24, 40], [28, 17, 100], [0, -28, 80]], CurryLeaf)}
    <Coriander x={15} y={27} turn={20} size={0.8} />
  </Pan>
);

const Ball = ({ x, y, size = 1 }: Place) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <circle cx="1.6" cy="2.6" r="10" fill={SHADOW} />
    <path d={round(10, 3)} fill="#3a1206" />
    <path d={round(9, 4)} fill="#8a3b14" transform="translate(-.8 -1)" />
    <Grains count={14} radius={8} length={1.6} width={1.6} colours={["#5c240c", "#b35c22", "#cf813a"]} seed={5} />
    <path d={brush([[-6.4, -1], [-5, -5], [-1, -6.8]], 2.4)} fill="#f0b57e" />
  </g>
);

export const vegManchurian = (
  <Pan metal="china" gravy={["#2e0f05", "#5a220c", "#743014"]}>
    {lay([[-20, -17], [3, -26], [23, -11], [-26, 7], [0, -2, 0, 1.1], [23, 14], [-10, 24], [12, 28, 0, 0.9]], Ball)}
    {lay([[-11, -11, 10, 0.6], [12, 11, 60, 0.6], [15, -23, 30, 0.6]], (p) => <Dice tones={CAPSICUM} {...p} />)}
    {lay([[-3, -14], [11, 2], [-14, 13], [-23, -4], [2, 15], [28, 2], [-3, 3], [6, -29]], SpringOnion)}
  </Pan>
);

const DICED: Tones = ["#6b2408", "#cf7a30", "#f6bd78"];

export const kungPaoChicken = (
  <Pan metal="china" gravy={["#4a1405", "#8c2f0c", "#a54214"]}>
    {lay(
      [[-19, -19, 12], [2, -27, 60], [24, -14, 48], [-28, 4, -22], [-3, -7, 100], [22, 13, 10], [-13, 22, 40], [8, 28, 0]],
      (p) => <Chicken tones={DICED} {...p} />,
    )}
    {lay(
      [[12, -17, 20, 1.3], [-15, 5, 70, 1.3], [6, 10, -30, 1.3], [-25, 15, 10, 1.3], [-8, -19, 100, 1.3], [29, 0, 50, 1.3], [-1, 18, 0, 1.3]],
      Peanut,
    )}
    <Chilli x={13} y={-2} turn={40} />
    <Chilli x={-10} y={12} turn={-30} />
    <Chilli x={-24} y={-8} turn={-70} size={0.8} />
    {lay([[4, -17], [-5, 2], [17, 22], [-16, -7], [-3, 28]], SpringOnion)}
  </Pan>
);

export const chilliPaneer = (
  <Pan metal="china" gravy={["#5c1205", "#a52a0e", "#bd3f1a"]}>
    {lay([[-7, -28, 30, 0.95], [29, -4, 10, 0.95], [-28, 10, 50, 0.95], [3, 28, 70, 0.95], [1, -6, 20, 0.9]], (p) => (
      <Dice tones={CAPSICUM} {...p} />
    ))}
    {lay([[14, -28, 15, 0.8], [-11, 4, 60, 0.85], [24, 23, 40, 0.75]], (p) => <Dice tones={ONION} {...p} />)}
    {lay([[-21, -14, 12, 1.2], [14, -14, -18, 1.2], [-13, 21, -12, 1.2], [16, 10, 24, 1.2], [1, 9, 70, 1.05]], (p) => (
      <Paneer tones={GLAZED} {...p} />
    ))}
    <Chilli green x={-4} y={-17} turn={-24} size={0.85} />
    {lay([[8, 0], [-21, 2], [24, -8], [4, 19], [-30, -3]], SpringOnion)}
  </Pan>
);
