import { Component, computed, input, output, signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { parseTime } from '../planner/dates';

/** Every half hour, starting with the morning. */
const TIMES = Array.from({ length: 48 }, (_, i) => {
  const minutes = (360 + i * 30) % 1440;
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(Math.floor(minutes / 60))}:${two(minutes % 60)}`;
});

/** A time of day to type in any common way, or to pick. */
@Component({
  selector: 'app-time-field',
  imports: [MatAutocompleteModule, MatButtonModule, MatIconModule],
  template: `
    <div class="field">
      <mat-icon svgIcon="clock" />
      <label for="plan-time">Time</label>
      <input
        #box
        id="plan-time"
        autocomplete="off"
        maxlength="8"
        placeholder="All day"
        [value]="typed() ?? time() ?? ''"
        (input)="type(box.value)"
        (focus)="box.select()"
        (blur)="menu.isOpen || settle(box)"
        [matAutocomplete]="menu"
      />
      @if (time()) {
        <button matIconButton type="button" aria-label="Clear the time" (click)="clear()">
          <mat-icon svgIcon="close" />
        </button>
      }
    </div>
    <mat-autocomplete
      #menu
      [autoActiveFirstOption]="!!typed()"
      (optionSelected)="pick($event.option.value)"
      (closed)="onClosed(box)"
    >
      @for (option of options(); track option) {
        <mat-option [value]="option">{{ option }}</mat-option>
      }
    </mat-autocomplete>
  `,
})
export class TimeField {
  readonly time = input.required<string | null>();
  readonly changed = output<string | null>();

  /** Null unless someone is typing. */
  protected readonly typed = signal<string | null>(null);
  protected readonly options = computed(() => {
    const typed = this.typed()?.trim();
    if (!typed) return TIMES;
    const read = parseTime(typed);
    const like = TIMES.filter((t) => t.startsWith(typed) || t.startsWith(`0${typed}`));
    return [...new Set([...(read ? [read] : []), ...like])];
  });

  protected type(text: string): void {
    this.typed.set(text);
    const time = parseTime(text);
    if (time || !text.trim()) this.changed.emit(time);
  }

  protected pick(time: string): void {
    this.typed.set(null);
    this.changed.emit(time);
  }

  protected clear(): void {
    this.typed.set(null);
    this.changed.emit(null);
  }

  /** The list also closes while typing, when nothing in it matches; that is no reason to stop. */
  protected onClosed(box: HTMLInputElement): void {
    if (box !== box.ownerDocument.activeElement) this.settle(box);
  }

  /** Shows the time as it was understood. */
  protected settle(box: HTMLInputElement): void {
    this.typed.set(null);
    // The binding may not have changed, although the text in the box has.
    setTimeout(() => (box.value = this.typed() ?? this.time() ?? ''));
  }
}
