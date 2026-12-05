import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Usuario } from '../usuarios/entities/usuario.entity';
import { MovimientosGateway } from './movimientos.gateway';

@Module({
  imports: [TypeOrmModule.forFeature([Usuario])],
  providers: [MovimientosGateway],
})
export class NotificacionesModule {}
