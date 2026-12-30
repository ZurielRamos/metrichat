import { IsInt, IsNumber, IsString, IsOptional, Max, Min } from 'class-validator';

export class RechargeDto {
  @IsNumber()
  @Min(0.01)
  amount: number;

  @IsString()
  @IsOptional()
  paymentRef?: string;

  @IsString()
  @IsOptional()
  description?: string;

  /** Concepto de los créditos (gift, package o uno creado en el admin). Por defecto: gift. */
  @IsString()
  @IsOptional()
  typeKey?: string;

  /** Vencen N días después (si no, la vigencia del concepto). */
  @IsInt()
  @Min(1)
  @Max(3650)
  @IsOptional()
  expiresInDays?: number;
}
