-- Source sentences can now be in a local language (e.g. Kpelle) and translated into English.
ALTER TABLE `english_samples` ADD COLUMN `source_language` VARCHAR(32) NOT NULL DEFAULT 'english';
CREATE INDEX `english_samples_source_language_idx` ON `english_samples`(`source_language`);

-- Attribution-only accounts for licensed third-party sources credited as translators.
ALTER TABLE `contributors` ADD COLUMN `is_external_source` BOOLEAN NOT NULL DEFAULT false,
    ADD COLUMN `external_source_url` TEXT NULL;
