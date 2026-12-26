CREATE TABLE `asks` (
	`invite_id` text PRIMARY KEY NOT NULL,
	`from_name` text NOT NULL,
	`look` text NOT NULL,
	`times` text NOT NULL,
	`timezone` text NOT NULL,
	`answer` text,
	`answered_at` text,
	`answered_by` text,
	`declined_at` text,
	`decline_note` text,
	`half` text,
	`plans` text,
	`planned_at` text,
	`chosen` text,
	FOREIGN KEY (`invite_id`) REFERENCES `invites`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `asks_one_reply_check` CHECK (`answered_at` IS NULL OR `declined_at` IS NULL)
);
--> statement-breakpoint
CREATE TABLE `notification_jobs_new` (
	`id` text PRIMARY KEY NOT NULL,
	`plan_id` text,
	`invite_id` text,
	`channel` text NOT NULL,
	`target_id` text NOT NULL,
	`kind` text NOT NULL,
	`status` text DEFAULT 'pending' NOT NULL,
	`attempts` integer DEFAULT 0 NOT NULL,
	`available_at` text DEFAULT (datetime('now')) NOT NULL,
	`sent_at` text,
	`last_error_code` text,
	`created_at` text DEFAULT (datetime('now')) NOT NULL,
	`updated_at` text DEFAULT (datetime('now')) NOT NULL,
	FOREIGN KEY (`plan_id`) REFERENCES `date_plans`(`id`) ON UPDATE no action ON DELETE cascade,
	FOREIGN KEY (`invite_id`) REFERENCES `invites`(`id`) ON UPDATE no action ON DELETE cascade,
	CONSTRAINT `notification_attempts_nonnegative` CHECK (`attempts` >= 0),
	CONSTRAINT `notification_jobs_subject_check` CHECK ((`plan_id` IS NOT NULL) != (`invite_id` IS NOT NULL)),
	CONSTRAINT `notification_jobs_channel_check` CHECK (`channel` IN ('email', 'push')),
	CONSTRAINT `notification_jobs_kind_check` CHECK (`kind` IN ('invite_created', 'sender_plan_completed', 'plan_ready', 'date_canceled', 'ask_answered', 'ask_declined')),
	CONSTRAINT `notification_jobs_status_check` CHECK (`status` IN ('pending', 'processing', 'sent', 'failed', 'exhausted', 'canceled'))
);
--> statement-breakpoint
INSERT INTO `notification_jobs_new` (
	`id`, `plan_id`, `invite_id`, `channel`, `target_id`, `kind`, `status`, `attempts`,
	`available_at`, `sent_at`, `last_error_code`, `created_at`, `updated_at`
)
SELECT
	`id`, `plan_id`, `invite_id`, `channel`, `target_id`, `kind`, `status`, `attempts`,
	`available_at`, `sent_at`, `last_error_code`, `created_at`, `updated_at`
FROM `notification_jobs`;
--> statement-breakpoint
DROP TABLE `notification_jobs`;
--> statement-breakpoint
ALTER TABLE `notification_jobs_new` RENAME TO `notification_jobs`;
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_jobs_plan_delivery_unique` ON `notification_jobs` (`plan_id`,`channel`,`kind`,`target_id`);
--> statement-breakpoint
CREATE UNIQUE INDEX `notification_jobs_invite_delivery_unique` ON `notification_jobs` (`invite_id`,`channel`,`kind`,`target_id`);
