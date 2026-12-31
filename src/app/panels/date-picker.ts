import {
  afterNextRender,
  Component,
  computed,
  ElementRef,
  inject,
  Injector,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  addDays,
  daysInMonth,
  formatDay,
  inYear,
  iso,
  IsoDate,
  MONTHS,
  parts,
  toDayNumber,
  weekday,
  WEEKDAYS,
} from '../planner/dates';
import { HolidayService } from '../planner/holiday.service';
import { categoryColor, occurrencesBetween } from '../planner/plans';
import { PlannerStore } from '../planner/planner.store';
import { ReminderService } from '../planner/reminder.service';

export interface DateRange {
  start: IsoDate;
  end: IsoDate;
}

/** A month to pick a day or a run of days from. It shows what is already planned. */
@Component({
  selector: 'app-date-picker',
  imports: [MatButtonModule, MatIconModule],
  host: { '[style.--tint]': 'tint()' },
  template: `
    @if (range() || presets().length) {
      <div class="presets">
        @for (preset of presets(); track preset.name) {
          <button type="button" (click)="finish(preset.start, preset.end)">
            {{ preset.name }}
          </button>
        }
      </div>
    }

    <div class="picker-head">
      <button
        matIconButton
        type="button"
        (click)="turn(-1)"
        [attr.aria-label]="stepName('Previous')"
      >
        <mat-icon svgIcon="previous" />
      </button>
      <button
        type="button"
        class="picker-title"
        (click)="choosingMonth.set(!choosingMonth())"
        [attr.aria-expanded]="choosingMonth()"
      >
        {{ choosingMonth() ? shown().year : months[shown().month] + ' ' + shown().year }}
      </button>
      <button matIconButton type="button" (click)="turn(1)" [attr.aria-label]="stepName('Next')">
        <mat-icon svgIcon="next" />
      </button>
    </div>

    @if (choosingMonth()) {
      <div class="month-grid">
        @for (name of months; track name; let i = $index) {
          <button
            type="button"
            [style.--tint]="monthColors()[i]"
            [attr.aria-pressed]="i === shown().month"
            (click)="pickMonth(i)"
          >
            {{ name.slice(0, 3) }}
          </button>
        }
      </div>
    } @else {
      <div class="day-grid" (keydown)="onKey($event)" (pointerleave)="hovered.set(null)">
        @for (name of weekdays(); track name) {
          <span aria-hidden="true">{{ name }}</span>
        }
        @for (cell of cells(); track cell.date) {
          <button
            type="button"
            [attr.data-day]="cell.date"
            [tabindex]="cell.date === focused() ? 0 : -1"
            [class.outside]="cell.outside"
            [class.today]="cell.date === today()"
            [class.within]="cell.date > span().start && cell.date < span().end"
            [class.first]="cell.date === span().start && span().end > span().start"
            [class.last]="cell.date === span().end && span().end > span().start"
            [class.chosen]="cell.date === span().start || cell.date === span().end"
            [class.holiday]="cell.holiday"
            [attr.aria-label]="cell.label"
            [attr.title]="cell.holiday"
            [attr.aria-pressed]="cell.date >= span().start && cell.date <= span().end"
            (click)="pick(cell.date)"
            (pointerenter)="hovered.set(cell.date)"
          >
            {{ cell.day }}
            <span class="dots">
              @for (color of cell.dots; track $index) {
                <i [style.background]="color"></i>
              }
            </span>
          </button>
        }
      </div>
    }

    @if (range()) {
      <div class="picker-foot" aria-live="polite">
        @if (anchor()) {
          <span>Now choose the last day</span>
        } @else {
          <button
            matIconButton
            type="button"
            aria-label="One day less"
            [disabled]="length() < 2"
            (click)="stretch(-1)"
          >
            <mat-icon svgIcon="minus" />
          </button>
          <strong>{{ length() === 1 ? '1 day' : length() + ' days' }}</strong>
          <button matIconButton type="button" aria-label="One day more" (click)="stretch(1)">
            <mat-icon svgIcon="add" />
          </button>
        }
      </div>
    }
  `,
})
export class DatePicker {
  readonly start = input<IsoDate | null>(null);
  readonly end = input<IsoDate | null>(null);
  /** Choose a first and a last day, rather than one day. */
  readonly range = input(false);
  readonly changed = output<DateRange>();
  /** A choice has been completed, so the picker can close. */
  readonly settled = output<void>();

  private readonly store = inject(PlannerStore);
  private readonly holidays = inject(HolidayService);
  private readonly element = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);
  protected readonly today = inject(ReminderService).today;
  protected readonly months = MONTHS;
  protected readonly monthColors = computed(() => this.store.theme().months);

  protected readonly choosingMonth = signal(false);
  protected readonly hovered = signal<IsoDate | null>(null);
  /** The first day of a range whose last day is still to come. */
  protected readonly anchor = signal<IsoDate | null>(null);
  protected readonly focused = linkedSignal<IsoDate>(() => this.start() ?? this.today());
  protected readonly shown = computed(() => parts(this.focused()));
  protected readonly tint = computed(() => this.monthColors()[this.shown().month]);

  protected readonly span = computed<DateRange>(() => {
    const anchor = this.anchor();
    if (anchor) {
      const other = this.hovered() ?? anchor;
      return other < anchor ? { start: other, end: anchor } : { start: anchor, end: other };
    }
    const start = this.start() ?? '';
    return { start, end: (this.range() && this.end()) || start };
  });
  protected readonly length = computed(() => {
    const { start, end } = this.span();
    return start ? toDayNumber(end) - toDayNumber(start) + 1 : 1;
  });

  protected readonly weekdays = computed(() =>
    WEEKDAYS.map((_, i) => WEEKDAYS[(i + this.store.weekStart()) % 7].slice(0, 2)),
  );

  protected readonly cells = computed(() => {
    const { year, month } = this.shown();
    const first = iso(year, month, 1);
    const from = addDays(first, -((weekday(first) - this.store.weekStart() + 7) % 7));
    const plans = occurrencesBetween(this.store.plans(), from, addDays(from, 41));
    const offset = toDayNumber(from);
    return Array.from({ length: 42 }, (_, i) => {
      const date = addDays(from, i);
      const here = plans.filter((o) => o.from <= offset + i && o.to >= offset + i);
      const at = parts(date);
      const holiday = this.holidays.in(at.year).get(date) ?? null;
      const busy = here.length ? `, ${here.length} planned` : '';
      return {
        date,
        day: at.day,
        outside: at.month !== month,
        holiday,
        dots: [...new Set(here.map((o) => categoryColor(o.plan.category)))].slice(0, 3),
        label: `${formatDay(date, true)} ${at.year}${busy}${holiday ? `, ${holiday}` : ''}`,
      };
    });
  });

  protected readonly presets = computed(() => {
    const today = this.today();
    const tomorrow = addDays(today, 1);
    const saturday = addDays(today, (6 - weekday(today) + 7) % 7);
    const nextWeek = addDays(today, ((this.store.weekStart() - weekday(today) + 6) % 7) + 1);
    const single = [
      { name: 'Today', start: today, end: today },
      { name: 'Tomorrow', start: tomorrow, end: tomorrow },
    ];
    if (!this.range()) return single;
    return [
      ...single,
      { name: 'Weekend', start: saturday, end: addDays(saturday, 1) },
      { name: 'Next week', start: nextWeek, end: addDays(nextWeek, 6) },
    ];
  });

  protected stepName(direction: string): string {
    return `${direction} ${this.choosingMonth() ? 'year' : 'month'}`;
  }

  protected turn(by: number): void {
    const { year, month } = this.shown();
    this.goTo(year * 12 + month + by * (this.choosingMonth() ? 12 : 1));
  }

  protected pickMonth(month: number): void {
    this.goTo(this.shown().year * 12 + month);
    this.choosingMonth.set(false);
  }

  protected pick(date: IsoDate): void {
    const anchor = this.anchor();
    if (!this.range()) return this.finish(date, date);
    if (!anchor) {
      // Right already for a one-day plan; a second press makes it longer.
      this.anchor.set(date);
      this.hovered.set(null);
      this.focused.set(date);
      this.changed.emit({ start: date, end: date });
      return;
    }
    this.finish(date < anchor ? date : anchor, date < anchor ? anchor : date);
  }

  protected finish(start: IsoDate, end: IsoDate): void {
    this.anchor.set(null);
    this.focused.set(start);
    this.changed.emit({ start, end });
    this.settled.emit();
  }

  protected stretch(by: number): void {
    const { start, end } = this.span();
    if (start) this.changed.emit({ start, end: addDays(end, by) });
  }

  protected onKey(event: KeyboardEvent): void {
    const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 }[event.key];
    const focused = this.focused();
    const { year, month } = parts(focused);
    if (step) this.focused.set(addDays(focused, step));
    else if (event.key === 'PageUp') this.goTo(year * 12 + month - 1);
    else if (event.key === 'PageDown') this.goTo(year * 12 + month + 1);
    else if (event.key === 'Home') this.focused.set(iso(year, month, 1));
    else if (event.key === 'End') this.focused.set(iso(year, month, daysInMonth(year, month)));
    else return;
    event.preventDefault();
    event.stopPropagation();
    if (this.anchor()) this.hovered.set(this.focused());
    afterNextRender(
      () =>
        this.element.nativeElement
          .querySelector<HTMLElement>(`[data-day="${this.focused()}"]`)
          ?.focus(),
      { injector: this.injector },
    );
  }

  /** Shows a month, counted from year 0, keeping the day of the month where it can. */
  private goTo(index: number): void {
    const year = Math.floor(index / 12);
    if (year < 1900 || year > 2200) return;
    const { day } = parts(this.focused());
    const month = index % 12;
    this.focused.set(inYear(iso(2000, month, Math.min(day, daysInMonth(2000, month))), year));
  }
}
