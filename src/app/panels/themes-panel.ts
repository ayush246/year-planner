import { Component, computed, inject, input } from '@angular/core';
import { MatButtonToggleModule } from '@angular/material/button-toggle';
import { MatIconModule } from '@angular/material/icon';
import { Light, PlannerStore } from '../planner/planner.store';
import { customTheme, Theme, ThemeId, THEMES } from '../planner/themes';

/** Where the twelve months sit in a preview: on a ring, as in the scene. */
const DOTS = Array.from({ length: 12 }, (_, i) => {
  const angle = (i / 12) * Math.PI * 2 - Math.PI / 2;
  return { x: 50 + 36 * Math.cos(angle), y: 53 + 30 * Math.sin(angle) };
});
const SKY = { day: ['#7fb4ee', '#e6f2ff'], night: ['#141a3c', '#4a5590'] };

/** Every theme with a small picture of it. Choosing one changes the scene straight away. */
@Component({
  selector: 'app-themes-panel',
  imports: [MatButtonToggleModule, MatIconModule],
  template: `
    <mat-button-toggle-group
      aria-label="Light"
      hideSingleSelectionIndicator
      [value]="light()"
      (change)="store.setLight($event.value)"
    >
      <mat-button-toggle value="day"><mat-icon svgIcon="day" inline /> Day</mat-button-toggle>
      <mat-button-toggle value="night"><mat-icon svgIcon="night" inline /> Night</mat-button-toggle>
    </mat-button-toggle-group>

    <div class="themes" role="radiogroup" aria-label="Theme">
      @for (theme of themes(); track theme.id) {
        <label>
          <input
            type="radio"
            name="theme"
            [value]="theme.id"
            [checked]="store.themeId() === theme.id"
            (change)="store.setTheme(theme.id)"
          />
          <span class="theme-picture" [style.background]="theme.sky" aria-hidden="true">
            @for (dot of dots; track $index) {
              <i
                [style.left.%]="dot.x"
                [style.top.%]="dot.y"
                [style.background]="theme.months[$index]"
              ></i>
            }
          </span>
          <strong>{{ theme.name }}</strong>
          <small>{{ theme.about }}</small>
        </label>
      }
    </div>

    @if (store.themeId() === 'custom') {
      <label class="color-choice">
        <input
          #color
          id="theme-color"
          type="color"
          [value]="store.themeColor()"
          (input)="store.setTheme('custom', color.value)"
        />
        Change your colour
      </label>
    }
  `,
})
export class ThemesPanel {
  /** The light in use now, whoever chose it. */
  readonly light = input.required<Light>();
  protected readonly store = inject(PlannerStore);
  protected readonly dots = DOTS;

  protected readonly themes = computed(() =>
    [...THEMES, customTheme(this.store.themeColor())].map((theme: Theme) => {
      const own = this.light() === 'night' ? theme.nightSky : theme.sky;
      return {
        id: theme.id as ThemeId,
        name: theme.name,
        about: theme.about,
        months: theme.months,
        sky: `linear-gradient(${(own ?? SKY[this.light()]).join()})`,
      };
    }),
  );
}
