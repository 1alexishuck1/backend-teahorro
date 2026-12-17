import { prisma } from '../config/prisma';
import { ScrapedProduct } from '../scrapers/core/types';
import {
  areVariantsCompatible,
  computeLexicalScore,
  expandArgentineQuery,
  isFirstBrandProduct,
  normalizeBrandName,
  parseProductQuery,
} from '../utils/normalizer';
import { disambiguateProductWithGroq } from './groq.service';

export interface MatchedCandidate {
  product: ScrapedProduct;
  score: number;
  matchSource: 'MANUAL' | 'EAN' | 'RULE' | 'AI';
  reason?: string;
}

export interface MatchOutcome {
  best: MatchedCandidate | null;
  alternatives: Array<{ product: ScrapedProduct; score: number }>;
}

export interface MatchOptions {
  preferredEans?: Set<string>;
  brandTier?: 'any' | 'first_brands';
  exactOnly?: boolean;
}

export async function selectBestMatch(
  rawQuery: string,
  supermarketCode: string,
  supermarketName: string,
  candidates: ScrapedProduct[],
  options: MatchOptions = {}
): Promise<MatchOutcome> {
  const { preferredEans, brandTier = 'any', exactOnly = false } = options;
  if (candidates.length === 0) {
    return { best: null, alternatives: [] };
  }

  const parsedQuery = parseProductQuery(expandArgentineQuery(rawQuery));

  // 1. Revisar override manual del usuario en PostgreSQL
  try {
    const sm = await prisma.supermarket.findUnique({ where: { code: supermarketCode } });
    if (sm) {
      const override = await prisma.manualMatchOverride.findUnique({
        where: {
          normalizedQuery_supermarketId: {
            normalizedQuery: parsedQuery.normalized,
            supermarketId: sm.id,
          },
        },
      });
      if (override) {
        const manualProd = candidates.find((c) => c.externalSku === override.externalSku);
        if (manualProd) {
          return {
            best: {
              product: manualProd,
              score: 1,
              matchSource: 'MANUAL',
              reason: 'Selección manual guardada',
            },
            alternatives: candidates
              .filter((c) => c.externalSku !== manualProd.externalSku)
              .slice(0, 5)
              .map((p) => ({ product: p, score: 0.5 })),
          };
        }
      }
    }
  } catch {
    // Si la BD no está disponible, continuar sin override
  }

  // 2. Filtrar por compatibilidad estricta (ej: entera != descremada, tamaño similar)
  let compatible = candidates.filter((c) => {
    const parsedCand = parseProductQuery(c.rawName);
    return areVariantsCompatible(parsedQuery, parsedCand);
  });

  if (brandTier === 'first_brands') {
    compatible = compatible.filter((c) => isFirstBrandProduct(c.brand, c.rawName));
  }

  const pool = compatible.length > 0 ? compatible : [];
  if (pool.length === 0) {
    return {
      best: null,
      alternatives: candidates.slice(0, 5).map((p) => ({
        product: p,
        score: computeLexicalScore(parsedQuery, parseProductQuery(p.rawName)),
      })),
    };
  }

  // 3. Si estamos en modo exacto, exigir EAN compartido entre los supermercados
  if (exactOnly && preferredEans && preferredEans.size > 0) {
    const eanMatches = pool
      .filter((c) => c.ean && preferredEans.has(c.ean))
      .map((p) => ({
        product: p,
        score: computeLexicalScore(parsedQuery, parseProductQuery(p.rawName)),
      }))
      .filter((m) => m.score >= 0.35)
      .sort((a, b) => {
        if (a.product.inStock !== b.product.inStock) return a.product.inStock ? -1 : 1;
        const pa = a.product.promoPrice ?? a.product.regularPrice;
        const pb = b.product.promoPrice ?? b.product.regularPrice;
        return pa - pb;
      });

    const eanHit = eanMatches[0]?.product;
    if (eanHit) {
      return {
        best: {
          product: eanHit,
          score: 0.99,
          matchSource: 'EAN',
          reason: `Producto exacto (EAN ${eanHit.ean})`,
        },
        alternatives: pool
          .filter((c) => c.externalSku !== eanHit.externalSku)
          .slice(0, 5)
          .map((p) => ({
            product: p,
            score: computeLexicalScore(parsedQuery, parseProductQuery(p.rawName)),
          })),
      };
    }
  }

  if (exactOnly) {
    return {
      best: null,
      alternatives: pool.slice(0, 6).map((p) => ({
        product: p,
        score: computeLexicalScore(parsedQuery, parseProductQuery(p.rawName)),
      })),
    };
  }

  // 4. Evaluar candidatos válidos y priorizar marca explícita si el usuario la pidió
  const scored = pool.map((p) => ({
    product: p,
    score: computeLexicalScore(parsedQuery, parseProductQuery(p.rawName)),
  }));

  // Detectar si algún token del pedido coincide con la marca de algún candidato compatible
  const requestedBrandTokens = new Set<string>();
  for (const r of scored) {
    const normBrand = normalizeBrandName(r.product.brand);
    if (!normBrand) continue;
    const brandWords = normBrand.split(/\s+/).filter((w) => w.length >= 3);
    for (const qt of parsedQuery.tokens) {
      if (qt.length >= 3 && brandWords.some((bw) => bw === qt || (qt.length >= 4 && bw.includes(qt)))) {
        requestedBrandTokens.add(qt);
      }
    }
  }

  let brandFiltered = scored;
  if (requestedBrandTokens.size > 0) {
    const withRequestedBrand = scored.filter((r) => {
      const normBrand = normalizeBrandName(r.product.brand);
      const normName = parseProductQuery(r.product.rawName).normalized;
      return Array.from(requestedBrandTokens).every(
        (bt) => normBrand.includes(bt) || normName.includes(bt)
      );
    });
    if (withRequestedBrand.length > 0) {
      brandFiltered = withRequestedBrand;
    }
  }

  const validCandidates = brandFiltered.filter((r) => r.score >= 0.45);
  const effectivePool =
    validCandidates.length > 0 ? validCandidates : brandFiltered.filter((r) => r.score >= 0.35);

  const rankedByCheapest = [...effectivePool].sort((a, b) => {
    if (a.product.inStock !== b.product.inStock) return a.product.inStock ? -1 : 1;
    const pa = a.product.promoPrice ?? a.product.regularPrice;
    const pb = b.product.promoPrice ?? b.product.regularPrice;
    if (pa !== pb) return pa - pb;
    return b.score - a.score;
  });

  const rankedByRelevance = [...scored].sort((a, b) => b.score - a.score);
  const alternatives = rankedByCheapest.length > 0 ? rankedByCheapest.slice(0, 6) : rankedByRelevance.slice(0, 6);

  if (rankedByCheapest.length > 0) {
    const cheapest = rankedByCheapest[0];
    return {
      best: {
        product: cheapest.product,
        score: cheapest.score,
        matchSource: 'RULE',
        reason:
          brandTier === 'first_brands'
            ? 'Primera marca más económica disponible'
            : 'Opción más económica disponible',
      },
      alternatives,
    };
  }

  const ranked = rankedByRelevance;
  const top = ranked[0];

  // 5. Zona ambigua: usar Groq IA (si hay API key) con caché persistente
  const aiResult = await disambiguateProductWithGroq(
    rawQuery,
    supermarketName,
    ranked.slice(0, 5).map((r) => ({
      sku: r.product.externalSku,
      name: r.product.rawName,
      brand: r.product.brand,
      unitType: r.product.unitType,
      unitValue: r.product.unitValue,
      price: r.product.promoPrice ?? r.product.regularPrice,
    }))
  );

  if (aiResult) {
    if (!aiResult.selectedSku) {
      return { best: null, alternatives };
    }
    const aiPicked = ranked.find((r) => r.product.externalSku === aiResult.selectedSku);
    if (aiPicked) {
      return {
        best: {
          product: aiPicked.product,
          score: aiResult.confidence,
          matchSource: 'AI',
          reason: aiResult.reason,
        },
        alternatives,
      };
    }
  }

  // Fallback determinístico si Groq no está configurado o no respondió
  if (top.score >= 0.35) {
    return {
      best: {
        product: top.product,
        score: top.score,
        matchSource: 'RULE',
        reason: 'Mejor coincidencia léxica disponible',
      },
      alternatives,
    };
  }

  return { best: null, alternatives };
}
