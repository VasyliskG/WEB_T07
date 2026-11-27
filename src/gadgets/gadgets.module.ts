import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { GadgetsService } from './gadgets.service';
import { GadgetsController } from './gadgets.controller';
import { GadgetEntity } from './entities/gadget.entity';
import { SharedModule } from '../shared/shared.module';

@Module({
  imports: [TypeOrmModule.forFeature([GadgetEntity]), SharedModule],
  providers: [GadgetsService],
  controllers: [GadgetsController],
  exports: [GadgetsService],
})
export class GadgetsModule {}
