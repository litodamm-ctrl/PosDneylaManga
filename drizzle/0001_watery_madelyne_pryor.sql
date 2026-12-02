CREATE TABLE `loggro_imports` (
	`batch_id` text PRIMARY KEY NOT NULL,
	`payload` text NOT NULL,
	`imported_at` text NOT NULL
);
