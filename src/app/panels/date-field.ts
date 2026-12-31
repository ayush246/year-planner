import { CdkTrapFocus } from '@angular/cdk/a11y';
import { OverlayModule } from '@angular/cdk/overlay';
import { Component, computed, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { formatDay, formatRange, IsoDate, parts } from '../planner/dates';
import { DatePicker, DateRange } from './date-picker';

/** A labelled date that opens the picker beside it. */
@Component({
  selector: 'app-date-field',
  imports: [CdkTrapFocus, DatePicker, MatIconModule, OverlayModule],
  template: `
    <button
      type="button"
      class="field-button"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      (click)="open.set(!open())"
    >
      <mat-icon svgIcon="calendar" />
      <span>
        <small>{{ label() }}</small>
        {{ text() }}
      </span>
      <mat-icon svgIcon="expand" class="turner" />
    </button>
    <ng-template
      cdkConnectedOverlay
      [cdkConnectedOverlayOrigin]="origin"
      [cdkConnectedOverlayOpen]="open()"
      cdkConnectedOverlayHasBackdrop
      cdkConnectedOverlayBackdropClass="cdk-overlay-transparent-backdrop"
      cdkConnectedOverlayPush
      [cdkConnectedOverlayViewportMargin]="8"
      [cdkConnectedOverlayOffsetY]="6"
      (backdropClick)="open.set(false)"
      (detach)="open.set(false)"
    >
      <div
        class="popover"
        role="dialog"
        [attr.aria-label]="label()"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
      >
        <app-date-picker
          [start]="start()"
          [end]="end()"
          [range]="range()"
          (changed)="changed.emit($event)"
          (settled)="open.set(false)"
        />
        @if (clearText(); as clear) {
          <button type="button" class="link" (click)="cleared.emit(); open.set(false)">
            {{ clear }}
          </button>
        }
      </div>
    </ng-template>
  `,
})
export class DateField {
  readonly label = input.required<string>();
  readonly start = input<IsoDate | null>(null);
  readonly end = input<IsoDate | null>(null);
  readonly range = input(false);
  /** What having no date is called. Without it a date is always needed. */
  readonly clearText = input<string | null>(null);
  readonly changed = output<DateRange>();
  readonly cleared = output<void>();

  protected readonly open = signal(false);
  protected readonly text = computed(() => {
    const start = this.start();
    if (!start) return this.clearText() ?? 'Choose a date';
    const end = (this.range() && this.end()) || start;
    const year = parts(end).year;
    return `${start === end ? formatDay(start, true) : formatRange(start, end)} ${year}`;
  });
}
