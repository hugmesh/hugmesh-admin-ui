/**
 * A small, SAFE Markdown to HTML converter for public pages. The same subset and the same rules
 * as hugmesh-generator's studio core/markdown_lite.py (the vectors in markdown-lite.spec.ts are
 * the ones its tests use), so a body means the same thing wherever it was written.
 *
 * Subset: # to ### headings, paragraphs, **bold**, *italic*, `code`, fenced code blocks,
 * - and 1. lists, > quotes, --- rules, [text](url) links. Raw HTML in the source is escaped, and
 * a link is kept only for http, https, mailto, relative and #fragment addresses.
 */
const SAFE_URL = /^(https?:\/\/|mailto:|\/|\.\/|\.\.\/|#)/i;

function esc(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}
function escAttr(s: string): string {
  return esc(s).replace(/"/g, '&quot;');
}
function unesc(s: string): string {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
}

function inline(text: string): string {
  const codes: string[] = [];
  let s = text.replace(/`([^`]+)`/g, (_m, c: string) => {
    codes.push('<code>' + esc(c) + '</code>');
    return `\u0000${codes.length - 1}\u0000`;
  });
  s = esc(s);
  s = s.replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_m, label: string, url: string) => {
    const u = unesc(url);
    return SAFE_URL.test(u) ? `<a href="${escAttr(u)}" rel="noopener noreferrer">${label}</a>` : label;
  });
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(?<![*\w])\*([^*\n]+)\*(?![*\w])/g, '<em>$1</em>');
  return s.replace(/\u0000(\d+)\u0000/g, (_m, i: string) => codes[Number(i)]);
}

const UL = /^[-*+]\s+(.*)$/;
const OL = /^\d+[.)]\s+(.*)$/;
const HEAD = /^(#{1,3})\s+(.*?)\s*#*\s*$/;

export function markdownToHtml(source: string): string {
  const lines = (source ?? '').replace(/\r\n?/g, '\n').split('\n');
  const out: string[] = [];
  let para: string[] = [];
  const flush = (): void => {
    if (para.length) out.push('<p>' + para.map(inline).join('<br>\n') + '</p>');
    para = [];
  };
  let i = 0;
  while (i < lines.length) {
    const stripped = lines[i].trim();
    if (stripped.startsWith('```')) {
      flush();
      i++;
      const block: string[] = [];
      while (i < lines.length && !lines[i].trim().startsWith('```')) block.push(lines[i++]);
      out.push('<pre><code>' + esc(block.join('\n')) + '</code></pre>');
      i++;
      continue;
    }
    let m: RegExpMatchArray | null;
    if (!stripped) {
      flush();
    } else if (/^(-{3,}|\*{3,}|_{3,})$/.test(stripped)) {
      flush();
      out.push('<hr>');
    } else if ((m = stripped.match(HEAD))) {
      flush();
      out.push(`<h${m[1].length}>${inline(m[2])}</h${m[1].length}>`);
    } else if (stripped.startsWith('>')) {
      flush();
      const quote = [stripped.replace(/^>\s?/, '')];
      while (i + 1 < lines.length && lines[i + 1].trim().startsWith('>')) quote.push(lines[++i].trim().replace(/^>\s?/, ''));
      out.push('<blockquote>' + markdownToHtml(quote.join('\n')) + '</blockquote>');
    } else if (UL.test(stripped) || OL.test(stripped)) {
      flush();
      const ordered = OL.test(stripped);
      const rx = ordered ? OL : UL;
      const items: string[] = [];
      while (i < lines.length && rx.test(lines[i].trim())) items.push(lines[i++].trim().match(rx)![1]);
      const tag = ordered ? 'ol' : 'ul';
      out.push(`<${tag}>` + items.map((t) => `<li>${inline(t)}</li>`).join('') + `</${tag}>`);
      continue;
    } else {
      para.push(stripped);
    }
    i++;
  }
  flush();
  return out.join('\n');
}
