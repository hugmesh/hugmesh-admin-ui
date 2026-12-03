import { TestBed } from '@angular/core/testing';
import { ExtensionPoolsComponent } from './extension-pools.component';
import { BffService, ExtensionNodeRow, ExtensionPoolsView } from './bff.service';

/** The mesh-extension pools screen: what it shows, and what each click asks the BFF. */
describe('ExtensionPoolsComponent', () => {
  const desk: ExtensionNodeRow = { name: 'desk-7', admin: 'dana', edgeAi: true, gpuShare: 30, pools: [] };
  const plain: ExtensionNodeRow = { name: 'desk-8', admin: 'dana', edgeAi: false, gpuShare: null, pools: [] };
  const POOLS = ['agent-gpu', 'ai-task:edge-ai-analysis', 'ai-task:edge-ai-tts'];
  let bff: jasmine.SpyObj<BffService>;

  async function render(view: ExtensionPoolsView | Error) {
    bff = jasmine.createSpyObj<BffService>('BffService',
      ['extensionPools', 'addToExtensionPool', 'removeFromExtensionPool']);
    if (view instanceof Error) bff.extensionPools.and.rejectWith(view);
    else bff.extensionPools.and.resolveTo(view);
    await TestBed.configureTestingModule({
      imports: [ExtensionPoolsComponent],
      providers: [{ provide: BffService, useValue: bff }],
    }).compileComponents();
    const fixture = TestBed.createComponent(ExtensionPoolsComponent);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
    return fixture;
  }

  const q = (f: { nativeElement: HTMLElement }, id: string) =>
    f.nativeElement.querySelector(`[data-testid="${id}"]`) as HTMLElement | null;

  it('lists the nodes with one box per pool', async () => {
    const f = await render({ enabled: true, pools: POOLS, nodes: [desk, plain] });
    expect(q(f, 'ep-table')).not.toBeNull();
    expect(q(f, 'ep-node-desk-7')!.textContent).toContain('30% of the GPU');
    expect(q(f, 'ep-toggle-desk-7-agent-gpu')).not.toBeNull();
    expect(q(f, 'ep-toggle-desk-8-ai-task:edge-ai-tts')).not.toBeNull();
  });

  it('a node without edge AI cannot be ticked into the GPU pool', async () => {
    const f = await render({ enabled: true, pools: POOLS, nodes: [plain] });
    const box = q(f, 'ep-toggle-desk-8-agent-gpu') as HTMLInputElement;
    expect(box.disabled).toBeTrue();
    await f.componentInstance.toggle(plain, 'agent-gpu');
    expect(bff.addToExtensionPool).not.toHaveBeenCalled();
  });

  it('ticking adds the node to the pool and shows the result', async () => {
    const f = await render({ enabled: true, pools: POOLS, nodes: [desk] });
    bff.addToExtensionPool.and.resolveTo({ ...desk, pools: ['agent-gpu'] });
    await f.componentInstance.toggle(desk, 'agent-gpu');
    f.detectChanges();
    expect(bff.addToExtensionPool).toHaveBeenCalledWith('desk-7', 'agent-gpu');
    expect((q(f, 'ep-toggle-desk-7-agent-gpu') as HTMLInputElement).checked).toBeTrue();
    expect(q(f, 'ep-note')!.textContent).toContain("desk-7 is in Agents' GPU pool");
  });

  it('unticking removes the node from an AI task', async () => {
    const inTask = { ...desk, pools: ['ai-task:edge-ai-analysis'] };
    const f = await render({ enabled: true, pools: POOLS, nodes: [inTask] });
    bff.removeFromExtensionPool.and.resolveTo({ ...desk, pools: [] });
    await f.componentInstance.toggle(inTask, 'ai-task:edge-ai-analysis');
    expect(bff.removeFromExtensionPool).toHaveBeenCalledWith('desk-7', 'ai-task:edge-ai-analysis');
  });

  it("a refused change shows the BFF's reason and leaves the node as it was", async () => {
    const f = await render({ enabled: true, pools: POOLS, nodes: [desk] });
    bff.addToExtensionPool.and.rejectWith(new Error('desk-7 has no edge AI'));
    await f.componentInstance.toggle(desk, 'agent-gpu');
    f.detectChanges();
    expect(q(f, 'ep-note')!.textContent).toContain('has no edge AI');
    expect(f.componentInstance.nodes()[0].pools).toEqual([]);
  });

  it('with pools dark, says so and offers no boxes', async () => {
    const f = await render({ enabled: false, pools: POOLS, nodes: [] });
    expect(q(f, 'ep-dark')!.textContent).toContain('app.extension-pools.enabled');
    expect(q(f, 'ep-table')).toBeNull();
  });

  it('a failed load is an alert, not an empty table', async () => {
    const f = await render(new Error('forbidden'));
    expect(q(f, 'ep-error')!.textContent).toContain('forbidden');
    expect(q(f, 'ep-table')).toBeNull();
  });
});
