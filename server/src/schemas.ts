import { z } from 'zod';
import { LIMITS } from '@shared/constants';

// Raw length caps are generous (sanitizeText trims to the real limit); they stop huge payloads early.
const str = (max: number) => z.string().max(max * 4);

const settingsPatch = z
  .object({
    maxPlayers: z.number().int(),
    roundsPerPlayer: z.number().int(),
    roundSeconds: z.number().int(),
    setterSeconds: z.number().int(),
    questionMode: z.enum(['yesno', 'open', 'both']),
    endRule: z.enum(['all_correct', 'first_correct']),
    maxGuesses: z.number().int(),
  })
  .partial()
  .strict();

export const schemas = {
  'room:create': z.object({
    name: str(LIMITS.nameMax),
    avatar: z.string().max(32),
    profileId: z.string().uuid().optional(),
    settings: settingsPatch.optional(),
  }),
  'room:join': z.object({
    code: z.string().min(1).max(12),
    name: str(LIMITS.nameMax),
    avatar: z.string().max(32),
    profileId: z.string().uuid().optional(),
  }),
  'player:reconnect': z.object({
    code: z.string().min(1).max(12),
    playerId: z.string().uuid(),
    token: z.string().min(16).max(128),
  }),
  'room:leave': z.object({}).passthrough(),
  'room:settings': settingsPatch,
  'player:profile': z.object({ name: str(LIMITS.nameMax).optional(), avatar: z.string().max(32).optional() }),
  'player:ready': z.object({ ready: z.boolean() }),
  'game:start': z.object({}).passthrough(),
  'answer:submit': z.object({
    answer: str(LIMITS.answerMax),
    category: z.string().max(32).optional(), // validated by the engine (friendly error)
    alternatives: z.array(str(LIMITS.answerMax)).max(LIMITS.alternativesMax * 2).optional(),
  }),
  'question:submit': z.object({ kind: z.enum(['yesno', 'open']), text: str(LIMITS.questionMax) }),
  'question:reply': z.object({
    questionId: z.string().uuid(),
    yesno: z.enum(['yes', 'no', 'unsure']).optional(),
    text: str(LIMITS.replyMax).optional(),
  }),
  'guess:submit': z.object({ text: str(LIMITS.guessMax) }),
  'round:next': z.object({}).passthrough(),
  'game:restart': z.object({}).passthrough(),
} as const;

export type EventName = keyof typeof schemas;
export type Payload<E extends EventName> = z.infer<(typeof schemas)[E]>;
