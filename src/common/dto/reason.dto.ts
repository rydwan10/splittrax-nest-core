import { IsOptional, IsString, MaxLength } from 'class-validator';
import { Trim } from '../trim.js';

/** Optional body of void and cancel requests. */
export class ReasonDto {
  @IsOptional()
  @Trim()
  @IsString()
  @MaxLength(200)
  reason?: string;
}

/** Empty or whitespace-only reasons are stored as null. */
export const cleanReason = (reason: string | undefined): string | null =>
  reason?.trim() ? reason.trim() : null;
