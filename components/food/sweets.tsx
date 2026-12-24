import { blob, brush, curve, round, scatter } from "./draw";
import { Bowl, Cut, Grains, lay, SHADOW, type Place, type Tones } from "./parts";
import { Dice, Pea, Peanut } from "./pieces";
import { POMEGRANATE } from "./street";

const PISTACHIO = ["#4f7a22", "#86b03c", "#b9d668"];

const Jamun = ({ x, y }: Place) => (
  <g transform={`translate(${x} ${y})`}>
    <circle cx="2" cy="3" r="14.4" fill={SHADOW} />
    <path d={round(14.4, 3)} fill="#4f1f0c" />
    <path d={round(13, 3)} fill="#7e3514" transform="translate(-1 -1.4)" />
    <path d={round(9, 6)} fill="#a5501f" transform="translate(-2.6 -3.4)" />
    <path d={brush([[-9, -3], [-7.5, -7], [-3, -9.6]], 3.4)} fill="#f8d9a6" />
  </g>
);

export const gulabJamun = (
  <Bowl r={45} food={["#a85c10", "#dc9331"]}>
    <path d={blob([[-28, 8], [-20, 24], [-2, 33], [16, 29], [4, 24], [-14, 16]])} fill="#eeb04e" />
    <path d={blob([[8, -32], [22, -25], [31, -10], [32, 4], [24, -10], [16, -22]])} fill="#eeb04e" />
    {lay([[-14, -14], [16, -8], [-3, 16]], Jamun)}
    <Grains count={18} radius={26} length={3} width={1.8} colours={PISTACHIO} seed={7} />
  </Bowl>
);

const Disc = ({ x, y }: Place) => (
  <g transform={`translate(${x} ${y})`}>
    <path d={round(14.6, 3)} fill="#d9ae4c" transform="translate(1.4 2.2)" />
    <path d={round(14.6, 3)} fill="#eac66c" />
    <path d={round(13.6, 3)} fill="#fffbe8" transform="translate(-.6 -.8)" />
    <path d={round(12, 5)} fill="#fdeeb4" transform="translate(.4 .5)" />
    <Grains count={9} radius={6} length={3.4} width={2} colours={PISTACHIO} seed={5} />
    <path d="M-7 4q3 -3 5 0M4 -7q3 1 3 4M2 7l5 -2" stroke="#d1480f" strokeWidth="1.2" strokeLinecap="round" fill="none" />
  </g>
);

/** Flat cheese dumplings in saffron milk. */
export const rasmalai = (
  <Bowl r={45} food={["#dfb75a", "#fbe6a0"]}>
    <path d={blob([[-30, 6], [-22, 24], [-4, 33], [14, 30], [0, 25], [-18, 16]])} fill="#fff3c4" />
    {lay([[-14, -15], [17, -7], [-4, 17]], Disc)}
    <path
      d="M-30 -2q3 -4 6 -1M22 18q4 0 5 4M2 -30q4 1 4 5M-26 20q4 1 5 5M14 28l5 -3M1 -1q3 2 2 5"
      stroke="#d1480f"
      strokeWidth="1.3"
      strokeLinecap="round"
      fill="none"
    />
    <Grains count={14} radius={33} length={2.6} width={1.7} colours={PISTACHIO} seed={12} />
  </Bowl>
);

const APPLE: Tones = ["#b3202a", "#fdf0c8", "#fffbe6"];
const MANGO: Tones = ["#cf7404", "#fba91c", "#ffd878"];
const GRAPE: Tones = ["#55851f", "#a3cc4e", "#e4f3ae"];

const Banana = (place: Place) => (
  <>
    <Cut d={round(8, 4)} tones={["#d3a83c", "#fff3c9", "#fffbe8"]} {...place} />
    <path d="M0 -2.4v.1M-2 1.4h.1M2.2 1.2h.1" transform={`translate(${place.x} ${place.y})`} stroke="#a8803c" strokeWidth="1.5" strokeLinecap="round" />
  </>
);

export const fruitCustard = (
  <Bowl r={45} food={["#d99a1c", "#f9d25a"]}>
    <path d={blob([[-30, 6], [-22, 24], [-4, 33], [14, 30], [0, 25], [-18, 16]])} fill="#fde38a" />
    {lay([[-17, -18], [21, 8, 0, 1.05], [-9, 22, 0, 0.95]], Banana)}
    {lay([[5, -25, 20, 0.95], [-26, 3, 60, 0.95], [11, 24, 10, 0.95]], (p) => <Dice tones={APPLE} {...p} />)}
    {lay([[22, -14, 30, 0.95], [-7, 4, 10, 0.95], [-26, 16, 50, 0.8]], (p) => <Dice tones={MANGO} {...p} />)}
    {lay([[7, -8, 0, 2.3], [-5, -30, 0, 2], [26, 22, 0, 2]], (p) => <Pea tones={GRAPE} {...p} />)}
    {lay([[-5, -13], [13, 0], [2, 13], [-17, 9], [15, -23], [31, -3], [-29, -10], [0, 32], [6, 3]], (p) => (
      <Pea tones={POMEGRANATE} {...p} size={1.35} />
    ))}
  </Bowl>
);

const SLAB = blob([
  [-19.2, -15], [-15, -19.2], [0, -19.6], [15, -19], [19, -15], [19.6, 0], [19, 15], [15, 19.4], [0, 19], [-15, 19.4], [-19.4, 15], [-19, 0],
]);

/** Whole peanuts set in jaggery, cut into squares. */
const Brittle = ({ x, y, turn = 0 }: Place) => (
  <>
    <Cut d={SLAB} tones={["#7a3a08", "#c9781c", "#f7c768"]} x={x} y={y} turn={turn} size={1.1} />
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d={brush([[-16, 10], [-4, 4], [6, 8], [16, 2]], 6)} fill="#e39a34" />
      {lay(scatter(24, 19, x).map(([px, py], i) => [px, py, i * 67, 1.12]), Peanut)}
    </g>
  </>
);

export const peanutChikki = (
  <>
    {lay([[35, 37, -6], [82, 33, 8], [38, 84, 5]], Brittle)}
    <Brittle x={83} y={80} turn={-14} />
    {lay([[60, 109, 20, 1.2], [109, 56, 70, 1.2], [107, 107, 110, 1.2]], Peanut)}
  </>
);

const Brownie = ({ x, y, turn = 0 }: Place) => (
  <>
    <Cut d={SLAB} tones={["#1f0c06", "#54281a", "#94583c"]} x={x} y={y} turn={turn} size={1.4} />
    <g transform={`translate(${x} ${y}) rotate(${turn})`}>
      <path d={blob([[-20, -14], [-6, -20], [12, -18], [20, -8], [10, 2], [-8, 4], [-20, 0]])} fill="#6b3623" />
      <path
        d={`${curve([[-22, -4], [-12, -8], [-4, -3], [6, -9], [20, -6]])}${curve([[-8, 22], [-4, 12], [6, 10], [10, 2], [21, 6]])}${curve([[-4, -3], [-8, 8], [-20, 12]])}`}
        stroke="#2c120a"
        strokeWidth="1.5"
        fill="none"
      />
    </g>
  </>
);

/** Two squares with a crackled top, walnuts and a scoop of vanilla. */
export const chocolateBrownie = (
  <>
    <Brownie x={76} y={39} turn={12} />
    <Brownie x={43} y={74} turn={-9} />
    {lay([[88, 28, 20, 1.5], [70, 50, 80, 1.5], [30, 88, 50, 1.5], [54, 92, 10, 1.5], [27, 62, 100, 1.5]], (p) => (
      <Dice tones={["#7a4414", "#cd9350", "#f3cb90"]} {...p} size={0.7} />
    ))}
    <g transform="translate(85 85)">
      <path d={round(22, 3)} fill={SHADOW} transform="translate(2 3.4)" />
      <path d={round(22, 3)} fill="#dcc48a" />
      <path d={round(20.6, 3)} fill="#fdf3d4" transform="translate(-.8 -1)" />
      <path d={round(12, 6)} fill="#fffcf0" transform="translate(-5 -6)" />
      <path
        d={blob([[-14, -8], [-6, -14], [6, -14], [14, -7], [13, 2], [15, 11], [10, 12], [7, 4], [3, 6], [1, 15], [-4, 15], [-5, 5], [-10, 3], [-13, 8], [-16, 4]])}
        fill="#3b160b"
      />
      <path d={brush([[-10, -5], [-5, -10], [3, -10.6]], 2.6)} fill="#94583c" />
    </g>
  </>
);
