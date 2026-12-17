import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';

export const formatPdfRupee = (num) => {
  const val = Number(num || 0);
  return `Rs. ${val.toLocaleString('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
};

export const saveOrDownloadBlob = (blob, fileName, mimeType) => {
  if (!blob) return;

  if (typeof window !== 'undefined' && window.SwaradaAndroid?.saveAndShareFile) {
    const reader = new FileReader();
    reader.onloadend = () => {
      if (typeof reader.result === 'string') {
        window.SwaradaAndroid.saveAndShareFile(reader.result, fileName, mimeType);
      }
    };
    reader.readAsDataURL(blob);
    return;
  }

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
};

export const printReportElement = (elementId, jobTitle = 'Swarada_Report') => {
  const el = document.getElementById(elementId);
  if (!el) {
    window.print();
    return;
  }

  const existing = document.getElementById('swarada-print-root');
  if (existing) existing.remove();

  const root = document.createElement('div');
  root.id = 'swarada-print-root';
  root.appendChild(el.cloneNode(true));
  document.body.appendChild(root);
  document.body.classList.add('print-report-mode');

  const cleanup = () => {
    document.body.classList.remove('print-report-mode');
    root.remove();
    window.removeEventListener('afterprint', cleanup);
    if (window.__onSwaradaPrintDone === cleanup) {
      delete window.__onSwaradaPrintDone;
    }
  };

  if (typeof window !== 'undefined' && window.SwaradaAndroid?.printCurrentPage) {
    window.__onSwaradaPrintDone = cleanup;
    window.SwaradaAndroid.printCurrentPage(jobTitle);
    return;
  }

  window.addEventListener('afterprint', cleanup);
  window.print();
};

/**
 * Export one or more JSON tables as a multi-sheet .xls Excel workbook
 */
export const exportJsonSheetsToXls = (sheets = [], fileName = 'Swarada-Report.xls') => {
  const wb = XLSX.utils.book_new();
  for (const sheet of sheets) {
    const safeName = String(sheet.name || 'Sheet1')
      .replace(/[\\/*?:[\]]/g, '')
      .slice(0, 31);
    const rows = Array.isArray(sheet.rows) && sheet.rows.length > 0 ? sheet.rows : [{ Info: 'No records' }];
    const ws = XLSX.utils.json_to_sheet(rows);
    XLSX.utils.book_append_sheet(wb, ws, safeName || 'Sheet');
  }

  const buffer = XLSX.write(wb, { bookType: 'biff8', type: 'array' });
  const blob = new Blob([buffer], { type: 'application/vnd.ms-excel' });
  saveOrDownloadBlob(blob, fileName, 'application/vnd.ms-excel');
};

/**
 * Export structured accounting / dispatch tables into a branded PDF via jsPDF + autoTable
 */
export const exportTablesToPdf = ({
  title = 'Swarada Saree Center Report',
  subtitle = '',
  filename = 'Swarada-Report.pdf',
  orientation = 'landscape',
  summaryPairs = [],
  tables = [],
}) => {
  const doc = new jsPDF({ orientation, unit: 'mm', format: 'a4' });
  const pageWidth = doc.internal.pageSize.getWidth();

  // Brand Header Banner
  doc.setFillColor(100, 27, 50); // #641B32
  doc.rect(0, 0, pageWidth, 22, 'F');
  doc.setTextColor(255, 255, 255);
  doc.setFontSize(14);
  doc.setFont('helvetica', 'bold');
  doc.text('SWARADA SAREE CENTER', 12, 9.5);
  doc.setFontSize(10);
  doc.setFont('helvetica', 'normal');
  doc.text(title, 12, 16);

  doc.setFontSize(8.5);
  doc.text(
    subtitle || `Generated: ${new Date().toLocaleString('en-IN')}`,
    pageWidth - 12,
    16,
    { align: 'right' }
  );

  let cursorY = 28;

  // Summary Key-Value Strip
  if (summaryPairs.length > 0) {
    doc.setFillColor(250, 247, 242);
    doc.setDrawColor(212, 175, 55);
    const cols = Math.min(4, summaryPairs.length);
    const boxRows = Math.ceil(summaryPairs.length / cols);
    const boxH = boxRows * 12 + 4;
    doc.roundedRect(12, cursorY, pageWidth - 24, boxH, 2, 2, 'FD');

    const colW = (pageWidth - 28) / cols;
    summaryPairs.forEach((item, idx) => {
      const r = Math.floor(idx / cols);
      const c = idx % cols;
      const x = 15 + c * colW;
      const y = cursorY + 5 + r * 12;
      doc.setFontSize(7.5);
      doc.setTextColor(100, 100, 100);
      doc.setFont('helvetica', 'bold');
      doc.text(String(item.label || '').toUpperCase(), x, y);
      doc.setFontSize(10);
      doc.setTextColor(30, 23, 25);
      doc.setFont('helvetica', 'bold');
      doc.text(String(item.value ?? ''), x, y + 4.8);
    });

    cursorY += boxH + 6;
  }

  for (const tbl of tables) {
    if (!tbl || !tbl.columns || !tbl.rows) continue;
    if (cursorY > doc.internal.pageSize.getHeight() - 30) {
      doc.addPage();
      cursorY = 14;
    }

    if (tbl.heading) {
      doc.setFontSize(10.5);
      doc.setFont('helvetica', 'bold');
      doc.setTextColor(100, 27, 50);
      doc.text(tbl.heading, 12, cursorY);
      cursorY += 3;
    }

    autoTable(doc, {
      startY: cursorY,
      head: [tbl.columns],
      body: tbl.rows.length > 0 ? tbl.rows : [['No records found for this period']],
      foot: tbl.footer ? [tbl.footer] : undefined,
      theme: 'grid',
      margin: { left: 12, right: 12 },
      styles: {
        fontSize: tbl.fontSize || 7.5,
        cellPadding: 2,
        textColor: [25, 25, 25],
        lineColor: [215, 215, 215],
        lineWidth: 0.15,
      },
      headStyles: {
        fillColor: [41, 35, 35],
        textColor: [255, 255, 255],
        fontStyle: 'bold',
      },
      footStyles: {
        fillColor: [250, 245, 235],
        textColor: [100, 27, 50],
        fontStyle: 'bold',
      },
      alternateRowStyles: {
        fillColor: [250, 250, 250],
      },
    });

    cursorY = (doc.lastAutoTable?.finalY || cursorY + 20) + 8;
  }

  const pdfBlob = doc.output('blob');
  saveOrDownloadBlob(pdfBlob, filename, 'application/pdf');
};
