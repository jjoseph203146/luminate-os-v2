import { describe, expect, it } from "vitest";
import { updateProjectSchema } from "./schemas";

const ID = "11111111-1111-4111-8111-111111111111";
const PROJECT = "44444444-4444-4444-8444-444444444444";

const base = {
  clientId: ID,
  projectId: PROJECT,
  name: "Acme site",
  contractStatus: "pending",
  status: "in_progress",
  launchedAt: "",
  lastDeployedAt: "",
  targetDate: "",
  buildValue: "",
  blockerNote: "",
  activityNote: "",
};

describe("updateProjectSchema", () => {
  it("accepts a complete in-progress edit and turns blanks into null", () => {
    const parsed = updateProjectSchema.parse(base);
    expect(parsed).toMatchObject({
      name: "Acme site",
      launchedAt: null,
      lastDeployedAt: null,
      targetDate: null,
      buildValue: null,
      blockerNote: null,
      activityNote: null,
    });
  });
  it("accepts launched / live with a launched date and a zero build value", () => {
    const parsed = updateProjectSchema.parse({ ...base, status: "launched", launchedAt: "2026-10-01", buildValue: "0" });
    expect(parsed.launchedAt).toBe("2026-10-01");
    expect(parsed.buildValue).toBe(0);
  });
  it("rejects a negative build value, an impossible date, and launched without a date", () => {
    expect(updateProjectSchema.safeParse({ ...base, buildValue: "-5" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ ...base, targetDate: "2026-13-01" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ ...base, status: "launched" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ ...base, status: "in_progress", launchedAt: "2026-10-01" }).success).toBe(false);
    expect(updateProjectSchema.safeParse({ ...base, contractStatus: "live" }).success).toBe(false);
  });
});
