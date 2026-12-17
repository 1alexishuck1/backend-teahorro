import { ScrapedProduct } from '../scrapers/core/types';
import { getAllAdapters, getSupermarketAdapter } from '../scrapers/registry';

export interface OfferItem extends ScrapedProduct {
  supermarketCode: string;
  supermarketName: string;
  effectivePrice: number;
  discountPercent: number;
}

export interface SupermarketOffersGroup {
  supermarketCode: string;
  supermarketName: string;
  offers: OfferItem[];
}

const DEFAULT_OFFER_QUERIES = ['leche', 'arroz', 'aceite', 'galletitas', 'detergente', 'gaseosa'];

const offerCache = new Map<string, { expiresAt: number; data: SupermarketOffersGroup[] }>();
const CACHE_TTL_MS = 10 * 60 * 1000;

function estimateDiscountPercent(p: ScrapedProduct): number {
  if (p.promoPrice && p.regularPrice > p.promoPrice) {
    return Math.round(((p.regularPrice - p.promoPrice) / p.regularPrice) * 100);
  }
  const cond = (p.promoCondition || '').toLowerCase();
  const second = cond.match(/2d[oa]\s*(?:al\s*)?(\d{1,2})\s*%/);
  if (second) {
    return Math.round(Number(second[1]) / 2); // Ej: 2da al 70% = 35% efectivo llevando 2
  }
  const nxm = cond.match(/\b([2-6])\s*x\s*([1-5])\b/);
  if (nxm && Number(nxm[1]) > Number(nxm[2])) {
    return Math.round(((Number(nxm[1]) - Number(nxm[2])) / Number(nxm[1])) * 100);
  }
  return p.promoCondition ? 10 : 0;
}

function isRealOffer(p: ScrapedProduct): boolean {
  const hasPriceDrop = Boolean(p.promoPrice && p.promoPrice < p.regularPrice);
  const hasPromoCond = Boolean(p.promoCondition && p.promoCondition.trim().length > 0);
  return p.inStock && (hasPriceDrop || hasPromoCond);
}

export async function getWeeklyOffers(options: {
  query?: string;
  supermarketCode?: string;
  perStoreLimit?: number;
}): Promise<SupermarketOffersGroup[]> {
  const q = (options.query || '').trim();
  const smCode = options.supermarketCode ? options.supermarketCode.toUpperCase() : '';
  const perStoreLimit = options.perStoreLimit || (smCode ? 24 : 3);

  const cacheKey = `${smCode || 'ALL'}::${q.toLowerCase()}::${perStoreLimit}`;
  const cached = offerCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const adapters = smCode
    ? [getSupermarketAdapter(smCode)].filter((a): a is NonNullable<typeof a> => Boolean(a))
    : getAllAdapters();

  const queriesToRun = q
    ? [q]
    : smCode
      ? DEFAULT_OFFER_QUERIES.slice(0, 4)
      : DEFAULT_OFFER_QUERIES.slice(0, 3);

  const groups: SupermarketOffersGroup[] = await Promise.all(
    adapters.map(async (adapter) => {
      const seenSkus = new Set<string>();
      const collected: OfferItem[] = [];

      for (const term of queriesToRun) {
        try {
          const products = await adapter.searchProducts(term, 18);
          for (const p of products) {
            if (seenSkus.has(p.externalSku)) continue;
            if (!isRealOffer(p)) continue;
            seenSkus.add(p.externalSku);
            const effectivePrice = p.promoPrice ?? p.regularPrice;
            collected.push({
              ...p,
              supermarketCode: adapter.code,
              supermarketName: adapter.name,
              effectivePrice,
              discountPercent: estimateDiscountPercent(p),
            });
          }
        } catch {
          // Continuar si falla una categoría puntual
        }
      }

      collected.sort((a, b) => b.discountPercent - a.discountPercent || a.effectivePrice - b.effectivePrice);

      return {
        supermarketCode: adapter.code,
        supermarketName: adapter.name,
        offers: collected.slice(0, perStoreLimit),
      };
    })
  );

  offerCache.set(cacheKey, { expiresAt: Date.now() + CACHE_TTL_MS, data: groups });
  return groups;
}
