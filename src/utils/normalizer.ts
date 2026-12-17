export type BaseUnit = 'g' | 'ml' | 'un';

export interface ParsedProductInfo {
  raw: string;
  normalized: string;
  tokens: string[];
  unitType: BaseUnit | null;
  unitValue: number | null;
  packCount: number;
  variants: Set<string>;
}

const VARIANT_GROUPS: Array<{ tag: string; patterns: RegExp[] }> = [
  { tag: 'entera', patterns: [/\benter[ao]s?\b/] },
  { tag: 'descremada', patterns: [/\bdescremad[ao]s?\b/, /\b0%\b/, /\bsemi\s*descremad[ao]s?\b/] },
  { tag: 'sin_lactosa', patterns: [/\bsin\s+lactosa\b/, /\bdeslactosad[ao]\b/] },
  { tag: 'light_zero', patterns: [/\blight\b/, /\bzero\b/, /\bsin\s+azucar(?:es)?\b/, /\bdiet\b/, /\bsabor\s+liviano\b/] },
  { tag: 'sin_tacc', patterns: [/\bsin\s+tacc\b/, /\bgluten\s*free\b/] },
  { tag: 'integral', patterns: [/\bintegral(?:es)?\b/] },
  { tag: 'girasol', patterns: [/\bgirasol\b/] },
  { tag: 'oliva', patterns: [/\boliva\b/] },
  { tag: 'maiz', patterns: [/\bmaiz\b/] },
  { tag: 'mezcla', patterns: [/\bmezcla\b/] },
  { tag: 'parboil', patterns: [/\bparboil(?:ed)?\b/] },
  { tag: 'largo_fino', patterns: [/\blargo\s*fino\b/] },
  { tag: 'doble_carolina', patterns: [/\bdoble\s*carolina\b/] },
  { tag: 'suave', patterns: [/\bsuave\b/] },
  { tag: 'con_palo', patterns: [/\bcon\s+palo\b/] },
  { tag: 'sin_palo', patterns: [/\bsin\s+palo\b/, /\bdespalada\b/] },
];

// Pares mutuamente excluyentes: si el query pide uno y el candidato tiene el opuesto, se descarta
const CONFLICTING_PAIRS: Array<[string, string]> = [
  ['entera', 'descremada'],
  ['girasol', 'oliva'],
  ['girasol', 'maiz'],
  ['girasol', 'mezcla'],
  ['oliva', 'maiz'],
  ['parboil', 'largo_fino'],
  ['parboil', 'doble_carolina'],
  ['con_palo', 'sin_palo'],
];

const STOPWORDS = new Set([
  'de', 'del', 'la', 'el', 'los', 'las', 'en', 'con', 'sin', 'por', 'para', 'y', 'a', 'un', 'una',
  'x', 'pack', 'bolsa', 'sachet', 'botella', 'caja', 'lata', 'paquete', 'doypack', 'pet', 'uht', 'uth',
]);

export function normalizeText(input: string): string {
  return input
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\bcoca[\s-]*cola\b/g, 'coca cola')
    .replace(/[,;()[\]-]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function expandArgentineQuery(query: string): string {
  let q = query
    .trim()
    .replace(/\bsche?ne?ider\b/gi, 'Schneider')
    .replace(/\bheinec?ken\b/gi, 'Heineken')
    .replace(/\bserenis+ima\b/gi, 'Serenisima')
    .replace(/\btraviat+a\b/gi, 'Traviata')
    .replace(/\bchocolin+as\b/gi, 'Chocolinas');

  if (/\bcoca\b/i.test(q) && !/\bcoca[\s-]*cola\b/i.test(q)) {
    q = q.replace(/\bcoca\b/gi, 'Coca Cola');
  }
  if (/\byerba\b/i.test(q) && !/\bmate\b/i.test(q)) {
    q = q.replace(/\byerba\b/gi, 'Yerba Mate');
  }
  if (/\bserenisima\b/i.test(q) && !/\bla\s+serenisima\b/i.test(q)) {
    q = q.replace(/\bserenisima\b/gi, 'La Serenisima');
  }
  return q;
}

export function stripUnitTermsForSearch(query: string): string {
  const cleaned = query
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/(\d),(\d)/g, '$1.$2')
    .replace(/\b\d+(?:[.,]\d+)?\s*(?:litros?|lts?|lt|l|mililitros?|ml|cc|kilogramos?|kilos?|kgs?|kg|gramos?|grms?|grm|grs?|gr|g|unidades?|un)\b/g, ' ')
    .replace(/\b(?:litros?|lts?|lt|mililitros?|ml|cc|kilogramos?|kilos?|kgs?|kg|gramos?|grms?|grm|grs?|gr|unidades?|de|del|la|el)\b/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  return cleaned.length >= 2 ? cleaned : query.trim();
}

export function parseProductQuery(raw: string): ParsedProductInfo {
  const normalized = normalizeText(raw);

  // Detectar pack (ej: "x6", "x 6", "6 un", "pack 4")
  let packCount = 1;
  const packMatch = normalized.match(/\b(?:x\s*(\d{1,2})|(\d{1,2})\s*(?:un|u|unidades|rollos))\b/);
  if (packMatch) {
    const n = Number(packMatch[1] || packMatch[2]);
    if (n > 1 && n <= 48) packCount = n;
  }

  // Detectar peso/volumen: L/lt/litro, ml/cc, kg/kilo, g/gr
  let unitType: BaseUnit | null = null;
  let unitValue: number | null = null;

  const qtyMatch = normalized.match(
    /(\d+(?:[.,]\d+)?)\s*(litros?|lts?|lt|l|mililitros?|ml|cc|kilogramos?|kilos?|kgs?|kg|gramos?|grms?|grm|grs?|gr|g|unidades?|un)\b/
  );

  if (qtyMatch) {
    const num = Number(qtyMatch[1].replace(',', '.'));
    const unit = qtyMatch[2];
    if (!Number.isNaN(num) && num > 0) {
      if (/^(litros?|lts?|lt|l)$/.test(unit)) {
        unitType = 'ml';
        unitValue = Math.round(num * 1000);
      } else if (/^(mililitros?|ml|cc)$/.test(unit)) {
        unitType = 'ml';
        unitValue = Math.round(num);
      } else if (/^(kilogramos?|kilos?|kgs?|kg)$/.test(unit)) {
        unitType = 'g';
        unitValue = Math.round(num * 1000);
      } else if (/^(gramos?|grms?|grm|grs?|gr|g)$/.test(unit)) {
        unitType = 'g';
        unitValue = Math.round(num);
      } else if (/^(unidades?|un)$/.test(unit)) {
        unitType = 'un';
        unitValue = Math.round(num);
      }
    }
  }

  const variants = new Set<string>();
  for (const grp of VARIANT_GROUPS) {
    if (grp.patterns.some((p) => p.test(normalized))) {
      variants.add(grp.tag);
    }
  }

  const tokens = normalized
    .replace(/\d+(?:[.,]\d+)?\s*(?:litros?|lts?|lt|l|mililitros?|ml|cc|kilogramos?|kilos?|kgs?|kg|gramos?|grs?|gr|g|unidades?|un)\b/g, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z0-9]/g, ''))
    .filter((t) => t.length >= 2 && !STOPWORDS.has(t));

  return {
    raw,
    normalized,
    tokens,
    unitType,
    unitValue,
    packCount,
    variants,
  };
}

export function areVariantsCompatible(
  query: ParsedProductInfo,
  candidate: ParsedProductInfo,
  options: { ignoreSize?: boolean } = {}
): boolean {
  for (const [a, b] of CONFLICTING_PAIRS) {
    if ((query.variants.has(a) && candidate.variants.has(b)) || (query.variants.has(b) && candidate.variants.has(a))) {
      return false;
    }
  }

  // Si el usuario especificó explícitamente light/zero o sin_lactosa o sin_tacc, exigirlo o evitar opuestos
  if (query.variants.has('light_zero') && !candidate.variants.has('light_zero')) return false;
  if (!query.variants.has('light_zero') && candidate.variants.has('light_zero')) return false;
  if (query.variants.has('sin_lactosa') && !candidate.variants.has('sin_lactosa')) return false;
  if (!query.variants.has('sin_lactosa') && candidate.variants.has('sin_lactosa')) return false;

  // Regla de tamaño y tipo de unidad: no mezclar litros con gramos ni tamaños muy distintos (+-25%)
  if (query.unitType && candidate.unitType) {
    if (query.unitType !== candidate.unitType) {
      return false;
    }
    if (!options.ignoreSize && query.unitValue && candidate.unitValue) {
      const ratio = candidate.unitValue / query.unitValue;
      if (ratio < 0.75 || ratio > 1.25) {
        return false;
      }
    }
  }

  return true;
}

export function computeLexicalScore(query: ParsedProductInfo, candidate: ParsedProductInfo): number {
  if (query.tokens.length === 0 || candidate.tokens.length === 0) return 0;

  const candSet = new Set(candidate.tokens);
  let matched = 0;
  for (const t of query.tokens) {
    if (candSet.has(t)) {
      matched += 1;
    } else if (candidate.tokens.some((ct) => ct.startsWith(t) || t.startsWith(ct))) {
      matched += 0.6;
    }
  }

  const recall = matched / query.tokens.length;
  const precision = matched / candidate.tokens.length;
  let score = recall * 0.75 + precision * 0.25;

  // Bonus por coincidencia exacta de unidad y tamaño
  if (query.unitType && candidate.unitType === query.unitType && query.unitValue && candidate.unitValue) {
    const diffRatio = Math.abs(candidate.unitValue - query.unitValue) / query.unitValue;
    if (diffRatio <= 0.05) score += 0.15;
    else if (diffRatio <= 0.15) score += 0.05;
  }

  return Math.min(1, Number(score.toFixed(4)));
}

const FIRST_BRANDS = [
  'la serenisima',
  'serenisima',
  'sancor',
  'ilolay',
  'tregar',
  'milkaut',
  'molinos ala',
  'ala',
  'gallo',
  'dos hermanos',
  'lucchetti',
  'matarazzo',
  'don vicente',
  'knorr',
  'cocinero',
  'natura',
  'canuelas',
  'pureza',
  'chacabuco',
  'blancaflor',
  'ledesma',
  'chango',
  'taragui',
  'playadito',
  'rosamonte',
  'amanda',
  'mananita',
  'cruz de malta',
  'cbse',
  'magistral',
  'cif',
  'skip',
  'ariel',
  'drive',
  'higienol',
  'elite',
  'scott',
  'campanita',
  'ayudin',
  'poett',
  'lysoform',
  'coca cola',
  'coca-cola',
  'pepsi',
  'villavicencio',
  'eco de los andes',
  'quilmes',
  'hellmanns',
  'danica',
  'arcor',
  'bagley',
  'terrabusi',
  'oreo',
  'quaker',
  'nescafe',
  'la virginia',
  'paty',
  'swift',
  'paladini',
];

const STORE_OWN_BRANDS = ['coto', 'dia', 'ciudad del lago', 'bulnez', 'carrefour', 'vea', 'cuisine & co', 'waltmart'];

export function normalizeBrandName(brand: string | null | undefined): string {
  if (!brand) return '';
  return normalizeText(brand)
    .replace(/\b(s\.a\.|sa|srl)\b/g, '')
    .trim();
}

export function isFirstBrandProduct(brand: string | null | undefined, rawName: string): boolean {
  const normBrand = normalizeBrandName(brand);
  const normName = normalizeText(rawName);

  if (STORE_OWN_BRANDS.some((sb) => normBrand === sb || normName.includes(` ${sb} `))) {
    return false;
  }

  return FIRST_BRANDS.some((fb) => normBrand.includes(fb) || normName.includes(fb));
}

