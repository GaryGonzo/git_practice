import { useEffect, useMemo, useRef, useState } from "react";
import { useAuth } from "../../lib/AuthProvider";
import {
  getFitMealPrefs,
  getFitMealWeek,
  getFitNutritionPlan,
  saveFitMacroTargets,
  saveFitMealPrefs,
  saveFitMealWeek,
  todayISO,
  type FitMealPrefs,
} from "../../lib/golfableApi";
import { weekStart } from "../../lib/fitConsistency";
import {
  MAIN_CATS,
  type MainCat,
  mainItems,
  balanceMeal,
  CAT_LABEL,
  caloriesOf,
  dailyCalories,
  dayTotals,
  DEFAULT_TARGETS,
  defaultWeek,
  foodMap,
  formatAmount,
  groceryList,
  groceryShareText,
  itemMacros,
  mealMacros,
  mealSummary,
  mealTarget,
  normalizeWeek,
  PANTRY_CHECK,
  prepSteps,
  roundToStep,
  SECTION_LABEL,
  SECTION_ORDER,
  servingCalories,
  SLOT_LABEL,
  SLOTS,
  SNACK_ALLOWANCE,
  SNACK_STAPLES,
  type DailyTargets,
  type Food,
  type FoodCat,
  type FoodMap,
  type Macros,
  type Meal,
  type MealSlot,
  type WeekPlan,
} from "../../lib/mealPlan";
import { IDEA_MAP, type Cuisine } from "../../lib/mealIdeas";
import { METHOD_LABEL, RECIPE_MAP } from "../../lib/recipes";
import { RecipesTab } from "./FuelRecipes";
import { TrackTab } from "./FuelTrack";
import { DEFAULT_ANSWERS, EATING_OUT, generateWeek, normalizeAnswers, suggestMeal, type Priority, type WeekAnswers } from "../../lib/mealWeek";
import { ChevronLeft, ChevronRight, PageHeader } from "../../components/ui";

// Golfable Fuel: Track (daily log, week view, goal line -- FuelTrack.tsx)
// and Build your week.
// Plan: 7 days x 3 meals. "Plan a new week" asks a few questions and fills
// the week from meal ideas; any meal can be swapped for another idea.
// Each meal = proteins, carbs and fats (picked from dropdowns with All /
// Recent / Favorites, or added by hand) plus extras.
// "Balance" sets the portions to hit the meal's share of the daily targets.
// Groceries and Sunday prep are worked out from the picks.

type Tab = "track" | "plan" | "recipes" | "groceries" | "prep";
const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

interface WeekState {
  weekStart: string;
  plan: WeekPlan;
  groceryChecked: string[];
  prepChecked: string[];
}

function addDaysISO(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function shortDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

const r = (n: number) => Math.round(n);

// Last answers to "Plan a new week": a per-device convenience, so swaps and
// the next plan start from them. Safe to lose.
const ANSWERS_KEY = "golfable.fuel.answers";
function loadAnswers(): WeekAnswers {
  try {
    return normalizeAnswers(JSON.parse(localStorage.getItem(ANSWERS_KEY) ?? "null"));
  } catch {
    return DEFAULT_ANSWERS;
  }
}
function storeAnswers(a: WeekAnswers) {
  try {
    localStorage.setItem(ANSWERS_KEY, JSON.stringify(a));
  } catch {
    // Private mode or storage blocked: fine.
  }
}

function ShareIcon() {
  return (
    <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M12 15V3M7.5 7.5L12 3l4.5 4.5M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7" />
    </svg>
  );
}

function SwapIcon({ className = "h-4 w-4" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M4 9h13l-3.5-3.5M20 15H7l3.5 3.5" />
    </svg>
  );
}

function MacroLine({ m, className = "" }: { m: Macros; className?: string }) {
  return (
    <span className={`font-label text-sm font-semibold text-neutral-500 ${className}`}>
      {r(m.protein)}P · {r(m.carbs)}C · {r(m.fat)}F · {m.calories.toLocaleString()} cal
    </span>
  );
}

function Sheet({ children, onClose, label, tall = false }: { children: React.ReactNode; onClose: () => void; label: string; tall?: boolean }) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/60" onClick={onClose}>
      <div
        className={`flex w-full max-w-md flex-col rounded-t-3xl bg-[#f7f8f6] ${tall ? "h-[94vh]" : "max-h-[90vh]"}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={label}
      >
        {children}
      </div>
    </div>
  );
}

function CheckRow({ checked, onToggle, children }: { checked: boolean; onToggle: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className="flex w-full items-start gap-3 px-4 py-3 text-left active:bg-neutral-50"
    >
      <span
        aria-hidden="true"
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-md border-2 ${checked ? "border-brand bg-brand text-white" : "border-neutral-300"}`}
      >
        {checked && (
          <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth={3}>
            <path d="M5 12l5 5 9-10" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        )}
      </span>
      <span className={`min-w-0 flex-1 ${checked ? "text-neutral-400 line-through" : ""}`}>{children}</span>
    </button>
  );
}

function Star({ on }: { on: boolean }) {
  return (
    <svg viewBox="0 0 24 24" className="h-5 w-5" fill={on ? "currentColor" : "none"} stroke="currentColor" strokeWidth={1.8} aria-hidden="true">
      <path d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z" strokeLinejoin="round" />
    </svg>
  );
}

// ---------------------------------------------------------------------------
// Add a food

function AddFoodForm({ cat, onSave, onCancel }: { cat: FoodCat; onSave: (food: Food) => void; onCancel: () => void }) {
  const [name, setName] = useState("");
  const [category, setCategory] = useState<FoodCat>(cat);
  const [serving, setServing] = useState("1");
  const [unit, setUnit] = useState(cat === "protein" ? "oz" : cat === "fat" ? "tbsp" : "cup");
  const [p, setP] = useState("");
  const [c, setC] = useState("");
  const [fat, setFat] = useState("");
  const num = (s: string) => Math.max(0, Number(s) || 0);
  const cal = caloriesOf(num(p), num(c), num(fat));
  const ok = name.trim().length > 1 && num(serving) > 0;

  function save() {
    const s = num(serving);
    const step = unit === "oz" ? 0.5 : unit === "cup" || unit === "cups" ? 0.25 : s >= 2 ? 1 : 0.5;
    onSave({
      id: `custom-${Date.now().toString(36)}`,
      name: name.trim(),
      cat: category,
      unit: unit.trim() || "serving",
      serving: s,
      step,
      protein: num(p),
      carbs: num(c),
      fat: num(fat),
      section: category === "protein" ? "meat" : category === "fat" ? "dairy" : "pantry",
      custom: true,
    });
  }

  const field = "font-body focus:border-brand mt-1 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base outline-none";
  return (
    <div className="px-4 pb-6">
      <p className="font-display text-3xl leading-none">Add a food</p>
      <p className="font-body mt-1 text-sm text-neutral-500">Use the label, or a quick search for the macros. It saves to your list.</p>
      <label className="font-label mt-3 block text-sm font-semibold text-neutral-700">
        Name
        <input className={field} value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Ground bison" aria-label="Food name" />
      </label>
      <div className="mt-3 grid grid-cols-4 gap-1 rounded-full bg-neutral-200/70 p-1">
        {(["protein", "carb", "fat", "extra"] as FoodCat[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setCategory(k)}
            className={`font-label rounded-full py-1.5 text-sm font-bold ${category === k ? "text-brand bg-white shadow-sm" : "text-neutral-600"}`}
          >
            {CAT_LABEL[k]}
          </button>
        ))}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <label className="font-label text-sm font-semibold text-neutral-700">
          Serving
          <input className={field} inputMode="decimal" value={serving} onChange={(e) => setServing(e.target.value)} aria-label="Serving amount" />
        </label>
        <label className="font-label text-sm font-semibold text-neutral-700">
          Unit
          <input className={field} value={unit} onChange={(e) => setUnit(e.target.value)} placeholder="oz, cup, slice" aria-label="Serving unit" />
        </label>
      </div>
      <div className="mt-3 grid grid-cols-3 gap-2">
        {(
          [
            ["Protein (g)", p, setP],
            ["Carbs (g)", c, setC],
            ["Fat (g)", fat, setFat],
          ] as [string, string, (v: string) => void][]
        ).map(([label, v, set]) => (
          <label key={label} className="font-label text-sm font-semibold text-neutral-700">
            {label}
            <input className={field} inputMode="decimal" value={v} onChange={(e) => set(e.target.value)} aria-label={label} />
          </label>
        ))}
      </div>
      <p className="font-label mt-2 text-sm font-semibold text-neutral-500">About {cal} calories per serving</p>
      <button
        type="button"
        disabled={!ok}
        onClick={save}
        className="font-label bg-brand mt-4 min-h-12 w-full rounded-full text-base font-bold text-white disabled:opacity-40"
      >
        Save food
      </button>
      <button type="button" onClick={onCancel} className="font-label mt-1 min-h-11 w-full text-sm font-bold text-neutral-500">
        Back to the list
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Food picker: All / Recent / Favorites, search, add your own.

function FoodPicker({
  cat,
  foods,
  prefs,
  current,
  taken,
  allowNone,
  onPick,
  onToggleFavorite,
  onAddFood,
  onClose,
}: {
  cat: FoodCat;
  foods: FoodMap;
  prefs: FitMealPrefs;
  current: string | null;
  /** Already in this group of the meal. */
  taken: string[];
  allowNone: boolean;
  onPick: (id: string | null) => void;
  onToggleFavorite: (id: string) => void;
  onAddFood: (food: Food) => void;
  onClose: () => void;
}) {
  const [view, setView] = useState<"all" | "recent" | "favorites">("all");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  // Extras can be anything; the main three stick to their category.
  const pool = [...foods.values()].filter((x) => (cat === "extra" ? true : x.cat === cat));
  const sortExtrasFirst = (list: Food[]) =>
    cat === "extra" ? [...list.filter((x) => x.cat === "extra"), ...list.filter((x) => x.cat !== "extra")] : list;
  let list: Food[];
  if (view === "recent") list = prefs.recents.map((id) => foods.get(id)).filter((x): x is Food => !!x && pool.includes(x));
  else if (view === "favorites") list = pool.filter((x) => prefs.favorites.includes(x.id));
  else list = sortExtrasFirst(pool);
  const query = q.trim().toLowerCase();
  if (query) list = list.filter((x) => x.name.toLowerCase().includes(query));

  return (
    <Sheet onClose={onClose} label={`Choose ${CAT_LABEL[cat].toLowerCase()}`} tall>
      {adding ? (
        <div className="overflow-y-auto pt-5">
          <AddFoodForm
            cat={cat}
            onCancel={() => setAdding(false)}
            onSave={(food) => {
              onAddFood(food);
              setAdding(false);
              if (cat === "extra" || food.cat === cat) onPick(food.id);
            }}
          />
        </div>
      ) : (
        <>
          <div className="flex-none px-4 pt-5">
            <div className="flex items-baseline justify-between">
              <p className="font-display text-3xl leading-none">{cat === "extra" ? "Add an extra" : `Choose ${CAT_LABEL[cat].toLowerCase()}`}</p>
              <button type="button" onClick={onClose} className="font-label text-sm font-bold text-neutral-500">
                Close
              </button>
            </div>
            <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-neutral-200/70 p-1" role="tablist">
              {(
                [
                  ["all", "All"],
                  ["recent", "Recent"],
                  ["favorites", "Favorites"],
                ] as const
              ).map(([v, label]) => (
                <button
                  key={v}
                  type="button"
                  role="tab"
                  aria-selected={view === v}
                  onClick={() => setView(v)}
                  className={`font-label rounded-full py-2 text-sm font-bold ${view === v ? "text-brand bg-white shadow-sm" : "text-neutral-600"}`}
                >
                  {label}
                </button>
              ))}
            </div>
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Search"
              aria-label="Search foods"
              className="font-body focus:border-brand mt-2 w-full rounded-xl border border-neutral-300 bg-white px-3 py-2 text-base outline-none"
            />
          </div>
          <div className="mt-2 min-h-0 flex-1 overflow-y-auto px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            {allowNone && view === "all" && !query && (
              <button
                type="button"
                onClick={() => onPick(null)}
                className="mb-2 w-full rounded-2xl bg-white px-4 py-3 text-left ring-1 ring-black/[0.06]"
              >
                <span className="font-label text-base font-bold">Remove</span>
                <span className="font-body ml-2 text-sm text-neutral-500">take this out of the meal</span>
              </button>
            )}
            {list.length === 0 && (
              <p className="font-body py-6 text-center text-sm text-neutral-500">
                {view === "recent"
                  ? "Nothing yet. Foods you pick show up here."
                  : view === "favorites"
                    ? "Tap the star on a food to keep it here."
                    : "No match."}
              </p>
            )}
            <div className="divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
              {list.map((food) => {
                const fav = prefs.favorites.includes(food.id);
                return (
                  <div key={food.id} className={`flex items-center gap-2 pr-2 ${food.id === current ? "bg-brand/5" : ""}`}>
                    <button type="button" onClick={() => onPick(food.id)} className="min-w-0 flex-1 px-4 py-2.5 text-left active:bg-neutral-50">
                      <span className="font-label block text-[1.02rem] leading-tight font-bold">
                        {food.name}
                        {taken.includes(food.id) && <span className="text-brand ml-1.5 text-xs font-semibold">in meal</span>}
                        {food.custom && <span className="ml-1.5 text-xs font-semibold text-neutral-400">yours</span>}
                      </span>
                      <span className="font-body block text-xs text-neutral-500">
                        {formatAmount(food, food.serving)}
                        {food.note ? ` (${food.note})` : ""} · ~{servingCalories(food)} cal · {r(food.protein)}P {r(food.carbs)}C {r(food.fat)}F
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onToggleFavorite(food.id)}
                      aria-label={fav ? `Remove ${food.name} from favorites` : `Add ${food.name} to favorites`}
                      className={`flex h-10 w-10 flex-none items-center justify-center rounded-full ${fav ? "text-gold" : "text-neutral-300"}`}
                    >
                      <Star on={fav} />
                    </button>
                  </div>
                );
              })}
            </div>
            <button
              type="button"
              onClick={() => setAdding(true)}
              className="font-label text-brand mt-3 min-h-12 w-full rounded-2xl bg-white text-base font-bold ring-1 ring-black/[0.06]"
            >
              + Don't see it? Add a food
            </button>
          </div>
        </>
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Meal builder

function Meter({ label, value, target }: { label: string; value: number; target: number }) {
  const pct = target > 0 ? Math.min(1.3, value / target) : 0;
  const off = target > 0 ? Math.abs(value - target) / target : 0;
  const tone = off <= 0.1 ? "bg-brand" : off <= 0.25 ? "bg-gold" : "bg-fit-circuit";
  return (
    <div>
      <div className="flex items-baseline justify-between">
        <span className="font-label text-sm font-semibold text-neutral-600">{label}</span>
        <span className="font-label text-sm font-bold">
          {r(value)}
          <span className="font-medium text-neutral-400"> / {r(target)}</span>
        </span>
      </div>
      <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
        <div className={`h-full rounded-full ${tone}`} style={{ width: `${Math.min(100, pct * 100)}%` }} />
      </div>
    </div>
  );
}

function PortionStepper({ food, amount, onChange }: { food: Food; amount: number; onChange: (a: number) => void }) {
  const btn = "flex h-9 w-9 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold text-neutral-700 active:bg-neutral-200";
  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        className={btn}
        aria-label={`Less ${food.name}`}
        onClick={() => onChange(Math.max(food.step, roundToStep(amount - food.step, food.step)))}
      >
        −
      </button>
      <span className="font-label min-w-[4.5rem] text-center text-base font-bold">{formatAmount(food, amount)}</span>
      <button type="button" className={btn} aria-label={`More ${food.name}`} onClick={() => onChange(roundToStep(amount + food.step, food.step))}>
        +
      </button>
    </div>
  );
}

function MealBuilder({
  dayIndex,
  slot,
  date,
  initial,
  target,
  foods,
  prefs,
  onSave,
  onClose,
  onPrefs,
  onAddFood,
  onSuggest,
}: {
  dayIndex: number;
  slot: MealSlot;
  date: string;
  initial: Meal;
  target: Macros;
  foods: FoodMap;
  prefs: FitMealPrefs;
  onSave: (meal: Meal, copyTo: number[]) => void;
  onClose: () => void;
  onPrefs: (next: FitMealPrefs) => void;
  onAddFood: (food: Food) => void;
  /** Another idea for this meal, skipping the ones listed. Saved to the plan as it's offered. */
  onSuggest: (skip: string[]) => Meal | null;
}) {
  const [meal, setMeal] = useState<Meal>(initial);
  const [offered, setOffered] = useState<string[]>(initial.idea ? [initial.idea] : []);
  const idea = meal.idea ? IDEA_MAP.get(meal.idea) : undefined;
  const fromBook = meal.recipe ? RECIPE_MAP.get(meal.recipe) : undefined;

  // A swap saves to the plan right away (like the swap button on the row),
  // so closing the sheet afterwards never loses it.
  const [swapped, setSwapped] = useState(false);
  function swap() {
    const next = onSuggest(offered);
    if (!next) return;
    setOffered((o) => (next.idea ? [...o, next.idea] : o));
    setMeal(next);
    setBalanced(true);
    setSwapped(true);
  }
  // Which group the picker is for, and the pick it replaces (none = add another).
  const [picker, setPicker] = useState<{
    cat: FoodCat;
    replace: string | null;
  } | null>(null);
  const [copyTo, setCopyTo] = useState<number[]>([]);
  const [balanced, setBalanced] = useState(false);
  const totals = mealMacros(meal, foods);

  function choose(cat: FoodCat, replace: string | null, id: string | null) {
    if (id)
      onPrefs({
        ...prefs,
        recents: [id, ...prefs.recents.filter((x) => x !== id)].slice(0, 30),
      });
    setBalanced(false);
    const key: MainCat | "extras" = cat === "extra" ? "extras" : cat;
    setMeal((m) => {
      const list = m[key];
      if (!id) return { ...m, [key]: list.filter((x) => x.id !== replace) };
      const fresh = { id, amount: foods.get(id)!.serving };
      if (replace) {
        if (replace === id) return m;
        // Swapping to something already in the meal just drops the old pick.
        if (list.some((x) => x.id === id)) return { ...m, [key]: list.filter((x) => x.id !== replace) };
        return { ...m, [key]: list.map((x) => (x.id === replace ? fresh : x)) };
      }
      if (list.some((x) => x.id === id)) return m;
      return { ...m, [key]: [...list, fresh] };
    });
    setPicker(null);
  }

  function setAmount(key: MainCat | "extras", id: string, amount: number) {
    if (key !== "extras") setBalanced(false);
    setMeal((m) => ({
      ...m,
      [key]: m[key].map((x) => (x.id === id ? { ...x, amount } : x)),
    }));
  }

  function remove(key: MainCat | "extras", id: string) {
    if (key !== "extras") setBalanced(false);
    setMeal((m) => ({ ...m, [key]: m[key].filter((x) => x.id !== id) }));
  }

  const chevron = (
    <svg viewBox="0 0 20 20" className="h-4 w-4 flex-none text-neutral-400" fill="none" aria-hidden="true">
      <path d="M5 7.5l5 5 5-5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );

  const group = (key: MainCat) => {
    const label = CAT_LABEL[key];
    const items = meal[key];
    return (
      <div key={key} className="rounded-2xl bg-white p-3 ring-1 ring-black/[0.06]">
        <div className="flex items-baseline justify-between">
          <p className="font-label text-sm font-semibold text-neutral-500">{items.length > 1 ? `${label}s` : label}</p>
          {items.length > 1 && <span className="font-body text-xs text-neutral-400">{items.length} picked</span>}
        </div>
        {items.length === 0 && (
          <button
            type="button"
            onClick={() => setPicker({ cat: key, replace: null })}
            className="font-label mt-1 flex min-h-11 w-full items-center justify-between rounded-xl border border-neutral-300 px-3 text-left text-base font-bold"
            aria-label={`${label}: none. Tap to choose.`}
          >
            <span className="text-neutral-400">Choose {label.toLowerCase()}</span>
            {chevron}
          </button>
        )}
        {items.map((it, idx) => {
          const food = foods.get(it.id);
          if (!food) return null;
          const m = itemMacros(it, foods);
          return (
            <div key={it.id} className={idx > 0 ? "mt-3 border-t border-neutral-100 pt-3" : "mt-1"}>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPicker({ cat: key, replace: it.id })}
                  className="font-label flex min-h-11 min-w-0 flex-1 items-center justify-between gap-2 rounded-xl border border-neutral-300 px-3 text-left text-base font-bold"
                  aria-label={`${label}: ${food.name}. Tap to change.`}
                >
                  <span className="truncate">{food.name}</span>
                  {chevron}
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${food.name}`}
                  onClick={() => remove(key, it.id)}
                  className="flex h-11 w-9 flex-none items-center justify-center rounded-full text-lg text-neutral-400 active:bg-neutral-100"
                >
                  ×
                </button>
              </div>
              <div className="mt-2 flex items-center justify-between gap-2">
                <PortionStepper food={food} amount={it.amount} onChange={(a) => setAmount(key, it.id, a)} />
                <span className="font-label text-right text-xs font-semibold text-neutral-500">
                  {r(m.protein)}P {r(m.carbs)}C {r(m.fat)}F
                  <br />
                  {m.calories} cal
                </span>
              </div>
            </div>
          );
        })}
        {items.length > 0 && (
          <button type="button" onClick={() => setPicker({ cat: key, replace: null })} className="font-label text-brand mt-2 text-sm font-bold">
            + Add another {label.toLowerCase()}
          </button>
        )}
      </div>
    );
  };

  return (
    <Sheet onClose={onClose} label={`${SLOT_LABEL[slot]} for ${DAY_NAMES[dayIndex]}`} tall>
      <div className="flex-none px-4 pt-5">
        <div className="flex items-baseline justify-between">
          <div>
            <p className="font-label text-sm font-semibold text-neutral-500">
              {DAY_NAMES[dayIndex]} {shortDate(date)}
            </p>
            <p className="font-display text-3xl leading-none">{SLOT_LABEL[slot]}</p>
          </div>
          <button type="button" onClick={onClose} className={`font-label text-sm font-bold ${swapped ? "text-brand" : "text-neutral-500"}`}>
            {swapped ? "Done" : "Cancel"}
          </button>
        </div>
      </div>
      <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-4 pt-3 pb-4">
        <div className="bg-brand-dark flex items-start gap-3 rounded-2xl px-4 py-3 text-white">
          <div className="min-w-0 flex-1">
            <p className="font-label text-lg leading-tight font-bold">{meal.name ?? "Your own meal"}</p>
            <p className="font-body mt-0.5 text-xs leading-snug text-white/70">
              {idea ? idea.how : fromBook ? `From your recipe book. ${fromBook.minutes} min, ${METHOD_LABEL[fromBook.method].toLowerCase()}.` : "Pick foods below, or swap for one of our meal ideas."}
            </p>
          </div>
          <button
            type="button"
            onClick={swap}
            className="font-label text-brand-dark bg-gold flex min-h-10 flex-none items-center gap-1.5 rounded-full px-3.5 text-sm font-bold"
          >
            <SwapIcon />
            Swap
          </button>
        </div>
        {MAIN_CATS.map(group)}
        <div className="rounded-2xl bg-white p-3 ring-1 ring-black/[0.06]">
          <div className="flex items-baseline justify-between">
            <p className="font-label text-sm font-semibold text-neutral-500">Extras</p>
            <span className="font-body text-xs text-neutral-400">Kept as is when you balance</span>
          </div>
          {meal.extras.map((e) => {
            const food = foods.get(e.id);
            if (!food) return null;
            return (
              <div key={e.id} className="mt-2 flex items-center justify-between gap-2">
                <span className="font-label min-w-0 flex-1 truncate text-[0.98rem] font-bold">{food.name}</span>
                <PortionStepper food={food} amount={e.amount} onChange={(a) => setAmount("extras", e.id, a)} />
                <button
                  type="button"
                  aria-label={`Remove ${food.name}`}
                  onClick={() => remove("extras", e.id)}
                  className="flex h-9 w-9 flex-none items-center justify-center rounded-full text-neutral-400 active:bg-neutral-100"
                >
                  ×
                </button>
              </div>
            );
          })}
          <button type="button" onClick={() => setPicker({ cat: "extra", replace: null })} className="font-label text-brand mt-2 text-sm font-bold">
            + Add an extra
          </button>
        </div>

        <div className="rounded-2xl bg-white p-3 ring-1 ring-black/[0.06]">
          <div className="flex items-baseline justify-between">
            <p className="font-label text-sm font-semibold text-neutral-500">This meal vs. target</p>
            <span className="font-label text-sm font-bold">
              {totals.calories} <span className="font-medium text-neutral-400">/ {target.calories} cal</span>
            </span>
          </div>
          <div className="mt-2 grid grid-cols-3 gap-3">
            <Meter label="Protein" value={totals.protein} target={target.protein} />
            <Meter label="Carbs" value={totals.carbs} target={target.carbs} />
            <Meter label="Fat" value={totals.fat} target={target.fat} />
          </div>
          {balanced && <p className="font-body mt-2 text-xs text-neutral-500">Balanced. Nudge any portion with − and + if you like.</p>}
        </div>

        <div className="rounded-2xl bg-white p-3 ring-1 ring-black/[0.06]">
          <p className="font-label text-sm font-semibold text-neutral-500">Also use this {SLOT_LABEL[slot].toLowerCase()} on</p>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {DAY_NAMES.map((d, i) => {
              const self = i === dayIndex;
              const on = self || copyTo.includes(i);
              return (
                <button
                  key={d}
                  type="button"
                  disabled={self}
                  onClick={() => setCopyTo((c) => (c.includes(i) ? c.filter((x) => x !== i) : [...c, i]))}
                  className={`font-label rounded-lg py-2 text-xs font-bold ${on ? "bg-brand text-white" : "bg-neutral-100 text-neutral-600"} ${self ? "opacity-60" : ""}`}
                  aria-pressed={on}
                >
                  {d}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className="flex flex-none gap-2 border-t border-black/[0.06] bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        <button
          type="button"
          disabled={mainItems(meal).length === 0}
          onClick={() => {
            setMeal(balanceMeal(meal, target, foods));
            setBalanced(true);
          }}
          className="font-label bg-gold text-brand-dark min-h-12 flex-1 rounded-full text-base font-bold disabled:opacity-40"
        >
          Balance
        </button>
        <button
          type="button"
          onClick={() => onSave(meal, copyTo)}
          className="font-label bg-brand min-h-12 flex-1 rounded-full text-base font-bold text-white"
        >
          Save meal
        </button>
      </div>

      {picker && (
        <FoodPicker
          cat={picker.cat}
          foods={foods}
          prefs={prefs}
          current={picker.replace}
          taken={(picker.cat === "extra" ? meal.extras : meal[picker.cat]).map((x) => x.id).filter((id) => id !== picker.replace)}
          allowNone={!!picker.replace}
          onPick={(id) => choose(picker.cat, picker.replace, id)}
          onToggleFavorite={(id) =>
            onPrefs({
              ...prefs,
              favorites: prefs.favorites.includes(id) ? prefs.favorites.filter((x) => x !== id) : [...prefs.favorites, id],
            })
          }
          onAddFood={onAddFood}
          onClose={() => setPicker(null)}
        />
      )}
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Plan a new week

const PRIORITIES: [Priority, string, string][] = [
  ["budget", "Budget", "Cheap staples, fewer splurges."],
  ["variety", "Variety", "Something different most nights."],
  ["new", "Try something new", "Work a few new dishes into the rotation."],
  ["quality", "Top quality", "Better cuts and more seafood."],
  ["quick", "Quick & easy", "Least time in the kitchen."],
];
const CUISINES: [Cuisine, string][] = [
  ["american", "American"],
  ["mexican", "Mexican"],
  ["mediterranean", "Mediterranean"],
  ["italian", "Italian"],
  ["bbq", "BBQ"],
  ["asian", "Asian"],
];
const CHEF: [1 | 2 | 3, string, string][] = [
  [1, "Not at all", "Keep the grocery list small and prep easy."],
  [2, "Medium", "Down to cook a few nice meals."],
  [3, "Very", "Let's get creative."],
];
const SKIPS: [string, string][] = [
  ["pork", "Pork"],
  ["fish", "Fish"],
  ["shellfish", "Shellfish"],
  ["pasta", "Pasta & couscous"],
];

function Choice({ on, onClick, title, sub }: { on: boolean; onClick: () => void; title: string; sub?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`w-full rounded-2xl px-4 py-3 text-left ring-1 transition ${on ? "bg-brand ring-brand text-white" : "bg-white ring-black/[0.08] active:bg-neutral-50"}`}
    >
      <span className="font-label block text-[1.08rem] leading-tight font-bold">{title}</span>
      {sub && <span className={`font-body mt-0.5 block text-sm ${on ? "text-white/75" : "text-neutral-500"}`}>{sub}</span>}
    </button>
  );
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={on}
      className={`font-label min-h-11 rounded-full px-4 text-[0.95rem] font-bold ring-1 ${on ? "bg-brand ring-brand text-white" : "bg-white text-neutral-700 ring-black/[0.08]"}`}
    >
      {children}
    </button>
  );
}

function PlanWeekSheet({
  initial,
  dinnerForTwo,
  weekLabel,
  onBuild,
  onClose,
}: {
  initial: WeekAnswers;
  dinnerForTwo: boolean;
  weekLabel: string;
  onBuild: (a: WeekAnswers, dinnerForTwo: boolean) => void;
  onClose: () => void;
}) {
  const [step, setStep] = useState(0);
  const [a, setA] = useState<WeekAnswers>({ ...initial, nightsOut: [] });
  const [forTwo, setForTwo] = useState(dinnerForTwo);
  const set = (patch: Partial<WeekAnswers>) => setA((x) => ({ ...x, ...patch }));
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);
  const STEPS = 4;
  const heading = ["What's the priority this week?", "What sounds good?", "How chefy are you feeling?", "A few more things"][step];
  const label = "font-label text-sm font-semibold text-neutral-500";

  return (
    <Sheet onClose={onClose} label="Plan a new week" tall>
      <div className="flex-none px-4 pt-5">
        <div className="flex items-baseline justify-between">
          <p className="font-label text-sm font-semibold text-neutral-500">
            Plan {weekLabel.toLowerCase()} · {step + 1} of {STEPS}
          </p>
          <button type="button" onClick={onClose} className="font-label text-sm font-bold text-neutral-500">
            Cancel
          </button>
        </div>
        <div className="mt-2 grid grid-cols-4 gap-1" aria-hidden="true">
          {Array.from({ length: STEPS }, (_, i) => (
            <span key={i} className={`h-1.5 rounded-full ${i <= step ? "bg-gold" : "bg-neutral-200"}`} />
          ))}
        </div>
        <p className="font-display mt-4 text-[2.1rem] leading-none">{heading}</p>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto px-4 pt-4 pb-4">
        {step === 0 && (
          <div className="space-y-2">
            {PRIORITIES.map(([k, title, sub]) => (
              <Choice key={k} on={a.priority === k} onClick={() => set({ priority: k })} title={title} sub={sub} />
            ))}
          </div>
        )}
        {step === 1 && (
          <>
            <p className="font-body text-sm text-neutral-500">Pick as many as you like.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Chip on={a.cuisines.length === 0} onClick={() => set({ cuisines: [] })}>
                Anything
              </Chip>
              {CUISINES.map(([k, name]) => (
                <Chip key={k} on={a.cuisines.includes(k)} onClick={() => set({ cuisines: toggle(a.cuisines, k) })}>
                  {name}
                </Chip>
              ))}
            </div>
          </>
        )}
        {step === 2 && (
          <div className="space-y-2">
            {CHEF.map(([k, title, sub]) => (
              <Choice key={k} on={a.chef === k} onClick={() => set({ chef: k })} title={title} sub={sub} />
            ))}
          </div>
        )}
        {step === 3 && (
          <div className="space-y-5">
            <div>
              <p className={label}>Workday lunches</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Choice on={a.lunches === "prep"} onClick={() => set({ lunches: "prep" })} title="Prep one" sub="Same bowl Mon–Fri" />
                <Choice on={a.lunches === "mix"} onClick={() => set({ lunches: "mix" })} title="Mix it up" sub="Different most days" />
              </div>
            </div>
            <div>
              <p className={label}>Weekday breakfasts</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Choice on={a.breakfasts === "same"} onClick={() => set({ breakfasts: "same" })} title="Same quick one" sub="No thinking" />
                <Choice on={a.breakfasts === "rotate"} onClick={() => set({ breakfasts: "rotate" })} title="Rotate a few" sub="Keep it fresh" />
              </div>
            </div>
            <div>
              <p className={label}>Skip anything this week?</p>
              <div className="mt-2 flex flex-wrap gap-2">
                {SKIPS.map(([k, name]) => (
                  <Chip key={k} on={a.skip.includes(k)} onClick={() => set({ skip: toggle(a.skip, k) })}>
                    {name}
                  </Chip>
                ))}
              </div>
            </div>
            <div>
              <p className={label}>Eating out any nights?</p>
              <div className="mt-2 grid grid-cols-7 gap-1">
                {DAY_NAMES.map((d, i) => {
                  const on = a.nightsOut.includes(i);
                  return (
                    <button
                      key={d}
                      type="button"
                      aria-pressed={on}
                      onClick={() => set({ nightsOut: toggle(a.nightsOut, i) })}
                      className={`font-label rounded-lg py-2.5 text-xs font-bold ${on ? "bg-brand text-white" : "bg-white text-neutral-600 ring-1 ring-black/[0.08]"}`}
                    >
                      {d}
                    </button>
                  );
                })}
              </div>
            </div>
            <div>
              <p className={label}>Dinner</p>
              <div className="mt-2 grid grid-cols-2 gap-2">
                <Choice on={forTwo} onClick={() => setForTwo(true)} title="For two" sub="Buy dinner protein for her too" />
                <Choice on={!forTwo} onClick={() => setForTwo(false)} title="Just me" />
              </div>
            </div>
          </div>
        )}
      </div>
      <div className="flex flex-none gap-2 border-t border-black/[0.06] bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
        {step > 0 && (
          <button
            type="button"
            onClick={() => setStep(step - 1)}
            className="font-label min-h-12 flex-1 rounded-full bg-neutral-100 text-base font-bold text-neutral-700"
          >
            Back
          </button>
        )}
        {step < STEPS - 1 ? (
          <button type="button" onClick={() => setStep(step + 1)} className="font-label bg-brand min-h-12 flex-[2] rounded-full text-base font-bold text-white">
            Next
          </button>
        ) : (
          <button
            type="button"
            onClick={() => onBuild(a, forTwo)}
            className="font-label bg-gold text-brand-dark min-h-12 flex-[2] rounded-full text-base font-bold"
          >
            Build my week
          </button>
        )}
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------
// Targets

// Carbs / protein / fat, as a share of calories.
const SPLITS: [number, number, number][] = [
  [40, 40, 20],
  [40, 30, 30],
  [50, 30, 20],
  [30, 40, 30],
];

function TargetsSheet({ initial, onSave, onClose }: { initial: DailyTargets; onSave: (t: DailyTargets) => void; onClose: () => void }) {
  const [t, setT] = useState(initial);
  const [cals, setCals] = useState(() => Math.round(dailyCalories(initial) / 10) * 10);
  const meal = mealTarget(t);
  const total = dailyCalories(t) || 1;
  const pct = (g: number, per: number) => Math.round(((g * per) / total) * 100);
  const applySplit = ([c, p, f]: [number, number, number], kcal = cals) =>
    setT({ protein: Math.round((kcal * p) / 100 / 4), carbs: Math.round((kcal * c) / 100 / 4), fat: Math.round((kcal * f) / 100 / 9) });
  const current: [number, number, number] = [pct(t.carbs, 4), pct(t.protein, 4), pct(t.fat, 9)];
  const row = (key: keyof DailyTargets, label: string, step: number) => (
    <div className="flex items-center justify-between py-2">
      <span className="font-label text-base font-bold">{label}</span>
      <div className="flex items-center gap-2">
        <button
          type="button"
          aria-label={`Less ${label.toLowerCase()}`}
          onClick={() => setT({ ...t, [key]: Math.max(0, t[key] - step) })}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold"
        >
          −
        </button>
        <input
          inputMode="numeric"
          aria-label={`${label} grams`}
          value={t[key]}
          onChange={(e) =>
            setT({
              ...t,
              [key]: Math.max(0, Math.min(600, Number(e.target.value.replace(/\D/g, "")) || 0)),
            })
          }
          className="font-label w-16 rounded-xl border border-neutral-300 py-2 text-center text-lg font-bold"
        />
        <span className="font-label w-4 text-sm text-neutral-500">g</span>
        <button
          type="button"
          aria-label={`More ${label.toLowerCase()}`}
          onClick={() => setT({ ...t, [key]: t[key] + step })}
          className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold"
        >
          +
        </button>
      </div>
    </div>
  );
  return (
    <Sheet onClose={onClose} label="Daily targets">
      <div className="overflow-y-auto px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
        <p className="font-display text-3xl leading-none">Daily targets</p>
        <p className="font-body mt-1 text-sm text-neutral-500">Pick calories and a split, or set each macro yourself.</p>
        <div className="mt-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]">
          <div className="flex items-center justify-between">
            <span className="font-label text-base font-bold">Calories</span>
            <div className="flex items-center gap-2">
              <button
                type="button"
                aria-label="Fewer calories"
                onClick={() => setCals(Math.max(1000, cals - 50))}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold"
              >
                −
              </button>
              <input
                inputMode="numeric"
                aria-label="Calories a day"
                value={cals}
                onChange={(e) => setCals(Math.min(6000, Number(e.target.value.replace(/\D/g, "")) || 0))}
                className="font-label w-20 rounded-xl border border-neutral-300 py-2 text-center text-lg font-bold"
              />
              <button
                type="button"
                aria-label="More calories"
                onClick={() => setCals(cals + 50)}
                className="flex h-10 w-10 items-center justify-center rounded-full bg-neutral-100 text-lg font-bold"
              >
                +
              </button>
            </div>
          </div>
          <p className="font-label mt-3 text-sm font-semibold text-neutral-500">Split · carbs / protein / fat</p>
          <div className="mt-2 grid grid-cols-4 gap-1.5">
            {SPLITS.map((sp) => {
              const on = sp.every((v, i) => Math.abs(v - current[i]) <= 1) && Math.abs(dailyCalories(t) - cals) <= 15;
              return (
                <button
                  key={sp.join("-")}
                  type="button"
                  aria-pressed={on}
                  onClick={() => applySplit(sp)}
                  className={`font-label rounded-xl py-2.5 text-sm font-bold ${on ? "bg-brand text-white" : "bg-neutral-100 text-neutral-700"}`}
                >
                  {sp.join("/")}
                </button>
              );
            })}
          </div>
        </div>
        <div className="mt-3 divide-y divide-neutral-100 rounded-2xl bg-white px-4 ring-1 ring-black/[0.06]">
          {row("protein", "Protein", 5)}
          {row("carbs", "Carbs", 5)}
          {row("fat", "Fat", 5)}
        </div>
        <p className="font-label mt-3 text-lg font-bold">{dailyCalories(t).toLocaleString()} calories a day</p>
        <p className="font-body text-sm text-neutral-500">
          {current[0]}% carbs · {current[1]}% protein · {current[2]}% fat
        </p>
        <p className="font-body mt-1 text-sm text-neutral-500">
          Each meal aims for about {meal.protein}P · {meal.carbs}C · {meal.fat}F ({meal.calories} cal), after ~{dailyCalories(SNACK_ALLOWANCE)}{" "}
          calories of snacks.
        </p>
        <button
          type="button"
          onClick={() => onSave(t)}
          className="font-label bg-brand mt-4 min-h-12 w-full rounded-full text-base font-bold text-white"
        >
          Save targets
        </button>
        <button type="button" onClick={onClose} className="font-label mt-1 min-h-11 w-full text-sm font-bold text-neutral-500">
          Cancel
        </button>
      </div>
    </Sheet>
  );
}

// ---------------------------------------------------------------------------

export function FitMealsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const today = todayISO();
  const thisWeek = weekStart(today);
  const [start, setStart] = useState(thisWeek);
  const [tab, setTab] = useState<Tab>("track");
  const [targets, setTargets] = useState<DailyTargets | null>(null);
  const [prefs, setPrefs] = useState<FitMealPrefs | null>(null);
  const [week, setWeek] = useState<WeekState | null>(null);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [editing, setEditing] = useState<{
    day: number;
    slot: MealSlot;
  } | null>(null);
  const [editingTargets, setEditingTargets] = useState(false);
  const [planning, setPlanning] = useState(false);
  const [shared, setShared] = useState<"copied" | null>(null);
  const [answers, setAnswers] = useState<WeekAnswers>(loadAnswers);
  const [justPlanned, setJustPlanned] = useState(false);
  // Ideas already offered per meal, so repeated swaps keep moving.
  const offered = useRef(new Map<string, string[]>());
  const saveSeq = useRef(0);

  const foods = useMemo(() => foodMap((prefs?.customFoods ?? []) as Food[]), [prefs?.customFoods]);
  const target = mealTarget(targets ?? DEFAULT_TARGETS);

  useEffect(() => {
    if (!userId) return;
    getFitNutritionPlan(userId)
      .then((plan) =>
        setTargets(
          plan && plan.proteinG != null && plan.carbsG != null && plan.fatG != null
            ? { protein: plan.proteinG, carbs: plan.carbsG, fat: plan.fatG }
            : DEFAULT_TARGETS,
        ),
      )
      .catch(() => setTargets(DEFAULT_TARGETS));
    getFitMealPrefs(userId)
      .then(setPrefs)
      .catch(() =>
        setPrefs({
          favorites: [],
          recents: [],
          customFoods: [],
          dinnerForTwo: true,
        }),
      );
  }, [userId]);

  useEffect(() => {
    if (!userId || !targets || !prefs) return;
    let cancelled = false;
    setWeek(null);
    setCopiedFrom(null);
    const fm = foodMap(prefs.customFoods as Food[]);
    getFitMealWeek(userId, start)
      .then(({ row, previous }) => {
        if (cancelled) return;
        if (row) {
          setWeek({
            weekStart: start,
            plan: normalizeWeek(row.plan, fm, targets),
            groceryChecked: row.groceryChecked,
            prepChecked: row.prepChecked,
          });
        } else {
          setWeek({
            weekStart: start,
            plan: previous ? normalizeWeek(previous.plan, fm, targets) : defaultWeek(targets, fm),
            groceryChecked: [],
            prepChecked: [],
          });
          setCopiedFrom(previous ? previous.weekStart : null);
        }
      })
      .catch(() => {
        if (!cancelled)
          setWeek({
            weekStart: start,
            plan: defaultWeek(targets, fm),
            groceryChecked: [],
            prepChecked: [],
          });
      });
    return () => {
      cancelled = true;
    };
    // Prefs changes (favorites, recents) shouldn't reload the week.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, start, targets, prefs !== null]);

  function update(next: WeekState) {
    setWeek(next);
    if (!userId) return;
    const seq = ++saveSeq.current;
    setSaveError(false);
    saveFitMealWeek(userId, next).catch(() => {
      if (seq === saveSeq.current) setSaveError(true);
    });
  }

  function updatePrefs(next: FitMealPrefs) {
    setPrefs(next);
    if (userId) saveFitMealPrefs(userId, next).catch(() => setSaveError(true));
  }

  function addFood(food: Food) {
    if (!prefs) return;
    updatePrefs({
      ...prefs,
      customFoods: [...prefs.customFoods, food],
      recents: [food.id, ...prefs.recents],
    });
  }

  function saveMeal(day: number, slot: MealSlot, meal: Meal, copyTo: number[]) {
    if (!week) return;
    const days = new Set([day, ...copyTo]);
    update({
      ...week,
      plan: week.plan.map((d, i) => (days.has(i) ? { ...d, [slot]: meal } : d)),
    });
    setEditing(null);
  }

  // Phone share sheet (Messages, email…) when there is one; otherwise copy.
  async function shareList(text: string) {
    try {
      if (navigator.share) {
        await navigator.share({ title: "Grocery list", text });
        return;
      }
    } catch (e) {
      if ((e as Error)?.name === "AbortError") return;
    }
    try {
      await navigator.clipboard.writeText(text);
      setShared("copied");
      window.setTimeout(() => setShared(null), 4000);
    } catch {
      window.prompt("Copy the list:", text);
    }
  }

  function swapMeal(day: number, slot: MealSlot) {
    if (!week) return;
    const key = `${start}:${day}:${slot}`;
    const seen = offered.current.get(key) ?? [];
    const cur = week.plan[day][slot].idea;
    const next = suggestMeal(week.plan, day, slot, answers, foods, targets ?? DEFAULT_TARGETS, cur ? [...seen, cur] : seen);
    if (!next) return;
    offered.current.set(key, [...seen, ...(cur ? [cur] : [])]);
    update({ ...week, plan: week.plan.map((d, i) => (i === day ? { ...d, [slot]: next } : d)) });
  }

  function buildWeek(a: WeekAnswers, forTwo: boolean) {
    if (!week || !prefs) return;
    setAnswers(a);
    storeAnswers(a);
    if (forTwo !== prefs.dinnerForTwo) updatePrefs({ ...prefs, dinnerForTwo: forTwo });
    offered.current.clear();
    update({ ...week, plan: generateWeek(a, foods, targets ?? DEFAULT_TARGETS, Date.now() % 2147483647), groceryChecked: [], prepChecked: [] });
    setCopiedFrom(null);
    setJustPlanned(true);
    setPlanning(false);
    setTab("plan");
    window.scrollTo({ top: 0 });
  }

  const weekLabel = start === thisWeek ? "This week" : start === addDaysISO(thisWeek, 7) ? "Next week" : `Week of ${shortDate(start)}`;
  const t = targets ?? DEFAULT_TARGETS;

  return (
    <div className="mx-auto max-w-md px-4 pb-28">
      <PageHeader kicker="Golfable Fuel" title="Fuel" sub="Log the day, plan the week, and watch the line head to 210." />

      <div className="mt-4 grid grid-cols-5 gap-1 rounded-full bg-neutral-200/70 p-1" role="tablist">
        {(
          [
            ["track", "Track"],
            ["plan", "Plan"],
            ["recipes", "Recipes"],
            ["groceries", "Groceries"],
            ["prep", "Prep"],
          ] as [Tab, string][]
        ).map(([k, label]) => (
          <button
            key={k}
            type="button"
            role="tab"
            aria-selected={tab === k}
            onClick={() => setTab(k)}
            className={`font-label rounded-full py-2 text-[13px] font-bold ${tab === k ? "text-brand bg-white shadow-sm" : "text-neutral-600"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab !== "track" && (
        <>
          <div className="mt-3 flex items-center justify-between rounded-2xl bg-white px-2 py-2 ring-1 ring-black/[0.06]">
            <button
              type="button"
              aria-label="Previous week"
              onClick={() => setStart(addDaysISO(start, -7))}
              className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 active:bg-neutral-100"
            >
              <ChevronLeft className="h-5 w-5" />
            </button>
            <div className="text-center">
              <p className="font-label text-lg leading-tight font-bold">{weekLabel}</p>
              <p className="font-body text-xs text-neutral-500">
                {shortDate(start)} – {shortDate(addDaysISO(start, 6))}
              </p>
            </div>
            <button
              type="button"
              aria-label="Next week"
              onClick={() => setStart(addDaysISO(start, 7))}
              className="flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 active:bg-neutral-100"
            >
              <ChevronRight className="h-5 w-5" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setEditingTargets(true)}
            className="bg-brand-dark mt-3 flex w-full items-center justify-between rounded-2xl px-4 py-3 text-left text-white"
            aria-label="Edit daily targets"
          >
            <span>
              <span className="font-label block text-sm font-semibold text-white/60">Daily targets</span>
              <span className="font-display block text-2xl leading-none tracking-wide">
                {t.protein}P · {t.carbs}C · {t.fat}F
              </span>
              <span className="font-body block text-xs text-white/60">{dailyCalories(t).toLocaleString()} calories</span>
            </span>
            <span className="font-label text-gold text-sm font-bold">Edit</span>
          </button>
        </>
      )}

      {saveError && (
        <p className="font-body mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">
          Couldn't save that change. Check your connection and try again.
        </p>
      )}

      {tab === "track" ? (
        <TrackTab userId={userId} today={today} />
      ) : !week || !prefs ? (
        <div className="mt-4 h-64 animate-pulse rounded-2xl bg-white ring-1 ring-black/[0.06]" />
      ) : tab === "plan" ? (
        <>
          <button
            type="button"
            onClick={() => setPlanning(true)}
            className="bg-gold text-brand-dark mt-3 flex w-full items-center justify-between gap-3 rounded-2xl px-4 py-3.5 text-left"
          >
            <span>
              <span className="font-display block text-[1.7rem] leading-none tracking-wide">Plan a new week</span>
              <span className="font-body text-brand-dark/75 mt-0.5 block text-sm">A few quick questions, then a full week of meals on target.</span>
            </span>
            <ChevronRight className="h-5 w-5 flex-none" />
          </button>
          <p className="font-body mt-3 text-sm text-neutral-500">
            {justPlanned ? "Your new week is ready. " : copiedFrom ? `Started from your week of ${shortDate(copiedFrom)}. ` : ""}
            Tap a meal to change it, or swap it for another idea.
          </p>
          <div className="mt-3 space-y-3">
            {week.plan.map((day, i) => {
              const date = addDaysISO(start, i);
              const isToday = date === today;
              const totals = dayTotals(day, foods);
              return (
                <section
                  key={date}
                  className={`overflow-hidden rounded-2xl bg-white ring-1 ${isToday ? "ring-brand ring-2" : "ring-black/[0.06]"}`}
                  aria-label={`${DAY_NAMES[i]} ${shortDate(date)}`}
                >
                  <div className="flex items-baseline justify-between px-4 pt-3">
                    <p className="font-label text-lg font-bold">
                      {DAY_NAMES[i]} <span className="font-medium text-neutral-400">{shortDate(date)}</span>
                      {isToday && <span className="text-brand ml-2 text-sm">Today</span>}
                    </p>
                    <MacroLine m={totals} className="text-xs" />
                  </div>
                  <div className="divide-y divide-neutral-100">
                    {SLOTS.map((slot) => {
                      const meal = day[slot];
                      const m = mealMacros(meal, foods);
                      const out = meal.name === EATING_OUT && mainItems(meal).length === 0;
                      return (
                        <div key={slot} className="flex items-center">
                          <button
                            type="button"
                            onClick={() => setEditing({ day: i, slot })}
                            className="flex min-w-0 flex-1 items-center gap-3 py-2.5 pl-4 text-left active:bg-neutral-50"
                            aria-label={`${DAY_NAMES[i]} ${SLOT_LABEL[slot]}: ${meal.name ?? mealSummary(meal, foods)}. Tap to change.`}
                          >
                            <span className="font-label w-[4.6rem] flex-none text-sm font-semibold text-neutral-400">{SLOT_LABEL[slot]}</span>
                            <span className="min-w-0 flex-1">
                              <span className="font-label block text-[0.98rem] leading-snug font-bold">{meal.name ?? mealSummary(meal, foods)}</span>
                              {out ? (
                                <span className="font-body block text-xs text-neutral-500">Nothing to cook tonight</span>
                              ) : (
                                <>
                                  {meal.name && <span className="font-body block truncate text-xs text-neutral-600">{mealSummary(meal, foods)}</span>}
                                  <span className="font-body block text-xs text-neutral-500">
                                    {r(m.protein)}P · {r(m.carbs)}C · {r(m.fat)}F · {m.calories} cal
                                    {meal.extras.length > 0 ? ` · +${meal.extras.length} extra${meal.extras.length === 1 ? "" : "s"}` : ""}
                                  </span>
                                </>
                              )}
                            </span>
                          </button>
                          <button
                            type="button"
                            onClick={() => swapMeal(i, slot)}
                            aria-label={`Swap ${DAY_NAMES[i]} ${SLOT_LABEL[slot].toLowerCase()} for another idea`}
                            className="text-brand mr-2 flex h-11 w-11 flex-none items-center justify-center rounded-full active:bg-neutral-100"
                          >
                            <SwapIcon className="h-[1.15rem] w-[1.15rem]" />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          <p className="font-body mt-3 text-xs text-neutral-400">
            Day totals include ~{dailyCalories(SNACK_ALLOWANCE)} calories of snacks. Rough numbers for planning.
          </p>
          <button
            type="button"
            onClick={() =>
              update({
                ...week,
                plan: week.plan.map((d) => ({
                  breakfast: balanceMeal(d.breakfast, target, foods),
                  lunch: balanceMeal(d.lunch, target, foods),
                  dinner: balanceMeal(d.dinner, target, foods),
                })),
              })
            }
            className="font-label text-brand mt-3 min-h-12 w-full rounded-2xl bg-white text-base font-bold ring-1 ring-black/[0.06]"
          >
            Balance every meal this week
          </button>
          <button
            type="button"
            onClick={() => update({ ...week, plan: defaultWeek(t, foods) })}
            className="font-label mt-1 w-full py-2 text-sm font-semibold text-neutral-500"
          >
            Reset to the default week
          </button>
        </>
      ) : tab === "recipes" ? (
        <RecipesTab
          userId={userId}
          foods={foods}
          weekLabel={weekLabel}
          onUse={(day, slot, meal) => {
            saveMeal(day, slot, meal, []);
            setTab("plan");
            window.scrollTo({ top: 0 });
          }}
        />
      ) : tab === "groceries" ? (
        (() => {
          const lines = groceryList(week.plan, foods, prefs.dinnerForTwo);
          const all = [...lines.map((l) => `g:${l.key}`), ...SNACK_STAPLES.map((s) => `s:${s}`), ...PANTRY_CHECK.map((p) => `p:${p}`)];
          const left = all.filter((id) => !week.groceryChecked.includes(id)).length;
          return (
            <>
              <div className="mt-3 flex items-center justify-between rounded-2xl bg-white px-4 py-3 ring-1 ring-black/[0.06]">
                <span>
                  <span className="font-label block text-base font-bold">Dinner proteins for two</span>
                  <span className="font-body block text-xs text-neutral-500">Buys extra for your wife. Her sides aren't on here.</span>
                </span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={prefs.dinnerForTwo}
                  aria-label="Dinner proteins for two"
                  onClick={() => updatePrefs({ ...prefs, dinnerForTwo: !prefs.dinnerForTwo })}
                  className={`relative h-7 w-12 flex-none rounded-full transition ${prefs.dinnerForTwo ? "bg-brand" : "bg-neutral-300"}`}
                >
                  <span
                    className={`absolute top-0.5 h-6 w-6 rounded-full bg-white shadow transition ${prefs.dinnerForTwo ? "left-[1.375rem]" : "left-0.5"}`}
                  />
                </button>
              </div>
              <div className="mt-3 flex items-center justify-between gap-3">
                <p className="font-body text-sm text-neutral-500">From this week's meals. {left} left to grab.</p>
                <button
                  type="button"
                  onClick={() =>
                    shareList(
                      groceryShareText(`Grocery list · week of ${shortDate(start)}`, lines, week.groceryChecked, SNACK_STAPLES, PANTRY_CHECK),
                    )
                  }
                  className="font-label bg-brand flex min-h-10 flex-none items-center gap-1.5 rounded-full px-4 text-sm font-bold text-white"
                >
                  <ShareIcon />
                  {shared === "copied" ? "Copied" : "Share"}
                </button>
              </div>
              {shared === "copied" && (
                <p className="font-body mt-1 text-right text-xs text-neutral-500">List copied. Paste it into a text to send it.</p>
              )}
              {SECTION_ORDER.map((section) => {
                const items = lines.filter((l) => l.section === section);
                if (items.length === 0) return null;
                return (
                  <section key={section} className="mt-4">
                    <h2 className="font-label text-lg font-semibold text-neutral-800">{SECTION_LABEL[section]}</h2>
                    <div className="mt-1.5 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
                      {items.map((l) => (
                        <CheckRow
                          key={l.key}
                          checked={week.groceryChecked.includes(`g:${l.key}`)}
                          onToggle={() => toggleList("groceryChecked", `g:${l.key}`)}
                        >
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="font-body text-[0.95rem]">{l.name}</span>
                            <span className="font-label flex-none text-right text-sm font-bold">{l.amount}</span>
                          </span>
                        </CheckRow>
                      ))}
                    </div>
                  </section>
                );
              })}
              {[
                {
                  title: "Snacks (every week)",
                  items: SNACK_STAPLES,
                  prefix: "s:",
                },
                { title: "Pantry check", items: PANTRY_CHECK, prefix: "p:" },
              ].map((group) => (
                <section key={group.title} className="mt-4">
                  <h2 className="font-label text-lg font-semibold text-neutral-800">{group.title}</h2>
                  <div className="mt-1.5 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
                    {group.items.map((it) => (
                      <CheckRow
                        key={it}
                        checked={week.groceryChecked.includes(group.prefix + it)}
                        onToggle={() => toggleList("groceryChecked", group.prefix + it)}
                      >
                        <span className="font-body text-[0.95rem]">{it}</span>
                      </CheckRow>
                    ))}
                  </div>
                </section>
              ))}
              {week.groceryChecked.length > 0 && (
                <button
                  type="button"
                  onClick={() => update({ ...week, groceryChecked: [] })}
                  className="font-label mt-3 w-full py-2 text-sm font-semibold text-neutral-500"
                >
                  Uncheck everything
                </button>
              )}
            </>
          );
        })()
      ) : (
        <>
          <p className="font-body mt-3 text-sm text-neutral-500">About an hour, mostly hands-off. Covers the workday lunches.</p>
          <div className="mt-3 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
            {prepSteps(week.plan, foods).map((step) => (
              <CheckRow key={step.id} checked={week.prepChecked.includes(step.id)} onToggle={() => toggleList("prepChecked", step.id)}>
                <span className="font-body text-[0.95rem] leading-snug">{step.text}</span>
              </CheckRow>
            ))}
          </div>
          <p className="font-body mt-3 text-sm text-neutral-500">Weeknights: cook the dinner protein, 15–25 minutes. Reheat a Sunday potato.</p>
        </>
      )}

      {editing && week && prefs && (
        <MealBuilder
          key={`${editing.day}-${editing.slot}`}
          dayIndex={editing.day}
          slot={editing.slot}
          date={addDaysISO(start, editing.day)}
          initial={week.plan[editing.day][editing.slot]}
          target={target}
          foods={foods}
          prefs={prefs}
          onPrefs={updatePrefs}
          onAddFood={addFood}
          onSave={(meal, copyTo) => saveMeal(editing.day, editing.slot, meal, copyTo)}
          onSuggest={(skip) => {
            const next = suggestMeal(week.plan, editing.day, editing.slot, answers, foods, targets ?? DEFAULT_TARGETS, skip);
            if (next) update({ ...week, plan: week.plan.map((d, i) => (i === editing.day ? { ...d, [editing.slot]: next } : d)) });
            return next;
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {planning && week && prefs && (
        <PlanWeekSheet initial={answers} dinnerForTwo={prefs.dinnerForTwo} weekLabel={weekLabel} onBuild={buildWeek} onClose={() => setPlanning(false)} />
      )}
      {editingTargets && (
        <TargetsSheet
          initial={t}
          onClose={() => setEditingTargets(false)}
          onSave={(next) => {
            setTargets(next);
            setEditingTargets(false);
            if (userId) saveFitMacroTargets(userId, next).catch(() => setSaveError(true));
          }}
        />
      )}
    </div>
  );

  function toggleList(list: "groceryChecked" | "prepChecked", id: string) {
    if (!week) return;
    const cur = week[list];
    update({
      ...week,
      [list]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id],
    });
  }
}
