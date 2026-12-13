import type { IncomingMessage, ServerResponse } from 'node:http';
import serverlessHandler from '../src/serverless';

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  const requestUrl = new URL(request.url ?? '/', 'http://localhost');
  const originalPath = requestUrl.searchParams.get('__vercel_path');

  if (
    originalPath?.startsWith('/api/') &&
    !originalPath.includes('?') &&
    !originalPath.includes('#')
  ) {
    requestUrl.searchParams.delete('__vercel_path');
    request.url = `${originalPath}${requestUrl.search}`;
  }

  await serverlessHandler(request, response);
}
