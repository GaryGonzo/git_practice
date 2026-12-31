-- Golfable Fuel: Track tab. A drinks count on the daily log (null = not
-- logged that day), so the week view can count drink nights against the
-- plan's "2 drink nights a week, 3 drinks max" rule. Additive only.

alter table fit_daily_logs add column if not exists drinks smallint
  check (drinks is null or (drinks between 0 and 20));

-- Swap the old mocktail-only liquid-calorie rule for the drink-night rule.
-- Matches by text, so it only touches plans that still carry the old rule.
update fit_nutrition_plans
set rules = array_replace(
      rules,
      'Limit liquid calories to lime/lemon juice and a splash of juice (cherry, pomegranate, etc.) in mocktails',
      '2 drink nights a week, 3 drinks max'
    ),
    updated_at = now()
where 'Limit liquid calories to lime/lemon juice and a splash of juice (cherry, pomegranate, etc.) in mocktails' = any(rules);
