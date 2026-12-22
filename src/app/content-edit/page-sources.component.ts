import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { ArgoApp, BffService, LivePageEntry, PageSourceChoice, PublicPage } from '../bff.service';

/** One address and the copies that exist for it. */
export interface PageSourceRow {
  slug: string;
  staticTitle: string | null;
  live: LivePageEntry | null;
  /** The copy visitors get now. */
  showing: PageSourceChoice;
  /** Both copies exist, so there is something to choose. */
  both: boolean;
}

/**
 * Which copy of each page shows (hugmesh-generator#1603): the deployed static page, or the one a
 * live federated module contributes. Static wins unless the domain's admin picks live. Where only
 * one copy exists the row just says where it comes from.
 */
export function buildRows(
  statics: readonly PublicPage[],
  live: readonly LivePageEntry[],
  prefer: Readonly<Record<string, string>>,
): PageSourceRow[] {
  const bySlug = new Map(live.map((l) => [l.slug, l] as const));
  const rows: PageSourceRow[] = statics.map((p) => {
    const l = bySlug.get(p.slug) ?? null;
    return { slug: p.slug, staticTitle: p.title, live: l, both: !!l, showing: l && prefer[p.slug] === 'live' ? 'live' : 'static' };
  });
  const have = new Set(statics.map((p) => p.slug));
  for (const l of live) {
    if (!have.has(l.slug)) rows.push({ slug: l.slug, staticTitle: null, live: l, both: false, showing: 'live' });
  }
  return rows;
}

/** The host shell's ArgoCD application, if any. Matched by name; the deployment decides the exact one. */
export function hostShellApp(apps: readonly ArgoApp[]): ArgoApp | null {
  return apps.find((a) => /host-shell/i.test(a.name)) ?? null;
}

@Component({
  selector: 'hug-page-sources',
  standalone: true,
  templateUrl: './page-sources.component.html',
  styleUrl: './page-sources.component.scss',
})
export class PageSourcesComponent implements OnInit {
  private readonly bff = inject(BffService);

  /** The domain's static pages (the repo copy), from the editor. */
  readonly statics = input<readonly PublicPage[]>([]);

  readonly liveList = signal<readonly LivePageEntry[]>([]);
  readonly prefer = signal<Readonly<Record<string, string>>>({});
  readonly loading = signal(true);
  readonly failed = signal(false);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);
  readonly argo = signal<{ state: 'checking' | 'off' | 'on'; app: ArgoApp | null }>({ state: 'checking', app: null });

  readonly rows = computed(() => buildRows(this.statics(), this.liveList(), this.prefer()));
  readonly shortRevision = computed(() => (this.argo().app?.revision ?? '').slice(0, 8));

  async ngOnInit(): Promise<void> {
    void this.loadArgo();
    try {
      const v = await this.bff.livePages();
      this.liveList.set(v.pages ?? []);
      this.prefer.set(v.prefer ?? {});
    } catch {
      this.failed.set(true);
    } finally {
      this.loading.set(false);
    }
  }

  private async loadArgo(): Promise<void> {
    try {
      const l = await this.bff.argoApplications();
      this.argo.set(l.unavailable ? { state: 'off', app: null } : { state: 'on', app: hostShellApp(l.items) });
    } catch {
      this.argo.set({ state: 'off', app: null });
    }
  }

  async choose(row: PageSourceRow, value: PageSourceChoice): Promise<void> {
    if (!row.both || row.showing === value) return;
    this.outcome.set(null);
    try {
      if (value === 'static') await this.bff.resetPageSource(row.slug);
      else await this.bff.choosePageSource(row.slug, 'live');
      this.prefer.update((m) => {
        const next = { ...m };
        if (value === 'static') delete next[row.slug];
        else next[row.slug] = 'live';
        return next;
      });
      this.outcome.set({ kind: 'status', text: `/${row.slug} now shows the ${value} copy.` });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: `Could not change /${row.slug}: ${e instanceof Error ? e.message : 'refused'}` });
    }
  }
}
