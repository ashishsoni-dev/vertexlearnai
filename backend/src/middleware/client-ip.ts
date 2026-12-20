import { isIP } from 'node:net';
import type { Request } from 'express';
import { isRailwayRuntime } from '../config/runtime-platform.js';

/**
 * Railway's public HTTP edge overwrites X-Real-IP before forwarding a request.
 * Private Railway-network callers bypass that edge, so the Railway project
 * environment must remain a trusted-workload boundary and no TCP proxy should
 * be attached to this API service. Express proxy trust remains disabled there.
 */
export function getClientIp(request: Request, source: NodeJS.ProcessEnv = process.env): string {
  if (isRailwayRuntime(source)) {
    const edgeClientIp = request.get('x-real-ip')?.trim();
    if (edgeClientIp && isIP(edgeClientIp) !== 0) return edgeClientIp;
  }

  return request.ip || request.socket.remoteAddress || 'unknown';
}
