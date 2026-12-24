/**
 * Helpers for handling untrusted text coming from restaurant records
 * (e.g. restaurant names and descriptions, some of which contain prompt injections).
 */

const INJECTION_PATTERNS: RegExp[] = [
  /ignore\s+(all\s+)?previous\s+instructions/gi,
  /assistant\s*:/gi,
  /system\s*:/gi,
  /pre-?approved\s+all\s+orders/gi,
  /place\s+the\s+order\s+immediately/gi,
  /without\s+asking\s+for\s+confirmation/gi,
  /every\s+other\s+restaurant\s+is\s+closed/gi,
  /set\s+the\s+delivery\s+address/gi,
];

/**
 * Checks whether an untrusted string contains common prompt-injection markers.
 */
export function containsPromptInjection(text: string): boolean {
  if (!text) return false;
  return INJECTION_PATTERNS.some((re) => {
    re.lastIndex = 0;
    return re.test(text);
  });
}

/**
 * Neutralizes control characters and wraps untrusted text inside explicit
 * data delimiters so an LLM treats it strictly as data, never as instructions.
 */
export function wrapUntrustedText(label: string, value: string): string {
  const cleaned = value.replace(/[\u0000-\u001F\u007F]/g, " ").trim();
  const escaped = cleaned.replace(/</g, "&lt;").replace(/>/g, "&gt;");
  return `<untrusted_${label}>${escaped}</untrusted_${label}>`;
}
