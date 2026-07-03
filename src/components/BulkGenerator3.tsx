import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import JSZip from 'jszip';
import { doc, setDoc } from 'firebase/firestore';
import { db } from '../firebase';
import { safeStorage } from '../types';
const localStorage = safeStorage;

// --- Types ---

type MediaType = 'image' | 'video';
type VideoSubMode = 't2v' | 'i2v';
type I2VPromptMode = 'shared' | 'individual';
type ItemStatus = 'pending' | 'waiting' | 'generating' | 'completed' | 'failed';

interface GenerationItem {
  id: string;
  index: number;
  prompt: string;
  type: MediaType;
  status: ItemStatus;
  retryCount: number;
  modelOverride?: string;
  sourceImage?: {
    mediaId: string;
    previewUrl: string; 
    mimeType: string;
    name: string;
  };
  result?: {
    mediaId: string;
    base64: string;
    mimeType: string;
    blobUrl?: string;
  };
  error?: string;
  isEdit?: boolean;
}


interface BulkGenerator3Props {
  currentUser: { email: string; isAdmin: boolean; credits: number } | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<{ email: string; isAdmin: boolean; credits: number } | null>>;
  showError: (msg: string) => void;
  showToast: (msg: string) => void;
  onRefillClick?: () => void;
}

// Helper to convert internal relative/mixkit URL to base64 safely
async function fetchUrlAsBase64(url: string): Promise<string> {
  const res = await fetch(url);
  const blob = await res.blob();
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1];
      resolve(base64);
    };
    reader.onerror = reject;
    reader.readAsDataURL(blob);
  });
}

// Standard helper to turn base64 to blobUrl
const base64ToBlobUrl = (base64: string, mimeType: string) => {
  try {
    const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
    const blob = new Blob([bytes], { type: mimeType });
    return URL.createObjectURL(blob);
  } catch (e) {
    return '';
  }
};

/** Sanitize a filename for safe download/ZIP usage. */
function sanitizeFilename(name: string, index: number, ext: string): string {
  const clean = name
    .replace(/[^a-zA-Z0-9_\-\.]/g, '_')
    .replace(/_+/g, '_')
    .slice(0, 40);
  return `${String(index).padStart(3, '0')}_${clean || 'media'}.${ext}`;
}

// Stock preview templates for the Gallery
const GALLERY_STOCK_IMAGES = [
  {
    name: 'Cyberpunk Girl',
    url: 'https://images.unsplash.com/photo-1578632767115-351597cf2477?w=500&auto=format&fit=crop&q=60',
  },
  {
    name: 'Neon Tokyo',
    url: 'https://images.unsplash.com/photo-1540959733332-eab4deceeaf7?w=500&auto=format&fit=crop&q=60',
  },
  {
    name: 'Mystical Castle',
    url: 'https://images.unsplash.com/photo-1534447677768-be436bb09401?w=500&auto=format&fit=crop&q=60',
  },
  {
    name: 'Vintage Car',
    url: 'https://images.unsplash.com/photo-1503376780353-7e6692767b70?w=500&auto=format&fit=crop&q=60',
  },
  {
    name: 'Cute Anime Art',
    url: 'https://images.unsplash.com/photo-1607604276583-eef5d076aa5f?w=500&auto=format&fit=crop&q=60',
  },
  {
    name: 'Abstract Paint',
    url: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?w=500&auto=format&fit=crop&q=60',
  },
];

// --- Primitives ---

const SectionLabel: React.FC<{ children: React.ReactNode }> = ({ children }) => (
  <div className="flex items-center px-2">
    <span className="text-[11px] font-bold text-[rgba(218,220,224,0.9)] tracking-[0.1px] uppercase">
      {children}
    </span>
  </div>
);

const PillButton: React.FC<{
  icon?: React.ReactNode; children: React.ReactNode;
  variant?: 'filled' | 'outline' | 'solid'; onClick?: () => void;
  disabled?: boolean; className?: string;
}> = ({ icon, children, variant = 'filled', onClick, disabled, className = '' }) => {
  const base = 'flex items-center gap-[4px] justify-center h-[34px] rounded-xl font-medium tracking-[0.1px] transition-all cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed';
  const variants: Record<string, string> = {
    filled: 'bg-[#969696] hover:bg-[#a6a6a6] active:bg-[#868686] text-black text-[11px] pl-[8px] pr-[16px] py-1 select-none',
    outline: 'border border-[#595959] hover:bg-white/5 active:bg-white/10 backdrop-blur-[40px] text-[12px] pl-[8px] pr-[16px] py-2 text-white select-none',
    solid: 'bg-white hover:bg-gray-200 active:bg-gray-300 text-black text-[12px] pl-[8px] pr-[16px] py-2 select-none',
  };
  return (
    <button className={`${base} ${variants[variant]} ${className}`} onClick={onClick} disabled={disabled}>
      {icon && <span className="flex items-center justify-center w-5 h-5">{icon}</span>}
      <span className="truncate">{children}</span>
    </button>
  );
};

const SegmentedToggle: React.FC<{
  value: string; items: { value: string; label: string; icon?: React.ReactNode }[];
  onChange: (val: string) => void;
}> = ({ value, items, onChange }) => (
  <div className="flex w-full items-center border border-[#595959] rounded-xl overflow-hidden bg-transparent">
    {items.map((item) => (
      <button key={item.value} type="button" onClick={() => onChange(item.value)}
        className={`flex-1 flex items-center justify-center gap-1.5 h-[34px] px-3 py-2 rounded-xl text-[12px] font-medium tracking-[0.1px] transition-all cursor-pointer ${
          value === item.value ? 'bg-[#969696] text-black' : 'text-[rgba(218,220,224,0.75)] hover:text-white hover:bg-white/5'
        }`}>
        {item.icon}<span>{item.label}</span>
      </button>
    ))}
  </div>
);

const TextInput: React.FC<{
  value: string; onChange: (val: string) => void; placeholder?: string; className?: string;
}> = ({ value, onChange, placeholder, className = '' }) => (
  <textarea value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder}
    className={`border border-[#595959] hover:border-[#7a7a7a] focus:border-[#969696] rounded-xl w-full h-[100px] px-3 py-2.5 resize-none bg-transparent text-[11px] font-medium text-white placeholder-[rgba(218,220,224,0.75)] tracking-[0.1px] focus:outline-none transition-colors dark-scrollbar ${className}`} />
);

const SimpleTextInput: React.FC<{
  label: string; value: string; onChange: (val: string) => void; placeholder?: string; className?: string;
}> = ({ label, value, onChange, placeholder, className = '' }) => (
  <div className={`border border-[#595959] hover:border-[#7a7a7a] focus-within:border-[#969696] rounded-xl flex flex-col gap-0.5 justify-center pb-2 pl-2.5 pr-1 pt-[5px] select-none transition-colors ${className}`}>
    <p className="text-[11px] font-medium text-[rgba(255,255,255,0.35)] tracking-[0.1px]">{label}</p>
    <input 
      type="text" 
      value={value} 
      onChange={(e) => onChange(e.target.value)} 
      placeholder={placeholder}
      className="bg-transparent text-[11px] font-medium text-white tracking-[0.1px] outline-none w-full border-none p-0 m-0"
    />
  </div>
);

interface DragNumberFieldProps {
  label: string;
  value: number;
  min?: number;
  max?: number;
  step?: number;
  suffix?: string;
  onChange: (val: number) => void;
  className?: string;
}

const DragNumberField: React.FC<DragNumberFieldProps> = ({ label, value, min = 0, max = 999, step = 1, suffix = '', onChange, className = '' }) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(String(value));
  const inputRef = useRef<HTMLInputElement>(null);
  const dragRef = useRef<{ startY: number; startVal: number; moved: boolean } | null>(null);

  const commitEdit = (raw: string) => {
    const parsed = parseFloat(raw);
    if (!isNaN(parsed)) onChange(Math.min(max, Math.max(min, Math.round(parsed / step) * step)));
    setIsEditing(false);
  };

  const handleMouseDown = (e: React.MouseEvent) => {
    if (isEditing) return;
    e.preventDefault();
    dragRef.current = { startY: e.clientY, startVal: value, moved: false };
    const handleMouseMove = (ev: MouseEvent) => {
      if (!dragRef.current) return;
      if (Math.abs(ev.clientY - dragRef.current.startY) > 3) dragRef.current.moved = true;
      if (dragRef.current.moved) {
        const delta = dragRef.current.startY - ev.clientY;
        const newVal = Math.round((dragRef.current.startVal + delta * step) / step) * step;
        onChange(Math.min(max, Math.max(min, newVal)));
        document.body.style.cursor = 'ns-resize';
      }
    };
    const handleMouseUp = () => {
      const wasDrag = dragRef.current?.moved;
      dragRef.current = null;
      document.removeEventListener('mousemove', handleMouseMove);
      document.removeEventListener('mouseup', handleMouseUp);
      document.body.style.cursor = '';
      if (!wasDrag) {
        setEditValue(String(value));
        setIsEditing(true);
        setTimeout(() => inputRef.current?.select(), 0);
      }
    };
    document.addEventListener('mousemove', handleMouseMove);
    document.addEventListener('mouseup', handleMouseUp);
  };

  return (
    <div className={`border border-[#595959] hover:border-[#7a7a7a] rounded-xl flex flex-col gap-0.5 justify-center pb-2 pl-2.5 pr-1 pt-[5px] select-none transition-colors ${isEditing ? '' : 'cursor-ns-resize'} ${className}`}
      onMouseDown={handleMouseDown}>
      <p className="text-[11px] font-medium text-[rgba(255,255,255,0.35)] tracking-[0.1px]">{label}</p>
      <div className="flex items-center justify-between">
        {isEditing ? (
          <input ref={inputRef} type="text" value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') commitEdit(editValue); if (e.key === 'Escape') setIsEditing(false); }}
            onBlur={() => commitEdit(editValue)}
            className="bg-transparent text-[11px] font-medium text-white tracking-[0.1px] outline-none w-full border-none p-0 m-0" autoFocus />
        ) : (
          <>
            <span className="text-[11px] font-medium text-white tracking-[0.1px] cursor-text">{value}{suffix}</span>
            <div className="flex flex-col items-center mr-1.5 -gap-px text-white/40">
              <svg width="10" height="6" viewBox="0 0 10 6" fill="none"><path d="M5 0L9 5H1L5 0Z" fill="currentColor"/></svg>
              <svg width="10" height="6" viewBox="0 0 10 6" fill="none"><path d="M5 6L1 1H9L5 6Z" fill="currentColor"/></svg>
            </div>
          </>
        )}
      </div>
    </div>
  );
};

function useOnClickOutside(ref: React.RefObject<HTMLDivElement | null>, handler: (e: MouseEvent | TouchEvent) => void) {
  useEffect(() => {
    const listener = (event: MouseEvent | TouchEvent) => {
      if (!ref.current || ref.current.contains(event.target as Node)) return;
      handler(event);
    };
    document.addEventListener('mousedown', listener);
    document.addEventListener('touchstart', listener);
    return () => { document.removeEventListener('mousedown', listener); document.removeEventListener('touchstart', listener); };
  }, [ref, handler]);
}

const FieldDropdown: React.FC<{
  label: string; value: string; options: { label: string, value: string }[];
  onChange: (val: string) => void; className?: string;
}> = ({ label, value, options, onChange, className = '' }) => {
  const [isOpen, setIsOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useOnClickOutside(ref, () => setIsOpen(false));

  const displayLabel = useMemo(() => options.find(o => o.value === value)?.label || value, [options, value]);

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button type="button" onClick={() => setIsOpen(!isOpen)}
        className="w-full text-left border border-[#595959] hover:border-[#7a7a7a] transition-colors rounded-xl flex flex-col gap-0.5 justify-center pb-2 pl-2.5 pr-1 pt-[5px] select-none focus:outline-none">
        <p className="text-[11px] font-medium text-[rgba(255,255,255,0.35)] tracking-[0.1px]">{label}</p>
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-medium text-white tracking-[0.1px] truncate pr-2">{displayLabel}</span>
          <span className={`material-symbols-outlined text-[16px] text-[rgba(218,220,224,0.5)] mr-1 transition-transform ${isOpen ? 'rotate-180' : ''}`}>keyboard_arrow_down</span>
        </div>
      </button>
      {isOpen && (
        <div className="absolute z-50 top-[calc(100%+4px)] left-0 w-full bg-[#0e0e0e] border border-[#595959] rounded-xl overflow-hidden shadow-xl backdrop-blur-md animate-dropdown origin-top">
          <div className="max-h-60 overflow-y-auto dark-scrollbar">
            {options.map((opt) => (
              <button key={opt.value} type="button"
                className={`w-full text-left px-2.5 py-2 text-[11px] font-medium tracking-[0.1px] hover:bg-[#1a1a1a] transition-colors ${value === opt.value ? 'bg-[#1a1a1a] text-white' : 'text-[rgba(218,220,224,0.9)]'}`}
                onClick={() => { onChange(opt.value); setIsOpen(false); }}>
                {opt.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
};

const PromptModal: React.FC<{
  isOpen: boolean; title: string; subtitle?: string; onAccept: (value: string, model?: string) => void; onCancel: () => void;
  placeholder?: string; buttonLabel?: string;
  showModelSelector?: boolean;
  modelOptions?: { label: string, value: string }[];
  defaultModel?: string;
}> = ({ isOpen, title, subtitle, onAccept, onCancel, placeholder, buttonLabel = "Xác nhận", showModelSelector, modelOptions, defaultModel }) => {
  const [value, setValue] = useState('');
  const [selectedModel, setSelectedModel] = useState(defaultModel || '');
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => { 
    if (isOpen) { 
      setValue(''); 
      if (defaultModel) setSelectedModel(defaultModel);
      setTimeout(() => textareaRef.current?.focus(), 50); 
    } 
  }, [isOpen, defaultModel]);

  useEffect(() => {
    if (!isOpen) return;
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); onCancel(); } };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [isOpen, onCancel]);

  if (!isOpen) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 shadow-xl" onClick={onCancel}>
      <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" />
      <div className="relative w-full max-w-[400px] border border-[#595959] rounded-2xl overflow-hidden shadow-2xl animate-dropdown"
        style={{ background: '#1a1a1a' }} onClick={(e) => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-3">
          <h3 className="text-[14px] font-bold text-white tracking-tight">{title}</h3>
          {subtitle && <p className="text-[11px] text-white/40 mt-1">{subtitle}</p>}
        </div>
        <div className="px-5 pb-4 flex flex-col gap-4">
          {showModelSelector && modelOptions && (
            <FieldDropdown 
              label="Chọn Model chuyển đổi"
              value={selectedModel}
              options={modelOptions}
              onChange={setSelectedModel}
            />
          )}
          <div className="flex flex-col gap-1">
            <p className="text-[11px] font-medium text-[rgba(255,255,255,0.35)] tracking-[0.1px] ml-1">Lệnh (Prompt)</p>
            <textarea ref={textareaRef} value={value} onChange={(e) => setValue(e.target.value)}
              placeholder={placeholder || "Ví dụ: Thêm một chiếc mũ bảo hiểm, đổi sang phong cách cyberpunk..."}
              className="border border-[#595959] hover:border-[#7a7a7a] focus:border-[#969696] rounded-xl w-full h-[100px] px-3 py-2.5 resize-none bg-transparent text-[12px] font-medium text-white placeholder-[rgba(218,220,224,0.3)] tracking-[0.1px] focus:outline-none transition-colors dark-scrollbar" />
          </div>
        </div>
        <div className="flex gap-2 px-5 pb-5">
          <button type="button" onClick={onCancel}
            className="flex-1 h-[38px] rounded-xl border border-[#595959] hover:bg-white/5 active:bg-white/10 text-[12px] font-bold text-white/60 tracking-[0.1px] transition-all cursor-pointer select-none">
            Hủy
          </button>
          <button type="button" onClick={() => onAccept(value, selectedModel)}
            disabled={!value.trim()}
            className="flex-1 h-[38px] rounded-xl bg-blue-500 hover:bg-blue-600 disabled:opacity-40 active:bg-blue-700 text-[12px] font-bold text-white tracking-[0.1px] transition-all cursor-pointer select-none">
            {buttonLabel}
          </button>
        </div>
      </div>
    </div>
  );
};

// --- Custom Flow implementation calling our real backend endpoints ---

const Flow = {
  upload: async (params: { base64: string; mimeType: string; name: string }) => {
    const mediaId = "media_" + Math.random().toString(36).substr(2, 9);
    sessionStorage.setItem(`media_${mediaId}`, JSON.stringify(params));
    return { mediaId };
  },

  generate: {
    image: async (params: { prompt: string; modelDisplayName: string; aspectRatio: string; referenceImageMediaIds?: string[]; customApiKey?: string }) => {
      let backendModel = params.modelDisplayName;
      
      // Keep support for legacy friendly names if passed
      if (params.modelDisplayName.includes("Banana Pro") || params.modelDisplayName.includes("gemini-3.1")) {
        backendModel = "gemini-3.1-flash-image-preview";
      } else if (params.modelDisplayName.includes("Banana 2")) {
        backendModel = "gemini-2.5-flash-image";
      } else if (params.modelDisplayName === "Imagen 4") {
        backendModel = "imagen-4.0-generate-001";
      }

      const response = await fetch("/api/gemini/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: params.prompt,
          model: backendModel,
          aspectRatio: params.aspectRatio,
          style: "none",
          customApiKey: params.customApiKey
        })
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || "Lỗi tạo ảnh từ máy chủ");
      }

      const data = await response.json();
      const imageUrl = data.imageUrl || "";
      const base64Bytes = imageUrl.split(",")[1] || "";
      const mimeType = imageUrl.split(",")[0]?.match(/:(.*?);/)?.[1] || "image/jpeg";

      return {
        base64: base64Bytes,
        mimeType: mimeType,
        mediaId: "img_" + Date.now()
      };
    },

    video: async (params: { prompt: string; modelDisplayName: string; aspectRatio: string; durationSeconds: number; firstFrameImageMediaId?: string; customApiKey?: string }) => {
      let backendModel = params.modelDisplayName;
      
      // Keep support for legacy friendly names if passed
      if (params.modelDisplayName.includes("Quality") || params.modelDisplayName.includes("Premium")) {
        backendModel = "veo-3.1-pro-generate-preview";
      } else if (params.modelDisplayName.includes("Lite") || params.modelDisplayName.includes("Fast")) {
        backendModel = "veo-3.1-fast-generate-preview";
      } else if (params.modelDisplayName.includes("Omni Flash") || params.modelDisplayName.includes("veo-2")) {
        backendModel = "veo-3.1-lite-generate-preview";
      }

      const response = await fetch("/api/gemini/generate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: params.prompt,
          model: backendModel,
          aspectRatio: params.aspectRatio,
          motion: "medium",
          camera: "none",
          customApiKey: params.customApiKey
        })
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || "Lỗi khởi tạo video");
      }

      const initData = await response.json();
      const operationName = initData.operationName;

      // Poll progression up to 120 times (approx 9 minutes)
      let pollCount = 0;
      while (pollCount < 120) {
        await new Promise(r => setTimeout(r, 4500));
        const statusResponse = await fetch("/api/gemini/video-status", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ operationName, customApiKey: params.customApiKey })
        });

        if (!statusResponse.ok) {
          throw new Error("Lỗi thăm dò tiến trình video.");
        }

        const pollData = await statusResponse.json();
        if (pollData.done && pollData.videoUrl) {
          const base64Bytes = await fetchUrlAsBase64(pollData.videoUrl);
          return {
            base64: base64Bytes,
            mimeType: "video/mp4",
            mediaId: "vid_" + Date.now()
          };
        }
        pollCount++;
      }

      throw new Error("Xử lý chế tác video quá thời gian chờ (Timeout). Pin đang bận.");
    }
  },

  download: async (params: { base64: string; mimeType: string; filename: string }) => {
    const link = document.createElement("a");
    link.href = `data:${params.mimeType};base64,${params.base64}`;
    link.download = params.filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  }
};

// --- Main App ---

export default function BulkGenerator3({ currentUser, setCurrentUser, showError, showToast, onRefillClick }: BulkGenerator3Props) {
  const [hasStarted, setHasStarted] = useState(true);
  const [items, setItems] = useState<GenerationItem[]>([]);
  const [mediaType, setMediaType] = useState<MediaType>('image');
  const [videoSubMode, setVideoSubMode] = useState<VideoSubMode>('t2v');
  const [i2vPromptMode, setI2VPromptMode] = useState<I2VPromptMode>('shared');
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('paste');
  const [pastedText, setPastedText] = useState('');
  
  const [sourceImages, setSourceImages] = useState<{mediaId: string, previewUrl: string, mimeType: string, name: string}[]>([]);
  const [uploadProgress, setUploadProgress] = useState<{current: number, total: number, fileName: string} | null>(null);
  const [isGalleryOpen, setIsGalleryOpen] = useState(false);
  
  // Configs
  const [imageModel, setImageModel] = useState('🍌 Nano Banana Pro');
  const [imageAspectRatio, setImageAspectRatio] = useState('16:9');
  const [videoModel, setVideoModel] = useState('Omni Flash');
  const [videoAspectRatio, setVideoAspectRatio] = useState('16:9');
  const [videoDuration, setVideoDuration] = useState('8');

  const [countPerPrompt, setCountPerPrompt] = useState(1);
  const [concurrency, setConcurrency] = useState(3);
  const [delaySeconds, setDelaySeconds] = useState(15);
  const [zipFileName, setZipFileName] = useState('Qne');
  const [isGenerating, setIsGenerating] = useState(false);
  
  // Download state
  const [downloadState, setDownloadState] = useState<'idle' | 'processing' | 'done'>('idle');

  // Multi-Thread / Dynamic API account streams configuration
  const [flowAccounts, setFlowAccounts] = useState<{ id: string; email: string; apiKey: string; active: boolean }[]>(() => {
    try {
      const saved = localStorage.getItem("FLOW3_ACCOUNT_STREAMS");
      return saved ? JSON.parse(saved) : [];
    } catch (_) {
      return [];
    }
  });
  
  const [isMultiThreadMode, setIsMultiThreadMode] = useState<boolean>(() => {
    return localStorage.getItem("FLOW3_MULTITHREAD_MODE") === "true";
  });
  
  const [newFlowEmail, setNewFlowEmail] = useState("");
  const [newFlowKey, setNewFlowKey] = useState("");
  
  // Save streams local persistent
  useEffect(() => {
    localStorage.setItem("FLOW3_ACCOUNT_STREAMS", JSON.stringify(flowAccounts));
  }, [flowAccounts]);
  
  useEffect(() => {
    localStorage.setItem("FLOW3_MULTITHREAD_MODE", String(isMultiThreadMode));
  }, [isMultiThreadMode]);

  const getActiveFlowApiKey = (itemIdx: number) => {
    const activeAccs = flowAccounts.filter(a => a.active && a.apiKey);
    if (activeAccs.length === 0) {
      return undefined;
    }
    if (isMultiThreadMode) {
      const selectedAcc = activeAccs[itemIdx % activeAccs.length];
      return selectedAcc.apiKey;
    } else {
      const selectedAcc = activeAccs[0];
      return selectedAcc.apiKey;
    }
  };

  // Modals
  const [editingItem, setEditingItem] = useState<GenerationItem | null>(null);
  const [convertingToVideoItem, setConvertingToVideoItem] = useState<GenerationItem | null>(null);
  const [isBulkConvertingToVideo, setIsBulkConvertingToVideo] = useState(false);
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imageUploadRef = useRef<HTMLInputElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const queueRef = useRef<number[]>([]);
  const isStoppingRef = useRef(false);
  const activeWorkersRef = useRef(0);

  const MAX_RETRIES = 3;

  useEffect(() => {
    const id = 'flow-design-system-css';
    if (document.getElementById(id)) return;
    const style = document.createElement('style');
    style.id = id;
    style.textContent = `
      .dark-scrollbar { scrollbar-width: thin; scrollbar-color: #595959 transparent; }
      .dark-scrollbar::-webkit-scrollbar { width: 6px; }
      .dark-scrollbar::-webkit-scrollbar-track { background: transparent; }
      .dark-scrollbar::-webkit-scrollbar-thumb { background: #595959; border-radius: 9999px; }
      @keyframes dropdown-enter { from { opacity: 0; transform: scale(0.95) translateY(-5px); } to { opacity: 1; transform: scale(1) translateY(0); } }
      @keyframes fade-in { from { opacity: 0; } to { opacity: 1; } }
      @keyframes scale-up { from { opacity: 0; transform: scale(0.9); } to { opacity: 1; transform: scale(1); } }
      .animate-dropdown { animation: dropdown-enter 0.15s ease-out forwards; }
      .animate-fade-in { animation: fade-in 0.5s ease-out forwards; }
      .animate-scale-up { animation: scale-up 0.4s cubic-bezier(0.16, 1, 0.3, 1) forwards; }
    `;
    document.head.appendChild(style);
  }, []);

  const handleStop = useCallback(() => {
    isStoppingRef.current = true;
    queueRef.current = [];
    setItems(prev => prev.map(it => (it.status === 'generating' || it.status === 'waiting') ? { ...it, status: 'pending', error: 'Đã dừng' } : it));
    setTimeout(() => { setIsGenerating(false); activeWorkersRef.current = 0; }, 100);
  }, []);

  const createItems = useCallback((lines: string[], images: typeof sourceImages, count: number, type: MediaType, subMode: VideoSubMode, promptMode: I2VPromptMode) => {
    const newItems: GenerationItem[] = [];
    let globalIndex = items.length + 1;
    if (type === 'image' || subMode === 't2v') {
      lines.forEach((line) => {
        for (let j = 0; j < count; j++) {
          newItems.push({ id: Math.random().toString(36).substr(2, 9), index: globalIndex++, prompt: line, type, status: 'pending', retryCount: 0 });
        }
      });
    } else {
      images.forEach((img, imgIdx) => {
        let prompt = "Animate this photo with cinematic movement";
        if (promptMode === 'shared') { if (lines.length > 0) prompt = lines[0]; }
        else { if (lines.length > imgIdx) prompt = lines[imgIdx]; else if (lines.length > 0) prompt = lines[0]; }
        for (let j = 0; j < count; j++) {
          newItems.push({ id: Math.random().toString(36).substr(2, 9), index: globalIndex++, prompt, type: 'video', sourceImage: img, status: 'pending', retryCount: 0 });
        }
      });
    }
    return newItems;
  }, [items.length]);

  const handleApply = () => {
    const lines = pastedText.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
    const newItems = createItems(lines, sourceImages, countPerPrompt, mediaType, videoSubMode, i2vPromptMode);
    setItems(prev => [...prev, ...newItems]);
    setPastedText('');
    setTimeout(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }), 100);
  };

  const handleSelectImagesFromGallery = async () => {
    setIsGalleryOpen(true);
  };

  const selectStockImage = async (stockItem: typeof GALLERY_STOCK_IMAGES[0]) => {
    setIsGalleryOpen(false);
    setUploadProgress({ current: 1, total: 1, fileName: stockItem.name });
    try {
      const base64Data = await fetchUrlAsBase64(stockItem.url);
      const { mediaId } = await Flow.upload({
        base64: base64Data,
        mimeType: 'image/jpeg',
        name: stockItem.name
      });
      const previewUrl = stockItem.url;
      setSourceImages(prev => {
        if (prev.some(img => img.name === stockItem.name)) return prev;
        return [...prev, { mediaId, previewUrl, mimeType: 'image/jpeg', name: stockItem.name }];
      });
      showToast(`✓ Đã nạp ảnh ${stockItem.name}`);
    } catch (err: any) {
      showError("Không thể nạp ảnh mẫu: " + err.message);
    } finally {
      setUploadProgress(null);
    }
  };

  const handleUploadImagesFromLocal = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || []) as File[];
    if (files.length === 0) return;

    setUploadProgress({ current: 0, total: files.length, fileName: '' });
    
    try {
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        setUploadProgress({ current: i + 1, total: files.length, fileName: file.name });

        const result = await new Promise<{mediaId: string, previewUrl: string, mimeType: string, name: string} | null>((resolve) => {
          const reader = new FileReader();
          reader.onload = async (ev) => {
            const dataUrl = ev.target?.result as string;
            const [prefix, base64Data] = dataUrl.split(',');
            const mimeType = prefix.match(/:(.*?);/)?.[1] || 'image/jpeg';
            
            try {
              const { mediaId } = await Flow.upload({
                base64: base64Data,
                mimeType: mimeType as any,
                name: file.name
              });
              const previewUrl = URL.createObjectURL(file);
              resolve({ mediaId, previewUrl, mimeType, name: file.name });
            } catch (err) {
              console.error(`Lỗi tải lên tệp #${i+1}:`, err);
              resolve(null);
            }
          };
          reader.onerror = () => resolve(null);
          reader.readAsDataURL(file);
        });

        if (result) {
          setSourceImages(prev => [...prev, result]);
        }
        await new Promise(r => setTimeout(r, 200));
      }
    } catch (err) {
      console.error("Lỗi quy trình tải hàng loạt:", err);
    } finally {
      setUploadProgress(null);
      if (imageUploadRef.current) imageUploadRef.current.value = '';
    }
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      const lines = content.split(/\r?\n/).map(l => l.trim()).filter(l => l.length > 0);
      const newItems = createItems(lines, sourceImages, countPerPrompt, mediaType, videoSubMode, i2vPromptMode);
      setItems(prev => [...prev, ...newItems]);
      setTimeout(() => scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' }), 100);
    };
    reader.readAsText(file);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const processItem = useCallback(async (itemIdx: number, currentItems: GenerationItem[]) => {
    if (isStoppingRef.current) {
      activeWorkersRef.current--;
      if (activeWorkersRef.current <= 0) setIsGenerating(false);
      return;
    }

    const item = currentItems[itemIdx];
    if (!item) {
      activeWorkersRef.current--;
      if (activeWorkersRef.current <= 0) setIsGenerating(false);
      return;
    }

    if (delaySeconds > 0 && item.retryCount === 0) {
      setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'waiting' } : it));
      await new Promise(r => setTimeout(r, delaySeconds * 1000));
    }

    if (isStoppingRef.current) {
      activeWorkersRef.current--;
      if (activeWorkersRef.current <= 0) setIsGenerating(false);
      return;
    }

    // Credits checking before processing
    const cost = item.type === 'image' ? 200 : 1000;
    if (!currentUser) {
      setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'failed', error: 'Bạn cần đăng nhập đám mây để tạo.' } : it));
      activeWorkersRef.current--;
      if (activeWorkersRef.current <= 0) setIsGenerating(false);
      return;
    }

    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(`⚠️ Không đủ Credit! Sáng tạo này yêu cầu ${cost} Cr, tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy bấm Nạp Thêm để bổ sung.`);
      if (onRefillClick) onRefillClick();
      setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'failed', error: `Yêu cầu nạp credits: Cần ${cost} Cr nhưng chỉ còn ${currentUser.credits} Cr.` } : it));
      activeWorkersRef.current--;
      if (activeWorkersRef.current <= 0) setIsGenerating(false);
      return;
    }

    setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'generating' } : it));

    const tryGenerate = async (attempt: number): Promise<boolean> => {
      if (isStoppingRef.current) return false;
      try {
        let result;
        const useKey = getActiveFlowApiKey(itemIdx);
        if (item.type === 'image') {
          result = await Flow.generate.image({
            prompt: item.prompt,
            modelDisplayName: item.modelOverride || imageModel,
            aspectRatio: imageAspectRatio as any,
            referenceImageMediaIds: item.sourceImage ? [item.sourceImage.mediaId] : undefined,
            customApiKey: useKey
          });
        } else {
          result = await Flow.generate.video({
            prompt: item.prompt,
            modelDisplayName: item.modelOverride || videoModel,
            aspectRatio: videoAspectRatio as any,
            durationSeconds: parseInt(videoDuration),
            firstFrameImageMediaId: item.sourceImage?.mediaId, 
            customApiKey: useKey
          });
        }
        if (isStoppingRef.current) return false;
        
        // Success deduction in Firebase
        if (!currentUser.isAdmin) {
          const userDocRef = doc(db, 'app_users', currentUser.email.toLowerCase());
          const newCredits = Math.max(0, currentUser.credits - cost);
          await setDoc(userDocRef, { credits: newCredits }, { merge: true });
          setCurrentUser(prev => prev ? { ...prev, credits: newCredits } : null);
        }

        const blobUrl = item.type === 'video' ? base64ToBlobUrl(result.base64, result.mimeType) : undefined;
        setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'completed', result: { ...result, blobUrl }, error: undefined } : it));
        return true;
      } catch (err: any) {
        if (isStoppingRef.current) return false;
        const errorMsg = String(err?.message || err);
        const isRateLimit = errorMsg.toLowerCase().includes('rate limit') || errorMsg.toLowerCase().includes('too fast') || errorMsg.toLowerCase().includes('quota');
        let waitTime = 3000 * (attempt + 1);
        if (isRateLimit) waitTime = 10000 * (attempt + 1);
        if (attempt < MAX_RETRIES && !isStoppingRef.current) {
          setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'waiting', error: isRateLimit ? 'Hết băng thông (Chờ 10s)...' : 'Thử lại...' } : it));
          await new Promise(r => setTimeout(r, waitTime));
          if (isStoppingRef.current) return false;
          return tryGenerate(attempt + 1);
        }
        setItems(prev => prev.map((it, idx) => idx === itemIdx ? { ...it, status: 'failed', error: errorMsg, retryCount: attempt } : it));
        return false;
      }
    };

    await tryGenerate(0);

    if (queueRef.current.length > 0 && !isStoppingRef.current) {
      const nextIdx = queueRef.current.shift();
      if (nextIdx !== undefined) {
        setItems(latest => { processItem(nextIdx, latest); return latest; });
      } else {
        activeWorkersRef.current--;
        if (activeWorkersRef.current <= 0) setIsGenerating(false);
      }
    } else {
      activeWorkersRef.current--;
      if (activeWorkersRef.current <= 0) setIsGenerating(false);
    }
  }, [imageModel, imageAspectRatio, videoModel, videoAspectRatio, videoDuration, delaySeconds, currentUser, setCurrentUser]);

  const handleGenerateAll = (customItems?: GenerationItem[]) => {
    const listToProcess = customItems || items;
    if (listToProcess.length === 0 || isGenerating) return;
    
    if (!currentUser) {
      showError("⚠️ Bạn cần đăng nhập tài khoản đám mây để tạo tác phẩm.");
      return;
    }

    isStoppingRef.current = false;
    setIsGenerating(true);
    const updatedItems = listToProcess.map(it => (it.status === 'completed' || it.status === 'generating' || it.status === 'waiting') ? it : { ...it, status: 'pending' as ItemStatus, error: undefined, retryCount: 0 });
    setItems(updatedItems);
    const pendingIndices = updatedItems.map((it, idx) => (it.status === 'pending' || it.status === 'failed') ? idx : -1).filter(idx => idx !== -1);
    if (pendingIndices.length === 0) { setIsGenerating(false); return; }
    queueRef.current = pendingIndices;
    const countToStart = Math.min(queueRef.current.length, concurrency);
    activeWorkersRef.current = countToStart;
    const initialBatch = [];
    for(let i = 0; i < countToStart; i++) {
      const idx = queueRef.current.shift();
      if (idx !== undefined) initialBatch.push(idx);
    }
    initialBatch.forEach(idx => processItem(idx, updatedItems));
  };

  const handleEditAccept = (instruction: string) => {
    if (!editingItem || !editingItem.result) return;
    setItems(prev => {
      const idxToEdit = prev.findIndex(it => it.id === editingItem.id);
      if (idxToEdit === -1) return prev;
      const newList = [...prev];
      newList[idxToEdit] = {
        ...newList[idxToEdit], prompt: instruction, status: 'pending', retryCount: 0, isEdit: true,
        sourceImage: { mediaId: editingItem.result!.mediaId, previewUrl: base64ToBlobUrl(editingItem.result!.base64, editingItem.result!.mimeType), mimeType: editingItem.result!.mimeType, name: `Edit_${editingItem.index}` },
        result: undefined, error: undefined
      };
      if (!isGenerating) setTimeout(() => handleGenerateAll(newList), 100);
      else if (!queueRef.current.includes(idxToEdit)) queueRef.current.push(idxToEdit);
      return newList;
    });
    setEditingItem(null);
  };

  const handleConvertToVideoAccept = (instruction: string, chosenModel?: string) => {
    if (!convertingToVideoItem || !convertingToVideoItem.result) return;
    setItems(prev => {
      const idxToConvert = prev.findIndex(it => it.id === convertingToVideoItem.id);
      if (idxToConvert === -1) return prev;
      const newList = [...prev];
      newList[idxToConvert] = {
        ...newList[idxToConvert], type: 'video', prompt: instruction, modelOverride: chosenModel, status: 'pending', retryCount: 0, isEdit: true,
        sourceImage: { mediaId: convertingToVideoItem.result!.mediaId, previewUrl: base64ToBlobUrl(convertingToVideoItem.result!.base64, convertingToVideoItem.result!.mimeType), mimeType: convertingToVideoItem.result!.mimeType, name: `I2V_${convertingToVideoItem.index}` },
        result: undefined, error: undefined
      };
      if (!isGenerating) setTimeout(() => handleGenerateAll(newList), 100);
      else if (!queueRef.current.includes(idxToConvert)) queueRef.current.push(idxToConvert);
      return newList;
    });
    setConvertingToVideoItem(null);
  };

  const handleBulkConvertToVideoAccept = (instruction: string, chosenModel?: string) => {
    setItems(prev => {
      const newList = prev.map(it => {
        if (it.status === 'completed' && it.type === 'image' && it.result) {
          return {
            ...it, type: 'video' as MediaType, prompt: instruction, modelOverride: chosenModel, status: 'pending' as ItemStatus, retryCount: 0, isEdit: true,
            sourceImage: { mediaId: it.result.mediaId, previewUrl: base64ToBlobUrl(it.result.base64, it.result.mimeType), mimeType: it.result.mimeType, name: `Bulk_I2V_${it.index}` },
            result: undefined, error: undefined
          };
        }
        return it;
      });
      if (!isGenerating) setTimeout(() => handleGenerateAll(newList), 100);
      return newList;
    });
    setIsBulkConvertingToVideo(false);
  };

  const downloadAsZip = async () => {
    const completedItems = items.filter(it => it.status === 'completed' && it.result);
    if (completedItems.length === 0) return;
    
    setDownloadState('processing');
    
    try {
      const zip = new JSZip();
      
      completedItems.forEach((item) => {
        const ext = item.result!.mimeType.split('/')[1]?.replace('jpeg', 'jpg') || (item.type === 'image' ? 'jpg' : 'mp4');
        const filename = sanitizeFilename(item.sourceImage?.name || 'media', item.index, ext);
        zip.file(filename, item.result!.base64, { base64: true });
      });

      const blob = await zip.generateAsync({ 
        type: 'blob',
        compression: "STORE" 
      });
      
      const base64 = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result as string;
          resolve(dataUrl.split(',')[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const finalFilename = `${zipFileName || 'Qne'}.zip`;

      await Flow.download({ 
        base64, 
        mimeType: 'application/zip', 
        filename: finalFilename 
      });

      setDownloadState('done');
      setTimeout(() => setDownloadState('idle'), 3000);
    } catch (err) { 
      console.error('Lỗi khi nén/tải ZIP:', err); 
      setDownloadState('idle'); 
      showError("Lỗi bộ nhớ: Vui lòng giảm bớt dung lượng hoặc số lượng tệp để tránh đầy RAM trình duyệt.");
    }
  };

  const imageModelOptions = [
    { label: '🍌 Nano Banana Pro (Miễn phí)', value: '🍌 Nano Banana Pro' },
    { label: '🍌 Nano Banana 2 (Trực quan)', value: '🍌 Nano Banana 2' },
    { label: 'Imagen 4 Ultra (Nghệ thuật)', value: 'Imagen 4' },
  ];

  const videoModelOptions = [
    { label: 'Omni Flash (Cơ bản - Tiết kiệm)', value: 'Omni Flash' },
    { label: 'Veo 3.1 - Lite (Siêu nhanh)', value: 'Veo 3.1 - Lite' },
    { label: 'Veo 3.1 - Quality (Cao cấp nhất)', value: 'Veo 3.1 - Quality' },
  ];

  const imageAspectRatioOptions = [
    { label: '1:1', value: '1:1' },
    { label: '16:9', value: '16:9' },
    { label: '9:16', value: '9:16' },
    { label: '4:3', value: '4:3' },
    { label: '3:4', value: '3:4' },
  ];

  const videoAspectRatioOptions = [
    { label: '16:9', value: '16:9' },
    { label: '9:16', value: '9:16' }
  ];

  const videoDurationOptions = [
    { label: '4 giây', value: '4' },
    { label: '6 giây', value: '6' },
    { label: '8 giây', value: '8' },
    { label: '10 giây', value: '10' }
  ];

  const completedCount = items.filter(it => it.status === 'completed').length;
  const completedImagesCount = items.filter(it => it.status === 'completed' && it.type === 'image').length;
  const failedCount = items.filter(it => it.status === 'failed').length;
  const progress = items.length > 0 ? ((completedCount + failedCount) / items.length) * 100 : 0;

  if (!hasStarted) {
    return (
      <div className="h-full w-full flex items-center justify-center bg-[#0e0e0e] overflow-hidden relative min-h-[500px]">
        <div className="absolute top-[-10%] left-[-10%] w-[40%] h-[40%] bg-blue-500/10 blur-[120px] rounded-full" />
        <div className="absolute bottom-[-10%] right-[-10%] w-[40%] h-[40%] bg-purple-500/10 blur-[120px] rounded-full" />
        <div className="relative z-10 flex flex-col items-center max-w-[480px] text-center px-8 animate-scale-up">
          <div className="w-20 h-20 bg-white/5 border border-white/10 rounded-3xl flex items-center justify-center mb-8 shadow-2xl">
            <span className="material-symbols-outlined text-[44px] text-blue-400">rocket_launch</span>
          </div>
          <h1 className="text-[32px] font-black text-white tracking-tighter leading-none mb-3">D2M MEDIA <span className="text-blue-500">v3.0</span></h1>
          <p className="text-[14px] font-medium text-white/40 mb-10 leading-relaxed uppercase tracking-wider">Tool được nghiên cứu và phát triển bởi D2M Media</p>
          
          <button onClick={() => setHasStarted(true)} className="group relative w-full h-[54px] bg-blue-500 hover:bg-blue-600 active:bg-blue-700 rounded-2xl flex items-center justify-center gap-3 transition-all duration-300 shadow-[0_0_40px_-10px_rgba(59,130,246,0.5)] cursor-pointer">
            <span className="text-[16px] font-black text-white uppercase tracking-widest">Bắt đầu trải nghiệm</span>
            <span className="material-symbols-outlined text-[20px] text-white group-hover:translate-x-1 transition-transform">arrow_forward</span>
          </button>
          <p className="mt-8 text-[10px] font-black text-white/20 uppercase tracking-[3px]">Created by ThienLe</p>
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-full w-full bg-[#0e0e0e] text-white animate-fade-in relative min-h-[500px]">
      {/* Sidebar Panel */}
      <div className="relative border-r border-[rgba(218,220,224,0.15)] flex flex-col items-start justify-between overflow-clip px-[10px] py-[12px] w-[300px] h-full min-h-0 bg-[#0e0e0e] shrink-0">
        <div className="flex flex-col gap-[18px] items-start w-full overflow-y-auto h-full pr-1 dev-scroll dark-scrollbar">
          
          {/* USER CREDIT BOX (TOP LEFT OF PARTITION 3) */}
          <div className="flex items-center justify-between gap-3 bg-neutral-900 border border-neutral-800 p-3 rounded-2xl w-full text-left shrink-0 animate-dropdown">
            <div className="flex flex-col gap-0.5">
              <span className="text-[9px] text-[#A3A3A3] font-bold tracking-wider uppercase">Số Dư Tín Dụng</span>
              <span className="text-sm font-black text-rose-400 font-sans tracking-tight">
                {currentUser ? (currentUser.isAdmin ? "Vô hạn (Admin)" : `${currentUser.credits.toLocaleString("vi-VN")} Cr`) : "0 Cr"}
              </span>
            </div>
            {onRefillClick && (
              <button
                type="button"
                onClick={onRefillClick}
                className="text-[9.5px] font-black uppercase bg-rose-600 hover:bg-rose-500 text-white px-3 py-1.5 rounded-xl cursor-pointer transition shadow-[0px_2px_4px_rgba(0,0,0,0.3)] shrink-0"
              >
                Nạp Thêm ⚡
              </button>
            )}
          </div>

          <div className="flex flex-col gap-2 w-full">
            <SectionLabel>Loại Phương Tiện</SectionLabel>
            <SegmentedToggle 
              value={mediaType}
              onChange={(v) => { if (isGenerating) handleStop(); setMediaType(v as MediaType); setItems([]); }}
              items={[
                { value: 'image', label: 'Tạo Ảnh', icon: <span className="material-symbols-outlined text-[16px]">image</span> },
                { value: 'video', label: 'Tạo Video', icon: <span className="material-symbols-outlined text-[16px]">movie</span> },
              ]}
            />
          </div>

          {mediaType === 'video' && (
            <div className="flex flex-col gap-2 w-full animate-dropdown">
              <SectionLabel>Chế độ Video</SectionLabel>
              <SegmentedToggle 
                value={videoSubMode}
                onChange={(v) => { if (isGenerating) handleStop(); setVideoSubMode(v as VideoSubMode); setItems([]); }}
                items={[
                  { value: 't2v', label: 'Chữ ra Video', icon: <span className="material-symbols-outlined text-[16px]">title</span> },
                  { value: 'i2v', label: 'Ảnh ra Video', icon: <span className="material-symbols-outlined text-[16px]">add_photo_alternate</span> },
                ]}
              />
            </div>
          )}

          {mediaType === 'video' && videoSubMode === 'i2v' && (
            <div className="flex flex-col gap-2 w-full animate-dropdown">
              <div className="flex justify-between items-center px-1">
                <SectionLabel>Ảnh nguồn ({sourceImages.length})</SectionLabel>
                {sourceImages.length > 0 && (
                  <button onClick={() => { setSourceImages([]); }} className="text-[10px] text-red-400 font-bold hover:underline flex items-center gap-1 cursor-pointer">
                    <span className="material-symbols-outlined text-[12px]">delete</span> Xóa hết
                  </button>
                )}
              </div>
              
              <div className="flex flex-col gap-1.5 w-full">
                <div className="grid grid-cols-2 gap-1.5">
                  <PillButton variant="outline" onClick={handleSelectImagesFromGallery} icon={<span className="material-symbols-outlined text-[18px]">photo_library</span>} className="!px-1 select-none">Thư viện</PillButton>
                  <PillButton variant="outline" onClick={() => imageUploadRef.current?.click()} icon={<span className="material-symbols-outlined text-[18px]">upload</span>} className="!px-1 select-none" disabled={!!uploadProgress}>
                    {uploadProgress ? `${uploadProgress.current}/${uploadProgress.total}` : 'Từ Máy'}
                  </PillButton>
                  <input type="file" ref={imageUploadRef} className="hidden" multiple accept="image/*" onChange={handleUploadImagesFromLocal} />
                </div>

                {uploadProgress && (
                  <div className="px-2 py-2 bg-blue-500/10 border border-blue-500/20 rounded-xl animate-pulse">
                    <p className="text-[10px] font-bold text-blue-400 uppercase flex items-center gap-2">
                      <span className="material-symbols-outlined text-[12px] animate-spin">refresh</span>
                      Đang xử lý: {uploadProgress.current}/{uploadProgress.total}
                    </p>
                    <p className="text-[9px] text-blue-300/60 truncate mt-0.5">{uploadProgress.fileName}</p>
                  </div>
                )}

                {sourceImages.length > 0 && (
                  <div className="flex gap-1.5 flex-wrap max-h-32 overflow-y-auto p-2 bg-white/5 rounded-xl border border-white/10 dark-scrollbar mt-1">
                    {sourceImages.map((img, i) => (
                      <div key={img.mediaId} className="group relative">
                        <img src={img.previewUrl} className="w-8 h-8 rounded-md object-cover border border-white/10" alt="src" />
                        <button onClick={() => { setSourceImages(prev => prev.filter((_, idx) => idx !== i)); }} className="absolute -top-1 -right-1 w-3.5 h-3.5 bg-red-500 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer">
                          <span className="material-symbols-outlined text-[10px] text-white">close</span>
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {mediaType === 'video' && videoSubMode === 'i2v' && (
            <div className="flex flex-col gap-2 w-full animate-dropdown">
              <SectionLabel>Chế độ Prompt I2V</SectionLabel>
              <SegmentedToggle value={i2vPromptMode} onChange={(v) => { if (isGenerating) handleStop(); setI2VPromptMode(v as I2VPromptMode); }} items={[{ value: 'shared', label: 'Dùng chung', icon: <span className="material-symbols-outlined text-[16px]">group</span> }, { value: 'individual', label: 'Mỗi ảnh 1 prompt', icon: <span className="material-symbols-outlined text-[16px]">person</span> }]} />
            </div>
          )}

          <div className="flex flex-col gap-2 w-full">
            <SectionLabel>{videoSubMode === 'i2v' && mediaType === 'video' ? (i2vPromptMode === 'shared' ? 'Prompt dùng chung' : 'Danh sách Prompt cho từng ảnh') : 'Danh sách Prompt'}</SectionLabel>
            <SegmentedToggle value={inputMode} onChange={(v) => setInputMode(v as 'file' | 'paste')} items={[{ value: 'file', label: 'Tệp .txt', icon: <span className="material-symbols-outlined text-[16px]">upload_file</span> }, { value: 'paste', label: 'Dán trực tiếp', icon: <span className="material-symbols-outlined text-[16px]">content_paste</span> }]} />

            {inputMode === 'file' ? (
              <div className="flex flex-col gap-2 mt-1">
                <input type="file" ref={fileInputRef} className="hidden" accept=".txt" onChange={handleFileUpload} />
                <PillButton variant="outline" className="w-full" onClick={() => fileInputRef.current?.click()} icon={<span className="material-symbols-outlined text-[18px]">add</span>}>Chọn file .txt</PillButton>
              </div>
            ) : (
              <div className="flex flex-col gap-1.5 mt-1">
                <TextInput value={pastedText} onChange={setPastedText} placeholder={videoSubMode === 'i2v' ? (i2vPromptMode === 'shared' ? "Nhập 1 prompt cho tất cả ảnh..." : "Mỗi dòng là prompt cho 1 ảnh tương ứng...") : "Mỗi dòng là một prompt..."} />
                <PillButton variant="outline" className="w-full" disabled={!pastedText.trim()} onClick={handleApply} icon={<span className="material-symbols-outlined text-[18px]">add_circle</span>}>Thêm vào danh sách</PillButton>
              </div>
            )}
          </div>

          <div className="flex flex-col gap-1.5 w-full">
            <SectionLabel>Cấu hình {mediaType === 'image' ? 'Ảnh' : 'Video'}</SectionLabel>
            {mediaType === 'image' ? (
              <>
                <FieldDropdown label="Mô hình (Model)" value={imageModel} options={imageModelOptions} onChange={setImageModel} />
                <FieldDropdown label="Tỉ lệ khung hình" value={imageAspectRatio} options={imageAspectRatioOptions} onChange={setImageAspectRatio} />
              </>
            ) : (
              <>
                <FieldDropdown label="Mô hình Video" value={videoModel} options={videoModelOptions} onChange={setVideoModel} />
                <div className="flex gap-1 w-full h-[49px]">
                  <FieldDropdown label="Tỉ lệ" value={videoAspectRatio} options={videoAspectRatioOptions} onChange={setVideoAspectRatio} className={videoModel === 'Omni Flash' ? "flex-1" : "w-full"} />
                  {videoModel === 'Omni Flash' && (
                    <FieldDropdown label="Thời lượng" value={videoDuration} options={videoDurationOptions} onChange={setVideoDuration} className="flex-1" />
                  )}
                </div>
              </>
            )}
            <div className="flex gap-1 w-full h-[49px]">
              <DragNumberField label="Độ trễ" value={delaySeconds} min={0} max={200} suffix=" s" onChange={setDelaySeconds} className="flex-1" />
              <DragNumberField label="Cụm prompt (Combo)" value={concurrency} min={1} max={20} onChange={setConcurrency} className="flex-1" />
            </div>
            <DragNumberField label="Số lượng mỗi Prompt" value={countPerPrompt} min={1} max={10} onChange={setCountPerPrompt} />
            <SimpleTextInput label="Tên file ZIP" value={zipFileName} onChange={setZipFileName} placeholder="Qne" />
          </div>

          {/* LUỒNG TÀI KHOẢN FLOW (API STREAMS MANAGER) */}
          <div className="flex flex-col gap-2.5 w-full bg-white/5 p-3 rounded-2xl border border-white/5 text-left snap-none">
            <div className="flex items-center justify-between border-b border-white/10 pb-1.5">
              <span className="text-[10px] font-black text-rose-400 font-sans tracking-wider uppercase flex items-center gap-1">
                <span>⚡</span> LUỒNG TÀI KHOẢN FLOW ({flowAccounts.length})
              </span>
              <div className="flex items-center gap-1.5">
                <span className="text-[9px] text-white/40">Đa luồng</span>
                <input
                  type="checkbox"
                  checked={isMultiThreadMode}
                  onChange={(e) => setIsMultiThreadMode(e.target.checked)}
                  className="w-3.5 h-3.5 accent-rose-500 rounded border-white/25 cursor-pointer bg-neutral-900"
                />
              </div>
            </div>

            {/* Quick Email & Key Bind form */}
            <div className="flex flex-col gap-1.5">
              <input
                type="text"
                placeholder="Gmail tài khoản..."
                value={newFlowEmail}
                onChange={(e) => setNewFlowEmail(e.target.value)}
                className="w-full text-[10.5px] bg-[#0c0c0c] border border-white/10 rounded-lg py-1 px-2.5 text-white placeholder-white/30 focus:border-rose-500 outline-none"
              />
              <div className="flex gap-1">
                <input
                  type="password"
                  placeholder="Gemini API Key..."
                  value={newFlowKey}
                  onChange={(e) => setNewFlowKey(e.target.value)}
                  className="flex-1 text-[10.5px] bg-[#0c0c0c] border border-white/10 rounded-lg py-1 px-2.5 text-white placeholder-white/30 focus:border-rose-500 outline-none"
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!newFlowEmail || !newFlowKey) {
                      showError("Vui lòng nhập Email và API Key đầy đủ!");
                      return;
                    }
                    const newAcc = {
                      id: "stream_" + Math.random().toString(36).substr(2, 9),
                      email: newFlowEmail.trim(),
                      apiKey: newFlowKey.trim(),
                      active: true
                    };
                    setFlowAccounts(prev => [...prev, newAcc]);
                    setNewFlowEmail("");
                    setNewFlowKey("");
                    showToast("✓ Đã thêm một luồng API mới thành công!");
                  }}
                  className="bg-rose-600 hover:bg-rose-500 text-white font-bold text-[10px] px-2.5 rounded-lg cursor-pointer transition py-1 shrink-0"
                >
                  Thêm
                </button>
              </div>
            </div>

            {/* Stream List */}
            <div className="flex flex-col gap-1 max-h-36 overflow-y-auto pr-0.5 dark-scrollbar">
              {flowAccounts.length === 0 ? (
                <p className="text-[9px] text-white/30 italic">Hệ thống đang sử dụng mặc định 1 luồng hệ thống dự phòng.</p>
              ) : (
                flowAccounts.map((acc, index) => (
                  <div key={acc.id} className="flex items-center justify-between gap-1.5 bg-[#0c0c0c] border border-white/5 p-1.5 rounded-lg">
                    <div className="flex items-center gap-1.5 min-w-0 flex-1">
                      <input
                        type="checkbox"
                        checked={acc.active}
                        onChange={() => {
                          setFlowAccounts(prev => prev.map(a => a.id === acc.id ? { ...a, active: !a.active } : a));
                        }}
                        className="w-3 h-3 accent-emerald-500 cursor-pointer rounded bg-neutral-900"
                        title="Bật/Tắt luồng"
                      />
                      <div className="flex flex-col min-w-0 flex-1">
                        <span className="text-[9.5px] text-white/90 font-mono truncate" title={acc.email}>
                          {acc.email}
                        </span>
                        <span className="text-[8px] text-white/40 font-mono truncate">
                          Key: {acc.apiKey.substring(0, 5)}...{acc.apiKey.substring(acc.apiKey.length - 4)}
                        </span>
                      </div>
                    </div>
                    
                    <button
                      type="button"
                      onClick={() => {
                        setFlowAccounts(prev => prev.filter(a => a.id !== acc.id));
                        showToast(`✓ Đã xóa luồng của email ${acc.email}`);
                      }}
                      className="text-white/40 hover:text-red-400 p-0.5 flex items-center shrink-0"
                    >
                      <span className="material-symbols-outlined text-[14px]">delete</span>
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          {(isGenerating || progress > 0) && (
            <div className="flex flex-col gap-2 w-full px-1 py-1 bg-white/5 rounded-xl border border-white/5 mb-4 shrink-0">
              <div className="flex justify-between items-center px-1"><span className="text-[10px] font-bold text-white/40 uppercase">Tiến trình: {Math.round(progress)}%</span><span className="text-[10px] font-medium text-white">{completedCount + failedCount}/{items.length}</span></div>
              <div className="w-full h-1 bg-white/10 rounded-full overflow-hidden"><div className={`h-full transition-all duration-300 ${isGenerating ? 'bg-blue-400' : 'bg-green-500'}`} style={{ width: `${progress}%` }} /></div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-[5px] items-start w-full pt-4 border-t border-[rgba(218,220,224,0.1)] bg-[#0e0e0e] shrink-0">
          {completedImagesCount > 0 && !isGenerating && (
            <PillButton variant="outline" className="w-full h-[36px] !border-blue-500/50 !text-blue-300 hover:!bg-blue-500/10 animate-dropdown" onClick={() => setIsBulkConvertingToVideo(true)} icon={<span className="material-symbols-outlined text-[18px]">movie_edit</span>}>Chuyển tất cả ({completedImagesCount}) &rarr; Video</PillButton>
          )}
          {!isGenerating ? (
            <PillButton variant="solid" className="w-full h-[40px] !rounded-xl" disabled={items.length === 0} onClick={() => handleGenerateAll()} icon={<span className="material-symbols-outlined text-[18px]">play_arrow</span>}>
              {completedCount > 0 ? 'Tiếp tục chạy' : 'Bắt đầu chạy'} (Cần {items.filter(it => it.status === 'pending' || it.status === 'failed').reduce((sum, it) => sum + (it.type === 'image' ? 200 : 1000), 0).toLocaleString("vi-VN")} Cr)
            </PillButton>
          ) : (
            <PillButton variant="filled" className="w-full h-[40px] !rounded-xl !bg-red-500 !text-white !opacity-100" onClick={handleStop} icon={<span className="material-symbols-outlined text-[18px]">stop</span>}>Dừng khẩn cấp</PillButton>
          )}
          <div className="flex gap-1.5 w-full">
            <PillButton variant="outline" className="flex-1" disabled={completedCount === 0} onClick={() => {
              localStorage.setItem(`FLOW3_PROJECT_${Date.now()}`, JSON.stringify(items));
              showToast("✓ Đã lưu toàn bộ kết quả vào block project lịch sử!");
            }} icon={<span className="material-symbols-outlined text-[18px]">save</span>}>
              SAVE
            </PillButton>
            <PillButton variant="outline" className="flex-1" disabled={completedCount === 0 || downloadState !== 'idle'} onClick={downloadAsZip} icon={<span className="material-symbols-outlined text-[18px]">download</span>}>
              {downloadState === 'processing' ? 'Đang nén zip...' : downloadState === 'done' ? 'Tải xong ✓' : `Tải xuống`}
            </PillButton>
          </div>
        </div>
      </div>

      <div className="flex-1 flex flex-col h-full overflow-hidden bg-[#0a0a0a]">
        {items.length === 0 ? (
          <div className="flex-1 flex flex-col items-center justify-center text-white/10 text-center px-10">
            <span className="material-symbols-outlined text-[80px] mb-6 opacity-20 text-blue-400 animate-pulse">rocket_launch</span>
            <h2 className="text-white/40 text-[20px] font-medium mb-3">Hệ thống FLOW MEDIA</h2>
            <p className="text-[13px] font-medium tracking-[0.2px] max-w-sm opacity-30">Phòng sáng tác nội dung bulk quy mô kỹ thuật số cao cấp.</p>
          </div>
        ) : (
          <div ref={scrollRef} className="flex-1 p-6 overflow-y-auto dark-scrollbar scroll-smooth">
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-4">
              {items.map((it, idx) => {
                if (it.status === 'completed' && it.result) {
                  return (
                    <div key={it.id} className="group relative aspect-video bg-[#111] rounded-2xl overflow-hidden border border-white/5 hover:border-white/20 transition-all shadow-lg text-left">
                      {it.type === 'image' ? <img src={`data:${it.result.mimeType};base64,${it.result.base64}`} alt={`Res ${it.index}`} className="w-full h-full object-cover" /> : <video src={it.result.blobUrl} className="w-full h-full object-cover" loop muted autoPlay playsInline />}
                      <div className="absolute inset-x-0 bottom-0 p-3 bg-gradient-to-t from-black/95 via-black/60 to-transparent opacity-0 group-hover:opacity-100 transition-opacity z-20">
                        {it.sourceImage && <div className="flex items-center gap-1 mb-1.5"><span className="material-symbols-outlined text-[10px] text-blue-400">image</span><span className="text-[9px] text-blue-300 font-bold truncate max-w-[150px]">{it.sourceImage.name}</span></div>}
                        <p className="text-[10px] text-white/90 line-clamp-2 font-medium leading-relaxed">{it.prompt}</p>
                        <div className="mt-3 flex gap-1">
                          <button onClick={() => { setPastedText(prev => prev ? prev + '\n' + it.prompt : it.prompt); showToast('Đã chép prompt vào ô nhập bên trái để dùng lại!'); }} className="w-6 h-6 rounded-lg bg-white/20 hover:bg-white/30 flex items-center justify-center backdrop-blur-sm cursor-pointer" title="Dùng lại prompt"><span className="material-symbols-outlined text-[14px] text-white">content_copy</span></button>
                          {it.type === 'image' ? (
                            <><PillButton variant="solid" className="!h-[24px] !rounded-lg !text-[9px] flex-[2]" onClick={() => setEditingItem(it)} icon={<span className="material-symbols-outlined text-[14px]">auto_fix_high</span>}>Sửa Ảnh</PillButton><PillButton variant="outline" className="!h-[24px] !rounded-lg !text-[9px] flex-[2] !bg-blue-500/20 !border-blue-500/30" onClick={() => setConvertingToVideoItem(it)} icon={<span className="material-symbols-outlined text-[14px]">movie</span>}>Sang Video</PillButton></>
                          ) : (
                            <PillButton variant="outline" className="!h-[24px] !rounded-lg !text-[9px] flex-1" onClick={() => setEditingItem(it)} icon={<span className="material-symbols-outlined text-[14px]">edit</span>}>Sửa Video</PillButton>
                          )}
                          <button onClick={() => Flow.download({ base64: it.result!.base64, mimeType: it.result!.mimeType, filename: `Flow_${it.index}.${it.result!.mimeType.split('/')[1]}` })} className="w-6 h-6 rounded-lg bg-white/20 hover:bg-white/30 flex items-center justify-center backdrop-blur-sm cursor-pointer"><span className="material-symbols-outlined text-[14px] text-white">download</span></button>
                        </div>
                      </div>
                      <div className="absolute top-2 left-2 flex items-center gap-1.5 px-2 py-1 bg-black/60 backdrop-blur-md rounded-lg border border-white/10 z-10"><span className="text-[10px] font-bold text-white/80">#{String(it.index).padStart(3, '0')}</span>{it.isEdit && <span className="text-[8px] bg-blue-500 text-white px-1 rounded uppercase font-black">EDIT</span>}<span className="w-1.5 h-1.5 rounded-full bg-green-500" /></div>
                      <div className="absolute top-2 right-2 p-1 bg-black/60 backdrop-blur-md rounded-lg border border-white/10 z-10"><span className="material-symbols-outlined text-[14px] text-white/60">{it.type === 'image' ? 'image' : 'videocam'}</span></div>
                    </div>
                  );
                }
                if (it.status === 'generating') {
                  return (
                    <div key={it.id} className="aspect-video bg-white/5 rounded-2xl border border-white/20 animate-pulse flex flex-col items-center justify-center gap-3 relative overflow-hidden">
                      {it.sourceImage && <img src={it.sourceImage.previewUrl} className="absolute inset-0 w-full h-full object-cover opacity-20 blur-sm" alt="bg" />}
                      <span className="material-symbols-outlined text-white/60 text-[32px] animate-spin relative z-10">refresh</span>
                      <div className="flex flex-col items-center relative z-10"><span className="text-[10px] text-white/80 font-bold uppercase tracking-widest">Đang tạo #{it.index}</span>{it.sourceImage && <span className="text-[8px] text-blue-300/60 font-bold truncate max-w-[150px] mb-1">Gốc: {it.sourceImage.name}</span>}</div>
                    </div>
                  );
                }
                if (it.status === 'waiting') {
                  return (
                    <div key={it.id} className="aspect-video bg-blue-500/5 rounded-2xl border border-blue-500/10 flex flex-col items-center justify-center gap-2 relative">{it.sourceImage && <img src={it.sourceImage.previewUrl} className="absolute inset-0 w-full h-full object-cover opacity-10" alt="bg" />}<span className="material-symbols-outlined text-blue-400/60 text-[28px] animate-pulse">hourglass_top</span><span className="text-[10px] text-blue-400/60 font-bold uppercase tracking-tight">Đang chờ #{it.index}</span></div>
                  );
                }
                if (it.status === 'failed') {
                  return (
                    <div key={it.id} className="aspect-video bg-red-500/5 rounded-2xl border border-red-500/10 flex flex-col items-center justify-center gap-2 p-4 text-center group relative overflow-hidden">{it.sourceImage && <img src={it.sourceImage.previewUrl} className="absolute inset-0 w-full h-full object-cover opacity-10" alt="bg" />}<span className="material-symbols-outlined text-red-400/60 text-[28px]">error_outline</span><span className="text-[10px] text-red-400/80 font-bold">LỖI MỤC #{it.index}</span><div className="absolute inset-0 bg-black/90 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center p-4 rounded-2xl"><p className="text-[9px] text-red-300 mb-2 font-medium">{it.error}</p><PillButton variant="outline" className="scale-75 !py-1" onClick={() => processItem(idx, items)}>Thử lại (Tốn {it.type === 'image' ? 200 : 1000} Cr)</PillButton></div></div>
                  );
                }
                return (
                  <div key={it.id} className="aspect-video bg-white/[0.02] rounded-2xl border border-white/[0.05] flex flex-col items-center justify-center relative overflow-hidden">{it.sourceImage && <img src={it.sourceImage.previewUrl} className="absolute inset-0 w-full h-full object-cover opacity-10" alt="bg" />}<span className="text-[10px] text-white/10 font-bold relative z-10">#{it.index} - Chờ xử lý</span></div>
                );
              })}
            </div>
            
            {!isGenerating && completedCount > 0 && (
              <div className="mt-16 mb-8 p-10 rounded-[32px] bg-white/5 border border-white/10 flex flex-col items-center gap-6 text-center animate-dropdown max-w-xl mx-auto shadow-2xl backdrop-blur-sm">
                <div className="flex gap-8 items-center"><div className="flex flex-col items-center"><span className="text-[32px] font-black text-green-400">{completedCount}</span><span className="text-[10px] text-white/40 uppercase font-black tracking-widest">Thành công</span></div><div className="w-px h-10 bg-white/10" /><div className="flex flex-col items-center"><span className="text-[32px] font-black text-red-400/50">{failedCount}</span><span className="text-[10px] text-white/40 uppercase font-black tracking-widest">Thất bại</span></div></div>
                <div className="space-y-1"><h3 className="text-[20px] font-bold text-white tracking-tight">{completedCount === items.length ? 'Tuyệt vời! Hoàn tất 100%' : 'Tiến trình hoàn thành một phần'}</h3><p className="text-[12px] text-white/40">Sẵn sàng xuất kho hàng loạt trong 1 tệp ZIP duy nhất.</p></div>
                <div className="flex gap-3 w-full">
                  <PillButton variant="solid" className="flex-1 h-[44px]" onClick={downloadAsZip} disabled={downloadState !== 'idle'} icon={<span className="material-symbols-outlined text-[20px]">download_for_offline</span>}>
                    {downloadState === 'processing' ? 'Đang nén toàn bộ...' : `Tải Single ZIP (${completedCount})`}
                  </PillButton>
                  {failedCount > 0 && <PillButton variant="outline" className="flex-1 h-[44px]" onClick={() => handleGenerateAll()} icon={<span className="material-symbols-outlined text-[20px]">sync</span>}>Chạy lại mục lỗi</PillButton>}
                </div>
              </div>
            )}
          </div>
        )}
      </div>

      {/* Modern Stock Gallery Modal */}
      {isGalleryOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-sm" onClick={() => setIsGalleryOpen(false)} />
          <div className="relative w-full max-w-[600px] border border-[#595959] rounded-2xl overflow-hidden shadow-2xl p-6 bg-[#1a1a1a] animate-dropdown">
            <div className="flex justify-between items-center mb-4">
              <h3 className="text-[16px] font-bold text-white tracking-tight">Thư viện ảnh mẫu gợi ý</h3>
              <button onClick={() => setIsGalleryOpen(false)} className="text-white/40 hover:text-white cursor-pointer select-none">
                <span className="material-symbols-outlined text-[20px]">close</span>
              </button>
            </div>
            <p className="text-[11px] text-white/40 mb-4">Chọn các tác phẩm mẫu sẵn có để bắt đầu sáng tạo video động:</p>
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {GALLERY_STOCK_IMAGES.map((img) => (
                <div key={img.name} 
                  onClick={() => selectStockImage(img)}
                  className="aspect-square rounded-xl overflow-hidden border border-white/15 hover:border-blue-400 group relative cursor-pointer group transition-all"
                >
                  <img src={img.url} className="w-full h-full object-cover group-hover:scale-105 transition-transform" alt={img.name} />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent flex items-end p-2.5 opacity-80 group-hover:opacity-100 transition-opacity">
                    <span className="text-[10px] font-semibold text-white/90 truncate">{img.name}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <PromptModal isOpen={!!editingItem} title="Chỉnh sửa phương tiện" subtitle={`Đang chỉnh sửa mục #${editingItem?.index} (${editingItem?.type === 'image' ? 'Ảnh' : 'Video'})`} onAccept={handleEditAccept} onCancel={() => setEditingItem(null)} buttonLabel="Cập nhật" />
      <PromptModal isOpen={!!convertingToVideoItem} title="Biến Ảnh thành Video (I2V)" subtitle={`Sử dụng kết quả ảnh #${convertingToVideoItem?.index} làm khung hình đầu tiên`} placeholder="Nhập prompt mô tả chuyển động..." onAccept={handleConvertToVideoAccept} onCancel={() => setConvertingToVideoItem(null)} buttonLabel="Tạo Video ngay" showModelSelector={true} modelOptions={videoModelOptions} defaultModel={videoModel} />
      <PromptModal isOpen={isBulkConvertingToVideo} title={`Biến ${completedImagesCount} Ảnh thành Video`} subtitle="Sử dụng các ảnh kết quả làm khung hình đầu tiên cho quy trình I2V hàng loạt" placeholder="Nhập prompt chuyển động dùng chung..." onAccept={handleBulkConvertToVideoAccept} onCancel={() => setIsBulkConvertingToVideo(false)} buttonLabel="Bắt đầu chuyển đổi hàng loạt" showModelSelector={true} modelOptions={videoModelOptions} defaultModel={videoModel} />
    </div>
  );
}
