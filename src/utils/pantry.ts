import type { Recipe } from '../types/recipe';
import { PANTRY_ITEMS } from '../data/pantryItems';

export interface IngredientNeed {
  /** Any one of these items satisfies the line (alternatives joined by "or"). */
  options: string[];
  optional: boolean;
  line: string;
}

const SKIP_RE = /^\s*(skip|do not|don.t|avoid|no )\b/i;
const OPTIONAL_RE = /^\s*optional\b|\(optional|^\s*or\b|optional:|if on hand|if you have|if desired/i;
const IGNORE_RE = /^(rest|drain)\b|reserved (pasta|noodle)|pasta water|noodle water|noodle cooking water|\bwater\b.*as needed|^[\d\s\/–-]*(tbsp|cup|cups|ml)?\s*water\b/i;

function itemsIn(text: string): string[] {
  const low = text.toLowerCase();
  const hits: string[] = [];
  for (const it of PANTRY_ITEMS) {
    if (it.match.test(low) && !(it.exclude && it.exclude.test(low))) hits.push(it.id);
  }
  return hits;
}

/** Break one ingredient line into shopping needs. */
export function needsForLine(line: string): IngredientNeed[] {
  if (SKIP_RE.test(line)) return [];
  // Drop trailing notes after an em dash so "replaces X" mentions don't count as needs.
  const main = line.split(/\s[—–]\s|\s-\s/)[0];
  if (IGNORE_RE.test(main.trim())) return [];
  const optional = OPTIONAL_RE.test(line.trim());
  const parts = main.split(/\\s+or\\s+|\\s*\/\\s*/i);
  const perPart = parts.map(itemsIn);
  const all = Array.from(new Set(perPart.flat()));
  if (all.length === 0) return [];
  if (parts.length > 1 && perPart.filter((p) => p.length > 0).length > 1) {
    // Alternatives: one need satisfied by any option.
    return [{ options: all, optional, line }];
  }
  // Protein pasta is a kind of pasta: don't list both for one line.
  const dedup = all.includes('protein-pasta') ? all.filter((id) => id !== 'pasta') : all;
  return dedup.map((id) => ({ options: [id], optional, line }));
}

export interface RecipeNeeds {
  recipe: Recipe;
  required: IngredientNeed[];
  optional: IngredientNeed[];
}

export function recipeNeeds(recipe: Recipe): RecipeNeeds {
  const required: IngredientNeed[] = [];
  const optional: IngredientNeed[] = [];
  const seen = new Set<string>();
  for (const sec of recipe.ingredients) {
    const secOptional = /optional|serve|garnish|topping/i.test(sec.section);
    for (const line of sec.items) {
      for (const need of needsForLine(line)) {
        const key = [...need.options].sort().join('|');
        if (seen.has(key)) continue;
        seen.add(key);
        (need.optional || secOptional ? optional : required).push(need);
      }
    }
  }
  return { recipe, required, optional };
}

export function isSatisfied(need: IngredientNeed, have: Set<string>): boolean {
  return need.options.some((id) => have.has(id) || (id === 'pasta' && have.has('protein-pasta')));
}

export interface ItemUsage {
  id: string;
  /** Recipes whose required ingredients include this item (or an alternative group containing it). */
  requiredIn: string[];
  optionalIn: string[];
}

export function itemUsage(all: RecipeNeeds[]): Map<string, ItemUsage> {
  const m = new Map<string, ItemUsage>();
  for (const it of PANTRY_ITEMS) m.set(it.id, { id: it.id, requiredIn: [], optionalIn: [] });
  for (const rn of all) {
    const req = new Set(rn.required.flatMap((n) => n.options));
    const opt = new Set(rn.optional.flatMap((n) => n.options));
    for (const id of req) m.get(id)?.requiredIn.push(rn.recipe.slug);
    for (const id of opt) if (!req.has(id)) m.get(id)?.optionalIn.push(rn.recipe.slug);
  }
  return m;
}
