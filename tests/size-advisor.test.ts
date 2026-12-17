import test from 'node:test';
import assert from 'node:assert/strict';
import { findBetterSizeTip } from '../src/utils/size-advisor';
import { ScrapedProduct } from '../src/scrapers/core/types';

function makeProd(overrides: Partial<ScrapedProduct>): ScrapedProduct {
  return {
    externalSku: 'sku-1',
    ean: null,
    rawName: 'Jabon Liquido Ala 500 ml',
    brand: 'ALA',
    regularPrice: 3500,
    promoPrice: null,
    promoCondition: null,
    inStock: true,
    url: null,
    imageUrl: null,
    unitType: 'ml',
    unitValue: 500,
    packCount: 1,
    ...overrides,
  };
}

test('sugiere envase más grande cuando sale más barato por la misma cantidad', () => {
  const selected = makeProd({ externalSku: '500', rawName: 'Jabon Liquido Ala 500 ml', regularPrice: 3500, unitValue: 500 });
  const bigger = makeProd({ externalSku: '1000', rawName: 'Jabon Liquido Ala 1 L', regularPrice: 5200, unitValue: 1000 });

  const tip = findBetterSizeTip('Jabon Liquido 500 ml', 2, selected, 7000, [selected, bigger]);
  assert.ok(tip !== null);
  assert.ok(tip.includes('1x Jabon Liquido Ala 1 L'));
  assert.ok(tip.includes('ahorrás'));
});

test('no sugiere cambiar por tamaño si no ahorra al menos 10%', () => {
  const selected = makeProd({ externalSku: '500', rawName: 'Jabon Liquido Ala 500 ml', regularPrice: 3000, unitValue: 500 });
  const bigger = makeProd({ externalSku: '1000', rawName: 'Jabon Liquido Ala 1 L', regularPrice: 5900, unitValue: 1000 });

  const tip = findBetterSizeTip('Jabon Liquido 500 ml', 2, selected, 6000, [selected, bigger]);
  assert.equal(tip, null);
});
