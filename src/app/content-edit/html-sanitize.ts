/**
 * The page-body sanitizer for the visual editor: parses with DOMParser (which never runs
 * scripts), keeps only an allowlist of tags and, for links, a safe href, and drops everything
 * else (attributes, styles, scripts, images, event handlers). Disallowed wrappers are unwrapped
 * so their text survives; script/style/iframe/object content is removed entirely.
 *
 * It is the first line of defence. The shell still shows every page in a fully sandboxed iframe,
 * and the BFF enforces size and shape.
 */
const KEEP = new Set(['p', 'br', 'h1', 'h2', 'h3', 'strong', 'em', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'a']);
const RENAME: Record<string, string> = { b: 'strong', i: 'em', h4: 'h3', h5: 'h3', h6: 'h3', div: 'p' };
const DROP = new Set(['script', 'style', 'iframe', 'object', 'embed', 'noscript', 'template', 'svg', 'math', 'link', 'meta', 'form', 'textarea', 'select', 'button', 'input']);
const SAFE_URL = /^(https?:\/\/|mailto:|\/|\.\/|\.\.\/|#)/i;

function clean(node: Node, into: Node, doc: Document): void {
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === Node.TEXT_NODE) {
      into.appendChild(doc.createTextNode(child.textContent ?? ''));
      continue;
    }
    if (child.nodeType !== Node.ELEMENT_NODE) continue;
    const el = child as Element;
    let tag = el.tagName.toLowerCase();
    if (DROP.has(tag)) continue;
    tag = RENAME[tag] ?? tag;
    if (!KEEP.has(tag)) {
      clean(el, into, doc); // unwrap: keep the words
      continue;
    }
    const out = doc.createElement(tag);
    if (tag === 'a') {
      const href = (el.getAttribute('href') ?? '').trim();
      if (!SAFE_URL.test(href)) {
        clean(el, into, doc);
        continue;
      }
      out.setAttribute('href', href);
      out.setAttribute('rel', 'noopener noreferrer');
    }
    if (tag !== 'br' && tag !== 'hr') clean(el, out, doc);
    into.appendChild(out);
  }
}

export function sanitizeHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${html ?? ''}</body>`, 'text/html');
  const holder = doc.createElement('div');
  clean(doc.body, holder, doc);
  return holder.innerHTML;
}

/** The sanitized HTML as Markdown (the same subset markdown-lite.ts reads), so the editor's
 *  modes round-trip. Anything outside the subset has already been removed by sanitizeHtml. */
export function htmlToMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(`<body>${sanitizeHtml(html)}</body>`, 'text/html');
  const inl = (n: Node): string =>
    Array.from(n.childNodes).map((c) => {
      if (c.nodeType === Node.TEXT_NODE) return (c.textContent ?? '').replace(/([*`\[\]])/g, '\\$1').replace(/\s+/g, ' ');
      const e = c as Element;
      const t = e.tagName.toLowerCase();
      if (t === 'strong') return `**${inl(e)}**`;
      if (t === 'em') return `*${inl(e)}*`;
      if (t === 'code') return '`' + (e.textContent ?? '') + '`';
      if (t === 'br') return '\n';
      if (t === 'a') return `[${inl(e)}](${e.getAttribute('href')})`;
      return inl(e);
    }).join('');
  const block = (n: Node): string[] => {
    const out: string[] = [];
    for (const c of Array.from(n.childNodes)) {
      if (c.nodeType === Node.TEXT_NODE) {
        const t = (c.textContent ?? '').trim();
        if (t) out.push(t);
        continue;
      }
      const e = c as Element;
      const t = e.tagName.toLowerCase();
      if (/^h[1-3]$/.test(t)) out.push('#'.repeat(Number(t[1])) + ' ' + inl(e).trim());
      else if (t === 'p') out.push(inl(e).trim());
      else if (t === 'ul') out.push(Array.from(e.children).map((li) => '- ' + inl(li).trim()).join('\n'));
      else if (t === 'ol') out.push(Array.from(e.children).map((li, k) => `${k + 1}. ` + inl(li).trim()).join('\n'));
      else if (t === 'blockquote') out.push(block(e).join('\n\n').split('\n').map((l) => '> ' + l).join('\n'));
      else if (t === 'pre') out.push('```\n' + (e.textContent ?? '') + '\n```');
      else if (t === 'hr') out.push('---');
      else out.push(inl(e).trim());
    }
    return out.filter((s) => s !== '');
  };
  return block(doc.body).join('\n\n');
}
