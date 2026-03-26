import http from "node:http";
import { monitor } from "@colyseus/monitor";
import { Server } from "colyseus";
import express, { type Request, type Response } from "express";
import { PoolRoom } from "./rooms/PoolRoom";

const port = Number(process.env.PORT ?? 2567);
const app = express();

app.get("/health", (_req: Request, res: Response) => {
  res.json({ ok: true });
});

const server = http.createServer(app);
const gameServer = new Server({ server });
gameServer.define("pool", PoolRoom);
app.use("/monitor", monitor());

server.listen(port, () => {
  console.log(`Colyseus listening on http://localhost:${port}`);
});
