import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';
import { Trim } from '../../common/trim.js';

export class CreateInviteDto {
  /** The placeholder member this invite lets someone claim. */
  @IsUUID()
  memberId!: string;
}

export class ClaimInviteDto {
  /** "I'm someone new": join as a fresh member instead of claiming one. */
  @IsOptional()
  @Trim()
  @IsString()
  @IsNotEmpty()
  @MaxLength(50)
  newMemberName?: string;
}
