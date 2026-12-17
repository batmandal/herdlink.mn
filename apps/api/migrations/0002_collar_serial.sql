DROP INDEX `collars_farm`;--> statement-breakpoint
CREATE UNIQUE INDEX `collars_farm_serial` ON `collars` (`farm_id`,`serial`);