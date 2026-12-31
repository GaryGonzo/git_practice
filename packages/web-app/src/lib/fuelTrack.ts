// Golfable Fuel: Track tab math (pure, no Supabase).
// The 2027 plan: weigh in the morning of Jan 1, aim for 210 at 1.5-2 lbs a
// week, close the kitchen at 8pm, and keep drinks to 2 nights a week with
// 3 drinks max on a night.

export const GOAL_WEIGHT = 210;
export const GOAL_START_DATE = "2027-01-01";
export const PACE_SLOW = 1.5; // lbs per week
export const PACE_FAST = 2;
export const DRINK_NIGHTS_MAX = 2;
export const DRINKS_PER_NIGHT_MAX = 3;

const TZ = "America/Los_Angeles";

export interface TrackDay {
  logDate: string;
  kitchenClosedBy: boolean | null;
  drinks: number | null;
}

export interface WeighIn {
  weightLbs: number;
  recordedAt: string;
}

export interface DailyWeight {
  date: string;
  weight: number;
}

function parse(d: string): Date {
  return new Date(`${d}T12:00:00Z`);
}

export function addDays(date: string, n: number): string {
  const d = parse(date);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function daysBetween(a: string, b: string): number {
  return Math.round((parse(b).getTime() - parse(a).getTime()) / 864e5);
}

export function mondayOf(date: string): string {
  const dow = (parse(date).getUTCDay() + 6) % 7;
  return addDays(date, -dow);
}

// The Pacific calendar date a weigh-in was recorded on.
export function pacificDate(timestamp: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: TZ }).format(new Date(timestamp));
}

// One weight per day: the last entry that day, so fixing a typo in the
// morning weigh-in replaces it (nothing is deleted).
export function dailyWeights(weighIns: WeighIn[]): DailyWeight[] {
  const byDay = new Map<string, { at: string; weight: number }>();
  for (const w of weighIns) {
    const day = pacificDate(w.recordedAt);
    const prev = byDay.get(day);
    if (!prev || w.recordedAt > prev.at) byDay.set(day, { at: w.recordedAt, weight: Number(w.weightLbs) });
  }
  return [...byDay.entries()].map(([date, v]) => ({ date, weight: v.weight })).sort((a, b) => a.date.localeCompare(b.date));
}

function avg(nums: number[]): number | null {
  return nums.length ? nums.reduce((a, b) => a + b, 0) / nums.length : null;
}

export interface WeekSummary {
  start: string;
  end: string;
  days: { date: string; kitchenClosedBy: boolean | null; drinks: number | null; weight: number | null }[];
  drinkNights: number;
  overMaxNights: number;
  kitchenClosed: number;
  kitchenLogged: number;
  avgWeight: number | null;
  prevAvgWeight: number | null;
}

export function weekSummary(start: string, logs: TrackDay[], weights: DailyWeight[]): WeekSummary {
  const end = addDays(start, 6);
  const logMap = new Map(logs.map((l) => [l.logDate, l]));
  const wMap = new Map(weights.map((w) => [w.date, w.weight]));
  const days = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(start, i);
    const l = logMap.get(date);
    return { date, kitchenClosedBy: l?.kitchenClosedBy ?? null, drinks: l?.drinks ?? null, weight: wMap.get(date) ?? null };
  });
  const inRange = (from: string, to: string) => weights.filter((w) => w.date >= from && w.date <= to).map((w) => w.weight);
  return {
    start,
    end,
    days,
    drinkNights: days.filter((d) => (d.drinks ?? 0) > 0).length,
    overMaxNights: days.filter((d) => (d.drinks ?? 0) > DRINKS_PER_NIGHT_MAX).length,
    kitchenClosed: days.filter((d) => d.kitchenClosedBy === true).length,
    kitchenLogged: days.filter((d) => d.kitchenClosedBy !== null).length,
    avgWeight: avg(inRange(start, end)),
    prevAvgWeight: avg(inRange(addDays(start, -7), addDays(start, -1))),
  };
}

export interface GoalProgress {
  startDate: string;
  startWeight: number;
  points: DailyWeight[]; // from the start weigh-in on
  latest: DailyWeight;
  toGo: number;
  lost: number;
  // Date 210 is reached at each pace from the start weigh-in.
  reachFast: string;
  reachSlow: string;
  // Where the slow (1.5 lb) pace says he should be by the latest weigh-in.
  paceWeightNow: number;
  onPace: boolean;
}

// The goal line starts at the first weigh-in on or after Jan 1, 2027.
export function goalProgress(weights: DailyWeight[], startOn = GOAL_START_DATE, goal = GOAL_WEIGHT): GoalProgress | null {
  const points = weights.filter((w) => w.date >= startOn);
  if (!points.length) return null;
  const first = points[0];
  const latest = points[points.length - 1];
  const toLose = Math.max(0, first.weight - goal);
  const weeksAt = (pace: number) => Math.ceil((toLose / pace) * 7);
  const weeksIn = daysBetween(first.date, latest.date) / 7;
  const paceWeightNow = Math.max(goal, first.weight - PACE_SLOW * weeksIn);
  return {
    startDate: first.date,
    startWeight: first.weight,
    points,
    latest,
    toGo: Math.max(0, latest.weight - goal),
    lost: first.weight - latest.weight,
    reachFast: addDays(first.date, weeksAt(PACE_FAST)),
    reachSlow: addDays(first.date, weeksAt(PACE_SLOW)),
    paceWeightNow,
    onPace: latest.weight <= paceWeightNow + 0.05,
  };
}
