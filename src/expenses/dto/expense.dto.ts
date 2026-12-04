import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsIn,
  IsInt,
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';
import { Trim } from '../../common/trim.js';
import { SPLIT_MODES, type SplitMode } from '../../mock/models.js';

/** Money is always whole IDR; the largest value keeps sums safely integral. */
const MAX_IDR = 1_000_000_000_000;

export class ExpenseItemDto {
  @IsUUID()
  id!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  name!: string;

  @IsInt()
  @Min(1)
  @Max(10_000)
  qty!: number;

  /** Unit price. */
  @IsInt()
  @Min(0)
  @Max(MAX_IDR)
  price!: number;

  @IsOptional()
  @IsArray()
  @IsUUID('all', { each: true })
  assigneeIds?: string[];
}

export class ExpenseSplitDto {
  @IsUUID()
  memberId!: string;

  @IsInt()
  @Min(0)
  @Max(MAX_IDR)
  amount!: number;
}

export class UpsertExpenseDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(120)
  title!: string;

  @IsInt()
  @Min(1)
  @Max(MAX_IDR)
  totalAmount!: number;

  @IsUUID()
  paidByMemberId!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  receiptImagePath?: string | null;

  /** When the money was spent. */
  @IsISO8601()
  date!: string;

  @IsIn(SPLIT_MODES)
  splitMode!: SplitMode;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_IDR)
  taxAmount?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(MAX_IDR)
  serviceAmount?: number;

  @IsOptional()
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => ExpenseItemDto)
  items?: ExpenseItemDto[];

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ExpenseSplitDto)
  splits!: ExpenseSplitDto[];
}
