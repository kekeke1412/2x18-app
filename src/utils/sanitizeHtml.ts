import katex from 'katex';
import 'katex/dist/katex.min.css';

let domPurifyPromise: Promise<any> | null = null;

function loadDOMPurify() {
  domPurifyPromise ??= import('dompurify').then(mod => mod.default ?? mod);
  return domPurifyPromise;
}

const DEFAULT_ALLOWED_ELEMENTS = [
  'span',
  'p',
  'b',
  'i',
  'strong',
  'em',
  'code',
  'br',
  'ul',
  'ol',
  'li',
];

// SEC-11: Default HTML sanitizer NEVER allows arbitrary inline `style` attributes.
const DEFAULT_ALLOWED_ATTRIBUTES = ['class'];

const MATH_ALLOWED_ELEMENTS = [
  'span',
  'math',
  'semantics',
  'mrow',
  'mi',
  'mo',
  'mn',
  'msup',
  'msub',
  'msubsup',
  'mfrac',
  'msqrt',
  'mroot',
  'mtable',
  'mtr',
  'mtd',
  'mtext',
  'mspace',
  'mover',
  'munder',
  'munderover',
  'annotation',
  'svg',
  'path',
  'line',
  'g',
  'p',
  'b',
  'i',
  'strong',
  'em',
  'code',
];

const MATH_ALLOWED_ATTRIBUTES = [
  'class',
  'style',
  'xmlns',
  'display',
  'encoding',
  'viewBox',
  'd',
  'width',
  'height',
  'preserveAspectRatio',
];

// Strict KaTeX-safe CSS property allowlist (blocks position:fixed, z-index, inset, url(), expression(), background-image)
const KATEX_SAFE_CSS_PROPERTIES = new Set([
  'height',
  'width',
  'min-width',
  'max-width',
  'top',
  'bottom',
  'left',
  'right',
  'margin',
  'margin-top',
  'margin-right',
  'margin-bottom',
  'margin-left',
  'padding',
  'padding-top',
  'padding-right',
  'padding-bottom',
  'padding-left',
  'border',
  'border-top',
  'border-right',
  'border-bottom',
  'border-left',
  'border-width',
  'border-top-width',
  'border-bottom-width',
  'border-color',
  'border-style',
  'vertical-align',
  'font-size',
  'color',
  'background-color',
  'display',
  'position',
  'opacity',
  'line-height',
  'text-align',
  'transform',
]);

const UNSAFE_CSS_VALUE_PATTERN = /url\s*\(|expression\s*\(|javascript:|@import|behavior\s*:|-moz-binding|\\/i;
const SAFE_POSITION_VALUES = new Set(['relative', 'absolute', 'static']);

export function sanitizeMathStyle(styleAttr: string): string {
  if (!styleAttr || typeof styleAttr !== 'string') return '';
  const kept: string[] = [];
  for (const decl of styleAttr.split(';')) {
    const colonIdx = decl.indexOf(':');
    if (colonIdx <= 0) continue;
    const prop = decl.slice(0, colonIdx).trim().toLowerCase();
    const rawVal = decl.slice(colonIdx + 1).trim();
    if (!prop || !rawVal) continue;
    if (!KATEX_SAFE_CSS_PROPERTIES.has(prop)) continue;
    if (UNSAFE_CSS_VALUE_PATTERN.test(rawVal)) continue;
    if (prop === 'position' && !SAFE_POSITION_VALUES.has(rawVal.toLowerCase())) continue;
    kept.push(`${prop}:${rawVal}`);
  }
  return kept.join(';');
}

/**
 * Sanitizes and inserts general untrusted HTML (NO inline `style` allowed by default — SEC-11).
 */
export async function safeSetHTML(
  el: HTMLElement | null,
  html: string,
  customElements = DEFAULT_ALLOWED_ELEMENTS,
  customAttributes = DEFAULT_ALLOWED_ATTRIBUTES
) {
  if (!el) return;

  if (typeof Element !== 'undefined' && 'setHTML' in Element.prototype) {
    try {
      (el as any).setHTML(html, {
        sanitizer: { elements: customElements, attributes: customAttributes },
      });
      return;
    } catch {
      // Fall through to DOMPurify if custom sanitizer config is rejected
    }
  }

  const DOMPurify = await loadDOMPurify();
  el.innerHTML = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...customElements, '#text'],
    ALLOWED_ATTR: customAttributes,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false,
  });
}

/**
 * Dedicated sanitizer for KaTeX math HTML: allows KaTeX structural tags/SVG and filters
 * every inline `style` attribute through a strict KaTeX-only CSS property allowlist (SEC-11).
 */
export async function safeSetMathHTML(el: HTMLElement | null, html: string) {
  if (!el) return;
  const DOMPurify = await loadDOMPurify();
  const cleanHtml = DOMPurify.sanitize(html, {
    ALLOWED_TAGS: [...MATH_ALLOWED_ELEMENTS, '#text'],
    ALLOWED_ATTR: MATH_ALLOWED_ATTRIBUTES,
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
    KEEP_CONTENT: false,
  });

  if (typeof document !== 'undefined') {
    const template = document.createElement('template');
    template.innerHTML = cleanHtml;
    template.content.querySelectorAll('[style]').forEach((node) => {
      const filtered = sanitizeMathStyle(node.getAttribute('style') || '');
      if (filtered) {
        node.setAttribute('style', filtered);
      } else {
        node.removeAttribute('style');
      }
    });
    el.replaceChildren(template.content.cloneNode(true));
  } else {
    el.innerHTML = cleanHtml;
  }
}

export function renderLatexString(latex: string, displayMode = false): string {
  try {
    return katex.renderToString(latex.trim(), {
      displayMode,
      throwOnError: false,
      strict: 'ignore',
      output: 'htmlAndMathml',
    });
  } catch {
    return latex;
  }
}

// ── Accessible Copy Button Helper (copy-button guide) ──────────────────────
const copyTimers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();
let lastAnnouncedCopyMessage = '';

function legacyCopy(text: string): boolean {
  if (typeof document === 'undefined') return false;
  const previousFocus = document.activeElement as HTMLElement | null;
  const field = Object.assign(document.createElement('textarea'), { value: text });
  field.setAttribute('readonly', '');
  field.style.cssText = 'position:fixed;inset-block-start:0;opacity:0';
  document.body.append(field);
  field.select();
  try {
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    field.remove();
    previousFocus?.focus?.({ preventScroll: true });
  }
}

export function reportCopyStatus(button: HTMLElement, ok: boolean) {
  const tip = button.nextElementSibling as HTMLElement | null;
  const existingTimer = copyTimers.get(button);
  if (existingTimer) clearTimeout(existingTimer);

  button.removeAttribute('data-copied');
  button.removeAttribute('data-failed');

  let message = ok ? 'Đã sao chép' : 'Lỗi sao chép';
  if (message === lastAnnouncedCopyMessage) {
    message += '\u00A0';
  }
  lastAnnouncedCopyMessage = message;

  if (tip) tip.textContent = '';
  void button.offsetWidth;
  button.setAttribute(ok ? 'data-copied' : 'data-failed', '');

  if (tip) {
    requestAnimationFrame(() => {
      tip.textContent = message;
    });
  }

  copyTimers.set(
    button,
    setTimeout(() => {
      button.removeAttribute('data-copied');
      button.removeAttribute('data-failed');
      if (tip) tip.textContent = '';
    }, 2000)
  );
}

export async function performAccessibleCopy(button: HTMLElement, text: string): Promise<boolean> {
  const trimmed = text.trim();
  if (!trimmed) return false;
  try {
    await navigator.clipboard.writeText(trimmed);
    reportCopyStatus(button, true);
    return true;
  } catch {
    const ok = legacyCopy(trimmed);
    reportCopyStatus(button, ok);
    return ok;
  }
}
