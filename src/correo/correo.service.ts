import {
  Injectable,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as nodemailer from 'nodemailer';
import {
  movimientos,
  type Movimiento,
} from '../transacciones/movimiento-evento';
type Titular = Movimiento['titulares'][number];
const html = (s: string) =>
  s.replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ] ?? c,
  );
@Injectable()
export class CorreoService implements OnModuleInit, OnModuleDestroy {
  private log = new Logger(CorreoService.name);
  private transporte: nodemailer.Transporter;
  private estados = new Map<string, 'enviando' | 'enviado' | 'pendiente'>();
  private timers = new Set<ReturnType<typeof setTimeout>>();
  constructor(private config: ConfigService) {
    this.transporte = nodemailer.createTransport({
      host: config.get<string>('SMTP_HOST'),
      port: Number(config.get<string>('SMTP_PORT', '465')),
      secure: config.get<string>('SMTP_SECURE') === 'true',
      auth: {
        user: config.get<string>('SMTP_USER'),
        pass: config.get<string>('SMTP_PASS'),
      },
      connectionTimeout: 10000,
      greetingTimeout: 10000,
      socketTimeout: 15000,
    });
  }
  onModuleInit() {
    movimientos.on('confirmado', this.recibir);
  }
  onModuleDestroy() {
    movimientos.off('confirmado', this.recibir);
    for (const timer of this.timers) clearTimeout(timer);
    this.transporte.close();
  }
  private recibir = (e: Movimiento) => {
    for (const t of e.titulares) void this.enviar(e, t, 0);
  };
  private async enviar(e: Movimiento, t: Titular, intento: number) {
    const clave = `${e.id}:${t.id}:${t.sentido}`;
    const estado = this.estados.get(clave);
    if (estado === 'enviado' || estado === 'enviando') return;
    this.estados.set(clave, 'enviando');
    const asunto =
      e.tipo === 'TRANSFERENCIA'
        ? t.sentido === 'ENTRADA'
          ? 'Transferencia recibida'
          : 'Transferencia enviada'
        : `Comprobante de ${e.tipo.toLowerCase()}`;
    try {
      const info = await this.transporte.sendMail({
        from: this.config.getOrThrow<string>('SMTP_FROM'),
        to: t.email,
        subject: asunto,
        html: `<div style="font-family:Arial;color:#243047;max-width:520px">
          <h1 style="color:#7030a0">PayFlow</h1>
          <h2>${html(asunto)}</h2><p>Hola, ${html(t.nombre)}</p>
          <p>Tu cuenta PayFlow · referencia ${t.cuentaId}</p>
          <p>Tipo: ${html(e.tipo)} | ${t.sentido}</p>
          <p>Monto: ${e.monto.toFixed(2)}</p>
          <p>Movimiento #${e.id}</p><p>Fecha: ${html(e.fecha)} (UTC)</p>
          </div>`,
      });
      if (!info.accepted?.length || info.rejected?.length)
        throw Error('SMTP rechazado');
      this.estados.set(clave, 'enviado');
      this.log.log(`Comprobante aceptado: movimiento ${e.id}`);
    } catch {
      this.estados.set(clave, 'pendiente');
      this.log.warn(`Comprobante pendiente: movimiento ${e.id}`);
      if (intento < 3) {
        const timer = setTimeout(
          () => {
            this.timers.delete(timer);
            void this.enviar(e, t, intento + 1);
          },
          30000 * (intento + 1),
        );
        this.timers.add(timer);
      }
    }
  }
}
