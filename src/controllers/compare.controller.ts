import { NextFunction, Request, Response } from 'express';
import { AVAILABLE_BANKS, getAllBankPromosGrouped } from '../config/payment-promos';
import { prisma } from '../config/prisma';
import { getAllAdapters, getSupermarketAdapter } from '../scrapers/registry';
import { compareShoppingList } from '../services/comparison.service';
import { parseNaturalListWithGroq } from '../services/groq.service';
import { getWeeklyOffers } from '../services/offers.service';
import { runCatalogSync } from '../jobs/sync.job';

export async function compareHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { items, supermarkets, brandTier, matchMode, paymentMethods } = req.body as {
      items: Array<{ query: string; quantity: number }>;
      supermarkets: string[];
      brandTier?: 'any' | 'first_brands';
      matchMode?: 'equivalent' | 'exact';
      paymentMethods?: string[];
    };

    const result = await compareShoppingList(items, supermarkets, {
      brandTier,
      matchMode,
      paymentMethods,
    });
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function compareStreamHandler(req: Request, res: Response) {
  const { items, supermarkets, brandTier, matchMode, paymentMethods } = req.body as {
    items: Array<{ query: string; quantity: number }>;
    supermarkets: string[];
    brandTier?: 'any' | 'first_brands';
    matchMode?: 'equivalent' | 'exact';
    paymentMethods?: string[];
  };

  res.setHeader('Content-Type', 'application/x-ndjson; charset=utf-8');
  res.setHeader('Cache-Control', 'no-cache');
  res.setHeader('Connection', 'keep-alive');
  res.flushHeaders?.();

  try {
    const result = await compareShoppingList(items, supermarkets, {
      brandTier,
      matchMode,
      paymentMethods,
      onProgress: (event) => {
        res.write(`${JSON.stringify({ type: 'progress', ...event })}\n`);
      },
    });
    res.write(`${JSON.stringify({ type: 'result', data: result })}\n`);
    res.end();
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error al comparar precios';
    res.write(`${JSON.stringify({ type: 'error', message })}\n`);
    res.end();
  }
}

export async function listPaymentMethodsHandler(_req: Request, res: Response) {
  res.json({ success: true, data: AVAILABLE_BANKS });
}

export async function getOffersHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const query = req.query.q ? String(req.query.q) : undefined;
    const supermarketCode = req.query.supermarket ? String(req.query.supermarket) : undefined;
    const perStoreLimit = req.query.limit ? Number(req.query.limit) : undefined;
    const data = await getWeeklyOffers({ query, supermarketCode, perStoreLimit });
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
}

export async function getBankPromosHandler(req: Request, res: Response) {
  const query = req.query.q ? String(req.query.q) : undefined;
  const supermarketCode = req.query.supermarket ? String(req.query.supermarket) : undefined;
  const data = getAllBankPromosGrouped({ query, supermarketCode });
  res.json({ success: true, data });
}

export async function parseNaturalListHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const { text } = req.body as { text: string };
    const result = await parseNaturalListWithGroq(text);
    res.json({ success: true, data: result });
  } catch (err) {
    next(err);
  }
}

export async function registerVisitHandler(req: Request, res: Response) {
  const { fingerprint } = req.body as { fingerprint: string };
  try {
    await prisma.appVisitor.upsert({
      where: { fingerprint },
      update: {
        lastSeenAt: new Date(),
        visitsCount: { increment: 1 },
      },
      create: { fingerprint },
    });
    const totalVisitors = await prisma.appVisitor.count();
    res.json({ success: true, data: { totalVisitors } });
  } catch {
    res.json({ success: true, data: { totalVisitors: 1 } });
  }
}

export async function getVisitorsCountHandler(_req: Request, res: Response) {
  try {
    const totalVisitors = await prisma.appVisitor.count();
    res.json({ success: true, data: { totalVisitors } });
  } catch {
    res.json({ success: true, data: { totalVisitors: 1 } });
  }
}

export async function searchProductsHandler(req: Request, res: Response, next: NextFunction) {
  try {
    const q = String(req.query.q || '');
    const supermarket = req.query.supermarket ? String(req.query.supermarket).toUpperCase() : null;

    const adapters = supermarket
      ? [getSupermarketAdapter(supermarket)].filter(Boolean)
      : getAllAdapters();

    const results = await Promise.all(
      adapters.map(async (adapter) => {
        if (!adapter) return null;
        try {
          const products = await adapter.searchProducts(q, 12);
          return {
            supermarketCode: adapter.code,
            supermarketName: adapter.name,
            products,
          };
        } catch (err) {
          return {
            supermarketCode: adapter.code,
            supermarketName: adapter.name,
            products: [],
            error: err instanceof Error ? err.message : 'Error de scraping',
          };
        }
      })
    );

    res.json({
      success: true,
      data: results.filter(Boolean),
    });
  } catch (err) {
    next(err);
  }
}

export async function listSupermarketsHandler(_req: Request, res: Response) {
  const adapters = getAllAdapters();
  res.json({
    success: true,
    data: adapters.map((a) => ({
      code: a.code,
      name: a.name,
      baseUrl: a.baseUrl,
    })),
  });
}

export async function triggerSyncHandler(_req: Request, res: Response, next: NextFunction) {
  try {
    await runCatalogSync();
    res.json({ success: true, message: 'Sincronización de catálogo completada' });
  } catch (err) {
    next(err);
  }
}
