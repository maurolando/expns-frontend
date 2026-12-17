import { moduloDePrueba } from 'src/testing/modulo-de-prueba';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { Gasto } from 'src/app/services/expense/expense.service';
import { DashboardComponent, saldoDe } from './dashboard.component';

describe('DashboardComponent', () => {
  let component: DashboardComponent;
  let fixture: ComponentFixture<DashboardComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule(moduloDePrueba([DashboardComponent]))
    .compileComponents();

    fixture = TestBed.createComponent(DashboardComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });

  // Mismo caso que SaldosPorPersonaTest del backend: las dos cuentas tienen que coincidir.
  it('mi saldo: ingresos - gastos pagados - ahorros; de un compartido, solo mi aporte', () => {
    const ana = { id: '1' }, beto = { id: '2' };
    const gastos = [
      { amount: 200, pagado: true, persona: ana },
      { amount: 999, pagado: false, persona: ana },
      { amount: 300, pagado: true, esCompartido: true, persona: ana, pagosCompartidos: [
        { persona: ana, monto: 100 }, { persona: beto, monto: 200 }
      ] },
      // Compartido sin completar: el global todavía no lo descuenta, así que acá tampoco.
      { amount: 800, pagado: false, esCompartido: true, persona: ana, pagosCompartidos: [{ persona: ana, monto: 50 }] }
    ] as unknown as Gasto[];
    const ingresos = [{ monto: 1000, persona: ana }, { monto: 500, persona: beto }] as any[];
    const ahorros = [{ monto: 100, persona: beto }, { monto: 70 }] as any[];

    expect(saldoDe('1', gastos, ingresos, ahorros)).toEqual({ ingresos: 1000, gastos: 300, ahorros: 0, saldo: 700 });
    expect(saldoDe('2', gastos, ingresos, ahorros)).toEqual({ ingresos: 500, gastos: 200, ahorros: 100, saldo: 200 });
  });
});
