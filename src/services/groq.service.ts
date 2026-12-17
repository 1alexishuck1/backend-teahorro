import crypto from 'crypto';
import Groq from 'groq-sdk';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import {
  buildMatchDisambiguationPrompt,
  MatchCandidateForAi,
} from '../prompts/match-disambiguation.prompt';
import { buildParseVoiceListPrompt } from '../prompts/parse-voice-list.prompt';

let groqClient: Groq | null = null;

function getGroqClient(): Groq | null {
  if (!env.groqApiKey) return null;
  if (!groqClient) {
    groqClient = new Groq({ apiKey: env.groqApiKey });
  }
  return groqClient;
}

function sha256(input: string): string {
  return crypto.createHash('sha256').update(input).digest('hex');
}

const FALLBACK_GROQ_MODEL = 'openai/gpt-oss-20b';

async function callGroqJson<T>(
  system: string,
  user: string,
  maxTokens: number
): Promise<{ data: T; modelUsed: string } | null> {
  const client = getGroqClient();
  if (!client) return null;

  const modelsToTry =
    env.groqModel === FALLBACK_GROQ_MODEL
      ? [env.groqModel]
      : [env.groqModel, FALLBACK_GROQ_MODEL];

  for (const model of modelsToTry) {
    try {
      const completion = await client.chat.completions.create({
        model,
        temperature: 0.1,
        max_tokens: maxTokens,
        response_format: { type: 'json_object' },
        messages: [
          { role: 'system', content: system },
          { role: 'user', content: user },
        ],
      });

      const content = completion.choices[0]?.message?.content;
      if (!content) continue;
      return { data: JSON.parse(content) as T, modelUsed: model };
    } catch (err) {
      console.warn(
        `[Groq ${model}] Error:`,
        err instanceof Error ? err.message : err
      );
    }
  }

  return null;
}

export interface AiMatchResult {
  selectedSku: string | null;
  confidence: number;
  reason: string;
  fromCache: boolean;
}

export async function disambiguateProductWithGroq(
  query: string,
  supermarketName: string,
  candidates: MatchCandidateForAi[]
): Promise<AiMatchResult | null> {
  if (candidates.length === 0) return null;

  const queryHash = sha256(`${supermarketName.toLowerCase()}::${query.toLowerCase().trim()}`);
  const candidatesHash = sha256(candidates.map((c) => `${c.sku}:${c.name}`).join('|'));

  // 1. Revisar caché en PostgreSQL si está disponible
  try {
    const cached = await prisma.aiMatchCache.findUnique({
      where: {
        queryHash_candidatesHash: { queryHash, candidatesHash },
      },
    });
    if (cached) {
      return {
        selectedSku: cached.selectedSku,
        confidence: cached.confidence,
        reason: cached.reason || 'Desde caché IA',
        fromCache: true,
      };
    }
  } catch {
    // Si la BD no está conectada aún (ej. modo degradado), continuar sin caché
  }

  // 2. Llamar a Groq solo si hay API key configurada
  const { system, user } = buildMatchDisambiguationPrompt(query, supermarketName, candidates);
  const res = await callGroqJson<{
    selectedSku?: string | null;
    confidence?: number;
    reason?: string;
  }>(system, user, 220);

  if (!res) return null;

  const selectedSku = res.data.selectedSku ?? null;
  const confidence = typeof res.data.confidence === 'number' ? res.data.confidence : 0.7;
  const reason = res.data.reason || 'Desambiguado por Groq IA';

  try {
    await prisma.aiMatchCache.create({
      data: {
        queryHash,
        candidatesHash,
        selectedSku,
        confidence,
        reason,
        modelUsed: res.modelUsed,
      },
    });
  } catch {
    // Ignorar si falla guardado en caché
  }

  return { selectedSku, confidence, reason, fromCache: false };
}

export interface ParsedVoiceItem {
  query: string;
  quantity: number;
}

const SPOKEN_NUMBERS: Record<string, number> = {
  un: 1,
  uno: 1,
  una: 1,
  dos: 2,
  tres: 3,
  cuatro: 4,
  cinco: 5,
  seis: 6,
  siete: 7,
  ocho: 8,
  nueve: 9,
  diez: 10,
};

function fallbackParseNaturalList(text: string): ParsedVoiceItem[] {
  // Proteger expresiones compuestas con "y" antes de dividir (ej: "litro y medio", "kilo y medio")
  const normalized = text
    .replace(/\b(?:un\s+)?litros?\s+y\s+medio\b/gi, '1.5 litros')
    .replace(/\b(?:un\s+)?kilos?\s+y\s+medio\b/gi, '1.5 kg')
    .replace(/\bmedio\s+litro\b/gi, '500 ml')
    .replace(/\bmedio\s+kilo\b/gi, '500 g')
    .replace(/\bcoca\b(?!\s*cola)/gi, 'Coca-Cola')
    .replace(/\b(?:che|necesito|quiero|comprar|busca|buscame|agrega|agregame|traeme|dame|por favor)\b/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const parts = normalized
    .split(/(?:,|\n|\by\b)/i)
    .map((p) => p.trim())
    .filter((p) => p.length >= 2 && !/^(medio|media|kilos?|litros?)$/i.test(p));

  return parts.map((part) => {
    // Ej: "2 kilos de arroz gallo" -> quantity: 2, query: "arroz gallo 1 kg"
    const weightCountMatch = part.match(
      /^(\d{1,2}|un|uno|una|dos|tres|cuatro|cinco)\s+(kilos?|kgs?|litros?|lts?)\s+(?:de\s+)?(.+)$/i
    );
    if (weightCountMatch) {
      const rawNum = weightCountMatch[1].toLowerCase();
      const qty = SPOKEN_NUMBERS[rawNum] ?? Number(rawNum);
      const unit = /kilo|kg/i.test(weightCountMatch[2]) ? '1 kg' : '1 litro';
      if (!Number.isNaN(qty) && qty >= 1 && qty <= 99) {
        return { query: `${weightCountMatch[3].trim()} ${unit}`, quantity: qty };
      }
    }

    const m = part.match(/^(\d{1,2}|un|uno|una|dos|tres|cuatro|cinco|seis|siete|ocho|nueve|diez)\s+(.+)$/i);
    if (m) {
      const rawNum = m[1].toLowerCase();
      const qty = SPOKEN_NUMBERS[rawNum] ?? Number(rawNum);
      if (!Number.isNaN(qty) && qty >= 1 && qty <= 99) {
        return { query: m[2].replace(/^de\s+/i, '').trim(), quantity: qty };
      }
    }
    return { query: part, quantity: 1 };
  });
}

export async function parseNaturalListWithGroq(
  transcript: string
): Promise<{ items: ParsedVoiceItem[]; usedAi: boolean }> {
  const { system, user } = buildParseVoiceListPrompt(transcript);
  const res = await callGroqJson<{
    items?: Array<{ query?: string; quantity?: number }>;
  }>(system, user, 700);

  if (!res) {
    return { items: fallbackParseNaturalList(transcript), usedAi: false };
  }

  const items = (res.data.items || [])
    .map((i) => ({
      query: String(i.query || '').trim(),
      quantity: Math.min(99, Math.max(1, Math.round(Number(i.quantity) || 1))),
    }))
    .filter((i) => i.query.length >= 2);

  if (items.length === 0) {
    return { items: fallbackParseNaturalList(transcript), usedAi: false };
  }

  return { items, usedAi: true };
}
