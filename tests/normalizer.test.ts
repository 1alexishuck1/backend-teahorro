import test from 'node:test';
import assert from 'node:assert/strict';
import {
  areVariantsCompatible,
  computeLexicalScore,
  parseProductQuery,
} from '../src/utils/normalizer';

test('normaliza unidades de volumen y peso correctamente', () => {
  const leche = parseProductQuery('Leche Entera La Serenísima 1 Litro');
  assert.equal(leche.unitType, 'ml');
  assert.equal(leche.unitValue, 1000);
  assert.ok(leche.variants.has('entera'));

  const arroz = parseProductQuery('Arroz Largo Fino 1 kg');
  assert.equal(arroz.unitType, 'g');
  assert.equal(arroz.unitValue, 1000);
  assert.ok(arroz.variants.has('largo_fino'));
});

test('rechaza variantes incompatibles (entera vs descremada, girasol vs oliva)', () => {
  const qLeche = parseProductQuery('Leche entera 1L');
  const cDescremada = parseProductQuery('Leche Descremada La Serenisima 1000 ml');
  const cEntera = parseProductQuery('Leche La Serenisima Entera Sachet 1000 ml');

  assert.equal(areVariantsCompatible(qLeche, cDescremada), false);
  assert.equal(areVariantsCompatible(qLeche, cEntera), true);

  const qAceite = parseProductQuery('Aceite de girasol 900 ml');
  const cOliva = parseProductQuery('Aceite de oliva virgen 900 ml');
  assert.equal(areVariantsCompatible(qAceite, cOliva), false);
});

test('rechaza diferencias grandes de tamaño (+-25%)', () => {
  const q1L = parseProductQuery('Leche entera 1L');
  const c500 = parseProductQuery('Leche entera 500ml');
  assert.equal(areVariantsCompatible(q1L, c500), false);
});

test('asigna mayor score léxico al producto equivalente', () => {
  const q = parseProductQuery('Leche entera La Serenisima 1L');
  const c1 = parseProductQuery('Leche Entera Clasica La Serenisima 1000 ml');
  const c2 = parseProductQuery('Postre de Leche Serenito 120 g');

  assert.ok(computeLexicalScore(q, c1) > computeLexicalScore(q, c2));
});
