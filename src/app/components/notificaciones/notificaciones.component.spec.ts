import { TestBed } from '@angular/core/testing';
import { of, throwError } from 'rxjs';
import { AvisosService } from 'src/app/services/avisos/avisos.service';
import { moduloDePrueba } from 'src/testing/modulo-de-prueba';
import { NotificacionesComponent } from './notificaciones.component';

describe('NotificacionesComponent', () => {
  let avisos: jasmine.SpyObj<AvisosService>;

  function crear(clavePublica: string | null, soportado: boolean) {
    avisos = jasmine.createSpyObj('AvisosService', ['getConfig', 'setConfig'], { soportado, activoAca$: of(false) });
    avisos.getConfig.and.returnValue(of({ clavePublica, vencimientos: true, reporte: false, inactividad: true }));
    const modulo = moduloDePrueba([NotificacionesComponent]);
    modulo.providers!.push({ provide: AvisosService, useValue: avisos });
    TestBed.configureTestingModule(modulo);
    const fixture = TestBed.createComponent(NotificacionesComponent);
    fixture.detectChanges();
    return fixture;
  }

  it('ofrece activar solo si el servidor y el navegador pueden', () => {
    expect(crear('clave', true).nativeElement.querySelector('button')?.textContent).toContain('Activar');
    TestBed.resetTestingModule();
    expect(crear(null, true).nativeElement.querySelector('button')).toBeNull();
    TestBed.resetTestingModule();
    expect(crear('clave', false).nativeElement.textContent).toContain('iPhone');
  });

  it('cargar la configuración no la guarda; cambiar un interruptor, sí', () => {
    const form = crear('clave', true).componentInstance.form;
    expect(avisos.setConfig).not.toHaveBeenCalled();
    avisos.setConfig.and.returnValue(of({} as any));
    form.controls.reporte.setValue(true);
    expect(avisos.setConfig).toHaveBeenCalledOnceWith({ vencimientos: true, reporte: true, inactividad: true });
  });

  it('si no se pudo guardar, el interruptor vuelve a lo que había', () => {
    const form = crear('clave', true).componentInstance.form;
    avisos.setConfig.and.returnValue(throwError(() => new Error('sin red')));
    form.controls.reporte.setValue(true);
    expect(form.value.reporte).toBeFalse();
  });
});
