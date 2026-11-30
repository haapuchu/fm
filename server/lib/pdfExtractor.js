import pdfjsModule from 'pdf-parse/lib/pdf.js/v1.10.100/build/pdf.js';
import { DetectDocumentTextCommand } from '@aws-sdk/client-textract';
import { textractClient } from './awsClients.js';

const PDFJS = pdfjsModule?.default || pdfjsModule;

async function extractTextWithPdfJs(buffer) {
  PDFJS.disableWorker = true;
  const doc = await PDFJS.getDocument(buffer);
  let text = '';
  try {
    for (let i = 1; i <= doc.numPages; i++) {
      const pageText = await doc
        .getPage(i)
        .then(async (pageData) => {
          const content = await pageData.getTextContent({
            normalizeWhitespace: false,
            disableCombineTextItems: false,
          });
          let lastY;
          let pageOut = '';
          for (const item of content.items) {
            if (lastY === item.transform[5] || lastY == null) {
              pageOut += item.str;
            } else {
              pageOut += '\n' + item.str;
            }
            lastY = item.transform[5];
          }
          return pageOut;
        })
        .catch(() => '');
      text += `\n\n${pageText}`;
    }
  } finally {
    await doc.destroy().catch(() => {});
  }
  return text.trim();
}

export async function extractPdfResumeText(pdfBase64, { allowTextractFallback = true } = {}) {
  const buffer = Buffer.from(pdfBase64, 'base64');
  if (!buffer || buffer.length === 0) {
    const err = new Error('Empty PDF payload.');
    err.code = 'INVALID_PDF';
    throw err;
  }

  let parsedText = '';
  try {
    parsedText = await extractTextWithPdfJs(buffer);
  } catch {
    if (!allowTextractFallback) {
      const err = new Error('Unable to read this PDF file. Please verify it is a valid PDF or copy-paste your resume text below.');
      err.code = 'INVALID_PDF';
      throw err;
    }
  }

  if (parsedText.length >= 30) {
    return {
      text: parsedText,
      extractionEngine: 'pdf-parse',
    };
  }

  // Fallback to Amazon Textract DetectDocumentText only when pdf-parse finds no embedded text (e.g. scanned single-page PDF)
  if (allowTextractFallback && buffer.length <= 5 * 1024 * 1024) {
    try {
      const response = await textractClient.send(
        new DetectDocumentTextCommand({
          Document: { Bytes: buffer },
        })
      );
      const lines = (response.Blocks || [])
        .filter((b) => b.BlockType === 'LINE' && b.Text)
        .map((b) => b.Text.trim())
        .filter(Boolean);

      const ocrText = lines.join('\n').trim();
      if (ocrText.length > 0) {
        return {
          text: ocrText,
          extractionEngine: 'amazon-textract',
        };
      }
    } catch (textractErr) {
      // Keep original INVALID_PDF vs EMPTY_PDF_TEXT behavior cleanly if Textract cannot parse multi-page bytes or fails verification
      if (!parsedText && /InvalidPDF|UnsupportedDocument/i.test(String(textractErr?.name || textractErr?.message || ''))) {
        const err = new Error(
          'Could not extract readable text from this PDF (scanned multi-page PDFs or invalid PDFs require pasting resume text below).'
        );
        err.code = parsedText === '' ? 'INVALID_PDF' : 'EMPTY_PDF_TEXT';
        throw err;
      }
    }
  }

  if (!parsedText) {
    const err = new Error(
      'Unable to read this PDF file. Please verify it is a valid PDF or copy-paste your resume text below.'
    );
    err.code = 'INVALID_PDF';
    throw err;
  }

  const err = new Error(
    'Could not extract readable text from this PDF (it may be scanned or image-only). Please copy-paste your resume text below.'
  );
  err.code = 'EMPTY_PDF_TEXT';
  throw err;
}
