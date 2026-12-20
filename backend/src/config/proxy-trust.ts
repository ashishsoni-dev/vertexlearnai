import { isIP } from 'node:net';
import { isRailwayRuntime } from './runtime-platform.js';

/**
 * Resolve Express proxy trust for the HTTP API process only.
 * Background workers do not accept inbound HTTP requests and do not call this.
 * Railway's public edge supplies X-Real-IP, so Express proxy trust stays disabled there.
 */
export function loadProxyTrust(source: NodeJS.ProcessEnv): string | boolean {
  const production = source.NODE_ENV === 'production';

  if (production && isRailwayRuntime(source)) {
    if (source.TRUST_PROXY?.trim()) {
      throw new Error(
        'Invalid proxy trust configuration: TRUST_PROXY must be unset on Railway; Express proxy trust is disabled and client IPs are read from the Railway edge X-Real-IP header.',
      );
    }
    return false;
  }

  const configured = source.TRUST_PROXY;
  const trustProxy = configured === undefined
    ? (production ? '' : 'loopback')
    : configured.trim();

  if (production) {
    if (isIP(trustProxy) === 0) {
      throw new Error(
        'Invalid proxy trust configuration: TRUST_PROXY must be exactly one immediate proxy peer IP address; CIDR ranges, lists, hop counts and named aliases are not allowed in production.',
      );
    }
    return trustProxy;
  }

  if (trustProxy !== 'loopback') {
    throw new Error(
      'Invalid proxy trust configuration: TRUST_PROXY must be exactly loopback in development/test; named aliases and other values are not allowed.',
    );
  }

  return trustProxy;
}
