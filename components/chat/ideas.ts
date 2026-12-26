import type { City } from "@/src/domain/geo";
import { dishViolations, type DishFacts } from "@/src/domain/rules";
import type { TableView } from "@/src/http/views";
import type { Me } from "../contract";

/** Things to try in an empty chat. Nothing is suggested that the user's city, rules or budget make impossible. */

type Meal = "breakfast" | "lunch" | "snack" | "dinner";

/** Every city Twiggy serves is on Indian time, so server and browser agree on the greeting. */
export const hourInIndia = () =>
  Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Asia/Kolkata", hour: "2-digit", hourCycle: "h23" }).format());

export function mealAt(hour: number): Meal {
  if (hour >= 5 && hour < 11) return "breakfast";
  if (hour >= 11 && hour < 16) return "lunch";
  if (hour >= 16 && hour < 19) return "snack";
  return "dinner";
}

export function greeting(hour: number): string {
  if (hour < 5 || hour >= 23) return "Up late";
  if (hour < 12) return "Good morning";
  return hour < 17 ? "Good afternoon" : "Good evening";
}

// Cities with an open restaurant of each cuisine, from the dataset.
const SOUTH_INDIAN: City[] = ["Bengaluru", "Mumbai", "Hyderabad", "Pune", "Chennai"];
const NORTH_INDIAN: City[] = ["Bengaluru", "Delhi", "Pune"];
const STREET_FOOD: City[] = ["Bengaluru", "Mumbai", "Delhi", "Pune"];
const BIRYANI: City[] = ["Mumbai", "Hyderabad", "Chennai"];
const HEALTHY: City[] = ["Mumbai", "Delhi", "Hyderabad", "Chennai"];
const DESSERTS: City[] = ["Bengaluru", "Delhi", "Pune"];

interface Idea {
  text: string;
  meals: Meal[];
  cities: City[];
  /** Enough rupees for this dish in every one of those cities. */
  costs: number;
  dish: DishFacts;
}

const veg = (name: string, allergens: DishFacts["allergens"], jain_friendly = false): DishFacts =>
  ({ name, veg_type: "veg", jain_friendly, allergens });
const nonveg = (name: string, allergens: DishFacts["allergens"]): DishFacts =>
  ({ name, veg_type: "nonveg", jain_friendly: false, allergens });

const IDEAS: Idea[] = [
  { text: "Idli sambar, quick and light", meals: ["breakfast"], cities: SOUTH_INDIAN, costs: 272, dish: veg("Idli Sambar", [], true) },
  { text: "A spicy dosa under ₹350", meals: ["breakfast", "dinner"], cities: SOUTH_INDIAN, costs: 350, dish: veg("Mysore Masala Dosa", []) },
  { text: "Aloo paratha for breakfast", meals: ["breakfast"], cities: NORTH_INDIAN, costs: 228, dish: veg("Aloo Paratha", ["gluten", "dairy"]) },
  { text: "Chicken biryani from the best rated place", meals: ["lunch", "dinner"], cities: BIRYANI, costs: 409, dish: nonveg("Hyderabadi Chicken Biryani", []) },
  { text: "Butter chicken and jeera rice", meals: ["dinner"], cities: NORTH_INDIAN, costs: 456, dish: nonveg("Butter Chicken", ["dairy"]) },
  { text: "Chole bhature for lunch", meals: ["lunch"], cities: NORTH_INDIAN, costs: 228, dish: veg("Chole Bhature", ["gluten"]) },
  { text: "Paneer butter masala, not too spicy", meals: ["lunch", "dinner"], cities: NORTH_INDIAN, costs: 228, dish: veg("Paneer Butter Masala", ["dairy"], true) },
  { text: "Pani puri, right now", meals: ["snack"], cities: STREET_FOOD, costs: 136, dish: veg("Pani Puri", ["gluten"]) },
  { text: "Medu vada to go with my chai", meals: ["snack"], cities: SOUTH_INDIAN, costs: 272, dish: veg("Medu Vada", [], true) },
  { text: "Gulab jamun, something sweet", meals: ["snack", "dinner"], cities: DESSERTS, costs: 100, dish: veg("Gulab Jamun", ["dairy", "gluten"]) },
  { text: "Millet khichdi, nothing heavy", meals: ["breakfast", "lunch", "dinner"], cities: HEALTHY, costs: 270, dish: veg("Millet Khichdi", [], true) },
];

/** These name no dish, so they fit everyone and fill the gaps. */
const ANYONE = ["What can I eat under my rules?", "The best rated place open now", "Whatever reaches me fastest"];

const HINGLISH: Record<Meal, string> = {
  breakfast: "Nashte mein kuch halka aur jaldi",
  lunch: "Lunch ke liye kuch halka, jaldi chahiye",
  snack: "Shaam ke liye kuch garam mangwa do",
  dinner: "Raat ke khane mein kuch accha batao",
};
const FOR_ALL: Record<Meal, string> = {
  breakfast: "Breakfast for all of us from one place",
  lunch: "Lunch for all of us from one place",
  snack: "Snacks for all of us from one place",
  dinner: "Dinner for all of us from one place",
};

const FAMILY: Record<Meal, string> = {
  breakfast: "Breakfast for me and my mother, who is Jain",
  lunch: "Lunch for me and my mother, who is Jain",
  snack: "Snacks for me and my mother, who is Jain",
  dinner: "Dinner for me and my mother, who is Jain",
};

export function ideasFor(me: Me, table: TableView, hour: number): string[] {
  const place = table.cart.restaurant;
  if (place) {
    return [
      `What can I eat from ${place.name}?`,
      "Something light from the same place",
      "Yahin se mere liye kuch aur batao",
      "What is in the cart so far?",
    ];
  }
  const meal = mealAt(hour);
  // The food comes from the host's city, and a guest's screen does not know which one that is.
  if (!table.is_host) return [ANYONE[0]!, "Something light for me", HINGLISH[meal], ANYONE[1]!];

  const fits = (idea: Idea) =>
    idea.meals.includes(meal) &&
    idea.cities.includes(me.city) &&
    (me.budget === null || idea.costs <= me.budget) &&
    dishViolations(idea.dish, { name: me.name, diet: me.diet, allergens: me.allergens }).length === 0;
  const english = [...IDEAS.filter(fits).map((idea) => idea.text), ...ANYONE];
  const together = table.invite_code === null ? FAMILY[meal] : FOR_ALL[meal];
  return [together, ...english.slice(0, 2), HINGLISH[meal]];
}
