import { Injectable, Logger } from '@nestjs/common';
import { createHash, createHmac } from 'crypto';
import { extname } from 'path';

export interface UploadedImageFile {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

@Injectable()
export class R2StorageService {
  private readonly logger = new Logger(R2StorageService.name);

  private cleanEnv(val?: string): string | undefined {
    if (!val) return undefined;
    const trimmed = val.trim().replace(/^["']+|["']+$/g, '');
    return trimmed || undefined;
  }

  private getConfig() {
    const accountId = this.cleanEnv(process.env.R2_ACCOUNT_ID);
    const accessKeyId = this.cleanEnv(process.env.R2_ACCESS_KEY_ID);
    const secretAccessKey = this.cleanEnv(process.env.R2_SECRET_ACCESS_KEY);
    const bucketName = this.cleanEnv(process.env.R2_BUCKET_NAME);
    const publicUrl = this.cleanEnv(process.env.R2_PUBLIC_URL);

    if (
      !accountId ||
      !accessKeyId ||
      !secretAccessKey ||
      !bucketName ||
      !publicUrl
    ) {
      return null;
    }

    return {
      accountId,
      accessKeyId,
      secretAccessKey,
      bucketName,
      publicUrl: publicUrl.replace(/\/+$/, ''),
    };
  }

  private sha256Hex(data: Buffer | string): string {
    return createHash('sha256').update(data).digest('hex');
  }

  private hmac(key: Buffer | string, data: string): Buffer {
    return createHmac('sha256', key).update(data).digest();
  }

  private toDataUri(file: UploadedImageFile): string {
    const mime =
      file.mimetype && file.mimetype.startsWith('image/')
        ? file.mimetype
        : 'image/png';
    return `data:${mime};base64,${file.buffer.toString('base64')}`;
  }

  /**
   * Sube el escudo de un equipo a Cloudflare R2.
   * Si R2 no está configurado en el servidor (ej. Railway sin variables R2_*) o falla la red,
   * retorna un Data URI persistente para almacenarlo directamente en la base de datos sin riesgo de pérdida.
   */
  public async uploadTeamLogo(file: UploadedImageFile): Promise<string> {
    const uniqueSuffix = `${Date.now()}-${Math.round(Math.random() * 1e6)}`;
    const ext = (extname(file.originalname) || '.png').toLowerCase();
    const filename = `team-${uniqueSuffix}${ext}`;
    const config = this.getConfig();

    if (!config) {
      this.logger.warn(
        'Variables R2_* no configuradas; almacenando escudo como Data URI persistente en base de datos.',
      );
      return this.toDataUri(file);
    }

    try {
      const key = `teams/${filename}`;
      const host = `${config.accountId}.r2.cloudflarestorage.com`;
      const canonicalUri = `/${config.bucketName}/${key}`;
      const contentType = file.mimetype || 'image/png';
      const amzDate = new Date().toISOString().replace(/[:-]|\.\d{3}/g, '');
      const dateStamp = amzDate.slice(0, 8);
      const payloadHash = this.sha256Hex(file.buffer);

      const canonicalHeaders =
        `content-type:${contentType}\n` +
        `host:${host}\n` +
        `x-amz-content-sha256:${payloadHash}\n` +
        `x-amz-date:${amzDate}\n`;

      const signedHeaders =
        'content-type;host;x-amz-content-sha256;x-amz-date';

      const canonicalRequest = [
        'PUT',
        canonicalUri,
        '',
        canonicalHeaders,
        signedHeaders,
        payloadHash,
      ].join('\n');

      const credentialScope = `${dateStamp}/auto/s3/aws4_request`;
      const stringToSign = [
        'AWS4-HMAC-SHA256',
        amzDate,
        credentialScope,
        this.sha256Hex(canonicalRequest),
      ].join('\n');

      const kDate = this.hmac(`AWS4${config.secretAccessKey}`, dateStamp);
      const kRegion = this.hmac(kDate, 'auto');
      const kService = this.hmac(kRegion, 's3');
      const kSigning = this.hmac(kService, 'aws4_request');
      const signature = createHmac('sha256', kSigning)
        .update(stringToSign)
        .digest('hex');

      const authorization =
        `AWS4-HMAC-SHA256 Credential=${config.accessKeyId}/${credentialScope}, ` +
        `SignedHeaders=${signedHeaders}, Signature=${signature}`;

      const response = await fetch(`https://${host}${canonicalUri}`, {
        method: 'PUT',
        headers: {
          'Content-Type': contentType,
          'x-amz-content-sha256': payloadHash,
          'x-amz-date': amzDate,
          Authorization: authorization,
        },
        body: new Uint8Array(file.buffer),
      });

      if (!response.ok) {
        const errorBody = await response.text().catch(() => '');
        this.logger.error(
          `Error subiendo escudo a Cloudflare R2 (${response.status}): ${errorBody}. Usando respaldo Data URI.`,
        );
        return this.toDataUri(file);
      }

      return `${config.publicUrl}/${key}`;
    } catch (err) {
      this.logger.error(
        `Excepción subiendo a Cloudflare R2: ${String(err)}. Usando respaldo Data URI.`,
      );
      return this.toDataUri(file);
    }
  }
}

