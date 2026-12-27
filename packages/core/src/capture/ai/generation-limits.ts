import { findProvider } from './models';

const THINKING_TOKENS = 8192;

interface GenerationLimits {
  maxOutputTokens: number;
  providerOptions?: Record<string, Record<string, string>>;
}

export function generationLimits(provider: string, model: string, answerTokens: number): GenerationLimits {
  const config = findProvider(provider);
  if (!config?.models.some((option) => option.id === model && option.alwaysThinks)) {
    return { maxOutputTokens: answerTokens };
  }
  return {
    maxOutputTokens: answerTokens + THINKING_TOKENS,
    providerOptions:
      config.protocol === 'anthropic' ? { anthropic: { effort: 'low' } } : { openai: { reasoningEffort: 'low' } },
  };
}
