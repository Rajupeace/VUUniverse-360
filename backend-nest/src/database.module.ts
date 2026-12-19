import { DynamicModule, Module, Logger } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';

/**
 * MongoDB removed. This project now uses a fresh MySQL/MariaDB database
 * (primary backend: /php-api with PDO + MySQL; schema: /database/vu_universe360_mysql.sql).
 */
@Module({})
export class DatabaseModule {
  private static readonly logger = new Logger(DatabaseModule.name);

  static async forRootAsync(): Promise<DynamicModule> {
    const dbHost = process.env.DB_HOST || '127.0.0.1';
    const dbPort = parseInt(process.env.DB_PORT || '3306', 10);
    const dbName = process.env.DB_NAME || 'vu_universe360';
    const dbUser = process.env.DB_USER || 'root';
    const dbPass = process.env.DB_PASS || '';

    this.logger.log(`🔗 Connecting to MySQL database (${dbHost}:${dbPort}/${dbName})...`);

    return {
      module: DatabaseModule,
      imports: [
        ConfigModule,
        TypeOrmModule.forRoot({
          type: 'mysql',
          host: dbHost,
          port: dbPort,
          username: dbUser,
          password: dbPass,
          database: dbName,
          autoLoadEntities: true,
          synchronize: false,
          logging: false,
          charset: 'utf8mb4',
        }),
      ],
      exports: [TypeOrmModule],
    };
  }
}
