import {
  afterNextRender,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import {
  addDays,
  daysInMonth,
  formatDay,
  formatRange,
  fromDayNumber,
  iso,
  IsoDate,
  MONTHS,
  parts,
  toDayNumber,
  weekday,
} from '../planner/dates';
import { PlannerStore } from '../planner/planner.store';
import { CategoryId, categoryColor, Occurrence, priorityOf } from '../planner/plans';
import { Grouping, layOut, TimelineBar } from '../planner/timeline';

type Zoom = 'year' | 'quarter' | 'month';
type Mode = 'move' | 'start' | 'end';

const LABELS = 172;
const DRAG_SLOP = 4;
/** What is drawn beyond the edges, and how far to scroll before drawing again. */
const MARGIN = 400;
const STEP = 200;
const down = (n: number) => Math.floor(n / STEP) * STEP;

/** The whole year from left to right, with every plan as a bar that can be moved and stretched. */
@Component({
  selector: 'app-timeline-view',
  imports: [MatButtonModule, MatButtonToggleModule, MatIconModule],
  host: { class: 'workspace', role: 'main', 'aria-label': 'Timeline', '(window:resize)': 'look()' },
  template: `
    <div class="workspace-head">
      <div>
        <h2>Timeline</h2>
        <p>{{ occurrences().length }} plans in {{ year() }}</p>
      </div>
      <mat-button-toggle-group
        aria-label="Group by"
        hideSingleSelectionIndicator
        [value]="grouping()"
        (change)="grouping.set($event.value)"
      >
        <mat-button-toggle value="kind">Kind</mat-button-toggle>
        <mat-button-toggle value="priority">Priority</mat-button-toggle>
        <mat-button-toggle value="tag">Tag</mat-button-toggle>
      </mat-button-toggle-group>
      <mat-button-toggle-group
        aria-label="Zoom"
        hideSingleSelectionIndicator
        [value]="zoom()"
        (change)="changeZoom($event.value)"
      >
        <mat-button-toggle value="year">Year</mat-button-toggle>
        <mat-button-toggle value="quarter">Quarter</mat-button-toggle>
        <mat-button-toggle value="month">Month</mat-button-toggle>
      </mat-button-toggle-group>
      <button matButton="outlined" type="button" (click)="showToday()">Today</button>
    </div>

    <div #scroller class="timeline" (scroll)="look()">
      <div class="timeline-sheet" [style.width.px]="LABELS + width()">
        <div class="timeline-axis">
          <div class="timeline-corner">{{ year() }}</div>
          @for (month of months(); track month.name; let i = $index) {
            <div class="timeline-month" [style.width.px]="month.width">
              <strong>
                @if (month.width > 76) {
                  <img [src]="'art/month-' + (i + 1) + '.webp'" alt="" width="30" height="30" />
                }
                {{ perDay() < 4 ? month.name.slice(0, 3) : month.name }}
              </strong>
              @if (perDay() >= 20) {
                <span class="timeline-days">
                  @for (day of month.days; track day.n) {
                    <i [class.rest]="day.rest" [class.now]="day.now">{{ day.n }}</i>
                  }
                </span>
              } @else if (perDay() >= 6) {
                <span class="timeline-days">
                  @for (day of month.days; track day.n) {
                    <i>{{ day.monday ? day.n : '' }}</i>
                  }
                </span>
              }
            </div>
          }
        </div>

        <div class="timeline-body" [style.height.px]="sheet().height">
          <div class="timeline-labels">
            @for (group of sheet().groups; track group.key) {
              <div [style.height.px]="group.height">
                <span>
                  @if (grouping() === 'kind') {
                    <img [src]="'toys/' + group.key + '.png'" alt="" width="24" height="24" />
                  }
                  <b>{{ group.name }}</b>
                  <small>{{ group.count }}</small>
                </span>
              </div>
            }
          </div>
          <div class="timeline-field" [style.width.px]="width()" (dblclick)="createAt($event)">
            @for (month of months(); track month.name) {
              <i class="timeline-line" [style.left.px]="month.x"></i>
            }
            @if (perDay() >= 20) {
              @for (x of weekends(); track x) {
                <i class="timeline-rest" [style.left.px]="x" [style.width.px]="perDay()"></i>
              }
            }
            @for (group of sheet().groups; track group.key) {
              <i class="timeline-row" [style.top.px]="group.y + group.height"></i>
            }
            @if (now(); as x) {
              <i class="timeline-now" [style.left.px]="x"></i>
            }
            @for (bar of visible(); track bar.o.plan.id + bar.o.start) {
              <button
                type="button"
                class="timeline-bar"
                [class.done]="bar.o.done"
                [class.outside]="bar.outside"
                [class.before]="bar.before"
                [class.held]="isHeld(bar)"
                [style.--kind]="color(bar.o)"
                [style.left.px]="bar.x + shift(bar).x"
                [style.top.px]="bar.y"
                [style.width.px]="bar.width + shift(bar).width"
                [attr.aria-label]="describe(bar.o)"
                [title]="describe(bar.o)"
                (pointerdown)="press($event, bar)"
                (pointermove)="pull($event)"
                (pointerup)="release($event)"
                (pointercancel)="held.set(null)"
                (click)="click(bar)"
                (dblclick)="$event.stopPropagation()"
                (keydown)="nudge($event, bar.o)"
              >
                <span>
                  @if (urgent(bar.o); as priority) {
                    <mat-icon svgIcon="flag" inline [style.color]="priority.color" />
                  }
                  {{ bar.o.plan.title }}
                </span>
              </button>
            }
          </div>
        </div>
        @if (!occurrences().length) {
          <div class="nothing timeline-empty">
            <img src="art/schedule.webp" alt="" width="220" height="220" />
            <strong>No plans to show in {{ year() }}</strong>
            <p>Double-click a day to add one.</p>
          </div>
        }
      </div>
    </div>
    <p class="workspace-foot wide">
      Drag a bar to move it, or its edge to change how long it lasts. Double-click an empty day to
      add a plan. With the keyboard, Shift and an arrow key move a bar by a day.
    </p>
  `,
})
export class TimelineView {
  readonly occurrences = input.required<readonly Occurrence[]>();
  readonly year = input.required<number>();
  readonly today = input.required<IsoDate>();
  readonly open = output<IsoDate>();
  readonly create = output<{ day: IsoDate; category: CategoryId | null }>();
  readonly changed = output<string>();

  private readonly store = inject(PlannerStore);
  private readonly scroller = viewChild.required<ElementRef<HTMLElement>>('scroller');
  protected readonly LABELS = LABELS;
  protected readonly grouping = signal<Grouping>('kind');
  protected readonly zoom = signal<Zoom>('year');
  private readonly room = signal(1000);
  /** The part of the sheet on screen, in steps, so that scrolling rarely draws anything new. */
  private readonly seen = signal(
    { left: 0, top: 0, width: 1600, height: 1000 },
    {
      equal: (a, b) =>
        a.left === b.left && a.top === b.top && a.width === b.width && a.height === b.height,
    },
  );
  protected readonly held = signal<{
    bar: TimelineBar;
    mode: Mode;
    x: number;
    pointer: number;
    days: number;
    moved: boolean;
  } | null>(null);
  private dragged = false;

  private readonly first = computed(() => toDayNumber(iso(this.year(), 0, 1)));
  private readonly days = computed(() => toDayNumber(iso(this.year() + 1, 0, 1)) - this.first());
  protected readonly perDay = computed(
    () => ({ year: Math.max(1.6, this.room() / this.days()), quarter: 9, month: 30 })[this.zoom()],
  );
  protected readonly width = computed(() => this.days() * this.perDay());
  protected readonly sheet = computed(() =>
    layOut(this.occurrences(), this.first(), this.perDay(), this.grouping(), this.days()),
  );
  protected readonly visible = computed(() => {
    const { left, top, width, height } = this.seen();
    const held = this.held()?.bar;
    return this.sheet().bars.filter(
      (bar) =>
        bar === held ||
        (bar.y > top - MARGIN &&
          bar.y < top + height + MARGIN + STEP &&
          bar.x < left + width + MARGIN + STEP &&
          bar.x + bar.width + 200 > left - MARGIN),
    );
  });
  protected readonly months = computed(() => {
    const today = parts(this.today());
    return MONTHS.map((name, month) => {
      const from = toDayNumber(iso(this.year(), month, 1)) - this.first();
      const length = daysInMonth(this.year(), month);
      const start = weekday(iso(this.year(), month, 1));
      const isNow = today.year === this.year() && today.month === month;
      return {
        name,
        x: from * this.perDay(),
        width: length * this.perDay(),
        days: Array.from({ length }, (_, i) => ({
          n: i + 1,
          rest: (start + i) % 7 === 0 || (start + i) % 7 === 6,
          monday: (start + i) % 7 === 1,
          now: isNow && today.day === i + 1,
        })),
      };
    });
  });
  protected readonly weekends = computed(() =>
    this.months().flatMap((m) =>
      m.days.filter((d) => d.rest).map((d) => m.x + (d.n - 1) * this.perDay()),
    ),
  );
  protected readonly now = computed(() => {
    const day = toDayNumber(this.today()) - this.first();
    return day >= 0 && day < this.days() ? (day + 0.5) * this.perDay() : null;
  });

  constructor() {
    afterNextRender(() => {
      this.look();
      // The side panel opening and closing changes the room as well.
      const watcher = new ResizeObserver(() => this.look());
      watcher.observe(this.scroller().nativeElement);
      this.stop = () => watcher.disconnect();
    });
    effect(() => {
      this.year();
      untracked(() => this.scroller().nativeElement.scrollTo?.({ left: 0 }));
    });
  }

  private stop = () => {};
  ngOnDestroy(): void {
    this.stop();
  }

  protected look(): void {
    const { scrollLeft, scrollTop, clientWidth, clientHeight } = this.scroller().nativeElement;
    this.room.set(Math.max(300, clientWidth - LABELS - 2));
    this.seen.set({
      left: down(scrollLeft),
      top: down(scrollTop),
      width: down(clientWidth) + STEP,
      height: down(clientHeight) + STEP,
    });
  }

  /** What was in the middle stays there; coming from the whole year, today does. */
  protected changeZoom(zoom: Zoom): void {
    const box = this.scroller().nativeElement;
    const half = (box.clientWidth - LABELS) / 2;
    const today = this.now();
    const whole = this.zoom() === 'year';
    const middle =
      whole && today !== null ? today / this.perDay() : (box.scrollLeft + half) / this.perDay();
    this.zoom.set(zoom);
    this.scrollTo(middle);
  }

  protected showToday(): void {
    const day = toDayNumber(this.today()) - this.first();
    if (day < 0 || day >= this.days()) return this.open.emit(this.today());
    if (this.zoom() === 'year') this.zoom.set('month');
    this.scrollTo(day);
  }

  private scrollTo(day: number): void {
    const box = this.scroller().nativeElement;
    // Once the sheet has its new width.
    setTimeout(() => {
      box.scrollLeft = day * this.perDay() - (box.clientWidth - LABELS) / 2;
      this.look();
    });
  }

  protected readonly color = (o: Occurrence) => categoryColor(o.plan.category);
  protected readonly urgent = (o: Occurrence) => {
    const priority = priorityOf(o.plan);
    return priority && priority.value > 1 ? priority : null;
  };
  protected readonly describe = (o: Occurrence) =>
    [
      o.plan.title,
      formatRange(o.start, o.end),
      o.plan.time,
      priorityOf(o.plan) && `${priorityOf(o.plan)!.name} priority`,
      o.done && 'done',
    ]
      .filter(Boolean)
      .join(', ');

  // Moving and stretching

  protected isHeld(bar: TimelineBar): boolean {
    const held = this.held();
    return !!held?.moved && held.bar === bar;
  }

  protected shift(bar: TimelineBar): { x: number; width: number } {
    const held = this.held();
    if (held?.bar !== bar || !held.days) return { x: 0, width: 0 };
    const by = held.days * this.perDay();
    if (held.mode === 'move') return { x: by, width: 0 };
    return held.mode === 'end' ? { x: 0, width: by } : { x: by, width: -by };
  }

  protected press(event: PointerEvent, bar: TimelineBar): void {
    this.dragged = false;
    if (event.button !== 0) return;
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const edge = Math.min(8, box.width / 4);
    const mode: Mode =
      event.pointerType === 'touch'
        ? 'move'
        : event.clientX > box.right - edge
          ? 'end'
          : event.clientX < box.left + edge
            ? 'start'
            : 'move';
    // One that began last year is cut off at the edge, where there is nothing to hold.
    this.held.set({
      bar,
      mode,
      x: event.clientX,
      pointer: event.pointerId,
      days: 0,
      moved: false,
    });
    (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
  }

  protected pull(event: PointerEvent): void {
    const held = this.held();
    if (!held || held.pointer !== event.pointerId) return;
    const by = event.clientX - held.x;
    if (!held.moved && Math.abs(by) < DRAG_SLOP) return;
    this.dragged = true;
    const length = held.bar.o.to - held.bar.o.from;
    let days = Math.round(by / this.perDay());
    if (held.mode === 'end') days = Math.max(days, -length);
    if (held.mode === 'start') days = Math.min(days, length);
    if (days !== held.days || !held.moved) this.held.set({ ...held, days, moved: true });
  }

  protected release(event: PointerEvent): void {
    const held = this.held();
    if (!held || held.pointer !== event.pointerId) return;
    this.held.set(null);
    if (held.days) this.change(held.bar.o, held.mode, held.days);
  }

  protected click(bar: TimelineBar): void {
    if (!this.dragged) this.open.emit(fromDayNumber(bar.o.from));
    this.dragged = false;
  }

  protected nudge(event: KeyboardEvent, o: Occurrence): void {
    const by = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!by || !event.shiftKey) return;
    event.preventDefault();
    this.change(o, 'move', by);
  }

  private change(o: Occurrence, mode: Mode, days: number): void {
    const { id, title } = o.plan;
    if (mode === 'move') {
      this.store.move(id, o.start, days);
      this.changed.emit(`Moved “${title}” to ${formatDay(addDays(o.start, days), true)}`);
      return;
    }
    this.store.resize(id, o.start, mode, days);
    const start = mode === 'start' ? addDays(o.start, days) : o.start;
    const end = mode === 'end' ? addDays(o.end, days) : o.end;
    this.changed.emit(`“${title}” is now ${formatRange(start, end)}`);
  }

  protected createAt(event: MouseEvent): void {
    const box = (event.currentTarget as HTMLElement).getBoundingClientRect();
    const day = Math.floor((event.clientX - box.left) / this.perDay());
    const y = event.clientY - box.top;
    const group = this.sheet().groups.find((g) => y >= g.y && y < g.y + g.height);
    this.create.emit({
      day: fromDayNumber(this.first() + Math.min(this.days() - 1, Math.max(0, day))),
      category: this.grouping() === 'kind' && group ? (group.key as CategoryId) : null,
    });
  }
}
