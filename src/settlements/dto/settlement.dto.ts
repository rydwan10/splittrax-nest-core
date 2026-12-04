import { IsInt, IsOptional, IsUUID, Max, Min } from 'class-validator';

export class CreateSettlementDto {
  /** Optional client-generated id so retries don't double-post. */
  @IsOptional()
  @IsUUID()
  id?: string;

  @IsUUID()
  fromMemberId!: string;

  @IsUUID()
  toMemberId!: string;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000_000)
  amount!: number;
}
