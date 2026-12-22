import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { AuthoredPageView, AuthoredRevision, BffService, PageAudience } from '../bff.service';
import { sanitizeHtml } from './html-sanitize';
import { AUDIENCE_LABELS } from './audience-labels';

export const LIVE_SLUG = /^[a-z0-9][a-z0-9-]{0,39}$/;
export const LIVE_TITLE_MAX = 60;
export const LIVE_HTML_MAX = 64 * 1024;
export const LIVE_MAX_PAGES = 12;

/** What is wrong with a draft, or null. The server checks the same limits; this just says so early. */
export function draftProblem(slug: string, title: string, html: string, count: number, isNew: boolean): string | null {
  if (!LIVE_SLUG.test(slug)) return 'The address must be lower-case letters, digits and hyphens (1-40).';
  if (!title.trim() || title.trim().length > LIVE_TITLE_MAX) return `The title needs 1-${LIVE_TITLE_MAX} characters.`;
  if (html.length > LIVE_HTML_MAX) return `The page is over ${LIVE_HTML_MAX / 1024} KiB.`;
  if (isNew && count >= LIVE_MAX_PAGES) return `A domain may write at most ${LIVE_MAX_PAGES} live pages.`;
  return null;
}

/**
 * Write pages straight into the database (hugmesh-generator#1603): no GitHub token, folder or
 * ArgoCD. Each save is a revision; restoring one is a NEW revision, so nothing is ever lost.
 */
@Component({
  selector: 'hug-live-pages-editor',
  standalone: true,
  templateUrl: './live-pages-editor.component.html',
  styleUrl: './live-pages-editor.component.scss',
})
export class LivePagesEditorComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly audienceLabels = AUDIENCE_LABELS;
  readonly audiences = Object.keys(AUDIENCE_LABELS) as PageAudience[];

  readonly pages = signal<readonly AuthoredPageView[]>([]);
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly isNew = signal(true);
  readonly slug = signal('');
  readonly title = signal('');
  readonly audience = signal<PageAudience>('public');
  readonly html = signal('');
  readonly history = signal<readonly AuthoredRevision[]>([]);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);
  readonly saving = signal(false);

  readonly problem = computed(() => draftProblem(this.slug(), this.title(), this.html(), this.pages().length, this.isNew()));

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  private async reload(): Promise<void> {
    try {
      this.pages.set(await this.bff.authoredPages());
      this.failed.set(false);
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  startNew(): void {
    this.isNew.set(true);
    this.slug.set('');
    this.title.set('');
    this.audience.set('public');
    this.html.set('');
    this.history.set([]);
    this.outcome.set(null);
  }

  async open(p: AuthoredPageView): Promise<void> {
    this.isNew.set(false);
    this.slug.set(p.slug);
    this.title.set(p.title);
    this.audience.set(p.audience);
    this.html.set(p.html);
    this.outcome.set(null);
    try {
      this.history.set(await this.bff.authoredHistory(p.slug));
    } catch {
      this.history.set([]);
    }
  }

  async save(): Promise<void> {
    if (this.problem() || this.saving()) return;
    this.saving.set(true);
    this.outcome.set(null);
    try {
      // The same allow-list the visual editor uses, so a pasted <script> never reaches the store.
      const saved = await this.bff.saveAuthoredPage(this.slug(), {
        title: this.title().trim(), audience: this.audience(), html: sanitizeHtml(this.html()),
      });
      await this.reload();
      await this.open(saved);
      this.outcome.set({ kind: 'status', text: `Saved /p/${saved.slug} as revision ${saved.version}. It is live now.` });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: `Not saved: ${e instanceof Error ? e.message : 'refused'}` });
    } finally {
      this.saving.set(false);
    }
  }

  async remove(): Promise<void> {
    if (this.isNew()) return;
    const slug = this.slug();
    try {
      await this.bff.deleteAuthoredPage(slug);
      await this.reload();
      this.startNew();
      this.outcome.set({ kind: 'status', text: `/p/${slug} was deleted.` });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: `Not deleted: ${e instanceof Error ? e.message : 'refused'}` });
    }
  }

  async restore(rev: AuthoredRevision): Promise<void> {
    try {
      const saved = await this.bff.rollbackAuthoredPage(rev.slug, rev.version);
      await this.reload();
      await this.open(saved);
      this.outcome.set({ kind: 'status', text: `Restored revision ${rev.version} as revision ${saved.version}.` });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: `Not restored: ${e instanceof Error ? e.message : 'refused'}` });
    }
  }
}
