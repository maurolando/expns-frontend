import { moduloDePrueba } from 'src/testing/modulo-de-prueba';
import { ComponentFixture, TestBed } from '@angular/core/testing';

import { AuthService } from 'src/app/services/auth/auth.service';
import { IngresoFormComponent } from './ingreso-form.component';

describe('IngresoFormComponent', () => {
  let component: IngresoFormComponent;
  let fixture: ComponentFixture<IngresoFormComponent>;

  beforeEach(async () => {
    await TestBed.configureTestingModule(moduloDePrueba([IngresoFormComponent]))
    .compileComponents();

    fixture = TestBed.createComponent(IngresoFormComponent);
    component = fixture.componentInstance;
    fixture.detectChanges();
  });

  it('should create', () => {
    expect(component).toBeTruthy();
  });
});

describe('IngresoFormComponent: persona preseleccionada (#104)', () => {
  function crear(data: unknown) {
    TestBed.configureTestingModule(moduloDePrueba([IngresoFormComponent], data));
    spyOn(TestBed.inject(AuthService), 'getUsuarioActual').and.returnValue({ id: '7', nombre: 'MAURO' });
    const fixture = TestBed.createComponent(IngresoFormComponent);
    fixture.detectChanges();
    return fixture.componentInstance.form.value.personaId;
  }

  it('un ingreso nuevo arranca con quien está logueado', () => {
    expect(crear(null)).toBe('7');
  });

  it('al editar se respeta la persona del ingreso', () => {
    expect(crear({ id: '1', persona: { id: '9', nombre: 'OTRA' } })).toBe('9');
  });
});
