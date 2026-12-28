import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { BffService, HomeSettings } from '../bff.service';
import { BffHttpError } from '../mfa/step-up-error';

/** A DNS name of two labels or more, the shape the home BFF accepts (HostDomain.clean). */
const DOMAIN = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** The select's value for "every domain". Not a domain name, so it can never collide with one. */
export const EVERY_DOMAIN = '';

/** The address of the building app on a domain, or null for a name that is not a domain. */
export function buildingLink(domain: string | null): string | null {
  return domain && DOMAIN.test(domain) ? `https://${domain}/building` : null;
}

/** The domains to offer: the registry's, plus the current choice when the registry lacks it. */
export function domainChoices(registry: string[], current: string | null): string[] {
  const out = registry.filter((d) => DOMAIN.test(d));
  if (current && !out.includes(current)) out.unshift(current);
  return out;
}

/** Whether a failure means the home service is not running here (no route, or nothing behind it). */
export function notRunning(e: unknown): boolean {
  return e instanceof BffHttpError && [404, 502, 503].includes(e.status);
}

/**
 * "Home and buildings" (hugmesh-generator#1643): which domain home and building management is
 * switched on for. A mesh runs one Home Assistant, so the building app belongs to one domain: it
 * answers on that domain's addresses, and elsewhere it says it is not switched on. An ADMIN sees the
 * choice; a SUPERADMIN changes it (the home BFF refuses anyone else). The build's choice
 * (--home-domain, or the domain ticked in the Studio) is what a new mesh starts with.
 */
@Component({
  selector: 'hug-home-building',
  standalone: true,
  templateUrl: './home-building.component.html',
  styleUrl: './home-building.component.scss',
})
export class HomeBuildingComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly settings = signal<HomeSettings | null>(null);
  readonly loading = signal(true);
  readonly missing = signal(false);
  readonly error = signal('');
  readonly registry = signal<string[]>([]);
  /** The select's value: a domain, or EVERY_DOMAIN. */
  readonly picked = signal(EVERY_DOMAIN);
  readonly saving = signal(false);
  readonly saved = signal('');

  readonly everyDomain = EVERY_DOMAIN;
  readonly choices = computed(() => domainChoices(this.registry(), this.settings()?.hostDomain ?? null));
  readonly link = computed(() => buildingLink(this.settings()?.hostDomain ?? null));
  readonly changed = computed(() => this.picked() !== (this.settings()?.hostDomain ?? EVERY_DOMAIN));

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.loading.set(true);
    this.error.set('');
    this.missing.set(false);
    try {
      const s = await this.bff.homeSettings();
      this.settings.set(s);
      this.picked.set(s.hostDomain ?? EVERY_DOMAIN);
      if (s.canChange) {
        try {
          this.registry.set((await this.bff.listDomains()).map((d) => d.clusterDomain));
        } catch {
          // The current choice and "every domain" are still offered.
        }
      }
    } catch (e) {
      this.settings.set(null);
      if (notRunning(e)) this.missing.set(true);
      else this.error.set(`The setting could not be read: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.loading.set(false);
    }
  }

  pick(value: string): void {
    this.picked.set(value);
    this.saved.set('');
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.error.set('');
    this.saved.set('');
    try {
      const s = await this.bff.setHomeHostDomain(this.picked() || null);
      this.settings.set(s);
      this.picked.set(s.hostDomain ?? EVERY_DOMAIN);
      this.saved.set(s.hostDomain
        ? `Saved. The building app now answers on ${s.hostDomain}.`
        : 'Saved. The building app now answers on every domain.');
    } catch (e) {
      this.error.set(`Not saved: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      this.saving.set(false);
    }
  }
}
