// Golfable Fit: Build your week (meals).
//
// A meal is any number of proteins, carbs and fats, plus any extras
// (salsa, coffee with half and half, pickles...). Every food has a
// recommended serving with rough macros; "Balance" picks the portions of
// every protein, carb and fat that land the meal closest to its share of the
// day's macro targets. Extras keep their amounts and count toward totals.
//
// The grocery list and Sunday prep are worked out from the week's picks.
// Dinner proteins can be bought for two (Gary + his wife; her sides are hers).
// Numbers are estimates -- good for planning, not lab-grade logging.

import { IDEA_MAP, type MealIdea } from "./mealIdeas";

export type MealSlot = "breakfast" | "lunch" | "dinner";
export const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner"];
export const SLOT_LABEL: Record<MealSlot, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
};

export type FoodCat = "protein" | "carb" | "fat" | "extra";
export const CAT_LABEL: Record<FoodCat, string> = {
  protein: "Protein",
  carb: "Carb",
  fat: "Fat",
  extra: "Extras",
};

export type GrocerySection = "meat" | "dairy" | "produce" | "pantry";
export const SECTION_ORDER: GrocerySection[] = ["meat", "dairy", "produce", "pantry"];
export const SECTION_LABEL: Record<GrocerySection, string> = {
  meat: "Meat and fish",
  dairy: "Dairy and eggs",
  produce: "Produce",
  pantry: "Bakery and pantry",
};

export interface Food {
  id: string;
  name: string;
  cat: FoodCat;
  /** Unit the portion is measured in ("oz", "cup", "egg", "medium"). */
  unit: string;
  /** Plural of unit when it differs ("cups", "eggs"). */
  units?: string;
  /** Recommended serving, in units. Macros below are per serving. */
  serving: number;
  /** Smallest sensible change, in units. */
  step: number;
  protein: number;
  carbs: number;
  fat: number;
  /** "cooked weight", "dry", etc. */
  note?: string;
  section?: GrocerySection;
  /** How it's bought: amount bought = units eaten x per, rounded up to `round`. */
  buy?: { per: number; unit: string; round: number };
  custom?: boolean;
}

// Cooked meat weighs about 3/4 of raw.
const RAW_LB_PER_COOKED_OZ = 1 / 0.75 / 16;

function f(
  id: string,
  name: string,
  cat: FoodCat,
  unit: string,
  serving: number,
  step: number,
  protein: number,
  carbs: number,
  fat: number,
  extra: Partial<Food> = {},
): Food {
  return { id, name, cat, unit, serving, step, protein, carbs, fat, ...extra };
}

const meat = (extra: Partial<Food> = {}): Partial<Food> => ({
  note: "cooked weight",
  section: "meat",
  buy: { per: RAW_LB_PER_COOKED_OZ, unit: "lb", round: 0.25 },
  ...extra,
});

export const FOODS: Food[] = [
  // ---------------- Protein ----------------
  f("ground-beef-96", "Ground beef 96/4", "protein", "oz", 6, 0.5, 44, 0, 8, meat()),
  f("ground-beef-93", "Ground beef 93/7", "protein", "oz", 6, 0.5, 46, 0, 15, meat({ note: "cooked weight" })),
  f("ground-beef-90", "Ground beef 90/10", "protein", "oz", 6, 0.5, 44, 0, 20, meat()),
  f("ground-beef-85", "Ground beef 85/15", "protein", "oz", 6, 0.5, 43, 0, 25, meat()),
  f("ground-beef-80", "Ground beef 80/20", "protein", "oz", 6, 0.5, 43, 0, 30, meat()),
  f("sirloin", "Sirloin steak", "protein", "oz", 8, 0.5, 64, 0, 18, meat()),
  f("filet", "Filet mignon", "protein", "oz", 6, 0.5, 46, 0, 13, meat()),
  f("ny-strip", "NY strip steak", "protein", "oz", 8, 0.5, 60, 0, 26, meat()),
  f("ribeye", "Ribeye steak", "protein", "oz", 8, 0.5, 54, 0, 48, meat()),
  f("flank", "Flank steak", "protein", "oz", 8, 0.5, 64, 0, 18, meat()),
  f("chicken-thigh-bone-in", "Chicken thigh, bone-in skin-on", "protein", "thigh", 2, 1, 46, 0, 30, {
    units: "thighs",
    note: "~3.5 oz meat + skin each",
    section: "meat",
    buy: { per: 0.4, unit: "lb", round: 0.25 },
  }),
  f("chicken-thigh-boneless", "Chicken thigh, boneless skinless", "protein", "oz", 8, 0.5, 58, 0, 18, meat()),
  f("chicken-breast", "Chicken breast", "protein", "oz", 8, 0.5, 70, 0, 8, meat()),
  f("roast-chicken", "Roast chicken (whole bird)", "protein", "oz", 8, 0.5, 62, 0, 30, {
    note: "cooked meat with skin",
    section: "meat",
    buy: { per: 1 / 22, unit: "whole chicken", round: 1 },
  }),
  f("tri-tip", "Tri-tip, trimmed", "protein", "oz", 6, 0.5, 46, 0, 13, meat()),
  f("brisket", "Brisket flat", "protein", "oz", 6, 0.5, 50, 0, 16, meat({ note: "cooked weight, trimmed" })),
  f("ground-bison", "Ground bison 93/7", "protein", "oz", 6, 0.5, 43, 0, 13, meat()),
  f("ground-lamb", "Ground lamb", "protein", "oz", 6, 0.5, 42, 0, 33, meat()),
  f("pork-shoulder", "Pork shoulder (pulled or carnitas)", "protein", "oz", 6, 0.5, 44, 0, 20, meat()),
  f("ground-turkey-99", "Ground turkey 99/1", "protein", "oz", 6, 0.5, 44, 0, 3, meat()),
  f("ground-turkey", "Ground turkey 93/7", "protein", "oz", 6, 0.5, 46, 0, 15, meat()),
  f("pork-chop", "Pork chop, bone-in", "protein", "chop", 1, 1, 31, 0, 10, {
    units: "chops",
    note: "~4 oz meat each",
    section: "meat",
    buy: { per: 1, unit: "chops", round: 1 },
  }),
  f("pork-tenderloin", "Pork tenderloin", "protein", "oz", 8, 0.5, 60, 0, 8, meat()),
  f("bacon", "Bacon", "protein", "slice", 3, 1, 9, 0, 10, {
    units: "slices",
    section: "meat",
    buy: { per: 1 / 12, unit: "packs", round: 1 },
  }),
  f("salmon", "Salmon", "protein", "oz", 6, 0.5, 38, 0, 21, meat({ buy: { per: 1 / 0.8 / 16, unit: "lb", round: 0.25 } })),
  f("cod", "Cod or white fish", "protein", "oz", 6, 0.5, 39, 0, 1.5, meat({ buy: { per: 1 / 0.8 / 16, unit: "lb", round: 0.25 } })),
  f("shrimp", "Shrimp", "protein", "oz", 6, 0.5, 40, 1, 2, meat({ buy: { per: 1 / 0.8 / 16, unit: "lb", round: 0.25 } })),
  f("halibut", "Halibut", "protein", "oz", 6, 0.5, 45, 0, 5, meat({ buy: { per: 1 / 0.8 / 16, unit: "lb", round: 0.25 } })),
  f("scallops", "Sea scallops", "protein", "oz", 6, 0.5, 35, 9, 2, meat({ buy: { per: 1 / 0.8 / 16, unit: "lb", round: 0.25 } })),
  f("tuna", "Canned tuna", "protein", "can", 1, 0.5, 26, 0, 1, {
    units: "cans",
    section: "pantry",
    buy: { per: 1, unit: "cans", round: 1 },
  }),
  f("sardines", "Sardines in olive oil", "protein", "can", 1, 0.5, 23, 0, 11, {
    units: "cans",
    section: "pantry",
    buy: { per: 1, unit: "cans", round: 1 },
  }),
  f("eggs", "Eggs", "protein", "egg", 3, 1, 19, 1, 15, {
    units: "eggs",
    section: "dairy",
    buy: { per: 1 / 12, unit: "dozen", round: 1 },
  }),
  f("whey", "Whey protein", "protein", "scoop", 1, 0.5, 25, 3, 1.5, { units: "scoops", section: "pantry", buy: { per: 1 / 30, unit: "tubs", round: 1 } }),
  f("egg-whites", "Egg whites", "protein", "cup", 1, 0.25, 26, 2, 0, {
    units: "cups",
    section: "dairy",
    buy: { per: 1 / 2, unit: "cartons", round: 1 },
  }),
  f("greek-yogurt", "Greek yogurt, whole milk", "protein", "cup", 1, 0.25, 20, 8, 11, {
    units: "cups",
    section: "dairy",
    buy: { per: 1 / 4, unit: "large tubs", round: 1 },
  }),
  f("greek-yogurt-nonfat", "Greek yogurt, nonfat", "protein", "cup", 1, 0.25, 23, 9, 0, {
    units: "cups",
    section: "dairy",
    buy: { per: 1 / 4, unit: "large tubs", round: 1 },
  }),
  f("cottage-cheese", "Cottage cheese 4%", "protein", "cup", 1, 0.25, 25, 10, 10, {
    units: "cups",
    section: "dairy",
    buy: { per: 1 / 2, unit: "tubs", round: 1 },
  }),
  f("turkey-deli", "Deli turkey", "protein", "oz", 2, 1, 10, 1, 1, { section: "meat", buy: { per: 1 / 8, unit: "packs", round: 1 } }),
  f("jerky", "Lean beef jerky", "protein", "oz", 1, 0.5, 11, 5, 1, { section: "pantry", buy: { per: 1 / 3, unit: "bags", round: 1 } }),
  f("cottage-cheese-lowfat", "Cottage cheese 2%", "protein", "cup", 0.5, 0.25, 13, 5, 2.5, { units: "cups", section: "dairy", buy: { per: 1 / 2, unit: "tubs", round: 1 } }),
  f("string-cheese", "Light string cheese", "protein", "stick", 1, 1, 6, 1, 2.5, { units: "sticks", section: "dairy", buy: { per: 1 / 12, unit: "packs", round: 1 } }),
  f("edamame", "Edamame, shelled", "protein", "cup", 0.5, 0.25, 9, 7, 4, { units: "cups", section: "produce", buy: { per: 1 / 3, unit: "bags (frozen)", round: 1 } }),
  f("beef-stick", "Beef stick", "protein", "stick", 1, 1, 9, 1, 7, {
    units: "sticks",
    section: "pantry",
    buy: { per: 1, unit: "sticks", round: 1 },
  }),

  // ---------------- Carb ----------------
  f("white-rice", "White rice", "carb", "cup", 0.75, 0.25, 3, 34, 0, {
    units: "cups",
    note: "cooked",
    section: "pantry",
    buy: { per: 1 / 3, unit: "cups dry", round: 0.5 },
  }),
  f("couscous", "Couscous", "carb", "cup", 0.75, 0.25, 4, 27, 0, {
    units: "cups",
    note: "cooked",
    section: "pantry",
    buy: { per: 1 / 3, unit: "cups dry", round: 0.5 },
  }),
  f("orzo", "Orzo", "carb", "cup", 0.75, 0.25, 6, 30, 1, {
    units: "cups",
    note: "cooked",
    section: "pantry",
    buy: { per: 1 / 2, unit: "cups dry", round: 0.5 },
  }),
  f("pasta", "Pasta", "carb", "cup", 1, 0.25, 8, 43, 1, {
    units: "cups",
    note: "cooked",
    section: "pantry",
    buy: { per: 1 / 2, unit: "cups dry", round: 0.5 },
  }),
  f("quinoa", "Quinoa", "carb", "cup", 0.75, 0.25, 6, 30, 3, {
    units: "cups",
    note: "cooked",
    section: "pantry",
    buy: { per: 1 / 3, unit: "cups dry", round: 0.5 },
  }),
  f("bagel", "Bagel", "carb", "bagel", 1, 0.5, 10, 48, 2, { units: "bagels", section: "pantry", buy: { per: 1 / 6, unit: "bags", round: 1 } }),
  f("rice-cakes", "Rice cakes", "carb", "cake", 2, 1, 0.5, 7, 0, { units: "cakes", section: "pantry", buy: { per: 1 / 14, unit: "bags", round: 1 } }),
  f("pancake-mix", "Protein pancake mix", "carb", "cup", 0.5, 0.25, 14, 30, 2, { units: "cups", note: "Kodiak-style", section: "pantry", buy: { per: 1 / 5, unit: "boxes", round: 1 } }),
  f("cream-of-rice", "Cream of rice", "carb", "cup", 0.25, 0.25, 2, 38, 0, { units: "cups", note: "dry", section: "pantry", buy: { per: 1 / 6, unit: "boxes", round: 1 } }),
  f("oats", "Oats", "carb", "cup", 0.5, 0.25, 5, 27, 3, {
    units: "cups",
    note: "dry",
    section: "pantry",
  }),
  f("sourdough", "Sourdough bread", "carb", "slice", 1, 1, 5, 25, 1, {
    units: "slices",
    section: "pantry",
    buy: { per: 1 / 14, unit: "loaves", round: 1 },
  }),
  f("corn-tortilla", "Corn tortillas", "carb", "tortilla", 2, 1, 3, 22, 1, {
    units: "tortillas",
    section: "pantry",
    buy: { per: 1 / 30, unit: "packs", round: 1 },
  }),
  f("potato", "Potato (russet or gold)", "carb", "medium", 1, 0.5, 4, 37, 0, {
    units: "medium",
    section: "produce",
    buy: { per: 1, unit: "potatoes", round: 1 },
  }),
  f("sweet-potato", "Sweet potato", "carb", "medium", 1, 0.5, 2, 24, 0, {
    units: "medium",
    section: "produce",
    buy: { per: 1, unit: "sweet potatoes", round: 1 },
  }),
  f("banana", "Banana", "carb", "medium", 1, 0.5, 1, 27, 0, {
    units: "medium",
    section: "produce",
    buy: { per: 1, unit: "bananas", round: 1 },
  }),
  f("berries", "Berries", "carb", "cup", 1, 0.25, 1, 17, 0, {
    units: "cups",
    section: "produce",
    buy: { per: 1 / 2, unit: "containers", round: 1 },
  }),
  f("apple", "Apple", "carb", "medium", 1, 0.5, 0, 25, 0, {
    units: "medium",
    section: "produce",
    buy: { per: 1, unit: "apples", round: 1 },
  }),
  f("orange", "Orange", "carb", "medium", 1, 0.5, 1, 15, 0, {
    units: "medium",
    section: "produce",
    buy: { per: 1, unit: "oranges", round: 1 },
  }),
  f("mango", "Mango", "carb", "cup", 1, 0.25, 1, 25, 1, {
    units: "cups",
    section: "produce",
    buy: { per: 1 / 1.5, unit: "mangoes", round: 1 },
  }),
  f("pineapple", "Pineapple", "carb", "cup", 1, 0.25, 1, 22, 0, {
    units: "cups",
    section: "produce",
    buy: { per: 1 / 5, unit: "pineapples", round: 1 },
  }),
  f("dates", "Medjool dates", "carb", "date", 2, 1, 0, 36, 0, {
    units: "dates",
    section: "produce",
    buy: { per: 1 / 20, unit: "containers", round: 1 },
  }),
  f("honey", "Honey", "carb", "tbsp", 1, 0.5, 0, 17, 0, { section: "pantry" }),
  f("maple-syrup", "Maple syrup", "carb", "tbsp", 1, 0.5, 0, 13, 0, {
    section: "pantry",
  }),
  f("fairlife-milk", "Fairlife fat-free milk", "carb", "cup", 1, 0.25, 13, 6, 0, { units: "cups", note: "ultra-filtered", section: "dairy", buy: { per: 1 / 6.5, unit: "bottles (52 oz)", round: 1 } }),
  f("skim-milk", "Skim milk", "carb", "cup", 1, 0.25, 8, 12, 0, { units: "cups", section: "dairy", buy: { per: 1 / 16, unit: "gallons", round: 1 } }),
  f("black-beans", "Black beans", "carb", "cup", 0.5, 0.25, 7, 20, 0.5, { units: "cups", section: "pantry", buy: { per: 1 / 1.5, unit: "cans", round: 1 } }),
  f("popcorn", "Popcorn, air-popped", "carb", "cup", 3, 1, 1, 6, 0.3, { units: "cups", section: "pantry", buy: { per: 1 / 30, unit: "bags of kernels", round: 1 } }),
  f("cherries", "Cherries, frozen", "carb", "cup", 1, 0.25, 1, 25, 0, { units: "cups", section: "produce", buy: { per: 1 / 3, unit: "bags (frozen)", round: 1 } }),
  f("whole-milk", "Whole milk", "carb", "cup", 1, 0.25, 8, 12, 8, {
    units: "cups",
    section: "dairy",
    buy: { per: 1 / 8, unit: "half gallons", round: 1 },
  }),

  // ---------------- Fat ----------------
  f("butter", "Butter", "fat", "tbsp", 1, 0.5, 0, 0, 11.5, {
    section: "dairy",
    buy: { per: 1 / 8, unit: "sticks", round: 1 },
  }),
  f("olive-oil", "Olive oil", "fat", "tbsp", 1, 0.5, 0, 0, 14, {
    section: "pantry",
  }),
  f("avocado-oil", "Avocado oil", "fat", "tbsp", 1, 0.5, 0, 0, 14, {
    section: "pantry",
  }),
  f("tallow", "Beef tallow", "fat", "tbsp", 1, 0.5, 0, 0, 13, {
    section: "pantry",
  }),
  f("ghee", "Ghee", "fat", "tbsp", 1, 0.5, 0, 0, 14, { section: "pantry" }),
  f("avocado", "Avocado", "fat", "avocado", 0.25, 0.25, 1, 4, 7, {
    units: "avocado",
    section: "produce",
    buy: { per: 1, unit: "avocados", round: 1 },
  }),
  f("cheddar", "Cheddar or Monterey Jack", "fat", "oz", 1, 0.5, 7, 0, 9, {
    section: "dairy",
    buy: { per: 1 / 8, unit: "8-oz blocks or bags", round: 1 },
  }),
  f("mozzarella", "Mozzarella", "fat", "oz", 1, 0.5, 6, 1, 6, {
    section: "dairy",
    buy: { per: 1 / 8, unit: "8-oz packs", round: 1 },
  }),
  f("feta", "Feta", "fat", "oz", 1, 0.5, 4, 1, 6, {
    section: "dairy",
    buy: { per: 1 / 6, unit: "6-oz packs", round: 1 },
  }),
  f("parmesan", "Parmesan", "fat", "cup", 0.25, 0.25, 8, 1, 6, {
    units: "cups",
    note: "grated",
    section: "dairy",
  }),
  f("sour-cream", "Sour cream", "fat", "tbsp", 2, 1, 1, 1, 5, {
    section: "dairy",
    buy: { per: 1 / 16, unit: "tubs", round: 1 },
  }),
  f("heavy-cream", "Heavy cream", "fat", "tbsp", 1, 0.5, 0, 0, 5.5, {
    section: "dairy",
  }),
  f("olives", "Olives", "fat", "olive", 10, 1, 0, 2, 4.5, {
    units: "olives",
    section: "pantry",
    buy: { per: 1 / 40, unit: "jars", round: 1 },
  }),
  f("macadamias", "Macadamia nuts", "fat", "oz", 1, 0.5, 2, 4, 21, {
    section: "pantry",
  }),
  f("cotija", "Cotija", "fat", "oz", 1, 0.5, 6, 1, 8, { section: "dairy" }),
  f("almonds", "Almonds", "fat", "oz", 1, 0.5, 6, 6, 14, { section: "pantry" }),

  // ---------------- Extras ----------------
  f("coffee-half-half", "Coffee with half and half", "extra", "tbsp", 2, 1, 1, 1, 3.5, {
    note: "half and half",
    section: "dairy",
    buy: { per: 1 / 64, unit: "quarts", round: 1 },
  }),
  f("salsa", "Salsa", "extra", "tbsp", 2, 1, 0, 2, 0, { section: "pantry" }),
  f("pico", "Pico de gallo", "extra", "cup", 0.25, 0.25, 0, 2, 0, {
    units: "cups",
    section: "produce",
  }),
  f("red-onion", "Red onion, diced", "extra", "cup", 0.25, 0.25, 0.5, 4, 0, { units: "cups", section: "produce", buy: { per: 1, unit: "onions", round: 1 } }),
  f("pepperoncini", "Pepperoncini", "extra", "cup", 0.25, 0.25, 0, 2, 0, { units: "cups", section: "pantry", buy: { per: 1 / 3, unit: "jars", round: 1 } }),
  f("light-sour-cream", "Light sour cream", "extra", "tbsp", 2, 1, 1.5, 2, 2.5, { section: "dairy", buy: { per: 1 / 32, unit: "tubs (16 oz)", round: 1 } }),
  f("pickles", "Pickles", "extra", "spear", 2, 1, 0, 2, 0, {
    units: "spears",
    section: "pantry",
  }),
  f("pickled-onions", "Pickled onions", "extra", "tbsp", 2, 1, 0, 3, 0, {
    section: "pantry",
  }),
  f("broccoli", "Broccoli", "extra", "cup", 1, 0.5, 3, 6, 0, { units: "cups", section: "produce", buy: { per: 1 / 4, unit: "bags (frozen)", round: 1 } }),
  f("green-beans", "Green beans", "extra", "cup", 1, 0.5, 2, 7, 0, { units: "cups", section: "produce", buy: { per: 1 / 4, unit: "bags (frozen)", round: 1 } }),
  f("asparagus", "Asparagus", "extra", "cup", 1, 0.5, 3, 5, 0, { units: "cups", section: "produce", buy: { per: 1 / 3, unit: "bunches", round: 1 } }),
  f("stir-fry-veg", "Stir-fry vegetables", "extra", "cup", 1, 0.5, 2, 8, 0, { units: "cups", section: "produce", buy: { per: 1 / 4, unit: "bags (frozen)", round: 1 } }),
  f("salad-greens", "Salad greens", "extra", "cup", 2, 1, 1, 3, 0, { units: "cups", section: "produce", buy: { per: 1 / 10, unit: "tubs", round: 1 } }),
  f("spinach", "Spinach", "extra", "cup", 1, 0.5, 1, 1, 0, { units: "cups", section: "produce", buy: { per: 1 / 8, unit: "bags", round: 1 } }),
  f("zucchini", "Zucchini", "extra", "cup", 1, 0.5, 1, 4, 0, { units: "cups", section: "produce", buy: { per: 1 / 2, unit: "zucchini", round: 1 } }),
  f("cauliflower-rice", "Cauliflower rice", "extra", "cup", 1, 0.5, 2, 5, 0, { units: "cups", section: "produce", buy: { per: 1 / 4, unit: "bags (frozen)", round: 1 } }),
  f("peppers-onions", "Peppers & onions", "extra", "cup", 1, 0.5, 1, 7, 0, { units: "cups", section: "produce", buy: { per: 1 / 2, unit: "peppers + an onion", round: 1 } }),
  f("almond-milk", "Almond milk, unsweetened", "extra", "cup", 1, 0.5, 1, 1, 2.5, { units: "cups", section: "dairy", buy: { per: 1 / 8, unit: "cartons", round: 1 } }),
  f("pb-powder", "Powdered peanut butter", "extra", "tbsp", 2, 1, 3, 2.5, 0.75, { section: "pantry", buy: { per: 1 / 30, unit: "jars", round: 1 } }),
  f("cocoa", "Cocoa powder", "extra", "tbsp", 1, 1, 1, 3, 0.5, { section: "pantry", buy: { per: 1 / 40, unit: "tubs", round: 1 } }),
  f("cold-brew", "Cold brew coffee", "extra", "cup", 1, 0.5, 0, 0, 0, { units: "cups", section: "pantry", buy: { per: 1 / 8, unit: "cartons", round: 1 } }),
  f("hummus", "Hummus", "extra", "tbsp", 2, 1, 2, 4, 3, { section: "dairy", buy: { per: 1 / 16, unit: "tubs", round: 1 } }),
  f("crushed-tomatoes", "Crushed tomatoes", "extra", "cup", 0.5, 0.25, 2, 9, 0, { units: "cups", section: "pantry", buy: { per: 1 / 3.5, unit: "28 oz cans", round: 1 } }),
  f("carrots", "Baby carrots", "extra", "cup", 1, 0.5, 1, 12, 0, { units: "cups", section: "produce", buy: { per: 1 / 6, unit: "bags", round: 1 } }),
  f("pudding-mix", "Sugar-free pudding mix", "extra", "tbsp", 1, 1, 0, 6, 0, { note: "Jell-O style, any flavor", section: "pantry", buy: { per: 1 / 4, unit: "boxes", round: 1 } }),
  f("oreo", "Oreo cookie", "extra", "cookie", 1, 1, 0.5, 8, 2, { units: "cookies", section: "pantry", buy: { per: 1 / 30, unit: "packs", round: 1 } }),
  f("cucumber", "Cucumber", "extra", "cup", 1, 0.5, 1, 4, 0, {
    units: "cups",
    note: "sliced",
    section: "produce",
    buy: { per: 1 / 2.5, unit: "cucumbers", round: 1 },
  }),
  f("tomatoes", "Cherry tomatoes", "extra", "cup", 1, 0.5, 1, 6, 0, {
    units: "cups",
    section: "produce",
    buy: { per: 1 / 2, unit: "containers", round: 1 },
  }),
  f("lemon", "Lemon", "extra", "lemon", 0.5, 0.5, 0, 3, 0, { units: "lemons", section: "produce", buy: { per: 1, unit: "lemons", round: 1 } }),
  f("marinara", "Marinara (olive oil)", "extra", "cup", 0.5, 0.25, 2, 9, 2, { units: "cups", section: "pantry", buy: { per: 1 / 3, unit: "jars", round: 1 } }),
  f("tzatziki", "Tzatziki (Greek yogurt)", "extra", "cup", 0.25, 0.25, 4, 3, 2, { units: "cups", section: "dairy", buy: { per: 1 / 1.5, unit: "tubs", round: 1 } }),
  f("bbq-sauce", "BBQ sauce, no corn syrup", "extra", "tbsp", 2, 1, 0, 12, 0, { section: "pantry", buy: { per: 1 / 30, unit: "bottles", round: 1 } }),
  f("kimchi", "Kimchi", "extra", "cup", 0.5, 0.25, 1, 2, 0, { units: "cups", section: "produce", buy: { per: 1 / 2, unit: "jars", round: 1 } }),
  f("coconut-aminos", "Coconut aminos", "extra", "tbsp", 1, 1, 0, 3, 0, { note: "soy-free soy sauce", section: "pantry", buy: { per: 1 / 16, unit: "bottles", round: 1 } }),
  f("hot-sauce", "Hot sauce", "extra", "tsp", 1, 1, 0, 0, 0, {
    section: "pantry",
  }),
];

export type FoodMap = Map<string, Food>;

export function foodMap(custom: Food[] = []): FoodMap {
  return new Map([...FOODS, ...custom].map((x) => [x.id, x]));
}

export function caloriesOf(p: number, c: number, fat: number): number {
  return Math.round(p * 4 + c * 4 + fat * 9);
}

export function servingCalories(food: Food): number {
  return caloriesOf(food.protein, food.carbs, food.fat);
}

// ---------------------------------------------------------------------------
// Amounts

const FRACTIONS: [number, string][] = [
  [0.25, "¼"],
  [0.5, "½"],
  [0.75, "¾"],
];

export function formatNumber(n: number): string {
  const whole = Math.floor(n + 1e-9);
  const frac = n - whole;
  const sym = FRACTIONS.find(([v]) => Math.abs(v - frac) < 0.01)?.[1];
  if (sym) return whole === 0 ? sym : `${whole}${sym}`;
  return Number.isInteger(Math.round(n * 100) / 100) ? String(Math.round(n)) : String(Math.round(n * 10) / 10);
}

export function formatAmount(food: Food, amount: number): string {
  const plural = amount > 1 + 1e-9 && food.units ? food.units : food.unit;
  return `${formatNumber(amount)} ${plural}`;
}

export function roundToStep(amount: number, step: number): number {
  return Math.max(step, Math.round(amount / step) * step);
}

// ---------------------------------------------------------------------------
// Meals

export interface MealItem {
  id: string;
  /** Amount in the food's unit. */
  amount: number;
}

export interface Meal {
  /** Set when the meal came from an idea ("Steak tacos"). */
  name?: string;
  /** The idea it came from, for swaps and how-to notes. */
  idea?: string;
  /** The recipe-book recipe it came from. */
  recipe?: string;
  protein: MealItem[];
  carb: MealItem[];
  fat: MealItem[];
  extras: MealItem[];
}

/** The three groups Balance sizes; extras keep their amounts. */
export const MAIN_CATS = ["protein", "carb", "fat"] as const;
export type MainCat = (typeof MAIN_CATS)[number];

export type DayPlan = Record<MealSlot, Meal>;
/** Monday first. */
export type WeekPlan = DayPlan[];

export interface Macros {
  protein: number;
  carbs: number;
  fat: number;
  calories: number;
}

export const EMPTY_MEAL: Meal = { protein: [], carb: [], fat: [], extras: [] };

export function itemMacros(item: MealItem, foods: FoodMap): Macros {
  const food = foods.get(item.id);
  if (!food) return { protein: 0, carbs: 0, fat: 0, calories: 0 };
  const k = item.amount / food.serving;
  const p = food.protein * k;
  const c = food.carbs * k;
  const fat = food.fat * k;
  return { protein: p, carbs: c, fat, calories: caloriesOf(p, c, fat) };
}

export function mealItems(meal: Meal): MealItem[] {
  return [...meal.protein, ...meal.carb, ...meal.fat, ...meal.extras];
}

/** The protein, carb and fat picks (not extras), in that order. */
export function mainItems(meal: Meal): MealItem[] {
  return [...meal.protein, ...meal.carb, ...meal.fat];
}

export function sumMacros(list: Macros[]): Macros {
  const t = list.reduce(
    (a, m) => ({
      protein: a.protein + m.protein,
      carbs: a.carbs + m.carbs,
      fat: a.fat + m.fat,
      calories: 0,
    }),
    {
      protein: 0,
      carbs: 0,
      fat: 0,
      calories: 0,
    },
  );
  return { ...t, calories: caloriesOf(t.protein, t.carbs, t.fat) };
}

export function mealMacros(meal: Meal, foods: FoodMap): Macros {
  return sumMacros(mealItems(meal).map((i) => itemMacros(i, foods)));
}

// ---------------------------------------------------------------------------
// Targets

export interface DailyTargets {
  protein: number;
  carbs: number;
  fat: number;
}

// 40/40/20 of 1,900 calories.
export const DEFAULT_TARGETS: DailyTargets = {
  protein: 190,
  carbs: 190,
  fat: 42,
};

/** Left for snacks each day (a beef stick and a piece of fruit). */
// Two snacks a day (Greek yogurt, a shake, fruit, rice cakes), so the three
// meals land around 450-500 calories.
export const SNACK_ALLOWANCE: DailyTargets = { protein: 40, carbs: 50, fat: 10 };

/** Each meal's share: what's left after snacks, split three ways. */
export function mealTarget(daily: DailyTargets): Macros {
  const p = Math.max(0, (daily.protein - SNACK_ALLOWANCE.protein) / 3);
  const c = Math.max(0, (daily.carbs - SNACK_ALLOWANCE.carbs) / 3);
  const fat = Math.max(0, (daily.fat - SNACK_ALLOWANCE.fat) / 3);
  return {
    protein: Math.round(p),
    carbs: Math.round(c),
    fat: Math.round(fat),
    calories: caloriesOf(p, c, fat),
  };
}

export function dailyCalories(t: DailyTargets): number {
  return caloriesOf(t.protein, t.carbs, t.fat);
}

// ---------------------------------------------------------------------------
// Balance

const MAX_SERVINGS: Record<FoodCat, number> = {
  protein: 2,
  carb: 4,
  fat: 4,
  extra: 1,
};

function candidates(food: Food): number[] {
  const out: number[] = [];
  const max = food.serving * MAX_SERVINGS[food.cat];
  // At least a quarter serving (you picked it, so it's in the meal).
  const min = Math.max(food.step, food.serving * 0.25);
  for (let a = Math.ceil(min / food.step - 1e-9) * food.step; a <= max + 1e-9; a += food.step) out.push(Math.round(a * 1000) / 1000);
  if (out.length === 0) out.push(food.serving);
  // Keep the search small for fine steps.
  if (out.length > 40) {
    const every = Math.ceil(out.length / 40);
    return out.filter((_, i) => i % every === 0);
  }
  return out;
}

/**
 * Picks portions of the meal's protein, carb and fat that land closest to
 * the target. Protein matters most, then carbs, then fat. Extras stay as
 * they are. Exhaustive over each food's steps (a few thousand combos).
 */
export function balanceMeal(meal: Meal, target: Macros, foods: FoodMap): Meal {
  const fixed = sumMacros(meal.extras.map((e) => itemMacros(e, foods)));
  const slots = MAIN_CATS.flatMap((cat) => meal[cat].map((it, idx) => ({ cat, idx, it }))).filter((s) => foods.has(s.it.id));
  if (slots.length === 0) return meal;
  const options = slots.map(({ it }) => {
    const food = foods.get(it.id)!;
    return candidates(food).map((amount) => ({
      amount,
      m: itemMacros({ id: food.id, amount }, foods),
      food,
    }));
  });
  // Several items per group: thin the longest lists so the search stays quick.
  const LIMIT = 60000;
  while (options.reduce((n, o) => n * o.length, 1) > LIMIT) {
    let k = 0;
    options.forEach((o, i) => {
      if (o.length > options[k].length) k = i;
    });
    if (options[k].length <= 2) break;
    options[k] = options[k].filter((_, i) => i % 2 === 0);
  }
  const rel = (v: number, t: number) => (t > 0 ? (v - t) / t : v / 20);
  let best: number[] | null = null;
  let bestScore = Infinity;
  const pick: number[] = new Array(slots.length).fill(0);
  const walk = (i: number, p: number, c: number, fat: number) => {
    if (i === slots.length) {
      const tp = p + fixed.protein;
      const tc = c + fixed.carbs;
      const tf = fat + fixed.fat;
      // Protein first: a fatty protein (ribeye, eggs) still gets its full
      // portion, and the fat lands where it lands.
      // Calories keep the total honest: when the protein brings extra fat,
      // the carbs come down to make room.
      const cal = tp * 4 + tc * 4 + tf * 9;
      let score =
        10 * rel(tp, target.protein) ** 2 + 4 * rel(cal, target.calories) ** 2 + 1 * rel(tc, target.carbs) ** 2 + 0.5 * rel(tf, target.fat) ** 2;
      // Small nudge toward normal-looking portions. With two of a kind, a
      // normal portion of each is about half a serving.
      for (let k = 0; k < slots.length; k++) {
        const o = options[k][pick[k]];
        const n = meal[slots[k].cat].length;
        score += 0.01 * (o.amount / o.food.serving - 1) ** 2;
        // Two or more of a kind: each should be a real portion, not a garnish.
        if (n > 1) score += 0.3 * Math.max(0, 1 - o.amount / (o.food.serving / n)) ** 2;
      }
      if (score < bestScore) {
        bestScore = score;
        best = [...pick];
      }
      return;
    }
    for (let j = 0; j < options[i].length; j++) {
      pick[i] = j;
      const m = options[i][j].m;
      walk(i + 1, p + m.protein, c + m.carbs, fat + m.fat);
    }
  };
  walk(0, 0, 0, 0);
  const next: Meal = {
    ...meal,
    protein: [...meal.protein],
    carb: [...meal.carb],
    fat: [...meal.fat],
    extras: [...meal.extras],
  };
  slots.forEach((s, k) => {
    next[s.cat][s.idx] = { id: s.it.id, amount: options[k][best![k]].amount };
  });
  return next;
}

// ---------------------------------------------------------------------------
// Week defaults and storage

const item = (id: string, foods: FoodMap, amount?: number): MealItem => ({ id, amount: amount ?? foods.get(id)?.serving ?? 1 });

/** An idea's foods at one serving each (Balance sets the real portions). */
export function ideaMeal(idea: MealIdea, foods: FoodMap): Meal {
  const pick = (ids: string[]) => ids.filter((id) => foods.has(id)).map((id) => item(id, foods));
  return {
    name: idea.name,
    idea: idea.id,
    protein: pick(idea.protein),
    carb: pick(idea.carb),
    fat: pick(idea.fat),
    extras: idea.extras.filter(([id]) => foods.has(id)).map(([id, a]) => item(id, foods, a)),
  };
}

const DEFAULT_IDEAS: Record<MealSlot, string[]> = {
  breakfast: ["b-eggs-sourdough", "b-yogurt-eggs", "b-eggs-sourdough", "b-yogurt-eggs", "b-eggs-sourdough", "b-steak-eggs", "b-breakfast-tacos"],
  lunch: ["l-beef-bowl", "l-beef-bowl", "l-beef-bowl", "l-beef-bowl", "l-beef-bowl", "l-steak-potato", "l-rotisserie"],
  dinner: ["d-chicken-potatoes", "d-steak-potato", "d-salmon-rice", "d-burgers", "d-pork-chops", "d-ny-strip", "d-roast-chicken"],
};

/** The plan doc's rotation, balanced to the targets. */
export function defaultWeek(targets: DailyTargets = DEFAULT_TARGETS, foods: FoodMap = foodMap()): WeekPlan {
  const t = mealTarget(targets);
  return DEFAULT_IDEAS.breakfast.map((_, i) => {
    const day = {} as DayPlan;
    for (const slot of SLOTS) day[slot] = balanceMeal(ideaMeal(IDEA_MAP.get(DEFAULT_IDEAS[slot][i])!, foods), t, foods);
    return day;
  });
}

function cleanItem(x: unknown, foods: FoodMap, cat?: FoodCat): MealItem | null {
  if (!x || typeof x !== "object") return null;
  const { id, amount } = x as { id?: unknown; amount?: unknown };
  if (typeof id !== "string" || !foods.has(id)) return null;
  if (cat && foods.get(id)!.cat !== cat) return null;
  const a = typeof amount === "number" && amount > 0 ? amount : foods.get(id)!.serving;
  return { id, amount: a };
}

function cleanMeal(x: unknown, foods: FoodMap): Meal | null {
  if (!x || typeof x !== "object") return null;
  const m = x as Record<string, unknown>;
  if (!("extras" in m) && !("protein" in m)) return null; // old option-id format
  // Older saves held one item per group; newer ones hold a list.
  const group = (x: unknown, cat: MainCat): MealItem[] => {
    const list = Array.isArray(x) ? x : x ? [x] : [];
    const out: MealItem[] = [];
    for (const e of list) {
      const it = cleanItem(e, foods, cat);
      if (it && !out.some((o) => o.id === it.id)) out.push(it);
    }
    return out;
  };
  return {
    ...(typeof m.name === "string" && m.name ? { name: m.name.slice(0, 80) } : {}),
    ...(typeof m.idea === "string" && m.idea ? { idea: m.idea } : {}),
    ...(typeof m.recipe === "string" && m.recipe ? { recipe: m.recipe } : {}),
    protein: group(m.protein, "protein"),
    carb: group(m.carb, "carb"),
    fat: group(m.fat, "fat"),
    extras: Array.isArray(m.extras) ? m.extras.map((e) => cleanItem(e, foods)).filter((e): e is MealItem => !!e) : [],
  };
}

/** Repairs stored data; anything missing or in the old format falls back to the defaults. */
export function normalizeWeek(plan: unknown, foods: FoodMap, targets: DailyTargets = DEFAULT_TARGETS): WeekPlan {
  const base = defaultWeek(targets, foods);
  if (!Array.isArray(plan)) return base;
  return base.map((day, i) => {
    const d = (plan[i] ?? {}) as Record<string, unknown>;
    return {
      breakfast: cleanMeal(d.breakfast, foods) ?? day.breakfast,
      lunch: cleanMeal(d.lunch, foods) ?? day.lunch,
      dinner: cleanMeal(d.dinner, foods) ?? day.dinner,
    };
  });
}

export function mealSummary(meal: Meal, foods: FoodMap): string {
  const parts = mainItems(meal)
    .map((i) => {
      const food = foods.get(i.id);
      return food ? `${food.name} ${formatAmount(food, i.amount)}` : null;
    })
    .filter(Boolean);
  return parts.length ? parts.join(" · ") : "Nothing picked yet";
}

export function dayTotals(day: DayPlan, foods: FoodMap): Macros {
  const meals = SLOTS.map((s) => mealMacros(day[s], foods));
  const snack = { ...SNACK_ALLOWANCE, calories: 0 };
  return sumMacros([...meals, { protein: snack.protein, carbs: snack.carbs, fat: snack.fat, calories: 0 }]);
}

// ---------------------------------------------------------------------------
// Groceries and prep

export interface GroceryLine {
  key: string;
  name: string;
  section: GrocerySection;
  amount: string;
}

/**
 * The grocery list as plain text for sharing (Messages, email, notes).
 * Leaves out anything already checked off; `checked` uses the screen's
 * ids (g:<key>, s:<snack>, p:<pantry>).
 */
export function groceryShareText(title: string, lines: GroceryLine[], checked: string[], snacks: string[], pantry: string[]): string {
  const done = new Set(checked);
  const out: string[] = [title];
  for (const section of SECTION_ORDER) {
    const items = lines.filter((l) => l.section === section && !done.has(`g:${l.key}`));
    if (items.length === 0) continue;
    out.push("", SECTION_LABEL[section].toUpperCase(), ...items.map((l) => `• ${l.name}: ${l.amount}`));
  }
  const snackLeft = snacks.filter((x) => !done.has(`s:${x}`));
  if (snackLeft.length) out.push("", "SNACKS", ...snackLeft.map((x) => `• ${x}`));
  const pantryLeft = pantry.filter((x) => !done.has(`p:${x}`));
  if (pantryLeft.length) out.push("", "CHECK THE PANTRY", ...pantryLeft.map((x) => `• ${x}`));
  if (out.length === 1) out.push("", "All picked up. Nothing left to grab.");
  return out.join("\n");
}

function roundUp(n: number, step: number): number {
  return Math.ceil(n / step - 1e-9) * step;
}

/** Everything the week's picks need. Dinner proteins x1.75 when cooking for two. */
export function groceryList(week: WeekPlan, foods: FoodMap, dinnerForTwo: boolean): GroceryLine[] {
  const totals = new Map<string, number>();
  for (const day of week) {
    for (const slot of SLOTS) {
      for (const it of mealItems(day[slot])) {
        const food = foods.get(it.id);
        if (!food) continue;
        const k = slot === "dinner" && dinnerForTwo && food.cat === "protein" ? 1.75 : 1;
        totals.set(it.id, (totals.get(it.id) ?? 0) + it.amount * k);
      }
    }
  }
  const lines: GroceryLine[] = [];
  for (const [id, total] of totals) {
    const food = foods.get(id)!;
    let amount: string;
    if (food.buy) {
      const n = Math.max(food.buy.round, roundUp(total * food.buy.per, food.buy.round));
      amount = `${food.buy.unit === "lb" ? String(Math.round(n * 100) / 100) : formatNumber(n)} ${food.buy.unit}`;
    } else {
      amount = `${formatAmount(food, roundUp(total, food.step))} for the week`;
    }
    lines.push({
      key: id,
      name: food.name,
      section: food.section ?? "pantry",
      amount,
    });
  }
  const order = new Map([...foods.keys()].map((k, i) => [k, i]));
  return lines.sort((a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || order.get(a.key)! - order.get(b.key)!);
}

/** Bought every week no matter the picks. */
export const SNACK_STAPLES = [
  "Nonfat Greek yogurt cups (10)",
  "Whey protein (check the tub)",
  "Fruit: apples, oranges, berries",
  "Rice cakes",
  "Snack veg: baby carrots, cucumbers, snap peas",
  "Lean jerky or beef sticks",
];
/** Check you still have these; they last a few weeks. */
export const PANTRY_CHECK = ["Salt", "Taco spices: chili powder, cumin, garlic powder, onion powder, oregano", "Hot sauce"];

export interface PrepStep {
  id: string;
  text: string;
}

const BATCH_CARBS = new Set(["white-rice", "couscous", "orzo", "quinoa", "pasta"]);
const BAKE = new Set(["potato", "sweet-potato"]);

/** Sunday prep: workday lunch proteins and grains cooked ahead, potatoes baked. */
export function prepSteps(week: WeekPlan, foods: FoodMap): PrepStep[] {
  const lunchProtein = new Map<string, number>();
  const grains = new Map<string, number>();
  const bake = new Map<string, number>();
  let eggDays = 0;
  let lunches = 0;
  week.forEach((day, i) => {
    if (i < 5 && day.lunch.protein.length) {
      lunches += 1;
      for (const p of day.lunch.protein) lunchProtein.set(p.id, (lunchProtein.get(p.id) ?? 0) + p.amount);
    }
    for (const slot of SLOTS) {
      for (const c of day[slot].carb) {
        if (BATCH_CARBS.has(c.id) && (slot !== "dinner" || i < 5)) grains.set(c.id, (grains.get(c.id) ?? 0) + c.amount);
        if (BAKE.has(c.id)) bake.set(c.id, (bake.get(c.id) ?? 0) + c.amount);
      }
    }
    if (day.breakfast.protein.some((p) => p.id === "eggs")) eggDays += 1;
  });
  const steps: PrepStep[] = [];
  if (bake.size) {
    const what = [...bake]
      .map(
        ([id, n]) =>
          `${Math.ceil(n)} ${foods
            .get(id)!
            .name.toLowerCase()
            .replace(/ \(.*\)/, "")}${Math.ceil(n) > 1 ? "s" : ""}`,
      )
      .join(" and ");
    steps.push({
      id: "bake",
      text: `Oven to 425°F. Bake ${what} for the week (about 45-60 min). They reheat well.`,
    });
  }
  for (const [id, oz] of lunchProtein) {
    const food = foods.get(id)!;
    const raw = food.buy?.unit === "lb" ? ` (about ${formatNumber(roundUp(oz * food.buy.per, 0.25))} lb raw)` : "";
    steps.push({
      id: `cook-${id}`,
      text: `Cook ${formatAmount(food, roundUp(oz, food.step))} of ${food.name.toLowerCase()} for lunches${raw}.`,
    });
  }
  for (const [id, cups] of grains) {
    const food = foods.get(id)!;
    const dry = food.buy ? ` (${formatNumber(roundUp(cups * food.buy.per, 0.25))} cups dry)` : "";
    steps.push({
      id: `grain-${id}`,
      text: `Cook ${formatAmount(food, roundUp(cups, 0.25))} of ${food.name.toLowerCase()}${dry}.`,
    });
  }
  if (eggDays >= 3)
    steps.push({
      id: "eggs",
      text: "Hard-boil a dozen eggs for rushed mornings and snacks: boil 10 min, then ice water.",
    });
  if (lunches > 0)
    steps.push({
      id: "pack",
      text: `Pack ${lunches} lunch container${lunches === 1 ? "" : "s"}. Add avocado and salsa the morning you eat it.`,
    });
  steps.push({
    id: "veg",
    text: "Wash and slice cucumbers, rinse tomatoes. Keep them at eye level in the fridge.",
  });
  return steps;
}
