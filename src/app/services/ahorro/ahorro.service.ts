import { Injectable } from '@angular/core';
import { Apollo, gql } from 'apollo-angular';
import { map, Observable } from 'rxjs';
import { Persona } from '../persona/persona.service';

export interface Ahorro {
  id?: string;
  monto: number;
  fecha: string;
  descripcion?: string;
  persona?: Persona;
  formaPago?: string;
  meta?: { id: string; nombre: string } | null;
}

/** #103: meta que se junta a lo largo de varios meses, con lo que ya se le asignó. */
export interface MetaAhorro {
  id: string;
  nombre: string;
  monto: number;
  fechaLimite?: string | null;
  ahorrado: number;
}

const GET_METAS = gql`
  query GetMetasAhorro {
    getMetasAhorro { id nombre monto fechaLimite ahorrado }
  }
`;

const GUARDAR_META = gql`
  mutation GuardarMetaAhorro($id: ID, $nombre: String!, $monto: Float!, $fechaLimite: String) {
    guardarMetaAhorro(id: $id, nombre: $nombre, monto: $monto, fechaLimite: $fechaLimite)
  }
`;

const DELETE_META = gql`
  mutation DeleteMetaAhorro($id: ID!) {
    deleteMetaAhorro(id: $id)
  }
`;

const GET_AHORROS = gql`
  query GetAllAhorros($mes: Int, $anio: Int) {
    getAllAhorros(mes: $mes, anio: $anio) {
      id
      monto
      fecha
      descripcion
      formaPago
      persona {
        id
        nombre
      }
      meta {
        id
        nombre
      }
    }
  }
`;

const CREATE_AHORRO = gql`
  mutation CreateAhorro($monto: Float!, $fecha: String!, $personaId: ID, $descripcion: String, $formaPago: String, $metaId: ID) {
    createAhorro(monto: $monto, fecha: $fecha, personaId: $personaId, descripcion: $descripcion, formaPago: $formaPago, metaId: $metaId) {
      id
      monto
      fecha
      descripcion
      formaPago
      persona {
        id
        nombre
      }
      meta {
        id
        nombre
      }
    }
  }
`;

const UPDATE_AHORRO = gql`
  mutation UpdateAhorro($id: ID!, $monto: Float, $fecha: String, $personaId: ID, $descripcion: String, $formaPago: String, $metaId: ID) {
    updateAhorro(id: $id, monto: $monto, fecha: $fecha, personaId: $personaId, descripcion: $descripcion, formaPago: $formaPago, metaId: $metaId) {
      id
      monto
      fecha
      descripcion
      formaPago
      persona {
        id
        nombre
      }
      meta {
        id
        nombre
      }
    }
  }
`;

const DELETE_AHORRO = gql`
  mutation DeleteAhorro($id: ID!) {
    deleteAhorro(id: $id)
  }
`;

@Injectable({
  providedIn: 'root'
})
export class AhorroService {

  constructor(private apollo: Apollo) { }

  getAhorros(mes?: number, anio?: number): Observable<Ahorro[]> {
    return this.apollo.watchQuery<any>({
      query: GET_AHORROS,
      variables: { mes, anio },
      fetchPolicy: 'network-only'
    }).valueChanges.pipe(
      map(result => result.data.getAllAhorros)
    );
  }

  createAhorro(monto: number, fecha: string, personaId?: string, descripcion?: string, formaPago?: string, metaId?: string | null): Observable<Ahorro> {
    return this.apollo.mutate<any>({
      mutation: CREATE_AHORRO,
      variables: { monto, fecha, personaId, descripcion, formaPago, metaId },
      refetchQueries: [
        'GetAllAhorros',
        'GetMetasAhorro',
        'GetGlobalBalance',
        'GetLastDates',
        'GetAllIngresos',
        'GetDistribucionRegla'
      ]
    }).pipe(
      map(result => result.data.createAhorro)
    );
  }

  /** Edicion parcial: lo que no se manda (o va en null) el backend lo deja como estaba. metaId en null quita la meta. */
  updateAhorro(id: string, monto: number, fecha: string, personaId?: string, descripcion?: string, formaPago?: string, metaId?: string | null): Observable<Ahorro> {
    return this.apollo.mutate<any>({
      mutation: UPDATE_AHORRO,
      variables: { id, monto, fecha, personaId, descripcion, formaPago, metaId },
      refetchQueries: ['GetAllAhorros', 'GetMetasAhorro', 'GetGlobalBalance', 'GetLastDates', 'GetAllIngresos', 'GetDistribucionRegla']
    }).pipe(
      map(result => result.data.updateAhorro)
    );
  }

  deleteAhorro(id: string): Observable<boolean> {
    return this.apollo.mutate<any>({
      mutation: DELETE_AHORRO,
      variables: { id },
      refetchQueries: [
        'GetAllAhorros',
        'GetMetasAhorro',
        'GetGlobalBalance',
        'GetLastDates',
        'GetAllIngresos',
        'GetDistribucionRegla'
      ]
    }).pipe(
      map(result => result.data.deleteAhorro)
    );
  }

  getMetas(): Observable<MetaAhorro[]> {
    return this.apollo.watchQuery<any>({ query: GET_METAS, fetchPolicy: 'network-only' }).valueChanges.pipe(
      map(result => result.data.getMetasAhorro)
    );
  }

  /** Sin id crea; con id reemplaza los datos. El historial se refresca porque muestra el nombre de la meta. */
  guardarMeta(id: string | null, nombre: string, monto: number, fechaLimite: string | null) {
    return this.apollo.mutate<any>({
      mutation: GUARDAR_META,
      variables: { id, nombre, monto, fechaLimite },
      refetchQueries: ['GetMetasAhorro', 'GetAllAhorros']
    });
  }

  deleteMeta(id: string) {
    return this.apollo.mutate<any>({
      mutation: DELETE_META,
      variables: { id },
      refetchQueries: ['GetMetasAhorro', 'GetAllAhorros']
    });
  }
}
