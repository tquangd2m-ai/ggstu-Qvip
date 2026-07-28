// background.js
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (message.action === "download_image" && message.url) {
    console.log("Downloading image:", message.url);

    // We can generate a timestamp for a unique filename
    const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

    // Extract file extension from URL if possible, otherwise default to png for blob/data URLs
    let filename = `google-flow-${timestamp}`;
    if (message.url.startsWith('data:image/jpeg')) {
        filename += '.jpg';
    } else if (message.url.startsWith('data:image/webp')) {
        filename += '.webp';
    } else if (message.url.startsWith('data:image/') || message.url.startsWith('blob:')) {
        filename += '.png';
    } else {
        // Try to get extension from URL
        const urlObj = new URL(message.url, "https://example.com");
        const pathname = urlObj.pathname;
        const match = pathname.match(/\.(jpg|jpeg|png|webp|gif)$/i);
        if (match) {
            filename += match[0];
        } else {
            filename += '.png';
        }
    }

    chrome.downloads.download({
      url: message.url,
      filename: filename,
      saveAs: false // Download silently
    }, (downloadId) => {
      if (chrome.runtime.lastError) {
        console.error("Download failed:", chrome.runtime.lastError.message);
      } else {
        console.log("Download started with ID:", downloadId);
      }
    });
  }
});
