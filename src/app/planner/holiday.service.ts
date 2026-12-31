import { computed, inject, Injectable, resource } from '@angular/core';
import { IsoDate } from './dates';
import { PlannerStore } from './planner.store';

/** Public holidays, worked out on this device. The rules are only loaded once they're wanted. */
@Injectable({ providedIn: 'root' })
export class HolidayService {
  private readonly store = inject(PlannerStore);

  private readonly rules = resource({
    params: () => this.store.country() ?? undefined,
    loader: async ({ params: country }) => {
      const { default: Holidays } = await import('date-holidays');
      return new Holidays(country, { types: ['public'] });
    },
  });
  private readonly years = new Map<string, ReadonlyMap<IsoDate, string>>();

  readonly failed = computed(() => !!this.rules.error());

  /** Names by date. Empty until a country is chosen and its rules have arrived. */
  in(year: number): ReadonlyMap<IsoDate, string> {
    const country = this.store.country();
    const rules = this.rules.hasValue() ? this.rules.value() : undefined;
    if (!country || !rules || this.rules.isLoading()) return new Map();
    const key = `${country}|${year}`;
    let days = this.years.get(key);
    if (!days) {
      const found = new Map<IsoDate, string>();
      for (const { date, name } of rules.getHolidays(year)) {
        const day = date.slice(0, 10);
        found.set(day, found.has(day) ? `${found.get(day)}, ${name}` : name);
      }
      this.years.set(key, (days = found));
    }
    return days;
  }

  async countries(): Promise<{ code: string; name: string }[]> {
    const { default: Holidays } = await import('date-holidays');
    return Object.entries(new Holidays().getCountries('en'))
      .map(([code, name]) => ({ code, name }))
      .sort((a, b) => a.name.localeCompare(b.name));
  }
}
