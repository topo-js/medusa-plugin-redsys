import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261211000000 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "topojs_redsys_transaction" drop constraint if exists "topojs_redsys_transaction_order_number_unique";`,
    );
    this.addSql(
      `create table if not exists "topojs_redsys_transaction" ("id" text not null, "order_number" text not null, "payment_session_id" text not null, "cart_id" text null, "order_id" text null, "status" text check ("status" in ('authorized', 'failed')) not null, "response_code" text not null, "authorisation_code" text null, "amount" numeric not null, "currency_code" text not null, "error" text null, "response" jsonb not null, "metadata" jsonb null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "topojs_redsys_transaction_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_topojs_redsys_transaction_order_number_unique" ON "topojs_redsys_transaction" ("order_number") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_topojs_redsys_transaction_cart_id" ON "topojs_redsys_transaction" ("cart_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_topojs_redsys_transaction_order_id" ON "topojs_redsys_transaction" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_topojs_redsys_transaction_payment_session_id" ON "topojs_redsys_transaction" ("payment_session_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_topojs_redsys_transaction_status" ON "topojs_redsys_transaction" ("status") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_topojs_redsys_transaction_deleted_at" ON "topojs_redsys_transaction" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "topojs_redsys_transaction" cascade;`);
  }
}
