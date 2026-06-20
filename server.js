const express = require('express');
const multer = require('multer');
const { PDFDocument } = require('pdf-lib');
const cors = require('cors');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Multer - memory storage (no disk writes needed)
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 50 * 1024 * 1024, files: 20 }, // 50MB per file, 20 files max
  fileFilter: (req, file, cb) => {
    if (file.mimetype === 'application/pdf' || file.originalname.endsWith('.pdf')) {
      cb(null, true);
    } else {
      cb(new Error('Only PDF files are allowed'));
    }
  }
});

// Merge endpoint
app.post('/merge', upload.array('pdfs', 20), async (req, res) => {
  try {
    if (!req.files || req.files.length < 2) {
      return res.status(400).json({ error: 'Please upload at least 2 PDF files.' });
    }

    // Get order from body if provided
    let order = [];
    try { order = JSON.parse(req.body.order || '[]'); } catch {}
    
    // Reorder files if order specified
    let orderedFiles = req.files;
    if (order.length === req.files.length) {
      orderedFiles = order.map(i => req.files[i]).filter(Boolean);
    }

    const merged = await PDFDocument.create();
    let totalPages = 0;

    for (const file of orderedFiles) {
      try {
        const doc = await PDFDocument.load(file.buffer, { ignoreEncryption: true });
        const pageIndices = doc.getPageIndices();
        const pages = await merged.copyPages(doc, pageIndices);
        pages.forEach(page => merged.addPage(page));
        totalPages += pageIndices.length;
      } catch (e) {
        return res.status(400).json({ error: `Failed to process "${file.originalname}": ${e.message}` });
      }
    }

    const mergedBytes = await merged.save();

    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="merged.pdf"',
      'Content-Length': mergedBytes.length,
      'X-Total-Pages': totalPages,
      'X-Files-Merged': orderedFiles.length,
    });

    res.send(Buffer.from(mergedBytes));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: 'Merge failed: ' + err.message });
  }
});

// PDF info endpoint
app.post('/info', upload.single('pdf'), async (req, res) => {
  try {
    if (!req.file) return res.status(400).json({ error: 'No file uploaded' });
    const doc = await PDFDocument.load(req.file.buffer, { ignoreEncryption: true });
    res.json({ pages: doc.getPageCount(), name: req.file.originalname, size: req.file.size });
  } catch (e) {
    res.json({ pages: '?', name: req.file?.originalname, size: req.file?.size });
  }
});

app.listen(PORT, () => console.log(`PDF Merger running on http://localhost:${PORT}`));