import { readForecast } from './forecast';

describe('readForecast', () => {
  it('reads the current weather and the days ahead', () => {
    const { now, days } = readForecast({
      current: { weather_code: 73, temperature_2m: -0.6 },
      daily: {
        time: ['2026-12-30', '2026-12-31'],
        weather_code: [61, 0],
        temperature_2m_max: [7.4, 3.5],
        temperature_2m_min: [2.1, -1.2],
      },
    });
    expect(now).toMatchObject({ skies: 'snow', name: 'Snow' });
    expect(days.get('2026-12-30')).toEqual({ skies: 'rain', name: 'Light rain', high: 7, low: 2 });
    expect(days.get('2026-12-31')?.skies).toBe('clear');
  });

  it('leaves out what it does not understand', () => {
    expect(readForecast(null)).toEqual({ now: null, days: new Map() });
    const daily = { time: ['2026-12-30', 'soon'], weather_code: [1234, 0] };
    expect(readForecast({ daily }).days.size).toBe(0);
  });
});
