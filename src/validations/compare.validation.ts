import { z } from 'zod';

export const compareRequestSchema = z.object({
  items: z
    .array(
      z.object({
        query: z.string().min(2, 'El producto debe tener al menos 2 caracteres').max(120),
        quantity: z.number().int().min(1).max(99).default(1),
      })
    )
    .min(1, 'Agregá al menos un producto')
    .max(50, 'Máximo 50 productos por comparación'),
  supermarkets: z
    .array(z.string().min(2).max(20))
    .min(1, 'Seleccioná al menos un supermercado')
    .default(['COTO', 'DIA']),
  brandTier: z.enum(['any', 'first_brands']).default('any'),
  matchMode: z.enum(['equivalent', 'exact']).default('equivalent'),
  paymentMethods: z.array(z.string().min(2).max(30)).default([]),
});

export const searchProductsQuerySchema = z.object({
  q: z.string().min(2, 'Ingresá al menos 2 caracteres').max(100),
  supermarket: z.string().optional(),
});

export const createListSchema = z.object({
  name: z.string().min(1, 'El nombre de la lista es obligatorio').max(80),
  items: z
    .array(
      z.object({
        rawQuery: z.string().min(2).max(120),
        quantity: z.number().int().min(1).max(99).default(1),
        notes: z.string().max(200).optional(),
      })
    )
    .min(1, 'La lista debe tener al menos un ítem'),
});

export const updateListSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  items: z
    .array(
      z.object({
        rawQuery: z.string().min(2).max(120),
        quantity: z.number().int().min(1).max(99).default(1),
        notes: z.string().max(200).optional(),
      })
    )
    .optional(),
});

export const manualOverrideSchema = z.object({
  query: z.string().min(2).max(120),
  supermarketCode: z.string().min(2).max(20),
  externalSku: z.string().min(1).max(80),
});

export const parseNaturalListSchema = z.object({
  text: z.string().min(2, 'Decí o escribí al menos un producto').max(2000),
});

export const registerVisitSchema = z.object({
  fingerprint: z.string().min(8).max(128),
});
