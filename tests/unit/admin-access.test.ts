import { beforeEach, describe, expect, it, vi } from "vitest";
import { GET } from "@/app/api/admin/flags/route";
import { moderationService } from "@/services/moderationService";

vi.mock("@/lib/prisma", () => ({ prisma: {} }));

const getFlagQueue = vi.spyOn(moderationService, "getFlagQueue");

function flagQueueRequest(role: "ADMIN" | "STUDENT") {
  return new Request("http://localhost/api/admin/flags?type=comment", {
    headers: { "x-user-id": "test-user", "x-user-role": role }
  });
}

describe("GET /api/admin/flags", () => {
  beforeEach(() => {
    getFlagQueue.mockReset();
  });

  it("returns moderations info for admin", async () => {
    getFlagQueue.mockResolvedValue([]);

    const response = await GET(flagQueueRequest("ADMIN"));

    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({
      status: "success",
      data: []
    });
    expect(getFlagQueue).toHaveBeenCalledWith("comment");
  });

  it("decline student accessing moderations info", async () => {
    const response = await GET(flagQueueRequest("STUDENT"));

    expect(response.status).toBe(403);
    expect(await response.json()).toMatchObject({ status: "error" });
    expect(getFlagQueue).not.toHaveBeenCalled();
  });
});
