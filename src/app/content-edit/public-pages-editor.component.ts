import { Component, OnInit, inject, signal, computed } from '@angular/core';
import { CommonModule } from '@angular/common';
import { DomSanitizer, SafeResourceUrl } from '@angular/platform-browser';
import { BffService, PublicPage, DomainPagesView } from '../bff.service';

const SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;

/**
 * "Public pages" (SUPERADMIN): edit a domain's menu pages. Saving never publishes: the BFF
 * opens a pull request (or writes the by-Host folder in the Docker lane) and the answer is
 * shown inline. The preview renders in a sandboxed null-origin iframe, as the shell does.
 */
@Component({
  selector: 'hug-public-pages-editor',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './public-pages-editor.component.html',
  styleUrl: './public-pages-editor.component.scss',
})
export class PublicPagesEditorComponent implements OnInit {
  private readonly bff = inject(BffService);
  private readonly sanitizer = inject(DomSanitizer);

  readonly domains = signal<string[]>([]);
  readonly domain = signal('');
  readonly view = signal<DomainPagesView | null>(null);
  readonly pages = signal<PublicPage[]>([]);
  readonly selected = signal(0);
  readonly loading = signal(true);
  readonly saving = signal(false);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);

  readonly current = computed(() => this.pages()[this.selected()] ?? null);
  readonly problems = computed(() => this.check(this.pages()));
  readonly preview = computed<SafeResourceUrl | null>(() => {
    const p = this.current();
    if (!p) return null;
    const url = 'data:text/html;charset=utf-8,' + encodeURIComponent(p.html);
    return this.sanitizer.bypassSecurityTrustResourceUrl(url);
  });

  async ngOnInit(): Promise<void> {
    try {
      const ds = await this.bff.listDomains();
      this.domains.set(ds.map((d) => d.clusterDomain));
      if (ds.length) await this.choose(ds[0].clusterDomain);
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    } finally {
      this.loading.set(false);
    }
  }

  private msg(e: unknown): string { return e instanceof Error ? e.message : String(e); }

  async choose(domain: string): Promise<void> {
    this.domain.set(domain);
    this.outcome.set(null);
    try {
      const v = await this.bff.domainPages(domain);
      this.view.set(v);
      this.pages.set(v.pages.map((p) => ({ ...p })));
      this.selected.set(0);
    } catch (e) {
      this.view.set(null);
      this.pages.set([]);
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    }
  }

  check(pages: PublicPage[]): string[] {
    const lim = this.view()?.limits ?? { maxPages: 12, titleMax: 60, htmlMax: 65536 };
    const out: string[] = [];
    if (pages.length > lim.maxPages) out.push(`At most ${lim.maxPages} pages.`);
    const seen = new Set<string>();
    pages.forEach((p, i) => {
      const n = `Page ${i + 1}`;
      if (!SLUG.test(p.slug)) out.push(`${n}: the address must be lowercase letters, digits and dashes.`);
      if (seen.has(p.slug)) out.push(`${n}: the address is used twice.`);
      seen.add(p.slug);
      if (!p.title.trim()) out.push(`${n}: needs a title.`);
      if (p.title.length > lim.titleMax) out.push(`${n}: the title is over ${lim.titleMax} characters.`);
      if (new TextEncoder().encode(p.html).length > lim.htmlMax) out.push(`${n}: the body is too large.`);
    });
    return out;
  }

  add(): void {
    this.pages.update((ps) => [...ps, { slug: `page-${ps.length + 1}`, title: 'New page', html: '<p></p>' }]);
    this.selected.set(this.pages().length - 1);
  }

  remove(i: number): void {
    this.pages.update((ps) => ps.filter((_, k) => k !== i));
    this.selected.set(Math.max(0, Math.min(this.selected(), this.pages().length - 1)));
  }

  move(i: number, d: -1 | 1): void {
    const j = i + d;
    if (j < 0 || j >= this.pages().length) return;
    this.pages.update((ps) => { const c = [...ps]; [c[i], c[j]] = [c[j], c[i]]; return c; });
    this.selected.set(j);
  }

  edit(field: keyof PublicPage, value: string): void {
    const i = this.selected();
    this.pages.update((ps) => ps.map((p, k) => (k === i ? { ...p, [field]: value } : p)));
    this.outcome.set(null);
  }

  async save(): Promise<void> {
    if (this.problems().length) return;
    this.saving.set(true);
    this.outcome.set(null);
    try {
      const r = await this.bff.proposeDomainPages(this.domain(), this.pages());
      this.outcome.set({
        kind: 'status',
        text: r.mode === 'pull-request'
          ? `Proposed as a pull request: ${r.reference}. Nothing is live until it is merged.`
          : `Written to ${r.reference}.`,
      });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    } finally {
      this.saving.set(false);
    }
  }
}
