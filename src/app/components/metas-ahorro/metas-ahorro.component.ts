import { Component, TemplateRef, ViewChild } from '@angular/core';
import { FormBuilder, Validators } from '@angular/forms';
import { MatDialog, MatDialogRef } from '@angular/material/dialog';
import { finalize } from 'rxjs';
import { AhorroService, MetaAhorro } from 'src/app/services/ahorro/ahorro.service';
import { NotificationService } from 'src/app/services/notification/notification.service';
import { fromLocalISODate, toLocalISODate } from 'src/app/utils/date.util';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog.component';

/** #103: corto plazo es hasta un año desde hoy; más allá, largo. */
export function plazoDe(fechaLimite: string | null | undefined, hoy = new Date()): string {
  const limite = fromLocalISODate(fechaLimite);
  if (!limite) return 'Sin plazo';
  return limite <= new Date(hoy.getFullYear() + 1, hoy.getMonth(), hoy.getDate()) ? 'Corto plazo' : 'Largo plazo';
}

/** Metas que se juntan a lo largo de varios meses; la meta mensual sigue en Ahorros. */
@Component({
  selector: 'app-metas-ahorro',
  templateUrl: './metas-ahorro.component.html',
  styleUrls: ['./metas-ahorro.component.scss']
})
export class MetasAhorroComponent {
  metas$ = this.service.getMetas();
  plazoDe = plazoDe;
  guardando = false;
  /** Con id, el diálogo edita esa meta en vez de crear una. */
  editandoId: string | null = null;

  form = this.fb.group({
    nombre: ['', [Validators.required, Validators.pattern(/\S/)]],
    monto: [null as number | null, [Validators.required, Validators.min(1)]],
    fechaLimite: [null as Date | null]
  });

  @ViewChild('formMeta') formMetaTpl!: TemplateRef<unknown>;
  private dialogRef?: MatDialogRef<unknown>;

  constructor(
    private fb: FormBuilder,
    private service: AhorroService,
    private notify: NotificationService,
    private dialog: MatDialog
  ) {}

  porcentaje(m: MetaAhorro): number {
    return Math.min(100, (m.ahorrado / m.monto) * 100);
  }

  abrir(meta?: MetaAhorro) {
    this.editandoId = meta?.id ?? null;
    this.form.reset({
      nombre: meta?.nombre ?? '',
      monto: meta?.monto ?? null,
      fechaLimite: fromLocalISODate(meta?.fechaLimite)
    });
    this.dialogRef = this.dialog.open(this.formMetaTpl, { width: '440px' });
  }

  guardar() {
    if (this.form.invalid) return;
    const v = this.form.getRawValue();
    this.guardando = true;
    this.service.guardarMeta(this.editandoId, v.nombre!, v.monto!, toLocalISODate(v.fechaLimite))
      .pipe(finalize(() => this.guardando = false))
      .subscribe({
        next: () => {
          this.notify.success(this.editandoId ? 'Meta actualizada' : 'Meta creada');
          this.dialogRef?.close();
        },
        error: () => this.notify.error('No se pudo guardar la meta')
      });
  }

  eliminar(meta: MetaAhorro) {
    this.dialog.open(ConfirmDialogComponent, {
      width: '400px',
      data: {
        title: `¿Eliminar la meta ${meta.nombre}?`,
        message: 'Los ahorros que le asignaste no se borran: quedan sin meta.'
      }
    }).afterClosed().subscribe(confirmado => {
      if (!confirmado) return;
      this.service.deleteMeta(meta.id).subscribe({
        next: () => this.notify.success('Meta eliminada'),
        error: () => this.notify.error('No se pudo eliminar la meta')
      });
    });
  }
}
