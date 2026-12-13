import type { IncomingMessage, ServerResponse } from 'node:http';
import { createApplication } from './main';

let application: ReturnType<typeof createApplication> | undefined;

export default async function handler(
  request: IncomingMessage,
  response: ServerResponse,
): Promise<void> {
  application ??= createApplication();
  const app = await application;
  app.getHttpAdapter().getInstance()(request, response);
}
