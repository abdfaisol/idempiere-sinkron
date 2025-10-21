import express from "express";
import cors from "cors";
import { setRoutes } from "./routes/index";
import prisma from "./prisma";
import path from "path";

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
// Allow requests from frontend dev servers on ports 3001 and 3000
app.use(cors({ origin: ["http://localhost:3001", "http://localhost:3000"] }));
app.use(
  express.json({
    verify: (req: any, _res, buf: Buffer) => {
      req.rawBody = buf;
    },
  })
);
app.use(express.urlencoded({ extended: true }));

// Set up routes
app.use(setRoutes());
app.use("/uploads", express.static(path.join(__dirname, "../uploads")));
// Health check that verifies DB connection
app.get("/health", async (_req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    return res.status(200).json({ status: "ok" });
  } catch (err) {
    console.error("DB health check failed", err);
    return res.status(500).json({ status: "error" });
  }
});

app.listen(PORT, () => {
  console.log(`Server is running on http://localhost:${PORT}`);
});
