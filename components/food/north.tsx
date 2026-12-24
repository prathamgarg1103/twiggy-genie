import { blob, brush, round } from "./draw";
import { Bowl, Coriander, Cut, Grains, lay, SHADOW, type Place } from "./parts";
import { Butter, Chilli, Curd, CARROT, Dice, OnionRing, Pea, Sambar, Lemon, CAPSICUM } from "./pieces";

/** Bread that puffed up in hot oil: a smooth golden balloon with blisters. */
const Puffed = ({ x, y, size = 1 }: Place) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <path d={round(30, 3)} fill={SHADOW} transform="translate(2.4 4)" />
    <path d={round(30, 3)} fill="#a9611a" />
    <path d={round(28.8, 3)} fill="#fbd890" transform="translate(-.8 -1.1)" />
    <path d={round(27.4, 3)} fill="#e6a849" />
    <path d={round(20, 6)} fill="#f2c069" transform="translate(-4 -5)" />
    <path d={brush([[-21, 0], [-19, -10], [-11, -18], [0, -21]], 5)} fill="#fff0c4" />
    <path d={blob([[8, 10], [14, 7], [18, 11], [13, 16], [8, 15]])} fill="#cf8a30" />
    <path d={blob([[-12, 14], [-6, 12], [-3, 17], [-8, 20]])} fill="#cf8a30" />
    <path d={blob([[13, -9], [18, -8], [19, -3], [14, -4]])} fill="#cf8a30" />
    <path d="M2 2h.1M-6 6h.1M8 -4h.1M4 18h.1M20 4h.1" stroke="#bd7522" strokeWidth="2.4" strokeLinecap="round" />
  </g>
);

export const choleBhature = (
  <>
    <Puffed x={80} y={38} size={1.02} />
    <Puffed x={38} y={47} size={1.1} />
    <Bowl x={77} y={81} r={30} food={["#40180a", "#7d3a16"]}>
      {lay(
        [[-14, -8], [-4, -15], [8, -13], [16, -4], [-17, 4], [-6, -3], [5, -2], [13, 8], [-8, 9], [2, 9], [-3, 18], [9, 17]],
        (p) => <Pea tones={["#7a3f14", "#d39a50", "#f6d79a"]} {...p} size={1.75} />,
      )}
      <Chilli green x={2} y={3} turn={-24} size={0.8} />
      <Coriander x={-10} y={0} turn={30} size={0.9} />
    </Bowl>
    {lay([[27, 98, 0, 1.1], [38, 103, 0, 0.8]], OnionRing)}
  </>
);

/** Flat bread off the griddle, with brown spots where it touched the iron. */
export const alooParatha = (
  <>
    <g transform="translate(51 53)">
      <path d={round(45, 3)} fill={SHADOW} transform="translate(2 3.4)" />
      <path d={round(45, 3)} fill="#a8692a" />
      <path d={round(43.8, 3)} fill="#fbe3ab" transform="translate(-.6 -.8)" />
      <path d={round(42.4, 3)} fill="#e8bd74" />
      <path d={round(31, 6)} fill="#f0cb87" transform="translate(-4 -5)" />
      {lay(
        [[-24, -16, 10, 1.2], [-4, -31, 60, 0.9], [20, -22, 100, 1.2], [31, 3, 30, 1], [16, 24, 70, 1.3], [-12, 29, 0, 1.1], [-31, 10, 50, 1.1], [-13, 6, 20, 0.8], [16, 2, 0, 0.7]],
        ({ x, y, turn, size }) => (
          <g transform={`translate(${x} ${y}) rotate(${turn}) scale(${size})`}>
            <path d={blob([[-7, -2], [-2, -5], [5, -3], [7, 2], [1, 5], [-6, 3]])} fill="#cd8a3a" />
            <path d={blob([[-4, -1], [0, -3], [4, 0], [1, 3], [-3, 2]])} fill="#8f4d18" />
          </g>
        ),
      )}
      <Grains count={34} radius={39} length={2.4} width={1.6} colours={["#4d8a2c", "#78ab42"]} seed={6} />
      <path d={round(12, 4)} fill="#f7d571" transform="translate(-2 -9)" />
      <Butter x={-3} y={-10} turn={14} size={1.15} />
    </g>
    <Curd x={97} y={95} r={19} />
    <Chilli x={52} y={108} turn={6} />
  </>
);

const FISH = blob([
  [-46, 3], [-38, -9], [-20, -22], [-2, -26], [14, -18], [27, -6], [38, -19], [47, -22], [42, -2],
  [47, 19], [38, 16], [27, 5], [14, 17], [-2, 25], [-20, 22], [-38, 13],
]);

/** A whole pomfret, rubbed with red masala and fried. */
export const fishFry = (
  <>
    {lay([[27, 27, 0, 1.2], [41, 21, 0, 0.9], [93, 95, 0, 1.1]], OnionRing)}
    <g transform="translate(60 59) rotate(-20) scale(1.12)">
      <path d={FISH} fill={SHADOW} transform="translate(1 4)" />
      <path d={FISH} fill="#5e1a08" />
      <path d={FISH} fill="#f0924c" transform="translate(-.6 -1) scale(.96)" />
      <path d={FISH} fill="#c9521f" transform="scale(.925)" />
      <path d={blob([[-30, -8], [-14, -17], [4, -18], [16, -9], [2, -8], [-16, -5]])} fill="#e0702f" />
      <Grains count={90} radius={21} length={1.6} width={1.6} colours={["#7d230a", "#a43a12", "#f0924c", "#f8b878"]} seed={6} />
      <path d={brush([[-28, -11], [-25, 0], [-28, 13]], 3)} fill="#7d230a" />
      {lay([[-12, 1, 12], [0, 0, 12], [12, 0, 12]], ({ x, y, turn }) => (
        <g transform={`translate(${x} ${y}) rotate(${turn})`}>
          <path d={brush([[-1, -13], [1, 0], [-1, 13]], 4.4)} fill="#5e1a08" />
          <path d={brush([[-1.6, -10], [0.4, 0], [-1.6, 10]], 1.8)} fill="#fbe6c4" />
        </g>
      ))}
      <path d="M32 -8L42 -17M33 -2L41 -4M32 4L42 13" stroke="#7d230a" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="-36" cy="-1" r="3.4" fill="#fbe6c4" />
      <circle cx="-36" cy="-1" r="1.8" fill="#2a0c04" />
    </g>
    <Lemon x={27} y={97} turn={16} size={1.25} />
    <Coriander x={75} y={101} turn={30} size={1.2} />
    <Coriander x={85} y={106} turn={-30} size={0.9} />
  </>
);

const LEAF = blob([[4, 60], [12, 32], [36, 15], [66, 11], [96, 19], [112, 42], [116, 60], [112, 78], [96, 101], [66, 109], [36, 105], [12, 88]]);

/** Rice, papad and four small bowls on a banana leaf, the way it is served along the coast. */
export const vegThali = (
  <>
    <path d={LEAF} fill={SHADOW} transform="translate(1.4 3)" />
    <path d={LEAF} fill="#1f6a2c" />
    <path d={LEAF} fill="#46993c" transform="translate(1.2 .6) scale(.975)" />
    <path
      d="M20 58L30 24M36 58L48 18M52 58L66 15M68 58L84 18M84 58L99 26M20 62L30 96M36 62L48 102M52 62L66 105M68 62L84 102M84 62L99 94"
      stroke="#2f7f33"
      strokeWidth="1.4"
    />
    <path d="M5 60H114" stroke="#b9dd80" strokeWidth="2.4" />
    <g transform="translate(47 74)">
      <path d={round(23, 3)} fill={SHADOW} transform="translate(1.6 2.6)" />
      <path d={round(22, 3)} fill="#d3bf92" />
      <Grains count={110} radius={21} length={5} width={2.2} colours={["#d9c79c", "#efe3c4", "#fbf5e4", "#fffdf6"]} seed={4} />
    </g>
    <Cut d={round(17, 5)} tones={["#b98230", "#f3d38a", "#fff0c2"]} x={87} y={79} />
    <g transform="translate(87 79)">
      <Grains count={26} radius={14} length={0.6} width={2} colours={["#c9933c", "#dcae58", "#fff3cc"]} seed={7} />
    </g>
    <Sambar x={28} y={40} r={14.5} />
    <Bowl x={57} y={31} r={14.5} food={["#a8790c", "#efc136"]}>
      <Grains count={20} radius={8} length={0.6} width={2} colours={["#d59d1c", "#fbdc72"]} seed={3} />
      <Coriander x={0} y={0} turn={20} size={0.7} />
    </Bowl>
    <Bowl x={86} y={41} r={14.5} food={["#3b5c1a", "#6f9a34"]}>
      {lay([[-4, -4, 20, 0.5], [4, 3, 50, 0.5]], (p) => <Dice tones={CARROT} {...p} />)}
      {lay([[4, -5, 20, 0.5], [-4, 4, 50, 0.5]], (p) => <Dice tones={CAPSICUM} {...p} />)}
    </Bowl>
    <Curd x={67} y={94} r={11.5} />
    <g transform="translate(20 76)">
      <Grains count={16} radius={5} length={1.4} width={3} colours={["#8c1b0c", "#c0331a", "#e8702c"]} seed={8} />
    </g>
  </>
);
