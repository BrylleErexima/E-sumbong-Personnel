CREATE TABLE users (id TEXT PRIMARY KEY, mobile TEXT UNIQUE NOT NULL, password TEXT NOT NULL, salt TEXT NOT NULL, name TEXT NOT NULL, email TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', role TEXT NOT NULL, approved INTEGER NOT NULL DEFAULT 0);
--> statement-breakpoint
CREATE TABLE sessions (token TEXT PRIMARY KEY, user_id TEXT NOT NULL, expires INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE complaints (id TEXT PRIMARY KEY, resident_id TEXT NOT NULL, data TEXT NOT NULL, created TEXT NOT NULL);
--> statement-breakpoint
CREATE TABLE notifications (id TEXT PRIMARY KEY, user_id TEXT NOT NULL, complaint_id TEXT NOT NULL, title TEXT NOT NULL, created TEXT NOT NULL, seen INTEGER NOT NULL DEFAULT 0);
