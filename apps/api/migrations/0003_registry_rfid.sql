CREATE TABLE `rfid_reads` (
	`farm_id` text NOT NULL,
	`eid` text NOT NULL,
	`ts` integer NOT NULL,
	`source` text NOT NULL,
	PRIMARY KEY(`farm_id`, `eid`, `ts`),
	FOREIGN KEY (`farm_id`) REFERENCES `farms`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
ALTER TABLE `animals` ADD `castrated` integer DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE `animals` ADD `origin` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `exit_at` integer;--> statement-breakpoint
ALTER TABLE `animals` ADD `exit_reason` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `exit_note` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `exit_buyer` text;--> statement-breakpoint
ALTER TABLE `animals` ADD `exit_price` integer;--> statement-breakpoint
CREATE UNIQUE INDEX `animals_farm_eid` ON `animals` (`farm_id`,`eid`);