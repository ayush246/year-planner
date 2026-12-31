import { isIsoDate, IsoDate } from './dates';

export type Skies = 'clear' | 'cloud' | 'fog' | 'rain' | 'snow' | 'storm';

export interface DayWeather {
  skies: Skies;
  /** What it is called, such as "Light rain". */
  name: string;
  high: number;
  low: number;
}

export interface Forecast {
  now: { skies: Skies; name: string; temperature: number } | null;
  days: ReadonlyMap<IsoDate, DayWeather>;
}

/** The weather codes of the World Meteorological Organization, as Open-Meteo sends them. */
const CODES: readonly (readonly [codes: readonly number[], skies: Skies, name: string])[] = [
  [[0], 'clear', 'Clear'],
  [[1], 'clear', 'Mostly clear'],
  [[2], 'cloud', 'Some cloud'],
  [[3], 'cloud', 'Cloudy'],
  [[45, 48], 'fog', 'Fog'],
  [[51, 53, 55], 'rain', 'Drizzle'],
  [[56, 57, 66, 67], 'rain', 'Freezing rain'],
  [[61, 80], 'rain', 'Light rain'],
  [[63, 81], 'rain', 'Rain'],
  [[65, 82], 'rain', 'Heavy rain'],
  [[71, 77, 85], 'snow', 'Light snow'],
  [[73], 'snow', 'Snow'],
  [[75, 86], 'snow', 'Heavy snow'],
  [[95, 96, 99], 'storm', 'Thunderstorm'],
];

function meaning(code: unknown): { skies: Skies; name: string } | null {
  const found = CODES.find(([codes]) => codes.includes(code as number));
  return found ? { skies: found[1], name: found[2] } : null;
}

export function readForecast(data: unknown): Forecast {
  const { current, daily } = (data ?? {}) as {
    current?: Record<string, unknown>;
    daily?: Record<string, unknown[]>;
  };
  const days = new Map<IsoDate, DayWeather>();
  (daily?.['time'] ?? []).forEach((day, i) => {
    const sky = meaning(daily!['weather_code']?.[i]);
    const high = daily!['temperature_2m_max']?.[i];
    const low = daily!['temperature_2m_min']?.[i];
    if (!isIsoDate(day) || !sky || typeof high !== 'number' || typeof low !== 'number') return;
    days.set(day, { ...sky, high: Math.round(high), low: Math.round(low) });
  });
  const sky = meaning(current?.['weather_code']);
  const temperature = current?.['temperature_2m'];
  const now =
    sky && typeof temperature === 'number'
      ? { ...sky, temperature: Math.round(temperature) }
      : null;
  return { now, days };
}
