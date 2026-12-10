-- AlterTable
ALTER TABLE `auth_sessions` ADD COLUMN `kind` ENUM('cookie', 'token') NULL DEFAULT 'cookie',
    MODIFY `revoked_reason` ENUM('logout', 'logout_all', 'password_changed', 'password_reset', 'state_changed', 'admin', 'rotated', 'token_reuse') NULL;

-- CreateTable
CREATE TABLE `auth_refresh_tokens` (
    `id` CHAR(36) NOT NULL,
    `session_id` CHAR(36) NOT NULL,
    `token_hash` CHAR(64) NOT NULL,
    `created_at` DATETIME(3) NOT NULL,
    `used_at` DATETIME(3) NULL,

    UNIQUE INDEX `auth_refresh_tokens_token_hash_key`(`token_hash`),
    INDEX `auth_refresh_tokens_session_id_idx`(`session_id`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;

-- AddForeignKey
ALTER TABLE `auth_refresh_tokens` ADD CONSTRAINT `auth_refresh_tokens_session_id_fkey` FOREIGN KEY (`session_id`) REFERENCES `auth_sessions`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
