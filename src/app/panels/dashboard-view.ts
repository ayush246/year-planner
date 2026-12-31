import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { findClashes } from '../planner/clashes';
import {
  addDays,
  formatDay,
  formatRange,
  fromDayNumber,
  iso,
  IsoDate,
  MONTHS,
  toDayNumber,
  weekday,
  WEEKDAYS,
} from '../planner/dates';
import { summarise } from '../planner/insights';
import { PlannerStore } from '../planner/planner.store';
import { Occurrence, occurrencesBetween, priorityOf } from '../planner/plans';
import { daysAway } from '../planner/reminders';

/** Enough plans in a day for each shade. */
const SHADES = [1, 2, 3, 5];

/** The year in numbers: how full it is, what comes next and what needs a decision. */
@Component({
  selector: 'app-dashboard-view',
  imports: [MatButtonModule, MatIconModule],
  host: { class: 'workspace', role: 'main', 'aria-label': 'Dashboard' },
  template: `
    @let facts = this.facts();
    <div class="dashboard">
      <div class="hero">
        <div class="hero-text">
          <h2>Dashboard</h2>
          <p class="hero-date">{{ dateLine() }}</p>
          <div class="hero-progress" aria-hidden="true">
            <i [style.width.%]="facts.progress * 100"></i>
          </div>
          <p>
            @if (facts.progress === 0) {
              {{ year() }} hasn’t started yet
            } @else if (facts.progress === 1) {
              {{ year() }} is over
            } @else {
              {{ percent(facts.progress) }} of {{ year() }} has gone, {{ facts.daysLeft }}
              {{ facts.daysLeft === 1 ? 'day' : 'days' }} to go
            }
          </p>
          <div class="hero-actions">
            <button matButton="outlined" type="button" (click)="exportCsv.emit()">
              <mat-icon svgIcon="download" /> Export CSV
            </button>
            <button matButton="outlined" type="button" (click)="print.emit()">
              <mat-icon svgIcon="print" /> Print
            </button>
          </div>
        </div>
        <img class="hero-insights wide" src="art/insights.webp" alt="" width="260" height="208" />
        <img [src]="'art/month-' + heroMonth() + '.webp'" alt="" width="230" height="230" />
      </div>

      <dl class="figures">
        <div>
          <dt><img src="art/fact-plans.webp" alt="" width="52" height="52" />Plans</dt>
          <dd>{{ facts.total }}</dd>
          <dd class="note">{{ facts.done }} done</dd>
        </div>
        <div>
          <dt><img src="art/fact-days.webp" alt="" width="52" height="52" />Days booked</dt>
          <dd>{{ facts.busyDays }}</dd>
          <dd class="note">{{ percent(facts.busyDays / facts.days) }} of the year</dd>
        </div>
        <div>
          <dt><img src="art/fact-urgent.webp" alt="" width="52" height="52" />High priority</dt>
          <dd>{{ urgent() }}</dd>
          <dd class="note">still open, next 12 months</dd>
        </div>
        <div>
          <dt><img src="art/fact-clashes.webp" alt="" width="52" height="52" />Clashes</dt>
          <dd>{{ clashes().length }}</dd>
          <dd class="note">next 12 months</dd>
        </div>
        <div>
          <dt>
            <img src="art/fact-free.webp" alt="" width="52" height="52" />Longest free stretch
          </dt>
          @if (facts.free; as free) {
            <dd>{{ free.length }} {{ free.length === 1 ? 'day' : 'days' }}</dd>
            <dd class="note">
              <button type="button" class="link" (click)="open.emit(free.start)">
                {{ range(free.start, free.end) }}
              </button>
            </dd>
          } @else {
            <dd>None</dd>
          }
        </div>
      </dl>

      <section class="full">
        <header>
          <h3>How full each day is</h3>
          <p aria-live="off">{{ over() ?? 'Point at a day to see its plans' }}</p>
        </header>
        <div class="heat-scroll">
          <div class="heat" (pointerleave)="over.set(null)">
            @for (month of heat().months; track month.name) {
              <span class="heat-month" [style.grid-column]="month.column">{{ month.name }}</span>
            }
            @for (name of heat().weekdays; track name; let i = $index) {
              <span class="heat-weekday" [style.grid-row]="i + 2">{{ i % 2 ? '' : name }}</span>
            }
            @for (day of heat().days; track day.date) {
              <button
                type="button"
                tabindex="-1"
                [style.grid-column]="day.column"
                [style.grid-row]="day.row"
                [attr.data-shade]="day.shade"
                [class.now]="day.date === today()"
                [attr.aria-label]="day.label"
                (pointerenter)="over.set(day.label)"
                (click)="open.emit(day.date)"
              ></button>
            }
          </div>
        </div>
        <p class="heat-key" aria-hidden="true">
          No plans
          @for (shade of [0, 1, 2, 3, 4]; track shade) {
            <i [attr.data-shade]="shade"></i>
          }
          5 or more
        </p>
      </section>

      <section>
        <header><h3>Coming up</h3></header>
        <ul class="rows">
          @for (o of upcoming(); track o.plan.id + o.start) {
            <li>
              <button type="button" (click)="open.emit(shownDay(o))">
                <span class="when">
                  <b>{{ dayNumber(o) }}</b>
                  {{ monthOf(o) }}
                </span>
                <img [src]="'toys/' + o.plan.category + '.png'" alt="" width="32" height="32" />
                <span>
                  <strong>
                    {{ o.plan.title }}
                    @if (priority(o); as p) {
                      <mat-icon
                        svgIcon="flag"
                        inline
                        aria-hidden="false"
                        [attr.aria-label]="p.name + ' priority'"
                        [style.color]="p.color"
                      />
                    }
                  </strong>
                  <small>{{ away(o) }}{{ o.plan.time ? ', ' + o.plan.time : '' }}</small>
                </span>
              </button>
            </li>
          } @empty {
            <li class="nothing">
              <img src="art/agenda.webp" alt="" width="150" height="150" />
              <strong>Nothing in the next three months</strong>
              <p>What you plan shows here.</p>
            </li>
          }
        </ul>
      </section>

      <section>
        <header><h3>Clashes to sort out</h3></header>
        <ul class="clashes">
          @for (c of clashes().slice(0, 6); track $index) {
            <li>
              <button type="button" (click)="open.emit(dayOf(c.day))">
                <mat-icon svgIcon="warning" />
                <span>
                  <strong>{{ c.first.plan.title }} and {{ c.second.plan.title }}</strong>
                  <small>
                    {{ dayName(c.day) }}
                    @if (c.first.plan.time && c.second.plan.time) {
                      , {{ c.first.plan.time }} and {{ c.second.plan.time }}
                    }
                  </small>
                </span>
              </button>
            </li>
          } @empty {
            <li class="nothing">
              <img src="art/clear.webp" alt="" width="150" height="150" />
              <strong>Nothing to sort out</strong>
              <p>No plans get in each other’s way.</p>
            </li>
          }
        </ul>
        @if (clashes().length > 6) {
          <p class="fine">and {{ clashes().length - 6 }} more</p>
        }
      </section>

      <section>
        <header><h3>Plans in each month</h3></header>
        <ol class="columns">
          @for (month of facts.months; track month.name; let i = $index) {
            <li [title]="month.name + ': ' + month.count">
              <span>{{ month.count || '' }}</span>
              <i [style.height.%]="(month.count / mostInMonth()) * 100"></i>
              <img [src]="'art/month-' + (i + 1) + '.webp'" alt="" width="44" height="44" />
              <small aria-hidden="true">{{ month.name.slice(0, 3) }}</small>
              <span class="sr-only">{{ month.name }}</span>
            </li>
          }
        </ol>
      </section>

      <section>
        <header><h3>Plans of each kind</h3></header>
        <ul class="bars">
          @for (kind of facts.categories.slice(0, 8); track kind.id) {
            <li>
              <img [src]="'toys/' + kind.id + '.png'" alt="" width="24" height="24" />
              <span>{{ kind.name }}</span>
              <div><i [style.width.%]="(kind.count / mostOfKind()) * 100"></i></div>
              <strong>{{ kind.count }}</strong>
            </li>
          } @empty {
            <li class="nothing">
              <img src="art/insights.webp" alt="" width="190" height="152" />
              <strong>No plans yet</strong>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
})
export class DashboardView {
  readonly occurrences = input.required<readonly Occurrence[]>();
  readonly year = input.required<number>();
  readonly today = input.required<IsoDate>();
  readonly open = output<IsoDate>();
  readonly exportCsv = output<void>();
  readonly print = output<void>();

  private readonly store = inject(PlannerStore);
  protected readonly over = signal<string | null>(null);
  protected readonly range = formatRange;
  protected readonly dayOf = fromDayNumber;
  protected readonly dayName = (day: number) => formatDay(fromDayNumber(day), true);
  protected readonly priority = (o: Occurrence) => priorityOf(o.plan);
  /** A plan that is going on now is shown at today. */
  protected readonly shownDay = (o: Occurrence) =>
    o.start < this.today() ? this.today() : o.start;
  protected readonly dayNumber = (o: Occurrence) => Number(this.shownDay(o).slice(8));
  protected readonly monthOf = (o: Occurrence) =>
    MONTHS[Number(this.shownDay(o).slice(5, 7)) - 1].slice(0, 3);
  protected readonly away = (o: Occurrence) =>
    o.start < this.today() ? 'On now' : daysAway(o.start, this.today());
  // Rounded down, so that the year isn't over before it is.
  protected readonly percent = (share: number) => `${Math.floor(share * 100)}%`;

  protected readonly dateLine = computed(
    () => `${formatDay(this.today(), true)} ${this.today().slice(0, 4)}`,
  );
  /** The island of this month, or the first one of another year. */
  protected readonly heroMonth = computed(() =>
    this.today().startsWith(`${this.year()}`) ? Number(this.today().slice(5, 7)) : 1,
  );
  protected readonly facts = computed(() =>
    summarise(this.occurrences(), this.year(), this.today()),
  );
  protected readonly mostInMonth = computed(() =>
    Math.max(1, ...this.facts().months.map((m) => m.count)),
  );
  protected readonly mostOfKind = computed(() =>
    Math.max(1, ...this.facts().categories.map((c) => c.count)),
  );

  /** From today on, whichever year is on screen: December has a January after it. */
  private readonly ahead = computed(() =>
    occurrencesBetween(this.store.visiblePlans(), this.today(), addDays(this.today(), 365)),
  );
  protected readonly upcoming = computed(() => {
    const until = addDays(this.today(), 92);
    return this.ahead()
      .filter((o) => !o.done && o.start <= until)
      .slice(0, 6);
  });
  protected readonly urgent = computed(
    () => this.ahead().filter((o) => !o.done && o.plan.priority === 3).length,
  );
  protected readonly clashes = computed(() =>
    findClashes(this.ahead(), toDayNumber(this.today()), 99),
  );

  /** A column for each week and a row for each day of it. */
  protected readonly heat = computed(() => {
    const first = toDayNumber(iso(this.year(), 0, 1));
    const length = toDayNumber(iso(this.year() + 1, 0, 1)) - first;
    const counts = new Array<number>(length).fill(0);
    for (const o of this.occurrences()) {
      for (let day = o.from; day <= o.to; day++) counts[day - first]++;
    }
    const weekStart = this.store.weekStart();
    const offset = (weekday(iso(this.year(), 0, 1)) - weekStart + 7) % 7;
    // The first column holds the names of the weekdays, the first row those of the months.
    const column = (day: number) => Math.floor((day + offset) / 7) + 2;
    return {
      months: MONTHS.map((name, month) => ({
        name: name.slice(0, 3),
        column: column(toDayNumber(iso(this.year(), month, 1)) - first + 6 * Number(month > 0)),
      })),
      weekdays: WEEKDAYS.map((_, i) => WEEKDAYS[(i + weekStart) % 7]),
      days: counts.map((count, i) => {
        const date = fromDayNumber(first + i);
        return {
          date,
          column: column(i),
          row: ((i + offset) % 7) + 2,
          shade: SHADES.filter((least) => count >= least).length,
          label: `${formatDay(date, true)}: ${count === 1 ? '1 plan' : `${count || 'no'} plans`}`,
        };
      }),
    };
  });
}
