import { z } from "zod";
import templates from "./developmentTemplates.json";
import { canonicalClassName } from "./teacherScope";

export const ratingLabels = {
  "✓": "Exceeds expectations",
  O: "Age-appropriate",
  X: "Needs assistance",
};

export const reportPeriod = z.object({
  year: z.coerce.number().int().min(2027).max(2200),
  term: z.coerce.number().int().refine((term) => term === 2 || term === 4, {
    message: "Progress reports are only available for Term 2 and Term 4.",
  }),
});

export const reportInput = reportPeriod.extend({
  studentId: z.string().uuid(),
  revision: z.iso.datetime({ offset: true, local: true }).nullable(),
  ratings: z.record(z.string(), z.enum(["✓", "O", "X"])),
  comments: z.string().max(4000),
  daysAbsent: z.number().int().min(0).max(366).nullable(),
});

export type Band = keyof typeof templates["2"];
export type Report = {
  studentId: string;
  band: Band;
  ratings: z.infer<typeof reportInput>["ratings"];
  comments: string;
  daysAbsent: number | null;
  teacherName: string;
  revision: string;
};

export const reportColumns = `
  r.student_id AS "studentId",r.band,r.ratings,r.comments,
  r.days_absent AS "daysAbsent",r.teacher_name AS "teacherName",
  to_char(r.updated_at AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS revision
`;

export function learnerBand(...classes: string[]): Band | null {
  for (const value of classes) {
    const name = canonicalClassName(value).toLowerCase().replace(/[\s_-]/g, "");
    if (/^stage[12]$/.test(name)) return "Stage 1 & 2";
    if (/^stage[34]$/.test(name)) return "Stage 3 & 4";
    if (name === "grader") return "Grade R";
  }
  return null;
}

export function reportGroups(term: number, band: Band) {
  return templates[term === 2 ? "2" : "4"][band].map((group, groupIndex) => ({
    title: group.title,
    skills: group.skills.map((label, skillIndex) => ({ id: `${groupIndex + 1}.${skillIndex + 1}`, label })),
  }));
}
