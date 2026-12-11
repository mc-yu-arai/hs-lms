import { supabaseAdmin } from "../lib/supabase";

export interface UserProgressReportRow {
  userId: string;
  lastName: string;
  firstName: string;
  department: string | null;
  courseCount: number;
  completedCount: number;
  averageProgressRate: number;
}

export interface CourseReportRow {
  courseId: string;
  title: string;
  enrolledCount: number;
  completedCount: number;
  completionRate: number;
  averageProgressRate: number;
}

function average(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return Math.round((sum / values.length) * 100) / 100;
}

export async function getUserProgressReport(): Promise<UserProgressReportRow[]> {
  const [{ data: users, error: userError }, { data: enrollments, error: enrollError }] = await Promise.all([
    supabaseAdmin.from("users").select("*"),
    supabaseAdmin.from("enrollments").select("*"),
  ]);
  if (userError) throw userError;
  if (enrollError) throw enrollError;

  return (users ?? []).map((user) => {
    const own = (enrollments ?? []).filter((e) => e.user_id === user.id);
    return {
      userId: user.id,
      lastName: user.last_name,
      firstName: user.first_name,
      department: user.department,
      courseCount: own.length,
      completedCount: own.filter((e) => e.status === "completed").length,
      averageProgressRate: average(own.map((e) => Number(e.progress_rate))),
    };
  });
}

export interface GroupMemberReportRow {
  userId: string;
  lastName: string;
  firstName: string;
  department: string | null;
  courseCount: number;
  completedCount: number;
  averageProgressRate: number;
}

export interface GroupProgressReport {
  groupId: string;
  groupName: string;
  members: GroupMemberReportRow[];
  memberCount: number;
  averageCompletionRate: number;
}

export async function getGroupProgressReport(groupId: string): Promise<GroupProgressReport | null> {
  const { data: group, error: groupError } = await supabaseAdmin.from("groups").select("*").eq("id", groupId).maybeSingle();
  if (groupError) throw groupError;
  if (!group) return null;

  const { data: memberRows, error: memberError } = await supabaseAdmin
    .from("group_members")
    .select("*")
    .eq("group_id", groupId);
  if (memberError) throw memberError;

  const userIds = [...new Set((memberRows ?? []).map((m) => m.user_id as string))];
  if (userIds.length === 0) {
    return { groupId: group.id, groupName: group.name, members: [], memberCount: 0, averageCompletionRate: 0 };
  }

  const [{ data: users, error: userError }, { data: enrollments, error: enrollError }] = await Promise.all([
    supabaseAdmin.from("users").select("*").in("id", userIds),
    supabaseAdmin.from("enrollments").select("*").in("user_id", userIds),
  ]);
  if (userError) throw userError;
  if (enrollError) throw enrollError;

  const members: GroupMemberReportRow[] = (users ?? []).map((user) => {
    const own = (enrollments ?? []).filter((e) => e.user_id === user.id);
    return {
      userId: user.id,
      lastName: user.last_name,
      firstName: user.first_name,
      department: user.department,
      courseCount: own.length,
      completedCount: own.filter((e) => e.status === "completed").length,
      averageProgressRate: average(own.map((e) => Number(e.progress_rate))),
    };
  });

  const completionRates = members.map((m) => (m.courseCount > 0 ? (m.completedCount / m.courseCount) * 100 : 0));

  return {
    groupId: group.id,
    groupName: group.name,
    members,
    memberCount: members.length,
    averageCompletionRate: average(completionRates),
  };
}

export async function getCourseReport(): Promise<CourseReportRow[]> {
  const [{ data: courses, error: courseError }, { data: enrollments, error: enrollError }] = await Promise.all([
    supabaseAdmin.from("courses").select("*"),
    supabaseAdmin.from("enrollments").select("*"),
  ]);
  if (courseError) throw courseError;
  if (enrollError) throw enrollError;

  return (courses ?? []).map((course) => {
    const own = (enrollments ?? []).filter((e) => e.course_id === course.id);
    const completedCount = own.filter((e) => e.status === "completed").length;
    return {
      courseId: course.id,
      title: course.title,
      enrolledCount: own.length,
      completedCount,
      completionRate: own.length > 0 ? Math.round((completedCount / own.length) * 10000) / 100 : 0,
      averageProgressRate: average(own.map((e) => Number(e.progress_rate))),
    };
  });
}

// ---------------------------------------------------------------------------
// 管理者向けの進捗詳細レポート(研修生別の詳細 / コース別の受講者一覧)
// ---------------------------------------------------------------------------

// 画面に表示する受講状態。DBのenrollments.status(enrolled/in_progress/completed/expired)に加えて、
// 期限日を過ぎて未修了のものを「overdue(期限切れ)」として扱う。DBの値自体は書き換えない
export type DisplayStatus = "not_started" | "in_progress" | "completed" | "overdue";

// 期限日(DATE型, "YYYY-MM-DD")は日本時間の日付として扱う。サーバーはUTCで動くため、
// 日本時間の「今日」を求めて文字列のまま比較する(当日中は期限切れにしない)
function todayInJapan(now: Date): string {
  return new Date(now.getTime() + 9 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

export function toDisplayStatus(status: string, dueDate: string | null, now: Date = new Date()): DisplayStatus {
  if (status === "completed") return "completed";
  if (status === "expired") return "overdue";
  if (dueDate && dueDate.slice(0, 10) < todayInJapan(now)) return "overdue";
  if (status === "enrolled") return "not_started";
  return "in_progress";
}

// 一覧の並び順(遅れている人が上): 期限切れ → 未開始 → 受講中 → 修了
const DISPLAY_STATUS_ORDER: Record<DisplayStatus, number> = {
  overdue: 0,
  not_started: 1,
  in_progress: 2,
  completed: 3,
};

export interface LessonProgressDetail {
  lessonId: string;
  chapterTitle: string;
  title: string;
  contentType: string;
  isCompleted: boolean;
  progressPercent: number;
}

export type QuizResult = "passed" | "failed" | "not_attempted";

export interface QuizProgressDetail {
  quizId: string;
  title: string;
  quizType: "chapter" | "course";
  chapterTitle: string | null;
  result: QuizResult;
  bestScore: number | null;
  attemptCount: number;
}

export interface UserCourseProgressDetail {
  enrollmentId: string;
  courseId: string;
  title: string;
  status: string;
  displayStatus: DisplayStatus;
  progressRate: number;
  startedAt: string | null;
  completedAt: string | null;
  dueDate: string | null;
  lessons: LessonProgressDetail[];
  quizzes: QuizProgressDetail[];
}

export interface UserProgressDetailReport {
  user: { userId: string; lastName: string; firstName: string; department: string | null };
  summary: { courseCount: number; completedCount: number; averageProgressRate: number };
  courses: UserCourseProgressDetail[];
}

export async function getUserProgressDetail(userId: string, now: Date = new Date()): Promise<UserProgressDetailReport | null> {
  const { data: user, error: userError } = await supabaseAdmin.from("users").select("*").eq("id", userId).maybeSingle();
  if (userError) throw userError;
  if (!user) return null;

  const { data: enrollmentRows, error: enrollError } = await supabaseAdmin.from("enrollments").select("*").eq("user_id", userId);
  if (enrollError) throw enrollError;
  const enrollments = enrollmentRows ?? [];

  const header = {
    userId: user.id as string,
    lastName: user.last_name as string,
    firstName: user.first_name as string,
    department: (user.department ?? null) as string | null,
  };

  if (enrollments.length === 0) {
    return { user: header, summary: { courseCount: 0, completedCount: 0, averageProgressRate: 0 }, courses: [] };
  }

  const courseIds = enrollments.map((e) => e.course_id as string);
  const enrollmentIds = enrollments.map((e) => e.id as string);

  const [courseRes, chapterRes, progressRes, quizRes, attemptRes] = await Promise.all([
    supabaseAdmin.from("courses").select("*").in("id", courseIds),
    supabaseAdmin.from("chapters").select("*").in("course_id", courseIds),
    supabaseAdmin.from("lesson_progress").select("*").in("enrollment_id", enrollmentIds),
    supabaseAdmin.from("quizzes").select("*").in("course_id", courseIds),
    supabaseAdmin.from("quiz_attempts").select("*").in("enrollment_id", enrollmentIds),
  ]);
  for (const res of [courseRes, chapterRes, progressRes, quizRes, attemptRes]) {
    if (res.error) throw res.error;
  }
  const courses = courseRes.data ?? [];
  const chapters = chapterRes.data ?? [];
  const progressRows = progressRes.data ?? [];
  const quizzes = quizRes.data ?? [];
  const attempts = attemptRes.data ?? [];

  const chapterIds = chapters.map((c) => c.id as string);
  let lessons: Array<Record<string, any>> = [];
  if (chapterIds.length > 0) {
    const { data, error } = await supabaseAdmin.from("lessons").select("*").in("chapter_id", chapterIds);
    if (error) throw error;
    lessons = data ?? [];
  }

  const byDisplayOrder = (a: Record<string, any>, b: Record<string, any>) => (a.display_order ?? 0) - (b.display_order ?? 0);

  const details: UserCourseProgressDetail[] = enrollments.map((enrollment) => {
    const course = courses.find((c) => c.id === enrollment.course_id);
    const courseChapters = chapters.filter((c) => c.course_id === enrollment.course_id).sort(byDisplayOrder);

    const lessonDetails: LessonProgressDetail[] = courseChapters.flatMap((chapter) =>
      lessons
        .filter((l) => l.chapter_id === chapter.id)
        .sort(byDisplayOrder)
        .map((lesson) => {
          const progress = progressRows.find((p) => p.enrollment_id === enrollment.id && p.lesson_id === lesson.id);
          return {
            lessonId: lesson.id as string,
            chapterTitle: chapter.title as string,
            title: lesson.title as string,
            contentType: lesson.content_type as string,
            isCompleted: progress?.is_completed === true,
            progressPercent: Number(progress?.progress_percent ?? 0),
          };
        }),
    );

    // 章テストは章の並び順、コース修了テストは最後に並べる
    const courseQuizzes = quizzes.filter((q) => q.course_id === enrollment.course_id);
    const chapterQuizzes = courseChapters
      .map((chapter) => courseQuizzes.find((q) => q.quiz_type === "chapter" && q.chapter_id === chapter.id))
      .filter((q): q is Record<string, any> => !!q);
    const finalQuiz = courseQuizzes.find((q) => q.quiz_type !== "chapter");

    const quizDetails: QuizProgressDetail[] = [...chapterQuizzes, ...(finalQuiz ? [finalQuiz] : [])].map((quiz) => {
      const own = attempts.filter((a) => a.enrollment_id === enrollment.id && a.quiz_id === quiz.id);
      const result: QuizResult = own.some((a) => a.is_passed) ? "passed" : own.length > 0 ? "failed" : "not_attempted";
      return {
        quizId: quiz.id as string,
        title: quiz.title as string,
        quizType: quiz.quiz_type === "chapter" ? "chapter" : "course",
        chapterTitle:
          quiz.quiz_type === "chapter" ? ((courseChapters.find((c) => c.id === quiz.chapter_id)?.title ?? null) as string | null) : null,
        result,
        bestScore: own.length > 0 ? Math.max(...own.map((a) => Number(a.score))) : null,
        attemptCount: own.length,
      };
    });

    return {
      enrollmentId: enrollment.id as string,
      courseId: enrollment.course_id as string,
      title: (course?.title ?? "(削除されたコース)") as string,
      status: enrollment.status as string,
      displayStatus: toDisplayStatus(enrollment.status, enrollment.due_date ?? null, now),
      progressRate: Number(enrollment.progress_rate ?? 0),
      startedAt: enrollment.started_at ?? null,
      completedAt: enrollment.completed_at ?? null,
      dueDate: enrollment.due_date ?? null,
      lessons: lessonDetails,
      quizzes: quizDetails,
    };
  });

  details.sort(
    (a, b) => DISPLAY_STATUS_ORDER[a.displayStatus] - DISPLAY_STATUS_ORDER[b.displayStatus] || a.title.localeCompare(b.title, "ja"),
  );

  return {
    user: header,
    summary: {
      courseCount: details.length,
      completedCount: details.filter((d) => d.displayStatus === "completed").length,
      averageProgressRate: average(details.map((d) => d.progressRate)),
    },
    courses: details,
  };
}

export interface CourseLearnerRow {
  userId: string;
  lastName: string;
  firstName: string;
  department: string | null;
  enrollmentId: string;
  status: string;
  displayStatus: DisplayStatus;
  progressRate: number;
  startedAt: string | null;
  completedAt: string | null;
  dueDate: string | null;
}

export interface CourseLearnersReport {
  course: { courseId: string; title: string };
  summary: { enrolledCount: number; completedCount: number; averageProgressRate: number };
  learners: CourseLearnerRow[];
}

export async function groupExists(groupId: string): Promise<boolean> {
  const { data, error } = await supabaseAdmin.from("groups").select("id").eq("id", groupId).maybeSingle();
  if (error) throw error;
  return !!data;
}

// groupIdを指定すると、そのグループのメンバーの受講記録だけに絞り込む(サマリーも絞り込み後の値)
export async function getCourseLearnersReport(
  courseId: string,
  groupId?: string,
  now: Date = new Date(),
): Promise<CourseLearnersReport | null> {
  const { data: course, error: courseError } = await supabaseAdmin.from("courses").select("*").eq("id", courseId).maybeSingle();
  if (courseError) throw courseError;
  if (!course) return null;

  const { data: enrollmentRows, error: enrollError } = await supabaseAdmin.from("enrollments").select("*").eq("course_id", courseId);
  if (enrollError) throw enrollError;
  let enrollments = enrollmentRows ?? [];

  if (groupId) {
    const { data: memberRows, error: memberError } = await supabaseAdmin.from("group_members").select("*").eq("group_id", groupId);
    if (memberError) throw memberError;
    const memberIds = new Set((memberRows ?? []).map((m) => m.user_id as string));
    enrollments = enrollments.filter((e) => memberIds.has(e.user_id as string));
  }

  let users: Array<Record<string, any>> = [];
  if (enrollments.length > 0) {
    const { data, error } = await supabaseAdmin
      .from("users")
      .select("*")
      .in("id", enrollments.map((e) => e.user_id as string));
    if (error) throw error;
    users = data ?? [];
  }

  const learners: CourseLearnerRow[] = enrollments.map((enrollment) => {
    const user = users.find((u) => u.id === enrollment.user_id);
    return {
      userId: enrollment.user_id as string,
      lastName: (user?.last_name ?? "(削除されたユーザー)") as string,
      firstName: (user?.first_name ?? "") as string,
      department: (user?.department ?? null) as string | null,
      enrollmentId: enrollment.id as string,
      status: enrollment.status as string,
      displayStatus: toDisplayStatus(enrollment.status, enrollment.due_date ?? null, now),
      progressRate: Number(enrollment.progress_rate ?? 0),
      startedAt: enrollment.started_at ?? null,
      completedAt: enrollment.completed_at ?? null,
      dueDate: enrollment.due_date ?? null,
    };
  });

  // 遅れている人が上: 期限切れ → 未開始 → 受講中(進捗が低い順) → 修了。同順位は氏名順
  learners.sort(
    (a, b) =>
      DISPLAY_STATUS_ORDER[a.displayStatus] - DISPLAY_STATUS_ORDER[b.displayStatus] ||
      a.progressRate - b.progressRate ||
      `${a.lastName}${a.firstName}`.localeCompare(`${b.lastName}${b.firstName}`, "ja"),
  );

  return {
    course: { courseId: course.id as string, title: course.title as string },
    summary: {
      enrolledCount: learners.length,
      completedCount: learners.filter((l) => l.displayStatus === "completed").length,
      averageProgressRate: average(learners.map((l) => l.progressRate)),
    },
    learners,
  };
}
