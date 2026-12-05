-- Golfable Fuel recipe book: the player's own layer on top of the built-in
-- recipes (lib/recipes.ts) -- a photo of their version, notes, a favorite
-- star and how many times they've made it. Photos live in the private
-- recipe-photos bucket under <user_id>/..., readable only by their owner.

create table if not exists fit_recipe_notes (
  user_id uuid not null references profiles(id) on delete cascade,
  recipe_id text not null,
  photo_path text,
  notes text not null default '',
  favorite boolean not null default false,
  made_count integer not null default 0,
  updated_at timestamptz not null default now(),
  primary key (user_id, recipe_id)
);

alter table fit_recipe_notes enable row level security;

drop policy if exists "own recipe notes: read" on fit_recipe_notes;
create policy "own recipe notes: read" on fit_recipe_notes for select using (auth.uid() = user_id);
drop policy if exists "own recipe notes: insert" on fit_recipe_notes;
create policy "own recipe notes: insert" on fit_recipe_notes for insert with check (auth.uid() = user_id);
drop policy if exists "own recipe notes: update" on fit_recipe_notes;
create policy "own recipe notes: update" on fit_recipe_notes for update using (auth.uid() = user_id) with check (auth.uid() = user_id);
drop policy if exists "own recipe notes: delete" on fit_recipe_notes;
create policy "own recipe notes: delete" on fit_recipe_notes for delete using (auth.uid() = user_id);

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('recipe-photos', 'recipe-photos', false, 8388608, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do update set
  public = excluded.public,
  file_size_limit = excluded.file_size_limit,
  allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists "recipe photos are user-manageable" on storage.objects;
create policy "recipe photos are user-manageable"
  on storage.objects for all
  using (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'recipe-photos' and (storage.foldername(name))[1] = auth.uid()::text);
