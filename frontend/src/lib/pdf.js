import jsPDF from "jspdf";

export function generateMinisterialBriefPDF(brief) {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = 595;
  const M = 50;
  let y = 60;

  // Header band
  doc.setFillColor(12, 26, 32); // ink
  doc.rect(0, 0, W, 100, "F");
  doc.setTextColor(245, 244, 238);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  doc.text("NATIONAL DEPARTMENT OF HEALTH · REPUBLIC OF SOUTH AFRICA", M, 35);
  doc.setFontSize(20);
  doc.text("Ministerial Morning Brief", M, 65);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(199, 126, 47); // gold
  doc.text("HealthGrid Africa · Operational Intelligence", M, 85);

  y = 130;
  doc.setTextColor(91, 106, 114);
  doc.setFontSize(8);
  doc.text(`PREPARED FOR: ${brief.prepared_for || "—"}`, M, y);
  doc.text(`PREPARED BY: ${brief.prepared_by || "—"}`, M + 220, y);
  y += 12;
  doc.text(`DATE: ${new Date(brief.date || Date.now()).toLocaleString("en-ZA")}`, M, y);
  doc.text(`CLASSIFICATION: OFFICIAL — INTERNAL USE`, M + 220, y);
  y += 20;

  // Separator
  doc.setDrawColor(216, 211, 196);
  doc.line(M, y, W - M, y);
  y += 24;

  const sections = brief.sections || {};
  const order = ["HEADLINE", "NATIONAL STATE", "OPERATIONAL RISKS", "RECOMMENDED ACTIONS", "INTEROPERABILITY POSTURE"];

  order.forEach((key) => {
    if (y > 720) { doc.addPage(); y = 60; }
    doc.setTextColor(199, 126, 47);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`§ ${key}`, M, y);
    y += 16;
    doc.setTextColor(12, 26, 32);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(11);
    const text = sections[key] || "—";
    const lines = doc.splitTextToSize(text, W - 2 * M);
    doc.text(lines, M, y);
    y += lines.length * 15 + 18;
    doc.setDrawColor(216, 211, 196);
    doc.line(M, y - 8, W - M, y - 8);
  });

  // Footer
  const pageCount = doc.internal.getNumberOfPages();
  for (let i = 1; i <= pageCount; i++) {
    doc.setPage(i);
    doc.setFontSize(7);
    doc.setTextColor(91, 106, 114);
    doc.text(`HEALTHGRID.ZA · MINISTERIAL BRIEF · PAGE ${i} OF ${pageCount} · POPIA COMPLIANT`, M, 825);
  }

  const filename = `healthgrid-ministerial-brief-${new Date().toISOString().slice(0, 10)}.pdf`;
  doc.save(filename);
}
