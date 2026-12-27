import { Router, Request, Response } from "express";

const router = Router();

router.get("/media/status", (_req: Request, res: Response) => {
  res.json({
    success: true,
    configured: false,
    maxBytes: 1_800_000,
    allowedTypes: ["image/webp", "image/jpeg", "image/png"],
  });
});

router.post("/media/upload", (_req: Request, res: Response) => {
  res.status(503).json({
    success: false,
    code: "R2_NOT_CONFIGURED",
    message:
      "تخزين الصور (Cloudflare R2) يعمل عبر Cloudflare Worker بعد ربط OTAKU_R2 في wrangler.jsonc. يمكنك النشر الآن بدون صور أو إرفاق عمل أنمي/مانجا.",
  });
});

export default router;
