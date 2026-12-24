import Anthropic from '@anthropic-ai/sdk';

/** The cheapest current model. Set AI_MODEL to use another one. */
export const DEFAULT_MODEL = 'claude-haiku-5-5';

export const isAiConfigured = (): boolean => Boolean(process.env.ANTHROPIC_API_KEY);

export interface AskInput {
  /** Fixed rules. Never contains text from a job post or a resume. */
  system: string;
  /** The customer's facts. Sent first and cached, because many requests in a row share it. */
  shared: string;
  /** The part that changes: the job or jobs. */
  prompt: string;
  schema: Record<string, unknown>;
  maxTokens: number;
  timeoutMs?: number;
}

/** Asks for JSON that follows a schema. Tests pass a fake one. */
export type Ask = (input: AskInput) => Promise<unknown>;

/** The model refused or gave no usable answer. Trying the same request later will not help much. */
export class AiAnswerError extends Error {}
/** The service itself failed (key, credit, rate limit, network). The work stays in the queue. */
export class AiUnavailableError extends Error {}

export interface AiUsage {
  input: number;
  cached: number;
  output: number;
}

export function createAsk(usage?: AiUsage): Ask {
  const client = new Anthropic({ maxRetries: 1 });
  const model = process.env.AI_MODEL?.trim() || DEFAULT_MODEL;
  return async ({ system, shared, prompt, schema, maxTokens, timeoutMs = 25_000 }) => {
    let res: Anthropic.Message;
    try {
      res = await client.messages.create(
        {
          model,
          max_tokens: maxTokens,
          system,
          // Haiku 4.5 is the one current model that does not accept an effort level
          output_config: { ...(model.includes('haiku-4') ? {} : { effort: 'low' as const }), format: { type: 'json_schema', schema } },
          messages: [{ role: 'user', content: [{ type: 'text', text: shared, cache_control: { type: 'ephemeral' } }, { type: 'text', text: prompt }] }],
        },
        { timeout: timeoutMs },
      );
    } catch (e) {
      if (e instanceof Anthropic.APIError) throw new AiUnavailableError(`AI service error ${e.status ?? ''}`.trim());
      throw e;
    }
    if (usage) {
      usage.input += res.usage.input_tokens + (res.usage.cache_creation_input_tokens ?? 0);
      usage.cached += res.usage.cache_read_input_tokens ?? 0;
      usage.output += res.usage.output_tokens;
    }
    if (res.stop_reason !== 'end_turn') throw new AiAnswerError(`AI gave no answer (${res.stop_reason})`);
    const text = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').at(-1)?.text;
    try {
      return JSON.parse(text ?? '');
    } catch {
      throw new AiAnswerError('AI answer was not readable');
    }
  };
}

/** Puts untrusted text inside a tag it cannot close or imitate. */
export function asData(tag: string, text: string): string {
  return `<${tag}>\n${text.replace(/[<>]/g, ' ')}\n</${tag}>`;
}
