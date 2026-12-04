export function verifyRelay(request: Request, expected: {
  sourceApp: string; targetApp: string; targetOrigin: string;
}, environment?: Record<string, string | undefined>): true;
export function relayToken(binding: {
  sourceApp: string; sourceOrigin: string; targetOrigin: string; path: string;
}, environment?: Record<string, string | undefined>): string;
