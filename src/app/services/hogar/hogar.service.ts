import { Injectable } from '@angular/core';
import { Apollo, gql } from 'apollo-angular';
import { from, map, Observable, switchMap, of, tap } from 'rxjs';
import { AuthService } from '../auth/auth.service';
import { toLocalISODate } from 'src/app/utils/date.util';

/** El mes del hogar arranca el diaInicioMes (1-28): con 4, "octubre" va del 4/10 al 3/11. */
export interface ConfigHogar {
  diaInicioMes: number;
  cierreAutomatico: boolean;
}

const GET_CONFIG = gql`
  query GetConfigHogar {
    getConfigHogar { diaInicioMes cierreAutomatico }
  }
`;

const SET_CONFIG = gql`
  mutation SetConfigHogar($diaInicioMes: Int!, $cierreAutomatico: Boolean!, $hoy: String!) {
    setConfigHogar(diaInicioMes: $diaInicioMes, cierreAutomatico: $cierreAutomatico, hoy: $hoy) {
      diaInicioMes cierreAutomatico
    }
  }
`;

const CERRAR_PENDIENTES = gql`
  mutation CerrarMesesPendientes($hoy: String!) {
    cerrarMesesPendientes(hoy: $hoy)
  }
`;

// "hoy" sale del dispositivo: el servidor corre en UTC y adelantaría el corte 3 horas.
const hoy = () => toLocalISODate(new Date());

const CIERRE_REVISADO_KEY = 'cierre_revisado';

@Injectable({ providedIn: 'root' })
export class HogarService {
  constructor(private apollo: Apollo, private auth: AuthService) {}

  getConfig(): Observable<ConfigHogar> {
    return this.apollo.query<any>({ query: GET_CONFIG, fetchPolicy: 'network-only' }).pipe(
      map(r => r.data.getConfigHogar)
    );
  }

  /** Cambiar el día reparte distinto gastos e ingresos entre meses: se descarta todo lo cacheado. */
  setConfig(diaInicioMes: number, cierreAutomatico: boolean): Observable<ConfigHogar> {
    return this.apollo.mutate<any>({
      mutation: SET_CONFIG,
      variables: { diaInicioMes, cierreAutomatico, hoy: hoy() }
    }).pipe(
      map(r => r.data.setConfigHogar),
      // Con otro día de inicio puede haber un mes más para cerrar hoy mismo.
      tap(() => localStorage.removeItem(CIERRE_REVISADO_KEY)),
      switchMap(config => from(this.apollo.client.resetStore()).pipe(map(() => config)))
    );
  }

  /**
   * Cierra los meses ya terminados si el hogar tiene el cierre automático. Devuelve cuántos.
   * Se le pregunta al servidor una vez por día y persona: el dashboard espera esta respuesta
   * para cargar, y un mes no termina dos veces en el mismo día.
   */
  cerrarPendientes(): Observable<number> {
    const revision = `${this.auth.getUsuarioActual()?.id}:${hoy()}`;
    if (localStorage.getItem(CIERRE_REVISADO_KEY) === revision) return of(0);

    return this.apollo.mutate<any>({ mutation: CERRAR_PENDIENTES, variables: { hoy: hoy() } }).pipe(
      map(r => r.data.cerrarMesesPendientes as number),
      tap(() => localStorage.setItem(CIERRE_REVISADO_KEY, revision)),
      switchMap(n => n > 0
        ? from(this.apollo.client.refetchQueries({ include: 'active' })).pipe(map(() => n))
        : of(n))
    );
  }
}
