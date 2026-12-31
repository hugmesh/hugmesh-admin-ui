import { ComponentFixture, TestBed } from '@angular/core/testing';
import { DiscordServersComponent } from './discord-servers.component';
import { BffService, DiscordServers } from './bff.service';

const page = (open: boolean, over: Partial<DiscordServers> = {}): DiscordServers => ({
  state: 'ok', inviteUrl: 'https://discord.com/oauth2/authorize?client_id=1',
  servers: [{ id: '11', name: 'Book club', open, present: true, channels: [{ id: '5', name: 'general' }, { id: '6', name: 'news' }] }], ...over,
});

describe('DiscordServersComponent', () => {
  let fixture: ComponentFixture<DiscordServersComponent>;
  let bff: jasmine.SpyObj<BffService>;

  const settle = async () => {
    for (let i = 0; i < 2; i++) { await new Promise((done) => setTimeout(done)); fixture.detectChanges(); }
    await fixture.whenStable();
  };
  const q = (id: string) => fixture.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;
  const click = async (id: string) => { q(id)!.click(); fixture.detectChanges(); await settle(); };

  async function setup(first: DiscordServers | Error, signIn = true) {
    bff = jasmine.createSpyObj<BffService>('BffService', ['discordServers', 'setDiscordServerOpen', 'announceOnDiscord', 'discordSignInOffered',
      'memberGrantableRoles', 'discordPeople', 'discordInvited']);
    bff.memberGrantableRoles.and.resolveTo([]); bff.discordPeople.and.resolveTo([]); bff.discordInvited.and.resolveTo([]);
    if (first instanceof Error) bff.discordServers.and.rejectWith(first); else bff.discordServers.and.resolveTo(first);
    bff.discordSignInOffered.and.resolveTo(signIn);
    await TestBed.configureTestingModule({ imports: [DiscordServersComponent], providers: [{ provide: BffService, useValue: bff }] }).compileComponents();
    fixture = TestBed.createComponent(DiscordServersComponent);
    fixture.detectChanges();
    await settle();
  }

  it('opens a server and says what that means', async () => {
    await setup(page(false));
    expect(q('ds-write-11')).toBeNull();
    bff.setDiscordServerOpen.and.resolveTo(page(true));
    await click('ds-toggle-11');
    expect(bff.setDiscordServerOpen).toHaveBeenCalledOnceWith('11', true);
    expect(q('ds-outcome')!.textContent).toContain('Everyone in Book club can now join');
    expect(q('ds-server-11')!.textContent).toContain('Open to all members');
  });

  it('posts the join link in the chosen channel', async () => {
    await setup(page(true));
    await click('ds-write-11');
    expect((q('ds-text') as HTMLTextAreaElement).value).toContain(`${window.location.origin}/login`);
    const channel = q('ds-channel') as HTMLSelectElement;
    channel.value = '6'; channel.dispatchEvent(new Event('change'));
    bff.announceOnDiscord.and.resolveTo();
    await click('ds-post');
    expect(bff.announceOnDiscord.calls.mostRecent().args.slice(0, 2)).toEqual(['11', '6']);
    expect(q('ds-outcome')!.textContent).toContain('Posted in #news');
    expect(q('ds-form')).toBeNull();
  });

  it('keeps the message and shows the reason when Discord refuses it', async () => {
    await setup(page(true));
    await click('ds-write-11');
    bff.announceOnDiscord.and.rejectWith(new Error('the bot may not be allowed to write there'));
    await click('ds-post');
    expect(q('ds-outcome')!.getAttribute('role')).toBe('alert');
    expect(q('ds-outcome')!.textContent).toContain('may not be allowed');
    expect(q('ds-form')).not.toBeNull();
  });

  it('says when Discord sign-in is off, and nothing about it when it is on', async () => {
    await setup(page(false), false);
    expect(q('ds-no-signin')).not.toBeNull();
    TestBed.resetTestingModule();
    await setup(page(false));
    expect(q('ds-no-signin')).toBeNull();
  });

  it('tells "no bot", "no answer" and "no server" apart', async () => {
    await setup(page(false, { state: 'not-set-up', inviteUrl: null, servers: [] }));
    expect(q('ds-not-set-up')).not.toBeNull();
    expect(q('ds-add-bot')).toBeNull();
    for (const [state, id] of [['unreachable', 'ds-unreachable'], ['ok', 'ds-none']] as const) {
      TestBed.resetTestingModule();
      await setup(page(false, { state, servers: [] }));
      expect(q(id)).withContext(state).not.toBeNull();
    }
  });

  it('can still close a server the bot has left', async () => {
    const gone = page(true); gone.servers[0] = { ...gone.servers[0], present: false, channels: [] };
    await setup(gone);
    expect(q('ds-write-11')).toBeNull();
    bff.setDiscordServerOpen.and.resolveTo(page(false, { servers: [] }));
    await click('ds-toggle-11');
    expect(bff.setDiscordServerOpen).toHaveBeenCalledOnceWith('11', false);
  });

  it('offers to try again when the page cannot load', async () => {
    await setup(new Error('Could not load the Discord servers (HTTP 500).'));
    expect(q('ds-load-error')!.textContent).toContain('HTTP 500');
  });
});
