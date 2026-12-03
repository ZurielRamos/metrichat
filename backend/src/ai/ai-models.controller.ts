import { Controller, Get, Query, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { TenantAccessGuard } from '../auth/tenant-access.guard';
import {
  AuthOnly,
  TenantResourceGuard,
} from '../auth/tenant-resource.guard';

export interface AiModelOption {
  id: string;
  name: string;
  pricing: { prompt: string; completion: string } | null;
  context_length: number;
}

/** Catálogo de modelos de OpenRouter (selector del modelo por defecto en administración). */
@Controller('ai')
@UseGuards(JwtAuthGuard, TenantAccessGuard, TenantResourceGuard)
export class AiModelsController {
  @Get('models/search')
  @AuthOnly()
  async searchModels(@Query('q') q?: string): Promise<AiModelOption[]> {
    const params = new URLSearchParams();
    params.set('limit', '20');
    params.set('output_modalities', 'text');
    params.set('sort', 'most-popular');
    if (q) params.set('q', q);
    const res = await fetch(
      `https://openrouter.ai/api/v1/models?${params.toString()}`,
    );
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data || []).map((m: any) => ({
      id: m.id,
      name: m.name,
      pricing: m.pricing
        ? { prompt: m.pricing.prompt, completion: m.pricing.completion }
        : null,
      context_length: m.context_length,
    }));
  }
}
