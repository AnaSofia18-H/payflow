import { Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import {
  ConnectedSocket,
  MessageBody,
  OnGatewayConnection,
  OnGatewayInit,
  SubscribeMessage,
  WebSocketGateway,
  WebSocketServer,
} from '@nestjs/websockets';
import { Server, Socket } from 'socket.io';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { movimientos, type Movimiento } from '../transacciones/movimiento-evento';

type Sesion = { sub: number; exp: number };

@WebSocketGateway({ transports: ['websocket'] })
export class MovimientosGateway
  implements OnGatewayInit, OnGatewayConnection, OnModuleDestroy
{
  @WebSocketServer()
  server!: Server;

  private jwt: JwtService;

  constructor(
    private config: ConfigService,
    @InjectRepository(Usuario)
    private usuarios: Repository<Usuario>,
  ) {
    this.jwt = new JwtService({
      secret: config.getOrThrow<string>('JWT_SECRET'),
    });
  }

  afterInit(server: Server) {
    server.use((socket, next) => {
      try {
        const origin = socket.handshake.headers.origin;
        const origins = (this.config.get<string>('CORS_ORIGINS') ?? '')
          .split(',')
          .map((originPermitido) => originPermitido.trim());

        if (origin && !origins.includes(origin)) {
          throw new Error('Origen no autorizado');
        }

        const sesion = this.jwt.verify<Sesion>(socket.handshake.auth.token);

        if (!Number.isInteger(sesion.sub) || !sesion.exp) {
          throw new Error('Sesión no válida');
        }

        socket.data.sesion = sesion;
        next();
      } catch {
        next(new Error('No autorizado'));
      }
    });

    movimientos.on('confirmado', this.avisar);
  }

  handleConnection(socket: Socket) {
    if (!socket.data.sesion) {
      socket.disconnect(true);
    }
  }

  private vigente(socket: Socket): boolean {
    const sesion = socket.data.sesion as Sesion | undefined;

    if (!sesion || sesion.exp * 1000 <= Date.now()) {
      socket.disconnect(true);
      return false;
    }

    return true;
  }

  @SubscribeMessage('suscribir')
  async suscribir(
    @ConnectedSocket() socket: Socket,
    @MessageBody() datos: unknown,
  ) {
    if (!this.vigente(socket) || datos !== null) {
      return { ok: false };
    }

    await socket.join(`usuario:${socket.data.sesion.sub}`);
    return { ok: true };
  }

  @SubscribeMessage('suscribir-admin')
  async suscribirAdmin(
    @ConnectedSocket() socket: Socket,
    @MessageBody() datos: unknown,
  ) {
    if (!this.vigente(socket) || datos !== null) {
      return { ok: false };
    }

    const usuario = await this.usuarios.findOneBy({
      id: socket.data.sesion.sub,
    });

    if (usuario?.rol.nombre !== 'ADMIN') {
      return { ok: false };
    }

    await socket.join('administradores');
    return { ok: true };
  }

  private avisar = (evento: Movimiento) => {
    void this.enviar(evento).catch(() => {
      new Logger('WebSocket').error(`Aviso ${evento.id}`);
    });
  };

  private async enviar(evento: Movimiento) {
    for (const titular of evento.titulares) {
      for (const socket of this.server.sockets.sockets.values()) {
        if (
          socket.rooms.has(`usuario:${titular.id}`) &&
          this.vigente(socket)
        ) {
          socket.emit('movimiento', {
            id: evento.id,
            tipo: evento.tipo,
            monto: evento.monto,
            fecha: evento.fecha,
            sentido: titular.sentido,
          });
        }
      }
    }

    for (const socket of this.server.sockets.sockets.values()) {
      if (!socket.rooms.has('administradores') || !this.vigente(socket)) {
        continue;
      }

      const usuario = await this.usuarios.findOneBy({
        id: socket.data.sesion.sub,
      });

      if (usuario?.rol.nombre !== 'ADMIN') {
        await socket.leave('administradores');
        continue;
      }

      if (this.vigente(socket)) {
        socket.emit('resumen-admin', {
          id: evento.id,
          tipo: evento.tipo,
          fecha: evento.fecha,
        });
      }
    }
  }

  onModuleDestroy() {
    movimientos.off('confirmado', this.avisar);
  }
}
