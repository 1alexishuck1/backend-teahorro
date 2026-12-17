export interface VolumePromoResult {
  lineTotal: number;
  lineRegularTotal: number;
  volumeSavings: number;
  appliedLabel: string | null;
  nudgeMessage: string | null;
}

export function cleanPromoLabel(raw: string): string {
  const s = raw.trim();
  // Limpiar strings internos tipo Carrefour: "PROMO-2do al 70% Max 8 unidades Combinable..."
  const secondMatch = s.match(/2d[oa]\s*(?:unidad\s*)?(?:al\s*)?(\d{1,2})\s*%/i);
  if (secondMatch) {
    return `2da al ${secondMatch[1]}%`;
  }
  const pctSecondMatch = s.match(/(\d{1,2})\s*%\s*(?:en\s*la\s*)?2d[oa]/i);
  if (pctSecondMatch) {
    return `2da al ${pctSecondMatch[1]}%`;
  }
  const nxmMatch = s.match(/\b([2-6])\s*x\s*([1-5])\b/i);
  if (nxmMatch && Number(nxmMatch[1]) > Number(nxmMatch[2])) {
    return `${nxmMatch[1]}x${nxmMatch[2]}`;
  }
  return s;
}

export function calculateVolumePromo(
  unitPrice: number,
  quantity: number,
  promoCondition: string | null | undefined
): VolumePromoResult {
  const regularTotal = Number((unitPrice * quantity).toFixed(2));
  if (!promoCondition || unitPrice <= 0 || quantity <= 0) {
    return {
      lineTotal: regularTotal,
      lineRegularTotal: regularTotal,
      volumeSavings: 0,
      appliedLabel: null,
      nudgeMessage: null,
    };
  }

  const text = promoCondition.toLowerCase();

  // Caso 1: "2da al 70%" / "2do al 50%" / "70% 2da"
  const secondMatch =
    text.match(/2d[oa]\s*(?:unidad\s*)?(?:al\s*)?(\d{1,2})\s*%/) ||
    text.match(/(\d{1,2})\s*%\s*(?:en\s*la\s*)?2d[oa]/);

  if (secondMatch) {
    const pct = Math.min(100, Math.max(1, Number(secondMatch[1])));
    const pairs = Math.floor(quantity / 2);
    const remainder = quantity % 2;
    const discountedUnit = unitPrice * (1 - pct / 100);
    const lineTotal = Number((pairs * (unitPrice + discountedUnit) + remainder * unitPrice).toFixed(2));
    const volumeSavings = Number(Math.max(0, regularTotal - lineTotal).toFixed(2));

    let nudgeMessage: string | null = null;
    if (remainder === 1) {
      const extraCost = Math.round(discountedUnit);
      nudgeMessage = `Si agregás 1 más, la 2da te queda al ${pct}% OFF (+$${extraCost.toLocaleString('es-AR')})`;
    }

    return {
      lineTotal,
      lineRegularTotal: regularTotal,
      volumeSavings,
      appliedLabel: pairs > 0 ? `2da al ${pct}% aplicada` : null,
      nudgeMessage,
    };
  }

  // Caso 2: "3x2", "2x1", "4x3", "6x4"
  const nxmMatch = text.match(/\b([2-6])\s*x\s*([1-5])\b/);
  if (nxmMatch) {
    const take = Number(nxmMatch[1]);
    const pay = Number(nxmMatch[2]);
    if (take > pay) {
      const groups = Math.floor(quantity / take);
      const remainder = quantity % take;
      const lineTotal = Number(((groups * pay + remainder) * unitPrice).toFixed(2));
      const volumeSavings = Number(Math.max(0, regularTotal - lineTotal).toFixed(2));

      let nudgeMessage: string | null = null;
      if (remainder === take - 1) {
        nudgeMessage = `¡Agregando 1 más activás ${take}x${pay} y te llevás 1 gratis!`;
      }

      return {
        lineTotal,
        lineRegularTotal: regularTotal,
        volumeSavings,
        appliedLabel: groups > 0 ? `Promo ${take}x${pay} aplicada` : null,
        nudgeMessage,
      };
    }
  }

  return {
    lineTotal: regularTotal,
    lineRegularTotal: regularTotal,
    volumeSavings: 0,
    appliedLabel: null,
    nudgeMessage: null,
  };
}
