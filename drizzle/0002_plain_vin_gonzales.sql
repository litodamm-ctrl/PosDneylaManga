CREATE TABLE `pos_login_attempts` (
	`owner` text NOT NULL,
	`username` text NOT NULL,
	`count` integer NOT NULL,
	`until_at` integer NOT NULL,
	PRIMARY KEY(`owner`, `username`)
);
--> statement-breakpoint
CREATE TABLE `pos_sessions` (
	`token` text PRIMARY KEY NOT NULL,
	`owner` text NOT NULL,
	`username` text NOT NULL,
	`expires` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `pos_users` (
	`owner` text NOT NULL,
	`username` text NOT NULL,
	`role` text NOT NULL,
	`salt` text NOT NULL,
	`hash` text NOT NULL,
	`must_change` integer DEFAULT 1 NOT NULL,
	PRIMARY KEY(`owner`, `username`)
);
