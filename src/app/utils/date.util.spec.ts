import { rangoDelPeriodo } from './date.util';

describe('rangoDelPeriodo', () => {
  it('con inicio 1 es el mes calendario', () => {
    expect(rangoDelPeriodo(new Date(2026, 10, 15), 1)).toEqual({ desde: new Date(2026, 10, 1), hasta: new Date(2026, 10, 30) });
  });

  it('con inicio 4, el 3 todavía es el mes anterior y cruza el año', () => {
    expect(rangoDelPeriodo(new Date(2027, 0, 3), 4)).toEqual({ desde: new Date(2026, 11, 4), hasta: new Date(2027, 0, 3) });
  });
});
