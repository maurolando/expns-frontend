import { TestBed } from '@angular/core/testing';
import { of } from 'rxjs';
import { AhorroService } from 'src/app/services/ahorro/ahorro.service';
import { moduloDePrueba } from 'src/testing/modulo-de-prueba';
import { MetasAhorroComponent, plazoDe } from './metas-ahorro.component';

describe('MetasAhorroComponent', () => {
  const hoy = new Date(2026, 11, 17);

  it('hasta un año es corto plazo; después, largo', () => {
    expect(plazoDe('2027-12-17', hoy)).toBe('Corto plazo');
    expect(plazoDe('2027-12-18', hoy)).toBe('Largo plazo');
    expect(plazoDe(null, hoy)).toBe('Sin plazo');
  });

  it('muestra lo ahorrado de cada meta y no pasa de 100%', () => {
    TestBed.configureTestingModule(moduloDePrueba([MetasAhorroComponent]));
    spyOn(TestBed.inject(AhorroService), 'getMetas').and.returnValue(of([
      { id: '1', nombre: 'VIAJE', monto: 100, ahorrado: 150 },
    ]));
    const fixture = TestBed.createComponent(MetasAhorroComponent);
    fixture.detectChanges();
    expect(fixture.nativeElement.querySelector('.meta').textContent).toContain('VIAJE');
    expect(fixture.nativeElement.querySelector('.montos').textContent).toContain('100%');
  });
});
