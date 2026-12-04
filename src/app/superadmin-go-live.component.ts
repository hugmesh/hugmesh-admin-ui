import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BffService, GoLiveProvider } from './bff.service';

/**
 * Go-live setup (SUPERADMIN). Walks through exposing the mesh on a public domain: pick a provider, see exactly which
 * hostnames to create (worked out from the domain you type), and see what has been recorded. The page never holds a
 * provider token and never changes anything at the provider: those steps happen in the provider's own dashboard, and
 * the host agent applies recorded intents.
 */
@Component({
  selector: 'hug-superadmin-go-live',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './superadmin-go-live.component.html',
})
export class SuperadminGoLiveComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly providers = signal<GoLiveProvider[]>([]);
  readonly status = signal<{ enabled: boolean; intents: Record<string, unknown>[]; hostAgent?: string } | null>(null);
  readonly error = signal('');
  readonly domain = signal(this.guessDomain());
  readonly picked = signal('cloudflare-tunnel');

  readonly provider = computed(() => this.providers().find((p) => p.key === this.picked()) ?? null);

  /** Every hostname the platform answers on for this domain, with what it is for. */
  readonly hostnames = computed(() => {
    const d = this.domain().trim().toLowerCase();
    if (!d) return [];
    return [
      { host: d, why: 'the site itself (login, desktop, admin)' },
      { host: `*.${d}`, why: 'personal pages (name.' + d + ') and every service that gets its own name' },
      { host: `hs.${d}`, why: 'mesh coordination server (hugmesh-headscale)' },
      { host: `assistant.${d}`, why: 'the AI assistant (Open WebUI)' },
    ];
  });

  async ngOnInit(): Promise<void> {
    try {
      this.providers.set((await this.bff.goLiveProviders()).providers);
      this.status.set(await this.bff.goLiveStatus());
    } catch (e) {
      this.error.set(e instanceof Error ? e.message : 'Could not load the go-live catalog.');
    }
  }

  setDomain(v: string): void {
    this.domain.set(v);
  }

  /** The base domain of the page we are on: the last two labels, editable because that is wrong for e.g. co.uk. */
  private guessDomain(): string {
    const h = location.hostname;
    if (!h || h === 'localhost' || /^[0-9.]+$/.test(h)) return '';
    return h.split('.').slice(-2).join('.');
  }
}
