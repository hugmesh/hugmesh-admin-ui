import { Component, OnInit, computed, inject, input, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { BffService, DiscordInvited, DiscordPerson, DiscordServerRow } from './bff.service';
import { MfaStepUpDialogComponent } from './mfa/mfa-step-up-dialog.component';
import { isStepUpRequiredError } from './mfa/step-up-error';

/** A person who was picked, with the username their account will have. */
interface Picked extends DiscordPerson { wanted: string; problem: string }

const SHOWN = 30;
/** What the server takes in one go. */
export const AT_ONCE = 25;

/** The same rule as the server's: a Discord name as a username here. */
export function usernameFrom(discord: string): string {
  return discord.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^[^a-z]+|-+$/g, '').slice(0, 31);
}

/**
 * Invite chosen people from Discord (ADMIN): pick them from a server or by their Discord id, choose their roles, and
 * their accounts are ready with their Discord name and picture. That tells nobody anything. The link can be copied, and
 * the bot can write to one person, once. Results are inline text, never a dialog.
 */
@Component({
  selector: 'hug-discord-invite',
  standalone: true,
  imports: [FormsModule, MfaStepUpDialogComponent],
  templateUrl: './discord-invite.component.html',
  styleUrl: './discord-invite.component.scss',
})
export class DiscordInviteComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly servers = input<DiscordServerRow[]>([]);
  /** False when this address offers no Discord sign-in: a link from here would lead nowhere. */
  readonly signIn = input<boolean | null>(null);

  readonly server = signal('');
  readonly people = signal<DiscordPerson[] | null>(null);
  readonly peopleError = signal('');
  readonly search = signal('');
  readonly picked = signal<Picked[]>([]);
  readonly allowed = signal<string[]>([]);
  readonly roles = signal<string[]>([]);
  readonly invited = signal<DiscordInvited[]>([]);
  readonly invitedError = signal('');
  readonly busy = signal('');
  readonly outcome = signal<{ id: string; bad: boolean; text: string } | null>(null);
  readonly confirming = signal(false);
  /** The invited person whose message is being written, and the one whose invitation is about to be taken back. */
  readonly writing = signal('');
  readonly removing = signal('');
  otherId = '';
  text = '';

  readonly found = computed(() => {
    const words = this.search().trim().toLowerCase();
    return (this.people() ?? []).filter((p) => !words || `${p.name} ${p.username}`.toLowerCase().includes(words));
  });
  readonly shown = computed(() => this.found().slice(0, SHOWN));
  readonly full = computed(() => this.picked().length >= AT_ONCE);
  readonly link = `${window.location.origin}/bff/oauth/discord/start`;

  async ngOnInit(): Promise<void> {
    void this.bff.memberGrantableRoles().then((r) => this.allowed.set(r.filter((x) => x !== 'USER')));
    await this.loadInvited();
    const first = this.servers().find((s) => s.present);
    if (first) await this.show(first.id);
  }

  async show(server: string): Promise<void> {
    this.server.set(server);
    this.people.set(null);
    this.peopleError.set('');
    try {
      const people = await this.bff.discordPeople(server);
      if (this.server() === server) this.people.set(people);
    } catch (e) {
      if (this.server() === server) this.peopleError.set(this.words(e));
    }
  }

  async loadInvited(): Promise<void> {
    this.invitedError.set('');
    try {
      this.invited.set(await this.bff.discordInvited());
    } catch (e) {
      this.invitedError.set(this.words(e));
    }
  }

  stateOf(id: string): string {
    const i = this.invited().find((x) => x.id === id);
    return !i ? '' : i.joined ? 'has joined' : 'invited';
  }

  isPicked(id: string): boolean {
    return this.picked().some((p) => p.id === id);
  }

  pick(p: DiscordPerson, on: boolean): void {
    this.picked.update((all) => !on ? all.filter((x) => x.id !== p.id)
      : all.some((x) => x.id === p.id) || all.length >= AT_ONCE ? all : [...all, { ...p, wanted: usernameFrom(p.username), problem: '' }]);
  }

  rename(id: string, wanted: string): void {
    this.picked.update((all) => all.map((p) => (p.id === id ? { ...p, wanted, problem: '' } : p)));
  }

  role(r: string, on: boolean): void {
    this.roles.update((all) => (on ? [...all.filter((x) => x !== r), r] : all.filter((x) => x !== r)));
  }

  async addOther(): Promise<void> {
    const id = this.otherId.trim();
    if (!/^[0-9]{17,20}$/.test(id)) {
      this.outcome.set({ id: 'other', bad: true, text: 'A Discord id is a number with 17 to 20 digits.' });
      return;
    }
    await this.run('other', async () => {
      if (this.stateOf(id)) return `This person ${this.stateOf(id) === 'invited' ? 'is invited' : 'has joined'} already.`;
      const p = await this.bff.discordPerson(id);
      this.pick(p, true);
      this.otherId = '';
      return `${p.name} is on the list now.`;
    });
  }

  async prepare(): Promise<void> {
    if (!this.picked().length) return;
    await this.run('prepare', async () => {
      const done = await this.bff.prepareDiscordPeople(
        this.picked().map((p) => ({ id: p.id, username: p.wanted.trim() })), this.roles());
      const bad = new Map(done.filter((d) => d.error).map((d) => [d.id, d.error as string]));
      const good = done.length - bad.size;
      this.picked.update((all) => all.filter((p) => bad.has(p.id)).map((p) => ({ ...p, problem: bad.get(p.id)! })));
      await this.loadInvited();
      return `${good === 1 ? '1 account is' : `${good} accounts are`} ready.${bad.size ? ` ${bad.size} not: see the reason next to the name.` : ''} Nobody was written to.`;
    });
  }

  /** The confirmation was given: do the same again. */
  async confirmed(): Promise<void> {
    this.confirming.set(false);
    await this.prepare();
  }

  async copy(p: DiscordInvited): Promise<void> {
    await this.run(p.id, async () => {
      await navigator.clipboard.writeText(this.link);
      return `Link copied. It opens the account of ${p.name} only for ${p.name}, with their own Discord sign-in.`;
    });
  }

  write(p: DiscordInvited): void {
    this.outcome.set(null);
    this.removing.set('');
    this.text = `Hi ${p.name}, you are invited to ${window.location.host}. Your account is ready; sign in with Discord here: ${this.link}`;
    this.writing.set(p.id);
  }

  async send(p: DiscordInvited): Promise<void> {
    if (!this.text.trim()) return;
    await this.run(p.id, async () => {
      try {
        await this.bff.writeToDiscordPerson(p.id, this.text.trim());
        this.writing.set('');
        return `Sent to ${p.name}.`;
      } finally {
        await this.loadInvited();
      }
    });
  }

  async takeBack(p: DiscordInvited): Promise<void> {
    await this.run(p.id, async () => {
      await this.bff.withdrawDiscordPerson(p.id);
      this.removing.set('');
      await this.loadInvited();
      this.outcome.set(null);
      return '';
    });
  }

  private async run(id: string, work: () => Promise<string>): Promise<void> {
    if (this.busy()) return;
    this.busy.set(id);
    this.outcome.set(null);
    try {
      const text = await work();
      if (text) this.outcome.set({ id, bad: false, text });
    } catch (e) {
      if (id === 'prepare' && isStepUpRequiredError(e)) this.confirming.set(true);
      else this.outcome.set({ id, bad: true, text: this.words(e) });
    } finally {
      this.busy.set('');
    }
  }

  private words(e: unknown): string {
    return e instanceof Error ? e.message : String(e);
  }
}
