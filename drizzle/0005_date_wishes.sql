CREATE TABLE `date_wishes` (
	`id` text PRIMARY KEY NOT NULL,
	`loved` text NOT NULL,
	`passed` text NOT NULL,
	`best_part` text,
	`gift` text,
	`note` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL
);
