-- AlterTable
ALTER TABLE "users" ADD COLUMN     "liveSettings" JSONB NOT NULL DEFAULT '{}';
