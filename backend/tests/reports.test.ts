import request from "supertest";

jest.mock("../src/lib/supabase", () => {
  const { createFakeDb } = require("./helpers/fakeSupabase");
  const fakeDb = createFakeDb();

  return {
    __fakeDb: fakeDb,
    supabaseAdmin: {
      from: fakeDb.from,
      auth: {
        getUser: async (token: string) => {
          const id = token.replace("access-", "");
          const user = fakeDb.store.get("users")?.find((u: any) => u.id === id);
          return user
            ? { data: { user: { id, email: user.email } }, error: null }
            : { data: { user: null }, error: { message: "invalid token" } };
        },
        admin: { signOut: jest.fn(async () => ({ error: null })) },
      },
    },
    supabaseAuth: { auth: { signInWithPassword: jest.fn() } },
  };
});

import { createApp } from "../src/app";
// eslint-disable-next-line @typescript-eslint/no-var-requires
const supabaseModule = require("../src/lib/supabase");
const fakeDb = supabaseModule.__fakeDb as ReturnType<typeof import("./helpers/fakeSupabase").createFakeDb>;

function makeUser(overrides: Partial<Record<string, unknown>> = {}) {
  const id = (overrides.id as string) ?? `user-${Math.random().toString(36).slice(2, 8)}`;
  const user = {
    id,
    email: `${id}@example.com`,
    role: "learner",
    is_active: true,
    last_name: "山田",
    first_name: "太郎",
    department: null,
    totp_enabled: false,
    ...overrides,
  };
  fakeDb.store.get("users")!.push(user);
  return user;
}

function authHeader(user: { id: string }) {
  return { Authorization: `Bearer access-${user.id}` };
}

function makeCourseRow(overrides: Partial<Record<string, unknown>> = {}) {
  const id = (overrides.id as string) ?? `course-${Math.random().toString(36).slice(2, 8)}`;
  const course = {
    id,
    title: "レポート対象コース",
    is_published: true,
    is_mandatory: false,
    level: "beginner",
    created_at: new Date().toISOString(),
    ...overrides,
  };
  fakeDb.store.get("courses")!.push(course);
  return course;
}

function makeEnrollment(user: { id: string }, course: { id: string }, status: string, progressRate: number) {
  const enrollment = {
    id: `enr-${Math.random().toString(36).slice(2, 8)}`,
    user_id: user.id,
    course_id: course.id,
    status,
    progress_rate: progressRate,
  };
  fakeDb.store.get("enrollments")!.push(enrollment);
  return enrollment;
}

beforeEach(() => {
  for (const t of ["users", "courses", "enrollments"]) {
    fakeDb.store.set(t, []);
  }
});

describe("GET /v1/reports/users", () => {
  it("rejects unauthenticated requests", async () => {
    const res = await request(createApp()).get("/v1/reports/users");
    expect(res.status).toBe(401);
  });

  it("forbids learners", async () => {
    const learner = makeUser({ role: "learner" });
    const res = await request(createApp()).get("/v1/reports/users").set(authHeader(learner));
    expect(res.status).toBe(403);
  });

  it("aggregates course count, completed count, and average progress per user", async () => {
    const admin = makeUser({ role: "admin", last_name: "管理", first_name: "太郎" });
    const learner = makeUser({ role: "learner", last_name: "鈴木", first_name: "花子", department: "営業部" });
    const idle = makeUser({ role: "learner", last_name: "田中", first_name: "次郎" });

    const courseA = makeCourseRow({});
    const courseB = makeCourseRow({});
    makeEnrollment(learner, courseA, "completed", 100);
    makeEnrollment(learner, courseB, "in_progress", 50);

    const res = await request(createApp()).get("/v1/reports/users").set(authHeader(admin));
    expect(res.status).toBe(200);

    const learnerRow = res.body.users.find((u: any) => u.userId === learner.id);
    expect(learnerRow).toMatchObject({ courseCount: 2, completedCount: 1, averageProgressRate: 75, department: "営業部" });

    const idleRow = res.body.users.find((u: any) => u.userId === idle.id);
    expect(idleRow).toMatchObject({ courseCount: 0, completedCount: 0, averageProgressRate: 0 });
  });
});

describe("GET /v1/reports/courses", () => {
  it("aggregates enrollment count, completion rate, and average progress per course", async () => {
    const admin = makeUser({ role: "admin" });
    const learner1 = makeUser({ role: "learner" });
    const learner2 = makeUser({ role: "learner" });

    const courseA = makeCourseRow({ title: "コースA" });
    const courseB = makeCourseRow({ title: "コースB" });
    makeEnrollment(learner1, courseA, "completed", 100);
    makeEnrollment(learner2, courseA, "in_progress", 40);
    // courseBは受講者なし

    const res = await request(createApp()).get("/v1/reports/courses").set(authHeader(admin));
    expect(res.status).toBe(200);

    const rowA = res.body.courses.find((c: any) => c.courseId === courseA.id);
    expect(rowA).toMatchObject({ enrolledCount: 2, completedCount: 1, completionRate: 50, averageProgressRate: 70 });

    const rowB = res.body.courses.find((c: any) => c.courseId === courseB.id);
    expect(rowB).toMatchObject({ enrolledCount: 0, completedCount: 0, completionRate: 0, averageProgressRate: 0 });
  });
});

describe("CSV endpoints", () => {
  it("returns a BOM-prefixed CSV for the user report", async () => {
    const admin = makeUser({ role: "admin" });
    const learner = makeUser({ role: "learner", last_name: "鈴木", first_name: "花子" });
    const course = makeCourseRow({});
    makeEnrollment(learner, course, "completed", 100);

    const res = await request(createApp()).get("/v1/reports/users/csv").set(authHeader(admin));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    const text = res.text;
    expect(text.charCodeAt(0)).toBe(0xfeff);
    expect(text).toContain("氏名,部署,受講コース数,修了数,平均進捗率(%)");
    expect(text).toContain("鈴木 花子");
  });

  it("returns a BOM-prefixed CSV for the course report", async () => {
    const admin = makeUser({ role: "admin" });
    makeCourseRow({ title: "CSV対象コース" });

    const res = await request(createApp()).get("/v1/reports/courses/csv").set(authHeader(admin));
    expect(res.status).toBe(200);
    expect(res.headers["content-type"]).toContain("text/csv");
    expect(res.text).toContain("コース名,受講者数,修了者数,修了率(%),平均進捗率(%)");
    expect(res.text).toContain("CSV対象コース");
  });

  it("forbids learners from downloading CSV reports", async () => {
    const learner = makeUser({ role: "learner" });
    const res = await request(createApp()).get("/v1/reports/users/csv").set(authHeader(learner));
    expect(res.status).toBe(403);
  });
});

// ---------------------------------------------------------------------------
// 進捗詳細レポート(研修生別の詳細 / コース別の受講者一覧)
// ---------------------------------------------------------------------------
describe("progress detail reports", () => {
  const DETAIL_TABLES = ["users", "courses", "enrollments", "chapters", "lessons", "lesson_progress", "quizzes", "quiz_attempts", "groups", "group_members"];

  function rows(table: string) {
    if (!fakeDb.store.has(table)) fakeDb.store.set(table, []);
    return fakeDb.store.get(table)!;
  }

  function daysFromToday(offset: number): string {
    const d = new Date(Date.now() + 9 * 60 * 60 * 1000 + offset * 24 * 60 * 60 * 1000);
    return d.toISOString().slice(0, 10);
  }

  function makeEnrollmentFull(
    user: { id: string },
    course: { id: string },
    status: string,
    progressRate: number,
    extra: Record<string, unknown> = {},
  ) {
    const enrollment = {
      id: `enr-${Math.random().toString(36).slice(2, 8)}`,
      user_id: user.id,
      course_id: course.id,
      status,
      progress_rate: progressRate,
      started_at: "2026-12-01T00:00:00.000Z",
      completed_at: null,
      due_date: null,
      ...extra,
    };
    rows("enrollments").push(enrollment);
    return enrollment;
  }

  beforeEach(() => {
    for (const t of DETAIL_TABLES) fakeDb.store.set(t, []);
  });

  describe("GET /v1/reports/users/:id", () => {
    it("rejects unauthenticated requests and forbids learners", async () => {
      const learner = makeUser({ role: "learner" });
      expect((await request(createApp()).get(`/v1/reports/users/${learner.id}`)).status).toBe(401);
      expect((await request(createApp()).get(`/v1/reports/users/${learner.id}`).set(authHeader(learner))).status).toBe(403);
    });

    it("returns 404 for an unknown user", async () => {
      const admin = makeUser({ role: "admin" });
      const res = await request(createApp()).get("/v1/reports/users/no-such-user").set(authHeader(admin));
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("user_not_found");
    });

    it("returns an empty course list for a user with no enrollments", async () => {
      const admin = makeUser({ role: "admin" });
      const learner = makeUser({ role: "learner", last_name: "鈴木", first_name: "花子", department: "営業部" });

      const res = await request(createApp()).get(`/v1/reports/users/${learner.id}`).set(authHeader(admin));

      expect(res.status).toBe(200);
      expect(res.body.report.user).toMatchObject({ lastName: "鈴木", firstName: "花子", department: "営業部" });
      expect(res.body.report.summary).toEqual({ courseCount: 0, completedCount: 0, averageProgressRate: 0 });
      expect(res.body.report.courses).toEqual([]);
    });

    it("lists each course with its status, lesson completion and quiz results", async () => {
      const admin = makeUser({ role: "admin" });
      const learner = makeUser({ role: "learner" });
      const course = makeCourseRow({ title: "LPIC合格の土台" });
      const chapter1 = { id: "ch-1", course_id: course.id, title: "第1章", display_order: 0 };
      const chapter2 = { id: "ch-2", course_id: course.id, title: "第2章", display_order: 1 };
      rows("chapters").push(chapter2, chapter1);
      rows("lessons").push(
        { id: "l-2", chapter_id: chapter2.id, title: "コマンドの基本", content_type: "video", display_order: 0 },
        { id: "l-1", chapter_id: chapter1.id, title: "2大派閥の対比学習法", content_type: "video", display_order: 0 },
      );
      const enrollment = makeEnrollmentFull(learner, course, "in_progress", 50, { due_date: daysFromToday(10) });
      rows("lesson_progress").push({
        id: "p-1",
        enrollment_id: enrollment.id,
        lesson_id: "l-1",
        is_completed: true,
        progress_percent: 100,
      });
      rows("lesson_progress").push({
        id: "p-2",
        enrollment_id: enrollment.id,
        lesson_id: "l-2",
        is_completed: false,
        progress_percent: 40,
      });
      rows("quizzes").push(
        { id: "q-ch1", course_id: course.id, chapter_id: chapter1.id, quiz_type: "chapter", title: "第1章 小テスト" },
        { id: "q-ch2", course_id: course.id, chapter_id: chapter2.id, quiz_type: "chapter", title: "第2章 小テスト" },
        { id: "q-final", course_id: course.id, chapter_id: null, quiz_type: "course", title: "修了テスト" },
      );
      rows("quiz_attempts").push(
        { id: "a-1", enrollment_id: enrollment.id, quiz_id: "q-ch1", score: 40, is_passed: false },
        { id: "a-2", enrollment_id: enrollment.id, quiz_id: "q-ch1", score: 90, is_passed: true },
      );

      const res = await request(createApp()).get(`/v1/reports/users/${learner.id}`).set(authHeader(admin));

      expect(res.status).toBe(200);
      const detail = res.body.report.courses[0];
      expect(detail).toMatchObject({ title: "LPIC合格の土台", status: "in_progress", displayStatus: "in_progress", progressRate: 50 });
      // 章の並び順(display_order)どおりに並ぶ
      expect(detail.lessons.map((l: any) => [l.chapterTitle, l.title, l.isCompleted, l.progressPercent])).toEqual([
        ["第1章", "2大派閥の対比学習法", true, 100],
        ["第2章", "コマンドの基本", false, 40],
      ]);
      // 章テスト(章の順) → 修了テスト の順。合格が1件でもあれば「合格」、最高点を返す
      expect(detail.quizzes.map((q: any) => [q.title, q.result, q.bestScore, q.attemptCount])).toEqual([
        ["第1章 小テスト", "passed", 90, 2],
        ["第2章 小テスト", "not_attempted", null, 0],
        ["修了テスト", "not_attempted", null, 0],
      ]);
      expect(res.body.report.summary).toEqual({ courseCount: 1, completedCount: 0, averageProgressRate: 50 });
    });

    it("marks a failed quiz when attempts exist but none passed", async () => {
      const admin = makeUser({ role: "admin" });
      const learner = makeUser({ role: "learner" });
      const course = makeCourseRow({});
      const enrollment = makeEnrollmentFull(learner, course, "in_progress", 10);
      rows("quizzes").push({ id: "q-final", course_id: course.id, chapter_id: null, quiz_type: "course", title: "修了テスト" });
      rows("quiz_attempts").push({ id: "a-1", enrollment_id: enrollment.id, quiz_id: "q-final", score: 30, is_passed: false });

      const res = await request(createApp()).get(`/v1/reports/users/${learner.id}`).set(authHeader(admin));

      expect(res.body.report.courses[0].quizzes[0]).toMatchObject({ result: "failed", bestScore: 30, attemptCount: 1 });
    });

    it("does not mix in another user's enrollments or progress", async () => {
      const admin = makeUser({ role: "admin" });
      const me = makeUser({ role: "learner" });
      const other = makeUser({ role: "learner" });
      const course = makeCourseRow({});
      makeEnrollmentFull(me, course, "enrolled", 0);
      makeEnrollmentFull(other, course, "completed", 100);

      const res = await request(createApp()).get(`/v1/reports/users/${me.id}`).set(authHeader(admin));

      expect(res.body.report.courses).toHaveLength(1);
      expect(res.body.report.courses[0].displayStatus).toBe("not_started");
      expect(res.body.report.summary.completedCount).toBe(0);
    });
  });

  describe("display status", () => {
    it("derives not_started / in_progress / completed / overdue from status and due date", async () => {
      const admin = makeUser({ role: "admin" });
      const learner = makeUser({ role: "learner" });
      const c1 = makeCourseRow({ title: "未開始" });
      const c2 = makeCourseRow({ title: "受講中" });
      const c3 = makeCourseRow({ title: "修了(期限超過でも修了)" });
      const c4 = makeCourseRow({ title: "期限切れ" });
      const c5 = makeCourseRow({ title: "期限が今日" });
      makeEnrollmentFull(learner, c1, "enrolled", 0, { due_date: daysFromToday(5) });
      makeEnrollmentFull(learner, c2, "in_progress", 30, { due_date: daysFromToday(5) });
      makeEnrollmentFull(learner, c3, "completed", 100, { due_date: daysFromToday(-5) });
      makeEnrollmentFull(learner, c4, "in_progress", 20, { due_date: daysFromToday(-1) });
      makeEnrollmentFull(learner, c5, "in_progress", 20, { due_date: daysFromToday(0) });

      const res = await request(createApp()).get(`/v1/reports/users/${learner.id}`).set(authHeader(admin));

      const byTitle = Object.fromEntries(res.body.report.courses.map((c: any) => [c.title, c.displayStatus]));
      expect(byTitle).toEqual({
        未開始: "not_started",
        受講中: "in_progress",
        "修了(期限超過でも修了)": "completed",
        期限切れ: "overdue",
        期限が今日: "in_progress",
      });
      // 並び順: 期限切れ → 未開始 → 受講中 → 修了
      expect(res.body.report.courses.map((c: any) => c.displayStatus)).toEqual([
        "overdue",
        "not_started",
        "in_progress",
        "in_progress",
        "completed",
      ]);
    });

    it("keeps the stored status untouched while reporting overdue", async () => {
      const admin = makeUser({ role: "admin" });
      const learner = makeUser({ role: "learner" });
      const course = makeCourseRow({});
      makeEnrollmentFull(learner, course, "in_progress", 20, { due_date: daysFromToday(-3) });

      const res = await request(createApp()).get(`/v1/reports/users/${learner.id}`).set(authHeader(admin));

      expect(res.body.report.courses[0]).toMatchObject({ status: "in_progress", displayStatus: "overdue" });
      expect(rows("enrollments")[0].status).toBe("in_progress");
    });
  });

  describe("GET /v1/reports/courses/:id", () => {
    it("forbids learners and returns 404 for an unknown course", async () => {
      const learner = makeUser({ role: "learner" });
      const admin = makeUser({ role: "admin" });
      expect((await request(createApp()).get("/v1/reports/courses/x").set(authHeader(learner))).status).toBe(403);
      const res = await request(createApp()).get("/v1/reports/courses/no-such-course").set(authHeader(admin));
      expect(res.status).toBe(404);
      expect(res.body.error.code).toBe("course_not_found");
    });

    it("lists learners worst-first with a summary", async () => {
      const admin = makeUser({ role: "admin" });
      const course = makeCourseRow({ title: "LPIC合格の土台" });
      const done = makeUser({ role: "learner", last_name: "佐藤", first_name: "花子", department: "総務部" });
      const mid = makeUser({ role: "learner", last_name: "山田", first_name: "太郎", department: "営業部" });
      const late = makeUser({ role: "learner", last_name: "鈴木", first_name: "一郎" });
      const fresh = makeUser({ role: "learner", last_name: "高橋", first_name: "次郎" });
      makeEnrollmentFull(done, course, "completed", 100, { completed_at: "2026-12-10T00:00:00.000Z" });
      makeEnrollmentFull(mid, course, "in_progress", 60, { due_date: daysFromToday(10) });
      makeEnrollmentFull(late, course, "in_progress", 25, { due_date: daysFromToday(-2) });
      makeEnrollmentFull(fresh, course, "enrolled", 0, { due_date: daysFromToday(10) });
      // 別コースの受講は混ざらない
      makeEnrollmentFull(mid, makeCourseRow({ title: "別コース" }), "completed", 100);

      const res = await request(createApp()).get(`/v1/reports/courses/${course.id}`).set(authHeader(admin));

      expect(res.status).toBe(200);
      expect(res.body.report.course).toEqual({ courseId: course.id, title: "LPIC合格の土台" });
      expect(res.body.report.learners.map((l: any) => [l.lastName, l.displayStatus, l.progressRate])).toEqual([
        ["鈴木", "overdue", 25],
        ["高橋", "not_started", 0],
        ["山田", "in_progress", 60],
        ["佐藤", "completed", 100],
      ]);
      expect(res.body.report.summary).toEqual({ enrolledCount: 4, completedCount: 1, averageProgressRate: 46.25 });
    });

    it("filters by group and returns 404 for an unknown group", async () => {
      const admin = makeUser({ role: "admin" });
      const course = makeCourseRow({});
      const inGroup = makeUser({ role: "learner", last_name: "山田" });
      const outside = makeUser({ role: "learner", last_name: "佐藤" });
      makeEnrollmentFull(inGroup, course, "in_progress", 50);
      makeEnrollmentFull(outside, course, "in_progress", 90);
      rows("groups").push({ id: "grp-1", name: "営業チーム" });
      rows("group_members").push({ id: "gm-1", group_id: "grp-1", user_id: inGroup.id });

      const filtered = await request(createApp()).get(`/v1/reports/courses/${course.id}?groupId=grp-1`).set(authHeader(admin));
      expect(filtered.status).toBe(200);
      expect(filtered.body.report.learners.map((l: any) => l.lastName)).toEqual(["山田"]);
      expect(filtered.body.report.summary).toEqual({ enrolledCount: 1, completedCount: 0, averageProgressRate: 50 });

      const missing = await request(createApp()).get(`/v1/reports/courses/${course.id}?groupId=nope`).set(authHeader(admin));
      expect(missing.status).toBe(404);
      expect(missing.body.error.code).toBe("group_not_found");
    });
  });

  describe("GET /v1/reports/courses/:id/csv", () => {
    it("returns a BOM-prefixed CSV with Japanese status labels and dates", async () => {
      const admin = makeUser({ role: "admin" });
      const course = makeCourseRow({});
      const learner = makeUser({ role: "learner", last_name: "鈴木", first_name: "一郎", department: "開発部" });
      makeEnrollmentFull(learner, course, "in_progress", 25, { started_at: "2026-11-05T09:00:00.000Z", due_date: daysFromToday(-2) });
      const done = makeUser({ role: "learner", last_name: "佐藤", first_name: "花子" });
      makeEnrollmentFull(done, course, "completed", 100, { completed_at: "2026-12-10T08:00:00.000Z" });

      const res = await request(createApp()).get(`/v1/reports/courses/${course.id}/csv`).set(authHeader(admin));

      expect(res.status).toBe(200);
      expect(res.headers["content-type"]).toContain("text/csv");
      expect(res.text.charCodeAt(0)).toBe(0xfeff);
      expect(res.text).toContain("氏名,部署,状態,進捗率(%),開始日,期限日,修了日");
      expect(res.text).toContain(`鈴木 一郎,開発部,期限切れ,25,2026-11-05,${daysFromToday(-2)},`);
      expect(res.text).toContain("佐藤 花子,,修了,100,2026-12-01,,2026-12-10");
    });

    it("forbids learners", async () => {
      const learner = makeUser({ role: "learner" });
      const res = await request(createApp()).get("/v1/reports/courses/x/csv").set(authHeader(learner));
      expect(res.status).toBe(403);
    });
  });

  it("does not break the existing fixed paths (users/csv, courses/csv)", async () => {
    const admin = makeUser({ role: "admin" });
    expect((await request(createApp()).get("/v1/reports/users/csv").set(authHeader(admin))).status).toBe(200);
    expect((await request(createApp()).get("/v1/reports/courses/csv").set(authHeader(admin))).status).toBe(200);
  });
});
