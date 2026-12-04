import {
  IsHexColor,
  IsISO8601,
  IsNotEmpty,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { Trim } from '../../common/trim.js';

export class CreateTripDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  name!: string;

  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(120)
  destination?: string | null;

  @IsOptional()
  @IsNumber()
  @Min(-90)
  @Max(90)
  lat?: number | null;

  @IsOptional()
  @IsNumber()
  @Min(-180)
  @Max(180)
  lng?: number | null;

  @IsOptional()
  @IsISO8601()
  startDate?: string | null;

  @IsOptional()
  @IsISO8601()
  endDate?: string | null;

  /** Display name for the creator's own member row. */
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  creatorName?: string;
}

export class AddMemberDto {
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  displayName!: string;

  /** Optional `#RRGGBB`; auto-assigned from the palette when omitted. */
  @IsOptional()
  @IsHexColor()
  colorHex?: string;
}
