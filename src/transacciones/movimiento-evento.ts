import { EventEmitter } from 'node:events';

export interface Movimiento {
  id: number;
  tipo: string;
  monto: number;
  fecha: string;
  titulares: {
    id: number;
    nombre: string;
    email: string;
    cuentaId: number;
    sentido: 'ENTRADA' | 'SALIDA';
  }[];
}

export const movimientos = new EventEmitter();
