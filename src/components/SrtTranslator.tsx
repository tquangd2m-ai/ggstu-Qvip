import React, { useState, useRef, useEffect } from "react";
import {
  Upload,
  FileText,
  Play,
  Pause,
  Download,
  Settings,
  RefreshCw,
  X,
  Check,
  FileDown,
  Languages,
  FileJson,
  Link,
  Edit3,
  Trash2,
  Coins,
  Plus,
  Copy,
  AlertCircle,
  Scissors,
  GitMerge,
} from "lucide-react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../firebase";

interface SrtTranslatorProps {
  currentUser: any;
  setCurrentUser: any;
  showError: (msg: string) => void;
  showToast: (msg: string) => void;
  onRefillClick: () => void;
}

interface SrtSegment {
  id: number;
  timeRange: string;
  originalText: string;
  translatedText: string;
  status: "pending" | "translated" | "error";
}

interface SrtFile {
  id: string;
  name: string;
  originalContent: string;
  segments: SrtSegment[];
  status: "pending" | "translating" | "paused" | "completed" | "error";
  progress: number;
  mode?: "srt" | "text" | "edit";
}

const SUGGESTED_STYLES = [
  { label: "Đời thường, hài hước", value: "Dịch tự nhiên, đời thường, văn nói hài hước gần gũi" },
  { label: "Trang trọng, lịch sự", value: "Dịch trang trọng, lịch sự, chuẩn mực ngôn ngữ" },
  { label: "Ngắn gọn, khớp khẩu hình", value: "Dịch ngắn gọn, xúc tích, khớp độ dài âm tiết tối đa" },
  { label: "Chuẩn CNTT / Công nghệ", value: "Sử dụng chuẩn các thuật ngữ chuyên ngành Công nghệ thông tin / IT" },
  { label: "Truyền cảm hứng", value: "Giọng điệu hùng hồn, truyền cảm hứng, phù hợp thuyết trình" },
  { label: "Bay bổng, thơ mộng", value: "Văn phong bay bổng, thơ mộng, dùng cho dịch bài hát hoặc thơ" },
];

export default function SrtTranslator({
  currentUser,
  setCurrentUser,
  showError,
  showToast,
  onRefillClick,
}: SrtTranslatorProps) {
  const [files, setFiles] = useState<SrtFile[]>([]);
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [downloadTargetFile, setDownloadTargetFile] = useState<SrtFile | null>(null);

  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);

  const [targetLanguage, setTargetLanguage] = useState("Vietnamese");
  const [styleDescription, setStyleDescription] = useState("");
  const [selectedModel, setSelectedModel] = useState("gemini-3.5-flash");
  const [batchSize, setBatchSize] = useState(30);
  const [translationMode, setTranslationMode] = useState<"srt" | "text" | "edit">(
    "srt",
  );
  const [editSubMode, setEditSubMode] = useState<"split" | "merge" | "charLimit">("split");
  const [charLimitMode, setCharLimitMode] = useState<"ai" | "absolute">("ai");
  const [isProcessingCharLimit, setIsProcessingCharLimit] = useState<boolean>(false);
  const [splitCounts, setSplitCounts] = useState<Record<number, number>>({});
  const [mergeCounts, setMergeCounts] = useState<Record<number, number>>({});
  const [globalSplitCount, setGlobalSplitCount] = useState<number>(2);
  const [globalMergeCount, setGlobalMergeCount] = useState<number>(2);
  const [applyCharLimit, setApplyCharLimit] = useState<boolean>(false);
  const [targetCharLimit, setTargetCharLimit] = useState<number>(40);
  const [charLimitText, setCharLimitText] = useState<string>("40");

  const [pastedContent, setPastedContent] = useState("");
  const [showPasteModal, setShowPasteModal] = useState(false);

  const [editingTarget, setEditingTarget] = useState<{
    id: string;
    loc: "list" | "main";
  } | null>(null);
  const [tempFileName, setTempFileName] = useState("");

  const [editingSourceId, setEditingSourceId] = useState<string | null>(null);
  const [editingOutputId, setEditingOutputId] = useState<string | null>(null);
  const [tempSourceContent, setTempSourceContent] = useState("");
  const [tempOutputContent, setTempOutputContent] = useState("");

  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isProcessing, setIsProcessing] = useState(false); // Global flag to stop processing
  const processingRef = useRef(false);
  const loopInProgressRef = useRef(false);
  const [autoDownload, setAutoDownload] = useState(false);
  const autoDownloadRef = useRef(false);

  const [rateLimitCountdown, setRateLimitCountdown] = useState<number>(0);

  useEffect(() => {
    autoDownloadRef.current = autoDownload;
  }, [autoDownload]);

  useEffect(() => {
    if (!isProcessing) {
      setRateLimitCountdown(0);
    }
  }, [isProcessing]);

  useEffect(() => {
    if (rateLimitCountdown <= 0) return;
    const interval = setInterval(() => {
      setRateLimitCountdown((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          if (processingRef.current) {
            processNextBatch();
          }
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [rateLimitCountdown]);

  useEffect(() => {
    const currentActiveFile = files.find((f) => f.id === activeFileId);
    if (currentActiveFile && (currentActiveFile.mode || "srt") === translationMode) {
      // Keep the current active file because it matches the selected translationMode
      return;
    }

    const defaultPending = files.find(
      (f) => f.status !== "completed" && (f.mode || "srt") === translationMode,
    );
    if (defaultPending) {
      setActiveFileId(defaultPending.id);
    } else {
      const defaultCompleted = files.find(
        (f) => f.status === "completed" && (f.mode || "srt") === translationMode,
      );
      setActiveFileId(defaultCompleted ? defaultCompleted.id : null);
    }
  }, [translationMode, files, activeFileId]);

  // SRT Parser
  const parseSrt = (content: string, mode?: "srt" | "text" | "edit"): SrtSegment[] => {
    // Clean BOM
    let cleanContent = content;
    if (cleanContent.startsWith("\uFEFF")) {
      cleanContent = cleanContent.substring(1);
    }
    // Normalize CRLF to LF
    cleanContent = cleanContent.replace(/\r\n/g, "\n");

    if (mode === "text") {
      const lines = cleanContent.split("\n");
      return lines.map((line, index) => ({
        id: index + 1,
        timeRange: "",
        originalText: line,
        translatedText: "",
        status: line.trim() ? ("pending" as const) : ("translated" as const),
      }));
    }

    const blocks = cleanContent.trim().split(/\n\s*\n/);

    // Auto-detect if it's an SRT format (starts block with a number and has timecode '-->')
    let looksLikeSrt = false;
    if (blocks.length > 0) {
      const firstTwoLines = blocks[0].split("\n");
      if (
        firstTwoLines.length >= 2 &&
        /^\d+$/.test(firstTwoLines[0].trim()) &&
        firstTwoLines[1].includes("-->")
      ) {
        looksLikeSrt = true;
      }
    }

    if (!looksLikeSrt && cleanContent.trim()) {
      const lines = cleanContent.split("\n");
      return lines.map((line, index) => ({
        id: index + 1,
        timeRange: "",
        originalText: line,
        translatedText: "",
        status: line.trim() ? ("pending" as const) : ("translated" as const),
      }));
    }

    return blocks.map((block, index) => {
      const lines = block.split("\n");
      const id = parseInt(lines[0], 10) || index + 1;
      const timeRange = lines[1] || "";
      const originalText = lines.slice(2).join("\n");
      return {
        id,
        timeRange,
        originalText,
        translatedText: "",
        status: "pending",
      };
    });
  };

  // SRT Compiler
  const compileSrt = (
    segments: SrtSegment[],
    mode?: "srt" | "text" | "edit",
    forceAsText?: boolean,
  ): string => {
    if (
      mode === "text" ||
      forceAsText ||
      (segments.length > 0 && segments[0].timeRange === "")
    ) {
      return segments
        .map((s) => s.status === "translated" && s.translatedText !== undefined && s.translatedText !== null ? s.translatedText : s.originalText)
        .join("\n");
    }
    return (
      segments
        .map((seg) => {
          return `${seg.id}\n${seg.timeRange}\n${seg.translatedText || seg.originalText}`;
        })
        .join("\n\n") + "\n"
    );
  };

  // Helper to parse SRT timecode into start/end millisecond values
  const parseTimecode = (timeStr: string): { start: number; end: number } | null => {
    if (!timeStr) return null;
    const parts = timeStr.split("-->");
    if (parts.length !== 2) return null;
    
    const parseSingle = (s: string) => {
      const clean = s.trim().replace('.', ',');
      const match = clean.match(/(\d+):(\d+):(\d+),(\d+)/);
      if (!match) return 0;
      const hrs = parseInt(match[1], 10);
      const mins = parseInt(match[2], 10);
      const secs = parseInt(match[3], 10);
      const ms = parseInt(match[4], 10);
      return hrs * 3600000 + mins * 60000 + secs * 1000 + ms;
    };
    
    return {
      start: parseSingle(parts[0]),
      end: parseSingle(parts[1])
    };
  };

  // Helper to format millisecond count to SRT timecode element
  const formatSingleTime = (ms: number): string => {
    if (ms < 0) ms = 0;
    const hrs = Math.floor(ms / 3600000);
    const mins = Math.floor((ms % 3600000) / 60000);
    const secs = Math.floor((ms % 60000) / 1000);
    const mills = Math.floor(ms % 1000);
    
    const hrsStr = hrs.toString().padStart(2, '0');
    const minsStr = mins.toString().padStart(2, '0');
    const secsStr = secs.toString().padStart(2, '0');
    const millsStr = mills.toString().padStart(3, '0');
    return `${hrsStr}:${minsStr}:${secsStr},${millsStr}`;
  };

  // Helper to split any string into N segments of roughly equal words
  const splitTextIntoNParts = (text: string, n: number): string[] => {
    if (!text) return Array(n).fill("");
    
    const lines = text.split("\n").map(l => l.trim()).filter(Boolean);
    if (lines.length === n) {
      return lines;
    }
    
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      return Array(n).fill("");
    }
    
    if (words.length <= n) {
      const result = Array(n).fill("");
      for (let i = 0; i < words.length; i++) {
        result[i] = words[i];
      }
      return result;
    }
    
    const result: string[] = [];
    const wordsPerPart = Math.floor(words.length / n);
    let extraWords = words.length % n;
    
    let currentWordIdx = 0;
    for (let i = 0; i < n; i++) {
      const count = wordsPerPart + (extraWords > 0 ? 1 : 0);
      extraWords--;
      const partWords = words.slice(currentWordIdx, currentWordIdx + count);
      result.push(partWords.join(" "));
      currentWordIdx += count;
    }
    
    return result;
  };

  const splitTextByCharCount = (text: string, targetCount: number): string[] => {
    if (!text) return [];
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    const lines: string[] = [];
    let currentLineWords: string[] = [];
    let currentLineLength = 0;

    for (const word of words) {
      if (currentLineWords.length === 0) {
        currentLineWords.push(word);
        currentLineLength = word.length;
      } else {
        const lengthWithWord = currentLineLength + 1 + word.length;
        if (currentLineLength < targetCount) {
          currentLineWords.push(word);
          currentLineLength = lengthWithWord;
        } else {
          lines.push(currentLineWords.join(" "));
          currentLineWords = [word];
          currentLineLength = word.length;
        }
      }
    }
    if (currentLineWords.length > 0) {
      if (lines.length > 0 && currentLineLength < targetCount) {
        const lastLine = lines[lines.length - 1];
        lines[lines.length - 1] = lastLine + " " + currentLineWords.join(" ");
      } else {
        lines.push(currentLineWords.join(" "));
      }
    }
    return lines;
  };

  // Split a single segment in a file into N new sub-segments
  const splitSegment = (fileId: string, segmentId: number, numParts: number) => {
    if (numParts < 2) return;
    
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    let targetFile: SrtFile;
    let isNew = false;

    if ((translationMode === "edit" || translationMode === "srt") && file.status !== "completed") {
      const defaultPrefix = translationMode === "edit" ? "[Đã sửa] " : "[Đã dịch] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const segmentIndex = targetFile.segments.findIndex((s) => s.id === segmentId);
    if (segmentIndex === -1) return;
    
    const seg = targetFile.segments[segmentIndex];
    const parsedTime = parseTimecode(seg.timeRange);
    
    let origParts: string[];
    let transParts: string[];
    let partsToSplit = numParts;

    if (applyCharLimit) {
      origParts = splitTextByCharCount(seg.originalText, targetCharLimit);
      partsToSplit = origParts.length;
      if (partsToSplit < 2) {
        showError(`Không thể chia nhỏ hơn nữa vì độ dài dòng sẽ thấp hơn giới hạn ${targetCharLimit} ký tự!`);
        return;
      } else {
        transParts = splitTextIntoNParts(seg.translatedText || "", partsToSplit);
      }
    } else {
      origParts = splitTextIntoNParts(seg.originalText, numParts);
      transParts = splitTextIntoNParts(seg.translatedText || "", numParts);
      partsToSplit = numParts;
    }

    let newSegs: SrtSegment[] = [];
    if (parsedTime) {
      const { start, end } = parsedTime;
      const duration = end - start;
      const partDuration = duration / partsToSplit;
      
      for (let i = 0; i < partsToSplit; i++) {
        const partStart = Math.round(start + i * partDuration);
        const partEnd = Math.round(start + (i + 1) * partDuration);
        newSegs.push({
          id: 0,
          timeRange: `${formatSingleTime(partStart)} --> ${formatSingleTime(partEnd)}`,
          originalText: origParts[i] || "",
          translatedText: transParts[i] || "",
          status: seg.status,
        });
      }
    } else {
      for (let i = 0; i < partsToSplit; i++) {
        newSegs.push({
          id: 0,
          timeRange: "",
          originalText: origParts[i] || "",
          translatedText: transParts[i] || "",
          status: seg.status,
        });
      }
    }
    
    const updatedSegments = [
      ...targetFile.segments.slice(0, segmentIndex),
      ...newSegs,
      ...targetFile.segments.slice(segmentIndex + 1),
    ];
    
    const reindexedSegments = updatedSegments.map((s, idx) => ({
      ...s,
      id: idx + 1,
    }));
    
    const finalFile = {
      ...targetFile,
      segments: reindexedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }
    
    showToast("Đã chia nhỏ dòng phụ đề thành công");
  };

  // Merge K sequential segments in a file starting at segmentId
  const mergeSegments = (fileId: string, segmentId: number, numToMerge: number) => {
    if (numToMerge < 2) return;
    
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    let targetFile: SrtFile;
    let isNew = false;

    if ((translationMode === "edit" || translationMode === "srt") && file.status !== "completed") {
      const defaultPrefix = translationMode === "edit" ? "[Đã sửa] " : "[Đã dịch] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const segmentIndex = targetFile.segments.findIndex((s) => s.id === segmentId);
    if (segmentIndex === -1) return;
    
    let actualNumToMerge = numToMerge;
    if (applyCharLimit) {
      let totalLength = 0;
      let count = 0;
      for (let i = segmentIndex; i < targetFile.segments.length; i++) {
        const segLen = targetFile.segments[i].originalText.length;
        totalLength += (count > 0 ? 1 : 0) + segLen;
        count++;
        if (totalLength >= targetCharLimit) {
          break;
        }
      }
      actualNumToMerge = Math.max(2, count);
    } else {
      actualNumToMerge = Math.min(numToMerge, targetFile.segments.length - segmentIndex);
    }

    if (actualNumToMerge < 2) {
      showError("Không đủ dòng phía sau để gộp");
      return;
    }
    
    const segmentsToMerge = targetFile.segments.slice(segmentIndex, segmentIndex + actualNumToMerge);
    
    let firstStart: number | null = null;
    let lastEnd: number | null = null;
    
    for (let i = 0; i < segmentsToMerge.length; i++) {
      const parsed = parseTimecode(segmentsToMerge[i].timeRange);
      if (parsed) {
        if (firstStart === null) firstStart = parsed.start;
        lastEnd = parsed.end;
      }
    }
    
    let mergedTimeRange = "";
    if (firstStart !== null && lastEnd !== null) {
      mergedTimeRange = `${formatSingleTime(firstStart)} --> ${formatSingleTime(lastEnd)}`;
    }
    
    const mergedOrig = segmentsToMerge.map(s => s.originalText.trim()).filter(Boolean).join(" ");
    const mergedTrans = segmentsToMerge.map(s => (s.translatedText || "").trim()).filter(Boolean).join(" ");
    
    const mergedSeg: SrtSegment = {
      id: segmentId,
      timeRange: mergedTimeRange,
      originalText: mergedOrig,
      translatedText: mergedTrans,
      status: segmentsToMerge[0].status,
    };
    
    const updatedSegments = [
      ...targetFile.segments.slice(0, segmentIndex),
      mergedSeg,
      ...targetFile.segments.slice(segmentIndex + actualNumToMerge),
    ];
    
    const reindexedSegments = updatedSegments.map((s, idx) => ({
      ...s,
      id: idx + 1,
    }));
    
    const finalFile = {
      ...targetFile,
      segments: reindexedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }
    
    showToast("Đã gộp các dòng phụ đề thành công");
  };

  const mergeSegmentsUnderLimit = (segs: SrtSegment[], limit: number): SrtSegment[] => {
    const merged: SrtSegment[] = [];
    let i = 0;
    while (i < segs.length) {
      let chunk: SrtSegment[] = [segs[i]];
      let currentLen = segs[i].originalText.length;
      let j = i + 1;
      while (j < segs.length && currentLen < limit) {
        chunk.push(segs[j]);
        currentLen += 1 + segs[j].originalText.length;
        j++;
      }
      
      const startSegment = chunk[0];
      const endSegment = chunk[chunk.length - 1];
      const parsedStart = parseTimecode(startSegment.timeRange);
      const parsedEnd = parseTimecode(endSegment.timeRange);
      let timeRange = "";
      if (parsedStart && parsedEnd) {
        timeRange = `${formatSingleTime(parsedStart.start)} --> ${formatSingleTime(parsedEnd.end)}`;
      } else {
        timeRange = startSegment.timeRange;
      }
      
      const originalText = chunk.map(s => s.originalText.trim()).filter(Boolean).join(" ");
      const translatedText = chunk.map(s => (s.translatedText || "").trim()).filter(Boolean).join(" ");
      
      if (j >= segs.length && originalText.length < limit && merged.length > 0) {
        const lastMerged = merged[merged.length - 1];
        lastMerged.originalText = (lastMerged.originalText + " " + originalText).trim();
        lastMerged.translatedText = (lastMerged.translatedText + " " + translatedText).trim();
        const lastMergedParsed = parseTimecode(lastMerged.timeRange);
        if (lastMergedParsed && parsedEnd) {
          lastMerged.timeRange = `${formatSingleTime(lastMergedParsed.start)} --> ${formatSingleTime(parsedEnd.end)}`;
        }
      } else {
        merged.push({
          id: 0,
          timeRange,
          originalText,
          translatedText,
          status: startSegment.status,
        });
      }
      
      i = j;
    }
    return merged;
  };

  const splitAbsoluteByLimit = (text: string, limit: number): string[] => {
    if (!text) return [];
    const words = text.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) return [];

    const totalLen = words.join(" ").length;
    if (totalLen < limit) {
      return [words.join(" ")];
    }

    const memo = new Map<number, string[] | null>();

    const solve = (startIdx: number): string[] | null => {
      if (startIdx === words.length) return [];
      if (memo.has(startIdx)) return memo.get(startIdx)!;

      let best: string[] | null = null;

      for (let endIdx = startIdx; endIdx < words.length; endIdx++) {
        const chunk = words.slice(startIdx, endIdx + 1).join(" ");
        if (chunk.length >= limit) {
          const rest = solve(endIdx + 1);
          if (rest !== null) {
            const candidate = [chunk, ...rest];
            if (best === null || candidate.length > best.length) {
              best = candidate;
            }
          }
        }
      }

      memo.set(startIdx, best);
      return best;
    };

    const res = solve(0);
    if (res && res.length > 0) {
      return res;
    }

    return [words.join(" ")];
  };

  const runGlobalCharLimitAbsolute = async (fileId: string) => {
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    const totalChars = file.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0);
    const cost = Math.max(1, totalChars);
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(
        `⚠️ Không đủ Credit! Tính năng Sửa SRT yêu cầu ${cost} Cr cho file này (tính theo số ký tự nội dung), tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy bấm Nạp Thêm.`
      );
      if (onRefillClick) onRefillClick();
      return;
    }

    if (!currentUser.isAdmin) {
      try {
        const userDocRef = doc(
          db,
          "app_users",
          currentUser.email.toLowerCase()
        );
        const newCredits = Math.max(0, currentUser.credits - cost);
        await setDoc(userDocRef, { credits: newCredits }, { merge: true });
        setCurrentUser((prev: any) =>
          prev ? { ...prev, credits: newCredits } : null
        );
      } catch (err) {
        console.error("Credit deduction failed:", err);
      }
    }

    let targetFile: SrtFile;
    let isNew = false;

    if (file.status !== "completed") {
      const defaultPrefix = "[Đã sửa] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const mergedSegs = mergeSegmentsUnderLimit(targetFile.segments, targetCharLimit);
    const newSegments: SrtSegment[] = [];

    mergedSegs.forEach((seg) => {
      const origParts = splitAbsoluteByLimit(seg.originalText, targetCharLimit);
      const partsToSplit = origParts.length;

      if (partsToSplit <= 1) {
        newSegments.push({
          ...seg,
          originalText: seg.originalText,
          translatedText: seg.translatedText,
        });
        return;
      }

      const transParts = splitTextIntoNParts(seg.translatedText || "", partsToSplit);
      const parsedTime = parseTimecode(seg.timeRange);

      if (parsedTime) {
        const { start, end } = parsedTime;
        const totalDuration = end - start;
        const partLengths = origParts.map((p) => p.length);
        const totalLength = partLengths.reduce((a, b) => a + b, 0) || 1;

        let currentStart = start;
        for (let i = 0; i < partsToSplit; i++) {
          const partDuration = (partLengths[i] / totalLength) * totalDuration;
          const partEnd = Math.round(currentStart + partDuration);

          newSegments.push({
            id: 0,
            timeRange: `${formatSingleTime(Math.round(currentStart))} --> ${formatSingleTime(Math.round(i === partsToSplit - 1 ? end : partEnd))}`,
            originalText: origParts[i] || "",
            translatedText: transParts[i] || "",
            status: seg.status,
          });

          currentStart = partEnd;
        }
      } else {
        for (let i = 0; i < partsToSplit; i++) {
          newSegments.push({
            id: 0,
            timeRange: "",
            originalText: origParts[i] || "",
            translatedText: transParts[i] || "",
            status: seg.status,
          });
        }
      }
    });

    const reindexedSegments = newSegments.map((s, idx) => ({
      ...s,
      id: idx + 1,
    }));

    const finalFile = {
      ...targetFile,
      segments: reindexedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }

    showToast("Đã tự động căn chỉnh giới hạn ký tự Tuyệt Đối thành công!");
  };

  const runGlobalCharLimitAI = async (fileId: string) => {
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    const totalChars = file.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0);
    const cost = Math.max(1, totalChars);
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(
        `⚠️ Không đủ Credit! Tính năng Sửa SRT yêu cầu ${cost} Cr cho file này (tính theo số ký tự nội dung), tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy bấm Nạp Thêm.`
      );
      if (onRefillClick) onRefillClick();
      return;
    }

    if (!currentUser.isAdmin) {
      try {
        const userDocRef = doc(
          db,
          "app_users",
          currentUser.email.toLowerCase()
        );
        const newCredits = Math.max(0, currentUser.credits - cost);
        await setDoc(userDocRef, { credits: newCredits }, { merge: true });
        setCurrentUser((prev: any) =>
          prev ? { ...prev, credits: newCredits } : null
        );
      } catch (err) {
        console.error("Credit deduction failed:", err);
      }
    }

    setIsProcessingCharLimit(true);
    try {
      let targetFile: SrtFile;
      let isNew = false;

      if (file.status !== "completed") {
        const defaultPrefix = "[Đã sửa] ";
        const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
          ? file.name
          : `${defaultPrefix}${file.name}`;
        targetFile = {
          ...file,
          id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
          name: newName,
          status: "completed",
          progress: 100,
          mode: translationMode,
          segments: file.segments.map((s) => ({ ...s })),
        };
        isNew = true;
      } else {
        targetFile = file;
      }

      const mergedSegs = mergeSegmentsUnderLimit(targetFile.segments, targetCharLimit);
      const segmentsToProcess = mergedSegs.map((s, idx) => ({
        ...s,
        id: idx + 1,
      }));

      const batchSize = 25;
      const resultsMap: Record<number, { parts: string[]; transParts?: string[] }> = {};

      for (let i = 0; i < segmentsToProcess.length; i += batchSize) {
        const batch = segmentsToProcess.slice(i, i + batchSize);
        
        const res = await fetch("/api/gemini/split-srt-ai", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            segments: batch,
            targetCharLimit,
            model: selectedModel,
          }),
        });

        if (!res.ok) {
          const errData = await res.json();
          throw new Error(errData.error || "Lỗi khi gọi AI phân tách.");
        }

        const data = await res.json();
        const batchResults = data.result;
        if (Array.isArray(batchResults)) {
          batchResults.forEach((r: any) => {
            resultsMap[r.id] = {
              parts: r.parts || [],
              transParts: r.transParts || [],
            };
          });
        }
      }

      const newSegments: SrtSegment[] = [];

      segmentsToProcess.forEach((seg) => {
        const aiResult = resultsMap[seg.id];
        const origParts = aiResult && aiResult.parts && aiResult.parts.length > 0 
          ? aiResult.parts 
          : [seg.originalText];
        const transParts = aiResult && aiResult.transParts && aiResult.transParts.length === origParts.length 
          ? aiResult.transParts 
          : splitTextIntoNParts(seg.translatedText || "", origParts.length);

        const partsToSplit = origParts.length;

        if (partsToSplit <= 1) {
          newSegments.push({
            ...seg,
            originalText: origParts[0],
            translatedText: transParts[0],
          });
          return;
        }

        const parsedTime = parseTimecode(seg.timeRange);
        if (parsedTime) {
          const { start, end } = parsedTime;
          const totalDuration = end - start;
          const partLengths = origParts.map((p) => p.length);
          const totalLength = partLengths.reduce((a, b) => a + b, 0) || 1;

          let currentStart = start;
          for (let k = 0; k < partsToSplit; k++) {
            const partDuration = (partLengths[k] / totalLength) * totalDuration;
            const partEnd = Math.round(currentStart + partDuration);

            newSegments.push({
              id: 0,
              timeRange: `${formatSingleTime(Math.round(currentStart))} --> ${formatSingleTime(Math.round(k === partsToSplit - 1 ? end : partEnd))}`,
              originalText: origParts[k] || "",
              translatedText: transParts[k] || "",
              status: seg.status,
            });

            currentStart = partEnd;
          }
        } else {
          for (let k = 0; k < partsToSplit; k++) {
            newSegments.push({
              id: 0,
              timeRange: "",
              originalText: origParts[k] || "",
              translatedText: transParts[k] || "",
              status: seg.status,
            });
          }
        }
      });

      const reindexedSegments = newSegments.map((s, idx) => ({
        ...s,
        id: idx + 1,
      }));

      const finalFile = {
        ...targetFile,
        segments: reindexedSegments,
      };

      if (isNew) {
        setFiles((prev) => [...prev, finalFile]);
        setActiveFileId(finalFile.id);
      } else {
        setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
      }

      showToast("Đã phân tách thông minh bằng AI thành công!");
    } catch (err: any) {
      console.error(err);
      showError(`Gặp lỗi khi phân tách bằng AI: ${err.message || "Lỗi không xác định"}`);
    } finally {
      setIsProcessingCharLimit(false);
    }
  };

  // Split all segments in a file into N sub-segments automatically
  const runGlobalSplit = async (fileId: string, numParts: number) => {
    if (numParts < 2) return;
    
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    const totalChars = file.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0);
    const cost = Math.max(1, totalChars);
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(
        `⚠️ Không đủ Credit! Tính năng Sửa SRT yêu cầu ${cost} Cr cho file này (tính theo số ký tự nội dung), tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy bấm Nạp Thêm.`
      );
      if (onRefillClick) onRefillClick();
      return;
    }

    if (!currentUser.isAdmin) {
      try {
        const userDocRef = doc(
          db,
          "app_users",
          currentUser.email.toLowerCase()
        );
        const newCredits = Math.max(0, currentUser.credits - cost);
        await setDoc(userDocRef, { credits: newCredits }, { merge: true });
        setCurrentUser((prev: any) =>
          prev ? { ...prev, credits: newCredits } : null
        );
      } catch (err) {
        console.error("Credit deduction failed:", err);
      }
    }

    let targetFile: SrtFile;
    let isNew = false;

    if ((translationMode === "edit" || translationMode === "srt") && file.status !== "completed") {
      const defaultPrefix = translationMode === "edit" ? "[Đã sửa] " : "[Đã dịch] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const newSegments: SrtSegment[] = [];
    targetFile.segments.forEach((seg) => {
      const parsedTime = parseTimecode(seg.timeRange);
      
      let origParts: string[];
      let transParts: string[];
      let partsToSplit = numParts;

      if (applyCharLimit) {
        origParts = splitTextByCharCount(seg.originalText, targetCharLimit);
        partsToSplit = origParts.length;
        if (partsToSplit < 2) {
          partsToSplit = 1;
          origParts = [seg.originalText];
          transParts = [seg.translatedText || ""];
        } else {
          transParts = splitTextIntoNParts(seg.translatedText || "", partsToSplit);
        }
      } else {
        origParts = splitTextIntoNParts(seg.originalText, numParts);
        transParts = splitTextIntoNParts(seg.translatedText || "", numParts);
        partsToSplit = numParts;
      }

      if (parsedTime) {
        const { start, end } = parsedTime;
        const duration = end - start;
        const partDuration = duration / partsToSplit;
        
        for (let i = 0; i < partsToSplit; i++) {
          const partStart = Math.round(start + i * partDuration);
          const partEnd = Math.round(start + (i + 1) * partDuration);
          newSegments.push({
            id: 0,
            timeRange: `${formatSingleTime(partStart)} --> ${formatSingleTime(partEnd)}`,
            originalText: origParts[i] || "",
            translatedText: transParts[i] || "",
            status: seg.status,
          });
        }
      } else {
        for (let i = 0; i < partsToSplit; i++) {
          newSegments.push({
            id: 0,
            timeRange: "",
            originalText: origParts[i] || "",
            translatedText: transParts[i] || "",
            status: seg.status,
          });
        }
      }
    });
    
    const reindexedSegments = newSegments.map((s, idx) => ({
      ...s,
      id: idx + 1,
    }));
    
    const finalFile = {
      ...targetFile,
      segments: reindexedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }
    
    showToast("Đã tự động chia toàn bộ dòng phụ đề thành công");
  };

  // Merge all segments in a file sequentially in groups of K automatically
  const runGlobalMerge = async (fileId: string, numToMerge: number) => {
    if (numToMerge < 2) return;
    
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    const totalChars = file.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0);
    const cost = Math.max(1, totalChars);
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(
        `⚠️ Không đủ Credit! Tính năng Sửa SRT yêu cầu ${cost} Cr cho file này (tính theo số ký tự nội dung), tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy bấm Nạp Thêm.`
      );
      if (onRefillClick) onRefillClick();
      return;
    }

    if (!currentUser.isAdmin) {
      try {
        const userDocRef = doc(
          db,
          "app_users",
          currentUser.email.toLowerCase()
        );
        const newCredits = Math.max(0, currentUser.credits - cost);
        await setDoc(userDocRef, { credits: newCredits }, { merge: true });
        setCurrentUser((prev: any) =>
          prev ? { ...prev, credits: newCredits } : null
        );
      } catch (err) {
        console.error("Credit deduction failed:", err);
      }
    }

    let targetFile: SrtFile;
    let isNew = false;

    if ((translationMode === "edit" || translationMode === "srt") && file.status !== "completed") {
      const defaultPrefix = translationMode === "edit" ? "[Đã sửa] " : "[Đã dịch] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const newSegments: SrtSegment[] = [];
    const segs = targetFile.segments;
    
    if (applyCharLimit) {
      let i = 0;
      while (i < segs.length) {
        let chunk: SrtSegment[] = [segs[i]];
        let currentLength = segs[i].originalText.length;
        let j = i + 1;
        
        while (j < segs.length) {
          const nextSegLen = segs[j].originalText.length;
          if (currentLength < targetCharLimit) {
            chunk.push(segs[j]);
            currentLength += 1 + nextSegLen;
            j++;
          } else {
            if (currentLength + 1 + nextSegLen <= targetCharLimit + 20) {
              chunk.push(segs[j]);
              currentLength += 1 + nextSegLen;
              j++;
            } else {
              break;
            }
          }
        }
        
        let firstStart: number | null = null;
        let lastEnd: number | null = null;
        
        for (let k = 0; k < chunk.length; k++) {
          const parsed = parseTimecode(chunk[k].timeRange);
          if (parsed) {
            if (firstStart === null) firstStart = parsed.start;
            lastEnd = parsed.end;
          }
        }
        
        let mergedTimeRange = "";
        if (firstStart !== null && lastEnd !== null) {
          mergedTimeRange = `${formatSingleTime(firstStart)} --> ${formatSingleTime(lastEnd)}`;
        }
        
        const mergedOrig = chunk.map(s => s.originalText.trim()).filter(Boolean).join(" ");
        const mergedTrans = chunk.map(s => (s.translatedText || "").trim()).filter(Boolean).join(" ");
        
        if (newSegments.length > 0 && currentLength < targetCharLimit) {
          const lastSeg = newSegments[newSegments.length - 1];
          lastSeg.originalText = (lastSeg.originalText + " " + mergedOrig).trim();
          lastSeg.translatedText = (lastSeg.translatedText + " " + mergedTrans).trim();
          if (lastEnd !== null) {
            const parsedLast = parseTimecode(lastSeg.timeRange);
            if (parsedLast) {
              lastSeg.timeRange = `${formatSingleTime(parsedLast.start)} --> ${formatSingleTime(lastEnd)}`;
            }
          }
        } else {
          newSegments.push({
            id: 0,
            timeRange: mergedTimeRange,
            originalText: mergedOrig,
            translatedText: mergedTrans,
            status: chunk[0].status,
          });
        }
        
        i = j;
      }
    } else {
      for (let i = 0; i < segs.length; i += numToMerge) {
        const chunk = segs.slice(i, i + numToMerge);
        if (chunk.length === 0) continue;
        
        let firstStart: number | null = null;
        let lastEnd: number | null = null;
        
        for (let j = 0; j < chunk.length; j++) {
          const parsed = parseTimecode(chunk[j].timeRange);
          if (parsed) {
            if (firstStart === null) firstStart = parsed.start;
            lastEnd = parsed.end;
          }
        }
        
        let mergedTimeRange = "";
        if (firstStart !== null && lastEnd !== null) {
          mergedTimeRange = `${formatSingleTime(firstStart)} --> ${formatSingleTime(lastEnd)}`;
        }
        
        const mergedOrig = chunk.map(s => s.originalText.trim()).filter(Boolean).join(" ");
        const mergedTrans = chunk.map(s => (s.translatedText || "").trim()).filter(Boolean).join(" ");
        
        newSegments.push({
          id: 0,
          timeRange: mergedTimeRange,
          originalText: mergedOrig,
          translatedText: mergedTrans,
          status: chunk[0].status,
        });
      }
    }
    
    const reindexedSegments = newSegments.map((s, idx) => ({
      ...s,
      id: idx + 1,
    }));
    
    const finalFile = {
      ...targetFile,
      segments: reindexedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }
    
    showToast("Đã tự động gộp toàn bộ dòng phụ đề thành công");
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files) return;
    const newFiles = Array.from(e.target.files) as File[];

    newFiles.forEach((file) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const content = event.target?.result as string;
        const segments = parseSrt(content, translationMode);
        const newFileObj: SrtFile = {
          id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
          name: file.name,
          originalContent: content,
          segments,
          status: "pending",
          progress: 0,
          mode: translationMode,
        };
        setFiles((prev) => [...prev, newFileObj]);
        if (!activeFileId) setActiveFileId(newFileObj.id);
      };
      reader.readAsText(file);
    });

    if (fileInputRef.current) fileInputRef.current.value = "";
  };

  const handlePasteSubmit = () => {
    if (!pastedContent.trim()) {
      showError("Nội dung không hợp lệ");
      return;
    }
    const segments = parseSrt(pastedContent, translationMode);
    const defaultExt = translationMode === "text" ? ".txt" : ".srt";
    const fileName = tempFileName.trim()
      ? tempFileName.trim()
      : `van_ban_dan_${Date.now()}${defaultExt}`;
    const newFileObj: SrtFile = {
      id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
      name: fileName,
      originalContent: pastedContent,
      segments,
      status: "pending",
      progress: 0,
      mode: translationMode,
    };
    setFiles((prev) => [...prev, newFileObj]);
    if (!activeFileId) setActiveFileId(newFileObj.id);
    setPastedContent("");
    setTempFileName("");
    setShowPasteModal(false);
  };

  const removeFile = (id: string) => {
    setFiles((prev) => prev.filter((f) => f.id !== id));
    if (activeFileId === id) setActiveFileId(null);
  };

  const openEditSourceModal = (file: SrtFile) => {
    setEditingSourceId(file.id);
    setTempSourceContent(file.originalContent);
  };

  const openEditOutputModal = (file: SrtFile) => {
    setEditingOutputId(file.id);
    setTempOutputContent(compileSrt(file.segments, file.mode));
  };

  const downloadDirectOutput = () => {
    if (!editingOutputId) return;
    const file = files.find((f) => f.id === editingOutputId);
    if (!file) return;

    let inIframe = false;
    try {
      inIframe = window.self !== window.top;
    } catch (e) {
      inIframe = true;
    }
    if (inIframe) {
      showToast(
        "⚠️ Đang chạy trong iFrame: Nếu Tải Xuống bị trình duyệt chặn, vui lòng thu nhỏ sidebar bên phải -> click 'Mở ở tab mới'. Tạm thời bạn có thể copy nội dung trực tiếp.",
      );
    }

    const BOM = "\uFEFF";
    const contentType =
      file.mode === "text"
        ? "text/plain;charset=utf-8"
        : "text/srt;charset=utf-8";
    const blob = new Blob([BOM + tempOutputContent], { type: contentType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    let finalExt = file.mode === "text" ? ".txt" : ".srt";
    let baseName = file.name;
    if (baseName.includes("."))
      baseName = baseName.substring(0, baseName.lastIndexOf("."));
    a.download = `[Translated]_${baseName}${finalExt}`;
    a.style.display = "none";
    document.body.appendChild(a);
    a.click();
    setTimeout(() => {
      document.body.removeChild(a);
      URL.revokeObjectURL(url);
    }, 200);
  };

  const handleEditOutputSubmit = () => {
    if (!editingOutputId) return;
    const file = files.find((f) => f.id === editingOutputId);
    if (!file) return;
    const segments = parseSrt(tempOutputContent, file.mode);
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id === editingOutputId) {
          return {
            ...f,
            segments: f.segments.map((s, idx) => {
              // For text mode, it's just 1 segment anyway. For SRT, we do our best to map reverse.
              const newTrans = segments[idx]?.originalText || "";
              return {
                ...s,
                translatedText: newTrans,
                status: "translated" as const,
              };
            }),
          };
        }
        return f;
      }),
    );
    setEditingOutputId(null);
  };

  const handleEditSourceSubmit = () => {
    if (!editingSourceId) return;
    const file = files.find((f) => f.id === editingSourceId);
    if (!file) return;
    const segments = parseSrt(tempSourceContent, file.mode);
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id === editingSourceId) {
          return {
            ...f,
            originalContent: tempSourceContent,
            segments,
            status: "pending",
            progress: 0,
          };
        }
        return f;
      }),
    );
    setEditingSourceId(null);
  };

  const toggleTranslation = () => {
    if (isProcessing) {
      setIsProcessing(false);
      processingRef.current = false;
      showToast("Đã tạm dừng quá trình dịch.");
      setFiles((prev) =>
        prev.map((f) =>
          f.status === "translating" ? { ...f, status: "paused" } : f,
        ),
      );
    } else {
      setIsProcessing(true);
      processingRef.current = true;
      processNextBatch();
    }
  };

  const translateFileNow = (id: string) => {
    setFiles((prev) => {
      const target = prev.find((f) => f.id === id);
      if (!target) return prev;
      const rest = prev
        .filter((f) => f.id !== id)
        .map((f) =>
          f.status === "translating" ? { ...f, status: "paused" as const } : f,
        );
      return [{ ...target, status: "translating" as const }, ...rest];
    });

    if (!isProcessing) {
      setIsProcessing(true);
      processingRef.current = true;
    }
    // Set timeout to allow state to update then process
    if (processingRef.current) {
      setTimeout(processNextBatch, 100);
    }
  };

  const pauseFile = (id: string) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === id && f.status === "translating"
          ? { ...f, status: "paused" as const }
          : f,
      ),
    );
    setIsProcessing(false);
    processingRef.current = false;
  };

  const processNextBatch = async () => {
    if (!processingRef.current) {
      loopInProgressRef.current = false;
      return;
    }
    if (loopInProgressRef.current) {
      return;
    }
    loopInProgressRef.current = true;

    let currentFile: any = null;
    let segmentsToTranslate: any[] = [];

    try {
      const currentFiles = filesRef.current;

      // Find the first file that is translating or pending in current mode
      currentFile = currentFiles.find(
        (f) => f.status === "translating" || (f.status === "pending" && (f.mode || "srt") === translationMode),
      );

      if (!currentFile) {
        currentFile = currentFiles.find(
          (f) => f.status === "pending" && (f.mode || "srt") === translationMode,
        );
      }

      if (!currentFile) {
        setIsProcessing(false);
        processingRef.current = false;
        loopInProgressRef.current = false;
        showToast("Đã hoàn thành toàn bộ file trong danh sách!");
        return;
      }

      if (currentFile.status === "pending") {
        updateFile(currentFile.id, { status: "translating" });
        setActiveFileId(currentFile.id);
        currentFile.status = "translating";
      }

      segmentsToTranslate = currentFile.segments
        .filter((s) => s.status === "pending" || s.status === "error")
        .slice(0, batchSize);

      if (segmentsToTranslate.length === 0) {
        updateFile(currentFile.id, { status: "completed", progress: 100 });
        if (autoDownloadRef.current) {
          setTimeout(() => downloadSrt(currentFile), 500);
        }
        setTimeout(() => {
          loopInProgressRef.current = false;
          processNextBatch();
        }, 800);
        return;
      }

      const totalChars = segmentsToTranslate.reduce((sum, s) => sum + (s.originalText || "").length, 0);
      const cost = Math.max(1, totalChars);
      if (!currentUser.isAdmin && currentUser.credits < cost) {
        showError(
          `⚠️ Không đủ Credit! Quá trình này yêu cầu ${cost} Cr, tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy bấm Nạp Thêm.`,
        );
        if (onRefillClick) onRefillClick();
        setIsProcessing(false);
        processingRef.current = false;
        loopInProgressRef.current = false;
        setFiles((prev) =>
          prev.map((f) =>
            f.status === "translating" ? { ...f, status: "paused" as const } : f,
          ),
        );
        return;
      }

      // Call API with sequential, safe, temporary 0-based indices as IDs
      const payload = {
        targetLanguage,
        styleDescription,
        model: selectedModel,
        mode: currentFile.mode || "srt",
        segments: segmentsToTranslate.map((s, idx) => ({
          id: idx,
          text: s.originalText,
        })),
      };

      const res = await fetch("/api/gemini/translate-srt-batch", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const resText = await res.text();
      let data: any;
      try {
        data = JSON.parse(resText);
      } catch (parseErr) {
        data = { error: resText || `Yêu cầu thất bại với trạng thái ${res.status}` };
      }

      if (!res.ok) {
        const errObj = new Error(data.error || "Translation failed");
        (errObj as any).status = res.status || data.status;
        throw errObj;
      }

      // Deduct credit
      if (!currentUser.isAdmin) {
        try {
          const userDocRef = doc(
            db,
            "app_users",
            currentUser.email.toLowerCase(),
          );
          const newCredits = Math.max(0, currentUser.credits - cost);
          await setDoc(userDocRef, { credits: newCredits }, { merge: true });
          setCurrentUser((prev: any) =>
            prev ? { ...prev, credits: newCredits } : null,
          );
        } catch (err) {
          console.error("Credit deduction failed:", err);
        }
      }

      const translatedSegments = data.result; // Array of {id, translatedText}
      if (!translatedSegments || !Array.isArray(translatedSegments)) {
        throw new Error("Dữ liệu dịch trả về không đúng định dạng Array từ máy chủ");
      }

      // Update segments in state
      setFiles((prev) => {
        let hasCompleted = false;

        const updated = prev.map((f) => {
          if (f.id === currentFile!.id) {
            const updatedSegs = f.segments.map((seg) => {
              // Find the index of this segment in segmentsToTranslate
              const indexInBatch = segmentsToTranslate.findIndex((s) => s.id === seg.id);
              if (indexInBatch !== -1) {
                // Find matching translation from the AI by its sequential index id
                const transSeg = translatedSegments.find(
                  (t: any) => t.id === indexInBatch,
                );
                if (transSeg) {
                  return {
                    ...seg,
                    translatedText: transSeg.translatedText || "",
                    status: "translated" as const,
                  };
                }
              }
              return seg;
            });
            const completedCount = updatedSegs.filter(
              (s) => s.status === "translated",
            ).length;
            const progress = Math.round(
              (completedCount / updatedSegs.length) * 100,
            );

            if (progress >= 100) {
              hasCompleted = true;
              return {
                ...f,
                segments: updatedSegs,
                status: "completed" as const,
                progress: 100,
              };
            }

            return { ...f, segments: updatedSegs, progress };
          }
          return f;
        });

        if (hasCompleted) {
          const completedFile = updated.find((f) => f.id === currentFile!.id);
          if (completedFile) {
            if (autoDownloadRef.current) {
              setTimeout(() => downloadSrt(completedFile), 500);
            }
            setTimeout(() => setActiveFileId(completedFile.id), 0);
          }
        }
        return updated;
      });

      // Delay slightly to avoid rate limit, then process next batch
      setTimeout(() => {
        loopInProgressRef.current = false;
        processNextBatch();
      }, 1000); // 1s delay between batches

    } catch (err: any) {
      console.error("Batch error", err);
      loopInProgressRef.current = false;

      const isRateLimitOrUnavailable =
        err.status === 429 ||
        err.status === 503 ||
        err.message?.includes("503") ||
        err.message?.includes("429") ||
        err.message?.includes("UNAVAILABLE") ||
        err.message?.toLowerCase().includes("high demand") ||
        err.message?.toLowerCase().includes("rate limit") ||
        err.message?.toLowerCase().includes("quota");

      if (isRateLimitOrUnavailable) {
        let secondsToWait = 60; // default 60s for quota / rate limits
        const match =
          err.message?.match(/Please retry in ([\d.]+)\s*s/i) ||
          err.message?.match(/Please retry in ([\d.]+)\s*seconds/i);
        if (match && match[1]) {
          const parsedSecs = parseFloat(match[1]);
          if (!isNaN(parsedSecs)) {
            secondsToWait = Math.ceil(parsedSecs) + 2; // add 2s buffer
          }
        }
        setRateLimitCountdown(secondsToWait);
        showToast(
          `Hệ thống bận (API Rate Limit). Sẽ tự động tiếp tục sau ${secondsToWait} giây...`,
        );
        return;
      }

      // For other errors, mark as error and PAUSE processing
      setFiles((prev) =>
        prev.map((f) => {
          if (f.id === currentFile!.id) {
            const updatedSegs = f.segments.map((seg) => {
              if (segmentsToTranslate.find((s) => s.id === seg.id)) {
                return { ...seg, status: "error" as const };
              }
              return seg;
            });
            return { ...f, segments: updatedSegs, status: "paused" as const };
          }
          return f;
        }),
      );

      setIsProcessing(false);
      processingRef.current = false;
      showError(
        `Lỗi khi dịch (File ${currentFile.name}): ${err.message || "Lỗi không xác định"}. Quá trình dịch đã tạm dừng. Bạn có thể bấm "Dịch Ngay" để thử lại.`,
      );
    }
  };

  // Keep ref up to date
  useEffect(() => {
    if (isProcessing && !processingRef.current) {
      processingRef.current = true;
      processNextBatch();
    }
  }, [files, isProcessing]);

  const updateFile = (id: string, updates: Partial<SrtFile>) => {
    setFiles((prev) =>
      prev.map((f) => (f.id === id ? { ...f, ...updates } : f)),
    );
  };

  const handleOriginalTextEdit = (
    fileId: string,
    segId: number,
    newText: string,
  ) => {
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    let targetFile: SrtFile;
    let isNew = false;

    if ((translationMode === "edit" || translationMode === "srt") && file.status !== "completed") {
      const defaultPrefix = translationMode === "edit" ? "[Đã sửa] " : "[Đã dịch] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const updatedSegments = targetFile.segments.map((s) =>
      s.id === segId ? { ...s, originalText: newText } : s,
    );

    const finalFile = {
      ...targetFile,
      segments: updatedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }
  };

  const handleSegmentEdit = (
    fileId: string,
    segId: number,
    newText: string,
  ) => {
    const file = files.find((f) => f.id === fileId);
    if (!file) return;

    let targetFile: SrtFile;
    let isNew = false;

    if ((translationMode === "edit" || translationMode === "srt") && file.status !== "completed") {
      const defaultPrefix = translationMode === "edit" ? "[Đã sửa] " : "[Đã dịch] ";
      const newName = file.name.startsWith("[Đã sửa] ") || file.name.startsWith("[Đã dịch] ")
        ? file.name
        : `${defaultPrefix}${file.name}`;
      targetFile = {
        ...file,
        id: Date.now().toString() + Math.random().toString(36).substr(2, 5),
        name: newName,
        status: "completed",
        progress: 100,
        mode: translationMode,
        segments: file.segments.map((s) => ({ ...s })),
      };
      isNew = true;
    } else {
      targetFile = file;
    }

    const updatedSegments = targetFile.segments.map((s) =>
      s.id === segId
        ? { ...s, translatedText: newText, status: "translated" as const }
        : s,
    );

    const finalFile = {
      ...targetFile,
      segments: updatedSegments,
    };

    if (isNew) {
      setFiles((prev) => [...prev, finalFile]);
      setActiveFileId(finalFile.id);
    } else {
      setFiles((prev) => prev.map((f) => (f.id === fileId ? finalFile : f)));
    }
  };

  const downloadSrt = (file: SrtFile, forceFormat?: "srt" | "txt") => {
    try {
      let inIframe = false;
      try {
        inIframe = window.self !== window.top;
      } catch (e) {
        inIframe = true;
      }
      if (inIframe) {
        showToast(
          "⚠️ Đang chạy trong iFrame: Nếu Tải Xuống bị trình duyệt chặn, vui lòng thu nhỏ sidebar bên phải -> click 'Mở ở tab mới'. Tạm thời bạn có thể dùng nút Copy.",
        );
      }

      const fileMode = file.mode || "srt";
      let format: "srt" | "txt" = "srt";
      if (fileMode === "text") {
        format = "txt";
      } else {
        format = forceFormat || "srt";
      }

      const srtContent = compileSrt(file.segments, file.mode, format === "txt");
      // Prepend UTF-8 BOM to ensure subtitle players and text editors can read non-ASCII (Vietnamese) chars properly
      const BOM = "\uFEFF";
      const contentType =
        format === "txt"
          ? "text/plain;charset=utf-8"
          : "text/srt;charset=utf-8";
      const blob = new Blob([BOM + srtContent], { type: contentType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;

      let finalExt = format === "txt" ? ".txt" : ".srt";
      let baseName = file.name;
      if (baseName.includes(".")) {
        baseName = baseName.substring(0, baseName.lastIndexOf("."));
      }

      a.download = `[Translated]_${baseName}${finalExt}`;
      a.style.display = "none";
      document.body.appendChild(a);
      a.click();
      setTimeout(() => {
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
      }, 200);
    } catch (err) {
      console.error("Lỗi download", err);
    }
  };

  const handleDownloadClick = (file: SrtFile) => {
    if (file.mode === "text") {
      downloadSrt(file, "txt");
    } else {
      setDownloadTargetFile(file);
    }
  };

  const copyToClipboard = (file: SrtFile) => {
    try {
      const content = compileSrt(file.segments, file.mode);
      navigator.clipboard.writeText(content);
      showToast("Đã sao chép nội dung vào bộ nhớ tạm!");
    } catch (err) {
      showError("Không copy được. Hãy bấm sửa bản dịch để xem và tự copy.");
    }
  };

  const convertToSrtTranslation = (fileId: string) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== fileId) return f;
        return {
          ...f,
          mode: "srt",
          status: "pending",
          progress: 0,
        };
      })
    );
    setTranslationMode("srt");
    showToast("Đã chuyển toàn bộ nội dung sang cấu hình dịch srt");
  };

  const convertToSrtEdit = (fileId: string) => {
    setFiles((prev) =>
      prev.map((f) => {
        if (f.id !== fileId) return f;
        return {
          ...f,
          mode: "edit",
          status: "pending",
          progress: 0,
        };
      })
    );
    setTranslationMode("edit");
    showToast("Đã chuyển toàn bộ nội dung sang cấu hình sửa srt");
  };

  const saveTranslatedFile = (file: SrtFile) => {
    setFiles((prev) =>
      prev.map((f) =>
        f.id === file.id
          ? { ...f, status: "completed" as const, progress: 100 }
          : f,
      ),
    );

    if (autoDownloadRef.current) {
      setTimeout(() => downloadSrt(file), 500);
    }

    setTimeout(() => setActiveFileId(file.id), 0);

    showToast("Lưu bản dịch thành công!");
  };

  const getStatusColor = (status: string) => {
    switch (status) {
      case "completed":
        return "text-emerald-400 bg-emerald-400/10 border-emerald-400/20";
      case "translating":
        return "text-fuchsia-400 bg-fuchsia-400/10 border-fuchsia-400/20";
      case "paused":
        return "text-amber-400 bg-amber-400/10 border-amber-400/20";
      case "error":
        return "text-rose-400 bg-rose-400/10 border-rose-400/20";
      default:
        return "text-neutral-400 bg-neutral-800 border-neutral-700";
    }
  };

  const activeFile = files.find((f) => f.id === activeFileId);

  const pendingFiles = files.filter(
    (f) => (f.mode || "srt") === translationMode && f.status !== "completed",
  );
  const completedFiles = files.filter(
    (f) => f.status === "completed" && (f.mode || "srt") === translationMode,
  );

  return (
    <div className="w-full h-full flex flex-col bg-[#0a0a0a] text-white overflow-hidden pb-0">
      <div className="w-full flex-1 flex flex-col sm:flex-row p-4 gap-4 overflow-hidden">
        {/* Sidebar: Config & File List */}
        <div className="w-full sm:w-80 flex flex-col gap-4 overflow-y-auto shrink-0 pr-2 custom-scrollbar">
          {/* USER CREDIT BOX (CONTENT WORKSPACE STYLE) */}
          <div className="border-2 border-[#141414] bg-amber-100 p-4 shadow-[3px_3px_0px_#141414] flex flex-col gap-2.5 select-none animate-fade-in text-[#141414]">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-1.5 min-w-0">
                <div className="w-5 h-5 rounded-full bg-[#141414] flex items-center justify-center shrink-0">
                  <span className="text-yellow-400 font-mono text-[9px] font-black">💰</span>
                </div>
                <span className="text-[10px] font-black font-sans uppercase tracking-tight text-[#141414]/90 truncate">
                  SỐ DƯ TÀI KHOẢN
                </span>
              </div>
              {currentUser && currentUser.isAdmin && (
                <span className="text-[7.5px] bg-[#141414] text-[#E4E3E0] px-1 font-bold rounded uppercase shrink-0">
                  Admin
                </span>
              )}
            </div>

            <div className="flex items-end justify-between gap-1.5 mt-0.5">
              <div className="flex flex-col min-w-0 flex-1">
                <span className="text-[17px] font-mono font-black text-[#141414] tracking-tight truncate">
                  {currentUser
                    ? currentUser.credits?.toLocaleString("vi-VN") || 0
                    : "0"} <span className="text-xs font-bold text-neutral-600">Cr</span>
                </span>
                <span className="text-[8.5px] font-sans italic text-neutral-500 mt-0.5 whitespace-nowrap">
                  Dùng cho xử lý Dịch Thuật
                </span>
              </div>

              {onRefillClick && (
                <button
                  type="button"
                  onClick={onRefillClick}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-mono font-black text-[9.5px] uppercase py-1.5 px-3 border-2 border-[#141414] shadow-[2px_2px_0px_#141414] active:translate-x-[0.5px] active:translate-y-[0.5px] cursor-pointer shrink-0 rounded-none transition"
                >
                  ⚡ Nạp thêm
                </button>
              )}
            </div>
          </div>

          {/* Config */}
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col gap-4">
            <h3 className="font-bold flex items-center gap-2 text-sm text-neutral-300">
              <Settings className="w-4 h-4" /> Cấu hình Dịch Thuật
            </h3>

            <div className="flex flex-col gap-1.5 border-b border-neutral-800 pb-4">
              <label className="text-xs text-neutral-500">Chế độ hoạt động</label>
              <div className="flex bg-black rounded-lg p-1 border border-neutral-800 gap-1">
                <button
                  onClick={() => setTranslationMode("srt")}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${translationMode === "srt" ? "bg-fuchsia-600 text-white" : "text-neutral-400 hover:text-white"}`}
                >
                  Dịch SRT
                </button>
                <button
                  onClick={() => setTranslationMode("text")}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${translationMode === "text" ? "bg-emerald-600 text-white" : "text-neutral-400 hover:text-white"}`}
                >
                  Dịch Văn Bản
                </button>
                <button
                  onClick={() => setTranslationMode("edit")}
                  className={`flex-1 py-1.5 text-xs font-semibold rounded-md transition-all ${translationMode === "edit" ? "bg-blue-600 text-white" : "text-neutral-400 hover:text-white"}`}
                >
                  Sửa SRT
                </button>
              </div>
              <p className="text-[10px] text-neutral-500 mt-1">
                {translationMode === "srt"
                  ? "* Giữ nguyên timecode, dùng cho Dịch Phụ đề SRT"
                  : translationMode === "text"
                    ? "* Tối ưu ngữ cảnh, dịch hay hơn, dùng cho Văn bản thường"
                    : "* Chỉnh sửa, chia nhỏ hoặc gộp dòng phụ đề theo thời gian"}
              </p>
            </div>

            {translationMode === "edit" && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-neutral-500 font-semibold text-blue-400">Chế độ chỉnh sửa</label>
                  <div className="flex bg-black rounded-lg p-1 border border-neutral-800 gap-1 flex-wrap md:flex-nowrap">
                    <button
                      onClick={() => setEditSubMode("split")}
                      className={`flex-1 py-1.5 text-[11px] font-semibold rounded-md transition-all ${editSubMode === "split" ? "bg-blue-600 text-white" : "text-neutral-400 hover:text-white"}`}
                    >
                      Chia srt
                    </button>
                    <button
                      onClick={() => setEditSubMode("merge")}
                      className={`flex-1 py-1.5 text-[11px] font-semibold rounded-md transition-all ${editSubMode === "merge" ? "bg-indigo-600 text-white" : "text-neutral-400 hover:text-white"}`}
                    >
                      Gộp srt
                    </button>
                    <button
                      onClick={() => setEditSubMode("charLimit")}
                      className={`flex-1 py-1.5 text-[11px] font-semibold rounded-md transition-all ${editSubMode === "charLimit" ? "bg-emerald-600 text-white" : "text-neutral-400 hover:text-white"}`}
                    >
                      Giới hạn ký tự
                    </button>
                  </div>
                  <p className="text-[10px] text-neutral-500 mt-0.5">
                    {editSubMode === "split" && "* Tách một dòng phụ đề thành nhiều dòng nhỏ hơn đồng đều theo thời gian"}
                    {editSubMode === "merge" && "* Gộp nhiều dòng phụ đề liền kề lại với nhau và tự động ghép thời gian"}
                    {editSubMode === "charLimit" && "* Tự động chia/gộp căn chỉnh các dòng srt theo số ký tự giới hạn đã chọn"}
                  </p>
                </div>

                {/* Configuration for global automatic split/merge */}
                {editSubMode !== "charLimit" ? (
                  <div className="flex flex-col gap-1.5 mt-2 border-t border-neutral-800 pt-3">
                    <label className="text-xs text-neutral-400 font-semibold">
                      {editSubMode === "split" ? "Số lượng dòng chia mỗi đoạn" : "Số lượng dòng gộp mỗi đoạn"}
                    </label>
                    <div className="flex items-center gap-2">
                      <div className="flex bg-neutral-950 border border-neutral-800 rounded-lg p-0.5 flex-1">
                        {[2, 3, 4, 5].map((val) => (
                          <button
                            key={val}
                            onClick={() => {
                              if (editSubMode === "split") {
                                setGlobalSplitCount(val);
                              } else {
                                setGlobalMergeCount(val);
                              }
                            }}
                            className={`flex-1 py-1 text-xs font-mono rounded-md transition-all ${
                              (editSubMode === "split" ? globalSplitCount : globalMergeCount) === val
                                ? editSubMode === "split" ? "bg-blue-600 text-white" : "bg-indigo-600 text-white"
                                : "text-neutral-500 hover:text-white"
                            }`}
                          >
                            {val}
                          </button>
                        ))}
                      </div>
                      {/* Custom input */}
                      <input
                        type="number"
                        min="2"
                        max="50"
                        value={editSubMode === "split" ? globalSplitCount : globalMergeCount}
                        onChange={(e) => {
                          const val = parseInt(e.target.value, 10);
                          if (!isNaN(val) && val >= 2) {
                            if (editSubMode === "split") {
                              setGlobalSplitCount(val);
                            } else {
                              setGlobalMergeCount(val);
                            }
                          }
                        }}
                        className="bg-black border border-neutral-800 rounded p-1 text-xs w-14 text-center focus:border-blue-500 outline-none font-mono text-white"
                      />
                    </div>
                    <p className="text-[10px] text-neutral-500">
                      {editSubMode === "split"
                        ? `* Toàn bộ nội dung trong file sẽ tự động chia nhỏ mỗi dòng gốc thành ${globalSplitCount} dòng.`
                        : `* Toàn bộ nội dung trong file sẽ tự động gộp tuần tự từng cụm ${globalMergeCount} dòng lại với nhau.`}
                    </p>
                  </div>
                ) : (
                  <div className="flex flex-col gap-3 mt-3 border-t border-neutral-800 pt-3">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs text-neutral-400 font-semibold">Giới hạn ký tự 1 dòng:</span>
                      <input
                        type="text"
                        value={charLimitText}
                        onChange={(e) => {
                          const raw = e.target.value.replace(/\D/g, ""); // Allow only digits
                          setCharLimitText(raw);
                          if (raw !== "") {
                            const num = parseInt(raw, 10);
                            if (num > 0) {
                              setTargetCharLimit(num);
                            }
                          }
                        }}
                        onBlur={() => {
                          let num = parseInt(charLimitText, 10);
                          if (isNaN(num) || num < 10) {
                            num = 10;
                          } else if (num > 300) {
                            num = 300;
                          }
                          setCharLimitText(String(num));
                          setTargetCharLimit(num);
                        }}
                        className="bg-black border border-neutral-800 rounded p-1 text-xs w-16 text-center focus:border-emerald-500 outline-none font-mono text-white"
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-neutral-500 font-semibold">Cơ chế xử lý:</label>
                      <div className="flex bg-neutral-950 rounded-lg p-0.5 border border-neutral-900 gap-1">
                        <button
                          onClick={() => setCharLimitMode("ai")}
                          className={`flex-1 py-1 text-xs font-semibold rounded-md transition-all ${charLimitMode === "ai" ? "bg-emerald-600 text-white" : "text-neutral-500 hover:text-white"}`}
                        >
                          ✨ Ký tự AI
                        </button>
                        <button
                          onClick={() => setCharLimitMode("absolute")}
                          className={`flex-1 py-1 text-xs font-semibold rounded-md transition-all ${charLimitMode === "absolute" ? "bg-emerald-600/60 text-white" : "text-neutral-500 hover:text-white"}`}
                        >
                          🎯 Ký tự tuyệt đối
                        </button>
                      </div>
                    </div>

                    <div className="bg-neutral-950/40 border border-neutral-900 rounded-lg p-2.5 mt-1 text-[11px] text-neutral-400 space-y-2">
                      {charLimitMode === "ai" ? (
                        <>
                          <p className="text-emerald-400 font-medium font-semibold">✨ Ký tự AI:</p>
                          <p className="leading-relaxed">
                            • Độ dài mỗi dòng <strong>tuyệt đối không thấp hơn</strong> giới hạn ({targetCharLimit} ký tự).
                          </p>
                          <p className="leading-relaxed">
                            • Sử dụng mô hình AI ({selectedModel}) thông minh để phân tách đoạn phụ đề sao cho trọn nghĩa, đảm bảo không vượt quá giới hạn quá 20 ký tự (tối đa {targetCharLimit + 20} ký tự/dòng).
                          </p>
                        </>
                      ) : (
                        <>
                          <p className="text-teal-400 font-medium font-semibold">🎯 Ký tự tuyệt đối:</p>
                          <p className="leading-relaxed">
                            • Chia chuẩn chính xác 100% số lượng ký tự {targetCharLimit} cho mỗi dòng.
                          </p>
                          <p className="leading-relaxed">
                            • Đảm bảo đúng ngữ pháp của từ cuối cùng ở mỗi dòng srt (chỉ ngắt dòng ở khoảng trắng, không cắt đôi từ), chênh lệch tối đa chỉ 1-2 ký tự so với giới hạn.
                          </p>
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* RUN Button */}
                {activeFile && (
                  <div className="mt-3 border-t border-neutral-800 pt-3">
                    <button
                      disabled={editSubMode === "charLimit" && isProcessingCharLimit}
                      onClick={() => {
                        if (editSubMode === "split") {
                          runGlobalSplit(activeFile.id, globalSplitCount);
                        } else if (editSubMode === "merge") {
                          runGlobalMerge(activeFile.id, globalMergeCount);
                        } else if (editSubMode === "charLimit") {
                          if (charLimitMode === "ai") {
                            runGlobalCharLimitAI(activeFile.id);
                          } else {
                            runGlobalCharLimitAbsolute(activeFile.id);
                          }
                        }
                      }}
                      className={`w-full py-2.5 rounded-lg text-xs font-bold uppercase transition-all flex items-center justify-center gap-2 shadow-md border ${
                        editSubMode === "split"
                          ? "bg-blue-600/20 text-blue-400 hover:bg-blue-600/35 border-blue-500/30 hover:text-white"
                          : editSubMode === "merge"
                            ? "bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600/35 border-indigo-500/30 hover:text-white"
                            : "bg-emerald-600/20 text-emerald-400 hover:bg-emerald-600/35 border-emerald-500/30 hover:text-white disabled:opacity-50 disabled:cursor-not-allowed"
                      }`}
                    >
                      {editSubMode === "charLimit" && isProcessingCharLimit ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" /> Đang xử lý...
                        </>
                      ) : (
                        <>
                          <Play className="w-3.5 h-3.5 fill-current" /> Run (Chạy tự động - Phí: {Math.max(1, activeFile.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0)).toLocaleString("vi-VN")} Cr)
                        </>
                      )}
                    </button>
                  </div>
                )}
              </>
            )}

            {translationMode !== "edit" && (
              <>
                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-neutral-500">Ngôn ngữ đích</label>
                  <input
                    list="languages"
                    value={targetLanguage}
                    onChange={(e) => setTargetLanguage(e.target.value)}
                    className="bg-black border border-neutral-800 rounded p-2 text-sm focus:border-fuchsia-500 outline-none"
                    placeholder="VD: Vietnamese, English..."
                  />
                  <datalist id="languages">
                    <option value="Vietnamese" />
                    <option value="English" />
                    <option value="Spanish" />
                    <option value="French" />
                    <option value="German" />
                    <option value="Chinese (Simplified)" />
                    <option value="Chinese (Traditional)" />
                    <option value="Japanese" />
                    <option value="Korean" />
                    <option value="Russian" />
                    <option value="Portuguese" />
                    <option value="Italian" />
                    <option value="Arabic" />
                    <option value="Hindi" />
                    <option value="Indonesian" />
                    <option value="Thai" />
                    <option value="Turkish" />
                    <option value="Dutch" />
                    <option value="Polish" />
                  </datalist>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-neutral-500">
                    Mô tả văn phong
                  </label>
                  <textarea
                    value={styleDescription}
                    onChange={(e) => setStyleDescription(e.target.value)}
                    className="bg-black border border-neutral-800 rounded p-2 text-sm focus:border-fuchsia-500 outline-none h-20 resize-none"
                    placeholder="VD: Dịch ngữ cảnh phim hành động, giữ nguyên tên riêng..."
                  />
                  <div className="flex flex-wrap gap-1 mt-1">
                    <span className="text-[10px] text-neutral-500 w-full mb-0.5">💡 Gợi ý nhanh:</span>
                    {SUGGESTED_STYLES.map((style, idx) => (
                      <button
                        key={idx}
                        type="button"
                        onClick={() => setStyleDescription(style.value)}
                        className="text-[10px] bg-neutral-800 hover:bg-fuchsia-950 hover:text-fuchsia-300 border border-neutral-700 hover:border-fuchsia-700 px-2 py-0.5 rounded-full transition-all text-neutral-300 cursor-pointer"
                      >
                        {style.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-neutral-500">Model dịch</label>
                  <select
                    value={selectedModel}
                    onChange={(e) => setSelectedModel(e.target.value)}
                    className="bg-black border border-neutral-800 rounded p-2 text-sm focus:border-fuchsia-500 outline-none"
                  >
                    <option value="gemini-3.5-flash">
                      Gemini 3.5 Flash (Tối ưu & Nhanh)
                    </option>
                    <option value="gemini-3.1-pro-preview">
                      Gemini 3.1 Pro (Phức tạp & Suy luận)
                    </option>
                    <option value="gemini-3.1-flash-lite">
                      Gemini 3.1 Flash-Lite (Siêu tốc)
                    </option>
                  </select>
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-xs text-neutral-500">
                    Số phân cảnh/dòng mỗi lần dịch (Tránh quá tải)
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="100"
                    value={batchSize}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      setBatchSize(isNaN(val) ? 30 : Math.min(100, Math.max(1, val)));
                    }}
                    className="bg-black border border-[#1c1c1c] rounded p-2 text-sm focus:border-fuchsia-500 outline-none font-sans"
                  />
                  <p className="text-[10px] text-neutral-500">
                    * Mặc định khuyên dùng: <b>20 - 40 dòng</b>. Việc dịch các phần nhỏ giúp giảm thiểu khả năng quá tải hoặc thất lạc các phân cảnh khi file quá dài.
                  </p>
                </div>
              </>
            )}

            {/* Credit Info Box inside Config */}
            <div className="bg-neutral-950/60 border border-neutral-800/80 rounded-lg p-3 text-xs text-neutral-400 space-y-1 mt-2">
              <div className="flex justify-between items-center text-[11px] font-bold text-neutral-300 uppercase tracking-wider">
                <span>Chi phí ước tính:</span>
                <span className="text-amber-400 font-mono text-xs">
                  {translationMode === "edit"
                    ? activeFile
                      ? Math.max(1, activeFile.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0)).toLocaleString("vi-VN")
                      : "0"
                    : activeFile
                      ? activeFile.segments.filter((s) => s.status === "pending" || s.status === "error").reduce((sum, s) => sum + (s.originalText || "").length, 0).toLocaleString("vi-VN")
                      : "0"
                  } Cr
                </span>
              </div>
              <p className="text-[10px] text-neutral-500 leading-normal">
                {translationMode === "edit"
                  ? `* Phí sửa srt: ${activeFile ? Math.max(1, activeFile.segments.reduce((sum, s) => sum + (s.originalText || "").length, 0)).toLocaleString("vi-VN") : "0"} Cr (tính bằng số ký tự của file srt)`
                  : `* Phí dịch srt/văn bản: ${activeFile ? activeFile.segments.filter((s) => s.status === "pending" || s.status === "error").reduce((sum, s) => sum + (s.originalText || "").length, 0).toLocaleString("vi-VN") : "0"} Cr (tính bằng số ký tự nội dung chưa dịch)`}
              </p>
            </div>
          </div>

          {/* Actions */}
          <div className="flex gap-2">
            <button
              onClick={() => fileInputRef.current?.click()}
              className="flex-1 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-xl p-3 flex flex-col items-center justify-center gap-1.5 transition-all text-center"
            >
              <Upload className="w-5 h-5 text-fuchsia-400" />
              <span className="text-xs font-semibold">
                Tải lên file SRT/TXT
              </span>
            </button>
            <input
              type="file"
              ref={fileInputRef}
              hidden
              accept=".srt,.txt,text/plain"
              multiple
              onChange={handleFileUpload}
            />

            <button
              onClick={() => {
                setTempFileName("");
                setPastedContent("");
                setShowPasteModal(true);
              }}
              className="flex-1 bg-neutral-900 border border-neutral-800 hover:border-neutral-700 rounded-xl p-3 flex flex-col items-center justify-center gap-1.5 transition-all text-center"
            >
              <FileDown className="w-5 h-5 text-emerald-400" />
              <span className="text-xs font-semibold">Dán trực tiếp</span>
            </button>
          </div>

          {/* File List */}
          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between">
              <h3 className="font-bold flex items-center gap-2 text-sm text-neutral-300">
                <FileJson className="w-4 h-4" /> {translationMode === "edit" ? "File gốc" : "Đang Chờ & Dịch"}
              </h3>
              {pendingFiles.length > 0 && translationMode !== "edit" && (
                <button
                  onClick={toggleTranslation}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold uppercase tracking-wide flex items-center gap-1.5 transition-all ${isProcessing ? "bg-amber-600 text-white" : "bg-fuchsia-600 text-white"}`}
                >
                  {isProcessing ? (
                    <>
                      <Pause className="w-3.5 h-3.5" /> Dừng
                    </>
                  ) : (
                    <>
                      <Play className="w-3.5 h-3.5" /> Bắt đầu dịch (~{pendingFiles.reduce((sum, f) => {
                        return sum + f.segments.filter(s => s.status === "pending" || s.status === "error").reduce((subSum, s) => subSum + (s.originalText || "").length, 0);
                      }, 0).toLocaleString("vi-VN")} Cr)
                    </>
                  )}
                </button>
              )}
            </div>

            {pendingFiles.length === 0 ? (
              <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-900/50 text-neutral-500 text-xs italic text-center">
                {translationMode === "edit" ? "Chưa có file gốc nào" : "Chưa có file nào trong hàng chờ"}
              </div>
            ) : (
              pendingFiles.map((file) => (
                <div
                  key={file.id}
                  onClick={() => setActiveFileId(file.id)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${activeFileId === file.id ? "bg-neutral-800 border-neutral-600" : "bg-neutral-900 border-neutral-800 hover:border-neutral-700"}`}
                >
                  <div className="flex items-center justify-between">
                    {editingTarget?.id === file.id &&
                    editingTarget?.loc === "list" ? (
                      <input
                        type="text"
                        value={tempFileName}
                        autoFocus
                        onClick={(e) => e.stopPropagation()}
                        onChange={(e) => setTempFileName(e.target.value)}
                        onBlur={() => {
                          updateFile(file.id, {
                            name: tempFileName || file.name,
                          });
                          setEditingTarget(null);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") {
                            updateFile(file.id, {
                              name: tempFileName || file.name,
                            });
                            setEditingTarget(null);
                          }
                        }}
                        className="bg-black border border-neutral-600 rounded px-2 py-0.5 text-xs outline-none w-[120px] text-white"
                      />
                    ) : (
                      <span
                        className="text-sm font-medium truncate max-w-[130px]"
                        onDoubleClick={(e) => {
                          e.stopPropagation();
                          setEditingTarget({ id: file.id, loc: "list" });
                          setTempFileName(file.name);
                        }}
                      >
                        {file.name}
                      </span>
                    )}
                    <div className="flex items-center gap-0.5">
                      {file.status === "translating" && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            pauseFile(file.id);
                          }}
                          className="text-amber-500 hover:text-amber-400 p-1 mr-1"
                          title="Tạm dừng"
                        >
                          <Pause className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          setEditingTarget({ id: file.id, loc: "list" });
                          setTempFileName(file.name);
                        }}
                        className="text-neutral-500 hover:text-white p-1"
                        title="Đổi tên"
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          openEditSourceModal(file);
                        }}
                        className="text-neutral-500 hover:text-emerald-400 p-1"
                        title="Sửa bản gốc"
                      >
                        <FileText className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          handleDownloadClick(file);
                        }}
                        className="text-emerald-400 hover:text-emerald-300 p-1"
                        title="Tải về bản dịch hiện tại"
                      >
                        <Download className="w-3.5 h-3.5" />
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          removeFile(file.id);
                        }}
                        className="text-neutral-500 hover:text-rose-500 p-1"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <div className="flex items-center justify-between text-xs">
                    <span
                      className={`px-2 py-0.5 rounded border ${getStatusColor(file.status)} uppercase font-bold text-[10px]`}
                    >
                      {file.status}
                    </span>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] text-neutral-500">
                        {file.originalContent?.length.toLocaleString("vi-VN")}{" "}
                        ký tự
                      </span>
                      <span className="text-neutral-400">{file.progress}%</span>
                    </div>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full h-1.5 bg-black rounded-full overflow-hidden">
                    <div
                      className="h-full bg-fuchsia-500 transition-all duration-300"
                      style={{ width: `${file.progress}%` }}
                    />
                  </div>
                </div>
              ))
            )}
          </div>

          {/* Completed Files List */}
          <div className="flex flex-col gap-2 mt-4 pt-4 border-t border-neutral-800">
            <h3 className="font-bold flex items-center justify-between gap-2 text-sm text-emerald-400 border-b border-emerald-900/30 pb-2">
              <span className="flex items-center gap-2">
                <Check className="w-4 h-4" /> {translationMode === "edit" ? "Đã sửa xong" : "Đã Dịch Xong"}
              </span>
              <div className="flex items-center gap-2">
                {translationMode !== "edit" && (
                  <label
                    className="flex items-center gap-1.5 text-xs text-neutral-400 cursor-pointer"
                    title="Tự động tải khi dịch xong 100%"
                  >
                    <input
                      type="checkbox"
                      checked={autoDownload}
                      onChange={(e) => setAutoDownload(e.target.checked)}
                      className="accent-fuchsia-500 rounded"
                    />
                    Tự động tải
                  </label>
                )}
                {completedFiles.length > 0 && (
                  <button
                    onClick={() => {
                      completedFiles.forEach((file, index) => {
                        setTimeout(() => downloadSrt(file), index * 300);
                      });
                    }}
                    className="flex items-center gap-1 text-xs px-2 py-1 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 transition-colors"
                  >
                    <Download className="w-3 h-3" /> Tải tất cả
                  </button>
                )}
              </div>
            </h3>

            {completedFiles.length === 0 ? (
              <div className="p-4 rounded-xl border border-neutral-800 bg-neutral-900/50 text-neutral-500 text-xs italic text-center">
                {translationMode === "edit" ? "Chưa có file nào được sửa xong" : "Chưa có file nào hoàn thành"}
              </div>
            ) : (
              completedFiles.map((file) => (
                <div
                  key={file.id}
                  onClick={() => setActiveFileId(file.id)}
                  className={`p-3 rounded-xl border transition-all cursor-pointer flex flex-col gap-2 ${activeFileId === file.id ? "bg-neutral-800 border-neutral-600" : "bg-neutral-900 border-neutral-800 hover:border-neutral-700"}`}
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      {editingTarget?.id === file.id &&
                      editingTarget?.loc === "list" ? (
                        <input
                          type="text"
                          value={tempFileName}
                          autoFocus
                          onClick={(e) => e.stopPropagation()}
                          onChange={(e) => setTempFileName(e.target.value)}
                          onBlur={() => {
                            updateFile(file.id, {
                              name: tempFileName || file.name,
                            });
                            setEditingTarget(null);
                          }}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              updateFile(file.id, {
                                name: tempFileName || file.name,
                              });
                              setEditingTarget(null);
                            }
                          }}
                          className="bg-black border border-neutral-600 rounded px-2 py-0.5 text-xs outline-none w-[120px] text-white"
                        />
                      ) : (
                        <span
                          className="text-sm font-medium text-emerald-100 truncate max-w-[130px]"
                          onDoubleClick={(e) => {
                            e.stopPropagation();
                            setEditingTarget({ id: file.id, loc: "list" });
                            setTempFileName(file.name);
                          }}
                        >
                          {file.name}
                        </span>
                      )}
                      <div className="flex items-center gap-0.5">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            setEditingTarget({ id: file.id, loc: "list" });
                            setTempFileName(file.name);
                          }}
                          className="text-neutral-500 hover:text-white p-1"
                          title="Đổi tên"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            openEditOutputModal(file);
                          }}
                          className="text-neutral-500 hover:text-emerald-400 p-1"
                          title="Sửa bản dịch"
                        >
                          <FileText className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDownloadClick(file);
                          }}
                          className="text-emerald-400 hover:text-emerald-300 p-1"
                          title="Tải về"
                        >
                          <Download className="w-4 h-4" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            copyToClipboard(file);
                          }}
                          className="text-blue-400 hover:text-blue-300 p-1"
                          title="Sao chép bản dịch"
                        >
                          <Copy className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            removeFile(file.id);
                          }}
                          className="text-neutral-500 hover:text-rose-500 p-1"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="text-[10px] text-neutral-500 font-mono">
                      {file.originalContent?.length.toLocaleString("vi-VN")} ký
                      tự
                    </div>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>

        {/* Main Editor */}
        <div className="flex-1 bg-neutral-900 border border-neutral-800 rounded-2xl flex flex-col overflow-hidden">
          {activeFile ? (
            <>
              <div className="p-4 border-b border-neutral-800 bg-neutral-950 flex items-center justify-between shrink-0">
                <h2 className="font-bold flex items-center gap-2">
                  <Languages className="w-5 h-5 text-fuchsia-500" />
                  {editingTarget?.id === activeFile.id &&
                  editingTarget?.loc === "main" ? (
                    <input
                      type="text"
                      value={tempFileName}
                      autoFocus
                      onChange={(e) => setTempFileName(e.target.value)}
                      onBlur={() => {
                        updateFile(activeFile.id, {
                          name: tempFileName || activeFile.name,
                        });
                        setEditingTarget(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          updateFile(activeFile.id, {
                            name: tempFileName || activeFile.name,
                          });
                          setEditingTarget(null);
                        }
                      }}
                      className="bg-black border border-neutral-600 rounded px-2 py-0.5 text-sm outline-none font-normal"
                    />
                  ) : (
                    <span
                      onDoubleClick={() => {
                        setEditingTarget({ id: activeFile.id, loc: "main" });
                        setTempFileName(activeFile.name);
                      }}
                      className="cursor-text"
                    >
                      {activeFile.name}
                    </span>
                  )}
                  <button
                    onClick={() => {
                      setEditingTarget({ id: activeFile.id, loc: "main" });
                      setTempFileName(activeFile.name);
                    }}
                    className="text-neutral-500 hover:text-white p-1"
                    title="Đổi tên"
                  >
                    <Edit3 className="w-3.5 h-3.5" />
                  </button>
                  {activeFile.mode === "edit" ? (
                    <>
                      <button
                        onClick={() => convertToSrtTranslation(activeFile.id)}
                        className="ml-2 px-3 py-1 rounded bg-fuchsia-600 hover:bg-fuchsia-500 text-white text-xs uppercase font-extrabold tracking-wider transition-all shadow-md flex items-center gap-1.5 border border-fuchsia-500 shadow-fuchsia-500/20"
                      >
                        <Languages className="w-3.5 h-3.5" /> dịch srt
                      </button>
                      {activeFile.status !== "completed" && (
                        <button
                          onClick={() => saveTranslatedFile(activeFile)}
                          className="ml-2 px-3 py-1 rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 text-xs uppercase font-bold transition-all shadow border border-blue-500/30 flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Xác nhận hoàn thành
                        </button>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        onClick={() => convertToSrtEdit(activeFile.id)}
                        className="ml-2 px-3 py-1 rounded bg-blue-600 hover:bg-blue-500 text-white text-xs uppercase font-extrabold tracking-wider transition-all shadow-md flex items-center gap-1.5 border border-blue-500 shadow-blue-500/20"
                      >
                        <Scissors className="w-3.5 h-3.5" /> sửa srt
                      </button>
                      {activeFile.status !== "completed" &&
                        activeFile.status !== "translating" && (
                          <button
                            onClick={() => translateFileNow(activeFile.id)}
                            className="ml-2 px-3 py-1 rounded bg-emerald-500/20 text-emerald-400 hover:bg-emerald-500/30 text-xs uppercase font-bold transition-all shadow border border-emerald-500/30 flex items-center gap-1"
                          >
                            <Play className="w-3 h-3" /> Dịch Ngay (Cần ~{activeFile.segments.filter((s) => s.status === "pending" || s.status === "error").reduce((sum, s) => sum + (s.originalText || "").length, 0).toLocaleString("vi-VN")} Cr)
                          </button>
                        )}
                      {activeFile.status === "translating" && (
                        <button
                          onClick={() => pauseFile(activeFile.id)}
                          className="ml-2 px-3 py-1 rounded bg-amber-500/20 text-amber-400 hover:bg-amber-500/30 text-xs uppercase font-bold transition-all shadow border border-amber-500/30 flex items-center gap-1"
                        >
                          <Pause className="w-3.5 h-3.5" /> Dừng
                        </button>
                      )}
                      {activeFile.status !== "translating" && (
                        <button
                          onClick={() => saveTranslatedFile(activeFile)}
                          className="ml-2 px-3 py-1 rounded bg-blue-500/20 text-blue-400 hover:bg-blue-500/30 text-xs uppercase font-bold transition-all shadow border border-blue-500/30 flex items-center gap-1"
                        >
                          <Check className="w-3.5 h-3.5" /> Lưu bản dịch
                        </button>
                      )}
                    </>
                  )}
                  <button
                    onClick={() => handleDownloadClick(activeFile)}
                    className="ml-2 px-3 py-1 rounded bg-neutral-800 text-neutral-300 hover:bg-neutral-700 hover:text-white text-xs uppercase font-bold transition-all shadow border border-neutral-700 flex items-center gap-1"
                    title="Tải về file"
                  >
                    <Download className="w-3.5 h-3.5" /> Tải về
                  </button>
                </h2>
                <div className="text-sm text-neutral-400">
                  {activeFile.mode === "edit" ? (
                    <span>Tổng số: {activeFile.segments.length} dòng phụ đề</span>
                  ) : (
                    <>
                      {activeFile.progress}% Hoàn thành (
                      {
                        activeFile.segments.filter((s) => s.status === "translated")
                          .length
                      }
                      /{activeFile.segments.length})
                    </>
                  )}
                </div>
              </div>

              {rateLimitCountdown > 0 && (
                <div className="bg-amber-500/10 border-b border-amber-500/20 px-4 py-3 text-xs text-amber-400 flex items-center justify-between shrink-0 gap-2 font-sans">
                  <span className="flex items-center gap-1.5 font-medium">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin text-amber-400" />
                    Hệ thống đang tạm bận (Chạm giới hạn API). Tự động tiếp tục
                    sau {rateLimitCountdown} giây...
                  </span>
                  <button
                    onClick={() => {
                      setRateLimitCountdown(0);
                      if (processingRef.current) {
                        processNextBatch();
                      }
                    }}
                    className="px-2 py-1 rounded bg-amber-500/20 hover:bg-amber-500/30 text-amber-300 transition-colors font-semibold uppercase tracking-wider text-[10px]"
                  >
                    Thử lại ngay
                  </button>
                </div>
              )}

              <div className="flex-1 overflow-y-auto p-4 flex flex-col gap-3 custom-scrollbar">
                {activeFile.segments.map((seg) => (
                  <div
                    key={seg.id}
                    className={`bg-black border border-neutral-800 rounded-xl p-4 flex flex-col sm:flex-row gap-4 relative group ${activeFile.mode === "text" ? "flex-1 h-full min-h-[500px]" : ""}`}
                  >
                    {/* Status marker */}
                    <div
                      className={`absolute top-0 left-0 w-1 h-full rounded-l-xl ${
                        activeFile.mode === "edit"
                          ? "bg-blue-500"
                          : seg.status === "translated"
                            ? "bg-emerald-500"
                            : seg.status === "error"
                              ? "bg-rose-500"
                              : seg.status === "pending" && isProcessing && activeFile.status === "translating"
                                ? "bg-fuchsia-500 animate-pulse"
                                : "bg-neutral-600"
                      }`}
                    />

                    <div className="flex-1 flex flex-col gap-2 pl-2 h-full">
                      {(!activeFile.mode || activeFile.mode === "srt" || activeFile.mode === "edit") && (
                        <span className="text-xs text-neutral-500 font-mono flex items-center gap-2">
                          <span className="bg-neutral-800 px-2 py-0.5 rounded text-neutral-400">
                            #{seg.id}
                          </span>
                          {seg.timeRange}
                        </span>
                      )}
                      <textarea
                        className={`w-full bg-neutral-950/50 border border-transparent hover:border-neutral-800 focus:border-neutral-700 rounded-lg p-2 text-sm text-neutral-300 resize-none outline-none leading-relaxed transition-all custom-scrollbar ${activeFile.mode === "text" ? "flex-1 h-full overflow-y-auto" : "h-24"}`}
                        value={seg.originalText}
                        onChange={(e) =>
                          handleOriginalTextEdit(
                            activeFile.id,
                            seg.id,
                            e.target.value,
                          )
                        }
                      />

                      {translationMode === "edit" && (
                        <div className="mt-2 pt-2 border-t border-neutral-800/50 flex flex-col gap-2">
                          {editSubMode === "split" ? (
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                {applyCharLimit ? (
                                  <span className="text-xs text-blue-400 font-medium italic">
                                    Cắt theo mốc {targetCharLimit} ký tự
                                  </span>
                                ) : (
                                  <>
                                    <span className="text-xs text-neutral-400">Chia dòng thành:</span>
                                    <div className="flex bg-neutral-950 border border-neutral-800 rounded-lg p-0.5">
                                      {[2, 3, 4, 5].map((val) => (
                                        <button
                                          key={val}
                                          onClick={() => {
                                            setSplitCounts(prev => ({ ...prev, [seg.id]: val }));
                                          }}
                                          className={`px-2 py-0.5 text-xs font-mono rounded-md transition-all ${
                                            (splitCounts[seg.id] || 2) === val
                                              ? "bg-blue-600 text-white"
                                              : "text-neutral-500 hover:text-white"
                                          }`}
                                        >
                                          {val}
                                        </button>
                                      ))}
                                    </div>
                                    <span className="text-xs text-neutral-500">dòng nhỏ</span>
                                  </>
                                )}
                              </div>
                              <button
                                onClick={() => splitSegment(activeFile.id, seg.id, splitCounts[seg.id] || 2)}
                                className="px-3 py-1 rounded bg-blue-600/20 text-blue-400 hover:bg-blue-600/35 hover:text-white text-xs font-bold transition-all border border-blue-500/30 flex items-center gap-1"
                              >
                                <Scissors className="w-3.5 h-3.5" /> Chia ngay
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-between gap-2 flex-wrap">
                              <div className="flex items-center gap-2">
                                {applyCharLimit ? (
                                  <span className="text-xs text-indigo-400 font-medium italic">
                                    Gộp theo mốc {targetCharLimit} ký tự
                                  </span>
                                ) : (
                                  <>
                                    <span className="text-xs text-neutral-400">Gộp với</span>
                                    <div className="flex bg-neutral-950 border border-neutral-800 rounded-lg p-0.5">
                                      {[2, 3, 4, 5].map((val) => {
                                        const canMerge = seg.id + val - 1 <= activeFile.segments.length;
                                        return (
                                          <button
                                            key={val}
                                            disabled={!canMerge}
                                            onClick={() => {
                                              setMergeCounts(prev => ({ ...prev, [seg.id]: val }));
                                            }}
                                            className={`px-2 py-0.5 text-xs font-mono rounded-md transition-all ${
                                              !canMerge
                                                ? "opacity-20 cursor-not-allowed text-neutral-700"
                                                : (mergeCounts[seg.id] || 2) === val
                                                  ? "bg-indigo-600 text-white"
                                                  : "text-neutral-500 hover:text-white"
                                            }`}
                                          >
                                            {val}
                                          </button>
                                        );
                                      })}
                                    </div>
                                    <span className="text-xs text-neutral-500">dòng tiếp theo</span>
                                  </>
                                )}
                              </div>
                              <button
                                onClick={() => mergeSegments(activeFile.id, seg.id, mergeCounts[seg.id] || 2)}
                                className="px-3 py-1 rounded bg-indigo-600/20 text-indigo-400 hover:bg-indigo-600/35 hover:text-white text-xs font-bold transition-all border border-indigo-500/30 flex items-center gap-1"
                              >
                                <GitMerge className="w-3.5 h-3.5" /> Gộp ngay
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>

                    {activeFile.mode !== "edit" && (
                      <div className="flex-1 flex flex-col gap-2 h-full">
                        <div className="flex justify-between items-center">
                          <span className="text-xs text-fuchsia-400 font-medium flex items-center gap-1">
                            <Languages className="w-3.5 h-3.5" /> Dịch thuật
                          </span>
                        </div>
                        {seg.status === "translated" || seg.translatedText ? (
                          <textarea
                            className={`w-full bg-neutral-950 border border-neutral-800 rounded-lg p-3 text-sm text-white resize-none focus:border-fuchsia-500 outline-none leading-relaxed transition-all custom-scrollbar ${activeFile.mode === "text" ? "flex-1 h-full overflow-y-auto" : "h-24"}`}
                            value={seg.translatedText}
                            placeholder=""
                            onChange={(e) =>
                              handleSegmentEdit(
                                activeFile.id,
                                seg.id,
                                e.target.value,
                              )
                            }
                          />
                        ) : (
                          <div
                            className={`w-full bg-neutral-950 border border-neutral-800 rounded-lg p-3 text-sm flex items-center justify-center text-neutral-600 italic ${activeFile.mode === "text" ? "flex-1 h-full" : "h-24"}`}
                          >
                            {seg.status === "pending" &&
                            isProcessing &&
                            activeFile.status === "translating"
                              ? "Đang dịch..."
                              : "Chờ dịch..."}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </>
          ) : (
            <div className="flex-1 flex flex-col items-center justify-center text-neutral-500 gap-4">
              <FileJson className="w-16 h-16 opacity-20" />
              <p>
                Chọn một file từ danh sách hoặc tải lên để xem và chỉnh sửa bản
                dịch.
              </p>
            </div>
          )}
        </div>

        {showPasteModal && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="p-4 border-b border-neutral-800 flex justify-between items-center bg-neutral-950">
                <h3 className="font-bold">Dán Nội Dung SRT / TXT</h3>
                <button
                  onClick={() => setShowPasteModal(false)}
                  className="text-neutral-400 hover:text-white p-1 bg-neutral-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex-1 overflow-hidden flex flex-col gap-3">
                <input
                  className="w-full bg-black border border-neutral-800 rounded-xl p-3 text-sm text-neutral-300 focus:outline-none focus:border-fuchsia-500"
                  placeholder="Tên file (VD: text_dich_1.txt)"
                  value={tempFileName}
                  onChange={(e) => setTempFileName(e.target.value)}
                />
                <textarea
                  className="flex-1 w-full bg-black border border-neutral-800 rounded-xl p-4 text-sm font-mono text-neutral-300 resize-none focus:outline-none focus:border-fuchsia-500 min-h-[300px]"
                  placeholder="1&#10;00:00:00,000 --> 00:00:01,000&#10;Hello world..."
                  value={pastedContent}
                  onChange={(e) => setPastedContent(e.target.value)}
                />
                <div className="text-xs text-neutral-500 text-right">
                  Số ký tự: {pastedContent.length.toLocaleString("vi-VN")}
                </div>
              </div>
              <div className="p-4 border-t border-neutral-800 bg-neutral-950 flex justify-end gap-3">
                <button
                  onClick={() => setShowPasteModal(false)}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-neutral-700 hover:bg-neutral-800 transition-all"
                >
                  Hủy
                </button>
                <button
                  onClick={handlePasteSubmit}
                  className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-all"
                >
                  Xác nhận
                </button>
              </div>
            </div>
          </div>
        )}

        {editingSourceId && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-2xl max-h-[80vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="p-4 border-b border-neutral-800 flex justify-between items-center bg-neutral-950">
                <h3 className="font-bold flex items-center gap-2 text-emerald-400">
                  <FileText className="w-4 h-4" /> Sửa Nội Dung Gốc
                </h3>
                <button
                  onClick={() => setEditingSourceId(null)}
                  className="text-neutral-400 hover:text-white p-1 bg-neutral-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex-1 overflow-hidden">
                <textarea
                  className="w-full h-96 bg-black border border-neutral-800 rounded-xl p-4 text-sm font-mono text-neutral-300 resize-none focus:outline-none focus:border-emerald-500 custom-scrollbar"
                  value={tempSourceContent}
                  onChange={(e) => setTempSourceContent(e.target.value)}
                />
              </div>
              <div className="p-4 border-t border-neutral-800 bg-neutral-950 flex justify-between items-center">
                <span className="text-xs text-rose-400">
                  *Lưu ý: Lưu thay đổi sẽ làm mới toàn bộ tiến trình dịch của
                  file này.
                </span>
                <div className="flex gap-3">
                  <button
                    onClick={() => setEditingSourceId(null)}
                    className="px-4 py-2 rounded-lg text-sm font-medium border border-neutral-700 hover:bg-neutral-800 transition-all"
                  >
                    Hủy
                  </button>
                  <button
                    onClick={handleEditSourceSubmit}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-emerald-600 hover:bg-emerald-500 text-white transition-all"
                  >
                    Lưu & Xóa Dịch Cũ
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {editingOutputId && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-3xl max-h-[85vh] flex flex-col overflow-hidden shadow-2xl">
              <div className="p-4 border-b border-neutral-800 flex justify-between items-center bg-neutral-950">
                <h3 className="font-bold flex items-center gap-2 text-fuchsia-400">
                  <FileText className="w-4 h-4" /> Sửa Bản Dịch Hoàn Chỉnh
                </h3>
                <button
                  onClick={() => setEditingOutputId(null)}
                  className="text-neutral-400 hover:text-white p-1 bg-neutral-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-4 flex-1 overflow-hidden">
                <textarea
                  className="w-full h-full min-h-[500px] bg-black border border-neutral-800 rounded-xl p-4 text-sm font-sans text-neutral-200 resize-none focus:outline-none focus:border-fuchsia-500 custom-scrollbar leading-relaxed"
                  value={tempOutputContent}
                  onChange={(e) => setTempOutputContent(e.target.value)}
                />
              </div>
              <div className="p-4 border-t border-neutral-800 bg-neutral-950 flex justify-between items-center">
                <button
                  onClick={downloadDirectOutput}
                  className="flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium bg-blue-600/20 text-blue-400 hover:bg-blue-600/30 transition-all border border-blue-600/30"
                >
                  <Download className="w-4 h-4" /> Tải Trực Tiếp Bản Này
                </button>
                <div className="flex gap-3">
                  <button
                    onClick={() => setEditingOutputId(null)}
                    className="px-4 py-2 rounded-lg text-sm font-medium border border-neutral-700 hover:bg-neutral-800 transition-all"
                  >
                    Đóng
                  </button>
                  <button
                    onClick={handleEditOutputSubmit}
                    className="px-4 py-2 rounded-lg text-sm font-medium bg-fuchsia-600 hover:bg-fuchsia-500 text-white transition-all"
                  >
                    Lưu Vào Hệ Thống
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {downloadTargetFile && (
          <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
            <div className="bg-neutral-900 border border-neutral-800 rounded-2xl w-full max-w-md overflow-hidden shadow-2xl animate-fade-in">
              <div className="p-4 border-b border-neutral-800 flex justify-between items-center bg-neutral-950">
                <h3 className="font-bold text-sm flex items-center gap-2">
                  <Download className="w-4 h-4 text-fuchsia-500" />
                  Chọn định dạng tải xuống
                </h3>
                <button
                  onClick={() => setDownloadTargetFile(null)}
                  className="text-neutral-400 hover:text-white p-1 bg-neutral-800 rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-6 flex flex-col gap-4">
                <p className="text-xs text-neutral-400">
                  Vui lòng chọn định dạng cho file <b>{downloadTargetFile.name}</b>:
                </p>
                <div className="flex flex-col gap-3">
                  <button
                    onClick={() => {
                      downloadSrt(downloadTargetFile, "srt");
                      setDownloadTargetFile(null);
                    }}
                    className="w-full text-left p-4 rounded-xl border border-neutral-800 hover:border-fuchsia-500/50 hover:bg-fuchsia-500/5 transition-all flex items-start gap-3 group"
                  >
                    <div className="w-10 h-10 rounded-lg bg-fuchsia-500/10 flex items-center justify-center text-fuchsia-400 font-bold font-mono text-xs group-hover:bg-fuchsia-500/20">
                      SRT
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white group-hover:text-fuchsia-400">Tải dạng file phụ đề (.srt)</h4>
                      <p className="text-xs text-neutral-500 mt-0.5">Giữ nguyên các mốc thời gian để khớp với video/phim.</p>
                    </div>
                  </button>

                  <button
                    onClick={() => {
                      downloadSrt(downloadTargetFile, "txt");
                      setDownloadTargetFile(null);
                    }}
                    className="w-full text-left p-4 rounded-xl border border-neutral-800 hover:border-emerald-500/50 hover:bg-emerald-500/5 transition-all flex items-start gap-3 group"
                  >
                    <div className="w-10 h-10 rounded-lg bg-emerald-500/10 flex items-center justify-center text-emerald-400 font-bold font-mono text-xs group-hover:bg-emerald-500/20">
                      TXT
                    </div>
                    <div>
                      <h4 className="text-sm font-semibold text-white group-hover:text-emerald-400">Tải dạng văn bản thuần (.txt)</h4>
                      <p className="text-xs text-neutral-500 mt-0.5">Chỉ lấy phần nội dung đã dịch, loại bỏ hoàn toàn timecode.</p>
                    </div>
                  </button>
                </div>
              </div>
              <div className="p-4 border-t border-neutral-800 bg-neutral-950 flex justify-end gap-3">
                <button
                  onClick={() => setDownloadTargetFile(null)}
                  className="px-4 py-2 rounded-lg text-sm font-medium border border-neutral-700 hover:bg-neutral-800 transition-all text-neutral-300"
                >
                  Hủy bỏ
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
