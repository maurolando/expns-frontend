import { Injectable } from '@angular/core';
import { SwPush } from '@angular/service-worker';
import { Apollo, gql } from 'apollo-angular';
import { catchError, EMPTY, filter, firstValueFrom, map, Observable, switchMap, take } from 'rxjs';
import { AuthService } from '../auth/auth.service';

export interface PreferenciasAvisos {
  vencimientos: boolean;
  reporte: boolean;
  inactividad: boolean;
}

export interface ConfigAvisos extends PreferenciasAvisos {
  /** Null si el servidor no tiene claves VAPID: no puede enviar nada. */
  clavePublica: string | null;
}

const GET_CONFIG = gql`
  query GetConfigAvisos {
    getConfigAvisos { clavePublica vencimientos reporte inactividad }
  }
`;

const SET_CONFIG = gql`
  mutation SetConfigAvisos($vencimientos: Boolean!, $reporte: Boolean!, $inactividad: Boolean!) {
    setConfigAvisos(vencimientos: $vencimientos, reporte: $reporte, inactividad: $inactividad) { clavePublica }
  }
`;

const SUSCRIBIR = gql`
  mutation SuscribirPush($endpoint: String!, $p256dh: String!, $auth: String!) {
    suscribirPush(endpoint: $endpoint, p256dh: $p256dh, auth: $auth)
  }
`;

/** #102: notificaciones push. Las manda el servidor; las muestra el service worker de Angular. */
@Injectable({ providedIn: 'root' })
export class AvisosService {

  /** En desarrollo no hay service worker; en iPhone, PushManager solo existe con la app instalada. */
  readonly soportado = this.push.isEnabled && 'PushManager' in window && 'Notification' in window;

  readonly activoAca$: Observable<boolean> = this.soportado
    ? this.push.subscription.pipe(map(s => !!s))
    : EMPTY;

  constructor(private push: SwPush, private apollo: Apollo, private auth: AuthService) {}

  getConfig(): Observable<ConfigAvisos> {
    return this.apollo.query<any>({ query: GET_CONFIG, fetchPolicy: 'network-only' }).pipe(
      map(r => r.data.getConfigAvisos)
    );
  }

  setConfig(p: PreferenciasAvisos) {
    return this.apollo.mutate({ mutation: SET_CONFIG, variables: p });
  }

  /** Pide permiso y registra este navegador. El servidor responde con una notificación de prueba. */
  async activar(clavePublica: string) {
    const suscripcion = await this.push.requestSubscription({ serverPublicKey: clavePublica });
    try {
      await firstValueFrom(this.registrar(suscripcion));
    } catch (e) {
      await this.desactivar();
      throw e;
    }
  }

  /** Alcanza con darla de baja en el navegador: el servidor la borra cuando el próximo envío rebota. */
  async desactivar() {
    if (this.soportado && await firstValueFrom(this.push.subscription)) {
      await this.push.unsubscribe();
    }
  }

  /**
   * Al entrar vuelve a registrar el dispositivo si ya estaba activado: si lo usaba otra
   * persona, desde ahora las notificaciones son de quien entró.
   */
  iniciar() {
    if (!this.soportado) return;
    this.auth.currentUser$.pipe(
      filter(persona => !!persona),
      switchMap(() => this.push.subscription.pipe(take(1))),
      filter((s): s is PushSubscription => !!s),
      // Sin conexión no pasa nada: se reintenta la próxima vez que se abra la app.
      switchMap(s => this.registrar(s).pipe(catchError(() => EMPTY)))
    ).subscribe();
  }

  private registrar(s: PushSubscription) {
    const { p256dh, auth } = s.toJSON().keys!;
    return this.apollo.mutate({ mutation: SUSCRIBIR, variables: { endpoint: s.endpoint, p256dh, auth } });
  }
}
