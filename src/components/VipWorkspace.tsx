import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, Image as ImageIcon, Video, Mic, Edit3, ImagePlus, Upload } from 'lucide-react';

interface VipWorkspaceProps {
  currentUser: any;
  showError: (msg: string) => void;
  showToast: (msg: string) => void;
  onRefillClick: () => void;
  handleUserCreditDeduct: (cost: number) => Promise<boolean>;
}

export default function VipWorkspace({ currentUser, showError, showToast, onRefillClick, handleUserCreditDeduct }: VipWorkspaceProps) {
  const [activeFeature, setActiveFeature] = useState<'text2video' | 'image2video' | 'imageCreateEdit' | 'voiceChat' | 'advancedChat' | 'musicGen' | 'transcribe'>('text2video');
  const [prompt, setPrompt] = useState("");
  const [aspectRatio, setAspectRatio] = useState("16:9");
  const [imageSize, setImageSize] = useState("1K");
  const [imageModel, setImageModel] = useState("gemini-3.1-flash-image-preview");
  const [musicModel, setMusicModel] = useState("lyria-3-clip-preview");
  const [isGenerating, setIsGenerating] = useState(false);
  const [resultUrl, setResultUrl] = useState("");
  const [sourceImage, setSourceImage] = useState<{ base64: string, mimeType: string, mediaId: string } | null>(null);
  const [sourceAudio, setSourceAudio] = useState<{ base64: string, mimeType: string } | null>(null);
  const [transcription, setTranscription] = useState("");
  
  // Advanced Chat State
  const [chatHistory, setChatHistory] = useState<{role: string, text: string, images?: string[], videos?: string[]}[]>([]);
  const [chatThinking, setChatThinking] = useState(false);
  const [chatSearch, setChatSearch] = useState(false);
  const [chatMaps, setChatMaps] = useState(false);
  const [chatModel, setChatModel] = useState("gemini-3.1-pro-preview");
  const [chatRole, setChatRole] = useState("Bạn là trợ lý AI thông minh.");
  
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string).split(',')[1];
      setSourceImage({ base64, mimeType: file.type, mediaId: "img_" + Date.now() });
      showToast("Tải ảnh thành công.");
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const [isLiveActive, setIsLiveActive] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);
  const contextRef = useRef<{ inputCtx?: AudioContext; outputCtx?: AudioContext; source?: MediaStreamAudioSourceNode; processor?: ScriptProcessorNode; stream?: MediaStream }>({});
  
  const playAudioChunk = (audioCtx: AudioContext, base64Audio: string) => {
    const binaryStr = window.atob(base64Audio);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryStr.charCodeAt(i);
    }
    const buffer = bytes.buffer;
    const dataView = new DataView(buffer);
    const numSamples = len / 2;
    const audioBuffer = audioCtx.createBuffer(1, numSamples, 24000);
    const channelData = audioBuffer.getChannelData(0);
    for (let i = 0; i < numSamples; i++) {
        channelData[i] = dataView.getInt16(i * 2, true) / 32768; // pcm16 to float32
    }
    const source = audioCtx.createBufferSource();
    source.buffer = audioBuffer;
    source.connect(audioCtx.destination);
    source.start();
  };

  const pcmToBase64 = (float32Array: Float32Array) => {
    const buffer = new ArrayBuffer(float32Array.length * 2);
    const view = new DataView(buffer);
    for (let i = 0; i < float32Array.length; i++) {
      let s = Math.max(-1, Math.min(1, float32Array[i]));
      view.setInt16(i * 2, s < 0 ? s * 0x8000 : s * 0x7FFF, true);
    }
    let binary = '';
    const bytes = new Uint8Array(buffer);
    for (let i = 0; i < bytes.byteLength; i++) {
      binary += String.fromCharCode(bytes[i]);
    }
    return window.btoa(binary);
  };

  const toggleLiveVoice = async () => {
    if (isLiveActive) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      if (contextRef.current.stream) {
        contextRef.current.stream.getTracks().forEach(track => track.stop());
      }
      if (contextRef.current.inputCtx) {
        contextRef.current.inputCtx.close();
      }
      if (contextRef.current.outputCtx) {
        contextRef.current.outputCtx.close();
      }
      contextRef.current = {};
      setIsLiveActive(false);
      return;
    }

    const deducted = await handleUserCreditDeduct(50);
    if (!deducted) return;

    try {
      const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${protocol}//${window.location.host}/live`);
      wsRef.current = ws;

      const inputAudioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 16000 });
      const outputAudioCtx = new (window.AudioContext || (window as any).webkitAudioContext)({ sampleRate: 24000 });
      contextRef.current.inputCtx = inputAudioCtx;
      contextRef.current.outputCtx = outputAudioCtx;

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      contextRef.current.stream = stream;
      
      const source = inputAudioCtx.createMediaStreamSource(stream);
      contextRef.current.source = source;

      const processor = inputAudioCtx.createScriptProcessor(4096, 1, 1);
      contextRef.current.processor = processor;
      
      source.connect(processor);
      processor.connect(inputAudioCtx.destination);

      processor.onaudioprocess = (e) => {
        if (ws.readyState === WebSocket.OPEN) {
          const base64 = pcmToBase64(e.inputBuffer.getChannelData(0));
          ws.send(JSON.stringify({ audio: base64 }));
        }
      };

      ws.onmessage = (event) => {
        const msg = JSON.parse(event.data);
        if (msg.audio) {
          playAudioChunk(outputAudioCtx, msg.audio);
        }
        if (msg.interrupted) {
          // Future enhancement: clear pending audio queue if we buffered it
        }
      };

      ws.onclose = () => {
        setIsLiveActive(false);
      };

      ws.onerror = (e) => {
        console.error("Live WebSocket error", e);
        showError("Lỗi kết nối phiên Voice Chat Live.");
        setIsLiveActive(false);
      };

      setIsLiveActive(true);
      showToast("Đã vào phòng thu âm. Hãy nói điều gì đó...");
    } catch (err: any) {
      showError("Bạn cần cho phép Micro: " + err.message);
    }
  };
  const handleGenerate = async () => {
    if (!prompt) {
      showError("Vui lòng nhập prompt.");
      return;
    }
    
    // Deduct 1000 credits for video, 200 for image, 50 for voice
    const cost = activeFeature.includes('video') ? 1000 : activeFeature === 'imageCreateEdit' ? 200 : 50;
    const deducted = await handleUserCreditDeduct(cost);
    if (!deducted) return;

    setIsGenerating(true);
    setResultUrl("");

    try {
      if (activeFeature === 'text2video' || activeFeature === 'image2video') {
        const payload: any = {
          prompt,
          model: "veo-3.1-fast-generate-preview",
          aspectRatio,
        };
        if (activeFeature === 'image2video' && sourceImage) {
           payload.sourceImageBase64 = sourceImage.base64;
           payload.sourceImageMimeType = sourceImage.mimeType;
        }

        const res = await fetch("/api/gemini/generate-video", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const initData = await res.json();
        
        if (initData.videoUrl) {
          setResultUrl(initData.videoUrl);
        } else {
          // Poll
          const opName = initData.operationName;
          let done = false;
          while (!done) {
            await new Promise(r => setTimeout(r, 4500));
            const statusRes = await fetch("/api/gemini/video-status", {
              method: "POST",
              headers: { "Content-Type" : "application/json" },
              body: JSON.stringify({ operationName: opName })
            });
            const statusData = await statusRes.json();
            if (statusData.done) {
              setResultUrl(statusData.videoUrl);
              done = true;
            }
          }
        }
      } else if (activeFeature === 'imageCreateEdit') {
        const payload: any = {
            prompt,
            model: imageModel,
            aspectRatio
        };
        if (imageModel === 'gemini-3-pro-image-preview') {
            payload.imageSize = imageSize;
        }
        if (sourceImage) {
            payload.sourceImageBase64 = sourceImage.base64;
            payload.sourceImageMimeType = sourceImage.mimeType;
        }
        const res = await fetch("/api/gemini/generate-image", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.imageUrl) {
          setResultUrl(data.imageUrl);
        } else if (data.base64) {
          setResultUrl(`data:${data.mimeType || 'image/jpeg'};base64,${data.base64}`);
        } else {
          showError("Không nhận được kết quả.");
        }
      } else if (activeFeature === 'musicGen') {
        const payload: any = { prompt, model: musicModel };
        if (sourceImage) {
           payload.sourceImageBase64 = sourceImage.base64;
           payload.sourceImageMimeType = sourceImage.mimeType;
        }
        const res = await fetch("/api/gemini/generate-music", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: JSON.stringify(payload)
        });
        const data = await res.json();
        if (data.audioUrl) {
          setResultUrl(data.audioUrl);
          if (data.lyrics) showToast("Gen lời nhạc!");
        } else {
          showError(data.error || "Không có kết quả");
        }
      } else if (activeFeature === 'voiceChat') {
         // Live Voice handled by toggleLiveVoice
      }
    } catch (err: any) {
      showError(err.message || "Tạo thất bại!");
    } finally {
      setIsGenerating(false);
    }
  };

  const [isRecording, setIsRecording] = useState(false);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);

  const handleTranscribeRecord = async () => {
    if (isRecording) {
      mediaRecorderRef.current?.stop();
      setIsRecording(false);
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;
      audioChunksRef.current = [];

      mediaRecorder.ondataavailable = e => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        const reader = new FileReader();
        reader.readAsDataURL(audioBlob);
        reader.onloadend = async () => {
          const base64Data = (reader.result as string).split(',')[1];
          await processTranscription(base64Data, 'audio/webm');
        };
        stream.getTracks().forEach(t => t.stop());
      };

      mediaRecorder.start();
      setIsRecording(true);
      setTranscription("Đang ghi âm...");
    } catch (err: any) {
      showError("Không thể truy cập Microphone: " + err.message);
    }
  };

  const processTranscription = async (base64Audio: string, mimeType: string) => {
    setIsGenerating(true);
    setTranscription("Đang xử lý trích xuất văn bản...");
    try {
      const payload = {
        prompt: "Please transcribe this audio accurately.",
        model: "gemini-3.5-flash",
        history: [],
        files: [{ base64: base64Audio, mimeType }]
      };
      
      const res = await fetch("/api/gemini/advanced-chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.result) {
        setTranscription(data.result);
        showToast("Trích xuất hoàn tất!");
      } else {
        showError(data.error || "Lỗi AI");
        setTranscription("");
      }
    } catch (err: any) {
      showError(err.message || "Lỗi khi gửi dữ liệu âm thanh.");
      setTranscription("");
    } finally {
      setIsGenerating(false);
    }
  };

  const handleChatSubmit = async () => {
    if (!prompt) return;
    const deducted = await handleUserCreditDeduct(100);
    if (!deducted) return;

    setIsGenerating(true);
    const newHistory = [...chatHistory, { role: "user", text: prompt }];
    setChatHistory(newHistory);
    setPrompt("");

    try {
      const payload: any = {
        prompt,
        model: chatModel,
        history: chatHistory.map(h => ({ role: h.role, text: h.text })),
        systemInstruction: chatRole,
        thinking: chatThinking,
        useSearch: chatSearch,
        useMaps: chatMaps
      };
      if (sourceImage) {
        payload.files = [{ base64: sourceImage.base64, mimeType: sourceImage.mimeType }];
      }

      const res = await fetch("/api/gemini/advanced-chat", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      const data = await res.json();
      if (data.result) {
        const messageIndex = newHistory.length;
        setChatHistory([...newHistory, { role: "model", text: data.result, images: [], videos: [] }]);
        
        // Background generation of images
        if (data.imagesToGen && data.imagesToGen.length > 0) {
          data.imagesToGen.forEach(async (imgPrompt: string) => {
            try {
              const imgRes = await fetch("/api/gemini/generate-image", {
                 method: "POST", headers: { "Content-Type": "application/json" },
                 body: JSON.stringify({ prompt: imgPrompt, model: "gemini-3.1-flash-image-preview", aspectRatio: "16:9" })
              });
              const imgData = await imgRes.json();
              if (imgData.imageUrl || imgData.base64) {
                 const finalUrl = imgData.imageUrl || `data:${imgData.mimeType || 'image/jpeg'};base64,${imgData.base64}`;
                 setChatHistory(prev => {
                    const updated = [...prev];
                    const msg = updated[messageIndex];
                    if (msg) {
                       msg.text = msg.text.replace('[Đang khởi tạo ảnh...]', '');
                       msg.images = [...(msg.images || []), finalUrl];
                    }
                    return updated;
                 });
              }
            } catch(e) { console.error(e); }
          });
        }

        // Background generation of videos
        if (data.videosToGen && data.videosToGen.length > 0) {
          data.videosToGen.forEach(async (vidPrompt: string) => {
            try {
              const vidRes = await fetch("/api/gemini/generate-video", {
                 method: "POST", headers: { "Content-Type": "application/json" },
                 body: JSON.stringify({ prompt: vidPrompt, model: "veo-3.1-fast-generate-preview", aspectRatio: "16:9" })
              });
              const initData = await vidRes.json();
              let videoUrl = "";
              if (initData.videoUrl) {
                videoUrl = initData.videoUrl;
              } else if (initData.operationName) {
                let done = false;
                while (!done) {
                  await new Promise(r => setTimeout(r, 4500));
                  const statusRes = await fetch("/api/gemini/video-status", {
                    method: "POST", headers: { "Content-Type" : "application/json" },
                    body: JSON.stringify({ operationName: initData.operationName })
                  });
                  const statusData = await statusRes.json();
                  if (statusData.done) {
                    videoUrl = statusData.videoUrl;
                    done = true;
                  }
                }
              }
              if (videoUrl) {
                 setChatHistory(prev => {
                    const updated = [...prev];
                    const msg = updated[messageIndex];
                    if (msg) {
                       msg.text = msg.text.replace('[Đang khởi tạo video...]', '');
                       msg.videos = [...(msg.videos || []), videoUrl];
                    }
                    return updated;
                 });
              }
            } catch(e) { console.error(e); }
          });
        }
      } else {
        showError(data.error || "Lỗi AI");
      }
    } catch (err: any) {
      showError(err.message || "Trò chuyện thất bại");
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="w-full h-full flex flex-col p-6 text-white overflow-y-auto">
      <div className="flex gap-4 border-b border-neutral-800 pb-4 mb-6 overflow-x-auto whitespace-nowrap hide-scrollbar">
        <button onClick={() => setActiveFeature('text2video')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'text2video' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <Video className="w-4 h-4" /> Text to Video
        </button>
        <button onClick={() => setActiveFeature('image2video')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'image2video' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <ImageIcon className="w-4 h-4" /> Image to Video
        </button>
        <button onClick={() => setActiveFeature('imageCreateEdit')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'imageCreateEdit' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <ImagePlus className="w-4 h-4" /> Image Create & Edit
        </button>
        <button onClick={() => setActiveFeature('voiceChat')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'voiceChat' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <Mic className="w-4 h-4" /> Live Voice Chat
        </button>
        <button onClick={() => setActiveFeature('advancedChat')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'advancedChat' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <Sparkles className="w-4 h-4" /> AI Chat & Analysis
        </button>
        <button onClick={() => setActiveFeature('transcribe')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'transcribe' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <Mic className="w-4 h-4" /> Transcribe Audio
        </button>
        <button onClick={() => setActiveFeature('musicGen')} className={`flex items-center gap-2 px-4 py-2 font-bold uppercase text-xs rounded-lg transition-all ${activeFeature === 'musicGen' ? 'bg-fuchsia-600' : 'bg-neutral-800 hover:bg-neutral-700'}`}>
          <Edit3 className="w-4 h-4" /> Music Generation
        </button>
      </div>

      <div className="flex flex-col gap-5 max-w-2xl mx-auto w-full pb-20">
        <h2 className="text-xl font-bold font-sans flex items-center gap-2">
          {activeFeature === 'text2video' && <><Video className="text-fuchsia-500" /> Tạo Video từ Text (Veo 3.1)</>}
          {activeFeature === 'image2video' && <><ImageIcon className="text-fuchsia-500" /> Chuyển Ảnh thành Video (Veo 3.1)</>}
          {activeFeature === 'imageCreateEdit' && <><ImagePlus className="text-fuchsia-500" /> Sáng Tạo & Chỉnh Sửa Ảnh</>}
          {activeFeature === 'voiceChat' && <><Mic className="text-fuchsia-500" /> Trò Chuyện Trực Tiếp (Gemini 3.1 Live API)</>}
          {activeFeature === 'advancedChat' && <><Sparkles className="text-fuchsia-500" /> AI Chat & Analysis</>}
          {activeFeature === 'transcribe' && <><Mic className="text-fuchsia-500" /> Trích xuất văn bản & Phân tích âm thanh</>}
          {activeFeature === 'musicGen' && <><Edit3 className="text-fuchsia-500" /> Music Generation (Lyria 3)</>}
        </h2>

        {activeFeature === 'transcribe' && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-6 flex flex-col gap-6 items-center">
             <button onClick={handleTranscribeRecord} className={`w-20 h-20 rounded-full flex justify-center items-center font-bold text-white transition-all ${isRecording ? 'bg-red-600 animate-pulse outline outline-4 outline-red-900/50' : 'bg-fuchsia-600 hover:bg-fuchsia-500'}`}>
                {isRecording ? <div className="w-6 h-6 bg-white rounded-sm" /> : <Mic className="w-8 h-8" />}
             </button>
             <p className="text-neutral-400 font-sans text-sm text-center">Bấm để thu âm qua Microphone, sau đó dừng để AI dịch/trích xuất văn bản (Gemini 3.5 Flash).</p>
             {transcription && (
               <div className="w-full bg-black border border-neutral-800 p-4 rounded-xl mt-4 font-sans whitespace-pre-wrap">
                 {transcription}
               </div>
             )}
          </div>
        )}

        {(activeFeature === 'image2video' || activeFeature === 'imageCreateEdit' || activeFeature === 'advancedChat' || activeFeature === 'musicGen') && (
           <div className="border border-neutral-700 border-dashed rounded-xl p-6 text-center cursor-pointer hover:bg-neutral-900 transition-all font-sans" onClick={() => fileInputRef.current?.click()}>
              <input type="file" ref={fileInputRef} hidden onChange={handleFileUpload} />
              {sourceImage ? (
                <div className="text-emerald-400 font-bold flex flex-col items-center justify-center gap-2"><Sparkles className="w-4 h-4"/> Đã tải file lên thành công! ({sourceImage.mimeType})<br/><span className="text-xs font-normal opacity-70">Nhấn để thay đổi</span></div>
              ) : (
                <div className="text-neutral-400 flex flex-col items-center gap-2"><Upload className="w-8 h-8 opacity-50"/> <span>Bấm để tải file đầu vào lên (Tùy chọn)</span></div>
              )}
           </div>
        )}

        {activeFeature === 'advancedChat' && (
          <div className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 flex flex-col gap-4">
            <div className="flex items-center gap-4 flex-wrap">
              <label className="text-sm font-bold text-neutral-300">Model:</label>
              <select value={chatModel} onChange={e => setChatModel(e.target.value)} className="bg-neutral-800 rounded p-1 text-sm focus:outline-none">
                <option value="gemini-3.1-pro-preview">Pro (Suy luận phức tạp)</option>
                <option value="gemini-3.5-flash">Flash (Đa năng, Dịch thuật)</option>
                <option value="gemini-3.1-flash-lite">Flash-Lite (Nhanh)</option>
              </select>
            </div>
            
            <div className="flex items-center gap-4 flex-wrap text-sm">
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={chatThinking} onChange={e => setChatThinking(e.target.checked)} className="accent-fuchsia-500" />
                High Thinking
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={chatSearch} onChange={e => setChatSearch(e.target.checked)} className="accent-fuchsia-500" />
                Google Search Data
              </label>
              <label className="flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={chatMaps} onChange={e => setChatMaps(e.target.checked)} className="accent-fuchsia-500" />
                Google Maps Data
              </label>
            </div>

            <input type="text" value={chatRole} onChange={e => setChatRole(e.target.value)} className="bg-neutral-800 border border-neutral-700 rounded p-2 text-sm w-full" placeholder="Thiết lập vai trò, ví dụ: Bạn là một chuyên gia..." />
            
            <div className="max-h-60 overflow-y-auto mb-4 border border-neutral-800 p-2 rounded flex flex-col gap-2">
              {chatHistory.length === 0 && <p className="text-neutral-500 text-sm text-center">Chưa có tin nhắn</p>}
              {chatHistory.map((item, idx) => (
                <div key={idx} className={`p-3 rounded-xl max-w-[85%] ${item.role === 'user' ? 'bg-fuchsia-900/30 self-end ml-auto' : 'bg-neutral-800 self-start mr-auto'} whitespace-pre-wrap font-sans text-sm`}>
                  {item.text}
                  {item.images && item.images.length > 0 && item.images.map((img, i) => (
                    <img key={i} src={img} alt="Generated" className="mt-2 rounded-lg max-w-full w-64 shadow-md" />
                  ))}
                  {item.videos && item.videos.length > 0 && item.videos.map((vid, i) => (
                    <video key={i} src={vid} controls autoPlay loop className="mt-2 rounded-lg max-w-full w-64 shadow-md" />
                  ))}
                </div>
              ))}
            </div>
          </div>
        )}

        {activeFeature !== 'voiceChat' && activeFeature !== 'transcribe' ? (
          <>
            <textarea 
              className="bg-neutral-900 border border-neutral-800 rounded-xl p-4 w-full h-32 focus:outline-none focus:border-fuchsia-500 resize-none font-sans"
              placeholder="Nhập prompt mô tả nội dung..."
              value={prompt}
              onChange={e => setPrompt(e.target.value)}
            />
            <div className="flex items-center gap-4 flex-wrap">
              {activeFeature === 'imageCreateEdit' && (
                <>
                  <select value={imageModel} onChange={e => setImageModel(e.target.value)} className="bg-neutral-900 rounded-lg border border-neutral-800 p-2 focus:outline-none text-sm">
                    <option value="gemini-3.1-flash-image-preview">Flash Image</option>
                    <option value="gemini-3-pro-image-preview">Pro Image (Chất lượng cao)</option>
                  </select>
                  {imageModel === 'gemini-3-pro-image-preview' && (
                    <select value={imageSize} onChange={e => setImageSize(e.target.value)} className="bg-neutral-900 rounded-lg border border-neutral-800 p-2 focus:outline-none text-sm">
                      <option value="1K">1K</option>
                      <option value="2K">2K</option>
                      <option value="4K">4K</option>
                    </select>
                  )}
                </>
              )}

              {activeFeature === 'musicGen' && (
                <select value={musicModel} onChange={e => setMusicModel(e.target.value)} className="bg-neutral-900 rounded-lg border border-neutral-800 p-2 focus:outline-none text-sm">
                  <option value="lyria-3-clip-preview">Lyria Clip (30s)</option>
                  <option value="lyria-3-pro-preview">Lyria Pro (Full)</option>
                </select>
              )}

              {activeFeature !== 'musicGen' && activeFeature !== 'advancedChat' && (
                <>
                  <label className="text-sm text-neutral-400">Tỉ lệ khung hình:</label>
                  <select value={aspectRatio} onChange={e => setAspectRatio(e.target.value)} className="bg-neutral-900 rounded-lg border border-neutral-800 p-2 focus:outline-none text-sm">
                    <option value="16:9">16:9 (Landscape)</option>
                    <option value="9:16">9:16 (Portrait)</option>
                    <option value="21:9">21:9 (Ultrawide)</option>
                    <option value="1:1">1:1 (Square)</option>
                    <option value="4:3">4:3</option>
                    <option value="3:4">3:4</option>
                    <option value="3:2">3:2</option>
                    <option value="2:3">2:3</option>
                  </select>
                </>
              )}
            </div>
            
            <button onClick={activeFeature === 'advancedChat' ? handleChatSubmit : handleGenerate} disabled={isGenerating} className="bg-fuchsia-600 hover:bg-fuchsia-500 text-white font-bold py-3 rounded-xl uppercase tracking-wider flex justify-center items-center gap-2 disabled:opacity-50 mt-2 cursor-pointer">
              {isGenerating ? <Sparkles className="w-5 h-5 animate-spin"/> : <Sparkles className="w-5 h-5"/>} 
              {isGenerating ? "Đang xử lý..." : (activeFeature === 'advancedChat' ? "Gửi Tin Nhắn (Tốn 100 Cr)" : `Khởi tạo kết quả (Tốn ${activeFeature.includes('video') ? 1000 : activeFeature === 'imageCreateEdit' ? 200 : 50} Cr)`)}
            </button>
          </>
        ) : activeFeature === 'voiceChat' ? (
          <div className="flex flex-col items-center justify-center py-20 text-center gap-4">
               <div onClick={toggleLiveVoice} className={`w-32 h-32 rounded-full flex flex-col items-center justify-center border-4 cursor-pointer transition-all ${isLiveActive ? 'bg-fuchsia-900 border-fuchsia-500 animate-pulse shadow-[0_0_80px_rgba(217,70,239,0.5)]' : 'bg-neutral-900 border-fuchsia-900/30 hover:border-fuchsia-500/50 shadow-[0_0_50px_rgba(217,70,239,0.15)]'}`}>
                 <Mic className={`w-10 h-10 ${isLiveActive ? 'text-white animate-bounce' : 'text-fuchsia-400'}`} />
                 <span className="text-[10px] text-fuchsia-300 font-bold mt-1 uppercase font-mono tracking-wider">
                   {isLiveActive ? "Đang gọi" : "Tốn 50 Cr"}
                 </span>
               </div>
               <p className="text-neutral-400 font-sans max-w-md">Gemini Live API Voice Conversational Interface. Click vào biểu tượng micro để bắt đầu cuộc trò chuyện hai chiều theo thời gian thực (Chi phí kết nối: 50 Credits).</p>
          </div>
        ) : null}

        {resultUrl && activeFeature !== 'advancedChat' && (
          <div className="mt-4 border border-neutral-800 rounded-2xl overflow-hidden bg-black flex justify-center p-4">
            {activeFeature.includes('video') ? (
              <video src={resultUrl} controls autoPlay loop className="max-w-full rounded-lg max-h-[500px]" />
            ) : activeFeature === 'musicGen' ? (
              <audio src={resultUrl} controls autoPlay className="w-full" />
            ) : (
              <img src={resultUrl} alt="Result" className="max-w-full rounded-lg max-h-[500px]" />
            )}
          </div>
        )}
      </div>
    </div>
  );
}
