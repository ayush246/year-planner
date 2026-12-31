import { Component, computed, inject, input, output, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { PlannerStore } from '../planner/planner.store';
import { cleanTag } from '../planner/plans';

/** Tags as chips, with a box to type more and the ones already in use to press. */
@Component({
  selector: 'app-tag-editor',
  imports: [MatIconModule],
  template: `
    <div class="tag-box">
      <mat-icon svgIcon="tag" />
      @for (tag of tags(); track tag) {
        <span class="tag" [style.--tag]="store.tagColor(tag)">
          {{ tag }}
          <button type="button" (click)="remove(tag)" [attr.aria-label]="'Remove tag ' + tag">
            <mat-icon svgIcon="close" inline />
          </button>
        </span>
      }
      <input
        #box
        id="plan-tags"
        aria-label="Add a tag"
        autocomplete="off"
        maxlength="30"
        [placeholder]="tags().length ? '' : 'Add tags'"
        [value]="text()"
        (input)="type(box)"
        (keydown)="onKey($event)"
        (blur)="add(text())"
      />
    </div>
    @if (suggestions().length) {
      <div class="tag-row">
        @for (tag of suggestions(); track tag) {
          <button
            type="button"
            class="tag"
            [style.--tag]="store.tagColor(tag)"
            (pointerdown)="$event.preventDefault()"
            (click)="add(tag)"
            [attr.aria-label]="'Add tag ' + tag"
          >
            {{ tag }}
          </button>
        }
      </div>
    }
  `,
})
export class TagEditor {
  readonly tags = input.required<readonly string[]>();
  readonly changed = output<string[]>();

  protected readonly store = inject(PlannerStore);
  protected readonly text = signal('');
  protected readonly suggestions = computed(() => {
    const typed = cleanTag(this.text());
    return this.store
      .tags()
      .map((t) => t.name)
      .filter((name) => !this.tags().includes(name) && name.includes(typed))
      .slice(0, 6);
  });

  protected type(box: HTMLInputElement): void {
    // A comma or a space ends a tag.
    if (/\S[\s,]/.test(box.value)) {
      this.add(box.value);
      // Pasted text never reached the signal, so its binding would not clear it.
      box.value = '';
    } else this.text.set(box.value);
  }

  protected onKey(event: KeyboardEvent): void {
    if (event.key === 'Enter' && this.text().trim()) {
      event.preventDefault();
      this.add(this.text());
    } else if (event.key === 'Backspace' && !this.text() && this.tags().length) {
      this.remove(this.tags().at(-1)!);
    }
  }

  protected add(text: string): void {
    this.text.set('');
    const tags = new Set([...this.tags(), ...text.split(',').map(cleanTag).filter(Boolean)]);
    if (tags.size > this.tags().length) this.changed.emit([...tags]);
  }

  protected remove(tag: string): void {
    this.changed.emit(this.tags().filter((t) => t !== tag));
  }
}
