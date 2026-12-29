import Anthropic from '@anthropic-ai/sdk';
import type { MealReaderPort, SeenFood } from '@x-nurse/application';
import { BackendError } from '@x-nurse/domain';
import type { HttpFetch } from './photo-reader-client';
import SeenFoods from './seen-foods';

/** Reads a meal photo with Claude (decision 0033). The photo goes alone (021/FR-014). */
export default class ClaudeMealReader implements MealReaderPort {
  static readonly model = 'claude-haiku-5-5';

  static readonly timeoutMs = 15_000;

  readonly #client: Anthropic;

  constructor(
    fetchImpl: HttpFetch,
    endpoint: string,
    key: string,
    timeoutMs = ClaudeMealReader.timeoutMs,
  ) {
    this.#client = new Anthropic({
      apiKey: key,
      // Only the key of this reader counts, never a token left in the environment.
      authToken: null,
      baseURL: endpoint,
      fetch: (url, init) => fetchImpl(String(url), init ?? {}),
      timeout: timeoutMs,
      // The member is waiting, and the free reader is the second try.
      maxRetries: 0,
      // The debug log of the SDK prints the body, and the photo is never logged.
      logLevel: 'off',
    });
  }

  async read(jpeg: Buffer): Promise<readonly SeenFood[]> {
    const answer = await this.#client.messages.create({
      model: ClaudeMealReader.model,
      max_tokens: 4_000,
      output_config: {
        effort: 'low',
        format: { type: 'json_schema', schema: SeenFoods.schema },
      },
      messages: [{
        role: 'user',
        content: [
          {
            type: 'image',
            source: { type: 'base64', media_type: 'image/jpeg', data: jpeg.toString('base64') },
          },
          { type: 'text', text: SeenFoods.instruction },
        ],
      }],
    });
    if (answer.stop_reason !== 'end_turn') {
      throw new BackendError('dependency', 'meal_reader.stopped', `meal reader stopped with ${answer.stop_reason}`);
    }
    return SeenFoods.parse(answer.content
      .map((block) => (block.type === 'text' ? block.text : '')).join(''));
  }
}
