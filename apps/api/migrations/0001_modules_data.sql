CREATE TABLE `camera_events` (
	`id` text PRIMARY KEY NOT NULL,
	`farm_id` text NOT NULL,
	`camera_id` integer NOT NULL,
	`ts` integer NOT NULL,
	`level` text NOT NULL,
	`text` text NOT NULL,
	`confidence` integer NOT NULL,
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `camera_events_farm` ON `camera_events` (`farm_id`,`ts`);--> statement-breakpoint
CREATE TABLE `cameras` (
	`id` integer NOT NULL,
	`farm_id` text NOT NULL,
	`name` text NOT NULL,
	`scene` text NOT NULL,
	`online` integer DEFAULT true NOT NULL,
	PRIMARY KEY(`farm_id`, `id`),
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `collars` (
	`id` text PRIMARY KEY NOT NULL,
	`farm_id` text NOT NULL,
	`animal_id` text,
	`serial` text NOT NULL,
	`herd` text NOT NULL,
	`battery` integer NOT NULL,
	`created_at` integer NOT NULL,
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`animal_id`) REFERENCES `animals`(`id`) ON UPDATE no action ON DELETE set null
);
--> statement-breakpoint
CREATE INDEX `collars_farm` ON `collars` (`farm_id`);--> statement-breakpoint
CREATE TABLE `gps_fixes` (
	`collar_id` text NOT NULL,
	`ts` integer NOT NULL,
	`lat` real NOT NULL,
	`lng` real NOT NULL,
	PRIMARY KEY(`collar_id`, `ts`),
	FOREIGN KEY (`collar_id`) REFERENCES `collars`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `animals` ADD `breed` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `color` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `eid` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `birth_date` integer;--> statement-breakpoint
ALTER TABLE `animals` ADD `dam_id` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `sire_id` text;