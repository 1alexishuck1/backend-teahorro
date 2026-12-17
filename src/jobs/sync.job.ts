import cron from 'node-cron';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import { getAllAdapters } from '../scrapers/registry';
import { sleep } from '../scrapers/core/http';
import { parseProductQuery } from '../utils/normalizer';

const CORE_QUERIES = [
  'leche entera 1l',
  'arroz 1kg',
  'aceite girasol 900ml',
  'fideos 500g',
  'azucar 1kg',
  'yerba mate 1kg',
  'detergente',
  'papel higienico',
];

export async function runCatalogSync(queries: string[] = CORE_QUERIES) {
  const adapters = getAllAdapters();

  for (const adapter of adapters) {
    const sm = await prisma.supermarket.findUnique({ where: { code: adapter.code } });
    if (!sm || !sm.isActive) continue;

    const run = await prisma.scrapeRun.create({
      data: {
        supermarketId: sm.id,
        status: 'RUNNING',
      },
    });

    let count = 0;
    try {
      const branch = await prisma.branch.findFirst({
        where: { supermarketId: sm.id, isDefault: true },
      });

      for (const q of queries) {
        const products = await adapter.searchProducts(q, 10);
        for (const p of products) {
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
          count++;
        }
        await sleep(400);
      }

      await prisma.scrapeRun.update({
        where: { id: run.id },
        data: { status: 'SUCCESS', itemsScraped: count, finishedAt: new Date() },
      });
    } catch (err) {
      await prisma.scrapeRun.update({
        where: { id: run.id },
        data: {
          status: 'ERROR',
          itemsScraped: count,
          errorMessage: err instanceof Error ? err.message : String(err),
          finishedAt: new Date(),
        },
      });
    }
  }
}

export function startSyncCronJob() {
  if (!env.enableCronSync) {
    console.log('[Cron] Sincronización automática deshabilitada (ENABLE_CRON_SYNC=false)');
    return;
  }
  cron.schedule(env.cronSchedule, () => {
    console.log('[Cron] Iniciando sincronización programada de precios...');
    void runCatalogSync();
  });
  console.log(`[Cron] Sincronización programada activa: ${env.cronSchedule}`);
}
