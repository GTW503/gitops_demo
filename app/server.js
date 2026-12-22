// Mini application de démonstration GitOps — "Tontine Express"
// Aucune dépendance : uniquement le module http de Node.js.
// Elle affiche la version, la couleur et le nom du Pod qui répond.
const http = require("http");
const os = require("os");

const VERSION = process.env.APP_VERSION || "v1";
const COLOR = process.env.APP_COLOR || "#1FC8A9";
const MESSAGE = process.env.APP_MESSAGE || "Bienvenue sur Tontine Express";
const PORT = process.env.PORT || 3000;

const page = () => `<!DOCTYPE html>
<html lang="fr"><head><meta charset="utf-8"><title>Tontine Express ${VERSION}</title>
<meta http-equiv="refresh" content="3">
<style>
  body{margin:0;height:100vh;display:flex;align-items:center;justify-content:center;
       font-family:Segoe UI,Arial,sans-serif;background:${COLOR};color:#fff;text-align:center}
  .v{font-size:120px;font-weight:800;margin:0}
  .m{font-size:32px;margin:8px 0 24px}
  .p{font-size:18px;opacity:.85;background:rgba(0,0,0,.25);padding:10px 18px;border-radius:12px;display:inline-block}
</style></head>
<body><div>
  <p class="v">${VERSION}</p>
  <p class="m">${MESSAGE}</p>
  <p class="p">Servi par le Pod : <b>${os.hostname()}</b></p>
</div></body></html>`;

http
  .createServer((req, res) => {
    if (req.url === "/health") {
      res.writeHead(200, { "Content-Type": "text/plain" });
      return res.end("ok");
    }
    res.writeHead(200, { "Content-Type": "text/html; charset=utf-8" });
    res.end(page());
  })
  .listen(PORT, () => console.log(`Tontine Express ${VERSION} écoute sur le port ${PORT}`));
