import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { BackupRecord } from '../bff.service';
import { MfaStepUpDialogComponent } from '../mfa/mfa-step-up-dialog.component';
import { isStepUpRequiredError } from '../mfa/step-up-error';
import { BackupStore } from './backup-store.service';

/**
 * Admin "Recovery" view (ROLE_ADMIN only, route-guarded). Lists the available
 * backups (from cloud storage history AND any found on a connected USB device),
 * lets the admin select one, prompts for the decryption password when the backup
 * is encrypted, previews the scope that will be restored, then triggers the
 * restore and streams the worker's progress into an aria-live region.
 *
 * <p>SECURITY/a11y: the decryption password is handed straight to the BFF (which
 * verifies it against the stored PBKDF2 verifier — a wrong password is a 403 and
 * the key is never revealed) and is never stored/logged here; progress + errors
 * are announced via role=status / role=alert live regions.
 *
 * <p>STEP-UP: a restore overwrites live data, so the BFF's BackupStepUpGate guards it
 * just like the cloud-backup restore. A 403 carrying the "requires step-up" contract
 * opens the inline {@link MfaStepUpDialogComponent}; once the dialog reports success
 * the SAME restore is retried (no token is sent: the BFF reads the fresh MFA stamp off
 * this session). Any other failure is shown as an inline error.
 */
@Component({
  selector: 'hug-recovery',
  standalone: true,
  imports: [CommonModule, FormsModule, MfaStepUpDialogComponent],
  templateUrl: './recovery.component.html',
  styleUrl: './recovery.component.scss',
})
export class RecoveryComponent implements OnInit {
  readonly store = inject(BackupStore);

  readonly selected = signal<BackupRecord | null>(null);
  password = '';
  readonly error = signal<string>('');
  readonly starting = signal<boolean>(false);
  /** The step-up the last restore attempt asked for; non-null while the inline MFA
   *  dialog is open. `retry` re-runs the blocked restore once the dialog succeeds. */
  readonly stepUpChallenge = signal<null | { action: string; retry: () => Promise<void> }>(null);

  async ngOnInit(): Promise<void> {
    await Promise.all([this.store.refreshHistory(), this.store.refreshUsbDevices()]);
  }

  /** Only completed backups are restorable sources. */
  restorable(): BackupRecord[] {
    return this.store.history().filter((b) => b.status === 'COMPLETED');
  }

  select(rec: BackupRecord): void {
    this.selected.set(rec);
    this.password = '';
    this.error.set('');
    this.stepUpChallenge.set(null);
  }

  scopeList(rec: BackupRecord): string[] {
    return rec.scope ? rec.scope.split(',') : [];
  }

  async start(): Promise<void> {
    const rec = this.selected();
    if (!rec) { this.error.set('Select a backup to restore.'); return; }
    if (rec.encrypted && this.password.length < 8) {
      this.error.set('This backup is encrypted — enter its decryption password (at least 8 characters).');
      return;
    }
    this.error.set('');
    this.starting.set(true);
    try {
      await this.store.startRestore({
        backupId: rec.id,
        scope: null, // restore the source's full scope (preview shows it)
        password: rec.encrypted ? this.password : null,
      });
      this.password = '';
    } catch (e) {
      if (isStepUpRequiredError(e)) {
        this.stepUpChallenge.set({ action: 'Restoring this backup', retry: () => this.start() });
        return;
      }
      // The BFF returns "incorrect decryption password" (403) on a wrong password.
      this.error.set(e instanceof Error ? e.message : 'Restore could not be started.');
    } finally {
      this.starting.set(false);
    }
  }

  /** The inline step-up dialog reported success: retry the restore it was blocking. */
  async onStepUpSatisfied(): Promise<void> {
    const challenge = this.stepUpChallenge();
    this.stepUpChallenge.set(null);
    if (challenge) await challenge.retry();
  }

  /** The user cancelled the step-up dialog: drop the pending retry. */
  onStepUpDismissed(): void {
    this.stepUpChallenge.set(null);
  }
}
