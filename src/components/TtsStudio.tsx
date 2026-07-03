import React, { useState, useMemo, useRef } from "react";
import { 
  Play, 
  Pause, 
  Trash2, 
  Download, 
  Search, 
  Plus, 
  Trash, 
  Volume2, 
  Sparkles, 
  Music, 
  History, 
  AlertCircle,
  Clock,
  AudioLines,
  User,
  ExternalLink,
  Coins
} from "lucide-react";
import { doc, setDoc } from "firebase/firestore";
import { db } from "../firebase";
import { safeStorage } from "../types";
const localStorage = safeStorage;

// List of prebuilt voices matching Gemini's high quality TTS capabilities
const PREBUILT_VOICES = [
  // --- Giọng Gemini Native (Được tối ưu cao nhất) ---
  { name: "kore", desc: "Giọng nữ trầm ấm, lịch sự, truyền cảm" },
  { name: "puck", desc: "Giọng nam trung sôi nổi, năng động, tươi vui" },
  { name: "fenrir", desc: "Giọng nam trung cổ điển, trầm bổng" },
  { name: "aoede", desc: "Giọng nữ cao thanh thoát, nhẹ nhàng, lưu loát" },
  { name: "charon", desc: "Giọng nam sâu lãng mạn, trung thực, mạch lạc" },
  { name: "zephyr", desc: "Giọng nữ trầm dịu dàng, ấm áp, sâu sắc" },
  { name: "alnilam", desc: "Giọng trung trầm, uy lực" },
  { name: "gacrux", desc: "Giọng nam mạnh mẽ, dứt khoát" },
  { name: "leda", desc: "Giọng nữ đĩnh đạc, chuyên nghiệp" },
  { name: "despina", desc: "Giọng nữ chín chắn, tin cậy" },

  // --- Giọng Tiếng Việt (Google Cloud TTS) ---
  { name: "vi-VN-Standard-A", desc: "Giọng nữ VN - Tiêu chuẩn (Giọng trẻ, rõ ràng)" },
  { name: "vi-VN-Standard-B", desc: "Giọng nam VN - Tiêu chuẩn (Giọng trầm ấm)" },
  { name: "vi-VN-Standard-C", desc: "Giọng nữ VN - Tiêu chuẩn (Giọng thanh nhẹ)" },
  { name: "vi-VN-Standard-D", desc: "Giọng nam VN - Tiêu chuẩn (Giọng đĩnh đạc)" },
  { name: "vi-VN-Wavenet-A", desc: "Giọng nữ VN - Wavenet (Biểu cảm tự nhiên)" },
  { name: "vi-VN-Wavenet-B", desc: "Giọng nam VN - Wavenet (Đọc truyện, tin tức)" },
  { name: "vi-VN-Wavenet-C", desc: "Giọng nữ VN - Wavenet (Kể chuyện, ghi âm)" },
  { name: "vi-VN-Wavenet-D", desc: "Giọng nam VN - Wavenet (Tâm tình, tâm lý)" },
  { name: "vi-VN-Neural2-A", desc: "Giọng nữ VN - Neural2 (Siêu thực tế, MC AI)" },
  { name: "vi-VN-Neural2-D", desc: "Giọng nam VN - Neural2 (Siêu thực tế, Voiceover)" },

  // --- Giọng Tiếng Anh Quốc Tế ---
  { name: "en-US-Journey-D", desc: "Giọng nam Mỹ - Journey (Cực kỳ chân thực, Podcaster)" },
  { name: "en-US-Journey-F", desc: "Giọng nữ Mỹ - Journey (Thuyết trình, Vlog)" },
  { name: "en-US-Journey-O", desc: "Giọng nữ Mỹ - Journey (Truyền cảm, tiểu thuyết)" },
  { name: "en-US-Neural2-A", desc: "Giọng nam Mỹ - Neural2 (Mạnh mẽ, hùng hồn)" },
  { name: "en-US-Neural2-C", desc: "Giọng nữ Mỹ - Neural2 (Sắc trẻ, năng động)" },
  { name: "en-GB-Neural2-A", desc: "Giọng nữ Anh Quốc - Neural2 (Quý tộc, thanh lịch)" },
  { name: "en-GB-Neural2-B", desc: "Giọng nam Anh Quốc - Neural2 (Tin tức, trang trọng)" },
  { name: "en-AU-Neural2-A", desc: "Giọng nữ Úc - Neural2 (Tự nhiên, tươi sáng)" },
  { name: "en-AU-Neural2-B", desc: "Giọng nam Úc - Neural2 (Phóng khoáng, năng lượng)" },

  // --- Ngôn ngữ phổ biến khác ---
  { name: "fr-FR-Neural2-A", desc: "Giọng nữ Pháp - Neural2 (Lãng mạn, thanh thoát)" },
  { name: "ja-JP-Neural2-B", desc: "Giọng nữ Nhật - Neural2 (Dễ thương, Anime)" },
  { name: "ja-JP-Neural2-C", desc: "Giọng nam Nhật - Neural2 (Mạnh mẽ, trầm ấm)" },
  { name: "ko-KR-Neural2-A", desc: "Giọng nữ Hàn - Neural2 (Truyền cảm, K-Drama)" },
  { name: "zh-CN-Neural2-A", desc: "Giọng nữ Trung - Neural2 (Rõ ràng, tin tức)" }
];

interface DialogueLine {
  id: string;
  speaker: string;
  voice: string;
  emotion?: string;
  text: string;
  url?: string;
}

interface TtsStudioProps {
  currentUser: any;
  setCurrentUser: React.Dispatch<React.SetStateAction<any>>;
  showError: (msg: string) => void;
  showToast: (msg: string) => void;
  onRefillClick: () => void;
  ttsText: string;
  setTtsText: React.Dispatch<React.SetStateAction<string>>;
  ttsVoice: string;
  setTtsVoice: React.Dispatch<React.SetStateAction<string>>;
  ttsSpeed: number;
  setTtsSpeed: React.Dispatch<React.SetStateAction<number>>;
  isGeneratingTts: boolean;
  setIsGeneratingTts: React.Dispatch<React.SetStateAction<boolean>>;
  generatedAudios: Array<{
    id: string;
    url: string;
    text: string;
    voice: string;
    speed: number;
    createdAt: string;
    isMultiSpeaker?: boolean;
    dialogueLines?: DialogueLine[];
  }>;
  setGeneratedAudios: React.Dispatch<React.SetStateAction<Array<any>>>;
  handleGenerateTts: () => Promise<void>;
}

export default function TtsStudio({
  currentUser,
  setCurrentUser,
  showError,
  showToast,
  onRefillClick,
  ttsText,
  setTtsText,
  ttsVoice,
  setTtsVoice,
  ttsSpeed,
  setTtsSpeed,
  isGeneratingTts,
  setIsGeneratingTts,
  generatedAudios,
  setGeneratedAudios,
  handleGenerateTts
}: TtsStudioProps) {
  // Mode selection: "single" or "multi"
  const [ttsMode, setTtsMode] = useState<"single" | "multi">("single");

  // Multi-speaker dialogue lines state
  const [dialogueLines, setDialogueLines] = useState<DialogueLine[]>([
    { id: "line_1", speaker: "Nhân vật A", voice: "kore", text: "Xin chào! Bạn có khỏe không?" },
    { id: "line_2", speaker: "Nhân vật B", voice: "aoede", text: "Tôi rất khỏe, cảm ơn bạn nhiều nhé!" }
  ]);

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState("");
  const [voiceFilter, setVoiceFilter] = useState("ALL");

  // Custom player active states
  const [playingAudioId, setPlayingAudioId] = useState<string | null>(null);
  const [activeAudioElement, setActiveAudioElement] = useState<HTMLAudioElement | null>(null);

  // Play dialogue manager states
  const [playingDialogueId, setPlayingDialogueId] = useState<string | null>(null);
  const [currentLineIndex, setCurrentLineIndex] = useState<number>(-1);

  // Add line to dialog
  const addDialogueLine = () => {
    const nextId = "line_" + Date.now();
    const availableSpeaker = dialogueLines.length % 2 === 0 ? "Nhân vật A" : "Nhân vật B";
    const availableVoice = dialogueLines.length % 2 === 0 ? "Kore" : "Aoede";
    setDialogueLines([
      ...dialogueLines,
      { id: nextId, speaker: availableSpeaker, voice: availableVoice, text: "" }
    ]);
  };

  // Delete line from dialog
  const deleteDialogueLine = (id: string) => {
    if (dialogueLines.length <= 1) {
      showError("⚠️ Cần duy trì ít nhất 1 dòng hội thoại.");
      return;
    }
    setDialogueLines(dialogueLines.filter(line => line.id !== id));
  };

  // Change line details
  const updateDialogueLine = (id: string, fields: Partial<DialogueLine>) => {
    setDialogueLines(dialogueLines.map(line => line.id === id ? { ...line, ...fields } : line));
  };

  // Dynamic calculation for credits
  const totalCostEstimate = useMemo(() => {
    if (ttsMode === "single") {
      return Math.max(1, ttsText.length);
    }
    return Math.max(1, dialogueLines.reduce((sum, line) => sum + (line.text || "").length, 0));
  }, [ttsMode, ttsText, dialogueLines]);

  // Handle single / multiline submit
  const handleTTSAction = async () => {
    if (isGeneratingTts) return;

    if (!currentUser) {
      showError("⚠️ Bạn chưa đăng nhập tài khoản đám mây.");
      return;
    }

    if (!currentUser.isAdmin && currentUser.credits < totalCostEstimate) {
      showError(`⚠️ Không đủ Credit! Bạn cần ${totalCostEstimate} Cr nhưng tài khoản chỉ có ${currentUser.credits} Cr.`);
      onRefillClick();
      return;
    }

    setIsGeneratingTts(true);

    try {
      if (ttsMode === "single") {
        await handleGenerateTts();
      } else {
        // Multi-speaker mode: Process sequentially
        // Check text fields
        for (let i = 0; i < dialogueLines.length; i++) {
          if (!dialogueLines[i].text.trim()) {
            throw new Error(`Lời thoại dòng ${i + 1} đang để trống!`);
          }
        }

        showToast(`⏳ Đang liên kết chế tác ${dialogueLines.length} phân đoạn thoại song song...`);

        // Synthesize all rows in parallel
        const synthesisPromises = dialogueLines.map(async (line, i) => {
          let finalUtterance = line.text;
          if (line.emotion && line.emotion.trim().length > 0) {
            finalUtterance = `[${line.emotion.trim()}] ${line.text}`;
          }

          const response = await fetch("/api/gemini/generate-tts", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              text: finalUtterance,
              voice: line.voice,
              speed: ttsSpeed
            })
          });

          if (!response.ok) {
            const errJson = await response.json();
            throw new Error(`Dòng ${i + 1} (${line.speaker}) lỗi: ${errJson.error || "Giao dịch lỗi"}`);
          }

          const result = await response.json();
          return {
            id: line.id,
            speaker: line.speaker,
            voice: line.voice,
            text: line.text,
            url: result.audioUrl
          };
        });

        const generatedDialogueList = await Promise.all(synthesisPromises);

        // Deduct credits
        if (!currentUser.isAdmin) {
          const userDocRef = doc(db, "app_users", currentUser.email.toLowerCase());
          const newCredits = Math.max(0, currentUser.credits - totalCostEstimate);
          await setDoc(userDocRef, { credits: newCredits }, { merge: true });
          setCurrentUser((prev: any) => prev ? { ...prev, credits: newCredits } : null);
        }

        // Add whole dialogue history entry
        const newDialogueHistory = {
          id: "dialogue_" + Date.now(),
          url: generatedDialogueList[0].url, // use primary
          text: `[Hội thoại] ${dialogueLines.length} dòng giữa các nhân vật: ` + dialogueLines.map(l => l.speaker).join(", "),
          voice: "Multi-speaker",
          speed: ttsSpeed,
          createdAt: new Date().toISOString(),
          isMultiSpeaker: true,
          dialogueLines: generatedDialogueList
        };

        setGeneratedAudios(prev => [newDialogueHistory, ...prev]);
        showToast("✓ Đã chế tác kịch bản hội thoại đa giọng nói hoàn tất!");
      }
    } catch (err: any) {
      console.error(err);
      showError("❌ Lỗi chuyển đổi giọng hội thoại: " + err.message);
    } finally {
      setIsGeneratingTts(false);
    }
  };

  // Custom Audio Controller Player
  const togglePlayAudio = (id: string, url: string) => {
    if (activeAudioElement && playingAudioId === id) {
      activeAudioElement.pause();
      setPlayingAudioId(null);
      return;
    }

    if (activeAudioElement) {
      activeAudioElement.pause();
    }

    const audio = new Audio(url);
    audio.onended = () => setPlayingAudioId(null);
    audio.play();

    setActiveAudioElement(audio);
    setPlayingAudioId(id);
  };

  // Custom Dialogue Playback Sequencer
  const playDialogueStream = (dialogueId: string, lines: DialogueLine[]) => {
    if (playingDialogueId === dialogueId) {
      // Pause sequence
      if (activeAudioElement) {
        activeAudioElement.pause();
      }
      setPlayingDialogueId(null);
      setCurrentLineIndex(-1);
      return;
    }

    if (activeAudioElement) {
      activeAudioElement.pause();
    }

    setPlayingDialogueId(dialogueId);
    let index = 0;
    setCurrentLineIndex(0);

    const playNextLine = () => {
      if (index >= lines.length) {
        setPlayingDialogueId(null);
        setCurrentLineIndex(-1);
        return;
      }

      setCurrentLineIndex(index);
      const audioUrl = (lines[index] as any).url;
      const audio = new Audio(audioUrl);
      audio.onended = () => {
        index++;
        playNextLine();
      };
      audio.play();
      setActiveAudioElement(audio);
    };

    playNextLine();
  };

  // Delete specific history
  const deleteAudioHistory = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setGeneratedAudios(generatedAudios.filter(aud => aud.id !== id));
    showToast("✓ Đã xóa bản ghi ghi âm khỏi thiết bị.");
  };

  // Clear all audio history
  const clearAllHistory = () => {
    if (window.confirm("Bạn có chắc chắn muốn xóa toàn bộ lịch sử thư viện giọng nói?")) {
      setGeneratedAudios([]);
      localStorage.removeItem("GEMINI_TTS_AUDIOS");
      showToast("✓ Đã dọn dẹp thư viện ghi âm cục bộ.");
    }
  };

  // Filtered voice history list (as requested: Search and filter)
  const [playingPreview, setPlayingPreview] = useState<string | null>(null);
  const audioPreviewRef = useRef<HTMLAudioElement | null>(null);

  const handlePreviewVoice = async (voiceName: string, e: React.MouseEvent) => {
    e.preventDefault();
    if (playingPreview === voiceName && audioPreviewRef.current) {
      audioPreviewRef.current.pause();
      setPlayingPreview(null);
      return;
    }

    setPlayingPreview(voiceName);
    showToast(`Đang tải giọng mẫu: ${voiceName}...`);
    try {
      const response = await fetch("/api/gemini/generate-tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: "Xin chào, đây là giọng đọc mẫu của tôi.",
          voice: voiceName,
          speed: 1.0
        })
      });

      if (!response.ok) {
        const result = await response.json().catch(() => ({}));
        throw new Error(result.error || "Lỗi tải giọng mẫu");
      }

      const result = await response.json();
      if (audioPreviewRef.current) {
        audioPreviewRef.current.pause();
      }
      
      const audio = new Audio(result.audioUrl);
      audioPreviewRef.current = audio;
      
      audio.onended = () => {
        setPlayingPreview(null);
      };
      
      await audio.play();
    } catch (err: any) {
      showError("❌ Không thể tải giọng mẫu: " + err.message);
      setPlayingPreview(null);
    }
  };

  const filteredAudios = useMemo(() => {
    return generatedAudios.filter(audio => {
      const matchSearch = 
        audio.text.toLowerCase().includes(searchQuery.toLowerCase()) ||
        audio.voice.toLowerCase().includes(searchQuery.toLowerCase()) ||
        audio.createdAt.includes(searchQuery);

      const matchVoice = voiceFilter === "ALL" || audio.voice === voiceFilter;

      return matchSearch && matchVoice;
    });
  }, [generatedAudios, searchQuery, voiceFilter]);

  return (
    <div className="w-full h-full flex flex-col bg-[#F3F2EE] text-[#141414] overflow-hidden select-none">
      {/* Dynamic Header Info Panel */}
      <div className="bg-[#FAF9F5] border-b-2 border-[#141414] px-6 py-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4 select-none shrink-0">
        <div className="flex items-center gap-3">
          <div className="bg-violet-600 text-white p-2 border-2 border-[#141414] shadow-[1px_1px_0px_#141414]">
            <Music className="w-6 h-6 animate-spin-slow" />
          </div>
          <div className="text-left">
            <h1 className="text-sm font-black uppercase tracking-wider font-sans">🎙️ TTS STUDIO</h1>
            <p className="text-[10px] font-mono font-bold text-violet-700 uppercase">
              Google Gemini TTS Engine v2.5 • Phân khúc âm thanh độc lập
            </p>
          </div>
        </div>

        {/* User Stats & Refill */}
        <div className="flex flex-wrap items-center gap-2">
          {currentUser && (
            <div className="flex items-center justify-between gap-3 bg-neutral-900 border border-neutral-800 p-3 rounded-2xl w-auto min-w-[200px] text-left shrink-0 animate-dropdown">
              <div className="flex flex-col gap-0.5">
                <span className="text-[9px] text-[#A3A3A3] font-bold tracking-wider uppercase">Số Dư Tín Dụng</span>
                <span className="text-sm font-black text-rose-400 font-sans tracking-tight">
                  {currentUser.isAdmin ? "Vô hạn (Admin)" : `${currentUser.credits.toLocaleString("vi-VN")} Cr`}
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
          )}
        </div>
      </div>

      {/* Main Content Pane */}
      <div className="flex-1 overflow-hidden grid grid-cols-1 lg:grid-cols-12 gap-0">
        
        {/* Left Side: Create / Input Panel */}
        <div className="lg:col-span-7 flex flex-col p-5 overflow-y-auto border-r-2 border-[#141414] h-full bg-white">
          {/* Work Mode Toggle (Single vs Multi Speaker) */}
          <div className="grid grid-cols-2 gap-2 p-1 bg-[#141414]/5 border-2 border-[#141414] mb-4 shrink-0">
            <button
              onClick={() => setTtsMode("single")}
              className={`py-1.5 text-xs font-bold uppercase transition flex items-center justify-center gap-1.5 rounded-none cursor-pointer ${
                ttsMode === "single"
                  ? "bg-[#141414] text-white"
                  : "bg-transparent text-[#141414] hover:bg-neutral-200"
              }`}
            >
              <User className="w-4 h-4" />
              <span>Văn Bản Đơn lẻ</span>
            </button>
            <button
              onClick={() => setTtsMode("multi")}
              className={`py-1.5 text-xs font-bold uppercase transition flex items-center justify-center gap-1.5 rounded-none cursor-pointer ${
                ttsMode === "multi"
                  ? "bg-[#141414] text-white"
                  : "bg-transparent text-[#141414] hover:bg-neutral-200"
              }`}
            >
              <AudioLines className="w-4 h-4" />
              <span>Hội thoại đa giọng nói</span>
            </button>
          </div>

          {ttsMode === "single" ? (
            /* Single Speaker Area */
            <div className="flex-grow flex flex-col gap-3.5 min-h-[220px]">
              <div className="flex flex-col text-left">
                <label className="text-[10px] font-bold uppercase font-mono tracking-wider text-neutral-600 mb-1">
                  Nhập văn bản cần đọc đơn (Không giới hạn ký tự):
                </label>
                <textarea
                  value={ttsText}
                  onChange={(e) => setTtsText(e.target.value)}
                  placeholder="Hãy nhập văn bản hoặc câu thoại bạn cần Google Gemini phục dựng giọng nói thực tế..."
                  className="w-full flex-grow p-3 text-xs border-2 border-[#141414] h-[220px] lg:h-[320px] resize-none focus:outline-none focus:bg-violet-50/10 placeholder-neutral-400 font-sans font-medium text-[#141414]"
                />
                <div className="flex justify-between text-[10px] font-mono text-neutral-500 font-bold mt-1">
                  <span>Số ký tự: {ttsText.length.toLocaleString("vi-VN")} ký tự</span>
                  <span>Phí: {Math.max(1, ttsText.length).toLocaleString("vi-VN")} Cr</span>
                </div>
              </div>
            </div>
          ) : (
            /* Multi-Speaker Area */
            <div className="flex-grow flex flex-col gap-3.5 min-h-[300px]">
              <div className="flex items-center justify-between">
                <span className="text-[10.5px] font-black uppercase text-neutral-600">
                  Kịch bản hội thoại đa giọng nói ({dialogueLines.length})
                </span>
                <button
                  onClick={addDialogueLine}
                  className="bg-emerald-500 text-white border-2 border-[#141414] px-2.5 py-1 text-[10px] font-black uppercase hover:bg-emerald-600 transition flex items-center gap-1 shadow-[2px_2px_0px_#141414] active:translate-y-[1px]"
                >
                  <Plus className="w-3.5 h-3.5" /> Thêm lời thoại
                </button>
              </div>

              {/* Speaker Interactive Rows */}
              <div className="flex-grow overflow-y-auto max-h-[350px] lg:max-h-[480px] border-2 border-[#141414] bg-[#FAF9F5] p-3 flex flex-col gap-3">
                {dialogueLines.map((line, idx) => (
                  <div 
                    key={line.id} 
                    className="border-2 border-[#141414] bg-white p-2.5 shadow-[2px_2px_0px_#141414] flex flex-col gap-2 relative text-left"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                      <div className="flex items-center gap-2">
                        <span className="bg-[#141414] text-white font-mono text-[9.5px] font-black px-1.5 py-0.5">
                          #{idx + 1}
                        </span>
                        
                        {/* Speaker visual tag */}
                        <input
                          type="text"
                          value={line.speaker}
                          onChange={(e) => updateDialogueLine(line.id, { speaker: e.target.value })}
                          className="border border-[#141414] px-1 text-[10.5px] font-black text-[#141414] w-[90px] focus:outline-none"
                          placeholder="Tên Speaker"
                        />

                        {/* Speaker Voice selector */}
                        <div className="flex border border-[#141414] rounded-none">
                          <select
                            value={line.voice}
                            onChange={(e) => updateDialogueLine(line.id, { voice: e.target.value })}
                            className="text-[10px] p-0.5 rounded-none font-mono font-bold focus:outline-none border-none bg-transparent"
                          >
                            {PREBUILT_VOICES.map(v => (
                              <option key={v.name} value={v.name}>{v.name}</option>
                            ))}
                          </select>
                          <button 
                            onClick={(e) => handlePreviewVoice(line.voice, e)}
                            className="bg-violet-100 hover:bg-violet-200 text-[#141414] px-1.5 transition border-l border-[#141414] flex items-center justify-center"
                            title="Nghe giọng này"
                          >
                            {playingPreview === line.voice ? <Pause className="w-3 h-3" /> : <Play className="w-3 h-3" />}
                          </button>
                        </div>
                      </div>

                      {/* Delete Action button */}
                      <button
                        onClick={() => deleteDialogueLine(line.id)}
                        className="p-1 hover:text-red-600 transition rounded-none hover:bg-red-50 text-neutral-500"
                        title="Xóa dòng thoại"
                      >
                        <Trash className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Dialogue Line Text */}
                    <div className="flex gap-2 w-full mt-1">
                      <input
                        type="text"
                        value={line.emotion || ""}
                        onChange={(e) => updateDialogueLine(line.id, { emotion: e.target.value })}
                        placeholder="Cảm xúc..."
                        className="w-[100px] text-xs p-1.5 border border-[#141414] focus:outline-none placeholder-neutral-400 font-sans"
                      />
                      <textarea
                        value={line.text}
                        onChange={(e) => updateDialogueLine(line.id, { text: e.target.value })}
                        placeholder="Nhập nội dung thoại..."
                        className="flex-grow text-xs p-1.5 border border-[#141414] h-[45px] resize-none focus:outline-none placeholder-neutral-400 font-sans"
                      />
                    </div>
                  </div>
                ))}
              </div>

              <div className="text-[10px] font-mono text-neutral-500 font-bold flex justify-between">
                <span>Ước lượng hội thoại: {dialogueLines.length} phân đoạn thoại (~{dialogueLines.reduce((sum, line) => sum + (line.text || "").length, 0).toLocaleString("vi-VN")} ký tự)</span>
                <span>Phí ước tính: {Math.max(1, dialogueLines.reduce((sum, line) => sum + (line.text || "").length, 0)).toLocaleString("vi-VN")} Cr</span>
              </div>
            </div>
          )}

          {/* Configuration Parameters Cards */}
          <div className="border-2 border-[#141414] bg-[#FAF9F5] p-3.5 shadow-[3px_3px_0px_#141414] flex flex-col gap-3.5 mt-4 select-none">
            <div className="flex items-center justify-between border-b pb-2">
              <span className="text-[11px] font-black uppercase text-[#141414]">THÔNG SỐ GIỌNG ĐỌC MẶC ĐỊNH</span>
              <Volume2 className="w-4 h-4 text-violet-600" />
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-left">
              {/* Default voice */}
              {ttsMode === "single" && (
                <div className="flex flex-col gap-1">
                  <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Giọng đọc Gemini chính:</label>
                  <div className="flex gap-2 w-full">
                    <select
                      value={ttsVoice}
                      onChange={(e) => setTtsVoice(e.target.value)}
                      className="flex-grow bg-white border-2 border-[#141414] text-xs p-1.5 rounded-none font-mono font-bold focus:outline-none text-[#141414]"
                    >
                      {PREBUILT_VOICES.map((v) => (
                        <option key={v.name} value={v.name}>{v.name} ({v.desc})</option>
                      ))}
                    </select>
                    <button 
                      onClick={(e) => handlePreviewVoice(ttsVoice, e)}
                      className="flex-shrink-0 bg-violet-100 hover:bg-violet-200 border-2 border-[#141414] text-[#141414] px-2 py-1 text-[10px] font-bold uppercase rounded-none transition flex items-center justify-center min-w-[80px]"
                    >
                      {playingPreview === ttsVoice ? (
                        <><Pause className="w-3.5 h-3.5 inline-block mr-1"/> Dừng</>
                      ) : (
                        <><Play className="w-3.5 h-3.5 inline-block mr-1"/> Nghe thử</>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Pitch/Speed */}
              <div className="flex flex-col gap-1">
                <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">
                  Tốc độ phát giọng ({ttsSpeed}x):
                </label>
                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min="0.5"
                    max="2.0"
                    step="0.1"
                    value={ttsSpeed}
                    onChange={(e) => setTtsSpeed(parseFloat(e.target.value))}
                    className="flex-grow accent-violet-600 h-1 bg-neutral-300 rounded cursor-pointer"
                  />
                  <span className="text-[10px] font-mono font-bold bg-[#141414] text-white px-2 py-0.5">
                    {ttsSpeed === 1.0 ? "Gốc" : ttsSpeed > 1.0 ? "Nhanh" : "Chậm"}
                  </span>
                </div>
              </div>
            </div>

            {/* Voice explanation */}
            {ttsMode === "single" && (
              <div className="bg-violet-50 p-2.5 border border-violet-200 text-[10px] text-violet-900 leading-normal font-medium flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-violet-600 shrink-0 mt-0.5" />
                <span>
                  <b>Lưu ý giọng nói:</b> Mỗi lần tạo âm thanh sẽ sử dụng hệ siêu cấu trúc Google để dịch tả, đảm bảo phát âm tự nhiên, tối ưu ngữ điệu tiếng Việt và quốc tế.
                </span>
              </div>
            )}

            {/* Credit Info Box inside Config */}
            <div className="bg-[#141414] text-[#E4E3E0] border-2 border-[#141414] p-3.5 shadow-[3px_3px_0px_#141414] flex flex-col gap-1.5 mt-2 text-left">
              <div className="flex justify-between items-center text-[11px] font-black uppercase tracking-wider">
                <span>Chi phí ước tính:</span>
                <span className="text-amber-400 font-mono text-xs font-black">
                  {totalCostEstimate.toLocaleString("vi-VN")} Cr
                </span>
              </div>
              <p className="text-[10px] text-neutral-400 leading-normal font-medium">
                {ttsMode === "single"
                  ? `* Phí giọng nói: ${Math.max(1, ttsText.length).toLocaleString("vi-VN")} Cr (tính bằng số ký tự của nội dung tải lên)`
                  : `* Phí kịch bản hội thoại: ${Math.max(1, dialogueLines.reduce((sum, line) => sum + (line.text || "").length, 0)).toLocaleString("vi-VN")} Cr (tính bằng tổng số ký tự của tất cả các dòng thoại)`}
              </p>
            </div>
          </div>

          {/* Main Action Button */}
          <button
            onClick={handleTTSAction}
            disabled={isGeneratingTts || (ttsMode === "single" && !ttsText.trim())}
            className={`w-full py-3.5 border-2 border-[#141414] text-xs font-black uppercase tracking-widest mt-4 transition-all duration-150 flex items-center justify-center gap-2 cursor-pointer shadow-[3px_3px_0px_#141414] h-12 active:translate-y-[1.5px] active:shadow-[1px_1px_0px_#141414] ${
              isGeneratingTts
                ? "bg-[#141414]/10 text-[#141414] cursor-wait"
                : "bg-violet-600 text-white hover:bg-violet-700"
            }`}
          >
            {isGeneratingTts ? (
              <>
                <svg className="animate-spin h-4 w-4 text-current" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
                <span>Đang kết xuất âm thanh...</span>
              </>
            ) : (
              <>
                <Sparkles className="w-4 h-4 animate-pulse" />
                <span>Sinh Giọng Nói ({totalCostEstimate} Cr)</span>
              </>
            )}
          </button>
        </div>

        {/* Right Side: Library/History panel */}
        <div className="lg:col-span-5 flex flex-col p-5 bg-[#FAF9F5] h-full overflow-hidden select-none">
          <div className="flex items-center justify-between pb-3 border-b-2 border-[#141414] shrink-0 select-none">
            <div className="flex items-center gap-2">
              <History className="w-4.5 h-4.5 text-violet-700" />
              <span className="text-xs font-black uppercase tracking-wider text-[#141414]">
                THƯ VIỆN GHI ÂM ({filteredAudios.length})
              </span>
            </div>

            {generatedAudios.length > 0 && (
              <button
                onClick={clearAllHistory}
                className="text-[9.5px] font-bold uppercase text-red-600 hover:underline cursor-pointer"
              >
                Xóa tất cả
              </button>
            )}
          </div>

          {/* SEARCH & FILTER BAR AS REQUIRED */}
          <div className="flex flex-col sm:flex-row gap-2 mt-3 mb-3 shrink-0">
            <div className="relative flex-grow">
              <input
                type="text"
                placeholder="Tìm kiến giọng nói, văn bản..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-8 pr-2.5 py-1.5 text-xs bg-white border-2 border-[#141414] rounded-none focus:outline-none placeholder-neutral-400 font-medium"
              />
              <Search className="w-3.5 h-3.5 absolute left-2.5 top-2.5 text-neutral-500" />
            </div>

            <select
              value={voiceFilter}
              onChange={(e) => setVoiceFilter(e.target.value)}
              className="px-2.5 py-1.5 text-xs bg-white border-2 border-[#141414] rounded-none font-mono font-bold text-[#141414] focus:outline-none min-w-[120px]"
            >
              <option value="ALL">Tất cả giọng</option>
              {PREBUILT_VOICES.map(v => (
                <option key={v.name} value={v.name}>{v.name}</option>
              ))}
              <option value="Multi-speaker">Hội thoại</option>
            </select>
          </div>

          {/* Library List representation */}
          <div className="flex-grow overflow-y-auto pr-1 flex flex-col gap-3">
            {filteredAudios.length === 0 ? (
              <div className="flex-1 flex flex-col items-center justify-center p-6 border-2 border-dashed border-neutral-300 bg-white text-center rounded-none select-none min-h-[220px]">
                <AudioLines className="w-10 h-10 text-neutral-300 animate-pulse mb-2" />
                <span className="text-[11px] font-mono font-bold text-neutral-400 uppercase">
                  Thư mục trống
                </span>
                <p className="text-[10px] text-neutral-400 mt-1 max-w-[200px] leading-normal font-medium">
                  Chưa có bản ghi âm giọng nói nào được phục chế hoặc khớp điều khoản tìm kiếm.
                </p>
              </div>
            ) : (
              filteredAudios.map((audio) => {
                const isPlaying = playingAudioId === audio.id;
                const isDialoguePlaying = playingDialogueId === audio.id;

                return (
                  <div 
                    key={audio.id}
                    className={`border-2 border-[#141414] bg-white p-3.5 shadow-[2px_2px_0px_#141414] flex flex-col gap-2.5 relative text-left transition hover:translate-y-[-0.5px] ${
                      isPlaying || isDialoguePlaying ? "border-violet-600 bg-violet-50/5" : ""
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="text-left">
                        <div className="flex items-center gap-1.5">
                          <span className="bg-violet-100 text-violet-800 text-[9px] font-mono font-black px-1.5 py-0.5 uppercase">
                            Giọng: {audio.voice}
                          </span>
                          <span className="bg-neutral-100 text-neutral-700 text-[9px] font-mono font-black px-1.5 py-0.5 uppercase">
                            {audio.speed}x
                          </span>
                          {audio.isMultiSpeaker && (
                            <span className="bg-emerald-100 text-emerald-800 text-[9px] font-mono font-black px-1.5 py-0.5 uppercase animate-pulse">
                              Hội thoại đa giọng
                            </span>
                          )}
                        </div>

                        <p className="text-[10px] font-mono font-bold text-neutral-600 mt-1 uppercase flex items-center gap-1 leading-none select-none">
                          <Clock className="w-3 h-3 shrink-0" />
                          {new Date(audio.createdAt).toLocaleString("vi-VN")}
                        </p>
                      </div>

                      {/* Deletion button */}
                      <button
                        onClick={(e) => deleteAudioHistory(audio.id, e)}
                        className="text-neutral-400 hover:text-red-500 transition p-1"
                        title="Xóa âm thanh"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {/* Multiline speaker visual dialogues or simple text display */}
                    {audio.isMultiSpeaker && audio.dialogueLines ? (
                      <div className="bg-[#FAF9F5] p-2 border border-[#141414] rounded-none flex flex-col gap-2 max-h-[160px] overflow-y-auto">
                        {audio.dialogueLines.map((line, idx) => {
                          const isActiveSpeech = isDialoguePlaying && currentLineIndex === idx;
                          return (
                            <div 
                              key={line.id} 
                              className={`text-[10.5px] font-medium leading-relaxed p-1 rounded transition border ${
                                isActiveSpeech 
                                  ? "bg-violet-600 text-white border-violet-800 font-bold" 
                                  : "bg-white text-neutral-800 border-neutral-200"
                              }`}
                            >
                              <b className="font-bold">{line.speaker} ({line.voice})</b>: {line.text}
                            </div>
                          );
                        })}
                      </div>
                    ) : (
                      <p className="text-[11px] text-[#141414] leading-relaxed font-medium bg-neutral-50 px-2 py-1.5 border border-neutral-200">
                        {audio.text}
                      </p>
                    )}

                    {/* Integrated audio controllers / Custom player */}
                    <div className="flex items-center gap-2 mt-1 shrink-0 select-none">
                      {audio.isMultiSpeaker && audio.dialogueLines ? (
                        /* Multi-speaker playback manager */
                        <button
                          onClick={() => playDialogueStream(audio.id, audio.dialogueLines || [])}
                          className="flex-grow bg-violet-600 hover:bg-violet-700 text-white border-2 border-[#141414] py-1 px-3 text-[10.5px] font-black uppercase flex items-center justify-center gap-1 rounded-none shadow-[1.5px_1.5px_0px_#141414] active:translate-y-[0.5px] cursor-pointer"
                        >
                          {isDialoguePlaying ? (
                            <>
                              <Pause className="w-3.5 h-3.5 fill-current" />
                              <span>Ngưng Hội thoại</span>
                            </>
                          ) : (
                            <>
                              <Play className="w-3.5 h-3.5 fill-current" />
                              <span>Phát kịch bản liên tục</span>
                            </>
                          )}
                        </button>
                      ) : (
                        /* Single speaker playback manager */
                        <button
                          onClick={() => togglePlayAudio(audio.id, audio.url)}
                          className="flex-grow bg-violet-600 hover:bg-violet-700 text-white border-2 border-[#141414] py-1 px-3 text-[10.5px] font-black uppercase flex items-center justify-center gap-1 rounded-none shadow-[1.5px_1.5px_0px_#141414] active:translate-y-[0.5px] cursor-pointer"
                        >
                          {isPlaying ? (
                            <Pause className="w-3.5 h-3.5 fill-current" />
                          ) : (
                            <Play className="w-3.5 h-3.5 fill-current" />
                          )}
                          <span>{isPlaying ? "Tạm dừng" : "Nghe Thử"}</span>
                        </button>
                      )}

                      {/* Download link button */}
                      <a
                        href={audio.url}
                        download={`gemini_tts_${audio.createdAt.replace(/:/g, "-")}.wav`}
                        title="Tải về file WAV"
                        className="bg-white hover:bg-neutral-100 text-[#141414] border-2 border-[#141414] p-1.5 shadow-[1.5px_1.5px_0px_#141414] active:translate-y-[0.5px] flex items-center justify-center cursor-pointer"
                      >
                        <Download className="w-4 h-4" />
                      </a>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

      </div>
    </div>
  );
}
