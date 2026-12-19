import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { readStoredFile, saveUploadedFile } from "./storage";

function sanitizeWinAnsi(text: string): string {
  // Standard Helvetica uses WinAnsi encoding; replace unsupported Unicode chars cleanly
  return text
    .replace(/[\u2018\u2019]/g, "'")
    .replace(/[\u201C\u201D]/g, '"')
    .replace(/[\u2013\u2014]/g, "-")
    .replace(/\u2022/g, "-")
    .replace(/\u00A0/g, " ")
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, "");
}

function wrapText(
  text: string,
  font: { widthOfTextAtSize: (t: string, s: number) => number },
  fontSize: number,
  maxWidth: number
): string[] {
  const result: string[] = [];
  const paragraphs = sanitizeWinAnsi(text).split(/\r?\n/);

  for (const para of paragraphs) {
    if (!para.trim()) {
      result.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let current = "";
    for (const word of words) {
      const candidate = current ? `${current} ${word}` : word;
      if (font.widthOfTextAtSize(candidate, fontSize) <= maxWidth) {
        current = candidate;
      } else {
        if (current) result.push(current);
        current = word;
      }
    }
    if (current) result.push(current);
  }
  return result;
}

export interface ClientDocAttachment {
  type: string;
  fileName: string;
  mimeType: string;
  filePath: string;
}

export async function generateDisputeLetterPdf(opts: {
  title: string;
  bodyText: string;
  documents: ClientDocAttachment[];
}): Promise<{ relPath: string; pageCount: number }> {
  const pdfDoc = await PDFDocument.create();
  const fontRegular = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  const pageWidth = 612; // US Letter
  const pageHeight = 792;
  const marginX = 56;
  const marginTop = 58;
  const marginBottom = 56;
  const maxWidth = pageWidth - marginX * 2;
  const fontSize = 10.5;
  const lineHeight = 15;

  const lines = wrapText(opts.bodyText, fontRegular, fontSize, maxWidth);

  let page = pdfDoc.addPage([pageWidth, pageHeight]);
  let y = pageHeight - marginTop;

  for (let idx = 0; idx < lines.length; idx++) {
    const line = lines[idx];
    if (y < marginBottom) {
      page = pdfDoc.addPage([pageWidth, pageHeight]);
      y = pageHeight - marginTop;
    }
    if (line.length > 0) {
      const trimmed = line.trim();
      const isBold =
        trimmed.startsWith("RE:") ||
        trimmed === "ACCOUNT IDENTIFICATION" ||
        trimmed === "ENCLOSED DOCUMENTATION" ||
        trimmed.startsWith("ACCOUNT UNDER DISPUTE:") ||
        /^(I{1,3}|IV|V|VI|VII|VIII)\.\s+[A-Z]/.test(trimmed) ||
        (idx === 0 && trimmed === trimmed.toUpperCase()) ||
        (idx === lines.length - 1 && trimmed === trimmed.toUpperCase()) ||
        /^(EQUIFAX|EXPERIAN|TRANSUNION)\b/.test(trimmed);
      page.drawText(line, {
        x: marginX,
        y,
        size: fontSize,
        font: isBold ? fontBold : fontRegular,
        color: rgb(0.08, 0.1, 0.14),
      });
    }
    y -= lineHeight;
  }

  // Append client identity documents (ID_FRONT, SSN_CARD, PROOF_OF_ADDRESS) at the end
  const order = ["ID_FRONT", "SSN_CARD", "PROOF_OF_ADDRESS"];
  const docLabels: Record<string, string> = {
    ID_FRONT: "Identificacion oficial con foto",
    SSN_CARD: "Tarjeta del Seguro Social",
    PROOF_OF_ADDRESS: "Comprobante de direccion",
  };

  const orderedDocs = [...opts.documents]
    .filter((d) => order.includes(d.type))
    .sort((a, b) => order.indexOf(a.type) - order.indexOf(b.type));

  for (const doc of orderedDocs) {
    try {
      const bytes = await readStoredFile(doc.filePath);
      const mime = (doc.mimeType || "").toLowerCase();
      const lower = doc.fileName.toLowerCase();

      if (mime.includes("pdf") || lower.endsWith(".pdf")) {
        const srcPdf = await PDFDocument.load(bytes, { ignoreEncryption: true });
        const copied = await pdfDoc.copyPages(srcPdf, srcPdf.getPageIndices());
        for (const p of copied) pdfDoc.addPage(p);
      } else if (
        mime.includes("png") ||
        mime.includes("jpeg") ||
        mime.includes("jpg") ||
        lower.endsWith(".png") ||
        lower.endsWith(".jpg") ||
        lower.endsWith(".jpeg")
      ) {
        const img =
          mime.includes("png") || lower.endsWith(".png")
            ? await pdfDoc.embedPng(bytes)
            : await pdfDoc.embedJpg(bytes);
        const attachPage = pdfDoc.addPage([pageWidth, pageHeight]);
        attachPage.drawText(docLabels[doc.type] || doc.fileName, {
          x: marginX,
          y: pageHeight - 44,
          size: 11,
          font: fontBold,
          color: rgb(0.2, 0.25, 0.35),
        });
        const availW = pageWidth - marginX * 2;
        const availH = pageHeight - 110;
        const scale = Math.min(availW / img.width, availH / img.height, 1);
        const drawW = img.width * scale;
        const drawH = img.height * scale;
        attachPage.drawImage(img, {
          x: (pageWidth - drawW) / 2,
          y: pageHeight - 64 - drawH,
          width: drawW,
          height: drawH,
        });
      }
    } catch (err) {
      console.error("Failed to embed client document in PDF:", doc.fileName, err);
    }
  }

  const pdfBytes = await pdfDoc.save();
  const saved = await saveUploadedFile(
    "letters",
    opts.title.endsWith(".pdf") ? opts.title : `${opts.title}.pdf`,
    Buffer.from(pdfBytes)
  );
  return {
    relPath: saved.relPath,
    pageCount: pdfDoc.getPageCount(),
  };
}
