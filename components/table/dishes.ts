import { useState } from "react";
import type { Seat } from "@/src/http/views";

/** What a plate and the bill need to know about a dish. Cart items and order items both fit. */
export interface Dish {
  dish_id: string;
  name: string;
  quantity: number;
  for?: string;
}

/** The name the API uses for a dish the whole table shares. */
export const EVERYONE = "everyone";

/** Alone at the table nobody is named, so the dish is yours. */
export const eaterOf = (dish: Dish, you: Seat) => dish.for ?? you.name;

/** The same dish for two people is two things on the table. */
export const keyOf = (dish: Dish, you: Seat) => `${eaterOf(dish, you)}/${dish.dish_id}`;

/**
 * The keys that were not there before the last change. Nothing counts as new on the first load,
 * so only things that arrive while you watch are animated.
 */
export function useArrivals(keys: string[]): string[] {
  const [last, setLast] = useState<{ keys: string[]; arrived: string[] }>({ keys, arrived: [] });
  if (last.keys.join() === keys.join()) return last.arrived;
  const arrived = keys.filter((key) => !last.keys.includes(key));
  setLast({ keys, arrived });
  return arrived;
}

/**
 * Whether one of the cart's problems is about this dish. A problem starts with the dish's name and names the eater:
 * "Kadai Paneer contains dairy, which Asha must avoid." The bracket check keeps "Kadai Paneer (Large)" apart.
 */
export function breaksRule(dish: Dish, problems: string[]): boolean {
  return problems.some((problem) => {
    if (!problem.startsWith(`${dish.name} `)) return false;
    const rest = problem.slice(dish.name.length);
    if (rest.startsWith(" (")) return false;
    return dish.for === undefined || dish.for === EVERYONE || rest.includes(` ${dish.for}`);
  });
}

/** The sentence to show when a request failed. API errors are already written for people. */
export const explain = (error: unknown) =>
  error instanceof TypeError
    ? "Could not reach Twiggy. Check your connection and try again."
    : (error as Error).message;
