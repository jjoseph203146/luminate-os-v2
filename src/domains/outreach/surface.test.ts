import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : path.endsWith(".tsx") || path.endsWith(".ts") ? [path] : [];
  });
}

describe("outreach surface", () => {
  it("keeps raw colours out of the new page and charts", () => {
    const paths = [...files("src/ui/charts"), ...files("src/app/(internal)/outreach")];
    const offences = paths.flatMap((path) => {
      const text = readFileSync(path, "utf8");
      return /#[0-9a-fA-F]{3,8}\b|rgb\(/.test(text) ? [path] : [];
    });
    expect(offences).toEqual([]);
  });

  it("adds one Outreach sidebar item and leaves the phone destinations at five", () => {
    const ops = readFileSync("src/ui/shell/OpsLinks.tsx", "utf8");
    const destinations = readFileSync("src/ui/shell/destinations.ts", "utf8");
    expect(ops.match(/label: "Outreach"/g)).toHaveLength(1);
    expect(destinations.match(/href: "\//g)).toHaveLength(5);
    expect(destinations).not.toMatch(/\/outreach/);
  });
});
