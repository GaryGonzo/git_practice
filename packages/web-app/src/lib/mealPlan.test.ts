import { test } from "node:test";
import assert from "node:assert/strict";
import { dayTotals, defaultWeek, groceryList, normalizeWeek, optionsFor, prepSteps, MEAL_OPTIONS } from "./mealPlan.ts";

test("default week: 7 days, every pick is a real option for its slot", () => {
  const week = defaultWeek();
  assert.equal(week.length, 7);
  for (const day of week) {
    for (const slot of ["breakfast", "lunch", "dinner"] as const) {
      assert.ok(optionsFor(slot).some((o) => o.id === day[slot]), `${slot} ${day[slot]}`);
    }
  }
});

test("a normal day lands near the targets", () => {
  const t = dayTotals(defaultWeek()[1]); // Tue: yogurt bowl, beef bowl, steak
  assert.ok(t.calories > 1900 && t.calories < 2300, String(t.calories));
  assert.ok(t.protein >= 150, String(t.protein));
});

test("grocery list rolls amounts into packs and follows the picks", () => {
  const week = defaultWeek();
  const list = groceryList(week);
  const get = (name: string) => list.find((l) => l.name.startsWith(name))?.amount;
  // 5 beef bowls x 0.5 lb
  assert.equal(get("Ground beef 90/10"), "2.5 lb");
  // eggs: 4+3+4+3+4+4 = 22 -> 2 dozen
  assert.equal(get("Eggs"), "2 dozen");
  assert.equal(get("Potatoes"), "6"); // every dinner but Friday out
  // swapping Wednesday's salmon for steak removes salmon and adds steak
  const swapped = week.map((d, i) => (i === 2 ? { ...d, dinner: "d-steak" } : d));
  const after = groceryList(swapped);
  assert.equal(after.find((l) => l.name === "Salmon"), undefined);
  assert.equal(after.find((l) => l.name.startsWith("Steak"))?.amount, "3 lb");
});

test("prep follows the picks", () => {
  const steps = prepSteps(defaultWeek()).map((s) => s.text).join("\n");
  assert.match(steps, /Brown 2.5 lb of 90\/10 ground beef/);
  assert.match(steps, /Hard-boil 6 eggs/);
  assert.match(steps, /whole chicken/);
  assert.match(steps, /Pack 5 lunch containers/);
});

test("normalizeWeek repairs bad data from storage", () => {
  const w = normalizeWeek([{ breakfast: "d-steak", lunch: "nope" }]);
  assert.equal(w.length, 7);
  assert.equal(w[0].breakfast, defaultWeek()[0].breakfast);
  assert.equal(normalizeWeek(null).length, 7);
  assert.ok(MEAL_OPTIONS.length > 10);
});
