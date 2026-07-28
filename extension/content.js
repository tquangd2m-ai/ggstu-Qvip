// content.js
console.log("Google Flow Auto Downloader content script loaded.");

// Set to keep track of already downloaded images to avoid duplicates
const downloadedImages = new Set();

// Function to check if an image element looks like a generated result
function isLikelyGeneratedImage(imgElement) {
    // Check if it has a src
    if (!imgElement.src) return false;

    // It might be a blob or data URL, or a URL hosted on their storage.
    // If it's a blob, it's very likely generated on the client side or downloaded
    if (imgElement.src.startsWith('blob:')) {
        return true;
    }

    // Some generated images might be large data URIs
    if (imgElement.src.startsWith('data:image/') && imgElement.src.length > 50000) {
        return true;
    }

    // Checking dimensions if they are available might help, but often they are not set immediately
    // Wait for load to check size
    return false; // For now, we will rely on a generic check and maybe the image source itself
}

// Function to handle newly found image
function handleNewImage(imgUrl) {
    if (!downloadedImages.has(imgUrl)) {
        console.log("Found potentially generated image, initiating download:", imgUrl);
        downloadedImages.add(imgUrl);

        // In Manifest V3, background service workers cannot download blob URLs directly.
        // We must download them directly from the content script by creating a temporary link.
        if (imgUrl.startsWith('blob:')) {
            const timestamp = new Date().toISOString().replace(/[:.]/g, '-');
            const filename = `google-flow-${timestamp}.png`;

            const link = document.createElement('a');
            link.href = imgUrl;
            link.download = filename;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
        } else {
            // For other URLs (data URI or regular URLs), send message to background script to download
            chrome.runtime.sendMessage({ action: "download_image", url: imgUrl });
        }
    }
}

// Observe DOM for changes
const observer = new MutationObserver((mutationsList) => {
    for (const mutation of mutationsList) {
        if (mutation.type === 'childList') {
            mutation.addedNodes.forEach(node => {
                // If the node itself is an image
                if (node.tagName && node.tagName.toLowerCase() === 'img') {
                    // Check right away or wait for load
                    if (isLikelyGeneratedImage(node)) {
                         handleNewImage(node.src);
                    } else if(node.src && (node.src.startsWith('blob:') || node.src.startsWith('data:image/'))) {
                        // Sometimes blob/data images are the generated ones.
                        // Let's add them. Realistically on flow it's either canvas or blob img.
                        handleNewImage(node.src);
                    } else {
                        // For generic images, we wait for it to load to check its size
                        node.addEventListener('load', () => {
                             if (node.naturalWidth >= 256 && node.naturalHeight >= 256 && node.src && !node.src.includes('icon')) {
                                 // Likely a generated image based on size
                                 handleNewImage(node.src);
                             }
                        });
                    }
                }

                // If the node has children, query for images inside it
                if (node.querySelectorAll) {
                    const images = node.querySelectorAll('img');
                    images.forEach(img => {
                         if (isLikelyGeneratedImage(img)) {
                             handleNewImage(img.src);
                         } else if (img.src && (img.src.startsWith('blob:') || img.src.startsWith('data:image/'))) {
                             handleNewImage(img.src);
                         } else {
                             img.addEventListener('load', () => {
                                 if (img.naturalWidth >= 256 && img.naturalHeight >= 256 && img.src && !img.src.includes('icon')) {
                                     handleNewImage(img.src);
                                 }
                             });
                         }
                    });
                }
            });
        }
    }
});

// Start observing the body for added nodes
observer.observe(document.body, { childList: true, subtree: true });
