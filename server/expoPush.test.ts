import { beforeEach, describe, expect, it, vi } from "vitest";

const { queryMock } = vi.hoisted(() => ({ queryMock: vi.fn() }));

vi.mock("./db", () => ({ query: queryMock }));

import { sendExpoPush } from "./expoPush";

describe("sendExpoPush recipient isolation", () => {
  beforeEach(() => {
    queryMock.mockReset();
    vi.unstubAllGlobals();
  });

  it("scopes a scheduled notification to its persisted delivery recipients", async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ token: "ExponentPushToken[parent-device]" }],
    });
    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ data: [{ status: "ok" }] }),
    });
    vi.stubGlobal("fetch", fetchMock);

    await sendExpoPush({
      tenantId: "11111111-1111-1111-1111-111111111111",
      branchId: "22222222-2222-2222-2222-222222222222",
      notificationId: "33333333-3333-3333-3333-333333333333",
      title: "School fees payment reminder",
      body: "Your invoice is due.",
    });

    const [sql, params] = queryMock.mock.calls[0];
    expect(sql).toContain("mobile_notification_deliveries");
    expect(sql).toContain("d.notification_id=$4");
    expect(params).toEqual([
      "11111111-1111-1111-1111-111111111111",
      "22222222-2222-2222-2222-222222222222",
      null,
      "33333333-3333-3333-3333-333333333333",
    ]);
    expect(fetchMock).toHaveBeenCalledOnce();
    const request = fetchMock.mock.calls[0][1] as RequestInit;
    expect(JSON.parse(String(request.body))).toEqual([
      expect.objectContaining({ to: "ExponentPushToken[parent-device]" }),
    ]);
  });
});
