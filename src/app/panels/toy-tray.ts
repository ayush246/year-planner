import { Component, output, signal } from '@angular/core';
import { MatTooltipModule } from '@angular/material/tooltip';
import { CATEGORIES, CategoryId } from '../planner/plans';

export interface ToyMove {
  category: CategoryId;
  x: number;
  y: number;
}

const DRAG_SLOP = 6;

/** The kinds of plan as toys, to drag onto a day. Pressing one works too. */
@Component({
  selector: 'app-toy-tray',
  imports: [MatTooltipModule],
  host: { role: 'region', 'aria-label': 'Add a plan' },
  template: `
    <h2 class="wide">Drag onto a day</h2>
    @for (c of categories; track c.id) {
      <button
        type="button"
        [class.held]="held() === c.id"
        [attr.aria-label]="'Add to ' + c.name"
        (pointerdown)="press($event, c.id)"
        (pointermove)="drag($event)"
        (pointerup)="release($event)"
        (pointercancel)="stop()"
        (click)="click(c.id)"
      >
        <img [src]="'toys/' + c.id + '.png'" alt="" width="30" height="30" draggable="false" />
        <span>{{ c.name }}</span>
      </button>
    }
  `,
})
export class ToyTray {
  readonly grab = output<ToyMove>();
  readonly move = output<ToyMove>();
  readonly drop = output<CategoryId>();
  readonly cancel = output<void>();
  readonly pick = output<CategoryId>();

  protected readonly categories = CATEGORIES;
  protected readonly held = signal<CategoryId | null>(null);
  private start: { x: number; y: number; id: number; category: CategoryId } | null = null;
  private dragged = false;

  protected press(event: PointerEvent, category: CategoryId): void {
    if (event.button !== 0 || this.start) return;
    this.dragged = false;
    this.start = { x: event.clientX, y: event.clientY, id: event.pointerId, category };
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected drag(event: PointerEvent): void {
    const { start } = this;
    if (!start || start.id !== event.pointerId) return;
    const at = { category: start.category, x: event.clientX, y: event.clientY };
    if (this.held()) return this.move.emit(at);
    if (Math.hypot(at.x - start.x, at.y - start.y) < DRAG_SLOP) return;
    this.dragged = true;
    this.held.set(start.category);
    this.grab.emit(at);
  }

  protected release(event: PointerEvent): void {
    if (this.start?.id !== event.pointerId) return;
    const held = this.held();
    this.start = null;
    this.held.set(null);
    if (held) this.drop.emit(held);
  }

  protected stop(): void {
    this.start = null;
    if (this.held()) this.cancel.emit();
    this.held.set(null);
  }

  /** Comes after pointerup, and from the keyboard. */
  protected click(category: CategoryId): void {
    if (!this.dragged) this.pick.emit(category);
    this.dragged = false;
  }
}
