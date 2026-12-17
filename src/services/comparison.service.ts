import { calculatePaymentPlan, SupermarketPaymentPlan } from '../config/payment-promos';
import { prisma } from '../config/prisma';
import { ScrapedProduct } from '../scrapers/core/types';
import { getSupermarketAdapter } from '../scrapers/registry';
import {
  areVariantsCompatible,
  expandArgentineQuery,
  isFirstBrandProduct,
  parseProductQuery,
} from '../utils/normalizer';
import { findBetterSizeTip } from '../utils/size-advisor';
import { calculateVolumePromo } from '../utils/volume-promo';
import { selectBestMatch } from './matching.service';

export interface CompareItemInput {
  query: string;
  quantity: number;
}

export interface StoreTierVariant {
  externalSku: string;
  ean?: string | null;
  productName: string;
  brand?: string | null;
  regularPrice: number;
  effectivePrice: number;
  lineTotal: number;
  lineRegularTotal: number;
  volumeSavings: number;
  volumePromoApplied?: string | null;
  volumeNudge?: string | null;
  sizeTip?: string | null;
  promoCondition?: string | null;
  unitPriceNormalized?: number | null;
  unitLabel?: string | null;
  url?: string | null;
  imageUrl?: string | null;
  inStock: boolean;
}

export interface StoreItemQuote {
  supermarketCode: string;
  supermarketName: string;
  found: boolean;
  inStock: boolean;
  externalSku?: string;
  ean?: string | null;
  productName?: string;
  brand?: string | null;
  regularPrice?: number;
  effectivePrice?: number;
  lineTotal?: number;
  lineRegularTotal?: number;
  volumeSavings?: number;
  volumePromoApplied?: string | null;
  volumeNudge?: string | null;
  sizeTip?: string | null;
  promoCondition?: string | null;
  unitPriceNormalized?: number | null;
  unitLabel?: string | null;
  url?: string | null;
  imageUrl?: string | null;
  matchSource?: string;
  matchConfidence?: number;
  matchReason?: string;
  scrapedAt: string;
  tierVariants?: {
    economy: StoreTierVariant;
    mid: StoreTierVariant;
    premium: StoreTierVariant;
  };
  alternatives?: Array<{
    externalSku: string;
    rawName: string;
    price: number;
    inStock: boolean;
    url: string | null;
  }>;
}

export interface ItemComparisonRow {
  query: string;
  quantity: number;
  quotes: Record<string, StoreItemQuote>;
  bestSupermarketCode: string | null;
  bestSupermarketName: string | null;
  bestUnitPrice: number | null;
  worstUnitPrice: number | null;
  itemSavings: number;
  hasMatchInAll: boolean;
}

export interface SupermarketTotalSummary {
  supermarketCode: string;
  supermarketName: string;
  subtotalProducts: number;
  shippingCost: number;
  minShippingAmount: number;
  totalWithShipping: number;
  foundCount: number;
  missingCount: number;
  outOfStockCount: number;
  isCompleteList: boolean;
  lastUpdatedAt: string;
  paymentPlan: SupermarketPaymentPlan;
}

export interface ComparisonResponse {
  generatedAt: string;
  supermarkets: string[];
  modalityA: {
    totals: SupermarketTotalSummary[];
    cheapestCompleteSupermarket: string | null;
    cheapestOverallSupermarket: string | null;
    savingsVsMostExpensive: number;
  };
  modalityB: {
    rows: ItemComparisonRow[];
    mixedCartTotal: number;
    totalPotentialSavings: number;
    unmatchedItems: Array<{ query: string; missingIn: string[] }>;
  };
}

function computeNormalizedUnitPrice(p: ScrapedProduct): { value: number | null; label: string | null } {
  const price = p.promoPrice ?? p.regularPrice;
  if (!p.unitType || !p.unitValue || p.unitValue <= 0) return { value: null, label: null };
  const totalUnits = p.unitValue * (p.packCount || 1);
  if (p.unitType === 'ml') {
    return { value: Math.round((price / totalUnits) * 1000), label: '$/L' };
  }
  if (p.unitType === 'g') {
    return { value: Math.round((price / totalUnits) * 1000), label: '$/kg' };
  }
  return { value: Math.round(price / totalUnits), label: '$/un' };
}

async function persistSearchSnapshot(supermarketCode: string, products: ScrapedProduct[]) {
  try {
    const sm = await prisma.supermarket.findUnique({ where: { code: supermarketCode } });
    if (!sm) return;

    const branch = await prisma.branch.findFirst({
      where: { supermarketId: sm.id, isDefault: true },
    });

    for (const p of products.slice(0, 12)) {
      const parsed = parseProductQuery(p.rawName);
      const sp = await prisma.storeProduct.upsert({
        where: {
          supermarketId_externalSku: {
            supermarketId: sm.id,
            externalSku: p.externalSku,
          },
        },
        update: {
          rawName: p.rawName,
          normalizedName: parsed.normalized,
          ean: p.ean,
          brand: p.brand,
          unitType: p.unitType,
          unitValue: p.unitValue,
          packCount: p.packCount,
          url: p.url,
          imageUrl: p.imageUrl,
          lastSeenAt: new Date(),
        },
        create: {
          supermarketId: sm.id,
          externalSku: p.externalSku,
          ean: p.ean,
          rawName: p.rawName,
          normalizedName: parsed.normalized,
          brand: p.brand,
          unitType: p.unitType,
          unitValue: p.unitValue,
          packCount: p.packCount,
          url: p.url,
          imageUrl: p.imageUrl,
        },
      });

      await prisma.priceSnapshot.create({
        data: {
          storeProductId: sp.id,
          branchId: branch?.id ?? null,
          regularPrice: p.regularPrice,
          promoPrice: p.promoPrice,
          promoCondition: p.promoCondition,
          inStock: p.inStock,
        },
      });
    }
  } catch {
    // No bloquear comparación si la persistencia falla
  }
}

export interface CompareProgressEvent {
  current: number;
  total: number;
  query: string;
}

export interface CompareOptions {
  brandTier?: 'any' | 'first_brands';
  matchMode?: 'equivalent' | 'exact';
  paymentMethods?: string[];
  onProgress?: (event: CompareProgressEvent) => void;
}

export async function compareShoppingList(
  items: CompareItemInput[],
  supermarketCodes: string[],
  options: CompareOptions = {}
): Promise<ComparisonResponse> {
  const { brandTier = 'any', matchMode = 'equivalent', paymentMethods = [], onProgress } = options;
  const activeCodes = supermarketCodes
    .map((c) => c.toUpperCase())
    .filter((c) => Boolean(getSupermarketAdapter(c)));

  const nowIso = new Date().toISOString();

  // Metadatos de envío (desde BD si existe, sino defaults)
  const smMetaMap = new Map<string, { name: string; minShippingAmount: number; shippingCost: number }>();
  for (const code of activeCodes) {
    const adapter = getSupermarketAdapter(code)!;
    smMetaMap.set(code, { name: adapter.name, minShippingAmount: 0, shippingCost: 0 });
  }
  try {
    const dbSupermarkets = await prisma.supermarket.findMany({
      where: { code: { in: activeCodes } },
    });
    for (const s of dbSupermarkets) {
      smMetaMap.set(s.code, {
        name: s.name,
        minShippingAmount: s.minShippingAmount,
        shippingCost: s.shippingCost,
      });
    }
  } catch {
    // Usar defaults si la BD no está disponible
  }

  const rows: ItemComparisonRow[] = [];
  const unmatchedItems: Array<{ query: string; missingIn: string[] }> = [];

  for (let idx = 0; idx < items.length; idx++) {
    const item = items[idx];
    onProgress?.({ current: idx + 1, total: items.length, query: item.query });
    const candidatesByStore = new Map<string, ScrapedProduct[]>();

    // Buscar en paralelo en los supermercados seleccionados usando alias argentinos
    const searchQuery = expandArgentineQuery(item.query);
    await Promise.all(
      activeCodes.map(async (code) => {
        const adapter = getSupermarketAdapter(code)!;
        try {
          const found = await adapter.searchProducts(searchQuery, 24);
          candidatesByStore.set(code, found);
          // Persistir snapshots en segundo plano sin frenar la respuesta
          void persistSearchSnapshot(code, found);
        } catch (err) {
          console.warn(`[Scraper ${code}] Error buscando "${item.query}":`, err instanceof Error ? err.message : err);
          candidatesByStore.set(code, []);
        }
      })
    );

    // Detectar EANs compartidos entre supermercados (solo entre candidatos compatibles y según brandTier)
    const parsedQuery = parseProductQuery(item.query);
    const eanCounts = new Map<string, number>();
    for (const list of candidatesByStore.values()) {
      const seenInStore = new Set<string>();
      for (const p of list) {
        if (!p.ean || seenInStore.has(p.ean)) continue;
        if (!areVariantsCompatible(parsedQuery, parseProductQuery(p.rawName))) continue;
        if (brandTier === 'first_brands' && !isFirstBrandProduct(p.brand, p.rawName)) continue;
        seenInStore.add(p.ean);
        eanCounts.set(p.ean, (eanCounts.get(p.ean) ?? 0) + 1);
      }
    }
    const sharedEans = new Set(
      Array.from(eanCounts.entries())
        .filter(([, count]) => count > 1)
        .map(([ean]) => ean)
    );

    const exactOnly = matchMode === 'exact' && activeCodes.length > 1;
    const quotes: Record<string, StoreItemQuote> = {};
    const missingIn: string[] = [];

    for (const code of activeCodes) {
      const adapter = getSupermarketAdapter(code)!;
      const candidates = candidatesByStore.get(code) ?? [];
      const match = await selectBestMatch(item.query, code, adapter.name, candidates, {
        preferredEans: sharedEans,
        brandTier,
        exactOnly,
      });

      if (!match.best) {
        missingIn.push(code);
        quotes[code] = {
          supermarketCode: code,
          supermarketName: adapter.name,
          found: false,
          inStock: false,
          scrapedAt: nowIso,
          alternatives: match.alternatives.map((a) => ({
            externalSku: a.product.externalSku,
            rawName: a.product.rawName,
            price: a.product.promoPrice ?? a.product.regularPrice,
            inStock: a.product.inStock,
            url: a.product.url,
          })),
        };
      } else {
        const p = match.best.product;
        const buildVariant = (prod: ScrapedProduct): StoreTierVariant => {
          const eff = prod.promoPrice ?? prod.regularPrice;
          const nu = computeNormalizedUnitPrice(prod);
          const v = calculateVolumePromo(eff, item.quantity, prod.promoCondition);
          return {
            externalSku: prod.externalSku,
            ean: prod.ean,
            productName: prod.rawName,
            brand: prod.brand,
            regularPrice: prod.regularPrice,
            effectivePrice: eff,
            lineTotal: v.lineTotal,
            lineRegularTotal: v.lineRegularTotal,
            volumeSavings: v.volumeSavings,
            volumePromoApplied: v.appliedLabel,
            volumeNudge: v.nudgeMessage,
            sizeTip: findBetterSizeTip(
              item.query,
              item.quantity,
              prod,
              v.lineTotal,
              candidates,
              brandTier
            ),
            promoCondition: prod.promoCondition,
            unitPriceNormalized: nu.value,
            unitLabel: nu.label,
            url: prod.url,
            imageUrl: prod.imageUrl,
            inStock: prod.inStock,
          };
        };

        const baseVariant = buildVariant(p);
        const tierVariants = match.tiers
          ? {
              economy: buildVariant(match.tiers.economy),
              mid: buildVariant(match.tiers.mid),
              premium: buildVariant(match.tiers.premium),
            }
          : undefined;

        quotes[code] = {
          supermarketCode: code,
          supermarketName: adapter.name,
          found: true,
          inStock: baseVariant.inStock,
          externalSku: baseVariant.externalSku,
          ean: baseVariant.ean,
          productName: baseVariant.productName,
          brand: baseVariant.brand,
          regularPrice: baseVariant.regularPrice,
          effectivePrice: baseVariant.effectivePrice,
          lineTotal: baseVariant.lineTotal,
          lineRegularTotal: baseVariant.lineRegularTotal,
          volumeSavings: baseVariant.volumeSavings,
          volumePromoApplied: baseVariant.volumePromoApplied,
          volumeNudge: baseVariant.volumeNudge,
          sizeTip: baseVariant.sizeTip,
          promoCondition: baseVariant.promoCondition,
          unitPriceNormalized: baseVariant.unitPriceNormalized,
          unitLabel: baseVariant.unitLabel,
          url: baseVariant.url,
          imageUrl: baseVariant.imageUrl,
          matchSource: match.best.matchSource,
          matchConfidence: match.best.score,
          matchReason: match.best.reason,
          scrapedAt: nowIso,
          tierVariants,
          alternatives: match.alternatives.map((a) => ({
            externalSku: a.product.externalSku,
            rawName: a.product.rawName,
            price: a.product.promoPrice ?? a.product.regularPrice,
            inStock: a.product.inStock,
            url: a.product.url,
          })),
        };
      }
    }

    if (missingIn.length > 0) {
      unmatchedItems.push({ query: item.query, missingIn });
    }

    const availableQuotes = Object.values(quotes).filter(
      (q) => q.found && q.inStock && typeof q.effectivePrice === 'number'
    );

    let bestQuote: StoreItemQuote | null = null;
    let worstLineTotal: number | null = null;

    if (availableQuotes.length > 0) {
      availableQuotes.sort(
        (a, b) =>
          (a.lineTotal ?? (a.effectivePrice ?? Infinity) * item.quantity) -
          (b.lineTotal ?? (b.effectivePrice ?? Infinity) * item.quantity)
      );
      bestQuote = availableQuotes[0];
      const last = availableQuotes[availableQuotes.length - 1];
      worstLineTotal = last.lineTotal ?? (last.effectivePrice ?? 0) * item.quantity;
    }

    const bestLineTotal =
      bestQuote !== null
        ? bestQuote.lineTotal ?? (bestQuote.effectivePrice ?? 0) * item.quantity
        : null;
    const bestUnitPrice = bestQuote?.effectivePrice ?? null;
    const worstPrice =
      worstLineTotal !== null ? Number((worstLineTotal / item.quantity).toFixed(2)) : null;
    const itemSavings =
      bestLineTotal !== null && worstLineTotal !== null
        ? Number((worstLineTotal - bestLineTotal).toFixed(2))
        : 0;

    rows.push({
      query: item.query,
      quantity: item.quantity,
      quotes,
      bestSupermarketCode: bestQuote?.supermarketCode ?? null,
      bestSupermarketName: bestQuote?.supermarketName ?? null,
      bestUnitPrice,
      worstUnitPrice: worstPrice,
      itemSavings,
      hasMatchInAll: missingIn.length === 0,
    });
  }

  // Modalidad A: totales por supermercado
  const totals: SupermarketTotalSummary[] = activeCodes.map((code) => {
    const meta = smMetaMap.get(code)!;
    let subtotalProducts = 0;
    let foundCount = 0;
    let missingCount = 0;
    let outOfStockCount = 0;

    for (const row of rows) {
      const q = row.quotes[code];
      if (!q || !q.found) {
        missingCount += 1;
      } else if (!q.inStock) {
        outOfStockCount += 1;
      } else if (typeof q.effectivePrice === 'number') {
        foundCount += 1;
        subtotalProducts += q.lineTotal ?? q.effectivePrice * row.quantity;
      }
    }

    const shippingCost =
      meta.minShippingAmount > 0 && subtotalProducts >= meta.minShippingAmount ? 0 : meta.shippingCost;

    const totalWithShipping = Number((subtotalProducts + shippingCost).toFixed(2));
    return {
      supermarketCode: code,
      supermarketName: meta.name,
      subtotalProducts: Number(subtotalProducts.toFixed(2)),
      shippingCost,
      minShippingAmount: meta.minShippingAmount,
      totalWithShipping,
      foundCount,
      missingCount,
      outOfStockCount: outOfStockCount,
      isCompleteList: missingCount === 0 && outOfStockCount === 0,
      lastUpdatedAt: nowIso,
      paymentPlan: calculatePaymentPlan(code, subtotalProducts, subtotalProducts, paymentMethods),
    };
  });

  const totalsWithItems = totals.filter((t) => t.foundCount > 0);
  const sortedTotals = [...totals].sort((a, b) => {
    if (a.foundCount === 0 && b.foundCount > 0) return 1;
    if (b.foundCount === 0 && a.foundCount > 0) return -1;
    // Priorizar mayor cobertura de lista (más productos encontrados) antes que menor subtotal
    if (b.foundCount !== a.foundCount) return b.foundCount - a.foundCount;
    return a.subtotalProducts - b.subtotalProducts;
  });
  const completeTotals = sortedTotals.filter((t) => t.isCompleteList);
  const cheapestComplete =
    [...completeTotals].sort((a, b) => a.subtotalProducts - b.subtotalProducts)[0]?.supermarketCode ??
    null;
  const cheapestOverall = sortedTotals[0]?.supermarketCode ?? null;

  // Solo calcular ahorro directo entre supermercados con la misma cobertura (preferiblemente lista completa)
  const topCoverage = sortedTotals[0]?.foundCount ?? 0;
  const sameCoverageTotals = totalsWithItems
    .filter((t) => t.foundCount === topCoverage)
    .sort((a, b) => a.subtotalProducts - b.subtotalProducts);

  const comparableTotals = completeTotals.length >= 2 ? completeTotals : sameCoverageTotals;
  const savingsVsMostExpensive =
    comparableTotals.length >= 2
      ? Number(
          (
            comparableTotals[comparableTotals.length - 1].subtotalProducts -
            comparableTotals[0].subtotalProducts
          ).toFixed(2)
        )
      : 0;

  const mixedCartTotal = rows.reduce((acc, r) => {
    if (!r.bestSupermarketCode) return acc;
    const bestQ = r.quotes[r.bestSupermarketCode];
    const bestLine = bestQ?.lineTotal ?? (r.bestUnitPrice !== null ? r.bestUnitPrice * r.quantity : 0);
    return acc + bestLine;
  }, 0);

  const totalPotentialSavings = rows.reduce((acc, r) => acc + r.itemSavings, 0);

  return {
    generatedAt: nowIso,
    supermarkets: activeCodes,
    modalityA: {
      totals: sortedTotals,
      cheapestCompleteSupermarket: cheapestComplete,
      cheapestOverallSupermarket: cheapestOverall,
      savingsVsMostExpensive,
    },
    modalityB: {
      rows,
      mixedCartTotal: Number(mixedCartTotal.toFixed(2)),
      totalPotentialSavings: Number(totalPotentialSavings.toFixed(2)),
      unmatchedItems,
    },
  };
}
