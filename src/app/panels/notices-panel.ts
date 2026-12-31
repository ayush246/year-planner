import { TextFieldModule } from '@angular/cdk/text-field';
import { Component, inject, output, signal } from '@angular/core';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { MatSlideToggleModule } from '@angular/material/slide-toggle';
import { formatDay } from '../planner/dates';
import { Notice, NOTICE_COLORS } from '../planner/notices';
import { PlannerStore } from '../planner/planner.store';
import { ReminderService } from '../planner/reminder.service';
import { DateField } from './date-field';

type NoticeDraft = Omit<Notice, 'id'> & { id?: string };

const BLANK: NoticeDraft = { text: '', color: NOTICE_COLORS[0], important: false, until: null };

/** Notes that belong to no day. The same ones hang on the board by the tree. */
@Component({
  selector: 'app-notices-panel',
  imports: [DateField, MatButtonModule, MatIconModule, MatSlideToggleModule, TextFieldModule],
  template: `
    <form class="notice-form" (submit)="save($event)">
      <textarea
        #text
        id="notice-text"
        rows="3"
        cdkTextareaAutosize
        cdkAutosizeMinRows="3"
        cdkAutosizeMaxRows="8"
        maxlength="280"
        aria-label="Notice"
        placeholder="Write a notice…"
        [style.background]="draft().color"
        [value]="draft().text"
        (input)="set({ text: text.value })"
      ></textarea>
      <div class="swatches" role="group" aria-label="Paper colour">
        @for (color of colors; track color; let i = $index) {
          <button
            type="button"
            [style.background]="color"
            [attr.aria-label]="'Paper ' + (i + 1)"
            [attr.aria-pressed]="draft().color === color"
            (click)="set({ color })"
          ></button>
        }
      </div>
      <app-date-field
        label="Take down after"
        clearText="Never"
        [start]="draft().until"
        (changed)="set({ until: $event.start })"
        (cleared)="set({ until: null })"
      />
      <mat-slide-toggle
        id="notice-important"
        hideIcon
        [checked]="draft().important"
        (change)="set({ important: $event.checked })"
      >
        Show at the top of the screen too
      </mat-slide-toggle>
      <div class="notice-actions">
        <button matButton="filled" type="submit" [disabled]="!draft().text.trim()">
          {{ draft().id ? 'Save changes' : 'Pin to the board' }}
        </button>
        @if (draft().id) {
          <button matButton type="button" (click)="draft.set(blank)">Cancel</button>
        }
      </div>
    </form>

    <ul class="notices">
      @for (notice of store.notices(); track notice.id) {
        <li [style.background]="notice.color">
          <p>{{ notice.text }}</p>
          @if (notice.until; as until) {
            <small
              >{{ until < today() ? 'Came down after' : 'Until' }} {{ day(until, true) }}</small
            >
          }
          <div>
            <button
              matIconButton
              type="button"
              (click)="draft.set(notice)"
              aria-label="Edit notice"
            >
              <mat-icon svgIcon="edit" />
            </button>
            <button matIconButton type="button" (click)="remove(notice)" aria-label="Delete notice">
              <mat-icon svgIcon="delete" />
            </button>
          </div>
        </li>
      } @empty {
        <li class="none nothing">
          <img src="art/notices.webp" alt="" width="180" height="180" />
          <strong>The board is empty</strong>
          <p>Wi-Fi codes, house rules and wishes all fit here.</p>
        </li>
      }
    </ul>
  `,
})
export class NoticesPanel {
  readonly changed = output<string>();

  protected readonly store = inject(PlannerStore);
  protected readonly today = inject(ReminderService).today;
  protected readonly colors = NOTICE_COLORS;
  protected readonly day = formatDay;
  protected readonly blank = BLANK;
  protected readonly draft = signal<NoticeDraft>(BLANK);

  protected set(change: Partial<Notice>): void {
    this.draft.update((d) => ({ ...d, ...change }));
  }

  protected save(event: Event): void {
    event.preventDefault();
    const draft = this.draft();
    const text = draft.text.trim();
    if (!text) return;
    this.store.saveNotice({ ...draft, text });
    this.draft.set(BLANK);
    this.changed.emit(draft.id ? 'Saved the notice' : 'Pinned to the board');
  }

  protected remove(notice: Notice): void {
    this.store.removeNotice(notice.id);
    if (this.draft().id === notice.id) this.draft.set(BLANK);
    this.changed.emit('Took down the notice');
  }
}
