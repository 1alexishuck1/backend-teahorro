import { prisma } from '../config/prisma';
import { parseProductQuery } from '../utils/normalizer';

export async function getAllShoppingLists() {
  return prisma.shoppingList.findMany({
    include: {
      items: {
        orderBy: { createdAt: 'asc' },
      },
    },
    orderBy: { updatedAt: 'desc' },
  });
}

export async function createShoppingList(
  name: string,
  items: Array<{ rawQuery: string; quantity: number; notes?: string }>
) {
  return prisma.shoppingList.create({
    data: {
      name,
      items: {
        create: items.map((i) => ({
          rawQuery: i.rawQuery,
          quantity: i.quantity,
          notes: i.notes,
        })),
      },
    },
    include: { items: true },
  });
}

export async function updateShoppingList(
  id: string,
  data: {
    name?: string;
    items?: Array<{ rawQuery: string; quantity: number; notes?: string }>;
  }
) {
  return prisma.$transaction(async (tx) => {
    if (data.items) {
      await tx.shoppingListItem.deleteMany({ where: { listId: id } });
    }
    return tx.shoppingList.update({
      where: { id },
      data: {
        ...(data.name ? { name: data.name } : {}),
        ...(data.items
          ? {
              items: {
                create: data.items.map((i) => ({
                  rawQuery: i.rawQuery,
                  quantity: i.quantity,
                  notes: i.notes,
                })),
              },
            }
          : {}),
      },
      include: { items: true },
    });
  });
}

export async function deleteShoppingList(id: string) {
  return prisma.shoppingList.delete({ where: { id } });
}

export async function saveManualMatchOverride(
  query: string,
  supermarketCode: string,
  externalSku: string
) {
  const sm = await prisma.supermarket.findUnique({
    where: { code: supermarketCode.toUpperCase() },
  });
  if (!sm) {
    throw new Error(`Supermercado no encontrado: ${supermarketCode}`);
  }

  const parsed = parseProductQuery(query);
  return prisma.manualMatchOverride.upsert({
    where: {
      normalizedQuery_supermarketId: {
        normalizedQuery: parsed.normalized,
        supermarketId: sm.id,
      },
    },
    update: { externalSku },
    create: {
      normalizedQuery: parsed.normalized,
      supermarketId: sm.id,
      externalSku,
    },
  });
}
