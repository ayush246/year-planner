import {
  AfterViewInit,
  Component,
  computed,
  ElementRef,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { MAT_DIALOG_DATA, MatDialogRef } from '@angular/material/dialog';
import { MatIconModule } from '@angular/material/icon';
import { formatDay, IsoDate, parts } from '../planner/dates';
import { PlannerStore } from '../planner/planner.store';
import { nextStart, Plan } from '../planner/plans';

export interface Command {
  name: string;
  icon: string;
  keys?: string;
  run(): void;
}

export interface PaletteData {
  commands: readonly Command[];
  today: IsoDate;
  open(day: IsoDate): void;
}

interface Entry extends Command {
  id: string;
  /** Where it came from; the first of each gets a heading. */
  group: 'Commands' | 'Plans';
}

const MOST = 8;

/** Everything the app can do, and every plan, a few letters away. */
@Component({
  selector: 'app-command-palette',
  imports: [MatIconModule],
  template: `
    <div class="palette-box">
      <mat-icon svgIcon="search" />
      <input
        #box
        cdkFocusInitial
        type="text"
        role="combobox"
        aria-expanded="true"
        aria-controls="palette-list"
        aria-autocomplete="list"
        aria-label="Search commands and plans"
        placeholder="Search commands and plans"
        autocomplete="off"
        maxlength="80"
        [attr.aria-activedescendant]="entries()[active()]?.id"
        [value]="text()"
        (input)="type(box.value)"
        (keydown)="key($event)"
      />
      <kbd>Esc</kbd>
    </div>
    <div #list id="palette-list" class="palette-list" role="listbox" aria-label="Results">
      @for (entry of entries(); track entry.id; let i = $index) {
        @if (entry.group !== entries()[i - 1]?.group) {
          <h3 role="presentation">{{ entry.group }}</h3>
        }
        <div
          role="option"
          [id]="entry.id"
          [attr.aria-selected]="i === active()"
          (pointermove)="active.set(i)"
          (click)="run(entry)"
        >
          <mat-icon [svgIcon]="entry.icon" />
          <span>{{ entry.name }}</span>
          @if (entry.keys) {
            <kbd>{{ entry.keys }}</kbd>
          }
        </div>
      } @empty {
        <div class="nothing">
          <img src="art/search.webp" alt="" width="150" height="150" />
          <strong>Nothing found for “{{ text() }}”</strong>
          <p>Try another word, or type a plan in the bar at the top.</p>
        </div>
      }
    </div>
    <p class="palette-foot" aria-hidden="true">
      <span><kbd>↑</kbd> <kbd>↓</kbd> Move</span>
      <span><kbd>Enter</kbd> Choose</span>
      <span class="count">{{ entries().length }} results</span>
    </p>
  `,
})
export class CommandPalette implements AfterViewInit {
  private readonly data = inject<PaletteData>(MAT_DIALOG_DATA);
  private readonly dialog = inject(MatDialogRef);
  private readonly store = inject(PlannerStore);
  private readonly box = viewChild.required<ElementRef<HTMLInputElement>>('box');
  private readonly list = viewChild.required<ElementRef<HTMLElement>>('list');
  protected readonly text = signal('');
  protected readonly active = signal(0);

  protected readonly entries = computed<Entry[]>(() => {
    const words = this.text().toLowerCase().split(/\s+/).filter(Boolean);
    const fits = (name: string) => words.every((word) => name.toLowerCase().includes(word));
    const commands = this.data.commands
      .filter((c) => fits(c.name))
      // What starts with the letters typed is meant more often than what contains them.
      .sort((a, b) => Number(starts(b, words)) - Number(starts(a, words)))
      .slice(0, words.length ? MOST : undefined)
      .map((c, i): Entry => ({ ...c, id: `command-${i}`, group: 'Commands' }));
    const plans: Plan[] = [];
    if (words.length) {
      for (const plan of this.store.plans()) {
        if (fits(plan.title)) plans.push(plan);
        if (plans.length === MOST) break;
      }
    }
    return [
      ...commands,
      ...plans.map((plan, i): Entry => {
        const day = nextStart(plan, this.data.today) ?? plan.start;
        return {
          id: `plan-${i}`,
          group: 'Plans',
          name: plan.title,
          icon: 'calendar',
          keys: `${formatDay(day)} ${parts(day).year}`,
          run: () => this.data.open(day),
        };
      }),
    ];
  });

  /** At once: the dialog itself waits a moment, and would lose the first letters typed. */
  ngAfterViewInit(): void {
    this.box().nativeElement.focus();
  }

  protected type(text: string): void {
    this.text.set(text);
    this.active.set(0);
  }

  protected key(event: KeyboardEvent): void {
    const count = this.entries().length;
    const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
    if (step && count) {
      event.preventDefault();
      this.active.update((i) => (i + step + count) % count);
      const id = this.entries()[this.active()].id;
      this.list().nativeElement.querySelector(`#${id}`)?.scrollIntoView({ block: 'nearest' });
    } else if (event.key === 'Enter' && count) {
      event.preventDefault();
      this.run(this.entries()[this.active()]);
    }
  }

  protected run(entry: Entry): void {
    // Closed first, so that what comes next can have the keyboard.
    this.dialog.afterClosed().subscribe(() => entry.run());
    this.dialog.close();
  }
}

const starts = (command: Command, words: string[]) =>
  !!words.length && command.name.toLowerCase().startsWith(words[0]);
