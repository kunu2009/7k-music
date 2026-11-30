import express from "express";
import path from "path";
import { createServer as createViteServer } from "vite";

// Import API routes
import lyricsHandler from "./api/lyrics";
import musicbrainzHandler from "./api/musicbrainz";
import searchHandler from "./api/search";
import youtubeHandler, { warmYouTubeHomeCache } from "./api/youtube";
import discoverHandler, { warmDiscoverCatalogCache } from "./api/discover";
import robotsHandler from "./api/robots";
import sitemapHandler from "./api/sitemap";
import androidWrapperHandler from "./api/android-wrapper";
import androidApkStatusHandler from "./api/android-apk-status";

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json({ limit: '1mb' }));

  // Map API routes
  app.all("/api/lyrics", lyricsHandler);
  app.all("/api/musicbrainz", musicbrainzHandler);
  app.all("/api/search", searchHandler);
  app.all("/api/youtube", youtubeHandler);
  app.all("/api/discover", discoverHandler);
  app.all("/api/android-wrapper", androidWrapperHandler);
  app.all("/api/android-apk-status", androidApkStatusHandler);
  app.all("/api/robots", robotsHandler);
  app.all("/api/sitemap", sitemapHandler);

  // Fallback for robots.txt and sitemap.xml at root (often mapped in Vercel)
  app.all("/robots.txt", robotsHandler);
  app.all("/sitemap.xml", sitemapHandler);

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    void warmYouTubeHomeCache();
    void warmDiscoverCatalogCache();
  });
}

startServer();
