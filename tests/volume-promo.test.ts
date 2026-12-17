import test from 'node:test';
import assert from 'node:assert/strict';
import { calculateVolumePromo, cleanPromoLabel } from '../src/utils/volume-promo';

test('limpia textos internos de promos VTEX y Coto', () => {
  assert.equal(
    cleanPromoLabel('PROMO-2do al 70% Max 8 unidades Combinable MACUCAS-Reg-2-70'),
    '2da al 70%'
  );
  assert.equal(cleanPromoLabel('70% 2da'), '2da al 70%');
});

test('calcula 2da al 70% y sugiere agregar 1 más cuando es impar', () => {
  const one = calculateVolumePromo(2000, 1, '2da al 70%');
  assert.equal(one.lineTotal, 2000);
  assert.equal(one.volumeSavings, 0);
  assert.ok(one.nudgeMessage?.includes('70% OFF'));

  const two = calculateVolumePromo(2000, 2, '2da al 70%');
  assert.equal(two.lineTotal, 2600);
  assert.equal(two.volumeSavings, 1400);
  assert.equal(two.nudgeMessage, null);
});

test('calcula 3x2 y sugiere agregar 1 más cuando lleva 2', () => {
  const two = calculateVolumePromo(1000, 2, '3x2');
  assert.equal(two.lineTotal, 2000);
  assert.ok(two.nudgeMessage?.includes('3x2'));

  const three = calculateVolumePromo(1000, 3, '3x2');
  assert.equal(three.lineTotal, 2000);
  assert.equal(three.volumeSavings, 1000);
});
