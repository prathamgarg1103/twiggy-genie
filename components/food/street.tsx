import type { ReactNode } from "react";
import { blob, brush, round } from "./draw";
import { Bowl, Coriander, Cut, Grains, lay, SHADOW, type Place, type Tones } from "./parts";
import { Butter, Chicken, Chilli, Lemon, ONION, Dice, OnionRing, Pea, Peanut, Tomato } from "./pieces";

const BUN: Tones = ["#8a4711", "#d18a35", "#f8cf85"];
const PAV = blob([[-20, -10], [-10, -19.6], [10, -20], [20, -10], [20, 10], [10, 20], [-10, 19.6], [-20, 10]]);
export const SEV = ["#c47a0e", "#e9a51e", "#fbd04c"];
export const POMEGRANATE: Tones = ["#7a0718", "#c81e3a", "#ff9aa6"];

/** The soft white-bread bun of Mumbai: square, because the buns are baked touching each other. */
const Pav = ({ children, ...place }: Place & { children?: ReactNode }) => {
  const { x, y, turn = 0, size = 1 } = place;
  return (
    <>
      <Cut d={PAV} tones={BUN} {...place} />
      <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
        <path d={blob([[-13, -10], [-9, -14], [8, -14], [13, -9], [12, 4], [4, 9], [-9, 8], [-14, 2]])} fill="#e2a24c" />
        <path d={brush([[-13, -2], [-12, -10], [-5, -13], [5, -13]], 4)} fill="#fbdc9e" />
        {children}
      </g>
    </>
  );
};

export const pavBhaji = (
  <>
    <Pav x={88} y={34} turn={12} size={1.02} />
    <Pav x={95} y={76} turn={4} size={1.02} />
    <Bowl x={43} y={57} r={37} food={["#8a2407", "#c9461a"]}>
      <Grains count={120} radius={29} length={2.4} width={3} colours={["#a53210", "#bd4015", "#da5f28", "#ec8444"]} seed={6} />
      {lay([[-18, -6], [14, -16], [16, 12], [-8, 20], [-6, -20]], Pea)}
      {lay([[-14, 8, 20, 0.45], [8, 17, 50, 0.45], [18, -4, 10, 0.45], [2, -18, 70, 0.45], [-17, -14, 0, 0.45]], (p) => (
        <Dice tones={ONION} {...p} />
      ))}
      <path d={round(11, 4)} fill="#ee9a3a" />
      <Butter x={0} y={0} turn={18} size={1.1} />
      <Coriander x={11} y={5} turn={40} />
      <Coriander x={-9} y={-7} turn={-30} size={0.8} />
    </Bowl>
    <Lemon x={66} y={104} turn={-18} size={1.1} />
  </>
);

/** A bun with its lid pushed to the top left, so that the filling shows. */
const OpenPav = ({ children, top }: { children: ReactNode; top?: ReactNode }) => (
  <>
    <Cut d={PAV} tones={BUN} x={65} y={69} turn={-6} size={1.72} />
    <path d={PAV} fill="#fbe7bf" transform="translate(64.4 67.8) rotate(-6) scale(1.54)" />
    {children}
    <path d={PAV} fill={SHADOW} transform="translate(41 43) rotate(-14) scale(1.36)" />
    <Pav x={37} y={37} turn={-14} size={1.36}>
      {top}
    </Pav>
  </>
);

export const vadaPav = (
  <>
    <OpenPav>
      <path d={blob([[36, 92], [60, 98], [88, 94], [96, 70], [93, 42], [80, 40], [60, 60], [40, 74]])} fill="#3f8a36" />
      <path d={round(27, 3)} fill={SHADOW} transform="translate(69 74)" />
      <path d={round(27, 3)} fill="#a5620f" transform="translate(67 70)" />
      <path d={round(25.6, 3)} fill="#f0b43c" transform="translate(66.4 69)" />
      <path d={round(20, 5)} fill="#e29d28" transform="translate(68 71)" />
      <g transform="translate(67 70)">
        <path d={brush([[-20, 4], [-18, -8], [-9, -17], [4, -20]], 5)} fill="#fbd77c" />
        <Grains count={34} radius={23} length={0.6} width={2.4} colours={["#c47c14", "#d38c1f", "#efb545"]} seed={5} />
      </g>
      <g transform="translate(80 78)">
        <Grains count={34} radius={9} length={1} width={2} colours={["#8c1b0c", "#c0331a", "#e0592e"]} seed={8} />
      </g>
    </OpenPav>
    <Chilli green x={98} y={24} turn={62} size={1.35} />
    <Chilli green x={108} y={32} turn={78} size={1.2} />
  </>
);

/** Sweet spiced potato with pomegranate, peanuts and a rim of sev. */
export const dabeli = (
  <>
    <OpenPav>
      <path d={blob([[32, 92], [60, 99], [90, 96], [98, 70], [94, 36], [80, 36], [60, 60], [36, 74]])} fill="#5a1f0a" />
      <path d={blob([[36, 90], [60, 95], [86, 92], [94, 70], [90, 40], [78, 40], [60, 60], [38, 76]])} fill="#8f3a14" />
      {lay([[45, 88], [62, 90], [80, 87], [89, 74], [88, 56], [85, 44]], ({ x, y }) => (
        <g transform={`translate(${x} ${y})`}>
          <Grains count={26} radius={8.5} length={6} width={1.4} colours={SEV} seed={x} />
        </g>
      ))}
      {lay([[55, 86], [71, 91], [79, 79], [91, 64], [83, 51], [40, 84], [88, 82], [73, 81]], (p) => (
        <Pea tones={POMEGRANATE} {...p} size={1.35} />
      ))}
      {lay([[50, 92, 20, 1.3], [83, 71, 70, 1.3], [92, 48, 10, 1.3], [65, 84, 110, 1.3]], Peanut)}
      <Coriander x={81} y={62} turn={30} />
    </OpenPav>
    {lay([[100, 104], [108, 97], [90, 108]], (p) => <Pea tones={POMEGRANATE} {...p} size={1.35} />)}
    <Peanut x={101} y={90} turn={40} size={1.3} />
  </>
);

/** A crisp hollow ball, cracked open on top and filled with potato and green water. */
const Puri = ({ x, y, size = 1 }: Place) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d={round(16, 3)} fill={SHADOW} transform="translate(2 3)" />
    <path d={round(16, 3)} fill="#a45e14" />
    <path d={round(14.8, 3)} fill="#fbd68c" transform="translate(-.7 -.9)" />
    <path d={round(13.8, 3)} fill="#e0a040" />
    <path d="M-10 5h.1M-3 10.6h.1M9 7h.1M11 -2h.1M5 -11h.1" stroke="#bd7520" strokeWidth="2" strokeLinecap="round" />
    <path d="M-9 -2L-6 -6L-2 -9L2 -7.4L7 -7L8 -2L10 2L5 5L3 9L-3 7L-8 6L-7 2Z" fill="#fbe0a0" />
    <path d="M-7.6 -1.6L-5 -5L-1.6 -7.6L2 -6L5.8 -5.6L6.8 -1.6L8.4 1.8L4 4L2.4 7.6L-2.6 5.8L-6.6 5L-5.8 1.6Z" fill="#6b3209" />
    {lay([[-2.6, 1.6, 0, 1.1], [2, -2.4, 0, 1.2], [3, 3, 0, 0.9]], (p) => (
      <Pea tones={["#a86a10", "#f2cd70", "#fff0bd"]} {...p} />
    ))}
    <Coriander x={-2} y={-2.6} turn={40} size={0.45} />
  </g>
);

export const paniPuri = (
  <>
    {lay([[32, 28], [66, 22], [98, 38], [22, 62], [30, 95], [100, 74, 0, 0.95]], Puri)}
    <Bowl x={65} y={76} r={26} food={["#33570f", "#6d9a26"]}>
      <path d={blob([[-14, 2], [-8, 13], [4, 16], [8, 11], [-3, 8]])} fill="#86b23a" />
      {lay([[-8, -7], [5, -11], [11, 2], [-2, 4], [-12, 5], [5, 11]], (p) => (
        <Pea tones={["#a86a10", "#f0b63c", "#fde39a"]} {...p} size={1.1} />
      ))}
      <Coriander x={2} y={-3} turn={30} size={0.9} />
    </Bowl>
  </>
);

const CRISP = blob([[-9, -6], [0, -9], [9, -5], [8, 6], [0, 9], [-9, 6]]);

/** Puffed rice under sev, with red and green chutney. */
export const bhelPuri = (
  <g transform="translate(60 60)">
    <path d={round(46, 3)} fill={SHADOW} transform="translate(2 3.5)" />
    <path d={round(45, 3)} fill="#b98232" />
    <Grains count={150} radius={43} length={4.6} width={4.4} colours={["#cda25a", "#e8cc90", "#f8ead0", "#fffaf0"]} seed={4} />
    <path d={brush([[-34, 6], [-22, -4], [-10, 6], [4, -6], [20, 4], [34, -6]], 7)} fill="#7a1f0c" />
    <path d={brush([[-24, 24], [-10, 16], [4, 24], [18, 16], [28, 22]], 6)} fill="#4d8a24" />
    {lay([[-24, -20, 10, 1.05], [24, -20, 50, 1.05], [-30, 10, 80, 0.9], [18, 28, 20, 1]], (p) => (
      <Cut d={CRISP} tones={["#a5620f", "#e3a544", "#fbdb96"]} {...p} />
    ))}
    <Grains count={230} radius={29} length={8} width={1.5} colours={SEV} seed={14} />
    {lay([[-14, -8, 20, 0.6], [12, -14, 60, 0.6], [16, 10, 10, 0.6], [-10, 16, 40, 0.6], [0, -26, 0, 0.6]], (p) => (
      <Dice tones={ONION} {...p} />
    ))}
    {lay([[0, 12, 0, 0.6], [-20, 2, 40, 0.6], [22, -4, 80, 0.6], [-6, -20, 10, 0.6]], Tomato)}
    <Coriander x={2} y={-3} turn={-20} size={1.2} />
    <Coriander x={-14} y={26} turn={50} size={0.9} />
    <Coriander x={26} y={14} turn={10} size={0.8} />
  </g>
);

const WRAP = blob([[-46, -11], [-43, -14], [0, -15], [42, -14], [45, -11], [45, 11], [42, 14], [0, 15], [-43, 14], [-46, 11]]);
const PAPER = blob([[-49, -13], [-46, -15.6], [-20, -16.6], [4, -16.6], [0, -6], [5, 2], [0, 10], [4, 16.6], [-20, 16.6], [-46, 15.6], [-49, 13]]);

/** Flaky flatbread around chicken, half of it still in its paper. */
const Roll = ({ x, y, turn }: Place) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d={WRAP} fill={SHADOW} transform="translate(0 4)" />
    <path d={WRAP} fill="#a8641b" />
    <path d={WRAP} fill="#f3cd85" transform="translate(0 -1) scale(.99 .93)" />
    <path d={blob([[2, -4], [24, -6], [42, -4], [42, 6], [22, 9], [4, 8]])} fill="#e3b05c" />
    <path d={brush([[4, 2], [22, 6], [43, 3]], 2)} fill="#a8641b" />
    <path d="M12 -7l4 1M24 -9l5 .6M34 -5l3 1M18 0l4 .6M31 1l5 0M36 9l3 -.6M16 10l5 .4" stroke="#a5591a" strokeWidth="2.6" strokeLinecap="round" />
    <ellipse cx="45" cy="0" rx="5" ry="12.6" fill="#fbe2ab" />
    <ellipse cx="45.8" cy=".3" rx="4" ry="11" fill="#5a240a" />
    <Chicken x={47} y={-4.4} turn={80} size={0.72} />
    <Chicken x={47} y={5} turn={20} size={0.7} />
    <path d="M50 -9q3 3 1 7M51 1q3 4 -1 8" stroke="#c0588c" strokeWidth="2" fill="none" strokeLinecap="round" />
    <path d="M44 0l5 .6" stroke="#4d9a2c" strokeWidth="2.6" strokeLinecap="round" />
    <path d={PAPER} fill="#b9b4a6" />
    <path d={PAPER} fill="#fdfbf5" transform="translate(-.4 -1) scale(.985 .95)" />
    <path d={blob([[-48, 4], [-20, 7], [0, 6], [2, 14], [-20, 14.6], [-46, 13.6]])} fill="#e4e0d5" />
    <path d="M-40 -15.4V14.4M-32 -15.8V14.8M-24 -16V15M-16 -16V15M-8 -16V15" stroke="#d2352b" strokeWidth="2.4" />
  </g>
);

export const chickenKathiRoll = (
  <>
    <Roll x={45} y={49} turn={-42} />
    <Roll x={71} y={74} turn={-42} />
    <OnionRing x={104} y={101} size={0.9} />
    <Lemon x={24} y={101} turn={20} size={0.95} />
  </>
);
