import { test } from "node:test";
import assert from "node:assert/strict";
import { IDEAS, SKIP_FOODS } from "./mealIdeas";
import { DEFAULT_TARGETS, balanceMeal, dailyCalories, dayTotals, foodMap, ideaMeal, mainItems, mealMacros, mealTarget } from "./mealPlan";
import { DEFAULT_ANSWERS, EATING_OUT, generateWeek, normalizeAnswers, suggestMeal } from "./mealWeek";

const foods = foodMap();
const target = mealTarget(DEFAULT_TARGETS);

test("every idea balances onto the meal target", () => {
  for (const idea of IDEAS) {
    const m = mealMacros(balanceMeal(ideaMeal(idea, foods), target, foods), foods);
    assert.ok(Math.abs(m.protein - target.protein) <= target.protein * 0.1, `${idea.id} protein ${m.protein}`);
    assert.ok(m.fat <= target.fat + 6, `${idea.id} fat ${m.fat}`);
    assert.ok(Math.abs(m.calories - target.calories) <= target.calories * 0.12, `${idea.id} calories ${m.calories}`);
  }
});

test("every idea uses real foods", () => {
  for (const idea of IDEAS) {
    for (const id of [...idea.protein, ...idea.carb, ...idea.fat, ...idea.extras.map(([x]) => x)]) assert.ok(foods.has(id), `${idea.id}: ${id}`);
    assert.ok(idea.protein.length > 0, idea.id);
  }
});

test("generated weeks land near the 40/40/20 targets", () => {
  for (const priority of ["budget", "variety", "new", "quality", "quick"] as const) {
    for (const chef of [1, 2, 3] as const) {
      const week = generateWeek({ ...DEFAULT_ANSWERS, priority, chef, lunches: "mix", breakfasts: "rotate" }, foods, DEFAULT_TARGETS, 3);
      for (const day of week) {
        const t = dayTotals(day, foods);
        assert.ok(Math.abs(t.protein - DEFAULT_TARGETS.protein) <= 15, `${priority}/${chef} protein ${t.protein}`);
        assert.ok(Math.abs(t.calories - dailyCalories(DEFAULT_TARGETS)) <= 175 && t.fat <= DEFAULT_TARGETS.fat + 15, `${priority}/${chef} calories ${t.calories}`);
      }
    }
  }
});

test("answers shape the week", () => {
  const a = { ...DEFAULT_ANSWERS, cuisines: ["mexican" as const], skip: ["pork", "fish"], nightsOut: [4], lunches: "prep" as const };
  const week = generateWeek(a, foods, DEFAULT_TARGETS, 11);
  const banned = new Set([...SKIP_FOODS.pork, ...SKIP_FOODS.fish]);
  for (const day of week) for (const meal of [day.breakfast, day.lunch, day.dinner]) for (const it of [...mainItems(meal), ...meal.extras]) assert.ok(!banned.has(it.id), it.id);
  assert.equal(week[4].dinner.name, EATING_OUT);
  assert.equal(mainItems(week[4].dinner).length, 0);
  // One prepped lunch Monday to Friday.
  assert.equal(new Set(week.slice(0, 5).map((d) => d.lunch.idea)).size, 1);
  assert.ok(IDEAS.find((x) => x.id === week[0].lunch.idea)!.prep);
  // Mexican shows up for dinner.
  const mexican = week.filter((d) => IDEAS.find((x) => x.id === d.dinner.idea)?.cuisine === "mexican").length;
  assert.ok(mexican >= 2, `mexican dinners ${mexican}`);
});

test("not chefy keeps it simple", () => {
  const week = generateWeek({ ...DEFAULT_ANSWERS, chef: 1 }, foods, DEFAULT_TARGETS, 5);
  for (const day of week) for (const meal of [day.breakfast, day.lunch, day.dinner]) assert.ok(IDEAS.find((x) => x.id === meal.idea)!.chef === 1, meal.idea);
});

test("swap gives a different idea, balanced", () => {
  const week = generateWeek(DEFAULT_ANSWERS, foods, DEFAULT_TARGETS, 2);
  const seen = [week[1].dinner.idea!];
  for (let k = 0; k < 5; k++) {
    const next = suggestMeal(week, 1, "dinner", DEFAULT_ANSWERS, foods, DEFAULT_TARGETS, seen, k);
    assert.ok(next && next.idea && !seen.includes(next.idea), `swap ${k}`);
    seen.push(next!.idea!);
    const m = mealMacros(next!, foods);
    assert.ok(Math.abs(m.protein - target.protein) <= 6);
  }
});

test("stored answers are repaired", () => {
  assert.deepEqual(normalizeAnswers(null), DEFAULT_ANSWERS);
  const a = normalizeAnswers({ priority: "new", cuisines: ["bbq", "klingon"], chef: 7, skip: ["pork", "x"], nightsOut: [2, 9] });
  assert.equal(a.priority, "new");
  assert.deepEqual(a.cuisines, ["bbq"]);
  assert.equal(a.chef, 1);
  assert.deepEqual(a.skip, ["pork"]);
  assert.deepEqual(a.nightsOut, [2]);
});
