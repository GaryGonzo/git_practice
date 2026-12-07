// Golfable Fuel: the recipe book tab.
// Built-in recipes (lib/recipes.ts) with cartoon art until the player adds a
// photo of their own. Notes, favorites and "made it" counts are saved per
// recipe; breakfast, lunch and dinner recipes can be dropped into the week.

import { useEffect, useMemo, useRef, useState } from "react";
import { RecipeArt } from "../../components/RecipeArt";
import {
  getFitRecipeNotes,
  getRecipePhotoUrls,
  removeRecipePhoto,
  saveFitRecipeNote,
  uploadRecipePhoto,
  type FitRecipeNote,
} from "../../lib/golfableApi";
import { formatAmount, type FoodMap, type Meal, type MealSlot } from "../../lib/mealPlan";
import { CAT_TITLE, METHOD_LABEL, RECIPES, recipeMacros, recipeMeal, type Recipe, type RecipeCat } from "../../lib/recipes";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const CATS: RecipeCat[] = ["breakfast", "lunch", "dinner", "snack", "shake", "creami"];
type Filter = "all" | "favorites" | "quick" | "slow-cooker" | "sheet-pan";
const FILTERS: [Filter, string][] = [
  ["all", "All"],
  ["favorites", "Favorites"],
  ["quick", "20 min or less"],
  ["slow-cooker", "Slow cooker"],
  ["sheet-pan", "Sheet pan"],
];
const r = (n: number) => Math.round(n);
const emptyNote = (recipeId: string): FitRecipeNote => ({ recipeId, photoPath: null, notes: "", favorite: false, madeCount: 0 });

/** Shrinks a phone photo to a ~1600px JPEG before upload. */
async function toJpeg(file: File, max = 1600): Promise<Blob> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const i = new Image();
      i.onload = () => resolve(i);
      i.onerror = reject;
      i.src = url;
    });
    const scale = Math.min(1, max / Math.max(img.naturalWidth, img.naturalHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(img.naturalWidth * scale);
    canvas.height = Math.round(img.naturalHeight * scale);
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error("encode"))), "image/jpeg", 0.85));
  } finally {
    URL.revokeObjectURL(url);
  }
}

function StarIcon({ on, className = "h-5 w-5" }: { on: boolean; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" className={className} aria-hidden="true">
      <path
        d="M12 3.5l2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8-4.3-4.1 5.9-.9z"
        fill={on ? "#C6A64B" : "none"}
        stroke={on ? "#C6A64B" : "currentColor"}
        strokeWidth={1.8}
        strokeLinejoin="round"
      />
    </svg>
  );
}

function Picture({ recipe, photo, className }: { recipe: Recipe; photo?: string; className: string }) {
  return photo ? <img src={photo} alt={recipe.title} className={`${className} object-cover`} /> : <RecipeArt recipe={recipe} className={className} />;
}

export function RecipesTab({
  userId,
  foods,
  weekLabel,
  onUse,
}: {
  userId: string | null;
  foods: FoodMap;
  weekLabel: string;
  onUse: (day: number, slot: MealSlot, meal: Meal) => void;
}) {
  const [cat, setCat] = useState<RecipeCat>("breakfast");
  const [filter, setFilter] = useState<Filter>("all");
  const [notes, setNotes] = useState<Record<string, FitRecipeNote>>({});
  const [photos, setPhotos] = useState<Record<string, string>>({});
  const [open, setOpen] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!userId) return;
    getFitRecipeNotes(userId)
      .then(async (list) => {
        setNotes(Object.fromEntries(list.map((n) => [n.recipeId, n])));
        const paths = list.map((n) => n.photoPath).filter((p): p is string => !!p);
        setPhotos(await getRecipePhotoUrls(paths));
      })
      .catch(() => setError("Couldn't load your recipe notes."));
  }, [userId]);

  const macros = useMemo(() => Object.fromEntries(RECIPES.map((x) => [x.id, recipeMacros(x, foods)])), [foods]);

  const list = RECIPES.filter((x) => {
    if (filter === "favorites") return notes[x.id]?.favorite;
    if (x.cat !== cat) return false;
    if (filter === "quick") return x.minutes <= 20 && x.method !== "slow-cooker";
    if (filter === "slow-cooker" || filter === "sheet-pan") return x.method === filter;
    return true;
  });

  function saveNote(next: FitRecipeNote) {
    setNotes((n) => ({ ...n, [next.recipeId]: next }));
    if (userId) saveFitRecipeNote(userId, next).catch(() => setError("Couldn't save that. Check your connection."));
  }

  async function setPhoto(recipe: Recipe, file: File | null) {
    if (!userId) return;
    const note = notes[recipe.id] ?? emptyNote(recipe.id);
    setError(null);
    try {
      if (!file) {
        if (note.photoPath) await removeRecipePhoto(userId, note.photoPath);
        saveNote({ ...note, photoPath: null });
        return;
      }
      const jpeg = await toJpeg(file);
      const path = await uploadRecipePhoto(userId, recipe.id, jpeg, note.photoPath);
      const urls = await getRecipePhotoUrls([path]);
      setPhotos((p) => ({ ...p, ...urls }));
      saveNote({ ...note, photoPath: path });
    } catch {
      setError("Couldn't upload that photo. Try again.");
    }
  }

  const openRecipe = open ? RECIPES.find((x) => x.id === open) : undefined;

  return (
    <>
      <p className="font-body mt-3 text-sm text-neutral-500">Your recipe book. Make one, snap a photo, and it becomes yours.</p>
      {filter !== "favorites" && (
        <div className="-mx-4 mt-3 flex gap-1.5 overflow-x-auto px-4 pb-1" role="tablist" aria-label="Recipe type">
          {CATS.map((c) => (
            <button
              key={c}
              type="button"
              role="tab"
              aria-selected={cat === c}
              onClick={() => setCat(c)}
              className={`font-label min-h-10 flex-none rounded-full px-4 text-sm font-bold ${cat === c ? "bg-brand text-white" : "bg-white text-neutral-700 ring-1 ring-black/[0.08]"}`}
            >
              {c === "shake" ? "Shakes" : c === "creami" ? "Creami" : CAT_TITLE[c]}
            </button>
          ))}
        </div>
      )}
      <div className="-mx-4 mt-2 flex gap-1.5 overflow-x-auto px-4 pb-1">
        {FILTERS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            aria-pressed={filter === k}
            onClick={() => setFilter(k)}
            className={`font-label min-h-9 flex-none rounded-full px-3 text-xs font-bold ${filter === k ? "bg-gold text-brand-dark" : "bg-neutral-200/70 text-neutral-600"}`}
          >
            {label}
          </button>
        ))}
      </div>
      {error && <p className="font-body mt-3 rounded-xl bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
      {list.length === 0 ? (
        <p className="font-body mt-6 text-center text-sm text-neutral-500">
          {filter === "favorites" ? "Tap the star on a recipe to save it here." : "Nothing here yet for this filter."}
        </p>
      ) : (
        <div className="mt-3 grid grid-cols-2 gap-3">
          {list.map((x) => {
            const m = macros[x.id];
            const note = notes[x.id];
            const photo = note?.photoPath ? photos[note.photoPath] : undefined;
            return (
              <button
                key={x.id}
                type="button"
                onClick={() => setOpen(x.id)}
                className="overflow-hidden rounded-2xl bg-white text-left ring-1 ring-black/[0.06] active:scale-[0.99]"
              >
                <div className="relative">
                  <Picture recipe={x} photo={photo} className="aspect-[4/3] w-full" />
                  {note?.favorite && (
                    <span className="absolute top-1.5 right-1.5 rounded-full bg-white/90 p-1">
                      <StarIcon on className="h-4 w-4" />
                    </span>
                  )}
                  {x.own && (
                    <span className="font-label bg-gold text-brand-dark absolute top-1.5 left-1.5 rounded-full px-2 py-0.5 text-[0.7rem] font-bold">Yours</span>
                  )}
                  {(x.method === "slow-cooker" || x.method === "sheet-pan") && (
                    <span className="font-label bg-brand-dark/85 absolute bottom-1.5 left-1.5 rounded-full px-2 py-0.5 text-[0.7rem] font-bold text-white">
                      {METHOD_LABEL[x.method]}
                    </span>
                  )}
                </div>
                <div className="px-2.5 pt-2 pb-2.5">
                  <p className="font-label line-clamp-2 text-[0.95rem] leading-tight font-bold">{x.title}</p>
                  <p className="font-body mt-1 text-xs text-neutral-500">
                    {x.minutes} min · {m.calories} cal
                  </p>
                  <p className="font-label text-xs font-semibold text-neutral-400">
                    {r(m.protein)}P · {r(m.carbs)}C · {r(m.fat)}F
                  </p>
                </div>
              </button>
            );
          })}
        </div>
      )}
      {openRecipe && (
        <RecipeSheet
          recipe={openRecipe}
          foods={foods}
          note={notes[openRecipe.id] ?? emptyNote(openRecipe.id)}
          photo={notes[openRecipe.id]?.photoPath ? photos[notes[openRecipe.id]!.photoPath!] : undefined}
          weekLabel={weekLabel}
          onNote={saveNote}
          onPhoto={(f) => setPhoto(openRecipe, f)}
          onUse={(day, slot) => {
            onUse(day, slot, recipeMeal(openRecipe, foods));
            setOpen(null);
          }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function RecipeSheet({
  recipe,
  foods,
  note,
  photo,
  weekLabel,
  onNote,
  onPhoto,
  onUse,
  onClose,
}: {
  recipe: Recipe;
  foods: FoodMap;
  note: FitRecipeNote;
  photo?: string;
  weekLabel: string;
  onNote: (n: FitRecipeNote) => void;
  onPhoto: (f: File | null) => Promise<void>;
  onUse: (day: number, slot: MealSlot) => void;
  onClose: () => void;
}) {
  const [servings, setServings] = useState(1);
  const [text, setText] = useState(note.notes);
  const [busy, setBusy] = useState(false);
  const [planning, setPlanning] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const m = recipeMacros(recipe, foods);
  const slot: MealSlot | null = recipe.cat === "breakfast" || recipe.cat === "lunch" || recipe.cat === "dinner" ? recipe.cat : null;
  const pct = (g: number, per: number) => (m.calories ? Math.round(((g * per) / m.calories) * 100) : 0);

  async function pickPhoto(f: File | null) {
    setBusy(true);
    try {
      await onPhoto(f);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-neutral-900/60" onClick={onClose}>
      <div className="flex h-[94vh] w-full max-w-md flex-col overflow-hidden rounded-t-3xl bg-[#f7f8f6]" onClick={(e) => e.stopPropagation()} role="dialog" aria-label={recipe.title}>
        <div className="min-h-0 flex-1 overflow-y-auto pb-6">
          <div className="relative">
            <Picture recipe={recipe} photo={photo} className="aspect-[4/3] w-full" />
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="font-label absolute top-3 left-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-xl font-bold text-neutral-700"
            >
              ×
            </button>
            <button
              type="button"
              onClick={() => onNote({ ...note, favorite: !note.favorite })}
              aria-pressed={note.favorite}
              aria-label={note.favorite ? "Remove from favorites" : "Add to favorites"}
              className="absolute top-3 right-3 flex h-10 w-10 items-center justify-center rounded-full bg-white/90 text-neutral-600"
            >
              <StarIcon on={note.favorite} />
            </button>
            <div className="absolute right-3 bottom-3 flex gap-2">
              {photo && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => pickPhoto(null)}
                  className="font-label rounded-full bg-white/90 px-3 py-2 text-xs font-bold text-neutral-700"
                >
                  Remove photo
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => fileRef.current?.click()}
                className="font-label bg-gold text-brand-dark rounded-full px-3.5 py-2 text-sm font-bold shadow"
              >
                {busy ? "Saving…" : photo ? "Change photo" : "Add your photo"}
              </button>
            </div>
            <input
              ref={fileRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0] ?? null;
                e.target.value = "";
                if (f) pickPhoto(f);
              }}
            />
          </div>

          <div className="px-4 pt-4">
            <p className="font-label text-sm font-semibold text-neutral-500">
              {recipe.own ? "Your recipe · " : ""}
              {CAT_TITLE[recipe.cat]} · {METHOD_LABEL[recipe.method]}
            </p>
            <h2 className="font-display mt-0.5 text-[2.1rem] leading-[0.95]">{recipe.title}</h2>
            <p className="font-body mt-2 text-[0.95rem] text-neutral-600">{recipe.blurb}</p>

            <div className="mt-3 flex flex-wrap gap-1.5">
              <span className="font-label rounded-full bg-white px-3 py-1 text-sm font-bold ring-1 ring-black/[0.06]">{recipe.minutes} min</span>
              {recipe.waitNote && <span className="font-label rounded-full bg-white px-3 py-1 text-sm font-bold ring-1 ring-black/[0.06]">+ {recipe.waitNote}</span>}
              {recipe.serves > 1 && <span className="font-label rounded-full bg-white px-3 py-1 text-sm font-bold ring-1 ring-black/[0.06]">Makes {recipe.serves}</span>}
              {note.madeCount > 0 && <span className="font-label bg-brand/10 text-brand rounded-full px-3 py-1 text-sm font-bold">Made {note.madeCount}×</span>}
            </div>

            <div className="bg-brand-dark mt-3 rounded-2xl px-4 py-3 text-white">
              <p className="font-label text-sm font-semibold text-white/60">Per serving</p>
              <p className="font-display text-[1.9rem] leading-none tracking-wide">
                {r(m.protein)}P · {r(m.carbs)}C · {r(m.fat)}F
              </p>
              <p className="font-body text-xs text-white/60">
                {m.calories} calories · {pct(m.protein, 4)}% protein, {pct(m.carbs, 4)}% carbs, {pct(m.fat, 9)}% fat
              </p>
            </div>

            <div className="mt-5 flex items-center justify-between">
              <h3 className="font-label text-xl font-bold">Ingredients</h3>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  aria-label="Fewer servings"
                  onClick={() => setServings(Math.max(1, servings - 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg font-bold ring-1 ring-black/[0.08]"
                >
                  −
                </button>
                <span className="font-label w-20 text-center text-sm font-bold">
                  {servings} serving{servings === 1 ? "" : "s"}
                </span>
                <button
                  type="button"
                  aria-label="More servings"
                  onClick={() => setServings(Math.min(12, servings + 1))}
                  className="flex h-9 w-9 items-center justify-center rounded-full bg-white text-lg font-bold ring-1 ring-black/[0.08]"
                >
                  +
                </button>
              </div>
            </div>
            {recipe.serves > 1 && servings !== recipe.serves && (
              <button type="button" onClick={() => setServings(recipe.serves)} className="font-label text-brand mt-1 text-sm font-bold">
                Show the full batch ({recipe.serves} servings)
              </button>
            )}
            <ul className="mt-2 divide-y divide-neutral-100 overflow-hidden rounded-2xl bg-white ring-1 ring-black/[0.06]">
              {recipe.items.map(([id, amount]) => {
                const f = foods.get(id);
                if (!f) return null;
                return (
                  <li key={id} className="flex items-baseline justify-between gap-3 px-4 py-2.5">
                    <span className="font-body text-[0.95rem]">{f.name}</span>
                    <span className="font-label flex-none text-sm font-bold">{formatAmount(f, amount * servings)}</span>
                  </li>
                );
              })}
            </ul>
            {recipe.pantry.length > 0 && (
              <p className="font-body mt-2 text-sm text-neutral-500">
                <span className="font-semibold text-neutral-700">Plus: </span>
                {recipe.pantry.join(" · ")}
              </p>
            )}

            <h3 className="font-label mt-5 text-xl font-bold">Steps</h3>
            <ol className="mt-2 space-y-2">
              {recipe.steps.map((s, i) => (
                <li key={i} className="flex gap-3 rounded-2xl bg-white px-4 py-3 ring-1 ring-black/[0.06]">
                  <span className="font-display text-brand flex-none text-2xl leading-none">{i + 1}</span>
                  <span className="font-body text-[0.95rem] leading-snug">{s}</span>
                </li>
              ))}
            </ol>
            {recipe.tip && (
              <p className="font-body bg-gold/15 mt-3 rounded-2xl px-4 py-3 text-sm text-neutral-700">
                <span className="font-label font-bold">Tip: </span>
                {recipe.tip}
              </p>
            )}

            <h3 className="font-label mt-5 text-xl font-bold">Your notes</h3>
            <textarea
              value={text}
              onChange={(e) => setText(e.target.value)}
              onBlur={() => text !== note.notes && onNote({ ...note, notes: text })}
              placeholder="What you changed, what you'd do next time…"
              rows={3}
              className="font-body mt-2 w-full rounded-2xl border border-neutral-300 bg-white px-3 py-2 text-[0.95rem]"
            />
            <button
              type="button"
              onClick={() => onNote({ ...note, notes: text, madeCount: note.madeCount + 1 })}
              className="font-label text-brand mt-2 min-h-11 w-full rounded-full bg-white text-base font-bold ring-1 ring-black/[0.08]"
            >
              I made this{note.madeCount > 0 ? ` (${note.madeCount}×)` : ""}
            </button>
          </div>
        </div>

        {slot && (
          <div className="flex-none border-t border-black/[0.06] bg-white px-4 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {planning ? (
              <>
                <p className="font-label text-sm font-semibold text-neutral-500">
                  {weekLabel}: which day's {slot}?
                </p>
                <div className="mt-2 grid grid-cols-7 gap-1">
                  {DAY_NAMES.map((d, i) => (
                    <button key={d} type="button" onClick={() => onUse(i, slot)} className="font-label bg-brand rounded-lg py-3 text-xs font-bold text-white">
                      {d}
                    </button>
                  ))}
                </div>
                <button type="button" onClick={() => setPlanning(false)} className="font-label mt-1 min-h-10 w-full text-sm font-bold text-neutral-500">
                  Cancel
                </button>
              </>
            ) : (
              <button type="button" onClick={() => setPlanning(true)} className="font-label bg-brand min-h-12 w-full rounded-full text-base font-bold text-white">
                Add to {weekLabel.toLowerCase()}'s plan
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
