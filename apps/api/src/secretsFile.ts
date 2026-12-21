/**
 * On Cloud Run the API's secrets arrive as one file from Secret Manager (infra/,
 * SECRETS_FILE=/secrets/api.env), so a project needs only one secret version.
 * Imported first by every entry point, before the configuration is read.
 */
const file = process.env.SECRETS_FILE;
if (file) process.loadEnvFile(file);
