import { ComponentFixture, TestBed } from '@angular/core/testing';
import { BffService, ThemePolicyRuleView } from '../bff.service';
import { ThemePolicyComponent, describeRule } from './theme-policy.component';

const rule = (over: Partial<ThemePolicyRuleView> = {}): ThemePolicyRuleView => ({
  domain: 'brandx', scope: 'domain', subject: '_', allowed: null, forced: null, defaultTheme: null, updatedBy: 'ada', ...over,
});

describe('describeRule', () => {
  it('says what a rule does in plain words', () => {
    expect(describeRule(rule({ forced: 'calm' }))).toBe('Forces calm');
    expect(describeRule(rule())).toBe('May pick any theme');
    expect(describeRule(rule({ allowed: ['a'] }))).toBe('May pick 1 theme');
    expect(describeRule(rule({ allowed: ['a', 'b'], defaultTheme: 'a' }))).toBe('May pick 2 themes, starts on a');
  });
});

describe('ThemePolicyComponent', () => {
  let fixture: ComponentFixture<ThemePolicyComponent>;
  let c: ThemePolicyComponent;
  let bff: jasmine.SpyObj<BffService>;
  const el = () => fixture.nativeElement as HTMLElement;

  beforeEach(async () => {
    bff = jasmine.createSpyObj<BffService>('BffService',
      ['themePolicyRules', 'themePolicyPut', 'themePolicyDelete', 'themePolicyResolve']);
    bff.themePolicyRules.and.resolveTo([rule({ forced: 'calm' }), rule({ scope: 'role', subject: 'USER', allowed: ['a', 'b'] })]);
    bff.themePolicyPut.and.resolveTo();
    bff.themePolicyDelete.and.resolveTo();
    bff.themePolicyResolve.and.resolveTo({ theme: 'calm', forced: true, source: 'domain', allowedAll: false, allowed: ['calm'] });
    await TestBed.configureTestingModule({
      imports: [ThemePolicyComponent], providers: [{ provide: BffService, useValue: bff }],
    }).compileComponents();
    fixture = TestBed.createComponent(ThemePolicyComponent);
    c = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('loads and describes the rules of the named domain', async () => {
    c.domain.set('brandx');
    await c.load();
    fixture.detectChanges();
    expect(bff.themePolicyRules).toHaveBeenCalledWith('brandx');
    expect(el().querySelector('[data-rule="domain:_"]')!.textContent).toContain('Forces calm');
    expect(el().querySelector('[data-rule="role:USER"]')!.textContent).toContain('May pick 2 themes');
  });

  it('shows a plain empty state and asks for a domain first', async () => {
    expect(c.problem()).toBe('Enter a domain first.');
    bff.themePolicyRules.and.resolveTo([]);
    c.domain.set('brandx');
    await c.load();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="policy-empty"]')!.textContent).toContain('Everyone');
  });

  it('refuses a rule that contradicts itself before it is sent', () => {
    c.domain.set('brandx');
    c.restrict.set(true);
    expect(c.problem()).toContain('at least one theme');
    c.toggle('a', true);
    c.forced.set('b');
    expect(c.problem()).toContain('must be one of the allowed');
    c.forced.set('a');
    expect(c.problem()).toBe('');
    c.scope.set('role');
    expect(c.problem()).toContain('Name the role');
  });

  it('saves a domain rule with subject "_" and the chosen limits, then reloads', async () => {
    c.domain.set('brandx');
    c.restrict.set(true);
    c.toggle('b', true); c.toggle('a', true);
    c.defaultTheme.set('a');
    await c.save();
    expect(bff.themePolicyPut).toHaveBeenCalledWith('brandx', 'domain', '_', { allowed: ['a', 'b'], forced: null, defaultTheme: 'a' });
    expect(bff.themePolicyRules).toHaveBeenCalled();
    expect(c.notice()).toContain('Rule saved');
  });

  it('an unrestricted rule sends allowed as null, not an empty list', async () => {
    c.domain.set('brandx');
    c.forced.set('calm');
    await c.save();
    expect(bff.themePolicyPut).toHaveBeenCalledWith('brandx', 'domain', '_', { allowed: null, forced: 'calm', defaultTheme: null });
  });

  it('edit loads a rule into the form; remove deletes it', async () => {
    c.domain.set('brandx');
    await c.load();
    c.edit(rule({ scope: 'role', subject: 'USER', allowed: ['a'], forced: null, defaultTheme: 'a' }));
    expect(c.scope()).toBe('role');
    expect(c.subject()).toBe('USER');
    expect(c.restrict()).toBeTrue();
    expect([...c.allowed()]).toEqual(['a']);
    await c.remove(rule({ scope: 'role', subject: 'USER' }));
    expect(bff.themePolicyDelete).toHaveBeenCalledWith('brandx', 'role', 'USER');
  });

  it('shows a server refusal instead of swallowing it', async () => {
    bff.themePolicyPut.and.rejectWith(new Error('forced theme is not in the catalogue'));
    c.domain.set('brandx');
    await c.save();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="policy-error"]')!.textContent).toContain('not in the catalogue');
  });

  it('previews what a member would get', async () => {
    c.domain.set('brandx');
    c.previewMember.set('m1');
    await c.preview();
    fixture.detectChanges();
    expect(bff.themePolicyResolve).toHaveBeenCalledWith('brandx', 'USER', 'm1');
    const t = el().querySelector('[data-testid="preview-outcome"]')!.textContent!;
    expect(t).toContain('calm');
    expect(t).toContain('cannot change it');
  });

  it('shows how the forced or starting theme looks while a rule is edited', () => {
    expect(el().querySelector('[data-testid="policy-preview"]')).toBeNull();
    c.defaultTheme.set('ocean');
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="policy-preview"]')!.textContent).toContain('Ocean');
    expect(el().querySelector('[data-testid="policy-preview"] hug-theme-preview')).not.toBeNull();
    c.forced.set('trans');
    fixture.detectChanges();
    expect(c.editedTheme()).toBe('trans');
    expect(el().querySelector('[data-testid="policy-preview"]')!.textContent).toContain('forces it on');
  });

  it('shows how the theme a member would get looks', async () => {
    bff.themePolicyResolve.and.resolveTo({ theme: 'trans', forced: false, source: 'member', allowedAll: true, allowed: [] });
    c.domain.set('brandx');
    await c.preview();
    fixture.detectChanges();
    expect(el().querySelector('[data-testid="preview-outcome"]')!.textContent).toContain('Transgender');
    expect(el().querySelector('[data-testid="preview-outcome-look"]')).not.toBeNull();
  });
});
