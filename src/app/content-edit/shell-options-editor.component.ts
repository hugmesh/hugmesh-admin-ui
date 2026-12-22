import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BffService, MenuPlacement, ShellOptionsView } from '../bff.service';

/** What each menu position does, in words (the shell's own meaning of the four values). */
export const PLACEMENT_LABELS: Record<MenuPlacement, string> = {
  top: 'Top (the default)',
  left: 'Left sidebar on wide screens',
  right: 'Right sidebar on wide screens',
  bottom: 'Pinned along the bottom',
};

/**
 * "Menu & greeter" (SUPERADMIN): the per-domain shell options. Where the main menu sits, and whether
 * a visitor who is not signed in lands on the public greeter. Saving proposes a pull request (or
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
  readonly saving = signal(false);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);
  readonly labels = PLACEMENT_LABELS;

  async ngOnInit(): Promise<void> {
    try {
      const ds = await this.bff.listDomains();
      this.domains.set(ds.map((d) => d.clusterDomain));
      if (ds.length) { this.domain.set(ds[0].clusterDomain); await this.load(); }
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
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
    } catch (e) {
      this.view.set(null);
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    }
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.outcome.set(null);
    try {
      const r = await this.bff.proposeShellOptions(this.domain(), this.greeter(), this.placement());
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
