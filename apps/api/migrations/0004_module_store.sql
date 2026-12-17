CREATE TABLE `mod_items` (
	`farm_id` text NOT NULL,
	`module` text NOT NULL,
	`id` text NOT NULL,
	`kind` text NOT NULL,
	`data` text NOT NULL,
	`updated_at` integer NOT NULL,
	PRIMARY KEY(`farm_id`, `module`, `id`),
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `mod_logs` (
	`id` text PRIMARY KEY NOT NULL,
	`farm_id` text NOT NULL,
	`module` text NOT NULL,
	`kind` text NOT NULL,
	`item` text,
	`ts` integer NOT NULL,
	`data` text NOT NULL,
	`by` text,
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `mod_logs_farm` ON `mod_logs` (`farm_id`,`module`,`ts`);--> statement-breakpoint
CREATE TABLE `sensor_5m` (
	`farm_id` text NOT NULL,
	`key` text NOT NULL,
	`bucket` integer NOT NULL,
	`sum` real NOT NULL,
	`n` integer NOT NULL,
	`min` real NOT NULL,
	`max` real NOT NULL,
	`last` real NOT NULL,
	`last_ts` integer NOT NULL,
	PRIMARY KEY(`farm_id`, `key`, `bucket`),
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade
);
