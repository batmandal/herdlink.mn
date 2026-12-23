ALTER TABLE `animals` ADD `reg_no` integer;--> statement-breakpoint
-- number the animals already registered, per farm, in the order they were registered
UPDATE `animals` SET `reg_no` = x.n FROM (
  SELECT id, row_number() OVER (PARTITION BY farm_id ORDER BY created_at, id) AS n FROM `animals`
) AS x WHERE `animals`.id = x.id;--> statement-breakpoint
CREATE UNIQUE INDEX `animals_farm_regno` ON `animals` (`farm_id`,`reg_no`);
