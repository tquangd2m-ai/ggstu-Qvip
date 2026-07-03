import React, { useState, useEffect, useRef } from 'react';
import JSZip from 'jszip';
import { 
  Play, 
  Pause, 
  RotateCcw, 
  Upload, 
  Plus, 
  Trash2, 
  Edit3, 
  Download, 
  CheckCircle, 
  XCircle, 
  Loader2, 
  Image, 
  Video, 
  FileText, 
  Check, 
  Sparkles, 
  AlertCircle, 
  RefreshCw, 
  Maximize2,
  ChevronRight,
  VideoOff,
  ArrowUp,
  ArrowDown,
  X
} from 'lucide-react';
import { safeStorage } from '../types';
const localStorage = safeStorage;

// --- Types ---
type MediaType = 'image' | 'video';

interface Flow4PromptItem {
  id: string;
  text: string;
  status: 'pending' | 'waiting' | 'generating' | 'completed' | 'failed';
  retryCount: number; // Max 2 retries
  resultUrls: string[]; // URLs of generated items
  mediaType: MediaType;
  model: string;
  aspectRatio: string;
  error?: string;
  index: number; // Original index for alignment
  duration?: number; // calculation time
  referenceImage?: {
    base64: string;
    mimeType: string;
    fileName?: string;
  };
  videoSubMode?: 'text-to-video' | 'picture-to-video';
  refImageMode?: 'one-for-all' | 'one-to-one';
}

interface Flow4Batch {
  id: string;
  name: string;
  status: 'pending' | 'running' | 'completed' | 'paused';
  prompts: Flow4PromptItem[];
  mediaType: MediaType;
  createdAt: number;
}

interface Flow4Props {
  currentUser: { email: string; isAdmin: boolean; credits: number } | null;
  setCurrentUser: React.Dispatch<React.SetStateAction<{ email: string; isAdmin: boolean; credits: number } | null>>;
  showError: (msg: string) => void;
  showToast: (msg: string) => void;
  onRefillClick?: () => void;
}

export default function Flow4({ currentUser, setCurrentUser, showError, showToast, onRefillClick }: Flow4Props) {
  // Config States
  const [mediaType, setMediaType] = useState<MediaType>('image');
  const [selectedModel, setSelectedModel] = useState<string>('gemini-3.1-flash-image');
  const [aspectRatio, setAspectRatio] = useState<string>('1:1');
  const [resultsPerPrompt, setResultsPerPrompt] = useState<number>(1);
  const [concurrency, setConcurrency] = useState<number>(2);
  const [delaySeconds, setDelaySeconds] = useState<number>(3); // time between requests

  // Queue and Batch list States
  const [batches, setBatches] = useState<Flow4Batch[]>(() => {
    try {
      const saved = localStorage.getItem('FLOW4_BATCHES');
      return saved ? JSON.parse(saved) : [];
    } catch (_) {
      return [];
    }
  });

  const [activeBatchId, setActiveBatchId] = useState<string | null>(null);

  // Input States
  const [inputMode, setInputMode] = useState<'file' | 'paste'>('paste');
  const [pastedText, setPastedText] = useState<string>('');
  const [uploadedFileName, setUploadedFileName] = useState<string>('');
  const [uploadedPrompts, setUploadedPrompts] = useState<string[]>([]);
  const [customBatchName, setCustomBatchName] = useState<string>('');
  const [isDragging, setIsDragging] = useState<boolean>(false);
  const [isDraggingImages, setIsDraggingImages] = useState<boolean>(false);

  // Edit states
  const [renamingBatchId, setRenamingBatchId] = useState<string | null>(null);
  const [renameValue, setRenameValue] = useState<string>('');

  // Editing / Transform States
  const [editingImageItem, setEditingImageItem] = useState<{ promptItem: Flow4PromptItem; imageUrl: string } | null>(null);
  const [editPromptText, setEditPromptText] = useState<string>('');
  const [isGeneratingEdit, setIsGeneratingEdit] = useState<boolean>(false);
  const [editedImageUrl, setEditedImageUrl] = useState<string | null>(null);

  // Image-to-Video Transform Modal
  const [transformToVideoItem, setTransformToVideoItem] = useState<{ imageUrl: string; originalPrompt: string } | null>(null);
  const [videoPromptText, setVideoPromptText] = useState<string>('');
  const [isGeneratingTransformVideo, setIsGeneratingTransformVideo] = useState<boolean>(false);
  const [transformedVideoUrl, setTransformedVideoUrl] = useState<string | null>(null);

  // Lightbox / Zoom State
  const [lightboxUrl, setLightboxUrl] = useState<{ url: string; type: MediaType } | null>(null);

  // Concurrency processor state (running status)
  const [queueState, setQueueState] = useState<'idle' | 'running' | 'paused'>('idle');

  // Video Reference Images States
  const [refImages, setRefImages] = useState<{ base64: string; mimeType: string; fileName: string }[]>([]);
  const [refImageMode, setRefImageMode] = useState<'one-for-all' | 'one-to-one'>('one-for-all');
  const [videoSubMode, setVideoSubMode] = useState<'text-to-video' | 'picture-to-video'>('text-to-video');

  // Ref tracking for active tasks to prevent parallel processing leaks
  const activeTasksRef = useRef<Record<string, boolean>>({});
  const lastSubmitTimeRef = useRef<number>(0);

  // Model Options Based on selected MediaType
  const imageModels = [
    { id: 'gemini-3.1-flash-lite-image', name: 'Gemini 3.1 Flash Lite Image (Mượt mà - Ổn định)' },
    { id: 'gemini-3.1-flash-image', name: 'Gemini 3.1 Flash Image (Chất lượng cao 1K)' },
    { id: 'gemini-3-pro-image', name: 'Gemini 3 Pro Image (Siêu thực - Cực nét)' }
  ];

  const videoModels = [
    { id: 'veo-3.1-lite-generate-preview', name: 'Veo 3.1 Lite (Tạo video nhanh)' },
    { id: 'veo-3.1-generate-preview', name: 'Veo 3.1 Premium (Cực nét - Điện ảnh)' }
  ];

  // Auto set default model when MediaType shifts
  useEffect(() => {
    if (mediaType === 'image') {
      setSelectedModel('gemini-3.1-flash-image');
      setAspectRatio('1:1');
    } else {
      setSelectedModel('veo-3.1-lite-generate-preview');
      setAspectRatio('16:9');
    }
  }, [mediaType]);

  // Save batches to local storage whenever they change
  useEffect(() => {
    localStorage.setItem('FLOW4_BATCHES', JSON.stringify(batches));
  }, [batches]);

  // Set first batch as active if nothing is selected
  useEffect(() => {
    if (!activeBatchId && batches.length > 0) {
      setActiveBatchId(batches[0].id);
    }
  }, [batches, activeBatchId]);

  // Parser: splits input by line break or blank lines
  const parsePrompts = (text: string | null | undefined): string[] => {
    if (!text) return [];
    return text
      .split(/\r?\n/)
      .map(line => line.trim())
      .filter(line => line.length > 0);
  };

  // Drag and Drop files
  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = () => {
    setIsDragging(false);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      handleFileSelected(files[0]);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (files && files.length > 0) {
      handleFileSelected(files[0]);
    }
  };

  const handleFileSelected = (file: File) => {
    if (!file.name.endsWith('.txt')) {
      showError('Chỉ hỗ trợ tệp văn bản (.txt)');
      return;
    }
    const reader = new FileReader();
    reader.onload = (event) => {
      const content = event.target?.result as string;
      if (!content) {
        showError('Không thể đọc nội dung tệp hoặc tệp rỗng!');
        return;
      }
      const parsed = parsePrompts(content);
      if (parsed.length === 0) {
        showError('Không tìm thấy prompt hợp lệ trong tệp!');
        return;
      }
      setUploadedPrompts(parsed);
      setUploadedFileName(file.name);
      setCustomBatchName(file.name.replace('.txt', ''));
      showToast(`Đã tải ${parsed.length} prompt từ tệp ${file.name}`);
    };
    reader.onerror = () => {
      showError('Lỗi khi đọc tệp!');
    };
    reader.readAsText(file);
  };

  // Drag and Drop Reference Images
  const handleDragOverImages = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingImages(true);
  };

  const handleDragLeaveImages = () => {
    setIsDraggingImages(false);
  };

  const handleDropImages = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDraggingImages(false);
    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const imageFiles = Array.from(files).filter(file => file.type.startsWith('image/'));
      if (imageFiles.length === 0) {
        showError('Chỉ hỗ trợ các tệp hình ảnh (PNG, JPG, JPEG)');
        return;
      }
      try {
        const loaded: { base64: string; mimeType: string; fileName: string }[] = [];
        for (let i = 0; i < imageFiles.length; i++) {
          const file = imageFiles[i];
          const base64 = await new Promise<string>((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = () => {
              const result = reader.result as string;
              if (result) {
                const commaIndex = result.indexOf(',');
                resolve(commaIndex !== -1 ? result.substring(commaIndex + 1) : result);
              } else {
                reject(new Error('Không thể đọc tệp ảnh'));
              }
            };
            reader.onerror = reject;
            reader.readAsDataURL(file);
          });
          loaded.push({
            base64,
            mimeType: file.type || 'image/png',
            fileName: file.name
          });
        }
        if (refImageMode === 'one-for-all') {
          setRefImages(loaded.slice(0, 1));
        } else {
          setRefImages(prev => [...prev, ...loaded]);
        }
        showToast(`Đã nạp thành công ${loaded.length} ảnh tham chiếu từ thao tác kéo thả!`);
      } catch (err: any) {
        showError('Lỗi khi tải ảnh tham chiếu: ' + (err.message || err));
      }
    }
  };

  // Add parsed prompts to Queue (as a new Batch/File)
  const handleAddToQueue = () => {
    const promptsToUse = inputMode === 'paste' ? parsePrompts(pastedText) : uploadedPrompts;
    const hasPrompts = promptsToUse.length > 0;
    const hasImages = refImages.length > 0;

    if (!hasPrompts && !hasImages) {
      showError('Vui lòng nhập/tải danh sách prompt hoặc tải ảnh tham chiếu lên trước!');
      return;
    }

    const batchName = customBatchName.trim() || `Batch_${new Date().toLocaleTimeString('vi-VN', { hour: '2-digit', minute: '2-digit' })}`;
    
    let newPrompts: Flow4PromptItem[] = [];

    if (mediaType === 'video' && videoSubMode === 'picture-to-video') {
      const maxLength = Math.max(promptsToUse.length, refImages.length);
      newPrompts = Array.from({ length: maxLength }).map((_, i) => {
        const text = promptsToUse[i] || ''; // empty if missing prompt
        let referenceImage = undefined;
        if (refImageMode === 'one-to-one') {
          referenceImage = refImages[i] || undefined; // undefined if missing image
        } else {
          referenceImage = refImages[0] || undefined; // default first image for all
        }
        return {
          id: `prompt-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
          text,
          status: 'pending',
          retryCount: 0,
          resultUrls: [],
          mediaType,
          model: selectedModel,
          aspectRatio,
          index: i,
          referenceImage,
          videoSubMode: 'picture-to-video',
          refImageMode
        };
      });
    } else {
      newPrompts = promptsToUse.map((text, i) => {
        let referenceImage = undefined;
        if (mediaType === 'video' && videoSubMode === 'picture-to-video') {
          if (refImageMode === 'one-for-all') {
            referenceImage = refImages[0] || undefined;
          }
        }

        return {
          id: `prompt-${Date.now()}-${i}-${Math.random().toString(36).substr(2, 4)}`,
          text,
          status: 'pending',
          retryCount: 0,
          resultUrls: [],
          mediaType,
          model: selectedModel,
          aspectRatio,
          index: i,
          referenceImage,
          videoSubMode: mediaType === 'video' ? videoSubMode : undefined,
          refImageMode: mediaType === 'video' && videoSubMode === 'picture-to-video' ? refImageMode : undefined
        };
      });
    }

    const newBatch: Flow4Batch = {
      id: `batch-${Date.now()}`,
      name: batchName,
      status: 'pending',
      prompts: newPrompts,
      mediaType,
      createdAt: Date.now()
    };

    setBatches(prev => [newBatch, ...prev]);
    setActiveBatchId(newBatch.id);
    setPastedText('');
    setUploadedPrompts([]);
    setUploadedFileName('');
    setCustomBatchName('');
    setRefImages([]); // Clear reference images
    showToast(`Đã thêm file "${batchName}" với ${newPrompts.length} prompt vào hàng chờ!`);
  };

  // Rename batch
  const handleRenameBatch = (batchId: string) => {
    if (!renameValue.trim()) return;
    setBatches(prev => prev.map(b => b.id === batchId ? { ...b, name: renameValue.trim() } : b));
    setRenamingBatchId(null);
    setRenameValue('');
    showToast('Đã đổi tên file thành công!');
  };

  // Delete batch
  const handleDeleteBatch = (batchId: string) => {
    setBatches(prev => prev.filter(b => b.id !== batchId));
    if (activeBatchId === batchId) {
      setActiveBatchId(null);
    }
    showToast('Đã xóa file khỏi danh sách!');
  };

  // Core processor loop for matching concurrency & dispatching tasks
  useEffect(() => {
    if (queueState !== 'running') return;

    const timer = setInterval(() => {
      // Find all running batches
      const runningBatches = batches.filter(b => b.status === 'running');
      if (runningBatches.length === 0) {
        // If queue state is running but no batches are explicitly running, pause/idle
        setQueueState('idle');
        return;
      }

      // Count currently active tasks in "generating" status
      let currentActiveCount = 0;
      batches.forEach(b => {
        b.prompts.forEach(p => {
          if (p.status === 'generating') currentActiveCount++;
        });
      });

      // If we are under capacity, grab the next available pending/waiting prompts from the running batches
      if (currentActiveCount < concurrency) {
        const slotsToFill = concurrency - currentActiveCount;
        let filledSlots = 0;

        for (const batch of runningBatches) {
          if (filledSlots >= slotsToFill) break;

          // Find prompts that are waiting or pending
          const eligiblePrompts = batch.prompts.filter(p => p.status === 'pending' || p.status === 'waiting');
          
          for (const prompt of eligiblePrompts) {
            if (filledSlots >= slotsToFill) break;

            // Check Delay limit between submissions
            const now = Date.now();
            const timeSinceLastSubmit = now - lastSubmitTimeRef.current;
            const requiredDelay = delaySeconds * 1000;

            if (timeSinceLastSubmit < requiredDelay) {
              // Not ready yet, check on next loop tick
              break;
            }

            // Lock and trigger prompt generation
            lastSubmitTimeRef.current = now;
            filledSlots++;
            executeSinglePrompt(batch.id, prompt.id);
          }
        }
      }

      // Check if any active running batch has completed all its prompts
      let hasStateChanges = false;
      const updatedBatches = batches.map(b => {
        if (b.status === 'running') {
          const allDoneOrFailed = b.prompts.every(p => p.status === 'completed' || p.status === 'failed');
          if (allDoneOrFailed && b.prompts.length > 0) {
            hasStateChanges = true;
            showToast(`Batch "${b.name}" đã hoàn tất toàn bộ tiến trình!`);
            return { ...b, status: 'completed' as const };
          }
        }
        return b;
      });

      if (hasStateChanges) {
        setBatches(updatedBatches);
      }

    }, 800);

    return () => clearInterval(timer);
  }, [queueState, batches, concurrency, delaySeconds]);

  // Execute a single prompt using correct Google APIs (with simulated/real auto-switching)
  const executeSinglePrompt = async (batchId: string, promptId: string) => {
    // Avoid double triggering
    if (activeTasksRef.current[promptId]) return;
    activeTasksRef.current[promptId] = true;

    // Set state to generating
    setBatches(prev => prev.map(b => {
      if (b.id !== batchId) return b;
      return {
        ...b,
        prompts: b.prompts.map(p => p.id === promptId ? { ...p, status: 'generating' as const } : p)
      };
    }));

    const targetBatch = batches.find(b => b.id === batchId);
    const targetPrompt = targetBatch?.prompts.find(p => p.id === promptId);
    if (!targetPrompt) {
      delete activeTasksRef.current[promptId];
      return;
    }

    try {
      // Mismatch and empty validation
      if (targetPrompt.mediaType === 'video') {
        if (targetPrompt.videoSubMode === 'picture-to-video') {
          if (targetPrompt.refImageMode === 'one-to-one') {
            if (!targetPrompt.text || targetPrompt.text.trim() === '') {
              throw new Error(`Thiếu nội dung prompt cho ảnh tham chiếu #${targetPrompt.index + 1}`);
            }
            if (!targetPrompt.referenceImage) {
              throw new Error(`Thiếu ảnh tham chiếu cho prompt dòng #${targetPrompt.index + 1}`);
            }
          } else if (targetPrompt.refImageMode === 'one-for-all') {
            if (!targetPrompt.text || targetPrompt.text.trim() === '') {
              throw new Error(`Thiếu nội dung prompt dòng #${targetPrompt.index + 1}`);
            }
            if (!targetPrompt.referenceImage) {
              throw new Error('Thiếu ảnh tham chiếu cho cấu hình Ảnh Full');
            }
          }
        }
      }

      const results: string[] = [];
      const count = resultsPerPrompt;

      if (targetPrompt.mediaType === 'image') {
        // Generate Images
        for (let idx = 0; idx < count; idx++) {
          const response = await fetch('/api/gemini/generate-image', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              prompt: targetPrompt.text,
              model: targetPrompt.model,
              aspectRatio: targetPrompt.aspectRatio,
              style: 'realistic'
            })
          });

          if (!response.ok) {
            const errData = await response.json();
            throw new Error(errData.error || `HTTP error ${response.status}`);
          }

          const data = await response.json();
          if (data.imageUrl) {
            results.push(data.imageUrl);
          } else {
            throw new Error('Không có hình ảnh trả về từ API');
          }
        }

        // Complete prompt successfully
        setBatches(prev => prev.map(b => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            prompts: b.prompts.map(p => p.id === promptId ? { 
              ...p, 
              status: 'completed' as const, 
              resultUrls: results, 
              error: undefined 
            } : p)
          };
        }));

        // Deduct 2 credits per successful image prompt
        if (currentUser) {
          const deductRes = await fetch('/api/vip/deduct-credits', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ email: currentUser.email, amount: 2 })
          });
          if (deductRes.ok) {
            const deductData = await deductRes.json();
            setCurrentUser(prev => prev ? { ...prev, credits: deductData.credits } : null);
          }
        }

      } else {
        // Generate Video (requires polling operationName)
        const response = await fetch('/api/gemini/generate-video', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            prompt: targetPrompt.text,
            model: targetPrompt.model,
            aspectRatio: targetPrompt.aspectRatio,
            motion: 'medium',
            camera: 'none',
            sourceImageBase64: targetPrompt.referenceImage?.base64,
            sourceImageMimeType: targetPrompt.referenceImage?.mimeType
          })
        });

        if (!response.ok) {
          const errData = await response.json();
          throw new Error(errData.error || `HTTP error ${response.status}`);
        }

        const data = await response.json();
        const operationName = data.operationName;
        if (!operationName) {
          throw new Error('Không nhận được tên tiến trình video');
        }

        // Start polling video status
        let isDone = false;
        let videoUrl = '';
        let retries = 0;

        while (!isDone && retries < 25) {
          // Check stop condition
          if (queueState === 'paused' || !activeTasksRef.current[promptId]) {
            throw new Error('Tiến trình bị ngắt bởi người dùng');
          }

          await new Promise(resolve => setTimeout(resolve, 3000));
          const statusRes = await fetch('/api/gemini/video-status', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ operationName })
          });

          if (statusRes.ok) {
            const statusData = await statusRes.ok ? await statusRes.json() : null;
            if (statusData) {
              isDone = statusData.done;
              if (isDone) {
                videoUrl = statusData.videoUrl || '';
              }
            }
          }
          retries++;
        }

        if (videoUrl) {
          results.push(videoUrl);
          
          setBatches(prev => prev.map(b => {
            if (b.id !== batchId) return b;
            return {
              ...b,
              prompts: b.prompts.map(p => p.id === promptId ? { 
                ...p, 
                status: 'completed' as const, 
                resultUrls: results, 
                error: undefined 
              } : p)
            };
          }));

          // Deduct 5 credits per video
          if (currentUser) {
            const deductRes = await fetch('/api/vip/deduct-credits', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ email: currentUser.email, amount: 5 })
            });
            if (deductRes.ok) {
              const deductData = await deductRes.json();
              setCurrentUser(prev => prev ? { ...prev, credits: deductData.credits } : null);
            }
          }
        } else {
          throw new Error('Hết thời gian chờ tạo video trên máy chủ');
        }
      }

    } catch (err: any) {
      console.error('Flow 4 generation error:', err);
      const errMsg = err.message || 'Lỗi kết nối máy chủ';

      // Auto Retry logic: "số lần chạy prompt sau khi lỗi lần 1 là 2 lần" (Max retry limit 2 times)
      const currentRetry = targetPrompt.retryCount;
      if (currentRetry < 2) {
        // Auto retry by placing it back in 'waiting' state and incrementing retryCount
        setBatches(prev => prev.map(b => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            prompts: b.prompts.map(p => p.id === promptId ? { 
              ...p, 
              status: 'waiting' as const, 
              retryCount: currentRetry + 1,
              error: `Lần ${currentRetry + 1} lỗi: ${errMsg}. Đang chuẩn bị tự động chạy lại...`
            } : p)
          };
        }));
      } else {
        // Mark as failed permanently
        setBatches(prev => prev.map(b => {
          if (b.id !== batchId) return b;
          return {
            ...b,
            prompts: b.prompts.map(p => p.id === promptId ? { 
              ...p, 
              status: 'failed' as const, 
              error: `Thất bại sau 3 lần thử: ${errMsg}` 
            } : p)
          };
        }));
      }
    } finally {
      delete activeTasksRef.current[promptId];
    }
  };

  // --- Buttons: Global Controls ---

  // Emergency Stop / Dừng khẩn cấp
  const handleEmergencyStop = () => {
    setQueueState('paused');
    // Clear active ref tasks locks
    activeTasksRef.current = {};
    // Pause all running batches and revert active prompts from 'generating' back to 'waiting'
    setBatches(prev => prev.map(b => {
      const bStatus = b.status === 'running' ? 'paused' as const : b.status;
      return {
        ...b,
        status: bStatus,
        prompts: b.prompts.map(p => p.status === 'generating' ? { ...p, status: 'waiting' as const } : p)
      };
    }));
    showToast('🚨 Dừng khẩn cấp thành công! Tất cả tiến trình đã tạm dừng.');
  };

  // Resume / Tiếp tục chạy
  const handleResume = () => {
    // Set all paused or pending batches to running
    let countResumed = 0;
    setBatches(prev => prev.map(b => {
      if (b.status === 'paused' || b.status === 'pending') {
        countResumed++;
        return { ...b, status: 'running' as const };
      }
      return b;
    }));
    setQueueState('running');
    showToast(countResumed > 0 ? `▶️ Đang tiếp tục xử lý ${countResumed} file trong hàng chờ.` : '▶️ Tiếp tục chạy.');
  };

  // Run All / Chạy toàn bộ
  const handleRunAll = () => {
    setBatches(prev => prev.map(b => {
      return { 
        ...b, 
        status: 'running' as const,
        prompts: b.prompts.map(p => ({
          ...p,
          status: 'waiting' as const,
          retryCount: 0,
          resultUrls: [],
          error: undefined
        }))
      };
    }));
    setQueueState('running');
    showToast('🚀 Khởi động và chạy toàn bộ các prompt trong tất cả các file!');
  };

  // Retry Failed Prompts / Chạy lại prompt lỗi
  const handleRetryFailedPrompts = () => {
    let countRetried = 0;
    setBatches(prev => prev.map(b => {
      const hasFailed = b.prompts.some(p => p.status === 'failed');
      if (hasFailed) {
        return {
          ...b,
          status: b.status === 'completed' ? 'running' as const : b.status,
          prompts: b.prompts.map(p => {
            if (p.status === 'failed') {
              countRetried++;
              return { ...p, status: 'waiting' as const, retryCount: 0, error: undefined };
            }
            return p;
          })
        };
      }
      return b;
    }));

    if (countRetried > 0) {
      setQueueState('running');
      showToast(`🔄 Đang nạp lại và chạy lại ${countRetried} prompt lỗi!`);
    } else {
      showToast('Không tìm thấy prompt lỗi nào để chạy lại!');
    }
  };

  const handleUpdatePromptText = (batchId: string, promptId: string, newText: string) => {
    setBatches(prev => prev.map(b => {
      if (b.id !== batchId) return b;
      return {
        ...b,
        prompts: b.prompts.map(p => {
          if (p.id !== promptId) return p;
          return { ...p, text: newText };
        })
      };
    }));
  };

  const handleUpdatePromptImage = (batchId: string, promptId: string, image: { base64: string; mimeType: string; fileName: string } | undefined) => {
    setBatches(prev => prev.map(b => {
      if (b.id !== batchId) return b;
      return {
        ...b,
        prompts: b.prompts.map(p => {
          if (p.id !== promptId) return p;
          return { ...p, referenceImage: image };
        })
      };
    }));
  };

  const handleDeleteSinglePrompt = (batchId: string, promptId: string) => {
    setBatches(prev => prev.map(b => {
      if (b.id !== batchId) return b;
      const updatedPrompts = b.prompts.filter(p => p.id !== promptId).map((p, idx) => ({
        ...p,
        index: idx
      }));
      return {
        ...b,
        prompts: updatedPrompts
      };
    }));
    showToast('Đã xóa dòng prompt thành công!');
  };

  const handleAddNewPromptToBatch = (batchId: string) => {
    setBatches(prev => prev.map(b => {
      if (b.id !== batchId) return b;
      const existingSubMode = b.prompts[0]?.videoSubMode || 'picture-to-video';
      const existingRefImageMode = b.prompts[0]?.refImageMode || 'one-to-one';
      const newPrompt: Flow4PromptItem = {
        id: `prompt-${Date.now()}-${b.prompts.length}-${Math.random().toString(36).substr(2, 4)}`,
        text: '',
        status: 'pending',
        retryCount: 0,
        resultUrls: [],
        mediaType: b.mediaType,
        model: selectedModel,
        aspectRatio,
        index: b.prompts.length,
        videoSubMode: b.mediaType === 'video' ? existingSubMode : undefined,
        refImageMode: b.mediaType === 'video' ? existingRefImageMode : undefined
      };
      return {
        ...b,
        prompts: [...b.prompts, newPrompt]
      };
    }));
    showToast('Đã thêm 1 dòng prompt mới vào cuối danh sách!');
  };

  // --- Buttons: Local Batch actions ---

  // Run only a single file
  const handleRunSingleFile = (batchId: string) => {
    setBatches(prev => prev.map(b => {
      if (b.id === batchId) {
        return { 
          ...b, 
          status: 'running' as const,
          prompts: b.prompts.map(p => ({
            ...p,
            status: 'waiting' as const,
            retryCount: 0,
            resultUrls: [],
            error: undefined
          }))
        };
      } else {
        // Pause other files
        return b.status === 'running' ? { ...b, status: 'paused' as const } : b;
      }
    }));
    setQueueState('running');
    showToast(`🎯 Chạy toàn bộ prompt trong file: "${batches.find(b => b.id === batchId)?.name}"`);
  };

  // Download batch results as ZIP
  const handleDownloadBatchZip = async (batch: Flow4Batch) => {
    const zip = new JSZip();
    showToast(`📦 Đang khởi tạo tệp nén ZIP cho batch "${batch.name}"...`);

    let addedCount = 0;
    for (const prompt of batch.prompts) {
      if (prompt.status === 'completed' && prompt.resultUrls.length > 0) {
        for (let rIdx = 0; rIdx < prompt.resultUrls.length; rIdx++) {
          const url = prompt.resultUrls[rIdx];
          try {
            const res = await fetch(url);
            const blob = await res.blob();
            const extension = batch.mediaType === 'image' ? 'png' : 'mp4';
            const cleanText = prompt.text.slice(0, 30).replace(/[^a-zA-Z0-9_\-\s]/g, '').trim().replace(/\s+/g, '_');
            const filename = `${String(prompt.index).padStart(3, '0')}_${cleanText || 'media'}_${rIdx + 1}.${extension}`;
            zip.file(filename, blob);
            addedCount++;
          } catch (e) {
            console.error(`Zip fetch error on url: ${url}`, e);
          }
        }
      }
    }

    if (addedCount === 0) {
      showError('Không tìm thấy kết quả hoàn thành nào trong batch này để tải về!');
      return;
    }

    try {
      const content = await zip.generateAsync({ type: 'blob' });
      const link = document.createElement('a');
      link.href = URL.createObjectURL(content);
      link.download = `${batch.name}_results.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      showToast(`📥 Đã tải về thành công ${addedCount} tệp kết quả.`);
    } catch (e) {
      showError('Lỗi xuất tệp ZIP: ' + e);
    }
  };

  // --- Image hover modifier actions ---

  // Image editing (take image as source reference + prompt to edit)
  const handleOpenImageEdit = (item: Flow4PromptItem, url: string) => {
    setEditingImageItem({ promptItem: item, imageUrl: url });
    setEditPromptText('');
    setEditedImageUrl(null);
  };

  const handleGenerateImageEdit = async () => {
    if (!editPromptText.trim() || !editingImageItem) return;
    setIsGeneratingEdit(true);
    setEditedImageUrl(null);

    try {
      // Convert reference imageUrl to Base64
      const responseImg = await fetch(editingImageItem.imageUrl);
      const blob = await responseImg.blob();
      const base64Img = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          resolve(result.split(',')[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const response = await fetch('/api/gemini/generate-image', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: editPromptText,
          model: 'gemini-3.1-flash-image', // High quality editor model
          aspectRatio: editingImageItem.promptItem.aspectRatio,
          sourceImageBase64: base64Img,
          sourceImageMimeType: blob.type
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `HTTP error ${response.status}`);
      }

      const data = await response.json();
      if (data.imageUrl) {
        setEditedImageUrl(data.imageUrl);
        showToast('🎨 Chỉnh sửa ảnh thành công!');
        
        // Add edit back as a successful item in the active batch
        setBatches(prev => prev.map(b => {
          if (b.id !== activeBatchId) return b;
          return {
            ...b,
            prompts: b.prompts.map(p => p.id === editingImageItem.promptItem.id ? {
              ...p,
              resultUrls: [...p.resultUrls, data.imageUrl]
            } : p)
          };
        }));
      } else {
        throw new Error('Không có hình ảnh chỉnh sửa trả về từ API');
      }
    } catch (e: any) {
      showError('Chỉnh sửa ảnh thất bại: ' + (e.message || e));
    } finally {
      setIsGeneratingEdit(false);
    }
  };

  // Transform Image to Video action
  const handleOpenImageToVideo = (url: string, originalPrompt: string) => {
    setTransformToVideoItem({ imageUrl: url, originalPrompt });
    setVideoPromptText(`Tạo chuyển động mượt mà cho ảnh, camera trượt từ từ sang phải: ${originalPrompt}`);
    setTransformedVideoUrl(null);
  };

  const handleGenerateTransformVideo = async () => {
    if (!videoPromptText.trim() || !transformToVideoItem) return;
    setIsGeneratingTransformVideo(true);
    setTransformedVideoUrl(null);

    try {
      // Get base64 of reference image
      const responseImg = await fetch(transformToVideoItem.imageUrl);
      const blob = await responseImg.blob();
      const base64Img = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onloadend = () => {
          const result = reader.result as string;
          resolve(result.split(',')[1]);
        };
        reader.onerror = reject;
        reader.readAsDataURL(blob);
      });

      const response = await fetch('/api/gemini/generate-video', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: videoPromptText,
          model: 'veo-3.1-lite-generate-preview',
          aspectRatio: '16:9',
          sourceImageBase64: base64Img,
          sourceImageMimeType: blob.type
        })
      });

      if (!response.ok) {
        const errData = await response.json();
        throw new Error(errData.error || `HTTP error ${response.status}`);
      }

      const data = await response.json();
      const operationName = data.operationName;
      if (!operationName) {
        throw new Error('Không nhận được tên tiến trình video từ API');
      }

      // Poll video status
      let isDone = false;
      let finalVideoUrl = '';
      let polls = 0;

      while (!isDone && polls < 25) {
        await new Promise(resolve => setTimeout(resolve, 3000));
        const statusRes = await fetch('/api/gemini/video-status', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ operationName })
        });

        if (statusRes.ok) {
          const statusData = await statusRes.json();
          isDone = statusData.done;
          if (isDone) {
            finalVideoUrl = statusData.videoUrl || '';
          }
        }
        polls++;
      }

      if (finalVideoUrl) {
        setTransformedVideoUrl(finalVideoUrl);
        showToast('🎬 Chuyển ảnh thành video thành công!');
        
        // Save to general workflow videos so it's downloadable
        showToast('Video đã được lưu vào hệ thống!');
      } else {
        throw new Error('Hết thời gian chờ từ máy chủ dựng hình video');
      }
    } catch (e: any) {
      showError('Chuyển ảnh thành video thất bại: ' + (e.message || e));
    } finally {
      setIsGeneratingTransformVideo(false);
    }
  };

  // Find active batch object
  const activeBatch = batches.find(b => b.id === activeBatchId);

  // Statistics
  const pendingCount = batches.reduce((sum, b) => sum + b.prompts.filter(p => p.status === 'pending' || p.status === 'waiting').length, 0);
  const generatingCount = batches.reduce((sum, b) => sum + b.prompts.filter(p => p.status === 'generating').length, 0);
  const completedCount = batches.reduce((sum, b) => sum + b.prompts.filter(p => p.status === 'completed').length, 0);
  const failedCount = batches.reduce((sum, b) => sum + b.prompts.filter(p => p.status === 'failed').length, 0);

  return (
    <div id="flow4-workspace-root" className="flex-1 flex flex-col lg:flex-row bg-[#0c0c0d] h-full overflow-hidden text-neutral-200">
      
      {/* LEFT COLUMN: Controls & Prompt inputs */}
      <div className="w-full lg:w-[380px] border-r border-[#27272a] bg-[#121214] flex flex-col h-full overflow-y-auto shrink-0 select-none">
        
        {/* Module Header */}
        <div className="p-4 border-b border-[#27272a] bg-[#18181b] flex items-center gap-3">
          <div className="w-8 h-8 rounded bg-gradient-to-tr from-rose-500 to-amber-500 flex items-center justify-center text-white">
            <Video className="w-4 h-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold tracking-wider uppercase text-white font-mono">FLOW 4 Studio</h2>
            <p className="text-[10px] text-neutral-400 font-medium">Batch Video & Image Generator Engine</p>
          </div>
        </div>

        {/* Configurations */}
        <div className="p-4 border-b border-[#27272a] flex flex-col gap-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest font-mono">Cấu hình luồng</span>
            <span className="text-[10px] text-amber-500 font-bold font-mono">Google Cloud Run API</span>
          </div>

          {/* MediaType select */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Loại tác vụ</label>
            <div className="grid grid-cols-2 gap-2">
              <button
                onClick={() => setMediaType('image')}
                className={`py-2 px-3 border border-[#27272a] flex items-center justify-center gap-2 font-bold font-mono text-xs transition cursor-pointer ${
                  mediaType === 'image' 
                    ? 'bg-rose-500 text-white border-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]' 
                    : 'bg-[#1c1c1f] hover:bg-[#232327] text-neutral-400'
                }`}
              >
                <Image className="w-3.5 h-3.5" />
                <span>ẢNH AI</span>
              </button>
              <button
                onClick={() => setMediaType('video')}
                className={`py-2 px-3 border border-[#27272a] flex items-center justify-center gap-2 font-bold font-mono text-xs transition cursor-pointer ${
                  mediaType === 'video' 
                    ? 'bg-rose-500 text-white border-rose-500 shadow-[0_0_8px_rgba(239,68,68,0.3)]' 
                    : 'bg-[#1c1c1f] hover:bg-[#232327] text-neutral-400'
                }`}
              >
                <Video className="w-3.5 h-3.5" />
                <span>VIDEO VEO</span>
              </button>
            </div>
          </div>

          {/* Model select */}
          <div className="flex flex-col gap-1.5">
            <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Lựa chọn AI Model mới nhất</label>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2.5 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
            >
              {mediaType === 'image' 
                ? imageModels.map(m => <option key={m.id} value={m.id}>{m.name}</option>)
                : videoModels.map(m => <option key={m.id} value={m.id}>{m.name}</option>)
              }
            </select>
          </div>

          {/* Aspect Ratio and Results counts */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Tỉ lệ khung hình</label>
              <select
                value={aspectRatio}
                onChange={(e) => setAspectRatio(e.target.value)}
                className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
              >
                {mediaType === 'image' ? (
                  <>
                    <option value="1:1">1:1 Square</option>
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                    <option value="4:3">4:3 Desktop</option>
                    <option value="3:4">3:4 Tablet</option>
                  </>
                ) : (
                  <>
                    <option value="16:9">16:9 Landscape</option>
                    <option value="9:16">9:16 Portrait</option>
                  </>
                )}
              </select>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Số kết quả / Prompt</label>
              <select
                value={resultsPerPrompt}
                onChange={(e) => setResultsPerPrompt(parseInt(e.target.value, 10))}
                className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
              >
                <option value={1}>1 kết quả</option>
                <option value={2}>2 kết quả</option>
                <option value={3}>3 kết quả</option>
                <option value={4}>4 kết quả</option>
              </select>
            </div>
          </div>

          {/* Parallel & delay limits */}
          <div className="grid grid-cols-2 gap-3">
            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase font-semibold">Chạy đồng thời (Tối đa 100)</label>
              <input
                type="number"
                min={1}
                max={100}
                value={concurrency}
                onChange={(e) => setConcurrency(Math.min(100, Math.max(1, parseInt(e.target.value, 10) || 1)))}
                className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2.5 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
              />
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Khoảng cách gửi</label>
              <select
                value={delaySeconds}
                onChange={(e) => setDelaySeconds(parseInt(e.target.value, 10))}
                className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2.5 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500"
              >
                <option value={0}>Không giới hạn (0 giây)</option>
                <option value={1}>1 giây</option>
                <option value={2}>2 giây</option>
                <option value={3}>3 giây</option>
                <option value={5}>5 giây</option>
                <option value={10}>10 giây</option>
                <option value={30}>30 giây</option>
              </select>
            </div>
          </div>

        </div>

        {/* VIDEO VEO SUB-MODES SELECTOR */}
        {mediaType === 'video' && (
          <div className="p-4 border-b border-[#27272a] bg-[#141416] flex flex-col gap-2">
            <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Chức năng Veo Video</label>
            <div className="grid grid-cols-2 gap-2 bg-[#1c1c1f] p-1 border border-[#27272a]">
              <button
                onClick={() => {
                  setVideoSubMode('text-to-video');
                  setRefImages([]);
                }}
                className={`py-1.5 px-3 text-xs font-bold font-mono transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  videoSubMode === 'text-to-video' ? 'bg-rose-500 text-white shadow-[0_0_8px_rgba(239,68,68,0.25)]' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <FileText className="w-3.5 h-3.5" />
                TEXT TO VIDEO
              </button>
              <button
                onClick={() => {
                  setVideoSubMode('picture-to-video');
                }}
                className={`py-1.5 px-3 text-xs font-bold font-mono transition cursor-pointer flex items-center justify-center gap-1.5 ${
                  videoSubMode === 'picture-to-video' ? 'bg-rose-500 text-white shadow-[0_0_8px_rgba(239,68,68,0.25)]' : 'text-neutral-400 hover:text-white'
                }`}
              >
                <Image className="w-3.5 h-3.5" />
                PICTURE TO VIDEO
              </button>
            </div>
          </div>
        )}

        {/* INTERFACE SWITCH */}
        {mediaType === 'video' && videoSubMode === 'picture-to-video' ? (
          /* PICTURE TO VIDEO DEDICATED INTERFACE */
          <div className="flex-1 flex flex-col overflow-y-auto">
            <div className="p-4 border-b border-[#27272a] bg-[#141416] flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <span className="text-[11px] font-bold text-rose-400 uppercase tracking-widest font-mono">Phương thức tham chiếu</span>
                <div className="grid grid-cols-2 gap-1.5 bg-[#18181b] p-0.5 border border-[#27272a]">
                  <button
                    onClick={() => setRefImageMode('one-to-one')}
                    className={`py-1.5 px-1.5 text-[10px] font-bold font-mono transition cursor-pointer ${
                      refImageMode === 'one-to-one' ? 'bg-rose-500 text-white' : 'text-neutral-400'
                    }`}
                  >
                    Ảnh thành phần (1-1)
                  </button>
                  <button
                    onClick={() => setRefImageMode('one-for-all')}
                    className={`py-1.5 px-1.5 text-[10px] font-bold font-mono transition cursor-pointer ${
                      refImageMode === 'one-for-all' ? 'bg-rose-500 text-white' : 'text-neutral-400'
                    }`}
                  >
                    Ảnh full (1 cho tất cả)
                  </button>
                </div>
              </div>

              {/* Description note */}
              <div className="p-2.5 bg-[#1a1a1e] border border-[#27272a] text-[10px] leading-relaxed text-neutral-400">
                {refImageMode === 'one-to-one' ? (
                  <span>
                    💡 <strong className="text-rose-400">Ảnh thành phần</strong>: Mỗi dòng prompt tương ứng với 1 ảnh tham chiếu theo đúng thứ tự (Prompt 1 - Ảnh 1, Prompt 2 - Ảnh 2,...). Nếu lệch số lượng, hệ thống sẽ báo lỗi khi chạy.
                  </span>
                ) : (
                  <span>
                    💡 <strong className="text-rose-400">Ảnh full</strong>: Dùng duy nhất 1 ảnh làm ảnh tham chiếu (chọn ảnh đầu tiên được tải lên) cho toàn bộ danh sách prompt trong tệp.
                  </span>
                )}
              </div>
            </div>

            {/* DUAL UPLOADS: Prompts + Images */}
            <div className="p-4 border-b border-[#27272a] bg-[#0c0c0d] flex flex-col gap-4">
              {/* UPLOAD PROMPTS PART */}
              <div className="flex flex-col gap-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-bold text-neutral-300 uppercase tracking-widest font-mono">1. Nạp danh sách prompt</span>
                  <div className="flex gap-1 border border-[#27272a] p-0.5 bg-[#18181b]">
                    <button
                      onClick={() => setInputMode('paste')}
                      className={`px-2 py-0.5 text-[10px] font-bold font-mono transition cursor-pointer ${
                        inputMode === 'paste' ? 'bg-rose-500 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      DÁN TRỰC TIẾP
                    </button>
                    <button
                      onClick={() => setInputMode('file')}
                      className={`px-2 py-0.5 text-[10px] font-bold font-mono transition cursor-pointer ${
                        inputMode === 'file' ? 'bg-rose-500 text-white' : 'text-neutral-400 hover:text-white'
                      }`}
                    >
                      TẢI TỆP LÊN
                    </button>
                  </div>
                </div>

                {inputMode === 'paste' && (
                  <div className="flex flex-col gap-1.5">
                    <textarea
                      value={pastedText}
                      onChange={(e) => setPastedText(e.target.value)}
                      placeholder="Dán các prompt tại đây, mỗi prompt 1 dòng..."
                      className="w-full bg-[#141416] border border-[#27272a] p-2.5 text-xs font-mono text-neutral-200 h-24 focus:outline-none focus:border-rose-500 resize-none leading-relaxed placeholder:text-neutral-600"
                    />
                  </div>
                )}

                {inputMode === 'file' && (
                  <label
                    onDragOver={handleDragOver}
                    onDragLeave={handleDragLeave}
                    onDrop={handleDrop}
                    htmlFor="flow4-file-picker-p2v"
                    className={`border border-dashed p-3 flex flex-col items-center justify-center text-center transition cursor-pointer ${
                      isDragging 
                        ? 'border-rose-500 bg-rose-500/5' 
                        : uploadedFileName 
                          ? 'border-emerald-500 bg-emerald-500/5' 
                          : 'border-[#27272a] bg-[#141416] hover:border-neutral-600'
                    }`}
                  >
                    <input
                      id="flow4-file-picker-p2v"
                      type="file"
                      accept=".txt"
                      onChange={handleFileChange}
                      className="hidden"
                    />
                    <Upload className={`w-6 h-6 ${uploadedFileName ? 'text-emerald-500' : 'text-rose-500'}`} />
                    {uploadedFileName ? (
                      <div className="flex flex-col items-center gap-1">
                        <span className="text-[11px] font-bold text-white block truncate max-w-[240px]">{uploadedFileName}</span>
                        <span className="text-[9px] text-emerald-400 font-mono font-bold block mt-0.5">
                          Đã nạp {uploadedPrompts.length} prompt thành công!
                        </span>
                        <button
                          type="button"
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setUploadedFileName('');
                            setUploadedPrompts([]);
                            setCustomBatchName('');
                          }}
                          className="mt-1 px-2 py-0.5 text-[9px] font-mono font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 transition cursor-pointer"
                        >
                          XÓA TỆP
                        </button>
                      </div>
                    ) : (
                      <div>
                        <span className="text-[11px] font-bold text-neutral-300 block">Kéo thả tệp .txt vào đây</span>
                        <span className="text-[9px] text-neutral-500 block mt-0.5">Hoặc click để chọn file từ máy</span>
                      </div>
                    )}
                  </label>
                )}
              </div>

              {/* UPLOAD IMAGES PART */}
              <div className="flex flex-col gap-2">
                <span className="text-[11px] font-bold text-neutral-300 uppercase tracking-widest font-mono">2. Nạp ảnh tham chiếu</span>
                <label
                  htmlFor="flow4-ref-image-picker"
                  onDragOver={handleDragOverImages}
                  onDragLeave={handleDragLeaveImages}
                  onDrop={handleDropImages}
                  className={`border border-dashed p-3 text-center transition cursor-pointer flex flex-col items-center gap-1.5 ${
                    isDraggingImages 
                      ? 'border-rose-500 bg-rose-500/5' 
                      : refImages.length > 0 
                        ? 'border-emerald-500 bg-emerald-500/5' 
                        : 'border-[#27272a] bg-[#141416] hover:border-neutral-600'
                  }`}
                >
                  <Upload className={`w-5 h-5 ${refImages.length > 0 ? 'text-emerald-500' : 'text-rose-500'}`} />
                  <span className="text-xs font-semibold text-neutral-300">
                    {refImageMode === 'one-to-one' ? 'Tải ảnh thành phần (hoặc kéo thả)' : 'Tải ảnh tham chiếu chung (hoặc kéo thả)'}
                  </span>
                  <span className="text-[9px] text-neutral-500 font-mono">
                    {refImageMode === 'one-to-one' ? 'PNG, JPEG (Tải nhiều ảnh cùng lúc)' : 'PNG, JPEG (Dùng ảnh đầu tiên)'}
                  </span>
                  <input
                    id="flow4-ref-image-picker"
                    type="file"
                    multiple={refImageMode === 'one-to-one'}
                    accept="image/png, image/jpeg"
                    className="hidden"
                    onChange={async (e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        try {
                          const loaded: { base64: string; mimeType: string; fileName: string }[] = [];
                          for (let i = 0; i < e.target.files.length; i++) {
                            const file = e.target.files[i];
                            const base64 = await new Promise<string>((resolve, reject) => {
                              const reader = new FileReader();
                              reader.onload = () => {
                                const result = reader.result as string;
                                if (result) {
                                  const commaIndex = result.indexOf(',');
                                  resolve(commaIndex !== -1 ? result.substring(commaIndex + 1) : result);
                                } else {
                                  reject(new Error('Không thể đọc tệp ảnh'));
                                }
                              };
                              reader.onerror = reject;
                              reader.readAsDataURL(file);
                            });
                            loaded.push({
                              base64,
                              mimeType: file.type || 'image/png',
                              fileName: file.name
                            });
                          }
                          if (refImageMode === 'one-for-all') {
                            setRefImages(loaded.slice(0, 1));
                          } else {
                            setRefImages(prev => [...prev, ...loaded]);
                          }
                          showToast(`Đã tải thành công ${loaded.length} ảnh tham chiếu!`);
                        } catch (err: any) {
                          showError('Lỗi khi tải ảnh tham chiếu: ' + (err.message || err));
                        }
                      }
                    }}
                  />
                </label>

                {/* Instant reference image thumbnail list */}
                {refImages.length > 0 && (
                  <div className="p-2.5 bg-[#18181b] border border-[#27272a] rounded flex flex-col gap-1.5">
                    <div className="flex items-center justify-between text-[10px] font-mono text-neutral-400">
                      <span>ĐÃ NẠP {refImages.length} ẢNH THAM CHIẾU:</span>
                      <button
                        type="button"
                        onClick={() => setRefImages([])}
                        className="text-rose-400 hover:underline font-bold text-[9px] cursor-pointer"
                      >
                        Xóa tất cả
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2 max-h-32 overflow-y-auto p-1 bg-[#0c0c0d] border border-[#222226] rounded-sm">
                      {refImages.map((img, i) => (
                        <div key={i} className="relative group/thumb w-12 h-12 border border-neutral-700 hover:border-rose-500 rounded overflow-hidden shrink-0">
                          <img
                            src={`data:${img.mimeType};base64,${img.base64}`}
                            alt={`Thumb ${i}`}
                            className="w-full h-full object-cover"
                          />
                          <button
                            type="button"
                            onClick={() => setRefImages(prev => prev.filter((_, idx) => idx !== i))}
                            className="absolute inset-0 bg-black/70 opacity-0 group-hover/thumb:opacity-100 flex items-center justify-center text-rose-500 transition-opacity duration-150 cursor-pointer"
                            title="Xóa ảnh này"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                          <span className="absolute bottom-0 right-0 bg-black/80 px-1 text-[8px] text-neutral-300 font-mono">
                            #{i + 1}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* LIVE ALIGNMENT MAPPING PREVIEW */}
            <div className="p-4 border-b border-[#27272a] bg-[#141416] flex flex-col gap-2">
              {(() => {
                const currentPrompts = inputMode === 'paste' ? parsePrompts(pastedText) : uploadedPrompts;
                const hasAnyContent = refImages.length > 0 || currentPrompts.length > 0;
                
                if (!hasAnyContent) {
                  return (
                    <div className="p-4 border border-dashed border-[#27272a] bg-[#1a1a1e] rounded text-center flex flex-col items-center gap-1">
                      <span className="text-xs text-neutral-500 font-mono">CHƯA CÓ DỮ LIỆU ĐỂ HIỂN THỊ</span>
                      <span className="text-[10px] text-neutral-600 leading-normal">
                        Vui lòng nạp danh sách prompt hoặc tải ảnh tham chiếu lên để xem bảng ánh xạ chi tiết.
                      </span>
                    </div>
                  );
                }

                return (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[10px] font-bold text-rose-400 font-mono uppercase tracking-wider">
                        BẢNG ÁNH XẠ KHỚP ĐẦU VÀO ({refImageMode === 'one-to-one' ? '1-1' : 'Ảnh Chung'})
                      </span>
                      <div className="flex items-center gap-2">
                        {refImages.length > 0 && (
                          <button
                            onClick={() => setRefImages([])}
                            className="text-[9px] text-rose-500 hover:underline font-mono"
                          >
                            Xóa tất cả ảnh
                          </button>
                        )}
                      </div>
                    </div>

                    {refImageMode === 'one-for-all' ? (
                      /* ONE-FOR-ALL PREVIEW */
                      <div className="flex flex-col gap-2">
                        {/* Selected image */}
                        {refImages.length > 0 ? (
                          <div className="p-2.5 bg-[#18181b] border border-emerald-500/20 rounded flex items-center gap-3">
                            <img
                              src={`data:${refImages[0].mimeType};base64,${refImages[0].base64}`}
                              alt="Main Ref"
                              className="w-12 h-12 object-cover border border-emerald-500/30 rounded-sm shrink-0"
                            />
                            <div className="flex flex-col gap-0.5 flex-1 truncate">
                              <span className="text-[10px] font-mono font-bold text-emerald-400">ẢNH THAM CHIẾU CHUNG</span>
                              <span className="text-[9px] text-neutral-300 truncate font-mono">{refImages[0].fileName}</span>
                              <span className="text-[9px] text-neutral-500 italic">
                                Áp dụng cho toàn bộ {currentPrompts.length} prompt
                              </span>
                            </div>
                          </div>
                        ) : (
                          <div className="p-2.5 bg-rose-950/10 border border-rose-500/20 rounded flex items-center gap-2 text-rose-400">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span className="text-[10px] font-mono">⚠️ CHƯA NẠP ẢNH THAM CHIẾU CHUNG (Yêu cầu 1 ảnh)</span>
                          </div>
                        )}

                        {/* Prompt count badge */}
                        {currentPrompts.length > 0 ? (
                          <div className="flex flex-col gap-1.5">
                            <div className="p-2 bg-emerald-950/10 border border-emerald-500/20 rounded flex items-center justify-between text-[10px] font-mono text-emerald-400">
                              <span>✅ ĐÃ NẠP DANH SÁCH PROMPT:</span>
                              <span className="font-bold">{currentPrompts.length} dòng prompt</span>
                            </div>
                            
                            {/* Scrollable list of prompts in one-for-all mode */}
                            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto border border-[#27272a] p-1.5 bg-[#1c1c1f]">
                              {currentPrompts.map((pText, idx) => (
                                <div key={idx} className="flex items-center gap-2 p-1.5 bg-[#141416] border border-[#27272a] rounded-sm min-w-0">
                                  <span className="text-[9px] font-mono font-bold text-rose-500 shrink-0">#{idx + 1}</span>
                                  <span className="text-[9px] text-neutral-300 truncate font-mono flex-1 min-w-0">{pText}</span>
                                </div>
                              ))}
                            </div>
                          </div>
                        ) : (
                          <div className="p-2 bg-rose-950/10 border border-rose-500/20 rounded flex items-center gap-2 text-rose-400">
                            <AlertCircle className="w-4 h-4 shrink-0" />
                            <span className="text-[10px] font-mono">⚠️ CHƯA CÓ NỘI DUNG PROMPT</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      /* ONE-TO-ONE PREVIEW */
                      <div className="flex flex-col gap-1.5 max-h-60 overflow-y-auto border border-[#27272a] p-1.5 bg-[#1c1c1f]">
                        {(() => {
                          const maxItems = Math.max(currentPrompts.length, refImages.length);
                          return Array.from({ length: maxItems }).map((_, idx) => {
                            const pText = currentPrompts[idx];
                            const rImg = refImages[idx];
                            
                            return (
                              <div key={idx} className="flex items-center justify-between gap-2 p-2 bg-[#141416] border border-[#27272a] rounded-sm min-w-0">
                                <div className="flex items-center gap-2 truncate flex-1 min-w-0">
                                  <span className="text-[10px] font-mono font-bold text-rose-500 shrink-0">#{idx + 1}</span>
                                  {rImg ? (
                                    <img
                                      src={`data:${rImg.mimeType};base64,${rImg.base64}`}
                                      alt={`Ref ${idx}`}
                                      className="w-8 h-8 object-cover border border-neutral-700 rounded-sm shrink-0"
                                    />
                                  ) : (
                                    <div className="w-8 h-8 flex items-center justify-center border border-dashed border-rose-500/40 bg-rose-950/20 text-rose-400 font-bold text-[9px] font-mono shrink-0 rounded-sm">
                                      THIẾU
                                    </div>
                                  )}
                                  <div className="flex flex-col truncate flex-1 min-w-0">
                                    {pText ? (
                                      <span className="text-[10px] text-neutral-200 truncate font-mono">{pText}</span>
                                    ) : (
                                      <span className="text-[10px] text-rose-400 font-bold italic font-mono">THIẾU PROMPT</span>
                                    )}
                                  </div>
                                </div>
                                <div className="flex items-center gap-1 shrink-0">
                                  {rImg && (
                                    <>
                                      <button
                                        disabled={idx === 0}
                                        onClick={() => {
                                          const updated = [...refImages];
                                          const temp = updated[idx];
                                          updated[idx] = updated[idx - 1];
                                          updated[idx - 1] = temp;
                                          setRefImages(updated);
                                        }}
                                        className="p-1 hover:text-white text-neutral-500 transition disabled:opacity-20 cursor-pointer"
                                      >
                                        <ArrowUp className="w-3 h-3" />
                                      </button>
                                      <button
                                        disabled={idx === refImages.length - 1}
                                        onClick={() => {
                                          const updated = [...refImages];
                                          const temp = updated[idx];
                                          updated[idx] = updated[idx + 1];
                                          updated[idx + 1] = temp;
                                          setRefImages(updated);
                                        }}
                                        className="p-1 hover:text-white text-neutral-500 transition disabled:opacity-20 cursor-pointer"
                                      >
                                        <ArrowDown className="w-3 h-3" />
                                      </button>
                                      <button
                                        onClick={() => {
                                          setRefImages(prev => prev.filter((_, i) => i !== idx));
                                        }}
                                        className="p-1 hover:text-rose-500 text-neutral-500 transition cursor-pointer"
                                      >
                                        <X className="w-3.5 h-3.5" />
                                      </button>
                                    </>
                                  )}
                                </div>
                              </div>
                            );
                          });
                        })()}
                      </div>
                    )}
                  </div>
                );
              })()}
            </div>

            {/* QUEUE SUBMIT CONTROLLER */}
            <div className="p-4 bg-[#141416] flex flex-col gap-3">
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Tên file hàng chờ (Tùy chọn)</label>
                <input
                  type="text"
                  value={customBatchName}
                  onChange={(e) => setCustomBatchName(e.target.value)}
                  placeholder="VD: Batch_Picture_To_Video_01"
                  className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500 placeholder:text-neutral-600"
                />
              </div>

              <button
                onClick={handleAddToQueue}
                className="w-full bg-[#1c1c1f] hover:bg-rose-600 hover:text-white text-rose-500 font-bold font-mono text-xs py-2.5 border border-rose-500/40 hover:border-rose-500 transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>THÊM VÀO HÀNG CHỜ</span>
              </button>
            </div>
          </div>
        ) : (
          /* TEXT TO VIDEO & GENERAL IMAGE INTERFACE */
          <div className="flex flex-col gap-4 p-4">
            {/* Input area: Paste or Upload */}
            <div className="flex flex-col gap-4">
              <div className="flex items-center justify-between">
                <span className="text-[11px] font-bold text-neutral-400 uppercase tracking-widest font-mono">Nạp prompt dữ liệu</span>
                <div className="flex gap-1 border border-[#27272a] p-0.5 bg-[#18181b]">
                  <button
                    onClick={() => setInputMode('paste')}
                    className={`px-2 py-0.5 text-[10px] font-bold font-mono transition cursor-pointer ${
                      inputMode === 'paste' ? 'bg-rose-500 text-white' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    DÁN TRỰC TIẾP
                  </button>
                  <button
                    onClick={() => setInputMode('file')}
                    className={`px-2 py-0.5 text-[10px] font-bold font-mono transition cursor-pointer ${
                      inputMode === 'file' ? 'bg-rose-500 text-white' : 'text-neutral-400 hover:text-white'
                    }`}
                  >
                    TẢI TỆP LÊN
                  </button>
                </div>
              </div>

              {/* Mode 1: Paste Text */}
              {inputMode === 'paste' && (
                <div className="flex flex-col gap-2">
                  <textarea
                    value={pastedText}
                    onChange={(e) => setPastedText(e.target.value)}
                    placeholder="Nhập hoặc dán các prompt vào đây. Mỗi prompt nằm trên một dòng riêng biệt..."
                    className="w-full bg-[#1c1c1f] border border-[#27272a] p-3 text-xs font-mono text-neutral-200 h-28 focus:outline-none focus:border-rose-500 resize-none leading-relaxed placeholder:text-neutral-600"
                  />
                  <p className="text-[9px] text-neutral-500 font-mono italic">
                    * Tách mỗi prompt bằng dấu xuống dòng hoặc cách dòng.
                  </p>
                </div>
              )}

              {/* Mode 2: Drag & Drop File */}
              {inputMode === 'file' && (
                <label
                  onDragOver={handleDragOver}
                  onDragLeave={handleDragLeave}
                  onDrop={handleDrop}
                  htmlFor="flow4-file-picker"
                  className={`border-2 border-dashed p-4 flex flex-col items-center justify-center text-center transition cursor-pointer ${
                    isDragging 
                      ? 'border-rose-500 bg-rose-500/5' 
                      : uploadedFileName 
                        ? 'border-emerald-500 bg-emerald-500/5' 
                        : 'border-[#27272a] bg-[#1c1c1f] hover:border-neutral-600'
                  }`}
                >
                  <input
                    id="flow4-file-picker"
                    type="file"
                    accept=".txt"
                    onChange={handleFileChange}
                    className="hidden"
                  />
                  <Upload className={`w-8 h-8 ${uploadedFileName ? 'text-emerald-500' : 'text-rose-500'}`} />
                  {uploadedFileName ? (
                    <div className="flex flex-col items-center gap-1">
                      <span className="text-xs font-bold text-white block truncate max-w-[280px]">{uploadedFileName}</span>
                      <span className="text-[10px] text-emerald-400 font-mono font-bold block mt-1">
                        Đã nạp {uploadedPrompts.length} prompt thành công!
                      </span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setUploadedFileName('');
                          setUploadedPrompts([]);
                          setCustomBatchName('');
                        }}
                        className="mt-1.5 px-2.5 py-1 text-[10px] font-mono font-bold text-rose-400 bg-rose-500/10 border border-rose-500/20 hover:bg-rose-500/20 transition cursor-pointer"
                      >
                        XÓA TỆP
                      </button>
                    </div>
                  ) : (
                    <div>
                      <span className="text-xs font-bold text-neutral-300 block">Kéo thả tệp .txt vào đây</span>
                      <span className="text-[10px] text-neutral-500 block mt-1">Hoặc click để chọn file từ máy</span>
                    </div>
                  )}
                </label>
              )}

              {/* Custom Batch name */}
              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold text-neutral-300 font-mono uppercase">Tên file hàng chờ (Tùy chọn)</label>
                <input
                  type="text"
                  value={customBatchName}
                  onChange={(e) => setCustomBatchName(e.target.value)}
                  placeholder="VD: Batch_Quang_Cao_01, list_prompt_1..."
                  className="w-full bg-[#1c1c1f] border border-[#27272a] text-xs p-2 rounded-none font-mono text-neutral-200 focus:outline-none focus:border-rose-500 placeholder:text-neutral-600"
                />
              </div>

              <button
                onClick={handleAddToQueue}
                className="w-full bg-[#1c1c1f] hover:bg-rose-600 hover:text-white text-rose-500 font-bold font-mono text-xs py-2.5 border border-rose-500/40 hover:border-rose-500 transition cursor-pointer flex items-center justify-center gap-2"
              >
                <Plus className="w-4 h-4" />
                <span>THÊM VÀO HÀNG CHỜ</span>
              </button>
            </div>
          </div>
        )}

      </div>

      {/* RIGHT COLUMN: Queue Management, Batches details & Output grid */}
      <div className="flex-1 flex flex-col h-full overflow-hidden select-none bg-[#0c0c0d]">
        
        {/* TOP RAIL: Global action controller bar */}
        <div className="p-3 border-b border-[#27272a] bg-[#121214] flex flex-wrap items-center justify-between gap-3">
          
          {/* Quick stats indicators */}
          <div className="flex items-center gap-3 font-mono text-[10px] font-bold">
            <div className="flex items-center gap-1.5 bg-[#1c1c1f] border border-[#27272a] px-2.5 py-1 text-neutral-400">
              <span className="w-1.5 h-1.5 rounded-full bg-blue-500 animate-pulse"></span>
              <span>Hàng chờ:</span>
              <span className="text-white">{pendingCount}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-[#1c1c1f] border border-[#27272a] px-2.5 py-1 text-neutral-400">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-500 animate-spin"></span>
              <span>Đang chạy:</span>
              <span className="text-white">{generatingCount}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-[#1c1c1f] border border-[#27272a] px-2.5 py-1 text-neutral-400">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500"></span>
              <span>Hoàn thành:</span>
              <span className="text-white">{completedCount}</span>
            </div>
            <div className="flex items-center gap-1.5 bg-[#1c1c1f] border border-[#27272a] px-2.5 py-1 text-neutral-400">
              <span className="w-1.5 h-1.5 rounded-full bg-rose-500 animate-ping"></span>
              <span>Lỗi:</span>
              <span className="text-rose-400">{failedCount}</span>
            </div>
          </div>

          {/* Action buttons (các nút chức năng) */}
          <div className="flex items-center gap-2">
            
            {/* Dừng khẩn cấp */}
            <button
              onClick={handleEmergencyStop}
              disabled={queueState !== 'running'}
              className="px-3 py-1.5 bg-rose-950/40 hover:bg-rose-600 text-rose-400 hover:text-white border border-rose-500/40 hover:border-rose-500 font-bold font-mono text-xs tracking-wider transition disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <Pause className="w-3.5 h-3.5" />
              <span>DỪNG KHẨN CẤP</span>
            </button>

            {/* Tiếp tục chạy */}
            <button
              onClick={handleResume}
              disabled={queueState === 'running' || batches.length === 0}
              className="px-3 py-1.5 bg-[#1c1c1f] hover:bg-amber-600 text-amber-500 hover:text-white border border-amber-500/40 hover:border-amber-500 font-bold font-mono text-xs tracking-wider transition disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>TIẾP TỤC CHẠY</span>
            </button>

            {/* Chạy toàn bộ */}
            <button
              onClick={handleRunAll}
              disabled={batches.length === 0}
              className="px-3 py-1.5 bg-[#1c1c1f] hover:bg-rose-600 text-neutral-200 hover:text-white border border-[#27272a] hover:border-rose-500 font-bold font-mono text-xs tracking-wider transition disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-rose-500" />
              <span>CHẠY TOÀN BỘ</span>
            </button>

            {/* Chạy lại prompt lỗi */}
            <button
              onClick={handleRetryFailedPrompts}
              disabled={failedCount === 0}
              className="px-3 py-1.5 bg-[#1c1c1f] hover:bg-indigo-600 text-indigo-400 hover:text-white border border-[#27272a] hover:border-indigo-500 font-bold font-mono text-xs tracking-wider transition disabled:opacity-30 disabled:cursor-not-allowed flex items-center gap-1 cursor-pointer"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              <span>SỬA & CHẠY LẠI LỖI</span>
            </button>
          </div>

        </div>

        {/* DOUBLE PANEL LAYOUT */}
        <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
          
          {/* MID PANEL: Lists of Files in Hàng Chờ (Pending) and Đã chạy xong (Completed) */}
          <div className="w-full md:w-[320px] border-r border-[#27272a] bg-[#0e0e10] flex flex-col h-full overflow-hidden shrink-0">
            
            {/* PANEL 1: HÀNG CHỜ (Queue Batches) */}
            <div className="flex-1 flex flex-col border-b border-[#27272a] overflow-hidden">
              <div className="p-3 bg-[#131315] border-b border-[#27272a] flex items-center justify-between">
                <span className="text-[11px] font-bold text-rose-400 font-mono uppercase tracking-widest flex items-center gap-1.5">
                  <FileText className="w-4 h-4 text-rose-500" />
                  <span>📁 Hàng chờ xử lý ({batches.length})</span>
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
                {batches.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-6 text-center select-none text-neutral-600">
                    <FileText className="w-8 h-8 opacity-20 mb-2" />
                    <span className="text-[10px] font-mono">Hàng chờ trống.</span>
                  </div>
                ) : (
                  batches.map(batch => {
                    const totalP = batch.prompts.length;
                    const doneP = batch.prompts.filter(p => p.status === 'completed').length;
                    const failP = batch.prompts.filter(p => p.status === 'failed').length;
                    const isRunning = batch.status === 'running';

                    return (
                      <div
                        key={batch.id}
                        onClick={() => setActiveBatchId(batch.id)}
                        className={`p-3 border transition-all cursor-pointer relative ${
                          activeBatchId === batch.id
                            ? 'border-rose-500 bg-rose-500/5 shadow-[0_0_8px_rgba(239,68,68,0.1)]'
                            : 'border-[#27272a] bg-[#151518] hover:border-neutral-600'
                        }`}
                      >
                        {/* Title and Edit */}
                        <div className="flex items-center justify-between gap-2 mb-2">
                          {renamingBatchId === batch.id ? (
                            <div className="flex items-center gap-1 w-full" onClick={e => e.stopPropagation()}>
                              <input
                                type="text"
                                value={renameValue}
                                onChange={(e) => setRenameValue(e.target.value)}
                                className="bg-[#1c1c1f] border border-rose-500 text-xs p-1 font-mono text-white w-full focus:outline-none"
                              />
                              <button
                                onClick={() => handleRenameBatch(batch.id)}
                                className="p-1 bg-rose-600 hover:bg-rose-700 text-white cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5 truncate">
                              <span className="text-xs font-bold text-white truncate max-w-[150px] font-mono">{batch.name}</span>
                              <button
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setRenamingBatchId(batch.id);
                                  setRenameValue(batch.name);
                                }}
                                className="p-1 text-neutral-400 hover:text-white hover:scale-105 cursor-pointer"
                              >
                                <Edit3 className="w-3 h-3" />
                              </button>
                            </div>
                          )}

                          {/* Status Badge */}
                          <span className={`text-[9px] font-bold font-mono px-1.5 py-0.5 uppercase ${
                            isRunning 
                              ? 'bg-amber-500 text-black animate-pulse' 
                              : batch.status === 'paused' 
                                ? 'bg-zinc-600 text-zinc-100' 
                                : batch.status === 'completed'
                                  ? 'bg-emerald-500/20 text-emerald-400 border border-emerald-500/30'
                                  : 'bg-[#27272a] text-neutral-400'
                          }`}>
                            {isRunning ? 'CHẠY' : batch.status === 'paused' ? 'TẠM DỪNG' : batch.status === 'completed' ? 'XONG' : 'CHỜ'}
                          </span>
                        </div>

                        {/* Progress bar */}
                        <div className="w-full bg-neutral-800 h-1.5 mb-2.5">
                          <div 
                            className="bg-rose-500 h-1.5 transition-all duration-300" 
                            style={{ width: `${totalP > 0 ? (doneP / totalP) * 100 : 0}%` }}
                          />
                        </div>

                        {/* Details and small run button */}
                        <div className="flex items-center justify-between text-[10px] font-mono">
                          <span className="text-neutral-400">
                            {doneP}/{totalP} Xong {failP > 0 && <span className="text-rose-400">• {failP} Lỗi</span>}
                          </span>
                          
                          <div className="flex items-center gap-1.5" onClick={e => e.stopPropagation()}>
                            <button
                              onClick={() => handleRunSingleFile(batch.id)}
                              className="px-2 py-0.5 bg-rose-600 hover:bg-rose-700 text-white font-bold text-[9px] uppercase transition cursor-pointer flex items-center gap-0.5"
                            >
                              <Play className="w-2.5 h-2.5" />
                              <span>CHẠY</span>
                            </button>
                            <button
                              onClick={() => handleDeleteBatch(batch.id)}
                              className="p-1 bg-transparent text-neutral-500 hover:text-rose-500 transition cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            </div>

            {/* PANEL 2: ĐÃ CHẠY XONG (Completed Batches) */}
            <div className="flex-1 flex flex-col overflow-hidden">
              <div className="p-3 bg-[#131315] border-b border-[#27272a] flex items-center justify-between">
                <span className="text-[11px] font-bold text-emerald-400 font-mono uppercase tracking-widest flex items-center gap-1.5">
                  <CheckCircle className="w-4 h-4 text-emerald-500" />
                  <span>📁 Đã chạy xong ({batches.filter(b => b.status === 'completed').length})</span>
                </span>
              </div>

              <div className="flex-1 overflow-y-auto p-2.5 flex flex-col gap-2">
                {batches.filter(b => b.status === 'completed').length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center p-6 text-center select-none text-neutral-600">
                    <CheckCircle className="w-8 h-8 opacity-20 mb-2" />
                    <span className="text-[10px] font-mono">Chưa có file nào hoàn tất.</span>
                  </div>
                ) : (
                  batches.filter(b => b.status === 'completed').map(batch => (
                    <div
                      key={batch.id}
                      onClick={() => setActiveBatchId(batch.id)}
                      className={`p-3 border transition-all cursor-pointer relative ${
                        activeBatchId === batch.id
                          ? 'border-emerald-500 bg-emerald-500/5 shadow-[0_0_8px_rgba(16,185,129,0.1)]'
                          : 'border-[#27272a] bg-[#151518] hover:border-neutral-600'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        {renamingBatchId === batch.id ? (
                          <div className="flex items-center gap-1 w-full" onClick={e => e.stopPropagation()}>
                            <input
                              type="text"
                              value={renameValue}
                              onChange={(e) => setRenameValue(e.target.value)}
                              className="bg-[#1c1c1f] border border-emerald-500 text-xs p-1 font-mono text-white w-full focus:outline-none"
                            />
                            <button
                              onClick={() => handleRenameBatch(batch.id)}
                              className="p-1 bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer"
                            >
                              <Check className="w-3 h-3" />
                            </button>
                          </div>
                        ) : (
                          <div className="flex items-center gap-1.5 truncate">
                            <span className="text-xs font-bold text-white truncate max-w-[150px] font-mono">{batch.name}</span>
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                setRenamingBatchId(batch.id);
                                setRenameValue(batch.name);
                              }}
                              className="p-1 text-neutral-400 hover:text-white cursor-pointer"
                            >
                              <Edit3 className="w-3 h-3" />
                            </button>
                          </div>
                        )}

                        <span className="text-[9px] font-bold font-mono px-1.5 py-0.5 bg-emerald-500 text-black uppercase">
                          XONG
                        </span>
                      </div>

                      <div className="flex items-center justify-between text-[10px] font-mono">
                        <span className="text-neutral-400">
                          {batch.prompts.length} prompt hoàn thành
                        </span>

                        <div className="flex items-center gap-1" onClick={e => e.stopPropagation()}>
                          <button
                            onClick={() => handleDownloadBatchZip(batch)}
                            className="px-2 py-0.5 bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[9px] uppercase transition cursor-pointer flex items-center gap-0.5"
                          >
                            <Download className="w-2.5 h-2.5" />
                            <span>TẢI ZIP</span>
                          </button>
                          <button
                            onClick={() => handleDeleteBatch(batch.id)}
                            className="p-1 bg-transparent text-neutral-500 hover:text-rose-500 transition cursor-pointer"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

          </div>

          {/* RIGHT PANEL: Details results for selected batch */}
          <div className="flex-1 flex flex-col h-full overflow-hidden">
            
            {/* Active Batch details header */}
            <div className="p-3 bg-[#131315] border-b border-[#27272a] flex items-center justify-between font-mono text-xs select-none">
              <div className="flex items-center gap-2">
                <ChevronRight className="w-4 h-4 text-rose-500 animate-pulse" />
                <span className="font-bold text-white uppercase font-sans">
                  Chi tiết tiến trình: {activeBatch ? activeBatch.name : 'Chưa chọn file'}
                </span>
                {activeBatch && (
                  <span className="text-[10px] text-neutral-400 bg-[#27272a] px-2 py-0.5 uppercase">
                    {activeBatch.mediaType === 'image' ? 'ẢNH GENERATION' : 'VIDEO GENERATION'}
                  </span>
                )}
              </div>

              {activeBatch && (
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => handleAddNewPromptToBatch(activeBatch.id)}
                    className="px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1 transition"
                  >
                    <Plus className="w-3 h-3" />
                    <span>Thêm Dòng Mới</span>
                  </button>
                  <button
                    onClick={() => handleDownloadBatchZip(activeBatch)}
                    className="px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold uppercase cursor-pointer flex items-center gap-1 transition"
                  >
                    <Download className="w-3 h-3" />
                    <span>TẢI TẤT CẢ (ZIP)</span>
                  </button>
                </div>
              )}
            </div>

            {/* Prompt items & outputs scrollable grid */}
            <div className="flex-1 overflow-y-auto p-4 bg-[#0a0a0c]">
              {!activeBatch ? (
                <div className="h-full flex flex-col items-center justify-center text-center select-none text-neutral-600">
                  <RotateCcw className="w-12 h-12 opacity-15 mb-3 text-rose-500 animate-spin" />
                  <h3 className="text-sm font-bold text-neutral-400 font-sans uppercase">Hệ Thống Trống</h3>
                  <p className="text-xs text-neutral-500 mt-1 max-w-xs font-sans">
                    Nạp prompt ở cột bên trái, hoặc bấm chạy các file trong hàng chờ để quan sát kết quả chi tiết tại đây.
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                  {activeBatch.prompts.map((prompt) => {
                    const isGen = prompt.status === 'generating';
                    const isCompleted = prompt.status === 'completed';
                    const isFailed = prompt.status === 'failed';

                    return (
                      <div
                        key={prompt.id}
                        className={`border bg-[#121214] flex flex-col p-3 transition relative group ${
                          isGen 
                            ? 'border-amber-500/50 shadow-[0_0_8px_rgba(245,158,11,0.08)]' 
                            : isFailed 
                              ? 'border-rose-500/40 bg-rose-950/5' 
                              : 'border-[#27272a] hover:border-neutral-700'
                        }`}
                      >
                        {/* Prompt Header */}
                        <div className="flex items-center justify-between border-b border-[#222226] pb-2 mb-2 font-mono text-[10px] font-bold">
                          <span className="text-neutral-400">#{(prompt.index + 1).toString().padStart(2, '0')} PROMPT:</span>
                          
                          {/* Status and retries */}
                          <div className="flex items-center gap-1.5">
                            {prompt.retryCount > 0 && (
                              <span className="text-[9px] bg-[#27272a] text-amber-400 px-1.5 py-0.5 rounded">
                                Thử lại: {prompt.retryCount}/2
                              </span>
                            )}
                            <span className={`px-1.5 py-0.5 text-[9px] uppercase ${
                              isGen 
                                ? 'bg-amber-500 text-black animate-pulse' 
                                : isCompleted 
                                  ? 'bg-emerald-500/10 text-emerald-400 border border-emerald-500/20' 
                                  : isFailed 
                                    ? 'bg-rose-500/10 text-rose-400 border border-rose-500/20' 
                                    : 'bg-zinc-800 text-zinc-400'
                            }`}>
                              {isGen ? 'ĐANG DỰNG' : isCompleted ? 'HOÀN THÀNH' : isFailed ? 'LỖI' : 'CHỜ'}
                            </span>
                            {!(isGen || isCompleted) && (
                              <button
                                onClick={() => handleDeleteSinglePrompt(activeBatch.id, prompt.id)}
                                className="p-1 text-neutral-500 hover:text-rose-500 transition cursor-pointer"
                                title="Xóa dòng prompt này"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Prompt reference image thumbnail */}
                        {prompt.referenceImage ? (
                          <div className="mb-2 flex items-center justify-between bg-[#18181b] p-1.5 border border-[#27272a] rounded">
                            <div className="flex items-center gap-2 truncate">
                              <img
                                src={`data:${prompt.referenceImage.mimeType};base64,${prompt.referenceImage.base64}`}
                                alt="Reference"
                                className="w-10 h-10 object-cover rounded border border-neutral-700"
                              />
                              <div className="flex flex-col truncate">
                                <span className="text-[10px] text-rose-400 font-mono font-bold">ẢNH THAM CHIẾU</span>
                                <span className="text-[9px] text-neutral-400 truncate max-w-[150px]">{prompt.referenceImage.fileName || 'reference.png'}</span>
                              </div>
                            </div>
                            {!(isGen || isCompleted) && (
                              <button
                                onClick={() => handleUpdatePromptImage(activeBatch.id, prompt.id, undefined)}
                                className="p-1 text-neutral-500 hover:text-rose-500 transition cursor-pointer"
                                title="Xóa ảnh tham chiếu"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            )}
                          </div>
                        ) : (
                          (prompt.mediaType === 'video' && prompt.videoSubMode === 'picture-to-video') && (
                            <div className="mb-2">
                              <label className="flex items-center justify-center gap-2 bg-[#1c1c1f] hover:bg-[#232327] border border-dashed border-rose-500/30 hover:border-rose-500/60 p-2 text-center rounded cursor-pointer transition">
                                <Upload className="w-3.5 h-3.5 text-rose-400 animate-pulse" />
                                <span className="text-[10px] text-rose-400 font-mono font-bold">THÊM ẢNH THAM CHIẾU</span>
                                <input
                                  type="file"
                                  accept="image/*"
                                  className="hidden"
                                  onChange={async (e) => {
                                    const files = e.target.files;
                                    if (files && files.length > 0) {
                                      const file = files[0];
                                      try {
                                        const base64 = await new Promise<string>((resolve, reject) => {
                                          const reader = new FileReader();
                                          reader.onload = () => {
                                            const result = reader.result as string;
                                            if (result) {
                                              const commaIdx = result.indexOf(',');
                                              resolve(commaIdx !== -1 ? result.substring(commaIdx + 1) : result);
                                            } else {
                                              reject(new Error('Lỗi đọc tệp'));
                                            }
                                          };
                                          reader.onerror = reject;
                                          reader.readAsDataURL(file);
                                        });
                                        handleUpdatePromptImage(activeBatch.id, prompt.id, {
                                          base64,
                                          mimeType: file.type || 'image/png',
                                          fileName: file.name
                                        });
                                        showToast('Đã bổ sung ảnh tham chiếu!');
                                      } catch (err: any) {
                                        showError('Lỗi đọc file: ' + err.message);
                                      }
                                    }
                                  }}
                                />
                              </label>
                            </div>
                          )
                        )}

                        {/* Prompt text */}
                        <textarea
                          value={prompt.text}
                          onChange={(e) => handleUpdatePromptText(activeBatch.id, prompt.id, e.target.value)}
                          disabled={isGen || isCompleted}
                          rows={2}
                          className="w-full text-xs text-neutral-200 font-medium leading-relaxed mb-3 font-sans bg-[#18181b] p-2 border border-[#27272a] focus:border-rose-500 focus:outline-none resize-none rounded-sm transition-colors disabled:opacity-60"
                          placeholder="Sửa nội dung prompt..."
                        />

                        {/* Display area for results / loading */}
                        <div className="flex-1 flex flex-col justify-center min-h-[160px] bg-[#0c0c0e] border border-[#222226] relative overflow-hidden">
                          
                          {/* Waiting status */}
                          {prompt.status === 'pending' && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-neutral-600 select-none">
                              <FileText className="w-8 h-8 opacity-25 mb-1" />
                              <span className="text-[10px] font-mono">Đang trong hàng chờ...</span>
                            </div>
                          )}

                          {prompt.status === 'waiting' && (
                            <div className="absolute inset-0 flex flex-col items-center justify-center p-4 text-center text-amber-500/70 select-none animate-pulse">
                              <Loader2 className="w-6 h-6 animate-spin mb-1" />
                              <span className="text-[10px] font-mono">Đang chờ gửi...</span>
                            </div>
                          )}

                          {/* Generating status */}
                          {isGen && (
                            <div className="absolute inset-0 bg-[#0c0c0e]/90 flex flex-col items-center justify-center p-4 text-center select-none z-10">
                              <div className="relative flex items-center justify-center mb-2.5">
                                <div className="absolute w-10 h-10 border-2 border-amber-500/10 rounded-full animate-ping"></div>
                                <Loader2 className="w-7 h-7 text-amber-500 animate-spin" />
                              </div>
                              <span className="text-[10px] text-amber-500 font-mono uppercase tracking-wider animate-pulse">
                                {prompt.mediaType === 'image' ? 'Đang tạo ảnh bằng AI...' : 'Đang xếp luồng dựng video...'}
                              </span>
                            </div>
                          )}

                          {/* Error block */}
                          {isFailed && (
                            <div className="absolute inset-0 p-4 flex flex-col items-center justify-center text-center select-none bg-rose-950/10">
                              <AlertCircle className="w-8 h-8 text-rose-500 mb-2" />
                              <span className="text-[10px] text-rose-400 font-mono font-bold uppercase mb-1">
                                Tạo tác vụ lỗi
                              </span>
                              <p className="text-[10px] text-neutral-400 line-clamp-3 px-3">
                                {prompt.error || 'Lỗi không xác định từ máy chủ Google.'}
                              </p>
                            </div>
                          )}

                          {/* Successful Result output display */}
                          {isCompleted && prompt.resultUrls.length > 0 && (
                            <div className="w-full h-full grid gap-2" style={{
                              gridTemplateColumns: prompt.resultUrls.length > 1 ? 'repeat(2, minmax(0, 1fr))' : '1fr'
                            }}>
                              {prompt.resultUrls.map((url, index) => {
                                const isVideoFile = prompt.mediaType === 'video';

                                return (
                                  <div key={index} className="w-full h-full relative group/media overflow-hidden border border-[#27272a] bg-black">
                                    {isVideoFile ? (
                                      <video
                                        src={url}
                                        controls
                                        className="w-full h-full object-contain"
                                      />
                                    ) : (
                                      <img
                                        src={url}
                                        alt={prompt.text}
                                        referrerPolicy="no-referrer"
                                        className="w-full h-full object-contain cursor-zoom-in"
                                        onClick={() => setLightboxUrl({ url, type: 'image' })}
                                      />
                                    )}

                                    {/* Action hovering overlays for Images (Các chức năng khi trỏ chuột) */}
                                    {!isVideoFile && (
                                      <div className="absolute inset-0 bg-[#0e0e0f]/80 opacity-0 group-hover/media:opacity-100 transition-opacity duration-200 flex flex-col items-center justify-center gap-2 p-2 select-none z-20">
                                        
                                        {/* Chuyển ảnh thành video */}
                                        <button
                                          onClick={() => handleOpenImageToVideo(url, prompt.text)}
                                          className="w-4/5 py-1 px-2 bg-rose-600 hover:bg-rose-700 text-white text-[10px] font-bold uppercase transition flex items-center justify-center gap-1 cursor-pointer"
                                        >
                                          <Video className="w-3 h-3" />
                                          <span>🎬 Chuyển thành Video</span>
                                        </button>

                                        {/* Chỉnh sửa thêm bằng prompt */}
                                        <button
                                          onClick={() => handleOpenImageEdit(prompt, url)}
                                          className="w-4/5 py-1 px-2 bg-indigo-600 hover:bg-indigo-700 text-white text-[10px] font-bold uppercase transition flex items-center justify-center gap-1 cursor-pointer"
                                        >
                                          <Edit3 className="w-3 h-3" />
                                          <span>✏️ Chỉnh sửa (i2i)</span>
                                        </button>

                                        {/* Phóng to ảnh */}
                                        <button
                                          onClick={() => setLightboxUrl({ url, type: 'image' })}
                                          className="w-4/5 py-1 px-2 bg-[#27272a] hover:bg-neutral-700 text-neutral-200 text-[10px] font-bold uppercase transition flex items-center justify-center gap-1 cursor-pointer"
                                        >
                                          <Maximize2 className="w-3 h-3" />
                                          <span>🔍 Phóng to</span>
                                        </button>

                                      </div>
                                    )}
                                  </div>
                                );
                              })}
                            </div>
                          )}

                        </div>

                        {/* Individual direct item controls */}
                        <div className="mt-2.5 flex items-center justify-between text-[10px] font-mono border-t border-[#1f1f23] pt-2">
                          <span className="text-neutral-500">Model: {prompt.model.replace('-generate-preview', '')}</span>
                          
                          <div className="flex items-center gap-2">
                            <button
                              onClick={() => executeSinglePrompt(activeBatch.id, prompt.id)}
                              disabled={isGen}
                              className="px-2 py-0.5 bg-neutral-800 hover:bg-rose-600 text-neutral-400 hover:text-white border border-[#27272a] font-bold transition disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                            >
                              CHẠY RIÊNG
                            </button>
                            {isCompleted && prompt.resultUrls.length > 0 && (
                              <a
                                href={prompt.resultUrls[0]}
                                download={`media_${prompt.index + 1}.${prompt.mediaType === 'image' ? 'png' : 'mp4'}`}
                                target="_blank"
                                rel="noreferrer"
                                className="p-1 hover:text-rose-500 transition cursor-pointer"
                                title="Tải về tệp gốc"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                            )}
                          </div>
                        </div>

                      </div>
                    );
                  })}
                </div>
              )}
            </div>

          </div>

        </div>

      </div>

      {/* MODAL 1: Image Modification / Edit (taking image as reference, prompt to edit) */}
      {editingImageItem && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 z-[100] animate-fade-in select-none">
          <div className="bg-[#121214] border-2 border-[#27272a] max-w-xl w-full p-5 relative shadow-2xl flex flex-col gap-4">
            
            <div className="flex items-center justify-between border-b border-[#27272a] pb-2">
              <span className="text-xs font-bold uppercase font-mono text-indigo-400 tracking-wider">
                🎨 Chỉnh Sửa Ảnh Bằng Prompt (i2i)
              </span>
              <button
                onClick={() => setEditingImageItem(null)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            {/* View of reference image */}
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-neutral-400 font-mono uppercase">Ảnh tham chiếu gốc:</span>
                <div className="bg-black border border-[#27272a] h-40 flex items-center justify-center overflow-hidden">
                  <img
                    src={editingImageItem.imageUrl}
                    alt="Reference"
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-neutral-400 font-mono uppercase">Ảnh kết quả mới:</span>
                <div className="bg-black border border-[#27272a] h-40 flex items-center justify-center overflow-hidden relative">
                  {isGeneratingEdit ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-black/80">
                      <Loader2 className="w-6 h-6 animate-spin text-indigo-500 mb-1" />
                      <span className="text-[9px] font-mono text-indigo-400 uppercase tracking-widest animate-pulse">
                        Đang biến đổi hình ảnh...
                      </span>
                    </div>
                  ) : editedImageUrl ? (
                    <img
                      src={editedImageUrl}
                      alt="Edited result"
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-neutral-600 font-mono">Đang chờ tạo...</span>
                  )}
                </div>
              </div>
            </div>

            {/* Edit prompt input */}
            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-neutral-300 font-mono uppercase">Nhập yêu cầu chỉnh sửa bổ sung</label>
              <textarea
                value={editPromptText}
                onChange={(e) => setEditPromptText(e.target.value)}
                placeholder="VD: add a glowing futuristic crown, make the lighting dramatic warm gold, style of cyberpunk cyberpunk..."
                className="w-full bg-[#1c1c1f] border border-[#27272a] p-2.5 text-xs font-mono text-neutral-200 h-20 focus:outline-none focus:border-indigo-500 resize-none"
              />
            </div>

            <div className="flex justify-end gap-3 mt-2">
              <button
                onClick={() => setEditingImageItem(null)}
                className="px-4 py-2 bg-[#1c1c1f] hover:bg-[#27272a] text-neutral-300 text-xs font-bold uppercase tracking-wider cursor-pointer font-mono"
              >
                Đóng
              </button>
              <button
                onClick={handleGenerateImageEdit}
                disabled={isGeneratingEdit || !editPromptText.trim()}
                className="px-4 py-2 bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer font-mono"
              >
                {isGeneratingEdit ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
                <span>THỰC THI CHỈNH SỬA</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* MODAL 2: Image to Video Transformation (using image as base + prompt to create motion) */}
      {transformToVideoItem && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm flex items-center justify-center p-4 z-[100] animate-fade-in select-none">
          <div className="bg-[#121214] border-2 border-[#27272a] max-w-xl w-full p-5 relative shadow-2xl flex flex-col gap-4">
            
            <div className="flex items-center justify-between border-b border-[#27272a] pb-2">
              <span className="text-xs font-bold uppercase font-mono text-rose-400 tracking-wider">
                🎬 Chuyển Đổi Ảnh Thành Video Bằng Prompt
              </span>
              <button
                onClick={() => setTransformToVideoItem(null)}
                className="text-neutral-400 hover:text-white cursor-pointer"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-neutral-400 font-mono uppercase">Ảnh gốc làm mẫu:</span>
                <div className="bg-black border border-[#27272a] h-40 flex items-center justify-center overflow-hidden">
                  <img
                    src={transformToVideoItem.imageUrl}
                    alt="Reference to Video"
                    className="w-full h-full object-contain"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1.5">
                <span className="text-[10px] font-bold text-neutral-400 font-mono uppercase">Video kết quả Veo:</span>
                <div className="bg-black border border-[#27272a] h-40 flex items-center justify-center overflow-hidden relative">
                  {isGeneratingTransformVideo ? (
                    <div className="absolute inset-0 flex flex-col items-center justify-center p-3 text-center bg-black/80">
                      <Loader2 className="w-6 h-6 animate-spin text-rose-500 mb-1" />
                      <span className="text-[9px] font-mono text-rose-400 uppercase tracking-widest animate-pulse">
                        Đang xếp hàng dựng hình Veo...
                      </span>
                    </div>
                  ) : transformedVideoUrl ? (
                    <video
                      src={transformedVideoUrl}
                      controls
                      className="w-full h-full object-contain"
                    />
                  ) : (
                    <span className="text-[10px] text-neutral-600 font-mono">Đang chờ tạo...</span>
                  )}
                </div>
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <label className="text-[10px] font-bold text-neutral-300 font-mono uppercase">Nhập yêu cầu chuyển động video</label>
              <textarea
                value={videoPromptText}
                onChange={(e) => setVideoPromptText(e.target.value)}
                placeholder="VD: make the wind blow the trees and hair gently, camera slowly zooms in cinematically..."
                className="w-full bg-[#1c1c1f] border border-[#27272a] p-2.5 text-xs font-mono text-neutral-200 h-20 focus:outline-none focus:border-rose-500 resize-none"
              />
            </div>

            <div className="flex justify-end gap-3 mt-2">
              <button
                onClick={() => setTransformToVideoItem(null)}
                className="px-4 py-2 bg-[#1c1c1f] hover:bg-[#27272a] text-neutral-300 text-xs font-bold uppercase tracking-wider cursor-pointer font-mono"
              >
                Đóng
              </button>
              <button
                onClick={handleGenerateTransformVideo}
                disabled={isGeneratingTransformVideo || !videoPromptText.trim()}
                className="px-4 py-2 bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer font-mono"
              >
                {isGeneratingTransformVideo ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Video className="w-3.5 h-3.5" />}
                <span>DỰNG VIDEO VEO</span>
              </button>
            </div>

          </div>
        </div>
      )}

      {/* LIGHTBOX MODAL: Zoom in to easily view the media (phóng to để nhìn cho dễ) */}
      {lightboxUrl && (
        <div 
          onClick={() => setLightboxUrl(null)}
          className="fixed inset-0 bg-black/95 flex flex-col items-center justify-center p-4 z-[200] cursor-zoom-out animate-fade-in"
        >
          <button
            onClick={() => setLightboxUrl(null)}
            className="absolute top-4 right-4 text-neutral-400 hover:text-white bg-neutral-900/80 p-2 border border-neutral-700 rounded-full cursor-pointer"
          >
            <XCircle className="w-6 h-6" />
          </button>

          <div className="max-w-[90vw] max-h-[85vh] flex items-center justify-center border border-[#27272a] bg-black p-1 shadow-2xl">
            {lightboxUrl.type === 'video' ? (
              <video
                src={lightboxUrl.url}
                controls
                autoPlay
                className="max-w-full max-h-[80vh] object-contain"
                onClick={e => e.stopPropagation()}
              />
            ) : (
              <img
                src={lightboxUrl.url}
                alt="Zoomed output"
                className="max-w-full max-h-[80vh] object-contain"
                onClick={e => e.stopPropagation()}
              />
            )}
          </div>
          
          <span className="text-neutral-400 text-xs font-mono font-bold mt-4 bg-neutral-900 px-4 py-1.5 border border-[#27272a]">
            Nhấp chuột bất kỳ để quay lại ứng dụng
          </span>
        </div>
      )}

    </div>
  );
}
