export type BankCode =
  | 'ALL'
  | 'NACION'
  | 'GALICIA'
  | 'SANTANDER'
  | 'CIUDAD'
  | 'MACRO'
  | 'COMAFI'
  | 'MERCADOPAGO'
  | 'NARANJAX'
  | 'MODO'
  | 'CENCOSUD';

export interface BankOption {
  code: BankCode;
  name: string;
}

export const AVAILABLE_BANKS: BankOption[] = [
  { code: 'NACION', name: 'Banco Nación' },
  { code: 'GALICIA', name: 'Galicia' },
  { code: 'SANTANDER', name: 'Santander' },
  { code: 'CIUDAD', name: 'Banco Ciudad' },
  { code: 'MACRO', name: 'Banco Macro' },
  { code: 'COMAFI', name: 'Comafi' },
  { code: 'MERCADOPAGO', name: 'Mercado Pago' },
  { code: 'NARANJAX', name: 'Naranja X' },
  { code: 'MODO', name: 'MODO' },
  { code: 'CENCOSUD', name: 'Cencosud' },
];

export interface PaymentPromoRule {
  supermarketCode: 'COTO' | 'DIA' | 'CARREFOUR' | 'VEA';
  dayOfWeek: number; // 1 = Lunes ... 6 = Sábado, 0 = Domingo
  dayName: string;
  bankCodes: BankCode[];
  paymentMethod: string;
  discountPercent: number;
  maxCap: number | null; // Tope en ARS por compra/semana (null = sin tope)
  channel: string;
}

export interface PaymentDayCalculation {
  dayOfWeek: number;
  dayName: string;
  paymentMethod: string;
  discountPercent: number;
  maxCap: number | null;
  estimatedSavings: number;
  finalTotal: number;
  channel: string;
}

export interface SupermarketPaymentPlan {
  bestDay: PaymentDayCalculation | null;
  byDay: PaymentDayCalculation[];
  filteredByUserBanks: boolean;
}

// Grilla de referencia de promociones habituales en Argentina (CABA/GBA)
// Incluye promos por día tanto online como presenciales.
const PROMO_RULES: PaymentPromoRule[] = [
  // COTO
  {
    supermarketCode: 'COTO',
    dayOfWeek: 1,
    dayName: 'Lunes',
    bankCodes: ['CIUDAD', 'MODO'],
    paymentMethod: 'Banco Ciudad (QR / MODO)',
    discountPercent: 25,
    maxCap: 10000,
    channel: 'Presencial QR',
  },
  {
    supermarketCode: 'COTO',
    dayOfWeek: 2,
    dayName: 'Martes',
    bankCodes: ['NACION', 'COMAFI', 'MODO'],
    paymentMethod: 'Banco Nación / Comafi (MODO)',
    discountPercent: 30,
    maxCap: 12000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'COTO',
    dayOfWeek: 3,
    dayName: 'Miércoles',
    bankCodes: ['ALL'],
    paymentMethod: 'Comunidad Coto (todos los medios)',
    discountPercent: 15,
    maxCap: null,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'COTO',
    dayOfWeek: 4,
    dayName: 'Jueves',
    bankCodes: ['GALICIA', 'SANTANDER', 'MODO'],
    paymentMethod: 'Tarjetas seleccionadas / MODO',
    discountPercent: 15,
    maxCap: 7000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'COTO',
    dayOfWeek: 5,
    dayName: 'Viernes',
    bankCodes: ['MODO', 'MACRO'],
    paymentMethod: 'MODO / Banco Macro',
    discountPercent: 20,
    maxCap: 8000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'COTO',
    dayOfWeek: 6,
    dayName: 'Sábado',
    bankCodes: ['CIUDAD', 'SANTANDER'],
    paymentMethod: 'Banco Ciudad / Santander',
    discountPercent: 20,
    maxCap: 8000,
    channel: 'Presencial / Online',
  },
  {
    supermarketCode: 'COTO',
    dayOfWeek: 0,
    dayName: 'Domingo',
    bankCodes: ['ALL'],
    paymentMethod: 'Cuotas sin interés (bancos seleccionados)',
    discountPercent: 0,
    maxCap: null,
    channel: 'Online / Presencial',
  },

  // DÍA
  {
    supermarketCode: 'DIA',
    dayOfWeek: 1,
    dayName: 'Lunes',
    bankCodes: ['CIUDAD', 'MODO'],
    paymentMethod: 'Banco Ciudad / Columbia',
    discountPercent: 20,
    maxCap: 8000,
    channel: 'Presencial',
  },
  {
    supermarketCode: 'DIA',
    dayOfWeek: 2,
    dayName: 'Martes',
    bankCodes: ['NARANJAX'],
    paymentMethod: 'Naranja X / Banco del Sol',
    discountPercent: 25,
    maxCap: 9000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'DIA',
    dayOfWeek: 3,
    dayName: 'Miércoles',
    bankCodes: ['MERCADOPAGO', 'GALICIA', 'MODO'],
    paymentMethod: 'Mercado Pago QR / Galicia MODO',
    discountPercent: 20,
    maxCap: 8000,
    channel: 'Presencial / Online',
  },
  {
    supermarketCode: 'DIA',
    dayOfWeek: 4,
    dayName: 'Jueves',
    bankCodes: ['GALICIA', 'NACION'],
    paymentMethod: 'Galicia / Promos Día Online',
    discountPercent: 20,
    maxCap: 8000,
    channel: 'Online',
  },
  {
    supermarketCode: 'DIA',
    dayOfWeek: 5,
    dayName: 'Viernes',
    bankCodes: ['MODO', 'MACRO'],
    paymentMethod: 'MODO / Bancos adheridos',
    discountPercent: 20,
    maxCap: 7000,
    channel: 'Presencial',
  },
  {
    supermarketCode: 'DIA',
    dayOfWeek: 6,
    dayName: 'Sábado',
    bankCodes: ['SANTANDER', 'MODO'],
    paymentMethod: 'Santander vía MODO',
    discountPercent: 25,
    maxCap: 10000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'DIA',
    dayOfWeek: 0,
    dayName: 'Domingo',
    bankCodes: ['ALL'],
    paymentMethod: 'Club Día / 3 cuotas sin interés',
    discountPercent: 0,
    maxCap: null,
    channel: 'Online / Presencial',
  },

  // CARREFOUR
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 1,
    dayName: 'Lunes',
    bankCodes: ['CIUDAD', 'MODO'],
    paymentMethod: 'Mi Carrefour / Banco Ciudad (MODO)',
    discountPercent: 20,
    maxCap: 10000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 2,
    dayName: 'Martes',
    bankCodes: ['MACRO', 'ALL'],
    paymentMethod: 'Tarjeta Mi Carrefour / Banco Macro',
    discountPercent: 15,
    maxCap: 8000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 3,
    dayName: 'Miércoles',
    bankCodes: ['NACION', 'MERCADOPAGO', 'MODO'],
    paymentMethod: 'Banco Nación (MODO) / Mercado Pago',
    discountPercent: 25,
    maxCap: 12000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 4,
    dayName: 'Jueves',
    bankCodes: ['MERCADOPAGO', 'GALICIA'],
    paymentMethod: 'Mercado Pago / Galicia',
    discountPercent: 15,
    maxCap: 8000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 5,
    dayName: 'Viernes',
    bankCodes: ['MODO', 'COMAFI'],
    paymentMethod: 'MODO / Comafi',
    discountPercent: 20,
    maxCap: 9000,
    channel: 'Presencial',
  },
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 6,
    dayName: 'Sábado',
    bankCodes: ['SANTANDER'],
    paymentMethod: 'Banco Santander / Cuotas sin interés',
    discountPercent: 20,
    maxCap: 10000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'CARREFOUR',
    dayOfWeek: 0,
    dayName: 'Domingo',
    bankCodes: ['ALL'],
    paymentMethod: 'Mi Carrefour / Cuotas sin interés',
    discountPercent: 10,
    maxCap: 6000,
    channel: 'Online / Presencial',
  },

  // VEA
  {
    supermarketCode: 'VEA',
    dayOfWeek: 1,
    dayName: 'Lunes',
    bankCodes: ['CIUDAD', 'MODO'],
    paymentMethod: 'Banco Ciudad / MODO',
    discountPercent: 20,
    maxCap: 10000,
    channel: 'Presencial / Online',
  },
  {
    supermarketCode: 'VEA',
    dayOfWeek: 2,
    dayName: 'Martes',
    bankCodes: ['CENCOSUD'],
    paymentMethod: 'Tarjeta Cencosud / Vea Ahorro',
    discountPercent: 20,
    maxCap: 10000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'VEA',
    dayOfWeek: 3,
    dayName: 'Miércoles',
    bankCodes: ['NACION', 'GALICIA', 'MODO'],
    paymentMethod: 'Banco Nación / Galicia (MODO)',
    discountPercent: 25,
    maxCap: 12000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'VEA',
    dayOfWeek: 4,
    dayName: 'Jueves',
    bankCodes: ['MERCADOPAGO'],
    paymentMethod: 'Mercado Pago / Vea Online',
    discountPercent: 15,
    maxCap: 8000,
    channel: 'Online',
  },
  {
    supermarketCode: 'VEA',
    dayOfWeek: 5,
    dayName: 'Viernes',
    bankCodes: ['MODO', 'MACRO'],
    paymentMethod: 'MODO / Bancos adheridos',
    discountPercent: 20,
    maxCap: 9000,
    channel: 'Presencial',
  },
  {
    supermarketCode: 'VEA',
    dayOfWeek: 6,
    dayName: 'Sábado',
    bankCodes: ['SANTANDER', 'MODO'],
    paymentMethod: 'Santander vía MODO',
    discountPercent: 25,
    maxCap: 10000,
    channel: 'Online / Presencial',
  },
  {
    supermarketCode: 'VEA',
    dayOfWeek: 0,
    dayName: 'Domingo',
    bankCodes: ['ALL'],
    paymentMethod: 'Vea Ahorro / Cuotas sin interés',
    discountPercent: 0,
    maxCap: null,
    channel: 'Online / Presencial',
  },
];

const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0];
const DAY_NAMES: Record<number, string> = {
  1: 'Lunes',
  2: 'Martes',
  3: 'Miércoles',
  4: 'Jueves',
  5: 'Viernes',
  6: 'Sábado',
  0: 'Domingo',
};

export function calculatePaymentPlan(
  supermarketCode: string,
  subtotalProducts: number,
  baseTotal: number,
  selectedBanks: string[] = []
): SupermarketPaymentPlan {
  const rules = PROMO_RULES.filter((r) => r.supermarketCode === supermarketCode.toUpperCase());
  const normalizedSelected = new Set(selectedBanks.map((b) => b.toUpperCase()));
  const filteredByUserBanks = normalizedSelected.size > 0;

  if (rules.length === 0 || subtotalProducts <= 0) {
    return { bestDay: null, byDay: [], filteredByUserBanks };
  }

  const byDay: PaymentDayCalculation[] = WEEK_ORDER.map((dayNum) => {
    const dayRules = rules.filter((rule) => rule.dayOfWeek === dayNum);
    const matchingRules = filteredByUserBanks
      ? dayRules.filter(
          (r) => r.bankCodes.includes('ALL') || r.bankCodes.some((bc) => normalizedSelected.has(bc))
        )
      : dayRules;

    if (matchingRules.length === 0) {
      return {
        dayOfWeek: dayNum,
        dayName: DAY_NAMES[dayNum],
        paymentMethod: 'Sin promo con tus tarjetas',
        discountPercent: 0,
        maxCap: null,
        estimatedSavings: 0,
        finalTotal: Number(baseTotal.toFixed(2)),
        channel: '-',
      };
    }

    // Elegir la mejor promo del día para el usuario
    const bestRule = matchingRules.sort((a, b) => b.discountPercent - a.discountPercent)[0];
    const rawDiscount = (subtotalProducts * bestRule.discountPercent) / 100;
    const estimatedSavings = Number(
      (bestRule.maxCap !== null ? Math.min(rawDiscount, bestRule.maxCap) : rawDiscount).toFixed(2)
    );
    const finalTotal = Number(Math.max(0, baseTotal - estimatedSavings).toFixed(2));

    return {
      dayOfWeek: bestRule.dayOfWeek,
      dayName: bestRule.dayName,
      paymentMethod: bestRule.paymentMethod,
      discountPercent: bestRule.discountPercent,
      maxCap: bestRule.maxCap,
      estimatedSavings,
      finalTotal,
      channel: bestRule.channel,
    };
  });

  const sortedBySavings = [...byDay].sort((a, b) => b.estimatedSavings - a.estimatedSavings);
  const bestDay = sortedBySavings[0]?.estimatedSavings > 0 ? sortedBySavings[0] : null;

  return { bestDay, byDay, filteredByUserBanks };
}

export interface SupermarketBankPromosGroup {
  supermarketCode: string;
  supermarketName: string;
  promos: PaymentPromoRule[];
}

const SUPERMARKET_NAMES: Record<string, string> = {
  COTO: 'Coto Digital',
  DIA: 'Supermercados Día',
  CARREFOUR: 'Carrefour',
  VEA: 'Vea',
};

export function getAllBankPromosGrouped(options: {
  query?: string;
  supermarketCode?: string;
} = {}): SupermarketBankPromosGroup[] {
  const q = (options.query || '').trim().toLowerCase();
  const smFilter = options.supermarketCode ? options.supermarketCode.toUpperCase() : '';
  const codes: Array<'COTO' | 'DIA' | 'CARREFOUR' | 'VEA'> = smFilter
    ? (['COTO', 'DIA', 'CARREFOUR', 'VEA'].filter((c) => c === smFilter) as Array<
        'COTO' | 'DIA' | 'CARREFOUR' | 'VEA'
      >)
    : ['COTO', 'DIA', 'CARREFOUR', 'VEA'];

  return codes.map((code) => {
    const promos = PROMO_RULES.filter((r) => {
      if (r.supermarketCode !== code) return false;
      if (!q) return true;
      const haystack = `${r.dayName} ${r.paymentMethod} ${r.channel} ${r.bankCodes.join(' ')} ${SUPERMARKET_NAMES[code]}`.toLowerCase();
      return haystack.includes(q);
    }).sort((a, b) => WEEK_ORDER.indexOf(a.dayOfWeek) - WEEK_ORDER.indexOf(b.dayOfWeek));

    return {
      supermarketCode: code,
      supermarketName: SUPERMARKET_NAMES[code],
      promos,
    };
  });
}
