import { settings } from './phone.js';

/** Made-up languages for testing translations. */
const isMadeUp = (language: string) => language.includes('-x-ps');

/** Those the phone knows, each by its own name. */
export async function languages(): Promise<Array<{ value: string; label: string }>> {
  const known = (await import('../../shared/resources/languages.json')).default as Record<string, string>;
  const testing = await settings.get('devtools.pseudolocalization.enabled', false);
  return Object.entries(known)
    .filter(([language]) => testing || !isMadeUp(language))
    .map(([value, label]) => ({ value, label }));
}
