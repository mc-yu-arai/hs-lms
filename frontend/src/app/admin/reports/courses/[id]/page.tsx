"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { useRequireAdmin } from "@/lib/use-require-admin";
import { useAuth } from "@/lib/auth-context";
import { ApiError } from "@/lib/api";
import type { CourseLearnersReport, Group, ProgressDisplayStatus } from "@/lib/types";
import { filterByKeyword } from "@/lib/search";
import { SearchBox } from "@/components/SearchBox";
import { AdminHeader } from "../../../AdminHeader";
import { ProgressBar, STATUS_LABEL, StatusBadge, formatDate } from "../../progress-ui";

type StatusFilter = "all" | ProgressDisplayStatus;

export default function AdminCourseLearnersPage() {
  const params = useParams<{ id: string }>();
  const courseId = params.id;
  const { user, isLoading, isAuthorized } = useRequireAdmin();
  const { authFetch, authFetchBlob } = useAuth();

  const [groups, setGroups] = useState<Group[]>([]);
  const [groupId, setGroupId] = useState("");
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [keyword, setKeyword] = useState("");
  // 取得済みの結果と、その取得に使った絞り込み条件(グループ)を一緒に持つ。
  // 条件を変えた直後は、条件が食い違うので「読み込み中」と判定できる
  const [loaded, setLoaded] = useState<{ groupId: string; report: CourseLearnersReport } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [isDownloading, setIsDownloading] = useState(false);
  const [downloadError, setDownloadError] = useState<string | null>(null);

  useEffect(() => {
    if (!isAuthorized) return;
    authFetch<{ groups: Group[] }>("/v1/groups")
      .then((res) => setGroups(res.groups))
      .catch(() => undefined);
  }, [isAuthorized, authFetch]);

  useEffect(() => {
    if (!isAuthorized) return;
    const query = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
    authFetch<{ report: CourseLearnersReport }>(`/v1/reports/courses/${courseId}${query}`)
      .then((res) => {
        setError(null);
        setLoaded({ groupId, report: res.report });
      })
      .catch((err) => setError(err instanceof ApiError ? err.message : "受講者情報の取得に失敗しました"));
  }, [isAuthorized, authFetch, courseId, groupId]);

  const report = loaded?.report ?? null;
  const isRefreshing = loaded !== null && loaded.groupId !== groupId && !error;

  const visibleLearners = useMemo(() => {
    if (!report) return [];
    const byStatus = report.learners.filter((l) => statusFilter === "all" || l.displayStatus === statusFilter);
    return filterByKeyword(byStatus, keyword, (l) => [l.lastName, l.firstName, l.department]);
  }, [report, statusFilter, keyword]);

  async function handleDownloadCsv() {
    setDownloadError(null);
    setIsDownloading(true);
    try {
      const query = groupId ? `?groupId=${encodeURIComponent(groupId)}` : "";
      const blob = await authFetchBlob(`/v1/reports/courses/${courseId}/csv${query}`);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `course_${courseId}_learners.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch (err) {
      setDownloadError(err instanceof ApiError ? err.message : "CSVのダウンロードに失敗しました");
    } finally {
      setIsDownloading(false);
    }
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
        {downloadError && (
          <p role="alert" className="mt-4 rounded-md bg-red-50 px-3 py-2 text-sm text-red-700">
            {downloadError}
          </p>
        )}

        {!report && !error && <p className="mt-4 text-sm text-gray-500">読み込み中...</p>}

        {report && (
          <>
            <h2 className="mb-1 mt-4 text-lg font-bold text-gray-900">{report.course.title}</h2>
            <p className="mb-6 text-sm text-gray-500">受講者ごとの進み具合{groupId ? "(選択中のグループのメンバーのみ)" : ""}</p>

            <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-xs text-gray-400">受講者</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{report.summary.enrolledCount}人</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-xs text-gray-400">修了</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{report.summary.completedCount}人</p>
              </div>
              <div className="rounded-xl bg-white p-5 shadow-sm">
                <p className="text-xs text-gray-400">平均進捗率</p>
                <p className="mt-1 text-2xl font-bold text-gray-900">{report.summary.averageProgressRate}%</p>
              </div>
            </div>

            <div className="mb-4 flex flex-wrap items-center gap-3">
              <SearchBox
                value={keyword}
                onChange={setKeyword}
                placeholder="氏名・部署で検索"
                total={report.learners.length}
                shown={visibleLearners.length}
              />
              <label className="flex items-center gap-2 text-sm text-gray-600">
                状態
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value as StatusFilter)}
                  className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
                >
                  <option value="all">すべて</option>
                  {(Object.keys(STATUS_LABEL) as ProgressDisplayStatus[]).map((s) => (
                    <option key={s} value={s}>
                      {STATUS_LABEL[s]}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex items-center gap-2 text-sm text-gray-600">
                グループ
                <select
                  value={groupId}
                  onChange={(e) => setGroupId(e.target.value)}
                  className="rounded-md border border-gray-300 bg-white px-2 py-1.5 text-sm"
                >
                  <option value="">すべて</option>
                  {groups.map((g) => (
                    <option key={g.id} value={g.id}>
                      {g.name}
                    </option>
                  ))}
                </select>
              </label>
              <div className="flex-1" />
              <button
                onClick={handleDownloadCsv}
                disabled={isDownloading}
                className="rounded-md bg-blue-600 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-blue-700 disabled:opacity-50"
              >
                CSVダウンロード
              </button>
            </div>

            {isRefreshing ? (
              <p className="text-sm text-gray-500">読み込み中...</p>
            ) : visibleLearners.length === 0 ? (
              <p className="rounded-xl bg-white p-6 text-sm text-gray-500 shadow-sm">条件に合う受講者はいません。</p>
            ) : (
              <div className="overflow-x-auto rounded-xl bg-white shadow-sm">
                <table className="w-full text-left text-sm">
                  <thead>
                    <tr className="border-b border-gray-200 text-xs text-gray-400">
                      <th className="px-4 py-3 font-medium">氏名</th>
                      <th className="px-4 py-3 font-medium">部署</th>
                      <th className="px-4 py-3 font-medium">状態</th>
                      <th className="px-4 py-3 font-medium">進捗</th>
                      <th className="px-4 py-3 font-medium">開始日</th>
                      <th className="px-4 py-3 font-medium">期限日</th>
                      <th className="px-4 py-3 font-medium">修了日</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visibleLearners.map((learner) => (
                      <tr key={learner.enrollmentId} className="border-b border-gray-100 last:border-0">
                        <td className="px-4 py-3">
                          <a href={`/admin/reports/users/${learner.userId}`} className="text-blue-600 hover:underline">
                            {learner.lastName} {learner.firstName}
                          </a>
                        </td>
                        <td className="px-4 py-3 text-gray-600">{learner.department ?? "-"}</td>
                        <td className="px-4 py-3">
                          <StatusBadge status={learner.displayStatus} />
                        </td>
                        <td className="px-4 py-3">
                          <ProgressBar percent={learner.progressRate} />
                        </td>
                        <td className="px-4 py-3 text-gray-600">{formatDate(learner.startedAt)}</td>
                        <td className="px-4 py-3 text-gray-600">{formatDate(learner.dueDate)}</td>
                        <td className="px-4 py-3 text-gray-600">{formatDate(learner.completedAt)}</td>
                      </tr>
                    ))}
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
