import {
  IsBoolean,
  IsInt,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsPositive,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class CreateGadgetDto {
  @IsString({ message: 'title має бути рядком' })
  @IsNotEmpty({ message: "title є обов'язковим" })
  @MinLength(3, { message: 'title має містити щонайменше 3 символи' })
  @MaxLength(150, { message: 'title має містити не більше 150 символів' })
  readonly title: string;

  @IsNumber({ maxDecimalPlaces: 2 }, { message: 'price має бути числом' })
  @IsPositive({ message: 'price must be a positive number' })
  readonly price: number;

  @IsInt({ message: 'warrantyMonths має бути цілим числом' })
  @Min(1, { message: 'warrantyMonths must not be less than 1' })
  @Max(60, { message: 'warrantyMonths must not be greater than 60' })
  readonly warrantyMonths: number;

  @IsString({ message: 'cpu має бути рядком' })
  @IsNotEmpty({ message: "cpu є обов'язковим" })
  @MaxLength(100, { message: 'cpu має містити не більше 100 символів' })
  readonly cpu: string;

  @IsInt({ message: 'ramGb має бути цілим числом' })
  @Min(2, { message: 'ramGb must not be less than 2' })
  readonly ramGb: number;

  @IsInt({ message: 'stock має бути цілим числом' })
  @Min(0, { message: "stock не може бути від'ємним" })
  readonly stock: number;

  @IsOptional()
  @IsString({ message: 'description має бути рядком' })
  @MaxLength(500)
  readonly description?: string;

  @IsOptional()
  @IsBoolean({ message: 'isAvailable має бути boolean' })
  readonly isAvailable?: boolean;
}
