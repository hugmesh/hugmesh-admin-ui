import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BffService, HOME_APP_PLACEMENTS, HomeAppPlacement, MenuPlacement, ShellOptionsView } from '../bff.service';

/** What each menu position does, in words (the shell's own meaning of the four values). */
export const PLACEMENT_LABELS: Record<MenuPlacement, string> = {
  top: 'Top (the default)',
  left: 'Left sidebar on wide screens',
  right: 'Right sidebar on wide screens',
  bottom: 'Pinned along the bottom',
};

/** Where the Home and building app goes on a domain, in words (the shell's meaning of the three values). */
export const HOME_APP_LABELS: Record<HomeAppPlacement, string> = {
  profile: 'In the profile menu (the default)',
  menu: 'In the main menu, and in the profile menu',
  hidden: 'Not offered on this domain',
};

/**
 * "Menu & greeter" (SUPERADMIN): the per-domain shell options. Where the main menu sits, and whether
 * a visitor who is not signed in lands on the public greeter, and where the Home and building app
 * is offered (hugmesh-generator#1643: a mesh runs one Home Assistant, so the app answers on one
 * domain, and the page says which, from the home service's settings). Saving proposes a pull request (or
 * writes the by-Host folder in the Docker lane), the same flow as the public pages. A narrow screen
 * always keeps the top bar, whatever is chosen here.
 */
@Component({
  selector: 'hug-shell-options-editor',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './shell-options-editor.component.html',
  styleUrl: './shell-options-editor.component.scss',
})
export class ShellOptionsEditorComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly domains = signal<string[]>([]);
  readonly domain = signal('');
  readonly view = signal<ShellOptionsView | null>(null);
  readonly placement = signal<MenuPlacement>('top');
  readonly greeter = signal(false);
  readonly homeApp = signal<HomeAppPlacement>('profile');
  /** The domain the home app answers on (null: every domain), or undefined when the home service
   *  did not answer (not running on this mesh, or this session may not read it). */
  readonly homeHost = signal<string | null | undefined>(undefined);
  readonly saving = signal(false);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);
  readonly labels = PLACEMENT_LABELS;
  readonly homeLabels = HOME_APP_LABELS;
  readonly homePlacements = HOME_APP_PLACEMENTS;

  async ngOnInit(): Promise<void> {
    void this.loadHomeHost();
    try {
      const ds = await this.bff.listDomains();
      this.domains.set(ds.map((d) => d.clusterDomain));
      if (ds.length) { this.domain.set(ds[0].clusterDomain); await this.load(); }
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    }
  }

  /** Which domain the home app answers on. Only a hint for the choice, so any failure leaves it out. */
  private async loadHomeHost(): Promise<void> {
    try {
      this.homeHost.set((await this.bff.homeSettings()).hostDomain ?? null);
    } catch {
      this.homeHost.set(undefined);
    }
  }

  private msg(e: unknown): string { return e instanceof Error ? e.message : String(e); }

  async pickDomain(value: string): Promise<void> {
    this.domain.set(value);
    await this.load();
  }

  async load(): Promise<void> {
    this.outcome.set(null);
    try {
      const v = await this.bff.shellOptions(this.domain());
      this.view.set(v);
      this.placement.set(v.menuPlacement);
      this.greeter.set(v.publicGreeter);
      this.homeApp.set(v.homeApp && HOME_APP_PLACEMENTS.includes(v.homeApp) ? v.homeApp : 'profile');
    } catch (e) {
      this.view.set(null);
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.outcome.set(null);
    try {
      const r = await this.bff.proposeShellOptions(this.domain(), this.greeter(), this.placement(), this.homeApp());
      this.outcome.set({
        kind: 'status',
        text: r.mode === 'pull-request'
          ? `Proposed as a pull request: ${r.reference}. Nothing changes until it is merged.`
          : `Written to ${r.reference}.`,
      });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    } finally {
      this.saving.set(false);
    }
  }
}
