import { computed, DestroyRef, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { IsoDate } from './dates';
import { DayWeather, Forecast, readForecast } from './forecast';
import { PlannerStore, Town } from './planner.store';

const FRESH_MS = 30 * 60_000;
const FAHRENHEIT = new Set(['US', 'BS', 'BZ', 'KY', 'PW', 'FM', 'MH', 'LR']);

/** The forecast for a town that someone has typed in. Until then nothing is asked or sent. */
@Injectable({ providedIn: 'root' })
export class WeatherService {
  private readonly store = inject(PlannerStore);
  private readonly fahrenheit = FAHRENHEIT.has(new Intl.Locale(navigator.language).region ?? '');
  private asked = 0;

  private readonly forecast = signal<Forecast | null>(null);
  readonly failed = signal(false);
  readonly now = computed(() => this.forecast()?.now ?? null);

  constructor() {
    effect(() => {
      const town = this.store.town();
      this.forecast.set(null);
      if (town) untracked(() => void this.refresh(town));
    });
    const again = () => {
      const town = this.store.town();
      if (town && !document.hidden && Date.now() - this.asked > FRESH_MS) void this.refresh(town);
    };
    const timer = setInterval(again, 60_000);
    document.addEventListener('visibilitychange', again);
    inject(DestroyRef).onDestroy(() => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', again);
    });
  }

  on(day: IsoDate): DayWeather | null {
    return this.forecast()?.days.get(day) ?? null;
  }

  degrees(value: number): string {
    return `${value}°`;
  }

  describe({ name, high, low }: DayWeather): string {
    return `${name}, ${this.degrees(low)} to ${this.degrees(high)}`;
  }

  async search(name: string, signal: AbortSignal): Promise<(Town & { where: string })[]> {
    const url = new URL('https://geocoding-api.open-meteo.com/v1/search');
    url.search = String(new URLSearchParams({ name, count: '6', format: 'json' }));
    const { results = [] } = await ask(url, signal);
    return results.map((r: Record<string, unknown>) => ({
      name: String(r['name']),
      where: [r['admin1'], r['country']].filter(Boolean).join(', '),
      // About ten kilometres: enough for the weather, and it doesn't point at a home.
      latitude: Math.round(Number(r['latitude']) * 10) / 10,
      longitude: Math.round(Number(r['longitude']) * 10) / 10,
    }));
  }

  private async refresh(town: Town): Promise<void> {
    this.asked = Date.now();
    const url = new URL('https://api.open-meteo.com/v1/forecast');
    url.search = String(
      new URLSearchParams({
        latitude: String(town.latitude),
        longitude: String(town.longitude),
        current: 'weather_code,temperature_2m',
        daily: 'weather_code,temperature_2m_max,temperature_2m_min',
        temperature_unit: this.fahrenheit ? 'fahrenheit' : 'celsius',
        timezone: 'auto',
        forecast_days: '16',
      }),
    );
    try {
      const forecast = readForecast(await ask(url));
      if (this.store.town() !== town) return;
      this.forecast.set(forecast);
      this.failed.set(false);
    } catch {
      // An old forecast is still better than none.
      if (this.store.town() === town) this.failed.set(true);
    }
  }
}

async function ask(url: URL, signal?: AbortSignal) {
  const response = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!response.ok) throw new Error(`${url.host} answered ${response.status}`);
  return response.json();
}
