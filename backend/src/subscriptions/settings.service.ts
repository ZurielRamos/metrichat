import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { PlatformSetting } from './platform-setting.entity';

/** Lectura y escritura de la configuración general (tabla platform_settings). */
@Injectable()
export class SettingsService {
  constructor(@InjectRepository(PlatformSetting) private readonly repo: Repository<PlatformSetting>) {}

  async get<T>(key: string, fallback: T): Promise<T> {
    const row = await this.repo.findOne({ where: { key } });
    return row ? (row.value as T) : fallback;
  }

  async getWithDate<T>(key: string): Promise<{ value: T; updatedAt: Date } | null> {
    const row = await this.repo.findOne({ where: { key } });
    return row ? { value: row.value as T, updatedAt: row.updatedAt } : null;
  }

  async set<T>(key: string, value: T): Promise<T> {
    await this.repo.save(this.repo.create({ key, value: value as unknown }));
    return value;
  }
}
