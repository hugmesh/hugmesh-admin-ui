import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BffService, FederationAuditEntry, FederationOverview } from './bff.service';
import { MfaStepUpDialogComponent } from './mfa/mfa-step-up-dialog.component';
import { isStepUpRequiredError } from './mfa/step-up-error';

/** What each rule kind means, in the words an admin reads. */
export const KIND_HELP: Record<string, string> = {
  reject: 'Block: refuse everything from this server',
  accept: 'Allow-list: only listed servers may federate (when used, all others are refused)',
  federated_timeline_removal: 'Hide this server from the federated timeline',
  media_removal: 'Drop media from this server',
  media_nsfw: 'Mark media from this server as sensitive',
  followers_only: 'Make posts from this server followers-only',
  forbid: 'Block: refuse this server',
  allow: 'Allow-list: only listed servers may federate',
};

/**
 * Federation console (ADMIN): for each service, which remote servers it federates with, allow/block
 * rules, relays and who changed what. Statuses are honest: a rule is "applied" only when the service
 * confirmed it; Matrix changes are "pending" until the homeserver config is re-rendered and it
 * restarts. Every change goes through the BFF's step-up gate and is audited. Results are inline
 * text, never a dialog.
 */
@Component({
  selector: 'hug-federation',
  standalone: true,
  imports: [CommonModule, FormsModule, MfaStepUpDialogComponent],
  templateUrl: './federation.component.html',
  styleUrl: './federation.component.scss',
})
export class FederationComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly services = ['akkoma', 'matrix'] as const;
  readonly serviceLabel: Record<string, string> = { akkoma: 'Akkoma / Mastodon social', matrix: 'Matrix chat' };
  readonly kindHelp = KIND_HELP;

  readonly service = signal<string>('akkoma');
  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly data = signal<FederationOverview | null>(null);
  readonly audit = signal<FederationAuditEntry[]>([]);
  readonly busy = signal(false);
  readonly note = signal<{ kind: 'ok' | 'err'; text: string } | null>(null);
  readonly stepUpChallenge = signal<null | { action: string; retry: () => Promise<void> }>(null);

  kind = '';
  domain = '';
  reason = '';
  relayUrl = '';

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async select(service: string): Promise<void> {
    this.service.set(service);
    this.note.set(null);
    await this.load();
  }

  private async load(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      const [d, a] = await Promise.all([this.bff.federationOverview(this.service()), this.bff.federationAudit()]);
      this.data.set(d);
      this.audit.set(a);
      if (!d.kinds.includes(this.kind)) this.kind = d.kinds[0] ?? '';
    } catch (e) {
      this.data.set(null);
      this.loadError.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.loading.set(false);
    }
  }

  statusText(status: string): string {
    switch (status) {
      case 'applied': return 'Live';
      case 'pending': return 'Pending (not live yet)';
      case 'failed': return 'Failed';
      case 'drifted': return 'Not live any more';
      default: return status;
    }
  }

  async addRule(): Promise<void> {
    const domain = this.domain.trim();
    if (!domain || !this.kind) {
      this.note.set({ kind: 'err', text: 'Enter a server name (for example social.example) and choose a rule.' });
      return;
    }
    await this.runGated('federation rule change', async () => {
      const r = await this.bff.federationAddRule(this.service(), this.kind, domain, this.reason.trim());
      this.report(r, `${this.kind} ${domain}`);
      this.domain = '';
      this.reason = '';
      await this.load();
    });
  }

  async removeRule(kind: string, domain: string): Promise<void> {
    await this.runGated('federation rule change', async () => {
      const r = await this.bff.federationRemoveRule(this.service(), kind, domain);
      this.report(r, `removed ${kind} ${domain}`);
      await this.load();
    });
  }

  async setEnforcement(on: boolean): Promise<void> {
    await this.runGated('federation policy engine change', async () => {
      this.report(await this.bff.federationSetEnforcement(this.service(), on), on ? 'the policy engine' : 'turning the policy engine off');
      await this.load();
    });
  }

  async addRelay(): Promise<void> {
    const url = this.relayUrl.trim();
    if (!url.startsWith('https://')) {
      this.note.set({ kind: 'err', text: 'A relay is an https:// address.' });
      return;
    }
    await this.runGated('federation relay change', async () => {
      this.report(await this.bff.federationRelay(this.service(), url, true), `relay ${url}`);
      this.relayUrl = '';
      await this.load();
    });
  }

  async removeRelay(url: string): Promise<void> {
    await this.runGated('federation relay change', async () => {
      this.report(await this.bff.federationRelay(this.service(), url, false), `removed relay ${url}`);
      await this.load();
    });
  }

  private report(r: { status: string; detail?: string }, what: string): void {
    if (r.status === 'applied') this.note.set({ kind: 'ok', text: `Done: ${what} is live.` });
    else if (r.status === 'pending') this.note.set({ kind: 'ok', text: `Saved as pending: ${what}. ${r.detail ?? ''}`.trim() });
    else this.note.set({ kind: 'err', text: `Not applied: ${what}. ${r.detail ?? ''}`.trim() });
  }

  async onStepUpSatisfied(): Promise<void> {
    const challenge = this.stepUpChallenge();
    this.stepUpChallenge.set(null);
    if (challenge) await challenge.retry();
  }

  onStepUpDismissed(): void {
    this.stepUpChallenge.set(null);
  }

  /** A "requires step-up" 403 opens the inline MFA section and retries the SAME action once satisfied. */
  private async runGated(action: string, fn: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.note.set(null);
    try {
      await fn();
    } catch (e) {
      if (isStepUpRequiredError(e)) {
        this.busy.set(false);
        this.stepUpChallenge.set({ action, retry: () => this.runGated(action, fn) });
        return;
      }
      this.note.set({ kind: 'err', text: e instanceof Error ? e.message : 'The change could not be made.' });
    } finally {
      this.busy.set(false);
    }
  }
}
