import { createHash } from "node:crypto";
import { describe, expect, it } from "vitest";
import { buildSkillZip, renderSkillPage, skillSha256, SKILL_MCP_ENDPOINT, SKILL_VERSION } from "./skill-download";

describe("Classroom Desk Skill download", () => {
  it("builds the expected two-file package with a stable checksum", () => {
    const zip = buildSkillZip();
    expect(Array.from(zip.subarray(0, 2))).toEqual([0x50, 0x4b]);
    expect(createHash("sha256").update(zip).digest("hex")).toBe(skillSha256());
    expect(skillSha256()).toHaveLength(64);
    expect(SKILL_VERSION).toBe("1.0.0");
  });

  it("renders a truthful free Skill page and exact promotion cutoff", () => {
    const html = renderSkillPage({ total: 12, today: 2, month: 9 });
    expect(html).toContain("Your Classroom. Your AI Assistant.");
    expect(html).toContain("One Free Skill.");
    expect(html).toContain(SKILL_MCP_ENDPOINT);
    expect(html).toContain("2027-01-01T00:00:00+05:30");
    expect(html).toContain("permanently free");
    expect(html).toContain("OAuth");
    expect(html).toContain("12");
    expect(html).not.toContain("guaranteed");
  });
});

