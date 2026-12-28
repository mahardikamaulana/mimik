import { readAiCredentials } from './read-ai-credentials';
import { readAiUse } from './read-ai-use';

export async function describesSteps(): Promise<boolean> {
  const [credentials, use] = await Promise.all([readAiCredentials(), readAiUse()]);
  return credentials !== null && use.steps;
}
