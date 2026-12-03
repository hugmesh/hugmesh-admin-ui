import { Component, OnInit, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { BffService, ExtensionNodeRow } from './bff.service';

/** What the screen shows. */
type View =
  | { kind: 'loading' }
  | { kind: 'dark' }
  | { kind: 'error'; reason: string }
  | { kind: 'ready' };

/**
 * Mesh-extension pools (ADMIN/SUPERADMIN): the desktops and edge devices that joined the
 * mesh's cluster (hugmesh-generator docs/MESH-EXTENSION.md). Each joins tainted, so nothing
 * runs on someone's machine until an admin adds it here to an AI task, or, for a node with
 * edge AI, to the agents' GPU pool. admin-bff is authoritative; it ships dark, which this
 * screen says instead of offering changes that would answer 503.
 */
@Component({
  selector: 'hug-extension-pools',
  standalone: true,
  imports: [CommonModule],
  templateUrl: './extension-pools.component.html',
  styleUrl: './extension-pools.component.scss',
})
export class ExtensionPoolsComponent implements OnInit {
  private readonly bff = inject(BffService);

  readonly view = signal<View>({ kind: 'loading' });
  readonly nodes = signal<ExtensionNodeRow[]>([]);
  readonly pools = signal<string[]>([]);
  /** `node|pool` while a change is in flight. */
  readonly busy = signal<string | null>(null);
  /** The last change's outcome, shown beside the table. */
  readonly note = signal<{ ok: boolean; text: string } | null>(null);

  async ngOnInit(): Promise<void> {
    await this.load();
  }

  async load(): Promise<void> {
    this.view.set({ kind: 'loading' });
    try {
      const v = await this.bff.extensionPools();
      this.pools.set(v.pools);
      this.nodes.set(v.nodes);
      this.view.set(v.enabled ? { kind: 'ready' } : { kind: 'dark' });
    } catch (e) {
      this.view.set({ kind: 'error', reason: errorText(e) });
    }
  }

  /** A readable name for a pool id. */
  poolLabel(pool: string): string {
    if (pool === 'agent-gpu') return "Agents' GPU pool";
    return pool.startsWith('ai-task:') ? `AI task: ${pool.slice('ai-task:'.length)}` : pool;
  }

  inPool(node: ExtensionNodeRow, pool: string): boolean {
    return node.pools.includes(pool);
  }

  /** The GPU pool is for nodes that serve edge AI; the BFF refuses the rest (409). */
  canJoin(node: ExtensionNodeRow, pool: string): boolean {
    return pool !== 'agent-gpu' || node.edgeAi;
  }

  isBusy(node: ExtensionNodeRow, pool: string): boolean {
    return this.busy() === `${node.name}|${pool}`;
  }

  async toggle(node: ExtensionNodeRow, pool: string): Promise<void> {
    if (this.busy()) return;
    const joining = !this.inPool(node, pool);
    if (joining && !this.canJoin(node, pool)) return;
    this.busy.set(`${node.name}|${pool}`);
    this.note.set(null);
    try {
      const after = joining
        ? await this.bff.addToExtensionPool(node.name, pool)
        : await this.bff.removeFromExtensionPool(node.name, pool);
      this.nodes.update(list => list.map(n => (n.name === after.name ? after : n)));
      this.note.set({
        ok: true,
        text: joining
          ? `${node.name} is in ${this.poolLabel(pool)}.`
          : `${node.name} left ${this.poolLabel(pool)}.`,
      });
    } catch (e) {
      this.note.set({ ok: false, text: `${node.name}: ${errorText(e)}` });
    } finally {
      this.busy.set(null);
    }
  }
}

function errorText(e: unknown): string {
  return e instanceof Error && e.message ? e.message : 'the request failed';
}
