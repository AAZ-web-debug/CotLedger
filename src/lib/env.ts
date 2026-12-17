import { z } from "zod";

const envSchema = z.object({
  DATABASE_URL: z.string().min(1, "DATABASE_URL is required"),
  DIRECT_URL: z.string().optional(),
  NEXT_PUBLIC_APP_NAME: z.string().default("CotLedger"),
  NEXT_PUBLIC_APP_URL: z.string().url().default("http://localhost:3000"),
  APP_SECRET: z.string().min(16, "APP_SECRET must be at least 16 characters"),
  AUTH_PROVIDER: z.enum(["supabase", "local"]).default("supabase"),
  STORAGE_PROVIDER: z.enum(["supabase", "local"]).default("supabase"),
  NEXT_PUBLIC_SUPABASE_URL: z.string().optional(),
  NEXT_PUBLIC_SUPABASE_ANON_KEY: z.string().optional(),
  SUPABASE_SERVICE_ROLE_KEY: z.string().optional(),
  SUPABASE_STORAGE_BUCKET: z.string().default("tenant-documents"),
  CRON_SECRET: z.string().min(16, "CRON_SECRET must be at least 16 characters"),
  LOCAL_STORAGE_DIR: z.string().default(".local-storage/documents"),
});

export type AppEnv = z.infer<typeof envSchema>;

let cachedEnv: AppEnv | null = null;

export function getEnv(): AppEnv {
  if (cachedEnv) return cachedEnv;

  const parsed = envSchema.safeParse({
    DATABASE_URL: process.env.DATABASE_URL,
    DIRECT_URL: process.env.DIRECT_URL,
    NEXT_PUBLIC_APP_NAME: process.env.NEXT_PUBLIC_APP_NAME || "CotLedger",
    NEXT_PUBLIC_APP_URL: process.env.NEXT_PUBLIC_APP_URL || "http://localhost:3000",
    APP_SECRET: process.env.APP_SECRET,
    AUTH_PROVIDER: process.env.AUTH_PROVIDER || "supabase",
    STORAGE_PROVIDER: process.env.STORAGE_PROVIDER || "supabase",
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
    SUPABASE_SERVICE_ROLE_KEY: process.env.SUPABASE_SERVICE_ROLE_KEY,
    SUPABASE_STORAGE_BUCKET: process.env.SUPABASE_STORAGE_BUCKET || "tenant-documents",
    CRON_SECRET: process.env.CRON_SECRET,
    LOCAL_STORAGE_DIR: process.env.LOCAL_STORAGE_DIR || ".local-storage/documents",
  });

  if (!parsed.success) {
    const details = parsed.error.issues
      .map((i) => `${i.path.join(".")}: ${i.message}`)
      .join("; ");
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const data = parsed.data;

  if (data.AUTH_PROVIDER === "supabase") {
    if (!data.NEXT_PUBLIC_SUPABASE_URL || !data.NEXT_PUBLIC_SUPABASE_ANON_KEY) {
      throw new Error(
        "Supabase credentials (NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY) are required when AUTH_PROVIDER=supabase."
      );
    }
  }

  if (data.STORAGE_PROVIDER === "supabase") {
    if (!data.NEXT_PUBLIC_SUPABASE_URL || !data.SUPABASE_SERVICE_ROLE_KEY) {
      throw new Error(
        "Supabase storage credentials (NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY) are required when STORAGE_PROVIDER=supabase."
      );
    }
  }

  cachedEnv = data;
  return data;
}
