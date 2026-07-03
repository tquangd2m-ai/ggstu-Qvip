import React, { useState, useEffect, useRef } from "react";
import Markdown from "react-markdown";
import { 
  Bot, 
  Sparkles, 
  Play, 
  Pause, 
  RotateCcw, 
  FileText, 
  CheckCircle2, 
  XCircle, 
  ArrowUp, 
  ArrowDown, 
  Trash2, 
  Plus, 
  Edit3, 
  Save, 
  ExternalLink, 
  Loader2, 
  Check, 
  HelpCircle,
  X,
  PlusCircle,
  FileCheck2,
  ChevronRight,
  ChevronDown,
  LogOut,
  User,
  Users,
  AlertTriangle,
  Layers,
  Send,
  Copy,
  Upload,
  MessageSquare,
  Download,
  FileDown,
  Settings2,
  Lock,
  Bell,
  Clock,
  History,
  Calendar,
  LayoutGrid,
  Image,
  Video,
  Music,
  Cpu,
  KeyRound
} from "lucide-react";
import { PRESETS } from "./presets";
import { PromptStep, Preset, OAuthTokens, UserProfile, safeStorage } from "./types";
const localStorage = safeStorage;
import { 
  db, 
  handleFirestoreError, 
  OperationType,
  isFirestoreReady
} from "./firebase";
import { 
  doc, 
  getDoc, 
  setDoc, 
  getDocs, 
  collection, 
  deleteDoc, 
  serverTimestamp,
  query,
  where,
  onSnapshot
} from "firebase/firestore";
import BulkGenerator from "./components/BulkGenerator";
import BulkGenerator3 from "./components/BulkGenerator3";
import Flow4 from "./components/Flow4";
import VipWorkspace from "./components/VipWorkspace";
import TtsStudio from "./components/TtsStudio";

import SrtTranslator from "./components/SrtTranslator";

interface CustomUser {
  email: string;
  isAdmin: boolean;
  credits: number;
}

export default function App() {
  // Custom Database Authentication and Credit States
  const [currentUser, setCurrentUser] = useState<CustomUser | null>(null);
  const [authEmail, setAuthEmail] = useState<string>("");
  const [authPassword, setAuthPassword] = useState<string>("");
  const [isSignUpMode, setIsSignUpMode] = useState<boolean>(false);
  const [isAuthLoading, setIsAuthLoading] = useState<boolean>(true);
  const [isAuthActionLoading, setIsAuthActionLoading] = useState<boolean>(false);
  const [panelAccountExpanded, setPanelAccountExpanded] = useState<boolean>(true);
  const [isSyncingFromCloud, setIsSyncingFromCloud] = useState<boolean>(false);

  // Admin credit grant states
  const [adminTargetEmail, setAdminTargetEmail] = useState<string>("");
  const [adminCreditAmount, setAdminCreditAmount] = useState<string>("");
  const [isAdminActionLoading, setIsAdminActionLoading] = useState<boolean>(false);

  // Admin credit request listening state
  const [refillRequests, setRefillRequests] = useState<Array<{
    id: string;
    email: string;
    amount: number;
    message: string;
    status: "pending" | "approved" | "rejected";
    createdAt: string;
  }>>([]);
  const [actioningRequestId, setActioningRequestId] = useState<string | null>(null);
  const [adminUsers, setAdminUsers] = useState<any[]>([]);
  const [editingUserPw, setEditingUserPw] = useState<Record<string, string>>({});
  const [addingUserCredits, setAddingUserCredits] = useState<Record<string, string>>({});
  const [adminUserSearch, setAdminUserSearch] = useState<string>("");
  const [dailyRegisterLimit, setDailyRegisterLimit] = useState<number | "">("");
  const [expandedUserActions, setExpandedUserActions] = useState<Record<string, boolean>>({});

  // All refill history state for both normal users and admin
  const [refillHistory, setRefillHistory] = useState<Array<{
    id: string;
    email: string;
    amount: number;
    message: string;
    status: "pending" | "approved" | "rejected";
    createdAt: string;
    adminComment?: string;
  }>>([]);
  const [showHistorySection, setShowHistorySection] = useState<boolean>(false);
  const [historySearchQuery, setHistorySearchQuery] = useState<string>("");

   // Refill request modal states
  const [showRefillModal, setShowRefillModal] = useState<boolean>(false);
  const [refillRequestAmount, setRefillRequestAmount] = useState<string>("");
  const [refillRequestMsg, setRefillRequestMsg] = useState<string>("");
  const [isRefillRequestLoading, setIsRefillRequestLoading] = useState<boolean>(false);

  // Giao diện tổng: "account", "content", "flow", "flow3test", "flow4", "tts", "vip", "srt"
  const [mainNavigationTab, setMainNavigationTab] = useState<"account" | "content" | "flow" | "flow3test" | "flow4" | "tts" | "vip" | "srt">("account");
  const [flowMode, setFlowMode] = useState<"image" | "video">("image");

  // TTS Studio State
  const [ttsText, setTtsText] = useState<string>("");
  const [ttsVoice, setTtsVoice] = useState<string>("kore");
  const [ttsSpeed, setTtsSpeed] = useState<number>(1.0);
  const [isGeneratingTts, setIsGeneratingTts] = useState<boolean>(false);
  const [generatedAudios, setGeneratedAudios] = useState<Array<{
    id: string;
    url: string;
    text: string;
    voice: string;
    speed: number;
    createdAt: string;
  }>>(() => {
    try {
      const saved = localStorage.getItem("GEMINI_TTS_AUDIOS");
      return saved ? JSON.parse(saved) : [];
    } catch (_) { return []; }
  });

  // Google Flow: Sinh ảnh (Image generation)
  const [imagePrompt, setImagePrompt] = useState<string>("");
  const [imageModel, setImageModel] = useState<string>("gemini-3.1-flash-image"); // default style image gen model
  const [imageAspectRatio, setImageAspectRatio] = useState<string>("1:1");
  const [imageStyle, setImageStyle] = useState<string>("realistic");
  const [imageNegativePrompt, setImageNegativePrompt] = useState<string>("");
  const [isGeneratingImage, setIsGeneratingImage] = useState<boolean>(false);
  const [generatedImages, setGeneratedImages] = useState<Array<{
    id: string;
    url: string;
    prompt: string;
    model: string;
    aspectRatio: string;
    style: string;
    createdAt: string;
  }>>(() => {
    try {
      const saved = localStorage.getItem("GOOGLE_FLOW_IMGS");
      return saved ? JSON.parse(saved) : [];
    } catch (_) { return []; }
  });

  // Google Flow: Sinh video (Video generation)
  const [videoPrompt, setVideoPrompt] = useState<string>("");
  const [videoModel, setVideoModel] = useState<string>("veo-3.1-fast-generate-preview");
  const [videoAspectRatio, setVideoAspectRatio] = useState<string>("16:9");
  const [videoMotion, setVideoMotion] = useState<string>("medium");
  const [videoCamera, setVideoCamera] = useState<string>("none");
  const [isGeneratingVideo, setIsGeneratingVideo] = useState<boolean>(false);
  const [videoProgress, setVideoProgress] = useState<number>(0);
  const [videoStatusMsg, setVideoStatusMsg] = useState<string>("");
  const [generatedVideos, setGeneratedVideos] = useState<Array<{
    id: string;
    url: string;
    prompt: string;
    model: string;
    aspectRatio: string;
    createdAt: string;
  }>>(() => {
    try {
      const saved = localStorage.getItem("GOOGLE_FLOW_VIDEOS");
      return saved ? JSON.parse(saved) : [];
    } catch (_) { return []; }
  });


  // Authentication State
  const [tokens, setTokens] = useState<OAuthTokens | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  
  // Export and File Save State
  const [exportFileName, setExportFileName] = useState<string>("Bao_Cao_AI_Pipeline");
  const [exportFileType, setExportFileType] = useState<string>("md"); // md or txt

  // Google Doc Sync States
  const [googleDocTitle, setGoogleDocTitle] = useState<string>("Báo cáo AI Pipeline - " + new Date().toLocaleDateString("vi-VN"));
  const [isSyncingGoogleDoc, setIsSyncingGoogleDoc] = useState<boolean>(false);
  const [syncedDocUrl, setSyncedDocUrl] = useState<string | null>(null);

  // Google Contacts States
  const [contacts, setContacts] = useState<Array<{ name: string; email: string; phone: string }>>([]);
  const [isLoadingContacts, setIsLoadingContacts] = useState<boolean>(false);
  const [showContactsModal, setShowContactsModal] = useState<boolean>(false);

  // Prompts & Presets State
  const [presets, setPresets] = useState<Preset[]>(() => {
    const savedPresets = localStorage.getItem("GEMINI_SEQ_USER_PRESETS");
    if (savedPresets) {
      try {
        const parsed = JSON.parse(savedPresets);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      } catch (_) {}
    }
    return PRESETS;
  });
  
  const [activePresetId, setActivePresetId] = useState<string>(() => {
    return localStorage.getItem("GEMINI_SEQ_PRESET_ID") || PRESETS[0].id;
  });
  
  const [steps, setSteps] = useState<PromptStep[]>(() => {
    const saved = localStorage.getItem("GEMINI_SEQ_STEPS");
    if (saved) {
      try { return JSON.parse(saved); } catch (e) { /* use default */ }
    }
    const savedPresets = localStorage.getItem("GEMINI_SEQ_USER_PRESETS");
    if (savedPresets) {
      try {
        const parsed = JSON.parse(savedPresets);
        if (Array.isArray(parsed) && parsed.length > 0) {
          return JSON.parse(JSON.stringify(parsed[0].steps));
        }
      } catch (_) {}
    }
    return JSON.parse(JSON.stringify(PRESETS[0].steps));
  });

  // Custom User Presets forms
  const [presetName, setPresetName] = useState("");
  const [presetDesc, setPresetDesc] = useState("");
  const [showSavePresetForm, setShowSavePresetForm] = useState(false);

  // Drag and drop inputs
  const [isDragging, setIsDragging] = useState(false);

  // Clipboard copies
  const [copiedStepId, setCopiedStepId] = useState<string | null>(null);

  // Editor modal or inline states
  const [editingStepId, setEditingStepId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState("");
  const [editPrompt, setEditPrompt] = useState("");
  const [editingChatStepId, setEditingChatStepId] = useState<string | null>(null);
  const [editingPromptText, setEditingPromptText] = useState("");
  const [editingFreeMsgId, setEditingFreeMsgId] = useState<string | null>(null);
  const [editingFreeMsgText, setEditingFreeMsgText] = useState("");
  const [showClearFreeChatConfirm, setShowClearFreeChatConfirm] = useState(false);

  const [newStepTitle, setNewStepTitle] = useState("");
  const [newStepPrompt, setNewStepPrompt] = useState("");
  const [showAddForm, setShowAddForm] = useState(false);
  const [showSetupStepsDropdown, setShowSetupStepsDropdown] = useState(false);
  const [workspaceLayout, setWorkspaceLayout] = useState<"default" | "left" | "middle" | "right">("default");
  
  // Custom states for Password Changing workflow
  const [showChangePassword, setShowChangePassword] = useState(false);
  const [forgotPasswordResult, setForgotPasswordResult] = useState<string | null>(null);
  const [oldPasswordValue, setOldPasswordValue] = useState("");
  const [newPasswordValue, setNewPasswordValue] = useState("");
  const [confirmNewPasswordValue, setConfirmNewPasswordValue] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);
  
  // Drag-to-resize columns state (Vietnamese request: co giãn bằng trỏ chuột kéo)
  const [leftWidth, setLeftWidth] = useState<number>(() => {
    const saved = localStorage.getItem("FLOW_LAYOUT_LEFT_WIDTH");
    return saved ? parseInt(saved, 10) : 340;
  });
  const [rightWidth, setRightWidth] = useState<number>(() => {
    const saved = localStorage.getItem("FLOW_LAYOUT_RIGHT_WIDTH");
    return saved ? parseInt(saved, 10) : 480;
  });

  const isResizingLeft = useRef(false);
  const isResizingRight = useRef(false);

  // Workspace Chat input/generating states (Vietnamese request: chế độ hội thoại, cho phép tiếp tục nhắn)
  const [workspaceChatInput, setWorkspaceChatInput] = useState("");
  const [isWorkspaceChatGenerating, setIsWorkspaceChatGenerating] = useState(false);

  // App Configuration
  const [initialInput, setInitialInput] = useState<string>(() => {
    return localStorage.getItem("GEMINI_SEQ_INPUT") || "Lập chiến lược bán hàng thương mại điện tử đa kênh đột phá cho doanh nghiệp thời trang nội địa năm 2026. Chú trọng Gen Z và cá nhân hóa trải nghiệm người dùng.";
  });
  const [selectedModel, setSelectedModel] = useState<string>(() => {
    return localStorage.getItem("GEMINI_SEQ_MODEL") || "gemini-3.5-flash";
  });
  const [executionMode, setExecutionMode] = useState<"auto" | "step">("auto");

  // Sidebar Expand/Collapse States for Left Column cards
  const [panelInputExpanded, setPanelInputExpanded] = useState<boolean>(true);
  const [panelExportExpanded, setPanelExportExpanded] = useState<boolean>(false);
  const [panelSettingsExpanded, setPanelSettingsExpanded] = useState<boolean>(false);
  const [panelPresetsExpanded, setPanelPresetsExpanded] = useState<boolean>(false);
  const [panelChatModeExpanded, setPanelChatModeExpanded] = useState<boolean>(true);

  // Chat Tabs & Free Chat History States
  const [activeChatTab, setActiveChatTab] = useState<"workspace" | "free">(() => {
    return (localStorage.getItem("GEMINI_ACTIVE_CHAT_TAB") as "workspace" | "free") || "workspace";
  });

  const [freeChatHistory, setFreeChatHistory] = useState<Array<{ id: string; role: "user" | "model"; text: string; timestamp: number; images?: string[]; videos?: string[] }>>(() => {
    const saved = localStorage.getItem("GEMINI_FREE_CHAT_HISTORY");
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch (e) {
        // use default below
      }
    }
    return [
      {
        id: "msg-welcome",
        role: "model",
        text: "Xin chào! Tôi là trợ lý ảo Gemini. Bạn có thể trò chuyện tự do ở đây ngoài kịch bản từng bước thông thường. Tôi sẽ nhớ lịch sử trò chuyện của chúng ta trong phiên làm việc này!",
        timestamp: Date.now()
      }
    ];
  });
  const [freeChatInput, setFreeChatInput] = useState<string>("");
  const [isFreeChatGenerating, setIsFreeChatGenerating] = useState<boolean>(false);

  // Sync tab and free chat choices to localStorage/cloud
  useEffect(() => {
    localStorage.setItem("GEMINI_ACTIVE_CHAT_TAB", activeChatTab);
  }, [activeChatTab]);

  useEffect(() => {
    if (currentUser) {
      saveUserDataToCloud(currentUser.email, { freeChatHistory });
    } else {
      localStorage.setItem("GEMINI_FREE_CHAT_HISTORY", JSON.stringify(freeChatHistory));
    }
  }, [freeChatHistory, currentUser]);

  // Keep free chat scrolled to bottom
  useEffect(() => {
    const chatEl = document.getElementById("free-chat-messages");
    if (chatEl) {
      chatEl.scrollTop = chatEl.scrollHeight;
    }
  }, [freeChatHistory, isFreeChatGenerating]);

  // Workflow Execution Engine State
  const [currentRunningIndex, setCurrentRunningIndex] = useState<number | null>(null);
  const [isPaused, setIsPaused] = useState(false);
  const [expandedStepId, setExpandedStepId] = useState<string | null>(null);
  
  // App UI feedback list
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [selectedStepIdForView, setSelectedStepIdForView] = useState<string | null>(null);
  const [banMessageText, setBanMessageText] = useState<string | null>(null);
  const [userEmailToConfirmDelete, setUserEmailToConfirmDelete] = useState<string | null>(null);

  const runningIndexRef = useRef<number | null>(null);
  const stepsRef = useRef<PromptStep[]>([]);
  const isPausedRef = useRef<boolean>(false);
  const abortControllerRef = useRef<AbortController | null>(null);

  // Sync references to prevent closure stale values in asynchronous execution callbacks
  useEffect(() => {
    runningIndexRef.current = currentRunningIndex;
  }, [currentRunningIndex]);

  // Global debounce for cloud sync to prevent Firebase Quota Exceeded (Resource Exhausted)
  const syncBufferRef = useRef<Record<string, any>>({});
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const saveUserDataToCloud = async (
    email: string,
    updatedFields: {
      initialInput?: string;
      selectedModel?: string;
      steps?: PromptStep[];
      presets?: Preset[];
      credits?: number;
      freeChatHistory?: Array<{ id: string; role: "user" | "model"; text: string; timestamp: number; images?: string[]; videos?: string[] }>;
    }
  ) => {
    // Accumulate changes in buffer
    if (updatedFields.initialInput !== undefined) syncBufferRef.current.initialInput = updatedFields.initialInput;
    if (updatedFields.selectedModel !== undefined) syncBufferRef.current.selectedModel = updatedFields.selectedModel;
    if (updatedFields.steps !== undefined) syncBufferRef.current.stepsJson = JSON.stringify(updatedFields.steps);
    if (updatedFields.presets !== undefined) syncBufferRef.current.presetsJson = JSON.stringify(updatedFields.presets);
    if (updatedFields.credits !== undefined) syncBufferRef.current.credits = updatedFields.credits;
    if (updatedFields.freeChatHistory !== undefined) syncBufferRef.current.freeChatHistoryJson = JSON.stringify(updatedFields.freeChatHistory);

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    syncTimeoutRef.current = setTimeout(async () => {
      if (Object.keys(syncBufferRef.current).length === 0) return;
      
      const payloadToSync = { ...syncBufferRef.current };
      syncBufferRef.current = {}; // clear buffer
      
      try {
        const userDocRef = doc(db, "app_users", email.toLowerCase());
        await setDoc(userDocRef, payloadToSync, { merge: true });
      } catch (e: any) {
        // If quota exceeded or other error, suppress console spam
        if (e.message && e.message.includes('Quota limit exceeded')) {
           // We silently drop saves if quota exceeded to prevent spam
        } else {
           console.error("Lỗi khi đồng bộ dữ liệu lên đám mây:", e);
        }
      }
    }, 2500); // 2.5s debounce
  };

  // Check localStorage for persistent session on mount
  useEffect(() => {
    const initSession = async () => {
      setIsAuthLoading(true);
      const savedEmail = localStorage.getItem("APP_USER_EMAIL");
      const savedPassword = localStorage.getItem("APP_USER_PASSWD");
      
      if (savedEmail && savedPassword) {
        try {
          const userDocRef = doc(db, "app_users", savedEmail.toLowerCase());
          const docSnap = await getDoc(userDocRef);
          
          if (docSnap.exists()) {
            const data = docSnap.data();
            if (data.active === false) {
              setBanMessageText("⚠️ Bạn đã bị anh Quang Ban acc, vui lòng liên hệ anh Quang để cầu xin");
              showError("⚠️ Bạn đã bị anh Quang Ban acc, vui lòng liên hệ anh Quang để cầu xin");
              localStorage.removeItem("APP_USER_EMAIL");
              localStorage.removeItem("APP_USER_PASSWD");
              setCurrentUser(null);
              setIsAuthLoading(false);
              return;
            }
            if (data.password === savedPassword) {
              // Load saved values
              if (data.initialInput !== undefined) setInitialInput(data.initialInput);
              if (data.selectedModel !== undefined) setSelectedModel(data.selectedModel);
              if (data.presetsJson) {
                try { setPresets(JSON.parse(data.presetsJson)); } catch (_) {}
              }
              if (data.stepsJson) {
                try { setSteps(JSON.parse(data.stepsJson)); } catch (_) {}
              }
              if (data.freeChatHistoryJson) {
                try { setFreeChatHistory(JSON.parse(data.freeChatHistoryJson)); } catch (_) {}
              }
              
              setCurrentUser({
                email: data.email,
                isAdmin: !!data.isAdmin,
                credits: data.credits !== undefined ? data.credits : 2000
              });
              setMainNavigationTab("content");
              setIsAuthLoading(false);
              return;
            }
          }
        } catch (e) {
          console.error("Lỗi tự động đăng nhập:", e);
        }
      }
      
      // Fallback: stay offline/local
      setCurrentUser(null);
      setIsAuthLoading(false);
    };
    
    initSession();
  }, []);

  // Panel resizing syncs and event listeners (for dragging columns on desktop)
  useEffect(() => {
    localStorage.setItem("FLOW_LAYOUT_LEFT_WIDTH", leftWidth.toString());
  }, [leftWidth]);

  useEffect(() => {
    localStorage.setItem("FLOW_LAYOUT_RIGHT_WIDTH", rightWidth.toString());
  }, [rightWidth]);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (isResizingLeft.current) {
        const container = document.getElementById("app-body");
        if (container) {
          const rect = container.getBoundingClientRect();
          const newWidth = Math.max(220, Math.min(600, e.clientX - rect.left));
          setLeftWidth(newWidth);
        }
      } else if (isResizingRight.current) {
        const container = document.getElementById("app-body");
        if (container) {
          const rect = container.getBoundingClientRect();
          const newWidth = Math.max(250, Math.min(800, rect.right - e.clientX));
          setRightWidth(newWidth);
        }
      }
    };

    const handleMouseUp = () => {
      isResizingLeft.current = false;
      isResizingRight.current = false;
      document.body.classList.remove("select-none", "cursor-col-resize");
    };

    window.addEventListener("mousemove", handleMouseMove);
    window.addEventListener("mouseup", handleMouseUp);
    return () => {
      window.removeEventListener("mousemove", handleMouseMove);
      window.removeEventListener("mouseup", handleMouseUp);
    };
  }, []);

  const startLeftResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingLeft.current = true;
    document.body.classList.add("select-none", "cursor-col-resize");
  };

  const startRightResize = (e: React.MouseEvent) => {
    e.preventDefault();
    isResizingRight.current = true;
    document.body.classList.add("select-none", "cursor-col-resize");
  };

  // Real-time Firestore query for pending credit requests, exclusive to Admin
  useEffect(() => {
    if (!isFirestoreReady()) return;
    if (!currentUser || !currentUser.isAdmin) {
      setRefillRequests([]);
      return;
    }

    try {
      const q = query(
        collection(db, "credit_requests"),
        where("status", "==", "pending")
      );

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const requestsList: any[] = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          requestsList.push({
            id: doc.id,
            ...data
          });
        });
        
        // Sort by createdAt descending
        requestsList.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });

        setRefillRequests(requestsList);
      }, (error) => {
        console.error("Lỗi lắng nghe yêu cầu nạp credit:", error);
      });

      return () => unsubscribe();
    } catch (e) {
      console.error("Lỗi đăng ký lắng nghe yêu cầu nạp:", e);
    }
  }, [currentUser]);

  // Real-time listener for all user accounts (Only for system admins)
  useEffect(() => {
    if (!isFirestoreReady()) return;
    if (!currentUser || !currentUser.isAdmin) {
      setAdminUsers([]);
      return;
    }

    try {
      const q = collection(db, "app_users");
      const unsubscribe = onSnapshot(q, (snapshot) => {
        const list: any[] = [];
        snapshot.forEach((docRef) => {
          const data = docRef.data();
          list.push({
            email: docRef.id,
            ...data
          });
        });
        // Sort users by createdAt descending (newest first), with email as tie breaker
        list.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          if (dateA !== dateB) {
            return dateB - dateA;
          }
          return a.email.localeCompare(b.email);
        });
        setAdminUsers(list);
      }, (error) => {
        console.error("Lỗi lắng nghe danh sách tài khoản cloud:", error);
      });

      return () => unsubscribe();
    } catch (e) {
      console.error("Lỗi đăng ký lắng nghe tài khoản:", e);
    }
  }, [currentUser]);

  // Real-time Firestore subscription for system config / daily register limit
  useEffect(() => {
    if (!isFirestoreReady()) return;
    try {
      const docRef = doc(db, "system_config", "settings");
      const unsubscribe = onSnapshot(docRef, (docSnap) => {
        if (docSnap.exists()) {
          const val = docSnap.data().dailyRegisterLimit;
          if (val !== undefined) {
            setDailyRegisterLimit(val === "" ? "" : Number(val));
          }
        }
      }, (err) => {
        console.error("Lỗi lắng nghe cấu hình hệ thống:", err);
      });
      return () => unsubscribe();
    } catch (e) {
      console.error("Lỗi đăng ký lắng nghe cấu hình hệ thống:", e);
    }
  }, []);

  // Real-time Firestore subscription for full credit requests history
  useEffect(() => {
    if (!isFirestoreReady()) return;
    if (!currentUser) {
      setRefillHistory([]);
      return;
    }

    try {
      let q;
      if (currentUser.isAdmin) {
        // Admin sees ALL credit requests in history
        q = query(collection(db, "credit_requests"));
      } else {
        // Standard user only sees their own requests
        q = query(
          collection(db, "credit_requests"),
          where("email", "==", currentUser.email)
        );
      }

      const unsubscribe = onSnapshot(q, (snapshot) => {
        const historyList: any[] = [];
        snapshot.forEach((doc) => {
          const data = doc.data();
          historyList.push({
            id: doc.id,
            ...data
          });
        });

        // Client-side sort by createdAt descending to avoid composite index requirements
        historyList.sort((a, b) => {
          const dateA = a.createdAt ? new Date(a.createdAt).getTime() : 0;
          const dateB = b.createdAt ? new Date(b.createdAt).getTime() : 0;
          return dateB - dateA;
        });

        setRefillHistory(historyList);
      }, (error) => {
        console.error("Lỗi lắng nghe lịch sử nạp tiền:", error);
      });

      return () => unsubscribe();
    } catch (e) {
      console.error("Lỗi đăng ký lắng nghe lịch sử nạp:", e);
    }
  }, [currentUser]);

  const handleRegisterEmail = async () => {
    if (!authEmail || !authPassword) {
      showError("⚠️ Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu.");
      return;
    }
    const normalizedEmail = authEmail.trim().toLowerCase();
    if (normalizedEmail.length < 3) {
      showError("⚠️ Tên đăng nhập hoặc Email phải có ít nhất 3 ký tự.");
      return;
    }
    if (authPassword.length < 5) {
      showError("⚠️ Mật khẩu phải có ít nhất 5 ký tự.");
      return;
    }
    
    setIsAuthActionLoading(true);
    try {
      const userDocRef = doc(db, "app_users", normalizedEmail);
      const docSnap = await getDoc(userDocRef);
      
      if (docSnap.exists()) {
        showError("⚠️ Tài khoản hoặc tên đăng nhập này đã được sử dụng! Vui lòng chọn tên khác.");
        setIsAuthActionLoading(false);
        return;
      }
      
      // Determine Admin privileges
      const isAdmin = normalizedEmail === "tquangd2m@gmail.com";

      // Limit check for normal registration
      if (!isAdmin) {
        const today = new Date();
        const todayStart = new Date(today.getFullYear(), today.getMonth(), today.getDate()).toISOString();
        
        const qToday = query(
          collection(db, "app_users"),
          where("createdAt", ">=", todayStart)
        );
        const todaySnap = await getDocs(qToday);
        const countCreatedToday = todaySnap.size;

        const configDoc = await getDoc(doc(db, "system_config", "settings"));
        let limit = 50;
        if (configDoc.exists()) {
          const limitVal = configDoc.data().dailyRegisterLimit;
          if (limitVal !== undefined && limitVal !== "") {
            limit = Number(limitVal);
          }
        }

        if (countCreatedToday >= limit) {
          showError(`❌ Giới hạn tạo tài khoản mới trong ngày đã đạt tối đa (${limit} tài khoản). Không thể tạo thêm tài khoản mới hôm nay!`);
          setIsAuthActionLoading(false);
          return;
        }
      }

      const credits = isAdmin ? 99999999 : 2000;
      
      // Factory clean defaults for new standard users to customize
      const defaultPresets = PRESETS;
      const defaultSteps = JSON.parse(JSON.stringify(PRESETS[0].steps));
      const defaultInput = "";
      const defaultFreeChatHistory = [
        {
          id: "msg-welcome",
          role: "model" as const,
          text: "Xin chào! Tôi là trợ lý ảo Gemini. Bạn có thể trò chuyện tự do ở đây ngoài kịch bản từng bước thông thường. Tôi sẽ nhớ lịch sử trò chuyện của chúng ta trong phiên làm việc này!",
          timestamp: Date.now()
        }
      ];

      const newUserDoc = {
        email: normalizedEmail,
        password: authPassword,
        isAdmin,
        credits,
        initialInput: isAdmin ? initialInput : defaultInput,
        selectedModel: isAdmin ? selectedModel : "gemini-3.5-flash",
        stepsJson: JSON.stringify(isAdmin ? steps : defaultSteps),
        presetsJson: JSON.stringify(isAdmin ? presets : defaultPresets),
        freeChatHistoryJson: JSON.stringify(isAdmin ? freeChatHistory : defaultFreeChatHistory),
        createdAt: new Date().toISOString()
      };
      
      await setDoc(userDocRef, newUserDoc);
      
      // Immediately flush local states if registering a normal member
      if (!isAdmin) {
        setInitialInput(defaultInput);
        setSelectedModel("gemini-3.5-flash");
        setPresets(defaultPresets);
        setSteps(defaultSteps);
        setFreeChatHistory(defaultFreeChatHistory);
        setActivePresetId(defaultPresets[0].id);
      }
      
      // Set State & LocalStorage
      setCurrentUser({ email: normalizedEmail, isAdmin, credits });
      setActiveChatTab("free");
      setMainNavigationTab("content");
      localStorage.setItem("APP_USER_EMAIL", normalizedEmail);
      localStorage.setItem("APP_USER_PASSWD", authPassword);
      
      showToast("✓ Đăng ký tài khoản tự động đồng bộ thành công!");
      setAuthPassword("");
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi đăng ký: ${err.message || "Không thể khởi tạo tài khoản."}`);
    } finally {
      setIsAuthActionLoading(false);
    }
  };

  const handleLoginEmail = async () => {
    if (!authEmail || !authPassword) {
      showError("⚠️ Vui lòng nhập đầy đủ Tên đăng nhập và Mật khẩu.");
      return;
    }
    const normalizedEmail = authEmail.trim().toLowerCase();
    if (normalizedEmail.length < 3) {
      showError("⚠️ Tên đăng nhập hoặc Email phải có ít nhất 3 ký tự.");
      return;
    }
    
    setIsAuthActionLoading(true);
    try {
      const userDocRef = doc(db, "app_users", normalizedEmail);
      let docSnap = await getDoc(userDocRef);
      
      // Autocreate the requested Admin account if logging in with valid secret credentials
      if (!docSnap.exists() && normalizedEmail === "tquangd2m@gmail.com" && authPassword === "tquangd2m") {
        const newUserDoc = {
          email: normalizedEmail,
          password: authPassword,
          isAdmin: true,
          credits: 99999999,
          initialInput,
          selectedModel,
          stepsJson: JSON.stringify(steps),
          presetsJson: JSON.stringify(presets),
          createdAt: new Date().toISOString()
        };
        await setDoc(userDocRef, newUserDoc);
        docSnap = await getDoc(userDocRef);
      }
      
      if (!docSnap.exists()) {
        showError("❌ Tài khoản không tồn tại. Vui lòng đăng ký!");
        setIsAuthActionLoading(false);
        return;
      }
      
      const docData = docSnap.data();
      if (docData.active === false) {
        setBanMessageText("⚠️ Bạn đã bị anh Quang Ban acc, vui lòng liên hệ anh Quang để cầu xin");
        showError("⚠️ Bạn đã bị anh Quang Ban acc, vui lòng liên hệ anh Quang để cầu xin");
        setIsAuthActionLoading(false);
        return;
      }
      if (docData.password !== authPassword) {
        showError("❌ Mật khẩu không chính xác!");
        setIsAuthActionLoading(false);
        return;
      }
      
      // Sync client states with cloud backups
      if (docData.initialInput !== undefined) setInitialInput(docData.initialInput);
      if (docData.selectedModel !== undefined) setSelectedModel(docData.selectedModel);
      if (docData.presetsJson) {
        try { setPresets(JSON.parse(docData.presetsJson)); } catch (_) {}
      }
      if (docData.stepsJson) {
        try { setSteps(JSON.parse(docData.stepsJson)); } catch (_) {}
      }
      if (docData.freeChatHistoryJson) {
        try { setFreeChatHistory(JSON.parse(docData.freeChatHistoryJson)); } catch (_) {}
      }
      
      const adminVerified = normalizedEmail === "tquangd2m@gmail.com";
      const credits = adminVerified ? 99999999 : (docData.credits !== undefined ? docData.credits : 2000);
      
      setCurrentUser({
        email: normalizedEmail,
        isAdmin: adminVerified || !!docData.isAdmin,
        credits
      });
      setActiveChatTab("free");
      setMainNavigationTab("content");
      
      localStorage.setItem("APP_USER_EMAIL", normalizedEmail);
      localStorage.setItem("APP_USER_PASSWD", authPassword);
      
      showToast("✓ Đăng nhập thành công!");
      setAuthPassword("");
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi đăng nhập: ${err.message || "Không thể kết nối đến máy chủ."}`);
    } finally {
      setIsAuthActionLoading(false);
    }
  };

  const handleLogoutEmail = async () => {
    setIsAuthActionLoading(true);
    try {
      setCurrentUser(null);
      setMainNavigationTab("account");
      localStorage.removeItem("APP_USER_EMAIL");
      localStorage.removeItem("APP_USER_PASSWD");
      
      // Reset local states to factory default on logout
      setInitialInput("");
      setSelectedModel("gemini-3.5-flash");
      setPresets(PRESETS);
      setSteps(JSON.parse(JSON.stringify(PRESETS[0].steps)));
      setFreeChatHistory([
        {
          id: "msg-welcome",
          role: "model",
          text: "Xin chào! Tôi là trợ lý ảo Gemini. Bạn có thể trò chuyện tự do ở đây ngoài kịch bản từng bước thông thường. Tôi sẽ nhớ lịch sử trò chuyện của chúng ta trong phiên làm việc này!",
          timestamp: Date.now()
        }
      ]);
      setActivePresetId(PRESETS[0].id);
      
      showToast("✓ Đã đăng xuất khỏi tài khoản.");
    } catch (err: any) {
      console.error(err);
      showError("❌ Lỗi khi đăng xuất.");
    } finally {
      setIsAuthActionLoading(false);
    }
  };

  const handleForgotPasswordEmail = async () => {
    if (!authEmail) {
      showError("⚠️ Vui lòng nhập Tên đăng nhập / Email để tìm lại mật khẩu.");
      return;
    }
    const normalizedEmail = authEmail.trim().toLowerCase();
    setIsAuthActionLoading(true);
    try {
      setForgotPasswordResult(null);
      const userDocRef = doc(db, "app_users", normalizedEmail);
      const docSnap = await getDoc(userDocRef);
      if (docSnap.exists()) {
        const docData = docSnap.data();
        setForgotPasswordResult(`Mật khẩu của bạn là: ${docData.password || "Không có mật khẩu"}`);
      } else {
        showError("❌ Tài khoản này chưa được đăng ký trên hệ thống.");
      }
    } catch (error: any) {
      showError("❌ Lỗi tìm mật khẩu.");
    } finally {
      setIsAuthActionLoading(false);
    }
  };

  const deductCredits = async (amount: number) => {
    if (!currentUser) return false;
    // Admin has infinite credits
    if (currentUser.email === "tquangd2m@gmail.com") {
      return true;
    }
    const newCredits = Math.max(0, currentUser.credits - amount);
    setCurrentUser(prevUser => prevUser ? { ...prevUser, credits: newCredits } : null);
    
    try {
      const userDocRef = doc(db, "app_users", currentUser.email);
      await setDoc(userDocRef, { credits: newCredits }, { merge: true });
    } catch (e) {
      console.error("Lỗi cập nhật credit:", e);
    }
    return true;
  };

  const handleAdminGrantCredits = async () => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("⚠️ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    const targetEmail = adminTargetEmail.trim().toLowerCase();
    const amountStr = adminCreditAmount.trim();
    if (!targetEmail || !amountStr) {
      showError("⚠️ Vui lòng nhập đầy đủ Email đích và số lượng Credit.");
      return;
    }
    const amount = parseInt(amountStr, 10);
    if (isNaN(amount)) {
      showError("⚠️ Số lượng Credit phải là một số nguyên hợp lệ.");
      return;
    }
    
    setIsAdminActionLoading(true);
    try {
      const targetDocRef = doc(db, "app_users", targetEmail);
      const targetSnap = await getDoc(targetDocRef);
      
      if (!targetSnap.exists()) {
        showError(`❌ Không tìm thấy tài khoản người dùng "${targetEmail}" trong dữ liệu hệ thống!`);
        setIsAdminActionLoading(false);
        return;
      }
      
      const targetData = targetSnap.data();
      const currentTargetCredits = targetData.credits !== undefined ? targetData.credits : 2000;
      const newCredits = Math.max(0, currentTargetCredits + amount);
      
      await setDoc(targetDocRef, { credits: newCredits }, { merge: true });
      
      showToast(`✓ Đã nạp thành công ${amount.toLocaleString()} Credit cho tài khoản ${targetEmail}! (Mới: ${newCredits.toLocaleString()})`);
      setAdminTargetEmail("");
      setAdminCreditAmount("");
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi cấp credit: ${err.message || "Không thể thực hiện tác vụ."}`);
    } finally {
      setIsAdminActionLoading(false);
    }
  };

  const handleAdminChangeUserPassword = async (email: string) => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("❌ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    const targetEmail = email.trim().toLowerCase();
    const newPw = (editingUserPw[targetEmail] || "").trim();
    if (!newPw) {
      showError("⚠️ Vui lòng nhập mật khẩu mới.");
      return;
    }
    try {
      const targetDocRef = doc(db, "app_users", targetEmail);
      await setDoc(targetDocRef, { password: newPw }, { merge: true });
      showToast(`✓ Đã đổi mật khẩu cho tài khoản ${targetEmail} thành công!`);
      setEditingUserPw(prev => ({ ...prev, [targetEmail]: "" }));
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi đổi mật khẩu: ${err.message || "Không thể thực hiện."}`);
    }
  };

  const handleAdminAddUserCredits = async (email: string) => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("❌ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    const targetEmail = email.trim().toLowerCase();
    const amountStr = (addingUserCredits[targetEmail] || "").trim();
    if (!amountStr) {
      showError("⚠️ Vui lòng nhập số lượng credit cần cộng.");
      return;
    }
    const amount = parseInt(amountStr, 10);
    if (isNaN(amount) || amount === 0) {
      showError("⚠️ Số lượng credit phải là một số nguyên khác 0.");
      return;
    }
    try {
      const targetDocRef = doc(db, "app_users", targetEmail);
      const targetSnap = await getDoc(targetDocRef);
      if (!targetSnap.exists()) {
        showError(`❌ Không tìm thấy tài khoản người dùng "${targetEmail}"`);
        return;
      }
      const targetData = targetSnap.data();
      const currentCredits = targetData.credits !== undefined ? targetData.credits : 2000;
      const newCredits = Math.max(0, currentCredits + amount);
      
      await setDoc(targetDocRef, { credits: newCredits }, { merge: true });
      showToast(`✓ Đã cộng thành công ${amount.toLocaleString()} Credit cho tài khoản ${targetEmail}!`);
      setAddingUserCredits(prev => ({ ...prev, [targetEmail]: "" }));
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi cộng credit: ${err.message || "Không thể thực hiện."}`);
    }
  };

  const handleSaveDailyLimit = async (limitVal: number | "") => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("❌ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    try {
      await setDoc(doc(db, "system_config", "settings"), {
        dailyRegisterLimit: limitVal
      }, { merge: true });
      showToast("✓ Đã cập nhật giới hạn tạo tài khoản mới trong ngày!");
    } catch (e: any) {
      console.error(e);
      showError(`❌ Không thể lưu giới hạn: ${e.message || "Lỗi không xác định"}`);
    }
  };

  const handleToggleUserActiveStatus = async (email: string, targetActiveState: boolean) => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("❌ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    const targetEmail = email.trim().toLowerCase();
    if (targetEmail === "tquangd2m@gmail.com") {
      showError("⚠️ Không thể ngừng hoạt động chính tài khoản Admin hệ thống!");
      return;
    }
    try {
      const targetDocRef = doc(db, "app_users", targetEmail);
      await setDoc(targetDocRef, { active: targetActiveState }, { merge: true });
      if (!targetActiveState) {
        showToast(`bạn đã dừng tài khoản ${targetEmail}`);
      } else {
        showToast(`✓ Đã kích hoạt trở lại hoạt động tài khoản ${targetEmail} thành công!`);
      }
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi điều chỉnh trạng thái hoạt động: ${err.message || "Không thể thực hiện tác vụ."}`);
    }
  };

  const handleAdminDeleteUser = async (email: string) => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("❌ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    const targetEmail = email.trim().toLowerCase();
    if (targetEmail === "tquangd2m@gmail.com") {
      showError("⚠️ Không thể xóa chính tài khoản Admin hệ thống!");
      return;
    }

    try {
      const targetDocRef = doc(db, "app_users", targetEmail);
      await deleteDoc(targetDocRef);
      showToast(`✓ Đã xóa hoàn toàn tài khoản ${targetEmail} khỏi hệ thống.`);
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi xóa tài khoản: ${err.message || "Không thể thực hiện tác vụ."}`);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    if (!oldPasswordValue) {
      showError("⚠️ Vui lòng nhập mật khẩu cũ.");
      return;
    }
    if (!newPasswordValue) {
      showError("⚠️ Vui lòng nhập mật khẩu mới.");
      return;
    }
    if (newPasswordValue.length < 5) {
      showError("⚠️ Mật khẩu mới phải có ít nhất 5 ký tự.");
      return;
    }
    if (newPasswordValue !== confirmNewPasswordValue) {
      showError("⚠️ Mật khẩu nhập lại không khớp!");
      return;
    }

    setIsChangingPassword(true);
    try {
      const userRef = doc(db, "app_users", currentUser.email.toLowerCase());
      const userSnap = await getDoc(userRef);
      if (userSnap.exists()) {
        const data = userSnap.data();
        if (data.password !== oldPasswordValue) {
          showError("❌ Mật khẩu hiện tại không đúng!");
          setIsChangingPassword(false);
          return;
        }
      }

      await setDoc(userRef, { password: newPasswordValue }, { merge: true });
      
      // Update local storage credentials
      localStorage.setItem("APP_USER_PASSWD", newPasswordValue);
      
      showToast("✓ Đã cập nhật mật khẩu mới thành công!");
      setOldPasswordValue("");
      setNewPasswordValue("");
      setConfirmNewPasswordValue("");
      setShowChangePassword(false);
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi cập nhật mật khẩu: ${err.message || "Hãy thử lại sau."}`);
    } finally {
      setIsChangingPassword(false);
    }
  };

  const handleSendRefillRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!currentUser) return;
    
    const amountStr = refillRequestAmount.trim();
    const message = refillRequestMsg.trim();
    
    if (!amountStr) {
      showError("⚠️ Vui lòng điền số credits cần nạp.");
      return;
    }
    const amount = parseInt(amountStr, 10);
    if (isNaN(amount) || amount <= 0) {
      showError("⚠️ Số lượng credit yêu cầu nạp phải là số dương.");
      return;
    }
    
    setIsRefillRequestLoading(true);
    try {
      const requestDocRef = doc(db, "credit_requests", `${currentUser.email}_${Date.now()}`);
      await setDoc(requestDocRef, {
        email: currentUser.email,
        amount,
        message: message || "Yêu cầu nạp credit phục vụ trải nghiệm công cụ.",
        status: "pending",
        createdAt: new Date().toISOString()
      });
      
      showToast("✓ Đã gửi yêu cầu nạp credit thành công! Vui lòng chờ admin duyệt.");
      setRefillRequestAmount("");
      setRefillRequestMsg("");
      setShowRefillModal(false);
    } catch (err: any) {
      console.error(err);
      showError("❌ Lỗi khi gửi yêu cầu nạp: " + err.message);
    } finally {
      setIsRefillRequestLoading(false);
    }
  };

  const handleResolveRefillRequest = async (requestId: string, targetEmail: string, amount: number, action: "approve" | "reject") => {
    if (!currentUser || !currentUser.isAdmin) {
      showError("⚠️ Chỉ tài khoản Admin mới có quyền thực hiện chức năng này!");
      return;
    }
    
    setActioningRequestId(requestId);
    try {
      const requestDocRef = doc(db, "credit_requests", requestId);
      
      if (action === "approve") {
        const targetDocRef = doc(db, "app_users", targetEmail.trim().toLowerCase());
        const targetSnap = await getDoc(targetDocRef);
        
        let newCredits = amount;
        if (targetSnap.exists()) {
          const targetData = targetSnap.data();
          const currentTargetCredits = targetData.credits !== undefined ? targetData.credits : 2000;
          newCredits = Math.max(0, currentTargetCredits + amount);
        }
        
        // Update user state & credits
        await setDoc(targetDocRef, { credits: newCredits }, { merge: true });
        
        // Update request status
        await setDoc(requestDocRef, { status: "approved" }, { merge: true });
        showToast(`✓ Đã DUYỆT & cộng thành công ${amount.toLocaleString("vi-VN")} Credit cho tài khoản ${targetEmail}!`);
      } else {
        // Just reject
        await setDoc(requestDocRef, { status: "rejected" }, { merge: true });
        showToast(`✗ Đã TỪ CHỐI yêu cầu nạp ${amount.toLocaleString("vi-VN")} Credit của ${targetEmail}.`);
      }
    } catch (err: any) {
      console.error(err);
      showError(`❌ Lỗi xử lý yêu cầu: ${err.message || "Không thể thực hiện tác vụ."}`);
    } finally {
      setActioningRequestId(null);
    }
  };


  const handleGenerateImageFlow = async () => {
    if (!imagePrompt.trim()) {
      showError("⚠️ Vui lòng nhập ý tưởng tạo ảnh.");
      return;
    }

    if (!currentUser) {
      showError("⚠️ Bạn cần đăng nhập tài khoản đám mây để sử dụng tính năng tạo ảnh/video.");
      return;
    }

    const cost = 200;
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(`⚠️ Số dư không đủ! Tạo ảnh yêu cầu ${cost} Cr nhưng tài khoản của bạn chỉ có ${currentUser.credits} Cr. Hãy gửi yêu cầu nạp thêm credit!`);
      return;
    }

    setIsGeneratingImage(true);
    try {
      const response = await fetch("/api/gemini/generate-image", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: imagePrompt,
          model: imageModel,
          aspectRatio: imageAspectRatio,
          style: imageStyle,
          negativePrompt: imageNegativePrompt
        })
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || "Lỗi tạo ảnh từ máy chủ");
      }

      const data = await response.json();
      
      // Consume credit
      if (!currentUser.isAdmin) {
        const userDocRef = doc(db, "app_users", currentUser.email.toLowerCase());
        const newCredits = Math.max(0, currentUser.credits - cost);
        await setDoc(userDocRef, { credits: newCredits }, { merge: true });
        setCurrentUser(prev => prev ? { ...prev, credits: newCredits } : null);
      }

      // Add to list
      const newImg = {
        id: "img_" + Date.now(),
        url: data.imageUrl,
        prompt: imagePrompt,
        model: data.modelUsed || imageModel,
        aspectRatio: imageAspectRatio,
        style: imageStyle,
        createdAt: new Date().toISOString()
      };

      setGeneratedImages(prev => [newImg, ...prev]);
      setImagePrompt("");
      showToast("✓ Đã chế tác tác phẩm thành công!");
    } catch (err: any) {
      console.error(err);
      showError("❌ Lỗi chế tác ảnh: " + err.message);
    } finally {
      setIsGeneratingImage(false);
    }
  };

  const handleGenerateVideoFlow = async () => {
    if (!videoPrompt.trim()) {
      showError("⚠️ Vui lòng nhập ý tưởng tạo video.");
      return;
    }

    if (!currentUser) {
      showError("⚠️ Bạn cần đăng nhập tài khoản đám mây để sử dụng tính năng tạo ảnh/video.");
      return;
    }

    const cost = 1000;
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(`⚠️ Số dư không đủ! Tạo video yêu cầu ${cost} Cr nhưng tài khoản của bạn chỉ có ${currentUser.credits} Cr. Hãy gửi yêu cầu nạp thêm credit!`);
      return;
    }

    setIsGeneratingVideo(true);
    setVideoProgress(10);
    setVideoStatusMsg("Đang kết nối siêu luồng Google Veo...");

    try {
      const response = await fetch("/api/gemini/generate-video", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          prompt: videoPrompt,
          model: videoModel,
          aspectRatio: videoAspectRatio,
          motion: videoMotion,
          camera: videoCamera
        })
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || "Lỗi khởi tạo video");
      }

      const initData = await response.json();
      const operationName = initData.operationName;

      setVideoStatusMsg("Siêu luồng được khởi tạo. Đang hiển thị kết xuất...");
      
      // Start Polling
      let currentProgress = 15;
      const interval = setInterval(async () => {
        try {
          const pollResponse = await fetch("/api/gemini/video-status", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ operationName })
          });

          if (!pollResponse.ok) {
            throw new Error("Lỗi thăm dò trạng thái");
          }

          const pollData = await pollResponse.json();
          setVideoProgress(pollData.progress);
          
          if (pollData.progress < 40) {
            setVideoStatusMsg(`Giai đoạn 1: Phân tích vectơ cảnh quan... (${pollData.progress}%)`);
          } else if (pollData.progress < 80) {
            setVideoStatusMsg(`Giai đoạn 2: Tô bóng và bù trừ chuyển động máy ảnh... (${pollData.progress}%)`);
          } else if (pollData.progress < 100) {
            setVideoStatusMsg(`Giai đoạn 3: Tinh chỉnh chi tiết kết cấu động... (${pollData.progress}%)`);
          }

          if (pollData.done && pollData.videoUrl) {
            clearInterval(interval);
            
            // Consume credit
            if (!currentUser.isAdmin) {
              const userDocRef = doc(db, "app_users", currentUser.email.toLowerCase());
              const newCredits = Math.max(0, currentUser.credits - cost);
              await setDoc(userDocRef, { credits: newCredits }, { merge: true });
              setCurrentUser(prev => prev ? { ...prev, credits: newCredits } : null);
            }

            const newVid = {
              id: "vid_" + Date.now(),
              url: pollData.videoUrl,
              prompt: videoPrompt,
              model: videoModel,
              aspectRatio: videoAspectRatio,
              createdAt: new Date().toISOString()
            };

            setGeneratedVideos(prev => [newVid, ...prev]);
            setVideoPrompt("");
            setIsGeneratingVideo(false);
            setVideoProgress(100);
            showToast("✓ Đã chế tác video động chất lượng cao thành công!");
          }
        } catch (pollErr: any) {
          console.warn("Polling retry...", pollErr);
        }
      }, 2500);

    } catch (err: any) {
      console.error(err);
      showError("❌ Lỗi chế tác video: " + err.message);
      setIsGeneratingVideo(false);
    }
  };

  const handleGenerateTts = async () => {
    if (!ttsText.trim()) {
      showError("⚠️ Vui lòng nhập hoặc dán văn bản cần chuyển thành giọng nói.");
      return;
    }

    if (!currentUser) {
      showError("⚠️ Bạn cần kết nối / tạo tài khoản lưu trữ đám mây để sử dụng TTS Studio.");
      return;
    }

    const cost = Math.max(1, ttsText.length);
    if (!currentUser.isAdmin && currentUser.credits < cost) {
      showError(`⚠️ Không đủ Credit! Tính năng này yêu cầu ${cost.toLocaleString("vi-VN")} Cr, tài khoản của bạn chỉ còn ${currentUser.credits.toLocaleString("vi-VN")} Cr. Hãy gửi yêu cầu nạp thêm credit!`);
      setShowRefillModal(true);
      return;
    }

    setIsGeneratingTts(true);
    try {
      const response = await fetch("/api/gemini/generate-tts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: ttsText,
          voice: ttsVoice,
          speed: ttsSpeed
        })
      });

      if (!response.ok) {
        const errJson = await response.json();
        throw new Error(errJson.error || "Giao dịch không thành công");
      }

      const result = await response.json();

      // Deduct credit
      if (!currentUser.isAdmin) {
        const userDocRef = doc(db, "app_users", currentUser.email.toLowerCase());
        const newCredits = Math.max(0, currentUser.credits - cost);
        await setDoc(userDocRef, { credits: newCredits }, { merge: true });
        setCurrentUser(prev => prev ? { ...prev, credits: newCredits } : null);
      }

      const newAudio = {
        id: "tts_" + Date.now(),
        url: result.audioUrl,
        text: ttsText,
        voice: ttsVoice,
        speed: ttsSpeed,
        createdAt: new Date().toISOString()
      };

      setGeneratedAudios(prev => [newAudio, ...prev]);
      setTtsText("");
      showToast("✓ Đã chế tác giọng nói thành công!");
    } catch (err: any) {
      console.error(err);
      showError("❌ Lỗi chuyển đổi giọng nói: " + err.message);
    } finally {
      setIsGeneratingTts(false);
    }
  };

  const handleUserCreditDeduct = async (cost: number) => {
    if (!currentUser) return false;
    if (currentUser.isAdmin) return true;
    if (currentUser.credits < cost) {
      showError(`⚠️ Không đủ Credit! Yêu cầu ${cost} Cr, tài khoản của bạn chỉ còn ${currentUser.credits} Cr. Hãy nạp thêm.`);
      return false;
    }
    const userDocRef = doc(db, "app_users", currentUser.email.toLowerCase());
    const newCredits = Math.max(0, currentUser.credits - cost);
    try {
      await setDoc(userDocRef, { credits: newCredits }, { merge: true });
    } catch (e: any) {
      console.warn("Could not sync credit deduct to cloud, likely quota exceeded", e);
    }
    setCurrentUser(prev => prev ? { ...prev, credits: newCredits } : null);
    return true;
  };


  useEffect(() => {
    isPausedRef.current = isPaused;
  }, [isPaused]);

  // Sync inputs
  useEffect(() => {
    if (currentUser) {
      saveUserDataToCloud(currentUser.email, { initialInput });
    } else {
      localStorage.setItem("GEMINI_SEQ_INPUT", initialInput);
    }
  }, [initialInput, currentUser]);

  // Sync selectedModel
  useEffect(() => {
    if (currentUser) {
      saveUserDataToCloud(currentUser.email, { selectedModel });
    } else {
      localStorage.setItem("GEMINI_SEQ_MODEL", selectedModel);
    }
  }, [selectedModel, currentUser]);

  // Sync activePresetId
  useEffect(() => {
    localStorage.setItem("GEMINI_SEQ_PRESET_ID", activePresetId);
  }, [activePresetId]);

  // Sync presets list
  useEffect(() => {
    if (currentUser) {
      saveUserDataToCloud(currentUser.email, { presets });
    } else {
      localStorage.setItem("GEMINI_SEQ_USER_PRESETS", JSON.stringify(presets));
    }
  }, [presets, currentUser]);

  // Sync steps list
  useEffect(() => {
    stepsRef.current = steps;
    if (currentUser) {
      saveUserDataToCloud(currentUser.email, { steps });
    } else {
      localStorage.setItem("GEMINI_SEQ_STEPS", JSON.stringify(steps));
    }
  }, [steps, currentUser]);

  // Sync Google Flow media results
  useEffect(() => {
    localStorage.setItem("GOOGLE_FLOW_IMGS", JSON.stringify(generatedImages));
  }, [generatedImages]);

  useEffect(() => {
    localStorage.setItem("GOOGLE_FLOW_VIDEOS", JSON.stringify(generatedVideos));
  }, [generatedVideos]);

  useEffect(() => {
    localStorage.setItem("GEMINI_TTS_AUDIOS", JSON.stringify(generatedAudios));
  }, [generatedAudios]);

  // Real-time Firestore user listener to sync credits & admin roles
  useEffect(() => {
    if (!currentUser || !currentUser.email) return;
    const userDocRef = doc(db, "app_users", currentUser.email.toLowerCase());
    const unsubscribe = onSnapshot(userDocRef, (snap) => {
      if (!snap.exists()) {
        showError("⚠️ Tài khoản của bạn đã bị xóa vĩnh viễn khỏi hệ thống.");
        localStorage.removeItem("APP_USER_EMAIL");
        localStorage.removeItem("APP_USER_PASSWD");
        setCurrentUser(null);
        return;
      }
      const data = snap.data();
      if (data.active === false) {
        setBanMessageText("⚠️ Bạn đã bị anh Quang Ban acc, vui lòng liên hệ anh Quang để cầu xin");
        showError("⚠️ Bạn đã bị anh Quang Ban acc, vui lòng liên hệ anh Quang để cầu xin");
        localStorage.removeItem("APP_USER_EMAIL");
        localStorage.removeItem("APP_USER_PASSWD");
        setCurrentUser(null);
        return;
      }
      setCurrentUser(prev => prev ? {
        ...prev,
        credits: data.credits !== undefined ? data.credits : prev.credits,
        isAdmin: data.isAdmin !== undefined ? !!data.isAdmin : prev.isAdmin
      } : null);
    }, (err) => {
      console.warn("Lỗi đồng bộ hồ sơ người dùng thời gian thực:", err);
    });
    return () => unsubscribe();
  }, [currentUser?.email]);


  // Synchronize editing variables whenever active selected step changes
  useEffect(() => {
    if (selectedStepIdForView && selectedStepIdForView !== "ADD_STEP_FORM_ACTIVE") {
      const step = steps.find(s => s.id === selectedStepIdForView);
      if (step) {
        setEditingStepId(step.id);
        setEditTitle(step.title);
        setEditPrompt(step.prompt);
      }
    } else if (!selectedStepIdForView && steps.length > 0) {
      setSelectedStepIdForView(steps[0].id);
    }
  }, [selectedStepIdForView, steps]);

  // Listening for OAuth completed messaging window
  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      const origin = event.origin;
      // Allow local development and standard secure domains
      if (!origin.endsWith(".run.app") && !origin.includes("localhost")) {
        return;
      }

      if (event.data?.type === "OAUTH_AUTH_SUCCESS") {
        setTokens(event.data.tokens);
        setProfile(event.data.profile);
        showToast("✓ Đăng nhập Google tài khoản Google thành công!");
      }
    };
    
    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, []);

  const showToast = (msg: string) => {
    setSuccessMessage(msg);
    setTimeout(() => setSuccessMessage(null), 5000);
  };

  const showError = (err: string) => {
    setError(err);
    setTimeout(() => setError(null), 8500);
  };

  // Google OAuth triggers
  const handleConnectGoogle = async () => {
    try {
      setError(null);
      const res = await fetch("/api/auth/url");
      if (!res.ok) {
        const errText = await res.json();
        throw new Error(errText?.error || "Không thể lấy thông tin xác thực Google.");
      }
      const data = await res.json();
      
      const width = 600;
      const height = 700;
      const left = window.screen.width / 2 - width / 2;
      const top = window.screen.height / 2 - height / 2;
      
      const popup = window.open(
        data.url,
        "google_oauth_popup",
        `width=${width},height=${height},top=${top},left=${left},resizable=yes,scrollbars=yes`
      );

      if (!popup) {
        showError("Popup đã bị trình duyệt chặn. Hãy cho phép hiển thị popup để tiếp tục đăng nhập.");
      }
    } catch (err: any) {
      showError(err.message || "Lỗi khi kết nối Google.");
    }
  };

  const handleLogoutGoogle = () => {
    setTokens(null);
    setProfile(null);
    showToast("Đã đăng xuất khỏi Google.");
  };

  // Function to synchronize all completed results as a new Google Doc
  const handleSyncGoogleDoc = async () => {
    if (!tokens || !tokens.access_token) {
      showError("Bạn cần đăng nhập Google để thực hiện chức năng này.");
      return;
    }

    const completedSteps = steps.filter(s => s.status === "completed" && s.result);
    if (completedSteps.length === 0) {
      showError("Chưa có bước xử lý nào hoàn thành kết quả để đồng bộ!");
      return;
    }

    setIsSyncingGoogleDoc(true);
    setSyncedDocUrl(null);
    try {
      showToast("Đang khởi tạo tài liệu Google Doc mới...");
      const createRes = await fetch("/api/docs/create", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${tokens.access_token}`
        },
        body: JSON.stringify({ title: googleDocTitle.trim() || "Báo cáo AI Pipeline" })
      });

      if (!createRes.ok) {
        const errData = await createRes.json();
        throw new Error(errData?.error || "Không thể tạo Google Doc mới.");
      }

      const { documentId } = await createRes.json();

      // Sequentially append content
      for (let i = 0; i < completedSteps.length; i++) {
        const step = completedSteps[i];
        showToast(`Đang đồng bộ bước ${i + 1}/${completedSteps.length}: ${step.title}...`);
        
        const appendRes = await fetch("/api/docs/append", {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "Authorization": `Bearer ${tokens.access_token}`
          },
          body: JSON.stringify({
            documentId,
            title: step.title,
            content: step.result
          })
        });

        if (!appendRes.ok) {
          const errData = await appendRes.json();
          throw new Error(errData?.error || `Lỗi khi lưu bước: ${step.title}`);
        }
      }

      const docLink = `https://docs.google.com/document/d/${documentId}/edit`;
      setSyncedDocUrl(docLink);
      showToast("✓ Đồng bộ Google Docs thành công tốt đẹp!");
    } catch (err: any) {
      showError(err.message || "Đồng bộ thất bại, hãy thử đăng nhập lại.");
    } finally {
      setIsSyncingGoogleDoc(false);
    }
  };

  // Function to fetch Google Contacts list
  const fetchContacts = async () => {
    if (!tokens || !tokens.access_token) {
      showError("Bạn cần đăng nhập Google để xem danh bạ liên hệ.");
      return;
    }

    setIsLoadingContacts(true);
    setContacts([]);
    try {
      showToast("Đang lấy danh sách liên hệ từ tài khoản Google...");
      const res = await fetch("/api/contacts", {
        headers: {
          "Authorization": `Bearer ${tokens.access_token}`
        }
      });

      if (!res.ok) {
        const errData = await res.json();
        throw new Error(errData?.error || "Không thể lấy liên hệ.");
      }

      const data = await res.json();
      setContacts(data.contacts || []);
      setShowContactsModal(true);
      showToast(`✓ Đã tải thành công ${data.contacts?.length || 0} liên hệ!`);
    } catch (err: any) {
      showError(err.message || "Lỗi khi kết nối Google People API.");
    } finally {
      setIsLoadingContacts(false);
    }
  };

  // Function to gather all responses into a single structured file and download it
  const downloadAllResults = () => {
    let content = "";
    
    // Header section
    content += `# BÁO CÁO TỔNG HỢP KẾT QUẢ XỬ LÝ TUẦN TỰ\n`;
    content += `*Thời gian xuất bản:* ${new Date().toLocaleString("vi-VN")}\n`;
    content += `*Mô hình sử dụng:* ${selectedModel === "gemini-3.5-flash" ? "Gemini 3.5 Flash" : "Gemini 3.1 Pro"}\n`;
    
    if (initialInput.trim()) {
      content += `\n## 📥 Dữ Liệu Văn Bản Đầu Vào Gốc:\n`;
      content += `\`\`\`plain\n${initialInput}\n\`\`\`\n`;
    }
    content += `\n---\n\n`;

    // Add each completed step with its title, prompt, and result
    const completedSteps = steps.filter(s => s.status === "completed" && s.result);
    if (completedSteps.length === 0) {
      showError("Chưa có bước xử lý nào hoàn thành kết quả để xuất tệp!");
      return;
    }

    completedSteps.forEach((step, idx) => {
      content += `## 📌 Bước ${idx + 1}: ${step.title.toUpperCase()}\n`;
      content += `* **Yêu cầu câu lệnh (Prompt):** *${step.prompt}*\n\n`;
      content += `* **Kết quả phản hồi (AI Response):**\n\n${step.result}\n\n`;
      content += `* * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * * *\n\n`;
    });

    const ext = exportFileType === "txt" ? "txt" : "md";
    const filename = `${exportFileName.trim() || "Bao_Cao_AI_Pipeline"}.${ext}`;

    const blob = new Blob([content], { type: "text/markdown;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.setAttribute("download", filename);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    
    showToast(`✓ Đã xuất và tải thành công tệp: "${filename}"!`);
  };

  // Preset switching
  const handleSelectPreset = (presetId: string) => {
    const selected = presets.find(p => p.id === presetId);
    if (selected) {
      setActivePresetId(presetId);
      setSteps(JSON.parse(JSON.stringify(selected.steps)));
      setSelectedStepIdForView(null);
      showToast(`Đã chuyển sang mẫu: ${selected.name}`);
    }
  };

  // Save current steps as user custom preset
  const handleSaveCurrentAsPreset = () => {
    if (!presetName.trim()) {
      showError("Vui lòng nhập tên mẫu quy trình muốn lưu.");
      return;
    }
    if (steps.length === 0) {
      showError("Quy trình hiện tại đang không có bước nào để lưu.");
      return;
    }
    const newPresetId = "user-preset-" + Date.now();
    const newPreset: Preset = {
      id: newPresetId,
      name: presetName.trim(),
      description: presetDesc.trim() || `Bản ghi quy trình tùy chỉnh gồm ${steps.length} bước.`,
      steps: JSON.parse(JSON.stringify(steps))
    };
    
    setPresets(prev => [...prev, newPreset]);
    setActivePresetId(newPresetId);
    setPresetName("");
    setPresetDesc("");
    setShowSavePresetForm(false);
    showToast(`✓ Đã lưu mẫu kịch bản "${newPreset.name}" thành công!`);
  };

  // Delete a specific custom preset
  const handleDeletePreset = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const confirmed = window.confirm("Xác nhận xóa mẫu quy trình cài sẵn tự chọn này?");
    if (!confirmed) return;
    
    setPresets(prev => {
      const filtered = prev.filter(p => p.id !== id);
      // Fallback state if deleting the active one
      if (activePresetId === id && filtered.length > 0) {
        setActivePresetId(filtered[0].id);
        setSteps(JSON.parse(JSON.stringify(filtered[0].steps)));
      }
      return filtered;
    });
    showToast("Đã xóa mẫu kịch bản.");
  };

  // Helper file uploader parser
  const handleFileRead = (file: File) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      const text = e.target?.result;
      if (typeof text === "string") {
        setInitialInput(text);
        showToast(`✓ Đã tải nội dung văn bản từ tệp "${file.name}"!`);
      }
    };
    reader.onerror = () => {
      showError("Có lỗi xảy ra khi đọc tệp văn bản này.");
    };
    reader.readAsText(file);
  };

  // File input change handler
  const handleFileInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      handleFileRead(file);
    }
  };

  // Copy helper
  const handleCopyText = (text: string, stepId: string) => {
    if (!text) return;
    navigator.clipboard.writeText(text)
      .then(() => {
        setCopiedStepId(stepId);
        showToast("✓ Đã sao chép phản hồi thành công!");
        setTimeout(() => setCopiedStepId(null), 2000);
      })
      .catch(() => {
        showError("Không thể tự động sao chép. Vui lòng chọn văn bản và nhấn Ctrl+C.");
      });
  };

  // Reordering controls
  const moveStepUp = (index: number) => {
    if (index === 0) return;
    const newSteps = [...steps];
    const temp = newSteps[index];
    newSteps[index] = newSteps[index - 1];
    newSteps[index - 1] = temp;
    setSteps(newSteps);

    if (activePresetId) {
      setPresets(prev => prev.map(p => {
        if (p.id === activePresetId) {
          return {
            ...p,
            steps: JSON.parse(JSON.stringify(newSteps))
          };
        }
        return p;
      }));
    }
  };

  const moveStepDown = (index: number) => {
    if (index === steps.length - 1) return;
    const newSteps = [...steps];
    const temp = newSteps[index];
    newSteps[index] = newSteps[index + 1];
    newSteps[index + 1] = temp;
    setSteps(newSteps);

    if (activePresetId) {
      setPresets(prev => prev.map(p => {
        if (p.id === activePresetId) {
          return {
            ...p,
            steps: JSON.parse(JSON.stringify(newSteps))
          };
        }
        return p;
      }));
    }
  };

  const deleteStep = (id: string) => {
    const freshSteps = steps.filter(s => s.id !== id);
    setSteps(freshSteps);
    if (selectedStepIdForView === id) setSelectedStepIdForView(null);

    if (activePresetId) {
      setPresets(prev => prev.map(p => {
        if (p.id === activePresetId) {
          return {
            ...p,
            steps: JSON.parse(JSON.stringify(freshSteps))
          };
        }
        return p;
      }));
    }
  };

  const startEditStep = (step: PromptStep) => {
    setEditingStepId(step.id);
    setEditTitle(step.title);
    setEditPrompt(step.prompt);
  };

  const saveEditedStep = () => {
    if (!editingStepId) return;
    const freshSteps = steps.map(s => {
      if (s.id === editingStepId) {
        return { ...s, title: editTitle, prompt: editPrompt };
      }
      return s;
    });
    setSteps(freshSteps);

    // Synchronize modifications with the currently active preset
    if (activePresetId) {
      setPresets(prev => prev.map(p => {
        if (p.id === activePresetId) {
          return {
            ...p,
            steps: JSON.parse(JSON.stringify(freshSteps))
          };
        }
        return p;
      }));
    }

    setEditingStepId(null);
    showToast("Đã lưu cập nhật bước!");
  };

  const updateStepPromptOnly = (id: string, newPrompt: string) => {
    const updated = steps.map(s => {
      if (s.id === id) {
        return { ...s, prompt: newPrompt };
      }
      return s;
    });
    setSteps(updated);

    // Synchronize modifications with the currently active preset
    if (activePresetId) {
      setPresets(prev => prev.map(p => {
        if (p.id === activePresetId) {
          return {
            ...p,
            steps: JSON.parse(JSON.stringify(updated))
          };
        }
        return p;
      }));
    }
  };

  const runWorkflowFromIndex = (index: number) => {
    if (index < 0 || index >= steps.length) return;
    
    // Warn and abort active handles if any
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
    }
    
    setIsPaused(false);
    isPausedRef.current = false;
    
    // Clear status and results of subsequent steps, set target step to "running" state
    const newSteps = steps.map((s, idx) => {
      if (idx === index) {
        return { ...s, status: "idle" as const, result: "" };
      }
      if (idx > index) {
        return { ...s, status: "idle" as const, result: "" };
      }
      return s;
    });
    
    setSteps(newSteps);
    stepsRef.current = newSteps;
    
    // Slight timeout to let abort settle and then execute the step
    setTimeout(() => {
      runStep(index);
      showToast(`Đang chạy lại quy trình từ bước: ${steps[index].title}`);
    }, 200);
  };

  const addNewStep = () => {
    if (!newStepTitle.trim() || !newStepPrompt.trim()) {
      showError("Vui lòng nhập đầy đủ tiêu đề và câu lệnh cho bước mới.");
      return;
    }
    const newStepObj: PromptStep = {
      id: "step-custom-" + Date.now(),
      title: `${steps.length + 1}. ${newStepTitle.trim()}`,
      prompt: newStepPrompt.trim(),
      status: "idle",
      result: ""
    };
    const updatedSteps = [...steps, newStepObj];
    setSteps(updatedSteps);

    if (activePresetId) {
      setPresets(prev => prev.map(p => {
        if (p.id === activePresetId) {
          return {
            ...p,
            steps: JSON.parse(JSON.stringify(updatedSteps))
          };
        }
        return p;
      }));
    }

    setNewStepTitle("");
    setNewStepPrompt("");
    setShowAddForm(false);
    showToast("Đã thêm bước mới vào chuỗi quy trình!");
  };

  // Manual update of result (if client wants to edit intermediate content)
  const handleUpdateStepResult = (id: string, updatedResult: string) => {
    const updated = steps.map(s => {
      if (s.id === id) {
        return { ...s, result: updatedResult };
      }
      return s;
    });
    setSteps(updated);
  };

  // Reset entire process status
  const handleResetWorkflow = () => {
    const confirmed = window.confirm("Xác nhận đặt lại trạng thái? Tất cả dữ liệu phản hồi đã tạo của các bước trên giao diện sẽ được xóa để chạy lại từ đầu.");
    if (!confirmed) return;
    
    const cleared = steps.map(s => ({
      ...s,
      status: "idle" as const,
      result: ""
    }));
    setSteps(cleared);
    setCurrentRunningIndex(null);
    setIsPaused(false);
    setSelectedStepIdForView(null);
    showToast("Hệ thống đã reset. Sẵn sàng thực hiện từ bước đầu tiên.");
  };

  // Free direct chat message sender
  const handleSendFreeChatMessage = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!freeChatInput.trim() || isFreeChatGenerating) return;

    if (!currentUser) {
      showError("⚠️ Vui lòng đăng nhập để sử dụng chức năng này.");
      return;
    }

    const userMessageText = freeChatInput.trim();
    const requiredCredits = userMessageText.length;

    // Check credits balance (skip for admin)
    if (!currentUser.isAdmin && currentUser.credits < requiredCredits) {
      showError(`⚠️ Không đủ Credit! Đoạn chat cần ${requiredCredits} Credits nhưng bạn chỉ có ${currentUser.credits}. Vui lòng nạp thêm!`);
      setShowRefillModal(true);
      return;
    }

    setFreeChatInput("");
    setIsFreeChatGenerating(true);

    const userMsg = {
      id: `usr-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`,
      role: "user" as const,
      text: userMessageText,
      timestamp: Date.now()
    };

    setFreeChatHistory(prev => [...prev, userMsg]);
    const cleanHistory = freeChatHistory.map(m => ({ role: m.role, text: m.text }));

    try {
      const response = await fetch("/api/gemini/free-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModel,
          prompt: userMessageText,
          history: cleanHistory,
          input: initialInput
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData?.error || "Không thể nhận phản hồi từ Gemini.");
      }

      const data = await response.json();
      
      // Deduct credits on successful call start
      await deductCredits(requiredCredits);

      const modelMsgId = `gem-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      const modelMsg = {
        id: modelMsgId,
        role: "model" as const,
        text: data.result,
        timestamp: Date.now(),
        images: [],
        videos: []
      };

      setFreeChatHistory(prev => [...prev, modelMsg]);
      
      // Update specific message helper
      const updateMessageMedia = (msgId: string, image?: string, video?: string) => {
        setFreeChatHistory(prev => prev.map(m => {
          if (m.id === msgId) {
            const updated = { ...m };
            if (image) {
              updated.text = updated.text.replace('[Đang khởi tạo ảnh...]', '');
              updated.images = [...(updated.images || []), image];
            }
            if (video) {
              updated.text = updated.text.replace('[Đang khởi tạo video...]', '');
              updated.videos = [...(updated.videos || []), video];
            }
            return updated;
          }
          return m;
        }));
      };

      // Background generation of images
      if (data.imagesToGen && data.imagesToGen.length > 0) {
        data.imagesToGen.forEach(async (imgPrompt: string) => {
          try {
            const imgRes = await fetch("/api/gemini/generate-image", {
               method: "POST", headers: { "Content-Type": "application/json" },
               body: JSON.stringify({ prompt: imgPrompt, model: "gemini-3.1-flash-image", aspectRatio: "16:9" })
            });
            const imgData = await imgRes.json();
            if (imgData.imageUrl || imgData.base64) {
               const finalUrl = imgData.imageUrl || `data:${imgData.mimeType || 'image/jpeg'};base64,${imgData.base64}`;
               updateMessageMedia(modelMsgId, finalUrl, undefined);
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
               updateMessageMedia(modelMsgId, undefined, videoUrl);
            }
          } catch(e) { console.error(e); }
        });
      }
    } catch (err: any) {
      console.error("Free chat call failed:", err);
      const errorMsg = {
        id: `err-${Date.now()}`,
        role: "model" as const,
        text: `❌ Đã xảy ra lỗi khi gửi yêu cầu đến Gemini: ${err.message || "Hãy thử lại sau."}`,
        timestamp: Date.now()
      };
      setFreeChatHistory(prev => [...prev, errorMsg]);
    } finally {
      setIsFreeChatGenerating(false);
      setTimeout(() => {
        const chatEl = document.getElementById("free-chat-messages");
        if (chatEl) {
          chatEl.scrollTop = chatEl.scrollHeight;
        }
      }, 100);
    }
  };

  const handleRerunFreeChatMessage = async (index: number, newText?: string) => {
    if (isFreeChatGenerating) return;

    if (!currentUser) {
      showError("⚠️ Vui lòng đăng nhập để sử dụng chức năng này.");
      return;
    }

    const targetMsg = freeChatHistory[index];
    if (!targetMsg || targetMsg.role !== "user") return;

    const messageText = newText !== undefined ? newText.trim() : targetMsg.text;
    if (!messageText) return;

    const requiredCredits = messageText.length;

    // Check credits balance (skip for admin)
    if (!currentUser.isAdmin && currentUser.credits < requiredCredits) {
      showError(`⚠️ Không đủ Credit! Đoạn chat cần ${requiredCredits} Credits nhưng bạn chỉ có ${currentUser.credits}. Vui lòng nạp thêm!`);
      setShowRefillModal(true);
      return;
    }

    setIsFreeChatGenerating(true);

    const historyPrior = freeChatHistory.slice(0, index);

    const updatedUserMsg = {
      ...targetMsg,
      text: messageText,
      timestamp: Date.now()
    };

    const newHistory = [...historyPrior, updatedUserMsg];
    setFreeChatHistory(newHistory);

    const cleanHistory = historyPrior.map(m => ({ role: m.role, text: m.text }));

    try {
      const response = await fetch("/api/gemini/free-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: selectedModel,
          prompt: messageText,
          history: cleanHistory,
          input: initialInput
        })
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData?.error || "Không thể nhận phản hồi từ Gemini.");
      }

      const data = await response.json();

      // Deduct credits on successful call start
      await deductCredits(requiredCredits);

      const modelMsgId = `gem-${Date.now()}-${Math.random().toString(36).substr(2, 5)}`;
      const modelMsg = {
        id: modelMsgId,
        role: "model" as const,
        text: data.result,
        timestamp: Date.now(),
        images: [],
        videos: []
      };

      setFreeChatHistory([...newHistory, modelMsg]);
      showToast(newText !== undefined ? "Đã cập nhật prompt và tạo lại câu trả lời!" : "Đã chạy lại prompt và làm mới câu trả lời!");

      // Update specific message helper
      const updateMessageMedia = (msgId: string, image?: string, video?: string) => {
        setFreeChatHistory(prev => prev.map(m => {
          if (m.id === msgId) {
            const updated = { ...m };
            if (image) {
              updated.text = updated.text.replace('[Đang khởi tạo ảnh...]', '');
              updated.images = [...(updated.images || []), image];
            }
            if (video) {
              updated.text = updated.text.replace('[Đang khởi tạo video...]', '');
              updated.videos = [...(updated.videos || []), video];
            }
            return updated;
          }
          return m;
        }));
      };

      // Background generation of images
      if (data.imagesToGen && data.imagesToGen.length > 0) {
        data.imagesToGen.forEach(async (imgPrompt: string) => {
          try {
            const imgRes = await fetch("/api/gemini/generate-image", {
               method: "POST", headers: { "Content-Type": "application/json" },
               body: JSON.stringify({ prompt: imgPrompt, model: "gemini-3.1-flash-image", aspectRatio: "16:9" })
            });
            const imgData = await imgRes.json();
            if (imgData.imageUrl || imgData.base64) {
               const finalUrl = imgData.imageUrl || `data:${imgData.mimeType || 'image/jpeg'};base64,${imgData.base64}`;
               updateMessageMedia(modelMsgId, finalUrl, undefined);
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
               updateMessageMedia(modelMsgId, undefined, videoUrl);
            }
          } catch(e) { console.error(e); }
        });
      }
    } catch (err: any) {
      console.error("Free chat rerun failed:", err);
      const errorMsg = {
        id: `err-${Date.now()}`,
        role: "model" as const,
        text: `❌ Đã xảy ra lỗi khi tạo lại phản hồi: ${err.message || "Hãy thử lại sau."}`,
        timestamp: Date.now()
      };
      setFreeChatHistory([...newHistory, errorMsg]);
    } finally {
      setIsFreeChatGenerating(false);
      setTimeout(() => {
        const chatEl = document.getElementById("free-chat-messages");
        if (chatEl) {
          chatEl.scrollTop = chatEl.scrollHeight;
        }
      }, 100);
    }
  };


  // Execution Engine
  const runStep = async (index: number) => {
    // Automatically switch back to Workspace workflow mode when steps start
    setActiveChatTab("workspace");

    if (isPausedRef.current) {
      setCurrentRunningIndex(null);
      return;
    }

    if (!currentUser) {
      showError("⚠️ Vui lòng đăng nhập để sử dụng quy định.");
      setCurrentRunningIndex(null);
      return;
    }

    const requiredCredits = Math.max(1, initialInput.length);
    if (!currentUser.isAdmin && currentUser.credits < requiredCredits) {
      showError(`⚠️ Không đủ Credit! Để vận hành cần ${requiredCredits} Credits (bằng số ký tự Nội dung đầu vào) nhưng tài khoản chỉ còn ${currentUser.credits} Credits. Vui lòng nạp thêm!`);
      setShowRefillModal(true);
      setCurrentRunningIndex(null);
      return;
    }

    setCurrentRunningIndex(index);
    setError(null);

    // Update state to running
    setSteps(prev => prev.map((s, idx) => {
      if (idx === index) return { ...s, status: "running" };
      return s;
    }));

    const currentStep = stepsRef.current[index];
    const previousFinishedSteps = stepsRef.current
      .slice(0, index)
      .map(s => ({ stepName: s.title, result: s.result }));

    // Initialize AbortController for immediately stopping
    const controller = new AbortController();
    abortControllerRef.current = controller;

    try {
      const response = await fetch("/api/gemini/run-step", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          model: selectedModel,
          prompt: currentStep.prompt,
          input: initialInput,
          history: previousFinishedSteps
        }),
      });

      if (!response.ok) {
        const errBody = await response.json();
        throw new Error(errBody?.error || "Gemini API trả về lỗi không xác định.");
      }

      const data = await response.json();
      const generatedResult = data.result;

      // Deduct credits on successful execution
      await deductCredits(requiredCredits);

      // Update state to completed
      setSteps(prev => prev.map((s, idx) => {
        if (idx === index) return { ...s, status: "completed", result: generatedResult };
        return s;
      }));

      // Set viewed step
      setSelectedStepIdForView(currentStep.id);

      // Chain logic
      const nextIndex = index + 1;
      if (nextIndex < stepsRef.current.length) {
        if (executionMode === "auto") {
          // Pause check before recursion
          setTimeout(() => {
            runStep(nextIndex);
          }, 600);
        } else {
          // Manual mode pauses after each step
          setCurrentRunningIndex(null);
          showToast(`Bước [${currentStep.title}] hoàn thành! Đang tạm dừng theo chế độ Từng bước.`);
        }
      } else {
        // Complete last step
        setCurrentRunningIndex(null);
        showToast("🎉 Toàn bộ quy trình tuần tự đã hoàn thành xuất sắc!");
      }

    } catch (err: any) {
      if (err.name === "AbortError") {
        console.log("Quy trình đã được hủy ngang bới AbortController.");
        return;
      }
      console.error(err);
      setSteps(prev => prev.map((s, idx) => {
        if (idx === index) return { ...s, status: "failed" };
        return s;
      }));
      setCurrentRunningIndex(null);
      showError(`Cản trở tại [${currentStep.title}]: ${err.message}`);
    } finally {
      // Clear current ref if matches this controller to avoid stale references
      if (abortControllerRef.current === controller) {
        abortControllerRef.current = null;
      }
    }
  };


  const handleStartWorkflow = () => {
    if (!initialInput.trim()) {
      showError("Vui lòng điền nội dung cần làm khởi đầu trước!");
      return;
    }

    if (steps.length === 0) {
      showError("Vui lòng thêm ít nhất một bước xử lý.");
      return;
    }

    setIsPaused(false);
    
    // Find the first non-completed step or start from standard index 0
    let startIndex = 0;
    const firstIdleOrFailedIdx = steps.findIndex(s => s.status === "idle" || s.status === "failed");
    if (firstIdleOrFailedIdx !== -1) {
      startIndex = firstIdleOrFailedIdx;
    } else {
      // Re-run all if completed
      const allCompleted = steps.every(s => s.status === "completed");
      if (allCompleted) {
        const confirmRe = window.confirm("Tất cả các bước đã hoàn tất. Bạn có muốn chạy lại toàn bộ từ bước 1 không?");
        if (confirmRe) {
          const cleared = steps.map(s => ({ ...s, status: "idle" as const, result: "" }));
          setSteps(cleared);
          // Wait state layout synchronization
          setTimeout(() => runStep(0), 200);
          return;
        } else {
          return;
        }
      }
    }

    runStep(startIndex);
  };

  const handlePauseWorkflow = () => {
    setIsPaused(true);
    showToast("Yêu cầu tạm dừng đã được ghi nhận. Quy trình sẽ dừng sau khi bước hiện tại chạy xong.");
  };

  const handleEmergencyStop = () => {
    if (currentRunningIndex !== null) {
      // Cancel active HTTP call via AbortController
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      
      const runningIdx = currentRunningIndex;
      setSteps(prev => prev.map((s, idx) => {
        if (idx === runningIdx) {
          // Revert step state back to standard idle state
          return { ...s, status: "idle" as const };
        }
        return s;
      }));
      
      setCurrentRunningIndex(null);
      setIsPaused(false);
      showToast("🛑 ĐÃ DỪNG KHẨN CẤP QUY TRÌNH THÀNH CÔNG!");
    }
  };

  const activeStepForView = steps.find(s => s.id === selectedStepIdForView);

  // Compute stats
  const completedCount = steps.filter(s => s.status === "completed").length;
  const progressPercent = steps.length > 0 ? Math.round((completedCount / steps.length) * 100) : 0;

  // Filtered credit refill requests history
  const filteredHistory = refillHistory.filter(item => {
    if (!currentUser) return false;
    if (currentUser.isAdmin) {
      if (!historySearchQuery.trim()) return true;
      return item.email.toLowerCase().includes(historySearchQuery.toLowerCase());
    }
    return true;
  });

  const formatTime = (isoString?: string) => {
    if (!isoString) return "N/A";
    try {
      const d = new Date(isoString);
      return d.toLocaleString("vi-VN", {
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit'
      });
    } catch (_) {
      return "N/A";
    }
  };

  const filteredAdminUsers = React.useMemo(() => {
    if (!adminUserSearch.trim()) return adminUsers;
    const q = adminUserSearch.toLowerCase().trim();
    return adminUsers.filter(u => u.email.toLowerCase().includes(q));
  }, [adminUsers, adminUserSearch]);

  return (
    <div id="app-root" className="min-h-screen bg-[#E4E3E0] text-[#141414] font-sans selection:bg-[#141414] selection:text-[#E4E3E0] border-[8px] sm:border-[12px] border-[#141414] flex flex-col">
      {/* Toast notifications */}
      {successMessage && (
        <div id="toast-success" className="fixed top-5 right-5 z-50 flex items-center gap-3 bg-[#141414] border-2 border-[#141414] text-[#E4E3E0] px-4 py-3 rounded-none shadow-[4px_4px_0px_0px_rgba(0,0,0,0.45)] animate-bounce font-mono text-xs uppercase font-bold">
          <Check className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{successMessage}</span>
        </div>
      )}
      
      {error && (
        <div id="toast-error" className="fixed top-5 right-5 z-50 flex items-center gap-3 bg-rose-950 border-2 border-[#141414] text-rose-100 px-4 py-3 rounded-none shadow-[4px_4px_0px_0px_rgba(0,0,0,0.45)] animate-pulse font-mono text-xs uppercase">
          <X className="w-4 h-4 text-rose-300 shrink-0" />
          <span>{error}</span>
          <button onClick={() => setError(null)} className="text-rose-200 hover:text-white ml-2">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Centered persistent ban notification popup */}
      {banMessageText && (
        <div className="fixed inset-0 z-[1000] flex items-center justify-center p-4 bg-black/80 backdrop-blur-md">
          <div className="relative w-full max-w-[420px] bg-white border-[4px] border-[#141414] p-6 shadow-[8px_8px_0px_#141414] text-center font-sans">
            {/* Direct close button (x mark) at top-right corner */}
            <button 
              onClick={() => setBanMessageText(null)}
              className="absolute top-2 right-2 p-1.5 hover:bg-neutral-100 border border-transparent hover:border-[#141414] text-[#141414] transition-all cursor-pointer font-bold"
              style={{ fontSize: '18px', lineBreak: 'anywhere' }}
              title="Đóng thông báo"
            >
              ✕
            </button>
            <div className="flex flex-col items-center gap-4 mt-2">
              <div className="w-12 h-12 bg-rose-100 border-2 border-[#141414] rounded-full flex items-center justify-center text-rose-600 animate-pulse">
                <span className="material-symbols-outlined text-[28px] font-bold">warning</span>
              </div>
              <p className="text-sm font-bold text-[#141414] leading-relaxed whitespace-pre-line">
                {banMessageText}
              </p>
              <button
                onClick={() => setBanMessageText(null)}
                className="mt-2 bg-[#141414] hover:bg-neutral-800 text-white font-black text-xs uppercase tracking-wider py-2.5 px-6 border-2 border-[#141414] shadow-[4px_4px_0px_rgba(0,0,0,0.15)] active:translate-y-[1px] cursor-pointer"
              >
                Đồng ý
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Header section */}
      <header id="app-header" className="h-16 border-b-2 border-[#141414] flex items-center justify-between px-6 bg-[#D8D7D3] shrink-0 sticky top-0 z-40">
        <div className="w-full flex items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            <div className="w-8 h-8 bg-[#141414] flex items-center justify-center rounded-none shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)] shrink-0">
              <div className="w-4 h-4 border-2 border-[#E4E3E0] rotate-45"></div>
            </div>
            <div>
              <h1 className="text-base sm:text-lg font-bold tracking-tighter uppercase text-[#141414] leading-tight">
                Sequential Prompt Writer // DocStream
              </h1>
              <span className="text-[11px] uppercase font-mono tracking-tight text-[#141414]/70 hidden sm:inline">
                Chuỗi Phản Hồi Tự Động & Đồng Bộ Google Docs
              </span>
            </div>
          </div>

          {/* Social Sign-In Account controls */}
          <div className="flex items-center gap-3 shrink-0">
            {profile ? (
              <div id="profile-container" className="flex items-center gap-3 bg-[#E4E3E0] border-2 border-[#141414] p-1.5 pr-3 rounded-none shadow-[2px_2px_0px_0px_#141414]">
                {profile.picture ? (
                  <img src={profile.picture} alt={profile.name} className="w-7 h-7 rounded-none object-cover border border-[#141414]" referrerPolicy="no-referrer" />
                ) : (
                  <div className="w-7 h-7 bg-[#141414] rounded-none flex items-center justify-center text-xs font-bold text-white">
                    {profile.name[0]}
                  </div>
                )}
                <div className="text-left shrink-0 max-w-[130px] hidden md:block">
                  <p className="text-[11px] uppercase font-bold text-[#141414]/60 leading-none">Connected</p>
                  <p className="text-xs font-mono font-bold text-[#141414] truncate mt-0.5 leading-tight" title={profile.email}>{profile.name}</p>
                </div>
                <button
                  id="btn-logout"
                  onClick={handleLogoutGoogle}
                  className="p-1 text-[#141414] hover:text-rose-600 hover:scale-105 transition"
                  title="Đăng xuất khỏi Google"
                >
                  <LogOut className="w-4 h-4" />
                </button>
              </div>
            ) : (
              <button
                id="btn-login-google"
                onClick={handleConnectGoogle}
                className="gsi-material-button flex items-center gap-2 bg-white text-neutral-800 px-3 py-1.5 border-2 border-[#141414] rounded-none font-bold text-[11px] hover:bg-[#F2F1EE] active:translate-y-[1px] shadow-[2px_2px_0px_0px_#141414]"
              >
                <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-4.5 h-4.5 shrink-0">
                  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                </svg>
                <span>Google Connection</span>
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Navigation Switcher Rail */}
      <div className="bg-[#D8D7D3] border-b-2 border-[#141414] p-2 flex flex-wrap items-center justify-between gap-3 sticky top-[64px] z-35 select-none shrink-0 font-sans">
        <div className="flex gap-2.5">
          {/* TAB 1: CLOUD ACCOUNT GATEWAY */}
          <button
            onClick={() => setMainNavigationTab("account")}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              mainNavigationTab === "account"
                ? "bg-[#141414] text-white shadow-[2px_2px_0px_#D8D7D3,3px_3px_0px_#141414]"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <User className="w-4 h-4 shrink-0" />
            <span>{currentUser ? "👤 TÀI KHOẢN CLOUD" : "🔑 ĐĂNG NHẬP CLOUD"}</span>
          </button>

          {/* TAB 2: CONTENT WORKSPACE */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("content");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "content"
                ? "bg-[#141414] text-white shadow-[2px_2px_0px_#D8D7D3,3px_3px_0px_#141414]"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <LayoutGrid className="w-4 h-4 shrink-0" />
            <span>📑 CONTENT WORKSPACE {!currentUser && "🔒"}</span>
          </button>
          
          {/* TAB 3: FLOW 2 */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("flow");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "flow"
                ? "bg-amber-400 text-[#141414] shadow-[2px_2px_0px_#141414,3.5px_3.5px_0px_#141414] font-bold"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-amber-800 animate-pulse" />
            <span>🌀 FLOW 2 {!currentUser && "🔒"}</span>
          </button>

          {/* TAB 3.5: FLOW 3 TEST */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("flow3test");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "flow3test"
                ? "bg-amber-500 text-white shadow-[2px_2px_0px_#141414,3.5px_3.5px_0px_#141414] font-bold"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-yellow-300 animate-pulse" />
            <span>🌀 FLOW 3 TEST {!currentUser && "🔒"}</span>
          </button>

          {/* TAB 3.6: FLOW 4 */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("flow4");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "flow4"
                ? "bg-rose-600 text-white shadow-[2px_2px_0px_#141414,3.5px_3.5px_0px_#141414] font-bold"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <Video className="w-4 h-4 shrink-0 text-rose-200 animate-pulse" />
            <span>🚀 FLOW 4 {!currentUser && "🔒"}</span>
          </button>

          {/* SRT TRANSLATOR */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("srt");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "srt"
                ? "bg-emerald-500 text-white shadow-[2px_2px_0px_#141414,3.5px_3.5px_0px_#141414] font-bold"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-emerald-100 animate-pulse" />
            <span>Dịch SRT {!currentUser && "🔒"}</span>
          </button>

          {/* TAB 5: TTS STUDIO */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("tts");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "tts"
                ? "bg-violet-600 text-white shadow-[2px_2px_0px_#141414,3.5px_3.5px_0px_#141414] font-bold"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <Music className="w-4 h-4 shrink-0 text-violet-300 animate-pulse" />
            <span>🎙️ TTS STUDIO {!currentUser && "🔒"}</span>
          </button>

          {/* TAB 6: VIP WORKSPACE */}
          <button
            onClick={() => {
              if (!currentUser) {
                showError("🔒 Vui lòng kết nối / đăng nhập tài khoản đám mây trước để mở khóa phân vùng này!");
                return;
              }
              setMainNavigationTab("vip");
            }}
            className={`px-4 py-2 border-2 border-[#141414] text-[11px] sm:text-xs font-bold uppercase tracking-wider transition-all duration-150 flex items-center gap-1.5 cursor-pointer rounded-none hover:translate-y-[-0.5px] ${
              !currentUser ? "opacity-60 cursor-not-allowed" : ""
            } ${
              mainNavigationTab === "vip"
                ? "bg-fuchsia-600 text-white shadow-[2px_2px_0px_#141414,3.5px_3.5px_0px_#141414] font-bold"
                : "bg-white text-[#141414] hover:bg-neutral-100 shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)]"
            }`}
          >
            <Sparkles className="w-4 h-4 shrink-0 text-fuchsia-300 animate-pulse" />
            <span>💎 VIP {!currentUser && "🔒"}</span>
          </button>
        </div>
        
        <div className="flex items-center gap-2 font-mono text-[11px] font-bold text-neutral-600 bg-[#E4E3E0] px-3 py-1.5 border border-[#141414] shadow-[1px_1px_0px_#141414]">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 inline-block animate-ping"></span>
          <span>Hệ thống:</span>
          <span className="text-[#141414]">GOOGLE AI ENGINE ACTIVE</span>
        </div>


      </div>

      {/* Main Container */}
      <main id="app-body" className="w-full flex-1 flex flex-col lg:flex lg:flex-row gap-0 bg-[#E4E3E0] overflow-hidden select-none">
        
        {/* Dynamic Column Sizing Styles */}
        <style>{`
          @media (min-width: 1024px) {
            .resizable-left {
              width: ${leftWidth}px !important;
              max-width: 600px !important;
              min-width: 220px !important;
              flex-grow: 0 !important;
              flex-shrink: 0 !important;
            }
            .resizable-right {
              width: ${rightWidth}px !important;
              max-width: 800px !important;
              min-width: 250px !important;
              flex-grow: 0 !important;
              flex-shrink: 0 !important;
            }
          }
        `}</style>
        
        {/* TAB 1: CLOUD ACCOUNT GATEWAY / LOGIN GATE */}
        {mainNavigationTab === "account" && (
          <div className="flex-1 w-full flex flex-col lg:grid lg:grid-cols-12 gap-10 bg-[#E4E3E0] p-6 lg:p-12 h-[calc(100vh-190px)] overflow-y-auto font-sans select-none text-left">
            {/* Welcome Banner Partition */}
            <div className="lg:col-span-7 flex flex-col justify-center pr-0 lg:pr-10 border-b-2 lg:border-b-0 lg:border-r border-[#141414]/15 pb-8 lg:pb-0">
              <span className="text-[10px] font-mono font-extrabold tracking-widest text-[#141414]/65 uppercase mb-2 block">
                🔴 PHÂN VÙNG KIỂM SOÁT AN NINH CLOUD
              </span>
              <h2 className="text-3xl lg:text-5xl font-black uppercase tracking-tight text-[#141414] leading-none mb-4">
                VRE Sáng Tạo Đa Phương Tiện
              </h2>
              <p className="text-xs lg:text-sm font-serif italic text-neutral-600 mb-8 leading-relaxed max-w-xl">
                Chào mừng bạn đến với Cổng đăng nhập hợp nhất. Để sử dụng an toàn các tài nguyên đám mây và lưu trữ kịch bản lâu dài, hệ thống yêu cầu xác thực tài khoản đám mây trước khi sử dụng các phòng chế tác tiếp theo.
              </p>
              
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 max-w-xl">
                <div className="border-2 border-[#141414] bg-white p-4 shadow-[4px_4px_0px_#141414] rounded-none transition hover:translate-y-[-1px]">
                  <div className="flex items-center gap-1.5 mb-2 text-indigo-700 font-extrabold text-xs uppercase font-mono">
                    <LayoutGrid className="w-4 h-4" />
                    <span>📑 CONTENT WORKSPACE</span>
                  </div>
                  <p className="text-[11px] text-[#141414]/75 leading-relaxed font-sans">
                    Nơi khởi tạo nội dung, tối ưu hóa prompt đa mô hình Gemini 1.5, 2.0, 2.1 hiệu suất đỉnh cao.
                  </p>
                </div>

                <div className="border-2 border-[#141414] bg-amber-50 p-4 shadow-[4px_4px_0px_#141414] rounded-none transition hover:translate-y-[-1px]">
                  <div className="flex items-center gap-1.5 mb-2 text-amber-800 font-extrabold text-xs uppercase font-mono">
                    <Sparkles className="w-4 h-4 text-amber-600" />
                    <span>🌀 FLOW 2</span>
                  </div>
                  <p className="text-[11px] text-amber-950/75 leading-relaxed font-sans">
                    Vũ trụ sinh hóa ảnh thế hệ Imagen 4 và chế tác video động mượt mà bằng mô hình Veo 3.1.
                  </p>
                </div>
              </div>
            </div>

            {/* Account Detail / Signin Signup form */}
            <div className="lg:col-span-5 flex flex-col justify-center">
              <div className="border-2 border-[#141414] bg-white rounded-none shadow-[6px_6px_0px_0px_#141414] overflow-hidden">
                <div className="bg-[#141414] text-white p-4 border-b-2 border-[#141414] flex items-center justify-between">
                  <div className="flex items-center gap-2 font-bold text-sm uppercase tracking-wider">
                    <User className="w-4 h-4 text-white" />
                    <span>{currentUser ? "👤 Thông tin Tài khoản" : "🔑 Xác thực Đám mây"}</span>
                  </div>
                  {currentUser ? (
                    <span className="text-[10.5px] bg-emerald-500 text-[#141414] font-mono px-2.5 py-0.5 uppercase font-bold tracking-wider animate-pulse">
                      Đã kết nối
                    </span>
                  ) : (
                    <span className="text-[10.5px] bg-rose-500 text-white font-mono px-2.5 py-0.5 uppercase font-bold tracking-wider">
                      Chưa Đăng Nhập
                    </span>
                  )}
                </div>

                <div className="p-6">
                  {currentUser ? (
                    /* LOGGED IN VIEW */
                    <div className="flex flex-col gap-4">
                      <div className="bg-[#FAF9F5] border-2 border-[#141414] p-3 flex flex-col gap-1 shadow-[2px_2px_0px_#141414]">
                        <span className="text-[10.5px] font-bold font-mono text-neutral-500 uppercase">Email kết nối</span>
                        <div className="text-[13px] font-black text-[#141414] font-mono truncate">
                          {currentUser.email}
                        </div>
                      </div>

                      <div className="bg-amber-50 border-2 border-amber-500 p-3.5 flex flex-col gap-1 shadow-[2px_2px_0px_#141414]">
                        <span className="text-[10.5px] font-bold font-mono text-amber-800 uppercase">Tài nguyên Tín dụng khả dụng</span>
                        <div className="flex items-center justify-between">
                          <span className="text-lg font-black text-[#141414] font-mono">
                            {currentUser.isAdmin ? "VÔ HẠN (Hệ thống Admin)" : `${currentUser.credits.toLocaleString("vi-VN")} Cr`}
                          </span>
                          {!currentUser.isAdmin && (
                            <button
                              type="button"
                              onClick={() => {
                                setRefillRequestAmount("");
                                setRefillRequestMsg("");
                                setShowRefillModal(true);
                              }}
                              className="text-xs font-extrabold uppercase bg-amber-400 hover:bg-amber-300 text-[#141414] px-3 py-1.5 border border-[#141414] shadow-[1.5px_1.5px_0px_#141414] cursor-pointer transition rounded-none"
                            >
                              Nạp thêm
                            </button>
                          )}
                        </div>
                      </div>

                      {/* ADMIN WORKSPACE PANEL inside login tab */}
                      {currentUser.isAdmin && (
                        <div className="flex flex-col gap-3 border-2 border-purple-400 bg-purple-50 p-3 shadow-[2px_2px_0px_#141414] text-left">
                          <span className="font-black text-purple-950 font-sans text-xs flex items-center gap-1">
                            <span>👑</span> PHÂN VÙNG QUẢN TRỊ VIÊN SYSTEM
                          </span>
                          <div className="flex flex-col gap-1.5">
                            <input
                              type="email"
                              placeholder="Nhập Email thành viên cần điều chỉnh..."
                              value={adminTargetEmail}
                              onChange={(e) => setAdminTargetEmail(e.target.value)}
                              className="bg-white border border-purple-400 text-xs p-2 font-mono text-purple-950 outline-none w-full shadow-[1px_1px_0px_rgba(0,0,0,0.15)]"
                            />
                            <div className="flex gap-2">
                              <input
                                type="number"
                                placeholder="Tín dụng..."
                                value={adminCreditAmount}
                                onChange={(e) => setAdminCreditAmount(e.target.value)}
                                className="bg-white border border-purple-400 text-xs p-2 font-mono text-[#141414] w-[110px] outline-none shadow-[1px_1px_0px_rgba(0,0,0,0.15)] animate-none"
                              />
                              <button
                                type="button"
                                onClick={handleAdminGrantCredits}
                                disabled={isAdminActionLoading}
                                className="bg-purple-750 hover:bg-purple-800 text-white font-extrabold text-xs uppercase px-3 py-2 flex-1 cursor-pointer transition border border-purple-900 shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.15)] disabled:opacity-50"
                              >
                                {isAdminActionLoading ? "Đang gán..." : "Cấp Tín Dụng"}
                              </button>
                            </div>
                          </div>

                          {refillRequests.length > 0 && (
                            <div className="flex flex-col gap-1.5 border-t border-purple-300 pt-2">
                              <span className="font-extrabold text-purple-950 text-xs uppercase">🔔 {refillRequests.length} YÊU CẦU CHỜ DUYỆT:</span>
                              <div className="flex flex-col gap-1.5 max-h-[160px] overflow-y-auto w-full">
                                {refillRequests.map(req => (
                                  <div key={req.id} className="bg-white border border-purple-300 p-2 flex flex-col gap-1 text-xs w-full">
                                    <div className="flex justify-between font-mono font-bold">
                                      <span className="truncate max-w-[130px] text-purple-950" title={req.email}>{req.email}</span>
                                      <span className="text-emerald-700">+{req.amount} Cr</span>
                                    </div>
                                    {req.message && <p className="italic text-neutral-500 font-serif">"{req.message}"</p>}
                                    <div className="flex gap-2 justify-end mt-1">
                                      <button
                                        type="button"
                                        onClick={() => handleResolveRefillRequest(req.id, req.email, req.amount, "reject")}
                                        className="text-[11px] font-bold text-rose-700 bg-rose-50 hover:bg-rose-100 border border-rose-300 px-2 py-0.5"
                                      >
                                        Từ chối
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => handleResolveRefillRequest(req.id, req.email, req.amount, "approve")}
                                        className="text-[11px] font-bold text-emerald-700 bg-emerald-50 hover:bg-emerald-100 border border-emerald-300 px-2 py-0.5"
                                      >
                                        Duyệt nạp
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            </div>
                          )}
                                     {/* CẤU HÌNH GIỚI HẠN TẠO TÀI KHOẢN THEO NGÀY */}
                          <div className="flex flex-col gap-1.5 border-t border-purple-300 pt-2.5">
                            <span className="font-extrabold text-purple-950 text-xs uppercase flex items-center justify-between">
                              <span>⚙️ GIỚI HẠN TẠO MỚI/NGÀY (Trống = 50):</span>
                            </span>
                            <div className="flex gap-2">
                              <input
                                type="number"
                                placeholder="Mặc định: 50"
                                value={dailyRegisterLimit}
                                onChange={(e) => {
                                  const val = e.target.value;
                                  setDailyRegisterLimit(val === "" ? "" : Number(val));
                                }}
                                className="bg-white border border-purple-400 text-xs p-2 font-mono text-[#141414] w-[110px] outline-none shadow-[1px_1px_0px_rgba(0,0,0,0.15)]"
                              />
                              <button
                                type="button"
                                onClick={() => handleSaveDailyLimit(dailyRegisterLimit)}
                                className="bg-purple-750 hover:bg-purple-800 text-white font-extrabold text-xs uppercase px-3 py-2 flex-1 cursor-pointer transition border border-purple-900 shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.15)]"
                              >
                                Lưu giới hạn
                              </button>
                            </div>
                          </div>

                          {/* DANH SÁCH TÀI KHOẢN ĐÃ TẠO */}
                          <div className="flex flex-col gap-1.5 border-t border-purple-300 pt-2.5">
                            <span className="font-extrabold text-purple-950 text-xs uppercase flex flex-col gap-1">
                              <span className="flex items-center justify-between">
                                <span>👥 QUẢN LÝ THÀNH VIÊN ({filteredAdminUsers.length}/{adminUsers.length}):</span>
                              </span>
                              <input
                                type="text"
                                placeholder="🔍 Tìm email thành viên nhanh..."
                                value={adminUserSearch}
                                onChange={(e) => setAdminUserSearch(e.target.value)}
                                className="bg-white border border-purple-300 text-xs p-1.5 font-sans text-purple-950 outline-none w-full shadow-[1px_1px_0px_rgba(0,0,0,0.1)] placeholder-neutral-400"
                              />
                            </span>
                            <div className="flex flex-col gap-1.5 max-h-[240px] overflow-y-auto w-full dark-scrollbar pr-0.5">
                              {filteredAdminUsers.length === 0 ? (
                                <p className="text-xs italic text-purple-900/60 font-sans">
                                  {adminUsers.length === 0 ? "Đang tải danh sách tài khoản..." : "Không tìm thấy tài khoản phù hợp."}
                                </p>
                              ) : (
                                filteredAdminUsers.map((user) => {
                                  const isActive = user.active !== false;
                                  const isUserAdmin = !!user.isAdmin;
                                  const isActionsExpanded = !!expandedUserActions[user.email];
                                  return (
                                    <div key={user.email} className="bg-white border border-purple-200 p-2 text-xs flex flex-col gap-1 hover:border-purple-400 transition rounded-none">
                                      <div className="flex justify-between items-center gap-1.5 min-w-0">
                                        <div className="flex items-center gap-1 min-w-0 flex-1">
                                          <span className="font-mono font-black text-[#141414] truncate text-[11px]" title={user.email}>
                                            {user.email}
                                          </span>
                                          {isUserAdmin && (
                                            <span className="text-[10px] bg-purple-600 text-white font-mono px-1 rounded font-bold uppercase shrink-0">
                                              Admin
                                            </span>
                                          )}
                                        </div>
                                        <span className={`font-mono font-bold shrink-0 ${isActive ? "text-emerald-700" : "text-rose-600"}`}>
                                          {isActive ? "● Hoạt động" : "○ Tạm dừng"}
                                        </span>
                                      </div>
                                      <div className="flex justify-between items-start gap-1.5">
                                        <div className="flex flex-col gap-0.5">
                                          <span className="text-neutral-500 font-mono">
                                            Credits: {user.credits !== undefined ? user.credits.toLocaleString("vi-VN") : 0} Cr
                                          </span>
                                          <span className="text-[11px] font-mono text-neutral-600">
                                            🔑 PW: <span className="text-purple-900 font-bold bg-purple-50 px-1 border border-purple-200">{user.password || "Null"}</span>
                                          </span>
                                          <span className="text-[10px] text-neutral-500 font-mono mt-0.5 flex items-center gap-0.5" title={user.createdAt}>
                                            📅 Tạo: {formatTime(user.createdAt)}
                                          </span>
                                        </div>
                                        {user.email !== "tquangd2m@gmail.com" && (
                                          <div className="flex gap-1 shrink-0 items-center">
                                            {userEmailToConfirmDelete === user.email ? (
                                              <div className="flex gap-1 items-center">
                                                <button
                                                  type="button"
                                                  onClick={async () => {
                                                    await handleAdminDeleteUser(user.email);
                                                    setUserEmailToConfirmDelete(null);
                                                  }}
                                                  className="bg-red-600 hover:bg-red-700 text-white border border-red-800 px-1.5 py-0.5 font-bold transition text-[10px] cursor-pointer rounded-none animate-pulse"
                                                >
                                                  Xác nhận
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setUserEmailToConfirmDelete(null)}
                                                  className="bg-neutral-200 hover:bg-neutral-300 border border-neutral-400 text-neutral-800 px-1 py-0.5 font-bold transition text-[10px] cursor-pointer rounded-none"
                                                >
                                                  Hủy
                                                </button>
                                              </div>
                                            ) : (
                                              <>
                                                <button
                                                  type="button"
                                                  onClick={() => setExpandedUserActions(prev => ({ ...prev, [user.email]: !isActionsExpanded }))}
                                                  className={`px-1.5 py-0.5 font-bold border transition text-[10px] cursor-pointer rounded-none ${
                                                    isActionsExpanded 
                                                      ? "bg-purple-100 border-purple-400 text-purple-900 font-black" 
                                                      : "bg-purple-50 hover:bg-purple-100 border-purple-300 text-purple-800"
                                                  }`}
                                                >
                                                  {isActionsExpanded ? "Đóng" : "Sửa"}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => handleToggleUserActiveStatus(user.email, !isActive)}
                                                  className={`px-1.5 py-0.5 font-bold border transition text-[10px] cursor-pointer rounded-none ${
                                                    isActive 
                                                      ? "bg-amber-50 hover:bg-amber-100 border-amber-300 text-amber-800" 
                                                      : "bg-emerald-50 hover:bg-emerald-100 border-emerald-300 text-emerald-800"
                                                  }`}
                                                >
                                                  {isActive ? "Dừng" : "Mở"}
                                                </button>
                                                <button
                                                  type="button"
                                                  onClick={() => setUserEmailToConfirmDelete(user.email)}
                                                  className="bg-rose-50 hover:bg-rose-100 border border-rose-300 text-rose-700 px-1.5 py-0.5 font-bold transition text-[10px] cursor-pointer rounded-none"
                                                >
                                                  Xóa
                                                </button>
                                              </>
                                            )}
                                          </div>
                                        )}
                                      </div>

                                      {/* Quick Action Panel for Password and Credit modification (Collapsible) */}
                                      {isActionsExpanded && (
                                        <div className="mt-1.5 pt-1.5 border-t border-dashed border-purple-150 flex flex-col gap-1 bg-purple-50/60 p-1.5">
                                          <div className="flex items-center gap-1">
                                            <span className="text-[10px] font-bold text-purple-900 uppercase tracking-wide shrink-0 w-12">Mật khẩu:</span>
                                            <input
                                              type="text"
                                              placeholder="Đổi PW..."
                                              value={editingUserPw[user.email] || ""}
                                              onChange={(e) => setEditingUserPw(prev => ({ ...prev, [user.email]: e.target.value }))}
                                              className="bg-white border border-purple-300 rounded px-1 py-0.5 text-xs flex-1 outline-none focus:border-purple-600 font-mono"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleAdminChangeUserPassword(user.email)}
                                              className="bg-purple-600 hover:bg-purple-700 text-white text-[10px] font-extrabold px-1.5 py-0.5 transition cursor-pointer shrink-0 uppercase border border-purple-700"
                                            >
                                              Đổi
                                            </button>
                                          </div>
                                          <div className="flex items-center gap-1">
                                            <span className="text-[10px] font-bold text-emerald-800 uppercase tracking-wide shrink-0 w-12">Cộng Cr:</span>
                                            <input
                                              type="number"
                                              placeholder="Số Cr..."
                                              value={addingUserCredits[user.email] || ""}
                                              onChange={(e) => setAddingUserCredits(prev => ({ ...prev, [user.email]: e.target.value }))}
                                              className="bg-white border border-emerald-300 rounded px-1 py-0.5 text-xs flex-1 outline-none focus:border-emerald-600 font-mono"
                                            />
                                            <button
                                              type="button"
                                              onClick={() => handleAdminAddUserCredits(user.email)}
                                              className="bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-extrabold px-1.5 py-0.5 transition cursor-pointer shrink-0 uppercase border border-emerald-700"
                                            >
                                              Cộng
                                            </button>
                                          </div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          </div>
                        </div>
                      )}

                      {/* Transaction diary and history log */}
                      <div className="border border-neutral-200 bg-neutral-100/50 p-3">
                        <button
                          type="button"
                          onClick={() => setShowHistorySection(!showHistorySection)}
                          className="w-full text-center text-xs font-bold uppercase tracking-wider text-neutral-600 hover:text-[#141414] py-1.5 border border-dashed border-[#141414]/20 bg-white cursor-pointer flex items-center justify-center gap-1.5"
                        >
                          <History className="w-3.5 h-3.5 text-neutral-500" />
                          <span>{showHistorySection ? "Ẩn lịch sử nạp" : "Xem lịch sử nạp cả ở admin"}</span>
                        </button>

                        {showHistorySection && (
                          <div className="flex flex-col gap-1.5 max-h-[160px] overflow-y-auto mt-2 border-t border-neutral-200 pt-2 text-left w-full">
                            <span className="text-[11px] font-bold font-mono tracking-wider uppercase text-neutral-500 border-b pb-0.5 mb-1 block">
                              Nhật ký Giao dịch Nạp Tín Dụng:
                            </span>
                            {refillHistory.length === 0 ? (
                              <span className="text-xs italic text-[#141414]/50 text-center block py-2">Chưa có bản ghi giao dịch nào.</span>
                            ) : (
                              <div className="flex flex-col gap-1 w-full">
                                {refillHistory.map(h => (
                                  <div key={h.id} className="text-[11px] font-mono border-b border-neutral-150 py-1.5 flex flex-col text-left w-full">
                                    <div className="flex justify-between font-bold">
                                      <span className={h.status === "approved" ? "text-emerald-700 font-bold" : h.status === "rejected" ? "text-rose-700 font-bold" : "text-amber-700 font-bold"}>
                                        {h.status === "approved" ? "🟩 Đã Duyệt" : h.status === "rejected" ? "🟥 Đã Từ Chối" : "🟨 Đang Chờ"}: +{h.amount} Cr
                                      </span>
                                      <span className="text-neutral-400">
                                        {h.createdAt ? new Date(h.createdAt).toLocaleDateString("vi-VN", {day: "numeric", month: "numeric", hour: "2-digit", minute:"2-digit"}) : ""}
                                      </span>
                                    </div>
                                    <span className="text-[10px] text-neutral-500 truncate w-full">Đăng ký bởi: {h.email}</span>
                                    {h.adminComment && <span className="text-[10px] font-serif text-[#141414]/60 italic">Ý kiến admin: "{h.adminComment}"</span>}
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      <div className="flex flex-col gap-2 w-full mt-2">
                        {showChangePassword && (
                          <form onSubmit={handleChangePassword} className="flex flex-col gap-2 p-3 bg-white border border-[#141414] shadow-[2px_2px_0px_#ccc] animate-fade-in text-left">
                            <div className="flex flex-col gap-1">
                              <label className="text-[10px] font-bold uppercase font-mono text-neutral-500">Mật khẩu cũ:</label>
                              <input
                                type="password"
                                value={oldPasswordValue}
                                onChange={(e) => setOldPasswordValue(e.target.value)}
                                placeholder="Nhập mật khẩu hiện tại..."
                                className="bg-neutral-50 border border-[#141414] text-xs p-2 font-mono text-[#141414] focus:outline-none focus:border-indigo-600 w-full"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label className="text-[10px] font-bold uppercase font-mono text-neutral-500">Mật khẩu mới:</label>
                              <input
                                type="password"
                                value={newPasswordValue}
                                onChange={(e) => setNewPasswordValue(e.target.value)}
                                placeholder="Từ 5 ký tự..."
                                className="bg-neutral-50 border border-[#141414] text-xs p-2 font-mono text-[#141414] focus:outline-none focus:border-indigo-600 w-full"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label className="text-[10px] font-bold uppercase font-mono text-neutral-500">Nhập lại mật khẩu:</label>
                              <input
                                type="password"
                                value={confirmNewPasswordValue}
                                onChange={(e) => setConfirmNewPasswordValue(e.target.value)}
                                placeholder="Xác nhận lại mật khẩu..."
                                className="bg-neutral-50 border border-[#141414] text-xs p-2 font-mono text-[#141414] focus:outline-none focus:border-indigo-600 w-full"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={isChangingPassword}
                              className="w-full bg-amber-400 hover:bg-amber-300 border border-[#141414] text-[#141414] font-bold uppercase py-2 transition disabled:opacity-50 text-[10px] flex items-center justify-center cursor-pointer mt-1"
                            >
                              {isChangingPassword && <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" />}
                              <span>Lưu Mật Khẩu Khẩu</span>
                            </button>
                          </form>
                        )}
                        <div className="flex gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              setShowChangePassword(!showChangePassword);
                              setNewPasswordValue("");
                              setConfirmNewPasswordValue("");
                            }}
                            className="flex-1 bg-white hover:bg-neutral-100/80 text-[#141414] font-bold uppercase tracking-wider py-2.5 border border-black rounded-none text-[10px] cursor-pointer text-center transition flex items-center justify-center shadow-[2px_2px_0px_#ccc]"
                          >
                            <span>{showChangePassword ? "Hủy" : "Đổi Mật Khẩu"}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleLogoutEmail}
                            disabled={isAuthActionLoading}
                            className="flex-1 bg-[#141414] hover:bg-neutral-800 disabled:opacity-50 text-white font-bold uppercase tracking-wider py-2.5 border border-black rounded-none text-[10px] cursor-pointer text-center transition flex items-center justify-center shadow-[2px_2px_0px_#ccc]"
                          >
                            {isAuthActionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin mr-1" /> : <LogOut className="w-3.5 h-3.5 text-white/90 mr-1" />}
                            <span>Đăng xuất</span>
                          </button>
                        </div>
                      </div>
                    </div>
                  ) : (
                    /* SIGN IN / SIGN UP FORM VIEW */
                    <div className="flex flex-col gap-4 text-left">
                      <div className="flex flex-col gap-1">
                        <label className="text-[9px] font-bold uppercase font-mono tracking-wider text-neutral-500">Email Cloud:</label>
                        <input
                          type="email"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          placeholder="Nhập email kết nối..."
                          className="bg-neutral-50 border-2 border-[#141414] text-xs p-2.5 focus:outline-none focus:border-indigo-600 font-mono text-[#141414] w-full"
                        />
                      </div>

                      <div className="flex flex-col gap-1">
                        <label className="text-[9px] font-bold uppercase font-mono tracking-wider text-neutral-500">Mật khẩu:</label>
                        <input
                          type="password"
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder="Nhập mật khẩu..."
                          className="bg-neutral-50 border-2 border-[#141414] text-xs p-2.5 focus:outline-none focus:border-indigo-600 font-mono text-[#141414] w-full"
                        />
                      </div>

                      <div className="flex flex-col gap-2.5 mt-2">
                        {isSignUpMode ? (
                          <>
                            <button
                              type="button"
                              onClick={handleRegisterEmail}
                              disabled={isAuthActionLoading}
                              className="w-full bg-[#141414] hover:bg-neutral-800 disabled:opacity-50 text-white font-bold uppercase tracking-wider py-2.5 border-2 border-black rounded-none text-xs shadow-[3px_3px_0px_0px_#ccc] transition active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              {isAuthActionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                              <span>Tạo tài khoản mới</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsSignUpMode(false)}
                              className="text-xs text-neutral-500 hover:text-[#141414] text-center font-bold underline cursor-pointer mt-1"
                            >
                              Đã có tài khoản đám mây? Nhấn để Đăng nhập
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              type="button"
                              onClick={handleLoginEmail}
                              disabled={isAuthActionLoading}
                              className="w-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#141414] font-bold uppercase tracking-wider py-2.5 border-2 border-[#141414] rounded-none text-xs shadow-[3.5px_3.5px_0px_0px_#141414] transition active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1.5"
                            >
                              {isAuthActionLoading && <Loader2 className="w-4 h-4 animate-spin" />}
                              <span>Đăng nhập hệ thống VRE</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsSignUpMode(true)}
                              className="text-xs text-neutral-500 hover:text-[#141414] text-center font-bold underline cursor-pointer mt-1"
                            >
                              Chưa có tài khoản? Nhấn để Đăng ký thành viên
                            </button>
                            <button
                              type="button"
                              onClick={handleForgotPasswordEmail}
                              className="text-xs text-rose-500 hover:text-rose-700 text-center font-bold underline cursor-pointer mt-1 border border-dashed border-rose-200 py-1"
                            >
                              Quên mật khẩu? Lấy lại mật khẩu
                            </button>
                            {forgotPasswordResult && (
                              <div className="mt-2 p-2 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold text-center">
                                {forgotPasswordResult}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* COL 1: LEFT PANEL - CONFIGURATIONS (Drag Resizable) */}
        {mainNavigationTab === "content" && (
          <div className="resizable-left w-full flex flex-col gap-0 border-r-2 border-[#141414] bg-[#E4E3E0] p-5 h-[550px] lg:h-[calc(100vh-190px)] overflow-y-auto shrink-0 transition-all duration-300">
          <div className="flex flex-col gap-0 pr-1.5 w-full pb-10">

            {/* BLOCK CÂN ĐỐI SỐ DƯ TÀI KHOẢN (CREDIT BALANCE BOX & REFILL TRIGGER) */}
            <div className="border-2 border-[#141414] bg-amber-100 p-4 shadow-[3px_3px_0px_#141414] mb-5 flex flex-col gap-2.5 select-none animate-fade-in">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1.5 min-w-0">
                  <div className="w-5 h-5 rounded-full bg-[#141414] flex items-center justify-center shrink-0">
                    <span className="text-yellow-400 font-mono text-xs font-black">💰</span>
                  </div>
                  <span className="text-[11px] font-black font-sans uppercase tracking-tight text-[#141414]/90 truncate">
                    SỐ DƯ TÀI KHOẢN
                  </span>
                </div>
                {currentUser && currentUser.isAdmin && (
                  <span className="text-[10px] bg-[#141414] text-[#E4E3E0] px-1 font-bold rounded uppercase shrink-0">
                    Admin
                  </span>
                )}
              </div>
              
              <div className="flex items-end justify-between gap-1.5 mt-0.5">
                <div className="flex flex-col min-w-0 flex-1">
                  <span className="text-[17px] font-mono font-black text-[#141414] tracking-tight truncate">
                    {currentUser 
                      ? currentUser.credits.toLocaleString("vi-VN") 
                      : "0"
                    } <span className="text-xs font-bold text-neutral-600">Cr</span>
                  </span>
                  <span className="text-[8.5px] font-sans italic text-neutral-500 mt-0.5 whitespace-nowrap">
                    Dùng cho tạo ảnh & video
                  </span>
                </div>
                
                <button
                  type="button"
                  onClick={() => setShowRefillModal(true)}
                  className="bg-purple-700 hover:bg-purple-800 text-white font-mono font-black text-[9.5px] uppercase py-1.5 px-3 border-2 border-[#141414] shadow-[2px_2px_0px_#141414] active:translate-x-[0.5px] active:translate-y-[0.5px] cursor-pointer shrink-0 rounded-none"
                >
                  ⚡ Nạp thêm
                </button>
              </div>
            </div>

            {/* Card: Cloud Account Management */}
            {false && (
              <div 
                id="card-user-account" 
                className="border-2 border-[#141414] bg-white rounded-none shadow-[4px_4px_0px_0px_#141414] overflow-hidden mb-5 select-none font-sans"
              >
              <div 
                onClick={() => setPanelAccountExpanded(!panelAccountExpanded)}
                className="p-4 bg-[#141414] text-white border-b-2 border-[#141414] flex items-center justify-between cursor-pointer hover:bg-neutral-800 transition"
              >
                <div className="flex items-center gap-2">
                  {panelAccountExpanded ? (
                    <ChevronDown className="w-4 h-4 text-white" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-white" />
                  )}
                  <User className="w-3.5 text-white/90" />
                  <h3 className="text-xs font-bold uppercase tracking-wider text-white">
                    Tài khoản Đám mây
                  </h3>
                </div>
                {currentUser ? (
                  <span className="text-[10px] bg-emerald-500 text-[#141414] font-mono px-1.5 py-0.5 uppercase font-bold shrink-0">
                    Online
                  </span>
                ) : (
                  <span className="text-[10px] bg-amber-500 text-[#141414] font-mono px-1.5 py-0.5 uppercase font-bold shrink-0">
                    Local
                  </span>
                )}
              </div>

              {panelAccountExpanded && (
                <div className="p-4 flex flex-col gap-3 border-t border-transparent bg-white">
                  {isAuthLoading ? (
                    <div className="flex flex-col items-center justify-center py-4 gap-2">
                      <Loader2 className="w-6 h-6 text-[#141414] animate-spin" />
                      <span className="text-xs font-mono text-neutral-500 uppercase">Đang đồng bộ...</span>
                    </div>
                  ) : currentUser ? (
                    <div className="flex flex-col gap-3">
                      <div className="bg-[#FAF9F5] border-2 border-[#141414] p-3 shadow-[2px_2px_0px_0px_#141414]">
                        <p className="text-[11px] uppercase font-bold text-neutral-500 font-mono">ĐỒNG BỘ CLOUD ĐANG HOẠT ĐỘNG</p>
                        <p className="text-xs font-bold text-[#141414] truncate font-mono mt-1" title={currentUser.email || ""}>
                          👤 {currentUser.email}
                        </p>
                      </div>

                      <div className="bg-amber-100 border-2 border-[#141414] p-3 shadow-[2px_2px_0px_0px_#141414] flex flex-col gap-1">
                        <span className="text-[11px] uppercase font-bold font-mono tracking-wider text-amber-900">SỐ DƯ CREDIT HIỆN CÓ:</span>
                        <div className="flex items-baseline justify-between">
                          <span className="text-sm font-black text-[#141414] font-mono">
                            {currentUser.isAdmin ? "Vô hạn (ADMIN)" : `${currentUser.credits.toLocaleString("vi-VN")} Cr`}
                          </span>
                          {!currentUser.isAdmin && (
                            <button
                              type="button"
                              onClick={() => setShowRefillModal(true)}
                              className="text-[11px] font-bold underline text-[#141414] hover:text-amber-800 cursor-pointer uppercase tracking-wider"
                            >
                              Yêu cầu nạp
                            </button>
                          )}
                        </div>
                      </div>

                      {/* ADMIN OPTION BLOCK */}
                      {currentUser.isAdmin && (
                        <div className="border-2 border-[#141414] bg-neutral-100 p-3 flex flex-col gap-2 shadow-[2px_2px_0px_0px_#141414]">
                          <span className="text-xs uppercase font-bold font-mono text-purple-900 flex items-center justify-between w-full">
                            <span className="flex items-center gap-1">👑 BAN QUẢN TRỊ (ADMIN)</span>
                            {refillRequests.length > 0 && (
                              <span className="bg-rose-500 text-white text-[10px] font-black px-1.5 py-0.2 animate-pulse uppercase tracking-wider shrink-0 shadow-[1px_1px_0px_#141414]">
                                MỚI: {refillRequests.length} Yêu cầu nạp!
                              </span>
                            )}
                          </span>
                          <p className="text-xs text-neutral-600 font-sans leading-tight">
                            Hãy cấp thêm credit cho các tài khoản thành viên khác tại đây:
                          </p>

                          <div className="flex flex-col gap-1">
                            <label className="text-[10.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Email thành viên:</label>
                            <input
                              type="email"
                              value={adminTargetEmail}
                              onChange={(e) => setAdminTargetEmail(e.target.value)}
                              placeholder="user-email@gmail.com"
                              className="bg-white border border-[#141414] text-xs p-1 text-[#141414] focus:outline-none focus:border-purple-600 font-mono"
                            />
                          </div>

                          <div className="flex flex-col gap-1">
                            <label className="text-[10.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Số lượng Credit:</label>
                            <input
                              type="number"
                              value={adminCreditAmount}
                              onChange={(e) => setAdminCreditAmount(e.target.value)}
                              placeholder="ví dụ: 10000"
                              className="bg-white border border-[#141414] text-xs p-1 text-[#141414] focus:outline-none focus:border-purple-600 font-mono"
                            />
                          </div>

                          <button
                            type="button"
                            onClick={handleAdminGrantCredits}
                            disabled={isAdminActionLoading}
                            className="bg-purple-500 hover:bg-purple-400 border border-[#141414] text-[#141414] font-black text-xs uppercase py-1.5 transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer"
                          >
                            {isAdminActionLoading && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                            <span>CẤP CREDIT NGAY</span>
                          </button>

                          {/* Yêu cầu nạp credit từ người dùng */}
                          <div className="border-t border-[#141414]/20 pt-2.5 mt-1 flex flex-col gap-2">
                            <span className="text-xs uppercase font-bold font-mono text-amber-700 flex items-center justify-between gap-1">
                              <span className="flex items-center gap-1">
                                <Bell className="w-3 h-3 text-amber-500 animate-bounce text-amber-600" />
                                YÊU CẦU NẠP CHỜ DUYỆT
                              </span>
                              {refillRequests.length > 0 && (
                                <span className="bg-rose-500 text-white font-mono text-[10px] px-1.5 py-0.2 rounded-full animate-pulse">
                                  {refillRequests.length}
                                </span>
                              )}
                            </span>
                            
                            {refillRequests.length === 0 ? (
                              <p className="text-xs text-neutral-500 italic mt-0.5">
                                Chưa có khách hàng nào gửi yêu cầu nạp credit.
                              </p>
                            ) : (
                              <div className="flex flex-col gap-2 max-h-[190px] overflow-y-auto pr-1">
                                {refillRequests.map((req) => (
                                  <div 
                                    key={req.id} 
                                    className="bg-white border border-[#141414] p-2 flex flex-col gap-1 shadow-[2px_2px_0px_#141414]"
                                  >
                                    <div className="flex items-center justify-between gap-1">
                                      <span className="text-[10px] font-bold text-neutral-700 truncate max-w-[130px] font-mono" title={req.email}>
                                        {req.email}
                                      </span>
                                      <span className="text-[11px] font-black text-amber-600 font-mono">
                                        +{req.amount.toLocaleString("vi-VN")} Cr
                                      </span>
                                    </div>
                                    
                                    {req.message && (
                                      <div className="bg-[#FAF9F5] border border-dashed border-[#141414]/10 p-1 text-[10px] text-neutral-600 italic leading-snug break-words font-sans">
                                        💬 {req.message}
                                      </div>
                                    )}

                                    <div className="flex gap-1.5 mt-1 justify-end select-none">
                                      <button
                                        type="button"
                                        disabled={actioningRequestId === req.id}
                                        onClick={() => handleResolveRefillRequest(req.id, req.email, req.amount, "reject")}
                                        className="px-1.5 py-0.5 bg-rose-50 hover:bg-rose-100 text-rose-700 text-[10px] font-bold uppercase border border-[#141414] cursor-pointer"
                                      >
                                        Từ chối
                                      </button>
                                      <button
                                        type="button"
                                        disabled={actioningRequestId === req.id}
                                        onClick={() => handleResolveRefillRequest(req.id, req.email, req.amount, "approve")}
                                        className="px-1.5 py-0.5 bg-emerald-400 hover:bg-emerald-300 text-[#141414] text-[10px] font-bold uppercase border border-[#141414] flex items-center gap-0.5 cursor-pointer"
                                      >
                                        {actioningRequestId === req.id && <Loader2 className="w-2 h-2 animate-spin" />}
                                        Duyệt
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                      )}

                      {/* UNIFIED DEPOSIT HISTORY SECTION */}
                      <div className="border-2 border-[#141414] bg-white text-[#141414] shadow-[2px_2px_0px_0px_#141414] flex flex-col">
                        <button
                          type="button"
                          onClick={() => setShowHistorySection(!showHistorySection)}
                          className="w-full text-left p-3 flex items-center justify-between font-mono text-xs font-bold uppercase transition hover:bg-neutral-50 cursor-pointer"
                        >
                          <span className="flex items-center gap-1.5 text-neutral-800">
                            <History className="w-3.5 h-3.5 text-neutral-600" />
                            LỊCH SỬ NẠP TIỀN
                            {refillHistory.length > 0 && (
                              <span className="bg-[#141414] text-white text-[10px] font-mono px-1.5 pb-0.5 rounded-sm ml-1 select-none">
                                {refillHistory.length}
                              </span>
                            )}
                          </span>
                          {showHistorySection ? <ChevronDown className="w-3.5 h-3.5 text-neutral-500" /> : <ChevronRight className="w-3.5 h-3.5 text-neutral-500" />}
                        </button>

                        {showHistorySection && (
                          <div className="p-3 border-t border-[#141414] bg-neutral-50 flex flex-col gap-2 max-h-[300px] overflow-y-auto">
                            {currentUser.isAdmin && refillHistory.length > 0 && (
                              <div className="mb-1">
                                <input
                                  type="text"
                                  placeholder="🔍 Tìm theo email..."
                                  value={historySearchQuery}
                                  onChange={(e) => setHistorySearchQuery(e.target.value)}
                                  className="w-full bg-white border border-[#141414] text-xs p-1 text-[#141414] focus:outline-none focus:border-amber-500 font-mono"
                                />
                              </div>
                            )}

                            {filteredHistory.length === 0 ? (
                              <p className="text-xs text-neutral-500 py-4 text-center italic">
                                {refillHistory.length === 0 
                                  ? "Chưa có lịch sử nạp tiền." 
                                  : "Không tìm thấy kết quả phù hợp."}
                              </p>
                            ) : (
                              <div className="flex flex-col gap-2">
                                {filteredHistory.map((historyItem) => {
                                  const dateStr = historyItem.createdAt 
                                    ? new Date(historyItem.createdAt).toLocaleString("vi-VN", {
                                        hour: "2-digit",
                                        minute: "2-digit",
                                        day: "2-digit",
                                        month: "2-digit",
                                        year: "numeric"
                                      })
                                    : "---";
                                  
                                  let statusBadgeColor = "";
                                  let statusText = "";
                                  if (historyItem.status === "approved") {
                                    statusBadgeColor = "bg-emerald-100 text-emerald-800 border-emerald-400";
                                    statusText = "Đã duyệt";
                                  } else if (historyItem.status === "rejected") {
                                    statusBadgeColor = "bg-rose-100 text-rose-800 border-rose-400";
                                    statusText = "Từ chối";
                                  } else {
                                    statusBadgeColor = "bg-amber-100 text-amber-800 border-amber-400 animate-pulse";
                                    statusText = "Chờ duyệt";
                                  }

                                  return (
                                    <div 
                                      key={historyItem.id} 
                                      className="bg-white border border-[#141414] p-2 flex flex-col gap-1 shadow-[1px_1px_0px_#141414]"
                                    >
                                      <div className="flex items-center justify-between gap-1 text-xs">
                                        <span className="font-bold text-[#141414] font-mono">
                                          +{historyItem.amount.toLocaleString("vi-VN")} Cr
                                        </span>
                                        <span className={`text-[10px] font-bold px-1 rounded-sm border ${statusBadgeColor}`}>
                                          {statusText}
                                        </span>
                                      </div>

                                      {currentUser.isAdmin && (
                                        <div className="text-[10px] font-mono text-indigo-900 font-bold truncate mt-0.5" title={historyItem.email}>
                                          👤 {historyItem.email}
                                        </div>
                                      )}

                                      {historyItem.message && (
                                        <div className="bg-[#FAF9F5] border border-dashed border-[#141414]/10 p-1 text-[10px] text-neutral-600 leading-snug break-words">
                                          💬 {historyItem.message}
                                        </div>
                                      )}

                                      <div className="text-[10px] text-neutral-400 font-mono mt-0.5 flex items-center gap-1">
                                        <Clock className="w-2.5 h-2.5 text-neutral-400" />
                                        <span>{dateStr}</span>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* WORKSPACE USER PASSWORD CHANGING WORKFLOW */}
                      <div className="border-2 border-[#141414] bg-neutral-100 p-3.5 flex flex-col gap-2 mb-2">
                        <button
                          type="button"
                          onClick={() => {
                            setShowChangePassword(!showChangePassword);
                            setNewPasswordValue("");
                            setConfirmNewPasswordValue("");
                          }}
                          className="w-full bg-[#FAF9F5] hover:bg-neutral-50 border border-black text-[#141414] text-xs font-extrabold uppercase py-1.5 shadow-[1.5px_1.5px_0px_#141414] transition-all flex items-center justify-center gap-1 cursor-pointer"
                        >
                          <KeyRound className="w-3.5 h-3.5 text-neutral-600" />
                          <span>🔑 {showChangePassword ? "Hủy đổi mật khẩu" : "Đổi mật khẩu"}</span>
                        </button>
                        
                        {showChangePassword && (
                          <form onSubmit={handleChangePassword} className="flex flex-col gap-2 mt-1 border-t border-dashed border-[#141414]/20 pt-2 animate-fade-in text-left">
                            <div className="flex flex-col gap-1">
                              <label className="text-[10.5px] font-bold uppercase font-mono text-neutral-500">Mật khẩu cũ:</label>
                              <input
                                type="password"
                                value={oldPasswordValue}
                                onChange={(e) => setOldPasswordValue(e.target.value)}
                                placeholder="Nhập mật khẩu hiện tại..."
                                className="bg-white border border-[#141414] text-xs px-2 py-1 font-mono text-[#141414] focus:outline-none focus:border-amber-500 rounded-none w-full"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label className="text-[10.5px] font-bold uppercase font-mono text-neutral-500">Mật khẩu mới:</label>
                              <input
                                type="password"
                                value={newPasswordValue}
                                onChange={(e) => setNewPasswordValue(e.target.value)}
                                placeholder="Từ 5 ký tự..."
                                className="bg-white border border-[#141414] text-xs px-2 py-1 font-mono text-[#141414] focus:outline-none focus:border-amber-500 rounded-none w-full"
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <label className="text-[10.5px] font-bold uppercase font-mono text-neutral-500">Nhập lại mật khẩu:</label>
                              <input
                                type="password"
                                value={confirmNewPasswordValue}
                                onChange={(e) => setConfirmNewPasswordValue(e.target.value)}
                                placeholder="Xác nhận lại mật khẩu..."
                                className="bg-white border border-[#141414] text-xs px-2 py-1 font-mono text-[#141414] focus:outline-none focus:border-amber-500 rounded-none w-full"
                              />
                            </div>
                            <button
                              type="submit"
                              disabled={isChangingPassword}
                              className="w-full bg-amber-400 hover:bg-amber-300 border border-[#141414] text-[#141414] font-black text-xs uppercase py-1.5 transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer shadow-[1px_1px_0px_#141414] active:translate-y-[0.5px]"
                            >
                              {isChangingPassword && <Loader2 className="w-2.5 h-2.5 animate-spin" />}
                              <span>Xác nhận mật khẩu mới</span>
                            </button>
                          </form>
                        )}
                      </div>

                      <button
                        id="btn-cloud-logout"
                        type="button"
                        onClick={handleLogoutEmail}
                        disabled={isAuthActionLoading}
                        className="w-full bg-rose-50 border-2 border-[#141414] text-rose-700 text-[10.5px] font-bold uppercase py-2 hover:bg-rose-100 transition disabled:opacity-50 flex items-center justify-center gap-1 cursor-pointer shadow-[2px_2px_0px_0px_#141414] active:translate-y-[1px]"
                      >
                        {isAuthActionLoading ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <LogOut className="w-3.5 h-3.5" />}
                        <span>Đăng xuất Tài khoản</span>
                      </button>
                    </div>
                  ) : (
                    <div className="flex flex-col gap-3">
                      <div className="bg-rose-100 border border-rose-500 p-2.5 text-xs text-rose-900 font-bold leading-normal">
                        🔒 ĐĂNG NHẬP HOẶC ĐĂNG KÝ để bắt đầu sử dụng toàn bộ tính năng và nhận 5,000 Credits miễn phí!
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">Địa chỉ Email:</label>
                        <input
                          id="input-auth-email"
                          type="email"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                          placeholder="ten@gmail.com"
                          className="bg-white border-2 border-[#141414] text-xs rounded-none p-1.5 text-[#141414] focus:outline-none focus:border-amber-500 font-mono"
                        />
                      </div>

                      <div className="flex flex-col gap-1.5">
                        <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">Mật khẩu:</label>
                        <input
                          id="input-auth-password"
                          type="password"
                          value={authPassword}
                          onChange={(e) => setAuthPassword(e.target.value)}
                          placeholder="******"
                          className="bg-white border-2 border-[#141414] text-xs rounded-none p-1.5 text-[#141414] focus:outline-none focus:border-amber-500 font-mono"
                        />
                      </div>

                      <div className="flex flex-col gap-2 mt-1">
                        {isSignUpMode ? (
                          <>
                            <button
                              id="btn-submit-signup"
                              type="button"
                              onClick={handleRegisterEmail}
                              disabled={isAuthActionLoading}
                              className="w-full bg-[#141414] hover:bg-neutral-800 disabled:opacity-50 text-white font-bold uppercase tracking-wider py-2 border-2 border-[#141414] rounded-none text-[10.5px] shadow-[2.5px_2.5px_0px_0px_#141414] transition active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1"
                            >
                              {isAuthActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>Tạo Tài khoản mới</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsSignUpMode(false)}
                              className="text-xs text-neutral-500 hover:text-[#141414] text-center font-bold underline cursor-pointer"
                            >
                              Đã có tài khoản? Đăng nhập ngay
                            </button>
                          </>
                        ) : (
                          <>
                            <button
                              id="btn-submit-login"
                              type="button"
                              onClick={handleLoginEmail}
                              disabled={isAuthActionLoading}
                              className="w-full bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#141414] font-bold uppercase tracking-wider py-2 border-2 border-[#141414] rounded-none text-[10.5px] shadow-[2.5px_2.5px_0px_0px_#141414] transition active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1"
                            >
                              {isAuthActionLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                              <span>Đăng nhập hệ thống</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setIsSignUpMode(true)}
                              className="text-xs text-neutral-500 hover:text-[#141414] text-center font-bold underline cursor-pointer"
                            >
                              Chưa có tài khoản? Nhấn để Đăng ký
                            </button>
                            <button
                              type="button"
                              onClick={handleForgotPasswordEmail}
                              className="text-xs text-rose-500 hover:text-rose-700 text-center font-bold underline cursor-pointer border border-dashed border-rose-200 mt-1 py-0.5"
                            >
                              Quên mật khẩu? Lấy lại mật khẩu
                            </button>
                            {forgotPasswordResult && (
                              <div className="mt-1 p-1 bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold text-center leading-tight">
                                {forgotPasswordResult}
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </div>
            )}

            {mainNavigationTab === "content" && (
              <>
                {/* Card: Input Box with drag-and-drop file upload */}
                <div 
                  id="card-input-box" 
            onDragOver={(e) => { e.preventDefault(); setIsDragging(true); }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              const files = e.dataTransfer.files;
              if (files && files.length > 0) handleFileRead(files[0]);
            }}
            className={`border-2 border-[#141414] bg-white rounded-none shadow-[4px_4px_0px_0px_#141414] relative transition-all overflow-hidden mb-5 ${
              isDragging ? "bg-amber-50 border-amber-600 scale-[0.99]" : ""
            } ${!currentUser ? "pointer-events-none opacity-40 filter blur-[0.5px]" : ""}`}
          >
            {/* Overlay for dragging file */}
            {isDragging && (
              <div className="absolute inset-0 bg-[#E4E3E0]/95 flex flex-col items-center justify-center border-4 border-dashed border-[#141414] z-25 transition-all">
                <Upload className="w-9 h-9 text-[#141414] animate-bounce" />
                <span className="font-mono text-xs font-bold uppercase text-[#141414] mt-2">Thả tệp văn bản ở đây</span>
                <span className="text-xs text-neutral-600 mt-1">Hệ thống sẽ tải nội dung UTF-8 của tệp (.txt, .md, .json)</span>
              </div>
            )}

            {/* Header portion */}
            <div 
              onClick={() => setPanelInputExpanded(!panelInputExpanded)}
              className="p-4 bg-[#F2F1EE] border-b-2 border-[#141414] flex items-center justify-between cursor-pointer hover:bg-neutral-200 transition"
            >
              <div className="flex items-center gap-2">
                {panelInputExpanded ? (
                  <ChevronDown className="w-4 h-4 text-[#141414]" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#141414]" />
                )}
                <Send className="w-3.5 text-[#141414]/80" />
                <h3 className="text-xs font-bold uppercase tracking-tighter text-[#141414]">
                  Nội dung đầu vào
                </h3>
              </div>
              <div className="flex items-center gap-2">
                {!panelInputExpanded && (
                  <span className="text-[11px] font-mono font-bold bg-[#141414] text-white px-2 py-0.5 border border-black max-w-[80px] truncate">
                    {initialInput ? `${initialInput.length} ký tự` : "Trống"}
                  </span>
                )}
              </div>
            </div>

            {panelInputExpanded && (
              <div className="p-5 flex flex-col gap-3 animate-fade-in">
                <div className="flex items-center justify-between mb-1 pb-1">
                  <span className="text-xs font-mono uppercase text-neutral-500">Nhập dữ liệu phân tích / dán tài liệu raw</span>
                  <div className="flex items-center shrink-0">
                    <label 
                      htmlFor="file-upload-input" 
                      className="flex items-center gap-1 px-2 py-1 text-xs font-bold uppercase tracking-wider text-white bg-[#141414] hover:bg-[#2b2b2b] cursor-pointer shadow-[1px_1px_0px_0px_rgba(0,0,0,0.15)] border border-black"
                    >
                      <Upload className="w-3 h-3 text-white" />
                      Tải Tệp Lên
                    </label>
                    <input 
                      type="file" 
                      id="file-upload-input" 
                      accept=".txt,.md,.json,.csv,.js,.html,text/*"
                      className="hidden" 
                      onChange={handleFileInputChange} 
                    />
                  </div>
                </div>

                <textarea
                  id="textarea-initial-content"
                  rows={10}
                  value={initialInput}
                  onChange={(e) => setInitialInput(e.target.value)}
                  placeholder="Nhập nội dung đầu vào, bài viết, tài liệu thô hoặc dán nội dung/kéo thả tệp văn bản (.txt, .md, .json) vào đây..."
                  className="w-full bg-[#FAF9F5] border-2 border-[#141414] p-3 text-xs text-[#141414] focus:outline-none focus:border-black leading-relaxed font-mono placeholder:text-neutral-400 rounded-none resize-y min-h-[160px]"
                />

                <div className="flex justify-between items-center bg-[#FAF9F5] border-x-2 border-b-2 border-[#141414] p-2.5 mt-[-13px] text-xs font-mono text-[#141414] uppercase font-bold select-none gap-2">
                  <span className="flex items-center gap-1 opacity-70">
                    📊 Thống kê đầu vào
                  </span>
                  <span id="char-counter-badge" className="bg-[#141414] text-white px-2 py-0.5 rounded-none font-bold">
                    Số lượng ký tự: {initialInput ? initialInput.length.toLocaleString("vi-VN") : 0}
                  </span>
                </div>

                {/* Chế độ vận hành (Operating Mode) moved here */}
                <div className="flex flex-col gap-1.5 border-2 border-[#141414] bg-[#F2F1EE] p-3 rounded-none mt-2 select-none">
                  <label className="text-xs uppercase font-bold text-[#141414] opacity-85 font-sans flex items-center gap-1">
                    ⚙️ Chế độ vận hành kịch bản:
                  </label>
                  <div className="grid grid-cols-2 gap-2 bg-[#D8D7D3] p-1 border border-[#141414] rounded-none">
                    <button
                      id="opt-mode-auto"
                      type="button"
                      onClick={() => {
                        setExecutionMode("auto");
                        showToast("Đã chọn Chế độ vận hành: Tự động");
                      }}
                      className={`py-1 px-1.5 rounded-none text-xs font-bold uppercase transition cursor-pointer text-center ${
                        executionMode === "auto" 
                          ? "bg-[#141414] text-white" 
                          : "bg-[#FAF9F5] text-[#141414]/70 hover:text-[#141414] hover:bg-neutral-50 shadow-[1px_1px_0px_#141414] active:translate-y-[0.5px]"
                      }`}
                    >
                      Tự động
                    </button>
                    <button
                      id="opt-mode-step"
                      type="button"
                      onClick={() => {
                        setExecutionMode("step");
                        showToast("Đã chọn Chế độ vận hành: Từng bước");
                      }}
                      className={`py-1 px-1.5 rounded-none text-xs font-bold uppercase transition cursor-pointer text-center ${
                        executionMode === "step" 
                          ? "bg-[#141414] text-white" 
                          : "bg-[#FAF9F5] text-[#141414]/70 hover:text-[#141414] hover:bg-neutral-50 shadow-[1px_1px_0px_#141414] active:translate-y-[0.5px]"
                      }`}
                    >
                      Từng bước
                    </button>
                  </div>
                </div>

                <div className="flex flex-col gap-2.5 mt-2">
                  <div className="flex items-center justify-between gap-1">
                    <button
                      id="btn-reset-workflow"
                      onClick={handleResetWorkflow}
                      className="flex items-center gap-1 px-2.5 py-1.5 text-xs font-bold uppercase border-2 border-[#141414] bg-white text-[#141414] hover:bg-neutral-100 shadow-[1px_1px_0px_0px_#141414]"
                      title="Đặt lại trạng thái chuỗi xử lý"
                    >
                      <RotateCcw className="w-3 h-3" />
                      Đặt lại
                    </button>
                    
                    {/* Unified Pause, Resume, Play workflow buttons */}
                    {currentRunningIndex !== null ? (
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <button
                          id="btn-pause"
                          onClick={handlePauseWorkflow}
                          className="flex items-center gap-1 bg-amber-500 border-2 border-[#141414] hover:bg-amber-400 px-3 py-1.5 text-xs sm:text-[13px] font-bold uppercase tracking-wider text-[#141414] shadow-[1.5px_1.5px_0px_0px_#141414] transition active:translate-y-[1px] rounded-none cursor-pointer"
                          title="Quy trình sẽ dừng sau khi bước hiện tại chạy xong"
                        >
                          <Pause className="w-3.5 h-3.5" />
                          Tạm dừng
                        </button>
                        <button
                          id="btn-emergency-stop"
                          onClick={handleEmergencyStop}
                          className="flex items-center gap-1 bg-rose-600 border-2 border-[#141414] hover:bg-rose-500 text-white px-3 py-1.5 text-xs sm:text-[13px] font-bold uppercase tracking-wider shadow-[1.5px_1.5px_0px_0px_#141414] transition active:translate-y-[1px] rounded-none cursor-pointer"
                          title="Dừng ngay lập tức"
                        >
                          <AlertTriangle className="w-3.5 h-3.5 text-white animate-pulse" />
                          Dừng khẩn cấp
                        </button>
                      </div>
                    ) : (
                      <div className="flex items-center gap-1.5">
                        {completedCount > 0 && completedCount < steps.length && (
                          <button
                            id="btn-resume"
                            onClick={handleStartWorkflow}
                            className="flex items-center gap-1.5 bg-emerald-600 border-2 border-[#141414] text-white hover:bg-emerald-500 px-3.5 py-1.5 text-xs font-bold uppercase tracking-wider shadow-[1.5px_1.5px_0px_0px_#141414] transition active:translate-y-[1px] rounded-none cursor-pointer animate-pulse"
                          >
                            <Play className="w-3.5 h-3.5" />
                            Tiếp tục
                          </button>
                        )}
                        
                        <button
                          id="btn-start"
                          onClick={() => {
                            if (completedCount > 0) {
                              const cleared = steps.map(s => ({ ...s, status: "idle" as const, result: "" }));
                              setSteps(cleared);
                              setError(null);
                              setTimeout(() => runStep(0), 150);
                            } else {
                              handleStartWorkflow();
                            }
                          }}
                          className="flex items-center gap-1.5 bg-[#141414] hover:opacity-90 px-4 py-2 text-xs font-bold uppercase tracking-wider text-white shadow-[1.5px_1.5px_0px_0px_rgba(0,0,0,0.15)] transition active:translate-y-[1px] rounded-none cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          {completedCount > 0 ? "Chạy lại" : "Bắt đầu"}
                        </button>
                      </div>
                    )}
                  </div>
                  <p className="text-[11px] font-serif italic text-neutral-600 leading-tight">
                    💡 Định dạng tệp được hỗ trợ: Kéo thả tệp văn bản thô để nhập dữ liệu tức thì.
                  </p>
                </div>
              </div>
            )}
          </div>

          <div id="card-export-file" className={`border-2 border-[#141414] rounded-none bg-white shadow-[4px_4px_0px_0px_#141414] mb-5 select-none font-sans overflow-hidden transition-all ${
            !currentUser ? "pointer-events-none opacity-40 filter blur-[0.5px]" : ""
          }`}>
            {/* Header portion */}
            <div 
              onClick={() => setPanelExportExpanded(!panelExportExpanded)}
              className="p-4 bg-[#F2F1EE] border-b-2 border-[#141414] flex items-center justify-between cursor-pointer hover:bg-neutral-200 transition"
            >
              <div className="flex items-center gap-2">
                {panelExportExpanded ? (
                  <ChevronDown className="w-4 h-4 text-[#141414]" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#141414]" />
                )}
                <FileDown className="w-4 h-4 text-[#141414]" />
                <h3 className="text-xs font-bold uppercase tracking-tighter text-[#141414]">
                  Lưu & Xuất Kết Quả
                </h3>
              </div>
              <span className="text-xs font-mono px-2.5 py-0.5 rounded-none font-bold uppercase bg-emerald-600 text-white border border-[#141414]">
                {steps.filter(s => s.status === "completed" && s.result).length}/{steps.length} BƯỚC
              </span>
            </div>

            {panelExportExpanded && (
              <div className="p-5 flex flex-col gap-4 animate-fade-in">
                <div className="bg-[#F2F1EE] p-3 border border-[#141414] rounded-none flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold uppercase font-mono tracking-wider opacity-65">Tên Tệp Tải Xuống:</label>
                  <input
                    id="input-export-filename"
                    type="text"
                    value={exportFileName}
                    onChange={(e) => setExportFileName(e.target.value)}
                    placeholder="Bao_Cao_AI_Pipeline..."
                    className="bg-white border border-[#141414] text-xs rounded-none p-2 text-[#141414] focus:outline-none focus:border-black font-semibold font-mono"
                  />
                </div>

                <div className="flex flex-col gap-1.5">
                  <label className="text-[11px] font-bold uppercase font-mono tracking-wider opacity-60">Định Dạng Tệp Tin:</label>
                  <div className="grid grid-cols-2 gap-2 bg-[#D8D7D3] p-1 border border-[#141414] rounded-none">
                    <button
                      id="export-type-md"
                      type="button"
                      onClick={() => setExportFileType("md")}
                      className={`py-1.5 px-2.5 rounded-none text-xs font-bold uppercase transition cursor-pointer ${exportFileType === "md" ? "bg-[#141414] text-white" : "text-[#141414]/70 hover:text-black"}`}
                    >
                      Markdown (.md)
                    </button>
                    <button
                      id="export-type-txt"
                      type="button"
                      onClick={() => setExportFileType("txt")}
                      className={`py-1.5 px-2.5 rounded-none text-xs font-bold uppercase transition cursor-pointer ${exportFileType === "txt" ? "bg-[#141414] text-white" : "text-[#141414]/70 hover:text-black"}`}
                    >
                      Văn Bản (.txt)
                    </button>
                  </div>
                </div>

                <button
                  id="btn-download-all"
                  onClick={downloadAllResults}
                  disabled={steps.filter(s => s.status === "completed" && s.result).length === 0}
                  className="w-full flex items-center justify-center gap-2 bg-[#141414] hover:opacity-90 disabled:opacity-40 text-white font-bold uppercase tracking-wider py-2.5 px-4 rounded-none text-xs shadow-[2px_2px_0px_0px_rgba(0,0,0,0.15)] transition active:translate-y-[1px] cursor-pointer"
                >
                  <Download className="w-4 h-4" />
                  <span>Tải tất cả kết quả ({steps.filter(s => s.status === "completed" && s.result).length})</span>
                </button>

                <p className="text-xs font-serif italic text-neutral-500 leading-tight">
                  💡 Tệp xuất sẽ bao gồm dữ liệu văn bản đầu vào gốc kèm toàn bộ câu lệnh và phản hồi tương ứng của từng bước được phân chia chương mục rõ ràng.
                </p>

                {/* Google Workspace Integrations (Google Docs & Google Contacts) */}
                <div className="border-t-2 border-[#141414] pt-4 mt-3 flex flex-col gap-3">
                  <div className="flex items-center gap-2 text-xs font-mono uppercase font-bold text-[#141414]">
                    <span>🌐 Đồng bộ Google Workspace</span>
                  </div>
                  
                  {tokens ? (
                    <div className="flex flex-col gap-3 bg-[#FAF9F5] p-3 border-2 border-dashed border-[#141414]">
                      {/* Google Doc title input */}
                      <div className="flex flex-col gap-1.5">
                        <label className="text-[11px] font-bold uppercase font-mono tracking-wider opacity-65">Tên Tài Liệu Google Docs:</label>
                        <input
                          id="input-google-doc-title"
                          type="text"
                          value={googleDocTitle}
                          onChange={(e) => setGoogleDocTitle(e.target.value)}
                          placeholder="Nhập tên Google Doc..."
                          className="bg-white border border-[#141414] text-xs rounded-none p-2 text-[#141414] focus:outline-none focus:border-indigo-600 font-semibold"
                        />
                      </div>

                      {/* Sync triggers */}
                      <button
                        id="btn-sync-google-doc"
                        onClick={handleSyncGoogleDoc}
                        disabled={isSyncingGoogleDoc || steps.filter(s => s.status === "completed" && s.result).length === 0}
                        className="w-full flex items-center justify-center gap-2 bg-indigo-600 hover:bg-indigo-500 disabled:opacity-40 text-white font-bold uppercase tracking-wider py-2 px-3 rounded-none text-xs border-2 border-[#141414] shadow-[1.5px_1.5px_0px_0px_#141414] transition active:translate-y-[1px] cursor-pointer"
                      >
                        {isSyncingGoogleDoc ? (
                          <>
                            <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin"></span>
                            <span>Đang đồng bộ...</span>
                          </>
                        ) : (
                          <>
                            <Sparkles className="w-3.5 h-3.5" />
                            <span>Đồng bộ lên Google Docs</span>
                          </>
                        )}
                      </button>

                      {syncedDocUrl && (
                        <a
                          href={syncedDocUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="text-xs text-indigo-600 font-bold underline text-center block bg-indigo-50 p-2.5 border border-indigo-400 font-mono animate-fade-in hover:bg-indigo-100"
                        >
                          🔗 MỞ GOOGLE DOCUMENT ĐÃ ĐỒNG BỘ
                        </a>
                      )}

                      {/* Contacts list trigger */}
                      <div className="border-t border-[#141414]/10 pt-2 flex flex-col gap-1.5">
                        <label className="text-[11px] font-bold uppercase font-mono tracking-wider opacity-65 font-sans">Google Contacts:</label>
                        <button
                          id="btn-fetch-contacts"
                          type="button"
                          onClick={fetchContacts}
                          disabled={isLoadingContacts}
                          className="w-full flex items-center justify-center gap-1.5 bg-neutral-100 hover:bg-neutral-200 text-[#141414] font-bold py-1.5 px-3 border border-[#141414] rounded-none text-xs cursor-pointer active:translate-y-[0.5px]"
                        >
                          {isLoadingContacts ? (
                            <>
                              <span className="w-3 h-3 border-2 border-[#141414] border-t-transparent rounded-full animate-spin"></span>
                              <span>Đang tải...</span>
                            </>
                          ) : (
                            <>
                              <Users className="w-3.5 h-3.5" />
                              <span>Xem danh bạ liên hệ ({contacts.length > 0 ? contacts.length : "Google Contacts"})</span>
                            </>
                          )}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="bg-[#FAF9F5] p-3 border border-[#141414] text-center">
                      <p className="text-xs text-neutral-600 mb-2 leading-snug">
                        Kết nối với tài khoản Google phía trên để đồng bộ trực tiếp kết quả lên Google Docs & xem danh bạ.
                      </p>
                      <button
                        type="button"
                        onClick={handleConnectGoogle}
                        className="w-full bg-white border border-[#141414] rounded-none py-1.5 px-3 flex items-center justify-center gap-2 font-bold text-xs text-neutral-700 hover:bg-neutral-100 cursor-pointer"
                      >
                        <svg version="1.1" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48" className="w-3.5 h-3.5 shrink-0">
                          <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"></path>
                          <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"></path>
                          <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"></path>
                          <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"></path>
                        </svg>
                        <span>Kết nối Google</span>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>



          {/* Template Presets selection with Custom user templates */}
          <div id="card-presets" className={`border-2 border-[#141414] rounded-none bg-white shadow-[4px_4px_0px_0px_#141414] mb-5 overflow-hidden transition-all ${
            !currentUser ? "pointer-events-none opacity-40 filter blur-[0.5px]" : ""
          }`}>
            {/* Header portion */}
            <div 
              onClick={() => setPanelPresetsExpanded(!panelPresetsExpanded)}
              className="p-4 bg-[#F2F1EE] border-b-2 border-[#141414] flex items-center justify-between cursor-pointer hover:bg-neutral-200 transition"
            >
              <div className="flex items-center gap-2">
                {panelPresetsExpanded ? (
                  <ChevronDown className="w-4 h-4 text-[#141414]" />
                ) : (
                  <ChevronRight className="w-4 h-4 text-[#141414]" />
                )}
                <Layers className="w-4 h-4 text-[#141414] opacity-80" />
                <h3 className="text-xs font-bold uppercase tracking-tighter text-[#141414]">
                  Mẫu Quy trình cài sẵn
                </h3>
              </div>
              {!panelPresetsExpanded && (
                <span className="text-[11px] font-mono font-bold bg-[#141414] text-white px-2 py-0.5 border border-black max-w-[120px] truncate uppercase">
                  {presets.find(p => p.id === activePresetId)?.name || "Kịch bản"}
                </span>
              )}
            </div>

            {panelPresetsExpanded && (
              <div className="p-5 animate-fade-in">
                <p className="text-xs font-serif italic text-neutral-600 mb-3 leading-relaxed">
                  Chọn kịch bản phù hợp hoặc tự thiết lập lưu quy trình riêng để tải nhanh cho các bài phân tích khác nhau:
                </p>

                <div className="flex flex-col gap-2 max-h-[240px] overflow-y-auto pr-1">
                  {presets.map((p) => {
                    const isUserPreset = p.id.startsWith("user-preset-");
                    return (
                      <div key={p.id} className="relative group">
                        <button
                          id={`preset-btn-${p.id}`}
                          onClick={() => handleSelectPreset(p.id)}
                          className={`w-full text-left p-3 rounded-none border-2 text-xs transition cursor-pointer ${
                            isUserPreset ? "pr-9" : ""
                          } ${
                            activePresetId === p.id 
                              ? "bg-[#141414] border-[#141414] text-[#E4E3E0]" 
                              : "bg-[#D8D7D3] border-[#141414] hover:bg-white text-[#141414]"
                          }`}
                        >
                          <p className="font-bold uppercase tracking-tight truncate">{p.name}</p>
                          <p className={`text-[11px] line-clamp-1 mt-0.5 leading-relaxed ${activePresetId === p.id ? "text-neutral-300" : "text-[#141414]/75 font-serif italic"}`}>
                            {p.description}
                          </p>
                        </button>
                        
                        {isUserPreset && (
                          <button
                            onClick={(e) => handleDeletePreset(p.id, e)}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-1.5 bg-white border border-[#141414] text-rose-700 hover:bg-rose-700 hover:text-white rounded-none transition shadow-[1px_1px_0px_0px_#141414] cursor-pointer"
                            title="Xóa mẫu tự lưu này"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    );
                  })}
                </div>

                {/* Mẫu Quy trình cài sẵn end of list */}
              </div>
            )}
          </div>
              </>
            )}

            {/* FLOW SIDEBAR INFO PORTION QUICK TIPS CARDS WHEN IN FLOW MODE */}
            {(mainNavigationTab as any) === "flow" && (
              <div className="border-2 border-[#141414] bg-amber-50 text-[#141414] p-4.5 rounded-none shadow-[4px_4px_0px_#141414] select-none font-sans flex flex-col gap-3.5 animate-fade-in mt-2">
                <div className="flex items-center gap-1.5 border-b border-[#141414]/25 pb-1.5 uppercase font-[#141414] font-black text-amber-950 text-xs text-left">
                  <Cpu className="w-4 h-4 text-amber-900" />
                  <span>Quy chiếu Google Flow</span>
                </div>
                <div className="text-xs text-amber-900 leading-relaxed font-serif italic text-left">
                  Chào mừng bạn đến với Phòng sáng tạo Google Flow. Toàn bộ hạ tầng tạo ảnh & video tích hợp đa luồng Imagen 4 & Veo 3.1 chất lượng cao.
                </div>
                <ul className="text-xs text-amber-950/80 font-medium leading-relaxed list-disc list-inside text-left flex flex-col gap-1">
                  <li>Khởi tạo một ảnh tĩnh tiêu tốn <b>200 Cr</b>.</li>
                  <li>Sản xuất video chuyển động mượt tiêu tốn <b>1,000 Cr</b>.</li>
                  <li>Thuật toán tối ưu nâng cấp mượt mà nịnh mắt.</li>
                </ul>
              </div>
            )}

          </div>
        </div>
        )}

        {/* Drag Resizer 1 (Vietnamese: Thanh co dãn giữa cột trái và cột giữa) */}
        {mainNavigationTab === "content" && (
          <div 
            onMouseDown={startLeftResize} 
            className="hidden lg:flex w-[6px] hover:w-[10px] bg-neutral-300 hover:bg-amber-400 cursor-col-resize active:bg-amber-500 transition-all shrink-0 border-r-2 border-[#141414] h-[550px] lg:h-[calc(100vh-190px)] items-center justify-center relative group z-30"
            title="Kéo thả để co giãn khoảng cách cột trái"
          >
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
              <span className="w-1 h-1 bg-[#141414] rounded-full" />
              <span className="w-1 h-1 bg-[#141414] rounded-full" />
              <span className="w-1 h-1 bg-[#141414] rounded-full" />
            </div>
          </div>
        )}

        {/* COL 2: CENTRAL PANEL - PIPELINE & STEPS (Flexible middle span) */}
        {mainNavigationTab === "content" && (
          <div className={`flex-grow flex-1 flex flex-col gap-0 border-r-2 border-b-2 lg:border-b-0 border-[#141414] bg-white h-[550px] lg:h-[calc(100vh-190px)] overflow-y-auto transition-all duration-300 ${
            !currentUser ? "pointer-events-none opacity-40 filter blur-[0.5px]" : ""
          }`}>

          {/* Block 1: Horizontal Pipeline Row (Vùng Chọn Bước Prompt Ngang) */}
          <div id="block-1-pipeline" className="p-4 border-b-2 border-[#141414] bg-white select-none flex flex-col gap-3">
            
            {/* Sub-Block A: Sơ đồ chuỗi kịch bản Prompts */}
            <div className="border-2 border-[#141414] p-3 shadow-[2.5px_2.5px_0px_#141414] bg-neutral-50 flex items-center justify-between gap-1.5 rounded-none">
              <div className="min-w-0 flex-1">
                <h3 className="text-xs font-black uppercase text-[#141414] flex items-center gap-1 font-sans truncate">
                  <Bot className="w-3.5 h-3.5 text-indigo-600 shrink-0 font-black" />
                  Sơ đồ Prompt ({steps.length} bước)
                </h3>
                <p className="text-xs font-serif italic text-neutral-500 mt-0.5 truncate">
                  Cách tiếp cận chuỗi rẽ nhánh tối ưu
                </p>
              </div>
              
              <div className="shrink-0 text-[10.5px] font-mono text-[#141414]/70 bg-neutral-200/50 p-1 px-1.5 border border-neutral-300 flex items-center gap-0.5">
                <span>Hoàn tất:</span>
                <b className="text-[#141414]">
                  {steps.filter(s => s.status === "completed" && s.result).length}/{steps.length}
                </b>
              </div>
            </div>

            {/* Sub-Block B & C: Perfect Same-Height Fluid Flexbox Row */}
            <div className="flex flex-row items-stretch justify-between gap-2.5 w-full h-[48px] overflow-visible">
              
              {/* Box B: Chọn bước prompt */}
              <div className="relative flex flex-col w-1/2 flex-1 min-w-0 h-full">
                <button
                  type="button"
                  onClick={() => setShowSetupStepsDropdown(!showSetupStepsDropdown)}
                  className="w-full h-full flex items-center justify-between border-2 border-[#141414] bg-amber-50 p-2 shadow-[2px_2px_0px_#141414] hover:bg-amber-100 transition duration-150 cursor-pointer text-left rounded-none"
                >
                  <div className="flex flex-col min-w-0 pr-1 flex-1 justify-center text-left">
                    <span className="text-xs font-mono font-black text-amber-800 uppercase tracking-tight mb-0.5 whitespace-nowrap">📂 BƯỚC KHÁC NHAU</span>
                    <span className="text-[11.5px] font-black text-[#141414] uppercase truncate" title={selectedStepIdForView && selectedStepIdForView !== "ADD_STEP_FORM_ACTIVE" ? steps.find(s => s.id === selectedStepIdForView)?.title : "CHỌN BƯỚC"}>
                      {selectedStepIdForView && selectedStepIdForView !== "ADD_STEP_FORM_ACTIVE"
                        ? `${steps.findIndex(s => s.id === selectedStepIdForView) + 1}. ${steps.find(s => s.id === selectedStepIdForView)?.title}`
                        : "Bấm chọn"
                      }
                    </span>
                  </div>
                  <ChevronDown className={`w-3.5 h-3.5 text-[#141414] transition-transform duration-200 shrink-0 ${showSetupStepsDropdown ? "rotate-180" : ""}`} />
                </button>

                {showSetupStepsDropdown && (
                  <div className="absolute top-[103%] left-0 w-full bg-white border-2 border-[#141414] shadow-[4px_4px_0px_rgba(0,0,0,0.15)] flex flex-col max-h-60 overflow-y-auto z-50 dark-scrollbar rounded-none">
                    {steps.length === 0 ? (
                      <p className="p-2.5 text-xs italic text-neutral-400 font-sans">Chưa có bước nào.</p>
                    ) : (
                      steps.map((step, idx) => {
                        const isRunning = currentRunningIndex === idx;
                        const isCompleted = step.status === "completed";
                        const isFailed = step.status === "failed";
                        const isSelected = selectedStepIdForView === step.id && !showAddForm;

                        return (
                          <button
                            key={step.id}
                            type="button"
                            onClick={() => {
                              setSelectedStepIdForView(step.id);
                              setShowAddForm(false);
                              setShowSetupStepsDropdown(false);
                            }}
                            className={`w-full text-left p-2 border-b border-[#141414]/10 last:border-0 transition duration-150 flex items-center justify-between gap-1 cursor-pointer text-xs rounded-none ${
                              isSelected ? "bg-amber-100 font-bold" : "hover:bg-neutral-50"
                            }`}
                          >
                            <div className="flex flex-col min-w-0 flex-1">
                              <span className="text-[11px] font-mono font-black text-neutral-400">
                                BƯỚC {idx + 1 < 10 ? `0${idx + 1}` : idx + 1}
                              </span>
                              <span className="text-xs font-extrabold text-[#141414] truncate uppercase">
                                {step.title}
                              </span>
                            </div>
                            <div className="shrink-0 leading-none">
                              {isRunning ? (
                                <Loader2 className="w-3 h-3 text-indigo-600 animate-spin" />
                              ) : isCompleted ? (
                                <Check className="w-3 h-3 text-emerald-600 font-bold" />
                              ) : isFailed ? (
                                <X className="w-3 h-3 text-rose-600 font-bold" />
                              ) : (
                                <span className="w-1.5 h-1.5 rounded-full bg-neutral-300 block" />
                              )}
                            </div>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              {/* Box C: Thêm bước mới */}
              <button
                id="btn-show-add-step-horizontal"
                type="button"
                onClick={() => {
                  setShowAddForm(true);
                  setSelectedStepIdForView("ADD_STEP_FORM_ACTIVE");
                }}
                className={`w-1/2 flex-1 min-w-0 h-full flex flex-col items-center justify-center gap-0.5 border-2 p-2 transition cursor-pointer text-center rounded-none ${
                  showAddForm || selectedStepIdForView === "ADD_STEP_FORM_ACTIVE"
                    ? "bg-amber-200 border-solid border-[#141414] shadow-[2px_2px_0px_#141414]"
                    : "bg-white border-dashed border-[#141414] shadow-[2px_2px_0px_#141414] hover:bg-neutral-50"
                }`}
              >
                <Plus className="w-3.5 h-3.5 text-indigo-600 stroke-[3]" />
                <span className="text-[11px] font-black text-[#141414] uppercase tracking-tight">Thêm Bước Mới</span>
              </button>

            </div>

          </div>

          {/* Block 2: Detailed configurations and results workspace */}
          <div id="block-2-prompt-detail" className="p-5 bg-[#FAF9F5] flex-1 flex flex-col gap-4">
            
            {/* Case A: Add new step form */}
            {(showAddForm || selectedStepIdForView === "ADD_STEP_FORM_ACTIVE") ? (
              <div className="bg-[#F2F1EE] border-2 border-[#141414] rounded-none p-4 shadow-[3px_3px_0px_#141414] animate-fade-in flex flex-col gap-3.5 my-auto">
                <div className="flex items-center justify-between border-b border-[#141414]/15 pb-2">
                  <h4 className="text-xs font-bold text-[#141414] uppercase tracking-wider flex items-center gap-1">
                    <PlusCircle className="w-4 h-4 text-[#141414]/80" />
                    Thêm Bước Kịch Bản Prompt Mới
                  </h4>
                  <button 
                    onClick={() => {
                      setShowAddForm(false);
                      if (steps.length > 0) setSelectedStepIdForView(steps[0].id);
                    }}
                    className="p-1 hover:bg-neutral-200 border border-[#141414] rounded-none text-[#141414]"
                    title="Đóng bảng"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
                
                <div className="grid grid-cols-1 gap-3">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] text-[#141414]/75 uppercase font-bold font-mono">Tiêu đề bước kịch bản:</label>
                    <input
                      type="text"
                      value={newStepTitle}
                      onChange={(e) => setNewStepTitle(e.target.value)}
                      placeholder="Vd: Hashtag và bài ra mắt..."
                      className="bg-white border-2 border-[#141414] text-xs rounded-none p-2 w-full text-[#141414] focus:outline-none focus:border-indigo-600 font-semibold"
                    />
                  </div>
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] text-[#141414]/75 uppercase font-bold font-mono">Yêu cầu câu lệnh Prompt chi tiết:</label>
                    <textarea
                      rows={5}
                      value={newStepPrompt}
                      onChange={(e) => setNewStepPrompt(e.target.value)}
                      placeholder="Viết một đoạn văn ngắn quảng bá sản phẩm tận dụng ý chính ở các bước trước..."
                      className="bg-white border-2 border-[#141414] text-xs rounded-none p-2 w-full text-[#141414] focus:outline-none focus:border-indigo-600 font-mono resize-y"
                    />
                    <span className="text-xs text-neutral-500 font-sans block mt-0.5">
                      💡 Mẹo: chèn <code>{`{{so_ky_tu}}`}</code> (số ký tự), <code>{`{{so_tu}}`}</code> (số từ) hoặc <code>{`{{input}}`}</code> (nội dung gốc) để tự động điền giá trị khi chạy!
                    </span>
                  </div>
                </div>
                
                <div className="flex items-center gap-2 justify-end mt-1 font-sans">
                  <button
                    onClick={addNewStep}
                    className="bg-[#141414] hover:opacity-95 py-2 px-4 border-2 border-[#141414] rounded-none text-xs font-bold text-white uppercase tracking-wider transition cursor-pointer shadow-[1.5px_1.5px_0px_#141414]"
                  >
                    Đồng ý thêm
                  </button>
                  <button
                    onClick={() => {
                      setShowAddForm(false);
                      if (steps.length > 0) setSelectedStepIdForView(steps[0].id);
                    }}
                    className="bg-transparent border-2 border-[#141414] hover:bg-neutral-200 py-2 px-4 rounded-none text-xs font-bold text-[#141414] uppercase tracking-wider transition cursor-pointer"
                  >
                    Bỏ qua
                  </button>
                </div>
              </div>
            ) : (() => {
              // Case B: General details panel (Render selected active step details)
              const activeStep = activeStepForView || steps[0];
              const activeStepIdx = activeStep ? steps.findIndex(s => s.id === activeStep.id) : -1;

              if (!activeStep) {
                return (
                  <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-neutral-400 rounded-none bg-white text-center my-auto transition-all">
                    <Layers className="w-8 h-8 text-neutral-400 mb-2" />
                    <p className="text-xs font-bold uppercase text-neutral-500 font-mono">Không có dữ liệu kịch bản</p>
                    <p className="text-xs text-neutral-400 mt-1 max-w-xs leading-relaxed font-serif italic">
                      Hãy nhấn nút "+ Thêm Bước Mới" ở Block trên để tạo cho mình các bước xử lý liên tiếp.
                    </p>
                  </div>
                );
              }

              const isRunning = currentRunningIndex === activeStepIdx;
              const isCompleted = activeStep.status === "completed";
              const isFailed = activeStep.status === "failed";

              return (
                <div key={`workspace-${activeStep.id}`} className="flex flex-col gap-4 animate-fade-in flex-1">
                  
                  {/* Step Control Header panel inside Block 2 */}
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 bg-[#E4E3E0] border-2 border-[#141414] p-3 shadow-[2.5px_2.5px_0px_#141414]">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5 flex-wrap">
                        <span className="text-[11px] font-mono font-bold tracking-widest uppercase bg-[#141414] text-white px-2 py-0.5 rounded-none">
                          BƯỚC {activeStepIdx + 1 < 10 ? `0${activeStepIdx + 1}` : activeStepIdx + 1}
                        </span>

                        {isRunning && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-indigo-100 border border-indigo-600 text-indigo-800 animate-pulse uppercase">
                            Đang xử lý
                          </span>
                        )}
                        {isCompleted && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-emerald-100 border border-emerald-600 text-emerald-800 uppercase">
                            Hoàn tất
                          </span>
                        )}
                        {isFailed && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-rose-100 border border-rose-600 text-rose-800 uppercase">
                            Thất bại
                          </span>
                        )}
                        {!isRunning && !isCompleted && !isFailed && (
                          <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 bg-neutral-200 border border-neutral-400 text-neutral-600 uppercase">
                            Đang sảnh chờ
                          </span>
                        )}
                      </div>
                      <h4 className="text-xs font-black text-[#141414] mt-1.5 uppercase truncate">{activeStep.title}</h4>
                    </div>

                    {/* Left/Right Position and Delete button controls */}
                    <div className="flex items-center gap-1.5 self-end sm:self-center shrink-0">
                      <button
                        onClick={() => moveStepUp(activeStepIdx)}
                        disabled={activeStepIdx === 0 || currentRunningIndex !== null}
                        className="flex items-center gap-1 px-2.5 py-1 bg-white border-2 border-[#141414] text-[#141414] hover:bg-[#141414] hover:text-white rounded-none text-xs font-bold uppercase transition disabled:opacity-35 cursor-pointer shadow-[1px_1px_0px_#141414]"
                        title="Di chuyển bước này lên trước"
                      >
                        <ArrowUp className="w-3.5 h-3.5" />
                        Lên
                      </button>
                      <button
                        onClick={() => moveStepDown(activeStepIdx)}
                        disabled={activeStepIdx === steps.length - 1 || currentRunningIndex !== null}
                        className="flex items-center gap-1 px-2.5 py-1 bg-white border-2 border-[#141414] text-[#141414] hover:bg-[#141414] hover:text-white rounded-none text-xs font-bold uppercase transition disabled:opacity-35 cursor-pointer shadow-[1px_1px_0px_#141414]"
                        title="Di chuyển bước này xuống dưới"
                      >
                        <ArrowDown className="w-3.5 h-3.5" />
                        Xuống
                      </button>
                      <button
                        onClick={() => deleteStep(activeStep.id)}
                        disabled={currentRunningIndex !== null}
                        className="flex items-center gap-1 px-2.5 py-1 bg-white border-2 border-rose-700 text-rose-700 hover:bg-rose-700 hover:text-white rounded-none text-xs font-bold uppercase transition disabled:opacity-40 cursor-pointer shadow-[1px_1px_0px_#141414]"
                        title="Xóa vĩnh viễn bước này"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Xóa
                      </button>
                    </div>
                  </div>

                  {/* Config Inputs inside Block 2 (Directly Editable with Save button) */}
                  <div className="grid grid-cols-1 gap-3.5 bg-white border-2 border-[#141414] p-4 shadow-[2px_2px_0px_rgba(0,0,0,0.15)]">
                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-[#141414] uppercase font-bold flex items-center gap-1 font-mono">
                        <span>🏷️ Tiêu đề Bước:</span>
                      </label>
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="bg-[#F2F1EE] border-2 border-[#141414] text-xs rounded-none p-2.5 text-[#141414] w-full font-bold uppercase focus:outline-none focus:border-indigo-600"
                        placeholder="Có thể sửa tên bước..."
                      />
                    </div>

                    <div className="flex flex-col gap-1.5">
                      <label className="text-xs text-[#141414] uppercase font-bold flex items-center justify-between font-mono">
                        <span>✍️ Yêu cầu Câu kịch bản (Prompt):</span>
                        <span className="text-[10.5px] font-serif italic text-[#141414]/60 normal-case">kế thừa tự động độc lập kết quả đầu ra trước đó</span>
                      </label>
                      <textarea
                        rows={5}
                        value={editPrompt}
                        onChange={(e) => setEditPrompt(e.target.value)}
                        className="bg-[#F2F1EE]/70 border-2 border-[#141414] text-xs rounded-none p-3 text-[#141414] w-full font-mono focus:outline-none focus:border-indigo-600 leading-relaxed resize-y"
                        placeholder="Nội dung yêu cầu prompt..."
                      />
                      <span className="text-xs text-neutral-500 font-sans block mt-1">
                        💡 Thống kê đầu vào: sử dụng <code>{`{{so_ky_tu}}`}</code> (số ký tự), <code>{`{{so_tu}}`}</code> (số từ) hoặc <code>{`{{input}}`}</code> (nội dung gốc) để tự động điền giá trị khi chạy!
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
                      <button
                        onClick={() => runWorkflowFromIndex(activeStepIdx)}
                        className="flex items-center gap-1.5 bg-indigo-600 hover:bg-indigo-700 hover:scale-[1.01] text-xs font-bold text-white uppercase tracking-wider py-2 px-4 rounded-none border-2 border-indigo-900 shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.15)] cursor-pointer transition-all"
                        title="Hủy tiến trình đang chạy cũ (nếu có) và chạy lại bắt đầu từ bước này"
                      >
                        <RotateCcw className="w-4 h-4 text-white" />
                        Chạy Quy Trình Từ Đây
                      </button>
                      
                      <button
                        onClick={saveEditedStep}
                        className="flex items-center gap-2 bg-[#141414] hover:bg-neutral-800 hover:scale-[1.01] text-xs font-bold text-white uppercase tracking-wider py-2 px-5 rounded-none border-2 border-[#141414] shadow-[1.5px_1.5px_0px_#141414] cursor-pointer transition-all"
                      >
                        <Save className="w-4 h-4 text-emerald-400" />
                        Lưu Thay Đổi
                      </button>
                    </div>
                  </div>

                  {/* Step Output result block inside Block 2 (if available) */}
                  {activeStep.result && (
                    <div className="flex flex-col gap-2.5 bg-white border-2 border-[#141414] p-4 shadow-[2px_2px_0px_rgba(0,0,0,0.15)] mt-1">
                      <div className="flex items-center justify-between pb-1.5 border-b border-[#141414]/10 mb-2">
                        <div className="flex items-center gap-1.5">
                          <FileText className="w-4 h-4 text-[#141414]/80 animate-pulse" />
                          <h4 className="text-xs font-bold text-[#141414] uppercase tracking-wider">
                            📝 Kết quả phản hồi (Có thể hiệu chỉnh lại)
                          </h4>
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            onClick={() => handleCopyText(activeStep.result, activeStep.id)}
                            className="p-1 px-2 border border-[#141414] bg-[#F2F1EE] text-[11px] uppercase font-bold flex items-center gap-1 hover:bg-[#141414] hover:text-white transition cursor-pointer"
                            title="Sao chép nội dung đầu ra của bước này"
                          >
                            <Copy className="w-3 h-3" />
                            <span>Copy</span>
                          </button>
                        </div>
                      </div>

                      <textarea
                        id="textarea-step-result-v2"
                        rows={8}
                        value={activeStep.result}
                        onChange={(e) => handleUpdateStepResult(activeStep.id, e.target.value)}
                        className="w-full bg-[#FAF9F5] border-2 border-[#141414]/80 p-3 text-xs font-mono text-[#141414] focus:outline-none focus:border-black leading-relaxed resize-y select-text"
                        placeholder="Nội dung kết quả..."
                      />
                    </div>
                  )}

                </div>
              );
            })()}
          </div>

          {/* Block 3: Lưu Quy Trình Hiện Tại Thành Mẫu Mới */}
          <div id="block-3-save-preset" className="p-4 border-t-2 border-[#141414] bg-[#F2F1EE] select-none shrink-0">
            {showSavePresetForm ? (
              <div className="bg-white p-3.5 border-2 border-[#141414] rounded-none flex flex-col gap-2.5 animate-fade-in shadow-[2.5px_2.5px_0px_#141414]">
                <h4 className="text-xs font-bold uppercase tracking-wider text-[#141414] flex items-center gap-1.5 border-b border-[#141414]/10 pb-1.5 font-sans">
                  <Save className="w-3.5 h-3.5 text-[#141414]" />
                  Lưu quy trình hiện tại thành mẫu mới
                </h4>
                
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div className="flex flex-col gap-1">
                    <label className="text-[11px] uppercase font-bold text-[#141414]/70 leading-none font-mono">Tên kịch bản cài sẵn:</label>
                    <input
                      type="text"
                      value={presetName}
                      onChange={(e) => setPresetName(e.target.value)}
                      placeholder="Ví dụ: Quy trình phân tích Content..."
                      className="bg-[#FAF9F5] border border-[#141414] text-xs rounded-none p-1.5 text-[#141414] focus:outline-none focus:border-indigo-600 font-bold"
                    />
                  </div>

                  <div className="flex flex-col gap-1">
                    <label className="text-[9px] uppercase font-bold text-[#141414]/70 leading-none font-mono">Mô tả ngắn:</label>
                    <input
                      type="text"
                      value={presetDesc}
                      onChange={(e) => setPresetDesc(e.target.value)}
                      placeholder="Ví dụ: 4 bước viết bài chuẩn SEO..."
                      className="bg-[#FAF9F5] border border-[#141414] text-xs rounded-none p-1.5 text-[#141414] focus:outline-none focus:border-indigo-600 font-serif italic"
                    />
                  </div>
                </div>

                <div className="flex items-center gap-1.5 justify-end mt-1 font-sans">
                  <button
                    onClick={handleSaveCurrentAsPreset}
                    className="bg-[#141414] hover:bg-neutral-800 py-1.5 px-4 text-xs font-bold text-white uppercase tracking-wider rounded-none cursor-pointer transition shadow-[1.5px_1.5px_0px_#141414] active:translate-y-[1px] active:shadow-none"
                  >
                    Lưu lại
                  </button>
                  <button
                    onClick={() => {
                      setShowSavePresetForm(false);
                      setPresetName("");
                      setPresetDesc("");
                    }}
                    className="bg-transparent border border-[#141414] hover:bg-[#FAF9F5] py-1.5 px-4 text-xs font-bold text-[#141414] uppercase tracking-wider rounded-none cursor-pointer transition"
                  >
                    Hủy
                  </button>
                </div>
              </div>
            ) : (
              <button
                onClick={() => setShowSavePresetForm(true)}
                className="w-full flex items-center justify-center gap-1.5 border-2 border-[#141414] bg-white hover:bg-amber-50 active:translate-y-[1px] py-2.5 px-4 text-xs font-bold uppercase tracking-wider text-[#141414] transition-all cursor-pointer shadow-[3px_3px_0px_#141414] active:shadow-[1px_1px_0px_#141414]"
              >
                <Save className="w-4 h-4 text-emerald-600" />
                <span>Lưu Quy Trình Hiện Tại Thành Mẫu Mới</span>
              </button>
            )}
          </div>

        </div>
        )}

        {/* Drag Resizer 2 (Vietnamese: Thanh co dãn giữa cột giữa và cột phải) */}
        {mainNavigationTab === "content" && (
          <div 
            onMouseDown={startRightResize} 
            className="hidden lg:flex w-[6px] hover:w-[10px] bg-neutral-300 hover:bg-amber-400 cursor-col-resize active:bg-amber-500 transition-all shrink-0 border-r-2 border-[#141414] h-[550px] lg:h-[calc(100vh-190px)] items-center justify-center relative group z-30"
            title="Kéo thả để co giãn khoảng cách cột phải"
          >
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 flex flex-col gap-1 opacity-40 group-hover:opacity-100 transition-opacity">
              <span className="w-1 h-1 bg-[#141414] rounded-full" />
              <span className="w-1 h-1 bg-[#141414] rounded-full" />
              <span className="w-1 h-1 bg-[#141414] rounded-full" />
            </div>
          </div>
        )}

        {/* COL 3: RIGHT PANEL - CHAT WORKSPACE (Drag Resizable) */}
        {mainNavigationTab === "content" && (
          <div className={`resizable-right w-full flex flex-col bg-[#FAF9F5] h-[550px] lg:h-[calc(100vh-190px)] p-5 border-[#141414] overflow-hidden relative transition-all duration-300 ${
            !currentUser ? "pointer-events-none opacity-40 filter blur-[0.5px]" : ""
          }`}>
          
          {/* Top persistent control panel for Chat Workspace */}
          <div className="flex items-center justify-between pb-3.5 mb-4 border-b-2 border-[#141414] shrink-0 font-sans select-none relative z-40">
            <div className="flex items-center gap-2">
              <MessageSquare className="w-4 h-4 text-[#141414]" />
              <div className="flex flex-col text-left">
                <span className="text-xs font-black uppercase tracking-tight text-[#141414] leading-none">
                  HỘI THOẠI GEMINI
                </span>
                <span className="text-[11px] text-neutral-500 font-medium mt-0.5">
                  {activeChatTab === "workspace" ? "Kênh phân tích Workflow kịch bản" : "Trò chuyện tự do độc lập với AI"}
                </span>
              </div>
              <span className={`text-[10.5px] font-mono font-bold px-1.5 py-0.5 border border-[#141414] ml-2 shrink-0 ${
                activeChatTab === "workspace" ? "bg-amber-100 text-[#141414]" : "bg-teal-100 text-[#141414]"
              }`}>
                {activeChatTab === "workspace" ? "WORKSPACE" : "CHAT TỰ DO"}
              </span>
            </div>

            {/* Space-saving Switcher Icon with Dropdown Menu & Quick Model Selector */}
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-1 shrink-0">
                <span className="text-[11px] text-[#141414] opacity-75 font-mono font-bold uppercase hidden sm:inline">Mô hình:</span>
                <select
                  value={selectedModel}
                  onChange={(e) => {
                    setSelectedModel(e.target.value);
                    showToast(`Đã chuyển sang mô hình: ${e.target.value.toUpperCase()}`);
                  }}
                  className="bg-white border-2 border-[#141414] text-xs font-bold p-1 pr-1.5 focus:outline-none cursor-pointer text-[#141414] rounded-none shadow-[2px_2px_0px_#141414] uppercase hover:bg-neutral-50 transition"
                  title="Chọn mô hình Gemini để tối ưu hóa quota"
                >
                  <option value="gemini-3.5-flash">⚡ flash 3.5</option>
                  <option value="gemini-3.1-flash-lite">🍃 flash lite</option>
                  <option value="gemini-3.1-pro-preview">🧠 pro 3.1</option>
                </select>
              </div>

              <div className="relative">
              <button
                onClick={() => setPanelChatModeExpanded(!panelChatModeExpanded)}
                className="p-1.5 border-2 border-[#141414] bg-white hover:bg-neutral-100 active:translate-y-[1px] transition shadow-[2px_2px_0px_#141414] active:shadow-none flex items-center gap-1.5 cursor-pointer rounded-none"
                title="Chọn chế độ hội thoại (Workspace / Tự do)"
              >
                <Bot className="w-4 h-4 text-indigo-700" />
                <Settings2 className="w-3.5 h-3.5 text-neutral-600 animate-spin" style={{ animationDuration: '6s' }} />
                <ChevronDown className="w-3 h-3 text-[#141414]" />
              </button>

              {panelChatModeExpanded && (
                <>
                  {/* Invisible backdrop for closing dropdown */}
                  <div 
                    className="fixed inset-0 z-40 cursor-default" 
                    onClick={() => setPanelChatModeExpanded(false)}
                  />
                  
                  <div className="absolute right-0 top-full mt-2 w-72 bg-white border-2 border-[#141414] shadow-[4px_4px_0px_#141414] p-3.5 z-50 animate-fade-in flex flex-col gap-2.5 font-sans">
                    <div className="flex items-center justify-between border-b border-[#141414]/15 pb-2">
                      <span className="text-xs font-bold uppercase tracking-wider text-[#141414]">CHỌN CHẾ ĐỘ CHAT</span>
                      <button 
                        type="button"
                        onClick={() => setPanelChatModeExpanded(false)}
                        className="text-[#141414] hover:bg-neutral-100 text-xs w-5 h-5 flex items-center justify-center border border-transparent hover:border-black rounded-none cursor-pointer font-bold"
                      >
                        ✕
                      </button>
                    </div>
                    
                    {/* Option 1: Workspace Workflow Chat */}
                    <div 
                      onClick={() => {
                        setActiveChatTab("workspace");
                        setPanelChatModeExpanded(false);
                        showToast("Đã chuyển sang: Hội thoại Workspace");
                      }}
                      className={`border-2 p-2.5 cursor-pointer relative transition-all rounded-none flex items-start gap-2.5 select-none text-left ${
                        activeChatTab === "workspace" 
                          ? "bg-amber-50 border-[#141414] shadow-[1.5px_1.5px_0px_#141414]" 
                          : "bg-white border-neutral-300 hover:border-neutral-400"
                      }`}
                    >
                      <div className={`p-1 border border-black shrink-0 ${activeChatTab === "workspace" ? "bg-[#141414] text-white" : "bg-neutral-100 text-[#141414]"}`}>
                        <Layers className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-[#141414]">1. Workspace (Kịch bản)</span>
                          {activeChatTab === "workspace" && (
                            <span className="w-2 h-2 bg-emerald-500 rounded-full border border-black"></span>
                          )}
                        </div>
                        <p className="text-[11px] text-neutral-500 leading-normal font-serif italic mt-0.5">
                          Từng bước theo workflow thông minh. Tự động chuyển về đây khi chạy kịch bản.
                        </p>
                      </div>
                    </div>

                    {/* Option 2: Free Gemini Chat */}
                    <div 
                      onClick={() => {
                        setActiveChatTab("free");
                        setPanelChatModeExpanded(false);
                        showToast("Đã chuyển sang: Trò chuyện tự do với AI");
                      }}
                      className={`border-2 p-2.5 cursor-pointer relative transition-all rounded-none flex items-start gap-2.5 select-none text-left ${
                        activeChatTab === "free" 
                          ? "bg-[#FAF9F5] border-[#141414] shadow-[1.5px_1.5px_0px_#141414]" 
                          : "bg-white border-neutral-300 hover:border-neutral-400"
                      }`}
                    >
                      <div className={`p-1 border border-black shrink-0 ${activeChatTab === "free" ? "bg-[#141414] text-white" : "bg-neutral-100 text-[#141414]"}`}>
                        <Bot className="w-3.5 h-3.5" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-bold uppercase text-[#141414]">2. Trò chuyện tự do</span>
                          {activeChatTab === "free" && (
                            <span className="w-2 h-2 bg-emerald-500 rounded-full border border-black"></span>
                          )}
                        </div>
                        <p className="text-[11px] text-neutral-500 leading-normal font-serif italic mt-0.5">
                          Hỏi đáp nhanh không ràng buộc. Giúp tìm ý tưởng và nhào nặn tư duy tự do.
                        </p>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

          {activeChatTab === "workspace" ? (
            <div className="flex flex-col flex-1 h-full overflow-y-auto pr-1">
              {/* Compact Chat info indicator */}
              <div className="p-3 border-2 border-[#141414] bg-[#F2F1EE] rounded-none mb-4 select-none shrink-0 text-left flex flex-col gap-1.5 animate-fade-in">
                <p className="text-xs font-serif italic text-neutral-600 leading-tight border-b border-dashed border-[#141414]/10 pb-1.5">
                  ✨ Các phản hồi của Gemini được sắp xếp tuần tự theo từng nhiệm vụ đã chạy của kịch bản bên trái.
                </p>
                <div className="flex items-start gap-1.5 text-[11px] font-sans text-amber-800 font-bold">
                  <span className="text-[10px] bg-amber-200 text-amber-900 px-1 py-0.2 shrink-0 border border-amber-800">MẸO</span>
                  <span>Hãy dán mã <code>{`{{so_ky_tu}}`}</code> (số ký tự) hoặc <code>{`{{so_tu}}`}</code> (số từ) vào prompt để hệ thống tự điền thống kê đầu vào cho mô hình AI nhé!</span>
                </div>
                <div className="flex items-center gap-1.5 text-[11px] font-sans text-neutral-600 font-semibold pt-1 border-t border-dashed border-neutral-300">
                  <span className="text-[10px] bg-neutral-100 text-neutral-800 px-1 py-0.2 shrink-0 border border-neutral-400">CORE</span>
                  <span>Chọn mô hình <strong className="underline decoration-wavy">Flash Lite</strong> phía trên để tiết kiệm và tránh lỗi quá tải API.</span>
                </div>
              </div>

              {/* Active Chat Timeline */}
              <div className="flex flex-col gap-4 flex-1 pb-10">
                {/* Source initial context bubble */}
                {initialInput.trim() && (
                  <div className="flex flex-col gap-1 max-w-[90%] self-end">
                    <div className="bg-[#141414] text-[#E4E3E0] p-3 shadow-[2px_2px_0px_rgba(0,0,0,0.15)] border-2 border-[#141414] rounded-none">
                      <span className="text-[10px] font-mono tracking-widest font-bold uppercase text-neutral-400 block mb-1">Nội Dung Đầu Vào Ban Đầu</span>
                      <p className="text-xs font-sans whitespace-pre-wrap leading-relaxed italic pr-1">{initialInput}</p>
                    </div>
                  </div>
                )}

                {/* Conversational mapping */}
                {(() => {
                  const activeSteps = steps.filter(s => s.status !== "idle" || s.result);
                  if (activeSteps.length === 0) {
                    return (
                      <div className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-neutral-400 rounded-none bg-white/40 my-auto text-center">
                        <Bot className="w-8 h-8 text-neutral-400 mb-2 animate-bounce" />
                        <p className="text-xs font-bold uppercase text-neutral-500 font-mono">Chưa có hoạt động nào</p>
                        <p className="text-xs text-neutral-400 font-serif italic mt-1 max-w-xs">
                          Bấm "Bắt đầu xử lý" ở cột giữa để kích hoạt chuỗi tác vụ và xem phản hồi tương tự màn hình chat Gemini tại đây.
                        </p>
                      </div>
                    );
                  }

                  return activeSteps.map((step) => {
                    const isRunning = step.status === "running";
                    const isCompleted = step.status === "completed" || !!step.result;
                    const isFailed = step.status === "failed";

                    return (
                      <div key={`chat-${step.id}`} className="flex flex-col gap-3 mt-2 animate-fade-in">
                        
                        {/* User Prompt (Step text) */}
                        <div className="flex flex-col gap-1 max-w-[90%] self-end group relative">
                          <div className="bg-[#D8D7D3] border-2 border-[#141414] text-[#141414] p-3 shadow-[2.5px_2.5px_0px_#141414] rounded-none">
                            <div className="flex items-center justify-between gap-4 border-b border-[#141414]/10 pb-1.5 mb-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-[#141414]/60">
                              <span>Prompt của bước:</span>
                              <span>{step.title}</span>
                            </div>
                            
                            {editingChatStepId === step.id ? (
                              <div className="flex flex-col gap-2 mt-1 min-w-[240px]">
                                <textarea
                                  value={editingPromptText}
                                  onChange={(e) => setEditingPromptText(e.target.value)}
                                  rows={4}
                                  className="w-full bg-white border-2 border-[#141414] p-2 text-xs font-mono text-[#141414] focus:outline-none focus:border-indigo-600 resize-y"
                                  placeholder="Nhập nội dung hiệu chỉnh prompt..."
                                />
                                <div className="flex flex-wrap items-center justify-end gap-1.5 mt-1">
                                  <button
                                    onClick={() => {
                                      if (!editingPromptText.trim()) return;
                                      const idx = steps.findIndex(s => s.id === step.id);
                                      updateStepPromptOnly(step.id, editingPromptText);
                                      setEditingChatStepId(null);
                                      // Trigger rerun sequence immediately
                                      runWorkflowFromIndex(idx);
                                    }}
                                    className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold uppercase rounded-none border-2 border-indigo-950 flex items-center gap-1 cursor-pointer hover:opacity-95 active:translate-y-[0.5px] shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.15)]"
                                  >
                                    <Sparkles className="w-3.5 h-3.5 text-amber-300" /> Lưu & Chạy Lại
                                  </button>
                                  <button
                                    onClick={() => {
                                      if (!editingPromptText.trim()) return;
                                      updateStepPromptOnly(step.id, editingPromptText);
                                      setEditingChatStepId(null);
                                      showToast("Đã lưu prompt thành công!");
                                    }}
                                    className="px-2 py-1 bg-[#141414] text-white text-xs font-bold uppercase rounded-none border border-black flex items-center gap-0.5 cursor-pointer hover:opacity-90 active:translate-y-[0.5px]"
                                  >
                                    <Check className="w-3 h-3 text-emerald-400" /> Chỉ Lưu
                                  </button>
                                  <button
                                    onClick={() => setEditingChatStepId(null)}
                                    className="px-2 py-1 bg-white text-[#141414] text-xs font-bold uppercase rounded-none border-2 border-[#141414] flex items-center gap-0.5 cursor-pointer hover:bg-neutral-100"
                                  >
                                    <X className="w-3 h-3" /> Hủy
                                  </button>
                                </div>
                              </div>
                            ) : (
                              <>
                                <p className="text-xs font-mono leading-relaxed whitespace-pre-wrap break-words">{step.prompt}</p>
                                
                                {/* 2 Beautiful Gemini-like icon buttons placed below the prompt text */}
                                <div className="flex items-center justify-end gap-3.5 mt-3 pt-2.5 border-t border-[#141414]/10 opacity-80 group-hover:opacity-100 transition-all">
                                  <button
                                    onClick={() => runWorkflowFromIndex(steps.findIndex(s => s.id === step.id))}
                                    className="p-1 border border-neutral-300 bg-white hover:border-[#141414] hover:bg-indigo-50 transition-all text-[#141414] cursor-pointer flex items-center gap-1 text-[11px] font-sans font-bold uppercase active:translate-y-[0.5px] rounded-none px-2 shadow-[1.5px_1.5px_0px_#141414] hover:shadow-none"
                                    title="Chạy lại quy trình bắt đầu từ prompt này"
                                  >
                                    <RotateCcw className="w-3 h-3 text-indigo-700" />
                                    <span>Chạy lại từ đây</span>
                                  </button>

                                  <button
                                    onClick={() => {
                                      setEditingChatStepId(step.id);
                                      setEditingPromptText(step.prompt);
                                    }}
                                    className="p-1 border border-neutral-300 bg-white hover:border-[#141414] hover:bg-amber-50 transition-all text-[#141414] cursor-pointer flex items-center gap-1 text-[11px] font-sans font-bold uppercase active:translate-y-[0.5px] rounded-none px-2 shadow-[1.5px_1.5px_0px_#141414] hover:shadow-none"
                                    title="Chỉnh sửa nội dung prompt"
                                  >
                                    <Edit3 className="w-3 h-3 text-amber-600" />
                                    <span>Chỉnh Sửa</span>
                                  </button>
                                </div>
                              </>
                            )}
                          </div>
                        </div>

                        {/* Gemini Response (Reply output) */}
                        <div className="flex flex-col gap-1 max-w-[95%] self-start w-full">
                          <div className="bg-white border-2 border-[#141414] text-[#141414] p-4 shadow-[3px_3px_0px_#141414] rounded-none">
                            
                            <div className="flex items-center justify-between border-b border-[#141414]/15 pb-2 mb-2">
                              <div className="flex items-center gap-1.5">
                                <div className="w-5 h-5 bg-[#141414] rounded-none flex items-center justify-center">
                                  <Sparkles className="w-3 h-3 text-white animate-spin" style={{ animationDuration: '3s' }} />
                                </div>
                                <span className="text-xs font-bold uppercase tracking-tight text-[#141414]">
                                  Gemini // Response [ {step.title} ]
                                </span>
                              </div>

                              {/* Chat quick actions */}
                              {isCompleted && (
                                <div className="flex items-center gap-1">
                                  <button
                                    onClick={() => handleCopyText(step.result, step.id)}
                                    className={`text-[11px] font-bold uppercase px-2 py-1 flex items-center gap-1 border transition ${
                                      copiedStepId === step.id 
                                        ? "bg-emerald-600 text-white border-emerald-700" 
                                        : "bg-[#F2F1EE] text-[#141414] border-[#141414] hover:bg-[#141414] hover:text-[#E4E3E0]"
                                    }`}
                                    title="Sao chép toàn bộ phản hồi này"
                                  >
                                    <Copy className="w-3 h-3" />
                                    <span>{copiedStepId === step.id ? "Đã chép" : "Copy"}</span>
                                  </button>
                                </div>
                              )}
                            </div>

                            {/* Contents details */}
                            {isRunning && (
                              <div className="flex flex-col gap-2 py-4 items-center justify-center text-center">
                                <Loader2 className="w-6 h-6 animate-spin text-[#141414] mb-1" />
                                <p className="text-xs font-bold uppercase font-mono tracking-wider text-[#141414]/75 animate-pulse">
                                  Đang phân tích và xuất phản hồi...
                                </p>
                                <p className="text-[11px] font-serif italic text-neutral-400">
                                  Mô hình đang tích hợp dữ liệu ngữ cảnh tuần tự phía trước...
                                </p>
                              </div>
                            )}

                            {isFailed && (
                              <div className="p-3 bg-rose-50 border border-rose-300 text-rose-800 text-xs font-mono rounded-none">
                                <span className="font-bold">❌ Lỗi cuộc gọi Gemini:</span> Không thể xử lý yêu cầu phản hồi này. Vui lòng kết nối lại.
                              </div>
                            )}

                            {isCompleted && (
                              <div className="prose max-w-none text-xs text-[#141414] leading-relaxed font-sans whitespace-pre-wrap max-h-[355px] overflow-y-auto selection:bg-black selection:text-white dark-scroll bg-[#FAF9F5] p-3.5 border border-[#141414]/10">
                                {step.result}
                              </div>
                            )}
                          </div>
                        </div>

                      </div>
                    );
                  });
                })()}
              </div>
            </div>
          ) : (
            <div className="flex flex-col flex-1 h-full overflow-hidden font-sans">
              {/* Compact Chat info indicator */}
              <div className="p-3 border-2 border-[#141414] bg-[#FFEBB3] rounded-none mb-4 select-none shrink-0 flex items-center justify-between gap-4 text-left transition-all">
                {showClearFreeChatConfirm ? (
                  <div className="flex items-center justify-between w-full gap-2.5 animate-fade-in">
                    <span className="text-xs font-sans font-bold text-red-850 leading-tight">
                      ⚠️ Bạn có chắc chắn muốn xóa toàn bộ lịch sử trò chuyện tự do?
                    </span>
                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        onClick={() => {
                          setFreeChatHistory([
                            {
                              id: "msg-welcome",
                              role: "model",
                              text: "Lịch sử trò chuyện tự do đã được dọn sạch. Bạn hãy đặt câu hỏi tự do bất kỳ ở ô nhập tin nhắn bên dưới nhé!",
                              timestamp: Date.now()
                            }
                          ]);
                          setShowClearFreeChatConfirm(false);
                          showToast("Đã dọn sạch lịch sử đoạn chat!");
                        }}
                        className="px-2 py-1 bg-rose-600 text-white text-xs font-bold uppercase rounded-none border border-rose-955 shadow-[1.5px_1.5px_0px_#141414] hover:bg-rose-700 cursor-pointer active:translate-y-[0.5px]"
                      >
                        Chắc chắn
                      </button>
                      <button
                        onClick={() => setShowClearFreeChatConfirm(false)}
                        className="px-1.5 py-1 bg-white text-[#141414] text-xs font-semibold uppercase rounded-none border border-[#141414] hover:bg-neutral-50 cursor-pointer"
                      >
                        Hủy
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <p className="text-xs font-serif italic text-neutral-700 leading-tight">
                      ✨ Sân chơi độc lập, gõ câu hỏi bất kỳ để tìm kiếm ý tưởng hoặc thảo luận tự do ngoài kịch bản.
                    </p>
                    <button
                      onClick={() => {
                        setShowClearFreeChatConfirm(true);
                      }}
                      className="p-1.5 border-2 border-[#141414] bg-white hover:bg-rose-50 transition rounded-none cursor-pointer text-rose-600 shrink-0 shadow-[2px_2px_0px_#141414] active:translate-y-[0.5px] active:shadow-none"
                      title="Đặt lại đoạn chat tự do này"
                    >
                      <Trash2 className="w-3.5 h-3.5 text-rose-600" />
                    </button>
                  </>
                )}
              </div>

              {/* Message scroll container */}
              <div id="free-chat-messages" className="flex-1 overflow-y-auto pr-1 flex flex-col gap-4 mb-3.5 custom-scroll">
                {freeChatHistory.map((msg, index) => {
                  const isUser = msg.role === "user";
                  const isEditing = editingFreeMsgId === msg.id;

                  return (
                    <div 
                      key={msg.id || `free-msg-${index}`} 
                      className={`flex flex-col gap-1 max-w-[90%] group ${isUser ? "self-end" : "self-start w-full"}`}
                    >
                      <div className={`p-4 border-2 border-[#141414] rounded-none shadow-[2.5px_2.5px_0px_rgba(0,0,0,0.15)] ${
                        isUser 
                          ? "bg-[#D8D7D3] text-[#141414]" 
                          : "bg-white text-[#141414]"
                      }`}>
                        <div className="flex items-center justify-between border-b border-[#141414]/10 pb-1.5 mb-1.5 text-[10px] font-mono font-bold uppercase tracking-wider text-neutral-500">
                          <span className="flex items-center gap-1">
                            {isUser ? <User className="w-3 h-3 text-[#141414]" /> : <Sparkles className="w-3 h-3 text-emerald-600 animate-spin" style={{ animationDuration: '4s' }} />}
                            {isUser ? "BẠN (USER CHAT)" : "GEMINI ASSISTANT"}
                          </span>
                          {!isUser && (
                            <button
                              onClick={() => handleCopyText(msg.text, msg.id || `copy-${index}`)}
                              className="hover:text-black hover:underline flex items-center gap-0.5 cursor-pointer font-bold"
                              title="Sao chép câu trả lời của Gemini"
                            >
                              <Copy className="w-2.5 h-2.5" />
                              <span>Sao chép</span>
                            </button>
                          )}
                        </div>

                        {isEditing ? (
                          <div className="flex flex-col gap-2 min-w-[245px]">
                            <textarea
                              value={editingFreeMsgText}
                              onChange={(e) => setEditingFreeMsgText(e.target.value)}
                              rows={4}
                              className="w-full bg-white border-2 border-[#141414] p-2 text-xs font-mono text-[#141414] focus:outline-none focus:border-indigo-600 resize-y"
                              placeholder="Chỉnh sửa câu hỏi tự do của bạn..."
                            />
                            <div className="flex flex-wrap items-center justify-end gap-1.5">
                              <button
                                onClick={() => {
                                  if (!editingFreeMsgText.trim()) return;
                                  const text = editingFreeMsgText;
                                  setEditingFreeMsgId(null);
                                  handleRerunFreeChatMessage(index, text);
                                }}
                                className="px-2.5 py-1.5 bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold uppercase rounded-none border-2 border-indigo-950 flex items-center gap-1 cursor-pointer hover:opacity-95 active:translate-y-[0.5px] shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.15)]"
                              >
                                <Sparkles className="w-3.5 h-3.5 text-amber-300 animate-pulse" /> Lưu & Chạy Lại
                              </button>
                              <button
                                onClick={() => {
                                  if (!editingFreeMsgText.trim()) return;
                                  const updated = [...freeChatHistory];
                                  updated[index] = { ...updated[index], text: editingFreeMsgText, timestamp: Date.now() };
                                  setFreeChatHistory(updated);
                                  setEditingFreeMsgId(null);
                                  showToast("Đã cập nhật câu hỏi!");
                                }}
                                className="px-2 py-1 bg-[#141414] text-white text-xs font-bold uppercase rounded-none border border-black flex items-center gap-0.5 cursor-pointer hover:opacity-90 active:translate-y-[0.5px]"
                              >
                                <Check className="w-3 h-3 text-emerald-400" /> Chỉ Lưu
                              </button>
                              <button
                                onClick={() => setEditingFreeMsgId(null)}
                                className="px-2 py-1 bg-white text-[#141414] text-xs font-bold uppercase rounded-none border-2 border-[#141414] flex items-center gap-0.5 cursor-pointer hover:bg-neutral-100"
                              >
                                <X className="w-3 h-3" /> Hủy
                              </button>
                            </div>
                          </div>
                        ) : (
                          <>
                            <div className="text-xs font-sans whitespace-pre-wrap leading-relaxed select-text markdown-body">
                              <Markdown>{msg.text}</Markdown>
                              
                              {msg.images && msg.images.length > 0 && (
                                <div className="mt-3 flex flex-col gap-2">
                                  {msg.images.map((img, i) => (
                                    <img key={i} src={img} alt="Generated" className="rounded-none border-2 border-slate-900 max-w-[320px] w-full shadow-[2px_2px_0px_#141414] hover:shadow-[1px_1px_0px_#141414] active:translate-y-px transition-all" />
                                  ))}
                                </div>
                              )}
                              
                              {msg.videos && msg.videos.length > 0 && (
                                <div className="mt-3 flex flex-col gap-2">
                                  {msg.videos.map((vid, i) => (
                                    <video key={i} src={vid} controls autoPlay loop className="rounded-none border-2 border-slate-900 max-w-[320px] w-full shadow-[2px_2px_0px_#141414]" />
                                  ))}
                                </div>
                              )}
                            </div>
                            
                            {/* Edit & Rerun action buttons for User's input message */}
                            {isUser && msg.id !== "msg-welcome" && (
                              <div className="flex items-center justify-end gap-3.5 mt-3 pt-2.5 border-t border-[#141414]/10 opacity-80 group-hover:opacity-100 transition-all">
                                <button
                                  onClick={() => handleRerunFreeChatMessage(index)}
                                  className="p-1 border border-neutral-300 bg-white hover:border-[#141414] hover:bg-indigo-50 transition-all text-[#141414] cursor-pointer flex items-center gap-1 text-[11px] font-sans font-bold uppercase active:translate-y-[0.5px] rounded-none px-2 shadow-[1.5px_1.5px_0px_#141414] hover:shadow-none"
                                  title="Gửi lại câu hỏi này và làm mới câu trả lời"
                                >
                                  <RotateCcw className="w-3 h-3 text-indigo-700" />
                                  <span>Chạy lại từ đây</span>
                                </button>

                                <button
                                  onClick={() => {
                                    setEditingFreeMsgId(msg.id);
                                    setEditingFreeMsgText(msg.text);
                                  }}
                                  className="p-1 border border-neutral-300 bg-white hover:border-[#141414] hover:bg-amber-50 transition-all text-[#141414] cursor-pointer flex items-center gap-1 text-[11px] font-sans font-bold uppercase active:translate-y-[0.5px] rounded-none px-2 shadow-[1.5px_1.5px_0px_#141414] hover:shadow-none"
                                  title="Chỉnh sửa câu hỏi này"
                                >
                                  <Edit3 className="w-3 h-3 text-amber-600" />
                                  <span>Chỉnh Sửa</span>
                                </button>
                              </div>
                            )}
                          </>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Generating feedback */}
                {isFreeChatGenerating && (
                  <div className="flex flex-col gap-1 max-w-[85%] self-start w-full">
                    <div className="p-4 bg-white border-2 border-[#141414] shadow-[2.5px_2.5px_0px_rgba(0,0,0,0.15)] rounded-none flex items-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin text-[#141414]" />
                      <span className="text-xs font-bold font-mono text-neutral-600 animate-pulse uppercase tracking-wider">
                        Gemini đang phân tích và nhắn lại...
                      </span>
                    </div>
                  </div>
                )}
              </div>

              {/* Chat direct entry input area */}
              <form 
                onSubmit={handleSendFreeChatMessage}
                className="flex gap-2.5 bg-[#FAF9F5] pt-1.5 shrink-0 select-none pb-1"
              >
                <input
                  type="text"
                  value={freeChatInput}
                  onChange={(e) => setFreeChatInput(e.target.value)}
                  disabled={isFreeChatGenerating}
                  placeholder="Nhập câu hỏi tự do của bạn cho Gemini vào đây..."
                  className="flex-1 bg-white border-2 border-[#141414] p-3 text-xs text-[#141414] focus:outline-none focus:border-indigo-600 font-mono disabled:opacity-75 leading-relaxed shadow-[2px_2px_0px_#141414] placeholder:text-neutral-400"
                />
                <button
                  type="submit"
                  disabled={isFreeChatGenerating || !freeChatInput.trim()}
                  className="bg-[#141414] text-white hover:bg-neutral-800 hover:scale-[1.01] py-3 px-6 text-xs font-bold uppercase tracking-wider rounded-none cursor-pointer transition shadow-[2.5px_2.5px_0px_#000] disabled:opacity-50 disabled:cursor-not-allowed flex items-center justify-center gap-1.5 shrink-0"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>Gửi {freeChatInput.trim() ? `(Tốn ${freeChatInput.trim().length} Cr)` : ""}</span>
                </button>
              </form>
            </div>
          )}
        </div>
        )}

        {/* COL 2 & 3 REPLACED BY FLOW WORKSPACE WHEN ACTIVE (Full width) */}
        {mainNavigationTab === "flow" && (
          <div className="w-full flex-1 flex flex-col bg-[#0e0e0e] h-[calc(100vh-190px)] min-h-[550px] overflow-hidden font-sans relative">
            <BulkGenerator 
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              showError={showError}
              showToast={showToast}
              onRefillClick={() => setShowRefillModal(true)}
            />
          </div>
        )}

        {/* FLOW 3 TEST WORKSPACE WHEN ACTIVE (Full width) */}
        {mainNavigationTab === "flow3test" && (
          <div className="w-full flex-1 flex flex-col bg-[#0e0e0e] h-[calc(100vh-190px)] min-h-[550px] overflow-hidden font-sans relative">
            <BulkGenerator3 
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              showError={showError}
              showToast={showToast}
              onRefillClick={() => setShowRefillModal(true)}
            />
          </div>
        )}

        {/* FLOW 4 WORKSPACE WHEN ACTIVE (Full width) */}
        {mainNavigationTab === "flow4" && (
          <div className="w-full flex-1 flex flex-col bg-[#0e0e0e] h-[calc(100vh-190px)] min-h-[550px] overflow-hidden font-sans relative">
            <Flow4 
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              showError={showError}
              showToast={showToast}
              onRefillClick={() => setShowRefillModal(true)}
            />
          </div>
        )}

        {/* SRT TRANSLATOR WORKSPACE */}
        {mainNavigationTab === "srt" && (
          <div className="w-full flex-1 flex flex-col bg-[#0e0e0e] h-[calc(100vh-190px)] min-h-[550px] overflow-hidden font-sans relative">
            <SrtTranslator 
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              showError={showError}
              showToast={showToast}
              onRefillClick={() => setShowRefillModal(true)}
            />
          </div>
        )}

        {/* TTS STUDIO WORKSPACE WHEN ACTIVE (Full width) */}
        {mainNavigationTab === "tts" && (
          <div className="w-full flex-1 flex flex-col h-[calc(100vh-190px)] min-h-[550px] overflow-hidden font-sans relative">
            <TtsStudio 
              currentUser={currentUser}
              setCurrentUser={setCurrentUser}
              showError={showError}
              showToast={showToast}
              onRefillClick={() => setShowRefillModal(true)}
              ttsText={ttsText}
              setTtsText={setTtsText}
              ttsVoice={ttsVoice}
              setTtsVoice={setTtsVoice}
              ttsSpeed={ttsSpeed}
              setTtsSpeed={setTtsSpeed}
              isGeneratingTts={isGeneratingTts}
              setIsGeneratingTts={setIsGeneratingTts}
              generatedAudios={generatedAudios}
              setGeneratedAudios={setGeneratedAudios}
              handleGenerateTts={handleGenerateTts}
            />
          </div>
        )}

        {/* VIP WORKSPACE WHEN ACTIVE (Full width) */}
        {mainNavigationTab === "vip" && (
          <div className="w-full flex-1 flex flex-col h-[calc(100vh-190px)] min-h-[550px] overflow-hidden font-sans relative flex-grow bg-neutral-950">
            <VipWorkspace 
              currentUser={currentUser}
              showError={showError}
              showToast={showToast}
              onRefillClick={() => setShowRefillModal(true)}
              handleUserCreditDeduct={handleUserCreditDeduct}
            />
          </div>
        )}

        {/* COL 2 & 3 REPLACED BY FLOW WORKSPACE WHEN ACTIVE (Col span 9) - OBSOLETE DISABLED */}
        {false && mainNavigationTab === "flow" && (
          <div className={`lg:col-span-9 flex flex-col gap-5 p-6 bg-[#FAF9F5] h-[550px] lg:h-[calc(100vh-190px)] overflow-y-auto font-sans relative ${
            !currentUser ? "pointer-events-none opacity-40 filter blur-[0.5px]" : ""
          }`}>
            
            {/* Disclaimer if not logged in */}
            {!currentUser && (
              <div className="absolute inset-0 bg-[#E4E3E0]/50 backdrop-blur-[1px] z-50 flex items-center justify-center p-6 text-center select-none animate-fade-in">
                <div className="bg-white border-2 border-[#141414] p-6 max-w-sm shadow-[4px_4px_0px_#141414] flex flex-col items-center gap-3">
                  <User className="w-8 h-8 text-[#141414]" />
                  <h3 className="text-sm font-bold uppercase tracking-wider text-[#141414]">Khóa Tài Khoản</h3>
                  <p className="text-[11px] text-neutral-600 leading-normal font-medium">
                    Hãy đăng nhập tài khoản Đám mây ở cột trái để bắt đầu tạo tác hình ảnh và video chất lượng cao với Google Flow.
                  </p>
                </div>
              </div>
            )}

            {/* Top Row: Flow Selector (Image Creator / Video Creator) */}
            <div className="flex items-center justify-between border-b-2 border-[#141414] pb-4 select-none">
              <div className="flex gap-2">
                <button
                  onClick={() => setFlowMode("image")}
                  className={`px-4 py-2 border-2 border-[#141414] text-[10.5px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition ${
                    flowMode === "image"
                      ? "bg-amber-400 text-[#141414] shadow-[2px_2px_0px_#141414]"
                      : "bg-white text-[#141414] hover:bg-neutral-50 shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.1)]"
                  }`}
                >
                  <Image className="w-4 h-4 shrink-0" />
                  <span>Ảnh Tĩnh (200 Cr/Ảnh)</span>
                </button>
                <button
                  onClick={() => setFlowMode("video")}
                  className={`px-4 py-2 border-2 border-[#141414] text-[10.5px] font-bold uppercase tracking-wider flex items-center gap-1.5 cursor-pointer transition ${
                    flowMode === "video"
                      ? "bg-amber-400 text-[#141414] shadow-[2px_2px_0px_#141414]"
                      : "bg-white text-[#141414] hover:bg-neutral-50 shadow-[1.5px_1.5px_0px_rgba(0,0,0,0.1)]"
                  }`}
                >
                  <Video className="w-4 h-4 shrink-0" />
                  <span>Video Động (1000 Cr/Video)</span>
                </button>
              </div>

              <div className="hidden md:flex items-center gap-4 text-[10px] font-mono font-bold uppercase shrink-0 text-[#141414]">
                <div className="flex items-center gap-1.5 bg-yellow-100 border border-[#141414] px-2 py-1 shadow-[1px_1px_0px_#141414]">
                  <Cpu className="w-3.5 h-3.5 text-amber-800" />
                  <span>Kênh dịch vụ: <b className="text-amber-900 font-black">Google Veo & Imagen</b></span>
                </div>
              </div>
            </div>

            {/* FLOW ENGINE UI */}
            {flowMode === "image" ? (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                
                {/* Form controls (Col span 5/6) */}
                <div className="xl:col-span-12 xl:col-span-5 flex flex-col gap-4">
                  <div className="border-2 border-[#141414] bg-white p-4.5 shadow-[3px_3px_0px_#141414] flex flex-col gap-3.5">
                    <div className="flex items-center justify-between border-b pb-2 select-none">
                      <span className="text-[11px] font-black uppercase text-[#141414]">CẤU HÌNH THÔNG SỐ CHẾ TÁC ẢNH</span>
                      <Settings2 className="w-3.5 h-3.5 text-neutral-500" />
                    </div>

                    {/* Image Model Choice */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Lựa chọn AI Model:</label>
                      <select
                        value={imageModel}
                        onChange={(e) => setImageModel(e.target.value)}
                        className="bg-white border-2 border-[#141414] text-xs p-1.5 rounded-none font-mono focus:outline-none text-[#141414]"
                      >
                        <option value="gemini-3.1-flash-lite-image">Gemini 3.1 Flash Lite Image (Đa đề tài - Ổn định)</option>
                        <option value="gemini-3.1-flash-image">Gemini 3.1 Flash Image (Chất lượng cao 1K)</option>
                        <option value="gemini-3-pro-image">Gemini 3 Pro Image (Siêu thực - Cao cấp)</option>
                        <option value="imagen-3.0-generate-002">Imagen 3.0 Generate (Mỹ nghệ, vẽ tay)</option>
                        <option value="imagen-4.0-generate-001">Imagen 4.0 Premium (Cực nét, nghệ thuật cao)</option>
                      </select>
                    </div>

                    {/* Aspect Ratio */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Tỷ lệ khung hình:</label>
                      <div className="grid grid-cols-5 gap-1.5">
                        {["1:1", "16:9", "9:16", "4:3", "3:4"].map((ratio) => (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() => setImageAspectRatio(ratio)}
                            className={`border border-[#141414] py-1 text-[10px] font-bold font-mono transition cursor-pointer rounded-none ${
                              imageAspectRatio === ratio 
                                ? "bg-amber-400 text-[#141414]" 
                                : "bg-neutral-50 hover:bg-neutral-100 text-[#141414]/80"
                            }`}
                          >
                            {ratio}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Artistic Style */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Phong cách mỹ nghệ:</label>
                      <select
                        value={imageStyle}
                        onChange={(e) => setImageStyle(e.target.value)}
                        className="bg-white border-2 border-[#141414] text-xs p-1.5 rounded-none font-sans focus:outline-none text-[#141414]"
                      >
                        <option value="realistic">📷 Nhiếp ảnh siêu tả thực (Realistic Landscape/Portrait)</option>
                        <option value="anime">🌸 Phong cách Anime hiện đại, màu nước lấp lánh</option>
                        <option value="cyberpunk">👾 Cyberpunk Neon rực rỡ, tương lai đen tối</option>
                        <option value="watercolor">🎨 Tranh màu nước chảy loang tinh tế, cổ điển</option>
                        <option value="pencil">✏️ Ký họa bút chì Graphite, phác thảo mộc mạc</option>
                        <option value="retro-synth">🌌 Retro Synthwave lung linh, hoài niệm thập niên 80</option>
                        <option value="none">🌐 Tự do (Dựa hoàn toàn vào prompt thô nhập vào)</option>
                      </select>
                    </div>

                    {/* Prompt Box */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Hộp gợi ý (Prompt):</label>
                      <textarea
                        rows={4}
                        value={imagePrompt}
                        onChange={(e) => setImagePrompt(e.target.value)}
                        placeholder="Mô tả ý tưởng tranh vẽ hoặc bức ảnh bạn muốn tạo bằng tiếng Anh hoặc tiếng Việt (Ví dụ: Một chú rồng vàng ngậm viên minh châu bay qua rặng trúc anh đào rực rỡ)..."
                        className="bg-[#FAF9F5] border-2 border-[#141414] p-2 text-xs font-mono focus:outline-none min-h-[100px] leading-relaxed resize-none rounded-none text-[#141414] placeholder:text-neutral-400"
                      />
                    </div>

                    {/* Negative prompt */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Gợi ý loại trừ (Negative Prompt - Không bắt buộc):</label>
                      <input
                        type="text"
                        value={imageNegativePrompt}
                        onChange={(e) => setImageNegativePrompt(e.target.value)}
                        placeholder="Vật thể méo mó, chữ viết thừa, mờ nhòe..."
                        className="bg-white border-2 border-[#141414] p-1.5 text-xs font-mono focus:outline-none rounded-none text-[#141414]"
                      />
                    </div>

                    {/* Submit Button */}
                    <button
                      type="button"
                      disabled={isGeneratingImage}
                      onClick={handleGenerateImageFlow}
                      className="w-full bg-[#141414] hover:bg-neutral-800 disabled:opacity-50 text-white font-bold uppercase tracking-wider py-3 border-2 border-[#141414] rounded-none text-xs shadow-[3px_3px_0px_#D8D7D3] transition active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isGeneratingImage ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Đang chế tác tác phẩm trên Google Flow...</span>
                        </>
                      ) : (
                        <>
                          <Sparkles className="w-4 h-4 text-amber-300 animate-bounce" />
                          <span>Phóng tác & Chế tác ảnh tĩnh ngay (Tốn 200 Cr)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Show current gallery of generated images (Col span 7/12) */}
                <div className="xl:col-span-12 xl:col-span-7 flex flex-col gap-3.5">
                  <div className="flex items-center justify-between select-none">
                    <span className="text-[11px] font-black uppercase text-[#141414] flex items-center gap-1 font-sans">
                      <Image className="w-4 h-4 text-neutral-600" />
                      THƯ VIỆN ẢNH ĐÃ CHẾ TÁC CỦA BẠN ({generatedImages.length})
                    </span>
                    {generatedImages.length > 0 && (
                      <button 
                        onClick={() => {
                          if(confirm("Bạn có chắc chắn muốn xóa toàn bộ tác phẩm ảnh không?")) {
                            setGeneratedImages([]);
                          }
                        }}
                        className="text-xs text-rose-600 font-bold hover:underline cursor-pointer"
                      >
                        Xóa tất cả
                      </button>
                    )}
                  </div>

                  {generatedImages.length === 0 ? (
                    <div className="border-2 border-dashed border-[#141414]/20 p-12 bg-white flex flex-col items-center justify-center text-center">
                      <Image className="w-10 h-10 text-neutral-300 mb-3" />
                      <p className="text-xs text-neutral-500 font-medium">Chưa có tác phẩm nào được chế tác.</p>
                      <p className="text-xs text-neutral-400 mt-1 font-mono uppercase text-center">LỒNG CÁNH Ý TƯỞNG CỦA BẠN VÀ KHỞI BIÊN NGAY BÊN CẠNH!</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      {generatedImages.map((img) => (
                        <div 
                          key={img.id}
                          className="border-2 border-[#141414] bg-white shadow-[3px_3px_0px_#141414] overflow-hidden flex flex-col animate-fade-in group text-left"
                        >
                          <div className="aspect-square bg-neutral-100 border-b border-[#141414] relative overflow-hidden flex items-center justify-center">
                            <img 
                              src={img.url} 
                              alt={img.prompt} 
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition duration-200"
                              referrerPolicy="no-referrer"
                            />
                            
                            {/* Download overlay on hover */}
                            <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-2">
                              <a 
                                href={img.url} 
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-2 bg-white border border-[#141414] hover:bg-neutral-100 shadow-[1px_1px_0px_#000] text-[#141414] font-bold text-xs"
                                title="Mở ảnh gốc"
                              >
                                Mở ảnh gốc
                              </a>
                            </div>
                          </div>
                          
                          <div className="p-3 text-left flex flex-col gap-1.5 select-all">
                            <span className="text-[9.5px] font-mono uppercase font-bold text-neutral-600 bg-neutral-100 px-1 border border-[#141414]/10 self-start">
                              🤖 {img.model} • {img.aspectRatio}
                            </span>
                            <p className="text-xs text-[#141414] leading-normal font-medium first-letter:uppercase line-clamp-2" title={img.prompt}>
                              Gợi ý: "{img.prompt}"
                            </p>
                            <span className="text-[10px] text-neutral-400 font-mono mt-0.5">
                              📅 {new Date(img.createdAt).toLocaleDateString("vi-VN")} {new Date(img.createdAt).toLocaleTimeString("vi-VN", {hour: "2-digit", minute: "2-digit"})}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                </div>
              </div>
            ) : (
              // VIDEO CREATION AREA
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-5 items-start">
                
                {/* Video controls */}
                <div className="xl:col-span-12 xl:col-span-5 flex flex-col gap-4">
                  <div className="border-2 border-[#141414] bg-white p-4.5 shadow-[3px_3px_0px_#141414] flex flex-col gap-3.5 animate-fade-in font-sans">
                    <div className="flex items-center justify-between border-b pb-2 select-none">
                      <span className="text-xs font-black uppercase text-[#141414]">CẤU HÌNH LIÊN THUẬT SIÊU LỘNG VIDEO</span>
                      <Settings2 className="w-3.5 h-3.5 text-neutral-500" />
                    </div>

                    {/* Video AI Model */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">AI Video Model:</label>
                      <select
                        value={videoModel}
                        onChange={(e) => setVideoModel(e.target.value)}
                        className="bg-white border-2 border-[#141414] text-xs p-1.5 rounded-none font-mono focus:outline-none text-[#141414]"
                      >
                        <option value="veo-3.1-lite-generate-preview">Google Veo 3.1 Lite (Cơ bản)</option>
                        <option value="veo-3.1-fast-generate-preview">Google Veo 3.1 Fast (1080p, tốc độ siêu cao)</option>
                        <option value="veo-3.1-generate-preview">Google Veo 3.1 Premium (Cơn sóng điện ảnh mượt)</option>
                      </select>
                    </div>

                    {/* Video Ratio */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">Tỷ lệ khung hình video:</label>
                      <div className="grid grid-cols-2 gap-2">
                        {["16:9", "9:16"].map((ratio) => (
                          <button
                            key={ratio}
                            type="button"
                            onClick={() => setVideoAspectRatio(ratio)}
                            className={`border border-[#141414] py-1 text-xs font-bold font-mono transition cursor-pointer rounded-none ${
                              videoAspectRatio === ratio 
                                ? "bg-amber-400 text-[#141414]" 
                                : "bg-neutral-50 hover:bg-neutral-100 text-[#141414]/85"
                            }`}
                          >
                            {ratio === "16:9" ? "🎬 Cinematic Horizontal (16:9)" : "📱 Vertical Short (9:16)"}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Camera Bewegung and Movement work */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">Camera Movement (Chuyển động máy ảnh):</label>
                      <select
                        value={videoCamera}
                        onChange={(e) => setVideoCamera(e.target.value)}
                        className="bg-white border-2 border-[#141414] text-xs p-1.5 rounded-none font-sans focus:outline-none text-[#141414]"
                      >
                        <option value="none">Trầm mặc (Static Camera - Đứng yên)</option>
                        <option value="zoom-in">🔍 Phóng to chậm (Zoom inside slowly)</option>
                        <option value="zoom-out">🔎 Thu nhỏ chậm (Zoom out scene)</option>
                        <option value="pan-left">⬅️ Liaison máy qua Trái (Pan to Left)</option>
                        <option value="pan-right">➡️ Liaison máy qua Phải (Pan to Right)</option>
                        <option value="orbit-dynamic">🔄 Quay vòng động cảnh đầy đặn (Dynamic Orbiting)</option>
                        <option value="tilt-up">⬆️ Lia máy ngước nhìn trời (Tilt Up)</option>
                        <option value="cinematic-epic">🌟 Bay flyby điện ảnh hoành tráng (Epic Drone flyby)</option>
                      </select>
                    </div>

                    {/* Force of motion speed */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">Tần suất chuyển động (Motion speed):</label>
                      <div className="grid grid-cols-3 gap-1.5">
                        {["low", "medium", "high"].map((motion) => (
                          <button
                            key={motion}
                            type="button"
                            onClick={() => setVideoMotion(motion)}
                            className={`border border-[#141414] py-1 text-xs font-bold font-mono transition uppercase cursor-pointer rounded-none ${
                              videoMotion === motion 
                                ? "bg-amber-400 text-[#141414]" 
                                : "bg-neutral-50 hover:bg-neutral-100 text-[#141414]/85"
                            }`}
                          >
                            {motion === "low" ? "Nhẹ" : motion === "medium" ? "Vừa" : "Mạnh mẽ"}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Video Prompt */}
                    <div className="flex flex-col gap-1 text-left">
                      <label className="text-[9.5px] font-bold uppercase font-mono tracking-wider text-neutral-600">Ý tưởng phân cảnh (Motion Prompt):</label>
                      <textarea
                        rows={4}
                        value={videoPrompt}
                        onChange={(e) => setVideoPrompt(e.target.value)}
                        placeholder="Mô tả ý nghĩ phân cảnh động của bạn (Ví dụ: Một phi thuyền tương lai cất cánh từ trung tâm thành phố rực rỡ ánh đèn neon đầy mây mờ che phủ, máy quay lia nhẹ từ dưới lên thượng mây)..."
                        className="bg-[#FAF9F5] border-2 border-[#141414] p-2 text-xs font-mono focus:outline-none min-h-[100px] leading-relaxed resize-none rounded-none text-[#141414] placeholder:text-neutral-400"
                      />
                    </div>

                    {/* Progress Loader bar */}
                    {isGeneratingVideo && (
                      <div className="bg-amber-50 border border-amber-500 p-3 flex flex-col gap-2 rounded-none text-left select-none animate-fade-in">
                        <span className="text-xs font-bold uppercase font-mono text-amber-950 flex items-center gap-1.5 font-sans">
                          <Loader2 className="w-3.5 h-3.5 animate-spin text-amber-800" />
                          <span>{videoStatusMsg}</span>
                        </span>
                        <div className="w-full bg-[#E4E3E0] h-3 border border-[#141414] relative overflow-hidden flex">
                          <div 
                            style={{ width: `${videoProgress}%` }} 
                            className="bg-amber-400 h-full border-r border-[#141414] transition-all duration-300"
                          ></div>
                          <span className="absolute inset-0 flex items-center justify-center text-[10px] font-mono font-bold text-[#141414]">
                            {videoProgress}% HOÀN THÀNH
                          </span>
                        </div>
                      </div>
                    )}

                    {/* Submit Button */}
                    <button
                      type="button"
                      disabled={isGeneratingVideo}
                      onClick={handleGenerateVideoFlow}
                      className="w-full bg-[#141414] hover:bg-neutral-800 disabled:opacity-50 text-white font-bold uppercase tracking-wider py-3 border-2 border-[#141414] rounded-none text-xs shadow-[3px_3px_0px_#D8D7D3] transition active:translate-y-[1px] cursor-pointer flex items-center justify-center gap-1.5"
                    >
                      {isGeneratingVideo ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin text-white" />
                          <span>Đang kiến tạo liên phân cảnh từ máy chủ...</span>
                        </>
                      ) : (
                        <>
                          <Video className="w-4 h-4 text-amber-300 animate-bounce" />
                          <span>Dựng phân cảnh Google Veo ngay (1,000 Cr)</span>
                        </>
                      )}
                    </button>
                  </div>
                </div>

                {/* Show current gallery of generated videos (Col span 7/12) */}
                <div className="xl:col-span-12 xl:col-span-7 flex flex-col gap-3.5">
                  <div className="flex items-center justify-between select-none">
                    <span className="text-[11px] font-black uppercase text-[#141414] flex items-center gap-1 font-sans">
                      <Video className="w-4 h-4 text-neutral-600" />
                      DANH SÁCH PHÂN CẢNH VEO ĐÃ SINH ({generatedVideos.length})
                    </span>
                    {generatedVideos.length > 0 && (
                      <button 
                        onClick={() => {
                          if(confirm("Bạn có chắc chắn muốn xóa toàn bộ tác phẩm video không?")) {
                            setGeneratedVideos([]);
                          }
                        }}
                        className="text-xs text-rose-600 font-bold hover:underline cursor-pointer"
                      >
                        Xóa tất cả
                      </button>
                    )}
                  </div>

                  {generatedVideos.length === 0 ? (
                    <div className="border-2 border-dashed border-[#141414]/20 p-12 bg-white flex flex-col items-center justify-center text-center">
                      <Video className="w-10 h-10 text-neutral-300 mb-3" />
                      <p className="text-xs text-neutral-500 font-medium">Chưa có video động nào được chế tác.</p>
                      <p className="text-xs text-neutral-400 mt-1 font-mono uppercase text-center">VĨNH THUẬT QUAY VEO SẼ LƯU DANH SÁCH CHI TIẾT TẠI ĐÂY!</p>
                    </div>
                  ) : (
                    <div className="grid grid-cols-1 gap-4">
                      {generatedVideos.map((vid) => (
                        <div 
                          key={vid.id}
                          className="border-2 border-[#141414] bg-white shadow-[3px_3px_0px_#141414] overflow-hidden flex flex-col animate-fade-in group text-left"
                        >
                          <div className="aspect-video bg-neutral-950 border-b border-[#141414] relative flex items-center justify-center">
                            <video 
                              src={vid.url} 
                              controls 
                              autoPlay 
                              loop 
                              muted 
                              className="w-full h-full object-contain"
                            />
                            
                            {/* Hover overlay links */}
                            <div className="absolute top-2 right-2 bg-black/60 border border-white/20 p-1 font-mono text-[10px] text-white select-none">
                              VEOPREVIEW
                            </div>
                          </div>
                          
                          <div className="p-3 flex flex-col gap-1.5 select-all font-sans">
                            <div className="flex gap-2 items-center">
                              <span className="text-[9.5px] font-mono uppercase font-bold text-indigo-800 bg-[#E0E7FF] px-1 border border-indigo-400 self-start">
                                🤖 {vid.model}
                              </span>
                              <span className="text-[9.5px] font-mono uppercase font-bold text-neutral-600 bg-neutral-100 px-1 border border-neutral-300 self-start">
                                {vid.aspectRatio}
                              </span>
                            </div>
                            <p className="text-xs text-[#141414] leading-normal font-medium first-letter:uppercase line-clamp-2" title={vid.prompt}>
                              Gợi ý: "{vid.prompt}"
                            </p>
                            <span className="text-[10px] text-neutral-400 font-mono mt-0.5">
                              📅 {new Date(vid.createdAt).toLocaleDateString("vi-VN")} {new Date(vid.createdAt).toLocaleTimeString("vi-VN", {hour: "2-digit", minute: "2-digit"})}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}

                </div>
              </div>
            )}

          </div>
        )}

      </main>

      {/* Footer section */}
      <footer id="app-footer" className="h-[72px] border-t-2 border-[#141414] bg-[#141414] text-[#E4E3E0] flex items-center justify-between px-6 py-4 shrink-0 font-mono text-xs uppercase tracking-widest mt-auto select-none">
        <div className="flex flex-wrap gap-4 sm:gap-6 text-neutral-400">
          <span>Session: #9421</span>
          <span className="hidden sm:inline">Status: Operations Live</span>
          <span>Target: Gemini API Sequential Execution</span>
        </div>
        <div className="flex items-center gap-3 text-neutral-400">
          <span className="hidden md:inline">Memory: 14.2MB</span>
          <div className="w-32 bg-[#E4E3E0]/20 h-2 flex">
            <div className="h-full bg-white w-3/4"></div>
          </div>
          <span>75%</span>
        </div>
      </footer>

      {/* Refill Request Modal */}
      {showRefillModal && (
        <div id="refill-modal" className="fixed inset-0 bg-[#141414]/80 flex items-center justify-center p-4 z-50 select-none font-sans animate-fade-in">
          <div className="bg-[#FAF9F5] border-3 border-[#141414] shadow-[8px_8px_0px_0px_#141414] w-full max-w-md overflow-hidden flex flex-col">
            {/* Modal Title bar */}
            <div className="bg-[#E4E3E0] border-b-2 border-[#141414] p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-amber-500 animate-pulse" />
                <h3 className="text-sm font-black uppercase tracking-tight text-[#141414]">
                  Yêu Cầu Nạp Credit
                </h3>
              </div>
              <button
                onClick={() => setShowRefillModal(false)}
                className="p-1 hover:bg-neutral-200 border border-[#141414] bg-white transition cursor-pointer"
              >
                <X className="w-4 h-4 text-[#141414]" />
              </button>
            </div>

            {/* Modal Content */}
            <form onSubmit={handleSendRefillRequest} className="p-5 flex flex-col gap-4">
              <div className="bg-amber-100 border border-amber-400 p-3 text-xs text-amber-900 font-medium leading-relaxed">
                💡 Số lượng ký tự của đề bài / đoạn văn bản đầu vào bạn gửi đến Gemini tương đương số Credit tiêu tốn. Admin sẽ duyệt và cấp Credit vào tài khoản của bạn.
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600">Số lượng Credits muốn nạp:</label>
                <input
                  type="number"
                  required
                  value={refillRequestAmount}
                  onChange={(e) => setRefillRequestAmount(e.target.value)}
                  placeholder="Ví dụ: 10000"
                  className="bg-white border-2 border-[#141414] text-xs p-2 text-[#141414] focus:outline-none focus:border-amber-500 font-mono"
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <label className="text-[11px] font-bold uppercase font-mono tracking-wider text-neutral-600 font-sans">Lời nhắn gửi Admin (Không bắt buộc):</label>
                <textarea
                  value={refillRequestMsg}
                  onChange={(e) => setRefillRequestMsg(e.target.value)}
                  placeholder="Lý do nạp credits..."
                  rows={3}
                  className="bg-white border-2 border-[#141414] text-xs p-2 text-[#141414] focus:outline-none focus:border-amber-500 resize-none font-sans"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2.5 border-t border-[#141414]/10 mt-2 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowRefillModal(false)}
                  className="px-4 py-2 bg-white text-[#141414] text-xs font-bold uppercase border-2 border-[#141414] hover:bg-neutral-100"
                >
                  Đóng
                </button>
                <button
                  type="submit"
                  disabled={isRefillRequestLoading}
                  className="px-4 py-2 bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-[#141414] text-xs font-bold uppercase border-2 border-[#141414] flex items-center justify-center gap-1.5 cursor-pointer shadow-[2px_2px_0px_#141414] active:translate-y-[1px] active:shadow-none"
                >
                  {isRefillRequestLoading && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>Gửi Yêu Cầu Nạp</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Google Contacts List Modal */}
      {showContactsModal && (
        <div id="contacts-modal" className="fixed inset-0 bg-[#141414]/80 flex items-center justify-center p-4 z-50 select-none font-sans animate-fade-in">
          <div className="bg-[#FAF9F5] border-3 border-[#141414] shadow-[8px_8px_0px_0px_#141414] w-full max-w-lg overflow-hidden flex flex-col h-[500px]">
            {/* Modal Title bar */}
            <div className="bg-[#E4E3E0] border-b-2 border-[#141414] p-4 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Users className="w-5 h-5 text-[#141414]" />
                <h3 className="text-sm font-black uppercase tracking-tight text-[#141414]">
                  Danh bạ liên hệ (Google Contacts)
                </h3>
              </div>
              <button
                id="btn-close-contacts"
                onClick={() => setShowContactsModal(false)}
                className="p-1 hover:bg-neutral-200 border border-[#141414] bg-white transition cursor-pointer"
              >
                <X className="w-4 h-4 text-[#141414]" />
              </button>
            </div>

            {/* Modal Content */}
            <div className="p-5 flex-1 overflow-y-auto">
              {contacts.length === 0 ? (
                <div className="text-center py-10">
                  <p className="text-xs font-semibold text-neutral-600">
                    Không tìm thấy liên hệ nào trong danh bạ Google của bạn.
                  </p>
                </div>
              ) : (
                <div className="flex flex-col gap-3">
                  <p className="text-xs font-mono text-neutral-500 uppercase tracking-wider mb-2">
                    Tổng cộng: {contacts.length} liên hệ được tìm thấy
                  </p>
                  <div className="flex flex-col gap-2.5">
                    {contacts.map((contact, index) => (
                      <div
                        key={index}
                        className="bg-white border-2 border-[#141414] p-3 shadow-[2.5px_2.5px_0px_0px_#141414] hover:bg-neutral-50 transition animate-fade-in"
                      >
                        <p className="text-sm font-bold text-[#141414] font-sans">
                          {contact.name}
                        </p>
                        {contact.email && (
                          <p className="text-xs font-mono text-neutral-600 mt-1 flex items-center gap-1 shrink-0 truncate">
                            <span>📧</span> {contact.email}
                          </p>
                        )}
                        {contact.phone && (
                          <p className="text-xs font-mono text-neutral-600 mt-0.5 flex items-center gap-1 shrink-0">
                            <span>📞</span> {contact.phone}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>

            {/* Modal Footer */}
            <div className="bg-[#E4E3E0] border-t-2 border-[#141414] p-4 flex justify-end">
              <button
                id="btn-close-contacts-footer"
                onClick={() => setShowContactsModal(false)}
                className="bg-[#141414] text-white py-1.5 px-4 text-xs font-bold uppercase border-2 border-black tracking-wider transition hover:bg-neutral-800 active:translate-y-[1px] cursor-pointer"
              >
                Đóng
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
