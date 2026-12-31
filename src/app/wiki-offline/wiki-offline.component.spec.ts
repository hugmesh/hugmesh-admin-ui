import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BffService, DomainResponse, WikiOfflineStatus } from '../bff.service';
import { SessionService } from '../session.service';
import { BffHttpError } from '../mfa/step-up-error';
import { WIKI_ROLLBACK_WARNING, WikiOfflineComponent } from './wiki-offline.component';

const OLD = 'brandx_wiki_20261229T030100Z.zim';
const NEW = 'brandx_wiki_20261230T030100Z.zim';

function status(over: Partial<WikiOfflineStatus> = {}): WikiOfflineStatus {
  return {
    domain: 'brandx',
    readerPath: '/wiki/offline/',
    publishedPages: 12,
    lastBuild: { builtAt: '2026-12-30T03:01:00Z', file: NEW, pages: 12, attachments: 2, sizeBytes: 2 * 1024 * 1024, sha256: 'ab'.repeat(32) },
    currentFile: NEW,
    lastAttempt: { at: '2026-12-30T03:01:00Z', outcome: 'built', durationMs: 900 },
    lastFailure: null,
    schedule: { nightly: true, nightlyHourUtc: 3, afterPublishes: null, keepSnapshots: 3 },
    nextScheduledAt: '2099-12-31T03:00:00Z',
    publishesSinceAttempt: 1,
    rebuildRequestedAt: null,
    rollbackRequestedFile: null,
    snapshots: [
      { file: NEW, builtAt: '2026-12-30T03:01:00Z', pages: 12, sizeBytes: 2048, current: true },
      { file: OLD, builtAt: '2026-12-29T03:01:00Z', pages: 11, sizeBytes: 2000, current: false },
    ],
    jobCheckMinutes: 10,
    ...over,
  };
}

describe('WikiOfflineComponent (hugmesh-generator#1607)', () => {
  let fixture: ComponentFixture<WikiOfflineComponent>;
  let bff: jasmine.SpyObj<BffService>;
  const el = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  async function make(first: WikiOfflineStatus | Error, superadmin = false, domains: string[] = []) {
    bff = jasmine.createSpyObj<BffService>('BffService', [
      'wikiOfflineStatus', 'wikiOfflineRebuild', 'wikiOfflineSaveSchedule', 'wikiOfflineRollback', 'listDomains',
    ]);
    if (first instanceof Error) bff.wikiOfflineStatus.and.rejectWith(first);
    else bff.wikiOfflineStatus.and.resolveTo(first);
    bff.listDomains.and.resolveTo(domains.map((d) => ({ brand: d, clusterDomain: d }) as DomainResponse));
    await TestBed.configureTestingModule({
      imports: [WikiOfflineComponent],
      providers: [
        { provide: BffService, useValue: bff },
        { provide: SessionService, useValue: { isSuperadmin: () => superadmin } },
      ],
    }).compileComponents();
    fixture = TestBed.createComponent(WikiOfflineComponent);
    fixture.detectChanges();
    await settle();
  }

  async function settle() {
    await new Promise((r) => setTimeout(r, 0));
    await fixture.whenStable();
    fixture.detectChanges();
  }

  it('shows the snapshot readers are served, the last check and the next nightly build', async () => {
    await make(status());
    expect(el('wiki-offline-current')!.textContent).toContain(NEW);
    expect(el('wiki-offline-pages')!.textContent).toContain('12 pages, 2 attachments, 2.0 MB');
    expect(el('wiki-offline-last-attempt')!.textContent).toContain('Built a new snapshot');
    expect(el('wiki-offline-next')!.textContent).toContain('Next nightly build');
    expect(el('wiki-offline-last-failure')).toBeNull();
    expect(bff.wikiOfflineStatus).toHaveBeenCalledWith(undefined);
  });

  it('says the wiki is not installed on a 404', async () => {
    await make(new BffHttpError('The wiki is not installed on this mesh.', 404, null));
    expect(el('wiki-offline-not-installed')).not.toBeNull();
    expect(el('wiki-offline-status')).toBeNull();
    expect(el('wiki-offline-load-error')).toBeNull();
  });

  it('shows a failure and that readers keep the last good snapshot', async () => {
    await make(status({ lastFailure: { at: '2026-12-30T03:01:00Z', reason: 'zimcheck exited 1' },
      lastAttempt: { at: '2026-12-30T03:01:00Z', outcome: 'failed', durationMs: 50 } }));
    expect(el('wiki-offline-last-failure')!.textContent).toContain('zimcheck exited 1');
    expect(el('wiki-offline-last-failure')!.textContent).toContain('Readers keep the last good snapshot');
  });

  it('says a due nightly build starts within the job interval', async () => {
    await make(status({ nextScheduledAt: '2020-01-01T03:00:00Z' }));
    expect(el('wiki-offline-next')!.textContent).toContain('due now and starts within 10 minutes');
  });

  it('Rebuild now asks the BFF and says when the job picks it up', async () => {
    await make(status());
    bff.wikiOfflineRebuild.and.resolveTo(status({ rebuildRequestedAt: '2026-12-30T12:00:00Z' }));
    el('wiki-offline-rebuild')!.click();
    await settle();
    expect(bff.wikiOfflineRebuild).toHaveBeenCalledWith(undefined);
    expect(el('wiki-offline-notice')!.textContent).toContain('starts it within 10 minutes');
    expect(el('wiki-offline-rebuild-waiting')).not.toBeNull();
  });

  it('saves the schedule as numbers, with the publish trigger off as null', async () => {
    await make(status());
    bff.wikiOfflineSaveSchedule.and.resolveTo(status());
    fixture.componentInstance.hourUtc = 22;
    fixture.componentInstance.keep = 5;
    await fixture.componentInstance.saveSchedule();
    expect(bff.wikiOfflineSaveSchedule).toHaveBeenCalledWith(
      { nightly: true, nightlyHourUtc: 22, afterPublishes: null, keepSnapshots: 5 });
  });

  it('refuses an out-of-range schedule without calling the BFF', async () => {
    await make(status());
    fixture.componentInstance.keep = 11;
    await fixture.componentInstance.saveSchedule();
    fixture.detectChanges();
    expect(bff.wikiOfflineSaveSchedule).not.toHaveBeenCalled();
    expect(el('wiki-offline-action-error')).not.toBeNull();
  });

  it('rolls back in two clicks, inline, and never for the snapshot being served', async () => {
    await make(status());
    expect(el(`wiki-offline-rollback-${NEW}`)).toBeNull();
    el(`wiki-offline-rollback-${OLD}`)!.click();
    fixture.detectChanges();
    expect(el('wiki-offline-rollback-confirm')!.textContent).toContain(WIKI_ROLLBACK_WARNING);
    expect(bff.wikiOfflineRollback).not.toHaveBeenCalled();
    bff.wikiOfflineRollback.and.resolveTo(status({ rollbackRequestedFile: OLD }));
    el('wiki-offline-rollback-go')!.click();
    await settle();
    expect(bff.wikiOfflineRollback).toHaveBeenCalledWith(OLD, undefined);
    expect(el('wiki-offline-rollback-waiting')!.textContent).toContain(OLD);
    expect(el('wiki-offline-rollback-confirm')).toBeNull();
  });

  it('shows a refusal from the BFF', async () => {
    await make(status());
    bff.wikiOfflineRebuild.and.rejectWith(new BffHttpError('The wiki service could not be reached.', 503, null));
    el('wiki-offline-rebuild')!.click();
    await settle();
    expect(el('wiki-offline-action-error')!.textContent).toContain('could not be reached');
  });

  it('a superadmin with several domains picks one before anything is read', async () => {
    await make(status(), true, ['brandx', 'brandy']);
    expect(el('wiki-offline-pick')).not.toBeNull();
    expect(bff.wikiOfflineStatus).not.toHaveBeenCalled();
    fixture.componentInstance.domain = 'brandy';
    await fixture.componentInstance.reload();
    expect(bff.wikiOfflineStatus).toHaveBeenCalledWith('brandy');
  });

  it('a superadmin with one domain gets it without picking', async () => {
    await make(status(), true, ['brandx']);
    expect(bff.wikiOfflineStatus).toHaveBeenCalledWith('brandx');
  });

  it('shows what the reader said, and nothing when it was not asked', async () => {
    await make(status({ reader: { state: 'serving', checkedAt: '2026-12-31T12:00:00Z' } }));
    expect(el('wiki-offline-reader')?.textContent).toContain('Serving members');
    expect(el('wiki-offline-reader')?.classList.contains('error')).toBeFalse();
    TestBed.resetTestingModule();
    await make(status({ reader: { state: 'down', checkedAt: '2026-12-31T12:00:00Z' } }));
    expect(el('wiki-offline-reader')?.textContent).toContain('Not answering');
    expect(el('wiki-offline-reader')?.classList.contains('error')).toBeTrue();
    TestBed.resetTestingModule();
    await make(status({ reader: { state: 'not_checked', checkedAt: null } }));
    expect(el('wiki-offline-reader')).toBeNull();
  });

  it('names the members\' download once a snapshot exists', async () => {
    await make(status({ downloadPath: '/wiki/offline/download' }));
    expect(el('wiki-offline-download')?.textContent).toContain('/wiki/offline/download');
    TestBed.resetTestingModule();
    await make(status({ downloadPath: '/wiki/offline/download', lastBuild: null }));
    expect(el('wiki-offline-download')).toBeNull();
  });

  it('warns when no rebuild has worked for longer than the limit', async () => {
    await make(status());
    expect(el('wiki-offline-alert')).toBeNull();
    TestBed.resetTestingModule();
    await make(status({ alert: { kind: 'failing', since: '2026-12-28T03:01:00Z', afterHours: 48 } }));
    expect(el('wiki-offline-alert')?.getAttribute('role')).toBe('alert');
    expect(el('wiki-offline-alert')?.textContent).toContain('No rebuild has worked for over 2 days');
    TestBed.resetTestingModule();
    await make(status({ alert: { kind: 'not_running', since: '2026-12-27T03:01:00Z', afterHours: 30 } }));
    expect(el('wiki-offline-alert')?.textContent).toContain('has not looked at this domain for over 30 hours');
    TestBed.resetTestingModule();
    await make(status({ alert: { kind: 'failing', since: null, afterHours: 48 } }));
    expect(el('wiki-offline-alert')?.textContent).toContain('No rebuild has ever worked');
  });
});
