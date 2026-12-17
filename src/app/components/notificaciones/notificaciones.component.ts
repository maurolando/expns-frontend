import { Component, OnDestroy, OnInit } from '@angular/core';
import { FormBuilder } from '@angular/forms';
import { catchError, concatMap, EMPTY, Subject, takeUntil, tap } from 'rxjs';
import { AvisosService, ConfigAvisos } from 'src/app/services/avisos/avisos.service';
import { NotificationService } from 'src/app/services/notification/notification.service';

@Component({
  selector: 'app-notificaciones',
  templateUrl: './notificaciones.component.html',
  styleUrls: ['./notificaciones.component.scss']
})
export class NotificacionesComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  config?: ConfigAvisos;
  error = false;
  cambiando = false;
  soportado = this.avisos.soportado;
  activoAca$ = this.avisos.activoAca$;

  form = this.fb.nonNullable.group({ vencimientos: true, reporte: true, inactividad: true });

  constructor(private fb: FormBuilder, private avisos: AvisosService, private notify: NotificationService) {}

  ngOnInit() {
    let guardado = this.form.getRawValue();
    this.avisos.getConfig().pipe(takeUntil(this.destroy$)).subscribe({
      next: config => {
        this.form.patchValue(config, { emitEvent: false });
        guardado = this.form.getRawValue();
        this.config = config;
      },
      error: () => this.error = true
    });

    this.form.valueChanges.pipe(
      concatMap(() => {
        const valor = this.form.getRawValue();
        return this.avisos.setConfig(valor).pipe(
          tap(() => guardado = valor),
          catchError(() => {
            this.form.setValue(guardado, { emitEvent: false });
            this.notify.error('No se pudo guardar el cambio');
            return EMPTY;
          })
        );
      }),
      takeUntil(this.destroy$)
    ).subscribe();
  }

  async activar() {
    this.cambiando = true;
    try {
      await this.avisos.activar(this.config!.clavePublica!);
      this.notify.success('Listo: te mandamos una notificación de prueba');
    } catch (e) {
      console.error('Error al activar las notificaciones:', e);
      this.notify.error(Notification.permission === 'denied'
        ? 'El navegador tiene bloqueadas las notificaciones de Expns. Habilitalas en la configuración del sitio.'
        : 'No se pudieron activar las notificaciones en este dispositivo');
    } finally {
      this.cambiando = false;
    }
  }

  async desactivar() {
    this.cambiando = true;
    try {
      await this.avisos.desactivar();
      this.notify.success('Este dispositivo ya no recibe notificaciones');
    } catch (e) {
      console.error('Error al desactivar las notificaciones:', e);
      this.notify.error('No se pudieron desactivar las notificaciones');
    } finally {
      this.cambiando = false;
    }
  }

  ngOnDestroy() {
    this.destroy$.next();
    this.destroy$.complete();
  }
}
