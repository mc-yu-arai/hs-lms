import { Router } from "express";
import { asyncHandler, HttpError } from "../middleware/errorHandler";
import { requireAuth, requireRole } from "../middleware/requireAuth";
import {
  getUserProgressReport,
  getCourseReport,
  getGroupProgressReport,
  getUserProgressDetail,
  getCourseLearnersReport,
  groupExists,
  type DisplayStatus,
} from "../services/reportRepository";

export const reportsRouter = Router();

reportsRouter.use(requireAuth(), requireRole("admin", "super_admin"));

// ExcelでBOM無しUTF-8 CSVを開くと文字化けするため、先頭にBOMを付与する
function toCsv(headers: string[], rows: (string | number)[][]): string {
  const escape = (value: string | number) => {
    const s = String(value);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const lines = [headers.map(escape).join(","), ...rows.map((row) => row.map(escape).join(","))];
  return "﻿" + lines.join("\r\n");
}

reportsRouter.get(
  "/users",
  asyncHandler(async (_req, res) => {
    const rows = await getUserProgressReport();
    return res.status(200).json({ users: rows });
  }),
);

reportsRouter.get(
  "/courses",
  asyncHandler(async (_req, res) => {
    const rows = await getCourseReport();
    return res.status(200).json({ courses: rows });
  }),
);

reportsRouter.get(
  "/users/csv",
  asyncHandler(async (_req, res) => {
    const rows = await getUserProgressReport();
    const csv = toCsv(
      ["氏名", "部署", "受講コース数", "修了数", "平均進捗率(%)"],
      rows.map((r) => [`${r.lastName} ${r.firstName}`, r.department ?? "", r.courseCount, r.completedCount, r.averageProgressRate]),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="users_report.csv"');
    return res.status(200).send(csv);
  }),
);

reportsRouter.get(
  "/courses/csv",
  asyncHandler(async (_req, res) => {
    const rows = await getCourseReport();
    const csv = toCsv(
      ["コース名", "受講者数", "修了者数", "修了率(%)", "平均進捗率(%)"],
      rows.map((r) => [r.title, r.enrolledCount, r.completedCount, r.completionRate, r.averageProgressRate]),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="courses_report.csv"');
    return res.status(200).send(csv);
  }),
);

const DISPLAY_STATUS_LABEL: Record<DisplayStatus, string> = {
  not_started: "未開始",
  in_progress: "受講中",
  completed: "修了",
  overdue: "期限切れ",
};

// "2026-12-11T01:23:45.000Z" や "2026-12-11" → "2026-12-11"
function toDateString(value: string | null): string {
  return value ? value.slice(0, 10) : "";
}

// ルート定義の順序に注意: "/users/csv" "/courses/csv" を先に定義済みのため、以下の ":id" が横取りしない
reportsRouter.get(
  "/users/:id",
  asyncHandler(async (req, res) => {
    const report = await getUserProgressDetail(req.params.id);
    if (!report) throw new HttpError(404, "user_not_found", "ユーザーが見つかりません");
    return res.status(200).json({ report });
  }),
);

async function loadCourseLearnersReport(courseId: string, groupId: unknown) {
  const group = typeof groupId === "string" && groupId.length > 0 ? groupId : undefined;
  if (group && !(await groupExists(group))) {
    throw new HttpError(404, "group_not_found", "グループが見つかりません");
  }
  const report = await getCourseLearnersReport(courseId, group);
  if (!report) throw new HttpError(404, "course_not_found", "コースが見つかりません");
  return report;
}

reportsRouter.get(
  "/courses/:id",
  asyncHandler(async (req, res) => {
    const report = await loadCourseLearnersReport(req.params.id, req.query.groupId);
    return res.status(200).json({ report });
  }),
);

reportsRouter.get(
  "/courses/:id/csv",
  asyncHandler(async (req, res) => {
    const report = await loadCourseLearnersReport(req.params.id, req.query.groupId);
    const csv = toCsv(
      ["氏名", "部署", "状態", "進捗率(%)", "開始日", "期限日", "修了日"],
      report.learners.map((l) => [
        `${l.lastName} ${l.firstName}`,
        l.department ?? "",
        DISPLAY_STATUS_LABEL[l.displayStatus],
        l.progressRate,
        toDateString(l.startedAt),
        toDateString(l.dueDate),
        toDateString(l.completedAt),
      ]),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="course_${report.course.courseId}_learners.csv"`);
    return res.status(200).send(csv);
  }),
);

reportsRouter.get(
  "/groups/:id",
  asyncHandler(async (req, res) => {
    const report = await getGroupProgressReport(req.params.id);
    if (!report) throw new HttpError(404, "group_not_found", "グループが見つかりません");
    return res.status(200).json({ report });
  }),
);

reportsRouter.get(
  "/groups/:id/csv",
  asyncHandler(async (req, res) => {
    const report = await getGroupProgressReport(req.params.id);
    if (!report) throw new HttpError(404, "group_not_found", "グループが見つかりません");

    const csv = toCsv(
      ["氏名", "部署", "受講コース数", "修了数", "平均進捗率(%)"],
      report.members.map((m) => [`${m.lastName} ${m.firstName}`, m.department ?? "", m.courseCount, m.completedCount, m.averageProgressRate]),
    );
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="group_${report.groupId}_report.csv"`);
    return res.status(200).send(csv);
  }),
);
