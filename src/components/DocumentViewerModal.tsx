import React, { useState, useEffect, useRef } from 'react';
import {
  X,
  Download,
  ZoomIn,
  ZoomOut,
  ChevronLeft,
  ChevronRight,
  FileText,
  Loader2,
  AlertCircle
} from 'lucide-react';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth/mammoth.browser';
import JSZip from 'jszip';
import { downloadChatMedia } from '../utils/mediaDownload';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

export interface DocumentViewerModalProps {
  isOpen: boolean;
  fileUrl: string;
  fileName: string;
  fileSize?: number;
  fileMime?: string;
  onClose: () => void;
  onToast?: (text: string, type?: 'ok' | 'err') => void;
}

const MAX_READABLE_BYTES = 25 * 1024 * 1024; // 25 MB safety limit for in-browser parsing

type ParsedDocState =
  | { kind: 'loading' }
  | { kind: 'pdf'; numPages: number }
  | { kind: 'html'; html: string }
  | { kind: 'slides'; slides: Array<{ index: number; lines: string[] }> }
  | { kind: 'table'; sheets: Array<{ name: string; rows: string[][] }> }
  | { kind: 'text'; text: string }
  | { kind: 'error'; message: string };

function getExt(name: string, mime?: string): string {
  const cleanName = (name || '').split('?')[0].toLowerCase();
  if (cleanName.includes('.')) {
    return cleanName.split('.').pop() || '';
  }
  const m = (mime || '').toLowerCase();
  if (m.includes('pdf')) return 'pdf';
  if (m.includes('wordprocessingml')) return 'docx';
  if (m.includes('msword')) return 'doc';
  if (m.includes('spreadsheetml')) return 'xlsx';
  if (m.includes('presentationml')) return 'pptx';
  if (m.includes('csv')) return 'csv';
  if (m.includes('text')) return 'txt';
  return '';
}

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function extractReadableStringsFromLegacyDoc(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  // Try UTF-16LE runs (common in Word 97-2003 binary .doc)
  let out = '';
  let current = '';
  for (let i = 0; i + 1 < bytes.length; i += 2) {
    const code = bytes[i] | (bytes[i + 1] << 8);
    if ((code >= 32 && code <= 126) || code === 10 || code === 13 || (code >= 160 && code <= 255)) {
      current += String.fromCharCode(code);
    } else {
      if (current.trim().length >= 8) {
        out += current + '\n';
      }
      current = '';
    }
  }
  if (current.trim().length >= 8) out += current;
  if (out.trim().length >= 40) return out.trim();

  // Fallback ASCII runs
  let asciiOut = '';
  let asciiCur = '';
  for (let i = 0; i < bytes.length; i++) {
    const b = bytes[i];
    if ((b >= 32 && b <= 126) || b === 10 || b === 13) {
      asciiCur += String.fromCharCode(b);
    } else {
      if (asciiCur.trim().length >= 12) {
        asciiOut += asciiCur + '\n';
      }
      asciiCur = '';
    }
  }
  return asciiOut.trim();
}

export const DocumentViewerModal: React.FC<DocumentViewerModalProps> = ({
  isOpen,
  fileUrl,
  fileName,
  fileSize,
  fileMime,
  onClose,
  onToast
}) => {
  const [docState, setDocState] = useState<ParsedDocState>({ kind: 'loading' });
  const [zoom, setZoom] = useState(1);
  const [currentPage, setCurrentPage] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [activeSheetIdx, setActiveSheetIdx] = useState(0);
  const [downloading, setDownloading] = useState(false);

  const pdfDocRef = useRef<any>(null);
  const pdfContainerRef = useRef<HTMLDivElement | null>(null);
  const canvasRefs = useRef<Record<number, HTMLCanvasElement | null>>({});

  useEffect(() => {
    if (!isOpen || !fileUrl) return;
    let cancelled = false;

    const loadDocument = async () => {
      setDocState({ kind: 'loading' });
      setZoom(1);
      setCurrentPage(1);
      setPageInput('1');
      setActiveSheetIdx(0);
      pdfDocRef.current = null;

      if (fileSize && fileSize > MAX_READABLE_BYTES) {
        setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
        return;
      }

      try {
        const res = await fetch(fileUrl, { mode: 'cors' }).catch(() => fetch(fileUrl));
        if (!res.ok) throw new Error('HTTP error');
        const buffer = await res.arrayBuffer();
        if (cancelled) return;

        if (!buffer || buffer.byteLength === 0 || buffer.byteLength > MAX_READABLE_BYTES) {
          setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
          return;
        }

        const ext = getExt(fileName, fileMime || res.headers.get('content-type') || '');

        if (ext === 'pdf') {
          const loadingTask = pdfjsLib.getDocument({ data: new Uint8Array(buffer) });
          const pdf = await loadingTask.promise;
          if (cancelled) return;
          pdfDocRef.current = pdf;
          setDocState({ kind: 'pdf', numPages: pdf.numPages });
          return;
        }

        if (ext === 'docx') {
          const result = await mammoth.convertToHtml({ arrayBuffer: buffer });
          if (cancelled) return;
          const html = (result?.value || '').trim();
          if (!html) {
            setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
          } else {
            setDocState({ kind: 'html', html });
          }
          return;
        }

        if (ext === 'doc') {
          const text = extractReadableStringsFromLegacyDoc(buffer);
          if (!text || text.length < 20) {
            setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
          } else {
            setDocState({ kind: 'text', text });
          }
          return;
        }

        if (ext === 'pptx') {
          const zip = await JSZip.loadAsync(buffer);
          const slideFiles = Object.keys(zip.files)
            .filter((k) => /^ppt\/slides\/slide\d+\.xml$/i.test(k))
            .sort((a, b) => {
              const na = parseInt(a.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
              const nb = parseInt(b.match(/slide(\d+)\.xml/i)?.[1] || '0', 10);
              return na - nb;
            });
          const slides: Array<{ index: number; lines: string[] }> = [];
          const parser = new DOMParser();
          for (let i = 0; i < slideFiles.length; i++) {
            const xml = await zip.files[slideFiles[i]].async('text');
            const xmlDoc = parser.parseFromString(xml, 'application/xml');
            const textNodes = Array.from(xmlDoc.getElementsByTagName('a:t'));
            const lines = textNodes.map((n) => (n.textContent || '').trim()).filter(Boolean);
            slides.push({ index: i + 1, lines });
          }
          if (cancelled) return;
          if (slides.length === 0) {
            setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
          } else {
            setDocState({ kind: 'slides', slides });
          }
          return;
        }

        if (ext === 'xlsx') {
          const zip = await JSZip.loadAsync(buffer);
          const parser = new DOMParser();
          const sharedStrings: string[] = [];
          const sharedFile = zip.files['xl/sharedStrings.xml'];
          if (sharedFile) {
            const ssXml = await sharedFile.async('text');
            const ssDoc = parser.parseFromString(ssXml, 'application/xml');
            const siNodes = Array.from(ssDoc.getElementsByTagName('si'));
            siNodes.forEach((si) => {
              sharedStrings.push((si.textContent || '').trim());
            });
          }

          const sheetPaths = Object.keys(zip.files)
            .filter((k) => /^xl\/worksheets\/sheet\d+\.xml$/i.test(k))
            .sort();
          const sheets: Array<{ name: string; rows: string[][] }> = [];
          for (let sIdx = 0; sIdx < sheetPaths.length; sIdx++) {
            const xml = await zip.files[sheetPaths[sIdx]].async('text');
            const xmlDoc = parser.parseFromString(xml, 'application/xml');
            const rowNodes = Array.from(xmlDoc.getElementsByTagName('row')).slice(0, 200);
            const rows: string[][] = rowNodes.map((r) => {
              const cells = Array.from(r.getElementsByTagName('c')).slice(0, 30);
              return cells.map((c) => {
                const t = c.getAttribute('t');
                const vNode = c.getElementsByTagName('v')[0];
                const isNode = c.getElementsByTagName('is')[0];
                if (t === 's' && vNode) {
                  const idx = parseInt(vNode.textContent || '0', 10);
                  return sharedStrings[idx] || '';
                }
                if (t === 'inlineStr' && isNode) {
                  return (isNode.textContent || '').trim();
                }
                return (vNode?.textContent || '').trim();
              });
            });
            sheets.push({ name: `Feuille ${sIdx + 1}`, rows });
          }
          if (cancelled) return;
          if (sheets.length === 0) {
            setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
          } else {
            setDocState({ kind: 'table', sheets });
          }
          return;
        }

        if (ext === 'csv') {
          const decoded = new TextDecoder('utf-8').decode(buffer);
          if (cancelled) return;
          const rows = decoded
            .split(/\r?\n/)
            .slice(0, 300)
            .filter((l) => l.trim().length > 0)
            .map((line) => line.split(/[,;]\s*/));
          setDocState({ kind: 'table', sheets: [{ name: 'Tableau CSV', rows }] });
          return;
        }

        if (['txt', 'md', 'json', 'log', 'xml', 'html', 'rtf'].includes(ext)) {
          const decoded = new TextDecoder('utf-8').decode(buffer);
          if (cancelled) return;
          if (ext === 'html') {
            setDocState({ kind: 'html', html: `<pre>${escapeHtml(decoded)}</pre>` });
          } else {
            setDocState({ kind: 'text', text: decoded });
          }
          return;
        }

        // Unknown / unsupported binary (e.g., encrypted .xls / .ppt)
        setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
      } catch (err) {
        console.warn('In-app document read note:', err);
        if (!cancelled) {
          setDocState({ kind: 'error', message: 'Impossible de lire ce fichier, télécharge-le' });
        }
      }
    };

    void loadDocument();
    return () => {
      cancelled = true;
    };
  }, [isOpen, fileUrl, fileName, fileSize, fileMime]);

  // Render PDF pages to canvases when loaded or zoomed
  useEffect(() => {
    if (docState.kind !== 'pdf' || !pdfDocRef.current) return;
    let cancelled = false;

    const renderPages = async () => {
      const pdf = pdfDocRef.current;
      for (let p = 1; p <= docState.numPages; p++) {
        if (cancelled) break;
        const canvas = canvasRefs.current[p];
        if (!canvas) continue;
        try {
          const page = await pdf.getPage(p);
          if (cancelled) break;
          const baseScale = Math.min(1.6, Math.max(0.8, (window.innerWidth - 40) / page.getViewport({ scale: 1 }).width));
          const viewport = page.getViewport({ scale: baseScale * zoom });
          const ctx = canvas.getContext('2d');
          if (!ctx) continue;
          canvas.width = Math.floor(viewport.width);
          canvas.height = Math.floor(viewport.height);
          await page.render({ canvasContext: ctx, canvas, viewport }).promise;
        } catch {}
      }
    };

    void renderPages();
    return () => {
      cancelled = true;
    };
  }, [docState, zoom]);

  if (!isOpen) return null;

  const goToPdfPage = (pageNum: number) => {
    if (docState.kind !== 'pdf') return;
    const clamped = Math.max(1, Math.min(docState.numPages, pageNum));
    setCurrentPage(clamped);
    setPageInput(String(clamped));
    const canvas = canvasRefs.current[clamped];
    if (canvas) {
      canvas.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  };

  const handleDownload = async () => {
    if (downloading) return;
    setDownloading(true);
    const res = await downloadChatMedia({
      url: fileUrl,
      kind: 'file',
      fileName: fileName || 'document'
    });
    setDownloading(false);
    if (res.ok) {
      onToast?.(res.label || 'Fichier enregistré', 'ok');
    } else {
      onToast?.(res.error || 'Téléchargement impossible.', 'err');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] bg-zinc-950/98 backdrop-blur-md flex flex-col animate-in fade-in"
      onClick={onClose}
    >
      {/* Top Bar */}
      <header
        className="px-3 sm:px-4 py-3 border-b border-zinc-800 bg-zinc-900/95 flex items-center justify-between gap-2 shrink-0"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-xl bg-blue-600/20 border border-blue-500/40 flex items-center justify-center text-blue-400 shrink-0">
            <FileText size={16} />
          </div>
          <div className="min-w-0">
            <p className="text-xs font-bold text-white truncate">{fileName || 'Document AUDIS'}</p>
            <p className="text-[10px] text-zinc-400">
              Lecteur intégré • {Math.round(zoom * 100)}%
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setZoom((z) => Math.max(0.6, Number((z - 0.2).toFixed(2))))}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
            title="Dézoomer"
          >
            <ZoomOut size={15} />
          </button>
          <button
            type="button"
            onClick={() => setZoom((z) => Math.min(2.4, Number((z + 0.2).toFixed(2))))}
            className="p-2 rounded-xl bg-zinc-800 hover:bg-zinc-700 text-zinc-200 cursor-pointer"
            title="Zoomer"
          >
            <ZoomIn size={15} />
          </button>

          <button
            type="button"
            onClick={handleDownload}
            disabled={downloading}
            className="px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-500 disabled:opacity-60 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
            title="Télécharger"
          >
            {downloading ? <Loader2 size={14} className="animate-spin" /> : <Download size={14} />}
            <span className="hidden sm:inline">Télécharger</span>
          </button>

          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-zinc-800 hover:bg-zinc-700 text-zinc-200 hover:text-white flex items-center justify-center cursor-pointer"
            title="Fermer"
          >
            <X size={17} />
          </button>
        </div>
      </header>

      {/* PDF Page Navigation Bar */}
      {docState.kind === 'pdf' && (
        <div
          className="px-4 py-2 border-b border-zinc-800/80 bg-zinc-900/70 flex items-center justify-center gap-3 text-xs shrink-0"
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            disabled={currentPage <= 1}
            onClick={() => goToPdfPage(currentPage - 1)}
            className="p-1.5 rounded-lg bg-zinc-800 text-zinc-200 disabled:opacity-40 cursor-pointer"
          >
            <ChevronLeft size={15} />
          </button>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const parsed = parseInt(pageInput, 10);
              if (!Number.isNaN(parsed)) goToPdfPage(parsed);
            }}
            className="flex items-center gap-1.5"
          >
            <span className="text-zinc-400">Page</span>
            <input
              type="number"
              min={1}
              max={docState.numPages}
              value={pageInput}
              onChange={(e) => setPageInput(e.target.value)}
              onBlur={() => {
                const parsed = parseInt(pageInput, 10);
                if (!Number.isNaN(parsed)) goToPdfPage(parsed);
              }}
              className="w-12 px-1.5 py-0.5 rounded-lg bg-zinc-950 border border-zinc-700 text-center text-xs text-white"
            />
            <span className="text-zinc-400">/ {docState.numPages}</span>
          </form>
          <button
            type="button"
            disabled={currentPage >= docState.numPages}
            onClick={() => goToPdfPage(currentPage + 1)}
            className="p-1.5 rounded-lg bg-zinc-800 text-zinc-200 disabled:opacity-40 cursor-pointer"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Content Area */}
      <div
        ref={pdfContainerRef}
        className="flex-1 overflow-auto p-3 sm:p-6 flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        {docState.kind === 'loading' && (
          <div className="my-auto flex flex-col items-center gap-3 text-zinc-300 text-xs">
            <Loader2 size={28} className="animate-spin text-blue-400" />
            <span>Ouverture du document dans AUDIS...</span>
          </div>
        )}

        {docState.kind === 'error' && (
          <div className="my-auto max-w-sm w-full rounded-3xl bg-zinc-900 border border-zinc-800 p-6 text-center space-y-4">
            <div className="w-12 h-12 mx-auto rounded-2xl bg-rose-500/15 border border-rose-500/30 flex items-center justify-center text-rose-400">
              <AlertCircle size={24} />
            </div>
            <p className="text-sm font-bold text-white">{docState.message}</p>
            <button
              type="button"
              onClick={handleDownload}
              className="w-full py-2.5 px-4 rounded-2xl bg-blue-600 hover:bg-blue-500 text-white text-xs font-bold flex items-center justify-center gap-2 cursor-pointer"
            >
              <Download size={15} />
              <span>Télécharger le fichier</span>
            </button>
          </div>
        )}

        {docState.kind === 'pdf' && (
          <div className="space-y-4 w-full flex flex-col items-center">
            {Array.from({ length: docState.numPages }, (_, i) => i + 1).map((pageNum) => (
              <div
                key={pageNum}
                className="bg-white rounded-xl shadow-2xl overflow-hidden border border-zinc-800"
              >
                <canvas
                  ref={(el) => {
                    canvasRefs.current[pageNum] = el;
                  }}
                />
              </div>
            ))}
          </div>
        )}

        {docState.kind === 'html' && (
          <div
            className="w-full max-w-3xl bg-white text-zinc-900 rounded-2xl shadow-2xl p-5 sm:p-8 leading-relaxed overflow-x-auto"
            style={{ fontSize: `${Math.round(14 * zoom)}px` }}
            dangerouslySetInnerHTML={{ __html: docState.html }}
          />
        )}

        {docState.kind === 'text' && (
          <pre
            className="w-full max-w-3xl bg-zinc-900 border border-zinc-800 text-zinc-100 rounded-2xl p-5 sm:p-6 whitespace-pre-wrap font-sans leading-relaxed"
            style={{ fontSize: `${Math.round(13 * zoom)}px` }}
          >
            {docState.text}
          </pre>
        )}

        {docState.kind === 'slides' && (
          <div className="w-full max-w-3xl space-y-4">
            {docState.slides.map((slide) => (
              <div
                key={slide.index}
                className="rounded-2xl bg-white text-zinc-900 p-5 sm:p-6 shadow-xl space-y-2"
                style={{ fontSize: `${Math.round(14 * zoom)}px` }}
              >
                <span className="text-[10px] font-black uppercase tracking-wider text-blue-600">
                  Diapositive {slide.index}
                </span>
                {slide.lines.map((line, idx) => (
                  <p key={idx} className="leading-snug">
                    {line}
                  </p>
                ))}
              </div>
            ))}
          </div>
        )}

        {docState.kind === 'table' && (
          <div className="w-full max-w-4xl space-y-3">
            {docState.sheets.length > 1 && (
              <div className="flex items-center gap-2 overflow-x-auto pb-1">
                {docState.sheets.map((sh, idx) => (
                  <button
                    key={sh.name}
                    type="button"
                    onClick={() => setActiveSheetIdx(idx)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold cursor-pointer ${
                      idx === activeSheetIdx
                        ? 'bg-blue-600 text-white'
                        : 'bg-zinc-900 border border-zinc-800 text-zinc-300'
                    }`}
                  >
                    {sh.name}
                  </button>
                ))}
              </div>
            )}
            <div className="rounded-2xl bg-zinc-900 border border-zinc-800 overflow-auto">
              <table
                className="w-full text-left border-collapse"
                style={{ fontSize: `${Math.round(12 * zoom)}px` }}
              >
                <tbody>
                  {(docState.sheets[activeSheetIdx]?.rows || []).map((row, rIdx) => (
                    <tr key={rIdx} className={rIdx === 0 ? 'bg-zinc-800/80 font-bold' : 'border-t border-zinc-800'}>
                      {row.map((cell, cIdx) => (
                        <td key={cIdx} className="px-3 py-2 text-zinc-200 border-r border-zinc-800/60 whitespace-nowrap">
                          {cell}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
