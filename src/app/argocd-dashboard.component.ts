import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BffService, ArgoApp, ArgoAppDetail, ArgoPodOverview, ArgoWorkloadResources, ArgoContainerResources } from './bff.service';
import { FocusTrapDirective } from './a11y/focus-trap.directive';
import { CapabilityGateComponent } from './platform/capability-gate.component';
import { PlatformCapabilitiesService } from './platform/platform-capabilities.service';
import { ALERT_WORDS, Alert, LANE_META, Lane, LaneInfo, STATE_META, UnitState, applyAlerts, attentionSentence, countStates, diffAlerts, laneOf, stateOf } from './control-status';

/**
 * Admin "ArgoCD" dashboard view (ROLE_ADMIN only, route-guarded). An ArgoCD-style
 * Applications dashboard consuming the role-secured proxy in the admin BFF
 * (/bff/admin/argocd/**) — the BFF is the single contract; ArgoCD's own URL/token
 * never leave the cluster. Mirrors ArgoCD's familiar layout: a grid of app cards
 * with independent sync-status + health badges, and a detail panel with the live
 * resource tree and a Sync button gated by an aria-modal confirm dialog.
 *
 * <p>Reads reflect LIVE ArgoCD state (no caching). When ArgoCD is not wired the
 * BFF returns 503 → surfaced here as an honest "ArgoCD not connected" notice.
 *
 * <p>a11y: every status badge carries a text label (not colour alone); the confirm
 * dialog is role=dialog aria-modal with a focus trap (focus moves in on open, Tab
 * wraps inside it, Escape cancels, and focus is RESTORED to the trigger on close —
 * via {@link FocusTrapDirective}); the app grid is keyboard operable (each card is
 * a button).
 */
@Component({
  selector: 'hug-argocd-dashboard',
  standalone: true,
  imports: [CommonModule, FocusTrapDirective, CapabilityGateComponent],
  templateUrl: './argocd-dashboard.component.html',
  styleUrl: './argocd-dashboard.component.scss',
})
export class ArgocdDashboardComponent implements OnInit, OnDestroy {
  private readonly bff = inject(BffService);
  private readonly platform = inject(PlatformCapabilitiesService);
  readonly apps = signal<ArgoApp[]>([]);
  readonly unavailable = signal(false);
  readonly loading = signal(true);
  readonly selected = signal<ArgoAppDetail | null>(null);
  /** The app name a pending sync confirmation targets, or null when no dialog. */
  readonly confirming = signal<string | null>(null);
  /** Live-region status message (sync results / errors). */
  readonly status = signal('');

  // ── pods: live state, usage and controls for the open application ──
  readonly pods = signal<ArgoPodOverview | null>(null);
  readonly resources = signal<ArgoWorkloadResources[]>([]);
  /** Pod whose log is open, with its text. */
  readonly logPod = signal<{ pod: string; container: string; text: string } | null>(null);
  /** A pending destructive action; the person types the target's name to run it. */
  readonly pending = signal<{ kind: 'restart' | 'stop' | 'start' | 'delete-pod' | 'scale'; app: string; wkind: string; target: string; replicas?: number } | null>(null);
  readonly typed = signal('');
  private timer: ReturnType<typeof setInterval> | null = null;

  /** Whether ArgoCD (the GitOps reconciler) is present on this deployment. When absent the
   *  whole dashboard is replaced by the capability-gate notice and no apps are fetched —
   *  graceful degradation instead of a 503/error. The BFF stays the authoritative gate. */
  readonly argocdPresent = this.platform.argocdPresent;
  /** True once the capability probe has resolved, so we do not flash the notice while loading. */
  readonly capabilitiesReady = this.platform.ready;
  /** The warning (if any) explaining that ArgoCD presence could NOT be determined — drives the
   *  gate's distinct "couldn't determine" copy vs the factual "not connected" copy. */
  readonly argocdWarning = this.platform.warningFor('argocd');

  // ── lane, state colours and the attention strip (#1626) ──
  readonly laneInfo = signal<LaneInfo | null>(null);
  readonly lane = computed<Lane>(() => laneOf(this.laneInfo()));
  readonly laneMeta = computed(() => LANE_META[this.lane()]);
  readonly stateMeta = STATE_META;
  readonly stateOrder: readonly UnitState[] = ['degraded', 'outofsync', 'progressing', 'healthy', 'unknown'];
  /** Show only this state ("attention" = degraded + out of sync); null shows everything. */
  readonly stateFilter = signal<UnitState | 'attention' | null>(null);
  readonly counts = computed(() => countStates(this.apps()));
  readonly attention = computed(() => attentionSentence(this.counts()));
  readonly visibleApps = computed(() => {
    const f = this.stateFilter();
    if (!f) return this.apps();
    return this.apps().filter((a) => {
      const st = stateOf(a);
      return f === 'attention' ? STATE_META[st].attention : st === f;
    });
  });
  stateOf = stateOf;

  // ── notifications: what changed since the last look, de-duplicated (#1626) ──
  static readonly POLL_MS = 30_000;
  readonly alerts = signal<Alert[]>([]);
  readonly alertWords = ALERT_WORDS;
  private seen: ReadonlyMap<string, UnitState> | null = null;
  private poll: ReturnType<typeof setInterval> | null = null;
  private readonly onVisible = (): void => { if (!document.hidden) void this.refresh(true); };

  dismissAlert(key: string): void { this.alerts.set(this.alerts().filter((a) => a.key !== key)); }
  dismissAllAlerts(): void { this.alerts.set([]); }

  ngOnDestroy(): void {
    if (this.poll) clearInterval(this.poll);
    this.poll = null;
    document.removeEventListener('visibilitychange', this.onVisible);
    if (this.timer) clearInterval(this.timer);
  }

  setFilter(f: UnitState | 'attention' | null): void {
    this.stateFilter.set(this.stateFilter() === f ? null : f);
  }

  async ngOnInit(): Promise<void> {
    void this.bff.controlLane().then((i) => this.laneInfo.set(i));
    await this.platform.load();
    if (this.argocdPresent()) {
      await this.refresh();
    } else {
      // ArgoCD absent on this deployment — degrade: no fetch, no actions.
      this.loading.set(false);
    }
  }

  /** `quiet` is the background poll: no loading flash, and an outage does not wipe what is on screen. */
  async refresh(quiet = false): Promise<void> {
    // Defence-in-depth: never dial ArgoCD when the capability is absent.
    if (!this.argocdPresent()) return;
    if (!quiet) this.loading.set(true);
    const list = await this.bff.argoApplications();
    if (!(quiet && list.unavailable)) {
      this.apps.set(list.items);
      this.unavailable.set(list.unavailable);
      if (!list.unavailable) this.noteChanges(list.items);
    }
    this.loading.set(false);
    this.startPolling();
  }

  private noteChanges(items: readonly ArgoApp[]): void {
    const d = diffAlerts(this.seen, items);
    this.seen = d.next;
    if (d.raised.length || d.cleared.length) this.alerts.set(applyAlerts(this.alerts(), d));
  }

  private startPolling(): void {
    if (this.poll) return;
    this.poll = setInterval(() => { if (!document.hidden) void this.refresh(true); }, ArgocdDashboardComponent.POLL_MS);
    document.addEventListener('visibilitychange', this.onVisible);
  }

  async open(name: string): Promise<void> {
    this.selected.set(await this.bff.argoApplication(name));
    await this.loadPods(name);
    if (this.timer) clearInterval(this.timer);
    this.timer = setInterval(() => { const a = this.selected()?.app.name; if (a) void this.loadPods(a); }, 5000);
  }

  closeDetail(): void {
    this.selected.set(null); this.pods.set(null); this.logPod.set(null); this.pending.set(null);
    if (this.timer) { clearInterval(this.timer); this.timer = null; }
  }

  async loadPods(app: string): Promise<void> {
    this.pods.set(await this.bff.argoPods(app));
    this.resources.set(await this.bff.argoWorkloadResources(app));
  }

  /** Human memory: 273 Mi / 1.5 Gi. */
  mem(b: number | null): string {
    if (b === null || b === undefined) return 'n/a';
    if (b >= 1073741824) return (b / 1073741824).toFixed(1) + ' Gi';
    return Math.round(b / 1048576) + ' Mi';
  }
  cpu(m: number | null): string { return m === null || m === undefined ? 'n/a' : m + ' m'; }
  podClass(phase: string, ready: string): string {
    const [a, b] = ready.split('/');
    if (phase === 'Running' && a === b) return 'is-healthy';
    if (phase === 'Pending' || phase === 'Terminating' || phase === 'Running') return 'is-progressing';
    return 'is-degraded';
  }
  resFor(w: { kind: string; name: string }): ArgoContainerResources[] {
    return this.resources().find((r) => r.kind === w.kind && r.name === w.name)?.containers ?? [];
  }
  qosFor(w: { kind: string; name: string }): string {
    return this.resources().find((r) => r.kind === w.kind && r.name === w.name)?.qosClass ?? '';
  }

  ask(kind: 'restart' | 'stop' | 'start' | 'delete-pod' | 'scale', wkind: string, target: string, replicas?: number): void {
    const app = this.selected()?.app.name;
    if (!app) return;
    this.typed.set('');
    this.pending.set({ kind, app, wkind, target, replicas });
  }
  cancelAction(): void { this.pending.set(null); this.typed.set(''); }
  async runAction(): Promise<void> {
    const p = this.pending();
    if (!p || this.typed() !== p.target) return;
    this.pending.set(null);
    const res = p.kind === 'restart' ? await this.bff.argoRestart(p.app, p.wkind, p.target)
      : p.kind === 'delete-pod' ? await this.bff.argoDeletePod(p.app, p.target)
      : await this.bff.argoScale(p.app, p.wkind, p.target, p.kind === 'stop' ? 0 : (p.replicas ?? 1));
    this.status.set(res ? `${res.message}: ${p.target}` : `${p.kind} of ${p.target} failed.`);
    this.typed.set('');
    await this.loadPods(p.app);
  }
  async showLogs(pod: string, container: string): Promise<void> {
    const app = this.selected()?.app.name;
    if (!app) return;
    const text = await this.bff.argoPodLogs(app, pod, container, 300);
    this.logPod.set({ pod, container, text: text ?? 'Could not read the log.' });
  }
  closeLogs(): void { this.logPod.set(null); }
  /** Save edited cpu/memory settings of one workload (blank clears a setting). */
  async saveResources(w: { kind: string; name: string }, containers: ArgoContainerResources[]): Promise<void> {
    const app = this.selected()?.app.name;
    if (!app) return;
    const r = await this.bff.argoSetResources(app, w.kind, w.name, containers);
    this.status.set(r ? `Resources saved for ${w.name} (${r.qosClass}).` : `Saving resources for ${w.name} failed: check the values (e.g. 250m, 1Gi).`);
    await this.loadPods(app);
  }
  field(c: ArgoContainerResources, key: 'cpuRequest' | 'memoryRequest' | 'cpuLimit' | 'memoryLimit', v: string): void {
    c[key] = v.trim() === '' ? null : v.trim();
  }

  /** Step 1 of the guarded sync: open the aria-modal confirm dialog. Suppressed when ArgoCD
   *  is absent (the action UI is not rendered then; this keeps the state honest too). */
  askSync(name: string): void {
    if (!this.argocdPresent()) return;
    this.confirming.set(name);
  }
  cancelSync(): void { this.confirming.set(null); }

  /** Step 2: confirmed — call the BFF (which itself re-validates the typed token). */
  async confirmSync(): Promise<void> {
    const name = this.confirming();
    if (!name) return;
    this.confirming.set(null);
    const result = await this.bff.argoSync(name);
    this.status.set(result
      ? `Sync ${result.accepted ? 'accepted' : 'rejected'} for ${name} (${result.phase}).`
      : `Sync request for ${name} failed.`);
    await this.refresh();
    if (this.selected()?.app.name === name) await this.open(name);
  }

  /** Badge CSS modifier for a sync status (colour) — always paired with text. */
  syncClass(s: string): string {
    const v = (s || '').toLowerCase();
    if (v === 'synced') return 'is-synced';
    if (v === 'outofsync') return 'is-outofsync';
    return 'is-unknown';
  }

  /** Badge CSS modifier for a health status (colour) — always paired with text. */
  healthClass(h: string): string {
    const v = (h || '').toLowerCase();
    if (v === 'healthy') return 'is-healthy';
    if (v === 'progressing') return 'is-progressing';
    if (v === 'degraded' || v === 'missing') return 'is-degraded';
    return 'is-unknown';
  }
}
