import { test } from "node:test";
import assert from "node:assert/strict";
import {
  balanceMeal,
  dayTotals,
  defaultWeek,
  foodMap,
  FOODS,
  formatAmount,
  groceryList,
  groceryShareText,
  mealMacros,
  mealTarget,
  normalizeWeek,
  prepSteps,
  DEFAULT_TARGETS,
  type Meal,
} from "./mealPlan.ts";

const foods = foodMap();
// Balance tests use fixed targets so they don't move with the defaults.
const target = mealTarget({ protein: 190, carbs: 150, fat: 80 });

test("catalog: ids unique, servings sane, the asked-for foods are there", () => {
  const ids = new Set(FOODS.map((f) => f.id));
  assert.equal(ids.size, FOODS.length);
  for (const f of FOODS) {
    assert.ok(f.serving > 0 && f.step > 0, f.id);
    assert.ok(f.protein >= 0 && f.carbs >= 0 && f.fat >= 0, f.id);
  }
  for (const id of ["couscous", "orzo", "chicken-thigh-bone-in", "chicken-thigh-boneless"]) assert.ok(ids.has(id), id);
});

test("meal target: what's left after snacks, split three ways", () => {
  // (190 - 40) / 3, (150 - 50) / 3, (80 - 10) / 3
  assert.deepEqual([target.protein, target.carbs, target.fat], [50, 33, 23]);
});

test("balance lands a steak-and-potato dinner near the target", () => {
  const meal: Meal = {
    protein: [{ id: "sirloin", amount: 8 }],
    carb: [{ id: "potato", amount: 1 }],
    fat: [{ id: "butter", amount: 1 }],
    extras: [],
  };
  const b = balanceMeal(meal, target, foods);
  const m = mealMacros(b, foods);
  assert.ok(Math.abs(m.protein - target.protein) <= 6, `protein ${m.protein}`);
  assert.ok(Math.abs(m.carbs - target.carbs) <= 10, `carbs ${m.carbs}`);
  assert.ok(Math.abs(m.fat - target.fat) <= 6, `fat ${m.fat}`);
  // portions land on each food's step
  assert.equal(b.protein[0].amount % 0.5, 0);
  assert.equal(b.carb[0].amount % 0.5, 0);
});

test("balance keeps extras and counts them", () => {
  const meal: Meal = {
    protein: [{ id: "ground-beef-90", amount: 6 }],
    carb: [{ id: "white-rice", amount: 0.75 }],
    fat: [{ id: "avocado", amount: 0.25 }],
    extras: [{ id: "cheddar", amount: 1 }],
  };
  const b = balanceMeal(meal, target, foods);
  assert.deepEqual(b.extras, meal.extras);
  const m = mealMacros(b, foods);
  assert.ok(Math.abs(m.protein - target.protein) <= 10, `protein ${m.protein}`);
});

test("default week is balanced and days land near the daily targets", () => {
  const week = defaultWeek();
  assert.equal(week.length, 7);
  for (const day of week) {
    const t = dayTotals(day, foods);
    // Fatty animal foods overshoot a 60 g fat target a little; protein holds.
    assert.ok(t.protein > 155 && t.protein < 215, `protein ${t.protein}`);
    assert.ok(t.calories > 1850 && t.calories < 2450, `calories ${t.calories}`);
  }
});

test("grocery list follows the picks; dinner proteins for two", () => {
  const week = defaultWeek();
  const one = groceryList(week, foods, false);
  const two = groceryList(week, foods, true);
  const lb = (list: typeof one, key: string) => parseFloat(list.find((l) => l.key === key)!.amount);
  assert.ok(lb(two, "sirloin") > lb(one, "sirloin"));
  assert.match(one.find((l) => l.key === "eggs")!.amount, /dozen/);
  assert.match(one.find((l) => l.key === "white-rice")!.amount, /cups dry/);
});

test("prep follows the lunches", () => {
  const text = prepSteps(defaultWeek(), foods)
    .map((s) => s.text)
    .join("\n");
  assert.match(text, /ground beef 93\/7 for lunches/);
  assert.match(text, /Pack 5 lunch containers/);
  assert.match(text, /Bake \d+ potato/);
});

test("old option-id plans and junk fall back to defaults", () => {
  const w = normalizeWeek(
    [
      {
        breakfast: "b-eggs-toast",
        lunch: { protein: { id: "nope" }, extras: [] },
      },
    ],
    foods,
  );
  assert.equal(w.length, 7);
  assert.equal(w[0].breakfast.protein[0]?.id, "eggs");
  assert.deepEqual(w[0].lunch.protein, []);
  assert.equal(normalizeWeek(null, foods).length, 7);
});

test("balance sizes every item when a group has several", () => {
  const meal: Meal = {
    protein: [
      { id: "eggs", amount: 3 },
      { id: "bacon", amount: 3 },
    ],
    carb: [
      { id: "sourdough", amount: 1 },
      { id: "berries", amount: 1 },
    ],
    fat: [],
    extras: [{ id: "coffee-half-half", amount: 1 }],
  };
  const b = balanceMeal(meal, target, foods);
  assert.equal(b.protein.length, 2);
  assert.equal(b.carb.length, 2);
  for (const it of [...b.protein, ...b.carb]) assert.ok(it.amount > 0, it.id);
  const m = mealMacros(b, foods);
  assert.ok(Math.abs(m.protein - target.protein) <= 10, `protein ${m.protein}`);
  assert.ok(Math.abs(m.calories - target.calories) <= 120, `calories ${m.calories}`);
});

test("older one-item saves still load; lists keep every pick", () => {
  const w = normalizeWeek(
    [
      {
        breakfast: {
          protein: { id: "eggs", amount: 4 },
          carb: null,
          fat: null,
          extras: [],
        },
        lunch: {
          protein: [
            { id: "sirloin", amount: 6 },
            { id: "shrimp", amount: 3 },
          ],
          carb: [],
          fat: [],
          extras: [],
        },
      },
    ],
    foods,
  );
  assert.deepEqual(w[0].breakfast.protein, [{ id: "eggs", amount: 4 }]);
  assert.deepEqual(
    w[0].lunch.protein.map((p) => p.id),
    ["sirloin", "shrimp"],
  );
});

test("amounts read naturally", () => {
  assert.equal(formatAmount(foods.get("white-rice")!, 0.75), "¾ cup");
  assert.equal(formatAmount(foods.get("white-rice")!, 1.5), "1½ cups");
  assert.equal(formatAmount(foods.get("eggs")!, 3), "3 eggs");
  assert.equal(formatAmount(foods.get("sirloin")!, 7.5), "7½ oz");
});

test("shared grocery list leaves out what's checked off", () => {
  const lines = groceryList(defaultWeek(), foods, true);
  const first = lines[0];
  const text = groceryShareText("Grocery list", lines, [`g:${first.key}`, "s:Rice cakes"], ["Rice cakes", "Fruit"], ["Salt"]);
  assert.ok(text.startsWith("Grocery list\n"));
  assert.ok(!text.includes(`• ${first.name}:`), "checked item is gone");
  assert.ok(text.includes(`• ${lines[1].name}: ${lines[1].amount}`));
  assert.ok(text.includes("SNACKS\n• Fruit") && !text.includes("Rice cakes"));
  assert.ok(text.includes("CHECK THE PANTRY\n• Salt"));
});
