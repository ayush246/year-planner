import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import {
  MatAutocompleteModule,
  MatAutocompleteSelectedEvent,
  MatAutocompleteTrigger,
} from '@angular/material/autocomplete';
import { MatIconModule } from '@angular/material/icon';
import { formatRange, IsoDate, parts } from '../planner/dates';
import { nextStart, occurrencesIn, Plan, repeatText } from '../planner/plans';
import { PlannerStore } from '../planner/planner.store';
import { DateFinder, Draft, QuickPlan, readQuickPlan } from '../planner/quick-add';

type Choice = { add: QuickPlan } | { open: IsoDate };

/** Plans never change once made, so this holds for as long as they exist. */
const searched = new WeakMap<Plan, string>();
function searchable(plan: Plan): string {
  let text = searched.get(plan);
  if (text === undefined) {
    const tags = plan.tags.map((t) => `#${t}`).join(' ');
    text = `${plan.title} ${plan.notes} ${tags}`.toLowerCase();
    searched.set(plan, text);
  }
  return text;
}

/** One box to add a plan in plain words, or to find one. */
@Component({
  selector: 'app-quick-bar',
  imports: [MatAutocompleteModule, MatIconModule],
  template: `
    <mat-icon svgIcon="add" />
    <input
      #box
      id="quick-add"
      type="text"
      maxlength="160"
      autocomplete="off"
      aria-label="Add or find a plan"
      placeholder="Try “Rome 3–9 May #family”"
      [value]="text()"
      (input)="text.set(box.value)"
      (focus)="learnWords()"
      (keydown.enter)="enter(trigger)"
      #trigger="matAutocompleteTrigger"
      [matAutocomplete]="menu"
    />
    <kbd class="wide" aria-hidden="true">/</kbd>
    <mat-autocomplete
      #menu
      autoActiveFirstOption
      [displayWith]="nothing"
      (optionSelected)="choose($event)"
    >
      @if (reading(); as plan) {
        <mat-option [value]="{ add: plan }" class="quick-option">
          <img [src]="'toys/' + plan.category + '.png'" alt="" width="40" height="40" />
          <span>
            <strong>Add “{{ plan.title }}”</strong>
            <small>{{ when(plan) }}</small>
          </span>
          <span class="end"><mat-icon svgIcon="add" /></span>
        </mat-option>
      }
      @for (found of matches(); track found.plan.id) {
        <mat-option [value]="{ open: found.start }" class="quick-option">
          <img [src]="'toys/' + found.plan.category + '.png'" alt="" width="40" height="40" />
          <span>
            <strong>{{ found.plan.title }}</strong>
            <small>{{ range(found.start, found.end) }} {{ yearOf(found.start) }}</small>
          </span>
          <span class="end"><mat-icon svgIcon="next" /></span>
        </mat-option>
      }
    </mat-autocomplete>
  `,
})
export class QuickBar {
  readonly today = input.required<IsoDate>();
  readonly year = input.required<number>();
  /** Used when the text names no date. */
  readonly fallback = input.required<IsoDate>();
  /** The plan as understood so far; null once there is none. */
  readonly preview = output<QuickPlan | null>();
  readonly add = output<Draft>();
  readonly open = output<IsoDate>();

  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private readonly store = inject(PlannerStore);
  protected readonly text = signal('');
  private readonly finder = signal<DateFinder | undefined>(undefined);
  protected readonly range = formatRange;
  protected readonly yearOf = (date: IsoDate) => parts(date).year;
  protected readonly nothing = () => '';

  protected readonly reading = computed(() => {
    const plan = readQuickPlan(
      this.text(),
      this.today(),
      this.year(),
      this.fallback(),
      this.finder(),
    );
    return plan.title ? plan : null;
  });

  protected readonly matches = computed(() => {
    const words = this.text().trim().toLowerCase();
    if (words.length < 2) return [];
    const hits = this.store
      .plans()
      .filter((p) => searchable(p).includes(words))
      .slice(0, 5);
    return hits.map((plan) => this.shown(plan));
  });

  constructor() {
    let last: QuickPlan | null = null;
    effect(() => {
      const plan = this.reading();
      const next = plan?.dated ? plan : null;
      if (next !== last) this.preview.emit((last = next));
    });
  }

  /** More ways to say a date, fetched when someone is about to type one. */
  protected async learnWords(): Promise<void> {
    if (this.finder()) return;
    // Without them the usual ways still work.
    const words = await import('../planner/date-words').catch(() => null);
    if (words) this.finder.set((text, today) => words.findDateWords(text, today));
  }

  focus(): void {
    this.box().nativeElement.focus();
  }

  protected when(plan: QuickPlan): string {
    const year = parts(plan.start).year;
    const more = [
      plan.time,
      plan.repeat && repeatText(plan.repeat),
      ...plan.tags.map((t) => `#${t}`),
    ];
    return [`${formatRange(plan.start, plan.end)} ${year}`, ...more].filter(Boolean).join(', ');
  }

  /** For those who type faster than the list opens: takes what it would have offered first. */
  protected enter(trigger: MatAutocompleteTrigger): void {
    const plan = this.reading();
    const [match] = this.matches();
    if (trigger.activeOption || !(plan || match)) return;
    trigger.closePanel();
    this.take(plan ? { add: plan } : { open: match.start });
  }

  protected choose(event: MatAutocompleteSelectedEvent): void {
    this.take(event.option.value as Choice);
  }

  private take(choice: Choice): void {
    this.text.set('');
    if ('open' in choice) return this.open.emit(choice.open);
    const { dated: _, ...plan } = choice.add;
    this.add.emit(plan);
  }

  /** Repeating plans are shown in the year on screen, at the next one if that is there. */
  private shown(plan: Plan): { plan: Plan; start: IsoDate; end: IsoDate } {
    if (!plan.repeat) return { plan, start: plan.start, end: plan.end };
    const next = nextStart(plan, this.today());
    const all = occurrencesIn([plan], this.year());
    const here = all.find((o) => o.start === next) ?? all.at(-1);
    return { plan, start: here?.start ?? plan.start, end: here?.end ?? plan.end };
  }
}
