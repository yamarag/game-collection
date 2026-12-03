// 中継役の設定。変数は wrangler.toml の [vars]、秘密は relay/.dev.vars（手元）と Cloudflare の秘密設定
export interface RelayEnv {
  IMAGES: R2Bucket;
  DATA: R2Bucket;
  SUPABASE_URL: string;
  SUPABASE_PUBLISHABLE_KEY: string;
  ALLOWED_ORIGINS: string;
  IMAGE_STORAGE_LIMIT_BYTES: string;
  SUPABASE_SECRET_KEY?: string;
  BACKUP_ENCRYPTION_KEY?: string;
  IMAGE_SIGNING_KEY: string;
  RAKUTEN_APPLICATION_ID?: string;
  RAKUTEN_ACCESS_KEY?: string;
  RAKUTEN_REFERER?: string;
  YAHOO_CLIENT_ID?: string;
  IGDB_CLIENT_ID?: string;
  IGDB_CLIENT_SECRET?: string;
}
