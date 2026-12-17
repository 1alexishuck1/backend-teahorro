export interface MatchCandidateForAi {
  sku: string;
  name: string;
  brand: string | null;
  unitType: string | null;
  unitValue: number | null;
  price: number;
}

export function buildMatchDisambiguationPrompt(
  query: string,
  supermarketName: string,
  candidates: MatchCandidateForAi[]
): { system: string; user: string } {
  const system = `Sos un asistente experto en productos de supermercados de Argentina.
Tu tarea es elegir cuál de los productos candidatos corresponde EXACTAMENTE o es el equivalente más fiel al pedido del usuario.

Reglas estrictas:
1. NO elijas productos con variantes incompatibles (ej: leche entera NO equivale a descremada; aceite de girasol NO equivale a mezcla u oliva; común NO equivale a light/zero/sin TACC).
2. Respetá el volumen/peso/unidades pedidos (ej: 1L / 1000ml vs 500ml NO son equivalentes; tolerancia máxima ~20% solo si no hay exacto).
3. Si ningún candidato es un equivalente válido, devolvé selectedSku: null.
4. Respondé ÚNICAMENTE con un JSON válido con este formato:
{"selectedSku": string | null, "confidence": number, "reason": string}`;

  const user = JSON.stringify({
    supermarket: supermarketName,
    requestedProduct: query,
    candidates,
  });

  return { system, user };
}
