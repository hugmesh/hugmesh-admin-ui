import { markdownToHtml as md } from './markdown-lite';
import { htmlToMarkdown, sanitizeHtml } from './html-sanitize';

// The first group are the vectors of studio/tests/test_markdown_lite.py, verbatim.
describe('markdownToHtml (shares its vectors with the Studio converter)', () => {
  it('renders the subset', () => {
    expect(md('# T\n\nhello **b** and *i* and `c`')).toBe('<h1>T</h1>\n<p>hello <strong>b</strong> and <em>i</em> and <code>c</code></p>');
    expect(md('- a\n- b')).toBe('<ul><li>a</li><li>b</li></ul>');
    expect(md('1. a\n2. b')).toBe('<ol><li>a</li><li>b</li></ol>');
    expect(md('> q\n> r')).toBe('<blockquote><p>q<br>\nr</p></blockquote>');
    expect(md('---')).toBe('<hr>');
    expect(md('```\n<b>x</b>\n```')).toBe('<pre><code>&lt;b&gt;x&lt;/b&gt;</code></pre>');
    expect(md('')).toBe('');
    expect(md('   \n\n')).toBe('');
  });
  it('escapes raw HTML', () => {
    const out = md('<script>alert(1)</script> <img src=x onerror=y>');
    expect(out).not.toContain('<script');
    expect(out).not.toContain('<img');
    expect(out).toContain('&lt;script&gt;');
  });
  it('keeps only safe links', () => {
    expect(md('[go](https://a.example/x)')).toContain('<a href="https://a.example/x" rel="noopener noreferrer">go</a>');
    expect(md('[m](mailto:a@b.example)')).toContain('href="mailto:a@b.example"');
    expect(md('[a](/p/about)')).toContain('href="/p/about"');
    for (const bad of ['javascript:alert(1)', 'JaVaScRiPt:x', 'data:text/html,x', 'vbscript:x']) {
      const out = md(`[click](${bad})`);
      expect(out).withContext(bad).not.toContain('<a');
      expect(out).toContain('click');
    }
    expect(md('[x](https://a.example/"onmouseover=y)')).toContain('href="https://a.example/&quot;onmouseover=y"');
  });
  it('does not reinterpret code spans', () => {
    expect(md('`**not bold** <b>`')).toBe('<p><code>**not bold** &lt;b&gt;</code></p>');
  });
});

describe('sanitizeHtml', () => {
  it('drops scripts, handlers, styles, images and unsafe links but keeps the words', () => {
    const out = sanitizeHtml('<p onclick="x()" style="color:red">hi <script>alert(1)</script><img src=x onerror=y><a href="javascript:evil()">link</a> <a href="https://a.example">ok</a></p><iframe src="//e"></iframe>');
    expect(out).toBe('<p>hi link <a href="https://a.example" rel="noopener noreferrer">ok</a></p>');
  });
  it('maps b/i/div and unwraps unknown tags', () => {
    expect(sanitizeHtml('<div><b>x</b> <i>y</i> <span>z</span></div>')).toBe('<p><strong>x</strong> <em>y</em> z</p>');
  });
  it('is stable: sanitizing twice changes nothing', () => {
    const once = sanitizeHtml('<h2>T</h2><ul><li>a</li></ul><blockquote><p>q</p></blockquote>');
    expect(sanitizeHtml(once)).toBe(once);
  });
});

describe('htmlToMarkdown round trip', () => {
  it('turns the subset back into Markdown that renders the same', () => {
    const src = '# Title\n\nA **bold** and *soft* [link](https://a.example) and `code`.\n\n- one\n- two\n\n1. a\n2. b\n\n> quoted\n\n---';
    const html = md(src);
    expect(md(htmlToMarkdown(html))).toBe(html);
  });
  it('never lets markup through from hostile HTML', () => {
    const m = htmlToMarkdown('<p>x<script>alert(1)</script><a href="javascript:y">t</a></p>');
    expect(m).toBe('xt');
  });
});
