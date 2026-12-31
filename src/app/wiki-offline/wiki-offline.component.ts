import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BffService, DomainResponse, WikiOfflineSnapshot, WikiOfflineStatus } from '../bff.service';
import { SessionService } from '../session.service';

/** What the snapshot job's last look at the brand came to, in words. */
export const WIKI_OUTCOME_WORDS: Record<string, string> = {
  built: 'Built a new snapshot',
  unchanged: 'Nothing new to build: no page was published since a kept snapshot',
  failed: 'Failed',
  rolled_back: 'Switched readers to an older snapshot',
};

/** What the reader said about the domain, in words. not_checked shows nothing. */
export const WIKI_READER_WORDS: Record<string, string> = {
  serving: 'Serving members',
  not_built: 'Waiting for the first snapshot',
  down: 'Not answering: a snapshot is there but the reader does not serve it',
  unknown_brand: "Does not know this domain: the reader's list of domains differs from the sign-in list",
  not_running: 'Not running on this mesh',
  unreachable: 'Could not be asked',
};

/** Reader states that need an admin's eyes. */
export const WIKI_READER_BAD = new Set(['down', 'unknown_brand', 'not_running', 'unreachable']);

/** What the roll-back confirmation says before the second click (never a native confirm()). */
export const WIKI_ROLLBACK_WARNING =
  'Readers will be served this older snapshot instead of the newest one. It stays until a page is ' +
  'published again; then the next build replaces it.';

/** The hours of the day, for the nightly build's hour (UTC). */
export const HOURS = Array.from({ length: 24 }, (_, h) => h);

/**
 * "Offline wiki" (hugmesh-generator#1607): the controls for the copy of the wiki that members
 * read at /wiki/offline/ on their domain, even while the wiki itself is down. The copy is a
 * snapshot of the published pages, which a job builds.
 *
 * It shows the last build, the last check and failure, and the kept snapshots; and it offers
 * Rebuild now, the schedule (nightly hour in UTC, or off; also after N publishes), how many
 * snapshots to keep, and rolling back to a kept snapshot (two clicks, inline). Every change is
 * a request the snapshot job acts on at its next run, every few minutes, so the page says so.
 *
 * A domain ADMIN sees their own domain; a SUPERADMIN picks one. The BFF decides either way.
 * When the mesh has no wiki, the BFF answers 404 wiki_not_installed and the page says so.
 */
@Component({
  selector: 'hug-wiki-offline',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './wiki-offline.component.html',
  styleUrl: './wiki-offline.component.scss',
})
export class WikiOfflineComponent implements OnInit {
  private readonly bff = inject(BffService);
  private readonly session = inject(SessionService, { optional: true });

  readonly hours = HOURS;
  readonly outcomeWords = WIKI_OUTCOME_WORDS;
  readonly readerWords = WIKI_READER_WORDS;
  readonly rollbackWarning = WIKI_ROLLBACK_WARNING;

  readonly status = signal<WikiOfflineStatus | null>(null);
  readonly loaded = signal(false);
  readonly notInstalled = signal(false);
  readonly loadError = signal('');
  readonly actionError = signal('');
  readonly notice = signal('');
  readonly busy = signal(false);
  /** The kept snapshot whose roll-back confirmation is open. */
  readonly asking = signal('');

  /** SUPERADMIN only: the domain being looked at, and the registered ones to pick from. */
  domain = '';
  readonly domains = signal<string[]>([]);

  /** The schedule form, filled from the status. */
  nightly = true;
  hourUtc = 3;
  afterOn = false;
  afterPublishes = 10;
  keep = 3;

  readonly snapshots = computed<WikiOfflineSnapshot[]>(() => this.status()?.snapshots ?? []);

  isSuperadmin(): boolean {
    return !!this.session?.isSuperadmin();
  }

  async ngOnInit(): Promise<void> {
    if (this.isSuperadmin()) {
      const list: DomainResponse[] = await this.bff.listDomains().catch(() => [] as DomainResponse[]);
      const names = [...new Set(list.map((d) => d.brand || d.clusterDomain).filter((d): d is string => !!d))].sort();
      this.domains.set(names);
      if (names.length === 1) this.domain = names[0];
    }
    await this.reload();
  }

  /** A SUPERADMIN with several domains must pick one first. */
  needsDomain(): boolean {
    return this.isSuperadmin() && this.domains().length > 1 && !this.domain;
  }

  private target(): string | undefined {
    return this.isSuperadmin() && this.domain ? this.domain : undefined;
  }

  async reload(): Promise<void> {
    this.loadError.set('');
    this.notInstalled.set(false);
    if (this.needsDomain()) {
      this.status.set(null);
      this.loaded.set(true);
      return;
    }
    try {
      this.apply(await this.bff.wikiOfflineStatus(this.target()));
    } catch (e) {
      const err = e as Error & { status?: number };
      if (err?.status === 404) this.notInstalled.set(true);
      else this.loadError.set(err?.message || 'The offline wiki could not be read.');
      this.status.set(null);
    }
    this.loaded.set(true);
  }

  private apply(s: WikiOfflineStatus): void {
    this.status.set(s);
    this.nightly = s.schedule.nightly;
    this.hourUtc = s.schedule.nightlyHourUtc;
    this.afterOn = s.schedule.afterPublishes != null;
    this.afterPublishes = s.schedule.afterPublishes ?? 10;
    this.keep = s.schedule.keepSnapshots;
  }

  /** The reader's state when it was asked; null when it was not (no health address set). */
  readerState(): string | null {
    const r = this.status()?.reader;
    return r && r.state !== 'not_checked' ? r.state : null;
  }

  readerBad(): boolean {
    const r = this.readerState();
    return !!r && WIKI_READER_BAD.has(r);
  }

  /** The warning's sentence: how long no rebuild has worked, and why. */
  alertText(): string {
    const a = this.status()?.alert;
    if (!a) return '';
    const days = a.afterHours % 24 === 0 ? `${a.afterHours / 24} days` : `${a.afterHours} hours`;
    if (a.kind === 'not_running') {
      return `The snapshot job has not looked at this domain for over ${days}, so members may be reading an old copy. ` +
        'Check that the wiki-snapshot job runs.';
    }
    return a.since
      ? `No rebuild has worked for over ${days}. Members still read the last good snapshot.`
      : 'No rebuild has ever worked for this domain, so members have no offline copy yet.';
  }

  /** "within 10 minutes", from how often the job looks for work. */
  pickedUp(): string {
    const m = this.status()?.jobCheckMinutes ?? 10;
    return `within ${m} minutes`;
  }

  /** True when the nightly build's slot has passed and the job has not run it yet. */
  nightlyDue(): boolean {
    const next = this.status()?.nextScheduledAt;
    return !!next && new Date(next).getTime() <= Date.now();
  }

  /** The nightly hour in this browser's time, for the hint beside the UTC hour. */
  localHour(hourUtc: number): string {
    const d = new Date();
    d.setUTCHours(hourUtc, 0, 0, 0);
    return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }

  size(bytes?: number | null): string {
    if (bytes == null) return '';
    if (bytes < 1024) return `${bytes} B`;
    if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
    return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  }

  scheduleValid(): boolean {
    const intOk = (n: number, lo: number, hi: number) => Number.isInteger(n) && n >= lo && n <= hi;
    return intOk(Number(this.hourUtc), 0, 23) && intOk(Number(this.keep), 1, 10)
      && (!this.afterOn || intOk(Number(this.afterPublishes), 1, 1000));
  }

  async rebuild(): Promise<void> {
    await this.act(() => this.bff.wikiOfflineRebuild(this.target()),
      `Rebuild asked for. The snapshot job starts it ${this.pickedUp()}.`);
  }

  async saveSchedule(): Promise<void> {
    if (!this.scheduleValid()) {
      this.actionError.set('Check the hour (0 to 23), the snapshots kept (1 to 10) and the publish count (1 to 1000).');
      return;
    }
    await this.act(() => this.bff.wikiOfflineSaveSchedule({
      nightly: this.nightly,
      nightlyHourUtc: Number(this.hourUtc),
      afterPublishes: this.afterOn ? Number(this.afterPublishes) : null,
      keepSnapshots: Number(this.keep),
      ...(this.target() ? { targetDomain: this.target() } : {}),
    }), 'Schedule saved.');
  }

  askRollback(file: string): void {
    this.asking.set(file);
    this.actionError.set('');
    this.notice.set('');
  }

  cancelRollback(): void {
    this.asking.set('');
  }

  async confirmRollback(): Promise<void> {
    const file = this.asking();
    if (!file) return;
    await this.act(() => this.bff.wikiOfflineRollback(file, this.target()),
      `Roll-back asked for. The snapshot job switches readers ${this.pickedUp()}.`);
    this.asking.set('');
  }

  private async act(call: () => Promise<WikiOfflineStatus>, done: string): Promise<void> {
    this.busy.set(true);
    this.actionError.set('');
    this.notice.set('');
    try {
      this.apply(await call());
      this.notice.set(done);
    } catch (e) {
      this.actionError.set((e as Error)?.message || 'The request was refused.');
    }
    this.busy.set(false);
  }
}
