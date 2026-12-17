import { parseProductQuery, stripUnitTermsForSearch } from '../../utils/normalizer';
import { cleanPromoLabel } from '../../utils/volume-promo';
import { fetchJsonWithRetry } from '../core/http';
import { ScrapedProduct, SupermarketAdapter } from '../core/types';

interface CotoRecord {
  attributes?: Record<string, string[]>;
  records?: CotoRecord[];
}

function findCotoRecords(node: unknown): CotoRecord[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) {
    for (const item of node) {
      const found = findCotoRecords(item);
      if (found.length > 0) return found;
    }
    return [];
  }
  const obj = node as Record<string, unknown>;
  if (Array.isArray(obj.records) && obj.records.length > 0) {
    return obj.records as CotoRecord[];
  }
  for (const val of Object.values(obj)) {
    const found = findCotoRecords(val);
    if (found.length > 0) return found;
  }
  return [];
}

export class CotoAdapter implements SupermarketAdapter {
  code = 'COTO';
  name = 'Coto Digital';
  baseUrl = 'https://www.coto.com.ar';

  async searchProducts(query: string, limit = 24): Promise<ScrapedProduct[]> {
    const searchTerm = stripUnitTermsForSearch(query);
    const encoded = encodeURIComponent(searchTerm);
    const pageLimit = Math.max(limit, 24);
    const url = `${this.baseUrl}/sitios/cdigi/browse?_dyncharset=utf-8&Ntt=${encoded}&No=0&Nrpp=${pageLimit}&format=json`;

    const data = await fetchJsonWithRetry<unknown>(url);
    const records = findCotoRecords(data);
    const results: ScrapedProduct[] = [];

    for (const rec of records.slice(0, pageLimit)) {
      const attrs = rec.records?.[0]?.attributes || rec.attributes || {};
      const rawName = attrs['product.displayName']?.[0] || attrs['sku.displayName']?.[0];
      const skuId = attrs['sku.repositoryId']?.[0] || attrs['product.repositoryId']?.[0];
      if (!rawName || !skuId) continue;

      let regularPrice = Number(attrs['sku.activePrice']?.[0] || attrs['sku.referencePrice']?.[0] || 0);
      let promoPrice: number | null = null;
      let promoCondition: string | null = null;

      const dtoPriceRaw = attrs['sku.dtoPrice']?.[0];
      if (dtoPriceRaw) {
        try {
          const parsedDto = JSON.parse(dtoPriceRaw) as { precioLista?: number; precio?: number };
          if (parsedDto.precioLista && parsedDto.precioLista > 0) {
            regularPrice = parsedDto.precioLista;
          }
          if (parsedDto.precio && parsedDto.precio > 0 && parsedDto.precio < regularPrice) {
            promoPrice = parsedDto.precio;
            promoCondition = 'Oferta Coto';
          }
        } catch {
          // ignorar json malformado
        }
      }

      const dtoDescuentosRaw = attrs['product.dtoDescuentos']?.[0];
      if (dtoDescuentosRaw && dtoDescuentosRaw !== '[]') {
        try {
          const descuentos = JSON.parse(dtoDescuentosRaw) as Array<{
            textoDescuento?: string;
            textoLlevando?: string;
            precioDesc?: string;
            imagenDescuento?: string;
          }>;
          if (Array.isArray(descuentos) && descuentos.length > 0) {
            // Buscar descuento directo aplicable a 1 unidad (sin "Llevando 2" ni exclusivo Comunidad)
            const directPromo = descuentos.find((d) => {
              const isComunidad = (d.imagenDescuento || '').toLowerCase().includes('comunidad');
              const hasMinQty = Boolean(d.textoLlevando && d.textoLlevando.trim().length > 0);
              const pDesc = Number(d.precioDesc || 0);
              return !isComunidad && !hasMinQty && pDesc > 0 && pDesc < regularPrice;
            });

            if (directPromo) {
              promoPrice = Number(directPromo.precioDesc);
              promoCondition = directPromo.textoDescuento
                ? cleanPromoLabel(directPromo.textoDescuento)
                : 'Oferta Coto';
            } else if (descuentos[0].textoDescuento) {
              promoCondition = cleanPromoLabel(descuentos[0].textoDescuento);
            }
          }
        } catch {
          // ignorar
        }
      }

      if (regularPrice <= 0) continue;

      // En Coto, sDisp_200 === '1004' indica disponibilidad en sucursal 200; '0' o '1001' sin stock
      const stockFlag = attrs['product.sDisp_200']?.[0];
      const inStock = stockFlag !== undefined ? !['0', 'false', 'N', '1001'].includes(stockFlag) : true;

      const parsed = parseProductQuery(rawName);
      const recordId = attrs['record.id']?.[0];
      const slug = rawName
        .toLowerCase()
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '');
      const prodUrl = recordId
        ? `${this.baseUrl}/sitios/cdigi/productos/${slug}/_/R-${recordId}`
        : null;

      results.push({
        externalSku: String(skuId),
        ean: attrs['product.eanPrincipal']?.[0] || null,
        rawName: rawName.trim(),
        brand: attrs['product.brand']?.[0] || attrs['product.MARCA']?.[0] || null,
        regularPrice,
        promoPrice,
        promoCondition,
        inStock,
        url: prodUrl,
        imageUrl: attrs['product.largeImage.url']?.[0] || attrs['product.mediumImage.url']?.[0] || null,
        unitType: parsed.unitType,
        unitValue: parsed.unitValue,
        packCount: parsed.packCount,
      });
    }

    return results;
  }
}
