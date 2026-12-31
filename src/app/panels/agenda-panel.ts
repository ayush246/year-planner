import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import {
  formatDay,
  fromDayNumber,
  IsoDate,
  MONTHS,
  parts,
  weekday,
  WEEKDAYS,
} from '../planner/dates';
import { PlannerStore, TAG_COLORS } from '../planner/planner.store';
import { CATEGORIES, CategoryId, Occurrence, priorityOf } from '../planner/plans';

/** Every plan of the year in date order, with the filters and the tags. */
@Component({
  selector: 'app-agenda-panel',
  imports: [MatButtonModule, MatIconModule],
  template: `
    @if (kinds().length > 1) {
      <div class="kinds" role="group" aria-label="Kinds of plan to show">
        @for (c of kinds(); track c.id) {
          <button
            type="button"
            [attr.aria-pressed]="!store.hidden().has(c.id)"
            (click)="toggleKind(c.id)"
          >
            <img [src]="'toys/' + c.id + '.png'" alt="" width="40" height="40" />
            <span>{{ c.name }}</span>
          </button>
        }
      </div>
    }

    @if (store.tags().length) {
      <div class="tag-row filter" role="group" aria-label="Show only plans with these tags">
        @for (tag of store.tags(); track tag.name) {
          <button
            type="button"
            class="tag"
            [style.--tag]="store.tagColor(tag.name)"
            [attr.aria-pressed]="store.tagFilter().has(tag.name)"
            (click)="toggle(tag.name)"
          >
            #{{ tag.name }}
          </button>
        }
        <button type="button" class="link" (click)="editing.set(!editing())">
          {{ editing() ? 'Done' : 'Edit tags' }}
        </button>
      </div>
    }

    @if (editing()) {
      <ul class="tag-list">
        @for (tag of store.tags(); track tag.name) {
          <li>
            <input
              #name
              class="plain"
              maxlength="30"
              [value]="tag.name"
              [attr.aria-label]="'Rename ' + tag.name"
              (change)="store.renameTag(tag.name, name.value)"
            />
            <small>{{ tag.count }}</small>
            <button
              matIconButton
              type="button"
              (click)="store.removeTag(tag.name)"
              [attr.aria-label]="'Remove ' + tag.name + ' from every plan'"
            >
              <mat-icon svgIcon="delete" />
            </button>
            <div class="swatches" role="group" [attr.aria-label]="'Colour of ' + tag.name">
              @for (color of colors; track color; let i = $index) {
                <button
                  type="button"
                  [style.background]="color"
                  [attr.aria-label]="'Colour ' + (i + 1)"
                  [attr.aria-pressed]="store.tagColor(tag.name) === color"
                  (click)="store.setTagColor(tag.name, color)"
                ></button>
              }
            </div>
          </li>
        }
      </ul>
    } @else {
      @if (store.filtering()) {
        <p class="filter-note">
          Some plans are hidden.
          <button type="button" class="link" (click)="store.showEverything()">Show all</button>
        </p>
      }
      @for (month of months(); track month.name) {
        <h3>{{ month.name }}</h3>
        @defer (when !long(); on viewport) {
          <ul class="rows">
            @for (o of month.items; track o.plan.id + o.start) {
              <li>
                <button type="button" [class.done]="o.done" (click)="open.emit(dayOf(o))">
                  <span class="when">
                    <b>{{ dayNumber(o) }}</b>
                    {{ weekdayOf(o) }}
                  </span>
                  <img [src]="'toys/' + o.plan.category + '.png'" alt="" width="40" height="40" />
                  <span>
                    <strong>
                      {{ o.plan.title }}
                      @if (priorityOf(o.plan); as p) {
                        <mat-icon
                          svgIcon="flag"
                          inline
                          aria-hidden="false"
                          [attr.aria-label]="p.name + ' priority'"
                          [style.color]="p.color"
                        />
                      }
                    </strong>
                    <small>
                      {{ details(o) }}
                      @if (o.plan.repeat) {
                        <mat-icon
                          svgIcon="repeat"
                          inline
                          aria-label="Repeats"
                          aria-hidden="false"
                        />
                      }
                    </small>
                  </span>
                </button>
              </li>
            }
          </ul>
        } @placeholder {
          <!-- As high as the list will be, so that scrolling doesn't jump. -->
          <div [style.height.px]="month.items.length * ROW_HEIGHT"></div>
        }
      } @empty {
        <div class="nothing">
          <img src="art/agenda.webp" alt="" width="180" height="180" />
          <strong>No plans to show in this year</strong>
          <p>Type one in the bar at the top, or drag a toy onto a day.</p>
        </div>
      }
    }
  `,
})
export class AgendaPanel {
  readonly occurrences = input.required<readonly Occurrence[]>();
  readonly open = output<IsoDate>();

  protected readonly store = inject(PlannerStore);
  /** Only those there is something of, and any that would otherwise stay hidden for good. */
  protected readonly kinds = computed(() => {
    const used = new Set([...this.store.plans().map((p) => p.category), ...this.store.hidden()]);
    return CATEGORIES.filter((c) => used.has(c.id));
  });
  protected readonly priorityOf = priorityOf;
  protected readonly colors = TAG_COLORS;
  protected readonly editing = signal(false);
  protected readonly dayOf = (o: Occurrence) => fromDayNumber(o.from);
  protected readonly dayNumber = (o: Occurrence) => parts(this.dayOf(o)).day;
  protected readonly weekdayOf = (o: Occurrence) => WEEKDAYS[weekday(this.dayOf(o))];
  protected readonly details = (o: Occurrence) =>
    [
      o.start !== o.end && `until ${formatDay(o.end, true)}`,
      o.plan.time,
      ...o.plan.tags.map((t) => `#${t}`),
    ]
      .filter(Boolean)
      .join(' ');

  protected readonly ROW_HEIGHT = 58;
  /** Then each month is only filled in once it scrolls into view. */
  protected readonly long = computed(() => this.occurrences().length > 300);

  protected readonly months = computed(() => {
    const groups = new Map<number, Occurrence[]>();
    for (const o of this.occurrences()) {
      const { month } = parts(this.dayOf(o));
      const group = groups.get(month);
      if (group) group.push(o);
      else groups.set(month, [o]);
    }
    return [...groups].map(([month, items]) => ({ name: MONTHS[month], items }));
  });

  protected toggleKind(id: CategoryId): void {
    const hidden = new Set(this.store.hidden());
    if (!hidden.delete(id)) hidden.add(id);
    this.store.setHidden([...hidden]);
  }

  protected toggle(tag: string): void {
    const next = new Set(this.store.tagFilter());
    if (!next.delete(tag)) next.add(tag);
    this.store.setTagFilter(next);
  }
}
