import { io } from 'socket.io-client';

const url = process.env.API_URL || 'http://localhost:3000';
const token = process.env.PAYFLOW_TOKEN;
const admin = process.env.PAYFLOW_ADMIN === '1';
const vistos = new Set();

function mostrar(movimiento) {
  if (vistos.has(movimiento.id)) return;
  vistos.add(movimiento.id);
  console.log('MOVIMIENTO', movimiento);
}

const socket = io(url, {
  transports: ['websocket'],
  auth: { token },
});

socket.on('connect_error', (error) => console.log('ERROR', error.message));
socket.on('movimiento', mostrar);
socket.on('resumen-admin', (movimiento) => console.log('ADMIN', movimiento));

socket.on('connect', () => {
  socket.emit(
    admin ? 'suscribir-admin' : 'suscribir',
    null,
    async (respuesta) => {
      console.log('SUSCRIPCION', respuesta);

      if (!respuesta.ok || admin) return;

      const response = await fetch(
        `${url}/api/transacciones/mis-transacciones`,
        { headers: { Authorization: `Bearer ${token}` } },
      );

      if (response.ok) {
        (await response.json()).forEach(mostrar);
      }
    },
  );
});