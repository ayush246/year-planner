import { Component, computed, inject, resource, signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { PlannerStore, Town } from '../planner/planner.store';
import { WeatherService } from '../planner/weather.service';

const PAUSE_MS = 300;

/** Where to show the weather for. Nothing is looked up until someone types a name. */
@Component({
  selector: 'app-town-field',
  imports: [MatAutocompleteModule, MatButtonModule, MatIconModule],
  template: `
    <div class="field">
      <mat-icon svgIcon="place" />
      <label for="set-town">Weather for</label>
      <input
        #box
        id="set-town"
        autocomplete="off"
        placeholder="Search for a town"
        [value]="typed() ?? store.town()?.name ?? ''"
        (input)="typed.set(box.value)"
        (focus)="box.select()"
        (blur)="menu.isOpen || settle(box)"
        [matAutocomplete]="menu"
      />
      @if (store.town()) {
        <button matIconButton type="button" aria-label="Show no weather" (click)="clear(box)">
          <mat-icon svgIcon="close" />
        </button>
      }
    </div>
    <mat-autocomplete
      #menu
      autoActiveFirstOption
      [displayWith]="nameOf"
      (optionSelected)="pick($event.option.value)"
      (closed)="onClosed(box)"
    >
      @for (town of towns(); track $index) {
        <mat-option [value]="town" class="town-option">
          {{ town.name }} <small>{{ town.where }}</small>
        </mat-option>
      } @empty {
        @if (query() && !found.isLoading()) {
          <mat-option disabled>{{
            found.error() ? 'The search can’t be reached' : 'No town found'
          }}</mat-option>
        }
      }
    </mat-autocomplete>
    <p class="fine">
      @if (weather.failed()) {
        The forecast can’t be reached just now.
      }
      Weather data by
      <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a>. Only the
      town’s rough position is sent there.
    </p>
  `,
})
export class TownField {
  protected readonly store = inject(PlannerStore);
  protected readonly weather = inject(WeatherService);

  /** Null unless someone is typing. */
  protected readonly typed = signal<string | null>(null);
  protected readonly query = computed(() => {
    const typed = this.typed()?.trim() ?? '';
    return typed.length > 1 ? typed : undefined;
  });
  protected readonly found = resource({
    params: () => this.query(),
    loader: async ({ params: name, abortSignal }) => {
      // Not for every letter.
      await new Promise((done) => setTimeout(done, PAUSE_MS));
      return abortSignal.aborted ? [] : this.weather.search(name, abortSignal);
    },
  });
  protected readonly towns = computed(() => (this.found.hasValue() ? this.found.value() : []));
  protected readonly nameOf = (town: Town | null) => town?.name ?? '';

  protected pick({ name, latitude, longitude }: Town): void {
    this.typed.set(null);
    this.store.setTown({ name, latitude, longitude });
  }

  protected clear(box: HTMLInputElement): void {
    this.store.setTown(null);
    this.settle(box);
  }

  protected onClosed(box: HTMLInputElement): void {
    if (box !== box.ownerDocument.activeElement) this.settle(box);
  }

  protected settle(box: HTMLInputElement): void {
    this.typed.set(null);
    setTimeout(() => (box.value = this.typed() ?? this.store.town()?.name ?? ''));
  }
}
