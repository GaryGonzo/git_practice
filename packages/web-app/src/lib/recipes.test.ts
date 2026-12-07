import { test } from "node:test";
import assert from "node:assert/strict";
import { foodMap } from "./mealPlan";
import { RECIPES, recipeMacros, recipeMeal } from "./recipes";

const foods = foodMap();
const RANGE = { breakfast: [300, 500], lunch: [300, 520], dinner: [300, 520], snack: [130, 300], shake: [230, 420], creami: [200, 420] } as const;

test("ten recipes in each main section, five Creami pints", () => {
  for (const cat of ["breakfast", "lunch", "dinner", "snack", "shake"] as const) {
    assert.equal(RECIPES.filter((r) => r.cat === cat && !r.own).length, 10, cat);
  }
  assert.equal(RECIPES.filter((r) => r.cat === "creami").length, 5);
  assert.equal(new Set(RECIPES.map((r) => r.id)).size, RECIPES.length, "ids are unique");
});

test("every ingredient is a known food", () => {
  for (const r of RECIPES) for (const [id] of r.items) assert.ok(foods.has(id), `${r.id}: ${id}`);
});

test("servings land in their calorie range and fit 40/40/20", () => {
  for (const r of RECIPES) {
    const m = recipeMacros(r, foods);
    const [lo, hi] = RANGE[r.cat];
    // The player's own recipes keep their real portions.
    if (!r.own) assert.ok(m.calories >= lo && m.calories <= hi, `${r.id}: ${m.calories} cal`);
    assert.ok((m.fat * 9) / m.calories <= 0.33, `${r.id}: fat ${Math.round(((m.fat * 9) / m.calories) * 100)}%`);
    assert.ok((m.protein * 4) / m.calories >= 0.25, `${r.id}: protein ${Math.round(((m.protein * 4) / m.calories) * 100)}%`);
  }
});

test("mostly 40 minutes or less, with slow cooker and sheet pan options", () => {
  for (const r of RECIPES) assert.ok(r.minutes <= 40, `${r.id}: ${r.minutes} min`);
  assert.ok(RECIPES.filter((r) => r.method === "slow-cooker").length >= 2);
  assert.ok(RECIPES.filter((r) => r.method === "sheet-pan").length >= 2);
});

test("a recipe drops into the planner with its foods sorted", () => {
  const r = RECIPES.find((x) => x.id === "sheet-pan-steak-potatoes")!;
  const meal = recipeMeal(r, foods);
  assert.equal(meal.name, r.title);
  assert.equal(meal.recipe, r.id);
  assert.deepEqual(meal.protein.map((x) => x.id), ["sirloin"]);
  assert.deepEqual(meal.carb.map((x) => x.id), ["potato"]);
  assert.deepEqual(meal.fat.map((x) => x.id), ["olive-oil"]);
  assert.deepEqual(meal.extras.map((x) => x.id), ["green-beans"]);
});
