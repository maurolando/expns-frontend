import { Component, OnInit, OnDestroy, TemplateRef, ViewChild } from '@angular/core';
import { CierreResult, ExpenseService, Gasto, ResumenCuotas, SaldoPersona } from 'src/app/services/expense/expense.service';
import { Ingreso, IngresoService } from 'src/app/services/ingreso/ingreso.service';
import { Ahorro, AhorroService } from 'src/app/services/ahorro/ahorro.service';
import { Observable, combineLatest, map, startWith, switchMap, Subject, takeUntil, shareReplay, catchError, of, finalize } from 'rxjs';
import { FormControl } from '@angular/forms';
import { ChartConfiguration, ChartData, ChartType } from 'chart.js';
import { MatDialog } from '@angular/material/dialog';
import { ActivatedRoute } from '@angular/router';
import { PaymentDialogComponent } from '../payment-dialog/payment-dialog.component';
import { SharedPaymentDialogComponent } from '../shared-payment-dialog/shared-payment-dialog.component';
import { NotificationService } from 'src/app/services/notification/notification.service';
import { ConfirmDialogComponent } from '../confirm-dialog/confirm-dialog.component';
import { BudgetDialogComponent } from '../budget-dialog/budget-dialog.component';
import { HogarService } from 'src/app/services/hogar/hogar.service';
import { periodoDe } from 'src/app/utils/date.util';
import { AjusteBalanceDialogComponent } from '../ajuste-balance-dialog/ajuste-balance-dialog.component';
import { AuthService } from 'src/app/services/auth/auth.service';
import { PersonaService } from 'src/app/services/persona/persona.service';
import { salidasDe } from '../ingreso-list/ingreso-list.component';

export interface DueAlert {
  type: 'OVERDUE' | 'DUE_SOON';
  gasto: Gasto;
  days: number;
}

const STORAGE_MONTH_KEY = 'dashboard_selectedMonth';
const STORAGE_YEAR_KEY = 'dashboard_selectedYear';

const sumar = (movimientos: { monto: number }[]) => movimientos.reduce((acc, m) => acc + m.monto, 0);

/** Ingresos - gastos pagados - ahorros de una persona; de un compartido, solo lo que aportó. */
export function saldoDe(personaId: string | undefined, gastos: Gasto[], ingresos: Ingreso[], ahorros: Ahorro[]) {
  const ingresado = sumar(ingresos.filter(i => i.persona?.id === personaId));
  const gastado = sumar(salidasDe(gastos.filter(g => g.pagado)).filter(s => s.personaId === personaId));
  const ahorrado = sumar(ahorros.filter(a => a.persona?.id === personaId));
  return { ingresos: ingresado, gastos: gastado, ahorros: ahorrado, saldo: ingresado - gastado - ahorrado };
}

@Component({
  selector: 'app-dashboard',
  templateUrl: './dashboard.component.html',
  styleUrls: ['./dashboard.component.scss']
})
export class DashboardComponent implements OnInit, OnDestroy {
  private destroy$ = new Subject<void>();

  /** Issue #38: el mismo componente sirve dos ventanas (ver app-routing). 'resumen'
      muestra totales y gráfico; 'pagos', pendientes y presupuestos. */
  vista: 'resumen' | 'pagos';

  // Restore last selected month/year from localStorage, or default to current
  monthControl = new FormControl(
    Number(localStorage.getItem(STORAGE_MONTH_KEY)) || new Date().getMonth() + 1
  );
  yearControl = new FormControl(
    Number(localStorage.getItem(STORAGE_YEAR_KEY)) || new Date().getFullYear()
  );

  totalExpenses$!: Observable<number>;
  totalPending$!: Observable<number>;
  totalIncome$!: Observable<number>;
  totalSavings$!: Observable<number>;
  balance$!: Observable<number>;
  /** #83: el saldo de quien está logueado. */
  miSaldo$!: Observable<Omit<SaldoPersona, 'persona'>>;
  /** Quien vive solo en el hogar no ve su saldo aparte: sería igual al global. */
  hayVariasPersonas$!: Observable<boolean>;
  count$!: Observable<number>;
  pendingExpenses$!: Observable<Gasto[]>;
  lastDates$!: Observable<any>;
  alerts$!: Observable<DueAlert[]>;

  /** Issue #30: sin categorias de gasto no se puede registrar nada, y el formulario
      de gasto no lo explica: solo muestra un desplegable vacio. */
  sinCategoriasDeGasto$!: Observable<boolean>;
  budgetProgress$!: Observable<{ catId: string, catName: string, catIcon: string, amountSpent: number, budgetAmount: number, percentage: number, color: string }[]>;



  // Chart Data
  public pieChartOptions: ChartConfiguration['options'] = {
    responsive: true,
    plugins: {
      legend: { display: true, position: 'bottom', labels: { color: '#fff5fa' } }
    }
  };
  public pieChartData$!: Observable<ChartData<'pie', number[], string | string[]>>;
  public pieChartType: ChartType = 'pie';

  years = [2024, 2025, 2026, 2027];
  months = [
    { value: 1, label: 'Enero' }, { value: 2, label: 'Febrero' }, { value: 3, label: 'Marzo' },
    { value: 4, label: 'Abril' }, { value: 5, label: 'Mayo' }, { value: 6, label: 'Junio' },
    { value: 7, label: 'Julio' }, { value: 8, label: 'Agosto' }, { value: 9, label: 'Septiembre' },
    { value: 10, label: 'Octubre' }, { value: 11, label: 'Noviembre' }, { value: 12, label: 'Diciembre' }
  ];

  constructor(
    private expenseService: ExpenseService,
    private ingresoService: IngresoService,
    private ahorroService: AhorroService,
    private dialog: MatDialog,
    private notify: NotificationService,
    private route: ActivatedRoute,
    private hogarService: HogarService,
    private auth: AuthService,
    private personaService: PersonaService
  ) {
    this.vista = this.route.snapshot.data['vista'] ?? 'resumen';
  }

  ngOnInit(): void {
    // Los datos se piden después del cierre automático: si van en paralelo, Apollo
    // junta la recarga con la consulta en vuelo y se ve el mes sin lo recién copiado.
    const listo$ = this.irAlPeriodoActual().pipe(shareReplay(1));

    // Persist selection in localStorage whenever user changes it
    this.monthControl.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(v => {
      if (v != null) localStorage.setItem(STORAGE_MONTH_KEY, String(v));
    });
    this.yearControl.valueChanges.pipe(takeUntil(this.destroy$)).subscribe(v => {
      if (v != null) localStorage.setItem(STORAGE_YEAR_KEY, String(v));
    });

    const filter$ = listo$.pipe(switchMap(() => combineLatest([
      this.monthControl.valueChanges.pipe(startWith(this.monthControl.value)),
      this.yearControl.valueChanges.pipe(startWith(this.yearControl.value))
    ])));

    const data$ = filter$.pipe(
      switchMap(([month, year]) => {
        const m = month || undefined;
        const y = year || undefined;
        return combineLatest([
          this.expenseService.getGastos(m, y),
          this.ingresoService.getIngresos(m, y),
          this.expenseService.getAjustesBalance(m!, y!),
          this.ahorroService.getAhorros(m, y),
          this.expenseService.getPresupuestos(m, y)
        ]);
      }),
      takeUntil(this.destroy$),
      // Sin esto cada observable derivado (totalExpenses$, balance$, pieChartData$...)
      // abre su propia cadena de 5 watchQuery: ~40 requests por carga, y otros tantos
      // cada vez que una mutación dispara refetchQueries por nombre de operación.
      shareReplay({ bufferSize: 1, refCount: true })
    );

    this.totalExpenses$ = data$.pipe(
      map(([gastos]) => gastos
        .filter(g => g.pagado) // Solo sumamos lo pagado al total visual
        .reduce((acc, g) => acc + g.amount, 0))
    );
    // Lo que falta pagar se muestra al lado del total en vez de quedar invisible:
    // antes la diferencia entre la tarjeta y el gráfico no se explicaba en ningún lado.
    this.totalPending$ = data$.pipe(
      map(([gastos]) => gastos
        .filter(g => !g.pagado)
        .reduce((acc, g) => acc + g.amount, 0))
    );
    this.totalIncome$ = data$.pipe(
      map(([_, ingresos, __, ahorros]) => {
        const gross = ingresos.reduce((acc, i) => acc + i.monto, 0);
        const ahorro = ahorros.reduce((acc, a) => acc + a.monto, 0);
        return Math.max(0, gross - ahorro);
      })
    );
    this.totalSavings$ = data$.pipe(
      map(([_, __, ___, ahorros]) => ahorros.reduce((acc, a) => acc + a.monto, 0))
    );
    // El balance y mi saldo salen de lo que ya se cargó, con las mismas cuentas que getGlobalBalance
    // y getSaldosPorPersona en el backend: pedirlos aparte los mostraba más tarde que al resto.
    this.balance$ = data$.pipe(map(([gastos, ingresos, ajustes, ahorros]) =>
      sumar(ingresos) - sumar(gastos.filter(g => g.pagado).map(g => ({ monto: g.amount }))) - sumar(ahorros) + sumar(ajustes)));
    this.miSaldo$ = data$.pipe(map(([gastos, ingresos, , ahorros]) =>
      saldoDe(this.auth.getUsuarioActual()?.id, gastos, ingresos, ahorros)));
    this.hayVariasPersonas$ = this.personaService.getPersonas().pipe(map(personas => personas.length > 1));
    this.count$ = data$.pipe(map(([gastos]) => gastos.length));
    
    this.lastDates$ = listo$.pipe(switchMap(() => this.expenseService.getLastDates()));
    
    // Gastos pendientes: recurrentes no pagados + compartidos no completamente pagados
    this.pendingExpenses$ = data$.pipe(
      map(([gastos]) => gastos.filter(g => !g.pagado))
    );

    this.sinCategoriasDeGasto$ = this.expenseService.getCategorias('GASTO').pipe(
      map(categorias => categorias.length === 0)
    );

    this.alerts$ = this.pendingExpenses$.pipe(
      map(gastos => {
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        const alerts: DueAlert[] = [];

        gastos.forEach(g => {
          if (g.fechaVencimiento && !g.pagado) {
            // fechaVencimiento is 'YYYY-MM-DD'
            const parts = g.fechaVencimiento.split('-');
            const due = new Date(Number(parts[0]), Number(parts[1]) - 1, Number(parts[2]));
            due.setHours(0, 0, 0, 0);

            const diffTime = due.getTime() - today.getTime();
            const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));

            if (diffDays < 0) {
              alerts.push({ type: 'OVERDUE', gasto: g, days: Math.abs(diffDays) });
            } else if (diffDays <= 3) {
              alerts.push({ type: 'DUE_SOON', gasto: g, days: diffDays });
            }
          }
        });

        // Sort alerts: OVERDUE first (most overdue first), then DUE_SOON (closest to today first)
        alerts.sort((a, b) => {
          if (a.type === 'OVERDUE' && b.type !== 'OVERDUE') return -1;
          if (b.type === 'OVERDUE' && a.type !== 'OVERDUE') return 1;
          if (a.type === 'OVERDUE' && b.type === 'OVERDUE') return b.days - a.days;
          return a.days - b.days;
        });

        return alerts;
      })
    );

    this.budgetProgress$ = data$.pipe(
      map(([gastos, _, __, ___, presupuestos]) => {
        if (!presupuestos || presupuestos.length === 0) return [];

        const categorySpent: { [id: string]: number } = {};
        gastos.filter(g => g.pagado).forEach(g => {
          if (g.categoria) {
            categorySpent[g.categoria.id] = (categorySpent[g.categoria.id] || 0) + g.amount;
          }
        });

        return presupuestos.filter(p => p.monto > 0).map(p => {
          const spent = categorySpent[p.categoria.id] || 0;
          let pct = (spent / p.monto) * 100;
          let color = 'primary'; // < 80% (greenish/primary)
          if (pct >= 80 && pct < 100) color = 'accent'; // near limit
          if (pct >= 100) color = 'warn'; // exceeded

          return {
            catId: p.categoria.id,
            catName: p.categoria.nombre,
            catIcon: p.categoria.icono || 'category',
            amountSpent: spent,
            budgetAmount: p.monto,
            percentage: Math.min(pct, 100),
            color: color
          };
        });
      })
    );



    this.pieChartData$ = data$.pipe(
      map(([gastos]) => {
        const groups: { [key: string]: number } = {};
        // Mismo criterio que la tarjeta "Gasto Total" y que los presupuestos: sin
        // este filtro el gráfico sumaba más que el número de al lado.
        gastos.filter(g => g.pagado).forEach(g => {
          const method = g.formaPago || 'Otros';
          groups[method] = (groups[method] || 0) + g.amount;
        });

        return {
          labels: Object.keys(groups),
          datasets: [{
            data: Object.values(groups),
            backgroundColor: ['#ff4fa3', '#12c98c', '#ff7a59', '#ffb547', '#9d6bff'],
            hoverBackgroundColor: ['#ff8cc6', '#4ee6a8', '#ffa184', '#ffcd7d', '#c4a8ff'],
            borderColor: '#2a1438'
          }]
        };
      })
    );
  }


  ngOnDestroy(): void {
    this.destroy$.next();
    this.destroy$.complete();
  }

  /**
   * Cierra los meses ya terminados (si el hogar tiene el cierre automático) y, si no
   * había un mes elegido o se cerró alguno, se para en el mes del hogar en curso.
   */
  private irAlPeriodoActual(): Observable<void> {
    return this.hogarService.cerrarPendientes().pipe(
      switchMap(cerrados => {
        if (cerrados === 0 && localStorage.getItem(STORAGE_MONTH_KEY)) return of(undefined);
        return this.hogarService.getConfig().pipe(map(config => {
          const { mes, anio } = periodoDe(new Date(), config.diaInicioMes);
          this.yearControl.setValue(anio);
          this.monthControl.setValue(mes);
          if (cerrados > 0) {
            const label = this.months.find(x => x.value === mes)?.label;
            this.notify.success(`Arrancó ${label}: se copiaron los gastos e ingresos fijos.`);
          }
        }));
      }),
      // Si falla, el dashboard igual tiene que cargar el mes elegido.
      catchError(err => {
        console.error('Error al cerrar meses pendientes:', err);
        return of(undefined);
      })
    );
  }

  finalizeMonth() {
    const m = this.monthControl.value;
    const y = this.yearControl.value;

    if (!m || !y) {
      this.notify.error('Por favor selecciona un mes y año.');
      return;
    }

    const monthLabel = this.months.find(x => x.value === Number(m))?.label || 'este mes';
    
    const dialogRef = this.dialog.open(ConfirmDialogComponent, {
      width: '400px',
      data: {
        title: `¿Finalizar el mes de ${monthLabel} ${y}?`,
        message: 'Se copiarán los gastos e ingresos FIJOS al mes siguiente. Los gastos variables quedarán en este mes.'
      }
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.expenseService.finalizeMonth(Number(m), Number(y)).subscribe({
          next: (resultado) => {
            let nextM = Number(m) + 1;
            let nextY = Number(y);
            if (nextM > 12) {
              nextM = 1;
              nextY++;
            }

            localStorage.setItem(STORAGE_MONTH_KEY, String(nextM));
            localStorage.setItem(STORAGE_YEAR_KEY, String(nextY));
            this.monthControl.setValue(nextM);
            this.yearControl.setValue(nextY);

            this.notify.success(this.resumirCierre(resultado, monthLabel));
          },
          error: (err) => {
            console.error('Error al finalizar mes:', err);
            this.notify.error('Error al cerrar el mes.');
          }
        });
      }
    });
  }

  /**
   * El cierre ahora es idempotente y omite lo que ya existe en el mes destino.
   * Si se aprieta dos veces hay que decir que no se copió nada, y no repetir el
   * mismo "listo" de la primera vez.
   */
  private resumirCierre(r: CierreResult, monthLabel: string): string {
    const copiados = r.gastosCopiados + r.ingresosCopiados;
    const omitidos = r.gastosOmitidos + r.ingresosOmitidos;

    if (copiados === 0) {
      return omitidos > 0
        ? `${monthLabel} ya estaba cerrado: los ${omitidos} registros fijos ya existen en el mes siguiente.`
        : `Mes de ${monthLabel} finalizado. No había gastos ni ingresos fijos para copiar.`;
    }

    const partes: string[] = [];
    if (r.gastosCopiados > 0) {
      partes.push(`${r.gastosCopiados} gasto${r.gastosCopiados > 1 ? 's' : ''}`);
    }
    if (r.ingresosCopiados > 0) {
      partes.push(`${r.ingresosCopiados} ingreso${r.ingresosCopiados > 1 ? 's' : ''}`);
    }

    const base = `✅ ${monthLabel} finalizado. Se copiaron ${partes.join(' y ')} al mes siguiente`;
    return omitidos > 0 ? `${base} (${omitidos} ya existían).` : `${base}.`;
  }

  /** #91: el PDF se arma en el servidor y tarda unos segundos. */
  generandoReporte = false;

  descargarReporte() {
    const m = this.monthControl.value;
    const y = this.yearControl.value;

    if (!m || !y) {
      this.notify.error('Por favor selecciona un mes y año.');
      return;
    }

    const monthLabel = this.months.find(x => x.value === Number(m))?.label || 'mes';

    this.generandoReporte = true;
    this.expenseService.generarReporteMensual(Number(m), Number(y)).pipe(finalize(() => this.generandoReporte = false)).subscribe({
      next: (base64) => {
        try {
          const byteCharacters = atob(base64);
          const byteNumbers = new Array(byteCharacters.length);
          for (let i = 0; i < byteCharacters.length; i++) {
            byteNumbers[i] = byteCharacters.charCodeAt(i);
          }
          const byteArray = new Uint8Array(byteNumbers);
          const blob = new Blob([byteArray], { type: 'application/pdf' });

          // Descargar archivo
          const url = window.URL.createObjectURL(blob);
          const link = document.createElement('a');
          link.href = url;
          link.download = `Resumen_Mensual_${monthLabel}_${y}.pdf`;
          link.click();
          window.URL.revokeObjectURL(url);

          this.notify.success('Reporte descargado correctamente.');
        } catch (e) {
          console.error('Error al procesar el archivo PDF:', e);
          this.notify.error('Error al procesar el archivo PDF.');
        }
      },
      error: (err) => {
        console.error('Error al generar el reporte:', err);
        this.notify.error('Error al conectar con el servidor para generar el reporte.');
      }
    });
  }

  openSharedPayment(gasto: Gasto) {
    this.dialog.open(SharedPaymentDialogComponent, {
      width: '520px',
      data: gasto
    });
  }

  getPorcentajeCompartido(gasto: Gasto): number {
    if (!gasto.pagosCompartidos?.length) return 0;
    const totalPagado = gasto.pagosCompartidos.reduce((acc, p) => acc + p.monto, 0);
    return Math.min(100, (totalPagado / gasto.amount) * 100);
  }

  payGasto(gasto: Gasto) {
    const dialogRef = this.dialog.open(PaymentDialogComponent, {
      width: '400px',
      data: gasto
    });

    dialogRef.afterClosed().subscribe(result => {
      if (result) {
        this.expenseService.markAsPaid(result).subscribe({
          next: () => {
            this.notify.success('Gasto marcado como pagado');
          },
          error: (err) => {
            console.error('Error al pagar:', err);
            this.notify.error('Error al procesar el pago');
          }
        });
      }
    });
  }

  @ViewChild('cuotasDialog') cuotasTpl!: TemplateRef<unknown>;
  @ViewChild('saldosDialog') saldosTpl!: TemplateRef<unknown>;
  cuotasPendientes$?: Observable<{ compras: ResumenCuotas[]; total: number; pagado: number; falta: number }>;
  saldos$?: Observable<{ personas: SaldoPersona[]; resto: number }>;

  /** #58: lo que queda por pagar de cada compra en cuotas. */
  abrirCuotasPendientes() {
    this.cuotasPendientes$ = this.expenseService.getCuotasPendientes().pipe(map(compras => ({
      compras,
      total: compras.reduce((a, c) => a + c.totalAPagar, 0),
      pagado: compras.reduce((a, c) => a + c.totalPagado, 0),
      falta: compras.reduce((a, c) => a + c.saldoPendiente, 0)
    })));
    this.dialog.open(this.cuotasTpl, { width: '640px' });
  }

  nombreCompra(r: ResumenCuotas): string {
    const ultima = r.cuotas[r.cuotas.length - 1];
    return ultima?.description || ultima?.categoria?.nombre || 'Compra en cuotas';
  }

  cuotasQueQuedan(r: ResumenCuotas): number {
    // #64: las cuotas anteriores a la primera cargada se pagaron antes de usar la app.
    const previas = (r.cuotas[0]?.cuotaActual ?? 1) - 1;
    return r.cuotasTotales - previas - r.cuotas.filter(c => c.pagado).length;
  }

  /** #59: cuánto le queda a cada persona; ajustes y lo cargado sin persona van aparte para que cierre con el global. */
  abrirSaldosPorPersona() {
    const m = this.monthControl.value!, y = this.yearControl.value!;
    this.saldos$ = combineLatest([
      this.expenseService.getSaldosPorPersona(m, y),
      this.expenseService.getGlobalBalance(m, y)
    ]).pipe(map(([personas, global]) => ({
      personas,
      resto: global - personas.reduce((a, p) => a + p.saldo, 0)
    })));
    this.dialog.open(this.saldosTpl, { width: '480px' });
  }

  abrirAjusteBalance() {
    this.dialog.open(AjusteBalanceDialogComponent, {
      width: '440px',
      data: { mes: this.monthControl.value, anio: this.yearControl.value }
    });
  }

  openBudgetDialog() {
    const dialogRef = this.dialog.open(BudgetDialogComponent, {
      width: '500px',
      data: {
        mes: this.monthControl.value,
        anio: this.yearControl.value
      }
    });

    dialogRef.afterClosed().subscribe(changed => {
      if (changed) {
        // We trigger a reload by momentarily changing and restoring a filter
        // Actually, refetchQueries in the mutate of budget handles this usually, 
        // but here we can just update the subject or rely on apollo watchQuery
      }
    });
  }
}
