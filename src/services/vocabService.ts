// src/services/vocabService.ts
import { callAI, safeJson } from './aiService';

/**
 * Suggest definitions, pronunciation, part of speech and examples for a list of words.
 * Uses server-controlled `taskType: 'vocab_suggest'` (SEC-04) and structured object schema `{"items":[...]}`.
 * @param {string[]} words
 */
export const suggestDefinitions = async (words: string[], source = '') => {
  if (!words || words.length === 0) return [];

  const exampleGuidance = source
    ? `Use or adapt authentic example sentences from the book/source: "${source}".`
    : `Topic: Electronics, Semiconductors, IC Design, or Physics. Level: IELTS Band 6.0 academic style.`;

  const user = `Words: ${words.join(', ')}
Requirements:
- Provide IPA, Type (n, v, adj, adv, phr v, idiom, collocation), Level (A1-C2), Concise Vietnamese Definition (max 3-5 words), Example Sentence (under 12 words), and Vietnamese translation (exampleVi).
- Example context: ${exampleGuidance}`;

  const text = await callAI('vocab_suggest', user, { temperature: 0.5 });
  const result = safeJson(text, null);
  const list = Array.isArray(result)
    ? result
    : Array.isArray(result?.items)
      ? result.items
      : Array.isArray(result?.words)
        ? result.words
        : null;
  if (!list) {
    throw new Error('AI trả về định dạng từ vựng không hợp lệ. Vui lòng thử lại.');
  }
  return list;
};
