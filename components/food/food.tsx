import type { ReactNode } from "react";
import * as curry from "./curry";
import * as healthy from "./healthy";
import * as north from "./north";
import * as rice from "./rice";
import * as south from "./south";
import * as street from "./street";
import * as sweets from "./sweets";

/** Every dish on the menu and its picture. tests/food.test.ts checks that no dish of the dataset is missing. */
export const DRAWINGS: Record<string, ReactNode> = {
  "Mysore Masala Dosa": south.mysoreMasalaDosa,
  "Masala Dosa": south.masalaDosa,
  "Idli Sambar": south.idliSambar,
  "Medu Vada": south.meduVada,
  "Rava Upma": south.ravaUpma,
  "Chettinad Chicken": curry.chettinadChicken,
  "Lemon Rice": rice.lemonRice,

  "Veg Manchurian": curry.vegManchurian,
  "Kung Pao Chicken": curry.kungPaoChicken,
  "Chilli Paneer": curry.chilliPaneer,
  "Schezwan Fried Rice": rice.schezwanFriedRice,
  "Egg Fried Rice": rice.eggFriedRice,
  "Veg Hakka Noodles": rice.vegHakkaNoodles,

  "Paneer Biryani": rice.paneerBiryani,
  "Egg Biryani": rice.eggBiryani,
  "Veg Dum Biryani": rice.vegDumBiryani,
  "Mutton Biryani": rice.muttonBiryani,
  "Hyderabadi Chicken Biryani": rice.hyderabadiChickenBiryani,

  "Pav Bhaji": street.pavBhaji,
  "Vada Pav": street.vadaPav,
  "Pani Puri": street.paniPuri,
  Dabeli: street.dabeli,
  "Bhel Puri": street.bhelPuri,
  "Chicken Kathi Roll": street.chickenKathiRoll,

  "Sprouts Chaat": healthy.sproutsChaat,
  "Paneer Tikka Salad": healthy.paneerTikkaSalad,
  "Quinoa Salad": healthy.quinoaSalad,
  "Grilled Chicken Bowl": healthy.grilledChickenBowl,
  "Millet Khichdi": rice.milletKhichdi,

  Rasmalai: sweets.rasmalai,
  "Fruit Custard": sweets.fruitCustard,
  "Peanut Chikki": sweets.peanutChikki,
  "Gulab Jamun": sweets.gulabJamun,
  "Chocolate Brownie": sweets.chocolateBrownie,

  "Jeera Rice": rice.jeeraRice,
  "Chole Bhature": north.choleBhature,
  "Dal Makhani": curry.dalMakhani,
  "Aloo Paratha": north.alooParatha,
  "Rogan Josh": curry.roganJosh,
  "Butter Chicken": curry.butterChicken,
  "Paneer Butter Masala": curry.paneerButterMasala,
  "Kadai Paneer": curry.kadaiPaneer,

  "Veg Thali (Coastal)": north.vegThali,
  "Fish Fry": north.fishFry,
  "Crab Masala": curry.crabMasala,
  "Prawn Curry": curry.prawnCurry,
};

/** A steel lid. Shown for a dish without a drawing: a missing picture must never stop somebody from ordering. */
const covered = (
  <>
    <circle cx="62" cy="64" r="45" fill="rgb(45 12 4 / 0.2)" />
    <circle cx="60" cy="60" r="45" fill="#77858c" />
    <circle cx="59.4" cy="59" r="43.8" fill="#fbfdfe" />
    <circle cx="60.4" cy="60.6" r="42.6" fill="#c3cdd1" />
    <circle cx="60" cy="60" r="33" fill="#aab6bb" />
    <circle cx="59" cy="58.6" r="32" fill="#dbe2e5" />
    <circle cx="62" cy="63.4" r="9" fill="rgb(45 12 4 / 0.2)" />
    <circle cx="60" cy="60" r="9" fill="#77858c" />
    <circle cx="59.2" cy="58.8" r="7.6" fill="#f4f6f7" />
  </>
);

/** "Idli Sambar (Large)" looks like "Idli Sambar". "Veg Thali (Coastal)" is a name of its own. */
const baseName = (name: string) => name.replace(/ \((Large|Combo|Special|Regular)\)$/, "");

/** A drawing of a dish seen from above, on a transparent square. `name` is any dish name from the menu. */
export function FoodArt({ name, size = 96 }: { name: string; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 120 120" role="img" aria-label={name}>
      {DRAWINGS[baseName(name)] ?? covered}
    </svg>
  );
}
