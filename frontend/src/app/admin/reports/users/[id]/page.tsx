"use client";

import { Fragment, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { useRequireAdmin } from "@/lib/use-require-admin";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import type { QuizProgressDetail, UserProgressDetailReport } from "@/lib/types";
import { AdminHeader } from "../../../AdminHeader";
import { ProgressBar, StatusBadge, formatDate } from "../../progress-ui";

const QUIZ_RESULT_LABEL: Record<QuizProgressDetail["result"], string> = {
  passed: "合格",
  failed: "不合格",
  not_attempted: "未受験",
};

export default function AdminUserProgressPage() {
  const params = useParams<{ id: string }>();
  const userId = params.id;
  const { user, isLoading, isAuthorized } = useRequireAdmin();
  const { authFetch } = useAuth();

  const [report, setReport] = useState<UserProgressDetailReport | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<Set<string>>(new Set());

  useEffect(() => {
    if (!isAuthorized) return;
    authFetch<{ report: UserProgressDetailReport }>(`/v1/reports/users/${userId}`)
      .then((res) => setReport(res.report))
      .catch((err) => setError(err instanceof ApiError ? err.message : "進捗情報の取得に失敗しました"));
  }, [isAuthorized, authFetch, userId]);

  function toggle(enrollmentId: string) {
    setExpanded((prev) => {
      const next = new Set(prev);
      if (next.has(enrollmentId)) next.delete(enrollmentId);
      else next.add(enrollmentId);
      return next;
    });
  }

  if (isLoading || !user || !isAuthorized) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-gray-50">
        <p className="text-sm text-gray-500">読み込み中...</p>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-gray-50">
      <AdminHeader />
      <div className="mx-auto max-w-5xl px-4 py-8">
        <a href="/admin/reports" className="text-sm text-blue-600 hover:underline">
          ← レポートに戻る
        </a>

        {error && (
          <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {error}
          </p>
        )}

        {!report && !error && <p className="mt-4 text-sm text-gray-500">読み込み中...</p>}

        {report && (
          <>
            <h2 className="mb-1 mt-4 text-lg font-bold text-gray-900">
              {report.user.lastName} {report.user.firstName}
              {report.user.department && <span className="ml-2 text-sm font-normal text-gray-500">{report.user.department}</span>}
            </h2>
            <p className="mb-6 text-sm text-gray-500">受講しているコースと、コースごとの進み具合</p>

            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-xs text-gray-400">受講コース</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{report.summary.courseCount}</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-xs text-gray-400">修了</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{report.summary.completedCount}</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-xs text-gray-400">平均進捗率</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{report.summary.averageProgressRate}%</p>
              </div>
            </div>

            {report.courses.length === 0 ? (
              <p className="rounded-xl bg-white p-6 text-sm text-gray-500 shadow-sm">受講しているコースはありません。</p>
            ) : (
              <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-xs text-gray-400">
                      <th className="px-4 py-3 font-medium">コース名</th>
                      <th className="px-4 py-3 font-medium">状態</th>
                      <th className="px-4 py-3 font-medium">進捗</th>
                      <th className="px-4 py-3 font-medium">開始日</th>
                      <th className="px-4 py-3 font-medium">期限日</th>
                      <th className="px-4 py-3 font-medium">修了日</th>
                    </tr>
                  </thead>
                  <tbody>
                    {report.courses.map((course) => {
                      const isOpen = expanded.has(course.enrollmentId);
                      return (
                        <Fragment key={course.enrollmentId}>
                          <tr className="border-b border-gray-100">
                            <td className="px-4 py-3">
                              <button
                                type="button"
                                onClick={() => toggle(course.enrollmentId)}
                                aria-expanded={isOpen}
                                className="text-left text-blue-600 hover:underline"
                              >
                                {isOpen ? "▾" : "▸"} {course.title}
                              </button>
                            </td>
                            <td className="px-4 py-3">
                              <StatusBadge status={course.displayStatus} />
                            </td>
                            <td className="px-4 py-3">
                              <ProgressBar percent={course.progressRate} />
                            </td>
                            <td className="px-4 py-3 text-gray-600">{formatDate(course.startedAt)}</td>
                            <td className="px-4 py-3 text-gray-600">{formatDate(course.dueDate)}</td>
                            <td className="px-4 py-3 text-gray-600">{formatDate(course.completedAt)}</td>
                          </tr>
                          {isOpen && (
                            <tr className="border-b border-gray-100 last:border-0">
                              <td colSpan={6} className="bg-gray-50 px-4 py-3">
                                {course.lessons.length === 0 && course.quizzes.length === 0 ? (
                                  <p className="text-sm text-gray-500">このコースにはレッスンも小テストもありません。</p>
                                ) : (
                                  <ul className="space-y-1 text-sm text-gray-700">
                                    {course.lessons.map((lesson) => (
                                      <li key={lesson.lessonId}>
                                        <span className={lesson.isCompleted ? "text-green-700" : "text-gray-400"}>{lesson.isCompleted ? "✓" : "○"}</span>{" "}
                                        {lesson.chapterTitle} / {lesson.title}
                                        <span className="ml-2 text-xs text-gray-500">
                                          {lesson.isCompleted ? "完了" : lesson.progressPercent > 0 ? `視聴 ${Math.round(lesson.progressPercent)}%` : "未着手"}
                                        </span>
                                      </li>
                                    ))}
                                    {course.quizzes.map((quiz) => (
                                      <li key={quiz.quizId}>
                                        <span className={quiz.result === "passed" ? "text-green-700" : "text-gray-400"}>{quiz.result === "passed" ? "✓" : "○"}</span>{" "}
                                        {quiz.quizType === "chapter" && quiz.chapterTitle ? `${quiz.chapterTitle} / ` : ""}
                                        {quiz.title}
                                        <span className="ml-2 text-xs text-gray-500">
                                          {QUIZ_RESULT_LABEL[quiz.result]}
                                          {quiz.bestScore !== null && `(最高 ${Math.round(quiz.bestScore)}点・${quiz.attemptCount}回)`}
                                        </span>
                                      </li>
                                    ))}
                                  </ul>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
