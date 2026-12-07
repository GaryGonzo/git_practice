// Cartoon art for a recipe, drawn from its ingredients: a plate, bowl, board,
// tacos or a shake glass, with each food sketched in its own spot. Stands in
// until the player adds a real photo.

import type { ReactElement } from "react";
import type { Recipe } from "../lib/recipes";

type Kind =
  | "steak"
  | "chicken"
  | "ground"
  | "ground-light"
  | "salmon"
  | "whitefish"
  | "shrimp"
  | "egg"
  | "scramble"
  | "yogurt"
  | "tuna"
  | "deli"
  | "jerky"
  | "string-cheese"
  | "edamame"
  | "rice"
  | "cauli"
  | "quinoa"
  | "pasta"
  | "potato"
  | "sweet-potato"
  | "toast"
  | "bagel"
  | "oats"
  | "pancakes"
  | "porridge"
  | "beans"
  | "popcorn"
  | "rice-cakes"
  | "berries"
  | "banana"
  | "apple"
  | "orange"
  | "pineapple"
  | "cherries"
  | "broccoli"
  | "greens"
  | "sticks"
  | "zucchini"
  | "peppers"
  | "stirfry"
  | "tomato"
  | "cucumber"
  | "carrots"
  | "sauce"
  | "avocado"
  | "cheese"
  | "feta"
  | "dollop"
  | "lemon"
  | "pickles"
  | "drizzle";

const KIND: Record<string, Kind> = {
  sirloin: "steak",
  flank: "steak",
  filet: "steak",
  "tri-tip": "steak",
  brisket: "steak",
  "ny-strip": "steak",
  ribeye: "steak",
  "pork-tenderloin": "steak",
  "pork-chop": "steak",
  "chicken-breast": "chicken",
  "chicken-thigh-boneless": "chicken",
  "chicken-thigh-bone-in": "chicken",
  "roast-chicken": "chicken",
  "ground-beef-93": "ground",
  "ground-beef-96": "ground",
  "ground-beef-90": "ground",
  "ground-bison": "ground",
  "ground-turkey": "ground-light",
  "ground-turkey-99": "ground-light",
  "pork-shoulder": "ground-light",
  salmon: "salmon",
  cod: "whitefish",
  halibut: "whitefish",
  shrimp: "shrimp",
  scallops: "whitefish",
  eggs: "egg",
  "egg-whites": "scramble",
  "greek-yogurt": "yogurt",
  "greek-yogurt-nonfat": "yogurt",
  "cottage-cheese": "yogurt",
  "cottage-cheese-lowfat": "yogurt",
  tuna: "tuna",
  "turkey-deli": "deli",
  jerky: "jerky",
  "beef-stick": "jerky",
  "string-cheese": "string-cheese",
  edamame: "edamame",
  "white-rice": "rice",
  "cauliflower-rice": "cauli",
  quinoa: "quinoa",
  couscous: "quinoa",
  pasta: "pasta",
  orzo: "pasta",
  potato: "potato",
  "sweet-potato": "sweet-potato",
  sourdough: "toast",
  bagel: "bagel",
  oats: "oats",
  "pancake-mix": "pancakes",
  "cream-of-rice": "porridge",
  "black-beans": "beans",
  popcorn: "popcorn",
  "rice-cakes": "rice-cakes",
  berries: "berries",
  banana: "banana",
  apple: "apple",
  orange: "orange",
  pineapple: "pineapple",
  mango: "pineapple",
  cherries: "cherries",
  broccoli: "broccoli",
  "salad-greens": "greens",
  spinach: "greens",
  "green-beans": "sticks",
  asparagus: "sticks",
  zucchini: "zucchini",
  "peppers-onions": "peppers",
  "stir-fry-veg": "stirfry",
  tomatoes: "tomato",
  cucumber: "cucumber",
  carrots: "carrots",
  salsa: "sauce",
  pico: "sauce",
  marinara: "sauce",
  "crushed-tomatoes": "sauce",
  avocado: "avocado",
  cheddar: "cheese",
  mozzarella: "cheese",
  parmesan: "cheese",
  feta: "feta",
  cotija: "feta",
  tzatziki: "dollop",
  hummus: "dollop",
  lemon: "lemon",
  pickles: "pickles",
  honey: "drizzle",
  "maple-syrup": "drizzle",
};

// Small on-top garnishes; everything else gets a spot of its own on the plate.
const GARNISH = new Set<Kind>(["sauce", "avocado", "cheese", "feta", "dollop", "lemon", "pickles", "drizzle"]);

function rng(seed: string) {
  let a = 0;
  for (let i = 0; i < seed.length; i++) a = (Math.imul(a, 31) + seed.charCodeAt(i)) | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

type R = () => number;
const pick = <T,>(r: R, list: T[]) => list[Math.floor(r() * list.length)];
const scatter = (r: R, cx: number, cy: number, rad: number): [number, number] => {
  const t = r() * Math.PI * 2;
  const d = Math.sqrt(r()) * rad;
  return [cx + Math.cos(t) * d, cy + Math.sin(t) * d];
};
const blob = (r: R, cx: number, cy: number, rad: number, n = 9, jit = 0.25) => {
  const pts = Array.from({ length: n }, (_, k) => {
    const t = (k / n) * Math.PI * 2;
    const rr = rad * (1 - jit / 2 + r() * jit);
    return [cx + Math.cos(t) * rr, cy + Math.sin(t) * rr];
  });
  let d = `M${(pts[0][0] + pts[n - 1][0]) / 2},${(pts[0][1] + pts[n - 1][1]) / 2}`;
  for (let k = 0; k < n; k++) {
    const a = pts[k];
    const b = pts[(k + 1) % n];
    d += ` Q${a[0].toFixed(1)},${a[1].toFixed(1)} ${((a[0] + b[0]) / 2).toFixed(1)},${((a[1] + b[1]) / 2).toFixed(1)}`;
  }
  return d + "Z";
};

const OUT = "#3b2a1a";

/** One food, drawn to fill a circle of radius s around (x, y). */
function food(kind: Kind, x: number, y: number, s: number, r: R, key: string): ReactElement {
  const g = (children: ReactElement[]) => <g key={key}>{children}</g>;
  const many = (n: number, f: (i: number) => ReactElement) => Array.from({ length: n }, (_, i) => f(i));
  switch (kind) {
    case "steak":
      return g(
        many(4, (i) => {
          const ox = x - s * 0.55 + i * s * 0.36;
          return (
            <g key={i} transform={`rotate(-18 ${ox} ${y})`}>
              <ellipse cx={ox} cy={y} rx={s * 0.22} ry={s * 0.62} fill="#6b3a22" stroke={OUT} strokeWidth={2} />
              <ellipse cx={ox + s * 0.03} cy={y} rx={s * 0.13} ry={s * 0.5} fill="#c9746b" />
            </g>
          );
        }),
      );
    case "chicken":
      return g(
        many(4, (i) => {
          const ox = x - s * 0.55 + i * s * 0.36;
          return (
            <g key={i} transform={`rotate(-12 ${ox} ${y})`}>
              <ellipse cx={ox} cy={y} rx={s * 0.21} ry={s * 0.6} fill="#e9b867" stroke={OUT} strokeWidth={2} />
              <ellipse cx={ox} cy={y} rx={s * 0.13} ry={s * 0.48} fill="#f7e3c0" />
              <line x1={ox - s * 0.15} y1={y - s * 0.2} x2={ox + s * 0.15} y2={y - s * 0.32} stroke="#8a5a2b" strokeWidth={3} strokeLinecap="round" />
              <line x1={ox - s * 0.15} y1={y + s * 0.15} x2={ox + s * 0.15} y2={y + s * 0.03} stroke="#8a5a2b" strokeWidth={3} strokeLinecap="round" />
            </g>
          );
        }),
      );
    case "ground":
    case "ground-light":
    case "tuna":
    case "jerky": {
      const cols =
        kind === "ground"
          ? ["#6f3a22", "#7c4329", "#8a4b2f", "#5d301c"]
          : kind === "ground-light"
            ? ["#b98a5a", "#c99a68", "#a97a4c", "#d4a876"]
            : kind === "tuna"
              ? ["#d9b08c", "#e6c19e", "#c99f7a"]
              : ["#5a2e1a", "#6e3a22", "#4a2414"];
      if (kind === "jerky")
        return g(
          many(5, (i) => (
            <rect
              key={i}
              x={x - s * 0.6 + i * s * 0.24}
              y={y - s * 0.55 + (i % 2) * s * 0.1}
              width={s * 0.2}
              height={s * 0.95}
              rx={s * 0.05}
              fill={cols[i % 3]}
              stroke={OUT}
              strokeWidth={1.5}
              transform={`rotate(${-20 + i * 9} ${x} ${y})`}
            />
          )),
        );
      return g([
        <path key="b" d={blob(r, x, y, s * 0.85)} fill={cols[0]} stroke={OUT} strokeWidth={2} />,
        ...many(26, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.72);
          return <circle key={i} cx={px} cy={py} r={s * (0.07 + r() * 0.07)} fill={pick(r, cols)} />;
        }),
      ]);
    }
    case "salmon":
      return g([
        <path key="f" d={`M${x - s * 0.8},${y - s * 0.35} Q${x},${y - s * 0.7} ${x + s * 0.8},${y - s * 0.3} L${x + s * 0.7},${y + s * 0.4} Q${x},${y + s * 0.65} ${x - s * 0.75},${y + s * 0.35} Z`} fill="#f08a5d" stroke={OUT} strokeWidth={2} />,
        ...many(5, (i) => (
          <path key={i} d={`M${x - s * 0.55 + i * s * 0.28},${y - s * 0.42} q${s * 0.08},${s * 0.4} 0,${s * 0.85}`} stroke="#fbd0b5" strokeWidth={3} fill="none" />
        )),
        <path key="glaze" d={`M${x - s * 0.6},${y - s * 0.3} Q${x},${y - s * 0.55} ${x + s * 0.6},${y - s * 0.25}`} stroke="#b4541f" strokeWidth={4} fill="none" opacity={0.6} />,
      ]);
    case "whitefish":
      return g([
        <path key="f" d={blob(r, x, y, s * 0.75, 8, 0.2)} fill="#f6efe2" stroke={OUT} strokeWidth={2} />,
        <path key="c" d={blob(r, x - s * 0.05, y - s * 0.05, s * 0.6, 8, 0.2)} fill="#e7c48c" opacity={0.7} />,
        ...many(4, (i) => (
          <path key={i} d={`M${x - s * 0.4 + i * s * 0.25},${y - s * 0.4} q${s * 0.1},${s * 0.4} 0,${s * 0.8}`} stroke="#c99b5e" strokeWidth={2} fill="none" />
        )),
      ]);
    case "shrimp":
      return g(
        many(5, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          const rot = r() * 360;
          return (
            <g key={i} transform={`rotate(${rot} ${px} ${py})`}>
              <path d={`M${px - s * 0.25},${py} a${s * 0.25},${s * 0.25} 0 1,1 ${s * 0.4},${s * 0.15}`} stroke="#f08a6a" strokeWidth={s * 0.16} fill="none" strokeLinecap="round" />
              <path d={`M${px - s * 0.25},${py} a${s * 0.25},${s * 0.25} 0 1,1 ${s * 0.4},${s * 0.15}`} stroke="#ffd2c2" strokeWidth={s * 0.05} fill="none" strokeDasharray="4 6" />
            </g>
          );
        }),
      );
    case "egg":
      return g([
        <path key="w" d={blob(r, x, y, s * 0.75, 9, 0.35)} fill="#fffdf6" stroke={OUT} strokeWidth={2} />,
        <circle key="y" cx={x + s * 0.05} cy={y - s * 0.05} r={s * 0.3} fill="#f6b41a" stroke="#d08c0a" strokeWidth={2} />,
        <circle key="h" cx={x - s * 0.04} cy={y - s * 0.15} r={s * 0.09} fill="#fde08a" />,
      ]);
    case "scramble":
      return g(
        many(9, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.6);
          return <path key={i} d={blob(r, px, py, s * 0.26, 7, 0.5)} fill={i % 3 ? "#fff6dc" : "#fde9a8"} stroke="#e2cf96" strokeWidth={1.5} />;
        }),
      );
    case "yogurt":
    case "porridge":
      return g([
        <circle key="bw" cx={x} cy={y} r={s * 0.85} fill="#ffffff" stroke={OUT} strokeWidth={2.5} />,
        <circle key="in" cx={x} cy={y} r={s * 0.7} fill={kind === "porridge" ? "#f4ead6" : "#fbfaf6"} />,
        <path key="sw" d={`M${x - s * 0.35},${y + s * 0.1} q${s * 0.35},${-s * 0.35} ${s * 0.7},0`} stroke="#e6ddc9" strokeWidth={3} fill="none" />,
      ]);
    case "deli":
      return g(
        many(4, (i) => (
          <path
            key={i}
            d={blob(r, x - s * 0.3 + (i % 2) * s * 0.5, y - s * 0.25 + Math.floor(i / 2) * s * 0.5, s * 0.36, 8, 0.2)}
            fill={i % 2 ? "#f2c2b5" : "#ebb0a1"}
            stroke={OUT}
            strokeWidth={1.5}
          />
        )),
      );
    case "string-cheese":
      return g(
        many(2, (i) => (
          <rect key={i} x={x - s * 0.7} y={y - s * 0.3 + i * s * 0.35} width={s * 1.4} height={s * 0.26} rx={s * 0.13} fill="#fdf8ea" stroke={OUT} strokeWidth={1.5} />
        )),
      );
    case "edamame":
      return g(
        many(6, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          return (
            <g key={i} transform={`rotate(${r() * 180} ${px} ${py})`}>
              <ellipse cx={px} cy={py} rx={s * 0.34} ry={s * 0.13} fill="#7fb34a" stroke="#4f7d27" strokeWidth={1.5} />
              <circle cx={px - s * 0.14} cy={py} r={s * 0.07} fill="#a8d46d" />
              <circle cx={px + s * 0.03} cy={py} r={s * 0.07} fill="#a8d46d" />
              <circle cx={px + s * 0.18} cy={py} r={s * 0.06} fill="#a8d46d" />
            </g>
          );
        }),
      );
    case "rice":
    case "cauli":
    case "quinoa":
      return g([
        <path key="m" d={blob(r, x, y, s * 0.82)} fill={kind === "quinoa" ? "#e6d3a8" : "#fbf8f0"} stroke="#d9cfb8" strokeWidth={2} />,
        ...many(46, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.72);
          return kind === "quinoa" ? (
            <circle key={i} cx={px} cy={py} r={2.2} fill={pick(r, ["#cdb27c", "#e9d9b1", "#b8935a"])} />
          ) : (
            <ellipse key={i} cx={px} cy={py} rx={4} ry={1.7} transform={`rotate(${r() * 180} ${px} ${py})`} fill={kind === "cauli" ? "#efeadb" : "#ffffff"} stroke="#e2dac6" strokeWidth={0.6} />
          );
        }),
      ]);
    case "pasta":
      return g([
        <path key="m" d={blob(r, x, y, s * 0.8)} fill="#f4d88b" stroke="#d6b660" strokeWidth={2} />,
        ...many(10, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          return <path key={i} d={`M${px - s * 0.25},${py} q${s * 0.12},${-s * 0.2} ${s * 0.25},0 t${s * 0.25},0`} stroke="#e8c463" strokeWidth={4} fill="none" strokeLinecap="round" />;
        }),
      ]);
    case "potato":
    case "sweet-potato":
      return g(
        many(6, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.5);
          return (
            <g key={i} transform={`rotate(${r() * 180} ${px} ${py})`}>
              <path d={`M${px - s * 0.3},${py + s * 0.12} L${px},${py - s * 0.18} L${px + s * 0.3},${py + s * 0.12} Z`} fill={kind === "potato" ? "#e8b557" : "#e9823a"} stroke={OUT} strokeWidth={1.5} strokeLinejoin="round" />
              <path d={`M${px - s * 0.22},${py + s * 0.08} L${px},${py - s * 0.1} L${px + s * 0.22},${py + s * 0.08} Z`} fill={kind === "potato" ? "#f7dc93" : "#f6a764"} />
            </g>
          );
        }),
      );
    case "toast":
      return g([
        <path key="c" d={`M${x - s * 0.62},${y + s * 0.6} L${x - s * 0.62},${y - s * 0.2} Q${x - s * 0.7},${y - s * 0.75} ${x},${y - s * 0.72} Q${x + s * 0.7},${y - s * 0.75} ${x + s * 0.62},${y - s * 0.2} L${x + s * 0.62},${y + s * 0.6} Z`} fill="#b87a3d" stroke={OUT} strokeWidth={2} />,
        <path key="i" d={`M${x - s * 0.5},${y + s * 0.5} L${x - s * 0.5},${y - s * 0.18} Q${x - s * 0.55},${y - s * 0.6} ${x},${y - s * 0.6} Q${x + s * 0.55},${y - s * 0.6} ${x + s * 0.5},${y - s * 0.18} L${x + s * 0.5},${y + s * 0.5} Z`} fill="#f1cf8f" />,
      ]);
    case "bagel":
      return g([
        <circle key="o" cx={x} cy={y} r={s * 0.75} fill="#c98a45" stroke={OUT} strokeWidth={2} />,
        <circle key="t" cx={x} cy={y} r={s * 0.6} fill="#f0d29a" />,
        <circle key="h" cx={x} cy={y} r={s * 0.2} fill="#ffffff" stroke={OUT} strokeWidth={2} />,
      ]);
    case "oats":
      return g([
        <path key="m" d={blob(r, x, y, s * 0.8)} fill="#e3cd9e" stroke="#c4a86f" strokeWidth={2} />,
        ...many(30, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.7);
          return <ellipse key={i} cx={px} cy={py} rx={4} ry={2.6} transform={`rotate(${r() * 180} ${px} ${py})`} fill={pick(r, ["#d8bd86", "#efdcb3", "#c7a86e"])} />;
        }),
      ]);
    case "pancakes":
      return g(
        many(3, (i) => (
          <g key={i}>
            <ellipse cx={x} cy={y + s * 0.35 - i * s * 0.25} rx={s * 0.8} ry={s * 0.3} fill="#c98a45" stroke={OUT} strokeWidth={2} />
            <ellipse cx={x} cy={y + s * 0.3 - i * s * 0.25} rx={s * 0.72} ry={s * 0.22} fill="#e8b26a" />
          </g>
        )),
      );
    case "beans":
      return g(
        many(22, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.6);
          return <ellipse key={i} cx={px} cy={py} rx={5} ry={3.4} transform={`rotate(${r() * 180} ${px} ${py})`} fill="#2d2230" stroke="#120c14" strokeWidth={0.8} />;
        }),
      );
    case "popcorn":
      return g(
        many(18, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.7);
          return <path key={i} d={blob(r, px, py, s * 0.17, 6, 0.6)} fill={i % 4 ? "#fffaf0" : "#f6dc8a"} stroke="#d9c79b" strokeWidth={1} />;
        }),
      );
    case "rice-cakes":
      return g(
        many(2, (i) => (
          <g key={i}>
            <circle cx={x - s * 0.3 + i * s * 0.6} cy={y} r={s * 0.38} fill="#f4e7c8" stroke={OUT} strokeWidth={1.5} />
            {many(8, (k) => {
              const [px, py] = scatter(r, x - s * 0.3 + i * s * 0.6, y, s * 0.3);
              return <circle key={k} cx={px} cy={py} r={2} fill="#d9c49a" />;
            })}
          </g>
        )),
      );
    case "berries":
    case "cherries":
      return g(
        many(kind === "cherries" ? 8 : 12, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.6);
          const col = kind === "cherries" ? "#8e1b2c" : pick(r, ["#3d4fa0", "#5560b8", "#c2263b", "#7a2c6a"]);
          return (
            <g key={i}>
              <circle cx={px} cy={py} r={s * 0.15} fill={col} stroke="#2a1a2a" strokeWidth={1} />
              <circle cx={px - s * 0.05} cy={py - s * 0.05} r={s * 0.04} fill="#ffffff" opacity={0.5} />
            </g>
          );
        }),
      );
    case "banana":
      return g(
        many(6, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          return (
            <g key={i}>
              <circle cx={px} cy={py} r={s * 0.19} fill="#fbeaa6" stroke="#d8b84a" strokeWidth={1.5} />
              <circle cx={px} cy={py} r={s * 0.05} fill="#e8d07a" />
            </g>
          );
        }),
      );
    case "apple":
      return g(
        many(4, (i) => (
          <g key={i} transform={`rotate(${-40 + i * 25} ${x} ${y + s * 0.4})`}>
            <path d={`M${x - s * 0.15},${y - s * 0.6} Q${x - s * 0.3},${y} ${x - s * 0.1},${y + s * 0.4} L${x + s * 0.1},${y + s * 0.4} Q${x + s * 0.3},${y} ${x + s * 0.15},${y - s * 0.6} Z`} fill="#fbf1d0" stroke="#c0392b" strokeWidth={3} />
          </g>
        )),
      );
    case "orange":
      return g([
        <circle key="o" cx={x} cy={y} r={s * 0.65} fill="#f39a1e" stroke="#c46f08" strokeWidth={2} />,
        <circle key="i" cx={x} cy={y} r={s * 0.53} fill="#ffc35a" />,
        ...many(8, (i) => {
          const t = (i / 8) * Math.PI * 2;
          return <line key={i} x1={x} y1={y} x2={x + Math.cos(t) * s * 0.5} y2={y + Math.sin(t) * s * 0.5} stroke="#fbe0a6" strokeWidth={2} />;
        }),
      ]);
    case "pineapple":
      return g(
        many(9, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          return <rect key={i} x={px - s * 0.13} y={py - s * 0.13} width={s * 0.26} height={s * 0.26} rx={3} transform={`rotate(${r() * 90} ${px} ${py})`} fill={pick(r, ["#ffd23f", "#ffc21a", "#ffb02e"])} stroke="#d59a0a" strokeWidth={1} />;
        }),
      );
    case "broccoli":
      return g(
        many(5, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.5);
          return (
            <g key={i}>
              <rect x={px - s * 0.06} y={py} width={s * 0.12} height={s * 0.28} rx={3} fill="#9cc56a" />
              {many(4, (k) => (
                <circle key={k} cx={px - s * 0.14 + (k % 2) * s * 0.28} cy={py - s * 0.05 - Math.floor(k / 2) * s * 0.12} r={s * 0.14} fill={k % 2 ? "#3f7d2c" : "#4f9234"} />
              ))}
            </g>
          );
        }),
      );
    case "greens":
      return g(
        many(9, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          return (
            <g key={i} transform={`rotate(${r() * 360} ${px} ${py})`}>
              <path d={`M${px},${py - s * 0.3} Q${px + s * 0.28},${py} ${px},${py + s * 0.3} Q${px - s * 0.28},${py} ${px},${py - s * 0.3} Z`} fill={pick(r, ["#5aa03c", "#76b84f", "#3e8a2e", "#8cc461"])} stroke="#2f6b22" strokeWidth={1} />
              <line x1={px} y1={py - s * 0.26} x2={px} y2={py + s * 0.26} stroke="#c8e6a5" strokeWidth={1.2} />
            </g>
          );
        }),
      );
    case "sticks":
      return g(
        many(7, (i) => (
          <line
            key={i}
            x1={x - s * 0.6}
            y1={y - s * 0.4 + i * s * 0.13}
            x2={x + s * 0.6}
            y2={y - s * 0.5 + i * s * 0.15}
            stroke={i % 2 ? "#4f9234" : "#66a843"}
            strokeWidth={s * 0.1}
            strokeLinecap="round"
          />
        )),
      );
    case "zucchini":
    case "cucumber":
      return g(
        many(7, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          return (
            <g key={i}>
              <circle cx={px} cy={py} r={s * 0.2} fill={kind === "zucchini" ? "#2f6b22" : "#5c9b3a"} />
              <circle cx={px} cy={py} r={s * 0.16} fill={kind === "zucchini" ? "#e3efb9" : "#d8efb5"} />
              <circle cx={px} cy={py} r={s * 0.05} fill={kind === "zucchini" ? "#c9dd8e" : "#b5d98a"} />
            </g>
          );
        }),
      );
    case "peppers":
    case "stirfry":
    case "carrots":
      return g(
        many(kind === "carrots" ? 7 : 10, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.55);
          const col =
            kind === "carrots"
              ? "#f08a24"
              : kind === "peppers"
                ? pick(r, ["#e2412b", "#f2c230", "#f08a24", "#e8dcc6"])
                : pick(r, ["#e2412b", "#4f9234", "#f08a24", "#f2c230", "#3f7d2c"]);
          return <rect key={i} x={px - s * 0.3} y={py - s * 0.05} width={s * 0.6} height={s * (kind === "carrots" ? 0.16 : 0.1)} rx={s * 0.05} transform={`rotate(${r() * 180} ${px} ${py})`} fill={col} stroke="#00000022" strokeWidth={1} />;
        }),
      );
    case "tomato":
      return g(
        many(5, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.5);
          return (
            <g key={i}>
              <circle cx={px} cy={py} r={s * 0.18} fill="#e0352b" stroke="#a91f18" strokeWidth={1.5} />
              <circle cx={px - s * 0.05} cy={py - s * 0.05} r={s * 0.05} fill="#ffffff" opacity={0.5} />
            </g>
          );
        }),
      );
    case "sauce":
      return g([
        <path key="p" d={blob(r, x, y, s * 0.42, 9, 0.35)} fill="#d8432e" stroke="#a52a1c" strokeWidth={1.5} />,
        ...many(8, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.32);
          return <rect key={i} x={px - 3} y={py - 3} width={6} height={6} rx={1} fill={pick(r, ["#f06a4e", "#7cae4f", "#f6f0e2"])} />;
        }),
      ]);
    case "avocado":
      return g(
        many(3, (i) => (
          <g key={i} transform={`rotate(${-30 + i * 22} ${x} ${y + s * 0.3})`}>
            <path d={`M${x - s * 0.12},${y - s * 0.45} Q${x - s * 0.28},${y} ${x - s * 0.08},${y + s * 0.3} L${x + s * 0.08},${y + s * 0.3} Q${x + s * 0.28},${y} ${x + s * 0.12},${y - s * 0.45} Z`} fill="#cfe08a" stroke="#3d6b1f" strokeWidth={2.5} />
          </g>
        )),
      );
    case "cheese":
      return g(
        many(12, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.35);
          return <rect key={i} x={px - s * 0.15} y={py - 2} width={s * 0.3} height={4} rx={2} transform={`rotate(${r() * 180} ${px} ${py})`} fill={pick(r, ["#f4b942", "#f8cd62"])} />;
        }),
      );
    case "feta":
      return g(
        many(8, (i) => {
          const [px, py] = scatter(r, x, y, s * 0.35);
          return <rect key={i} x={px - 4} y={py - 4} width={8} height={8} rx={2} fill="#ffffff" stroke="#d8d2c2" strokeWidth={1} />;
        }),
      );
    case "dollop":
      return g([<path key="d" d={blob(r, x, y, s * 0.32, 8, 0.3)} fill="#f8f5ea" stroke="#d9d2bd" strokeWidth={1.5} />, <circle key="h" cx={x - 3} cy={y - 3} r={3} fill="#ffffff" />]);
    case "lemon":
      return g([
        <path key="l" d={`M${x - s * 0.35},${y} A${s * 0.35},${s * 0.35} 0 0,0 ${x + s * 0.35},${y} Z`} fill="#f7d83a" stroke="#c9a80f" strokeWidth={2} />,
        <path key="i" d={`M${x - s * 0.27},${y + 1} A${s * 0.27},${s * 0.27} 0 0,0 ${x + s * 0.27},${y + 1} Z`} fill="#fff3a6" />,
      ]);
    case "pickles":
      return g(
        many(3, (i) => <ellipse key={i} cx={x - s * 0.2 + i * s * 0.2} cy={y} rx={s * 0.09} ry={s * 0.35} fill="#7a9a3a" stroke="#4d6b1f" strokeWidth={1.5} transform={`rotate(${-15 + i * 15} ${x} ${y})`} />),
      );
    case "drizzle":
      return g([<path key="d" d={`M${x - s * 0.5},${y} q${s * 0.15},${-s * 0.2} ${s * 0.3},0 t${s * 0.3},0 t${s * 0.3},0`} stroke="#d99a1a" strokeWidth={4} fill="none" strokeLinecap="round" opacity={0.85} />]);
  }
}

function placements(n: number, cx: number, cy: number, R: number): [number, number, number][] {
  if (n <= 1) return [[cx, cy, R * 0.62]];
  if (n === 2)
    return [
      [cx - R * 0.36, cy, R * 0.42],
      [cx + R * 0.36, cy, R * 0.42],
    ];
  if (n === 3)
    return [
      [cx - R * 0.32, cy - R * 0.2, R * 0.38],
      [cx + R * 0.34, cy - R * 0.18, R * 0.38],
      [cx, cy + R * 0.38, R * 0.36],
    ];
  if (n === 4)
    return [
      [cx - R * 0.33, cy - R * 0.3, R * 0.33],
      [cx + R * 0.33, cy - R * 0.3, R * 0.33],
      [cx - R * 0.33, cy + R * 0.32, R * 0.33],
      [cx + R * 0.33, cy + R * 0.32, R * 0.33],
    ];
  const out: [number, number, number][] = [[cx, cy, R * 0.3]];
  for (let i = 0; i < n - 1; i++) {
    const t = (i / (n - 1)) * Math.PI * 2 - Math.PI / 2;
    out.push([cx + Math.cos(t) * R * 0.55, cy + Math.sin(t) * R * 0.55, R * 0.28]);
  }
  return out;
}

const SHAKE_COLOR: [string, string][] = [
  ["cocoa", "#8a5a3c"],
  ["cherries", "#8e2a46"],
  ["spinach", "#7fb34a"],
  ["berries", "#a5487a"],
  ["mango", "#f6b03a"],
  ["orange", "#f8a94a"],
  ["cold-brew", "#a8794f"],
  ["pb-powder", "#c99a68"],
  ["apple", "#e8d4a6"],
  ["oats", "#e3cd9e"],
  ["banana", "#f3e3a0"],
];

const BG: Record<Recipe["cat"], [string, string]> = {
  breakfast: ["#fbe9c6", "#f3d49a"],
  lunch: ["#dcecd5", "#bcd9b0"],
  dinner: ["#e9ddd0", "#d6c2ab"],
  snack: ["#f6e0d6", "#ecc4b2"],
  shake: ["#e4e0f3", "#c9c1e8"],
  creami: ["#d9eef0", "#b7dde2"],
};

export function RecipeArt({ recipe, className = "" }: { recipe: Recipe; className?: string }) {
  const r = rng(recipe.id);
  const id = recipe.id;
  const kinds = recipe.items.map(([fid]) => [fid, KIND[fid]] as const).filter((x): x is readonly [string, Kind] => !!x[1]);
  const [bg1, bg2] = BG[recipe.cat];
  const W = 400;
  const H = 300;
  const parts: ReactElement[] = [];

  if (recipe.cat === "creami") {
    // A bowl of scoops in the pint's color, toppings on top, the pint behind.
    const ids = recipe.items.map(([fid]) => fid);
    const col = ids.includes("oreo")
      ? "#f3efe6"
      : ids.includes("mango")
        ? "#f8bd4a"
        : ids.includes("berries")
          ? "#f2a3b3"
          : ids.includes("cold-brew")
            ? "#b08463"
            : ids.includes("cocoa")
              ? "#7a4b30"
              : "#f3e7c9";
    const shade = ids.includes("cocoa") && !ids.includes("cold-brew") ? "#5e3622" : "#00000022";
    parts.push(
      <g key="pint">
        <rect x={262} y={58} width={78} height={104} rx={10} fill="#ffffff" stroke={OUT} strokeWidth={2.5} />
        <rect x={258} y={50} width={86} height={18} rx={6} fill="#1F4D36" />
        <rect x={274} y={92} width={54} height={30} rx={4} fill={col} opacity={0.85} />
        <text x={301} y={142} textAnchor="middle" fontSize={11} fontWeight={700} fill="#1F4D36" fontFamily="sans-serif">
          PINT
        </text>
      </g>,
      <g key="bowl">
        <ellipse cx={180} cy={268} rx={120} ry={12} fill="#00000020" />
        {[
          [130, 160],
          [205, 150],
          [168, 112],
        ].map(([x, y], i) => (
          <g key={i}>
            <path d={blob(r, x, y, 46, 10, 0.18)} fill={col} stroke={OUT} strokeWidth={2.5} />
            <path d={`M${x - 30},${y + 20} q10,10 20,0 t20,0 t20,0`} stroke={shade} strokeWidth={3} fill="none" />
            <circle cx={x - 16} cy={y - 16} r={8} fill="#ffffff" opacity={0.45} />
          </g>
        ))}
        <path d="M60,170 L300,170 Q290,262 180,262 Q70,262 60,170 Z" fill="#ffffff" stroke={OUT} strokeWidth={3} />
        <path d="M60,170 L300,170" stroke="#1F4D36" strokeWidth={6} opacity={0.5} />
        <path d="M84,196 Q180,214 276,196" stroke="#C6A64B" strokeWidth={4} fill="none" opacity={0.7} />
      </g>,
    );
    if (ids.includes("oreo"))
      [
        [150, 120],
        [196, 108],
        [120, 150],
        [214, 148],
        [170, 92],
      ].forEach(([x, y], i) => parts.push(<path key={`crumb${i}`} d={blob(r, x, y, 7, 6, 0.5)} fill="#2a2320" />));
    const top = recipe.items.find(([fid]) => ["berries", "mango", "pb-powder"].includes(fid));
    if (top) parts.push(<g key="top">{food(top[0] === "pb-powder" ? "drizzle" : KIND[top[0]], 170, 98, 40, r, "t")}</g>);
    if (ids.includes("cocoa") || ids.includes("cold-brew")) parts.push(<g key="dr">{food("drizzle", 168, 118, 46, r, "d")}</g>);
  } else if (recipe.cat === "shake") {
    const ids = recipe.items.map(([fid]) => fid);
    const col = SHAKE_COLOR.find(([fid]) => ids.includes(fid))?.[1] ?? "#efe3cf";
    const fruit = kinds.find(([, k]) => ["berries", "cherries", "banana", "orange", "pineapple", "apple", "greens"].includes(k));
    parts.push(
      <g key="glass">
        <ellipse cx={200} cy={268} rx={95} ry={12} fill="#00000018" />
        <path d="M140,70 L260,70 L245,262 Q200,274 155,262 Z" fill="#ffffff" opacity={0.55} stroke={OUT} strokeWidth={3} />
        <path d="M146,96 L254,96 L242,256 Q200,266 158,256 Z" fill={col} />
        <path d="M146,96 Q172,78 200,92 Q228,78 254,96 Q228,108 200,100 Q172,108 146,96 Z" fill="#fff8ea" />
        <path d="M160,110 L170,240" stroke="#ffffff" strokeWidth={8} opacity={0.35} strokeLinecap="round" />
        <rect x={208} y={22} width={12} height={110} rx={6} transform="rotate(14 214 77)" fill="#1F4D36" />
        <rect x={210} y={22} width={4} height={110} rx={2} transform="rotate(14 214 77)" fill="#C6A64B" />
      </g>,
    );
    if (fruit) parts.push(<g key="fruit">{food(fruit[1], 300, 230, 46, r, "f")}</g>);
    const second = kinds.find(([fid, k]) => k !== fruit?.[1] && ["banana", "berries", "pineapple", "orange", "apple", "oats", "greens", "cherries"].includes(k) && fid !== fruit?.[0]);
    if (second) parts.push(<g key="fruit2">{food(second[1], 96, 236, 40, r, "f2")}</g>);
  } else {
    const isTacos = recipe.items.some(([fid]) => fid === "corn-tortilla");
    const snack = recipe.cat === "snack";
    const cx = 200;
    const cy = 152;
    const R = snack ? 118 : 128;
    // Vessel.
    if (snack) {
      parts.push(
        <g key="board">
          <rect x={58} y={48} width={284} height={212} rx={30} fill="#00000018" transform="translate(4 8)" />
          <rect x={58} y={48} width={284} height={212} rx={30} fill="#c99a63" stroke="#8f5f2f" strokeWidth={3} />
          {Array.from({ length: 6 }, (_, i) => (
            <path key={i} d={`M70,${70 + i * 34} q60,-8 130,0 t130,0`} stroke="#b07c46" strokeWidth={2} fill="none" opacity={0.6} />
          ))}
        </g>,
      );
    } else {
      parts.push(
        <g key="plate">
          <ellipse cx={cx + 4} cy={cy + 10} rx={R + 6} ry={R + 4} fill="#00000020" />
          <circle cx={cx} cy={cy} r={R} fill="#fbfaf6" stroke={OUT} strokeWidth={3} />
          <circle cx={cx} cy={cy} r={R * 0.82} fill="#ffffff" stroke="#e8e2d4" strokeWidth={3} />
          <circle cx={cx} cy={cy} r={R * 0.95} fill="none" stroke="#1F4D36" strokeWidth={2} opacity={0.35} />
        </g>,
      );
    }
    const mains = kinds.filter(([fid, k]) => !GARNISH.has(k) && !(isTacos && fid === "corn-tortilla"));
    const garnish = kinds.filter(([, k]) => GARNISH.has(k));
    if (isTacos) {
      // Two tacos with the fillings tucked in, sides off to one side.
      const fill = mains.slice(0, 3);
      [
        [cx - 52, cy - 10, -14],
        [cx + 40, cy + 22, 12],
      ].forEach(([tx, ty, rot], t) => {
        parts.push(
          <g key={`taco${t}`} transform={`rotate(${rot} ${tx} ${ty})`}>
            <path d={`M${tx - 70},${ty} A70,70 0 0,0 ${tx + 70},${ty} Z`} fill="#e9c57a" stroke={OUT} strokeWidth={2.5} />
            <g>{fill.map(([, k], i) => food(k, tx - 30 + i * 30, ty - 6, 26, r, `tf${t}${i}`))}</g>
            <path d={`M${tx - 70},${ty} A70,70 0 0,0 ${tx + 70},${ty}`} fill="none" stroke="#c99a45" strokeWidth={8} opacity={0.5} />
            {garnish.slice(0, 2).map(([, k], i) => food(k, tx - 20 + i * 40, ty - 14, 20, r, `tg${t}${i}`))}
          </g>,
        );
      });
    } else {
      const spots = placements(mains.length, cx, cy, R * 0.86);
      mains.forEach(([, k], i) => {
        const [x, y, s] = spots[i] ?? spots[spots.length - 1];
        // Draw a little larger than the spot so the plate looks full.
        parts.push(food(k, x, y, s * (snack ? 1.55 : 1.35), r, `m${i}`));
      });
      garnish.forEach(([, k], i) => {
        const t = (i / Math.max(1, garnish.length)) * Math.PI * 2 + 0.6;
        parts.push(food(k, cx + Math.cos(t) * R * 0.22, cy + Math.sin(t) * R * 0.22, R * 0.38, r, `g${i}`));
      });
    }
  }

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className={className} role="img" aria-label={`Illustration of ${recipe.title}`} preserveAspectRatio="xMidYMid slice">
      <defs>
        <linearGradient id={`bg-${id}`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor={bg1} />
          <stop offset="1" stopColor={bg2} />
        </linearGradient>
      </defs>
      <rect width={W} height={H} fill={`url(#bg-${id})`} />
      {Array.from({ length: 14 }, (_, i) => (
        <circle key={i} cx={(i * 97) % W} cy={(i * 61) % H} r={3} fill="#ffffff" opacity={0.25} />
      ))}
      {parts}
    </svg>
  );
}
