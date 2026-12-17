import { ScrapedProduct } from '../scrapers/core/types';
import {
  areVariantsCompatible,
  computeLexicalScore,
  expandArgentineQuery,
  isFirstBrandProduct,
  normalizeBrandName,
  parseProductQuery,
} from './normalizer';
import { calculateVolumePromo } from './volume-promo';

function formatArs(n: number): string {
  return `$${Math.round(n).toLocaleString('es-AR')}`;
}

export function findBetterSizeTip(
  rawQuery: string,
  quantity: number,
  selected: ScrapedProduct,
  selectedLineTotal: number,
  allCandidates: ScrapedProduct[],
  brandTier: 'any' | 'first_brands' = 'any'
): string | null {
  if (!selected.unitType || !selected.unitValue || selected.unitValue <= 0 || selectedLineTotal <= 0) {
    return null;
  }

  const parsedQuery = parseProductQuery(expandArgentineQuery(rawQuery));
  const selectedUnitTotal = selected.unitValue * (selected.packCount || 1);
  const neededUnits = selectedUnitTotal * quantity;
  const selectedRate = selectedLineTotal / neededUnits;

  // Detectar si el usuario pidió marca explícita
  const requestedBrandTokens = new Set<string>();
  for (const c of allCandidates) {
    const normBrand = normalizeBrandName(c.brand);
    if (!normBrand) continue;
    const words = normBrand.split(/\s+/).filter((w) => w.length >= 3);
    for (const qt of parsedQuery.tokens) {
      if (qt.length >= 3 && words.some((w) => w === qt || (qt.length >= 4 && w.includes(qt)))) {
        requestedBrandTokens.add(qt);
      }
    }
  }

  let bestTip: { message: string; rateRatio: number } | null = null;

  for (const cand of allCandidates) {
    if (!cand.inStock || cand.externalSku === selected.externalSku) continue;
    if (!cand.unitType || !cand.unitValue || cand.unitType !== selected.unitType) continue;

    const candUnitTotal = cand.unitValue * (cand.packCount || 1);
    // Solo comparar presentaciones realmente distintas (>15% diferencia de tamaño)
    if (Math.abs(candUnitTotal - selectedUnitTotal) / selectedUnitTotal <= 0.15) continue;

    const parsedCand = parseProductQuery(cand.rawName);
    if (!areVariantsCompatible(parsedQuery, parsedCand, { ignoreSize: true })) continue;
    if (computeLexicalScore(parsedQuery, parsedCand) < 0.45) continue;
    if (brandTier === 'first_brands' && !isFirstBrandProduct(cand.brand, cand.rawName)) continue;

    if (requestedBrandTokens.size > 0) {
      const nb = normalizeBrandName(cand.brand);
      const ok = Array.from(requestedBrandTokens).every(
        (bt) => nb.includes(bt) || parsedCand.normalized.includes(bt)
      );
      if (!ok) continue;
    }

    // Calcular cuántas unidades de este envase cubren entre 0.8x y 2.0x lo pedido
    let altQty = Math.max(1, Math.round(neededUnits / candUnitTotal));
    if (altQty * candUnitTotal < neededUnits * 0.8) {
      altQty += 1;
    }
    const coverageRatio = (altQty * candUnitTotal) / neededUnits;
    if (coverageRatio < 0.8 || coverageRatio > 2.0) continue;

    const altUnitPrice = cand.promoPrice ?? cand.regularPrice;
    const altVol = calculateVolumePromo(altUnitPrice, altQty, cand.promoCondition);
    const altTotalUnits = altQty * candUnitTotal;
    const altRate = altVol.lineTotal / altTotalUnits;

    // Solo sugerir si el precio por unidad (ml/g) es al menos 10% más barato
    const rateRatio = altRate / selectedRate;
    if (rateRatio > 0.9) continue;

    const savingPct = Math.round((1 - rateRatio) * 100);
    if (savingPct < 10) continue;

    if (!bestTip || rateRatio < bestTip.rateRatio) {
      const totalSaved = Math.round(selectedLineTotal - altVol.lineTotal);
      const message =
        totalSaved > 0
          ? `Tip tamaño: ${altQty}x ${cand.rawName} te sale ${formatArs(altVol.lineTotal)} (ahorrás ${formatArs(totalSaved)} por ${altTotalUnits >= neededUnits ? 'la misma o más cantidad' : 'menos gasto'})`
          : `Tip tamaño: ${altQty}x ${cand.rawName} (${formatArs(altVol.lineTotal)}) te sale ${savingPct}% más barato por ${selected.unitType === 'ml' ? 'litro' : selected.unitType === 'g' ? 'kilo' : 'unidad'}`;

      bestTip = { message, rateRatio };
    }
  }

  return bestTip?.message ?? null;
}
