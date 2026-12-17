import { BaseUnit } from '../../utils/normalizer';

export interface ScrapedProduct {
  externalSku: string;
  ean: string | null;
  rawName: string;
  brand: string | null;
  regularPrice: number;
  promoPrice: number | null;
  promoCondition: string | null;
  inStock: boolean;
  url: string | null;
  imageUrl: string | null;
  unitType: BaseUnit | null;
  unitValue: number | null;
  packCount: number;
}

export interface SupermarketAdapter {
  code: 'COTO' | 'DIA' | string;
  name: string;
  baseUrl: string;
  searchProducts(query: string, limit?: number): Promise<ScrapedProduct[]>;
}
