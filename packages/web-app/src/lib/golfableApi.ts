import { trainingStreak, dayStreak, reachedMilestones, yogaPlannedDays, sessionsDone, type TrainingStreak, type DayStreak } from "./fitStreaks";
import type { BagClub, BagEntry, Drill, HandicapBand, HandicapTier, ScoreDirection, SkillCategory } from "@golfable/shared";
import { BAG_CLUBS, SKILL_CATEGORIES, isBetterScore } from "@golfable/shared";
import { supabase } from "./supabaseClient";

interface DrillRow {
  id: string;
  name: string;
  category: Drill["category"];
  setup_description: string;
  setup_equipment: string[];
  rules_description: string;
  rules_scoring: string[];
  target_scratch: string;
  target_low: string;
  target_mid: string;
  target_high: string;
  max_score: number;
  score_direction: ScoreDirection;
  video_url: string | null;
  target_yardage: number | null;
  // Golfable v2 (migration 0071)
  status?: "active" | "archived";
  areas?: SkillCategory[];
  spots?: Drill["spots"];
  needs?: Drill["needs"];
  aids?: Drill["aids"];
  minutes?: number;
  scored?: boolean;
  reps_label?: string | null;
  steps?: string[];
  score_label?: string | null;
  band_targets?: Drill["bandTargets"] | null;
  scene?: Drill["scene"] | null;
  kind?: Drill["kind"];
  level?: Drill["level"];
}

function toDrill(row: DrillRow): Drill {
  return {
    id: row.id,
    name: row.name,
    category: row.category,
    setup: { description: row.setup_description, equipment: row.setup_equipment },
    rules: { description: row.rules_description, scoring: row.rules_scoring },
    targets: {
      scratch: row.target_scratch,
      low: row.target_low,
      mid: row.target_mid,
      high: row.target_high,
    },
    scoreDirection: row.score_direction,
    videoUrl: row.video_url ?? undefined,
    targetYardage: row.target_yardage ?? undefined,
    status: row.status,
    areas: row.areas,
    spots: row.spots,
    needs: row.needs,
    aids: row.aids,
    minutes: row.minutes,
    scored: row.scored,
    repsLabel: row.reps_label ?? undefined,
    steps: row.steps,
    scoreLabel: row.score_label ?? undefined,
    bandTargets: row.band_targets ?? undefined,
    scene: row.scene ?? undefined,
    kind: row.kind,
    level: row.level,
  };
}

// A single daily_golfable row's drill relation can come back as an object or
// a one-item array depending on how PostgREST infers the join -- normalize it.
function oneDrillRow(value: DrillRow | DrillRow[] | null): DrillRow | null {
  if (!value) return null;
  return Array.isArray(value) ? (value[0] ?? null) : value;
}

// The daily Golfable flips over -- and "this week" resets -- at Pacific
// midnight for every user, regardless of where they're actually playing
// from, so the whole platform shares one definition of "today."
const GOLFABLE_TZ = "America/Los_Angeles";

// en-CA formats as YYYY-MM-DD, which is exactly the wall-clock date in the
// target zone -- no manual offset math needed.
export function todayISO(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ }).format(new Date());
}

// Reads the current Pacific wall-clock date/time by formatting `now` into
// that zone, then constructs a Date whose UTC fields equal those wall-clock
// values -- a standard trick for doing zone-aware date arithmetic (like
// "roll back to Monday") without a timezone library.
function pacificWallClockAsUTC(now: Date): Date {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: GOLFABLE_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
  return new Date(
    Date.UTC(get("year"), get("month") - 1, get("day"), get("hour") % 24, get("minute"), get("second"))
  );
}

function startOfWeekISO(): string {
  const now = new Date();
  const wallClock = pacificWallClockAsUTC(now);
  const offsetMs = now.getTime() - wallClock.getTime();

  const day = wallClock.getUTCDay(); // 0 = Sunday
  const diffToMonday = day === 0 ? 6 : day - 1;
  const monday = new Date(wallClock);
  monday.setUTCDate(wallClock.getUTCDate() - diffToMonday);
  monday.setUTCHours(0, 0, 0, 0);

  // monday is Pacific-midnight-Monday expressed with UTC fields -- add back
  // the real UTC offset to get the actual instant that moment occurred.
  return new Date(monday.getTime() + offsetMs).toISOString();
}

export async function getDrillForDate(date: string): Promise<{ drill: Drill; maxScore: number } | null> {
  const { data: daily } = await supabase
    .from("daily_golfable")
    .select("drill_id")
    .eq("date", date)
    .single();
  if (!daily) return null;

  const { data: drillRow } = await supabase
    .from("drills")
    .select("*")
    .eq("id", daily.drill_id)
    .single<DrillRow>();
  if (!drillRow) return null;

  return { drill: toDrill(drillRow), maxScore: drillRow.max_score };
}

export async function getTodaysDrill(): Promise<{ drill: Drill; maxScore: number } | null> {
  return getDrillForDate(todayISO());
}

// Unlike getDrillForDate, this isn't scoped to the shared daily calendar --
// Choose Your Own Golfable lets a member play any drill in the library,
// logged against today's date.
export async function getDrillById(drillId: string): Promise<{ drill: Drill; maxScore: number } | null> {
  const { data: drillRow } = await supabase.from("drills").select("*").eq("id", drillId).single<DrillRow>();
  if (!drillRow) return null;
  return { drill: toDrill(drillRow), maxScore: drillRow.max_score };
}

export async function getPersonalBest(
  userId: string,
  drillId: string,
  direction: ScoreDirection = "higher"
): Promise<number | null> {
  const { data } = await supabase
    .from("scores")
    .select("score")
    .eq("user_id", userId)
    .eq("drill_id", drillId)
    .order("score", { ascending: direction === "lower" })
    .limit(1)
    .maybeSingle();
  return data?.score ?? null;
}

// Counts by when a score was logged, not which date the drill was originally
// scheduled for -- so catching up an old Golfable from the Library still
// counts toward this week's goal. Counts distinct Pacific calendar days
// with at least one score, not total score rows, so playing several drills
// in one sitting (a daily Golfable plus a couple of Choose Your Own picks,
// say) only ever contributes one day toward the weekly goal.
export async function getSessionsThisWeek(userId: string): Promise<number> {
  const { data } = await supabase
    .from("scores")
    .select("created_at")
    .eq("user_id", userId)
    .gte("created_at", startOfWeekISO());
  if (!data) return 0;
  const dayFormatter = new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ });
  const days = new Set(data.map((row) => dayFormatter.format(new Date(row.created_at as string))));
  return days.size;
}

export async function getMyScoreForDate(userId: string, drillId: string, date: string): Promise<number | null> {
  const { data } = await supabase
    .from("scores")
    .select("score")
    .eq("user_id", userId)
    .eq("drill_id", drillId)
    .eq("date", date)
    .maybeSingle();
  return data?.score ?? null;
}

export async function getLastAttemptScore(
  userId: string,
  drillId: string,
  beforeDate: string
): Promise<number | null> {
  const { data } = await supabase
    .from("scores")
    .select("score")
    .eq("user_id", userId)
    .eq("drill_id", drillId)
    .lt("date", beforeDate)
    .order("date", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data?.score ?? null;
}

export async function submitScore(userId: string, drillId: string, score: number, date: string): Promise<void> {
  const { error } = await supabase
    .from("scores")
    .upsert({ user_id: userId, drill_id: drillId, date, score }, { onConflict: "user_id,drill_id,date" });
  if (error) throw error;
}

export interface LeaderboardEntry {
  userId: string;
  firstName: string;
  score: number;
  tier: HandicapTier;
}

// A studio member is covered by their studio's own private leaderboard --
// their scores don't also count toward the public/national one unless
// they've explicitly opted in (profiles.share_scores_publicly), so every
// public-facing leaderboard query excludes a studio member who hasn't.
const PUBLIC_LEADERBOARD_FILTER = "studio_id.is.null,share_scores_publicly.eq.true";

export async function getTierLeaderboard(
  drillId: string,
  tier: HandicapTier,
  date: string,
  direction: ScoreDirection = "higher"
): Promise<LeaderboardEntry[]> {
  const { data } = await supabase
    .from("scores")
    .select("user_id, score, profiles!inner(first_name, tier, studio_id, share_scores_publicly)")
    .eq("drill_id", drillId)
    .eq("date", date)
    .eq("profiles.tier", tier)
    .or(PUBLIC_LEADERBOARD_FILTER, { referencedTable: "profiles" })
    .order("score", { ascending: direction === "lower" });

  if (!data) return [];
  return data.map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      userId: row.user_id as string,
      firstName: profile.first_name as string,
      score: row.score as number,
      tier: profile.tier as HandicapTier,
    };
  });
}

// Unlike getTierLeaderboard, this spans every tier by default -- the Home
// screen's "live" leaderboard for whoever has played today's drill, ranked
// highest score first. The full Leaderboard screen also uses this (and
// getStudioLeaderboard below) for its "All" view, passing `tier` to narrow
// to one when a specific tier filter is picked instead -- `limit` left
// undefined there returns everyone rather than just a short preview list.
export async function getGlobalLeaderboard(
  drillId: string,
  date: string,
  limit: number | undefined,
  direction: ScoreDirection = "higher",
  tier?: HandicapTier
): Promise<LeaderboardEntry[]> {
  let query = supabase
    .from("scores")
    .select("user_id, score, profiles!inner(first_name, tier, studio_id, share_scores_publicly)")
    .eq("drill_id", drillId)
    .eq("date", date)
    .or(PUBLIC_LEADERBOARD_FILTER, { referencedTable: "profiles" })
    .order("score", { ascending: direction === "lower" });
  if (tier) query = query.eq("profiles.tier", tier);
  if (limit !== undefined) query = query.limit(limit);
  const { data } = await query;

  if (!data) return [];
  return data.map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      userId: row.user_id as string,
      firstName: profile.first_name as string,
      score: row.score as number,
      tier: profile.tier as HandicapTier,
    };
  });
}

export interface GolfableCalendarEntry {
  date: string;
  drill: Drill;
  maxScore: number;
}

export interface PastGolfableEntry extends GolfableCalendarEntry {
  completed: boolean;
  score: number | null;
}

export async function getPastGolfables(userId: string): Promise<PastGolfableEntry[]> {
  const { data: daily } = await supabase
    .from("daily_golfable")
    .select("date, drills(*)")
    .lt("date", todayISO())
    .order("date", { ascending: false });
  if (!daily || daily.length === 0) return [];

  const dates = daily.map((row) => row.date as string);
  const { data: scores } = await supabase
    .from("scores")
    .select("date, drill_id, score")
    .eq("user_id", userId)
    .in("date", dates);

  const scoreMap = new Map<string, number>();
  (scores ?? []).forEach((s) => scoreMap.set(`${s.date}_${s.drill_id}`, s.score));

  const entries: PastGolfableEntry[] = [];
  for (const row of daily) {
    const drillRow = oneDrillRow(row.drills as DrillRow | DrillRow[] | null);
    if (!drillRow) continue;
    const date = row.date as string;
    const score = scoreMap.get(`${date}_${drillRow.id}`) ?? null;
    entries.push({
      date,
      drill: toDrill(drillRow),
      maxScore: drillRow.max_score,
      completed: score !== null,
      score,
    });
  }
  return entries;
}

export async function getUpcomingGolfables(): Promise<GolfableCalendarEntry[]> {
  const { data } = await supabase
    .from("daily_golfable")
    .select("date, drills(*)")
    .gt("date", todayISO())
    .order("date", { ascending: true });
  if (!data) return [];

  const entries: GolfableCalendarEntry[] = [];
  for (const row of data) {
    const drillRow = oneDrillRow(row.drills as DrillRow | DrillRow[] | null);
    if (!drillRow) continue;
    entries.push({ date: row.date as string, drill: toDrill(drillRow), maxScore: drillRow.max_score });
  }
  return entries;
}

export interface ProfileUpdate {
  first_name?: string;
  last_name?: string;
  tier?: HandicapTier;
  handicap_band?: HandicapBand;
  weekly_goal?: number;
  has_seen_walkthrough?: boolean;
  share_scores_publicly?: boolean;
}

export async function updateProfile(userId: string, updates: ProfileUpdate): Promise<void> {
  const { error } = await supabase.from("profiles").update(updates).eq("id", userId);
  if (error) throw error;
}

// Always the same object key per user (no extension) so re-uploading just
// overwrites it in place instead of orphaning the old file under a
// different name -- the correct MIME type still gets served from the
// contentType set at upload time. The avatars bucket is private and its
// storage.objects RLS policy scopes every read/write to the caller's own
// folder, so nobody else can upload here or ever fetch this file back.
export async function uploadAvatar(userId: string, file: File): Promise<string> {
  const path = `${userId}/avatar`;
  const { error: uploadError } = await supabase.storage
    .from("avatars")
    .upload(path, file, { upsert: true, contentType: file.type });
  if (uploadError) throw uploadError;

  const { error: profileError } = await supabase.from("profiles").update({ avatar_path: path }).eq("id", userId);
  if (profileError) throw profileError;

  return path;
}

// The bucket is private, so the photo can only ever be fetched through a
// short-lived signed URL scoped to the requesting user's own RLS access --
// there is no public URL for it.
export async function getAvatarSignedUrl(path: string): Promise<string | null> {
  const { data, error } = await supabase.storage.from("avatars").createSignedUrl(path, 3600);
  if (error || !data) return null;
  return data.signedUrl;
}

export interface ScoreHistoryEntry {
  date: string;
  createdAt: string;
  drill: Drill;
  maxScore: number;
  score: number;
  /** Set only for an entry synthesized from a round (see getRoundDerivedScoreHistoryEntries)
   *  -- there's no real scores row behind it, just round data re-scored through
   *  that drill's own rubric. Real logged attempts leave this undefined. */
  source?: "round";
}

// A category needs 3+ logged attempts before its Golfable Score populates.
export const GOLFABLE_SCORE_MIN_ATTEMPTS = 3;
// ...but only ever the 10 most recent count toward it, so an old bad
// stretch eventually rolls off and improvement is actually reachable.
export const GOLFABLE_SCORE_WINDOW = 10;

// getScoreHistory already orders newest-first, so slicing after filtering
// keeps the most recent GOLFABLE_SCORE_WINDOW attempts in that category.
// Exported so the score-detail page can list exactly the attempts that
// produced the number, without redefining "which ones count" a second time.
// Rep drills (scored === false) are checked off, not scored, so they count
// toward the weekly goal but never toward the Golfable Score.
export function recentCategoryAttempts(history: ScoreHistoryEntry[], category: SkillCategory): ScoreHistoryEntry[] {
  return history.filter((h) => h.drill.category === category && h.drill.scored !== false).slice(0, GOLFABLE_SCORE_WINDOW);
}

export interface GolfableScores {
  categoryScores: Record<SkillCategory, number | null>;
  categoryAttempts: Record<SkillCategory, number>;
  overallScore: number | null;
}

// Shared by Home and Progress so the two screens can never drift on the
// formula: each category is the average of score/maxScore (as a 0-100)
// across its most recent attempts, live off the same score history both
// screens already fetch -- never stored, so it's always current.
export function computeGolfableScores(history: ScoreHistoryEntry[]): GolfableScores {
  const categoryScores = {} as Record<SkillCategory, number | null>;
  const categoryAttempts = {} as Record<SkillCategory, number>;

  for (const category of SKILL_CATEGORIES) {
    const entries = recentCategoryAttempts(history, category);
    categoryAttempts[category] = entries.length;
    if (entries.length < GOLFABLE_SCORE_MIN_ATTEMPTS) {
      categoryScores[category] = null;
      continue;
    }
    const avgPct = entries.reduce((sum, e) => sum + e.score / e.maxScore, 0) / entries.length;
    categoryScores[category] = Math.round(avgPct * 100);
  }

  const allScores = SKILL_CATEGORIES.map((c) => categoryScores[c]);
  const overallScore = allScores.every((s) => s !== null)
    ? Math.round(allScores.reduce((sum, s) => sum + s!, 0) / allScores.length)
    : null;

  return { categoryScores, categoryAttempts, overallScore };
}

export const FOUNDER_SPOTS = 100;

// head: true returns only the row count, not the rows themselves -- safe to
// call from the logged-out marketing page even though it hits the publicly
// readable profiles table.
export async function getFounderSpotsRemaining(): Promise<number> {
  const { count } = await supabase.from("profiles").select("id", { count: "exact", head: true });
  return Math.max(FOUNDER_SPOTS - (count ?? 0), 0);
}

export async function getScoreHistory(userId: string): Promise<ScoreHistoryEntry[]> {
  const { data } = await supabase
    .from("scores")
    .select("date, score, created_at, drills(*)")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (!data) return [];

  const entries: ScoreHistoryEntry[] = [];
  for (const row of data) {
    const drillRow = oneDrillRow(row.drills as DrillRow | DrillRow[] | null);
    if (!drillRow) continue;
    entries.push({
      date: row.date as string,
      createdAt: row.created_at as string,
      drill: toDrill(drillRow),
      maxScore: drillRow.max_score,
      score: row.score as number,
    });
  }
  return entries;
}

export interface AdminUserOverview {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  tier: HandicapTier;
  weeklyGoal: number;
  marketingOptIn: boolean;
  createdAt: string;
  totalScores: number;
  sessionsThisWeek: number;
  lastActive: string | null;
  studioName: string | null;
  individualTier: string | null;
  subscriptionStatus: string | null;
}

// Admin-only: throws if the caller isn't flagged is_admin (enforced
// server-side in the RPC itself, not just hidden client-side).
export async function getAdminUserOverview(): Promise<AdminUserOverview[]> {
  const { data, error } = await supabase.rpc("admin_user_overview");
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    firstName: row.first_name as string,
    lastName: row.last_name as string,
    email: row.email as string,
    tier: row.tier as HandicapTier,
    weeklyGoal: row.weekly_goal as number,
    marketingOptIn: row.marketing_opt_in as boolean,
    createdAt: row.created_at as string,
    totalScores: Number(row.total_scores),
    sessionsThisWeek: Number(row.sessions_this_week),
    lastActive: (row.last_active as string) ?? null,
    studioName: (row.studio_name as string) ?? null,
    individualTier: (row.individual_tier as string) ?? null,
    subscriptionStatus: (row.subscription_status as string) ?? null,
  }));
}

export interface ClubDistanceEntry {
  id: string;
  club: string;
  distanceYards: number;
  createdAt: string;
}

// Inserts every swing from a session in one round trip -- each stays its
// own row, so the per-club average (computed client-side from all rows)
// naturally folds new sessions into the running average rather than
// overwriting it.
export async function logClubDistances(userId: string, club: string, distancesYards: number[]): Promise<void> {
  const { error } = await supabase
    .from("club_distances")
    .insert(distancesYards.map((distance_yards) => ({ user_id: userId, club, distance_yards })));
  if (error) throw error;
}

export async function deleteClubDistance(id: string): Promise<void> {
  const { error } = await supabase.from("club_distances").delete().eq("id", id);
  if (error) throw error;
}

export async function getClubDistances(userId: string): Promise<ClubDistanceEntry[]> {
  const { data } = await supabase
    .from("club_distances")
    .select("id, club, distance_yards, created_at")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (!data) return [];
  return data.map((row) => ({
    id: row.id as string,
    club: row.club as string,
    distanceYards: row.distance_yards as number,
    createdAt: row.created_at as string,
  }));
}

// Unlike getDrillForDate/getPastGolfables/getUpcomingGolfables, this isn't
// scoped to the shared daily calendar -- Challenge Mode lets you pick any
// drill in the library to compete on, so it needs the whole (optionally
// category-filtered) list.
export async function getAllDrills(category?: SkillCategory): Promise<{ drill: Drill; maxScore: number }[]> {
  let query = supabase.from("drills").select("*").order("name", { ascending: true });
  if (category) query = query.eq("category", category);
  const { data } = await query;
  if (!data) return [];
  return (data as DrillRow[]).map((row) => ({ drill: toDrill(row), maxScore: row.max_score }));
}

export interface Challenge {
  id: string;
  code: string;
  creatorId: string;
  creatorFirstName: string;
  drill: Drill;
  maxScore: number;
  wager: string | null;
  note: string | null;
  createdAt: string;
}

interface ChallengeRow {
  id: string;
  code: string;
  creator_id: string;
  wager: string | null;
  note: string | null;
  created_at: string;
  drills: DrillRow | DrillRow[] | null;
  profiles: { first_name: string } | { first_name: string }[] | null;
}

function toChallenge(row: ChallengeRow): Challenge | null {
  const drillRow = oneDrillRow(row.drills);
  if (!drillRow) return null;
  const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
  return {
    id: row.id,
    code: row.code,
    creatorId: row.creator_id,
    creatorFirstName: profile?.first_name ?? "Someone",
    drill: toDrill(drillRow),
    maxScore: drillRow.max_score,
    wager: row.wager,
    note: row.note,
    createdAt: row.created_at,
  };
}

// Short, unambiguous (no 0/O/1/I/L) codes -- meant to be read aloud or
// texted at the range, not typed carefully at a desk.
const CHALLENGE_CODE_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const CHALLENGE_CODE_LENGTH = 5;

function generateChallengeCode(): string {
  let code = "";
  for (let i = 0; i < CHALLENGE_CODE_LENGTH; i++) {
    code += CHALLENGE_CODE_ALPHABET[Math.floor(Math.random() * CHALLENGE_CODE_ALPHABET.length)];
  }
  return code;
}

// No friends graph needed to "invite" someone -- creating a challenge just
// mints a shareable code and joins the creator as its first participant.
export async function createChallenge(
  creatorId: string,
  drillId: string,
  wager: string | null,
  note: string | null
): Promise<{ id: string; code: string }> {
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = generateChallengeCode();
    const { data, error } = await supabase
      .from("challenges")
      .insert({ creator_id: creatorId, drill_id: drillId, code, wager, note })
      .select("id, code")
      .single();
    if (!error && data) {
      await joinChallenge(data.id as string, creatorId);
      return { id: data.id as string, code: data.code as string };
    }
    if (error && error.code !== "23505") throw error; // 23505 = unique_violation on the code -- retry with a new one
  }
  throw new Error("Couldn't generate a unique challenge code -- try again.");
}

export async function getChallengeByCode(code: string): Promise<Challenge | null> {
  const { data } = await supabase
    .from("challenges")
    .select("id, code, creator_id, wager, note, created_at, drills(*), profiles(first_name)")
    .eq("code", code.trim().toUpperCase())
    .maybeSingle();
  if (!data) return null;
  return toChallenge(data as unknown as ChallengeRow);
}

export async function getChallenge(id: string): Promise<Challenge | null> {
  const { data } = await supabase
    .from("challenges")
    .select("id, code, creator_id, wager, note, created_at, drills(*), profiles(first_name)")
    .eq("id", id)
    .maybeSingle();
  if (!data) return null;
  return toChallenge(data as unknown as ChallengeRow);
}

// Upsert with ignoreDuplicates so re-entering a code you've already joined
// (or the creator revisiting their own challenge) is a harmless no-op
// instead of a unique-constraint error.
export async function joinChallenge(challengeId: string, userId: string): Promise<void> {
  const { error } = await supabase
    .from("challenge_participants")
    .upsert({ challenge_id: challengeId, user_id: userId }, { onConflict: "challenge_id,user_id", ignoreDuplicates: true });
  if (error) throw error;
}

// Creator-only (enforced by RLS) -- deletes the challenge outright.
// challenge_participants cascades, so any joiners are removed too.
export async function cancelChallenge(challengeId: string): Promise<void> {
  const { error } = await supabase.from("challenges").delete().eq("id", challengeId);
  if (error) throw error;
}

export interface ChallengeParticipant {
  userId: string;
  firstName: string;
  score: number | null;
}

export async function getChallengeParticipants(
  challengeId: string,
  direction: ScoreDirection = "higher"
): Promise<ChallengeParticipant[]> {
  const { data } = await supabase
    .from("challenge_participants")
    .select("user_id, score, profiles!inner(first_name)")
    .eq("challenge_id", challengeId);
  if (!data) return [];
  return data
    .map((row) => {
      const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
      return {
        userId: row.user_id as string,
        firstName: profile.first_name as string,
        score: (row.score as number | null) ?? null,
      };
    })
    .sort((a, b) => {
      if (a.score === null && b.score === null) return 0;
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return direction === "lower" ? a.score - b.score : b.score - a.score;
    });
}

export async function submitChallengeScore(challengeId: string, userId: string, score: number): Promise<void> {
  const { error } = await supabase
    .from("challenge_participants")
    .update({ score, submitted_at: new Date().toISOString() })
    .eq("challenge_id", challengeId)
    .eq("user_id", userId);
  if (error) throw error;
}

export interface ChallengeSummary {
  id: string;
  code: string;
  drillName: string;
  category: SkillCategory;
  participantCount: number;
  myScore: number | null;
  createdAt: string;
}

export async function getMyChallenges(userId: string): Promise<ChallengeSummary[]> {
  const { data: participantRows } = await supabase
    .from("challenge_participants")
    .select("challenge_id, score")
    .eq("user_id", userId);
  if (!participantRows || participantRows.length === 0) return [];

  const challengeIds = participantRows.map((r) => r.challenge_id as string);
  const myScoreByChallenge = new Map(participantRows.map((r) => [r.challenge_id as string, r.score as number | null]));

  const { data: challengeRows } = await supabase
    .from("challenges")
    .select("id, code, created_at, drills(name, category)")
    .in("id", challengeIds)
    .order("created_at", { ascending: false });
  if (!challengeRows) return [];

  const { data: allParticipants } = await supabase
    .from("challenge_participants")
    .select("challenge_id")
    .in("challenge_id", challengeIds);
  const countByChallenge = new Map<string, number>();
  (allParticipants ?? []).forEach((row) => {
    const id = row.challenge_id as string;
    countByChallenge.set(id, (countByChallenge.get(id) ?? 0) + 1);
  });

  return challengeRows.map((row) => {
    const drillRow = Array.isArray(row.drills) ? row.drills[0] : row.drills;
    return {
      id: row.id as string,
      code: row.code as string,
      drillName: (drillRow?.name as string) ?? "Unknown Drill",
      category: (drillRow?.category as SkillCategory) ?? "driver",
      participantCount: countByChallenge.get(row.id as string) ?? 1,
      myScore: myScoreByChallenge.get(row.id as string) ?? null,
      createdAt: row.created_at as string,
    };
  });
}

export interface Studio {
  id: string;
  name: string;
  slug: string;
  ownerUserId: string;
  createdAt: string;
  canceledAt: string | null;
}

interface StudioRow {
  id: string;
  name: string;
  slug: string;
  owner_user_id: string;
  created_at: string;
  canceled_at: string | null;
}

function toStudio(row: StudioRow): Studio {
  return {
    id: row.id,
    name: row.name,
    slug: row.slug,
    ownerUserId: row.owner_user_id,
    createdAt: row.created_at,
    canceledAt: row.canceled_at ?? null,
  };
}

export async function getStudioBySlug(slug: string): Promise<Studio | null> {
  const { data } = await supabase.from("studios").select("*").eq("slug", slug).maybeSingle<StudioRow>();
  return data ? toStudio(data) : null;
}

export async function getStudioById(studioId: string): Promise<Studio | null> {
  const { data } = await supabase.from("studios").select("*").eq("id", studioId).maybeSingle<StudioRow>();
  return data ? toStudio(data) : null;
}

// A member belongs to at most one studio -- joining a new one just
// overwrites the old value. Goes through the server because it also has
// to cancel any existing individual Stripe subscription (studio_id itself
// is service-role-only to write, see 0026_studio_lifecycle.sql).
export async function joinStudio(accessToken: string, studioId: string): Promise<void> {
  const res = await fetch("/api/join-studio", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ studioId }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't join that studio -- try again.");
}

// Leaving is pure self-service -- no billing to unwind, since a studio
// member isn't individually billed while covered. They'll be walked
// through checkout again next time they open Profile.
export async function leaveStudio(): Promise<void> {
  const { error } = await supabase.rpc("leave_studio");
  if (error) throw error;
}

// Admin-only: ends the studio's coverage for every member at once, same
// effect as if each of them left individually.
export async function cancelStudio(studioId: string): Promise<void> {
  const { error } = await supabase.rpc("cancel_studio", { target_studio_id: studioId });
  if (error) throw error;
}

// Same shape as getGlobalLeaderboard, but filtered to one studio's roster
// instead of every Golfable member -- this is what a studio's members see
// as their primary, private leaderboard.
export async function getStudioLeaderboard(
  studioId: string,
  drillId: string,
  date: string,
  limit: number | undefined,
  direction: ScoreDirection = "higher",
  tier?: HandicapTier
): Promise<LeaderboardEntry[]> {
  let query = supabase
    .from("scores")
    .select("user_id, score, profiles!inner(first_name, studio_id, tier)")
    .eq("drill_id", drillId)
    .eq("date", date)
    .eq("profiles.studio_id", studioId)
    .order("score", { ascending: direction === "lower" });
  if (tier) query = query.eq("profiles.tier", tier);
  if (limit !== undefined) query = query.limit(limit);
  const { data } = await query;

  if (!data) return [];
  return data.map((row) => {
    const profile = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      userId: row.user_id as string,
      firstName: profile.first_name as string,
      score: row.score as number,
      tier: profile.tier as HandicapTier,
    };
  });
}

// A member's personal rank is tracked within their studio (across every
// tier there, same as the studio leaderboard's default "All" view) if
// they're in one, or the public tier-wide board otherwise -- used for
// Today's rank card and the Leaderboard section's "My Week" view, so both
// agree on where "your rank" comes from.
export async function getRankBoard(
  studioId: string | null,
  drillId: string,
  tier: HandicapTier,
  date: string,
  direction: ScoreDirection = "higher"
): Promise<LeaderboardEntry[]> {
  return studioId
    ? getStudioLeaderboard(studioId, drillId, date, undefined, direction)
    : getTierLeaderboard(drillId, tier, date, direction);
}

export interface StudioRosterEntry {
  id: string;
  firstName: string;
  lastName: string;
  tier: HandicapTier;
  weeklyGoal: number;
  createdAt: string;
  totalScores: number;
  sessionsThisWeek: number;
  lastActive: string | null;
}

// Admin-only from the studio owner's side: throws if the caller doesn't
// own target_studio_id (enforced server-side in the RPC, not just hidden
// client-side).
export async function getStudioRoster(studioId: string): Promise<StudioRosterEntry[]> {
  const { data, error } = await supabase.rpc("studio_roster", { target_studio_id: studioId });
  if (error) throw error;
  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: row.id as string,
    firstName: row.first_name as string,
    lastName: row.last_name as string,
    tier: row.tier as HandicapTier,
    weeklyGoal: row.weekly_goal as number,
    createdAt: row.created_at as string,
    totalScores: Number(row.total_scores),
    sessionsThisWeek: Number(row.sessions_this_week),
    lastActive: (row.last_active as string) ?? null,
  }));
}

// Used by the Profile screen to decide whether to show a "Manage your
// studio" entry point -- most members get null back here.
export async function getStudioByOwnerId(ownerUserId: string): Promise<Studio | null> {
  const { data } = await supabase.from("studios").select("*").eq("owner_user_id", ownerUserId).maybeSingle<StudioRow>();
  return data ? toStudio(data) : null;
}

// Site-admin only. Goes through the server (not a direct table insert)
// because it also has to set the owner's studio_id and cancel any
// individual subscription they already had -- both of those touch
// service-role-only columns and Stripe. See api/create-studio.ts.
export async function createStudio(accessToken: string, name: string, ownerUserId: string): Promise<Studio> {
  const res = await fetch("/api/create-studio", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ name, ownerUserId }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't create that studio -- try again.");
  return { ...body, canceledAt: null } as Studio;
}

export interface StudioOverview extends Studio {
  ownerFirstName: string;
  ownerLastName: string;
  memberCount: number;
}

// Site-admin's studio list: studios + profiles are both publicly readable,
// so this is a plain composed query rather than a security-definer RPC.
export async function getStudiosOverview(): Promise<StudioOverview[]> {
  const { data: studioRows } = await supabase
    .from("studios")
    .select("*, profiles!owner_user_id(first_name, last_name)")
    .order("created_at", { ascending: false });
  if (!studioRows || studioRows.length === 0) return [];

  const { data: memberRows } = await supabase.from("profiles").select("studio_id").not("studio_id", "is", null);
  const countByStudio = new Map<string, number>();
  (memberRows ?? []).forEach((row) => {
    const id = row.studio_id as string;
    countByStudio.set(id, (countByStudio.get(id) ?? 0) + 1);
  });

  return studioRows.map((row) => {
    const owner = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      ...toStudio(row as StudioRow),
      ownerFirstName: (owner?.first_name as string) ?? "Unknown",
      ownerLastName: (owner?.last_name as string) ?? "",
      memberCount: countByStudio.get(row.id as string) ?? 0,
    };
  });
}

// --- Individual billing -------------------------------------------------

// Assigns (once) and returns this member's individual pricing tier --
// 'free', 'tier_799', 'tier_1499', or 'tier_1999'. Returns null for a
// studio member, who's covered by their studio's flat fee instead.
export async function assignIndividualTier(userId: string): Promise<string | null> {
  const { data, error } = await supabase.rpc("assign_individual_tier", { target_user_id: userId });
  if (error) throw error;
  return data;
}

// Both of these call a Vercel serverless function (not Supabase directly)
// since creating a Checkout/Portal session requires the Stripe secret key,
// which never reaches the browser.
export async function createCheckoutSession(accessToken: string): Promise<string> {
  const res = await fetch("/api/create-checkout-session", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't start checkout.");
  return body.url as string;
}

export async function createPortalSession(accessToken: string): Promise<string> {
  const res = await fetch("/api/create-portal-session", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't open billing portal.");
  return body.url as string;
}

export interface TestNotificationResult {
  sent: number;
  staleRemoved: number;
  errors: string[];
}

// Sends a push to the caller's own subscriptions only -- independent of
// the daily cron send, so it works as both a "did this turn on?" check
// and a VAPID-key diagnostic. Folded into send-daily-notifications.ts
// server-side (dispatched by auth header) to stay under Vercel Hobby's
// serverless-function-per-deployment cap, so this still calls that route.
export async function sendTestNotification(accessToken: string): Promise<TestNotificationResult> {
  const res = await fetch("/api/send-daily-notifications", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't send a test notification.");
  return body as TestNotificationResult;
}

// ---------------------------------------------------------------------------
// Handicap tracking

export interface HandicapEntry {
  handicapIndex: number | null;
  avgScorePar72: number | null;
  recordedAt: string;
}

function toHandicapEntry(row: {
  handicap_index: number | null;
  avg_score_par72: number | null;
  recorded_at: string;
}): HandicapEntry {
  return {
    handicapIndex: row.handicap_index,
    avgScorePar72: row.avg_score_par72,
    recordedAt: row.recorded_at,
  };
}

export async function getLatestHandicap(userId: string): Promise<HandicapEntry | null> {
  const { data } = await supabase
    .from("handicap_history")
    .select("handicap_index, avg_score_par72, recorded_at")
    .eq("user_id", userId)
    .order("recorded_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? toHandicapEntry(data) : null;
}

export async function getHandicapHistory(userId: string): Promise<HandicapEntry[]> {
  const { data } = await supabase
    .from("handicap_history")
    .select("handicap_index, avg_score_par72, recorded_at")
    .eq("user_id", userId)
    .order("recorded_at", { ascending: true });
  return (data ?? []).map(toHandicapEntry);
}

// One of handicapIndex/avgScorePar72 must be set -- enforced by a DB check
// constraint too, but validating client-side gives a clearer error.
export async function logHandicap(
  userId: string,
  handicapIndex: number | null,
  avgScorePar72: number | null
): Promise<void> {
  if (handicapIndex === null && avgScorePar72 === null) {
    throw new Error("Enter a handicap or an average score.");
  }
  const { error } = await supabase
    .from("handicap_history")
    .insert({ user_id: userId, handicap_index: handicapIndex, avg_score_par72: avgScorePar72 });
  if (error) throw error;
}

// A player's due for another update once 30 days have passed since their
// last one -- close enough to "monthly" without needing a cron job to
// track it.
const HANDICAP_PROMPT_INTERVAL_DAYS = 30;

export function isHandicapUpdateDue(latest: HandicapEntry | null): boolean {
  if (!latest) return true;
  const daysSince = (Date.now() - new Date(latest.recordedAt).getTime()) / (1000 * 60 * 60 * 24);
  return daysSince >= HANDICAP_PROMPT_INTERVAL_DAYS;
}

// ---------------------------------------------------------------------------
// Golfable Games ratings

export async function getMyRatingForDrill(userId: string, drillId: string): Promise<number | null> {
  const { data } = await supabase
    .from("drill_ratings")
    .select("rating")
    .eq("user_id", userId)
    .eq("drill_id", drillId)
    .maybeSingle();
  return data?.rating ?? null;
}

export async function rateDrill(userId: string, drillId: string, rating: number): Promise<void> {
  const { error } = await supabase
    .from("drill_ratings")
    .upsert({ user_id: userId, drill_id: drillId, rating }, { onConflict: "user_id,drill_id" });
  if (error) throw error;
}

export interface DrillRatingSummary {
  avgRating: number;
  ratingCount: number;
}

// Keyed by drill_id so the Library screen can look up each drill's
// community rating without a query per card.
export async function getAllDrillRatingSummaries(): Promise<Record<string, DrillRatingSummary>> {
  const { data } = await supabase.from("drill_rating_summary").select("drill_id, avg_rating, rating_count");
  const summaries: Record<string, DrillRatingSummary> = {};
  for (const row of data ?? []) {
    summaries[row.drill_id as string] = {
      avgRating: row.avg_rating as number,
      ratingCount: row.rating_count as number,
    };
  }
  return summaries;
}

export async function getMyDrillRatings(userId: string): Promise<Record<string, number>> {
  const { data } = await supabase.from("drill_ratings").select("drill_id, rating").eq("user_id", userId);
  const ratings: Record<string, number> = {};
  for (const row of data ?? []) ratings[row.drill_id as string] = row.rating as number;
  return ratings;
}

// ---------------------------------------------------------------------------
// My Bag

// Club Gapping is the more accurate, measured source, so a club's My Bag
// yardage comes from its Club Gapping average whenever one exists; only
// clubs with no logged swings fall back to the manual bag_clubs value.
// This is what keeps the two tools showing the same number for a club.
export async function getMyBag(userId: string): Promise<BagEntry[]> {
  const [{ data: bagRows }, { data: distanceRows }] = await Promise.all([
    supabase.from("bag_clubs").select("club, yardage").eq("user_id", userId),
    supabase.from("club_distances").select("club, distance_yards").eq("user_id", userId),
  ]);

  const manualByClub = new Map((bagRows ?? []).map((row) => [row.club as string, row.yardage as number | null]));

  const distancesByClub = new Map<string, number[]>();
  for (const row of distanceRows ?? []) {
    const club = row.club as string;
    const list = distancesByClub.get(club) ?? [];
    list.push(row.distance_yards as number);
    distancesByClub.set(club, list);
  }

  return BAG_CLUBS.map((club) => {
    const distances = distancesByClub.get(club);
    if (distances && distances.length > 0) {
      const yardage = Math.round(distances.reduce((sum, d) => sum + d, 0) / distances.length);
      return { club, yardage, source: "gapping" as const, sampleCount: distances.length };
    }
    return { club, yardage: manualByClub.get(club) ?? null, source: "manual" as const };
  });
}

export async function setBagClubYardage(userId: string, club: BagClub, yardage: number | null): Promise<void> {
  const { error } = await supabase
    .from("bag_clubs")
    .upsert({ user_id: userId, club, yardage }, { onConflict: "user_id,club" });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// My Game -- a player's own anecdotal 1-10 read on each part of their game.
// No history, just a current snapshot; feeds "Recommended for You".

export async function getMyGameRatings(userId: string): Promise<Partial<Record<SkillCategory, number>>> {
  const { data } = await supabase.from("game_ratings").select("category, rating").eq("user_id", userId);
  const ratings: Partial<Record<SkillCategory, number>> = {};
  for (const row of data ?? []) ratings[row.category as SkillCategory] = row.rating as number;
  return ratings;
}

export async function setGameRating(userId: string, category: SkillCategory, rating: number): Promise<void> {
  const { error } = await supabase
    .from("game_ratings")
    .upsert(
      { user_id: userId, category, rating, updated_at: new Date().toISOString() },
      { onConflict: "user_id,category" }
    );
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Forum -- categories, threads, and replies. Every write (thread/reply
// creation, moderation review) goes through an api/forum-*.ts endpoint
// rather than a direct table insert/update -- see 0034_forum.sql for why: a
// post's status is decided by a server-side moderation check the client
// must not be able to set itself.

export type ForumContentStatus = "visible" | "pending_review" | "removed";

export interface ForumCategory {
  id: string;
  slug: string;
  name: string;
  description: string;
}

export interface ForumThreadSummary {
  id: string;
  categoryId: string;
  title: string;
  status: ForumContentStatus;
  pinned: boolean;
  createdAt: string;
  authorId: string;
  authorFirstName: string;
  authorLastName: string;
  replyCount: number;
  lastActivityAt: string;
}

export interface ForumThread {
  id: string;
  categoryId: string;
  title: string;
  body: string;
  status: ForumContentStatus;
  pinned: boolean;
  createdAt: string;
  editedAt: string | null;
  authorId: string;
  authorFirstName: string;
  authorLastName: string;
}

export interface ForumReply {
  id: string;
  threadId: string;
  body: string;
  status: ForumContentStatus;
  createdAt: string;
  editedAt: string | null;
  authorId: string;
  authorFirstName: string;
  authorLastName: string;
}

// How many new things are waiting in the forum since this user last opened
// it -- computed server-side (get_forum_notification_counts) since what
// counts differs by role: admins see every new thread (not replies);
// everyone else sees new admin threads plus replies to threads they
// started. Scoped per category (not one global cursor) so the hub screen
// can show which category actually has something new, keyed by category
// id for easy lookup.
export async function getForumNotificationCounts(): Promise<Record<string, number>> {
  const { data, error } = await supabase.rpc("get_forum_notification_counts");
  if (error) throw error;
  const counts: Record<string, number> = {};
  for (const row of data ?? []) counts[row.category_id] = row.unread_count;
  return counts;
}

// "Seen" happens when a category is actually opened -- not the hub screen,
// which would zero out every badge before showing which category it was in.
export async function markForumCategorySeen(userId: string, categoryId: string): Promise<void> {
  const { error } = await supabase
    .from("forum_category_last_seen")
    .upsert({ user_id: userId, category_id: categoryId, last_seen_at: new Date().toISOString() });
  if (error) throw error;
}

export async function getForumCategories(): Promise<ForumCategory[]> {
  const { data } = await supabase.from("forum_categories").select("id, slug, name, description").order("sort_order");
  return (data ?? []).map((row) => ({
    id: row.id as string,
    slug: row.slug as string,
    name: row.name as string,
    description: row.description as string,
  }));
}

export async function getForumCategoryBySlug(slug: string): Promise<ForumCategory | null> {
  const { data } = await supabase
    .from("forum_categories")
    .select("id, slug, name, description")
    .eq("slug", slug)
    .maybeSingle();
  if (!data) return null;
  return { id: data.id, slug: data.slug, name: data.name, description: data.description };
}

export async function getForumThreads(categoryId: string): Promise<ForumThreadSummary[]> {
  const { data } = await supabase
    .from("forum_thread_summary")
    .select("*")
    .eq("category_id", categoryId)
    .order("pinned", { ascending: false })
    .order("last_activity_at", { ascending: false });
  if (!data) return [];
  return data.map((row) => ({
    id: row.id as string,
    categoryId: row.category_id as string,
    title: row.title as string,
    status: row.status as ForumContentStatus,
    pinned: row.pinned as boolean,
    createdAt: row.created_at as string,
    authorId: row.author_id as string,
    authorFirstName: row.author_first_name as string,
    authorLastName: row.author_last_name as string,
    replyCount: Number(row.reply_count),
    lastActivityAt: row.last_activity_at as string,
  }));
}

export async function getForumThread(threadId: string): Promise<ForumThread | null> {
  const { data } = await supabase
    .from("forum_threads")
    .select(
      "id, category_id, title, body, status, pinned, created_at, edited_at, author_id, profiles!inner(first_name, last_name)"
    )
    .eq("id", threadId)
    .maybeSingle();
  if (!data) return null;
  const author = Array.isArray(data.profiles) ? data.profiles[0] : data.profiles;
  return {
    id: data.id,
    categoryId: data.category_id,
    title: data.title,
    body: data.body,
    status: data.status as ForumContentStatus,
    pinned: data.pinned,
    createdAt: data.created_at,
    editedAt: data.edited_at,
    authorId: data.author_id,
    authorFirstName: author.first_name as string,
    authorLastName: author.last_name as string,
  };
}

// Includes the caller's own pending/removed replies (RLS lets an author see
// their own regardless of status) -- the UI decides how to render those.
export async function getForumReplies(threadId: string): Promise<ForumReply[]> {
  const { data } = await supabase
    .from("forum_replies")
    .select("id, thread_id, body, status, created_at, edited_at, author_id, profiles!inner(first_name, last_name)")
    .eq("thread_id", threadId)
    .order("created_at", { ascending: true });
  if (!data) return [];
  return data.map((row) => {
    const author = Array.isArray(row.profiles) ? row.profiles[0] : row.profiles;
    return {
      id: row.id as string,
      threadId: row.thread_id as string,
      body: row.body as string,
      status: row.status as ForumContentStatus,
      createdAt: row.created_at as string,
      editedAt: row.edited_at as string | null,
      authorId: row.author_id as string,
      authorFirstName: author.first_name as string,
      authorLastName: author.last_name as string,
    };
  });
}

export interface ForumPostResult {
  id: string;
  status: ForumContentStatus;
  createdAt: string;
}

export async function createForumThread(
  accessToken: string,
  categoryId: string,
  title: string,
  body: string
): Promise<ForumPostResult> {
  const res = await fetch("/api/forum-create-thread", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ categoryId, title, body }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error ?? "Couldn't post that -- try again.");
  return { id: result.id, status: result.status, createdAt: result.createdAt };
}

export async function createForumReply(accessToken: string, threadId: string, body: string): Promise<ForumPostResult> {
  const res = await fetch("/api/forum-create-reply", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ threadId, body }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error ?? "Couldn't post that reply -- try again.");
  return { id: result.id, status: result.status, createdAt: result.createdAt };
}

export interface ForumEditResult {
  id: string;
  status: ForumContentStatus;
  editedAt: string;
}

export async function editForumThread(
  accessToken: string,
  threadId: string,
  title: string,
  body: string
): Promise<ForumEditResult> {
  const res = await fetch("/api/forum-edit-thread", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ threadId, title, body }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error ?? "Couldn't save that edit -- try again.");
  return { id: result.id, status: result.status, editedAt: result.editedAt };
}

export async function editForumReply(accessToken: string, replyId: string, body: string): Promise<ForumEditResult> {
  const res = await fetch("/api/forum-edit-reply", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ replyId, body }),
  });
  const result = await res.json();
  if (!res.ok) throw new Error(result.error ?? "Couldn't save that edit -- try again.");
  return { id: result.id, status: result.status, editedAt: result.editedAt };
}

// ---------------------------------------------------------------------------
// Forum moderation (admin) -- flagged posts awaiting a human decision.

export interface ForumModerationFlag {
  id: string;
  contentType: "thread" | "reply";
  contentId: string;
  authorFirstName: string;
  authorLastName: string;
  reason: "word_list" | "ai_flagged" | "both";
  matchedTerms: string[];
  aiCategories: string[];
  aiReasoning: string | null;
  createdAt: string;
  title: string | null;
  body: string;
}

export async function getForumModerationQueue(): Promise<ForumModerationFlag[]> {
  const { data: flags } = await supabase
    .from("forum_moderation_flags")
    .select("id, content_type, content_id, reason, matched_terms, ai_categories, ai_reasoning, created_at, profiles!inner(first_name, last_name)")
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  if (!flags || flags.length === 0) return [];

  const threadIds = flags.filter((f) => f.content_type === "thread").map((f) => f.content_id);
  const replyIds = flags.filter((f) => f.content_type === "reply").map((f) => f.content_id);

  const [{ data: threads }, { data: replies }] = await Promise.all([
    threadIds.length
      ? supabase.from("forum_threads").select("id, title, body").in("id", threadIds)
      : Promise.resolve({ data: [] as { id: string; title: string; body: string }[] }),
    replyIds.length
      ? supabase.from("forum_replies").select("id, body").in("id", replyIds)
      : Promise.resolve({ data: [] as { id: string; body: string }[] }),
  ]);

  const threadById = new Map((threads ?? []).map((t) => [t.id, t]));
  const replyById = new Map((replies ?? []).map((r) => [r.id, r]));

  return flags.map((flag) => {
    const author = Array.isArray(flag.profiles) ? flag.profiles[0] : flag.profiles;
    const content =
      flag.content_type === "thread" ? threadById.get(flag.content_id) : replyById.get(flag.content_id);
    return {
      id: flag.id,
      contentType: flag.content_type as "thread" | "reply",
      contentId: flag.content_id,
      authorFirstName: author.first_name as string,
      authorLastName: author.last_name as string,
      reason: flag.reason as "word_list" | "ai_flagged" | "both",
      matchedTerms: flag.matched_terms as string[],
      aiCategories: flag.ai_categories as string[],
      aiReasoning: flag.ai_reasoning as string | null,
      createdAt: flag.created_at as string,
      title: flag.content_type === "thread" ? (content as { title?: string } | undefined)?.title ?? null : null,
      body: content?.body ?? "",
    };
  });
}

export async function reviewForumFlag(
  accessToken: string,
  flagId: string,
  decision: "approved" | "rejected"
): Promise<void> {
  const res = await fetch("/api/forum-review-flag", {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}` },
    body: JSON.stringify({ flagId, decision }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(body.error ?? "Couldn't review that flag -- try again.");
}

// ---------------------------------------------------------------------------
// In-round tracker -- a live, freeform scorecard (no course database; par is
// entered per hole as you play). Purely personal data, so unlike scores
// (public, for the leaderboard) both tables are private to their owner and
// written directly from the client under RLS, not through a server
// endpoint -- there's no moderation concern here.

export interface Round {
  id: string;
  holeCount: number;
  startedAt: string;
  completedAt: string | null;
}

export type FairwayMissSide = "left" | "right";

export type GreenMissDirection =
  | "long"
  | "long_right"
  | "right"
  | "short_right"
  | "short"
  | "short_left"
  | "left"
  | "long_left";

export interface RoundHole {
  id: string;
  roundId: string;
  holeNumber: number;
  par: number;
  score: number | null;
  fairwayHit: boolean | null;
  fairwayMissSide: FairwayMissSide | null;
  greenInRegulation: boolean | null;
  greenMissDirection: GreenMissDirection | null;
  putts: number | null;
  penaltyStrokes: number;
}

function toRound(row: {
  id: string;
  hole_count: number;
  started_at: string;
  completed_at: string | null;
}): Round {
  return { id: row.id, holeCount: row.hole_count, startedAt: row.started_at, completedAt: row.completed_at };
}

function toRoundHole(row: {
  id: string;
  round_id: string;
  hole_number: number;
  par: number;
  score: number | null;
  fairway_hit: boolean | null;
  fairway_miss_side: string | null;
  green_in_regulation: boolean | null;
  green_miss_direction: string | null;
  putts: number | null;
  penalty_strokes: number;
}): RoundHole {
  return {
    id: row.id,
    roundId: row.round_id,
    holeNumber: row.hole_number,
    par: row.par,
    score: row.score,
    fairwayHit: row.fairway_hit,
    fairwayMissSide: row.fairway_miss_side as FairwayMissSide | null,
    greenInRegulation: row.green_in_regulation,
    greenMissDirection: row.green_miss_direction as GreenMissDirection | null,
    putts: row.putts,
    penaltyStrokes: row.penalty_strokes,
  };
}

const ROUND_COLUMNS = "id, hole_count, started_at, completed_at";
const ROUND_HOLE_COLUMNS =
  "id, round_id, hole_number, par, score, fairway_hit, fairway_miss_side, green_in_regulation, green_miss_direction, putts, penalty_strokes";

// A round left in progress (completed_at still null) -- at most one at a
// time in practice, since starting a new one has no reason to happen while
// another is open, but this just takes the most recent if there's ever more
// than one.
export async function getActiveRound(userId: string): Promise<Round | null> {
  const { data } = await supabase
    .from("rounds")
    .select(ROUND_COLUMNS)
    .eq("user_id", userId)
    .is("completed_at", null)
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? toRound(data) : null;
}

export async function getRoundHistory(userId: string): Promise<Round[]> {
  const { data } = await supabase
    .from("rounds")
    .select(ROUND_COLUMNS)
    .eq("user_id", userId)
    .not("completed_at", "is", null)
    .order("completed_at", { ascending: false });
  return (data ?? []).map(toRound);
}

export async function getRound(roundId: string): Promise<Round | null> {
  const { data } = await supabase.from("rounds").select(ROUND_COLUMNS).eq("id", roundId).maybeSingle();
  return data ? toRound(data) : null;
}

export async function getRoundHoles(roundId: string): Promise<RoundHole[]> {
  const { data } = await supabase
    .from("round_holes")
    .select(ROUND_HOLE_COLUMNS)
    .eq("round_id", roundId)
    .order("hole_number");
  return (data ?? []).map(toRoundHole);
}

// Creates the round plus one blank hole row per hole (par defaulted to 4,
// the most common -- adjusted per hole as you play since there's no course
// data to pull real pars from; putts defaulted to 2, a green in
// regulation's expectation -- both are real stored values from the start,
// not just what the editor happens to display, so a hole nobody touches
// still scores as a 2-putt instead of coming back blank).
export async function startRound(userId: string, holeCount: 9 | 18): Promise<Round> {
  const { data, error } = await supabase
    .from("rounds")
    .insert({ user_id: userId, hole_count: holeCount })
    .select(ROUND_COLUMNS)
    .single();
  if (error) throw error;

  const holes = Array.from({ length: holeCount }, (_, i) => ({
    round_id: data.id,
    user_id: userId,
    hole_number: i + 1,
    par: 4,
    putts: 2,
  }));
  const { error: holesError } = await supabase.from("round_holes").insert(holes);
  if (holesError) throw holesError;

  return toRound(data);
}

export interface RoundHoleUpdate {
  par?: number;
  score?: number | null;
  fairwayHit?: boolean | null;
  fairwayMissSide?: FairwayMissSide | null;
  greenInRegulation?: boolean | null;
  greenMissDirection?: GreenMissDirection | null;
  putts?: number | null;
  penaltyStrokes?: number;
}

export async function updateRoundHole(holeId: string, updates: RoundHoleUpdate): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.par !== undefined) payload.par = updates.par;
  if (updates.score !== undefined) payload.score = updates.score;
  if (updates.fairwayHit !== undefined) payload.fairway_hit = updates.fairwayHit;
  if (updates.fairwayMissSide !== undefined) payload.fairway_miss_side = updates.fairwayMissSide;
  if (updates.greenInRegulation !== undefined) payload.green_in_regulation = updates.greenInRegulation;
  if (updates.greenMissDirection !== undefined) payload.green_miss_direction = updates.greenMissDirection;
  if (updates.putts !== undefined) payload.putts = updates.putts;
  if (updates.penaltyStrokes !== undefined) payload.penalty_strokes = updates.penaltyStrokes;
  const { error } = await supabase.from("round_holes").update(payload).eq("id", holeId);
  if (error) throw error;
}

export async function finishRound(roundId: string): Promise<void> {
  const { error } = await supabase.from("rounds").update({ completed_at: new Date().toISOString() }).eq("id", roundId);
  if (error) throw error;
}

// Discards a round started by mistake -- cascades to its hole rows.
export async function abandonRound(roundId: string): Promise<void> {
  const { error } = await supabase.from("rounds").delete().eq("id", roundId);
  if (error) throw error;
}

export interface RoundStats {
  holesPlayed: number;
  totalScore: number;
  totalPar: number;
  scoreToPar: number;
  girHit: number;
  girOpportunities: number;
  firHit: number;
  firOpportunities: number;
  totalPutts: number;
  totalPenalties: number;
  upAndDownHit: number;
  upAndDownOpportunities: number;
}

// Up and down (did you save par after missing the green) is never asked of
// the player directly -- missing the green but still carding par or better
// only happens by holing the chip or getting up and down in two, so score
// vs. par on a missed-green hole *is* the stat.
export function upAndDownResult(hole: RoundHole): boolean | null {
  if (hole.greenInRegulation !== false || hole.score === null) return null;
  return hole.score <= hole.par;
}

// Fairway-hit only makes sense on par 4s/5s (there's no fairway target off
// the tee on a par 3), so those holes are excluded from the FIR
// opportunity count entirely rather than counted as a miss. Up and down
// only makes sense on a hole where the green was actually missed --
// scrambling is specifically "how often you save par after that."
export function computeRoundStats(holes: RoundHole[]): RoundStats {
  const played = holes.filter((h) => h.score !== null);
  const firEligible = holes.filter((h) => h.par !== 3 && h.fairwayHit !== null);
  const girTracked = holes.filter((h) => h.greenInRegulation !== null);
  const upAndDownEligible = holes.filter((h) => upAndDownResult(h) !== null);
  return {
    holesPlayed: played.length,
    totalScore: played.reduce((sum, h) => sum + (h.score ?? 0), 0),
    totalPar: played.reduce((sum, h) => sum + h.par, 0),
    scoreToPar: played.reduce((sum, h) => sum + (h.score ?? 0) - h.par, 0),
    girHit: girTracked.filter((h) => h.greenInRegulation).length,
    girOpportunities: girTracked.length,
    firHit: firEligible.filter((h) => h.fairwayHit).length,
    firOpportunities: firEligible.length,
    // played, not holes -- putts defaults to 2 for every hole from the
    // moment a round starts, so summing unplayed holes here would count
    // phantom putts for holes nobody's gotten to yet.
    totalPutts: played.reduce((sum, h) => sum + (h.putts ?? 0), 0),
    totalPenalties: played.reduce((sum, h) => sum + h.penaltyStrokes, 0),
    upAndDownHit: upAndDownEligible.filter((h) => upAndDownResult(h)).length,
    upAndDownOpportunities: upAndDownEligible.length,
  };
}

// ---------------------------------------------------------------------------
// Round-derived Golfable scores -- a round played on the course re-scored
// through a specific drill's own rubric, so it's directly comparable to a
// practice-session attempt at that drill. Only drills whose entire scoring
// rubric is something the round tracker actually captures get a mapping
// here -- e.g. an approach/GIR drill that also awards proximity-to-hole
// points doesn't, since the round tracker only records a hit/miss, and a
// naive "1 point per GIR" translation would understate what the real drill
// asks for. Deliberately never written to the scores table (that stays
// real logged attempts only, since it's also what the daily leaderboard
// reads) -- these are computed on the fly and blended in only where a
// Golfable Score number is calculated.

export type RoundDerivedDrillId = "no-3-putts" | "18-holes" | "fairway-finder" | "up-and-down";

export const ROUND_DERIVED_DRILL_IDS: RoundDerivedDrillId[] = [
  "no-3-putts",
  "18-holes",
  "fairway-finder",
  "up-and-down",
];

export interface RoundDerivedScore {
  score: number;
  maxScore: number;
  holesUsed: number;
}

const ROUND_DERIVED_SCORERS: Record<RoundDerivedDrillId, (holes: RoundHole[]) => RoundDerivedScore | null> = {
  // Same 2/1/0-per-hole rubric as the drill itself, applied to real putts
  // per hole instead of the drill's simulated distances. Gated on score
  // (not putts) being set -- putts defaults to 2 for every hole the moment
  // a round starts, played or not, so it can't be used to tell whether a
  // hole was actually played.
  "no-3-putts": (holes) => {
    const played = holes.filter((h) => h.score !== null);
    if (played.length === 0) return null;
    const score = played.reduce((sum, h) => sum + (h.putts === 1 ? 2 : h.putts === 2 ? 1 : 0), 0);
    return { score, maxScore: played.length * 2, holesUsed: played.length };
  },
  // Total putts, fewer is better -- same idea as the drill, scaled to
  // however many holes were actually played (the real drill's own 60-over-
  // 18-holes ceiling, applied per hole played).
  "18-holes": (holes) => {
    const played = holes.filter((h) => h.score !== null);
    if (played.length === 0) return null;
    const score = played.reduce((sum, h) => sum + (h.putts ?? 0), 0);
    const maxScore = Math.round((60 / 18) * played.length);
    return { score, maxScore, holesUsed: played.length };
  },
  // Fairway hits out of fairway opportunities (par 4s/5s only) -- a
  // fraction rather than forced onto the drill's fixed 10 attempts, since a
  // round rarely has exactly 10 of them.
  "fairway-finder": (holes) => {
    const eligible = holes.filter((h) => h.par !== 3 && h.fairwayHit !== null);
    if (eligible.length === 0) return null;
    const score = eligible.filter((h) => h.fairwayHit).length;
    return { score, maxScore: eligible.length, holesUsed: eligible.length };
  },
  // Same points-per-ball idea as the drill (1 for getting up and down,
  // -1 for missing) applied to every hole where the green was actually
  // missed, clamped at 0 same as the drill's own round-level floor. This
  // doesn't distinguish the drill's 2-point "holed it directly" case --
  // the round tracker only records a yes/no save, not how.
  "up-and-down": (holes) => {
    const eligible = holes.filter((h) => upAndDownResult(h) !== null);
    if (eligible.length === 0) return null;
    const raw = eligible.reduce((sum, h) => sum + (upAndDownResult(h) ? 1 : -1), 0);
    return { score: Math.max(0, raw), maxScore: eligible.length * 2, holesUsed: eligible.length };
  },
};

export function getRoundDerivedScore(drillId: string, holes: RoundHole[]): RoundDerivedScore | null {
  const scorer = ROUND_DERIVED_SCORERS[drillId as RoundDerivedDrillId];
  return scorer ? scorer(holes) : null;
}

export interface RoundDerivedBest extends RoundDerivedScore {
  roundId: string;
  completedAt: string;
}

// The best of all your completed rounds, re-scored through this drill's
// rubric -- shown next to your actual Golfable personal best so "how good
// am I at this in a controlled rep vs. for real on the course" sit side by
// side. Returns null for a drill with no mapping, or if you have no rounds
// with the relevant data yet.
export async function getBestRoundDerivedScore(
  userId: string,
  drillId: string,
  direction: ScoreDirection
): Promise<RoundDerivedBest | null> {
  if (!(drillId in ROUND_DERIVED_SCORERS)) return null;
  const rounds = await getRoundHistory(userId);
  let best: RoundDerivedBest | null = null;
  for (const round of rounds) {
    if (!round.completedAt) continue;
    const holes = await getRoundHoles(round.id);
    const result = getRoundDerivedScore(drillId, holes);
    if (!result) continue;
    if (!best || isBetterScore(result.score, best.score, direction)) {
      best = { ...result, roundId: round.id, completedAt: round.completedAt };
    }
  }
  return best;
}

// Every completed round, re-scored through every mapped drill it has data
// for, as synthetic ScoreHistoryEntry rows -- merge these into a real
// getScoreHistory() result (then re-sort by createdAt) before computing
// Golfable Score so round performance is factored in, without those rows
// ever touching the scores table itself.
export async function getRoundDerivedScoreHistoryEntries(userId: string): Promise<ScoreHistoryEntry[]> {
  const rounds = await getRoundHistory(userId);
  if (rounds.length === 0) return [];

  const drillCache = new Map<string, Drill | null>();
  async function drillFor(id: string): Promise<Drill | null> {
    if (!drillCache.has(id)) {
      const found = await getDrillById(id);
      drillCache.set(id, found?.drill ?? null);
    }
    return drillCache.get(id) ?? null;
  }

  const entries: ScoreHistoryEntry[] = [];
  for (const round of rounds) {
    if (!round.completedAt) continue;
    const holes = await getRoundHoles(round.id);
    for (const drillId of ROUND_DERIVED_DRILL_IDS) {
      const derived = getRoundDerivedScore(drillId, holes);
      if (!derived) continue;
      const drill = await drillFor(drillId);
      if (!drill) continue;
      entries.push({
        date: round.completedAt.slice(0, 10),
        createdAt: round.completedAt,
        drill,
        maxScore: derived.maxScore,
        score: derived.score,
        source: "round",
      });
    }
  }
  return entries;
}

// Real logged attempts plus round-derived ones, merged and re-sorted
// newest-first -- the single history array anything computing a Golfable
// Score should use, so the number and "here's what makes it up" breakdown
// (GolfableScoreDetailScreen) always agree.
export async function getBlendedScoreHistory(userId: string): Promise<ScoreHistoryEntry[]> {
  const [real, roundDerived] = await Promise.all([getScoreHistory(userId), getRoundDerivedScoreHistoryEntries(userId)]);
  return [...real, ...roundDerived].sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}

// ---------------------------------------------------------------------------
// Round-derived signals for "Recommended for You" -- blended with the
// self-rating (game_ratings) so a category can be flagged weak either
// because you said so, or because your actual rounds show it. Rough,
// hand-picked calibration converting each stat into the same 1-10 scale as
// the self-rating.
function ratingFromRange(value: number, worst: number, best: number): number {
  const t = (value - worst) / (best - worst);
  return Math.max(1, Math.min(10, Math.round(1 + 9 * Math.max(0, Math.min(1, t)))));
}

export async function getRoundCategorySignals(userId: string): Promise<Partial<Record<SkillCategory, number>>> {
  const rounds = await getRoundHistory(userId);
  if (rounds.length === 0) return {};

  const allHoles = (await Promise.all(rounds.map((r) => getRoundHoles(r.id)))).flat();
  const signals: Partial<Record<SkillCategory, number>> = {};

  // score, not putts, is the "was this hole actually played" signal --
  // putts defaults to 2 for every hole from the moment a round starts.
  const puttedHoles = allHoles.filter((h) => h.score !== null);
  if (puttedHoles.length > 0) {
    const avgPutts = puttedHoles.reduce((sum, h) => sum + (h.putts ?? 0), 0) / puttedHoles.length;
    signals.putter = ratingFromRange(avgPutts, 2.3, 1.7); // fewer putts is better, so "best" is the low end
  }

  const firHoles = allHoles.filter((h) => h.par !== 3 && h.fairwayHit !== null);
  if (firHoles.length > 0) {
    const firPct = firHoles.filter((h) => h.fairwayHit).length / firHoles.length;
    signals.driver = ratingFromRange(firPct, 0, 0.7);
  }

  const girHoles = allHoles.filter((h) => h.greenInRegulation !== null);
  if (girHoles.length > 0) {
    const girPct = girHoles.filter((h) => h.greenInRegulation).length / girHoles.length;
    signals.irons = ratingFromRange(girPct, 0, 0.6);
  }

  const upAndDownHoles = allHoles.filter((h) => upAndDownResult(h) !== null);
  if (upAndDownHoles.length > 0) {
    const upAndDownPct = upAndDownHoles.filter((h) => upAndDownResult(h)).length / upAndDownHoles.length;
    signals.wedges = ratingFromRange(upAndDownPct, 0, 0.45); // 45%+ scrambling is already a strong amateur number
  }

  return signals;
}

// Averages the two signals where both exist, otherwise takes whichever one
// is present -- a category with neither stays unset, same as today.
export function blendGameRatings(
  selfRatings: Partial<Record<SkillCategory, number>>,
  roundSignals: Partial<Record<SkillCategory, number>>
): Partial<Record<SkillCategory, number>> {
  const blended: Partial<Record<SkillCategory, number>> = {};
  for (const category of SKILL_CATEGORIES) {
    const self = selfRatings[category];
    const round = roundSignals[category];
    if (self !== undefined && round !== undefined) blended[category] = (self + round) / 2;
    else if (self !== undefined) blended[category] = self;
    else if (round !== undefined) blended[category] = round;
  }
  return blended;
}

// ---------------------------------------------------------------------------
// Golfable Fit -- gated behind profiles.fit_access, same pattern as
// is_admin, since it's visible to one person for now rather than rolled
// out generally.

export interface FitProfile {
  goals: string | null;
  goalWeightLossLbs: number | null;
  fitnessLevel: string | null;
  injuries: string | null;
  swingFocus: string | null;
  tightAreas: string | null;
  exercisePreferences: string | null;
  sleepGoalHours: number | null;
  updatedAt: string;
}

function toFitProfile(row: {
  goals: string | null;
  goal_weight_loss_lbs: number | null;
  fitness_level: string | null;
  injuries: string | null;
  swing_focus: string | null;
  tight_areas: string | null;
  exercise_preferences: string | null;
  sleep_goal_hours?: number | string | null;
  updated_at: string;
}): FitProfile {
  return {
    goals: row.goals,
    goalWeightLossLbs: row.goal_weight_loss_lbs,
    fitnessLevel: row.fitness_level,
    injuries: row.injuries,
    swingFocus: row.swing_focus,
    tightAreas: row.tight_areas,
    exercisePreferences: row.exercise_preferences,
    sleepGoalHours: row.sleep_goal_hours == null ? null : Number(row.sleep_goal_hours),
    updatedAt: row.updated_at,
  };
}

export async function getFitProfile(userId: string): Promise<FitProfile | null> {
  const { data } = await supabase.from("fit_profiles").select("*").eq("user_id", userId).maybeSingle();
  return data ? toFitProfile(data) : null;
}

export interface FitNutritionPlan {
  dailyCalories: number | null;
  proteinLevel: string | null;
  carbLevel: string | null;
  fatLevel: string | null;
  produceLevel: string | null;
  mealsPerDay: number | null;
  rules: string[];
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  waterGoalOz: number | null;
  proteinHitsGoal: number;
}

function toFitNutritionPlan(row: {
  daily_calories: number | null;
  protein_level: string | null;
  carb_level: string | null;
  fat_level: string | null;
  produce_level: string | null;
  meals_per_day: number | null;
  rules: string[];
  protein_g?: number | null;
  carbs_g?: number | null;
  fat_g?: number | null;
  water_goal_oz?: number | null;
  protein_hits_goal?: number | null;
}): FitNutritionPlan {
  return {
    dailyCalories: row.daily_calories,
    proteinLevel: row.protein_level,
    carbLevel: row.carb_level,
    fatLevel: row.fat_level,
    produceLevel: row.produce_level,
    mealsPerDay: row.meals_per_day,
    rules: row.rules,
    proteinG: row.protein_g ?? null,
    carbsG: row.carbs_g ?? null,
    fatG: row.fat_g ?? null,
    waterGoalOz: row.water_goal_oz ?? null,
    proteinHitsGoal: row.protein_hits_goal ?? 4,
  };
}

export async function getFitNutritionPlan(userId: string): Promise<FitNutritionPlan | null> {
  const { data } = await supabase.from("fit_nutrition_plans").select("*").eq("user_id", userId).maybeSingle();
  return data ? toFitNutritionPlan(data) : null;
}

export interface FitExercise {
  id: string;
  name: string;
  targetCount: number | null;
  unit: string | null;
  cue: string | null;
}

export interface FitSection {
  id: string;
  title: string;
  setCount: number | null;
  exercises: FitExercise[];
}

export interface FitSessionTemplate {
  id: string;
  name: string;
  sections: FitSection[];
}

export interface FitBlock {
  id: string;
  name: string;
  weekCount: number;
  sessionsPerWeek: number;
  stepGoal: number | null;
  careNotes: string | null;
  status: "active" | "completed" | "planned";
  templates: FitSessionTemplate[];
  // Block-program fields (0067). All null/empty on blocks seeded before it.
  goalLabel: string | null;
  targetExercise: string | null;
  targetValue: number | null;
  targetUnit: string | null;
  startDate: string | null;
  kind: string;
  weeks: FitBlockWeek[];
}

export type FitBlockPhase = "build" | "deload" | "benchmark";

export interface FitBlockWeek {
  weekNumber: number;
  phase: FitBlockPhase;
  intensityPct: number | null;
  notes: string | null;
}

// Week N of the block for a Pacific date, derived from the block's start
// Monday -- null before the block starts or when it has no start_date.
// Clamped to week_count so a block left running past its end reads as its
// last week rather than "week 7 of 5".
export function fitBlockWeekNumber(block: { startDate: string | null; weekCount: number }, date: string = todayISO()): number | null {
  if (!block.startDate || date < block.startDate) return null;
  const days = Math.round((Date.parse(`${date}T00:00:00Z`) - Date.parse(`${block.startDate}T00:00:00Z`)) / 86_400_000);
  return Math.min(Math.floor(days / 7) + 1, block.weekCount);
}

type FitBlockRow = {
  id: string;
  name: string;
  week_count: number;
  sessions_per_week: number;
  step_goal: number | null;
  care_notes: string | null;
  status: string;
  goal_label: string | null;
  target_exercise: string | null;
  target_value: number | string | null;
  target_unit: string | null;
  start_date: string | null;
  kind: string | null;
};

function toFitBlock(row: FitBlockRow, templates: FitSessionTemplate[], weeks: FitBlockWeek[]): FitBlock {
  return {
    id: row.id,
    name: row.name,
    weekCount: row.week_count,
    sessionsPerWeek: row.sessions_per_week,
    stepGoal: row.step_goal,
    careNotes: row.care_notes,
    status: row.status as FitBlock["status"],
    templates,
    goalLabel: row.goal_label,
    targetExercise: row.target_exercise,
    targetValue: row.target_value === null ? null : Number(row.target_value),
    targetUnit: row.target_unit,
    startDate: row.start_date,
    kind: row.kind ?? "standard",
    weeks,
  };
}

async function getFitBlockWeeks(blockId: string): Promise<FitBlockWeek[]> {
  const { data } = await supabase
    .from("fit_block_weeks")
    .select("week_number, phase, intensity_pct, notes")
    .eq("block_id", blockId)
    .order("week_number");
  return (data ?? []).map((w) => ({
    weekNumber: w.week_number,
    phase: w.phase as FitBlockPhase,
    intensityPct: w.intensity_pct,
    notes: w.notes,
  }));
}

// The active block plus every session template's full circuit, nested and
// ordered -- one round trip instead of the screen stitching templates,
// sections, and exercises together itself.
export async function getActiveFitBlock(userId: string): Promise<FitBlock | null> {
  const { data: blockRow } = await supabase
    .from("fit_blocks")
    .select(
      "id, name, week_count, sessions_per_week, step_goal, care_notes, status, goal_label, target_exercise, target_value, target_unit, start_date, kind"
    )
    .eq("user_id", userId)
    .eq("status", "active")
    .order("order_index", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!blockRow) return null;

  const [{ data: templateRows }, weeks] = await Promise.all([
    supabase.from("fit_session_templates").select("id, name, order_index").eq("block_id", blockRow.id).order("order_index"),
    getFitBlockWeeks(blockRow.id),
  ]);
  const templateIds = (templateRows ?? []).map((t) => t.id);
  if (templateIds.length === 0) return toFitBlock(blockRow as FitBlockRow, [], weeks);

  const [{ data: sectionRows }, { data: exerciseRows }] = await Promise.all([
    supabase
      .from("fit_block_sections")
      .select("id, session_template_id, title, set_count, order_index")
      .in("session_template_id", templateIds)
      .order("order_index"),
    supabase
      .from("fit_block_exercises")
      .select("id, section_id, name, target_count, unit, cue, order_index")
      .eq("user_id", userId),
  ]);

  const exercisesBySection = new Map<string, FitExercise[]>();
  for (const row of (exerciseRows ?? []).sort((a, b) => a.order_index - b.order_index)) {
    const list = exercisesBySection.get(row.section_id) ?? [];
    list.push({ id: row.id, name: row.name, targetCount: row.target_count, unit: row.unit, cue: row.cue });
    exercisesBySection.set(row.section_id, list);
  }

  const sectionsByTemplate = new Map<string, FitSection[]>();
  for (const s of sectionRows ?? []) {
    const list = sectionsByTemplate.get(s.session_template_id) ?? [];
    list.push({ id: s.id, title: s.title, setCount: s.set_count, exercises: exercisesBySection.get(s.id) ?? [] });
    sectionsByTemplate.set(s.session_template_id, list);
  }

  const templates: FitSessionTemplate[] = (templateRows ?? []).map((t) => ({
    id: t.id,
    name: t.name,
    sections: sectionsByTemplate.get(t.id) ?? [],
  }));

  return toFitBlock(blockRow as FitBlockRow, templates, weeks);
}

export interface FitWorkoutInstance {
  id: string;
  sessionTemplateId: string | null;
  status: "in_progress" | "completed";
  startedAt: string;
  completedAt: string | null;
}

function toFitWorkoutInstance(row: {
  id: string;
  session_template_id: string | null;
  status: string;
  started_at: string;
  completed_at: string | null;
}): FitWorkoutInstance {
  return {
    id: row.id,
    sessionTemplateId: row.session_template_id,
    status: row.status as FitWorkoutInstance["status"],
    startedAt: row.started_at,
    completedAt: row.completed_at,
  };
}

// This week's session instances (in progress or completed), oldest first --
// paired with the block's ordered templates client-side to render "Workout
// 1, Workout 2, ..." slots, since which slot each instance filled is just
// its position among the week's instances, not something stored.
export async function getWorkoutInstancesThisWeek(userId: string, blockId: string): Promise<FitWorkoutInstance[]> {
  const { data } = await supabase
    .from("fit_workout_logs")
    .select("id, session_template_id, status, started_at, completed_at")
    .eq("user_id", userId)
    .eq("block_id", blockId)
    .gte("started_at", startOfWeekISO())
    .order("started_at");
  return (data ?? []).map(toFitWorkoutInstance);
}

// Not week-bounded, unlike the query above -- a workout started right
// before a week boundary (or just left mid-circuit for a few days) would
// otherwise fall out of "this week"'s slot list and become impossible to
// get back into. Used to surface an always-visible "resume" banner
// regardless of which week it technically started in.
export async function getActiveWorkoutInstance(userId: string, blockId: string): Promise<FitWorkoutInstance | null> {
  const { data } = await supabase
    .from("fit_workout_logs")
    .select("id, session_template_id, status, started_at, completed_at")
    .eq("user_id", userId)
    .eq("block_id", blockId)
    .eq("status", "in_progress")
    .order("started_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  return data ? toFitWorkoutInstance(data) : null;
}

// Starts a new session instance for the given template, seeding one
// exercise-log row per exercise *per set* -- a 3-set circuit produces 3
// loggable rows per exercise, unchecked with no actual count yet, so
// they're logged one set at a time as the player goes through it. A
// section with no set_count (e.g. Foam Roll) still gets exactly one row.
export async function startWorkout(userId: string, blockId: string, sessionTemplateId: string): Promise<string> {
  const { data: blockRow } = await supabase.from("fit_blocks").select("start_date, week_count").eq("id", blockId).maybeSingle();
  const weekNumber = blockRow ? fitBlockWeekNumber({ startDate: blockRow.start_date, weekCount: blockRow.week_count }) : null;
  const { data: logRow, error } = await supabase
    .from("fit_workout_logs")
    .insert({
      user_id: userId,
      block_id: blockId,
      session_template_id: sessionTemplateId,
      status: "in_progress",
      week_number: weekNumber,
    })
    .select("id")
    .single();
  if (error) throw error;

  const { data: sectionRows } = await supabase
    .from("fit_block_sections")
    .select("id, set_count")
    .eq("session_template_id", sessionTemplateId);
  const setCountBySection = new Map((sectionRows ?? []).map((s) => [s.id, s.set_count ?? 1]));
  const sectionIds = [...setCountBySection.keys()];

  if (sectionIds.length > 0) {
    const { data: exerciseRows } = await supabase
      .from("fit_block_exercises")
      .select("id, section_id, order_index")
      .in("section_id", sectionIds);
    // Slots with a swap menu start on their default option.
    const exerciseIds = (exerciseRows ?? []).map((e) => e.id);
    const { data: defaultRows } =
      exerciseIds.length > 0
        ? await supabase.from("fit_exercise_options").select("id, exercise_id").in("exercise_id", exerciseIds).eq("is_default", true)
        : { data: [] };
    const defaultByExercise = new Map((defaultRows ?? []).map((o) => [o.exercise_id, o.id]));
    const logs = (exerciseRows ?? []).flatMap((e) => {
      const setCount = setCountBySection.get(e.section_id) ?? 1;
      return Array.from({ length: setCount }, (_, i) => ({
        workout_log_id: logRow.id,
        exercise_id: e.id,
        user_id: userId,
        order_index: e.order_index,
        set_number: i + 1,
        chosen_option_id: defaultByExercise.get(e.id) ?? null,
      }));
    });
    if (logs.length > 0) {
      const { error: logsError } = await supabase.from("fit_exercise_logs").insert(logs);
      if (logsError) throw logsError;
    }
  }

  return logRow.id;
}

export interface FitWorkoutExercise {
  logId: string;
  exerciseId: string;
  name: string;
  cue: string | null;
  targetCount: number | null;
  unit: string | null;
  actualCount: number | null;
  tracksWeight: boolean;
  targetWeightLbs: number | null;
  actualWeightLbs: number | null;
  completed: boolean;
  setNumber: number;
  // Swap menu for this slot (empty = no swaps); name/cue/prescription above
  // already reflect the chosen option.
  options: FitExerciseOption[];
  chosenOptionId: string | null;
}

export interface FitExerciseOption {
  id: string;
  name: string;
  prescription: string | null;
  cue: string | null;
  isDefault: boolean;
}

export interface FitWorkoutSetGroup {
  setNumber: number;
  exercises: FitWorkoutExercise[];
}

export interface FitWorkoutSectionView {
  id: string;
  title: string;
  setCount: number | null;
  sets: FitWorkoutSetGroup[];
}

export interface FitWorkoutSession {
  id: string;
  blockId: string;
  templateName: string;
  status: "in_progress" | "completed";
  startedAt: string;
  /** When "Start workout" was tapped; null while the workout is only being looked at. */
  timerStartedAt: string | null;
  completedAt: string | null;
  sections: FitWorkoutSectionView[];
}

// Everything the workout runner screen needs for one instance, nested and
// ordered -- pulled fresh from fit_exercise_logs/fit_block_exercises rather
// than reusing the block's own template data, so it stays correct even if
// the template's exercises change after this instance was started.
export async function getWorkoutSession(workoutLogId: string): Promise<FitWorkoutSession | null> {
  const { data: logRow } = await supabase
    .from("fit_workout_logs")
    .select("id, block_id, session_template_id, status, started_at, timer_started_at, completed_at")
    .eq("id", workoutLogId)
    .maybeSingle();
  if (!logRow) return null;

  const [{ data: templateRow }, { data: exerciseLogRows }] = await Promise.all([
    logRow.session_template_id
      ? supabase.from("fit_session_templates").select("name").eq("id", logRow.session_template_id).maybeSingle()
      : Promise.resolve({ data: null as { name: string } | null }),
    supabase
      .from("fit_exercise_logs")
      .select("id, exercise_id, completed, actual_count, actual_weight_lbs, set_number, order_index, chosen_option_id")
      .eq("workout_log_id", workoutLogId)
      .order("order_index"),
  ]);

  const exerciseIds = (exerciseLogRows ?? []).map((r) => r.exercise_id);
  const { data: exerciseRows } =
    exerciseIds.length > 0
      ? await supabase
          .from("fit_block_exercises")
          .select("id, section_id, name, target_count, unit, cue, tracks_weight, target_weight_lbs")
          .in("id", exerciseIds)
      : { data: [] };
  const exerciseById = new Map((exerciseRows ?? []).map((e) => [e.id, e]));

  const { data: optionRows } =
    exerciseIds.length > 0
      ? await supabase
          .from("fit_exercise_options")
          .select("id, exercise_id, name, prescription, cue, is_default, order_index")
          .in("exercise_id", [...new Set(exerciseIds)])
          .order("order_index")
      : { data: [] };
  const optionsByExercise = new Map<string, FitExerciseOption[]>();
  for (const o of optionRows ?? []) {
    const list = optionsByExercise.get(o.exercise_id) ?? [];
    list.push({ id: o.id, name: o.name, prescription: o.prescription, cue: o.cue, isDefault: o.is_default });
    optionsByExercise.set(o.exercise_id, list);
  }

  const sectionIds = [...new Set((exerciseRows ?? []).map((e) => e.section_id))];
  const { data: sectionRows } =
    sectionIds.length > 0
      ? await supabase.from("fit_block_sections").select("id, title, set_count, order_index").in("id", sectionIds)
      : { data: [] };

  // Group into section -> set number -> exercises, so the runner screen
  // can render "Set 1", "Set 2", ... as its own block within a section.
  const exercisesBySectionAndSet = new Map<string, Map<number, FitWorkoutExercise[]>>();
  for (const logRow2 of exerciseLogRows ?? []) {
    const exercise = exerciseById.get(logRow2.exercise_id);
    if (!exercise) continue;
    const bySet = exercisesBySectionAndSet.get(exercise.section_id) ?? new Map<number, FitWorkoutExercise[]>();
    const list = bySet.get(logRow2.set_number) ?? [];
    const options = optionsByExercise.get(exercise.id) ?? [];
    const chosen = options.find((o) => o.id === logRow2.chosen_option_id) ?? null;
    list.push({
      logId: logRow2.id,
      exerciseId: exercise.id,
      name: chosen?.name ?? exercise.name,
      cue: chosen?.cue || exercise.cue,
      targetCount: exercise.target_count,
      unit: exercise.unit,
      actualCount: logRow2.actual_count,
      tracksWeight: exercise.tracks_weight,
      targetWeightLbs: exercise.target_weight_lbs,
      actualWeightLbs: logRow2.actual_weight_lbs,
      completed: logRow2.completed,
      setNumber: logRow2.set_number,
      options,
      chosenOptionId: logRow2.chosen_option_id,
    });
    bySet.set(logRow2.set_number, list);
    exercisesBySectionAndSet.set(exercise.section_id, bySet);
  }

  const sections: FitWorkoutSectionView[] = (sectionRows ?? [])
    .sort((a, b) => a.order_index - b.order_index)
    .map((s) => {
      const bySet = exercisesBySectionAndSet.get(s.id) ?? new Map<number, FitWorkoutExercise[]>();
      const sets: FitWorkoutSetGroup[] = [...bySet.entries()]
        .sort(([a], [b]) => a - b)
        .map(([setNumber, exercises]) => ({ setNumber, exercises }));
      return { id: s.id, title: s.title, setCount: s.set_count, sets };
    });

  return {
    id: logRow.id,
    blockId: logRow.block_id,
    templateName: templateRow?.name ?? "Workout",
    status: logRow.status as FitWorkoutSession["status"],
    startedAt: logRow.started_at,
    timerStartedAt: logRow.timer_started_at ?? null,
    completedAt: logRow.completed_at,
    sections,
  };
}

export async function updateExerciseLog(
  logId: string,
  updates: { completed?: boolean; actualCount?: number | null; actualWeightLbs?: number | null }
): Promise<void> {
  const payload: Record<string, unknown> = {};
  if (updates.completed !== undefined) payload.completed = updates.completed;
  if (updates.actualCount !== undefined) payload.actual_count = updates.actualCount;
  if (updates.actualWeightLbs !== undefined) payload.actual_weight_lbs = updates.actualWeightLbs;
  const { error } = await supabase.from("fit_exercise_logs").update(payload).eq("id", logId);
  if (error) throw error;
}

// Swapping applies to every set of that slot in this workout -- a swap is
// "doing a different lift today", not a per-set choice.
export async function chooseExerciseOption(workoutLogId: string, exerciseId: string, optionId: string): Promise<void> {
  const { error } = await supabase
    .from("fit_exercise_logs")
    .update({ chosen_option_id: optionId })
    .eq("workout_log_id", workoutLogId)
    .eq("exercise_id", exerciseId);
  if (error) throw error;
}

// Completing a workout fires the fit_award_lift_prs trigger (0067), which
// writes a lift_pr badge for every lift whose top set beat the previous
// best -- returned here so the runner can celebrate them.
export async function finishWorkout(workoutLogId: string): Promise<FitBadge[]> {
  const { error } = await supabase
    .from("fit_workout_logs")
    .update({ status: "completed", completed_at: new Date().toISOString() })
    .eq("id", workoutLogId);
  if (error) throw error;
  const { data } = await supabase
    .from("fit_badges")
    .select(FIT_BADGE_COLUMNS)
    .eq("workout_log_id", workoutLogId)
    .eq("type", "lift_pr");
  return (data ?? []).map(toFitBadge);
}

// "Start workout": starts the clock. started_at moves to now as well, so
// the workout's date and length are when it was actually done, not when it
// was first opened to look at.
export async function startWorkoutTimer(workoutLogId: string): Promise<string> {
  const now = new Date().toISOString();
  const { error } = await supabase
    .from("fit_workout_logs")
    .update({ timer_started_at: now, started_at: now })
    .eq("id", workoutLogId);
  if (error) throw error;
  return now;
}

// Backs out of a workout started by mistake -- cascades to its exercise logs.
export async function abandonWorkout(workoutLogId: string): Promise<void> {
  const { error } = await supabase.from("fit_workout_logs").delete().eq("id", workoutLogId);
  if (error) throw error;
}

// Ends a block whether or not it was fully finished -- also abandons
// whatever workout instance is still in progress under it, so ending the
// program doesn't leave an orphaned in-progress session with no active
// block to resume it into.
export async function endFitBlock(userId: string, blockId: string): Promise<void> {
  const active = await getActiveWorkoutInstance(userId, blockId);
  if (active) await abandonWorkout(active.id);
  const { error } = await supabase
    .from("fit_blocks")
    .update({ status: "completed" })
    .eq("id", blockId)
    .eq("user_id", userId);
  if (error) throw error;
}

export interface FitPlannedBlock {
  id: string;
  name: string;
}

// The next block waiting to be started -- seeded ahead of time (by hand
// for now, auto-generated later) with status "planned" so "Begin New
// Program" has something to activate once the current block ends.
export async function getNextPlannedFitBlock(userId: string): Promise<FitPlannedBlock | null> {
  const { data } = await supabase
    .from("fit_blocks")
    .select("id, name")
    .eq("user_id", userId)
    .eq("status", "planned")
    .order("order_index")
    .limit(1)
    .maybeSingle();
  return data ?? null;
}

export async function beginFitBlock(userId: string, blockId: string): Promise<void> {
  const { error } = await supabase
    .from("fit_blocks")
    .update({ status: "active" })
    .eq("id", blockId)
    .eq("user_id", userId);
  if (error) throw error;
}

export interface FitBodyLogEntry {
  weightLbs: number;
  recordedAt: string;
}

export async function getFitBodyLogHistory(userId: string): Promise<FitBodyLogEntry[]> {
  const { data } = await supabase
    .from("fit_body_logs")
    .select("weight_lbs, recorded_at")
    .eq("user_id", userId)
    .order("recorded_at", { ascending: true });
  return (data ?? []).map((row) => ({ weightLbs: row.weight_lbs as number, recordedAt: row.recorded_at as string }));
}

export async function logFitBodyWeight(userId: string, weightLbs: number): Promise<void> {
  const { error } = await supabase.from("fit_body_logs").insert({ user_id: userId, weight_lbs: weightLbs });
  if (error) throw error;
}

export interface FitStepLogEntry {
  steps: number;
  loggedDate: string;
}

export async function getFitStepLogHistory(userId: string): Promise<FitStepLogEntry[]> {
  const { data } = await supabase
    .from("fit_step_logs")
    .select("steps, logged_date")
    .eq("user_id", userId)
    .order("logged_date", { ascending: true });
  return (data ?? []).map((row) => ({ steps: row.steps as number, loggedDate: row.logged_date as string }));
}

// One row per day -- logging today's steps twice updates the same entry
// instead of creating a second one.
export async function logFitSteps(userId: string, steps: number): Promise<void> {
  const { error } = await supabase
    .from("fit_step_logs")
    .upsert({ user_id: userId, logged_date: todayISO(), steps }, { onConflict: "user_id,logged_date" });
  if (error) throw error;
}

export interface FitWorkoutHistoryEntry {
  id: string;
  templateName: string;
  blockName: string;
  completedAt: string;
  exercisesCompleted: number;
  exercisesTotal: number;
}

// Every completed session instance across every block, newest first --
// each entry reopens read-only in the same runner screen used to log it
// live, so there's no separate detail view to keep in sync.
export async function getFitWorkoutHistory(userId: string): Promise<FitWorkoutHistoryEntry[]> {
  const { data: logRows } = await supabase
    .from("fit_workout_logs")
    .select("id, block_id, session_template_id, completed_at")
    .eq("user_id", userId)
    .eq("status", "completed")
    .order("completed_at", { ascending: false });
  if (!logRows || logRows.length === 0) return [];

  const blockIds = [...new Set(logRows.map((r) => r.block_id))];
  const templateIds = [...new Set(logRows.map((r) => r.session_template_id).filter((id): id is string => id !== null))];
  const logIds = logRows.map((r) => r.id);

  const [{ data: blockRows }, { data: templateRows }, { data: exerciseLogRows }] = await Promise.all([
    supabase.from("fit_blocks").select("id, name").in("id", blockIds),
    templateIds.length > 0
      ? supabase.from("fit_session_templates").select("id, name").in("id", templateIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("fit_exercise_logs").select("workout_log_id, completed").in("workout_log_id", logIds),
  ]);

  const blockNameById = new Map((blockRows ?? []).map((b) => [b.id, b.name as string]));
  const templateNameById = new Map((templateRows ?? []).map((t) => [t.id, t.name as string]));

  const statsByLog = new Map<string, { total: number; completed: number }>();
  for (const row of exerciseLogRows ?? []) {
    const stat = statsByLog.get(row.workout_log_id) ?? { total: 0, completed: 0 };
    stat.total += 1;
    if (row.completed) stat.completed += 1;
    statsByLog.set(row.workout_log_id, stat);
  }

  return logRows.map((row) => {
    const stat = statsByLog.get(row.id) ?? { total: 0, completed: 0 };
    return {
      id: row.id,
      templateName: (row.session_template_id && templateNameById.get(row.session_template_id)) || "Workout",
      blockName: blockNameById.get(row.block_id) ?? "Block",
      completedAt: row.completed_at ?? "",
      exercisesCompleted: stat.completed,
      exercisesTotal: stat.total,
    };
  });
}

// ---------------------------------------------------------------------------
// Golfable Fit day planning -- walks (timed, multiple per day) and planned
// workout days (no time, just a date). Separate from the round tracker's
// step logging: this is what you *intend* to do, not what you did.

export interface FitWalk {
  id: string;
  timeOfDay: string;
  durationMinutes: number;
}

function toFitWalk(row: { id: string; time_of_day: string; duration_minutes: number }): FitWalk {
  return { id: row.id, timeOfDay: row.time_of_day, durationMinutes: row.duration_minutes };
}

export async function getFitWalks(userId: string, date: string): Promise<FitWalk[]> {
  const { data } = await supabase
    .from("fit_walks")
    .select("id, time_of_day, duration_minutes")
    .eq("user_id", userId)
    .eq("walk_date", date)
    .order("time_of_day");
  return (data ?? []).map(toFitWalk);
}

export async function addFitWalk(
  userId: string,
  date: string,
  timeOfDay: string,
  durationMinutes: number
): Promise<void> {
  const { error } = await supabase
    .from("fit_walks")
    .insert({ user_id: userId, walk_date: date, time_of_day: timeOfDay, duration_minutes: durationMinutes });
  if (error) throw error;
}

export async function deleteFitWalk(walkId: string): Promise<void> {
  const { error } = await supabase.from("fit_walks").delete().eq("id", walkId);
  if (error) throw error;
}

export async function isWorkoutPlanned(userId: string, date: string): Promise<boolean> {
  const { data } = await supabase
    .from("fit_workout_plans")
    .select("id")
    .eq("user_id", userId)
    .eq("planned_date", date)
    .maybeSingle();
  return data !== null;
}

export async function setWorkoutPlanned(userId: string, date: string, planned: boolean): Promise<void> {
  if (planned) {
    const { error } = await supabase
      .from("fit_workout_plans")
      .upsert({ user_id: userId, planned_date: date }, { onConflict: "user_id,planned_date" });
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("fit_workout_plans")
      .delete()
      .eq("user_id", userId)
      .eq("planned_date", date);
    if (error) throw error;
  }
}

export interface FitNotificationSettings {
  enabled: boolean;
  notifyTime: string;
}

export async function getFitNotificationSettings(userId: string): Promise<FitNotificationSettings> {
  const { data } = await supabase
    .from("fit_notification_settings")
    .select("enabled, notify_time")
    .eq("user_id", userId)
    .maybeSingle();
  return data ? { enabled: data.enabled, notifyTime: data.notify_time } : { enabled: false, notifyTime: "08:00" };
}

export async function updateFitNotificationSettings(
  userId: string,
  updates: { enabled?: boolean; notifyTime?: string }
): Promise<void> {
  const payload: Record<string, unknown> = { user_id: userId, updated_at: new Date().toISOString() };
  if (updates.enabled !== undefined) payload.enabled = updates.enabled;
  if (updates.notifyTime !== undefined) payload.notify_time = updates.notifyTime;
  const { error } = await supabase.from("fit_notification_settings").upsert(payload, { onConflict: "user_id" });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Golfable Fit daily routine -- the repeating weekly schedule the Today
// screen turns into a checklist, water/sleep logging, and the Sunday
// check-in. Dates are Pacific calendar dates (YYYY-MM-DD) throughout;
// date math is done on UTC midnights so it never drifts across DST.

export function addDaysISO(date: string, delta: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().slice(0, 10);
}

export function dayOfWeekISO(date: string): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay();
}

// Monday of the week containing `date` (weeks run Monday-Sunday, so a
// Sunday check-in reviews the six days before it plus itself).
export function mondayOfISO(date: string): string {
  const dow = dayOfWeekISO(date);
  return addDaysISO(date, dow === 0 ? -6 : 1 - dow);
}

export type FitRoutineKind =
  | "wake"
  | "meal"
  | "work"
  | "walk"
  | "lift"
  | "golf"
  | "mobility"
  | "recovery"
  | "sleep"
  | "habit"
  | "checkin";

export interface FitRoutineItem {
  id: string;
  daysOfWeek: number[];
  timeOfDay: string | null;
  title: string;
  detail: string | null;
  kind: FitRoutineKind;
  templateIndex: number | null;
  remind: boolean;
  orderIndex: number;
}

// Today's slice of the weekly schedule: "anytime" items (no time) first,
// then by clock time.
export async function getFitRoutineForDate(userId: string, date: string): Promise<FitRoutineItem[]> {
  const dow = dayOfWeekISO(date);
  const { data } = await supabase
    .from("fit_routine_items")
    .select("id, days_of_week, time_of_day, title, detail, kind, template_index, remind, order_index")
    .eq("user_id", userId)
    .contains("days_of_week", [dow]);
  const items = (data ?? []).map((row) => ({
    id: row.id as string,
    daysOfWeek: row.days_of_week as number[],
    timeOfDay: row.time_of_day ? (row.time_of_day as string).slice(0, 5) : null,
    title: row.title as string,
    detail: row.detail as string | null,
    kind: row.kind as FitRoutineKind,
    templateIndex: row.template_index as number | null,
    remind: row.remind as boolean,
    orderIndex: row.order_index as number,
  }));
  return items.sort((a, b) => {
    if (a.timeOfDay === null && b.timeOfDay !== null) return -1;
    if (b.timeOfDay === null && a.timeOfDay !== null) return 1;
    if (a.timeOfDay !== b.timeOfDay) return (a.timeOfDay ?? "").localeCompare(b.timeOfDay ?? "");
    return a.orderIndex - b.orderIndex;
  });
}

export async function getFitRoutineChecks(userId: string, date: string): Promise<Set<string>> {
  const { data } = await supabase
    .from("fit_routine_checks")
    .select("item_id")
    .eq("user_id", userId)
    .eq("check_date", date);
  return new Set((data ?? []).map((r) => r.item_id as string));
}

export async function setFitRoutineCheck(userId: string, itemId: string, date: string, done: boolean): Promise<void> {
  if (done) {
    const { error } = await supabase
      .from("fit_routine_checks")
      .upsert({ user_id: userId, item_id: itemId, check_date: date }, { onConflict: "user_id,item_id,check_date" });
    if (error) throw error;
  } else {
    const { error } = await supabase
      .from("fit_routine_checks")
      .delete()
      .eq("user_id", userId)
      .eq("item_id", itemId)
      .eq("check_date", date);
    if (error) throw error;
  }
}

export interface FitDailyLog {
  logDate: string;
  waterOz: number;
  sleepHours: number | null;
  proteinHits: number;
  kitchenClosedBy: boolean | null;
  // Drinks that day; null = not logged.
  drinks: number | null;
}

function toFitDailyLog(row: {
  log_date: string;
  water_oz: number;
  sleep_hours: number | string | null;
  protein_hits?: number | null;
  kitchen_closed_by?: boolean | null;
  drinks?: number | null;
}): FitDailyLog {
  return {
    logDate: row.log_date,
    waterOz: row.water_oz,
    sleepHours: row.sleep_hours === null ? null : Number(row.sleep_hours),
    proteinHits: row.protein_hits ?? 0,
    kitchenClosedBy: row.kitchen_closed_by ?? null,
    drinks: row.drinks ?? null,
  };
}

export async function getFitDailyLogs(userId: string, startDate: string, endDate: string): Promise<FitDailyLog[]> {
  const { data } = await supabase
    .from("fit_daily_logs")
    .select("log_date, water_oz, sleep_hours, protein_hits, kitchen_closed_by, drinks")
    .eq("user_id", userId)
    .gte("log_date", startDate)
    .lte("log_date", endDate)
    .order("log_date");
  return (data ?? []).map(toFitDailyLog);
}

export async function saveFitDailyLog(
  userId: string,
  date: string,
  updates: { waterOz?: number; sleepHours?: number | null; proteinHits?: number; kitchenClosedBy?: boolean | null; drinks?: number | null }
): Promise<void> {
  const payload: Record<string, unknown> = { user_id: userId, log_date: date, updated_at: new Date().toISOString() };
  if (updates.waterOz !== undefined) payload.water_oz = Math.max(0, Math.round(updates.waterOz));
  if (updates.sleepHours !== undefined) payload.sleep_hours = updates.sleepHours;
  if (updates.proteinHits !== undefined) payload.protein_hits = Math.min(8, Math.max(0, Math.round(updates.proteinHits)));
  if (updates.kitchenClosedBy !== undefined) payload.kitchen_closed_by = updates.kitchenClosedBy;
  if (updates.drinks !== undefined) payload.drinks = updates.drinks === null ? null : Math.min(20, Math.max(0, Math.round(updates.drinks)));
  const { error } = await supabase.from("fit_daily_logs").upsert(payload, { onConflict: "user_id,log_date" });
  if (error) throw error;
}

// Workout instances started on a given Pacific date -- the Today screen
// uses this to show a lift as in progress or done.
export async function getWorkoutInstancesOnDate(userId: string, date: string): Promise<FitWorkoutInstance[]> {
  const { data } = await supabase
    .from("fit_workout_logs")
    .select("id, session_template_id, status, started_at, completed_at")
    .eq("user_id", userId)
    .gte("started_at", addDaysISO(date, -1))
    .lte("started_at", addDaysISO(date, 2))
    .order("started_at");
  return (data ?? [])
    .map(toFitWorkoutInstance)
    .filter((i) => new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ }).format(new Date(i.startedAt)) === date);
}

export async function countCompletedWorkoutsBetween(userId: string, startDate: string, endDate: string): Promise<number> {
  const { data } = await supabase
    .from("fit_workout_logs")
    .select("completed_at")
    .eq("user_id", userId)
    .eq("status", "completed")
    .gte("completed_at", addDaysISO(startDate, -1))
    .lte("completed_at", addDaysISO(endDate, 2));
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ });
  return (data ?? []).filter((r) => {
    if (!r.completed_at) return false;
    const day = fmt.format(new Date(r.completed_at as string));
    return day >= startDate && day <= endDate;
  }).length;
}

// Yoga = mobility routine items whose title starts with "Yoga" or
// "Mobility" (the 16-week program's daily mobility counts the same way). startDate
// is the Pacific day the earliest one was added, so days before yoga was
// on the plan are never counted as misses.
export interface FitYogaPlan {
  itemIds: string[];
  daysOfWeek: number[];
  startDate: string | null;
}

export async function getFitYogaPlan(userId: string): Promise<FitYogaPlan> {
  const { data } = await supabase
    .from("fit_routine_items")
    .select("id, days_of_week, created_at")
    .eq("user_id", userId)
    .eq("kind", "mobility")
    .or("title.ilike.yoga%,title.ilike.mobility%");
  const rows = data ?? [];
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ });
  const starts = rows.map((r) => fmt.format(new Date(r.created_at as string))).sort();
  return {
    itemIds: rows.map((r) => r.id as string),
    daysOfWeek: [...new Set(rows.flatMap((r) => r.days_of_week as number[]))],
    startDate: starts[0] ?? null,
  };
}

// Distinct Pacific days with at least one yoga item checked off.
export async function getYogaCheckDays(userId: string, plan: FitYogaPlan, startDate: string, endDate: string): Promise<string[]> {
  if (plan.itemIds.length === 0) return [];
  const { data } = await supabase
    .from("fit_routine_checks")
    .select("check_date")
    .eq("user_id", userId)
    .in("item_id", plan.itemIds)
    .gte("check_date", startDate)
    .lte("check_date", endDate);
  return [...new Set((data ?? []).map((r) => r.check_date as string))];
}

// Yoga days scheduled per week (the weekly goal adds these to the lifts).
export function yogaDaysPerWeek(plan: FitYogaPlan): number {
  return plan.daysOfWeek.length;
}

// "Sessions done": completed lifts plus distinct yoga check-in days.
export async function countSessionsDoneBetween(userId: string, startDate: string, endDate: string): Promise<{ done: number; lifts: number; yogaDays: number; yogaPerWeek: number }> {
  const plan = await getFitYogaPlan(userId);
  const [lifts, yoga] = await Promise.all([countCompletedWorkoutsBetween(userId, startDate, endDate), getYogaCheckDays(userId, plan, startDate, endDate)]);
  return { done: sessionsDone(Array(lifts).fill(""), yoga), lifts, yogaDays: yoga.length, yogaPerWeek: yogaDaysPerWeek(plan) };
}

export interface FitRoundSummary {
  playedOn: string;
  holeCount: number;
  holesPlayed: number;
  score: number;
  overPar: number;
  fairways: { hit: number; of: number };
  greens: { hit: number; of: number };
  putts: number;
  penalties: number;
  doublesOrWorse: number;
}

// Completed rounds in a date range, summarized for the check-in.
export async function getFitRoundSummaries(userId: string, startDate: string, endDate: string): Promise<FitRoundSummary[]> {
  const { data: roundRows } = await supabase
    .from("rounds")
    .select("id, hole_count, completed_at")
    .eq("user_id", userId)
    .not("completed_at", "is", null)
    .gte("completed_at", addDaysISO(startDate, -1))
    .lte("completed_at", addDaysISO(endDate, 2))
    .order("completed_at");
  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ });
  const rounds = (roundRows ?? []).filter((r) => {
    const day = fmt.format(new Date(r.completed_at as string));
    return day >= startDate && day <= endDate;
  });
  if (rounds.length === 0) return [];

  const { data: holeRows } = await supabase
    .from("round_holes")
    .select("round_id, par, score, fairway_hit, green_in_regulation, putts, penalty_strokes")
    .in(
      "round_id",
      rounds.map((r) => r.id)
    );

  return rounds.map((r) => {
    const holes = (holeRows ?? []).filter((h) => h.round_id === r.id && h.score !== null);
    const fairwayHoles = holes.filter((h) => h.par >= 4 && h.fairway_hit !== null);
    const greenHoles = holes.filter((h) => h.green_in_regulation !== null);
    const score = holes.reduce((sum, h) => sum + (h.score as number), 0);
    const par = holes.reduce((sum, h) => sum + (h.par as number), 0);
    return {
      playedOn: fmt.format(new Date(r.completed_at as string)),
      holeCount: r.hole_count as number,
      holesPlayed: holes.length,
      score,
      overPar: score - par,
      fairways: { hit: fairwayHoles.filter((h) => h.fairway_hit).length, of: fairwayHoles.length },
      greens: { hit: greenHoles.filter((h) => h.green_in_regulation).length, of: greenHoles.length },
      putts: holes.reduce((sum, h) => sum + ((h.putts as number | null) ?? 0), 0),
      penalties: holes.reduce((sum, h) => sum + ((h.penalty_strokes as number | null) ?? 0), 0),
      doublesOrWorse: holes.filter((h) => (h.score as number) - (h.par as number) >= 2).length,
    };
  });
}

export interface FitWeeklyCheckin {
  weekStart: string;
  weightAvg: number | null;
  weighInCount: number;
  workoutsDone: number;
  workoutsGoal: number | null;
  stepsAvg: number | null;
  sleepAvg: number | null;
  waterAvg: number | null;
  roundScore: number | null;
  biggestLeak: string | null;
  stress: number | null;
  adjustment: string | null;
  notes: string | null;
  // Weekly progress tracker for the 16-week program (0069). All optional.
  backPainAvg?: number | null;
  backPainWorst?: number | null;
  hipComfort?: number | null;
  rotationComfort?: number | null;
  sidePlankLeftS?: number | null;
  sidePlankRightS?: number | null;
  mobilityDays?: number | null;
  golfStage?: number | null;
  golfNextMorningBack?: number | null;
  recovery?: number | null;
  flare?: boolean | null;
}

export async function getFitWeeklyCheckins(userId: string, limit = 8): Promise<FitWeeklyCheckin[]> {
  const { data } = await supabase
    .from("fit_weekly_checkins")
    .select("*")
    .eq("user_id", userId)
    .order("week_start", { ascending: false })
    .limit(limit);
  return (data ?? []).map((row) => ({
    weekStart: row.week_start,
    weightAvg: row.weight_avg === null ? null : Number(row.weight_avg),
    weighInCount: row.weigh_in_count,
    workoutsDone: row.workouts_done,
    workoutsGoal: row.workouts_goal,
    stepsAvg: row.steps_avg,
    sleepAvg: row.sleep_avg === null ? null : Number(row.sleep_avg),
    waterAvg: row.water_avg,
    roundScore: row.round_score,
    biggestLeak: row.biggest_leak,
    stress: row.stress,
    adjustment: row.adjustment,
    notes: row.notes,
    backPainAvg: row.back_pain_avg ?? null,
    backPainWorst: row.back_pain_worst ?? null,
    hipComfort: row.hip_comfort ?? null,
    rotationComfort: row.rotation_comfort ?? null,
    sidePlankLeftS: row.side_plank_left_s ?? null,
    sidePlankRightS: row.side_plank_right_s ?? null,
    mobilityDays: row.mobility_days ?? null,
    golfStage: row.golf_stage ?? null,
    golfNextMorningBack: row.golf_next_morning_back ?? null,
    recovery: row.recovery ?? null,
    flare: row.flare ?? null,
  }));
}

export async function saveFitWeeklyCheckin(userId: string, checkin: FitWeeklyCheckin): Promise<void> {
  const { error } = await supabase.from("fit_weekly_checkins").upsert(
    {
      user_id: userId,
      week_start: checkin.weekStart,
      weight_avg: checkin.weightAvg,
      weigh_in_count: checkin.weighInCount,
      workouts_done: checkin.workoutsDone,
      workouts_goal: checkin.workoutsGoal,
      steps_avg: checkin.stepsAvg,
      sleep_avg: checkin.sleepAvg,
      water_avg: checkin.waterAvg,
      round_score: checkin.roundScore,
      biggest_leak: checkin.biggestLeak,
      stress: checkin.stress,
      adjustment: checkin.adjustment,
      notes: checkin.notes,
      back_pain_avg: checkin.backPainAvg ?? null,
      back_pain_worst: checkin.backPainWorst ?? null,
      hip_comfort: checkin.hipComfort ?? null,
      rotation_comfort: checkin.rotationComfort ?? null,
      side_plank_left_s: checkin.sidePlankLeftS ?? null,
      side_plank_right_s: checkin.sidePlankRightS ?? null,
      mobility_days: checkin.mobilityDays ?? null,
      golf_stage: checkin.golfStage ?? null,
      golf_next_morning_back: checkin.golfNextMorningBack ?? null,
      recovery: checkin.recovery ?? null,
      flare: checkin.flare ?? null,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,week_start" }
  );
  if (error) throw error;
}

// The check-in's one-tap adjustment: moves daily calories by `delta`,
// taking it from (or adding it to) carbs at 4 cal/g.
export async function adjustFitCalories(userId: string, delta: number): Promise<void> {
  const { data } = await supabase
    .from("fit_nutrition_plans")
    .select("daily_calories, carbs_g")
    .eq("user_id", userId)
    .maybeSingle();
  if (!data || data.daily_calories === null) throw new Error("No nutrition plan to adjust.");
  const payload: Record<string, unknown> = {
    daily_calories: (data.daily_calories as number) + delta,
    updated_at: new Date().toISOString(),
  };
  if (data.carbs_g !== null) payload.carbs_g = Math.max(0, (data.carbs_g as number) + Math.round(delta / 4));
  const { error } = await supabase.from("fit_nutrition_plans").update(payload).eq("user_id", userId);
  if (error) throw error;
}

export interface FitPreviousSet {
  weightLbs: number | null;
  count: number | null;
}

export interface FitPreviousResults {
  /** Keyed `${exerciseId}:${setNumber}` -- what was logged for that set last time. */
  bySet: Map<string, FitPreviousSet>;
  /** When each exercise was last done, keyed by exerciseId. */
  lastDone: Map<string, string>;
}

// What was logged for each of these exercises the last time they were done,
// set by set -- the runner shows it beside every set and uses it to
// pre-fill weights. Only completed workouts count, and the current one is
// excluded.
export async function getPreviousExerciseResults(
  userId: string,
  exerciseIds: string[],
  excludeWorkoutLogId: string
): Promise<FitPreviousResults> {
  const empty: FitPreviousResults = { bySet: new Map(), lastDone: new Map() };
  if (exerciseIds.length === 0) return empty;

  const { data: logRows } = await supabase
    .from("fit_exercise_logs")
    .select("exercise_id, workout_log_id, set_number, actual_count, actual_weight_lbs, completed")
    .eq("user_id", userId)
    .in("exercise_id", exerciseIds)
    .neq("workout_log_id", excludeWorkoutLogId);
  if (!logRows || logRows.length === 0) return empty;

  const workoutIds = [...new Set(logRows.map((r) => r.workout_log_id as string))];
  const { data: workoutRows } = await supabase
    .from("fit_workout_logs")
    .select("id, completed_at")
    .in("id", workoutIds)
    .eq("status", "completed");
  const completedAt = new Map((workoutRows ?? []).map((w) => [w.id as string, w.completed_at as string]));

  // Latest completed workout per exercise.
  const latestWorkout = new Map<string, { id: string; at: string }>();
  for (const r of logRows) {
    const at = completedAt.get(r.workout_log_id as string);
    if (!at) continue;
    const current = latestWorkout.get(r.exercise_id as string);
    if (!current || at > current.at) latestWorkout.set(r.exercise_id as string, { id: r.workout_log_id as string, at });
  }

  const result: FitPreviousResults = { bySet: new Map(), lastDone: new Map() };
  for (const [exerciseId, w] of latestWorkout) result.lastDone.set(exerciseId, w.at);
  for (const r of logRows) {
    const latest = latestWorkout.get(r.exercise_id as string);
    if (!latest || latest.id !== r.workout_log_id) continue;
    result.bySet.set(`${r.exercise_id}:${r.set_number}`, {
      weightLbs: r.actual_weight_lbs === null ? null : Number(r.actual_weight_lbs),
      count: r.actual_count as number | null,
    });
  }
  return result;
}

// Every routine item, for the schedule editor -- including ones with no
// days left on them, so they can be found and deleted.
export async function getAllFitRoutineItems(userId: string): Promise<FitRoutineItem[]> {
  const { data } = await supabase
    .from("fit_routine_items")
    .select("id, days_of_week, time_of_day, title, detail, kind, template_index, remind, order_index")
    .eq("user_id", userId);
  return (data ?? [])
    .map((row) => ({
      id: row.id as string,
      daysOfWeek: row.days_of_week as number[],
      timeOfDay: row.time_of_day ? (row.time_of_day as string).slice(0, 5) : null,
      title: row.title as string,
      detail: row.detail as string | null,
      kind: row.kind as FitRoutineKind,
      templateIndex: row.template_index as number | null,
      remind: row.remind as boolean,
      orderIndex: row.order_index as number,
    }))
    .sort((a, b) => (a.timeOfDay ?? "").localeCompare(b.timeOfDay ?? "") || a.orderIndex - b.orderIndex);
}

export interface FitRoutineItemInput {
  daysOfWeek: number[];
  timeOfDay: string | null;
  title: string;
  detail: string | null;
  kind: FitRoutineKind;
  templateIndex: number | null;
  remind: boolean;
}

export async function saveFitRoutineItem(userId: string, input: FitRoutineItemInput, id?: string): Promise<void> {
  const payload = {
    user_id: userId,
    days_of_week: [...new Set(input.daysOfWeek)].sort((a, b) => a - b),
    time_of_day: input.timeOfDay,
    title: input.title.trim(),
    detail: input.detail?.trim() || null,
    kind: input.kind,
    template_index: input.kind === "lift" ? input.templateIndex : null,
    // A reminder needs a time to fire at.
    remind: input.timeOfDay ? input.remind : false,
  };
  const { error } = id
    ? await supabase.from("fit_routine_items").update(payload).eq("id", id).eq("user_id", userId)
    : await supabase.from("fit_routine_items").insert({ ...payload, order_index: 50 });
  if (error) throw error;
}

export async function deleteFitRoutineItem(userId: string, id: string): Promise<void> {
  const { error } = await supabase.from("fit_routine_items").delete().eq("id", id).eq("user_id", userId);
  if (error) throw error;
}

// Bulk delete from the schedule editor's Select mode.
export async function deleteFitRoutineItems(userId: string, ids: string[]): Promise<void> {
  if (ids.length === 0) return;
  const { error } = await supabase.from("fit_routine_items").delete().in("id", ids).eq("user_id", userId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Golfable Fit: badges, block goals, benchmarks, streaks (0067)
// ---------------------------------------------------------------------------

export type FitBadgeType =
  | "lift_pr"
  | "training_streak"
  | "protein_streak"
  | "kitchen_streak"
  | "water_streak"
  | "benchmark_beat"
  | "block_goal";

export interface FitBadge {
  id: string;
  type: FitBadgeType;
  label: string;
  value: number | null;
  earnedOn: string;
  seen: boolean;
}

const FIT_BADGE_COLUMNS = "id, type, label, value, earned_on, seen";

function toFitBadge(row: { id: string; type: string; label: string; value: number | string | null; earned_on: string; seen: boolean }): FitBadge {
  return {
    id: row.id,
    type: row.type as FitBadgeType,
    label: row.label,
    value: row.value === null ? null : Number(row.value),
    earnedOn: row.earned_on,
    seen: row.seen,
  };
}

export async function getFitBadges(userId: string, limit = 30): Promise<FitBadge[]> {
  const { data } = await supabase
    .from("fit_badges")
    .select(FIT_BADGE_COLUMNS)
    .eq("user_id", userId)
    .order("earned_at", { ascending: false })
    .limit(limit);
  return (data ?? []).map(toFitBadge);
}

export async function markFitBadgesSeen(badgeIds: string[]): Promise<void> {
  if (badgeIds.length === 0) return;
  const { error } = await supabase.from("fit_badges").update({ seen: true }).in("id", badgeIds);
  if (error) throw error;
}

export interface FitBlockGoal {
  id: string;
  title: string;
  metric: string;
  target: number | null;
  achievedAt: string | null;
}

export async function getFitBlockGoals(blockId: string): Promise<FitBlockGoal[]> {
  const { data } = await supabase
    .from("fit_block_goals")
    .select("id, title, metric, target, achieved_at")
    .eq("block_id", blockId)
    .order("order_index");
  return (data ?? []).map((g) => ({
    id: g.id,
    title: g.title,
    metric: g.metric,
    target: g.target === null ? null : Number(g.target),
    achievedAt: g.achieved_at,
  }));
}

export async function setFitBlockGoalAchieved(userId: string, goal: FitBlockGoal, achieved: boolean): Promise<void> {
  const { error } = await supabase
    .from("fit_block_goals")
    .update({ achieved_at: achieved ? new Date().toISOString() : null })
    .eq("id", goal.id);
  if (error) throw error;
  if (achieved) await insertBadgeOnce({ user_id: userId, type: "block_goal", label: goal.title });
}

// Owner-only RLS (fit_blocks_owner / fit_block_goals_owner) covers these.
export async function setFitBlockTarget(
  userId: string,
  blockId: string,
  target: { value: number | null; exercise?: string | null; unit?: string | null },
): Promise<void> {
  const patch: Record<string, unknown> = { target_value: target.value };
  if (target.exercise !== undefined) patch.target_exercise = target.exercise;
  if (target.unit !== undefined) patch.target_unit = target.unit;
  const { error } = await supabase.from("fit_blocks").update(patch).eq("id", blockId).eq("user_id", userId);
  if (error) throw error;
}

export async function setFitBlockGoalTarget(goalId: string, target: number | null): Promise<void> {
  const { error } = await supabase.from("fit_block_goals").update({ target }).eq("id", goalId);
  if (error) throw error;
}

export interface FitBenchmarkResult {
  id: string;
  blockId: string;
  metric: string;
  value: number;
  unit: string | null;
  testedOn: string;
  previousValue: number | null;
  previousTestedOn: string | null;
  // null = first time testing this metric, nothing to beat yet.
  beatLastTime: boolean | null;
}

export async function getFitBenchmarks(userId: string): Promise<FitBenchmarkResult[]> {
  const { data } = await supabase
    .from("fit_benchmark_comparisons")
    .select("id, block_id, metric, value, unit, tested_on, previous_value, previous_tested_on, beat_last_time")
    .eq("user_id", userId)
    .order("tested_on", { ascending: false });
  return (data ?? []).map((b) => ({
    id: b.id,
    blockId: b.block_id,
    metric: b.metric,
    value: Number(b.value),
    unit: b.unit,
    testedOn: b.tested_on,
    previousValue: b.previous_value === null ? null : Number(b.previous_value),
    previousTestedOn: b.previous_tested_on,
    beatLastTime: b.beat_last_time,
  }));
}

// Logs a benchmark and returns it compared to the last result for the
// same metric -- awarding a benchmark_beat badge when it's better.
export async function saveFitBenchmark(
  userId: string,
  blockId: string,
  input: { metric: string; value: number; unit: string | null; testedOn?: string }
): Promise<FitBenchmarkResult | null> {
  const { data, error } = await supabase
    .from("fit_benchmarks")
    .insert({
      user_id: userId,
      block_id: blockId,
      metric: input.metric,
      value: input.value,
      unit: input.unit,
      tested_on: input.testedOn ?? todayISO(),
    })
    .select("id")
    .single();
  if (error) throw error;
  const result = (await getFitBenchmarks(userId)).find((b) => b.id === data.id) ?? null;
  if (result?.beatLastTime) {
    await insertBadgeOnce({ user_id: userId, type: "benchmark_beat", label: input.metric, value: input.value, earned_on: result.testedOn });
  }
  return result;
}

// Badge uniqueness lives in partial unique indexes, which PostgREST's
// upsert can't target -- so insert and treat a duplicate as "already
// earned". Returns true only when this call earned it.
async function insertBadgeOnce(row: Record<string, unknown>): Promise<boolean> {
  const { error } = await supabase.from("fit_badges").insert(row);
  if (!error) return true;
  if (error.code === "23505") return false;
  throw error;
}

export interface FitStreaks {
  training: TrainingStreak;
  protein: DayStreak;
  kitchen: DayStreak;
  water: DayStreak;
  // Milestone badges earned by this check (empty if nothing new).
  newBadges: FitBadge[];
}

const NUTRITION_STREAKS = [
  { key: "protein", column: "protein_hit", badge: "protein_streak", label: "Protein" },
  { key: "kitchen", column: "kitchen_hit", badge: "kitchen_streak", label: "Kitchen closed by 8" },
  { key: "water", column: "water_hit", badge: "water_streak", label: "Water" },
] as const;

// Training + nutrition streaks as of today, writing any newly reached
// 7/14/21-day nutrition milestones into fit_badges along the way.
export async function getFitStreaks(userId: string): Promise<FitStreaks> {
  const today = todayISO();
  const from = addDaysISO(today, -180);
  const [{ data: planRows }, { data: workoutRows }, { data: hitRows }] = await Promise.all([
    supabase.from("fit_workout_plans").select("planned_date").eq("user_id", userId).gte("planned_date", from).lte("planned_date", today),
    supabase
      .from("fit_workout_logs")
      .select("completed_at")
      .eq("user_id", userId)
      .eq("status", "completed")
      .gte("completed_at", addDaysISO(from, -1)),
    supabase
      .from("fit_nutrition_day_hits")
      .select("log_date, protein_hit, kitchen_hit, water_hit")
      .eq("user_id", userId)
      .gte("log_date", from)
      .lte("log_date", today),
  ]);

  const fmt = new Intl.DateTimeFormat("en-CA", { timeZone: GOLFABLE_TZ });
  const completedDays = (workoutRows ?? []).filter((r) => r.completed_at).map((r) => fmt.format(new Date(r.completed_at as string)));
  // Yoga days count too: a scheduled yoga day is a planned session, and
  // a yoga check-in makes the day count as done.
  const yogaPlan = await getFitYogaPlan(userId);
  const yogaDone = await getYogaCheckDays(userId, yogaPlan, from, today);
  const training = trainingStreak(
    [...(planRows ?? []).map((r) => r.planned_date as string), ...yogaPlannedDays(yogaPlan.daysOfWeek, yogaPlan.startDate, today)],
    [...completedDays, ...yogaDone],
    today
  );

  const streaks = {} as Record<(typeof NUTRITION_STREAKS)[number]["key"], DayStreak>;
  const newBadges: FitBadge[] = [];
  for (const s of NUTRITION_STREAKS) {
    const hits = new Map((hitRows ?? []).map((r) => [r.log_date as string, Boolean(r[s.column])]));
    const streak = dayStreak(hits, today);
    streaks[s.key] = streak;
    for (const m of reachedMilestones(streak)) {
      const row = { user_id: userId, type: s.badge, label: `${m.days}-day ${s.label} streak`, value: m.days, earned_on: m.earnedOn };
      if (await insertBadgeOnce(row)) {
        newBadges.push({ id: "", type: s.badge, label: row.label, value: m.days, earnedOn: m.earnedOn, seen: false });
      }
    }
  }

  return { training, ...streaks, newBadges };
}
export type { TrainingStreak, DayStreak } from "./fitStreaks";


/** Golfable v2: every active drill in the library, for the session builder. */
export async function getActiveDrills(): Promise<Drill[]> {
  const { data } = await supabase.from("drills").select("*").eq("status", "active").order("sort_order", { ascending: true });
  if (!data) return [];
  return (data as DrillRow[]).map(toDrill);
}

/** The one remembered session answer. */
export async function saveHandicapBand(userId: string, band: HandicapBand): Promise<void> {
  const { error } = await supabase.from("profiles").update({ handicap_band: band }).eq("id", userId);
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Golfable Fit: completed routines (consistency tracking)

export interface FitRoutineLog {
  id: string;
  completed_on: string;
  minutes: number | null;
  exercise_count: number;
  exercises: { name: string; sets: number; dose: string }[];
}

export async function saveFitRoutineLog(
  userId: string,
  log: { completedOn: string; minutes: number; exercises: { name: string; sets: number; dose: string }[] }
): Promise<string> {
  const { data, error } = await supabase
    .from("fit_routine_logs")
    .insert({
      user_id: userId,
      completed_on: log.completedOn,
      minutes: log.minutes,
      exercises: log.exercises,
      exercise_count: log.exercises.length,
    })
    .select("id")
    .single();
  if (error) throw error;
  return data.id as string;
}

export async function getFitRoutineLogs(userId: string, sinceDate: string): Promise<FitRoutineLog[]> {
  const { data, error } = await supabase
    .from("fit_routine_logs")
    .select("id, completed_on, minutes, exercise_count, exercises")
    .eq("user_id", userId)
    .gte("completed_on", sinceDate)
    .order("completed_on", { ascending: false });
  if (error) throw error;
  return (data ?? []) as FitRoutineLog[];
}

// ---------------------------------------------------------------------------
// Golfable Fit: Build your week (meals, 0076). The meal catalog and the
// grocery/prep math live in lib/mealPlan.ts; this stores the picks.

export interface FitMealWeekRow {
  weekStart: string;
  plan: unknown;
  groceryChecked: string[];
  prepChecked: string[];
}

/** The given week, or the most recent earlier week (to copy forward), or null. */
export async function getFitMealWeek(
  userId: string,
  weekStart: string
): Promise<{ row: FitMealWeekRow | null; previous: FitMealWeekRow | null }> {
  const { data, error } = await supabase
    .from("fit_meal_weeks")
    .select("week_start, plan, grocery_checked, prep_checked")
    .eq("user_id", userId)
    .lte("week_start", weekStart)
    .order("week_start", { ascending: false })
    .limit(2);
  if (error) throw error;
  const rows = (data ?? []).map((r) => ({
    weekStart: r.week_start as string,
    plan: r.plan,
    groceryChecked: (r.grocery_checked ?? []) as string[],
    prepChecked: (r.prep_checked ?? []) as string[],
  }));
  const row = rows.find((r) => r.weekStart === weekStart) ?? null;
  const previous = rows.find((r) => r.weekStart < weekStart) ?? null;
  return { row, previous };
}

export async function saveFitMealWeek(userId: string, week: FitMealWeekRow): Promise<void> {
  const { error } = await supabase.from("fit_meal_weeks").upsert(
    {
      user_id: userId,
      week_start: week.weekStart,
      plan: week.plan,
      grocery_checked: week.groceryChecked,
      prep_checked: week.prepChecked,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,week_start" }
  );
  if (error) throw error;
}

// Meals picker state (0077): favorites, recents, custom foods, cook-for-two.
export interface FitMealPrefs {
  favorites: string[];
  recents: string[];
  customFoods: unknown[];
  dinnerForTwo: boolean;
}

export async function getFitMealPrefs(userId: string): Promise<FitMealPrefs> {
  const { data, error } = await supabase
    .from("fit_meal_prefs")
    .select("favorites, recents, custom_foods, dinner_for_two")
    .eq("user_id", userId)
    .maybeSingle();
  if (error) throw error;
  return {
    favorites: (data?.favorites ?? []) as string[],
    recents: (data?.recents ?? []) as string[],
    customFoods: Array.isArray(data?.custom_foods) ? (data!.custom_foods as unknown[]) : [],
    dinnerForTwo: data?.dinner_for_two ?? true,
  };
}

export async function saveFitMealPrefs(userId: string, prefs: FitMealPrefs): Promise<void> {
  const { error } = await supabase.from("fit_meal_prefs").upsert(
    {
      user_id: userId,
      favorites: prefs.favorites,
      recents: prefs.recents.slice(0, 30),
      custom_foods: prefs.customFoods,
      dinner_for_two: prefs.dinnerForTwo,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id" }
  );
  if (error) throw error;
}

/** Daily macro targets live on the nutrition plan; calories follow from them. */
export async function saveFitMacroTargets(userId: string, t: { protein: number; carbs: number; fat: number }): Promise<void> {
  const payload = {
    user_id: userId,
    protein_g: Math.round(t.protein),
    carbs_g: Math.round(t.carbs),
    fat_g: Math.round(t.fat),
    daily_calories: Math.round(t.protein * 4 + t.carbs * 4 + t.fat * 9),
    updated_at: new Date().toISOString(),
  };
  const { error } = await supabase.from("fit_nutrition_plans").upsert(payload, { onConflict: "user_id" });
  if (error) throw error;
}

// ---------------------------------------------------------------------------
// Golfable Fuel recipe book: the player's photos, notes, favorites and
// made-count per built-in recipe. Photos sit in the private recipe-photos
// bucket under <user_id>/ and are read through short-lived signed URLs.

export interface FitRecipeNote {
  recipeId: string;
  photoPath: string | null;
  notes: string;
  favorite: boolean;
  madeCount: number;
}

export async function getFitRecipeNotes(userId: string): Promise<FitRecipeNote[]> {
  const { data, error } = await supabase
    .from("fit_recipe_notes")
    .select("recipe_id, photo_path, notes, favorite, made_count")
    .eq("user_id", userId);
  if (error) throw error;
  return (data ?? []).map((r) => ({
    recipeId: r.recipe_id as string,
    photoPath: (r.photo_path as string | null) ?? null,
    notes: (r.notes as string) ?? "",
    favorite: !!r.favorite,
    madeCount: (r.made_count as number) ?? 0,
  }));
}

export async function saveFitRecipeNote(userId: string, note: FitRecipeNote): Promise<void> {
  const { error } = await supabase.from("fit_recipe_notes").upsert(
    {
      user_id: userId,
      recipe_id: note.recipeId,
      photo_path: note.photoPath,
      notes: note.notes.slice(0, 2000),
      favorite: note.favorite,
      made_count: Math.max(0, Math.round(note.madeCount)),
      updated_at: new Date().toISOString(),
    },
    { onConflict: "user_id,recipe_id" },
  );
  if (error) throw error;
}

/** Uploads a new photo for a recipe (a fresh name each time, so no stale cache) and removes the old one. */
export async function uploadRecipePhoto(userId: string, recipeId: string, photo: Blob, oldPath: string | null): Promise<string> {
  const path = `${userId}/${recipeId}-${Date.now()}.jpg`;
  const { error } = await supabase.storage.from("recipe-photos").upload(path, photo, { contentType: "image/jpeg", upsert: false });
  if (error) throw error;
  if (oldPath && oldPath.startsWith(`${userId}/`)) await supabase.storage.from("recipe-photos").remove([oldPath]);
  return path;
}

export async function removeRecipePhoto(userId: string, path: string): Promise<void> {
  if (!path.startsWith(`${userId}/`)) return;
  const { error } = await supabase.storage.from("recipe-photos").remove([path]);
  if (error) throw error;
}

export async function getRecipePhotoUrls(paths: string[]): Promise<Record<string, string>> {
  if (paths.length === 0) return {};
  const { data, error } = await supabase.storage.from("recipe-photos").createSignedUrls(paths, 3600);
  if (error || !data) return {};
  const out: Record<string, string> = {};
  for (const d of data) if (d.path && d.signedUrl) out[d.path] = d.signedUrl;
  return out;
}
