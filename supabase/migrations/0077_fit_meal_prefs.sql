-- Golfable Fit meals: the player's food picker state.
-- favorites / recents = food ids (catalog in lib/mealPlan.ts or custom).
-- custom_foods = foods the player added (same shape as the catalog).
create table if not exists fit_meal_prefs (
  user_id uuid primary key references profiles(id) on delete cascade,
  favorites text[] not null default '{}',
  recents text[] not null default '{}',
  custom_foods jsonb not null default '[]'::jsonb,
  dinner_for_two boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table fit_meal_prefs enable row level security;

drop policy if exists "own meal prefs: read" on fit_meal_prefs;
create policy "own meal prefs: read" on fit_meal_prefs for select using (auth.uid() = user_id);
drop policy if exists "own meal prefs: insert" on fit_meal_prefs;
create policy "own meal prefs: insert" on fit_meal_prefs for insert with check (auth.uid() = user_id);
drop policy if exists "own meal prefs: update" on fit_meal_prefs;
create policy "own meal prefs: update" on fit_meal_prefs for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
