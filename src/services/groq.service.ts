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
  const client = getGroqClient();
  if (!client) return null;

  const { system, user } = buildMatchDisambiguationPrompt(query, supermarketName, candidates);

  try {
    const completion = await client.chat.completions.create({
      model: env.groqModel,
      temperature: 0.1,
      max_tokens: 220,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) return null;

    const parsed = JSON.parse(content) as {
      selectedSku?: string | null;
      confidence?: number;
      reason?: string;
    };

    const selectedSku = parsed.selectedSku ?? null;
    const confidence = typeof parsed.confidence === 'number' ? parsed.confidence : 0.7;
    const reason = parsed.reason || 'Desambiguado por Groq IA';

    try {
      await prisma.aiMatchCache.create({
        data: {
          queryHash,
          candidatesHash,
          selectedSku,
          confidence,
          reason,
          modelUsed: env.groqModel,
        },
      });
    } catch {
      // Ignorar si falla guardado en caché
    }

    return { selectedSku, confidence, reason, fromCache: false };
  } catch (err) {
    console.warn('[Groq] Error desambiguando producto:', err instanceof Error ? err.message : err);
    return null;
  }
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
  const client = getGroqClient();
  if (!client) {
    return { items: fallbackParseNaturalList(transcript), usedAi: false };
  }

  const { system, user } = buildParseVoiceListPrompt(transcript);
  try {
    const completion = await client.chat.completions.create({
      model: env.groqModel,
      temperature: 0.1,
      max_tokens: 700,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    });

    const content = completion.choices[0]?.message?.content;
    if (!content) {
      return { items: fallbackParseNaturalList(transcript), usedAi: false };
    }

    const parsed = JSON.parse(content) as {
      items?: Array<{ query?: string; quantity?: number }>;
    };

    const items = (parsed.items || [])
      .map((i) => ({
        query: String(i.query || '').trim(),
        quantity: Math.min(99, Math.max(1, Math.round(Number(i.quantity) || 1))),
      }))
      .filter((i) => i.query.length >= 2);

    if (items.length === 0) {
      return { items: fallbackParseNaturalList(transcript), usedAi: false };
    }

    return { items, usedAi: true };
  } catch (err) {
    console.warn('[Groq] Error parseando lista natural:', err instanceof Error ? err.message : err);
    return { items: fallbackParseNaturalList(transcript), usedAi: false };
  }
}
