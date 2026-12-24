import type { ReactNode } from "react";
import { brush, curve, dice, round, type Point } from "./draw";
import { Bowl, Coriander, CurryLeaf, Grains, lay, SHADOW, type Place, type Tones } from "./parts";
import {
  Bean, Butter, CAPSICUM, CARROT, Chilli, Dice, Drumstick, Egg, Lamb, Lemon, Paneer, Pea, Peanut, PEPPER, SpringOnion,
} from "./pieces";

/** Every rice dish is this heap of long grains. `colours` go from dark to light. */
const Heap = ({ colours, children }: { colours: string[]; children: ReactNode }) => (
  <g transform="translate(60 60)">
    <path d={round(46, 3)} fill={SHADOW} transform="translate(2 3.5)" />
    <path d={round(45, 3)} fill={colours[0]} />
    <Grains count={430} radius={45} length={6} width={2.1} colours={colours} seed={4} />
    {children}
  </g>
);

const CUMIN = ["#5b3a1c", "#6f4a24", "#80582e"];

export const jeeraRice = (
  <Heap colours={["#d3bf92", "#eadcb8", "#f7eed6", "#fffaf0"]}>
    <Grains count={40} radius={41} length={3.4} width={1.4} colours={CUMIN} seed={9} />
    <Coriander x={1} y={-3} turn={-15} size={1.4} />
    <Coriander x={12} y={5} turn={70} />
  </Heap>
);

export const lemonRice = (
  <Heap colours={["#c98d0c", "#eab81f", "#f9d548", "#ffec94"]}>
    <Grains count={24} radius={40} length={0.1} width={2} colours={["#3f230f"]} seed={9} />
    {lay([[-22, -14, 20], [8, -28, 70], [26, -6, 0], [-28, 12, 40], [-6, 18, 110], [18, 12, 30], [-4, -10, 80]], (p) => (
      <Peanut {...p} size={1.25} />
    ))}
    <Chilli x={-10} y={2} turn={-30} />
    {lay([[7, 4, 60], [-14, -26, 20], [20, -18, 110], [-16, 26, 70]], CurryLeaf)}
    <Lemon x={17} y={29} turn={-24} size={1.15} />
  </Heap>
);

export const schezwanFriedRice = (
  <Heap colours={["#a02a0a", "#cf4a14", "#ea7226", "#f99c4c"]}>
    {lay([[-24, -10, 20, 0.6], [4, -28, 50, 0.6], [22, 2, 10, 0.6], [-8, 27, 70, 0.6], [-6, -7, 0, 0.6]], (p) => (
      <Dice tones={CAPSICUM} {...p} />
    ))}
    {lay([[14, -14, 20, 0.55], [-27, 12, 40, 0.55], [16, 24, 60, 0.55]], (p) => <Dice tones={CARROT} {...p} />)}
    {lay([[-12, -22, 10], [9, 13, -40], [29, -14, 70]], Bean)}
    <Chilli x={2} y={1} turn={-24} size={1.15} />
    <Chilli x={-14} y={13} turn={38} />
    {lay([[-16, -2], [13, -4], [1, 21], [28, 14], [-2, -18], [-34, 0], [20, -27]], SpringOnion)}
  </Heap>
);

/** Soft, torn pieces of scrambled egg. */
const Scramble = ({ x, y, turn }: Place) => (
  <g transform={`translate(${x} ${y}) rotate(${turn})`}>
    <path d={brush([[-9, 2], [-3, -3], [4, 1], [9, -2]], 9)} fill={SHADOW} transform="translate(1 2)" />
    <path d={brush([[-9, 2], [-3, -3], [4, 1], [9, -2]], 9)} fill="#e09a12" />
    <path d={brush([[-8, 1], [-3, -3.4], [4, 0], [8, -2.4]], 6.4)} fill="#fbcf3e" />
    <path d={brush([[-5, -2], [-2, -4], [2, -2.4]], 1.8)} fill="#fff0a8" />
  </g>
);

export const eggFriedRice = (
  <Heap colours={["#b98647", "#d8b177", "#efd7a8", "#fcf0d4"]}>
    {lay([[-20, -16, 10], [10, -25, -20], [24, 0, 60], [-3, 2, 30], [-24, 14, -40], [10, 25, 0]], Scramble)}
    {lay([[-4, -14, 20, 0.55], [12, 9, 50, 0.55], [-10, 28, 10, 0.55], [30, -17, 10, 0.55]], (p) => (
      <Dice tones={CARROT} {...p} />
    ))}
    {lay([[-8, -29], [14, -10], [-14, 4], [-33, 0], [28, 17], [0, 14]], Pea)}
    {lay([[4, -9], [-12, -5], [20, 13], [-8, 18], [22, -20], [-29, -7], [2, 34]], SpringOnion)}
  </Heap>
);

/** Biryani rice is white, yellow and orange, because only some of it touches the saffron. */
const Biryani = ({ children }: { children: ReactNode }) => (
  <Heap colours={["#b8691b", "#e0a040", "#f3cb74", "#fbf0d2", "#fffaf0"]}>
    <Grains count={100} radius={42} length={6} width={2.1} colours={["#d9721c", "#f0962c", "#fbf3dc"]} seed={12} />
    {children}
    <g fill="none" strokeLinecap="round" strokeWidth="2">
      <path d="M-32 -3q3 -6 9 -4M12 32q6 1 8 -5M-6 -36q6 -3 10 1M33 2q3 5 -1 9M-2 -14q4 -4 9 -1" stroke="#5a2409" />
      <path d="M-20 32q-6 -2 -7 -7M24 -26q6 0 6 6M-10 9q5 4 10 1M-28 -20q2 -6 8 -6" stroke="#8f4514" />
    </g>
    <Coriander x={4} y={-5} turn={20} />
    <Coriander x={-7} y={4} turn={-50} size={0.8} />
  </Heap>
);

export const hyderabadiChickenBiryani = (
  <Biryani>
    <Drumstick x={-13} y={-15} turn={-32} size={1.2} />
    <Drumstick x={12} y={15} turn={150} size={1.2} />
    <Lemon x={24} y={-11} turn={20} size={0.85} />
  </Biryani>
);

export const muttonBiryani = (
  <Biryani>
    {lay([[-19, -14, 10, 1.65], [15, -18, 70, 1.5], [19, 14, 130, 1.65], [-12, 20, -20, 1.55]], Lamb)}
  </Biryani>
);

export const eggBiryani = (
  <Biryani>{lay([[-19, -14, 0, 1.3], [19, -11, 40, 1.3], [2, 21, 80, 1.3]], Egg)}</Biryani>
);

const MARINATED: Tones = ["#b06a12", "#f6bd4a", "#ffe6a2"];

export const paneerBiryani = (
  <Biryani>
    {lay(
      [[-23, -13, 12, 1.25], [0, -26, -20, 1.2], [23, -11, 28, 1.25], [-20, 16, -14, 1.25], [20, 16, -8, 1.25], [0, 24, 30, 1.15]],
      (p) => <Paneer tones={MARINATED} charred {...p} />,
    )}
  </Biryani>
);

/** Dum biryani with carrot, beans and peas. */
export const vegDumBiryani = (
  <Biryani>
    {lay([[-22, -12, 10, 0.95], [20, -15, 50, 0.95], [6, 23, 20, 0.95], [-24, 16, 70, 0.9]], (p) => (
      <Dice tones={CARROT} {...p} />
    ))}
    {lay([[-8, -24, 20, 1.4], [25, 5, 80, 1.4], [-10, 18, -30, 1.4], [13, 5, 40, 1.4]], Bean)}
    {lay([[1, -21], [-16, 1], [17, 13], [33, -5], [-5, 30], [-34, 5], [14, -28], [24, 24], [-20, -26]], (p) => (
      <Pea {...p} size={1.2} />
    ))}
  </Biryani>
);

/** Soft millet and lentils with a pool of ghee in the middle. */
export const milletKhichdi = (
  <Bowl r={45} food={["#b57d14", "#e8b83e"]}>
    <Grains count={300} radius={37} length={0.8} width={2.8} colours={["#cb9422", "#e2ae35", "#f2cb62", "#fbe39a"]} seed={4} />
    {lay([[-24, -10, 10, 0.55], [18, -20, 40, 0.55], [22, 14, 70, 0.55], [-14, 24, 20, 0.55]], (p) => (
      <Dice tones={CARROT} {...p} />
    ))}
    {lay([[-10, -24], [28, -2], [6, 27], [-28, 8], [4, -31]], Pea)}
    <path d={round(14, 4)} fill="#d79b1c" />
    <path d={round(12.6, 4)} fill="#f9cf4c" transform="translate(.5 .7)" />
    <Butter x={1} y={1} turn={18} size={0.85} />
    <Grains count={26} radius={34} length={3.2} width={1.3} colours={CUMIN} seed={9} />
    <Coriander x={15} y={-9} turn={40} />
    <Coriander x={-13} y={13} turn={-30} size={0.9} />
  </Bowl>
);

/** Noodles are long arcs around the middle. The later ones lie on top and closer in. */
const NOODLES = (() => {
  const random = dice(21);
  return Array.from({ length: 74 }, (_, i) => {
    const start = random() * 7;
    const [cx, cy] = [(random() - 0.5) * 9, (random() - 0.5) * 9];
    const points = Array.from({ length: 6 }, (_, step): Point => {
      const angle = start + step * 0.42;
      const reach = 40 - (i % 37) + (random() - 0.5) * 5;
      return [cx + Math.cos(angle) * reach, cy + Math.sin(angle) * reach];
    });
    return { d: curve(points), colour: ["#d99a3a", "#ebb757", "#f6cf7c"][i % 3] };
  });
})();

export const vegHakkaNoodles = (
  <g transform="translate(60 60)">
    <path d={round(45, 3)} fill={SHADOW} transform="translate(2 3.5)" />
    <path d={round(43, 3)} fill="#a8641b" />
    <g fill="none" strokeLinecap="round">
      {NOODLES.map(({ d, colour }, i) => (
        <g key={i}>
          <path d={d} stroke="#a05c16" strokeWidth="4.2" />
          <path d={d} stroke={colour} strokeWidth="2.8" />
        </g>
      ))}
    </g>
    {lay([[-20, -16, 30, 1.4], [14, -22, -20, 1.4], [24, 8, 70, 1.4], [-12, 22, 10, 1.4], [3, 2, -50, 1.3]], Bean)}
    {lay([[-4, -26, 10], [20, -8, 100], [8, 20, -30], [-26, 6, 60]], ({ x, y, turn }) => (
      <g transform={`translate(${x} ${y}) rotate(${turn})`} strokeLinecap="round" fill="none">
        <path d="M-7 0Q0 -3 7 0" stroke="#b04c0c" strokeWidth="3.6" />
        <path d="M-7 -.5Q0 -3.5 7 -.5" stroke="#f58f34" strokeWidth="2.2" />
      </g>
    ))}
    {lay([[-10, -6, 20, 0.55], [13, 8, 50, 0.55], [29, -15, 0, 0.55], [-24, 22, 0, 0.55]], (p) => (
      <Dice tones={PEPPER} {...p} />
    ))}
    {lay([[5, -12], [-15, 7], [-2, 14], [20, 23], [-29, -5], [8, -35]], SpringOnion)}
  </g>
);
