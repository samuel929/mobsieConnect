import { ratingLabels, reportGroups, type Report } from "./developmentReports";

type Learner = { name: string; dateOfBirth: string; branchName: string; grade: string; className: string };

const stageLabel = (value: string) => value.replace(/\bSTAGE[\s_-]*(\d+)\b/gi, "Stage $1")
  .replace(/\bGRADE[\s_-]*R\b/gi, "Grade R");

const display = (value: string) => value.replace(/[‘’]/g, "'").replace(/[–—]/g, "-")
  .replace(/[^\x20-\x7e\xa0-\xff]/gu, "?");

const literal = (value: string) => display(value).replace(/[\\()\xa0-\xff]/g, (character) =>
  character.charCodeAt(0) >= 160 ? "\\" + character.charCodeAt(0).toString(8) : "\\" + character,
);

const wrap = (value: string, width: number) => display(value).match(new RegExp(
  `.{1,${width}}(?:\\s|$)|.{1,${width}}`, "g",
)) ?? [""];

export function developmentReportPdf(learner: Learner, report: Report, year: number, term: number) {
  const width = 511;
  const left = 42;
  const rightColumn = 404;
  const pages: string[][] = [];
  let page: string[];
  let y = 0;

  const write = (text: string, x: number, baseline: number, font = "F1", size = 10) => {
    page.push(`0.13 0.17 0.25 rg BT /${font} ${size} Tf 1 0 0 1 ${x} ${baseline} Tm (${literal(text)}) Tj ET`);
  };

  const block = (color: string, top: number, height: number) => {
    page.push(`${color} rg ${left} ${top - height} ${width} ${height} re f`);
  };

  const newPage = () => {
    page = [];
    pages.push(page);
    write("Child Development Report Card", left, 790, "F2", 22);
    write(`${year} | Term ${term} | ${report.band}`, left, 769, "F2", 11);
    page.push(`0.30 0.20 0.48 rg ${left} 755 ${width} 3 re f`);
    y = 737;
  };

  const metadata = (label: string, value: string) => {
    for (const line of wrap(`${label}: ${value || "-"}`, 80)) {
      write(line, left, y, "F3");
      y -= 15;
    }
  };

  newPage();
  metadata("Child's name", learner.name);
  metadata("Birth date", learner.dateOfBirth);
  metadata("Campus", learner.branchName);
  metadata("Stage / Class", stageLabel(learner.className || learner.grade));
  metadata("Teacher", report.teacherName);
  metadata("Days absent this term", report.daysAbsent?.toString() ?? "Not recorded");
  y -= 6;
  write("Ratings: Exceeds expectations | Age-appropriate | Needs assistance | Unobserved", left, y, "F1", 9);
  y -= 20;

  const section = (title: string, ratings = true) => {
    block("0.91 0.88 0.96", y, 22);
    write(title, left + 8, y - 15, "F2");
    if (ratings) write("Rating", rightColumn, y - 15, "F2");
    y -= 22;
  };

  for (const group of reportGroups(term, report.band)) {
    if (y < 110) newPage();
    section(group.title);
    for (const [index, skill] of group.skills.entries()) {
      const lines = wrap(skill.label, 57);
      const height = lines.length * 13 + 8;
      if (y - height < 52) {
        newPage();
        section(`${group.title} (continued)`);
      }
      if (index % 2 === 0) block("0.97 0.96 0.98", y, height);
      lines.forEach((line, j) => write(line, left + 8, y - 14 - j * 13, "F3", 9.5));
      write(ratingLabels[report.ratings[skill.id]] ?? "Unobserved", rightColumn, y - 14, "F1", 9.5);
      y -= height;
    }
    y -= 7;
  }

  if (y < 100) newPage();
  section("Teacher's comments", false);
  for (const line of (report.comments || "None recorded.").split(/\r\n?|\n/).flatMap((text) => wrap(text, 80))) {
    if (y < 65) {
      newPage();
      section("Teacher's comments (continued)", false);
    }
    write(line, left + 8, y - 15, "F3");
    y -= 15;
  }

  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    `<< /Type /Pages /Kids [${pages.map((_, index) => `${6 + index * 2} 0 R`).join(" ")}] /Count ${pages.length} >>`,
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>",
  ];
  pages.forEach((commands, index) => {
    page = commands;
    write(`Page ${index + 1} of ${pages.length}`, left, 28, "F1", 9);
    const stream = commands.join("\n");
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 3 0 R /F2 4 0 R /F3 5 0 R >> >> /Contents ${7 + index * 2} 0 R >>`,
      `<< /Length ${stream.length} >>\nstream\n${stream}\nendstream`,
    );
  });
  // Streams and PDF objects contain only ASCII after literal encoding.
  let pdf = "%PDF-1.4\n";
  const offsets = objects.map((object, index) => {
    const offset = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return offset;
  });
  const xref = pdf.length;
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  pdf += offsets.map((offset) => `${String(offset).padStart(10, "0")} 00000 n \n`).join("");
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;
  return Buffer.from(pdf, "ascii");
}
