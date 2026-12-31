import { Component, computed, inject, resource, signal } from '@angular/core';
import { MatAutocompleteModule } from '@angular/material/autocomplete';
import { MatButtonModule } from '@angular/material/button';
import { MatIconModule } from '@angular/material/icon';
import { HolidayService } from '../planner/holiday.service';
import { PlannerStore } from '../planner/planner.store';

/** Whose public holidays to show: type a few letters to find a country. */
@Component({
  selector: 'app-country-field',
  imports: [MatAutocompleteModule, MatButtonModule, MatIconModule],
  template: `
    <div class="field">
      <mat-icon svgIcon="flag" />
      <label for="set-country">Public holidays</label>
      <input
        #box
        id="set-country"
        autocomplete="off"
        placeholder="Search for a country"
        [value]="typed() ?? name()"
        (input)="typed.set(box.value)"
        (focus)="box.select()"
        (blur)="menu.isOpen || settle(box)"
        [matAutocomplete]="menu"
      />
      @if (store.country()) {
        <button matIconButton type="button" aria-label="Show no holidays" (click)="clear(box)">
          <mat-icon svgIcon="close" />
        </button>
      }
    </div>
    <mat-autocomplete
      #menu
      [autoActiveFirstOption]="!!typed()"
      [displayWith]="nameOf"
      (optionSelected)="pick($event.option.value)"
      (closed)="onClosed(box)"
    >
      @for (country of options(); track country.code) {
        <mat-option [value]="country.code">{{ country.name }}</mat-option>
      } @empty {
        @if (typed()) {
          <mat-option disabled>No country found</mat-option>
        }
      }
    </mat-autocomplete>
    @if (countries.error() || holidays.failed()) {
      <p>The holiday list couldn’t be loaded. Check your connection and open this again.</p>
    }
  `,
})
export class CountryField {
  protected readonly store = inject(PlannerStore);
  protected readonly holidays = inject(HolidayService);
  protected readonly countries = resource({ loader: () => this.holidays.countries() });

  /** Null unless someone is typing. */
  protected readonly typed = signal<string | null>(null);
  protected readonly name = computed(() => this.nameOf(this.store.country()));
  protected readonly options = computed(() => {
    const all = this.countries.hasValue() ? this.countries.value() : [];
    const typed = plain(this.typed() ?? '');
    if (typed) {
      const starts = all.filter((c) => plain(c.name).startsWith(typed));
      return [
        ...starts,
        ...all.filter((c) => plain(c.name).includes(typed) && !starts.includes(c)),
      ];
    }
    // The country that this device is set to is the likeliest.
    const here = new Intl.Locale(navigator.language).region;
    return [...all.filter((c) => c.code === here), ...all.filter((c) => c.code !== here)];
  });

  protected readonly nameOf = (code: string | null): string =>
    (this.countries.hasValue() && this.countries.value().find((c) => c.code === code)?.name) || '';

  protected pick(code: string): void {
    this.typed.set(null);
    this.store.setCountry(code);
  }

  protected clear(box: HTMLInputElement): void {
    this.store.setCountry(null);
    this.settle(box);
  }

  /** The list also closes while typing, when nothing in it matches; that is no reason to stop. */
  protected onClosed(box: HTMLInputElement): void {
    if (box !== box.ownerDocument.activeElement) this.settle(box);
  }

  /** Puts back the country in use when the typing led to none. */
  protected settle(box: HTMLInputElement): void {
    this.typed.set(null);
    setTimeout(() => (box.value = this.typed() ?? this.name()));
  }
}

/** Without accents or capitals, so that "aland" finds Åland. */
const plain = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase();
