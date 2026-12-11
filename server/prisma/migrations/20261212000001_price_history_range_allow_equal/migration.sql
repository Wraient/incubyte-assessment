ALTER TABLE "event_price_history" DROP CONSTRAINT "price_history_range";
ALTER TABLE "event_price_history" ADD CONSTRAINT "price_history_range" CHECK ("effectiveTo" IS NULL OR "effectiveTo" >= "effectiveFrom");
