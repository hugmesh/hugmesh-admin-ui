import { Component, OnDestroy, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterLink } from '@angular/router';
import { BffService, FaviconInfo } from '../bff.service';

/** Largest file admin-bff accepts: 64 KiB (`FaviconSniffer.MAX_BYTES`). */
export const FAVICON_MAX_BYTES = 64 * 1024;

/** The sizes the preview draws the icon at: a tab, a high-DPI tab, a shortcut. */
export const PREVIEW_SIZES = [16, 32, 64] as const;

const ACCEPTED_EXT = ['png', 'ico', 'gif', 'webp'];
const ACCEPTED_MIME = ['image/png', 'image/x-icon', 'image/vnd.microsoft.icon', 'image/gif', 'image/webp'];

/**
 * Why a file can't be uploaded, in words, or '' when it may be sent.
 *
 * A COURTESY, not the gate: admin-bff reads the type from the bytes and also refuses a file
 * that is not square or not 16 to 512 px, which this cannot see without decoding it. These
 * checks only stop the obvious refusals (too big, SVG, not an image) before the upload, and
 * whatever the BFF says is still shown in the same place.
 */
export function checkFaviconFile(file: { name: string; type: string; size: number }): string {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const type = (file.type ?? '').toLowerCase();
  if (ext === 'svg' || type === 'image/svg+xml') {
    return 'SVG icons are not accepted, because an SVG can carry script. Use a PNG, ICO, GIF or WebP file.';
  }
  if (file.size === 0) return 'That file is empty.';
  if (file.size > FAVICON_MAX_BYTES) {
    return `That file is ${kb(file.size)}; the limit is 64 KB.`;
  }
  if (!ACCEPTED_EXT.includes(ext) && !ACCEPTED_MIME.includes(type)) {
    return 'Use a PNG, ICO, GIF or WebP file.';
  }
  return '';
}

/** The domains a host could belong to, longest first: a.b.example.org → a.b.example.org, b.example.org, example.org. */
export function hostCandidates(host: string): string[] {
  const h = (host ?? '').trim().toLowerCase().replace(/\.+$/, '');
  if (!h || h === 'localhost' || /^[0-9.]+$/.test(h) || h.includes(':')) return [];
  const labels = h.split('.');
  const out: string[] = [];
  for (let i = 0; i <= labels.length - 2; i++) out.push(labels.slice(i).join('.'));
  return out;
}

/** The registered domain a host falls under (longest suffix wins, as the public lookup does). */
export function domainForHost(host: string, domains: string[]): string | null {
  const known = new Set(domains.map((d) => d.toLowerCase()));
  return hostCandidates(host).find((c) => known.has(c)) ?? null;
}

const TYPE_LABEL: Record<string, string> = {
  'image/png': 'PNG', 'image/x-icon': 'ICO', 'image/vnd.microsoft.icon': 'ICO',
  'image/gif': 'GIF', 'image/webp': 'WebP',
};

function kb(bytes: number): string {
  return bytes < 1024 ? `${bytes} bytes` : `${(bytes / 1024).toFixed(1)} KB`;
}

/**
 * Admin "Favicon" card (hugmesh-generator#1587, phase 3): see, upload and reset the icon a
 * domain shows in the browser tab. Reached from the Themes page.
 *
 * WHICH DOMAIN. A superadmin gets the registry list (`GET /bff/admin/domains`, superadmin
 * only) and starts on the domain this console is open on. A domain admin cannot list the
 * registry, so the card tries the domains the current host could belong to, longest first,
 * and keeps the first the BFF does not refuse (200 or 404; a 403 means "not yours"). If none
 * fits, the admin can type the domain.
 *
 * WHO MAY CHANGE IT is the BFF's call (a domain's admin their own, a superadmin any). A 403
 * is reported in words rather than prevented here.
 *
 * a11y: the preview images carry alt text with their size; errors and notices are announced
 * in `role=alert` / `role=status` regions; Reset asks twice.
 */
@Component({
  selector: 'hug-domain-favicon',
  standalone: true,
  imports: [CommonModule, RouterLink],
  templateUrl: './domain-favicon.component.html',
  styleUrl: './domain-favicon.component.scss',
})
export class DomainFaviconComponent implements OnInit, OnDestroy {
  private readonly bff = inject(BffService);

  readonly sizes = PREVIEW_SIZES;
  readonly maxKb = FAVICON_MAX_BYTES / 1024;

  /** Registered domains, for a superadmin. Empty for anyone else. */
  readonly domains = signal<string[]>([]);
  /** The domain the card is showing, or '' before one is found. */
  readonly domain = signal('');
  /** The typed domain, when none could be found from the host. */
  readonly typed = signal('');

  readonly loading = signal(false);
  readonly busy = signal(false);
  /** True once the chosen domain's icon has been read (own or default). */
  readonly loaded = signal(false);
  /** An object URL for the domain's own icon, or null when it uses the platform default. */
  readonly previewUrl = signal<string | null>(null);
  readonly details = signal('');
  readonly error = signal('');
  readonly notice = signal('');
  readonly confirmingReset = signal(false);

  readonly usesDefault = computed(() => this.loaded() && !this.previewUrl());

  /** The host this console is open on (a field so a spec can set it). */
  host = location.hostname;

  private started?: Promise<void>;

  /** Runs once, however often it is called: a second call gets the first call's promise. */
  ngOnInit(): Promise<void> {
    this.started ??= this.start();
    return this.started;
  }

  private async start(): Promise<void> {
    this.loading.set(true);
    try {
      const list = (await this.bff.listDomains()).map((d) => d.clusterDomain).filter((d) => !!d);
      this.domains.set(list);
      if (list.length) {
        await this.choose(domainForHost(this.host, list) ?? list[0]);
        return;
      }
      for (const c of hostCandidates(this.host)) {
        if (await this.tryLoad(c)) return;
      }
    } finally {
      this.loading.set(false);
    }
  }

  ngOnDestroy(): void {
    this.setPreview(null);
  }

  /** Show another domain's icon. */
  async choose(d: string): Promise<void> {
    const v = (d ?? '').trim().toLowerCase();
    if (!v) return;
    this.confirmingReset.set(false);
    this.notice.set('');
    await this.tryLoad(v, true);
  }

  /** Load the domain the admin typed. */
  async chooseTyped(): Promise<void> {
    const v = this.typed().trim().toLowerCase();
    if (!/^[a-z0-9.-]{1,253}$/.test(v)) {
      this.error.set('Enter a domain like example.org.');
      return;
    }
    await this.choose(v);
  }

  /**
   * Read `d`'s icon. Returns true when the BFF let this caller see it. A refusal is shown
   * only when `report` is set: while probing the host's candidates a 403 just means "try the
   * next one".
   */
  private async tryLoad(d: string, report = false): Promise<boolean> {
    this.error.set('');
    try {
      const blob = await this.bff.faviconGet(d);
      this.domain.set(d);
      this.show(blob);
      this.loaded.set(true);
      return true;
    } catch (e) {
      if (report) {
        this.domain.set(d);
        this.show(null);
        this.loaded.set(false);
        this.error.set(this.explain(e, `read the favicon of ${d}`));
      }
      return false;
    }
  }

  /** Upload the picked file. */
  async upload(input: HTMLInputElement): Promise<void> {
    const file = input.files?.[0];
    const d = this.domain();
    if (!file || !d || this.busy()) return;
    this.notice.set('');
    this.confirmingReset.set(false);
    const problem = checkFaviconFile(file);
    if (problem) {
      this.error.set(problem);
      input.value = '';
      return;
    }
    this.error.set('');
    this.busy.set(true);
    try {
      const info: FaviconInfo = await this.bff.faviconSet(d, file);
      this.show(file);
      this.loaded.set(true);
      this.details.set(describe(info.contentType, info.bytes, info.width));
      this.notice.set(`Saved. Browsers may keep showing the old icon until they reload it.`);
    } catch (e) {
      this.error.set(this.explain(e, `upload the favicon for ${d}`));
    } finally {
      this.busy.set(false);
      input.value = '';
    }
  }

  /** Go back to the platform default. Asks twice. */
  async reset(): Promise<void> {
    const d = this.domain();
    if (!d || this.busy()) return;
    if (!this.confirmingReset()) {
      this.confirmingReset.set(true);
      return;
    }
    this.confirmingReset.set(false);
    this.error.set('');
    this.notice.set('');
    this.busy.set(true);
    try {
      await this.bff.faviconClear(d);
      this.show(null);
      this.notice.set(`${d} now uses the platform default icon.`);
    } catch (e) {
      this.error.set(this.explain(e, `reset the favicon for ${d}`));
    } finally {
      this.busy.set(false);
    }
  }

  private show(blob: Blob | null): void {
    this.setPreview(blob ? URL.createObjectURL(blob) : null);
    this.details.set(blob ? describe(blob.type, blob.size, 0) : '');
  }

  private setPreview(url: string | null): void {
    const old = this.previewUrl();
    if (old) URL.revokeObjectURL(old);
    this.previewUrl.set(url);
  }

  /** A failure as what the admin can do about it; the BFF's own words for a refused file. */
  private explain(e: unknown, action: string): string {
    const status = (e as { status?: number })?.status;
    const said = e instanceof Error && e.message && !/^HTTP \d+$/.test(e.message) ? e.message.replace(/\.+$/, '') : '';
    if (status === 403) {
      return `You do not have permission to ${action}. A domain's admin may change only their own domain; a superadmin may change any.`;
    }
    if (status === 401) return 'Your session is not accepted by the mesh. Sign in again and retry.';
    if (status === 404) return `No domain by that name is registered, so the mesh could not ${action}.`;
    if (status === 400 || status === 413 || status === 415) {
      return said ? `The mesh refused the file: ${said}.` : `The mesh refused the file (could not ${action}).`;
    }
    return said ? `Could not ${action}: ${said}.` : `Could not ${action}.`;
  }
}

function describe(type: string, bytes: number, width: number): string {
  const label = TYPE_LABEL[(type ?? '').toLowerCase()] ?? (type || 'image');
  return width ? `${label}, ${width} × ${width} px, ${kb(bytes)}` : `${label}, ${kb(bytes)}`;
}
