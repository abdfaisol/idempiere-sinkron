import { Request, Response } from "express";
import fs from "fs";
import path from "path";
// Note: install `multer` and `@types/multer` for full TypeScript support:
// npm install multer && npm install -D @types/multer
import multer, { FileFilterCallback } from "multer";
import { RequestHandler } from "express";

const UPLOAD_DIR = path.join(__dirname, "../../uploads");
if (!fs.existsSync(UPLOAD_DIR)) fs.mkdirSync(UPLOAD_DIR, { recursive: true });

function formatDate(d = new Date()) {
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${yyyy}-${mm}-${dd}`;
}

// File types to explicitly reject even if mime lies
const DISALLOWED_EXT = new Set([".exe", ".sh", ".bat", ".js", ".jar", ".jar"]);

function getMimeTypeFromExt(ext: string) {
  const e = (ext || "").toLowerCase();
  switch (e) {
    case ".jpg":
    case ".jpeg":
      return "image/jpeg";
    case ".png":
      return "image/png";
    case ".gif":
      return "image/gif";
    case ".pdf":
      return "application/pdf";
    case ".txt":
      return "text/plain";
    default:
      return "application/octet-stream";
  }
}

const storage = multer.diskStorage({
  destination: function (
    _req: any,
    _file: any,
    cb: (err: Error | null, dest: string) => void
  ) {
    const dateFolder = formatDate(new Date());
    const destDir = path.join(UPLOAD_DIR, dateFolder);
    if (!fs.existsSync(destDir)) fs.mkdirSync(destDir, { recursive: true });
    cb(null as any, destDir);
  },
  filename: function (
    _req: any,
    file: any,
    cb: (err: Error | null, filename: string) => void
  ) {
    const ext = path.extname(file.originalname) || "";
    const base = path.basename(file.originalname || "", ext);
    // sanitize base: keep alphanumeric, dash, underscore; replace spaces with dash; limit length
    const sanitized = base
      .replace(/\s+/g, "-")
      .replace(/[^a-zA-Z0-9-_]/g, "")
      .slice(0, 40);
    const name = `${sanitized || "file"}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}${ext}`;
    cb(null as any, name);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB per file
  fileFilter: function (_req: any, file: any, cb: FileFilterCallback) {
    const ext = path.extname(file.originalname || "").toLowerCase();
    if (DISALLOWED_EXT.has(ext)) return cb(new Error("disallowed file type"));
    cb(null, true);
  },
});

function publicUrlForRelative(relPath: string) {
  // relPath is relative to UPLOAD_DIR and should use forward slashes
  return `/uploads/${relPath.replace(/\\/g, "/")}`;
}

export const singleUploadHandler: RequestHandler = upload.single("file") as any;
export const multiUploadHandler: RequestHandler = upload.array(
  "files",
  10
) as any;

export class UploadController {
  async single(req: Request, res: Response) {
    // multer will populate req.file
    const f: any = (req as any).file;
    if (!f) return res.status(400).json({ error: "no file uploaded" });
    // multer stored file in a date folder; compute relative path to UPLOAD_DIR
    const rel = path.relative(UPLOAD_DIR, f.path);
    return res.json({
      url: publicUrlForRelative(rel),
      filename: rel,
      size: f.size,
    });
  }

  async multiple(req: Request, res: Response) {
    const files: any[] = (req as any).files || [];
    if (!files.length)
      return res.status(400).json({ error: "no files uploaded" });
    const urls = files.map((f) => {
      const rel = path.relative(UPLOAD_DIR, f.path);
      return { url: publicUrlForRelative(rel), filename: rel, size: f.size };
    });
    return res.json({ files: urls });
  }

  /**
   * List uploaded files with metadata. Query params:
   * - prefix: filter by filename prefix
   * - limit: number of items (default 100)
   * - offset: pagination offset
   */
  async list(req: Request, res: Response) {
    try {
      const prefix = String(req.query.prefix || "");
      const limit = Math.min(Math.max(Number(req.query.limit) || 100, 1), 1000);
      const offset = Math.max(Number(req.query.offset) || 0, 0);

      const files = await fs.promises.readdir(UPLOAD_DIR);
      const matched = [] as Array<{
        filename: string;
        size: number;
        mtime: string;
        url: string;
        mime: string;
      }>;
      for (const f of files) {
        if (prefix && !f.startsWith(prefix)) continue;
        const p = path.join(UPLOAD_DIR, f);
        try {
          const st = await fs.promises.stat(p);
          if (!st.isFile()) continue;
          matched.push({
            filename: f,
            size: st.size,
            mtime: st.mtime.toISOString(),
            url: publicUrlForRelative(f),
            mime: getMimeTypeFromExt(path.extname(f)),
          });
        } catch (err) {
          // ignore stat errors per-file
        }
      }

      // sort by mtime desc
      matched.sort((a, b) => (a.mtime < b.mtime ? 1 : -1));
      const page = matched.slice(offset, offset + limit);
      return res.json({ count: matched.length, offset, limit, files: page });
    } catch (err: any) {
      console.error("upload list error", err);
      return res.status(500).json({ error: err.message || "internal error" });
    }
  }

  /**
   * Stream a file for preview/download. Protected. Filename is sanitized to avoid traversal.
   */
  async preview(req: Request, res: Response) {
    try {
      // filename may be provided as date/filename or just filename
      let filename = String(req.params.filename || "");
      // also support route /uploads/preview/:date/:filename
      if ((req.params as any).date && (req.params as any).filename) {
        filename = `${(req.params as any).date}/${
          (req.params as any).filename
        }`;
      }
      if (!filename) return res.status(400).json({ error: "missing filename" });
      // prevent path traversal
      if (filename.includes("..") || path.isAbsolute(filename))
        return res.status(400).json({ error: "invalid filename" });
      const abs = path.join(UPLOAD_DIR, filename);
      const resolved = path.resolve(abs);
      if (!resolved.startsWith(path.resolve(UPLOAD_DIR)))
        return res.status(400).json({ error: "invalid filename" });
      if (!fs.existsSync(resolved))
        return res.status(404).json({ error: "not found" });
      const stat = await fs.promises.stat(resolved);
      if (!stat.isFile()) return res.status(404).json({ error: "not found" });

      const mime = getMimeTypeFromExt(path.extname(filename));
      res.setHeader("Content-Type", mime);
      // let browser preview inline where possible
      res.setHeader(
        "Content-Disposition",
        `inline; filename="${path.basename(filename)}"`
      );
      const stream = fs.createReadStream(resolved);
      stream.on("error", (err) => {
        console.error("stream error", err);
        if (!res.headersSent) res.status(500).end("internal error");
      });
      stream.pipe(res);
    } catch (err: any) {
      console.error("preview error", err);
      return res.status(500).json({ error: err.message || "internal error" });
    }
  }
}

export default new UploadController();
