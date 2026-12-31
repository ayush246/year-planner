import { CdkTrapFocus } from '@angular/cdk/a11y';
import { OverlayModule } from '@angular/cdk/overlay';
import { Component, computed, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { CATEGORIES, CategoryId } from '../planner/plans';

/** Shows what kind of plan it is as its toy, and opens all the others. */
@Component({
  selector: 'app-kind-picker',
  imports: [CdkTrapFocus, MatIconModule, OverlayModule],
  template: `
    <button
      type="button"
      class="kind-button"
      cdkOverlayOrigin
      #origin="cdkOverlayOrigin"
      aria-haspopup="dialog"
      [attr.aria-expanded]="open()"
      [attr.aria-label]="'Kind of plan: ' + name()"
      (click)="open.set(!open())"
    >
      <img [src]="'toys/' + kind() + '.png'" alt="" width="44" height="44" />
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
        class="popover kind-popover"
        role="dialog"
        aria-label="Kind of plan"
        cdkTrapFocus
        cdkTrapFocusAutoCapture
        (keydown.enter)="open.set(false)"
      >
        <div class="kinds" role="radiogroup" aria-label="Kind of plan">
          @for (c of categories; track c.id) {
            <!-- A click has a detail; moving with the arrow keys does not, and leaves this open. -->
            <label (click)="$event.detail && open.set(false)">
              <input
                type="radio"
                name="kind"
                [value]="c.id"
                [checked]="kind() === c.id"
                [attr.cdkFocusInitial]="kind() === c.id ? '' : null"
                (change)="picked.emit(c.id)"
              />
              <img [src]="'toys/' + c.id + '.png'" alt="" width="48" height="48" />
              <span>{{ c.name }}</span>
            </label>
          }
        </div>
      </div>
    </ng-template>
  `,
})
export class KindPicker {
  readonly kind = input.required<CategoryId>();
  readonly picked = output<CategoryId>();

  protected readonly categories = CATEGORIES;
  protected readonly open = signal(false);
  protected readonly name = computed(() => CATEGORIES.find((c) => c.id === this.kind())!.name);
}
