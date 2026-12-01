import { useEffect, useRef, useState } from "react";
import { useAuth } from "../../lib/AuthProvider";
import { getFitMealWeek, saveFitMealWeek, todayISO } from "../../lib/golfableApi";
import { weekStart } from "../../lib/fitConsistency";
import {
  dayTotals,
  defaultWeek,
  groceryList,
  mealOption,
  normalizeWeek,
  optionsFor,
  prepSteps,
  PANTRY_CHECK,
  PROTEIN_TARGET,
  SECTION_LABEL,
  SECTION_ORDER,
  SLOT_LABEL,
  SLOTS,
  SNACK_STAPLES,
  type MealSlot,
  type WeekPlan,
} from "../../lib/mealPlan";
import { ChevronLeft, ChevronRight, PageHeader } from "../../components/ui";

// Golfable Fit: Build your week. Plan = 7 days of picks (pre-filled, tap to
// swap). Groceries and Sunday prep are worked out from the picks and can be
// ticked off in the store / kitchen. Saved per week to the account.

type Tab = "plan" | "groceries" | "prep";

interface WeekState {
  weekStart: string;
  plan: WeekPlan;
  groceryChecked: string[];
  prepChecked: string[];
}

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

function addDaysISO(date: string, n: number): string {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

function shortDate(date: string): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, { month: "short", day: "numeric" });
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
        className={`mt-0.5 flex h-6 w-6 flex-none items-center justify-center rounded-md border-2 ${
          checked ? "border-brand bg-brand text-white" : "border-neutral-300"
        }`}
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

function OptionSheet({
  slot,
  dayLabel,
  current,
  onPick,
  onClose,
}: {
  slot: MealSlot;
  dayLabel: string;
  current: string;
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/60" onClick={onClose}>
      <div
        className="max-h-[85vh] w-full max-w-md overflow-y-auto rounded-t-3xl bg-white px-4 pt-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))]"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-label={`Pick ${SLOT_LABEL[slot].toLowerCase()} for ${dayLabel}`}
      >
        <p className="font-label text-sm font-semibold text-neutral-500">{dayLabel}</p>
        <p className="font-display text-3xl leading-none">{SLOT_LABEL[slot]}</p>
        <div className="mt-3 space-y-2">
          {optionsFor(slot).map((o) => {
            const on = o.id === current;
            return (
              <button
                key={o.id}
                type="button"
                onClick={() => onPick(o.id)}
                className={`w-full rounded-2xl p-3 text-left ring-1 ${on ? "bg-brand/5 ring-brand" : "bg-white ring-black/[0.08] active:bg-neutral-50"}`}
              >
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-label text-[1.05rem] font-bold">{o.name}</span>
                  <span className="font-label flex-none text-sm font-semibold text-neutral-500">
                    {o.protein} g · {o.calories} cal
                  </span>
                </div>
                <p className="font-body mt-0.5 text-sm text-neutral-600">{o.detail}</p>
                {o.tip && <p className="font-body mt-1 text-xs text-neutral-400">{o.tip}</p>}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={onClose} className="font-label mt-3 min-h-12 w-full rounded-full text-base font-bold text-neutral-600">
          Cancel
        </button>
      </div>
    </div>
  );
}

export function FitMealsScreen() {
  const { session } = useAuth();
  const userId = session?.user.id ?? null;
  const today = todayISO();
  const thisWeek = weekStart(today);
  const [start, setStart] = useState(thisWeek);
  const [tab, setTab] = useState<Tab>("plan");
  const [week, setWeek] = useState<WeekState | null>(null);
  const [copiedFrom, setCopiedFrom] = useState<string | null>(null);
  const [saveError, setSaveError] = useState(false);
  const [picking, setPicking] = useState<{ day: number; slot: MealSlot } | null>(null);
  const saveSeq = useRef(0);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    setWeek(null);
    setCopiedFrom(null);
    getFitMealWeek(userId, start)
      .then(({ row, previous }) => {
        if (cancelled) return;
        if (row) {
          setWeek({ weekStart: start, plan: normalizeWeek(row.plan), groceryChecked: row.groceryChecked, prepChecked: row.prepChecked });
        } else {
          // A new week starts from last week's picks if there are any.
          setWeek({ weekStart: start, plan: previous ? normalizeWeek(previous.plan) : defaultWeek(), groceryChecked: [], prepChecked: [] });
          setCopiedFrom(previous ? previous.weekStart : null);
        }
      })
      .catch(() => {
        if (!cancelled) setWeek({ weekStart: start, plan: defaultWeek(), groceryChecked: [], prepChecked: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [userId, start]);

  function update(next: WeekState) {
    setWeek(next);
    if (!userId) return;
    const seq = ++saveSeq.current;
    setSaveError(false);
    saveFitMealWeek(userId, next).catch(() => {
      if (seq === saveSeq.current) setSaveError(true);
    });
  }

  function pick(day: number, slot: MealSlot, id: string) {
    if (!week) return;
    const plan = week.plan.map((d, i) => (i === day ? { ...d, [slot]: id } : d));
    update({ ...week, plan });
    setPicking(null);
  }

  function toggle(list: "groceryChecked" | "prepChecked", id: string) {
    if (!week) return;
    const cur = week[list];
    update({ ...week, [list]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] });
  }

  const weekLabel = start === thisWeek ? "This week" : start === addDaysISO(thisWeek, 7) ? "Next week" : `Week of ${shortDate(start)}`;

  return (
    <div className="mx-auto max-w-md px-4 pb-28">
      <PageHeader kicker="Golfable Fit" title="Meals" sub="Protein first, one carb a meal, no seed oils." />

      <div className="mt-4 flex items-center justify-between rounded-2xl bg-white px-2 py-2 ring-1 ring-black/[0.06]">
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

      <div className="mt-3 grid grid-cols-3 gap-1 rounded-full bg-neutral-200/70 p-1" role="tablist">
        {(
          [
            ["plan", "Plan"],
            ["groceries", "Groceries"],
            ["prep", "Sunday prep"],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`font-label rounded-full py-2 text-sm font-bold ${tab === t ? "text-brand bg-white shadow-sm" : "text-neutral-600"}`}
          >
            {label}
          </button>
        ))}
      </div>

      {saveError && (
        <p className="font-body mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">Couldn't save that change. Check your connection; it'll save on your next tap.</p>
      )}

      {!week ? (
        <div className="mt-4 h-64 animate-pulse rounded-2xl bg-white ring-1 ring-black/[0.06]" />
      ) : tab === "plan" ? (
        <>
          <p className="font-body mt-3 text-sm text-neutral-500">
            {copiedFrom ? `Started from your week of ${shortDate(copiedFrom)}. ` : ""}Tap a meal to swap it. Groceries and prep update to match.
          </p>
          <div className="mt-3 space-y-3">
            {week.plan.map((day, i) => {
              const date = addDaysISO(start, i);
              const isToday = date === today;
              const totals = dayTotals(day);
              const short = totals.protein < PROTEIN_TARGET - 35; // meals land ~150-170; snacks close the gap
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
                    <p className={`font-label text-sm font-semibold ${short ? "text-amber-700" : "text-neutral-500"}`}>
                      {totals.protein} g protein · {totals.calories.toLocaleString()} cal
                    </p>
                  </div>
                  <div className="divide-y divide-neutral-100">
                    {SLOTS.map((slot) => {
                      const o = mealOption(day[slot]);
                      return (
                        <button
                          key={slot}
                          type="button"
                          onClick={() => setPicking({ day: i, slot })}
                          className="flex w-full items-center gap-3 px-4 py-2.5 text-left active:bg-neutral-50"
                          aria-label={`${DAY_NAMES[i]} ${SLOT_LABEL[slot]}: ${o?.name ?? "pick"}. Tap to change.`}
                        >
                          <span className="font-label w-[4.6rem] flex-none text-sm font-semibold text-neutral-400">{SLOT_LABEL[slot]}</span>
                          <span className="min-w-0 flex-1">
                            <span className="font-label block text-[1.02rem] leading-tight font-bold">{o?.name}</span>
                            <span className="font-body block truncate text-xs text-neutral-500">{o?.detail}</span>
                          </span>
                          <ChevronRight className="h-4 w-4 flex-none text-neutral-300" />
                        </button>
                      );
                    })}
                  </div>
                </section>
              );
            })}
          </div>
          <p className="font-body mt-3 text-xs text-neutral-400">
            Totals include about 250 calories of snacks. Rough numbers, aimed at ~2,100 calories and {PROTEIN_TARGET} g protein.
          </p>
          <button
            type="button"
            onClick={() => update({ ...week, plan: defaultWeek() })}
            className="font-label mt-2 w-full py-2 text-sm font-semibold text-neutral-500"
          >
            Reset to the default week
          </button>
        </>
      ) : tab === "groceries" ? (
        (() => {
          const lines = groceryList(week.plan);
          const all = [...lines.map((l) => `g:${l.key}`), ...SNACK_STAPLES.map((s) => `s:${s}`), ...PANTRY_CHECK.map((p) => `p:${p}`)];
          const left = all.filter((id) => !week.groceryChecked.includes(id)).length;
          return (
            <>
              <p className="font-body mt-3 text-sm text-neutral-500">
                From this week's picks. Dinner proteins are for two; her sides aren't on here. {left} left to grab.
              </p>
              {SECTION_ORDER.map((section) => {
                const items = lines.filter((l) => l.section === section);
                if (items.length === 0) return null;
                return (
                  <section key={section} className="mt-4">
                    <h2 className="font-label text-lg font-semibold text-neutral-800">{SECTION_LABEL[section]}</h2>
                    <div className="mt-1.5 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
                      {items.map((l) => (
                        <CheckRow key={l.key} checked={week.groceryChecked.includes(`g:${l.key}`)} onToggle={() => toggle("groceryChecked", `g:${l.key}`)}>
                          <span className="flex items-baseline justify-between gap-2">
                            <span className="font-body text-[0.95rem]">{l.name}</span>
                            <span className="font-label flex-none text-sm font-bold">{l.amount}</span>
                          </span>
                        </CheckRow>
                      ))}
                    </div>
                  </section>
                );
              })}
              {[
                { title: "Snacks (every week)", items: SNACK_STAPLES, prefix: "s:" },
                { title: "Pantry check (lasts a few weeks)", items: PANTRY_CHECK, prefix: "p:" },
              ].map((group) => (
                <section key={group.title} className="mt-4">
                  <h2 className="font-label text-lg font-semibold text-neutral-800">{group.title}</h2>
                  <div className="mt-1.5 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
                    {group.items.map((item) => (
                      <CheckRow
                        key={item}
                        checked={week.groceryChecked.includes(group.prefix + item)}
                        onToggle={() => toggle("groceryChecked", group.prefix + item)}
                      >
                        <span className="font-body text-[0.95rem]">{item}</span>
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
          <p className="font-body mt-3 text-sm text-neutral-500">About an hour, mostly hands-off. Covers the week's lunches and quick breakfasts.</p>
          <div className="mt-3 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
            {prepSteps(week.plan).map((step) => (
              <CheckRow key={step.id} checked={week.prepChecked.includes(step.id)} onToggle={() => toggle("prepChecked", step.id)}>
                <span className="font-body text-[0.95rem] leading-snug">{step.text}</span>
              </CheckRow>
            ))}
          </div>
          <p className="font-body mt-3 text-sm text-neutral-500">Weeknights: one protein from the plan, 15–25 minutes. Reheat a Sunday potato.</p>
        </>
      )}

      {picking && week && (
        <OptionSheet
          slot={picking.slot}
          dayLabel={`${DAY_NAMES[picking.day]} ${shortDate(addDaysISO(start, picking.day))}`}
          current={week.plan[picking.day][picking.slot]}
          onPick={(id) => pick(picking.day, picking.slot, id)}
          onClose={() => setPicking(null)}
        />
      )}
    </div>
  );
}
