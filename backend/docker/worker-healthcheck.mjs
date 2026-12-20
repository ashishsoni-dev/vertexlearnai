import { createClient } from 'redis';

// Docker runs this probe inside the worker container. It never prints the Redis URL.
try {
  process.kill(1, 0);
} catch {
  process.exit(1);
}

const redisUrl = process.env.REDIS_URL;
if (!redisUrl) process.exit(1);

const client = createClient({
  url: redisUrl,
  socket: {
    connectTimeout: 2_000,
    reconnectStrategy: false,
  },
});

client.on('error', () => {
  // Keep health output free of connection strings and credentials.
});

let healthy = false;
try {
  await client.connect();
  healthy = (await client.ping()) === 'PONG';
} catch {
  // Keep the initial unhealthy state when Redis cannot be reached.
} finally {
  if (client.isOpen) {
    await client.quit().catch(() => undefined);
  }
}

process.exit(healthy ? 0 : 1);
