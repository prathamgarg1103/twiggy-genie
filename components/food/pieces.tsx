import { blob, brush, round } from "./draw";
import { Bowl, CurryLeaf, Cut, Grains, SHADOW, type Place, type Tones } from "./parts";

/** The things that lie in a gravy, on rice or beside a dish. Each is drawn once, about 16 units wide. */

const CUBE = blob([[-6.4, -5], [-5, -6], [5, -6.4], [6.4, -5], [6, 5.2], [4.8, 6.2], [-5.2, 6], [-6.2, 4.6]]);
const TIKKA = blob([
  [-8, -3], [-6, -6], [-1, -6.8], [4, -5.4], [7.6, -5], [8.4, 0], [6.6, 4.6], [2, 5.4], [-2, 7], [-6.6, 5], [-8.4, 1],
]);

const at = ({ x, y, turn = 0, size = 1 }: Place) => `translate(${x} ${y}) rotate(${turn}) scale(${size})`;

export const FRESH: Tones = ["#d3ab74", "#fbeed3", "#fffdf6"];
export const GLAZED: Tones = ["#8f2c0e", "#e58a3c", "#fbc27c"];

export function Paneer({ tones = FRESH, charred = false, ...place }: Place & { tones?: Tones; charred?: boolean }) {
  return (
    <>
      <Cut d={CUBE} tones={tones} {...place} />
      {charred && (
        <g transform={at(place)} fill="#5a2009">
          <path d={brush([[-5, -3], [0, -3.8], [5, -3]], 2.2)} />
          <path d={brush([[-5, 2.4], [0, 1.8], [5, 2.6]], 2.2)} />
        </g>
      )}
    </>
  );
}

export const Butter = (place: Place) => <Cut d={CUBE} tones={["#d79b1c", "#fbd95c", "#fff2ae"]} {...place} />;

export function Chicken({ tones = ["#7d2a10", "#cf5b28", "#f2955a"], ...place }: Place & { tones?: Tones }) {
  return (
    <>
      <Cut d={TIKKA} tones={tones} {...place} />
      <g transform={at(place)}>
        <path d={blob([[-7.4, -2], [-6, -5.2], [-2.4, -5.8], [-4, -3.4]])} fill="#54180a" />
        <path d={blob([[3, 5], [6.4, 3.4], [7.6, 0], [5, 1.6]])} fill="#54180a" />
        <path d={brush([[-3, 1.6], [0, 0.4], [3, 0.6]], 1.6)} fill={tones[0]} />
        <path d={brush([[-1, -3], [2, -3.4], [5, -2.6]], 1.3)} fill={tones[2]} />
      </g>
    </>
  );
}

const LEG = blob([
  [-15, -3], [-9, -10], [1, -10], [9, -4], [17, -2.4], [17, 2.4], [9, 4.4], [1, 10], [-9, 10], [-15, 4],
]);

export function Drumstick(place: Place) {
  return (
    <>
      <g transform={at(place)} strokeLinecap="round">
        <path d="M14 0H25" stroke="#cdb68c" strokeWidth="5" />
        <path d="M14 -.6H25" stroke="#fbf1da" strokeWidth="3.4" />
        <path d="M26 -2.4v.1M26 2.2v.1" stroke="#fbf1da" strokeWidth="5" />
      </g>
      <Cut d={LEG} tones={["#6b230c", "#b9521f", "#ee9a55"]} {...place} />
      <g transform={at(place)}>
        <path d={brush([[-9, 5], [-2, 6.6], [6, 3]], 3)} fill="#7d2c10" />
        <path d={brush([[-10, -4], [-4, -6.6], [4, -4.6]], 2.6)} fill="#e58c48" />
        <path d={brush([[-5, 1], [0, -0.4], [6, 0]], 1.8)} fill="#7d2c10" />
      </g>
    </>
  );
}

/** Lamb on the bone: the ring of the bone is what tells it from chicken. */
export function Lamb(place: Place) {
  return (
    <>
      <Cut d={TIKKA} tones={["#35100a", "#7a3118", "#b8653a"]} {...place} />
      <g transform={at(place)}>
        <path d={brush([[-6, 3], [-3, 4.4], [1, 3.6]], 1.6)} fill="#4a170c" />
        <path d={brush([[-6, -1], [-4, -3.6], [-1, -4.4]], 1.5)} fill="#a9583a" />
        <circle cx="3" cy="-.4" r="3.2" fill="#f6e7c8" />
        <circle cx="3.2" cy="-.2" r="1.6" fill="#8c4a2c" />
      </g>
    </>
  );
}

const PRAWN = blob([
  [5, -9], [-2, -9.6], [-8.4, -5], [-9, 3], [-4, 9], [3, 9.6], [6, 7], [2, 5], [-1.4, 1], [0, -2.6], [6, -3.4], [8.4, -6.4],
]);

export function Prawn(place: Place) {
  return (
    <>
      <path d="M4 8L10.6 5.6L9.4 8.4L10.8 11.6Z" transform={at(place)} fill="#dd5227" />
      <Cut d={PRAWN} tones={["#c4451c", "#f58a55", "#ffd0ab"]} {...place} />
      <path
        d="M-1.6 -8.6L0 -3.4M-7 -5.4L-1.8 -1.4M-8.2 1.4L-2 1M-5.2 7L-.6 3.6M1 8.8L2 5.8"
        transform={at(place)}
        stroke="#fde0c6"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </>
  );
}

export function Egg(place: Place) {
  return (
    <>
      <Cut d={round(11, 4)} tones={["#cfc3a6", "#fffdf5", "#ffffff"]} {...place} />
      <g transform={at(place)}>
        <path d={round(6.2, 6)} fill="#d98a12" />
        <path d={round(5.4, 6)} fill="#f8b52c" transform="translate(-.4 -.5)" />
        <path d={brush([[-4, 0], [-3, -3], [0, -4]], 1.6)} fill="#fde08a" />
      </g>
    </>
  );
}

/** A small square of vegetable or fruit. The colour says which. */
export const Dice = ({ tones, ...place }: Place & { tones: Tones }) => <Cut d={CUBE} tones={tones} {...place} />;
export const CAPSICUM: Tones = ["#1d5a22", "#3f9438", "#93cc63"];
export const PEPPER: Tones = ["#86140e", "#d5321f", "#f9785a"];
export const ONION: Tones = ["#9c4a78", "#ecc4d8", "#fdeef5"];
export const CARROT: Tones = ["#b04c0c", "#f08326", "#ffb86b"];

const BEAN = blob([[-5, -1.5], [0, -2], [5, -1.5], [5, 1.5], [0, 2], [-5, 1.5]]);
export const Bean = (place: Place) => <Cut d={BEAN} tones={CAPSICUM} {...place} />;

const PEANUT = blob([[-4, 0], [-2, -2.8], [2, -2.6], [4.2, 0], [2, 2.6], [-2, 2.8]]);
export const Peanut = (place: Place) => <Cut d={PEANUT} tones={["#a96a2a", "#e9bd7c", "#fbe3b4"]} {...place} />;

const CASHEW = brush([[-5, 3], [-4, -2], [1, -3.6], [5, 0]], 6);
export const Cashew = (place: Place) => <Cut d={CASHEW} tones={["#c08a45", "#f3d59d", "#fff0cd"]} {...place} />;

/** A pea, and in other colours a chickpea, a pomegranate seed or a grape. */
export const Pea = ({ x, y, size = 1, tones = ["#3f7f25", "#7fbb3f", "#c9e88f"] }: Place & { tones?: Tones }) => (
  <g transform={`translate(${x} ${y}) scale(${size})`}>
    <circle cx=".9" cy="1.3" r="2.7" fill={SHADOW} />
    <circle r="2.7" fill={tones[0]} />
    <circle cx="-.3" cy="-.4" r="2.1" fill={tones[1]} />
    <circle cx="-.9" cy="-1" r=".7" fill={tones[2]} />
  </g>
);

export const SpringOnion = ({ x, y }: Place) => (
  <g transform={`translate(${x} ${y})`} fill="none">
    <circle cx=".7" cy="1" r="2.3" stroke={SHADOW} strokeWidth="1.6" />
    <circle r="2.3" stroke="#3f9438" strokeWidth="1.6" />
    <circle cx="-.2" cy="-.2" r="1.7" stroke="#c6e59a" strokeWidth=".7" />
  </g>
);

export const OnionRing = ({ x, y, size = 1 }: Place) => (
  <g transform={`translate(${x} ${y}) scale(${size})`} fill="none">
    <ellipse cx="1" cy="1.5" rx="7.4" ry="6.6" stroke={SHADOW} strokeWidth="2.4" />
    <ellipse rx="7.4" ry="6.6" stroke="#a8447c" strokeWidth="2.4" />
    <ellipse cx="-.1" cy="-.1" rx="6.8" ry="6" stroke="#f7dce9" strokeWidth="1.5" />
  </g>
);

/** A whole chilli, dried red or fresh green. */
export function Chilli({ green = false, ...place }: Place & { green?: boolean }) {
  const [dark, light, stem] = green ? ["#2c7a2c", "#8dc85c", "#5b8f35"] : ["#9b130c", "#ec5a40", "#5d7a2c"];
  const body = brush([[-10, 2], [-5, -1.4], [1, -2], [7, 0.6], [10, 3.6]], 5.4);
  return (
    <g transform={at(place)}>
      <path d={body} fill={SHADOW} transform="translate(1 1.8)" />
      <path d={body} fill={dark} />
      <path d={brush([[-7, 0.2], [-2, -2.4], [4, -1.6]], 1.5)} fill={light} />
      <path d="M-9.4 1.8L-13 2.6" stroke={stem} strokeWidth="1.8" strokeLinecap="round" />
    </g>
  );
}

export function Lemon(place: Place) {
  return (
    <>
      <Cut d="M-12 -4A12 12 0 0 0 12 -4Q0 -7 -12 -4Z" tones={["#c98f06", "#f6cb2d", "#fdeb8c"]} {...place} />
      <g transform={at(place)}>
        <path d="M-9.4 -3.4A9.6 9.6 0 0 0 9.4 -3.4Q0 -5.4 -9.4 -3.4Z" fill="#fff6c4" />
        <path
          d="M-8 -2.8Q-7.4 1.4 -4.4 3.6L-1.2 -3.4ZM8 -2.8Q7.4 1.4 4.4 3.6L1.2 -3.4ZM0 -2.6L-3.2 4.2Q0 5.6 3.2 4.2Z"
          fill="#f7d94c"
        />
      </g>
    </>
  );
}

export const Tomato = (place: Place) => (
  <>
    <Cut d={round(7.4, 5)} tones={["#8f170d", "#dd3a22", "#ff8a6a"]} {...place} />
    <path
      d="M0 -1.4L-2.6 -4.8Q0 -6 2.6 -4.8ZM1.2 .7L5.4 .2Q4.8 3.4 2.8 4.8ZM-1.2 .7L-5.4 .2Q-4.8 3.4 -2.8 4.8Z"
      transform={at(place)}
      fill="#f58a62"
    />
  </>
);

export const Cucumber = (place: Place) => (
  <>
    <Cut d={round(8, 2)} tones={["#2c6b2a", "#d9edae", "#5a9c40"]} {...place} />
    <path
      d="M0 -3.6v1.6M3.2 -1.6l-1.5 .8M3 2l-1.4 -.9M0 3.6v-1.6M-3.2 1.8l1.5 -.8M-3 -2l1.4 .9"
      transform={at(place)}
      stroke="#9cc46c"
      strokeWidth="1.2"
      strokeLinecap="round"
    />
  </>
);

type Katori = { x: number; y: number; r: number };

/** Coconut chutney with mustard seeds. */
export const Chutney = ({ x, y, r }: Katori) => (
  <Bowl x={x} y={y} r={r} food={["#ddd3b4", "#fbf6e6"]}>
    <Grains count={26} radius={r - 6} length={1.4} width={1.1} colours={["#e6dcc0", "#efe6cd", "#fff"]} seed={7} />
    <Grains count={8} radius={r - 9} length={0.1} width={1.5} colours={["#3f230f"]} seed={2} />
    <CurryLeaf x={1.5} y={-0.5} turn={55} size={0.72} />
  </Bowl>
);

export const Sambar = ({ x, y, r }: Katori) => (
  <Bowl x={x} y={y} r={r} food={["#8f3f10", "#c96a1f"]}>
    <path d={brush([[r - 6, 1], [r - 8, 6], [2, r - 6]], 1.8)} fill="#ea9646" />
    <Grains count={16} radius={r - 7} length={0.4} width={2} colours={["#a24c14", "#e08a35", "#f0aa52"]} seed={5} />
    <path d="M-5 -3l5 3" stroke="#5d8a36" strokeWidth="3" strokeLinecap="round" />
    <path d="M3 4l3 -2.4" stroke="#e8662a" strokeWidth="3.2" strokeLinecap="round" />
    <CurryLeaf x={3.5} y={-4} turn={-60} size={0.55} />
  </Bowl>
);

export const Curd = ({ x, y, r }: Katori) => (
  <Bowl x={x} y={y} r={r} food={["#d5d8d0", "#fdfdf8"]}>
    <path d={brush([[9 - r, 2], [-4, 9 - r], [r - 10, -4]], 2.4)} fill="#e6e8e0" />
    <Grains count={6} radius={r - 8} length={1.6} width={1.2} colours={["#80582e"]} seed={3} />
  </Bowl>
);
