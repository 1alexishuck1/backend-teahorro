import crypto from 'crypto';
import Groq from 'groq-sdk';
import { env } from '../config/env';
import { prisma } from '../config/prisma';
import {
  buildMatchDisambiguationPrompt,
  MatchCandidateForAi,
} from '../prompts/match-disambiguation.prompt';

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
