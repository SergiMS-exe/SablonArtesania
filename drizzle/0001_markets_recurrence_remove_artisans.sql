CREATE TABLE `market_image` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`market_id` integer NOT NULL,
	`url` text NOT NULL,
	`kind` text DEFAULT 'photo' NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`alt_text` text,
	`deleted_at` integer,
	FOREIGN KEY (`market_id`) REFERENCES `market`(`id`) ON UPDATE no action ON DELETE cascade
);
--> statement-breakpoint
DROP TABLE `artisan`;--> statement-breakpoint
PRAGMA foreign_keys=OFF;--> statement-breakpoint
CREATE TABLE `__new_product` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`slug` text NOT NULL,
	`category_id` integer NOT NULL,
	`name` text NOT NULL,
	`short_description` text NOT NULL,
	`long_description` text NOT NULL,
	`price_cents` integer,
	`currency` text DEFAULT 'EUR' NOT NULL,
	`status` text DEFAULT 'disponible' NOT NULL,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL,
	`deleted_at` integer,
	FOREIGN KEY (`category_id`) REFERENCES `category`(`id`) ON UPDATE no action ON DELETE restrict
);
--> statement-breakpoint
INSERT INTO `__new_product`("id", "slug", "category_id", "name", "short_description", "long_description", "price_cents", "currency", "status", "active", "sort_order", "created_at", "updated_at", "deleted_at") SELECT "id", "slug", "category_id", "name", "short_description", "long_description", "price_cents", "currency", "status", "active", "sort_order", "created_at", "updated_at", "deleted_at" FROM `product`;--> statement-breakpoint
DROP TABLE `product`;--> statement-breakpoint
ALTER TABLE `__new_product` RENAME TO `product`;--> statement-breakpoint
PRAGMA foreign_keys=ON;--> statement-breakpoint
CREATE UNIQUE INDEX `product_slug_unique` ON `product` (`slug`);--> statement-breakpoint
CREATE TABLE `__new_market` (
	`id` integer PRIMARY KEY AUTOINCREMENT NOT NULL,
	`location` text NOT NULL,
	`start_date` text NOT NULL,
	`end_date` text NOT NULL,
	`schedule` text DEFAULT '11:00 a 15:00' NOT NULL,
	`instagram_url` text,
	`recurrence` text DEFAULT 'none' NOT NULL,
	`recurrence_until` text,
	`active` integer DEFAULT true NOT NULL,
	`sort_order` integer DEFAULT 0 NOT NULL,
	`created_at` integer NOT NULL,
	`updated_at` integer NOT NULL
);
--> statement-breakpoint
INSERT INTO `__new_market`("id", "location", "start_date", "end_date", "schedule", "instagram_url", "active", "sort_order", "created_at", "updated_at") SELECT "id", "location", "start_date", "end_date", "schedule", "instagram_url", "active", "sort_order", "created_at", "updated_at" FROM `market`;--> statement-breakpoint
DROP TABLE `market`;--> statement-breakpoint
ALTER TABLE `__new_market` RENAME TO `market`;--> statement-breakpoint
CREATE UNIQUE INDEX `market_date_location_unique` ON `market` (`start_date`,`end_date`,`location`);