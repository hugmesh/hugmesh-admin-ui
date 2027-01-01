import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { BffService, ContentEditorsCheck, ContentEditorsProposals, ContentEditorsRepoCheck } from '../bff.service';

/** A GitHub `owner/name`, the same shape admin-bff accepts (ContentEditCheck.REPO). */
const REPO = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
/** A GitHub organisation or user name. */
const OWNER = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;

/** What each editor mode means, in words. */
export const MODE_LABELS: Readonly<Record<string, string>> = {
  'none': 'Off. Editing from the web is not set up on this deployment.',
  'pull-request': 'Pull requests on GitHub. Each save opens a pull request; nothing changes until it is merged.',
  'local-folder': 'Local folder (the Docker lane). Saves are written to a folder on this machine; no GitHub is used.',
};

/** Where the token came from, in words. Never the token itself. */
export const SOURCE_LABELS: Readonly<Record<string, string>> = {
  secret: 'the cluster secret admin-bff-contentedit-token (key token)',
  file: 'a token file (the Docker lane)',
  none: 'nowhere: no token is set',
};

export type ConnectionState = 'connected' | 'problem' | 'disconnected' | 'local' | 'off';

/** The overall state: connected only when the mode is pull-request, GitHub is not disconnected and every check passed. */
export function connectionState(c: ContentEditorsCheck): ConnectionState {
  if (c.mode === 'pull-request') {
    if (c.connection?.disconnected) return 'disconnected';
    return c.ok ? 'connected' : 'problem';
  }
  if (c.mode === 'local-folder') return 'local';
  return 'off';
}

/** The organisation the repositories belong to, from the first `owner/…` name; null when none is set. */
export function orgOf(c: ContentEditorsCheck): string | null {
  for (const r of c.repos) {
    const owner = (r.repo ?? '').split('/')[0];
    if ((r.repo ?? '').includes('/') && OWNER.test(owner)) return owner;
  }
  return null;
}

/** The link to a repository's open pull requests (the editors' proposed changes), or null for a name that is not owner/name. */
export function pullsLink(repo: string): string | null {
  return REPO.test(repo) ? `https://github.com/${repo}/pulls` : null;
}

/** A proposed change's link, only when it is an https address; anything else is shown as plain text. */
export function safeLink(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    return new URL(url).protocol === 'https:' ? url : null;
  } catch {
    return null;
  }
}

/** The org's fine-grained token policy page (Settings, Personal access tokens). */
export function tokenPolicyLink(org: string): string | null {
  return OWNER.test(org) ? `https://github.com/organizations/${org}/settings/personal-access-tokens` : null;
}

/** Yes / No / Not checked for one permission column. */
export function answer(r: ContentEditorsRepoCheck, part: 'read' | 'push' | 'pullRequests'): string {
  if (!r.checked) return 'Not checked';
  const v = r[part];
  if (v === null || v === undefined) return 'GitHub did not say';
  return v ? 'Yes' : 'No';
}

/** The repository's job, in words. */
export function useLabel(use: string): string {
  return use === 'pages' ? 'Public pages' : use === 'settings' ? 'App settings' : use;
}

/**
 * "GitHub connection" (SUPERADMIN, hugmesh-generator#1609 phase 3): which GitHub organisation and
 * repositories the page editors use, the editor mode, whether a token is set and where it came from
 * (never its value), and the token check from admin-bff: can it read, push and use pull requests on
 * each repository, with a plain reason when it cannot. Also says how to make the fine-grained token.
 * The check and the list of open proposed changes only read from GitHub. Disconnect (after a
 * confirm step) stops the editors from sending anything to GitHub; Reconnect undoes it. Neither
 * touches the token or GitHub itself.
 */
@Component({
  selector: 'hug-github-connection',
  standalone: true,
  imports: [DatePipe],
  templateUrl: './github-connection.component.html',
  styleUrl: './github-connection.component.scss',
})
export class GitHubConnectionComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly domains = signal<string[]>([]);
  readonly domain = signal('');
  readonly check = signal<ContentEditorsCheck | null>(null);
  readonly checking = signal(false);
  readonly error = signal('');
  readonly proposals = signal<ContentEditorsProposals | null>(null);
  readonly proposalsError = signal('');
  /** The Disconnect button was pressed once; the confirm step is showing. */
  readonly confirming = signal(false);
  readonly switching = signal(false);
  readonly switchError = signal('');

  readonly modeLabels = MODE_LABELS;
  readonly sourceLabels = SOURCE_LABELS;
  readonly answer = answer;
  readonly useLabel = useLabel;
  readonly pullsLink = pullsLink;
  readonly safeLink = safeLink;

  readonly state = computed<ConnectionState | null>(() => { const c = this.check(); return c ? connectionState(c) : null; });
  readonly org = computed(() => { const c = this.check(); return c ? orgOf(c) : null; });
  readonly policyLink = computed(() => { const o = this.org(); return o ? tokenPolicyLink(o) : null; });
  /** The repositories that are set, by name, for the token guidance. */
  readonly repoNames = computed(() => (this.check()?.repos ?? []).map((r) => r.repo).filter((r) => !!r));

  async ngOnInit(): Promise<void> {
    try {
      const ds = await this.bff.listDomains();
      this.domains.set(ds.map((d) => d.clusterDomain));
      if (ds.length) this.domain.set(ds[0].clusterDomain);
    } catch {
      // The check still runs without a domain; only a per-domain pages repository needs one.
    }
    await this.run();
  }

  async pickDomain(value: string): Promise<void> {
    this.domain.set(value);
    await this.run();
  }

  /** Run the check again and list the open proposed changes (both read-only at GitHub). */
  async run(): Promise<void> {
    this.checking.set(true);
    this.error.set('');
    this.proposalsError.set('');
    const d = this.domain() || undefined;
    const [check, props] = await Promise.allSettled([this.bff.contentEditorsCheck(d), this.bff.contentEditorsProposals(d)]);
    if (check.status === 'fulfilled') {
      this.check.set(check.value);
    } else {
      this.check.set(null);
      this.error.set(`The check could not run: ${message(check.reason)}`);
    }
    if (props.status === 'fulfilled') {
      this.proposals.set(props.value);
    } else {
      this.proposals.set(null);
      this.proposalsError.set(`The proposed changes could not be listed: ${message(props.reason)}`);
    }
    this.checking.set(false);
  }

  /** Disconnect (after the confirm step) or Reconnect, then check again. */
  async setConnected(connected: boolean): Promise<void> {
    this.switching.set(true);
    this.switchError.set('');
    try {
      await this.bff.contentEditorsSetConnected(connected);
      this.confirming.set(false);
      await this.run();
    } catch (e) {
      this.switchError.set(`${connected ? 'Reconnect' : 'Disconnect'} did not work: ${message(e)}`);
    } finally {
      this.switching.set(false);
    }
  }
}

function message(e: unknown): string {
  return e instanceof Error ? e.message : String(e);
}
