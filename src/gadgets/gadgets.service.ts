import { Injectable, Logger, NotFoundException, OnModuleInit } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { FindOptionsWhere, ILike, Repository } from 'typeorm';
import { GadgetEntity } from './entities/gadget.entity';
import { CreateGadgetDto } from './dto/create-gadget.dto';
import { UpdateGadgetDto } from './dto/update-gadget.dto';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { PaginatedResult } from '../common/interfaces/paginated.interface';
import { SlugService } from '../shared/slug/slug.service';

const SEED_GADGETS: CreateGadgetDto[] = [
  { title: 'Pro Laptop 16', price: 45000, warrantyMonths: 24, cpu: 'Intel Core i7-13700H', ramGb: 16, stock: 8, description: 'Ноутбук для роботи та навчання' },
  { title: 'Smartphone Nova X', price: 18500, warrantyMonths: 12, cpu: 'Snapdragon 8 Gen 2', ramGb: 8, stock: 12, description: 'Сучасний смартфон' },
];

@Injectable()
export class GadgetsService implements OnModuleInit {
  private readonly logger = new Logger(GadgetsService.name);

  constructor(
    @InjectRepository(GadgetEntity)
    private readonly gadgetRepo: Repository<GadgetEntity>,
    private readonly slugService: SlugService,
  ) {}

  async onModuleInit(): Promise<void> {
    const count = await this.gadgetRepo.count({ withDeleted: true });
    if (count > 0) {
      this.logger.log(`У базі вже є ${count} гаджет(ів), початкові дані не додаються.`);
      return;
    }
    for (const dto of SEED_GADGETS) {
      await this.create(dto);
    }
    this.logger.log('Таблиця gadgets порожня — додано початкові тестові дані.');
  }

  async findAll(query: PaginationQueryDto): Promise<PaginatedResult<GadgetEntity>> {
    const { page, limit, search, sortBy, order } = query;
    const where: FindOptionsWhere<GadgetEntity> = {};
    if (search) {
      where.title = ILike(`%${this.escapeLike(search)}%`);
    }

    const [data, total] = await this.gadgetRepo.findAndCount({
      where,
      skip: (page - 1) * limit,
      take: limit,
      // id — додатковий ключ сортування, щоб порядок був стабільним між сторінками
      order: { [sortBy]: order, id: 'ASC' },
    });

    return {
      data,
      meta: { total, page, limit, totalPages: Math.ceil(total / limit) },
    };
  }

  async findOne(id: string): Promise<GadgetEntity> {
    const gadget = await this.gadgetRepo.findOneBy({ id });
    if (!gadget) {
      throw new NotFoundException(`Сутність з ID ${id} не знайдена`);
    }
    return gadget;
  }

  async create(dto: CreateGadgetDto): Promise<GadgetEntity> {
    const gadget = this.gadgetRepo.create({
      ...dto,
      slug: this.slugService.generateSlug(dto.title),
    });
    return await this.gadgetRepo.save(gadget);
  }

  async update(id: string, dto: UpdateGadgetDto): Promise<GadgetEntity> {
    const gadget = await this.findOne(id);
    const changes = Object.fromEntries(
      Object.entries(dto).filter(([, value]) => value !== undefined),
    ) as UpdateGadgetDto;
    this.gadgetRepo.merge(gadget, changes);
    if (changes.title !== undefined) {
      gadget.slug = this.slugService.generateSlug(changes.title);
    }
    return await this.gadgetRepo.save(gadget);
  }

  async remove(id: string): Promise<void> {
    await this.findOne(id);
    await this.gadgetRepo.softDelete(id);
  }

  async restore(id: string): Promise<{ message: string; data: GadgetEntity }> {
    const gadget = await this.gadgetRepo.findOne({ where: { id }, withDeleted: true });
    if (!gadget) {
      throw new NotFoundException(`Сутність з ID ${id} не знайдена`);
    }
    if (gadget.deletedAt !== null) {
      await this.gadgetRepo.restore(id);
    }
    return { message: 'Сутність успішно відновлена', data: await this.findOne(id) };
  }

  async decreaseStock(id: string, quantity: number): Promise<void> {
    await this.gadgetRepo.decrement({ id }, 'stock', quantity);
  }

  private escapeLike(value: string): string {
    return value.replace(/[\\%_]/g, (char) => `\\${char}`);
  }
}
