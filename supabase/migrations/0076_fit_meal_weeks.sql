-- Golfable Fit: Build your week (meals).
-- One row per user per week (Monday). plan = 7 days of breakfast/lunch/
-- dinner option ids (catalog lives in the app, lib/mealPlan.ts).
-- grocery_checked / prep_checked = the ids ticked off this week.
create table if not exists fit_meal_weeks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references profiles(id) on delete cascade,
  week_start date not null,
  plan jsonb not null default '[]'::jsonb,
  grocery_checked text[] not null default '{}',
  prep_checked text[] not null default '{}',
  updated_at timestamptz not null default now(),
  unique (user_id, week_start)
);

alter table fit_meal_weeks enable row level security;

drop policy if exists "own meal weeks: read" on fit_meal_weeks;
create policy "own meal weeks: read" on fit_meal_weeks for select using (auth.uid() = user_id);
drop policy if exists "own meal weeks: insert" on fit_meal_weeks;
create policy "own meal weeks: insert" on fit_meal_weeks for insert with check (auth.uid() = user_id);
drop policy if exists "own meal weeks: update" on fit_meal_weeks;
create policy "own meal weeks: update" on fit_meal_weeks for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own meal weeks: delete" on fit_meal_weeks;
create policy "own meal weeks: delete" on fit_meal_weeks for delete using (auth.uid() = user_id);
