import { Component, computed, input } from '@angular/core';
import {
  daysInMonth,
  formatRange,
  fromDayNumber,
  iso,
  IsoDate,
  MONTHS,
  parts,
  toDayNumber,
  weekday,
  WEEKDAYS,
} from '../planner/dates';
import { categoryColor, Occurrence, priorityOf } from '../planner/plans';

/** The year on paper: twelve small calendars, then every plan. Only seen when printing. */
@Component({
  selector: 'app-print-sheet',
  template: `
    <h1>{{ year() }}</h1>
    <div class="print-year">
      @for (month of months(); track month.name) {
        <table>
          <caption>
            {{
              month.name
            }}
          </caption>
          <tr>
            @for (name of weekdays(); track name) {
              <th>{{ name.slice(0, 2) }}</th>
            }
          </tr>
          @for (week of month.weeks; track $index) {
            <tr>
              @for (day of week; track $index) {
                <td [class.holiday]="day?.holiday" [style.--mark]="day?.color">
                  {{ day?.n }}
                </td>
              }
            </tr>
          }
        </table>
      }
    </div>
    <div class="print-list">
      @for (month of months(); track month.name) {
        @if (month.plans.length) {
          <section>
            <h2>{{ month.name }}</h2>
            @for (o of month.plans; track o.plan.id + o.start) {
              <p [style.--mark]="color(o)">
                <span>{{ range(o.start, o.end) }}{{ o.plan.time ? ', ' + o.plan.time : '' }}</span>
                <strong>{{ o.plan.title }}</strong>
                {{ priority(o) }}
              </p>
            }
          </section>
        }
      }
    </div>
  `,
})
export class PrintSheet {
  readonly occurrences = input.required<readonly Occurrence[]>();
  readonly year = input.required<number>();
  readonly weekStart = input.required<0 | 1>();
  readonly holidays = input.required<ReadonlyMap<IsoDate, string>>();

  protected readonly range = formatRange;
  protected readonly color = (o: Occurrence) => categoryColor(o.plan.category);
  protected readonly priority = (o: Occurrence) => {
    const found = priorityOf(o.plan);
    return found ? `(${found.name.toLowerCase()} priority)` : '';
  };
  protected readonly weekdays = computed(() =>
    WEEKDAYS.map((_, i) => WEEKDAYS[(i + this.weekStart()) % 7]),
  );
  protected readonly months = computed(() => {
    const colors = new Map<number, string>();
    const byMonth = MONTHS.map((): Occurrence[] => []);
    for (const o of this.occurrences()) {
      byMonth[parts(fromDayNumber(o.from)).month].push(o);
      for (let day = o.from; day <= o.to; day++) colors.set(day, this.color(o));
    }
    return MONTHS.map((name, month) => {
      const first = iso(this.year(), month, 1);
      const offset = (weekday(first) - this.weekStart() + 7) % 7;
      const days = daysInMonth(this.year(), month);
      const cell = (n: number) =>
        n < 1 || n > days
          ? null
          : {
              n,
              color: colors.get(toDayNumber(first) + n - 1),
              holiday: this.holidays().has(iso(this.year(), month, n)),
            };
      // Always six weeks, so that the calendars line up.
      const weeks = Array.from({ length: 6 }, (_, w) =>
        Array.from({ length: 7 }, (_, d) => cell(w * 7 + d - offset + 1)),
      );
      return { name, weeks, plans: byMonth[month] };
    });
  });
}
