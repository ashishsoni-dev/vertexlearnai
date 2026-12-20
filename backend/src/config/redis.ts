import { createClient } from 'redis';
import { env } from './env.js';

/** Make a real Redis PING for the readiness endpoint, then close the short-lived client. */
export async function checkRedisConnection(connectionString = env.REDIS_URL): Promise<void> {
  const client = createClient({
    url: connectionString,
    socket: {
      connectTimeout: 2_000,
      reconnectStrategy: false,
    },
  });

  // A listener is required by node-redis so connection errors do not become unhandled events.
  client.on('error', () => undefined);

  try {
    await client.connect();
    const response = await client.ping();

    if (response !== 'PONG') {
      throw new Error('Redis did not return PONG');
    }
  } finally {
    // destroy() also cleans up a socket after a failed connection attempt.
    client.destroy();
  }
}
