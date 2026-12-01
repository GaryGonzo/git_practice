// Golfable Fuel: "Plan a new week" and "Swap".
//
// Picks meal ideas from mealIdeas.ts using the answers to a few questions
// (priority, cuisines, how much cooking, lunches, breakfasts, skips, nights
// out), then balances each one to the day's targets.

import { IDEAS, SKIP_FOODS, ideaFoods, type Cuisine, type MealIdea } from "./mealIdeas";
import { DEFAULT_TARGETS, EMPTY_MEAL, SLOTS, balanceMeal, ideaMeal, mealTarget, type DailyTargets, type FoodMap, type Meal, type MealSlot, type WeekPlan } from "./mealPlan";

export type Priority = "budget" | "variety" | "new" | "quality" | "quick";
export type SkipKey = keyof typeof SKIP_FOODS;

export interface WeekAnswers {
  priority: Priority;
  /** Empty means anything goes. */
  cuisines: Cuisine[];
  chef: 1 | 2 | 3;
  lunches: "prep" | "mix";
  breakfasts: "same" | "rotate";
  skip: string[];
  /** Days (Monday = 0) with no dinner to cook. */
  nightsOut: number[];
}

export const DEFAULT_ANSWERS: WeekAnswers = {
  priority: "variety",
  cuisines: [],
  chef: 1,
  lunches: "prep",
  breakfasts: "same",
  skip: [],
  nightsOut: [],
};

export const EATING_OUT = "Eating out";

/** Small seeded random, so a seed gives the same week every time. */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function allowed(idea: MealIdea, a: WeekAnswers, foods: FoodMap): boolean {
  const banned = new Set(a.skip.flatMap((k) => SKIP_FOODS[k] ?? []));
  // Every protein and carb must exist; skipped foods rule the idea out.
  if (![...idea.protein, ...idea.carb].every((id) => foods.has(id))) return false;
  return !ideaFoods(idea).some((id) => banned.has(id));
}

interface Ctx {
  /** Idea ids already in the week, with counts. */
  used: Map<string, number>;
  /** Main proteins already in the week, with counts. */
  proteins: Map<string, number>;
  /** Count of chef 2+ dinners so far. */
  fancyDinners: number;
}

function score(idea: MealIdea, a: WeekAnswers, ctx: Ctx, rand: () => number, weekend: boolean): number {
  let s = rand() * 1.5;
  if (a.cuisines.length) {
    if (a.cuisines.includes(idea.cuisine)) s += 3;
    else if (idea.cuisine === "any") s += 0.5;
    else s -= 2.5;
  }
  const over = idea.chef - a.chef;
  if (over > 0) s -= 4 * over;
  if (a.chef === 1 && idea.chef === 1) s += 1;
  if (a.chef === 3 && idea.chef >= 2) s += idea.chef === 3 ? 1.5 : 0.75;
  if (a.chef === 2 && idea.slot === "dinner" && idea.chef >= 2) s += ctx.fancyDinners < 3 ? (weekend ? 1.5 : 0.75) : -3;
  switch (a.priority) {
    case "budget":
      s -= 1.5 * (idea.cost - 1);
      break;
    case "quality":
      s += 1.2 * (idea.cost - 1);
      break;
    case "new":
      if (idea.fresh) s += 3;
      break;
    case "quick":
      s -= 1.5 * (idea.chef - 1);
      break;
  }
  const repeats = ctx.used.get(idea.id) ?? 0;
  s -= (a.priority === "variety" || a.priority === "new" ? 6 : 3.5) * repeats;
  // Reusing a protein keeps the grocery list short, but not every night.
  const seen = ctx.proteins.get(idea.protein[0]) ?? 0;
  if (seen > 0 && (a.chef === 1 || a.priority === "budget" || a.priority === "quick")) s += 0.75;
  if (seen > 0 && a.priority === "variety") s -= 1.5;
  if (seen >= 2) s -= 1.5 * (seen - 1);
  return s;
}

function best(slot: MealSlot, a: WeekAnswers, ctx: Ctx, rand: () => number, foods: FoodMap, opts: { weekend?: boolean; prepOnly?: boolean; exclude?: string[] } = {}): MealIdea | null {
  let top: MealIdea | null = null;
  let topScore = -Infinity;
  for (const idea of IDEAS) {
    if (idea.slot !== slot || !allowed(idea, a, foods)) continue;
    if (opts.prepOnly && !idea.prep) continue;
    if (opts.exclude?.includes(idea.id)) continue;
    const sc = score(idea, a, ctx, rand, !!opts.weekend);
    if (sc > topScore) {
      topScore = sc;
      top = idea;
    }
  }
  return top;
}

function note(ctx: Ctx, idea: MealIdea) {
  ctx.used.set(idea.id, (ctx.used.get(idea.id) ?? 0) + 1);
  const main = idea.protein[0];
  if (main) ctx.proteins.set(main, (ctx.proteins.get(main) ?? 0) + 1);
  if (idea.slot === "dinner" && idea.chef >= 2) ctx.fancyDinners += 1;
}

const isWeekend = (i: number) => i >= 5;

/** A fresh week from the answers. Same seed, same week. */
export function generateWeek(a: WeekAnswers, foods: FoodMap, targets: DailyTargets = DEFAULT_TARGETS, seed = 1): WeekPlan {
  const rand = rng(seed);
  const t = mealTarget(targets);
  const ctx: Ctx = { used: new Map(), proteins: new Map(), fancyDinners: 0 };
  const picks: Record<MealSlot, (MealIdea | null)[]> = { breakfast: [], lunch: [], dinner: [] };

  // Dinners first: they set the week's proteins, and lunches can lean on them.
  for (let i = 0; i < 7; i++) {
    if (a.nightsOut.includes(i)) {
      picks.dinner.push(null);
      continue;
    }
    const idea = best("dinner", a, ctx, rand, foods, { weekend: i >= 4 });
    picks.dinner.push(idea);
    if (idea) note(ctx, idea);
  }

  // Lunches: one batch for the workweek, or something different most days.
  if (a.lunches === "prep") {
    const batch = best("lunch", a, ctx, rand, foods, { prepOnly: true }) ?? best("lunch", a, ctx, rand, foods);
    for (let i = 0; i < 5; i++) {
      picks.lunch.push(batch);
      if (batch) note(ctx, batch);
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const idea = best("lunch", a, ctx, rand, foods);
      picks.lunch.push(idea);
      if (idea) note(ctx, idea);
    }
  }
  for (let i = 5; i < 7; i++) {
    const idea = best("lunch", a, ctx, rand, foods, { weekend: true });
    picks.lunch.push(idea);
    if (idea) note(ctx, idea);
  }

  // Breakfasts: one quick weekday breakfast, or a rotation. Weekends get their own.
  if (a.breakfasts === "same") {
    const weekday = best("breakfast", { ...a, chef: 1 }, ctx, rand, foods);
    for (let i = 0; i < 5; i++) {
      picks.breakfast.push(weekday);
      if (weekday) note(ctx, weekday);
    }
  } else {
    for (let i = 0; i < 5; i++) {
      const idea = best("breakfast", a, ctx, rand, foods);
      picks.breakfast.push(idea);
      if (idea) note(ctx, idea);
    }
  }
  for (let i = 5; i < 7; i++) {
    const idea = best("breakfast", a, ctx, rand, foods, { weekend: true });
    picks.breakfast.push(idea);
    if (idea) note(ctx, idea);
  }

  return Array.from({ length: 7 }, (_, i) => {
    const day = {} as WeekPlan[number];
    for (const slot of SLOTS) {
      const idea = picks[slot][i];
      if (idea) day[slot] = balanceMeal(ideaMeal(idea, foods), t, foods);
      else day[slot] = slot === "dinner" && a.nightsOut.includes(i) ? { ...EMPTY_MEAL, name: EATING_OUT } : { ...EMPTY_MEAL };
    }
    return day;
  });
}

/**
 * Another idea for one meal, fitting the answers and the rest of the week.
 * `skip` holds ideas already offered, so repeated swaps keep moving.
 */
export function suggestMeal(
  week: WeekPlan,
  dayIndex: number,
  slot: MealSlot,
  a: WeekAnswers,
  foods: FoodMap,
  targets: DailyTargets = DEFAULT_TARGETS,
  skip: string[] = [],
  seed = Date.now(),
): Meal | null {
  const rand = rng(seed);
  const ctx: Ctx = { used: new Map(), proteins: new Map(), fancyDinners: 0 };
  week.forEach((day, i) =>
    SLOTS.forEach((s) => {
      if (i === dayIndex && s === slot) return;
      const id = day[s].idea;
      const idea = id ? IDEAS.find((x) => x.id === id) : undefined;
      if (idea) note(ctx, idea);
    }),
  );
  const current = week[dayIndex]?.[slot]?.idea;
  const exclude = [...skip, ...(current ? [current] : [])];
  const idea =
    best(slot, a, ctx, rand, foods, { weekend: isWeekend(dayIndex), exclude }) ??
    best(slot, { ...DEFAULT_ANSWERS, skip: a.skip }, ctx, rand, foods, { exclude: current ? [current] : [] });
  if (!idea) return null;
  return balanceMeal(ideaMeal(idea, foods), mealTarget(targets), foods);
}

/** Repairs stored answers. */
export function normalizeAnswers(x: unknown): WeekAnswers {
  const a = { ...DEFAULT_ANSWERS };
  if (!x || typeof x !== "object") return a;
  const o = x as Record<string, unknown>;
  const pri: Priority[] = ["budget", "variety", "new", "quality", "quick"];
  if (pri.includes(o.priority as Priority)) a.priority = o.priority as Priority;
  const cuisines: Cuisine[] = ["american", "mexican", "mediterranean", "italian", "bbq", "asian"];
  if (Array.isArray(o.cuisines)) a.cuisines = o.cuisines.filter((c): c is Cuisine => cuisines.includes(c as Cuisine));
  if (o.chef === 1 || o.chef === 2 || o.chef === 3) a.chef = o.chef;
  if (o.lunches === "prep" || o.lunches === "mix") a.lunches = o.lunches;
  if (o.breakfasts === "same" || o.breakfasts === "rotate") a.breakfasts = o.breakfasts;
  if (Array.isArray(o.skip)) a.skip = o.skip.filter((k): k is string => typeof k === "string" && k in SKIP_FOODS);
  if (Array.isArray(o.nightsOut)) a.nightsOut = o.nightsOut.filter((d): d is number => Number.isInteger(d) && d >= 0 && d < 7);
  return a;
}
