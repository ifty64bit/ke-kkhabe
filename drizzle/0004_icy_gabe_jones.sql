DROP INDEX `day_date_uq`;--> statement-breakpoint
ALTER TABLE `day` ADD `meal` text DEFAULT 'breakfast' NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX `day_date_meal_uq` ON `day` (`date`,`meal`);--> statement-breakpoint
UPDATE day SET meal = 'lunch' WHERE date IN ('2026-12-01', '2026-12-08');--> statement-breakpoint
DELETE FROM day_item WHERE day_id IN (SELECT id FROM day WHERE date IN ('2026-12-01', '2026-12-08'))
  AND item_id IN (SELECT id FROM item WHERE name IN ('পরোটা', 'মুগডাল', 'বুটের ডাল'))
  AND NOT EXISTS (SELECT 1 FROM order_line o WHERE o.day_id = day_item.day_id AND o.item_id = day_item.item_id);