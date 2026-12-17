import { parseProductQuery, stripUnitTermsForSearch } from '../../utils/normalizer';
import { cleanPromoLabel } from '../../utils/volume-promo';
import { fetchJsonWithRetry } from '../core/http';
import { ScrapedProduct, SupermarketAdapter } from '../core/types';

interface VtexTeaser {
  Name?: string;
  name?: string;
  '<Name>k__BackingField'?: string;
}

interface VtexProduct {
  productId: string;
  productName: string;
  brand?: string;
  link?: string;
  linkText?: string;
  items?: Array<{
    itemId: string;
    ean?: string;
    images?: Array<{ imageUrl?: string }>;
    sellers?: Array<{
      commertialOffer?: {
        Price?: number;
        ListPrice?: number;
        AvailableQuantity?: number;
        Teasers?: VtexTeaser[];
        DiscountHighLight?: VtexTeaser[];
      };
    }>;
  }>;
}

export class VtexBaseAdapter implements SupermarketAdapter {
  constructor(
    public code: string,
    public name: string,
    public baseUrl: string,
    private promoLabel = 'Oferta online'
  ) {}

  async searchProducts(query: string, limit = 24): Promise<ScrapedProduct[]> {
    const searchTerm = stripUnitTermsForSearch(query);
    const encoded = encodeURIComponent(searchTerm);
    const pageLimit = Math.max(limit, 24);
    const to = Math.max(0, pageLimit - 1);
    const url = `${this.baseUrl}/api/catalog_system/pub/products/search?ft=${encoded}&_from=0&_to=${to}`;

    const items = await fetchJsonWithRetry<VtexProduct[]>(url);
    if (!Array.isArray(items)) return [];

    const results: ScrapedProduct[] = [];
    for (const p of items) {
      const sku = p.items?.[0];
      const offer = sku?.sellers?.[0]?.commertialOffer;
      const price = Number(offer?.Price ?? 0);
      const listPrice = Number(offer?.ListPrice ?? price);
      if (!p.productId || !p.productName || price <= 0) continue;

      const parsed = parseProductQuery(p.productName);
      const hasPromo = listPrice > price;
      const productUrl =
        p.link || (p.linkText ? `${this.baseUrl}/${p.linkText}/p` : null);

      const teaserRaw =
        offer?.Teasers?.[0]?.['<Name>k__BackingField'] ||
        offer?.Teasers?.[0]?.Name ||
        offer?.Teasers?.[0]?.name ||
        offer?.DiscountHighLight?.[0]?.['<Name>k__BackingField'] ||
        offer?.DiscountHighLight?.[0]?.Name ||
        null;

      const promoCondition = teaserRaw
        ? cleanPromoLabel(String(teaserRaw))
        : hasPromo
          ? this.promoLabel
          : null;

      results.push({
        externalSku: String(sku?.itemId || p.productId),
        ean: sku?.ean ? String(sku.ean) : null,
        rawName: p.productName.trim(),
        brand: p.brand ? p.brand.trim() : null,
        regularPrice: hasPromo ? listPrice : price,
        promoPrice: hasPromo ? price : null,
        promoCondition,
        inStock: (offer?.AvailableQuantity ?? 0) > 0,
        url: productUrl,
        imageUrl: sku?.images?.[0]?.imageUrl || null,
        unitType: parsed.unitType,
        unitValue: parsed.unitValue,
        packCount: parsed.packCount,
      });
    }

    return results;
  }
}
