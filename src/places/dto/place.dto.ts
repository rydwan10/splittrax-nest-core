import {
  IsIn,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../common/trim.js';
import { PLACE_CATEGORIES, type PlaceCategory } from '../../mock/models.js';

export class SavePlaceDto {
  @IsOptional()
  @IsUUID()
  id?: string;

  /** Provider id (Google place id, or `fake:<slug>` in demo mode). */
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  placeRef!: string;

  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  name!: string;

  @IsIn(PLACE_CATEGORIES)
  category!: PlaceCategory;
}
