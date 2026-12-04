// Ejecuta Tesseract.js con los archivos locales de ocr/ (motor, worker e idiomas).

let workerPromise = null;

function getWorker() {
  workerPromise = workerPromise || Tesseract.createWorker(['spa', 'eng'], 1, {
    workerPath: chrome.runtime.getURL('ocr/worker.min.js'),
    corePath: chrome.runtime.getURL('ocr'),
    langPath: chrome.runtime.getURL('ocr/lang'),
    workerBlobURL: false,
    gzip: true,
    cacheMethod: 'none',
  });
  return workerPromise;
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.target !== 'offscreen' || msg.type !== 'ocr') return false;
  getWorker()
    .then((worker) => worker.recognize(msg.image))
    .then(({ data }) => sendResponse({ text: data.text, confidence: data.confidence }))
    .catch((e) => {
      workerPromise = null;
      sendResponse({ error: String((e && e.message) || e) });
    });
  return true;
});
