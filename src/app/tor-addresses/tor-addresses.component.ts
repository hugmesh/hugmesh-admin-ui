import { Component, OnInit, WritableSignal, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BffService, DomainCapability, TorNodeView } from '../bff.service';
import { SessionService } from '../session.service';
import { GLOBAL_DOMAIN } from '../domain-capabilities.component';

/**
 * Where a domain is on the way to having a Tor address.
 *  off      — Tor is not allowed for it (a superadmin has not granted it).
 *  allowed  — allowed, not turned on by the domain's admin yet.
 *  blocked  — allowed and turned on, but the platform switch is off.
 *  waiting  — allowed, on, and the nodes have not reported an address yet.
 *  on       — the nodes report an address.
 */
export type TorState = 'off' | 'allowed' | 'blocked' | 'waiting' | 'on';

/** The platform-wide switch. `unmanaged` = no row yet: each node keeps the list its image baked. */
export type TorPlatform = 'unmanaged' | 'on' | 'off';

/** One domain on the Tor page: its switches and the addresses the nodes reported. */
export interface TorDomainRow {
  domain: string;
  addresses: string[];
  granted: boolean;
  enabled: boolean;
  state: TorState;
}

/** The inline confirmation for a change that takes an address away (typed, never confirm()). */
export interface TorPending {
  kind: 'platform-on' | 'platform-off' | 'revoke' | 'disable';
  domain: string;
  /** The word the person types to confirm. */
  word: string;
}

export const TOR_STATE_WORDS: Record<TorState, string> = {
  off: 'Off: Tor is not allowed for this domain',
  allowed: 'Allowed, not turned on',
  blocked: 'On, waiting for the platform switch',
  waiting: 'On, waiting for the Tor nodes to make the address',
  on: 'On',
};

export const TOR_PLATFORM_WORDS: Record<TorPlatform, string> = {
  unmanaged: 'Not managed here: each node keeps the domain list its image was built with',
  on: 'On: the allowed and turned-on domains below are the list on every node',
  off: 'Off: no node serves a domain address, including any built in',
};

export const TOR_PLATFORM_ON_WARNING =
  'Turning Tor on here makes the domains below the list on every node. A domain a node was built ' +
  'with that is not allowed and turned on below stops being served.';
export const TOR_PLATFORM_OFF_WARNING =
  'Turning Tor off removes every domain address from every node, including any built in. ' +
  'Each address stops working at once; turning it back on makes new ones.';
export const TOR_DISABLE_WARNING =
  "Turning Tor off for a domain removes its address from every node. The old one stops working " +
  'at once; turning it back on makes a new one.';

/** What the inline confirmation says before the second click (the same words as the Studio). */
export const TOR_RENEW_WARNING =
  "A new address replaces this domain's Tor address. The old one stops working at once, " +
  'for everyone who has it, and cannot be brought back from here.';

/**
 * "Tor addresses" (hugmesh-generator#652): each domain's own onion address, and a way to
 * ask for a new one. A domain ADMIN sees and acts on their own domain only, a SUPERADMIN
 * on every domain (the BFF redacts the list and refuses the request; this page only
 * shows what it is given). The mesh's own address is listed and never replaced here.
 *
 * Two steps, both inline (never a native confirm()): "New address…" opens the warning
 * and a box where the domain's key name is typed again; "Make a new address" is enabled
 * only when it matches. The Tor nodes make the address within minutes and report it, so
 * the page says so instead of showing a new address it does not have yet.
 */
@Component({
  selector: 'hug-tor-addresses',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './tor-addresses.component.html',
  styleUrl: './tor-addresses.component.scss',
})
export class TorAddressesComponent implements OnInit {
  private readonly bff = inject(BffService);
  private readonly session = inject(SessionService, { optional: true });

  readonly warning = TOR_RENEW_WARNING;
  readonly platformWarnings = { on: TOR_PLATFORM_ON_WARNING, off: TOR_PLATFORM_OFF_WARNING };
  readonly disableWarning = TOR_DISABLE_WARNING;
  readonly stateWords = TOR_STATE_WORDS;
  readonly platformWords = TOR_PLATFORM_WORDS;

  /** A SUPERADMIN controls the platform switch and every domain's permission. */
  isSuperadmin(): boolean {
    return !!this.session?.isSuperadmin();
  }
  readonly platform = signal<TorPlatform>('unmanaged');
  readonly nodes = signal<TorNodeView[]>([]);
  /** The change waiting for its typed confirmation, and what was typed. */
  readonly pending = signal<TorPending | null>(null);
  typedPending = '';
  /** A refusal or result from a switch (not from a new-address request). */
  readonly actionError = signal('');
  readonly actionNotice = signal('');
  newDomain = '';
  readonly rows = signal<TorDomainRow[]>([]);
  readonly primary = signal<string[]>([]);
  readonly loadError = signal('');
  readonly loaded = signal(false);
  /** The domain whose confirmation is open, and what was typed into it. */
  readonly asking = signal('');
  typed = '';
  readonly busy = signal(false);
  /** Per-domain result line (role=status) or refusal (role=alert). */
  readonly notice = signal<Record<string, string>>({});
  readonly error = signal<Record<string, string>>({});

  async ngOnInit(): Promise<void> {
    await this.reload();
  }

  async reload(): Promise<void> {
    try {
      const [nodes, caps] = await Promise.all([
        this.bff.torNodes(),
        this.bff.domainCapabilities().catch(() => [] as DomainCapability[]),
      ]);
      const tor = caps.filter((c) => c.capability === BffService.TOR_ONION);
      const global = tor.find((c) => c.domain === GLOBAL_DOMAIN) ?? null;
      this.platform.set(!global ? 'unmanaged' : global.granted ? 'on' : 'off');
      this.nodes.set(nodes);
      this.rows.set(TorAddressesComponent.compose(nodes, tor, this.platform()));
      this.primary.set([...new Set(nodes.map((n) => n.primary).filter((p): p is string => !!p))].sort());
      this.loadError.set('');
    } catch (e) {
      this.loadError.set((e as Error)?.message || 'The Tor addresses could not be read.');
    }
    this.loaded.set(true);
  }

  /** Every domain with an onion on any node, its distinct addresses sorted. */
  static byDomain(nodes: TorNodeView[]): { domain: string; addresses: string[] }[] {
    const m = new Map<string, Set<string>>();
    for (const n of nodes) {
      for (const [d, onion] of Object.entries(n.domains ?? {})) {
        if (!onion) continue;
        if (!m.has(d)) m.set(d, new Set());
        m.get(d)!.add(onion);
      }
    }
    return [...m.entries()]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([domain, set]) => ({ domain, addresses: [...set].sort() }));
  }

  /** Every domain with a Tor row or an onion, with its switches and where it is. */
  static compose(nodes: TorNodeView[], caps: DomainCapability[], platform: TorPlatform): TorDomainRow[] {
    const addresses = new Map(TorAddressesComponent.byDomain(nodes).map((r) => [r.domain, r.addresses]));
    const capOf = new Map(caps.filter((c) => c.domain !== GLOBAL_DOMAIN).map((c) => [c.domain, c]));
    const domains = new Set<string>([...addresses.keys(), ...capOf.keys()]);
    return [...domains].sort((a, b) => a.localeCompare(b)).map((domain) => {
      const cap = capOf.get(domain);
      const granted = cap?.granted ?? false;
      const enabled = cap?.enabled ?? false;
      const addrs = addresses.get(domain) ?? [];
      let state: TorState;
      if (addrs.length) state = 'on';
      else if (granted && enabled) state = platform === 'off' ? 'blocked' : 'waiting';
      else if (granted) state = 'allowed';
      else state = 'off';
      return { domain, addresses: addrs, granted, enabled, state };
    });
  }

  // ── the switches ────────────────────────────────────────────────────────────────
  /** Run one change, then reread. A refusal is shown inline, never swallowed. */
  private async change(fn: () => Promise<unknown>, done: string): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.actionError.set('');
    this.actionNotice.set('');
    try {
      await fn();
      this.actionNotice.set(done);
      this.pending.set(null);
      this.typedPending = '';
      await this.reload();
    } catch (e) {
      this.actionError.set((e as Error)?.message || 'The change was refused.');
    } finally {
      this.busy.set(false);
    }
  }

  /** The platform switch (SUPERADMIN). Both directions change what every node serves, so both ask. */
  askPlatform(on: boolean): void {
    this.pending.set({ kind: on ? 'platform-on' : 'platform-off', domain: GLOBAL_DOMAIN, word: BffService.TOR_ONION });
    this.typedPending = '';
    this.actionError.set('');
  }

  /** Allow (or, asking first, revoke) Tor for a domain (SUPERADMIN). */
  async grant(domain: string): Promise<void> {
    await this.change(() => this.bff.setDomainCapabilityGranted(domain, BffService.TOR_ONION, true),
      `Tor is allowed for ${domain}. Its admin turns it on, or a superadmin can below.`);
  }
  askRevoke(domain: string): void {
    this.pending.set({ kind: 'revoke', domain, word: domain });
    this.typedPending = '';
    this.actionError.set('');
  }

  /** Turn Tor on for a domain (its admin, or a superadmin for any); off asks first. */
  async enable(domain: string): Promise<void> {
    await this.change(() => this.bff.setDomainCapabilityEnabled(domain, BffService.TOR_ONION, true),
      `Tor is on for ${domain}. The Tor nodes make its address within a few minutes and report it.`);
  }
  askDisable(domain: string): void {
    this.pending.set({ kind: 'disable', domain, word: domain });
    this.typedPending = '';
    this.actionError.set('');
  }

  pendingConfirmed(): boolean {
    const p = this.pending();
    return !!p && this.typedPending.trim() === p.word;
  }
  cancelPending(): void {
    this.pending.set(null);
    this.typedPending = '';
  }
  pendingWarning(): string {
    switch (this.pending()?.kind) {
      case 'platform-on': return TOR_PLATFORM_ON_WARNING;
      case 'platform-off': return TOR_PLATFORM_OFF_WARNING;
      case 'revoke':
      case 'disable': return TOR_DISABLE_WARNING;
      default: return '';
    }
  }
  async confirmPending(): Promise<void> {
    const p = this.pending();
    if (!p || !this.pendingConfirmed()) return;
    switch (p.kind) {
      case 'platform-on':
        return this.change(() => this.bff.setDomainCapabilityGranted(GLOBAL_DOMAIN, BffService.TOR_ONION, true),
          'Tor is on for the platform. The nodes apply the new list within a few minutes.');
      case 'platform-off':
        return this.change(() => this.bff.setDomainCapabilityGranted(GLOBAL_DOMAIN, BffService.TOR_ONION, false),
          'Tor is off for the platform. The nodes stop serving every domain address.');
      case 'revoke':
        return this.change(() => this.bff.setDomainCapabilityGranted(p.domain, BffService.TOR_ONION, false),
          `Tor is no longer allowed for ${p.domain}.`);
      case 'disable':
        return this.change(() => this.bff.setDomainCapabilityEnabled(p.domain, BffService.TOR_ONION, false),
          `Tor is off for ${p.domain}.`);
    }
  }

  /** The "allow a domain" form (SUPERADMIN): a domain with no row yet. */
  async allowNew(): Promise<void> {
    const d = this.newDomain.trim().toLowerCase();
    if (!d) return;
    await this.grant(d);
    if (!this.actionError()) this.newDomain = '';
  }

  ask(domain: string): void {
    this.asking.set(domain);
    this.typed = '';
    this.setFor(this.error, domain, '');
    this.setFor(this.notice, domain, '');
  }

  cancel(): void {
    this.asking.set('');
    this.typed = '';
  }

  confirmed(domain: string): boolean {
    return this.typed.trim() === domain;
  }

  async renew(domain: string): Promise<void> {
    if (!this.confirmed(domain) || this.busy()) return;
    this.busy.set(true);
    try {
      const r = await this.bff.torRequestNewAddress(domain, this.typed.trim());
      this.setFor(this.notice, domain,
        `A new address was asked for (request ${r.requestCount}). Each Tor node makes it within a ` +
        'few minutes and reports it; this page shows it once reported. The old address already ' +
        'stops working as each node applies it.');
      this.cancel();
    } catch (e) {
      this.setFor(this.error, domain, (e as Error)?.message || 'The request was refused.');
    } finally {
      this.busy.set(false);
    }
  }

  private setFor(sig: WritableSignal<Record<string, string>>, domain: string, text: string): void {
    sig.set({ ...sig(), [domain]: text });
  }
}
