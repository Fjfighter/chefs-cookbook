import { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { allRecipes } from '../utils/recipes';
import { PANTRY_CATEGORIES, PANTRY_ITEMS } from '../data/pantryItems';
import { isSatisfied, itemUsage, recipeNeeds } from '../utils/pantry';

const STORAGE_KEY = 'chefs-cookbook-pantry-v1';
const CART_KEY = 'chefs-cookbook-shopping-v1';

function loadSet(key: string, fallback: string[] = []): Set<string> {
  try {
    const raw = localStorage.getItem(key);
    if (raw) return new Set(JSON.parse(raw) as string[]);
  } catch {
    /* ignore */
  }
  return new Set(fallback);
}

function saveSet(key: string, s: Set<string>) {
  try {
    localStorage.setItem(key, JSON.stringify(Array.from(s)));
  } catch {
    /* ignore */
  }
}

const STAPLES = PANTRY_ITEMS.filter((i) => i.staple).map((i) => i.id);
const NAME = new Map(PANTRY_ITEMS.map((i) => [i.id, i.name]));

type Tab = 'pantry' | 'shop' | 'cook';

export default function PantryPage() {
  const [have, setHave] = useState<Set<string>>(() => loadSet(STORAGE_KEY, STAPLES));
  const [cart, setCart] = useState<Set<string>>(() => loadSet(CART_KEY));
  const [tab, setTab] = useState<Tab>('pantry');
  const [query, setQuery] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => saveSet(STORAGE_KEY, have), [have]);
  useEffect(() => saveSet(CART_KEY, cart), [cart]);

  const needs = useMemo(() => allRecipes.map(recipeNeeds), []);
  const usage = useMemo(() => itemUsage(needs), [needs]);

  const toggle = (setter: typeof setHave, id: string) =>
    setter((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  // Per recipe: which required needs are missing.
  const recipeStatus = useMemo(
    () =>
      needs.map((rn) => {
        const missing = rn.required.filter((n) => !isSatisfied(n, have));
        return { rn, missing };
      }),
    [needs, have]
  );
  const cookable = recipeStatus.filter((r) => r.missing.length === 0);

  // Shopping ranking: items not on hand, by how many recipes need them.
  const ranked = useMemo(() => {
    return PANTRY_ITEMS.map((it) => {
      const u = usage.get(it.id)!;
      // Recipes that become fully cookable if you add just this item.
      const unlocks = recipeStatus.filter(
        ({ rn, missing }) =>
          missing.length > 0 &&
          missing.every((n) => isSatisfied(n, new Set([...have, it.id]))) &&
          rn.required.length > 0
      ).length;
      return { item: it, count: u.requiredIn.length, optional: u.optionalIn.length, unlocks };
    })
      .filter((r) => !have.has(r.item.id) && r.count + r.optional > 0)
      .sort((a, b) => b.unlocks - a.unlocks || b.count - a.count || b.optional - a.optional);
  }, [usage, have, recipeStatus]);

  const almostThere = recipeStatus
    .filter((r) => r.missing.length > 0 && r.missing.length <= 2 && r.rn.required.length > 0)
    .sort((a, b) => a.missing.length - b.missing.length);

  const q = query.trim().toLowerCase();

  const copyList = async () => {
    const lines = Array.from(cart).map((id) => `- ${NAME.get(id) ?? id}`);
    try {
      await navigator.clipboard.writeText(['Shopping list:', ...lines].join('\n'));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* ignore */
    }
  };

  return (
    <>
      <div className="page-hero">
        <span className="eyebrow">Plan &amp; shop</span>
        <h2>Pantry &amp; Shopping List</h2>
        <p>
          Check off what you already have. See which ingredients show up in the most recipes,
          what to buy to unlock the most meals, and what you can cook right now.
        </p>
      </div>

      <div className="stats-row">
        <div className="stat-card">
          <div className="stat-label">On hand</div>
          <div className="stat-value">{have.size}</div>
          <div className="stat-sub">of {PANTRY_ITEMS.length} common items</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Can cook now</div>
          <div className="stat-value">{cookable.length}</div>
          <div className="stat-sub">of {allRecipes.length} recipes</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">1–2 items away</div>
          <div className="stat-value">{almostThere.length}</div>
          <div className="stat-sub">recipes almost ready</div>
        </div>
        <div className="stat-card">
          <div className="stat-label">Shopping list</div>
          <div className="stat-value">{cart.size}</div>
          <div className="stat-sub">items to buy</div>
        </div>
      </div>

      <div className="filter-pills pantry-tabs" role="tablist" aria-label="Pantry views">
        {(
          [
            ['pantry', 'My pantry'],
            ['shop', 'What to buy'],
            ['cook', 'What can I make?'],
          ] as [Tab, string][]
        ).map(([t, label]) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            className={`pill ${tab === t ? 'active' : ''}`}
            onClick={() => setTab(t)}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'pantry' && (
        <>
          <div className="toolbar">
            <div className="search-wrap">
              <span className="search-icon" aria-hidden>
                ⌕
              </span>
              <input
                type="search"
                placeholder="Find an ingredient…"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                aria-label="Find an ingredient"
              />
            </div>
            <button type="button" className="pill" onClick={() => setHave(new Set(STAPLES))}>
              Reset to basics
            </button>
          </div>
          {PANTRY_CATEGORIES.map((cat) => {
            const items = PANTRY_ITEMS.filter(
              (i) => i.category === cat && (!q || i.name.toLowerCase().includes(q))
            ).sort(
              (a, b) =>
                (usage.get(b.id)?.requiredIn.length ?? 0) - (usage.get(a.id)?.requiredIn.length ?? 0)
            );
            if (items.length === 0) return null;
            return (
              <section className="panel pantry-cat" key={cat}>
                <h3>{cat}</h3>
                <div className="pantry-grid">
                  {items.map((it) => {
                    const u = usage.get(it.id)!;
                    const checked = have.has(it.id);
                    return (
                      <label key={it.id} className={`pantry-item ${checked ? 'have' : ''}`}>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggle(setHave, it.id)}
                        />
                        <span className="pantry-name">{it.name}</span>
                        <span className="pantry-count" title="Recipes that use it">
                          {u.requiredIn.length}
                          {u.optionalIn.length > 0 ? ` +${u.optionalIn.length}` : ''}
                        </span>
                      </label>
                    );
                  })}
                </div>
              </section>
            );
          })}
          <p className="pantry-hint">
            The number is how many recipes need that item; “+n” means n more use it optionally.
            Salt, pepper, oil, baking soda, and cornstarch start checked as basics. Your checks are
            saved in this browser.
          </p>
        </>
      )}

      {tab === 'shop' && (
        <div className="pantry-cols">
          <section className="panel">
            <h3>Buy these first</h3>
            <p className="pantry-hint">
              Ranked by how many recipes each item would unlock on its own, then by how many
              recipes use it.
            </p>
            {ranked.length === 0 ? (
              <p>You have everything. Nice!</p>
            ) : (
              <ol className="shop-list">
                {ranked.slice(0, 40).map(({ item, count, unlocks }) => (
                  <li key={item.id} className={cart.has(item.id) ? 'in-cart' : ''}>
                    <label>
                      <input
                        type="checkbox"
                        checked={cart.has(item.id)}
                        onChange={() => toggle(setCart, item.id)}
                      />
                      <span className="pantry-name">{item.name}</span>
                    </label>
                    <span className="shop-meta">
                      {unlocks > 0 && <strong>unlocks {unlocks}</strong>}
                      <span>in {count} recipes</span>
                    </span>
                    <button
                      type="button"
                      className="pill pill-sm"
                      onClick={() => toggle(setHave, item.id)}
                      title="Mark as bought / on hand"
                    >
                      Got it
                    </button>
                  </li>
                ))}
              </ol>
            )}
          </section>

          <section className="panel">
            <h3>My shopping list ({cart.size})</h3>
            {cart.size === 0 ? (
              <p className="pantry-hint">Tick items on the left to add them here.</p>
            ) : (
              <>
                <ul className="cart-list">
                  {Array.from(cart).map((id) => (
                    <li key={id}>
                      <span>{NAME.get(id) ?? id}</span>
                      <button type="button" className="pill pill-sm" onClick={() => toggle(setCart, id)}>
                        Remove
                      </button>
                    </li>
                  ))}
                </ul>
                <div className="pantry-actions">
                  <button type="button" className="pill" onClick={copyList}>
                    {copied ? 'Copied!' : 'Copy list'}
                  </button>
                  <button
                    type="button"
                    className="pill"
                    onClick={() => {
                      setHave((prev) => new Set([...prev, ...cart]));
                      setCart(new Set());
                    }}
                  >
                    Mark all bought
                  </button>
                </div>
              </>
            )}
          </section>
        </div>
      )}

      {tab === 'cook' && (
        <div className="pantry-cols">
          <section className="panel">
            <h3>Can cook now ({cookable.length})</h3>
            {cookable.length === 0 ? (
              <p className="pantry-hint">Check off more items in My pantry to see recipes here.</p>
            ) : (
              <ul className="cook-list">
                {cookable.map(({ rn }) => (
                  <li key={rn.recipe.slug}>
                    <Link to={`/recipe/${rn.recipe.slug}`}>{rn.recipe.title}</Link>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className="panel">
            <h3>Almost there ({almostThere.length})</h3>
            <p className="pantry-hint">Recipes missing only 1–2 required items.</p>
            <ul className="cook-list">
              {almostThere.map(({ rn, missing }) => (
                <li key={rn.recipe.slug}>
                  <Link to={`/recipe/${rn.recipe.slug}`}>{rn.recipe.title}</Link>
                  <span className="missing">
                    Need:{' '}
                    {missing
                      .map((n) => n.options.map((o) => NAME.get(o) ?? o).join(' or '))
                      .join(', ')}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      )}
    </>
  );
}
