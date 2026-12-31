import { useEffect, useState } from "react";
import {
  getFitBodyLogHistory,
  getFitDailyLogs,
  getFitNutritionPlan,
  logFitBodyWeight,
  saveFitDailyLog,
  type FitBodyLogEntry,
  type FitDailyLog,
} from "../../lib/golfableApi";
import {
  addDays,
  dailyWeights,
  DRINK_NIGHTS_MAX,
  DRINKS_PER_NIGHT_MAX,
  GOAL_START_DATE,
  GOAL_WEIGHT,
  goalProgress,
  mondayOf,
  PACE_FAST,
  PACE_SLOW,
  weekSummary,
  type GoalProgress,
} from "../../lib/fuelTrack";

// Golfable Fuel: Track. The daily log (kitchen closed by 8, drinks, morning
// weight), this week's numbers, and the weight line from the Jan 1 weigh-in
// down to 210.

const DAY_LETTERS = ["M", "T", "W", "T", "F", "S", "S"];

function fmtDate(date: string, opts: Intl.DateTimeFormatOptions = { month: "short", day: "numeric" }): string {
  return new Date(`${date}T12:00:00`).toLocaleDateString(undefined, opts);
}

function dayLabel(date: string, today: string): string {
  if (date === today) return "Today";
  if (date === addDays(today, -1)) return "Yesterday";
  return fmtDate(date, { weekday: "short", month: "short", day: "numeric" });
}

const one = (n: number) => (Math.round(n * 10) / 10).toFixed(1);

const card = "mt-3 rounded-2xl bg-white p-4 ring-1 ring-black/[0.06]";
const roundBtn =
  "flex h-11 w-11 items-center justify-center rounded-full bg-neutral-100 text-xl font-bold text-neutral-700 active:bg-neutral-200 disabled:opacity-40";

function Stat({ label, value, sub, tone = "normal" }: { label: string; value: string; sub?: string; tone?: "normal" | "good" | "bad" }) {
  const color = tone === "good" ? "text-brand" : tone === "bad" ? "text-red-600" : "text-neutral-900";
  return (
    <div className="rounded-xl bg-neutral-50 px-3 py-2.5">
      <div className="font-label text-xs font-semibold text-neutral-500">{label}</div>
      <div className={`font-display text-[1.9rem] leading-none tracking-wide ${color}`}>{value}</div>
      {sub && <div className="font-body mt-0.5 text-xs text-neutral-500">{sub}</div>}
    </div>
  );
}

function GoalChart({ g }: { g: GoalProgress }) {
  const W = 340;
  const H = 170;
  const pad = { l: 34, r: 10, t: 10, b: 22 };
  const endDate = g.latest.date > g.reachSlow ? g.latest.date : g.reachSlow;
  const span = Math.max(1, (Date.parse(endDate) - Date.parse(g.startDate)) / 864e5);
  const weights = g.points.map((p) => p.weight);
  const yMax = Math.ceil(Math.max(g.startWeight, ...weights) + 1);
  const yMin = Math.floor(Math.min(GOAL_WEIGHT, ...weights) - 2);
  const x = (date: string) => pad.l + ((Date.parse(date) - Date.parse(g.startDate)) / 864e5 / span) * (W - pad.l - pad.r);
  const y = (w: number) => pad.t + ((yMax - w) / (yMax - yMin)) * (H - pad.t - pad.b);
  const line = g.points.map((p) => `${x(p.date).toFixed(1)},${y(p.weight).toFixed(1)}`).join(" ");
  const last = g.points[g.points.length - 1];
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="mt-3 w-full" role="img" aria-label={`Weight from ${one(g.startWeight)} toward ${GOAL_WEIGHT}`}>
      {/* Pace band: 2 lbs a week (steep edge) to 1.5 lbs a week (shallow edge). */}
      <polygon
        points={`${x(g.startDate)},${y(g.startWeight)} ${x(g.reachFast)},${y(GOAL_WEIGHT)} ${x(g.reachSlow)},${y(GOAL_WEIGHT)}`}
        fill="var(--color-brand)"
        fillOpacity={0.1}
      />
      <line x1={x(g.startDate)} y1={y(g.startWeight)} x2={x(g.reachSlow)} y2={y(GOAL_WEIGHT)} stroke="var(--color-brand)" strokeOpacity={0.35} strokeWidth={1.5} />
      <line x1={pad.l} x2={W - pad.r} y1={y(GOAL_WEIGHT)} y2={y(GOAL_WEIGHT)} stroke="var(--color-gold)" strokeWidth={2} strokeDasharray="5 4" />
      <text x={pad.l - 4} y={y(GOAL_WEIGHT) + 4} textAnchor="end" fontSize={11} fontWeight={700} fill="var(--color-gold)">
        {GOAL_WEIGHT}
      </text>
      <text x={pad.l - 4} y={y(g.startWeight) + 4} textAnchor="end" fontSize={11} fill="#737373">
        {Math.round(g.startWeight)}
      </text>
      {g.points.length > 1 && <polyline points={line} fill="none" stroke="var(--color-brand)" strokeWidth={2.5} strokeLinejoin="round" strokeLinecap="round" />}
      {g.points.map((p) => (
        <circle key={p.date} cx={x(p.date)} cy={y(p.weight)} r={p === last ? 4.5 : 2.5} fill="var(--color-brand)" />
      ))}
      <text x={pad.l} y={H - 6} fontSize={11} fill="#737373">
        {fmtDate(g.startDate)}
      </text>
      <text x={W - pad.r} y={H - 6} textAnchor="end" fontSize={11} fill="#737373">
        {fmtDate(endDate)}
      </text>
    </svg>
  );
}

export function TrackTab({ userId, today }: { userId: string | null; today: string }) {
  const [day, setDay] = useState(today);
  const [logs, setLogs] = useState<FitDailyLog[] | null>(null);
  const [weighIns, setWeighIns] = useState<FitBodyLogEntry[] | null>(null);
  const [rules, setRules] = useState<string[]>([]);
  const [weightText, setWeightText] = useState("");
  const [editingWeight, setEditingWeight] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const thisWeek = mondayOf(today);
  const oldest = addDays(today, -6);

  useEffect(() => {
    if (!userId) return;
    getFitDailyLogs(userId, addDays(thisWeek, -7), today)
      .then(setLogs)
      .catch(() => setLogs([]));
    getFitBodyLogHistory(userId)
      .then(setWeighIns)
      .catch(() => setWeighIns([]));
    getFitNutritionPlan(userId)
      .then((p) => setRules(p?.rules ?? []))
      .catch(() => setRules([]));
  }, [userId, thisWeek, today]);

  const entry = logs?.find((l) => l.logDate === day) ?? null;
  const kitchen = entry?.kitchenClosedBy ?? null;
  const drinks = entry?.drinks ?? null;

  function update(changes: { kitchenClosedBy?: boolean | null; drinks?: number | null }) {
    if (!userId || !logs) return;
    const before = logs;
    const base: FitDailyLog = entry ?? { logDate: day, waterOz: 0, sleepHours: null, proteinHits: 0, kitchenClosedBy: null, drinks: null };
    const next = { ...base, ...changes };
    setLogs([...logs.filter((l) => l.logDate !== day), next].sort((a, b) => a.logDate.localeCompare(b.logDate)));
    setError(null);
    saveFitDailyLog(userId, day, changes).catch(() => {
      setLogs(before);
      setError("Couldn't save that. Check your connection and try again.");
    });
  }

  const weights = weighIns ? dailyWeights(weighIns) : [];
  const todayWeight = weights.find((w) => w.date === today)?.weight ?? null;

  async function saveWeight() {
    const w = Number(weightText);
    if (!userId || !Number.isFinite(w) || w < 80 || w > 500) {
      setError("Enter your weight in pounds, like 227.4.");
      return;
    }
    setError(null);
    try {
      await logFitBodyWeight(userId, Math.round(w * 10) / 10);
      setWeighIns(await getFitBodyLogHistory(userId));
      setWeightText("");
      setEditingWeight(false);
    } catch {
      setError("Couldn't save your weight. Check your connection and try again.");
    }
  }

  const week = logs && weighIns ? weekSummary(thisWeek, logs, weights) : null;
  const goal = weighIns ? goalProgress(weights) : null;

  const pillBase = "font-label flex-1 rounded-full py-2.5 text-base font-bold transition-colors";
  const pill = (on: boolean, tone: "yes" | "no") =>
    `${pillBase} ${on ? (tone === "yes" ? "bg-brand text-white" : "bg-neutral-800 text-white") : "bg-neutral-100 text-neutral-600 active:bg-neutral-200"}`;

  return (
    <div>
      {error && <p className="font-body mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}

      {/* Daily log */}
      <section className={card}>
        <div className="flex items-center justify-between">
          <button type="button" className={roundBtn} aria-label="Previous day" disabled={day <= oldest} onClick={() => setDay(addDays(day, -1))}>
            ‹
          </button>
          <h2 className="font-label text-lg font-bold text-neutral-800">{dayLabel(day, today)}</h2>
          <button type="button" className={roundBtn} aria-label="Next day" disabled={day >= today} onClick={() => setDay(addDays(day, 1))}>
            ›
          </button>
        </div>

        {!logs ? (
          <div className="mt-3 h-32 animate-pulse rounded-xl bg-neutral-50" />
        ) : (
          <>
            <div className="mt-4">
              <div className="font-label text-sm font-semibold text-neutral-600">Kitchen closed by 8?</div>
              <div className="mt-1.5 flex gap-2">
                <button type="button" className={pill(kitchen === true, "yes")} aria-pressed={kitchen === true} onClick={() => update({ kitchenClosedBy: kitchen === true ? null : true })}>
                  Yes
                </button>
                <button type="button" className={pill(kitchen === false, "no")} aria-pressed={kitchen === false} onClick={() => update({ kitchenClosedBy: kitchen === false ? null : false })}>
                  No
                </button>
              </div>
            </div>

            <div className="mt-4">
              <div className="font-label text-sm font-semibold text-neutral-600">Drinks</div>
              <div className="mt-1.5 flex items-center gap-3">
                <button type="button" className={roundBtn} aria-label="Fewer drinks" onClick={() => update({ drinks: Math.max(0, (drinks ?? 1) - 1) })}>
                  −
                </button>
                <span className={`font-display min-w-[3rem] text-center text-4xl leading-none ${drinks !== null && drinks > DRINKS_PER_NIGHT_MAX ? "text-red-600" : ""}`}>
                  {drinks ?? "–"}
                </span>
                <button type="button" className={roundBtn} aria-label="More drinks" onClick={() => update({ drinks: Math.min(20, (drinks ?? 0) + 1) })}>
                  +
                </button>
                <span className="font-body text-sm text-neutral-500">
                  {drinks === null ? "Tap − for none" : drinks > DRINKS_PER_NIGHT_MAX ? `Over the ${DRINKS_PER_NIGHT_MAX}-drink max` : drinks === 0 ? "None" : ""}
                </span>
              </div>
            </div>

            {day === today && weighIns && (
              <div className="mt-4">
                <div className="font-label text-sm font-semibold text-neutral-600">Morning weight</div>
                {todayWeight !== null && !editingWeight ? (
                  <div className="mt-1.5 flex items-baseline gap-3">
                    <span className="font-display text-4xl leading-none">{one(todayWeight)}</span>
                    <span className="font-body text-sm text-neutral-500">lbs</span>
                    <button type="button" className="font-label text-brand ml-auto text-sm font-bold" onClick={() => setEditingWeight(true)}>
                      Fix
                    </button>
                  </div>
                ) : (
                  <form
                    className="mt-1.5 flex gap-2"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void saveWeight();
                    }}
                  >
                    <input
                      type="number"
                      inputMode="decimal"
                      step="0.1"
                      placeholder="227.4"
                      value={weightText}
                      onChange={(e) => setWeightText(e.target.value)}
                      className="font-label min-w-0 flex-1 rounded-xl bg-neutral-100 px-3 py-2.5 text-lg font-bold outline-none focus:ring-2 focus:ring-[var(--color-brand)]"
                      aria-label="Weight in pounds"
                    />
                    <button type="submit" className="bg-brand font-label rounded-xl px-5 text-base font-bold text-white disabled:opacity-40" disabled={!weightText}>
                      Save
                    </button>
                  </form>
                )}
              </div>
            )}
          </>
        )}
      </section>

      {/* This week */}
      <section className={card}>
        <div className="flex items-baseline justify-between">
          <h2 className="font-label text-lg font-semibold text-neutral-800">This week</h2>
          <span className="font-body text-sm text-neutral-500">
            {fmtDate(thisWeek)} – {fmtDate(addDays(thisWeek, 6))}
          </span>
        </div>
        {!week ? (
          <div className="mt-3 h-24 animate-pulse rounded-xl bg-neutral-50" />
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat
                label="Drink nights"
                value={`${week.drinkNights}/${DRINK_NIGHTS_MAX}`}
                sub={week.overMaxNights ? `${week.overMaxNights} over ${DRINKS_PER_NIGHT_MAX}` : undefined}
                tone={week.drinkNights > DRINK_NIGHTS_MAX || week.overMaxNights ? "bad" : "normal"}
              />
              <Stat label="Kitchen closed" value={`${week.kitchenClosed}/7`} tone={week.kitchenClosed >= 5 ? "good" : "normal"} />
              <Stat
                label="Avg weight"
                value={week.avgWeight === null ? "–" : one(week.avgWeight)}
                sub={
                  week.avgWeight !== null && week.prevAvgWeight !== null
                    ? `${week.avgWeight <= week.prevAvgWeight ? "−" : "+"}${one(Math.abs(week.avgWeight - week.prevAvgWeight))} vs last wk`
                    : undefined
                }
              />
            </div>
            <div className="mt-3 grid grid-cols-7 gap-1 text-center">
              {week.days.map((d, i) => {
                const future = d.date > today;
                return (
                  <button
                    key={d.date}
                    type="button"
                    disabled={future || d.date < oldest}
                    onClick={() => setDay(d.date)}
                    className={`rounded-lg py-1.5 ${d.date === day ? "ring-brand ring-2" : ""} ${future ? "opacity-35" : ""}`}
                    aria-label={`${fmtDate(d.date, { weekday: "long" })}: kitchen ${d.kitchenClosedBy === true ? "closed" : d.kitchenClosedBy === false ? "open late" : "not logged"}, ${d.drinks ?? "no"} drinks logged`}
                  >
                    <div className="font-label text-xs font-semibold text-neutral-400">{DAY_LETTERS[i]}</div>
                    <div
                      className={`mx-auto mt-1 h-3 w-3 rounded-full ${d.kitchenClosedBy === true ? "bg-brand" : d.kitchenClosedBy === false ? "bg-neutral-800" : "bg-neutral-200"}`}
                    />
                    <div className={`font-label mt-1 text-xs font-bold ${(d.drinks ?? 0) > DRINKS_PER_NIGHT_MAX ? "text-red-600" : (d.drinks ?? 0) > 0 ? "text-gold" : "text-neutral-300"}`}>
                      {(d.drinks ?? 0) > 0 ? `${d.drinks}🥃` : "·"}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}
      </section>

      {/* Goal */}
      <section className={card}>
        <div className="flex items-baseline justify-between">
          <h2 className="font-label text-lg font-semibold text-neutral-800">Road to {GOAL_WEIGHT}</h2>
          {goal && (
            <span className={`font-label rounded-full px-2.5 py-0.5 text-xs font-bold ${goal.onPace ? "bg-brand/10 text-brand" : "bg-gold/15 text-neutral-700"}`}>
              {goal.onPace ? "On pace" : "Behind pace"}
            </span>
          )}
        </div>
        {!weighIns ? (
          <div className="mt-3 h-40 animate-pulse rounded-xl bg-neutral-50" />
        ) : !goal ? (
          <p className="font-body mt-2 text-sm text-neutral-600">
            {today < GOAL_START_DATE
              ? "Weigh in on the morning of Jan 1 and your goal line starts from that number."
              : "Log your morning weight above to start your goal line."}
          </p>
        ) : (
          <>
            <div className="mt-3 grid grid-cols-3 gap-2">
              <Stat label="Start" value={one(goal.startWeight)} sub={fmtDate(goal.startDate)} />
              <Stat label="Now" value={one(goal.latest.weight)} sub={goal.lost > 0 ? `−${one(goal.lost)} lbs` : fmtDate(goal.latest.date)} tone={goal.lost > 0 ? "good" : "normal"} />
              <Stat label="To go" value={one(goal.toGo)} sub="lbs" />
            </div>
            <GoalChart g={goal} />
            <p className="font-body mt-1 text-sm text-neutral-600">
              At {PACE_SLOW} to {PACE_FAST} lbs a week you reach {GOAL_WEIGHT} between {fmtDate(goal.reachFast)} and {fmtDate(goal.reachSlow)}.
            </p>
          </>
        )}
      </section>

      {rules.length > 0 && (
        <section className={card}>
          <h2 className="font-label text-lg font-semibold text-neutral-800">Your rules</h2>
          <ul className="font-body mt-1.5 space-y-1 text-[0.95rem] text-neutral-700">
            {rules.map((rule) => (
              <li key={rule} className="flex gap-2">
                <span className="text-gold">●</span>
                {rule}
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
