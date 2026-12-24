import { AiAppError } from "./ai-app-contract";

export const aiStaging = {
  "NODE_ENV": "production",
  "GOOGLE_CLOUD_PROJECT": "jenfu-platform-nonprod",
  "PORTAL_AI_ENVIRONMENT": "staging",
  "K_SERVICE": "ai-pdm-stg",
  "PDM_DEPLOYMENT_ENV": "staging",
  "PDM_CLOUD_SQL_DATABASE": "jenfu_stg",
  "PDM_CLOUD_SQL_INSTANCE_CONNECTION_NAME": "jenfu-platform-nonprod:asia-east1:jenfu-platform-nonprod-pg",
  "PDM_JENFU_SSO_BROKER_ORIGIN": "https://jenfu-platform-stg-1055054506544.asia-east1.run.app",
  "PDM_PUBLIC_BASE_URL": "https://ai-pdm-stg-1055054506544.asia-east1.run.app",
  "PDM_SESSION_REVOCATION_AUDIENCE": "https://ai-pdm-stg-1055054506544.asia-east1.run.app",
  "PDM_SESSION_REVOCATION_PLATFORM_EMAIL": "dev010-stg-platform-runtime@jenfu-platform-nonprod.iam.gserviceaccount.com",
  "PDM_SESSION_REVOCATION_PLATFORM_SUBJECT": "105366197582286091124",
  "PDM_AI_ENABLED": "1",
  "PDM_AI_ENVIRONMENT": "staging",
  "PDM_AI_ORIGIN": "https://ai-pdm-stg-1055054506544.asia-east1.run.app",
  "PDM_AI_PLATFORM_ORIGIN": "https://jenfu-platform-stg-1055054506544.asia-east1.run.app"
} as const;

export function verifiedStaging() {
  const env = process.env;
  if (env.K_SERVICE !== "ai-pdm-stg" && env.PDM_DEPLOYMENT_ENV !== "staging" &&
      env.PORTAL_AI_ENVIRONMENT !== "staging" && env.PDM_AI_ENVIRONMENT !== "staging") return false;
  if (Object.entries(aiStaging).some(([key,value]) => env[key] !== value) ||
      env.JENFU_AI_LOCAL_WORKLOAD_PRIVATE_KEY || env.JENFU_AI_LOCAL_WORKLOAD_PUBLIC_KEYS_JSON)
    throw new AiAppError("source_unavailable", 503);
  return true;
}
