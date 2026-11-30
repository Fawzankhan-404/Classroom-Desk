import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";
import { createV2CombinedServer } from "./server.js";
import type { V2Clients } from "./workflow.js";
import { registerMcpOnboarding } from "../saas/mcp-access.js";

describe("combined V1/V2 server pagination isolation", () => {
  it("exposes the complete production catalog without obsolete or duplicate tools", async () => {
    const classroom = {
      courses: {
        list: vi.fn(async () => ({ data: { courses: [] } })),
        courseWork: {
          list: vi.fn(async () => ({ data: { courseWork: [] } })),
          studentSubmissions: { list: vi.fn(async () => ({ data: { studentSubmissions: [] } })) },
        },
        announcements: { list: vi.fn(async () => ({ data: { announcements: [] } })) },
        courseWorkMaterials: { list: vi.fn(async () => ({ data: { courseWorkMaterial: [] } })) },
        topics: { list: vi.fn(async () => ({ data: { topic: [] } })) },
      },
    };
    const clients = { classroom, drive: {}, subject: "synthetic-subject" } as unknown as V2Clients;
    const server = await createV2CombinedServer(clients, {
      linkWebsiteAccount: vi.fn(async () => true),
      accountStatus: vi.fn(async () => ({ state: "ACTIVE", message: "Ready", activationUrl: "", billingUrl: "", settingsUrl: "", plan: null, expiresAt: null })),
      teacherAuthorizationUrl: "https://example.test/teacher",
      teacherWriteAuthorizationUrl: "https://example.test/teacher-write",
      teacherDraftWritesEnabled: false,
    });
    registerMcpOnboarding(server, async () => ({ allowed: true, reason: "active" }), "https://classroom.jarvis404.com");
    const client = new Client({ name: "combined-catalog-test", version: "1" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
      const { tools } = await client.listTools();
      const names = tools.map((tool) => tool.name).sort();
      expect(names).toEqual([
        "check_account_activation", "classroom_desk_help", "classroom_desk_status", "get_assignment_workspace",
        "get_course", "get_coursework", "link_website_account", "list_announcements", "list_course_materials",
        "list_courses", "list_coursework", "list_topics", "my_submissions", "prepare_teacher_attachment",
        "read_teacher_attachment", "recent_activity", "search_classroom", "student_classroom_overview",
        "teacher_classroom_courses", "teacher_course_roster", "teacher_coursework", "teacher_coursework_submissions",
        "upcoming_deadlines", "verify_assignment_submission",
      ]);
      expect(new Set(names).size).toBe(names.length);
      expect(names).not.toContain("get_activation_guidance");
      expect(names).not.toContain("save_assignment_pdf");
      expect(tools.find((tool) => tool.name === "link_website_account")?.annotations).toMatchObject({
        readOnlyHint: false,
        destructiveHint: false,
      });
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("serves an allowlisted student catalog and rejects teacher tools at the server", async () => {
    const courseworkList = vi.fn(async () => ({ data: { courseWork: [] } }));
    const classroom = {
      courses: {
        list: vi.fn(async () => ({ data: { courses: [] } })),
        courseWork: {
          list: courseworkList,
          studentSubmissions: { list: vi.fn(async () => ({ data: { studentSubmissions: [] } })) },
        },
        announcements: { list: vi.fn(async () => ({ data: { announcements: [] } })) },
        courseWorkMaterials: { list: vi.fn(async () => ({ data: { courseWorkMaterial: [] } })) },
        topics: { list: vi.fn(async () => ({ data: { topic: [] } })) },
      },
    };
    const clients = { classroom, drive: {}, subject: "synthetic-subject" } as unknown as V2Clients;
    const server = await createV2CombinedServer(clients, {
      catalogMode: "student",
      linkWebsiteAccount: vi.fn(async () => true),
      accountStatus: vi.fn(async () => ({ state: "ACTIVE", message: "Ready", activationUrl: "", billingUrl: "", settingsUrl: "", plan: null, expiresAt: null })),
      teacherDraftWritesEnabled: true,
    });
    registerMcpOnboarding(server, async () => ({ allowed: true, reason: "active" }), "https://classroom.jarvis404.com");
    const client = new Client({ name: "student-catalog-test", version: "1" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
      const { tools } = await client.listTools();
      const names = tools.map(tool => tool.name).sort();
      expect(names).toEqual([
        "check_account_activation", "classroom_desk_help", "classroom_desk_status", "get_assignment_workspace",
        "get_course", "get_coursework", "link_website_account", "list_announcements", "list_course_materials",
        "list_courses", "list_coursework", "list_topics", "my_submissions", "prepare_teacher_attachment",
        "read_teacher_attachment", "recent_activity", "search_classroom", "student_classroom_overview",
        "upcoming_deadlines", "verify_assignment_submission",
      ]);
      expect(names.some(name => name.startsWith("teacher_") || name.includes("draft"))).toBe(false);

      const denied = await client.callTool({ name: "teacher_coursework", arguments: { courseId: "synthetic-course" } });
      expect(denied.isError).toBe(true);
      expect(courseworkList).not.toHaveBeenCalled();
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("preserves full course pagination for the V2 student overview", async () => {
    const courseRequests: Array<string | undefined> = [];
    const classroom = {
      courses: {
        list: vi.fn(async (params: { pageToken?: string }) => {
          courseRequests.push(params.pageToken);
          return { data: params.pageToken === "page-2"
            ? { courses: [{ id: "course-2", name: "Second page course", courseState: "ACTIVE" }] }
            : { courses: [{ id: "course-1", name: "First page course", courseState: "ACTIVE" }], nextPageToken: "page-2" } };
        }),
        courseWork: {
          list: vi.fn(async () => ({ data: { courseWork: [] } })),
          studentSubmissions: { list: vi.fn(async () => ({ data: { studentSubmissions: [] } })) },
        },
        announcements: { list: vi.fn(async () => ({ data: { announcements: [] } })) },
        courseWorkMaterials: { list: vi.fn(async () => ({ data: { courseWorkMaterial: [] } })) },
        topics: { list: vi.fn(async () => ({ data: { topic: [] } })) },
      },
    };
    const clients = { classroom, drive: {}, subject: "synthetic-subject" } as unknown as V2Clients;
    const server = await createV2CombinedServer(clients);
    const client = new Client({ name: "combined-pagination-test", version: "1" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
      const result = await client.callTool({ name: "student_classroom_overview", arguments: { courseQuery: "Second page course" } });
      const overview = JSON.parse((result.content as Array<{ text: string }>)[0]!.text) as { courses: Array<{ id: string }> };

      expect(overview.courses).toMatchObject([{ id: "course-2", name: "Second page course", state: "ACTIVE" }]);
      expect(courseRequests).toEqual([undefined, "page-2"]);
      expect((clients as V2Clients & { publicPageLimit?: number }).publicPageLimit).toBeUndefined();
    } finally {
      await client.close();
      await server.close();
    }
  });

  it("keeps assignment-focused views from returning unrelated Classroom content", async () => {
    const classroom = {
      courses: {
        list: vi.fn(async () => ({ data: { courses: [{ id: "synthetic-course", name: "Synthetic course", courseState: "ACTIVE" }] } })),
        courseWork: {
          list: vi.fn(async () => ({ data: { courseWork: [{ id: "synthetic-work", title: "Past assignment", dueDate: { year: 2020, month: 1, day: 1 }, dueTime: { hours: 0, minutes: 0 } }] } })),
          studentSubmissions: { list: vi.fn(async () => ({ data: { studentSubmissions: [] } })) },
        },
        announcements: { list: vi.fn(async () => ({ data: { announcements: [{ id: "synthetic-announcement", text: "Unrelated announcement" }] } })) },
        courseWorkMaterials: { list: vi.fn(async () => ({ data: { courseWorkMaterial: [{ id: "synthetic-material", title: "Unrelated material", materials: [{ driveFile: { driveFile: { id: "synthetic-file", title: "Attachment metadata" } } }] }] } })) },
        topics: { list: vi.fn(async () => ({ data: { topic: [{ topicId: "synthetic-topic", name: "Unrelated topic" }] } })) },
      },
    };
    const clients = { classroom, drive: {}, subject: "synthetic-subject" } as unknown as V2Clients;
    const server = await createV2CombinedServer(clients);
    const client = new Client({ name: "assignment-focused-view-test", version: "1" });
    const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
    try {
      await Promise.all([server.connect(serverSide), client.connect(clientSide)]);
      const result = await client.callTool({ name: "student_classroom_overview", arguments: { view: "missing", limit: 1 } });
      const overview = JSON.parse((result.content as Array<{ text: string }>)[0]!.text);

      expect(overview.assignments).toHaveLength(1);
      expect(overview.announcements).toEqual([]);
      expect(overview.courseMaterials).toEqual([]);
      expect(overview.topics).toEqual([]);
      expect(overview.recentActivity).toEqual([]);
    } finally {
      await client.close();
      await server.close();
    }
  });
});
