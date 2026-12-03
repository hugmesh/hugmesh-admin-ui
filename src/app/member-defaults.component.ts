import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BffService, MemberDefaults, MemberDefaultsApplyResult } from './bff.service';

/**
 * "New member defaults" (ADMIN): which service roles every NEW member receives by default, so a
 * member can use the forum, chat and so on without an admin granting each role by hand. One
 * checkbox per service role; nothing is ticked until an admin opts in. Moderator and admin roles
 * are not offered (the BFF refuses them). A separate, preview-first action gives the same roles
 * to existing members who hold no service role. Results are inline text, never a dialog.
 */
@Component({
  selector: 'hug-member-defaults',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './member-defaults.component.html',
  styleUrl: './member-defaults.component.scss',
})
export class MemberDefaultsComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly saving = signal(false);
  readonly outcome = signal<{ kind: 'status' | 'alert'; text: string } | null>(null);
  readonly available = signal<[string, string][]>([]);
  readonly selected = signal<string[]>([]);
  private saved: string[] = [];
  readonly preview = signal<MemberDefaultsApplyResult | null>(null);
  readonly applying = signal(false);

  async ngOnInit(): Promise<void> {
    try {
      this.load(await this.bff.memberDefaults());
    } catch (e) {
      this.loadError.set(e instanceof Error ? e.message : String(e));
    } finally {
      this.loading.set(false);
    }
  }

  private load(d: MemberDefaults): void {
    this.available.set(Object.entries(d.available));
    this.selected.set([...d.roles]);
    this.saved = [...d.roles];
  }

  isOn(role: string): boolean {
    return this.selected().includes(role);
  }

  toggle(role: string): void {
    this.selected.update((cur) => (cur.includes(role) ? cur.filter((r) => r !== role) : [...cur, role]));
    this.outcome.set(null);
    this.preview.set(null);
  }

  get dirty(): boolean {
    const a = [...this.selected()].sort().join(',');
    const b = [...this.saved].sort().join(',');
    return a !== b;
  }

  async save(): Promise<void> {
    this.saving.set(true);
    this.outcome.set(null);
    try {
      const d = await this.bff.setMemberDefaults(this.selected());
      this.load(d);
      this.outcome.set({
        kind: 'status',
        text: d.enabled
          ? `Saved. New members will receive: ${d.roles.join(', ')}.`
          : 'Saved. New members receive no service roles by default.',
      });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: e instanceof Error ? e.message : String(e) });
    } finally {
      this.saving.set(false);
    }
  }

  async previewExisting(): Promise<void> {
    this.applying.set(true);
    this.outcome.set(null);
    try {
      this.preview.set(await this.bff.applyMemberDefaultsToExisting(true));
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: e instanceof Error ? e.message : String(e) });
    } finally {
      this.applying.set(false);
    }
  }

  async applyExisting(): Promise<void> {
    this.applying.set(true);
    this.outcome.set(null);
    try {
      const r = await this.bff.applyMemberDefaultsToExisting(false);
      this.preview.set(null);
      this.outcome.set({ kind: 'status', text: `Done. ${r.applied} existing member${r.applied === 1 ? '' : 's'} received the defaults.` });
    } catch (e) {
      this.outcome.set({ kind: 'alert', text: e instanceof Error ? e.message : String(e) });
    } finally {
      this.applying.set(false);
    }
  }
}
