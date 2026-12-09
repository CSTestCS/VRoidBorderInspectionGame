// Garments borrowed from another model's wardrobe, fitted onto this body (see fitter.js).
// A graft is { id, src: source model id, item: source item id, fabric?, replaces?: [own item ids] }.
import { Character } from './character.js';
import { fitOutfit } from './fitter.js';

export const graftId = (src, item) => `x_${src}_${item}`;

// one undressed-but-clothed source character per model, kept for the session (a few at most)
const sources = new Map();
const MAX_SOURCES = 3;
export function sourceCharacter(modelsById, modelId) {
  if (sources.has(modelId)) { const p = sources.get(modelId); sources.delete(modelId); sources.set(modelId, p); return p; }
  const M = modelsById[modelId];
  if (!M) return Promise.reject(new Error('no model ' + modelId));
  const p = Character.create(M.entry, M.cfg, { slots: {}, scale: 1 }, { lowRes: true, fx: false });
  sources.set(modelId, p);
  while (sources.size > MAX_SOURCES) {
    const [k, old] = sources.entries().next().value;
    sources.delete(k);
    old.then((c) => c.dispose()).catch(() => {});
  }
  return p;
}

export function graftItemCfg(modelsById, g) {
  const it = modelsById[g.src]?.cfg.items?.[g.item];
  return it ? { ...it } : null;
}

// fit and attach; returns the new item (or null when the source garment is gone)
export async function applyGraft(ch, g, modelsById) {
  const cfg = graftItemCfg(modelsById, g);
  if (!cfg || ch.items.has(g.id)) return ch.items.get(g.id) || null;
  const src = await sourceCharacter(modelsById, g.src);
  if (!src.items.has(g.item)) return null;
  const fit = fitOutfit(src, ch, { items: [g.item] });
  if (!fit.meshes.length) return null;
  const it = ch.graftItem(g.id, cfg, fit.meshes, src, { fabric: g.fabric || null });
  if (it) it.graftReport = fit.report;
  return it;
}
export async function applyGrafts(ch, grafts, modelsById) {
  for (const g of grafts || []) {
    try { await applyGraft(ch, g, modelsById); } catch (e) { console.warn('graft', g.id, e); }
  }
}
