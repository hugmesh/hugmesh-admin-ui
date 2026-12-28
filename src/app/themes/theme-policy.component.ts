import { Component, OnInit, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BffService, ThemePolicyOutcome, ThemePolicyRuleView, ThemePolicyScope } from '../bff.service';
import { THEME_PRESETS } from './theme-catalogue';
import { ThemePreviewComponent } from './theme-preview.component';

/** The one-line description of what a rule does, shared by the table and the specs. */
export function describeRule(r: Pick<ThemePolicyRuleView, 'allowed' | 'forced' | 'defaultTheme'>): string {
  if (r.forced) return `Forces ${r.forced}`;
  const parts: string[] = [];
  parts.push(r.allowed == null ? 'May pick any theme' : `May pick ${r.allowed.length} theme${r.allowed.length === 1 ? '' : 's'}`);
  if (r.defaultTheme) parts.push(`starts on ${r.defaultTheme}`);
  return parts.join(', ');
}

/** The order precedence runs in, spelled out so an admin can read it (member beats role beats domain). */
export const PRECEDENCE = 'A forced theme on a member beats one on a role, which beats one on the domain.';

/**
 * Admin page for the theme policy (hugmesh-generator#1583): which themes members may choose, which is
 * forced, and what each starts on, per domain, role or member. The server enforces it; this page edits
 * the rules and previews what a given member would see ("who is affected") before anything is saved.
 */
@Component({
  selector: 'hug-theme-policy',
  standalone: true,
  imports: [CommonModule, FormsModule, ThemePreviewComponent],
  templateUrl: './theme-policy.component.html',
  styleUrl: './theme-policy.component.scss',
})
export class ThemePolicyComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly presets = THEME_PRESETS;
  readonly precedence = PRECEDENCE;
  readonly describe = describeRule;

  readonly domain = signal('');
  readonly rules = signal<ThemePolicyRuleView[]>([]);
  readonly loading = signal(false);
  readonly error = signal('');
  readonly notice = signal('');

  // The rule being edited.
  readonly scope = signal<ThemePolicyScope>('domain');
  readonly subject = signal('');
  readonly restrict = signal(false);
  readonly allowed = signal<Set<string>>(new Set());
  readonly forced = signal('');
  readonly defaultTheme = signal('');

  // The preview.
  readonly previewRoles = signal('USER');
  readonly previewMember = signal('');
  readonly outcome = signal<ThemePolicyOutcome | null>(null);

  /** The theme the rule being edited would put members on: the forced one, else the one they start on. */
  readonly editedTheme = computed(() => this.forced() || this.defaultTheme());
  readonly labelOf = (id: string): string => THEME_PRESETS.find((p) => p.id === id)?.label ?? id;

  readonly subjectNeeded = computed(() => this.scope() !== 'domain');
  readonly problem = computed(() => {
    if (!this.domain().trim()) return 'Enter a domain first.';
    if (this.subjectNeeded() && !this.subject().trim()) return this.scope() === 'role' ? 'Name the role, such as ADMIN.' : 'Name the member.';
    if (this.restrict() && this.allowed().size === 0) return 'Choose at least one theme, or untick "Limit the choice".';
    const f = this.forced();
    if (f && this.restrict() && !this.allowed().has(f)) return 'The forced theme must be one of the allowed themes.';
    return '';
  });

  async ngOnInit(): Promise<void> { /* nothing to load until a domain is named */ }

  async load(): Promise<void> {
    if (!this.domain().trim()) return;
    this.loading.set(true);
    this.error.set('');
    try {
      this.rules.set(await this.bff.themePolicyRules(this.domain().trim()));
    } catch (e) {
      this.error.set(this.messageOf(e));
    } finally {
      this.loading.set(false);
    }
  }

  toggle(id: string, on: boolean): void {
    const next = new Set(this.allowed());
    if (on) next.add(id); else next.delete(id);
    this.allowed.set(next);
  }

  edit(r: ThemePolicyRuleView): void {
    this.scope.set(r.scope);
    this.subject.set(r.scope === 'domain' ? '' : r.subject);
    this.restrict.set(r.allowed != null);
    this.allowed.set(new Set(r.allowed ?? []));
    this.forced.set(r.forced ?? '');
    this.defaultTheme.set(r.defaultTheme ?? '');
  }

  async save(): Promise<void> {
    if (this.problem()) { this.error.set(this.problem()); return; }
    this.error.set(''); this.notice.set('');
    const subject = this.scope() === 'domain' ? '_' : this.subject().trim();
    try {
      await this.bff.themePolicyPut(this.domain().trim(), this.scope(), subject, {
        allowed: this.restrict() ? [...this.allowed()].sort() : null,
        forced: this.forced() || null,
        defaultTheme: this.defaultTheme() || null,
      });
      this.notice.set('Rule saved. Members see it the next time they open their profile or save a theme.');
      await this.load();
    } catch (e) {
      this.error.set(this.messageOf(e));
    }
  }

  async remove(r: ThemePolicyRuleView): Promise<void> {
    this.error.set(''); this.notice.set('');
    try {
      await this.bff.themePolicyDelete(r.domain, r.scope, r.scope === 'domain' ? '_' : r.subject);
      this.notice.set('Rule removed.');
      await this.load();
    } catch (e) {
      this.error.set(this.messageOf(e));
    }
  }

  async preview(): Promise<void> {
    this.error.set('');
    try {
      this.outcome.set(await this.bff.themePolicyResolve(
        this.domain().trim(), this.previewRoles().trim(), this.previewMember().trim()));
    } catch (e) {
      this.error.set(this.messageOf(e));
    }
  }

  private messageOf(e: unknown): string {
    return e instanceof Error && e.message ? e.message : 'That did not work. Try again.';
  }
}
