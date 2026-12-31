import { Component, OnInit, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BffService, DiscordServerRow, DiscordServers } from './bff.service';
import { DiscordInviteComponent } from './discord-invite.component';

/**
 * "Discord servers" (ADMIN): let everyone in a Discord server join this mesh without inviting them one by one, and
 * post the join link there. The mesh's Discord bot is asked who is a member when somebody signs up. Results are
 * inline text, never a dialog.
 */
@Component({
  selector: 'hug-discord-servers',
  standalone: true,
  imports: [FormsModule, DiscordInviteComponent],
  templateUrl: './discord-servers.component.html',
  styleUrl: './discord-servers.component.scss',
})
export class DiscordServersComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly loading = signal(true);
  readonly loadError = signal('');
  readonly data = signal<DiscordServers | null>(null);
  /** Whether the login page offers "Sign in with Discord" here; null while unknown. */
  readonly discordSignIn = signal<boolean | null>(null);
  /** The server a request is running for. */
  readonly busy = signal('');
  readonly outcome = signal<{ id: string; bad: boolean; text: string } | null>(null);
  /** The server whose join message is being written. */
  readonly writing = signal('');
  channelId = '';
  text = '';

  async ngOnInit(): Promise<void> {
    void this.bff.discordSignInOffered().then((on) => this.discordSignIn.set(on));
    await this.reload();
  }

  async reload(): Promise<void> {
    this.loading.set(true);
    this.loadError.set('');
    try {
      this.data.set(await this.bff.discordServers());
    } catch (e) {
      this.loadError.set(this.words(e));
    } finally {
      this.loading.set(false);
    }
  }

  async setOpen(s: DiscordServerRow, open: boolean): Promise<void> {
    await this.run(s, async () => {
      this.data.set(await this.bff.setDiscordServerOpen(s.id, open));
      if (!open) this.writing.set('');
      return open
        ? `Everyone in ${s.name} can now join by signing in with Discord.`
        : `Members of ${s.name} can no longer join on their own. Accounts they already have stay.`;
    });
  }

  write(s: DiscordServerRow): void {
    this.outcome.set(null);
    this.channelId = s.channels[0]?.id ?? '';
    this.text = `You are all invited to join us at ${window.location.origin}/login. Choose "Discord" there to sign in.`;
    this.writing.set(s.id);
  }

  async post(s: DiscordServerRow): Promise<void> {
    if (!this.channelId || !this.text.trim()) {
      this.outcome.set({ id: s.id, bad: true, text: 'Choose a channel and write a message.' });
      return;
    }
    const channel = s.channels.find((c) => c.id === this.channelId)?.name ?? '';
    await this.run(s, async () => {
      await this.bff.announceOnDiscord(s.id, this.channelId, this.text.trim());
      this.writing.set('');
      return `Posted in #${channel}.`;
    });
  }

  private async run(s: DiscordServerRow, work: () => Promise<string>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(s.id);
    this.outcome.set(null);
    try {
      this.outcome.set({ id: s.id, bad: false, text: await work() });
    } catch (e) {
      this.outcome.set({ id: s.id, bad: true, text: this.words(e) });
    } finally {
      this.busy.set('');
    }
  }

  private words(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
  }
}
