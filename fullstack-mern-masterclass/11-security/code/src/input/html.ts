const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
/** For text inside an element or a quoted attribute. NOT enough inside <script>, a URL or a style. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"']/g, (c) => ENTITIES[c]!);

/** Escapes every inserted value, unless it already is the result of html``. */
export class SafeHtml { readonly text: string; constructor(text: string) { this.text = text; } }
export const html = (parts: TemplateStringsArray, ...values: readonly (string | number | SafeHtml | readonly SafeHtml[])[]): SafeHtml =>
  new SafeHtml(parts.reduce((all, part, i) => {
    const value = values[i - 1]!;
    return all + (value instanceof SafeHtml ? value.text : Array.isArray(value) ? value.map((v: SafeHtml) => v.text).join('') : escapeHtml(String(value))) + part;
  }));

/** For href and src. "javascript:alert(1)" is a valid URL, and escaping does not change it. */
export function safeLink(input: string): string {
  const url = URL.parse(input);
  return url && ['https:', 'http:', 'mailto:'].includes(url.protocol) ? url.href : '#';
}
