import { TestBed } from '@angular/core/testing';
import { Apollo } from 'apollo-angular';
import { of, throwError } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { HogarService } from './hogar.service';

describe('HogarService.cerrarPendientes', () => {
  let usuario: string;
  let mutate: jasmine.Spy;
  let service: HogarService;

  beforeEach(() => {
    localStorage.removeItem('cierre_revisado');
    usuario = '1';
    mutate = jasmine.createSpy().and.returnValue(of({ data: { cerrarMesesPendientes: 0 } }));
    TestBed.configureTestingModule({ providers: [
      { provide: Apollo, useValue: { mutate } },
      { provide: AuthService, useValue: { getUsuarioActual: () => ({ id: usuario }) } }
    ] });
    service = TestBed.inject(HogarService);
  });

  afterEach(() => localStorage.removeItem('cierre_revisado'));

  it('pregunta una vez por día, y de nuevo si entra otra persona', () => {
    service.cerrarPendientes().subscribe();
    service.cerrarPendientes().subscribe();
    expect(mutate).toHaveBeenCalledTimes(1);

    usuario = '2';
    service.cerrarPendientes().subscribe();
    expect(mutate).toHaveBeenCalledTimes(2);
  });

  it('si falló, vuelve a intentar', () => {
    mutate.and.returnValue(throwError(() => new Error('sin red')));
    service.cerrarPendientes().subscribe({ error: () => {} });
    service.cerrarPendientes().subscribe({ error: () => {} });
    expect(mutate).toHaveBeenCalledTimes(2);
  });
});
