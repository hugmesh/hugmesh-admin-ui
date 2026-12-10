import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BffService } from './bff.service';
import { MfaStepUpDialogComponent } from './mfa/mfa-step-up-dialog.component';
import { isStepUpRequiredError } from './mfa/step-up-error';

/**
 * Add a member with a first password, reset an existing member's password, and give or take a role. Admins, superadmins and moderators use the same
 * endpoints; admin-bff decides which roles each may hand out. The new member must change the password at first
 * sign-in. A refusal that asks for a fresh MFA opens the platform's challenge in place and repeats the request.
 */
@Component({
  selector: 'hug-members',
  standalone: true,
  imports: [CommonModule, FormsModule, MfaStepUpDialogComponent],
  templateUrl: './members.component.html',
})
export class MembersComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly allowed = signal<string[]>([]);
  readonly busy = signal(false);
  readonly createError = signal('');
  readonly roleError = signal('');
  readonly roleDone = signal('');
  readonly created = signal<{ username: string; password: string | null; roles: string[] } | null>(null);
  readonly resetError = signal('');
  readonly reset = signal<{ username: string; password: string | null } | null>(null);
  readonly challenge = signal<null | { action: string; retry: () => Promise<void> }>(null);

  username = '';
  email = '';
  password = '';
  chosen: Record<string, boolean> = {};
  resetUser = '';
  resetPassword = '';
  roleUser = '';
  role = '';

  async ngOnInit(): Promise<void> {
    this.allowed.set((await this.bff.memberGrantableRoles()).filter((r) => r !== 'USER'));
    this.role = this.allowed()[0] ?? '';
  }

  create(): Promise<void> {
    const roles = this.allowed().filter((r) => this.chosen[r]);
    return this.run('add a member', this.createError, async () => {
      this.created.set(null);
      this.created.set(await this.bff.memberCreate({
        username: this.username.trim(), email: this.email.trim() || null, password: this.password || null, roles,
      }));
      this.password = '';
    });
  }

  /** Give an existing member a new first password (they must change it at the next sign-in). */
  resetMember(): Promise<void> {
    return this.run('reset a password', this.resetError, async () => {
      this.reset.set(null);
      const done = await this.bff.memberResetPassword(this.resetUser.trim().toLowerCase(), this.resetPassword || null);
      this.reset.set({ username: done.username, password: done.password });
      this.resetPassword = '';
    });
  }

  change(grant: boolean): Promise<void> {
    return this.run('change a role', this.roleError, async () => {
      this.roleDone.set('');
      await this.bff.memberRole(this.role, this.roleUser.trim().toLowerCase(), grant);
      this.roleDone.set(`${grant ? 'Gave' : 'Took'} ${this.role} ${grant ? 'to' : 'from'} ${this.roleUser.trim()}.`);
    });
  }

  async onStepUpSatisfied(): Promise<void> {
    const c = this.challenge();
    this.challenge.set(null);
    if (c) await c.retry();
  }

  onStepUpDismissed(): void {
    this.challenge.set(null);
  }

  private async run(action: string, error: { set(v: string): void }, fn: () => Promise<void>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    error.set('');
    try {
      await fn();
    } catch (e) {
      if (isStepUpRequiredError(e)) {
        this.busy.set(false);
        this.challenge.set({ action, retry: () => this.run(action, error, fn) });
        return;
      }
      error.set(e instanceof Error ? e.message : 'The change could not be made.');
    } finally {
      this.busy.set(false);
    }
  }
}
