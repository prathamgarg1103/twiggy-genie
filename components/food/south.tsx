import { blob, brush, round } from "./draw";
import { CurryLeaf, Grains, lay, SHADOW } from "./parts";
import { CARROT, Cashew, Chutney, Dice, Pea, Sambar } from "./pieces";

const ROLL = blob([
  [-52, -8], [-50, -11], [-26, -12.4], [0, -12.8], [26, -12.4], [49, -11], [52, -8],
  [52, 7], [49, 11], [24, 12.6], [0, 13], [-26, 12.6], [-50, 11], [-52, 8],
]);
const FLAP = blob([
  [-52, -8], [-50, -11], [-26, -12.4], [0, -12.8], [26, -12.4], [49, -11], [52, -8],
  [47, 0], [30, 5.4], [12, 7.4], [-8, 7.8], [-28, 5.6], [-46, 0.4],
]);

/** One long roll with the potato showing at the open end. The pale arcs are where the ladle spread the batter. */
export const masalaDosa = (
  <>
    <Chutney x={32} y={32} r={17} />
    <Sambar x={88} y={88} r={17} />
    <g transform="translate(60 60) rotate(-38)">
      <path d={ROLL} fill={SHADOW} transform="translate(-1 4)" />
      <path d={ROLL} fill="#a95c17" />
      <path d={ROLL} fill="#d08a31" transform="translate(0 -1.2) scale(.995 .92)" />
      <path d={FLAP} fill="#8a4711" transform="translate(0 1.4)" />
      <path d={FLAP} fill="#eaaa47" />
      <path d={blob([[-34, -3], [-14, -7.5], [12, -7.8], [32, -4], [22, 2], [0, 4.4], [-20, 3]])} fill="#dd9434" />
      <path d={blob([[-18, -3], [-2, -5], [16, -3], [8, 1.4], [-8, 1.6]])} fill="#c97a24" />
      <path d={brush([[-49, -9], [-24, -10.8], [0, -11.2], [24, -10.8], [48, -9]], 2.4)} fill="#fbdd98" />
      <path
        d="M-10 -9Q-14 -2 -9 5M10 -9Q14 -2 9 5M-20 -9Q-24 -3 -19 4M20 -9Q24 -3 19 4M-30 -9Q-34 -3 -28 2M30 -9Q34 -3 28 2M-40 -9Q-43 -4 -38 0M40 -9Q43 -4 38 0"
        stroke="#f7ca76"
        fill="none"
      />
      <ellipse cx="51" cy="0" rx="4.6" ry="11" fill="#f9d58a" />
      <ellipse cx="51.6" cy=".4" rx="3.7" ry="9.6" fill="#7c3f10" />
      <path d={blob([[49, -5], [53, -7.6], [57, -5], [58.6, 0], [56.6, 6], [52, 7.4], [49.4, 3]])} fill="#c78d1b" />
      <path d={blob([[49.6, -5], [53, -7], [56.4, -4.6], [57.4, -0.4], [55, 4.4], [51.6, 5.4], [50, 2]])} fill="#f0c540" />
      <path d="M53 -3h.1M55 1.6h.1M52.6 3h.1" stroke="#3f230f" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M52 0l2.4 -1" stroke="#3b8a3a" strokeWidth="1.8" strokeLinecap="round" />
    </g>
  </>
);

const FOLD = blob([
  [0, -46], [3, -44], [20, -10], [40, 24], [41, 29], [24, 38], [0, 41], [-24, 38], [-41, 29], [-40, 24], [-20, -10], [-3, -44],
]);
const TOP = blob([
  [0, -46], [3, -44], [20, -10], [39, 20], [39, 23], [22, 27], [0, 25], [-20, 29], [-40, 26], [-40, 22], [-20, -10], [-3, -44],
]);

/** Folded to a triangle. The red chutney inside is what makes it a Mysore dosa. */
export const mysoreMasalaDosa = (
  <>
    <g transform="translate(50 56) rotate(-16)">
      <path d={FOLD} fill={SHADOW} transform="translate(1.4 4)" />
      <path d={FOLD} fill="#a95c17" />
      <path d={FOLD} fill="#d99a3d" transform="translate(-.4 -1.4) scale(.98)" />
      <path
        d={blob([[-38, 25], [-20, 25], [0, 22], [20, 25], [38, 22], [35, 30], [18, 35], [0, 37], [-20, 35], [-35, 31]])}
        fill="#a81d10"
      />
      <path d={blob([[-27, 28], [-12, 26], [4, 26], [24, 27], [19, 32], [2, 34], [-16, 33]])} fill="#efc244" />
      <path d="M-14 31h.1M2 31.6h.1M12 30.6h.1" stroke="#3f230f" strokeWidth="1.7" strokeLinecap="round" />
      <path d="M-8 31l4 .8M16 30.4l3 -.6" stroke="#3b8a3a" strokeWidth="2" strokeLinecap="round" />
      <path d={TOP} fill="#7c3109" transform="translate(.4 1.8)" />
      <path d={TOP} fill="#eaaa47" />
      <path d={blob([[-1, -26], [10, -8], [24, 12], [12, 18], [-10, 20], [-25, 18], [-12, -8]])} fill="#dd9434" />
      <path d={blob([[-2, -6], [8, 4], [10, 12], [-6, 14], [-14, 10]])} fill="#c97a24" />
      <path
        d="M-9 -26Q0 -22 9 -26M-15 -14Q0 -8 15 -14M-22 -2Q0 6 22 -2M-29 10Q0 20 29 10"
        stroke="#f7ca76"
        strokeWidth="1.1"
        fill="none"
      />
      <path d={brush([[-2, -42], [-18, -10], [-37, 21]], 2.6)} fill="#fbdd98" />
    </g>
    <Chutney x={97} y={42} r={16} />
    <Sambar x={97} y={94} r={17} />
  </>
);

const Idli = ({ x, y, seed }: { x: number; y: number; seed: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={round(20, seed)} fill={SHADOW} transform="translate(2 3)" />
    <path d={round(20, seed)} fill="#d6c7a0" />
    <path d={round(19, seed)} fill="#fffdf6" transform="translate(-.6 -.9)" />
    <path d={round(17.8, seed)} fill="#efe5c8" />
    <path d={round(15.4, seed + 1)} fill="#f8f1dd" transform="translate(-1.4 -1.8)" />
    <path d={round(9, seed + 2)} fill="#fffdf6" transform="translate(-4 -4.6)" />
    <Grains count={26} radius={14} length={0.1} width={1} colours={["#dccfa8", "#e9dfc2"]} seed={seed} />
  </g>
);

export const idliSambar = (
  <>
    <Idli x={36} y={40} seed={3} />
    <Idli x={38} y={80} seed={5} />
    <Idli x={71} y={34} seed={8} />
    <Sambar x={80} y={76} r={23} />
  </>
);

const CRUST = ["#9a5118", "#a9601f", "#e3a14a", "#f3c274"];

const Vada = ({ x, y, seed }: { x: number; y: number; seed: number }) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={round(20, seed)} fill={SHADOW} transform="translate(2 3)" />
    <path d={round(20, seed)} fill="#7d3d10" />
    <path d={round(19, seed)} fill="#eeb35a" transform="translate(-.7 -1)" />
    <path d={round(17.6, seed)} fill="#c67a2a" transform="translate(-.2 -.3)" />
    <path d={brush([[-15, 2], [-13, -7], [-6, -13.4], [4, -14]], 5)} fill="#dc9640" />
    <Grains count={46} radius={18} length={1.4} width={1.3} colours={CRUST} seed={seed} />
    <path d={round(6.4, seed + 1)} fill="#5b290a" />
    <path d={round(5, seed + 1)} fill="#3d1a06" transform="translate(-.8 -.8)" />
  </g>
);

export const meduVada = (
  <>
    <Vada x={37} y={39} seed={3} />
    <Vada x={41} y={81} seed={6} />
    <Vada x={77} y={32} seed={9} />
    <Chutney x={81} y={76} r={22} />
  </>
);

/** Semolina turned out of a small bowl: a smooth dome of very fine grains. */
export const ravaUpma = (
  <>
    <g transform="translate(53 55)">
      <path d={round(43, 3)} fill={SHADOW} transform="translate(2.4 4)" />
      <path d={round(43, 3)} fill="#cdb079" />
      <path d={round(41, 3)} fill="#efdcaa" transform="translate(-1 -1.4)" />
      <path d={round(30, 5)} fill="#f8ebc6" transform="translate(-5 -6)" />
      <Grains count={330} radius={40} length={0.6} width={2} colours={["#cfb077", "#e6cf98", "#f6e7bd", "#fffaea"]} seed={4} />
      <Grains count={22} radius={36} length={0.1} width={2} colours={["#3f230f"]} seed={8} />
      {lay([[-22, -8, 20, 0.5], [12, -24, 50, 0.5], [20, 10, 10, 0.5], [-10, 24, 70, 0.5], [-2, -10, 35, 0.45]], (p) => (
        <Dice tones={CARROT} {...p} />
      ))}
      {lay([[-14, -24], [24, -8], [4, 14], [-26, 10], [12, 28], [6, -14]], Pea)}
      {lay([[-8, 6, 10, 1.2], [14, -2, 80, 1.2], [-4, -30, -20, 1.2]], Cashew)}
      {lay([[-18, 0, 60], [2, 1, -30], [6, 22, 100]], CurryLeaf)}
    </g>
    <Chutney x={98} y={98} r={17} />
  </>
);
