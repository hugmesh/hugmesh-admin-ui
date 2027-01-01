import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BffService, AppAttributesView } from '../bff.service';

/** The apps that declare settings (the BFF refuses any other name). */
export const SETTINGS_APPS = ['akkoma', 'tuwunel', 'phpbb', 'games', 'owncast', 'tube', 'character-studio', 'character-forge', 'home', 'shell'];

/**
 * "App settings" (SUPERADMIN): edit the declared settings of one app for one domain. Only keys
 * the app declares are shown. A secret setting is the NAME of a secret (never its value); the
 * BFF refuses anything else. Saving proposes a pull request.
 */
@Component({
  selector: 'hug-app-settings-editor',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './app-settings-editor.component.html',
  styleUrl: './app-settings-editor.component.scss',
})
export class AppSettingsEditorComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly apps = SETTINGS_APPS;
  readonly domains = signal<string[]>([]);
  readonly domain = signal('');
  readonly app = signal(SETTINGS_APPS[0]);
  readonly view = signal<AppAttributesView | null>(null);
  readonly values = signal<Record<string, unknown>>({});
  readonly saving = signal(false);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);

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

  async pick(kind: 'app' | 'domain', value: string): Promise<void> {
    (kind === 'app' ? this.app : this.domain).set(value);
    await this.load();
  }

  async load(): Promise<void> {
    this.outcome.set(null);
    try {
      const v = await this.bff.appAttributes(this.app(), this.domain());
      this.view.set(v);
      this.values.set({ ...v.values });
    } catch (e) {
      this.view.set(null);
      this.outcome.set({ kind: 'alert', text: this.msg(e) });
    }
  }

  set(key: string, value: unknown): void {
    this.values.update((m) => ({ ...m, [key]: value }));
    this.outcome.set(null);
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.outcome.set(null);
    try {
      const r = await this.bff.proposeAppAttributes(this.app(), this.domain(), this.values());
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
