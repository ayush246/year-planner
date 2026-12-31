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
  untracked,
  viewChild,
} from '@angular/core';
import { TextFieldModule } from '@angular/cdk/text-field';
import { MatButtonModule } from '@angular/material/button';
import { MatCheckboxModule } from '@angular/material/checkbox';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { MatMenuModule } from '@angular/material/menu';
import { MatSelectModule } from '@angular/material/select';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { formatRange, IsoDate, parts, toDayNumber } from '../planner/dates';
import { HolidayService } from '../planner/holiday.service';
import { PlannerStore } from '../planner/planner.store';
import {
  CategoryId,
  newPlan,
  Occurrence,
  Plan,
  PRIORITIES,
  priorityOf,
  Repeat,
  repeatText,
  RepeatUnit,
} from '../planner/plans';
import { Draft, guessCategory } from '../planner/quick-add';
import { REMINDER_CHOICES } from '../planner/reminders';
import { WeatherService } from '../planner/weather.service';
import { DateField } from './date-field';
import { KindPicker } from './kind-picker';
import { TagEditor } from './tag-editor';
import { TimeField } from './time-field';

const YEARLY: Repeat = { unit: 'year', every: 1, until: null };

export interface Saved {
  message: string;
  start: IsoDate;
}

/** What's planned on one day, with the form to add or change a plan. */
@Component({
  selector: 'app-day-panel',
  imports: [
    DateField,
    KindPicker,
    MatButtonModule,
    MatCheckboxModule,
    MatButtonToggleModule,
    MatIconModule,
    MatMenuModule,
    MatSelectModule,
    MatSlideToggleModule,
    TagEditor,
    TextFieldModule,
    TimeField,
  ],
  templateUrl: './day-panel.html',
})
export class DayPanel {
  readonly day = input.required<IsoDate>();
  readonly occurrences = input.required<readonly Occurrence[]>();
  /** Set when a toy was dropped here. Otherwise the title tells. */
  readonly category = input<CategoryId | null>(null);
  readonly saved = output<Saved>();

  protected readonly store = inject(PlannerStore);
  protected readonly weather = inject(WeatherService);
  private readonly holidays = inject(HolidayService);
  private readonly injector = inject(Injector);
  private readonly titleInput = viewChild.required<ElementRef<HTMLInputElement>>('titleInput');

  protected readonly range = formatRange;
  protected readonly repeatText = repeatText;
  protected readonly priorities = [...PRIORITIES].reverse();
  protected readonly priorityOf = priorityOf;
  protected readonly holiday = computed(() =>
    this.holidays.in(parts(this.day()).year).get(this.day()),
  );
  protected readonly plans = computed(() => {
    const n = toDayNumber(this.day());
    return this.occurrences().filter((o) => o.from <= n && o.to >= n);
  });

  /** Starts afresh whenever another day or toy is chosen. */
  protected readonly draft = linkedSignal<Draft>(() => this.blank());
  /** Until someone picks a kind, it follows the title. */
  private readonly guessing = linkedSignal(() => this.blank() && this.category() === null);
  /** The rarer settings unfold by themselves when a plan uses them. */
  protected readonly showMore = linkedSignal<string, boolean>({
    source: computed(() => [this.draft().id, this.day(), this.category()].join()),
    computation: () => {
      const d = untracked(this.draft);
      return !!(d.repeat || d.steps.length || d.countdown);
    },
  });
  protected readonly moreText = computed(() => {
    if (this.showMore()) return 'Fewer options';
    const { repeat } = this.draft();
    return `${repeat ? repeatText(repeat) : 'Repeat'}, checklist, countdown`;
  });
  protected readonly reminderChoices = computed(() => {
    const timed = this.draft().time !== null;
    const known = REMINDER_CHOICES.map((c) => ({
      minutes: c.minutes,
      name: timed ? c.timed : c.allDay,
    })).filter((c) => c.name);
    // Keep others that came with an imported file, or the menu would drop them unseen.
    const others = this.draft()
      .reminders.filter((m) => !known.some((c) => c.minutes === m))
      .map((minutes) => ({ minutes, name: `${minutes} minutes before` }));
    return [...known, ...others];
  });

  protected readonly reminderText = computed(() => {
    const [first, ...rest] = this.reminderChoices().filter((c) =>
      this.draft().reminders.includes(c.minutes),
    );
    return first ? first.name + (rest.length ? ` +${rest.length}` : '') : '';
  });

  focusTitle(): void {
    afterNextRender(() => this.titleInput().nativeElement.focus(), { injector: this.injector });
  }

  protected set<K extends keyof Draft>(key: K, value: Draft[K]): void {
    this.draft.update((d) => ({ ...d, [key]: value }));
  }

  protected setTitle(title: string): void {
    this.set('title', title);
    if (this.guessing()) this.setKind(guessCategory(title));
  }

  protected pickKind(category: CategoryId): void {
    this.guessing.set(false);
    this.setKind(category);
  }

  /** New birthdays come back every year, unless someone has set another repeat. */
  private setKind(category: CategoryId): void {
    this.draft.update((d) => {
      let { repeat } = d;
      if (!d.id && category === 'birthday') repeat ??= YEARLY;
      else if (repeat === YEARLY) repeat = null;
      return { ...d, category, repeat };
    });
  }

  protected setDates(start: IsoDate, end: IsoDate): void {
    this.draft.update((d) => ({ ...d, start, end }));
  }

  protected setRepeat(unit: RepeatUnit | null): void {
    const repeat = this.draft().repeat;
    this.set('repeat', unit && { every: 1, until: null, ...repeat, unit });
  }

  protected changeRepeat(change: Partial<Repeat>): void {
    const { repeat } = this.draft();
    if (repeat) this.set('repeat', { ...repeat, ...change });
  }

  protected addStep(input: HTMLInputElement, event?: Event): void {
    const text = input.value.trim();
    if (!text) return;
    // Otherwise Enter would save the whole plan.
    event?.preventDefault();
    this.set('steps', [...this.draft().steps, { text, done: false }]);
    input.value = '';
  }

  protected renameStep(index: number, text: string): void {
    this.set(
      'steps',
      this.draft().steps.map((step, i) => (i === index ? { ...step, text } : step)),
    );
  }

  protected dropStep(index: number): void {
    this.set(
      'steps',
      this.draft().steps.filter((_, i) => i !== index),
    );
  }

  protected edit(plan: Plan): void {
    this.draft.set({ ...plan });
    this.guessing.set(false);
    this.focusTitle();
  }

  protected duplicate(plan: Plan): void {
    const { id: _, ...copy } = plan;
    const steps = copy.steps.map((s) => ({ ...s, done: false }));
    this.draft.set({ ...copy, steps, done: [], skipped: [], title: `${plan.title} (copy)` });
    this.guessing.set(false);
    this.focusTitle();
  }

  protected cancel(): void {
    this.draft.set(this.blank());
    this.guessing.set(this.category() === null);
  }

  protected submit(event: Event): void {
    event.preventDefault();
    const draft = this.draft();
    const title = draft.title.trim();
    // The button is never disabled: Enter would do nothing until the page had caught up with the typing.
    if (!title) return this.focusTitle();
    const steps = draft.steps.filter((s) => s.text.trim());
    this.store.save({ ...draft, title, steps, notes: draft.notes.trim() });
    this.cancel();
    this.saved.emit({
      message: draft.id ? `Saved “${title}”` : `Added “${title}”`,
      start: draft.start,
    });
  }

  protected remove(plan: Plan): void {
    this.store.remove(plan.id);
    this.removed(plan);
  }

  protected skip(o: Occurrence): void {
    this.store.skip(o.plan.id, o.start);
    this.removed(o.plan);
  }

  private removed(plan: Plan): void {
    if (this.draft().id === plan.id) this.cancel();
    this.saved.emit({ message: `Deleted “${plan.title}”`, start: this.day() });
  }

  private blank(): Draft {
    const category = this.category() ?? 'goal';
    return newPlan({
      title: '',
      start: this.day(),
      category,
      repeat: category === 'birthday' ? YEARLY : null,
    });
  }
}
