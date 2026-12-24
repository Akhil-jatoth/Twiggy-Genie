import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { seedDatabase } from "@/db/seed";
import * as emailLib from "@/lib/email";
import {
  listFavoriteAlerts,
  removeFavoriteAlert,
  updateDishPriceAndNotify,
  upsertFavoriteAlert,
} from "@/services/favorites";
import { startTestDb, type TestDbHandle } from "./helpers/testDb";

describe("Favorites & Price Drop Alerts", () => {
  let testDb: TestDbHandle;
  const sentEmails: Array<{ to: string; newPrice: number; targetPrice: number }> = [];

  beforeAll(async () => {
    testDb = await startTestDb("twiggy_genie_test_fav");
    vi.spyOn(emailLib, "sendPriceAlertEmail").mockImplementation(async (opts) => {
      sentEmails.push({
        to: opts.to,
        newPrice: opts.newPrice,
        targetPrice: opts.targetPrice,
      });
      return { delivered: true, mode: "brevo" };
    });
  });

  afterAll(async () => {
    vi.restoreAllMocks();
    await testDb?.stop();
  });

  beforeEach(async () => {
    sentEmails.length = 0;
    await testDb.clear();
    await seedDatabase(testDb.db);
  });

  it("watches a favorite dish and emails the user when the price drops to or below targetPrice", async () => {
    // D0001 starts at ₹343; user sets target ₹150
    const saved = await upsertFavoriteAlert("usr_1", "alice@example.com", {
      dishId: "D0001",
      targetPrice: 150,
    });
    expect(saved.emailSent).toBe(false);
    expect(saved.alert.status).toBe("WATCHING");
    expect(saved.alert.currentPrice).toBe(343);

    // Drop to ₹200 -> still above ₹150, no email
    const drop1 = await updateDishPriceAndNotify("D0001", 200);
    expect(drop1.notifiedCount).toBe(0);
    expect(sentEmails).toHaveLength(0);

    // Drop to ₹150 -> meets target! Email sent!
    const drop2 = await updateDishPriceAndNotify("D0001", 150);
    expect(drop2.notifiedCount).toBe(1);
    expect(sentEmails).toEqual([
      { to: "alice@example.com", newPrice: 150, targetPrice: 150 },
    ]);

    const list = await listFavoriteAlerts("usr_1");
    expect(list).toHaveLength(1);
    expect(list[0].status).toBe("TARGET_REACHED");
    expect(list[0].currentPrice).toBe(150);

    // Subsequent drop doesn't duplicate email for same alert
    const drop3 = await updateDishPriceAndNotify("D0001", 140);
    expect(drop3.notifiedCount).toBe(0);

    // Per-user isolation & delete
    expect(await listFavoriteAlerts("usr_other")).toHaveLength(0);
    await removeFavoriteAlert("usr_1", "D0001");
    expect(await listFavoriteAlerts("usr_1")).toHaveLength(0);
  });
});
