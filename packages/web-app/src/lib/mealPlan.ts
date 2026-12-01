// Golfable Fit: Build your week (meals).
//
// Gary's eating plan, as data: animal-based, protein first, one carb per
// meal, no seed oils. Each meal slot has a short list of options; a week is
// 7 days x breakfast/lunch/dinner picks. The grocery list and the Sunday
// prep list are worked out from the picks, so changing Tuesday's dinner
// changes what's on the list.
//
// Numbers are rounded estimates (calories, grams of protein) -- good enough
// to see whether a day is short on protein, not for logging.
// Dinner proteins are bought for two (Gary + his wife); her sides aren't
// on the list -- she shops those herself.

export type MealSlot = "breakfast" | "lunch" | "dinner";
export const SLOTS: MealSlot[] = ["breakfast", "lunch", "dinner"];
export const SLOT_LABEL: Record<MealSlot, string> = { breakfast: "Breakfast", lunch: "Lunch", dinner: "Dinner" };

export type GrocerySection = "meat" | "dairy" | "produce" | "bakery";
export const SECTION_ORDER: GrocerySection[] = ["meat", "dairy", "produce", "bakery"];
export const SECTION_LABEL: Record<GrocerySection, string> = {
  meat: "Meat and fish",
  dairy: "Dairy and eggs",
  produce: "Produce",
  bakery: "Bakery and pantry",
};

/** How an amount is bought: a raw amount rolls up into packs ("2 dozen"). */
interface Item {
  name: string;
  section: GrocerySection;
  /** Base unit the meals use. */
  unit: "lb" | "count" | "cup" | "oz" | "slice";
  /** Optional pack to round up into, e.g. 12 eggs = 1 dozen. */
  pack?: { size: number; singular: string; plural: string };
}

export const ITEMS = {
  eggs: { name: "Eggs", section: "dairy", unit: "count", pack: { size: 12, singular: "dozen", plural: "dozen" } },
  yogurt: { name: "Whole-milk Greek yogurt", section: "dairy", unit: "cup", pack: { size: 4, singular: "large tub", plural: "large tubs" } },
  cottage: { name: "Cottage cheese", section: "dairy", unit: "cup", pack: { size: 2, singular: "tub", plural: "tubs" } },
  milk: { name: "Whole milk", section: "dairy", unit: "cup", pack: { size: 8, singular: "half gallon", plural: "half gallons" } },
  halfAndHalf: { name: "Half and half", section: "dairy", unit: "cup", pack: { size: 4, singular: "quart", plural: "quarts" } },
  shreddedCheese: { name: "Shredded cheddar or Monterey Jack", section: "dairy", unit: "oz", pack: { size: 8, singular: "8-oz bag", plural: "8-oz bags" } },
  cheeseSlices: { name: "Sliced cheese", section: "dairy", unit: "slice", pack: { size: 12, singular: "pack", plural: "packs" } },
  groundBeefLean: { name: "Ground beef 90/10", section: "meat", unit: "lb" },
  groundBeef: { name: "Ground beef 85/15", section: "meat", unit: "lb" },
  steak: { name: "Steak (sirloin, strip or flank)", section: "meat", unit: "lb" },
  chickenThighs: { name: "Boneless chicken thighs", section: "meat", unit: "lb" },
  salmon: { name: "Salmon", section: "meat", unit: "lb" },
  porkChops: { name: "Bone-in pork chops", section: "meat", unit: "count" },
  wholeChicken: { name: "Whole chicken (4-5 lb)", section: "meat", unit: "count" },
  potatoes: { name: "Potatoes", section: "produce", unit: "count" },
  avocado: { name: "Avocados", section: "produce", unit: "count" },
  berries: { name: "Berries", section: "produce", unit: "cup", pack: { size: 2, singular: "container", plural: "containers" } },
  bananas: { name: "Bananas", section: "produce", unit: "count" },
  fruit: { name: "Oranges or apples", section: "produce", unit: "count" },
  sourdough: { name: "Sourdough loaf (flour, water, salt)", section: "bakery", unit: "slice", pack: { size: 14, singular: "loaf", plural: "loaves" } },
} satisfies Record<string, Item>;

export type ItemKey = keyof typeof ITEMS;

export interface MealOption {
  id: string;
  slot: MealSlot;
  name: string;
  /** What's on the plate, short. */
  detail: string;
  calories: number;
  protein: number;
  /** Groceries for one serving (dinner proteins already cover two people). */
  groceries: Partial<Record<ItemKey, number>>;
  /** Raw protein cooked ahead on Sunday (lunch fillings), in lb. */
  prepCook?: "groundBeefLean" | "chickenThighs" | "steak";
  /** Cups of cooked rice (prepped on Sunday). */
  riceCups?: number;
  /** Hard-boiled eggs from Sunday's batch. */
  hardBoiled?: number;
  /** A potato on the side (baked on Sunday, reheated). */
  potato?: boolean;
  tip?: string;
}

// Coffee with 2 tbsp half and half is in every breakfast's numbers.
export const MEAL_OPTIONS: MealOption[] = [
  // ---------------- Breakfast ----------------
  {
    id: "b-eggs-toast",
    slot: "breakfast",
    name: "Eggs and sourdough",
    detail: "4 eggs scrambled in butter, 1 slice sourdough, glass of milk",
    calories: 650,
    protein: 36,
    groceries: { eggs: 4, sourdough: 1, milk: 1, halfAndHalf: 0.125 },
  },
  {
    id: "b-eggs-fruit",
    slot: "breakfast",
    name: "Eggs and fruit",
    detail: "4 eggs any style, a piece of fruit, glass of milk",
    calories: 600,
    protein: 33,
    groceries: { eggs: 4, fruit: 1, milk: 1, halfAndHalf: 0.125 },
  },
  {
    id: "b-yogurt-bowl",
    slot: "breakfast",
    name: "Yogurt bowl",
    detail: "1½ cups Greek yogurt, berries, 1 tbsp honey",
    calories: 500,
    protein: 30,
    groceries: { yogurt: 1.5, berries: 1, halfAndHalf: 0.125 },
  },
  {
    id: "b-busy",
    slot: "breakfast",
    name: "Busy morning",
    detail: "3 hard-boiled eggs, 1 cup Greek yogurt, a banana",
    calories: 575,
    protein: 38,
    groceries: { eggs: 3, yogurt: 1, bananas: 1, halfAndHalf: 0.125 },
    hardBoiled: 3,
  },
  {
    id: "b-cottage",
    slot: "breakfast",
    name: "Cottage cheese plate",
    detail: "1 cup cottage cheese, fruit, 2 hard-boiled eggs",
    calories: 490,
    protein: 37,
    groceries: { cottage: 1, eggs: 2, fruit: 1, halfAndHalf: 0.125 },
    hardBoiled: 2,
  },
  // ---------------- Lunch ----------------
  {
    id: "l-beef-bowl",
    slot: "lunch",
    name: "Beef bowl",
    detail: "6 oz seasoned ground beef, ½ cup rice, salsa, ¼ avocado, cheese",
    calories: 650,
    protein: 53,
    groceries: { groundBeefLean: 0.5, avocado: 0.25, shreddedCheese: 1 },
    prepCook: "groundBeefLean",
    riceCups: 0.5,
  },
  {
    id: "l-chicken-bowl",
    slot: "lunch",
    name: "Chicken bowl",
    detail: "6 oz shredded chicken thigh, ½ cup rice, salsa, ¼ avocado, cheese",
    calories: 580,
    protein: 51,
    groceries: { chickenThighs: 0.5, avocado: 0.25, shreddedCheese: 1 },
    prepCook: "chickenThighs",
    riceCups: 0.5,
  },
  {
    id: "l-steak-bowl",
    slot: "lunch",
    name: "Steak bowl",
    detail: "6 oz sliced steak, ½ cup rice, salsa, ¼ avocado, cheese",
    calories: 620,
    protein: 57,
    groceries: { steak: 0.5, avocado: 0.25, shreddedCheese: 1 },
    prepCook: "steak",
    riceCups: 0.5,
  },
  {
    id: "l-leftovers",
    slot: "lunch",
    name: "Leftovers",
    detail: "Last night's protein and potato",
    calories: 650,
    protein: 50,
    groceries: {},
    tip: "Cook a little extra protein the night before.",
  },
  {
    id: "l-out",
    slot: "lunch",
    name: "Eat out",
    detail: "A protein with rice or potato",
    calories: 800,
    protein: 45,
    groceries: {},
    tip: "Burrito bowl, burger without the bun, steak plate. Skip anything fried.",
  },
  // ---------------- Dinner ----------------
  {
    id: "d-steak",
    slot: "dinner",
    name: "Steak",
    detail: "8 oz steak, potato with butter, olives or cheese",
    calories: 690,
    protein: 66,
    groceries: { steak: 1 },
    potato: true,
    tip: "Cast-iron sear, 4-5 min a side, rest 5 min. 15 min.",
  },
  {
    id: "d-chicken-thighs",
    slot: "dinner",
    name: "Chicken thighs",
    detail: "8 oz chicken thighs, potato with butter, olives or cheese",
    calories: 655,
    protein: 58,
    groceries: { chickenThighs: 1.25 },
    potato: true,
    tip: "Sheet pan or air fryer at 425°F. 20-25 min.",
  },
  {
    id: "d-salmon",
    slot: "dinner",
    name: "Salmon",
    detail: "8 oz salmon, potato with butter, olives or cheese",
    calories: 705,
    protein: 56,
    groceries: { salmon: 1 },
    potato: true,
    tip: "Oven at 400°F, skin down. 12-15 min.",
  },
  {
    id: "d-burgers",
    slot: "dinner",
    name: "Burgers",
    detail: "2 patties with cheese, no bun, potato, pickles",
    calories: 755,
    protein: 48,
    groceries: { groundBeef: 1.25, cheeseSlices: 3 },
    potato: true,
    tip: "Pan or grill, 10 min. Hers gets the bun.",
  },
  {
    id: "d-pork-chops",
    slot: "dinner",
    name: "Pork chops",
    detail: "Bone-in pork chop, potato with butter, olives or cheese",
    calories: 655,
    protein: 62,
    groceries: { porkChops: 3 },
    potato: true,
    tip: "Sear, then oven at 400°F. 15 min.",
  },
  {
    id: "d-roast-chicken",
    slot: "dinner",
    name: "Roast chicken",
    detail: "8 oz roast chicken, potato with butter, olives or cheese",
    calories: 700,
    protein: 62,
    groceries: { wholeChicken: 1 },
    potato: true,
    tip: "425°F for about 75 min, hands-off. Leftovers cover a lunch or two.",
  },
  {
    id: "d-out",
    slot: "dinner",
    name: "Eat out or flex",
    detail: "A protein with potato or rice",
    calories: 850,
    protein: 50,
    groceries: {},
    tip: "Order the protein first. Skip fried sides.",
  },
];

const BY_ID = new Map(MEAL_OPTIONS.map((o) => [o.id, o]));

export function mealOption(id: string): MealOption | null {
  return BY_ID.get(id) ?? null;
}

export function optionsFor(slot: MealSlot): MealOption[] {
  return MEAL_OPTIONS.filter((o) => o.slot === slot);
}

export const SNACK_CALORIES = 250;
export const PROTEIN_TARGET = 180;

export type DayPlan = Record<MealSlot, string>;
/** Monday first. */
export type WeekPlan = DayPlan[];

/** The doc's defaults: rotating breakfasts, beef bowls on workdays, the dinner rotation. */
export function defaultWeek(): WeekPlan {
  const breakfasts = ["b-eggs-toast", "b-yogurt-bowl", "b-busy", "b-eggs-fruit", "b-busy", "b-eggs-toast", "b-eggs-toast"];
  const lunches = ["l-beef-bowl", "l-beef-bowl", "l-beef-bowl", "l-beef-bowl", "l-beef-bowl", "l-out", "l-leftovers"];
  const dinners = ["d-chicken-thighs", "d-steak", "d-salmon", "d-burgers", "d-out", "d-steak", "d-roast-chicken"];
  return breakfasts.map((b, i) => ({ breakfast: b, lunch: lunches[i], dinner: dinners[i] }));
}

/** Fills holes (unknown ids, short weeks) from the defaults. */
export function normalizeWeek(plan: unknown): WeekPlan {
  const base = defaultWeek();
  if (!Array.isArray(plan)) return base;
  return base.map((day, i) => {
    const d = (plan[i] ?? {}) as Partial<DayPlan>;
    const pick = (slot: MealSlot) => {
      const id = d[slot];
      const opt = typeof id === "string" ? mealOption(id) : null;
      return opt && opt.slot === slot ? opt.id : day[slot];
    };
    return { breakfast: pick("breakfast"), lunch: pick("lunch"), dinner: pick("dinner") };
  });
}

export function dayTotals(day: DayPlan): { calories: number; protein: number } {
  let calories = SNACK_CALORIES;
  let protein = 10; // a beef stick or cheese stick
  for (const slot of SLOTS) {
    const o = mealOption(day[slot]);
    if (o) {
      calories += o.calories;
      protein += o.protein;
    }
  }
  return { calories, protein };
}

export interface GroceryLine {
  key: ItemKey;
  name: string;
  section: GrocerySection;
  amount: string;
}

function roundUp(n: number, step: number): number {
  return Math.ceil(n / step - 1e-9) * step;
}

function formatAmount(item: Item, qty: number): string {
  if (item.pack) {
    const packs = Math.max(1, Math.ceil(qty / item.pack.size - 1e-9));
    return `${packs} ${packs === 1 ? item.pack.singular : item.pack.plural}`;
  }
  if (item.unit === "lb") {
    const lb = roundUp(qty, 0.25);
    return `${Number.isInteger(lb) ? lb : lb.toFixed(2).replace(/0$/, "")} lb`;
  }
  return String(Math.max(1, Math.ceil(qty - 1e-9)));
}

/** Everything the week's picks need, rolled up and grouped by store section. */
export function groceryList(week: WeekPlan): GroceryLine[] {
  const totals = new Map<ItemKey, number>();
  const add = (k: ItemKey, n: number) => totals.set(k, (totals.get(k) ?? 0) + n);
  for (const day of week) {
    for (const slot of SLOTS) {
      const o = mealOption(day[slot]);
      if (!o) continue;
      for (const [k, n] of Object.entries(o.groceries) as [ItemKey, number][]) add(k, n);
      if (o.potato) add("potatoes", 1);
    }
  }
  const lines: GroceryLine[] = [];
  for (const [key, qty] of totals) {
    if (qty <= 0) continue;
    const item: Item = ITEMS[key];
    lines.push({ key, name: item.name, section: item.section, amount: formatAmount(item, qty) });
  }
  const order = Object.keys(ITEMS);
  return lines.sort(
    (a, b) => SECTION_ORDER.indexOf(a.section) - SECTION_ORDER.indexOf(b.section) || order.indexOf(a.key) - order.indexOf(b.key)
  );
}

/** Bought every week no matter the picks. */
export const SNACK_STAPLES = ["Cucumbers (3-4)", "Cherry tomatoes (2 containers)", "Beef sticks, no seed oils (1 box)", "Cheese sticks", "Pickles and olives", "Pork rinds or beef chips (fried in their own fat)"];
/** Check you still have these; they last a few weeks. */
export const PANTRY_CHECK = ["Butter", "White rice", "Salsa (no oil on the label)", "Honey", "Dates", "Olive or avocado oil", "Salt", "Taco spices: chili powder, cumin, garlic powder, onion powder, oregano"];

export interface PrepStep {
  id: string;
  text: string;
}

/** Sunday prep worked out from the week (Monday-Saturday lunches and breakfasts). */
export function prepSteps(week: WeekPlan): PrepStep[] {
  const steps: PrepStep[] = [];
  const cook: Record<string, number> = {};
  let rice = 0;
  let eggs = 0;
  let potatoes = 0;
  let lunches = 0;
  for (const day of week) {
    for (const slot of SLOTS) {
      const o = mealOption(day[slot]);
      if (!o) continue;
      if (o.prepCook) cook[o.prepCook] = (cook[o.prepCook] ?? 0) + (o.groceries[o.prepCook] ?? 0);
      if (o.riceCups) rice += o.riceCups;
      if (o.hardBoiled) eggs += o.hardBoiled;
      if (o.potato) potatoes += 1;
      if (slot === "lunch" && o.prepCook) lunches += 1;
    }
  }
  const lb = (n: number) => `${roundUp(n, 0.25)} lb`.replace(".0 lb", " lb");
  if (potatoes > 0 || week[6].dinner === "d-roast-chicken") {
    const parts = [];
    if (week[6].dinner === "d-roast-chicken") parts.push("the whole chicken (Sunday dinner)");
    if (potatoes > 0) parts.push(`${potatoes} potatoes`);
    steps.push({ id: "oven", text: `Oven to 425°F. Roast ${parts.join(" and ")}. The potatoes reheat all week.` });
  }
  if (cook.groundBeefLean) steps.push({ id: "beef", text: `Brown ${lb(cook.groundBeefLean)} of 90/10 ground beef with taco seasoning (15 min).` });
  if (cook.chickenThighs) steps.push({ id: "chicken", text: `Bake ${lb(cook.chickenThighs)} of chicken thighs at 425°F for 20-25 min, then shred.` });
  if (cook.steak) steps.push({ id: "steak", text: `Sear ${lb(cook.steak)} of steak for bowls, rest it, slice thin.` });
  if (rice > 0) {
    const dry = roundUp(rice / 3, 0.5);
    steps.push({ id: "rice", text: `Cook ${dry} cup${dry === 1 ? "" : "s"} of dry rice (about ${roundUp(rice, 0.5)} cups cooked).` });
  }
  if (eggs > 0) steps.push({ id: "eggs", text: `Hard-boil ${roundUp(eggs, 6)} eggs: boil 10 min, then ice water.` });
  if (lunches > 0) steps.push({ id: "pack", text: `Pack ${lunches} lunch container${lunches === 1 ? "" : "s"} with protein and rice. Add avocado and salsa the morning you eat it.` });
  steps.push({ id: "veg", text: "Wash and slice cucumbers, rinse cherry tomatoes. Keep them at eye level in the fridge." });
  return steps;
}
