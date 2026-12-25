import type { RedisCommand } from '../../server/redis.js';
import { FakeRedisCore } from './fakeRedisCore.js';

/**
 * Upstash REST simulado para pruebas del handler: mantiene ZSET, HASH, STRING
 * y responde a `/` (comando suelto) y `/pipeline` (array de comandos). La
 * semántica de los comandos vive en `FakeRedisCore`.
 */
export class FakeUpstash {
  private readonly core = new FakeRedisCore();
  readonly hashes = this.core.hashes;
  readonly zsets = this.core.zsets;
  readonly strings = this.core.strings;
  readonly ttls = this.core.ttls;

  reset(): void {
    this.core.reset();
  }

  /** Función compatible con `fetch` para inyectar en `vi.stubGlobal`. */
  readonly fetch = async (input: RequestInfo | URL, init?: RequestInit): Promise<Response> => {
    const url = String(input);
    const body = typeof init?.body === 'string' ? JSON.parse(init.body) : init?.body;
    const isPipeline = url.endsWith('/pipeline');
    const commands = (isPipeline ? body : [body]) as RedisCommand[];
    const replies = commands.map((command) => {
      const parts = command.map(String);
      try {
        return { result: this.core.exec(parts[0] ?? '', parts.slice(1)) };
      } catch (error) {
        return { error: error instanceof Error ? error.message : String(error) };
      }
    });
    return new Response(JSON.stringify(isPipeline ? replies : replies[0]), {
      status: 200,
      headers: { 'Content-Type': 'application/json' }
    });
  };
}
