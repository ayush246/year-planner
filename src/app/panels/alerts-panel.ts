import { Component, computed, inject, output } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { addDays, IsoDate, parts, weekday, WEEKDAYS } from '../planner/dates';
import { PlannerStore } from '../planner/planner.store';
import { occurrencesBetween } from '../planner/plans';
import { ReminderService } from '../planner/reminder.service';
import { daysAway } from '../planner/reminders';

const SNOOZES = [
  { name: 'For 10 minutes', minutes: 10 },
  { name: 'For an hour', minutes: 60 },
  { name: 'Until tomorrow', minutes: 1440 },
];

/** Reminders that have come due, and what is just ahead. */
@Component({
  selector: 'app-alerts-panel',
  imports: [MatButtonModule, MatIconModule, MatMenuModule],
  template: `
    @switch (reminders.permission()) {
      @case ('default') {
        <div class="ask">
          <img src="art/bell.webp" alt="" width="104" height="104" />
          <strong>Never miss a plan</strong>
          <p>Get a notification on this device when a reminder is due.</p>
          <button matButton="filled" type="button" (click)="reminders.askPermission()">
            Turn on notifications
          </button>
        </div>
      }
      @case ('denied') {
        <p class="empty">
          Notifications are blocked for this site. You can allow them in the browser’s site
          settings; reminders still show here.
        </p>
      }
    }

    @if (reminders.due().length) {
      <ul class="plans">
        @for (r of reminders.due(); track r.key) {
          <li>
            <img [src]="'toys/' + r.plan.category + '.png'" alt="" width="44" height="44" />
            <button type="button" class="plan-text" (click)="open.emit(r.start)">
              <strong>{{ r.plan.title }}</strong>
              <small>
                {{ away(r.start, today()) }}{{ r.plan.time ? ' at ' + r.plan.time : '' }}
              </small>
            </button>
            <button
              matIconButton
              type="button"
              [matMenuTriggerFor]="snooze"
              [attr.aria-label]="'Remind me later: ' + r.plan.title"
            >
              <mat-icon svgIcon="snooze" />
            </button>
            <mat-menu #snooze="matMenu">
              @for (s of snoozes; track s.minutes) {
                <button mat-menu-item type="button" (click)="reminders.snooze(r, s.minutes)">
                  {{ s.name }}
                </button>
              }
            </mat-menu>
            <button
              matIconButton
              type="button"
              (click)="reminders.dismiss(r)"
              [attr.aria-label]="'Dismiss: ' + r.plan.title"
            >
              <mat-icon svgIcon="done" />
            </button>
          </li>
        }
      </ul>
      @if (reminders.due().length > 1) {
        <button type="button" class="link" (click)="reminders.dismissAll()">Dismiss all</button>
      }
    } @else {
      <p class="all-clear">
        <img src="art/clear.webp" alt="" width="56" height="56" />
        <span>
          <strong>All caught up</strong>
          <small>No reminders waiting.</small>
        </span>
      </p>
    }

    <h3>The next 30 days</h3>
    <ul class="rows">
      @for (o of ahead(); track o.plan.id + o.start) {
        <li>
          <button type="button" (click)="open.emit(o.start)">
            <span class="when">
              <b>{{ dayNumber(o.start) }}</b>
              {{ weekdayOf(o.start) }}
            </span>
            <img [src]="'toys/' + o.plan.category + '.png'" alt="" width="40" height="40" />
            <span>
              <strong>{{ o.plan.title }}</strong>
              <small>
                {{ o.start < today() ? 'On now' : away(o.start, today())
                }}{{ o.plan.time ? ' at ' + o.plan.time : '' }}
              </small>
            </span>
          </button>
        </li>
      } @empty {
        <li class="empty">Nothing planned.</li>
      }
    </ul>

    <p class="fine">
      Reminders appear while the planner is open in a tab. Any that you missed are waiting here when
      you come back.
    </p>
  `,
})
export class AlertsPanel {
  readonly open = output<IsoDate>();

  protected readonly reminders = inject(ReminderService);
  private readonly store = inject(PlannerStore);
  protected readonly today = this.reminders.today;
  protected readonly snoozes = SNOOZES;
  protected readonly away = daysAway;
  protected readonly dayNumber = (date: IsoDate) => parts(date).day;
  protected readonly weekdayOf = (date: IsoDate) => WEEKDAYS[weekday(date)];
  protected readonly ahead = computed(() =>
    occurrencesBetween(this.store.plans(), this.today(), addDays(this.today(), 30)).filter(
      (o) => !o.done,
    ),
  );
}
