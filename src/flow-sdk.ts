export const Flow = {
  generate: {
    text: async (chunk: string, options: { systemInstruction: string; modelDisplayName: string }) => {
      // Map display name to real API models
      let model = "gemini-3.5-flash";
      if (options.modelDisplayName.includes("Banana")) {
        model = "gemini-3.1-flash-lite"; // Standard fast
      } else if (options.modelDisplayName.includes("Lite")) {
        model = "gemini-3.5-flash";
      } else if (options.modelDisplayName.includes("Pro")) {
        model = "gemini-3.1-pro-preview";
      }

      // We make a real call to the server-side proxy route
      const response = await fetch("/api/gemini/free-chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          model: model,
          prompt: options.systemInstruction + "\n\nNội dung phụ đề gốc cần dịch (phục vụ người xem phim):\n" + chunk,
        }),
      });

      if (!response.ok) {
        const errorData = await response.json();
        throw new Error(errorData.error || "Lỗi dịch thuật từ mô hình.");
      }

      const data = await response.json();
      return { text: data.result };
    }
  },
  download: async (options: { base64: string; mimeType: string; filename: string }) => {
    try {
      const raw = atob(options.base64);
      const uint8 = new Uint8Array(raw.length);
      for (let i = 0; i < raw.length; i++) {
        uint8[i] = raw.charCodeAt(i);
      }
      const blob = new Blob([uint8], { type: options.mimeType });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = options.filename;
      a.click();
      URL.revokeObjectURL(url);
    } catch (e: any) {
      console.error("Lỗi download:", e);
    }
  }
};
